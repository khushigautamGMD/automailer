import { NextResponse, after } from 'next/server';
import { sweepScheduledCampaigns } from '@/lib/queue/campaign-runner';
import { localStore } from '@/lib/storage';
import { Campaign, Contact } from '@/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleScheduledSweep(req: Request, body?: any) {
  try {
    const { searchParams } = new URL(req.url);
    const email = (body?.email || searchParams.get('email') || '').trim().toLowerCase();

    if (email) {
      const { isSupabaseConfigured } = await import('@/lib/supabase/client');
      if (isSupabaseConfigured()) {
        try {
          const { getCampaignsByUser } = await import('@/lib/supabase/db');
          const userCamps = await getCampaignsByUser(email);
          if (userCamps.length > 0) {
            localStore.syncUserCampaigns(email, userCamps);
          }
        } catch (syncErr) {
          console.error('[Cron] Error syncing user campaigns:', syncErr);
        }
      }
    }

    // Hydrate cold serverless instances with client-cached pending campaigns/contacts/SMTP if provided
    if (body && typeof body === 'object') {
      if (body.smtp_profile && typeof body.smtp_profile === 'object') {
        const currentProf = localStore.getProfile(email || undefined);
        const serverHasSmtp = Boolean(
          (currentProf.smtp_user && currentProf.smtp_pass) ||
            (currentProf.smtp_accounts && currentProf.smtp_accounts.length > 0)
        );
        if (!serverHasSmtp) {
          localStore.updateProfile(
            {
              smtp_host: body.smtp_profile.smtp_host,
              smtp_port: body.smtp_profile.smtp_port,
              smtp_user: body.smtp_profile.smtp_user,
              smtp_pass: body.smtp_profile.smtp_pass,
              smtp_accounts: body.smtp_profile.smtp_accounts,
              sender_name: body.smtp_profile.sender_name,
              reply_to_email: body.smtp_profile.reply_to_email,
              resend_api_key: body.smtp_profile.resend_api_key,
            },
            email || undefined
          );
        }
      }

      if (Array.isArray(body.contacts) && body.contacts.length > 0) {
        const grouped = new Map<string, Contact[]>();
        for (const c of body.contacts) {
          if (!c || !c.email) continue;
          const lid = c.list_id || 'default-list';
          if (!grouped.has(lid)) grouped.set(lid, []);
          grouped.get(lid)!.push(c);
        }
        for (const [lid, listContacts] of grouped.entries()) {
          if (localStore.getContacts(email || undefined, lid).length === 0) {
            localStore.upsertContacts(lid, listContacts, email || undefined);
          }
        }
      }

      if (Array.isArray(body.campaigns) && body.campaigns.length > 0) {
        for (const c of body.campaigns as Campaign[]) {
          if (c && c.id && (c.status === 'scheduled' || c.status === 'sending')) {
            if (!localStore.getCampaign(c.id)) {
              localStore.upsertCampaign(c, email || c.user_email);
            }
          }
        }
      }
    }

    const loopPromises: Promise<void>[] = [];
    const sweepResult = await sweepScheduledCampaigns(
      (p) => {
        loopPromises.push(p);
      },
      { skipGlobalDbSync: Boolean(email) }
    );

    if (loopPromises.length > 0) {
      try {
        after(async () => {
          await Promise.allSettled(loopPromises);
        });
      } catch {
        // Running outside Next.js request scope
      }
      // Wait up to 8s so small scheduled batches complete synchronously on serverless
      await Promise.race([
        Promise.allSettled(loopPromises),
        new Promise<void>((resolve) => setTimeout(resolve, 8000)),
      ]);
    }

    const scheduled = localStore.getAllScheduledCampaigns();
    const updatedCampaigns = localStore.getCampaigns(email || undefined);

    return NextResponse.json({
      success: true,
      schedulerActive: true,
      timestamp: new Date().toISOString(),
      triggeredCount: sweepResult.triggeredIds.length,
      triggeredCampaignIds: sweepResult.triggeredIds,
      expiredPausedCount: sweepResult.expiredPausedIds.length,
      expiredPausedIds: sweepResult.expiredPausedIds,
      staleSendingPausedCount: sweepResult.staleSendingPausedIds.length,
      staleSendingPausedIds: sweepResult.staleSendingPausedIds,
      totalScheduled: scheduled.length,
      campaigns: updatedCampaigns,
      upcomingSchedules: scheduled.map((c) => ({
        id: c.id,
        name: c.name,
        scheduled_at: c.scheduled_at,
        next_run_at: c.next_run_at || c.scheduled_at,
        schedule_type: c.schedule_type || 'once',
        recurrence_pattern: c.recurrence_pattern,
        total_recipients: c.total_recipients,
      })),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to check scheduled campaigns' },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleScheduledSweep(req);
}

export async function POST(req: Request) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  return handleScheduledSweep(req, body);
}
