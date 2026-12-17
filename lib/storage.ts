import fs from 'fs';
import path from 'path';
import { Campaign, ContactList, Contact, EmailTemplate, EmailLog, UserProfile, SmtpAccount } from '@/types';

const DEFAULT_SMTP_ACCOUNTS: SmtpAccount[] = [];

// Clean initial production profile state
const DEFAULT_PROFILE: UserProfile = {
  id: 'usr-1',
  email: '',
  plan: 'demo',
  emails_sent_this_month: 0,
  full_name: '',
  company_name: '',
  sender_name: '',
  reply_to_email: '',
  resend_api_key: '',
  smtp_host: 'smtp.gmail.com',
  smtp_port: 587,
  smtp_user: '',
  smtp_pass: '',
  smtp_accounts: DEFAULT_SMTP_ACCOUNTS,
  enable_rotation: true,
  default_rate_limit: 50,
  email_signature: '',
};

const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: 'tpl-primary-inbox-direct',
    name: '🎯 1-to-1 Conversational (Primary Inbox Optimized)',
    subject: 'Quick question regarding {{company}}',
    preview_text: 'Short follow-up for your team',
    category: 'Cold Outreach',
    variables: ['firstname', 'lastname', 'company', 'email'],
    created_at: new Date().toISOString(),
    body_html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 15px; color: #1e293b; line-height: 1.6;">
  <p>Hi {{firstname}},</p>
  <p>I hope you are having a productive week at {{company}}.</p>
  <p>I am reaching out to share how our digital solutions and campaign automation can help your team scale operations faster.</p>
  <p>You can check out our overview and case studies here: <a href="https://growmoredigitally.in" target="_blank" style="color: #2563eb; text-decoration: underline;">https://growmoredigitally.in</a></p>
  <p>Would you have 5 minutes for a quick chat sometime this week?</p>
  <br>
  <p>Best regards,<br><strong>Rahul Goswami</strong><br><span style="color: #64748b; font-size: 13px;">GrowMore Digitally</span></p>
</div>`,
  },
  {
    id: 'tpl-affiliate-review',
    name: 'Product Review & Feature Breakdown',
    subject: 'Honest Breakdown: Is {{company}} missing out on this tool?',
    preview_text: 'Complete breakdown and live feature overview inside',
    category: 'Product Outreach',
    variables: ['firstname', 'lastname', 'company', 'email'],
    created_at: new Date().toISOString(),
    body_html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; color: #1e293b; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
  <div style="text-align: center; margin-bottom: 24px;">
    <span style="background-color: #dbeafe; color: #1d4ed8; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 9999px; text-transform: uppercase;">Software Review</span>
    <h2 style="color: #0f172a; font-size: 24px; font-weight: 800; margin-top: 16px;">Hello {{firstname}},</h2>
    <p style="font-size: 15px; color: #64748b;">Here is our overview for team members at <strong>{{company}}</strong>.</p>
  </div>

  <div style="font-size: 15px; line-height: 1.7; color: #334155; margin-bottom: 24px;">
    <p>If you have been looking for an automated system to scale operations at <strong>{{company}}</strong>, this tool is a game changer.</p>
    
    <div style="background-color: #f8fafc; border-left: 4px solid #2563eb; padding: 20px; margin: 20px 0; border-radius: 0 12px 12px 0;">
      <h3 style="margin-top: 0; color: #2563eb; font-size: 18px;">🔥 Why This Tool Beats The Competition</h3>
      <ul style="margin: 0; padding-left: 20px;">
        <li>⚡ 10x Faster Workflow Execution</li>
        <li>⚡ Automated Lead Nurturing & Instant Follow-ups</li>
        <li>⚡ Zero Technical Setup Required</li>
      </ul>
    </div>
  </div>

  <div style="text-align: center; margin: 32px 0;">
    <a href="https://yourlink.com" target="_blank" style="background-color: #2563eb; color: #ffffff; padding: 14px 32px; border-radius: 10px; text-decoration: none; font-size: 16px; font-weight: 700; display: inline-block;">
      👉 Read Full Overview & Get Access
    </a>
  </div>

  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 32px 0 16px 0;" />
  <p style="font-size: 13px; color: #94a3b8; text-align: center;">Automated Outreach • Sent to {{email}}</p>
</div>`,
  },
  {
    id: 'tpl-digital-product-personalized',
    name: 'Personalized Product Launch & Recipient Details',
    subject: 'Exclusive Access & Recipient Details for {{firstname}} {{lastname}} at {{company}}',
    preview_text: 'Your personalized product access and details',
    category: 'Product Sales',
    variables: ['firstname', 'lastname', 'company', 'email', 'phone'],
    created_at: new Date().toISOString(),
    body_html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px 24px; color: #1e293b; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
  
  <div style="text-align: center; margin-bottom: 24px;">
    <span style="background-color: #dbeafe; color: #1d4ed8; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 9999px; text-transform: uppercase;">Exclusive Release</span>
    <h2 style="color: #0f172a; font-size: 24px; font-weight: 800; margin-top: 16px; margin-bottom: 8px;">Hello {{firstname}} {{lastname}},</h2>
  </div>

  <div style="font-size: 15px; line-height: 1.7; color: #334155; margin-bottom: 24px;">
    <p>We are thrilled to present our flagship solution customized specifically for you and your team at <strong>{{company}}</strong>!</p>
    
    <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 20px 0;">
      <h4 style="margin-top: 0; color: #0f172a; font-size: 15px; font-weight: 700; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 12px;">👤 Recipient Profile Details</h4>
      
      <table style="width: 100%; font-size: 14px; color: #334155; border-collapse: collapse;">
        <tr>
          <td style="padding: 4px 0; font-weight: 600; color: #64748b; width: 140px;">Full Name:</td>
          <td style="padding: 4px 0; font-weight: 700; color: #0f172a;">{{firstname}} {{lastname}}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; font-weight: 600; color: #64748b;">Company:</td>
          <td style="padding: 4px 0; font-weight: 700; color: #0f172a;">{{company}}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; font-weight: 600; color: #64748b;">Registered Email:</td>
          <td style="padding: 4px 0; font-weight: 700; color: #2563eb;">{{email}}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; font-weight: 600; color: #64748b;">Contact Phone:</td>
          <td style="padding: 4px 0; font-weight: 700; color: #0f172a;">{{phone}}</td>
        </tr>
      </table>
    </div>
  </div>

  <div style="text-align: center; margin: 32px 0;">
    <a href="https://yourproductlink.com" target="_blank" style="background-color: #2563eb; color: #ffffff; padding: 14px 32px; border-radius: 10px; text-decoration: none; font-size: 16px; font-weight: 700; display: inline-block;">
      👉 Access Solution Now
    </a>
  </div>

  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 32px 0 16px 0;" />
  <p style="font-size: 13px; color: #94a3b8; text-align: center; margin: 0;">
    Sent to {{email}} • Unsubscribe by replying to this email.
  </p>
</div>`,
  },
];

const DEFAULT_LISTS: ContactList[] = [];
const DEFAULT_CONTACTS: Contact[] = [];
const DEFAULT_CAMPAIGNS: Campaign[] = [];

function getDataFilePath(): string {
  try {
    // On Vercel / AWS Lambda serverless functions, /tmp is the only writable filesystem directory
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      return path.join('/tmp', 'automailer-store.json');
    }
    const cwd = process.cwd();
    // 1. If running inside automailer-main folder
    if (fs.existsSync(path.join(cwd, 'package.json'))) {
      return path.join(cwd, 'data', 'store.json');
    }
    // 2. If running from parent directory
    if (fs.existsSync(path.join(cwd, 'automailer-main', 'package.json'))) {
      return path.join(cwd, 'automailer-main', 'data', 'store.json');
    }
    return path.join(cwd, 'data', 'store.json');
  } catch {
    return path.join(process.cwd(), 'data', 'store.json');
  }
}

interface GlobalStoreState {
  profile: UserProfile;
  profiles: Record<string, UserProfile>;
  templates: EmailTemplate[];
  lists: ContactList[];
  contacts: Contact[];
  userLists?: Record<string, ContactList[]>;
  userContacts?: Record<string, Contact[]>;
  userCampaigns?: Record<string, Campaign[]>;
  campaigns: Campaign[];
  logs: EmailLog[];
}

function loadFromDisk(): GlobalStoreState {
  try {
    const filePath = getDataFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (raw && raw.trim().length > 0) {
        const parsed = JSON.parse(raw);
        return {
          profile: { ...DEFAULT_PROFILE, ...(parsed.profile || {}) },
          profiles: parsed.profiles || {},
          templates: parsed.templates || DEFAULT_TEMPLATES,
          lists: parsed.lists || DEFAULT_LISTS,
          contacts: parsed.contacts || DEFAULT_CONTACTS,
          userLists: parsed.userLists || {},
          userContacts: parsed.userContacts || {},
          userCampaigns: parsed.userCampaigns || {},
          campaigns: parsed.campaigns || DEFAULT_CAMPAIGNS,
          logs: parsed.logs || [],
        };
      }
    }
  } catch (err) {
    console.error('[storage] Failed to load data from disk:', err);
  }
  return {
    profile: { ...DEFAULT_PROFILE },
    profiles: {},
    templates: [...DEFAULT_TEMPLATES],
    lists: [...DEFAULT_LISTS],
    contacts: [...DEFAULT_CONTACTS],
    userLists: {},
    userContacts: {},
    userCampaigns: {},
    campaigns: [...DEFAULT_CAMPAIGNS],
    logs: [],
  };
}

const globalForStore = globalThis as unknown as {
  __automailerGlobalStore?: GlobalStoreState;
};

let globalStore: GlobalStoreState =
  globalForStore.__automailerGlobalStore ||
  (globalForStore.__automailerGlobalStore = loadFromDisk());

function isCampaignJsonString(val?: string): boolean {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) || Boolean(parsed && Array.isArray(parsed.campaigns));
  } catch {
    return false;
  }
}

function saveToDisk(store: GlobalStoreState) {
  try {
    const filePath = getDataFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('[storage] Failed to save data to disk:', err);
  }
}

function syncFromDisk() {
  try {
    const filePath = getDataFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (raw && raw.trim().length > 0) {
        const parsed = JSON.parse(raw);
        if (parsed.profile) {
          globalStore.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
        }
        if (parsed.profiles) {
          globalStore.profiles = parsed.profiles;
        }
        if (parsed.templates) globalStore.templates = parsed.templates;
        if (parsed.lists) globalStore.lists = parsed.lists;
        if (parsed.contacts) globalStore.contacts = parsed.contacts;
        if (parsed.userLists) globalStore.userLists = parsed.userLists;
        if (parsed.userContacts) globalStore.userContacts = parsed.userContacts;
        if (parsed.userCampaigns) globalStore.userCampaigns = parsed.userCampaigns;
        if (parsed.campaigns) globalStore.campaigns = parsed.campaigns;
        if (parsed.logs) globalStore.logs = parsed.logs;
      }
    }
  } catch {}
}

export const localStore = {
  getProfile: (email?: string) => {
    syncFromDisk();
    if (email && email.trim()) {
      const key = email.trim().toLowerCase();
      if (!globalStore.profiles) globalStore.profiles = {};
      if (globalStore.profiles[key]) {
        return { ...DEFAULT_PROFILE, ...globalStore.profiles[key] };
      }
    }
    return globalStore.profile;
  },
  updateProfile: (updated: Partial<UserProfile>, email?: string) => {
    syncFromDisk();
    const userEmail = (email || updated.email || globalStore.profile.email || '').trim().toLowerCase();
    if (!globalStore.profiles) globalStore.profiles = {};
    const sanitizedUpdated = { ...updated };
    if (userEmail) {
      const existingProfile = globalStore.profiles[userEmail] || DEFAULT_PROFILE;
      // Protect campaign JSON stored in email_signature from being wiped by settings saves
      if (
        sanitizedUpdated.email_signature !== undefined &&
        !isCampaignJsonString(sanitizedUpdated.email_signature) &&
        isCampaignJsonString(existingProfile.email_signature)
      ) {
        delete sanitizedUpdated.email_signature;
      }
      globalStore.profiles[userEmail] = {
        ...existingProfile,
        ...sanitizedUpdated,
        email: userEmail,
      };
    }
    const globalPatch = { ...sanitizedUpdated };
    if (
      globalPatch.email_signature !== undefined &&
      !isCampaignJsonString(globalPatch.email_signature) &&
      isCampaignJsonString(globalStore.profile.email_signature)
    ) {
      delete globalPatch.email_signature;
    }
    globalStore.profile = { ...globalStore.profile, ...globalPatch };
    saveToDisk(globalStore);
    return userEmail && globalStore.profiles[userEmail] ? globalStore.profiles[userEmail] : globalStore.profile;
  },
  incrementEmailsSent: (count: number = 1, email?: string) => {
    syncFromDisk();
    const current = globalStore.profile.emails_sent_this_month || 0;
    globalStore.profile.emails_sent_this_month = current + count;
    if (email && email.trim()) {
      const key = email.trim().toLowerCase();
      if (!globalStore.profiles) globalStore.profiles = {};
      if (!globalStore.profiles[key]) {
        globalStore.profiles[key] = { ...DEFAULT_PROFILE, email: key };
      }
      globalStore.profiles[key].emails_sent_this_month =
        (globalStore.profiles[key].emails_sent_this_month || 0) + count;
    }
    saveToDisk(globalStore);
    return globalStore.profile.emails_sent_this_month;
  },

  getTemplates: () => {
    syncFromDisk();
    return globalStore.templates;
  },
  addTemplate: (tpl: Omit<EmailTemplate, 'id' | 'created_at'>) => {
    syncFromDisk();
    const newTpl: EmailTemplate = {
      ...tpl,
      id: `tpl-${Date.now()}`,
      created_at: new Date().toISOString(),
    };
    globalStore.templates.unshift(newTpl);
    saveToDisk(globalStore);
    return newTpl;
  },
  deleteTemplate: (id: string) => {
    syncFromDisk();
    globalStore.templates = globalStore.templates.filter((t) => t.id !== id);
    saveToDisk(globalStore);
  },

  getLists: (userEmail?: string) => {
    syncFromDisk();
    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (!globalStore.userLists) globalStore.userLists = {};
      if (globalStore.userLists[key] && globalStore.userLists[key].length > 0) {
        return globalStore.userLists[key];
      }
    }
    return globalStore.lists;
  },
  addList: (list: { name: string; description?: string; tags?: string[] }, userEmail?: string) => {
    syncFromDisk();
    const newList: ContactList = {
      id: `lst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: list.name,
      description: list.description,
      tags: list.tags || [],
      total_contacts: 0,
      created_at: new Date().toISOString(),
    };
    globalStore.lists.unshift(newList);

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (!globalStore.userLists) globalStore.userLists = {};
      if (!globalStore.userLists[key]) globalStore.userLists[key] = [];
      globalStore.userLists[key].unshift(newList);
    }

    saveToDisk(globalStore);
    return newList;
  },
  upsertList: (list: ContactList, userEmail?: string) => {
    syncFromDisk();
    if (!list || !list.id) return list;
    const gIdx = globalStore.lists.findIndex((l) => l.id === list.id);
    if (gIdx === -1) {
      globalStore.lists.unshift(list);
    } else {
      globalStore.lists[gIdx] = { ...globalStore.lists[gIdx], ...list };
    }

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (!globalStore.userLists) globalStore.userLists = {};
      if (!globalStore.userLists[key]) globalStore.userLists[key] = [];
      const uIdx = globalStore.userLists[key].findIndex((l) => l.id === list.id);
      if (uIdx === -1) {
        globalStore.userLists[key].unshift(list);
      } else {
        globalStore.userLists[key][uIdx] = { ...globalStore.userLists[key][uIdx], ...list };
      }
    }

    saveToDisk(globalStore);
    return list;
  },
  deleteList: (id: string, userEmail?: string) => {
    syncFromDisk();
    globalStore.lists = globalStore.lists.filter((l) => l.id !== id);
    globalStore.contacts = globalStore.contacts.filter((c) => c.list_id !== id);

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (globalStore.userLists?.[key]) {
        globalStore.userLists[key] = globalStore.userLists[key].filter((l) => l.id !== id);
      }
      if (globalStore.userContacts?.[key]) {
        globalStore.userContacts[key] = globalStore.userContacts[key].filter((c) => c.list_id !== id);
      }
    }

    saveToDisk(globalStore);
  },

  getContacts: (userEmailOrListId?: string, optionalListId?: string) => {
    syncFromDisk();
    let email: string | undefined;
    let listId: string | undefined;

    if (userEmailOrListId && userEmailOrListId.includes('@')) {
      email = userEmailOrListId.trim().toLowerCase();
      listId = optionalListId;
    } else {
      listId = userEmailOrListId;
    }

    // 1. Direct match by email if specified
    if (email && globalStore.userContacts?.[email] && globalStore.userContacts[email].length > 0) {
      if (!listId || listId === 'all') return globalStore.userContacts[email];
      const filtered = globalStore.userContacts[email].filter((c) => c.list_id === listId);
      if (filtered.length > 0) return filtered;
    }

    // 2. Check globalStore.contacts
    if (globalStore.contacts && globalStore.contacts.length > 0) {
      if (!listId || listId === 'all') return globalStore.contacts;
      const filtered = globalStore.contacts.filter((c) => c.list_id === listId);
      if (filtered.length > 0) return filtered;
    }

    // 3. Fallback: Search across all userContacts stores for this listId
    if (listId && listId !== 'all' && globalStore.userContacts) {
      for (const userKey of Object.keys(globalStore.userContacts)) {
        const matches = (globalStore.userContacts[userKey] || []).filter((c) => c.list_id === listId);
        if (matches.length > 0) return matches;
      }
    }

    return [];
  },
  addContacts: (listId: string, newContacts: Omit<Contact, 'id' | 'list_id' | 'created_at'>[], userEmail?: string) => {
    syncFromDisk();
    const created: Contact[] = newContacts.map((c, idx) => ({
      ...c,
      id: `cnt-${Date.now()}-${idx}`,
      list_id: listId,
      created_at: new Date().toISOString(),
    }));
    globalStore.contacts = [...created, ...globalStore.contacts];

    const list = globalStore.lists.find((l) => l.id === listId);
    if (list) {
      list.total_contacts = (list.total_contacts || 0) + created.length;
    }

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (!globalStore.userContacts) globalStore.userContacts = {};
      if (!globalStore.userContacts[key]) globalStore.userContacts[key] = [];
      globalStore.userContacts[key] = [...created, ...globalStore.userContacts[key]];

      if (!globalStore.userLists) globalStore.userLists = {};
      if (globalStore.userLists[key]) {
        const uList = globalStore.userLists[key].find((l) => l.id === listId);
        if (uList) uList.total_contacts = (uList.total_contacts || 0) + created.length;
      }
    }

    saveToDisk(globalStore);
    return created;
  },
  deleteContact: (id: string, userEmail?: string) => {
    syncFromDisk();
    const contact = globalStore.contacts.find((c) => c.id === id);
    if (contact) {
      globalStore.contacts = globalStore.contacts.filter((c) => c.id !== id);
      const list = globalStore.lists.find((l) => l.id === contact.list_id);
      if (list && list.total_contacts > 0) {
        list.total_contacts -= 1;
      }
    }

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (globalStore.userContacts?.[key]) {
        const uContact = globalStore.userContacts[key].find((c) => c.id === id);
        globalStore.userContacts[key] = globalStore.userContacts[key].filter((c) => c.id !== id);
        if (uContact && globalStore.userLists?.[key]) {
          const uList = globalStore.userLists[key].find((l) => l.id === uContact.list_id);
          if (uList && uList.total_contacts > 0) uList.total_contacts -= 1;
        }
      }
    }

    saveToDisk(globalStore);
  },
  upsertContacts: (listId: string, incoming: Contact[], userEmail?: string) => {
    syncFromDisk();
    if (!Array.isArray(incoming) || incoming.length === 0) return [];

    const mergeInto = (target: Contact[], items: Contact[]): Contact[] => {
      const map = new Map<string, Contact>();
      for (const c of target) {
        if (c) map.set(c.id || `${c.list_id}:${c.email.toLowerCase()}`, c);
      }
      const added: Contact[] = [];
      for (const raw of items) {
        const c: Contact = {
          ...raw,
          id: raw.id || `cnt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          list_id: raw.list_id || listId,
          created_at: raw.created_at || new Date().toISOString(),
        };
        const dedupKey = c.id;
        const emailDup = target.some(
          (x) => (x.list_id || listId) === c.list_id && x.email.toLowerCase() === c.email.toLowerCase()
        );
        if (!map.has(dedupKey) && !emailDup) {
          map.set(dedupKey, c);
          added.push(c);
        }
      }
      return [...added, ...target];
    };

    globalStore.contacts = mergeInto(globalStore.contacts, incoming);

    const recomputeListCounts = (listsArr: ContactList[] | undefined, contactsArr: Contact[]) => {
      if (!Array.isArray(listsArr)) return;
      const targetIds = new Set(incoming.map((c) => c.list_id || listId));
      for (const l of listsArr) {
        if (targetIds.has(l.id)) {
          l.total_contacts = contactsArr.filter((c) => c.list_id === l.id).length;
        }
      }
    };

    recomputeListCounts(globalStore.lists, globalStore.contacts);

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (!globalStore.userContacts) globalStore.userContacts = {};
      if (!globalStore.userContacts[key]) globalStore.userContacts[key] = [];
      globalStore.userContacts[key] = mergeInto(globalStore.userContacts[key], incoming);
      recomputeListCounts(globalStore.userLists?.[key], globalStore.userContacts[key]);
    }

    saveToDisk(globalStore);
    return incoming;
  },
  syncUserContacts: (userEmail: string, lists: ContactList[], contacts: Contact[]) => {
    syncFromDisk();
    if (!userEmail || !userEmail.trim()) return;
    const key = userEmail.trim().toLowerCase();
    if (!globalStore.userLists) globalStore.userLists = {};
    if (!globalStore.userContacts) globalStore.userContacts = {};
    if (lists.length > 0 || !globalStore.userLists[key]) {
      globalStore.userLists[key] = lists;
    }
    if (contacts.length > 0 || !globalStore.userContacts[key]) {
      globalStore.userContacts[key] = contacts;
    }
    if (globalStore.lists.length === 0 && lists.length > 0) {
      globalStore.lists = lists;
    }
    if (globalStore.contacts.length === 0 && contacts.length > 0) {
      globalStore.contacts = contacts;
    }
    saveToDisk(globalStore);
  },

  getCampaigns: (userEmail?: string) => {
    syncFromDisk();
    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      const map = new Map<string, Campaign>();
      if (globalStore.userCampaigns?.[key]) {
        for (const c of globalStore.userCampaigns[key]) {
          if (c && c.id) map.set(c.id, c);
        }
      }
      for (const c of globalStore.campaigns) {
        if (c && c.user_email && c.user_email.toLowerCase() === key) {
          map.set(c.id, { ...(map.get(c.id) || {}), ...c });
        }
      }
      if (map.size > 0) return Array.from(map.values());
    }

    // When no email is passed (e.g. background scheduler engine), aggregate all campaigns across global and users!
    const allMap = new Map<string, Campaign>();
    if (globalStore.campaigns) {
      for (const c of globalStore.campaigns) {
        if (c && c.id) allMap.set(c.id, c);
      }
    }
    if (globalStore.userCampaigns) {
      for (const userKey of Object.keys(globalStore.userCampaigns)) {
        for (const c of (globalStore.userCampaigns[userKey] || [])) {
          if (c && c.id) {
            allMap.set(c.id, { ...(allMap.get(c.id) || {}), ...c });
          }
        }
      }
    }
    return Array.from(allMap.values());
  },
  getAllScheduledCampaigns: () => {
    syncFromDisk();
    const all = localStore.getCampaigns();
    return all.filter((c) => c.status === 'scheduled');
  },
  resetCampaignLogsForRerun: (campaignId: string) => {
    syncFromDisk();
    // Clear logs for this campaign so all contacts receive fresh dispatch
    globalStore.logs = globalStore.logs.filter((l) => l.campaign_id !== campaignId);
    saveToDisk(globalStore);
  },
  getCampaign: (id: string) => {
    syncFromDisk();
    const found = globalStore.campaigns.find((c) => c.id === id);
    if (found) return found;
    if (globalStore.userCampaigns) {
      for (const key of Object.keys(globalStore.userCampaigns)) {
        const uFound = globalStore.userCampaigns[key].find((c) => c.id === id);
        if (uFound) return uFound;
      }
    }
    return undefined;
  },
  addCampaign: (campaign: Omit<Campaign, 'id' | 'created_at' | 'sent_count' | 'failed_count' | 'open_count' | 'click_count' | 'bounced_count' | 'unsubscribed_count'>) => {
    syncFromDisk();
    const newCmp: Campaign = {
      ...campaign,
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
      sent_count: 0,
      failed_count: 0,
      open_count: 0,
      click_count: 0,
      bounced_count: 0,
      unsubscribed_count: 0,
    };
    globalStore.campaigns.unshift(newCmp);

    if (newCmp.user_email && newCmp.user_email.trim()) {
      const key = newCmp.user_email.trim().toLowerCase();
      if (!globalStore.userCampaigns) globalStore.userCampaigns = {};
      if (!globalStore.userCampaigns[key]) globalStore.userCampaigns[key] = [];
      globalStore.userCampaigns[key].unshift(newCmp);
    }

    saveToDisk(globalStore);
    return newCmp;
  },
  upsertCampaign: (incoming: Campaign, userEmail?: string) => {
    syncFromDisk();
    if (!incoming || !incoming.id) return incoming;
    const mergeSafe = (existing: Campaign | undefined, next: Campaign): Campaign => {
      if (!existing) return next;
      // Preserve progressed state & higher counters rather than regressing from stale cache
      const terminalOrActive = new Set(['completed', 'cancelled', 'paused', 'sending']);
      const keepExistingStatus =
        terminalOrActive.has(existing.status) &&
        (next.status === 'scheduled' || next.status === 'draft');
      return {
        ...existing,
        ...next,
        status: keepExistingStatus ? existing.status : next.status,
        sent_count: Math.max(existing.sent_count || 0, next.sent_count || 0),
        failed_count: Math.max(existing.failed_count || 0, next.failed_count || 0),
      };
    };

    const gIdx = globalStore.campaigns.findIndex((c) => c.id === incoming.id);
    const merged = mergeSafe(gIdx !== -1 ? globalStore.campaigns[gIdx] : undefined, incoming);
    if (gIdx === -1) {
      globalStore.campaigns.unshift(merged);
    } else {
      globalStore.campaigns[gIdx] = merged;
    }

    const emailKey = (userEmail || incoming.user_email || '').trim().toLowerCase();
    if (emailKey) {
      if (!globalStore.userCampaigns) globalStore.userCampaigns = {};
      if (!globalStore.userCampaigns[emailKey]) globalStore.userCampaigns[emailKey] = [];
      const uIdx = globalStore.userCampaigns[emailKey].findIndex((c) => c.id === incoming.id);
      if (uIdx === -1) {
        globalStore.userCampaigns[emailKey].unshift(merged);
      } else {
        globalStore.userCampaigns[emailKey][uIdx] = mergeSafe(globalStore.userCampaigns[emailKey][uIdx], merged);
      }
    }

    saveToDisk(globalStore);
    return merged;
  },
  updateCampaign: (id: string, updates: Partial<Campaign>) => {
    syncFromDisk();
    let updatedCampaign: Campaign | null = null;
    const idx = globalStore.campaigns.findIndex((c) => c.id === id);
    if (idx !== -1) {
      globalStore.campaigns[idx] = { ...globalStore.campaigns[idx], ...updates };
      updatedCampaign = globalStore.campaigns[idx];
    }
    if (globalStore.userCampaigns) {
      for (const key of Object.keys(globalStore.userCampaigns)) {
        const uIdx = globalStore.userCampaigns[key].findIndex((c) => c.id === id);
        if (uIdx !== -1) {
          globalStore.userCampaigns[key][uIdx] = { ...globalStore.userCampaigns[key][uIdx], ...updates };
          if (!updatedCampaign) updatedCampaign = globalStore.userCampaigns[key][uIdx];
        }
      }
    }
    saveToDisk(globalStore);
    return updatedCampaign;
  },
  syncUserCampaigns: (userEmail: string, campaigns: Campaign[]) => {
    syncFromDisk();
    if (!userEmail || !userEmail.trim() || !Array.isArray(campaigns)) return;
    for (const c of campaigns) {
      if (c && c.id) {
        localStore.upsertCampaign(c, userEmail);
      }
    }
  },
  deleteCampaign: (id: string, userEmail?: string) => {
    syncFromDisk();
    globalStore.campaigns = globalStore.campaigns.filter((c) => c.id !== id);
    globalStore.logs = globalStore.logs.filter((l) => l.campaign_id !== id);

    if (userEmail && userEmail.trim()) {
      const key = userEmail.trim().toLowerCase();
      if (globalStore.userCampaigns?.[key]) {
        globalStore.userCampaigns[key] = globalStore.userCampaigns[key].filter((c) => c.id !== id);
      }
    }

    saveToDisk(globalStore);
  },

  getLogs: (campaignId: string) => {
    syncFromDisk();
    return globalStore.logs.filter((l) => l.campaign_id === campaignId);
  },
  addLog: (log: Omit<EmailLog, 'id' | 'created_at'>) => {
    syncFromDisk();
    const newLog: EmailLog = {
      ...log,
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      created_at: new Date().toISOString(),
    };
    globalStore.logs.unshift(newLog);
    saveToDisk(globalStore);
    return newLog;
  },
};
