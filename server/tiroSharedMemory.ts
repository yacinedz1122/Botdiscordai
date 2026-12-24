import { db } from './db.ts';

export type TiroMood = 'neutral' | 'happy' | 'thinking' | 'surprised' | 'empathetic';
export type TiroVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir' | 'Kore';

export const VALID_TIRO_MOODS = new Set<TiroMood>([
  'neutral',
  'happy',
  'thinking',
  'surprised',
  'empathetic',
]);

export const VALID_TIRO_VOICES = new Set<TiroVoiceName>([
  'Zephyr',
  'Puck',
  'Charon',
  'Fenrir',
  'Kore',
]);

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_face_memory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id TEXT NOT NULL,
    user_mood TEXT DEFAULT '',
    tiro_mood TEXT DEFAULT 'neutral',
    learned_note TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_tiro_face_memory_user ON tiro_face_memory(discord_id, id DESC);

  CREATE TABLE IF NOT EXISTS tiro_voice_prefs (
    discord_id TEXT PRIMARY KEY,
    voice_name TEXT NOT NULL DEFAULT 'Zephyr',
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tiro_guild_prefs (
    discord_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );
`);

export interface LiveVisualFrame {
  imageBase64: string;
  source: 'cam' | 'screen';
  updatedAt: number;
}

const globalSharedState = globalThis as typeof globalThis & {
  __starViceLiveVisualFrames?: Map<string, LiveVisualFrame>;
};

const liveVisualFrames = (globalSharedState.__starViceLiveVisualFrames ??= new Map<
  string,
  LiveVisualFrame
>());

export function normalizeTiroMood(raw: unknown): TiroMood {
  const s = String(raw || '').trim().toLowerCase() as TiroMood;
  return VALID_TIRO_MOODS.has(s) ? s : 'neutral';
}

export function normalizeTiroVoice(raw: unknown): TiroVoiceName {
  const clean = String(raw || '').trim() as TiroVoiceName;
  return VALID_TIRO_VOICES.has(clean) ? clean : 'Zephyr';
}

export function setUserTiroVoice(discordId: string, rawVoice: unknown): TiroVoiceName {
  const voice = normalizeTiroVoice(rawVoice);
  try {
    db.prepare(
      `INSERT INTO tiro_voice_prefs (discord_id, voice_name, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(discord_id) DO UPDATE SET
         voice_name = excluded.voice_name,
         updated_at = datetime('now')`
    ).run(discordId, voice);
  } catch {
    // non-fatal
  }
  return voice;
}

export function getUserTiroVoice(discordId?: string): TiroVoiceName {
  try {
    if (discordId) {
      const row = db
        .prepare('SELECT voice_name FROM tiro_voice_prefs WHERE discord_id = ?')
        .get(discordId) as { voice_name: string } | undefined;
      if (row?.voice_name) return normalizeTiroVoice(row.voice_name);
    }
    const latest = db
      .prepare('SELECT voice_name FROM tiro_voice_prefs ORDER BY updated_at DESC LIMIT 1')
      .get() as { voice_name: string } | undefined;
    if (latest?.voice_name) return normalizeTiroVoice(latest.voice_name);
  } catch {
    // non-fatal
  }
  return 'Zephyr';
}

export function setUserTiroGuild(discordId: string, guildId: string): string {
  const clean = String(guildId || '').trim();
  if (!/^\d{15,22}$/.test(clean)) return '';
  try {
    db.prepare(
      `INSERT INTO tiro_guild_prefs (discord_id, guild_id, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(discord_id) DO UPDATE SET
         guild_id = excluded.guild_id,
         updated_at = datetime('now')`
    ).run(discordId, clean);
  } catch {
    // non-fatal
  }
  return clean;
}

export function getUserTiroGuild(discordId?: string): string | null {
  if (!discordId) return null;
  try {
    const row = db
      .prepare('SELECT guild_id FROM tiro_guild_prefs WHERE discord_id = ?')
      .get(discordId) as { guild_id: string } | undefined;
    if (row?.guild_id && /^\d{15,22}$/.test(row.guild_id)) return row.guild_id;
  } catch {
    // non-fatal
  }
  return null;
}

export function saveLiveVisualFrame(
  discordId: string,
  rawBase64: string,
  source: 'cam' | 'screen' = 'cam'
): void {
  const clean = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!clean || clean.length > 3_500_000) return;
  liveVisualFrames.set(discordId, {
    imageBase64: clean,
    source: source === 'screen' ? 'screen' : 'cam',
    updatedAt: Date.now(),
  });
}

export function getLiveVisualFrame(
  discordId: string,
  maxAgeMs = 120_000
): (LiveVisualFrame & { ageMs: number }) | null {
  const entry = liveVisualFrames.get(discordId);
  if (!entry) return null;
  const ageMs = Date.now() - entry.updatedAt;
  if (ageMs > maxAgeMs) return null;
  return { ...entry, ageMs };
}

export function clearLiveVisualFrame(discordId: string): void {
  liveVisualFrames.delete(discordId);
}

export function listFaceMemory(discordId: string, limit = 18): Array<{
  id: number;
  user_mood: string;
  tiro_mood: string;
  learned_note: string;
  created_at: string;
}> {
  try {
    return db
      .prepare(
        `SELECT id, user_mood, tiro_mood, learned_note, created_at
         FROM tiro_face_memory
         WHERE discord_id = ?
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(discordId, limit) as Array<{
      id: number;
      user_mood: string;
      tiro_mood: string;
      learned_note: string;
      created_at: string;
    }>;
  } catch {
    return [];
  }
}

export function saveFaceMemoryNote(
  discordId: string,
  userMood: string,
  tiroMood: TiroMood,
  learnedNote: string
): boolean {
  const clean = learnedNote.trim().slice(0, 220);
  if (!clean || clean.length < 6) return false;
  try {
    const recent = db
      .prepare('SELECT learned_note FROM tiro_face_memory WHERE discord_id = ? ORDER BY id DESC LIMIT 5')
      .all(discordId) as Array<{ learned_note: string }>;
    if (recent.some((r) => r.learned_note.trim().toLowerCase() === clean.toLowerCase())) {
      return false;
    }
    db.prepare(
      `INSERT INTO tiro_face_memory (discord_id, user_mood, tiro_mood, learned_note)
       VALUES (?, ?, ?, ?)`
    ).run(discordId, userMood.trim().slice(0, 60), tiroMood, clean);

    db.prepare(
      `DELETE FROM tiro_face_memory
       WHERE discord_id = ? AND id NOT IN (
         SELECT id FROM tiro_face_memory WHERE discord_id = ? ORDER BY id DESC LIMIT 30
       )`
    ).run(discordId, discordId);
    return true;
  } catch {
    return false;
  }
}

export function clearFaceMemory(discordId: string): number {
  try {
    const res = db.prepare('DELETE FROM tiro_face_memory WHERE discord_id = ?').run(discordId);
    return res.changes;
  } catch {
    return 0;
  }
}

export function getRecentFaceMemoryPrompt(discordId: string, limit = 8): string {
  const rows = listFaceMemory(discordId, limit);
  if (rows.length === 0) return '';
  return `\nWebsiteFaceCamMemory (synced directly from your live Face Cam calls with this exact user):\n${rows
    .map((m) => `- [${m.user_mood || 'ملاحظة'}] ${m.learned_note}`)
    .join('\n')}`;
}
