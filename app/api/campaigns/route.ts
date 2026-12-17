import { NextResponse, after } from 'next/server';
import { localStore } from '@/lib/storage';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { startCampaignExecution, scheduleExactWakeup } from '@/lib/queue/campaign-runner';
import { Campaign, Contact } from '@/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const email = searchParams.get('email')?.trim().toLowerCase();

  let campaigns = localStore.getCampaigns(email || undefined);

  if (isSupabaseConfigured() && email) {
    try {
      const { getCampaignsByUser } = await import('@/lib/supabase/db');
      const dbCampaigns = await getCampaignsByUser(email);
      if (dbCampaigns.length > 0) {
        for (const dbCamp of dbCampaigns) {
          localStore.upsertCampaign(dbCamp, email);
        }
        campaigns = localStore.getCampaigns(email);
      }
    } catch (err) {
      console.error('Failed to sync campaigns from DB:', err);
    }
  }

  return NextResponse.json({ campaigns });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Browser localStorage cache restoration endpoint (idempotent upsert, never duplicates)
    if (body.action === 'sync_cache') {
      const user_email = (body.user_email || '').trim().toLowerCase();
      const incomingCampaigns: Campaign[] = Array.isArray(body.campaigns) ? body.campaigns : [];

      if (incomingCampaigns.length > 0) {
        if (user_email && isSupabaseConfigured()) {
          try {
            const { getCampaignsByUser, saveCampaignsToDb } = await import('@/lib/supabase/db');
            const dbCampaigns = await getCampaignsByUser(user_email);
            for (const dbCamp of dbCampaigns) {
              localStore.upsertCampaign(dbCamp, user_email);
            }
            const knownIds = new Set(localStore.getCampaigns(user_email).map((c) => c.id));
            for (const c of incomingCampaigns) {
              if (c && c.id && !knownIds.has(c.id)) {
                localStore.upsertCampaign({ ...c, user_email: c.user_email || user_email }, user_email);
                knownIds.add(c.id);
              }
            }
            await saveCampaignsToDb(user_email, localStore.getCampaigns(user_email));
          } catch (err) {
            console.error('Failed sync_cache with DB:', err);
          }
        } else {
          for (const c of incomingCampaigns) {
            if (c && c.id) {
              localStore.upsertCampaign(c, user_email || undefined);
            }
          }
        }
      }
      return NextResponse.json({ success: true, count: incomingCampaigns.length });
    }

    const {
      name,
      user_email: rawUserEmail,
      subject,
      preview_text,
      sender_name,
      reply_to,
      template_id,
      list_id,
      body_html,
      speed_preset,
      emails_per_minute,
      scheduled_at,
      schedule_type,
      recurrence_pattern,
      recurrence_interval_hours,
      auto_retry_failed,
      client_request_id,
      send_immediately,
      contacts: fallbackContacts,
      smtp_profile: fallbackSmtpProfile,
    } = body;

    const user_email = (rawUserEmail || '').trim().toLowerCase();

    if (!name || !subject || !sender_name || !reply_to || !body_html || !list_id) {
      return NextResponse.json({ error: 'Missing required campaign fields' }, { status: 400 });
    }

    // Hydrate SMTP profile into localStore on cold serverless instances if missing
    if (fallbackSmtpProfile && typeof fallbackSmtpProfile === 'object') {
      const currentProf = localStore.getProfile(user_email || undefined);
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
          user_email || undefined
        );
      }
    }

    // Deduplicate double-submissions / rapid duplicate creates
    const existingCampaigns = localStore.getCampaigns(user_email || undefined);
    if (client_request_id) {
      const byReqId = existingCampaigns.find((c) => c.client_request_id === client_request_id);
      if (byReqId) {
        return NextResponse.json({ campaign: byReqId, deduplicated: true });
      }
    }
    const nowMs = Date.now();
    const recentDuplicate = existingCampaigns.find((c) => {
      const createdMs = new Date(c.created_at || 0).getTime();
      return (
        !isNaN(createdMs) &&
        nowMs - createdMs < 15000 &&
        c.name === name &&
        c.subject === subject &&
        c.list_id === list_id &&
        (c.scheduled_at || '') === (scheduled_at || '') &&
        (c.user_email || '').toLowerCase() === user_email
      );
    });
    if (recentDuplicate) {
      return NextResponse.json({ campaign: recentDuplicate, deduplicated: true });
    }

    let contacts = localStore.getContacts(user_email, list_id);
    if (contacts.length === 0) {
      contacts = localStore.getContacts(list_id);
    }

    if (contacts.length === 0 && isSupabaseConfigured() && list_id) {
      try {
        const { getContactsByListId, getContactsByUser } = await import('@/lib/supabase/db');
        const dbContacts = await getContactsByListId(list_id);
        if (dbContacts.length > 0) {
          contacts = dbContacts;
          localStore.upsertContacts(list_id, dbContacts, user_email);
        } else if (user_email) {
          const userContacts = await getContactsByUser(user_email, list_id);
          if (userContacts.length > 0) {
            contacts = userContacts;
            localStore.upsertContacts(list_id, userContacts, user_email);
          }
        }
      } catch (err) {
        console.error('Failed to sync contacts for campaign creation:', err);
      }
    }

    // Hydrate contacts from client fallback if server/DB had none (e.g. cold Vercel lambda without DB)
    if (contacts.length === 0 && Array.isArray(fallbackContacts) && fallbackContacts.length > 0) {
      const normalized: Contact[] = fallbackContacts
        .filter((c: any) => c && c.email && String(c.email).includes('@'))
        .map((c: any, idx: number) => ({
          id: c.id || `cnt-${Date.now()}-${idx}`,
          list_id,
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
        localStore.upsertContacts(list_id, normalized, user_email || undefined);
        contacts = normalized;
      }
    }

    if (contacts.length === 0) {
      return NextResponse.json(
        {
          error:
            'The selected contact list has 0 recipients. Please select a list with contacts or upload a CSV file before launching.',
        },
        { status: 400 }
      );
    }

    const isScheduled = Boolean(scheduled_at);
    const newCampaign = localStore.addCampaign({
      name,
      user_email,
      subject,
      preview_text: preview_text || '',
      sender_name,
      reply_to,
      template_id,
      list_id,
      body_html,
      status: isScheduled ? 'scheduled' : 'draft',
      speed_preset: speed_preset || 'medium',
      emails_per_minute: emails_per_minute || 50,
      scheduled_at: scheduled_at || undefined,
      schedule_type: schedule_type || (isScheduled ? 'once' : undefined),
      recurrence_pattern: recurrence_pattern || undefined,
      recurrence_interval_hours: recurrence_interval_hours ? Number(recurrence_interval_hours) : undefined,
      next_run_at: scheduled_at || undefined,
      auto_retry_failed: auto_retry_failed !== false,
      client_request_id: client_request_id || undefined,
      total_recipients: contacts.length,
    });

    if (user_email && isSupabaseConfigured()) {
      try {
        const { getCampaignsByUser, saveCampaignsToDb } = await import('@/lib/supabase/db');
        const existing = await getCampaignsByUser(user_email);
        const filtered = existing.filter((c) => c.id !== newCampaign.id);
        await saveCampaignsToDb(user_email, [newCampaign, ...filtered]);
      } catch (err) {
        console.error('Failed to backup campaign to DB:', err);
      }
    }

    // For immediate sends, start execution right in this same lambda invocation
    if (send_immediately && !isScheduled) {
      const loopPromises: Promise<void>[] = [];
      await startCampaignExecution(newCampaign.id, (p) => loopPromises.push(p));

      if (loopPromises.length > 0) {
        try {
          after(async () => {
            await Promise.allSettled(loopPromises);
          });
        } catch {}
        // Wait up to 8 seconds so small test campaigns finish cleanly before returning
        await Promise.race([
          Promise.allSettled(loopPromises),
          new Promise<void>((resolve) => setTimeout(resolve, 8000)),
        ]);
      }

      return NextResponse.json({
        campaign: localStore.getCampaign(newCampaign.id) || newCampaign,
        logs: localStore.getLogs(newCampaign.id),
      });
    }

    if (isScheduled && scheduled_at) {
      scheduleExactWakeup(scheduled_at);
    }

    return NextResponse.json({ campaign: newCampaign });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to create campaign' }, { status: 500 });
  }
}
