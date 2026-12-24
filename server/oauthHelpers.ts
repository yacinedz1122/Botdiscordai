import crypto from 'node:crypto';
import { db } from './db.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent login
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  redirectUri?: string;
  expiresAt: number;
}

export interface DiscordOAuthSession {
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string;
  accessToken: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __discordOAuthSessions?: Map<string, DiscordOAuthSession>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__discordOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'];
  if (!raw || raw === 'MY_APP_URL') {
    return 'http://localhost:3000';
  }
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

function normalizeOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const trimmed = value.trim().replace(/\/+$/, '');
    if (!trimmed || trimmed === 'MY_APP_URL') return null;
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedAppOrigins(): Set<string> {
  const allowed = new Set<string>();
  const addOrigin = (raw: string | undefined) => {
    const origin = normalizeOrigin(raw);
    if (!origin) return;
    allowed.add(origin);
    // Automatically pair AI Studio dev <-> pre (shared/published) sibling origins
    try {
      const u = new URL(origin);
      if (u.hostname.startsWith('ais-dev-') && u.hostname.endsWith('.run.app')) {
        allowed.add(`${u.protocol}//ais-pre-${u.hostname.slice('ais-dev-'.length)}`);
      } else if (u.hostname.startsWith('ais-pre-') && u.hostname.endsWith('.run.app')) {
        allowed.add(`${u.protocol}//ais-dev-${u.hostname.slice('ais-pre-'.length)}`);
      }
    } catch {
      // ignore
    }
  };

  addOrigin(process.env['APP_URL']);
  addOrigin(process.env['PUBLIC_APP_URL']);
  const extraList = (process.env['ALLOWED_APP_ORIGINS'] || '').split(',');
  for (const item of extraList) addOrigin(item);

  if (allowed.size === 0) allowed.add('http://localhost:3000');
  return allowed;
}

export function resolveRequestOrigin(
  headers?: { origin?: string; 'x-forwarded-host'?: string | string[]; 'x-forwarded-proto'?: string | string[]; host?: string }
): string {
  const allowed = getAllowedAppOrigins();
  if (headers) {
    const originFromHeader = normalizeOrigin(headers.origin);
    if (originFromHeader && allowed.has(originFromHeader)) {
      return originFromHeader;
    }
    const rawHost = Array.isArray(headers['x-forwarded-host'])
      ? headers['x-forwarded-host'][0]
      : headers['x-forwarded-host'] || headers.host;
    const rawProto = Array.isArray(headers['x-forwarded-proto'])
      ? headers['x-forwarded-proto'][0]
      : headers['x-forwarded-proto'] || 'https';
    if (rawHost) {
      const firstHost = rawHost.split(',')[0].trim();
      const firstProto = rawProto.split(',')[0].trim() || 'https';
      const candidate = normalizeOrigin(`${firstProto}://${firstHost}`);
      if (candidate && allowed.has(candidate)) {
        return candidate;
      }
    }
  }
  return getAppUrl();
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  const reqOrigin = normalizeOrigin(originHeader);
  if (!reqOrigin) return false;
  if (getAllowedAppOrigins().has(reqOrigin)) return true;
  if (reqOrigin === 'http://localhost:3000') return true;
  return false;
}

export function getRedirectUri(
  callbackPath = '/auth/callback',
  originOrHeaders?:
    | string
    | { origin?: string; 'x-forwarded-host'?: string | string[]; 'x-forwarded-proto'?: string | string[]; host?: string }
): string {
  let baseOrigin = getAppUrl();
  if (typeof originOrHeaders === 'string') {
    const normalized = normalizeOrigin(originOrHeaders);
    if (normalized && getAllowedAppOrigins().has(normalized)) {
      baseOrigin = normalized;
    }
  } else if (originOrHeaders) {
    baseOrigin = resolveRequestOrigin(originOrHeaders);
  }
  return `${baseOrigin}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(redirectUri?: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthStateWithMeta(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { ok: boolean; redirectUri?: string } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { ok: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { ok: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const ok =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return ok ? { ok: true, redirectUri: entry.redirectUri } : { ok: false };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  return consumeOAuthStateWithMeta(incomingState, cookieNonce).ok;
}

export function saveDiscordSession(
  sessionId: string,
  session: Omit<DiscordOAuthSession, 'expiresAt'>
): void {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, { ...session, expiresAt });

  try {
    db.prepare('DELETE FROM discord_sessions WHERE expires_at <= ?').run(now);
    db.prepare(
      `INSERT INTO discord_sessions (session_id, discord_id, username, global_name, avatar_url, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         discord_id = excluded.discord_id,
         username = excluded.username,
         global_name = excluded.global_name,
         avatar_url = excluded.avatar_url,
         expires_at = excluded.expires_at`
    ).run(
      sessionId,
      session.discordId,
      session.username,
      session.globalName,
      session.avatarUrl,
      expiresAt,
      new Date(now).toISOString()
    );
  } catch {
    // Non-fatal fallback
  }
}

export function getDiscordSession(sessionId: string | undefined): DiscordOAuthSession | null {
  if (!sessionId) return null;
  const now = Date.now();
  let entry = sessions.get(sessionId);

  if (!entry) {
    try {
      const row = db
        .prepare(
          'SELECT session_id, discord_id, username, global_name, avatar_url, expires_at FROM discord_sessions WHERE session_id = ?'
        )
        .get(sessionId) as
        | {
            session_id: string;
            discord_id: string;
            username: string;
            global_name: string;
            avatar_url: string;
            expires_at: number;
          }
        | undefined;
      if (row) {
        if (row.expires_at <= now) {
          db.prepare('DELETE FROM discord_sessions WHERE session_id = ?').run(sessionId);
          return null;
        }
        entry = {
          discordId: row.discord_id,
          username: row.username,
          globalName: row.global_name,
          avatarUrl: row.avatar_url,
          accessToken: '',
          expiresAt: row.expires_at,
        };
        sessions.set(sessionId, entry);
      }
    } catch {
      // ignore
    }
  }

  if (!entry) return null;
  if (entry.expiresAt <= now) {
    sessions.delete(sessionId);
    try {
      db.prepare('DELETE FROM discord_sessions WHERE session_id = ?').run(sessionId);
    } catch {
      // ignore
    }
    return null;
  }

  // Sliding expiration: extend by 30 days whenever older than 1 day since last refresh
  if (entry.expiresAt - now < SESSION_TTL_MS - 24 * 60 * 60 * 1000) {
    const newExpiry = now + SESSION_TTL_MS;
    entry.expiresAt = newExpiry;
    try {
      db.prepare('UPDATE discord_sessions SET expires_at = ? WHERE session_id = ?').run(
        newExpiry,
        sessionId
      );
    } catch {
      // ignore
    }
  }

  return entry;
}

export function deleteDiscordSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  sessions.delete(sessionId);
  try {
    db.prepare('DELETE FROM discord_sessions WHERE session_id = ?').run(sessionId);
  } catch {
    // ignore
  }
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>STAR VICE — Discord OAuth</title></head>
  <body style="background:#08080A;color:#fff;font-family:sans-serif;padding:32px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/?view=dashboard&auth=success';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
