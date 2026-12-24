import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, verifyPassword } from './auth.ts';
import { db } from './db.ts';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
] as const;

export interface LinkedUserRow {
  id: number;
  discord_id: string;
  discord_username: string;
  discord_global_name: string;
  discord_avatar: string;
  google_uid: string;
  google_email: string;
  google_name: string;
  google_avatar: string;
  privacy_pin_hash: string;
  dm_verified_until: string;
  pending_otp_hash: string;
  pending_otp_expires_at: string;
  encrypted_google_token?: string;
  google_token_updated_at?: string;
  google_token_expired?: number;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRow {
  id: number;
  owner_discord_id: string;
  service_name: string;
  plan_name: string;
  price: number;
  currency: string;
  billing_cycle: 'monthly' | 'yearly' | 'weekly';
  next_renewal_date: string;
  status: 'active' | 'paused' | 'cancelled';
  notes: string;
  card_id?: number | null;
  auto_cancel_date?: string;
  auto_cancel_triggered?: number;
  cancel_url?: string;
  created_at: string;
  updated_at: string;
  card_label?: string;
  card_last4?: string;
  card_brand?: string;
  card_status?: string;
}

export interface PaymentCardMasked {
  id: number;
  owner_discord_id: string;
  label: string;
  brand: string;
  last4: string;
  masked: string;
  exp_month: number;
  exp_year: number;
  auto_block_date: string;
  status: 'active' | 'blocked' | 'expired';
  auto_block_triggered: number;
  created_at: string;
  updated_at: string;
}

interface CachedGoogleToken {
  accessToken: string;
  googleEmail: string;
}

// Fast RAM lookup backed by AES-256-GCM encrypted column in SQLite linked_users (never browser storage)
const globalTokens = globalThis as typeof globalThis & {
  __workspaceGoogleTokens?: Map<string, CachedGoogleToken>;
};
const googleTokens = (globalTokens.__workspaceGoogleTokens ??= new Map());

let fallbackEphemeralVaultKey: Buffer | null = null;

function getServerVaultKey(salt: string): Buffer {
  const envSecret =
    process.env.CARD_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.DISCORD_CLIENT_SECRET?.trim() ||
    process.env.DISCORD_BOT_TOKEN?.trim() ||
    process.env.GEMINI_API_KEY?.trim();
  if (envSecret && envSecret.length >= 12) {
    return crypto.scryptSync(envSecret, salt, 32);
  }
  if (!fallbackEphemeralVaultKey) {
    fallbackEphemeralVaultKey = crypto.randomBytes(32);
  }
  return fallbackEphemeralVaultKey;
}

export function encryptVaultText(plainText: string, salt: string): string {
  const key = getServerVaultKey(salt);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptVaultText(payload: string, salt: string): string | null {
  try {
    const parts = payload.split(':');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    const key = getServerVaultKey(salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function getFirebaseClientConfig(): Record<string, unknown> | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function upsertDiscordLinkedUser(profile: {
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string;
}): LinkedUserRow {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO linked_users (
       discord_id, discord_username, discord_global_name, discord_avatar, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET
       discord_username = excluded.discord_username,
       discord_global_name = excluded.discord_global_name,
       discord_avatar = excluded.discord_avatar,
       updated_at = excluded.updated_at`
  ).run(profile.discordId, profile.username, profile.globalName, profile.avatarUrl, now, now);

  return db
    .prepare('SELECT * FROM linked_users WHERE discord_id = ?')
    .get(profile.discordId) as LinkedUserRow;
}

export function getLinkedUserByDiscordId(discordId: string): LinkedUserRow | null {
  const row = db
    .prepare('SELECT * FROM linked_users WHERE discord_id = ?')
    .get(discordId) as LinkedUserRow | undefined;
  return row ?? null;
}

export function linkGoogleToDiscordUser(
  discordId: string,
  googleProfile: {
    uid: string;
    email: string;
    name: string;
    avatar: string;
  },
  accessToken: string
): LinkedUserRow {
  const now = new Date().toISOString();
  const encryptedToken = encryptVaultText(accessToken, 'starvice-google-token-v1');
  db.prepare(
    `UPDATE linked_users
     SET google_uid = ?, google_email = ?, google_name = ?, google_avatar = ?,
         encrypted_google_token = ?, google_token_updated_at = ?, google_token_expired = 0,
         updated_at = ?
     WHERE discord_id = ?`
  ).run(
    googleProfile.uid,
    googleProfile.email,
    googleProfile.name,
    googleProfile.avatar,
    encryptedToken,
    now,
    now,
    discordId
  );

  googleTokens.set(discordId, {
    accessToken,
    googleEmail: googleProfile.email,
  });

  return db
    .prepare('SELECT * FROM linked_users WHERE discord_id = ?')
    .get(discordId) as LinkedUserRow;
}

export function unlinkGoogleFromDiscordUser(discordId: string): void {
  googleTokens.delete(discordId);
  db.prepare(
    `UPDATE linked_users
     SET google_uid = '', google_email = '', google_name = '', google_avatar = '',
         encrypted_google_token = '', google_token_updated_at = '', google_token_expired = 0,
         updated_at = ?
     WHERE discord_id = ?`
  ).run(new Date().toISOString(), discordId);
  db.prepare('DELETE FROM gmail_messages_cache WHERE owner_discord_id = ?').run(discordId);
}

export function invalidateGoogleWorkspaceToken(discordId: string): void {
  googleTokens.delete(discordId);
  try {
    db.prepare(
      `UPDATE linked_users
       SET encrypted_google_token = '', google_token_expired = 1, updated_at = ?
       WHERE discord_id = ?`
    ).run(new Date().toISOString(), discordId);
  } catch {
    // ignore
  }
}

export function getGoogleWorkspaceToken(discordId: string): string | null {
  const entry = googleTokens.get(discordId);
  if (entry?.accessToken) {
    return entry.accessToken;
  }

  try {
    const row = db
      .prepare(
        'SELECT google_email, encrypted_google_token, google_token_expired FROM linked_users WHERE discord_id = ?'
      )
      .get(discordId) as
      | { google_email: string; encrypted_google_token: string; google_token_expired: number }
      | undefined;
    if (!row || !row.encrypted_google_token || row.google_token_expired === 1) {
      return null;
    }
    const decrypted = decryptVaultText(row.encrypted_google_token, 'starvice-google-token-v1');
    if (!decrypted) {
      return null;
    }
    googleTokens.set(discordId, {
      accessToken: decrypted,
      googleEmail: row.google_email || '',
    });
    return decrypted;
  } catch {
    return null;
  }
}

export function setUserPrivacyPin(discordId: string, rawPin: string): void {
  const cleanPin = rawPin.trim();
  if (cleanPin.length < 4 || cleanPin.length > 32) {
    throw new Error('يجب أن يتكون رمز التحقق السري من 4 إلى 32 حرفاً أو رقماً.');
  }
  const hashed = hashPassword(cleanPin);
  db.prepare('UPDATE linked_users SET privacy_pin_hash = ?, updated_at = ? WHERE discord_id = ?').run(
    hashed,
    new Date().toISOString(),
    discordId
  );
}

export function isUserDmVerified(discordId: string): boolean {
  const user = getLinkedUserByDiscordId(discordId);
  if (!user || !user.dm_verified_until) return false;
  const exp = new Date(user.dm_verified_until).getTime();
  return Number.isFinite(exp) && exp > Date.now();
}

export function markUserDmVerified(discordId: string, minutes = 30): void {
  const until = new Date(Date.now() + minutes * 60 * 1000).toISOString();
  db.prepare(
    `UPDATE linked_users
     SET dm_verified_until = ?, pending_otp_hash = '', pending_otp_expires_at = '', updated_at = ?
     WHERE discord_id = ?`
  ).run(until, new Date().toISOString(), discordId);
}

export function createDmOtpChallenge(discordId: string): string {
  const otp = String(crypto.randomInt(100000, 999999));
  const hash = hashPassword(otp);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  db.prepare(
    `UPDATE linked_users
     SET pending_otp_hash = ?, pending_otp_expires_at = ?, updated_at = ?
     WHERE discord_id = ?`
  ).run(hash, expiresAt, new Date().toISOString(), discordId);
  return otp;
}

export function verifyUserIdentitySecret(discordId: string, secretInput: string): boolean {
  const user = getLinkedUserByDiscordId(discordId);
  if (!user) return false;
  const candidate = secretInput.trim();
  if (!candidate) return false;

  if (user.privacy_pin_hash && verifyPassword(candidate, user.privacy_pin_hash)) {
    markUserDmVerified(discordId, 30);
    return true;
  }

  if (user.pending_otp_hash && user.pending_otp_expires_at) {
    const exp = new Date(user.pending_otp_expires_at).getTime();
    if (Number.isFinite(exp) && exp > Date.now() && verifyPassword(candidate, user.pending_otp_hash)) {
      markUserDmVerified(discordId, 30);
      return true;
    }
  }

  return false;
}

export interface GmailSummaryItem {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export function saveGmailMessagesToCache(discordId: string, messages: GmailSummaryItem[]): void {
  if (!discordId || messages.length === 0) return;
  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO gmail_messages_cache (
       owner_discord_id, message_id, subject, sender, date_str, snippet, synced_at, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_discord_id, message_id) DO UPDATE SET
       subject = excluded.subject,
       sender = excluded.sender,
       date_str = excluded.date_str,
       snippet = excluded.snippet,
       synced_at = excluded.synced_at,
       sort_order = excluded.sort_order`
  );
  const tx = db.transaction((items: GmailSummaryItem[]) => {
    items.forEach((m, idx) => {
      upsert.run(discordId, m.id, m.subject, m.from, m.date, m.snippet, now, idx);
    });
    db.prepare(
      `DELETE FROM gmail_messages_cache
       WHERE owner_discord_id = ?
         AND message_id NOT IN (
           SELECT message_id FROM gmail_messages_cache
           WHERE owner_discord_id = ?
           ORDER BY synced_at DESC, sort_order ASC
           LIMIT 40
         )`
    ).run(discordId, discordId);
  });
  tx(messages);
}

export function saveGmailBodyToCache(
  discordId: string,
  messageId: string,
  msg: { subject: string; from: string; date: string; bodyText: string }
): void {
  if (!discordId || !messageId) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO gmail_messages_cache (
       owner_discord_id, message_id, subject, sender, date_str, snippet, body_text, synced_at, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(owner_discord_id, message_id) DO UPDATE SET
       subject = excluded.subject,
       sender = excluded.sender,
       date_str = excluded.date_str,
       body_text = excluded.body_text,
       synced_at = excluded.synced_at`
  ).run(
    discordId,
    messageId,
    msg.subject,
    msg.from,
    msg.date,
    msg.bodyText.slice(0, 220),
    msg.bodyText,
    now
  );
}

export function getCachedGmailMessages(
  discordId: string,
  maxResults = 10,
  query?: string
): { messages: GmailSummaryItem[]; syncedAt: string | null } {
  const rows = db
    .prepare(
      `SELECT message_id, subject, sender, date_str, snippet, body_text, synced_at
       FROM gmail_messages_cache
       WHERE owner_discord_id = ?
       ORDER BY synced_at DESC, sort_order ASC
       LIMIT 40`
    )
    .all(discordId) as Array<{
    message_id: string;
    subject: string;
    sender: string;
    date_str: string;
    snippet: string;
    body_text: string;
    synced_at: string;
  }>;

  if (rows.length === 0) return { messages: [], syncedAt: null };
  const syncedAt = rows[0].synced_at || null;
  const q = query?.trim().toLowerCase() || '';
  const filtered = q
    ? rows.filter((r) =>
        `${r.subject} ${r.sender} ${r.snippet} ${r.body_text}`.toLowerCase().includes(q)
      )
    : rows;

  return {
    messages: filtered.slice(0, Math.min(25, Math.max(1, maxResults))).map((r) => ({
      id: r.message_id,
      subject: r.subject,
      from: r.sender,
      date: r.date_str,
      snippet: r.snippet,
    })),
    syncedAt,
  };
}

export function getCachedGmailMessageBody(
  discordId: string,
  messageId: string
): { subject: string; from: string; date: string; bodyText: string; syncedAt: string } | null {
  const row = db
    .prepare(
      `SELECT subject, sender, date_str, snippet, body_text, synced_at
       FROM gmail_messages_cache
       WHERE owner_discord_id = ? AND message_id = ?`
    )
    .get(discordId, messageId) as
    | {
        subject: string;
        sender: string;
        date_str: string;
        snippet: string;
        body_text: string;
        synced_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    subject: row.subject,
    from: row.sender,
    date: row.date_str,
    bodyText: row.body_text || row.snippet,
    syncedAt: row.synced_at,
  };
}

export async function fetchLatestGmailMessages(
  accessToken: string,
  maxResults = 5,
  query?: string,
  ownerDiscordId?: string
): Promise<GmailSummaryItem[]> {
  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  listUrl.searchParams.set('maxResults', String(Math.min(25, Math.max(1, maxResults))));
  if (query?.trim()) {
    listUrl.searchParams.set('q', query.trim());
  }

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (listRes.status === 401) {
    throw new Error('GOOGLE_TOKEN_EXPIRED');
  }
  if (!listRes.ok) {
    const txt = await listRes.text().catch(() => '');
    throw new Error(`Gmail API error (${listRes.status}): ${txt.slice(0, 120)}`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages ?? []).slice(0, maxResults).map((m) => m.id);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (id): Promise<GmailSummaryItem | null> => {
      const msgUrl = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`);
      msgUrl.searchParams.set('format', 'metadata');
      msgUrl.searchParams.append('metadataHeaders', 'Subject');
      msgUrl.searchParams.append('metadataHeaders', 'From');
      msgUrl.searchParams.append('metadataHeaders', 'Date');

      const r = await fetch(msgUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!r.ok) return null;
      const msg = (await r.json()) as {
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      const headers = msg.payload?.headers ?? [];
      const getH = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        subject: getH('Subject') || '(بدون عنوان)',
        from: getH('From') || 'Unknown Sender',
        date: getH('Date') || '',
        snippet: (msg.snippet || '').slice(0, 220),
      };
    })
  );

  const items = details.filter((x): x is GmailSummaryItem => x !== null);
  if (ownerDiscordId && !query?.trim()) {
    saveGmailMessagesToCache(ownerDiscordId, items);
  }
  return items;
}

export async function fetchGmailMessageBody(
  accessToken: string,
  messageId: string,
  ownerDiscordId?: string
): Promise<{ subject: string; from: string; date: string; bodyText: string } | null> {
  const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}`);
  url.searchParams.set('format', 'full');
  const r = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (r.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!r.ok) return null;

  interface MimePart {
    mimeType?: string;
    body?: { data?: string };
    parts?: MimePart[];
  }
  const msg = (await r.json()) as {
    snippet?: string;
    payload?: {
      headers?: Array<{ name?: string; value?: string }>;
      body?: { data?: string };
      parts?: MimePart[];
    };
  };
  const headers = msg.payload?.headers ?? [];
  const getH = (name: string) =>
    headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

  const extractText = (part?: MimePart): string => {
    if (!part) return '';
    if (part.mimeType === 'text/plain' && part.body?.data) {
      return Buffer.from(part.body.data, 'base64url').toString('utf8');
    }
    if (Array.isArray(part.parts)) {
      for (const p of part.parts) {
        const found = extractText(p);
        if (found) return found;
      }
      for (const p of part.parts) {
        if (p.mimeType === 'text/html' && p.body?.data) {
          const html = Buffer.from(p.body.data, 'base64url').toString('utf8');
          return html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      }
    }
    if (part.body?.data) {
      return Buffer.from(part.body.data, 'base64url').toString('utf8');
    }
    return '';
  };

  const rawBody = extractText(msg.payload) || msg.snippet || '';
  const result = {
    subject: getH('Subject') || '(بدون عنوان)',
    from: getH('From') || 'Unknown Sender',
    date: getH('Date') || '',
    bodyText: rawBody.slice(0, 2200),
  };
  if (ownerDiscordId) {
    saveGmailBodyToCache(ownerDiscordId, messageId, result);
  }
  return result;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
}

export async function fetchUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 6
): Promise<CalendarEventSummary[]> {
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', new Date().toISOString());
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', String(maxResults));

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    throw new Error(`Calendar API error (${res.status})`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };
  return (data.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(موعد بدون عنوان)',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
  }));
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink?: string;
}

export async function fetchDriveFiles(
  accessToken: string,
  query?: string,
  maxResults = 6
): Promise<DriveFileSummary[]> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('pageSize', String(maxResults));
  url.searchParams.set('fields', 'files(id,name,mimeType,modifiedTime,webViewLink)');
  url.searchParams.set('orderBy', 'modifiedTime desc');
  if (query?.trim()) {
    const safeQ = query.trim().replace(/'/g, "\\'");
    url.searchParams.set('q', `trashed = false and name contains '${safeQ}'`);
  } else {
    url.searchParams.set('q', 'trashed = false');
  }

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok) {
    throw new Error(`Drive API error (${res.status})`);
  }

  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

// ==========================================
// ENCRYPTED PAYMENT CARD VAULT (AES-256-GCM)
// Never stores CVV. Never returns full card numbers.
// ==========================================

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

function encryptCardNumber(digits: string): string {
  return encryptVaultText(digits, 'starvice-card-vault-v1');
}

function toMaskedCard(row: {
  id: number;
  owner_discord_id: string;
  label: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  auto_block_date: string;
  status: string;
  auto_block_triggered: number;
  created_at: string;
  updated_at: string;
}): PaymentCardMasked {
  const normalizedStatus: 'active' | 'blocked' | 'expired' =
    row.status === 'blocked' || row.status === 'expired' ? row.status : 'active';
  return {
    id: row.id,
    owner_discord_id: row.owner_discord_id,
    label: row.label,
    brand: row.brand,
    last4: row.last4,
    masked: `•••• •••• •••• ${row.last4}`,
    exp_month: row.exp_month,
    exp_year: row.exp_year,
    auto_block_date: row.auto_block_date || '',
    status: normalizedStatus,
    auto_block_triggered: row.auto_block_triggered || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listPaymentCardsMasked(discordId: string): PaymentCardMasked[] {
  const rows = db
    .prepare(
      `SELECT id, owner_discord_id, label, brand, last4, exp_month, exp_year,
              auto_block_date, status, auto_block_triggered, created_at, updated_at
       FROM payment_cards
       WHERE owner_discord_id = ?
       ORDER BY created_at DESC`
    )
    .all(discordId) as Array<Parameters<typeof toMaskedCard>[0]>;
  return rows.map(toMaskedCard);
}

export function createPaymentCard(
  discordId: string,
  input: {
    label: string;
    cardNumber: string;
    expMonth?: number;
    expYear?: number;
    autoBlockDate?: string;
  }
): PaymentCardMasked {
  const digits = input.cardNumber.replace(/\D+/g, '');
  if (digits.length < 12 || digits.length > 19) {
    throw new Error('رقم البطاقة يجب أن يحتوي بين 12 و19 رقماً.');
  }
  const brand = detectCardBrand(digits);
  const last4 = digits.slice(-4);
  const encrypted = encryptCardNumber(digits);
  const expMonth = Number.isInteger(Number(input.expMonth)) ? Math.min(12, Math.max(0, Number(input.expMonth))) : 0;
  const expYearRaw = Number(input.expYear) || 0;
  const expYear = expYearRaw > 0 && expYearRaw < 100 ? 2000 + expYearRaw : expYearRaw;
  const cleanLabel = (input.label || `${brand} ••${last4}`).trim().slice(0, 60);
  const autoBlockDate = /^\d{4}-\d{2}-\d{2}$/.test((input.autoBlockDate || '').trim())
    ? input.autoBlockDate!.trim()
    : '';
  const now = new Date().toISOString();

  const res = db
    .prepare(
      `INSERT INTO payment_cards (
         owner_discord_id, label, brand, last4, exp_month, exp_year,
         encrypted_number, auto_block_date, status, auto_block_triggered, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`
    )
    .run(discordId, cleanLabel, brand, last4, expMonth, expYear, encrypted, autoBlockDate, now, now);

  const row = db
    .prepare(
      `SELECT id, owner_discord_id, label, brand, last4, exp_month, exp_year,
              auto_block_date, status, auto_block_triggered, created_at, updated_at
       FROM payment_cards WHERE id = ?`
    )
    .get(Number(res.lastInsertRowid)) as Parameters<typeof toMaskedCard>[0];
  return toMaskedCard(row);
}

export function updatePaymentCard(
  discordId: string,
  cardId: number,
  patch: {
    label?: string;
    autoBlockDate?: string;
    status?: 'active' | 'blocked' | 'expired';
  }
): PaymentCardMasked | null {
  const existing = db
    .prepare(
      `SELECT id, owner_discord_id, label, brand, last4, exp_month, exp_year,
              auto_block_date, status, auto_block_triggered, created_at, updated_at
       FROM payment_cards WHERE id = ? AND owner_discord_id = ?`
    )
    .get(cardId, discordId) as Parameters<typeof toMaskedCard>[0] | undefined;
  if (!existing) return null;

  const nextLabel = patch.label !== undefined && patch.label.trim() ? patch.label.trim().slice(0, 60) : existing.label;
  const nextAutoBlock =
    patch.autoBlockDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(patch.autoBlockDate.trim())
        ? patch.autoBlockDate.trim()
        : ''
      : existing.auto_block_date;
  const nextStatus =
    patch.status === 'active' || patch.status === 'blocked' || patch.status === 'expired'
      ? patch.status
      : existing.status;

  db.prepare(
    `UPDATE payment_cards
     SET label = ?, auto_block_date = ?, status = ?, auto_block_triggered = ?, updated_at = ?
     WHERE id = ? AND owner_discord_id = ?`
  ).run(nextLabel, nextAutoBlock, nextStatus, nextStatus === 'active' ? 0 : existing.auto_block_triggered, new Date().toISOString(), cardId, discordId);

  const updated = db
    .prepare(
      `SELECT id, owner_discord_id, label, brand, last4, exp_month, exp_year,
              auto_block_date, status, auto_block_triggered, created_at, updated_at
       FROM payment_cards WHERE id = ?`
    )
    .get(cardId) as Parameters<typeof toMaskedCard>[0];
  return toMaskedCard(updated);
}

export function deletePaymentCard(discordId: string, cardId: number): boolean {
  db.prepare('UPDATE subscriptions SET card_id = NULL WHERE owner_discord_id = ? AND card_id = ?').run(discordId, cardId);
  const res = db
    .prepare('DELETE FROM payment_cards WHERE id = ? AND owner_discord_id = ?')
    .run(cardId, discordId);
  return res.changes > 0;
}

// Subscriptions CRUD strictly scoped by owner_discord_id
export function listUserSubscriptions(discordId: string): SubscriptionRow[] {
  return db
    .prepare(
      `SELECT s.*,
              c.label AS card_label,
              c.last4 AS card_last4,
              c.brand AS card_brand,
              c.status AS card_status
       FROM subscriptions s
       LEFT JOIN payment_cards c ON c.id = s.card_id AND c.owner_discord_id = s.owner_discord_id
       WHERE s.owner_discord_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(discordId) as SubscriptionRow[];
}

export function createUserSubscription(
  discordId: string,
  input: {
    service_name: string;
    plan_name?: string;
    price?: number;
    currency?: string;
    billing_cycle?: 'monthly' | 'yearly' | 'weekly';
    next_renewal_date?: string;
    auto_cancel_date?: string;
    cancel_url?: string;
    card_id?: number | null;
    notes?: string;
  }
): SubscriptionRow {
  const now = new Date().toISOString();
  const billing =
    input.billing_cycle === 'yearly' || input.billing_cycle === 'weekly'
      ? input.billing_cycle
      : 'monthly';
  const price = Number.isFinite(Number(input.price)) ? Math.max(0, Number(input.price)) : 0;
  const currency = (input.currency || 'USD').trim().toUpperCase().slice(0, 8) || 'USD';
  const autoCancelDate = /^\d{4}-\d{2}-\d{2}$/.test((input.auto_cancel_date || '').trim())
    ? input.auto_cancel_date!.trim()
    : '';
  const safeCardId =
    input.card_id && Number.isInteger(Number(input.card_id)) && Number(input.card_id) > 0
      ? (() => {
          const own = db
            .prepare('SELECT id FROM payment_cards WHERE id = ? AND owner_discord_id = ?')
            .get(Number(input.card_id), discordId) as { id: number } | undefined;
          return own ? own.id : null;
        })()
      : null;

  const res = db
    .prepare(
      `INSERT INTO subscriptions (
         owner_discord_id, service_name, plan_name, price, currency, billing_cycle,
         next_renewal_date, auto_cancel_date, cancel_url, card_id, status, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    )
    .run(
      discordId,
      input.service_name.trim().slice(0, 80),
      (input.plan_name || '').trim().slice(0, 80),
      price,
      currency,
      billing,
      (input.next_renewal_date || '').trim().slice(0, 32),
      autoCancelDate,
      (input.cancel_url || '').trim().slice(0, 300),
      safeCardId,
      (input.notes || '').trim().slice(0, 300),
      now,
      now
    );

  return db
    .prepare(
      `SELECT s.*, c.label AS card_label, c.last4 AS card_last4, c.brand AS card_brand, c.status AS card_status
       FROM subscriptions s
       LEFT JOIN payment_cards c ON c.id = s.card_id AND c.owner_discord_id = s.owner_discord_id
       WHERE s.id = ?`
    )
    .get(Number(res.lastInsertRowid)) as SubscriptionRow;
}

export function updateUserSubscriptionByNameOrId(
  discordId: string,
  identifier: string | number,
  patch: {
    service_name?: string;
    billing_cycle?: 'monthly' | 'yearly' | 'weekly';
    status?: 'active' | 'paused' | 'cancelled';
    price?: number;
    plan_name?: string;
    next_renewal_date?: string;
    auto_cancel_date?: string;
    cancel_url?: string;
    card_id?: number | null;
    notes?: string;
  }
): SubscriptionRow | null {
  const existing =
    typeof identifier === 'number'
      ? (db
          .prepare('SELECT * FROM subscriptions WHERE id = ? AND owner_discord_id = ?')
          .get(identifier, discordId) as SubscriptionRow | undefined)
      : (db
          .prepare(
            'SELECT * FROM subscriptions WHERE owner_discord_id = ? AND LOWER(service_name) LIKE LOWER(?) ORDER BY created_at DESC LIMIT 1'
          )
          .get(discordId, `%${identifier.trim()}%`) as SubscriptionRow | undefined);

  if (!existing) return null;

  const nextServiceName =
    patch.service_name !== undefined && patch.service_name.trim()
      ? patch.service_name.trim().slice(0, 80)
      : existing.service_name;
  const nextBillingCycle =
    patch.billing_cycle === 'monthly' || patch.billing_cycle === 'yearly' || patch.billing_cycle === 'weekly'
      ? patch.billing_cycle
      : existing.billing_cycle;
  const nextStatus =
    patch.status === 'active' || patch.status === 'paused' || patch.status === 'cancelled'
      ? patch.status
      : existing.status;
  const nextPrice =
    typeof patch.price === 'number' && Number.isFinite(patch.price)
      ? Math.max(0, patch.price)
      : existing.price;
  const nextAutoCancel =
    patch.auto_cancel_date !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(patch.auto_cancel_date.trim())
        ? patch.auto_cancel_date.trim()
        : ''
      : existing.auto_cancel_date || '';
  const nextCardId =
    patch.card_id !== undefined
      ? patch.card_id && Number.isInteger(Number(patch.card_id)) && Number(patch.card_id) > 0
        ? (() => {
            const own = db
              .prepare('SELECT id FROM payment_cards WHERE id = ? AND owner_discord_id = ?')
              .get(Number(patch.card_id), discordId) as { id: number } | undefined;
            return own ? own.id : null;
          })()
        : null
      : existing.card_id ?? null;

  db.prepare(
    `UPDATE subscriptions
     SET service_name = ?, billing_cycle = ?, status = ?, price = ?, plan_name = ?, next_renewal_date = ?, auto_cancel_date = ?,
         auto_cancel_triggered = ?, cancel_url = ?, card_id = ?, notes = ?, updated_at = ?
     WHERE id = ? AND owner_discord_id = ?`
  ).run(
    nextServiceName,
    nextBillingCycle,
    nextStatus,
    nextPrice,
    patch.plan_name !== undefined ? patch.plan_name.trim().slice(0, 80) : existing.plan_name,
    patch.next_renewal_date !== undefined
      ? patch.next_renewal_date.trim().slice(0, 32)
      : existing.next_renewal_date,
    nextAutoCancel,
    nextStatus === 'active' ? 0 : existing.auto_cancel_triggered || 0,
    patch.cancel_url !== undefined ? patch.cancel_url.trim().slice(0, 300) : existing.cancel_url || '',
    nextCardId,
    patch.notes !== undefined ? patch.notes.trim().slice(0, 300) : existing.notes,
    new Date().toISOString(),
    existing.id,
    discordId
  );

  return db
    .prepare(
      `SELECT s.*, c.label AS card_label, c.last4 AS card_last4, c.brand AS card_brand, c.status AS card_status
       FROM subscriptions s
       LEFT JOIN payment_cards c ON c.id = s.card_id AND c.owner_discord_id = s.owner_discord_id
       WHERE s.id = ?`
    )
    .get(existing.id) as SubscriptionRow;
}

export interface CutoffNotification {
  discordId: string;
  message: string;
}

/**
 * Runs periodically from the scheduler: automatically marks due subscriptions cancelled
 * and due payment cards blocked in our vault, pausing linked subscriptions, and returns
 * private DM notifications to send to owners.
 */
export function processDueSubscriptionAndCardCutoffs(): CutoffNotification[] {
  const todayIso = new Date().toISOString().split('T')[0];
  const nowIso = new Date().toISOString();
  const notices: CutoffNotification[] = [];

  // 1. Cards reaching their auto_block_date
  const dueCards = db
    .prepare(
      `SELECT id, owner_discord_id, label, brand, last4, auto_block_date
       FROM payment_cards
       WHERE status = 'active' AND auto_block_date != '' AND auto_block_date <= ? AND auto_block_triggered = 0`
    )
    .all(todayIso) as Array<{
    id: number;
    owner_discord_id: string;
    label: string;
    brand: string;
    last4: string;
    auto_block_date: string;
  }>;

  for (const card of dueCards) {
    db.prepare(
      `UPDATE payment_cards SET status = 'blocked', auto_block_triggered = 1, updated_at = ? WHERE id = ?`
    ).run(nowIso, card.id);
    const linked = db
      .prepare(
        `SELECT id, service_name FROM subscriptions
         WHERE owner_discord_id = ? AND card_id = ? AND status = 'active'`
      )
      .all(card.owner_discord_id, card.id) as Array<{ id: number; service_name: string }>;
    for (const s of linked) {
      db.prepare(
        `UPDATE subscriptions
         SET status = 'cancelled', auto_cancel_triggered = 1,
             notes = CASE WHEN notes = '' THEN ? ELSE notes || ' | ' || ? END,
             updated_at = ?
         WHERE id = ?`
      ).run(
        `تم الإيقاف التلقائي بسبب موعد حظر البطاقة ${card.brand} ••${card.last4}`,
        `تم الإيقاف التلقائي بسبب موعد حظر البطاقة ${card.brand} ••${card.last4}`,
        nowIso,
        s.id
      );
    }
    const subList = linked.map((s) => s.service_name).join('، ');
    notices.push({
      discordId: card.owner_discord_id,
      message: [
        `🛡️ **تم تنفيذ موعد إيقاف البطاقة تلقائياً داخل نظام STAR VICE**`,
        `• البطاقة: **${card.label}** (${card.brand} •••• ${card.last4})`,
        `• التاريخ المحدد: ${card.auto_block_date}`,
        ...(subList ? [`• الاشتراكات التي تم إيقافها تلقائياً في السجل: **${subList}**`] : []),
        `ℹ️ تذكير أمان: لا يمكن لأي بوت خارجي حظر السحب مباشرة داخل البنك، لذا تأكد من تجميد البطاقة أو إلغاء التجديد من تطبيق البنك/الموقع الرسمي أيضاً.`,
      ].join('\n'),
    });
  }

  // 2. Individual subscriptions reaching their auto_cancel_date
  const dueSubs = db
    .prepare(
      `SELECT id, owner_discord_id, service_name, plan_name, price, currency, auto_cancel_date, cancel_url
       FROM subscriptions
       WHERE status = 'active' AND auto_cancel_date != '' AND auto_cancel_date <= ? AND auto_cancel_triggered = 0`
    )
    .all(todayIso) as Array<{
    id: number;
    owner_discord_id: string;
    service_name: string;
    plan_name: string;
    price: number;
    currency: string;
    auto_cancel_date: string;
    cancel_url: string;
  }>;

  for (const sub of dueSubs) {
    db.prepare(
      `UPDATE subscriptions
       SET status = 'cancelled', auto_cancel_triggered = 1,
           notes = CASE WHEN notes = '' THEN ? ELSE notes || ' | ' || ? END,
           updated_at = ?
       WHERE id = ?`
    ).run(
      `تم الإلغاء التلقائي في الموعد المحدد (${sub.auto_cancel_date})`,
      `تم الإلغاء التلقائي في الموعد المحدد (${sub.auto_cancel_date})`,
      nowIso,
      sub.id
    );
    notices.push({
      discordId: sub.owner_discord_id,
      message: [
        `⏹️ **تم إيقاف الاشتراك تلقائياً في الموعد المحدد**`,
        `• الخدمة: **${sub.service_name}**${sub.plan_name ? ` (${sub.plan_name})` : ''}`,
        `• القيمة: ${sub.price} ${sub.currency}`,
        `• موعد الإيقاف: ${sub.auto_cancel_date}`,
        ...(sub.cancel_url ? [`• رابط الإلغاء المباشر: ${sub.cancel_url}`] : []),
        `ℹ️ تم إيقاف الاشتراك داخل سجلك، ولضمان عدم خصم أي مبلغ من البنك قم بتأكيد إلغاء التجديد من صفحة حسابك في **${sub.service_name}**.`,
      ].join('\n'),
    });
  }

  return notices;
}

export function deleteUserSubscription(discordId: string, id: number): boolean {
  const res = db
    .prepare('DELETE FROM subscriptions WHERE id = ? AND owner_discord_id = ?')
    .run(id, discordId);
  return res.changes > 0;
}

export async function detectSubscriptionsFromGmail(
  discordId: string,
  accessToken: string
): Promise<SubscriptionRow[]> {
  const msgs = await fetchLatestGmailMessages(
    accessToken,
    8,
    '(Spotify OR "YouTube Premium" OR Netflix OR "PlayStation Plus" OR "Xbox Game Pass" OR "Discord Nitro" OR Apple OR iCloud) (receipt OR invoice OR subscription OR renewal OR billing OR فاتورة OR اشتراك)'
  );

  const knownServices: Array<{ re: RegExp; name: string }> = [
    { re: /spotify/i, name: 'Spotify' },
    { re: /youtube\s*premium|youtube\s*music/i, name: 'YouTube Premium' },
    { re: /netflix/i, name: 'Netflix' },
    { re: /playstation\s*plus|ps\s*plus/i, name: 'PlayStation Plus' },
    { re: /xbox\s*game\s*pass/i, name: 'Xbox Game Pass' },
    { re: /discord\s*nitro/i, name: 'Discord Nitro' },
    { re: /icloud|apple\s*(music|one|tv)/i, name: 'Apple / iCloud' },
  ];

  const existing = listUserSubscriptions(discordId);
  const existingNames = new Set(existing.map((s) => s.service_name.toLowerCase()));
  const created: SubscriptionRow[] = [];

  for (const msg of msgs) {
    const text = `${msg.subject} ${msg.from} ${msg.snippet}`;
    const matched = knownServices.find((k) => k.re.test(text));
    if (!matched || existingNames.has(matched.name.toLowerCase())) continue;

    const priceMatch = text.match(/(?:USD|\$|EUR|€|SAR|AED)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:USD|\$|EUR|€)/i);
    const price = priceMatch ? Number(priceMatch[1] || priceMatch[2] || 0) : 0;

    const sub = createUserSubscription(discordId, {
      service_name: matched.name,
      plan_name: 'مكتشف من Gmail',
      price,
      currency: 'USD',
      billing_cycle: 'monthly',
      notes: `تم اكتشافه تلقائياً من رسالة: ${msg.subject.slice(0, 70)}`,
    });
    existingNames.add(matched.name.toLowerCase());
    created.push(sub);
  }

  return created;
}
