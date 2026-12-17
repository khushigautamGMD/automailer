import { Campaign, Contact, ContactList, UserProfile } from '@/types';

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

export function getCachedListsAndContacts(userEmail?: string): {
  lists: ContactList[];
  contacts: Contact[];
} {
  if (typeof window === 'undefined') return { lists: [], contacts: [] };
  try {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    const listsRaw =
      (cleanEmail ? localStorage.getItem(`automailer_lists_${cleanEmail}`) : null) ||
      localStorage.getItem('automailer_lists');
    const contactsRaw =
      (cleanEmail ? localStorage.getItem(`automailer_contacts_${cleanEmail}`) : null) ||
      localStorage.getItem('automailer_contacts');

    const lists = listsRaw ? JSON.parse(listsRaw) : [];
    const contacts = contactsRaw ? JSON.parse(contactsRaw) : [];
    return {
      lists: Array.isArray(lists) ? lists : [],
      contacts: Array.isArray(contacts) ? contacts : [],
    };
  } catch {
    return { lists: [], contacts: [] };
  }
}

export function saveListsAndContactsToCache(
  userEmail: string | undefined,
  lists: ContactList[],
  contacts: Contact[]
) {
  if (typeof window === 'undefined') return;
  try {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    const listsStr = JSON.stringify(lists);
    const contactsStr = JSON.stringify(contacts);
    if (cleanEmail) {
      localStorage.setItem(`automailer_lists_${cleanEmail}`, listsStr);
      localStorage.setItem(`automailer_contacts_${cleanEmail}`, contactsStr);
    }
    localStorage.setItem('automailer_lists', listsStr);
    localStorage.setItem('automailer_contacts', contactsStr);
  } catch {}
}

export function mergeListsAndContacts(
  primaryLists: ContactList[],
  fallbackLists: ContactList[],
  primaryContacts: Contact[],
  fallbackContacts: Contact[]
): { lists: ContactList[]; contacts: Contact[] } {
  // Deduplicate contacts by id first, then by (list_id + lowercased email)
  const contactList: Contact[] = [];
  const seenIds = new Set<string>();
  const seenListEmails = new Set<string>();

  for (const c of [...primaryContacts, ...fallbackContacts]) {
    if (!c || !c.email) continue;
    const listEmailKey = `${c.list_id || ''}:${c.email.trim().toLowerCase()}`;
    if ((c.id && seenIds.has(c.id)) || seenListEmails.has(listEmailKey)) continue;
    if (c.id) seenIds.add(c.id);
    seenListEmails.add(listEmailKey);
    contactList.push(c);
  }

  const countsByList = new Map<string, number>();
  for (const c of contactList) {
    if (c.list_id) {
      countsByList.set(c.list_id, (countsByList.get(c.list_id) || 0) + 1);
    }
  }

  const listMap = new Map<string, ContactList>();
  for (const l of [...primaryLists, ...fallbackLists]) {
    if (!l || !l.id) continue;
    const existing = listMap.get(l.id);
    const computedCount = countsByList.get(l.id) ?? 0;
    const base = existing || l;
    listMap.set(l.id, {
      ...base,
      total_contacts: computedCount > 0 ? computedCount : (base.total_contacts || 0),
    });
  }

  const lists = Array.from(listMap.values()).sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  return { lists, contacts: contactList };
}

export function upsertListAndContactsToCache(
  userEmail: string | undefined,
  newList: ContactList | null | undefined,
  newContacts: Contact[],
  overrideLists?: ContactList[]
): { lists: ContactList[]; contacts: Contact[] } {
  const cached = getCachedListsAndContacts(userEmail);
  const incomingLists = [
    ...(newList ? [newList] : []),
    ...(Array.isArray(overrideLists) ? overrideLists : []),
  ];
  const merged = mergeListsAndContacts(
    incomingLists,
    cached.lists,
    newContacts,
    cached.contacts
  );
  saveListsAndContactsToCache(userEmail, merged.lists, merged.contacts);
  return merged;
}

export function removeListFromCache(
  userEmail: string | undefined,
  listId: string
): { lists: ContactList[]; contacts: Contact[] } {
  const cached = getCachedListsAndContacts(userEmail);
  const lists = cached.lists.filter((l) => l.id !== listId);
  const contacts = cached.contacts.filter((c) => c.list_id !== listId);
  saveListsAndContactsToCache(userEmail, lists, contacts);
  return { lists, contacts };
}
