import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { seedHistoricalArchive } from './historicalArchive.ts';

export type VerificationStatus = 'OFFICIAL' | 'UNCONFIRMED' | 'FALSE_MISLEADING';
export type ArticleCategory =
  | 'gta_vi'
  | 'gta_online'
  | 'red_dead'
  | 'rockstar_updates'
  | 'rumors_leaks'
  | 'gaming_news';

export interface FactCheckEvidence {
  sourceName: string;
  sourceUrl: string;
  sourceTier: string;
  claimChecked: string;
  verdict: string;
  checkedAt: string;
}

export interface SourceLink {
  title: string;
  url: string;
  isPrimary: boolean;
}

export interface ArticleRecord {
  id: number;
  slug: string;
  title_ar: string;
  summary_ar: string;
  content_ar: string;
  title_en: string;
  summary_en: string;
  content_en: string;
  category: ArticleCategory;
  verification_status: VerificationStatus;
  verification_reason_ar: string;
  verification_reason_en: string;
  fact_check_evidence_json: string;
  ai_analysis_ar: string;
  ai_analysis_en: string;
  youtube_video_ar: string;
  youtube_title_ar: string;
  youtube_video_en: string;
  youtube_title_en: string;
  image_url: string;
  image_license: string;
  image_attribution: string;
  source_links_json: string;
  published_at: string;
  discovered_at: string;
  last_verified_at: string;
  updated_at: string;
  is_featured: number;
  auto_published: number;
  publish_source?: string;
  short_code?: string;
  status: 'published' | 'draft' | 'archived';
  content_hash: string;
}

export interface SourceRecord {
  id: number;
  name: string;
  url: string;
  domain: string;
  priority_tier: number;
  source_type: string;
  enabled: number;
  last_checked_at: string | null;
  last_status: string | null;
}

export interface VerificationHistoryRecord {
  id: number;
  article_id: number;
  article_title?: string;
  previous_status: string | null;
  new_status: VerificationStatus;
  reason_ar: string;
  evidence_summary_ar: string;
  verified_by: string;
  created_at: string;
}

export interface AiActivityLogRecord {
  id: number;
  job_type: string;
  status: string;
  summary_ar: string;
  articles_discovered: number;
  articles_updated: number;
  sources_checked: number;
  error_message: string | null;
  duration_ms: number;
  created_at: string;
}

const DB_PATH = path.resolve(process.cwd(), 'starvice.db');
const BACKUP_DIR = path.resolve(process.cwd(), 'backups');

let lastBackupAt: string | null = null;
let lastIntegrityOk = true;
let lastIntegrityCheckAt: string | null = null;
let recoveryCount = 0;

export function isSqliteCorruptionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /malformed|SQLITE_CORRUPT|SQLITE_NOTADB|disk image/i.test(msg);
}

function applySafePragmas(instance: Database.Database): void {
  instance.pragma('busy_timeout = 10000');
  try {
    instance.pragma('journal_mode = WAL');
  } catch {
    // fallback if WAL cannot be toggled
  }
  // FULL sync + disabled mmap prevents torn schema pages on abrupt container restarts (SIGKILL)
  instance.pragma('synchronous = FULL');
  instance.pragma('wal_autocheckpoint = 200');
  instance.pragma('temp_store = MEMORY');
  instance.pragma('cache_size = -16000'); // 16 MB page cache
  try {
    instance.pragma('mmap_size = 0');
  } catch {
    // ignore
  }
  instance.pragma('foreign_keys = ON');
}

function backupCorruptFiles(dbPath: string): void {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(BACKUP_DIR, `auto_recovery_${stamp}`);
    fs.mkdirSync(dir, { recursive: true });
    for (const ext of ['', '-wal', '-shm']) {
      const f = `${dbPath}${ext}`;
      if (fs.existsSync(f)) {
        fs.copyFileSync(f, path.join(dir, path.basename(f)));
      }
    }
    console.warn(`[DB Self-Heal] Saved snapshot of damaged DB to ${dir}`);
  } catch (err) {
    console.warn('[DB Self-Heal] Failed saving backup snapshot:', err);
  }
}

function salvageIntoCleanDb(srcPath: string, dstPath: string): { ok: boolean; salvagedRows: number } {
  if (fs.existsSync(dstPath)) {
    fs.rmSync(dstPath, { force: true });
  }
  const src = new Database(srcPath, { readonly: true });
  const dst = new Database(dstPath);
  let salvagedRows = 0;

  let ok = false;
  try {
    dst.pragma('foreign_keys = OFF');
    let schemaRows: Array<{ type: string; name: string; sql: string }> = [];
    try {
      schemaRows = src
        .prepare(
          `SELECT type, name, sql FROM sqlite_master
           WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
           ORDER BY CASE type WHEN 'table' THEN 1 WHEN 'index' THEN 2 ELSE 3 END`
        )
        .all() as Array<{ type: string; name: string; sql: string }>;
    } catch {
      // Retry reading raw schema table if SQLite refuses schema parse due to a damaged index/trigger
      src.pragma('writable_schema = ON');
      schemaRows = src
        .prepare(
          `SELECT type, name, sql FROM sqlite_schema
           WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
           ORDER BY CASE type WHEN 'table' THEN 1 WHEN 'index' THEN 2 ELSE 3 END`
        )
        .all() as Array<{ type: string; name: string; sql: string }>;
    }

    for (const row of schemaRows) {
      if (row.type === 'table') {
        try {
          dst.exec(row.sql);
        } catch {
          // continue
        }
      }
    }

    for (const row of schemaRows) {
      if (row.type !== 'table') continue;
      const safeName = `"${row.name.replace(/"/g, '""')}"`;
      let cols: string[] = [];
      try {
        cols = (src.prepare(`PRAGMA table_info(${safeName})`).all() as Array<{ name: string }>).map(
          (c) => c.name
        );
      } catch {
        continue;
      }
      if (cols.length === 0) continue;
      const colList = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
      const placeholders = cols.map(() => '?').join(', ');
      const insertStmt = dst.prepare(
        `INSERT OR REPLACE INTO ${safeName} (${colList}) VALUES (${placeholders})`
      );

      try {
        const allRows = src.prepare(`SELECT ${colList} FROM ${safeName}`).all() as Record<
          string,
          unknown
        >[];
        const tx = dst.transaction((items: Record<string, unknown>[]) => {
          for (const item of items) {
            insertStmt.run(...cols.map((c) => item[c]));
          }
        });
        tx(allRows);
        salvagedRows += allRows.length;
      } catch {
        // Row-by-row salvage fallback for a damaged table
        let maxId = 1500;
        try {
          const m = src.prepare(`SELECT MAX(rowid) as m FROM ${safeName}`).get() as
            | { m: number | null }
            | undefined;
          if (m?.m && m.m > 0) maxId = Math.min(m.m + 100, 50_000);
        } catch {
          // keep bounded scan
        }
        const getOne = src.prepare(`SELECT ${colList} FROM ${safeName} WHERE rowid = ?`);
        for (let rid = 1; rid <= maxId; rid++) {
          try {
            const item = getOne.get(rid) as Record<string, unknown> | undefined;
            if (item) {
              insertStmt.run(...cols.map((c) => item[c]));
              salvagedRows += 1;
            }
          } catch {
            // skip unreadable row
          }
        }
      }
    }

    for (const row of schemaRows) {
      if (row.type === 'index' || row.type === 'trigger') {
        try {
          dst.exec(row.sql);
        } catch {
          // continue
        }
      }
    }

    try {
      const seqs = src.prepare('SELECT name, seq FROM sqlite_sequence').all() as Array<{
        name: string;
        seq: number;
      }>;
      for (const s of seqs) {
        try {
          const safe = `"${s.name.replace(/"/g, '""')}"`;
          const cur = dst.prepare(`SELECT COALESCE(MAX(rowid), 0) as m FROM ${safe}`).get() as {
            m: number;
          };
          dst.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(s.name);
          dst.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(
            s.name,
            Math.max(s.seq || 0, cur?.m || 0)
          );
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore if sqlite_sequence missing
    }

    dst.exec('VACUUM');
    const ic = dst.pragma('integrity_check', { simple: true });
    ok = ic === 'ok';
    return { ok, salvagedRows };
  } catch (err) {
    console.error('[DB Self-Heal] Salvage failed:', err instanceof Error ? err.message : err);
    return { ok: false, salvagedRows };
  } finally {
    try {
      src.close();
    } catch {
      // ignore
    }
    try {
      dst.close();
    } catch {
      // ignore
    }
    if (!ok) {
      for (const ext of ['', '-wal', '-shm']) {
        try {
          if (fs.existsSync(`${dstPath}${ext}`)) fs.rmSync(`${dstPath}${ext}`, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }
}

function openAndHealDatabase(dbPath: string): Database.Database {
  const verifyInstance = (candidate: Database.Database): 'ok' | 'busy' | 'corrupt' => {
    try {
      candidate.pragma('busy_timeout = 10000');
      const qc = candidate.pragma('quick_check(1)', { simple: true });
      return qc === 'ok' ? 'ok' : 'corrupt';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/SQLITE_BUSY|SQLITE_LOCKED|database is locked|busy/i.test(msg)) {
        return 'busy';
      }
      return isSqliteCorruptionError(err) ? 'corrupt' : 'busy';
    }
  };

  try {
    const candidate = new Database(dbPath);
    const status = verifyInstance(candidate);
    if (status === 'ok' || status === 'busy') {
      // Never treat SQLITE_BUSY / locked contention as corruption!
      applySafePragmas(candidate);
      lastIntegrityOk = status === 'ok';
      lastIntegrityCheckAt = new Date().toISOString();
      if (status === 'busy') {
        console.warn('[DB Self-Heal] Database temporarily busy during startup check; proceeding safely without overwriting.');
      }
      return candidate;
    }
    candidate.close();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (!isSqliteCorruptionError(err)) {
      console.error('[DB Self-Heal] Initial open failed (non-corruption):', msg);
      const retry = new Database(dbPath);
      applySafePragmas(retry);
      return retry;
    }
    console.error('[DB Self-Heal] Initial open failed:', msg);
  }

  // Self-healing path: snapshot damaged files, salvage rows cleanly, and swap in
  console.warn('[DB Self-Heal] Detected SQLite corruption! Starting automatic recovery...');
  recoveryCount += 1;
  backupCorruptFiles(dbPath);

  const tempClean = `${dbPath}.repaired.tmp`;
  const salvaged = salvageIntoCleanDb(dbPath, tempClean);
  if (salvaged.ok && fs.existsSync(tempClean)) {
    for (const ext of ['-wal', '-shm']) {
      if (fs.existsSync(`${dbPath}${ext}`)) {
        fs.rmSync(`${dbPath}${ext}`, { force: true });
      }
    }
    fs.renameSync(tempClean, dbPath);
    console.log(`[DB Self-Heal] Recovered ${salvaged.salvagedRows} rows cleanly into fresh starvice.db!`);
    const healed = new Database(dbPath);
    applySafePragmas(healed);
    lastIntegrityOk = true;
    lastIntegrityCheckAt = new Date().toISOString();
    return healed;
  }

  // Fallback: try restoring from latest verified rolling backup if salvage failed
  const latestBackup = path.join(BACKUP_DIR, 'starvice_latest.db');
  if (fs.existsSync(latestBackup)) {
    for (const ext of ['-wal', '-shm']) {
      if (fs.existsSync(`${dbPath}${ext}`)) {
        fs.rmSync(`${dbPath}${ext}`, { force: true });
      }
    }
    fs.copyFileSync(latestBackup, dbPath);
    console.warn('[DB Self-Heal] Restored starvice.db from latest verified rolling backup.');
    const restored = new Database(dbPath);
    applySafePragmas(restored);
    lastIntegrityOk = verifyInstance(restored) === 'ok';
    lastIntegrityCheckAt = new Date().toISOString();
    return restored;
  }

  // Last resort: drop corrupt WAL/SHM and open fresh if unrecoverable
  for (const ext of ['-wal', '-shm']) {
    if (fs.existsSync(`${dbPath}${ext}`)) {
      fs.rmSync(`${dbPath}${ext}`, { force: true });
    }
  }
  const fresh = new Database(dbPath);
  if (verifyInstance(fresh) === 'corrupt') {
    fresh.close();
    fs.rmSync(dbPath, { force: true });
    const rebuilt = new Database(dbPath);
    applySafePragmas(rebuilt);
    lastIntegrityOk = true;
    lastIntegrityCheckAt = new Date().toISOString();
    return rebuilt;
  }
  applySafePragmas(fresh);
  lastIntegrityOk = true;
  lastIntegrityCheckAt = new Date().toISOString();
  return fresh;
}

export const db = openAndHealDatabase(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title_ar TEXT NOT NULL,
    summary_ar TEXT NOT NULL,
    content_ar TEXT NOT NULL,
    title_en TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL CHECK (category IN ('gta_vi', 'gta_online', 'red_dead', 'rockstar_updates', 'rumors_leaks', 'gaming_news')),
    verification_status TEXT NOT NULL CHECK (verification_status IN ('OFFICIAL', 'UNCONFIRMED', 'FALSE_MISLEADING')),
    verification_reason_ar TEXT NOT NULL,
    verification_reason_en TEXT NOT NULL DEFAULT '',
    fact_check_evidence_json TEXT NOT NULL DEFAULT '[]',
    ai_analysis_ar TEXT NOT NULL DEFAULT '',
    ai_analysis_en TEXT NOT NULL DEFAULT '',
    youtube_video_ar TEXT NOT NULL DEFAULT '',
    youtube_title_ar TEXT NOT NULL DEFAULT '',
    youtube_video_en TEXT NOT NULL DEFAULT '',
    youtube_title_en TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    image_license TEXT NOT NULL,
    image_attribution TEXT NOT NULL DEFAULT 'STAR VICE Editorial Media',
    source_links_json TEXT NOT NULL DEFAULT '[]',
    published_at TEXT NOT NULL,
    discovered_at TEXT NOT NULL,
    last_verified_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0,
    auto_published INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
    content_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT UNIQUE NOT NULL,
    domain TEXT NOT NULL,
    priority_tier INTEGER NOT NULL DEFAULT 3,
    source_type TEXT NOT NULL DEFAULT 'press',
    enabled INTEGER NOT NULL DEFAULT 1,
    last_checked_at TEXT,
    last_status TEXT
  );

  CREATE TABLE IF NOT EXISTS verification_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    previous_status TEXT,
    new_status TEXT NOT NULL,
    reason_ar TEXT NOT NULL,
    evidence_summary_ar TEXT NOT NULL DEFAULT '',
    verified_by TEXT NOT NULL DEFAULT 'ai_autonomous',
    created_at TEXT NOT NULL,
    FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_type TEXT NOT NULL,
    status TEXT NOT NULL,
    summary_ar TEXT NOT NULL,
    articles_discovered INTEGER NOT NULL DEFAULT 0,
    articles_updated INTEGER NOT NULL DEFAULT 0,
    sources_checked INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_notifications (
    article_id INTEGER PRIMARY KEY,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    had_mention INTEGER NOT NULL DEFAULT 1,
    sent_at TEXT NOT NULL,
    FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS site_stats_daily (
    day TEXT PRIMARY KEY,
    visits INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS short_links (
    code TEXT PRIMARY KEY,
    article_id INTEGER,
    target_url TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS linked_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id TEXT UNIQUE NOT NULL,
    discord_username TEXT NOT NULL DEFAULT '',
    discord_global_name TEXT NOT NULL DEFAULT '',
    discord_avatar TEXT NOT NULL DEFAULT '',
    google_uid TEXT NOT NULL DEFAULT '',
    google_email TEXT NOT NULL DEFAULT '',
    google_name TEXT NOT NULL DEFAULT '',
    google_avatar TEXT NOT NULL DEFAULT '',
    privacy_pin_hash TEXT NOT NULL DEFAULT '',
    dm_verified_until TEXT NOT NULL DEFAULT '',
    pending_otp_hash TEXT NOT NULL DEFAULT '',
    pending_otp_expires_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_discord_id TEXT NOT NULL,
    service_name TEXT NOT NULL,
    plan_name TEXT NOT NULL DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'USD',
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    next_renewal_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bot_capability_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_user_id TEXT NOT NULL,
    discord_username TEXT NOT NULL,
    guild_id TEXT NOT NULL DEFAULT '',
    user_request TEXT NOT NULL,
    missing_capability TEXT NOT NULL,
    suggested_spec TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_muted_channels (
    channel_id TEXT PRIMARY KEY,
    muted_by TEXT NOT NULL,
    muted_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bot_learned_skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trigger_phrase TEXT NOT NULL,
    instruction TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_scheduled_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT,
    channel_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    due_at TEXT NOT NULL,
    timezone_label TEXT NOT NULL DEFAULT 'UTC',
    status TEXT NOT NULL DEFAULT 'pending',
    error_msg TEXT,
    created_at TEXT NOT NULL,
    executed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS discord_people_memory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_id TEXT NOT NULL,
    target_user_id TEXT,
    person_name TEXT NOT NULL,
    fact_key TEXT NOT NULL DEFAULT 'note',
    fact_value TEXT NOT NULL,
    saved_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_user_profiles (
    user_id TEXT PRIMARY KEY,
    preferred_name TEXT,
    style_notes TEXT NOT NULL DEFAULT '',
    personality_traits TEXT NOT NULL DEFAULT '',
    sample_phrases_json TEXT NOT NULL DEFAULT '[]',
    long_term_facts_json TEXT NOT NULL DEFAULT '[]',
    interactions_count INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_long_term_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_user_routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id TEXT NOT NULL,
    scope_id TEXT NOT NULL,
    routine_name TEXT NOT NULL,
    instructions TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_discord_id TEXT NOT NULL,
    label TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT 'Card',
    last4 TEXT NOT NULL,
    exp_month INTEGER NOT NULL DEFAULT 0,
    exp_year INTEGER NOT NULL DEFAULT 0,
    encrypted_number TEXT NOT NULL,
    auto_block_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    auto_block_triggered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_guild_settings (
    guild_id TEXT PRIMARY KEY,
    welcome_enabled INTEGER NOT NULL DEFAULT 0,
    welcome_channel_id TEXT NOT NULL DEFAULT '',
    welcome_message TEXT NOT NULL DEFAULT 'أهلاً بك يا {user} في {server}! نورتنا، أنت العضو رقم {count} 🎉',
    welcome_embed INTEGER NOT NULL DEFAULT 1,
    welcome_image_url TEXT NOT NULL DEFAULT '',
    ticket_category_id TEXT NOT NULL DEFAULT '',
    ticket_support_role_id TEXT NOT NULL DEFAULT '',
    ticket_panel_channel_id TEXT NOT NULL DEFAULT '',
    ticket_log_channel_id TEXT NOT NULL DEFAULT '',
    ticket_counter INTEGER NOT NULL DEFAULT 0,
    level_enabled INTEGER NOT NULL DEFAULT 0,
    level_mode TEXT NOT NULL DEFAULT 'dynamic',
    level_base_xp INTEGER NOT NULL DEFAULT 100,
    level_announce_channel_id TEXT NOT NULL DEFAULT '',
    level_reward_roles_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS discord_auto_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    trigger_text TEXT NOT NULL,
    match_type TEXT NOT NULL DEFAULT 'contains',
    response_text TEXT NOT NULL,
    use_embed INTEGER NOT NULL DEFAULT 0,
    embed_title TEXT NOT NULL DEFAULT '',
    embed_color TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_custom_buttons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    button_code TEXT UNIQUE NOT NULL,
    guild_id TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL,
    style TEXT NOT NULL DEFAULT 'primary',
    emoji TEXT NOT NULL DEFAULT '',
    action_type TEXT NOT NULL,
    action_payload_json TEXT NOT NULL DEFAULT '{}',
    click_count INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bot_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'feature',
    version_tag TEXT NOT NULL DEFAULT '',
    details_json TEXT NOT NULL DEFAULT '[]',
    posted_channel_id TEXT NOT NULL DEFAULT '',
    posted_guild_id TEXT NOT NULL DEFAULT '',
    posted_message_id TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT 'Tiro',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_discord_custom_buttons_code ON discord_custom_buttons(button_code);
  CREATE INDEX IF NOT EXISTS idx_bot_updates_created ON bot_updates(created_at DESC);

  CREATE TABLE IF NOT EXISTS discord_user_levels (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 0,
    messages_count INTEGER NOT NULL DEFAULT 0,
    last_xp_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS discord_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    owner_user_id TEXT NOT NULL,
    ticket_number INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    closed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS discord_away_status (
    user_id TEXT PRIMARY KEY,
    is_away INTEGER NOT NULL DEFAULT 0,
    custom_note TEXT NOT NULL DEFAULT '',
    auto_disable_on_return INTEGER NOT NULL DEFAULT 1,
    activated_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS discord_missed_mentions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_user_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    guild_name TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    message_content TEXT NOT NULL,
    bot_reply TEXT NOT NULL DEFAULT '',
    jump_url TEXT NOT NULL,
    delivered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_sessions (
    session_id TEXT PRIMARY KEY,
    discord_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    global_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gmail_messages_cache (
    owner_discord_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    sender TEXT NOT NULL DEFAULT '',
    date_str TEXT NOT NULL DEFAULT '',
    snippet TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    synced_at TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_discord_id, message_id)
  );

  CREATE TABLE IF NOT EXISTS instagram_accounts (
    owner_discord_id TEXT PRIMARY KEY,
    instagram_user_id TEXT NOT NULL DEFAULT '',
    instagram_username TEXT NOT NULL DEFAULT '',
    instagram_name TEXT NOT NULL DEFAULT '',
    profile_picture_url TEXT NOT NULL DEFAULT '',
    encrypted_access_token TEXT NOT NULL DEFAULT '',
    token_expires_at TEXT NOT NULL DEFAULT '',
    away_enabled INTEGER NOT NULL DEFAULT 0,
    auto_reply_all INTEGER NOT NULL DEFAULT 0,
    custom_away_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS instagram_inbox_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_discord_id TEXT NOT NULL,
    instagram_user_id TEXT NOT NULL,
    sender_ig_id TEXT NOT NULL,
    sender_username TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL DEFAULT '',
    incoming_text TEXT NOT NULL DEFAULT '',
    bot_reply TEXT NOT NULL DEFAULT '',
    replied_automatically INTEGER NOT NULL DEFAULT 0,
    delivered_to_discord INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_monitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    source_url TEXT NOT NULL,
    source_identifier TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    target_type TEXT NOT NULL DEFAULT 'channel',
    target_guild_id TEXT NOT NULL DEFAULT '',
    target_channel_id TEXT NOT NULL DEFAULT '',
    target_user_id TEXT NOT NULL DEFAULT '',
    last_item_id TEXT NOT NULL DEFAULT '',
    last_content_hash TEXT NOT NULL DEFAULT '',
    last_snippet TEXT NOT NULL DEFAULT '',
    last_checked_at TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_prank_traps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trap_code TEXT UNIQUE NOT NULL,
    guild_id TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    trap_type TEXT NOT NULL DEFAULT 'nitro_rickroll',
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    button_label TEXT NOT NULL DEFAULT '',
    button_style TEXT NOT NULL DEFAULT 'success',
    reveal_text TEXT NOT NULL DEFAULT '',
    reveal_image_url TEXT NOT NULL DEFAULT '',
    trigger_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_user_wallets (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL DEFAULT '',
    balance REAL NOT NULL DEFAULT 1000.0,
    rank_title TEXT NOT NULL DEFAULT 'عضو نشط',
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_passive_corpus (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL DEFAULT '',
    user_id TEXT NOT NULL DEFAULT '',
    username TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    sentiment TEXT NOT NULL DEFAULT 'neutral',
    extracted_slang TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tiro_evolution_memory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    insight_key TEXT UNIQUE NOT NULL,
    insight_value TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 1.0,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS discord_message_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL,
    author_id TEXT NOT NULL DEFAULT '',
    author_tag TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL DEFAULT 'delete',
    content TEXT NOT NULL DEFAULT '',
    old_content TEXT NOT NULL DEFAULT '',
    attachments_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_ticket_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    ticket_channel_id TEXT NOT NULL,
    reporter_id TEXT NOT NULL,
    accused_user_id TEXT NOT NULL DEFAULT '',
    claim_summary TEXT NOT NULL DEFAULT '',
    evidence_json TEXT NOT NULL DEFAULT '[]',
    verdict TEXT NOT NULL DEFAULT 'unproven',
    punishment_applied TEXT NOT NULL DEFAULT 'none',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_sent_dms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT NOT NULL UNIQUE,
    channel_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    sender_user_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_image_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    image_data TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    applied_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    giveaway_code TEXT UNIQUE NOT NULL,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL DEFAULT '',
    host_user_id TEXT NOT NULL,
    prize TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    winners_count INTEGER NOT NULL DEFAULT 1,
    required_role_id TEXT NOT NULL DEFAULT '',
    min_level INTEGER NOT NULL DEFAULT 0,
    bonus_roles_json TEXT NOT NULL DEFAULT '[]',
    banner_url TEXT NOT NULL DEFAULT '',
    ends_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    winners_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    ended_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS discord_giveaway_entries (
    giveaway_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    weight INTEGER NOT NULL DEFAULT 1,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (giveaway_id, user_id),
    FOREIGN KEY (giveaway_id) REFERENCES discord_giveaways(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS discord_game_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_code TEXT UNIQUE NOT NULL,
    game_type TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL DEFAULT '',
    host_user_id TEXT NOT NULL,
    opponent_user_id TEXT NOT NULL DEFAULT '',
    state_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    winner_user_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discord_game_stats (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    draws INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
  CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status, verification_status);
  CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_verification_article ON verification_history(article_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_subscriptions_owner ON subscriptions(owner_discord_id);
  CREATE INDEX IF NOT EXISTS idx_payment_cards_owner ON payment_cards(owner_discord_id);
  CREATE INDEX IF NOT EXISTS idx_discord_tasks_due ON discord_scheduled_tasks(status, due_at);
  CREATE INDEX IF NOT EXISTS idx_discord_people_scope ON discord_people_memory(scope_id, target_user_id);
  CREATE INDEX IF NOT EXISTS idx_discord_log_scope_user ON discord_long_term_log(scope_id, user_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_log_user ON discord_long_term_log(user_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_routines_owner ON discord_user_routines(owner_user_id, scope_id);
  CREATE INDEX IF NOT EXISTS idx_discord_auto_replies_guild ON discord_auto_replies(guild_id);
  CREATE INDEX IF NOT EXISTS idx_discord_tickets_guild ON discord_tickets(guild_id, status);
  CREATE INDEX IF NOT EXISTS idx_discord_levels_guild_xp ON discord_user_levels(guild_id, xp DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_missed_target ON discord_missed_mentions(target_user_id, delivered, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_sessions_exp ON discord_sessions(expires_at);
  CREATE INDEX IF NOT EXISTS idx_gmail_cache_owner ON gmail_messages_cache(owner_discord_id, synced_at DESC, sort_order ASC);
  CREATE INDEX IF NOT EXISTS idx_instagram_accounts_ig_id ON instagram_accounts(instagram_user_id);
  CREATE INDEX IF NOT EXISTS idx_instagram_inbox_owner ON instagram_inbox_logs(owner_discord_id, delivered_to_discord, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_monitors_status ON discord_monitors(status, last_checked_at);
  CREATE INDEX IF NOT EXISTS idx_discord_monitors_owner ON discord_monitors(owner_user_id, status);
  CREATE INDEX IF NOT EXISTS idx_discord_msg_logs_guild ON discord_message_logs(guild_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_msg_logs_author ON discord_message_logs(guild_id, author_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_ticket_cases_chan ON discord_ticket_cases(guild_id, ticket_channel_id);
  CREATE INDEX IF NOT EXISTS idx_discord_sent_dms_sender ON discord_sent_dms(sender_user_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_sent_dms_target ON discord_sent_dms(target_user_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_image_history_target ON discord_image_history(target_type, target_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_giveaways_due ON discord_giveaways(status, ends_at);
  CREATE INDEX IF NOT EXISTS idx_discord_giveaways_guild ON discord_giveaways(guild_id, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_games_guild ON discord_game_sessions(guild_id, status, id DESC);
  CREATE INDEX IF NOT EXISTS idx_discord_game_stats_pts ON discord_game_stats(guild_id, points DESC);
`);

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO system_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

export function computeContentHash(title: string, category: string): string {
  const normalized = `${category}:${title.trim().toLowerCase().replace(/\s+/g, ' ')}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

export function seedInitialData(): void {
  const defaultSettings: Record<string, string> = {
    auto_publish_enabled: 'true',
    scan_interval_minutes: '5',
    last_scheduled_run_at: '',
    next_scheduled_run_at: '',
    discord_enabled: 'true',
    discord_channel_id: '',
    discord_site_url: '',
    discord_role_id: '',
    discord_role_name: 'أخبار روكستار',
    site_visits_total: '0',
    daily_ai_limit: '5',
    daily_mentions_limit: '5',
    mentions_paused_day: '',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    if (getSetting(k) === null) {
      setSetting(k, v);
    }
  }

  const sourceCount = (db.prepare('SELECT COUNT(*) as c FROM sources').get() as { c: number }).c;
  if (sourceCount === 0) {
    const insertSource = db.prepare(
      `INSERT INTO sources (name, url, domain, priority_tier, source_type, enabled, last_checked_at, last_status)
       VALUES (?, ?, ?, ?, ?, 1, ?, 'Verified')`
    );
    const now = new Date().toISOString();
    const initialSources = [
      ['Rockstar Games Official Portal', 'https://www.rockstargames.com', 'rockstargames.com', 1, 'official_site'],
      ['Rockstar Games Newswire', 'https://www.rockstargames.com/newswire', 'rockstargames.com', 1, 'newswire'],
      ['Take-Two Interactive Investor Relations', 'https://www.take2games.com', 'take2games.com', 1, 'investor_relations'],
      ['Rockstar Games Verified X (@RockstarGames)', 'https://x.com/RockstarGames', 'x.com', 2, 'social'],
      ['Rockstar Games Grand Theft Auto VI Official', 'https://www.rockstargames.com/VI', 'rockstargames.com', 1, 'official_site'],
      ['Rockstar Support Knowledge Base', 'https://support.rockstargames.com', 'support.rockstargames.com', 2, 'official_site'],
    ] as const;

    for (const [name, url, domain, tier, type] of initialSources) {
      insertSource.run(name, url, domain, tier, type, now);
    }
  }

  const articleCount = (db.prepare('SELECT COUNT(*) as c FROM articles').get() as { c: number }).c;
  if (articleCount === 0) {
    const insertArticle = db.prepare(`
      INSERT INTO articles (
        slug, title_ar, summary_ar, content_ar, category,
        verification_status, verification_reason_ar, fact_check_evidence_json,
        ai_analysis_ar, image_url, image_license, image_attribution,
        source_links_json, published_at, discovered_at, last_verified_at,
        updated_at, is_featured, auto_published, status, content_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'published', ?)
    `);

    const insertHistory = db.prepare(`
      INSERT INTO verification_history (article_id, previous_status, new_status, reason_ar, evidence_summary_ar, verified_by, created_at)
      VALUES (?, NULL, ?, ?, ?, 'ai_autonomous', ?)
    `);

    const now = new Date();
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

    const seedArticles = [
      {
        slug: 'gta-vi-official-leonida-vice-city-roadmap',
        title_ar: 'خارطة طريق GTA VI الرسمية: روكستار وتيك-تو تؤكدان معالم ولاية ليونيدا ومدينة فايس سيتي',
        summary_ar:
          'تحليل شامل للمعلومات المؤكدة رسمياً حول عالم Grand Theft Auto VI والجدول الزمني للإطلاق بناءً على بيانات Rockstar Games وتقارير Take-Two Interactive.',
        content_ar: `أكدت شركة Rockstar Games والشركة الأم Take-Two Interactive عبر قنواتهما الرسمية أن الجزء القادم Grand Theft Auto VI سيعيد اللاعبين إلى ولاية ليونيدا الخيالية المستوحاة من فلوريدا، مع مدينة فايس سيتي كمركز حضري رئيسي نابض بالحياة.

ووفقاً للإعلانات الرسمية المنشورة على Rockstar Newswire وصفحة اللعبة الرسمية، يقود القصة الثنائي لوسيا وجيسون عبر بيئات متنوعة تمتد من الشواطئ المضيئة والأبراج الحديثة إلى المستنقعات والطرق السريعة الساحلية.

كما أوضحت Take-Two Interactive في بياناتها المالية الموجهة للمستثمرين التزامها بتقديم تجربة تقنية غير مسبوقة على منصات الجيل الحالي PlayStation 5 وXbox Series X|S، مع التركيز الصارم على جودة الصقل التقني وتفاصيل المحاكاة الحيوية للعالم المفتوح.

ويواصل فريق الذكاء الاصطناعي في STAR VICE رصد أي تحديثات لاحقة تصدر حصرياً عن بوابة Rockstar Newswire أو ملفات الإفصاح الرسمية لشركة Take-Two لتحديث هذا الملف فور صدور بيانات جديدة.`,
        category: 'gta_vi' as ArticleCategory,
        verification_status: 'OFFICIAL' as VerificationStatus,
        verification_reason_ar:
          'تم تصنيف الخبر كـ OFFICIAL لأن جميع التفاصيل الواردة مستندة مباشرة إلى الصفحة الرسمية للعبة Grand Theft Auto VI على موقع Rockstar Games والبيانات الفصلية الرسمية لشركة Take-Two Interactive.',
        fact_check_evidence: [
          {
            sourceName: 'Rockstar Games — Grand Theft Auto VI Official Page',
            sourceUrl: 'https://www.rockstargames.com/VI',
            sourceTier: 'المصدر الأولي الرسمي — Rockstar Games',
            claimChecked: 'تأكيد موقع الأحداث في ولاية ليونيدا ومدينة فايس سيتي ومنصات الإطلاق.',
            verdict: 'مطابق ومؤكد رسمياً',
            checkedAt: hoursAgo(2),
          },
          {
            sourceName: 'Take-Two Interactive Investor Relations',
            sourceUrl: 'https://www.take2games.com',
            sourceTier: 'المصدر الأولي الرسمي — الشركة الأم',
            claimChecked: 'التزام الشركة الأم بخطط الإطلاق الرسمية وتطوير الجيل الحالي.',
            verdict: 'مطابق ومؤكد في البيانات المالية',
            checkedAt: hoursAgo(2),
          },
        ],
        ai_analysis_ar:
          'يشير التقاطع بين الخطاب المالي الرسمي لشركة Take-Two والمواد المنشورة من Rockstar Games إلى أعلى درجات الموثوقية. لا يتضمن هذا التقرير أي استنتاجات غير مثبتة حول موعد الإطلاق على الحاسب الشخصي أو تفاصيل اللعب غير المعلنة.',
        image_url: 'https://i.ytimg.com/vi/T95WGWkx7P0/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Rockstar Games — GTA VI Official', url: 'https://www.rockstargames.com/VI', isPrimary: true },
          { title: 'Rockstar Newswire', url: 'https://www.rockstargames.com/newswire', isPrimary: true },
          { title: 'Take-Two Interactive', url: 'https://www.take2games.com', isPrimary: true },
        ],
        published_at: hoursAgo(4),
        discovered_at: hoursAgo(5),
        last_verified_at: hoursAgo(2),
        is_featured: 1,
      },
      {
        slug: 'gta-online-seasonal-operations-update',
        title_ar: 'تحديثات GTA Online: مهام تكتيكية جديدة ومكافآت مضاعفة في شبكة لوس سانتوس',
        summary_ar:
          'ملخص رسمي لأبرز الإضافات الأسبوعية والموسمية في GTA Online بما يشمل المركبات الجديدة ومضاعفات الأرباح داخل مهام التسلل والعمليات.',
        content_ar: `أصدرت Rockstar Games عبر مدونتها الرسمية Rockstar Newswire تفاصيل حزمة النشاطات والمكافآت الجديدة لطور GTA Online، والتي تركز على توسيع عمليات الأعمال السرية ورفع عوائد المهام التعاونية.

يتضمن التحديث تحسينات على توازن اللعب، وخصومات دورية على المرائب والمقرات التكتيكية، إلى جانب إتاحة مركبات معدلة ضمن معارض لوس سانتوس والمنصات المخصصة لأعضاء GTA+.

كما شددت روكستار عبر قنوات الدعم الفني الرسمية على استمرار تحديثات الأداء والاستقرار لخوادم الجيل الحالي وإضافة تحسينات متواصلة على تجربة اللاعبين الجدد والمحترفين.`,
        category: 'gta_online' as ArticleCategory,
        verification_status: 'OFFICIAL' as VerificationStatus,
        verification_reason_ar:
          'تم تأكيد الخبر مباشرة من خلال منشورات Rockstar Newswire الرسمية وبوابة الدعم الفني الخاصة بـ Rockstar Games.',
        fact_check_evidence: [
          {
            sourceName: 'Rockstar Games Newswire',
            sourceUrl: 'https://www.rockstargames.com/newswire',
            sourceTier: 'المصدر الأولي الرسمي — Rockstar Newswire',
            claimChecked: 'تفاصيل التحديث الأسبوعي والمكافآت والمركبات المضافة في GTA Online.',
            verdict: 'مؤكد عبر النشرة الإخبارية الرسمية',
            checkedAt: hoursAgo(3),
          },
        ],
        ai_analysis_ar:
          'تُظهر دورية تحديثات GTA Online استمرارية واضحة في دعم البنية الاقتصادية للطور بالتوازي مع مراحل التطوير النهائية للمشاريع المستقبلية في استوديوهات روكستار.',
        image_url: 'https://i.ytimg.com/vi/Rj2Jnbt-5p4/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Rockstar Newswire — GTA Online', url: 'https://www.rockstargames.com/newswire', isPrimary: true },
          { title: 'Rockstar Support', url: 'https://support.rockstargames.com', isPrimary: true },
        ],
        published_at: hoursAgo(9),
        discovered_at: hoursAgo(10),
        last_verified_at: hoursAgo(3),
        is_featured: 0,
      },
      {
        slug: 'red-dead-redemption-pc-and-frontier-support',
        title_ar: 'سلسلة Red Dead Redemption: استعراض الدعم الرسمي وإمكانيات الحاسب الشخصي للنسخة الكلاسيكية',
        summary_ar:
          'تغطية موثقة لتوافر Red Dead Redemption وتوسعة Undead Nightmare رسمياً على الحاسب الشخصي وتحديثات Red Dead Online الشهرية.',
        content_ar: `أكدت Rockstar Games رسمياً توفير تجربة Red Dead Redemption الكاملة مع توسعة Undead Nightmare على منصة الحاسب الشخصي بدقة 4K وتقنيات ترقية الأداء الحديثة ومعدلات الإطارات المرتفعة.

يأتي هذا التوجه الرسمي ليكمل حضور السلسلة عبر المنصات الحديثة بعد إطلاقها السابق على PlayStation 4 وNintendo Switch، مع تحسينات مخصصة للوحات المفاتيح والفأرة ودعم الشاشات فائقة العرض.

على صعيد آخر، تواصل روكستار نشر الفعاليات الشهرية في Red Dead Online عبر مدونة Newswire بمكافآت موجهة لأدوار صائدي الجوائز والتجار وجامعي المقتنيات.`,
        category: 'red_dead' as ArticleCategory,
        verification_status: 'OFFICIAL' as VerificationStatus,
        verification_reason_ar:
          'المعلومات مطابقة بالكامل للإعلانات الرسمية المنشورة على موقع Rockstar Games وRockstar Newswire.',
        fact_check_evidence: [
          {
            sourceName: 'Rockstar Games Official Website',
            sourceUrl: 'https://www.rockstargames.com',
            sourceTier: 'المصدر الأولي الرسمي — Rockstar Games',
            claimChecked: 'توفر Red Dead Redemption وتوسعة Undead Nightmare رسمياً على الحاسب الشخصي.',
            verdict: 'مؤكد من الموقع الرسمي',
            checkedAt: hoursAgo(6),
          },
        ],
        ai_analysis_ar:
          'يمثل إتاحة النسخة الكلاسيكية على الحاسب خطوة توثيقية مهمة لأرشيف روكستار، بينما تبقى احتمالات تطوير أجزاء جديدة ضمن دائرة الصمت الرسمي حتى اللحظة.',
        image_url: 'https://i.ytimg.com/vi/gmA6MrX81z4/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Rockstar Games', url: 'https://www.rockstargames.com', isPrimary: true },
          { title: 'Rockstar Newswire', url: 'https://www.rockstargames.com/newswire', isPrimary: true },
        ],
        published_at: hoursAgo(18),
        discovered_at: hoursAgo(19),
        last_verified_at: hoursAgo(6),
        is_featured: 0,
      },
      {
        slug: 'take-two-rockstar-studio-expansion-and-engine-updates',
        title_ar: 'تحديثات استوديوهات روكستار: تقارير التوظيف وبنية محرك RAGE في المشاريع المستقبلية',
        summary_ar:
          'متابعة للبيانات الرسمية الصادرة عن Take-Two Interactive حول استثمارات التطوير وتحديثات البنية التقنية لاستوديوهات Rockstar Games.',
        content_ar: `كشفت البيانات المنشورة عبر بوابة Take-Two Interactive الرسمية ومراجعات التحديثات الإدارية عن استمرار التوسع في القدرات الهندسية داخل استوديوهات Rockstar Games العالمية لدعم الإنتاج الضخم للألعاب القادمة.

تركز الإعلانات المفتوحة على مهندسي الإضاءة الفيزيائية، ومحاكاة الطقس والديناميكا السائلة، وأنظمة الذكاء الاصطناعي التفاعلي للشخصيات غير القابلة للعب ضمن محرك RAGE المطور داخلياً.

ورغم تكثيف التكهنات حول طبيعة المشاريع الجانبية غير المعلنة، تلتزم STAR VICE بالاقتصار على ما ورد في البيانات الرسمية والوثائق المفتوحة دون الجزم بمشاريع لم تُعلن عنها الشركة الأم.`,
        category: 'rockstar_updates' as ArticleCategory,
        verification_status: 'OFFICIAL' as VerificationStatus,
        verification_reason_ar:
          'يستند التقرير إلى البيانات الرسمية الصادرة عن Take-Two Interactive وإعلانات التوظيف والمعلومات المؤسسية المنشورة في المواقع الرسمية لروكستار.',
        fact_check_evidence: [
          {
            sourceName: 'Take-Two Interactive Corporate Portal',
            sourceUrl: 'https://www.take2games.com',
            sourceTier: 'المصدر الأولي الرسمي — Take-Two Interactive',
            claimChecked: 'الاستثمار المؤسسي في استوديوهات Rockstar Games وتطوير التقنية الداخلية.',
            verdict: 'مؤكد في الإفصاحات الرسمية',
            checkedAt: hoursAgo(8),
          },
        ],
        ai_analysis_ar:
          'تشير كثافة التوظيف الهندسي المتخصص في الفيزياء والإضاءة إلى تركيز استثنائي على جودة المحرك الأساسي استعداداً للمرحلة القادمة من ألعاب الجيل الحالي.',
        image_url: 'https://i.ytimg.com/vi/AvBcfBrBl60/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Take-Two Interactive', url: 'https://www.take2games.com', isPrimary: true },
          { title: 'Rockstar Games', url: 'https://www.rockstargames.com', isPrimary: true },
        ],
        published_at: hoursAgo(26),
        discovered_at: hoursAgo(28),
        last_verified_at: hoursAgo(8),
        is_featured: 0,
      },
      {
        slug: 'unconfirmed-gta-vi-map-expansion-rumor-check',
        title_ar: 'شائعة متداولة حول خريطة إضافية ومهام بحرية سرية في GTA VI: تقييم الأدلة المتاحة',
        summary_ar:
          'فحص استقصائي للشائعات المتداولة في المنتديات حول توسعات خريطة ليونيدا ونظام الطيران التجاري، مع توضيح أسباب عدم تأكيدها رسمياً.',
        content_ar: `تداولت مجتمعات اللاعبين ومنصات التواصل خلال الأيام الماضية ادعاءات تشير إلى وجود جزر خارجية قابلة للاستكشاف خارج حدود خريطة ليونيدا الأساسية في Grand Theft Auto VI، بالإضافة إلى تفاصيل حول ميكانيكيات اقتصاد السفن والرحلات الجوية.

عند فحص هذه الادعاءات عبر محرك التحقق في STAR VICE ومقارنتها بجميع البيانات الرسمية المنشورة على Rockstar Games وRockstar Newswire وبيانات Take-Two، لم يتم العثور على أي إشارة أو تأكيد رسمي يدعم هذه المزاعم حتى تاريخ التحقق.

تنصح هيئة التحرير بالتعامل مع هذه التسريبات على أنها تكهنات مجتمعية غير مؤكدة إلى أن يصدر تصريح رسمي أو عرض توضيحي مباشر من Rockstar Games.`,
        category: 'rumors_leaks' as ArticleCategory,
        verification_status: 'UNCONFIRMED' as VerificationStatus,
        verification_reason_ar:
          'تم تصنيف الخبر كـ UNCONFIRMED لأن الادعاءات صادرة عن منشورات مجتمعية غير رسمية دون أي تأكيد أو نفي من Rockstar Games أو Take-Two Interactive.',
        fact_check_evidence: [
          {
            sourceName: 'Rockstar Newswire Archive Check',
            sourceUrl: 'https://www.rockstargames.com/newswire',
            sourceTier: 'المصدر الأولي الرسمي — تحقق بالغياب',
            claimChecked: 'البحث عن أي ذكر رسمي لجزر خارجية أو نظام طيران تجاري في GTA VI.',
            verdict: 'لا يوجد أي تأكيد رسمي حتى الآن',
            checkedAt: hoursAgo(1),
          },
          {
            sourceName: 'Rockstar Games X (@RockstarGames)',
            sourceUrl: 'https://x.com/RockstarGames',
            sourceTier: 'الحساب الرسمي الموثق',
            claimChecked: 'مراجعة التصريحات الرسمية الأخيرة للحساب الموثق.',
            verdict: 'لم يصدر أي إعلان مطابق',
            checkedAt: hoursAgo(1),
          },
        ],
        ai_analysis_ar:
          'تتشابه هذه الشائعات مع أنماط التوقعات المتكررة قبل كل إصدار رئيسي لروكستار. تم فصل الحقائق المؤكدة لولاية ليونيدا عن الإضافات التخمينية لحماية القارئ من الخلط.',
        image_url: 'https://i.ytimg.com/vi/rz1B4B2yBZY/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Rockstar Newswire (للتحقق الرسمي)', url: 'https://www.rockstargames.com/newswire', isPrimary: true },
        ],
        published_at: hoursAgo(14),
        discovered_at: hoursAgo(15),
        last_verified_at: hoursAgo(1),
        is_featured: 0,
      },
      {
        slug: 'debunked-fake-gta-vi-beta-pc-download-scam',
        title_ar: 'تحذير وفحص حقائق: زيف الروابط المتداولة لتجربة نسخة بيتا مبكرة من GTA VI على الحاسب',
        summary_ar:
          'تنبيه تقني وتحقق صارم ينفي صحة الروابط والملفات المروجة عبر مواقع التواصل تحت مسمى "نسخة اختبار مغلقة لـ GTA VI".',
        content_ar: `رصد نظام الذكاء الاصطناعي في STAR VICE انتشار منشورات مضللة ومقاطع مزيفة تدعي توفير وصول مبكر أو نسخة بيتا تجريبية من Grand Theft Auto VI على الحاسب الشخصي أو الهواتف عبر روابط تحميل خارجية.

بعد مطابقة هذه الادعاءات مع السياسات الرسمية لشركة Rockstar Games ومستودع أخبار Rockstar Newswire، يتأكد بشكل قاطع أنه لا توجد أي نسخة بيتا عامة أو خاصة متاحة للتحميل، وأن اللعبة معلنة رسمياً لمنصات PlayStation 5 وXbox Series X|S فقط في المرحلة الأولى.

تؤكد STAR VICE أن هذه الروابط تمثل محاولات تصيد إلكتروني وبرمجيات خبيثة، ويجب عدم تحميل أي ملفات خارج القنوات الرسمية لشركة Rockstar Games.`,
        category: 'rumors_leaks' as ArticleCategory,
        verification_status: 'FALSE_MISLEADING' as VerificationStatus,
        verification_reason_ar:
          'تم تصنيف الخبر كـ FALSE / MISLEADING لأن الأدلة الرسمية تؤكد عدم وجود أي برنامج بيتا عام لـ GTA VI وعدم توفر نسخة للحاسب الشخصي للتحميل، مما يتناقض كلياً مع الادعاءات المنتشرة.',
        fact_check_evidence: [
          {
            sourceName: 'Rockstar Games — Grand Theft Auto VI Official Page',
            sourceUrl: 'https://www.rockstargames.com/VI',
            sourceTier: 'المصدر الأولي الرسمي — Rockstar Games',
            claimChecked: 'التحقق من وجود برنامج اختبار بيتا أو روابط تحميل على الحاسب الشخصي.',
            verdict: 'مناقض للدليل الرسمي — لا توجد نسخة بيتا متاحة',
            checkedAt: hoursAgo(1),
          },
          {
            sourceName: 'Rockstar Support Security Advisories',
            sourceUrl: 'https://support.rockstargames.com',
            sourceTier: 'بوابة الدعم الرسمية — Rockstar Games',
            claimChecked: 'الروابط الخارجية غير الرسمية التي تطلب بيانات الحساب أو تحميل ملفات تنفيذية.',
            verdict: 'مخالف لإعلانات روكستار الرسمية',
            checkedAt: hoursAgo(1),
          },
        ],
        ai_analysis_ar:
          'يُظهر فحص الروابط المروجة أنماط احتيال متكررة تستغل الزخم الإعلامي حول GTA VI. جميع الاختبارات الداخلية لشركة روكستار مغلقة وسرية ولا تُوزع عبر روابط مجتمعية.',
        image_url: 'https://i.ytimg.com/vi/QdBZY2fkU-0/maxresdefault.jpg',
        image_license: 'Official Rockstar Games Media (YouTube Press Thumbnail)',
        image_attribution: 'Rockstar Games Official Channel',
        source_links: [
          { title: 'Rockstar Games — GTA VI Official', url: 'https://www.rockstargames.com/VI', isPrimary: true },
          { title: 'Rockstar Support', url: 'https://support.rockstargames.com', isPrimary: true },
        ],
        published_at: hoursAgo(7),
        discovered_at: hoursAgo(7),
        last_verified_at: hoursAgo(1),
        is_featured: 0,
      },
    ];

    for (const art of seedArticles) {
      const hash = computeContentHash(art.title_ar, art.category);
      const res = insertArticle.run(
        art.slug,
        art.title_ar,
        art.summary_ar,
        art.content_ar,
        art.category,
        art.verification_status,
        art.verification_reason_ar,
        JSON.stringify(art.fact_check_evidence),
        art.ai_analysis_ar,
        art.image_url,
        art.image_license,
        art.image_attribution,
        JSON.stringify(art.source_links),
        art.published_at,
        art.discovered_at,
        art.last_verified_at,
        art.last_verified_at,
        art.is_featured,
        hash
      );
      insertHistory.run(
        res.lastInsertRowid,
        art.verification_status,
        art.verification_reason_ar,
        art.fact_check_evidence.map((e) => `${e.sourceName}: ${e.verdict}`).join(' | '),
        art.last_verified_at
      );
    }

    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
       VALUES ('scheduled_scan', 'completed', 'التحقق التأسيسي الأولي ومطابقة قاعدة الأخبار مع المصادر الرسمية لروكستار وتيك-تو.', 6, 0, 6, 1420, ?)`
    ).run(hoursAgo(2));
  } else {
    // Upgrade legacy local seed images to verified real Rockstar web images
    const webImageUpgrade: Record<string, string> = {
      '/src/assets/images/hero_vice_skyline_1797360176277.jpg': 'https://i.ytimg.com/vi/T95WGWkx7P0/maxresdefault.jpg',
      '/src/assets/images/cover_gta_online_heist_1797360176036.jpg': 'https://i.ytimg.com/vi/Rj2Jnbt-5p4/maxresdefault.jpg',
      '/src/assets/images/cover_red_dead_frontier_1797360177682.jpg': 'https://i.ytimg.com/vi/gmA6MrX81z4/maxresdefault.jpg',
      '/src/assets/images/cover_rockstar_studio_1797360176913.jpg': 'https://i.ytimg.com/vi/AvBcfBrBl60/maxresdefault.jpg',
      '/src/assets/images/cover_rumors_encrypted_1797360177521.jpg': 'https://i.ytimg.com/vi/rz1B4B2yBZY/maxresdefault.jpg',
      '/src/assets/images/cover_gta_vi_dossier_1797360175531.jpg': 'https://i.ytimg.com/vi/QdBZY2fkU-0/maxresdefault.jpg',
    };
    const updateImgStmt = db.prepare(
      `UPDATE articles SET image_url = ?, image_license = 'Official Rockstar Games Media (Web)', image_attribution = 'Rockstar Games Official Channel' WHERE image_url = ?`
    );
    for (const [oldPath, newWebUrl] of Object.entries(webImageUpgrade)) {
      updateImgStmt.run(newWebUrl, oldPath);
    }
  }

  // Ensure bilingual & YouTube columns exist on existing DBs
  const existingCols = new Set(
    (db.prepare('PRAGMA table_info(articles)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const migrations: Array<[string, string]> = [
    ['title_en', "TEXT NOT NULL DEFAULT ''"],
    ['summary_en', "TEXT NOT NULL DEFAULT ''"],
    ['content_en', "TEXT NOT NULL DEFAULT ''"],
    ['verification_reason_en', "TEXT NOT NULL DEFAULT ''"],
    ['ai_analysis_en', "TEXT NOT NULL DEFAULT ''"],
    ['youtube_video_ar', "TEXT NOT NULL DEFAULT ''"],
    ['youtube_title_ar', "TEXT NOT NULL DEFAULT ''"],
    ['youtube_video_en', "TEXT NOT NULL DEFAULT ''"],
    ['youtube_title_en', "TEXT NOT NULL DEFAULT ''"],
    ['publish_source', "TEXT NOT NULL DEFAULT 'archive'"],
    ['short_code', "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, def] of migrations) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE articles ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure had_mention column exists on discord_notifications for existing DBs
  const discordCols = new Set(
    (db.prepare('PRAGMA table_info(discord_notifications)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!discordCols.has('had_mention')) {
    db.exec('ALTER TABLE discord_notifications ADD COLUMN had_mention INTEGER NOT NULL DEFAULT 1');
  }

  // Ensure card_id & auto-cancel cutoff columns exist on subscriptions for existing DBs
  const subCols = new Set(
    (db.prepare('PRAGMA table_info(subscriptions)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  const subMigrations: Array<[string, string]> = [
    ['card_id', 'INTEGER'],
    ['auto_cancel_date', "TEXT NOT NULL DEFAULT ''"],
    ['auto_cancel_triggered', 'INTEGER NOT NULL DEFAULT 0'],
    ['cancel_url', "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, def] of subMigrations) {
    if (!subCols.has(col)) {
      db.exec(`ALTER TABLE subscriptions ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure persistent encrypted Google Workspace token columns exist on linked_users
  const linkedCols = new Set(
    (db.prepare('PRAGMA table_info(linked_users)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  const linkedMigrations: Array<[string, string]> = [
    ['encrypted_google_token', "TEXT NOT NULL DEFAULT ''"],
    ['google_token_updated_at', "TEXT NOT NULL DEFAULT ''"],
    ['google_token_expired', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [col, def] of linkedMigrations) {
    if (!linkedCols.has(col)) {
      db.exec(`ALTER TABLE linked_users ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure welcome delivery, mention, server profile & protection columns exist on discord_guild_settings
  const guildSettingsCols = new Set(
    (db.prepare('PRAGMA table_info(discord_guild_settings)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  const guildMigrations: Array<[string, string]> = [
    ['welcome_delivery', "TEXT NOT NULL DEFAULT 'channel'"],
    ['welcome_mention_user', 'INTEGER NOT NULL DEFAULT 0'],
    ['bot_nickname', "TEXT NOT NULL DEFAULT ''"],
    ['server_profile_bio', "TEXT NOT NULL DEFAULT ''"],
    ['server_tone', "TEXT NOT NULL DEFAULT ''"],
    ['server_instructions', "TEXT NOT NULL DEFAULT ''"],
    ['server_accent_color', "TEXT NOT NULL DEFAULT '#8B5CF6'"],
    ['mod_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['mod_profanity_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['mod_anti_spam_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['mod_anti_links_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['mod_mute_minutes', 'INTEGER NOT NULL DEFAULT 10'],
    ['mod_max_warnings', 'INTEGER NOT NULL DEFAULT 2'],
    ['mod_custom_bad_words', "TEXT NOT NULL DEFAULT ''"],
    ['mod_log_channel_id', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_ai_admin_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['message_log_channel_id', "TEXT NOT NULL DEFAULT ''"],
    ['bot_updates_channel_id', "TEXT NOT NULL DEFAULT ''"],
    ['bot_guild_avatar_url', "TEXT NOT NULL DEFAULT ''"],
    ['welcome_thumbnail_url', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_panel_message_id', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_panel_title', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_panel_description', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_panel_color', "TEXT NOT NULL DEFAULT '#0ea5e9'"],
    ['ticket_panel_thumbnail_url', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_panel_image_url', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_welcome_thumbnail_url', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_welcome_image_url', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_welcome_title', "TEXT NOT NULL DEFAULT ''"],
    ['ticket_welcome_description', "TEXT NOT NULL DEFAULT ''"],
    ['welcome_mention_auto_delete', 'INTEGER NOT NULL DEFAULT 0'],
    ['welcome_mention_delete_delay_sec', 'INTEGER NOT NULL DEFAULT 5'],
  ];
  for (const [col, def] of guildMigrations) {
    if (!guildSettingsCols.has(col)) {
      db.exec(`ALTER TABLE discord_guild_settings ADD COLUMN ${col} ${def}`);
    }
  }

  // Ensure skill evolution columns on bot_learned_skills
  const skillCols = new Set(
    (db.prepare('PRAGMA table_info(bot_learned_skills)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const skillMigrations: Array<[string, string]> = [
    ['skill_type', "TEXT NOT NULL DEFAULT 'rule'"],
    ['action_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['scope_id', "TEXT NOT NULL DEFAULT 'global'"],
    ['times_used', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [col, def] of skillMigrations) {
    if (!skillCols.has(col)) {
      db.exec(`ALTER TABLE bot_learned_skills ADD COLUMN ${col} ${def}`);
    }
  }

  // One-time migration: enable autonomous moderation & ticket judge on existing guilds initialized at 0
  const autoModFlag = db
    .prepare("SELECT value FROM system_settings WHERE key = 'auto_mod_defaults_v2'")
    .get() as { value: string } | undefined;
  if (!autoModFlag) {
    db.prepare(
      `UPDATE discord_guild_settings
       SET mod_enabled = 1,
           mod_profanity_enabled = 1,
           mod_anti_spam_enabled = 1,
           ticket_ai_admin_enabled = 1
       WHERE mod_enabled = 0 AND mod_profanity_enabled = 0 AND mod_anti_spam_enabled = 0 AND ticket_ai_admin_enabled = 0`
    ).run();
    db.prepare(
      `INSERT OR REPLACE INTO system_settings (key, value) VALUES ('auto_mod_defaults_v2', 'true')`
    ).run();
  }

  // Ensure ai_admin_active column exists on discord_tickets
  const ticketCols = new Set(
    (db.prepare('PRAGMA table_info(discord_tickets)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!ticketCols.has('ai_admin_active')) {
    db.exec('ALTER TABLE discord_tickets ADD COLUMN ai_admin_active INTEGER NOT NULL DEFAULT 0');
  }

  // Ensure auto_on_offline column exists on discord_away_status
  const awayCols = new Set(
    (db.prepare('PRAGMA table_info(discord_away_status)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!awayCols.has('auto_on_offline')) {
    db.exec('ALTER TABLE discord_away_status ADD COLUMN auto_on_offline INTEGER NOT NULL DEFAULT 0');
  }

  // Ensure image_url & reaction_emoji columns exist on discord_auto_replies
  const autoReplyCols = new Set(
    (db.prepare('PRAGMA table_info(discord_auto_replies)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!autoReplyCols.has('image_url')) {
    db.exec("ALTER TABLE discord_auto_replies ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  }
  if (!autoReplyCols.has('reaction_emoji')) {
    db.exec("ALTER TABLE discord_auto_replies ADD COLUMN reaction_emoji TEXT NOT NULL DEFAULT ''");
  }

  // Safely migrate existing SQLite articles table CHECK constraint to allow 'gaming_news'
  const schemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'articles'")
    .get() as { sql?: string } | undefined;
  if (schemaRow?.sql && !schemaRow.sql.includes('gaming_news')) {
    db.pragma('foreign_keys = OFF');
    const migrateTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE articles_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          title_ar TEXT NOT NULL,
          summary_ar TEXT NOT NULL,
          content_ar TEXT NOT NULL,
          title_en TEXT NOT NULL DEFAULT '',
          summary_en TEXT NOT NULL DEFAULT '',
          content_en TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL CHECK (category IN ('gta_vi', 'gta_online', 'red_dead', 'rockstar_updates', 'rumors_leaks', 'gaming_news')),
          verification_status TEXT NOT NULL CHECK (verification_status IN ('OFFICIAL', 'UNCONFIRMED', 'FALSE_MISLEADING')),
          verification_reason_ar TEXT NOT NULL,
          verification_reason_en TEXT NOT NULL DEFAULT '',
          fact_check_evidence_json TEXT NOT NULL DEFAULT '[]',
          ai_analysis_ar TEXT NOT NULL DEFAULT '',
          ai_analysis_en TEXT NOT NULL DEFAULT '',
          youtube_video_ar TEXT NOT NULL DEFAULT '',
          youtube_title_ar TEXT NOT NULL DEFAULT '',
          youtube_video_en TEXT NOT NULL DEFAULT '',
          youtube_title_en TEXT NOT NULL DEFAULT '',
          image_url TEXT NOT NULL,
          image_license TEXT NOT NULL,
          image_attribution TEXT NOT NULL DEFAULT 'STAR VICE Editorial Media',
          source_links_json TEXT NOT NULL DEFAULT '[]',
          published_at TEXT NOT NULL,
          discovered_at TEXT NOT NULL,
          last_verified_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          is_featured INTEGER NOT NULL DEFAULT 0,
          auto_published INTEGER NOT NULL DEFAULT 0,
          publish_source TEXT NOT NULL DEFAULT 'archive',
          status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
          content_hash TEXT NOT NULL
        );

        INSERT INTO articles_new (
          id, slug, title_ar, summary_ar, content_ar,
          title_en, summary_en, content_en,
          category, verification_status, verification_reason_ar, verification_reason_en,
          fact_check_evidence_json, ai_analysis_ar, ai_analysis_en,
          youtube_video_ar, youtube_title_ar, youtube_video_en, youtube_title_en,
          image_url, image_license, image_attribution,
          source_links_json, published_at, discovered_at, last_verified_at,
          updated_at, is_featured, auto_published, publish_source, status, content_hash
        )
        SELECT
          id, slug, title_ar, summary_ar, content_ar,
          title_en, summary_en, content_en,
          category, verification_status, verification_reason_ar, verification_reason_en,
          fact_check_evidence_json, ai_analysis_ar, ai_analysis_en,
          youtube_video_ar, youtube_title_ar, youtube_video_en, youtube_title_en,
          image_url, image_license, image_attribution,
          source_links_json, published_at, discovered_at, last_verified_at,
          updated_at, is_featured, auto_published,
          CASE WHEN auto_published = 1 THEN 'scheduled' ELSE 'archive' END,
          status, content_hash
        FROM articles;

        DROP TABLE articles;
        ALTER TABLE articles_new RENAME TO articles;
        CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category);
        CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status, verification_status);
        CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_at DESC);
      `);
    });
    migrateTx();
    db.pragma('foreign_keys = ON');
  }

  // Populate English translations & verified AR/EN YouTube explanation videos on seeded articles
  const bilingualPatches: Array<{
    slug: string;
    title_en: string;
    summary_en: string;
    content_en: string;
    verification_reason_en: string;
    ai_analysis_en: string;
    youtube_video_ar: string;
    youtube_title_ar: string;
    youtube_video_en: string;
    youtube_title_en: string;
  }> = [
    {
      slug: 'gta-vi-official-leonida-vice-city-roadmap',
      title_en:
        'Official GTA VI Roadmap: Rockstar & Take-Two Confirm Leonida, Vice City, and Launch Details',
      summary_en:
        'A verified breakdown of all officially confirmed Grand Theft Auto VI details sourced directly from Rockstar Games and Take-Two Interactive.',
      content_en: `Rockstar Games and parent company Take-Two Interactive have officially confirmed through primary channels that Grand Theft Auto VI returns players to the fictional state of Leonida, anchored by a modern Vice City.

According to official announcements on Rockstar Newswire and the game's official portal, the story follows dual protagonists Lucia and Jason across sunlit beaches, sprawling urban corridors, wetlands, and coastal highways.

Take-Two Interactive investor disclosures reiterate the studio's commitment to delivering a landmark technical leap on PlayStation 5 and Xbox Series X|S, prioritizing polish and living open-world simulation.

STAR VICE continues monitoring Rockstar Newswire and Take-Two investor filings to update this dossier immediately when additional primary announcements arrive.`,
      verification_reason_en:
        'Classified as OFFICIAL because every detail comes directly from Rockstar Games official Grand Theft Auto VI channels and Take-Two Interactive financial reports.',
      ai_analysis_en:
        'Cross-referencing Take-Two earnings briefings with Rockstar Games official media confirms maximum reliability. Unannounced platform dates and speculative mechanics remain excluded.',
      youtube_video_ar: 'BDObNyLpYlU',
      youtube_title_ar: 'قصة وتفاصيل GTA VI الكاملة — شرح عربي',
      youtube_video_en: 'FV93IVwJP_4',
      youtube_title_en: 'GTA 6 Launch Trailer Breakdown — Everything Confirmed',
    },
    {
      slug: 'gta-online-seasonal-operations-update',
      title_en:
        'GTA Online Updates: New Tactical Operations & Double Rewards Across Los Santos',
      summary_en:
        'Official recap of the latest GTA Online weekly and seasonal updates, featuring new vehicles, business bonuses, and mission payouts.',
      content_en: `Rockstar Games detailed the latest wave of GTA Online operations and bonus rewards on Rockstar Newswire, spotlighting tactical covert missions and increased co-op payouts.

The update introduces balance refinements, rotating discounts on garages and tactical headquarters, plus newly tuned vehicles in Los Santos showrooms and GTA+ benefits.

Rockstar Support notes also emphasize ongoing stability and performance optimizations for current-gen servers.`,
      verification_reason_en:
        'Directly confirmed via official Rockstar Newswire announcements and Rockstar Support release notes.',
      ai_analysis_en:
        'Regular GTA Online updates demonstrate sustained live-service support running in parallel with Rockstar Games flagship releases.',
      youtube_video_ar: 'ViGEwkk3ySI',
      youtube_title_ar: 'شرح تحديث GTA Online الجديد والمهام',
      youtube_video_en: 'c3gd6_5Yz8w',
      youtube_title_en: 'GTA Online Complete Update & Business Breakdown',
    },
    {
      slug: 'red-dead-redemption-pc-and-frontier-support',
      title_en:
        'Red Dead Redemption Series: Official PC Capabilities & Frontier Online Support',
      summary_en:
        'Verified coverage of Red Dead Redemption and Undead Nightmare on PC alongside monthly Red Dead Online events.',
      content_en: `Rockstar Games officially brought the complete Red Dead Redemption experience and Undead Nightmare to PC with native 4K support, modern upscaling technologies, and unlocked frame rates.

This follows previous modern releases on PlayStation 4 and Nintendo Switch, adding dedicated keyboard, mouse, and ultrawide monitor enhancements.

Meanwhile, monthly Red Dead Online events continue on Rockstar Newswire with rotating role bonuses for Bounty Hunters, Traders, and Collectors.`,
      verification_reason_en:
        'Fully aligned with official product announcements published on Rockstar Games and Rockstar Newswire.',
      ai_analysis_en:
        'Bringing the classic title to PC completes Rockstar modern archive coverage, while any unannounced future entries remain unconfirmed until official word.',
      youtube_video_ar: '0JixmJxUfKw',
      youtube_title_ar: 'شرح شامل لسلسلة Red Dead Redemption بالعربي',
      youtube_video_en: 'gtRXNeSgdsU',
      youtube_title_en: 'Red Dead Redemption PC Analysis & Overview',
    },
    {
      slug: 'take-two-rockstar-studio-expansion-and-engine-updates',
      title_en:
        'Rockstar Studios Update: Engineering Expansion & RAGE Engine Advances',
      summary_en:
        'Tracking official Take-Two Interactive disclosures and Rockstar studio engineering investments in next-gen RAGE systems.',
      content_en: `Corporate updates from Take-Two Interactive and Rockstar Games open engineering listings highlight continued expansion across global Rockstar studios.

Development teams continue advancing physically based lighting, weather and fluid simulation, and interactive NPC AI systems inside the proprietary RAGE engine.

STAR VICE restricts studio coverage strictly to disclosed filings and official job listings without speculating on unannounced titles.`,
      verification_reason_en:
        'Based directly on official Take-Two Interactive corporate disclosures and public Rockstar Games studio listings.',
      ai_analysis_en:
        'Sustained investment in physics and rendering engineers signals continued long-term refinement of Rockstar proprietary RAGE technology.',
      youtube_video_ar: '2t9gE9wZdbg',
      youtube_title_ar: 'شرح وتاريخ محرك RAGE Engine من روكستار',
      youtube_video_en: 'WVi_SEcyPqM',
      youtube_title_en: 'How Rockstar RAGE Engine Outclasses Commercial Tech',
    },
    {
      slug: 'unconfirmed-gta-vi-map-expansion-rumor-check',
      title_en:
        'Circulating Rumor: Offshore Islands & Commercial Aviation Claims in GTA VI Fact-Checked',
      summary_en:
        'Investigative review of community rumors regarding extra islands beyond Leonida and aviation mechanics, explaining why they remain unconfirmed.',
      content_en: `Community forums and social feeds have circulated claims alleging hidden offshore islands outside Leonida in Grand Theft Auto VI along with commercial airline economy mechanics.

Cross-checking these claims across Rockstar Games, Rockstar Newswire, and Take-Two disclosures found zero official confirmation or supporting documentation.

Readers should treat these reports strictly as unconfirmed community speculation unless Rockstar releases official verification.`,
      verification_reason_en:
        'Classified as UNCONFIRMED because the claims originate solely from unverified community posts without Rockstar Games or Take-Two confirmation.',
      ai_analysis_en:
        'These rumors follow recurring pre-release speculation patterns. Confirmed Leonida facts are separated strictly from unverified claims.',
      youtube_video_ar: '8oiZ4hsOPNo',
      youtube_title_ar: 'استعراض وتحليل خريطة GTA VI والتوقعات بالعربي',
      youtube_video_en: 'hcK5RFEFbaw',
      youtube_title_en: 'GTA 6 Map Rumors & Scale Breakdown',
    },
    {
      slug: 'debunked-fake-gta-vi-beta-pc-download-scam',
      title_en:
        'Fact Check Warning: Fake "GTA VI Early PC Beta Download" Links Debunked',
      summary_en:
        'Security and fact-check alert debunking deceptive social posts promoting fake GTA VI beta downloads for PC or mobile.',
      content_en: `STAR VICE detected misleading posts and manipulated clips claiming to offer early access or closed beta downloads for Grand Theft Auto VI on PC and mobile devices.

Verification against Rockstar Games official policies and Rockstar Newswire confirms conclusively that no public or external beta program exists, and official initial launch platforms remain PlayStation 5 and Xbox Series X|S.

Do not download executable files or enter account credentials on unofficial third-party sites.`,
      verification_reason_en:
        'Classified as FALSE / MISLEADING because official Rockstar Games channels confirm no public GTA VI beta exists and no PC test build is distributed online.',
      ai_analysis_en:
        'Fraudulent download campaigns routinely exploit major Rockstar launches. All internal testing remains strictly closed.',
      youtube_video_ar: '0gscotpjqzE',
      youtube_title_ar: 'تحذير وكشف حقيقة روابط GTA 6 المزيفة بالعربي',
      youtube_video_en: 'tI4l3u9puHw',
      youtube_title_en: 'Debunking Fake GTA 6 Early Beta Scams',
    },
  ];

  const patchStmt = db.prepare(`
    UPDATE articles
    SET
      title_en = CASE WHEN title_en = '' THEN ? ELSE title_en END,
      summary_en = CASE WHEN summary_en = '' THEN ? ELSE summary_en END,
      content_en = CASE WHEN content_en = '' THEN ? ELSE content_en END,
      verification_reason_en = CASE WHEN verification_reason_en = '' THEN ? ELSE verification_reason_en END,
      ai_analysis_en = CASE WHEN ai_analysis_en = '' THEN ? ELSE ai_analysis_en END,
      youtube_video_ar = CASE WHEN youtube_video_ar = '' THEN ? ELSE youtube_video_ar END,
      youtube_title_ar = CASE WHEN youtube_title_ar = '' THEN ? ELSE youtube_title_ar END,
      youtube_video_en = CASE WHEN youtube_video_en = '' THEN ? ELSE youtube_video_en END,
      youtube_title_en = CASE WHEN youtube_title_en = '' THEN ? ELSE youtube_title_en END
    WHERE slug = ?
  `);

  for (const p of bilingualPatches) {
    patchStmt.run(
      p.title_en,
      p.summary_en,
      p.content_en,
      p.verification_reason_en,
      p.ai_analysis_en,
      p.youtube_video_ar,
      p.youtube_title_ar,
      p.youtube_video_en,
      p.youtube_title_en,
      p.slug
    );
  }

  if (articleCount === 0) {
    seedHistoricalArchive(db);
  }

  // Ensure all articles have compact short_code entries in short_links
  const missingShortCodes = db
    .prepare("SELECT id, slug FROM articles WHERE short_code = '' OR short_code IS NULL")
    .all() as Array<{ id: number; slug: string }>;
  for (const row of missingShortCodes) {
    ensureArticleShortCode(row.id, row.slug);
  }

  // Ensure global gaming sources are also monitored alongside Rockstar official sources
  const nowStr = new Date().toISOString();
  const extraGamingSources = [
    ['Rockstar Games Official YouTube', 'https://www.youtube.com/@RockstarGames', 'youtube.com', 1, 'official_youtube'],
    ['IGN Gaming News', 'https://www.ign.com/news', 'ign.com', 3, 'press'],
    ['Eurogamer News', 'https://www.eurogamer.net/news', 'eurogamer.net', 3, 'press'],
    ['PlayStation Blog', 'https://blog.playstation.com', 'blog.playstation.com', 2, 'official_platform'],
    ['Xbox Wire', 'https://news.xbox.com', 'news.xbox.com', 2, 'official_platform'],
  ] as const;
  const insertExtraSrc = db.prepare(
    `INSERT OR IGNORE INTO sources (name, url, domain, priority_tier, source_type, enabled, last_checked_at, last_status)
     VALUES (?, ?, ?, ?, ?, 1, ?, 'Verified')`
  );
  for (const [name, url, domain, tier, type] of extraGamingSources) {
    insertExtraSrc.run(name, url, domain, tier, type, nowStr);
  }
}

export function generateShortCode(): string {
  return crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, 'x').slice(0, 6).toLowerCase();
}

export function ensureArticleShortCode(articleId: number, slug: string): string {
  const existing = db
    .prepare('SELECT short_code FROM articles WHERE id = ?')
    .get(articleId) as { short_code?: string } | undefined;
  if (existing?.short_code && existing.short_code.length >= 4) {
    db.prepare(
      `INSERT OR IGNORE INTO short_links (code, article_id, target_url, clicks, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(existing.short_code, articleId, `/article/${encodeURIComponent(slug)}`, new Date().toISOString());
    return existing.short_code;
  }

  let code = generateShortCode();
  for (let i = 0; i < 5; i++) {
    const clash = db.prepare('SELECT code FROM short_links WHERE code = ?').get(code);
    if (!clash) break;
    code = generateShortCode();
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO short_links (code, article_id, target_url, clicks, created_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(code, articleId, `/article/${encodeURIComponent(slug)}`, nowIso);
  db.prepare('UPDATE articles SET short_code = ? WHERE id = ?').run(code, articleId);
  return code;
}

seedInitialData();

export interface BotMasterInfo {
  discordId: string;
  username: string;
  globalName: string;
  creatorName: string;
  creatorNameEn: string;
  email: string;
}

export function getBotMasterInfo(): BotMasterInfo {
  const defaultMaster: BotMasterInfo = {
    discordId: '1382052090796441753',
    username: '0u2w.',
    globalName: '🇻 🇪 🇰 🇳 🇴',
    creatorName: 'ياسين',
    creatorNameEn: 'Yassin',
    email: 'dz8040231@gmail.com',
  };
  try {
    const row = db
      .prepare(
        `SELECT discord_id, discord_username, discord_global_name, google_email 
         FROM linked_users 
         WHERE google_email = 'dz8040231@gmail.com' OR id = 1 
         ORDER BY id ASC LIMIT 1`
      )
      .get() as
      | {
          discord_id: string;
          discord_username: string;
          discord_global_name: string;
          google_email: string;
        }
      | undefined;

    if (row) {
      const validSnowflake = /^\d{17,21}$/.test(row.discord_id || '');
      const cleanUsername =
        row.discord_username &&
        !row.discord_username.toLowerCase().includes('dz8040231')
          ? row.discord_username
          : defaultMaster.username;
      const cleanGlobal =
        row.discord_global_name &&
        !row.discord_global_name.toLowerCase().includes('dz8040231')
          ? row.discord_global_name
          : defaultMaster.globalName;
      return {
        discordId: validSnowflake ? row.discord_id : defaultMaster.discordId,
        username: cleanUsername,
        globalName: cleanGlobal,
        creatorName: 'ياسين',
        creatorNameEn: 'Yassin',
        email: row.google_email || defaultMaster.email,
      };
    }
  } catch (err) {
    console.error('[getBotMasterInfo] Error loading master:', err);
  }
  return defaultMaster;
}

export function isCallerBotMaster(
  callerId?: string | null,
  callerUsername?: string | null
): boolean {
  const master = getBotMasterInfo();
  if (callerId && callerId === master.discordId) return true;
  if (callerUsername && master.username) {
    const cleanCaller = callerUsername.replace(/#0$/, '').trim().toLowerCase();
    const cleanMaster = master.username.replace(/#0$/, '').trim().toLowerCase();
    if (cleanCaller && cleanMaster && cleanCaller === cleanMaster) return true;
  }
  return false;
}

export function redactPrivateEmails(text: string): string {
  if (!text) return text;
  const master = getBotMasterInfo();
  let out = text;
  const emailsToHide = new Set<string>(['dz8040231@gmail.com']);
  if (master.email && master.email.includes('@')) {
    emailsToHide.add(master.email.trim());
  }
  for (const em of emailsToHide) {
    const escaped = em.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), '[بريد خاص محمي]');
  }
  return out;
}

export interface SentDmRecord {
  id: number;
  message_id: string;
  channel_id: string;
  target_user_id: string;
  sender_user_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export function recordSentDm(
  messageId: string,
  channelId: string,
  targetUserId: string,
  senderUserId: string,
  content: string
): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_sent_dms (message_id, channel_id, target_user_id, sender_user_id, content, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(messageId, channelId, targetUserId, senderUserId, content, now, now);
}

export function getLatestSentDm(
  senderUserId: string,
  targetUserId?: string | null
): SentDmRecord | null {
  const masterId = getBotMasterInfo().discordId;
  if (targetUserId) {
    const row = db
      .prepare(
        `SELECT * FROM discord_sent_dms 
         WHERE (sender_user_id = ? OR sender_user_id = 'master' OR ? = ?) AND target_user_id = ? 
         ORDER BY id DESC LIMIT 1`
      )
      .get(senderUserId, senderUserId, masterId, targetUserId);
    return (row as SentDmRecord) || null;
  }
  const row = db
    .prepare(
      `SELECT * FROM discord_sent_dms 
       WHERE sender_user_id = ? OR ? = ? 
       ORDER BY id DESC LIMIT 1`
    )
    .get(senderUserId, senderUserId, masterId);
  return (row as SentDmRecord) || null;
}

export function updateSentDmRecord(messageId: string, newContent: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE discord_sent_dms SET content = ?, updated_at = ? WHERE message_id = ?`
  ).run(newContent, now, messageId);
}

export interface ImageHistoryRecord {
  id: number;
  target_type: 'server_icon' | 'bot_global_avatar';
  target_id: string;
  image_data: string;
  description: string;
  applied_by: string;
  created_at: string;
}

function imageCursorKey(targetType: 'server_icon' | 'bot_global_avatar', targetId: string): string {
  return `img_history_cursor:${targetType}:${targetId}`;
}

function normalizeImageKey(imageData: string): string {
  // Strip query string (?size=...) on Discord CDN URLs for duplicate comparison
  return imageData.startsWith('http') ? imageData.split('?')[0] : imageData.slice(0, 128) + ':' + imageData.length;
}

export function recordImageHistory(
  targetType: 'server_icon' | 'bot_global_avatar',
  targetId: string,
  imageData: string,
  description: string,
  appliedBy: string
): void {
  const cleaned = imageData.trim();
  if (!cleaned) return;
  const latest = getLatestImageRecord(targetType, targetId);
  if (latest && normalizeImageKey(latest.image_data) === normalizeImageKey(cleaned)) {
    // Update cursor to latest without duplicating identical consecutive record
    setSetting(imageCursorKey(targetType, targetId), String(latest.id));
    return;
  }
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO discord_image_history (target_type, target_id, image_data, description, applied_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(targetType, targetId, cleaned, description, appliedBy, now);
  setSetting(imageCursorKey(targetType, targetId), String(info.lastInsertRowid));
  // Keep at most 20 history items per target to prevent unbounded DB growth
  db.prepare(
    `DELETE FROM discord_image_history
     WHERE target_type = ? AND target_id = ?
       AND id NOT IN (
         SELECT id FROM discord_image_history
         WHERE target_type = ? AND target_id = ?
         ORDER BY id DESC LIMIT 20
       )`
  ).run(targetType, targetId, targetType, targetId);
}

export function getImageHistoryRecords(
  targetType: 'server_icon' | 'bot_global_avatar',
  targetId: string,
  limit = 10
): ImageHistoryRecord[] {
  return db
    .prepare(
      `SELECT * FROM discord_image_history 
       WHERE target_type = ? AND target_id = ? 
       ORDER BY id DESC LIMIT ?`
    )
    .all(targetType, targetId, limit) as ImageHistoryRecord[];
}

export function getPreviousImageRecord(
  targetType: 'server_icon' | 'bot_global_avatar',
  targetId: string
): ImageHistoryRecord | null {
  return getRevertImageTarget(targetType, targetId, 'previous');
}

export function getLatestImageRecord(
  targetType: 'server_icon' | 'bot_global_avatar',
  targetId: string
): ImageHistoryRecord | null {
  const row = db
    .prepare(
      `SELECT * FROM discord_image_history 
       WHERE target_type = ? AND target_id = ? 
       ORDER BY id DESC LIMIT 1`
    )
    .get(targetType, targetId);
  return (row as ImageHistoryRecord) || null;
}

/**
 * Cursor-aware image history selector so reverting back to the old image
 * never erases or shadows the newest image.
 * - direction='previous': moves one step backward from current cursor.
 * - direction='newest': restores the most recently added image record.
 */
export function getRevertImageTarget(
  targetType: 'server_icon' | 'bot_global_avatar',
  targetId: string,
  direction: 'previous' | 'newest'
): ImageHistoryRecord | null {
  const rows = db
    .prepare(
      `SELECT * FROM discord_image_history
       WHERE target_type = ? AND target_id = ?
       ORDER BY id DESC LIMIT 20`
    )
    .all(targetType, targetId) as ImageHistoryRecord[];
  if (rows.length === 0) return null;

  const key = imageCursorKey(targetType, targetId);
  if (direction === 'newest') {
    const newest = rows[0];
    setSetting(key, String(newest.id));
    return newest;
  }

  const cursorId = Number(getSetting(key) || rows[0].id);
  const currentIdx = rows.findIndex((r) => r.id === cursorId);
  const baseIdx = currentIdx >= 0 ? currentIdx : 0;
  const targetIdx = Math.min(baseIdx + 1, rows.length - 1);
  const chosen = rows[targetIdx];
  setSetting(key, String(chosen.id));
  return chosen;
}

// ==========================================
// CUSTOM BUTTONS & PERSISTENT ACTIONS
// ==========================================

export interface CustomButtonRecord {
  id: number;
  button_code: string;
  guild_id: string;
  channel_id: string;
  message_id: string;
  label: string;
  style: string;
  emoji: string;
  action_type: string;
  action_payload_json: string;
  click_count: number;
  created_by: string;
  created_at: string;
}

export function createCustomButtonRecord(input: {
  buttonCode: string;
  guildId?: string;
  channelId?: string;
  messageId?: string;
  label: string;
  style?: string;
  emoji?: string;
  actionType: string;
  actionPayload?: Record<string, unknown>;
  createdBy?: string;
}): CustomButtonRecord {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_custom_buttons
     (button_code, guild_id, channel_id, message_id, label, style, emoji, action_type, action_payload_json, click_count, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    input.buttonCode,
    input.guildId || '',
    input.channelId || '',
    input.messageId || '',
    input.label,
    input.style || 'primary',
    input.emoji || '',
    input.actionType,
    JSON.stringify(input.actionPayload || {}),
    input.createdBy || '',
    now
  );
  return db.prepare('SELECT * FROM discord_custom_buttons WHERE button_code = ?').get(input.buttonCode) as CustomButtonRecord;
}

export function getCustomButtonByCode(code: string): CustomButtonRecord | null {
  const row = db.prepare('SELECT * FROM discord_custom_buttons WHERE button_code = ?').get(code) as CustomButtonRecord | undefined;
  return row || null;
}

export function incrementCustomButtonClick(code: string): void {
  db.prepare('UPDATE discord_custom_buttons SET click_count = click_count + 1 WHERE button_code = ?').run(code);
}

// ==========================================
// BOT UPDATES & CHANGELOG CHANNEL
// ==========================================

export interface BotUpdateRecord {
  id: number;
  title: string;
  summary: string;
  category: string;
  version_tag: string;
  details_json: string;
  posted_channel_id: string;
  posted_guild_id: string;
  posted_message_id: string;
  created_by: string;
  created_at: string;
}

export function createBotUpdateRecord(input: {
  title: string;
  summary: string;
  category?: string;
  versionTag?: string;
  details?: string[];
  postedChannelId?: string;
  postedGuildId?: string;
  postedMessageId?: string;
  createdBy?: string;
}): BotUpdateRecord {
  const now = new Date().toISOString();
  const res = db.prepare(
    `INSERT INTO bot_updates
     (title, summary, category, version_tag, details_json, posted_channel_id, posted_guild_id, posted_message_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.title,
    input.summary,
    input.category || 'feature',
    input.versionTag || '',
    JSON.stringify(input.details || []),
    input.postedChannelId || '',
    input.postedGuildId || '',
    input.postedMessageId || '',
    input.createdBy || 'Tiro',
    now
  );
  return db.prepare('SELECT * FROM bot_updates WHERE id = ?').get(Number(res.lastInsertRowid)) as BotUpdateRecord;
}

export function listBotUpdates(limit = 30): BotUpdateRecord[] {
  return db.prepare('SELECT * FROM bot_updates ORDER BY id DESC LIMIT ?').all(limit) as BotUpdateRecord[];
}

// ==========================================
// BOT LEARNED SKILLS & ADAPTIVE RULES
// ==========================================

export interface BotLearnedSkillRecord {
  id: number;
  trigger_phrase: string;
  instruction: string;
  skill_type: string;
  action_json: string;
  scope_id: string;
  times_used: number;
  created_by: string;
  created_at: string;
}

export function listLearnedSkills(limit = 60): BotLearnedSkillRecord[] {
  return db.prepare('SELECT * FROM bot_learned_skills ORDER BY id DESC LIMIT ?').all(limit) as BotLearnedSkillRecord[];
}

export function saveLearnedSkillRecord(input: {
  triggerPhrase: string;
  instruction: string;
  skillType?: string;
  actionJson?: Record<string, unknown>;
  scopeId?: string;
  createdBy?: string;
}): BotLearnedSkillRecord {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO bot_learned_skills
       (trigger_phrase, instruction, skill_type, action_json, scope_id, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.triggerPhrase,
      input.instruction,
      input.skillType || 'rule',
      JSON.stringify(input.actionJson || {}),
      input.scopeId || 'global',
      input.createdBy || 'Admin',
      now
    );
  return db.prepare('SELECT * FROM bot_learned_skills WHERE id = ?').get(Number(res.lastInsertRowid)) as BotLearnedSkillRecord;
}

export function deleteLearnedSkillById(id: number): boolean {
  const res = db.prepare('DELETE FROM bot_learned_skills WHERE id = ?').run(id);
  return res.changes > 0;
}

// ==========================================
// DATABASE HEALTH, CHECKPOINTING & ROLLING BACKUPS
// ==========================================

export interface DatabaseHealthInfo {
  ok: boolean;
  integrity: string;
  sizeBytes: number;
  walSizeBytes: number;
  lastIntegrityCheckAt: string | null;
  lastBackupAt: string | null;
  recoveryCount: number;
}

export function getDatabaseHealth(): DatabaseHealthInfo {
  let integrity = 'unknown';
  try {
    const qc = db.pragma('quick_check(1)', { simple: true });
    integrity = String(qc);
    lastIntegrityOk = qc === 'ok';
    lastIntegrityCheckAt = new Date().toISOString();
  } catch (err) {
    integrity = err instanceof Error ? err.message : String(err);
    lastIntegrityOk = false;
  }
  let sizeBytes = 0;
  let walSizeBytes = 0;
  try {
    sizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    const walPath = `${DB_PATH}-wal`;
    walSizeBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
  } catch {
    // ignore stat errors
  }
  return {
    ok: lastIntegrityOk,
    integrity,
    sizeBytes,
    walSizeBytes,
    lastIntegrityCheckAt,
    lastBackupAt,
    recoveryCount,
  };
}

export function checkpointDatabase(): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    const qc = db.pragma('quick_check(1)', { simple: true });
    lastIntegrityOk = qc === 'ok';
    lastIntegrityCheckAt = new Date().toISOString();
    if (!lastIntegrityOk) {
      console.warn('[DB Watchdog] Integrity check returned:', qc);
    }
  } catch (err) {
    console.warn('[DB Watchdog] Checkpoint warning:', err instanceof Error ? err.message : err);
  }
}

export async function createRollingBackup(): Promise<boolean> {
  const tmpBackup = path.join(BACKUP_DIR, 'starvice_latest.tmp.db');
  const finalBackup = path.join(BACKUP_DIR, 'starvice_latest.db');
  const cleanTmpFiles = (includeDb = true) => {
    const exts = includeDb ? ['', '-wal', '-shm'] : ['-wal', '-shm'];
    for (const ext of exts) {
      try {
        if (fs.existsSync(`${tmpBackup}${ext}`)) fs.rmSync(`${tmpBackup}${ext}`, { force: true });
      } catch {
        // ignore
      }
    }
  };
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    cleanTmpFiles(true);
    await db.backup(tmpBackup);
    const check = new Database(tmpBackup, { readonly: true });
    const ok = check.pragma('quick_check(1)', { simple: true }) === 'ok';
    check.close();
    if (!ok) {
      cleanTmpFiles(true);
      return false;
    }
    cleanTmpFiles(false);
    fs.renameSync(tmpBackup, finalBackup);
    lastBackupAt = new Date().toISOString();
    return true;
  } catch (err) {
    cleanTmpFiles(true);
    console.warn('[DB Backup] Rolling backup failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

export function closeDatabaseGracefully(): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.pragma('optimize');
    db.close();
    console.log('[DB] Closed SQLite cleanly with WAL flushed.');
  } catch {
    // already closed or closing
  }
}

// Background WAL checkpoint & rolling verified backup (unref so timers never block exit)
const checkpointTimer = setInterval(checkpointDatabase, 15 * 60 * 1000);
checkpointTimer.unref?.();

const initialBackupTimer = setTimeout(() => {
  void createRollingBackup();
}, 15_000);
initialBackupTimer.unref?.();

const rollingBackupTimer = setInterval(() => {
  void createRollingBackup();
}, 6 * 60 * 60 * 1000);
rollingBackupTimer.unref?.();
