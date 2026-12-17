'use client';

import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase/client';
import { Campaign } from '@/types';
import {
  getCachedContactsForLists,
  getCachedSmtpProfile,
  mergeServerCampaignsToLocalStorage,
} from '@/lib/client-cache';

/**
 * Global client heartbeat monitor that runs an unthrottled Web Worker timer
 * (5s active / 15s idle + exact countdown wakeup) so background tabs still
 * trigger scheduled campaigns right on time.
 */
export function SchedulerHeartbeat() {
  const inFlightRef = useRef(false);
  const pendingExactSweepRef = useRef(false);

  useEffect(() => {
    let disposed = false;

    const resolveUserEmail = async (): Promise<string> => {
      try {
        const u = localStorage.getItem('automailer_user');
        if (u) {
          const parsed = JSON.parse(u);
          if (parsed?.email) return String(parsed.email).trim().toLowerCase();
        }
      } catch {}

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const sessionEmail = session?.user?.email?.trim().toLowerCase();
        if (sessionEmail) {
          localStorage.setItem(
            'automailer_user',
            JSON.stringify({ email: sessionEmail, isLoggedIn: true, loginTime: Date.now() })
          );
          return sessionEmail;
        }
      } catch {}

      return '';
    };

    const getScheduleTiming = (): {
      activeCached: Campaign[];
      intervalMs: number;
      nextDueDelayMs: number | null;
    } => {
      let activeCached: Campaign[] = [];
      let nextDueDelayMs: number | null = null;
      const now = Date.now();

      try {
        const raw = localStorage.getItem('automailer_campaigns');
        if (raw) {
          const parsed: Campaign[] = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            activeCached = parsed.filter(
              (c) => c && (c.status === 'scheduled' || c.status === 'sending')
            );
            for (const c of activeCached) {
              if (c.status !== 'scheduled') continue;
              const target = c.next_run_at || c.scheduled_at;
              if (!target) continue;
              const targetMs = new Date(target).getTime();
              if (isNaN(targetMs)) continue;
              const delta = Math.max(50, targetMs - now + 150);
              if (delta <= 2_147_483_647 && (nextDueDelayMs === null || delta < nextDueDelayMs)) {
                nextDueDelayMs = delta;
              }
            }
          }
        }
      } catch {}

      return {
        activeCached,
        intervalMs: activeCached.length > 0 ? 5000 : 15000,
        nextDueDelayMs,
      };
    };

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;
    let fallbackExactTimer: ReturnType<typeof setTimeout> | null = null;

    const configureTimers = () => {
      if (disposed) return;
      const { intervalMs, nextDueDelayMs } = getScheduleTiming();

      if (worker) {
        worker.postMessage({ type: 'configure', intervalMs, nextDueDelayMs });
        return;
      }

      if (fallbackInterval) clearInterval(fallbackInterval);
      if (fallbackExactTimer) clearTimeout(fallbackExactTimer);
      fallbackInterval = setInterval(() => {
        void sweep(false);
      }, intervalMs);
      if (nextDueDelayMs !== null) {
        fallbackExactTimer = setTimeout(() => {
          void sweep(true);
        }, nextDueDelayMs);
      }
    };

    const sweep = async (isExactTrigger = false) => {
      if (disposed) return;
      if (inFlightRef.current) {
        if (isExactTrigger) {
          pendingExactSweepRef.current = true;
        }
        return;
      }
      inFlightRef.current = true;
      try {
        const userEmail = await resolveUserEmail();
        const query = userEmail ? `?email=${encodeURIComponent(userEmail)}` : '';
        const { activeCached } = getScheduleTiming();

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 25000);
        try {
          const res =
            activeCached.length > 0
              ? await fetch(`/api/cron/scheduled${query}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  signal: controller.signal,
                  body: JSON.stringify({
                    email: userEmail,
                    campaigns: activeCached,
                    contacts: getCachedContactsForLists(
                      activeCached.map((c) => c.list_id || '').filter(Boolean),
                      userEmail
                    ),
                    smtp_profile: getCachedSmtpProfile(userEmail),
                  }),
                })
              : await fetch(`/api/cron/scheduled${query}`, { signal: controller.signal });

          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.campaigns) && data.campaigns.length > 0) {
              mergeServerCampaignsToLocalStorage(data.campaigns);
            }
            if (
              data &&
              (data.triggeredCount > 0 ||
                data.expiredPausedCount > 0 ||
                data.staleSendingPausedCount > 0)
            ) {
              window.dispatchEvent(new CustomEvent('automailer:campaigns_updated', { detail: data }));
            }
          }
        } finally {
          clearTimeout(timeoutId);
        }
      } catch {
      } finally {
        inFlightRef.current = false;
        configureTimers();
        if (pendingExactSweepRef.current && !disposed) {
          pendingExactSweepRef.current = false;
          void sweep(true);
        }
      }
    };

    try {
      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
        const workerCode = `
          var intervalId = null;
          var exactId = null;
          self.onmessage = function(e) {
            var msg = e.data || {};
            if (msg.type === 'configure') {
              if (intervalId) { clearInterval(intervalId); intervalId = null; }
              if (exactId) { clearTimeout(exactId); exactId = null; }
              intervalId = setInterval(function() { self.postMessage({ exact: false }); }, msg.intervalMs || 15000);
              if (typeof msg.nextDueDelayMs === 'number' && msg.nextDueDelayMs >= 0 && msg.nextDueDelayMs <= 2147483647) {
                exactId = setTimeout(function() { self.postMessage({ exact: true }); }, msg.nextDueDelayMs);
              }
            }
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        worker.onmessage = (ev: MessageEvent) => {
          void sweep(Boolean(ev.data?.exact));
        };
      }
    } catch {
      worker = null;
    }

    configureTimers();
    void sweep(false);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void sweep(true);
      }
    };
    const onScheduleChanged = () => {
      configureTimers();
    };
    const onSweepNow = () => {
      void sweep(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('automailer:campaigns_updated', onScheduleChanged);
    window.addEventListener('storage', onScheduleChanged);
    window.addEventListener('automailer:sweep_now', onSweepNow);

    return () => {
      disposed = true;
      if (worker) {
        worker.terminate();
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
      if (fallbackInterval) clearInterval(fallbackInterval);
      if (fallbackExactTimer) clearTimeout(fallbackExactTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('automailer:campaigns_updated', onScheduleChanged);
      window.removeEventListener('storage', onScheduleChanged);
      window.removeEventListener('automailer:sweep_now', onSweepNow);
    };
  }, []);

  return null;
}
