import crypto from 'node:crypto';
import { runUnifiedAi } from './aiCascade.ts';
import { db } from './db.ts';
import { getOrCreateUserPersona, observeUserMessageForPersona } from './discordPersona.ts';
import { getRedirectUri } from './oauthHelpers.ts';
import { decryptVaultText, encryptVaultText } from './workspaceBridge.ts';

const IG_TOKEN_SALT = 'starvice-instagram-token-v1';

export interface InstagramAccountMasked {
  connected: boolean;
  instagramUserId: string;
  username: string;
  name: string;
  profilePictureUrl: string;
  tokenExpiresAt: string;
  awayEnabled: boolean;
  autoReplyAll: boolean;
  customAwayNote: string;
  updatedAt: string;
}

export interface InstagramInboxLogRow {
  id: number;
  owner_discord_id: string;
  instagram_user_id: string;
  sender_ig_id: string;
  sender_username: string;
  message_id: string;
  incoming_text: string;
  bot_reply: string;
  replied_automatically: number;
  delivered_to_discord: number;
  created_at: string;
}

interface InstagramAccountRow {
  owner_discord_id: string;
  instagram_user_id: string;
  instagram_username: string;
  instagram_name: string;
  profile_picture_url: string;
  encrypted_access_token: string;
  token_expires_at: string;
  away_enabled: number;
  auto_reply_all: number;
  custom_away_note: string;
  created_at: string;
  updated_at: string;
}

export function getInstagramClientIdIssue(): string | null {
  const clientId = process.env['INSTAGRAM_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['INSTAGRAM_CLIENT_SECRET']?.trim() || '';
  if (!clientId) return null;
  if (!/^\d+$/.test(clientId)) {
    if (/^[a-f0-9]{32}$/i.test(clientId) && /^\d+$/.test(clientSecret)) {
      return 'تم تبديل القيمتين في Settings > Secrets: قيمة INSTAGRAM_CLIENT_ID الحالية هي App Secret (32 حرف hex) وقيمة INSTAGRAM_CLIENT_SECRET هي رقم App ID (أرقام). بدّل بينهما في Secrets ثم أعد المحاولة.';
    }
    return 'قيمة INSTAGRAM_CLIENT_ID الحالية ليست أرقاماً فقط (تبدو وكأنها App Secret بصيغة hex). يجب وضع رقم Instagram App ID الرقمي من لوحة Meta في INSTAGRAM_CLIENT_ID ووضع السر في INSTAGRAM_CLIENT_SECRET.';
  }
  return null;
}

export function isInstagramOAuthConfigured(): boolean {
  return Boolean(
    process.env['INSTAGRAM_CLIENT_ID']?.trim() &&
      process.env['INSTAGRAM_CLIENT_SECRET']?.trim()
  );
}

export function getInstagramCallbackUri(
  originOrHeaders?: Parameters<typeof getRedirectUri>[1]
): string {
  return getRedirectUri('/auth/instagram/callback', originOrHeaders);
}

export function getInstagramAuthUrl(state: string, redirectUriOverride?: string): string {
  const clientId = process.env['INSTAGRAM_CLIENT_ID']?.trim() || '';
  const redirectUri = redirectUriOverride || getInstagramCallbackUri();
  const params = new URLSearchParams({
    enable_fb_login: '0',
    force_authentication: '1',
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'instagram_business_basic,instagram_business_manage_messages',
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeInstagramCodeForAccount(
  code: string,
  redirectUriOverride?: string
): Promise<{
  instagramUserId: string;
  username: string;
  name: string;
  profilePictureUrl: string;
  accessToken: string;
  expiresInSeconds: number;
}> {
  const clientId = process.env['INSTAGRAM_CLIENT_ID']?.trim();
  const clientSecret = process.env['INSTAGRAM_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Instagram OAuth credentials are missing.');
  }

  const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUriOverride || getInstagramCallbackUri(),
      code,
    }),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`Instagram token exchange failed (${tokenRes.status}): ${errText.slice(0, 120)}`);
  }

  const shortTokenData = (await tokenRes.json()) as {
    access_token?: string;
    user_id?: string | number;
    data?: Array<{ access_token?: string; user_id?: string | number }>;
  };

  let accessToken = shortTokenData.access_token || shortTokenData.data?.[0]?.access_token || '';
  let userId = String(shortTokenData.user_id || shortTokenData.data?.[0]?.user_id || '');
  let expiresInSeconds = 3600;

  if (!accessToken) {
    throw new Error('Missing Instagram access_token.');
  }

  // Upgrade to 60-day long-lived token when supported by Meta Instagram Business Login
  try {
    const llUrl = new URL('https://graph.instagram.com/access_token');
    llUrl.searchParams.set('grant_type', 'ig_exchange_token');
    llUrl.searchParams.set('client_secret', clientSecret);
    llUrl.searchParams.set('access_token', accessToken);
    const llRes = await fetch(llUrl.toString());
    if (llRes.ok) {
      const llJson = (await llRes.json()) as { access_token?: string; expires_in?: number };
      if (llJson.access_token) {
        accessToken = llJson.access_token;
        if (llJson.expires_in && Number.isFinite(llJson.expires_in)) {
          expiresInSeconds = Number(llJson.expires_in);
        }
      }
    }
  } catch {
    // Non-fatal: keep short-lived token
  }

  // Fetch Instagram user identity fields
  let username = '';
  let name = '';
  let profilePictureUrl = '';
  try {
    const meUrl = new URL('https://graph.instagram.com/v21.0/me');
    meUrl.searchParams.set('fields', 'user_id,username,name,profile_picture_url');
    meUrl.searchParams.set('access_token', accessToken);
    const meRes = await fetch(meUrl.toString());
    if (meRes.ok) {
      const me = (await meRes.json()) as {
        user_id?: string;
        id?: string;
        username?: string;
        name?: string;
        profile_picture_url?: string;
      };
      if (me.user_id || me.id) userId = String(me.user_id || me.id);
      username = me.username || '';
      name = me.name || me.username || '';
      profilePictureUrl = me.profile_picture_url || '';
    }
  } catch {
    // ignore optional profile fields error
  }

  if (!userId) {
    throw new Error('Could not resolve Instagram account user_id.');
  }

  return {
    instagramUserId: userId,
    username,
    name,
    profilePictureUrl,
    accessToken,
    expiresInSeconds,
  };
}

export function saveInstagramAccount(
  discordId: string,
  account: {
    instagramUserId: string;
    username: string;
    name: string;
    profilePictureUrl: string;
    accessToken: string;
    expiresInSeconds: number;
  }
): InstagramAccountMasked {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + account.expiresInSeconds * 1000).toISOString();
  const encrypted = encryptVaultText(account.accessToken, IG_TOKEN_SALT);

  db.prepare(
    `INSERT INTO instagram_accounts (
       owner_discord_id, instagram_user_id, instagram_username, instagram_name,
       profile_picture_url, encrypted_access_token, token_expires_at,
       away_enabled, auto_reply_all, custom_away_note, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, '', ?, ?)
     ON CONFLICT(owner_discord_id) DO UPDATE SET
       instagram_user_id = excluded.instagram_user_id,
       instagram_username = excluded.instagram_username,
       instagram_name = excluded.instagram_name,
       profile_picture_url = excluded.profile_picture_url,
       encrypted_access_token = excluded.encrypted_access_token,
       token_expires_at = excluded.token_expires_at,
       away_enabled = 1,
       updated_at = excluded.updated_at`
  ).run(
    discordId,
    account.instagramUserId,
    account.username,
    account.name,
    account.profilePictureUrl,
    encrypted,
    expiresAt,
    now,
    now
  );

  return getInstagramAccountMasked(discordId);
}

export function getInstagramAccountMasked(discordId: string): InstagramAccountMasked {
  const row = db
    .prepare('SELECT * FROM instagram_accounts WHERE owner_discord_id = ?')
    .get(discordId) as InstagramAccountRow | undefined;

  if (!row || !row.instagram_user_id) {
    return {
      connected: false,
      instagramUserId: '',
      username: '',
      name: '',
      profilePictureUrl: '',
      tokenExpiresAt: '',
      awayEnabled: false,
      autoReplyAll: false,
      customAwayNote: '',
      updatedAt: '',
    };
  }

  return {
    connected: Boolean(row.encrypted_access_token),
    instagramUserId: row.instagram_user_id,
    username: row.instagram_username,
    name: row.instagram_name,
    profilePictureUrl: row.profile_picture_url,
    tokenExpiresAt: row.token_expires_at,
    awayEnabled: Boolean(row.away_enabled),
    autoReplyAll: Boolean(row.auto_reply_all),
    customAwayNote: row.custom_away_note,
    updatedAt: row.updated_at,
  };
}

export function updateInstagramSettings(
  discordId: string,
  patch: {
    awayEnabled?: boolean;
    autoReplyAll?: boolean;
    customAwayNote?: string;
  }
): InstagramAccountMasked {
  const cur = db
    .prepare('SELECT * FROM instagram_accounts WHERE owner_discord_id = ?')
    .get(discordId) as InstagramAccountRow | undefined;
  if (!cur) {
    return getInstagramAccountMasked(discordId);
  }

  const nextAway =
    typeof patch.awayEnabled === 'boolean' ? (patch.awayEnabled ? 1 : 0) : cur.away_enabled;
  const nextAll =
    typeof patch.autoReplyAll === 'boolean' ? (patch.autoReplyAll ? 1 : 0) : cur.auto_reply_all;
  const nextNote =
    typeof patch.customAwayNote === 'string'
      ? patch.customAwayNote.trim().slice(0, 260)
      : cur.custom_away_note;

  db.prepare(
    `UPDATE instagram_accounts
     SET away_enabled = ?, auto_reply_all = ?, custom_away_note = ?, updated_at = ?
     WHERE owner_discord_id = ?`
  ).run(nextAway, nextAll, nextNote, new Date().toISOString(), discordId);

  return getInstagramAccountMasked(discordId);
}

export function disconnectInstagramAccount(discordId: string): void {
  db.prepare('DELETE FROM instagram_accounts WHERE owner_discord_id = ?').run(discordId);
}

export function listInstagramInboxLogs(discordId: string, limit = 25): InstagramInboxLogRow[] {
  return db
    .prepare(
      `SELECT * FROM instagram_inbox_logs
       WHERE owner_discord_id = ?
       ORDER BY id DESC LIMIT ?`
    )
    .all(discordId, limit) as InstagramInboxLogRow[];
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const appSecret = process.env['INSTAGRAM_CLIENT_SECRET']?.trim();
  if (!appSecret || !rawBody || !signatureHeader) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader.trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function generateInstagramAiReply(input: {
  ownerName: string;
  ownerStyle: string;
  ownerFacts: string[];
  awayNote: string;
  senderHandle: string;
  incomingText: string;
}): Promise<string> {
  const fallback = `أهلاً بك! أنا **بوت ذكاء اصطناعي** وكيل عن ${input.ownerName} حالياً لأنّه غير متاح.${
    input.awayNote ? ` (${input.awayNote})` : ''
  } إذا تبغى أي شيء أنا هنا يمكنني مساعدتك، وقد حفظت رسالتك وسأبلغه فور عودته!`;

  try {
    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      input: `You are Tiro (تيرو), acting as an AI Bot (بوت ذكاء اصطناعي) replying directly inside "${input.ownerName}"'s linked Instagram DM inbox while they are away/closed.
Owner style & dialect: ${input.ownerStyle || 'ودود ومحترم'}.
Owner remembered info: ${input.ownerFacts.slice(0, 5).join(' | ') || 'none'}.
Owner away note: ${input.awayNote || 'غير متاح حالياً'}.
Incoming DM from ${input.senderHandle}: "${input.incomingText.slice(0, 500)}"

Write a concise, natural Arabic reply (2-3 lines) mirroring ${input.ownerName}'s tone, explicitly telling them you are an AI Bot ("أنا بوت ذكاء اصطناعي وكيل عن ${input.ownerName} حالياً، إذا تبغى شيء أنا هنا يمكنني مساعدتك") and assuring them you saved their message so ${input.ownerName} sees it when back.`,
      thinking_level: 'minimal',
    });
    const out = interaction.output_text?.trim();
    return out ? out.slice(0, 900) : fallback;
  } catch {
    return fallback;
  }
}

export async function processInstagramWebhookPayload(payload: {
  object?: string;
  entry?: Array<{
    id?: string;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
      };
    }>;
  }>;
}): Promise<{ processed: number; autoReplied: number }> {
  let processed = 0;
  let autoReplied = 0;

  if (!payload || !Array.isArray(payload.entry)) {
    return { processed, autoReplied };
  }

  for (const entry of payload.entry) {
    const events = Array.isArray(entry.messaging) ? entry.messaging : [];
    for (const ev of events) {
      const senderId = ev.sender?.id;
      const recipientId = ev.recipient?.id || entry.id;
      const msgText = ev.message?.text?.trim() || '';
      const messageId = ev.message?.mid || '';
      if (!senderId || !recipientId || !msgText) continue;

      const account = db
        .prepare('SELECT * FROM instagram_accounts WHERE instagram_user_id = ? LIMIT 1')
        .get(recipientId) as InstagramAccountRow | undefined;
      if (!account) continue;

      // Learn owner's writing style if owner sent an echo DM on Instagram!
      if (ev.message?.is_echo || senderId === account.instagram_user_id) {
        observeUserMessageForPersona(account.owner_discord_id, msgText);
        continue;
      }

      processed += 1;

      const shouldAutoReply =
        Boolean(account.auto_reply_all) ||
        Boolean(account.away_enabled);

      let botReply = '';
      let repliedAutomatically = 0;

      if (shouldAutoReply && account.encrypted_access_token) {
        const accessToken = decryptVaultText(account.encrypted_access_token, IG_TOKEN_SALT);
        if (accessToken) {
          const persona = getOrCreateUserPersona(account.owner_discord_id);
          const ownerName = persona.preferredName || account.instagram_name || account.instagram_username || 'صاحب الحساب';
          botReply = await generateInstagramAiReply({
            ownerName,
            ownerStyle: persona.styleNotes,
            ownerFacts: persona.longTermFacts,
            awayNote: account.custom_away_note,
            senderHandle: senderId,
            incomingText: msgText,
          });

          try {
            const sendRes = await fetch('https://graph.instagram.com/v21.0/me/messages', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                recipient: { id: senderId },
                message: { text: botReply },
              }),
            });
            if (sendRes.ok) {
              repliedAutomatically = 1;
              autoReplied += 1;
            }
          } catch {
            repliedAutomatically = 0;
          }
        }
      }

      db.prepare(
        `INSERT INTO instagram_inbox_logs (
           owner_discord_id, instagram_user_id, sender_ig_id, sender_username,
           message_id, incoming_text, bot_reply, replied_automatically, delivered_to_discord, created_at
         ) VALUES (?, ?, ?, '', ?, ?, ?, ?, 0, ?)`
      ).run(
        account.owner_discord_id,
        account.instagram_user_id,
        senderId,
        messageId,
        msgText.slice(0, 800),
        botReply.slice(0, 900),
        repliedAutomatically,
        new Date().toISOString()
      );
    }
  }

  return { processed, autoReplied };
}
