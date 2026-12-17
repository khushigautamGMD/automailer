import { Campaign, Contact, UserProfile } from '@/types';

export function getCachedSmtpProfile(userEmail?: string): Partial<UserProfile> | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    const raw =
      (cleanEmail ? localStorage.getItem(`automailer_smtp_settings_${cleanEmail}`) : null) ||
      localStorage.getItem('automailer_smtp_settings');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    const profile = parsed?.profile || {};
    const accounts = Array.isArray(parsed?.smtp_accounts) ? parsed.smtp_accounts : profile.smtp_accounts;
    if (!profile.smtp_user && !profile.smtp_pass && (!accounts || accounts.length === 0)) {
      return undefined;
    }
    return {
      smtp_host: profile.smtp_host,
      smtp_port: profile.smtp_port,
      smtp_user: profile.smtp_user,
      smtp_pass: profile.smtp_pass,
      smtp_accounts: accounts || [],
      sender_name: profile.sender_name,
      reply_to_email: profile.reply_to_email,
      resend_api_key: profile.resend_api_key,
    };
  } catch {
    return undefined;
  }
}

export function getCachedContactsForLists(listIds: string[], userEmail?: string): Contact[] {
  if (typeof window === 'undefined' || listIds.length === 0) return [];
  try {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    const raw =
      (cleanEmail ? localStorage.getItem(`automailer_contacts_${cleanEmail}`) : null) ||
      localStorage.getItem('automailer_contacts');
    if (!raw) return [];
    const parsed: Contact[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const wanted = new Set(listIds.filter(Boolean));
    return parsed.filter((c) => c && c.email && (!c.list_id || wanted.has(c.list_id)));
  } catch {
    return [];
  }
}

export function mergeServerCampaignsToLocalStorage(serverCampaigns: Campaign[]) {
  if (typeof window === 'undefined' || !Array.isArray(serverCampaigns) || serverCampaigns.length === 0) {
    return;
  }
  try {
    const raw = localStorage.getItem('automailer_campaigns');
    const localList: Campaign[] = raw ? JSON.parse(raw) : [];
    const map = new Map<string, Campaign>();
    for (const c of localList) {
      if (c && c.id) map.set(c.id, c);
    }
    for (const c of serverCampaigns) {
      if (c && c.id) {
        const prev = map.get(c.id);
        map.set(c.id, prev ? { ...prev, ...c } : c);
      }
    }
    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
    localStorage.setItem('automailer_campaigns', JSON.stringify(merged));
  } catch {}
}
