import { NextResponse, after } from 'next/server';
import {
  startCampaignExecution,
  pauseCampaignExecution,
  resumeCampaignExecution,
  cancelCampaignExecution,
  retryCampaignExecution,
  computeNextRunTime,
  scheduleExactWakeup,
} from '@/lib/queue/campaign-runner';
import { localStore } from '@/lib/storage';
import { canSendMoreEmails } from '@/lib/plan-limits';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Contact } from '@/types';

export const maxDuration = 60;

async function waitAndScheduleInBackground(loopPromises: Promise<void>[]) {
  if (loopPromises.length === 0) return;
  try {
    after(async () => {
      await Promise.allSettled(loopPromises);
    });
  } catch {
    // Outside Next.js request context
  }
  await Promise.race([
    Promise.allSettled(loopPromises),
    new Promise<void>((resolve) => setTimeout(resolve, 8000)),
  ]);
}

async function syncCampaignToDb(userEmail?: string) {
  if (!userEmail || !isSupabaseConfigured()) return;
  try {
    const { saveCampaignsToDb } = await import('@/lib/supabase/db');
    await saveCampaignsToDb(userEmail, localStore.getCampaigns(userEmail));
  } catch (err) {
    console.error('Failed to sync campaign state to DB:', err);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const {
      action,
      campaign: fallbackCampaign,
      contacts: fallbackContacts,
      smtp_profile: fallbackSmtpProfile,
    } = body;

    let campaign = localStore.getCampaign(id);
    if (!campaign && isSupabaseConfigured()) {
      try {
        const { getCampaignByIdFromDb } = await import('@/lib/supabase/db');
        const dbCamp = await getCampaignByIdFromDb(id);
        if (dbCamp) {
          campaign = dbCamp;
        }
      } catch {}
    }

    // Hydrate from browser cache if serverless instance cold-started without DB
    if (!campaign && fallbackCampaign && fallbackCampaign.id === id) {
      campaign = localStore.upsertCampaign(fallbackCampaign, fallbackCampaign.user_email);
    }

    if (!campaign) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }

    if (fallbackSmtpProfile && typeof fallbackSmtpProfile === 'object') {
      const currentProf = localStore.getProfile(campaign.user_email);
      const serverHasSmtp = Boolean(
        (currentProf.smtp_user && currentProf.smtp_pass) ||
          (currentProf.smtp_accounts && currentProf.smtp_accounts.length > 0)
      );
      if (!serverHasSmtp) {
        localStore.updateProfile(
          {
            smtp_host: fallbackSmtpProfile.smtp_host,
            smtp_port: fallbackSmtpProfile.smtp_port,
            smtp_user: fallbackSmtpProfile.smtp_user,
            smtp_pass: fallbackSmtpProfile.smtp_pass,
            smtp_accounts: fallbackSmtpProfile.smtp_accounts,
            sender_name: fallbackSmtpProfile.sender_name,
            reply_to_email: fallbackSmtpProfile.reply_to_email,
            resend_api_key: fallbackSmtpProfile.resend_api_key,
          },
          campaign.user_email
        );
      }
    }

    if (campaign.list_id && Array.isArray(fallbackContacts) && fallbackContacts.length > 0) {
      const existingContacts = localStore.getContacts(campaign.user_email, campaign.list_id);
      if (existingContacts.length === 0) {
        const normalized: Contact[] = fallbackContacts
          .filter((c: any) => c && c.email && String(c.email).includes('@'))
          .map((c: any, idx: number) => ({
            id: c.id || `cnt-${Date.now()}-${idx}`,
            list_id: campaign!.list_id!,
            email: String(c.email).trim(),
            first_name: c.first_name || c.firstname || '',
            last_name: c.last_name || c.lastname || '',
            company: c.company || '',
            phone: c.phone || '',
            status: c.status || 'active',
            custom_fields: c.custom_fields || {},
            created_at: c.created_at || new Date().toISOString(),
          }));
        if (normalized.length > 0) {
          localStore.upsertContacts(campaign.list_id, normalized, campaign.user_email);
        }
      }
    }

    const loopPromises: Promise<void>[] = [];
    const onLoop = (p: Promise<void>) => {
      loopPromises.push(p);
    };

    if (action === 'start' || action === 'send_now') {
      const profile = localStore.getProfile(campaign.user_email);
      const hasOwnSmtp = Boolean(
        (profile.smtp_user && profile.smtp_pass) ||
          (profile.smtp_accounts && profile.smtp_accounts.some((a) => a.active && a.user && a.pass))
      );

      if (!hasOwnSmtp) {
        const quotaCheck = canSendMoreEmails(profile, 1);
        if (!quotaCheck.allowed) {
          return NextResponse.json({ error: quotaCheck.reason }, { status: 403 });
        }
      }

      if (campaign.status === 'scheduled') {
        if (campaign.schedule_type === 'recurring' && campaign.recurrence_pattern) {
          const next = computeNextRunTime(
            new Date(),
            campaign.recurrence_pattern,
            campaign.recurrence_interval_hours || 24
          );
          localStore.updateCampaign(id, {
            status: 'sending',
            scheduled_at: next.toISOString(),
            next_run_at: next.toISOString(),
            last_executed_at: new Date().toISOString(),
            sent_count: 0,
            failed_count: 0,
            sent_recipients: [],
            failed_recipients: [],
            schedule_note: undefined,
          });
        } else {
          localStore.updateCampaign(id, {
            status: 'sending',
            scheduled_at: undefined,
            next_run_at: undefined,
            last_executed_at: new Date().toISOString(),
            sent_count: 0,
            failed_count: 0,
            sent_recipients: [],
            failed_recipients: [],
            schedule_note: undefined,
          });
        }
      }

      localStore.resetCampaignLogsForRerun(id);
      await startCampaignExecution(id, onLoop);
      await waitAndScheduleInBackground(loopPromises);
      await syncCampaignToDb(campaign.user_email);

      return NextResponse.json({
        message: 'Campaign sending started',
        campaign: localStore.getCampaign(id),
        logs: localStore.getLogs(id),
      });
    } else if (action === 'cancel_schedule') {
      localStore.updateCampaign(id, {
        status: 'draft',
        scheduled_at: undefined,
        next_run_at: undefined,
        schedule_type: undefined,
        schedule_note: undefined,
      });
      await syncCampaignToDb(campaign.user_email);

      return NextResponse.json({ message: 'Campaign schedule cancelled', campaign: localStore.getCampaign(id) });
    } else if (action === 'pause_schedule') {
      localStore.updateCampaign(id, { status: 'paused' });
      await syncCampaignToDb(campaign.user_email);
      return NextResponse.json({ message: 'Campaign schedule paused', campaign: localStore.getCampaign(id) });
    } else if (action === 'resume_schedule') {
      const updated = localStore.updateCampaign(id, { status: 'scheduled', schedule_note: undefined });
      await syncCampaignToDb(campaign.user_email);
      if (updated) {
        scheduleExactWakeup(updated.next_run_at || updated.scheduled_at);
      }
      return NextResponse.json({ message: 'Campaign schedule resumed', campaign: updated });
    } else if (action === 'reschedule') {
      const {
        scheduled_at,
        schedule_type,
        recurrence_pattern,
        recurrence_interval_hours,
      } = body;

      if (!scheduled_at) {
        return NextResponse.json({ error: 'Missing scheduled_at date' }, { status: 400 });
      }

      localStore.updateCampaign(id, {
        status: 'scheduled',
        scheduled_at,
        next_run_at: scheduled_at,
        schedule_type: schedule_type || 'once',
        recurrence_pattern: recurrence_pattern || undefined,
        recurrence_interval_hours: recurrence_interval_hours ? Number(recurrence_interval_hours) : undefined,
        schedule_note: undefined,
      });
      await syncCampaignToDb(campaign.user_email);
      scheduleExactWakeup(scheduled_at);

      return NextResponse.json({ message: 'Campaign rescheduled successfully', campaign: localStore.getCampaign(id) });
    } else if (action === 'pause') {
      pauseCampaignExecution(id);
      await syncCampaignToDb(campaign.user_email);
      return NextResponse.json({ message: 'Campaign paused', campaign: localStore.getCampaign(id) });
    } else if (action === 'resume') {
      await resumeCampaignExecution(id, onLoop);
      await waitAndScheduleInBackground(loopPromises);
      await syncCampaignToDb(campaign.user_email);
      return NextResponse.json({
        message: 'Campaign resumed',
        campaign: localStore.getCampaign(id),
        logs: localStore.getLogs(id),
      });
    } else if (action === 'cancel') {
      cancelCampaignExecution(id);
      await syncCampaignToDb(campaign.user_email);
      return NextResponse.json({ message: 'Campaign cancelled', campaign: localStore.getCampaign(id) });
    } else if (action === 'retry') {
      await retryCampaignExecution(id, onLoop);
      await waitAndScheduleInBackground(loopPromises);
      await syncCampaignToDb(campaign.user_email);
      return NextResponse.json({
        message: 'Campaign retrying failed emails',
        campaign: localStore.getCampaign(id),
        logs: localStore.getLogs(id),
      });
    }

    return NextResponse.json({ error: 'Invalid action specified' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Action failed' }, { status: 500 });
  }
}
