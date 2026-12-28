import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { Express, Request, Response } from 'express';
import { db, getSetting, setSetting } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { compileWin32OpenGlExe } from './tiroEngine/win32Compiler.ts';
import {
  buildLearnedGameLessonsPromptBlock,
  recordGameLessonFromFeedback,
} from './tiroEngine/gameLearning.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_forge_projects (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL DEFAULT 'dm',
    channel_id TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    owner_username TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'game',
    entry_file TEXT NOT NULL DEFAULT 'index.html',
    current_version INTEGER NOT NULL DEFAULT 1,
    summary TEXT NOT NULL DEFAULT '',
    controls TEXT NOT NULL DEFAULT '',
    files_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_discord_forge_owner_time
    ON discord_forge_projects (owner_id, updated_at DESC);

  CREATE INDEX IF NOT EXISTS idx_discord_forge_guild_time
    ON discord_forge_projects (guild_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS discord_forge_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL DEFAULT '',
    entry_file TEXT NOT NULL,
    files_json TEXT NOT NULL,
    edited_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_discord_forge_versions_proj
    ON discord_forge_versions (project_id, version DESC);

  CREATE TABLE IF NOT EXISTS discord_forge_app_db (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL,
    collection TEXT NOT NULL,
    record_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(project_id, collection, record_id)
  );

  CREATE INDEX IF NOT EXISTS idx_discord_forge_app_db_lookup
    ON discord_forge_app_db (project_id, collection, updated_at DESC);
`);

export type ForgeKind = 'game' | 'app' | 'file' | 'project';

export interface ForgeVirtualFile {
  path: string;
  content: string;
  encoding?: 'utf8' | 'base64';
}

export interface ForgedProject {
  id: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  title: string;
  slug: string;
  kind: ForgeKind;
  entryFile: string;
  currentVersion: number;
  summary: string;
  controls: string;
  files: ForgeVirtualFile[];
  createdAt: string;
  updatedAt: string;
}

interface RawForgeProjectRow {
  id: string;
  guild_id: string;
  channel_id: string;
  owner_id: string;
  owner_username: string;
  title: string;
  slug: string;
  kind: string;
  entry_file: string;
  current_version: number;
  summary: string;
  controls: string;
  files_json: string;
  created_at: string;
  updated_at: string;
}

interface RawForgeVersionRow {
  id: number;
  project_id: string;
  version: number;
  change_note: string;
  entry_file: string;
  files_json: string;
  edited_by: string;
  created_at: string;
}

// ── Zero-dependency standard CRC-32 & ZIP archive builder ───────────────────

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function sanitizeArchiveEntryPath(rawPath: string, fallback = 'file.txt'): string {
  const normalized = String(rawPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[<>:"|?*\x00-\x1f]/g, '_'))
    .join('/');
  return normalized || fallback;
}

export function sanitizeFilenameSlug(raw: string, fallback = 'tiro_project'): string {
  const ascii = String(raw || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_')
    .toLowerCase()
    .slice(0, 40);
  return ascii || fallback;
}

export function buildZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const cleanName = sanitizeArchiveEntryPath(entry.name);
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawData = entry.data;
    const compressed = zlib.deflateRawSync(rawData, { level: 6 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(payload.length, 18);
    localHdr.writeUInt32LE(rawData.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, payload);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(dosTime, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(payload.length, 20);
    centralHdr.writeUInt32LE(rawData.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function safeParseFilesJson(raw: string): ForgeVirtualFile[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: ForgeVirtualFile[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as { path?: unknown; content?: unknown; encoding?: unknown };
      const cleanPath = sanitizeArchiveEntryPath(String(obj.path || ''), `file_${out.length + 1}.txt`);
      const content = typeof obj.content === 'string' ? obj.content : String(obj.content ?? '');
      const encoding = obj.encoding === 'base64' ? 'base64' : 'utf8';
      if (seen.has(cleanPath)) continue;
      seen.add(cleanPath);
      out.push(encoding === 'base64' ? { path: cleanPath, content, encoding } : { path: cleanPath, content });
    }
    return out;
  } catch {
    return [];
  }
}

function mapRawProjectRow(row: RawForgeProjectRow): ForgedProject {
  const kindRaw: ForgeKind =
    row.kind === 'file' || row.kind === 'project' || row.kind === 'app' ? row.kind : 'game';
  return {
    id: row.id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    ownerId: row.owner_id,
    ownerUsername: row.owner_username,
    title: row.title,
    slug: row.slug,
    kind: kindRaw,
    entryFile: row.entry_file,
    currentVersion: row.current_version,
    summary: row.summary,
    controls: row.controls,
    files: safeParseFilesJson(row.files_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function generateForgeId(kind: ForgeKind): string {
  const prefix =
    kind === 'game' ? 'game' : kind === 'app' ? 'app' : kind === 'project' ? 'proj' : 'file';
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function guessMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'text/html; charset=utf-8';
    case 'js':
    case 'mjs':
      return 'application/javascript; charset=utf-8';
    case 'css':
      return 'text/css; charset=utf-8';
    case 'json':
      return 'application/json; charset=utf-8';
    case 'svg':
      return 'image/svg+xml; charset=utf-8';
    case 'png':
      return 'image/png';
    case 'wav':
      return 'audio/wav';
    case 'exe':
      return 'application/vnd.microsoft.portable-executable';
    case 'csv':
      return 'text/csv; charset=utf-8';
    case 'md':
      return 'text/markdown; charset=utf-8';
    case 'xml':
      return 'application/xml; charset=utf-8';
    case 'py':
    case 'ts':
    case 'tsx':
    case 'jsx':
    case 'txt':
    case 'lua':
    case 'cs':
    case 'cpp':
    case 'hpp':
    case 'cfg':
    case 'sql':
    case 'sh':
    case 'bat':
    case 'yaml':
    case 'yml':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

export function fileVirtualToBuffer(file: ForgeVirtualFile): Buffer {
  return file.encoding === 'base64'
    ? Buffer.from(file.content, 'base64')
    : Buffer.from(file.content, 'utf8');
}

export function extractForgeIdFromContent(text: string): string | null {
  const m = text.match(/TIRO_FORGE_ID:\s*([a-z0-9_-]{6,32})/i);
  return m ? m[1] : null;
}

function stampForgeMetadata(files: ForgeVirtualFile[], projectId: string): ForgeVirtualFile[] {
  return files.map((f) => {
    if (/\.(html|htm)$/i.test(f.path)) {
      const cleaned = f.content.replace(/<!--\s*TIRO_FORGE_ID:[^>]*-->\s*/gi, '');
      const marker = `<!-- TIRO_FORGE_ID:${projectId} -->\n`;
      if (/<head[^>]*>/i.test(cleaned)) {
        return {
          ...f,
          content: cleaned.replace(/<head([^>]*)>/i, `<head$1>\n${marker}`),
        };
      }
      return { ...f, content: `${marker}${cleaned}` };
    }
    return f;
  });
}

export function getForgedProjectById(projectId: string): ForgedProject | null {
  const cleanId = projectId.trim();
  if (!/^[a-z0-9_-]{6,32}$/i.test(cleanId)) return null;
  const row = db
    .prepare('SELECT * FROM discord_forge_projects WHERE id = ?')
    .get(cleanId) as RawForgeProjectRow | undefined;
  return row ? mapRawProjectRow(row) : null;
}

export function listForgedProjects(params: {
  ownerId?: string;
  guildId?: string;
  limit?: number;
}): ForgedProject[] {
  const limit = Math.max(1, Math.min(25, params.limit ?? 10));
  if (params.ownerId && params.guildId) {
    const rows = db
      .prepare(
        'SELECT * FROM discord_forge_projects WHERE owner_id = ? AND guild_id = ? ORDER BY updated_at DESC LIMIT ?'
      )
      .all(params.ownerId, params.guildId, limit) as RawForgeProjectRow[];
    if (rows.length > 0) return rows.map(mapRawProjectRow);
  }
  if (params.ownerId) {
    const rows = db
      .prepare('SELECT * FROM discord_forge_projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?')
      .all(params.ownerId, limit) as RawForgeProjectRow[];
    return rows.map(mapRawProjectRow);
  }
  if (params.guildId) {
    const rows = db
      .prepare('SELECT * FROM discord_forge_projects WHERE guild_id = ? ORDER BY updated_at DESC LIMIT ?')
      .all(params.guildId, limit) as RawForgeProjectRow[];
    return rows.map(mapRawProjectRow);
  }
  const rows = db
    .prepare('SELECT * FROM discord_forge_projects ORDER BY updated_at DESC LIMIT ?')
    .all(limit) as RawForgeProjectRow[];
  return rows.map(mapRawProjectRow);
}

export function findTargetForgedProject(params: {
  query?: string;
  ownerId?: string;
  guildId?: string;
  channelId?: string;
}): ForgedProject | null {
  const q = (params.query || '').trim();
  if (q) {
    const direct = getForgedProjectById(q);
    if (direct) return direct;

    // Match by title or slug (preferring owner's or guild's projects)
    const candidates = [
      ...(params.ownerId ? listForgedProjects({ ownerId: params.ownerId, limit: 25 }) : []),
      ...(params.guildId ? listForgedProjects({ guildId: params.guildId, limit: 25 }) : []),
    ];
    const lowerQ = q.toLowerCase();
    const matched = candidates.find(
      (p) =>
        p.id.toLowerCase() === lowerQ ||
        p.slug.toLowerCase().includes(lowerQ) ||
        p.title.toLowerCase().includes(lowerQ) ||
        p.entryFile.toLowerCase() === lowerQ
    );
    if (matched) return matched;
  }

  // Fallback: latest project created/edited by this user in this channel/guild, or in this channel
  if (params.ownerId && params.channelId) {
    const row = db
      .prepare(
        'SELECT * FROM discord_forge_projects WHERE owner_id = ? AND channel_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(params.ownerId, params.channelId) as RawForgeProjectRow | undefined;
    if (row) return mapRawProjectRow(row);
  }
  if (params.ownerId && params.guildId) {
    const row = db
      .prepare(
        'SELECT * FROM discord_forge_projects WHERE owner_id = ? AND guild_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(params.ownerId, params.guildId) as RawForgeProjectRow | undefined;
    if (row) return mapRawProjectRow(row);
  }
  if (params.channelId) {
    const row = db
      .prepare(
        'SELECT * FROM discord_forge_projects WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(params.channelId) as RawForgeProjectRow | undefined;
    if (row) return mapRawProjectRow(row);
  }
  if (params.ownerId) {
    const row = db
      .prepare(
        'SELECT * FROM discord_forge_projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(params.ownerId) as RawForgeProjectRow | undefined;
    if (row) return mapRawProjectRow(row);
  }
  return null;
}

export function createForgedProjectRecord(params: {
  id?: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  title: string;
  slug: string;
  kind: ForgeKind;
  entryFile: string;
  summary: string;
  controls: string;
  files: ForgeVirtualFile[];
  changeNote?: string;
}): ForgedProject {
  const id = params.id && /^[a-z0-9_-]{6,32}$/i.test(params.id)
    ? params.id
    : generateForgeId(params.kind);
  const now = new Date().toISOString();
  const stampedFiles = stampForgeMetadata(params.files, id);
  const entryFile = sanitizeArchiveEntryPath(params.entryFile || stampedFiles[0]?.path || 'index.html');
  const slug = sanitizeFilenameSlug(params.slug || params.title, id);
  const filesJson = JSON.stringify(stampedFiles);

  db.prepare(
    `INSERT INTO discord_forge_projects
      (id, guild_id, channel_id, owner_id, owner_username, title, slug, kind, entry_file, current_version, summary, controls, files_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.guildId || 'dm',
    params.channelId || '',
    params.ownerId,
    params.ownerUsername || '',
    params.title.slice(0, 120),
    slug,
    params.kind,
    entryFile,
    params.summary.slice(0, 1000),
    params.controls.slice(0, 1000),
    filesJson,
    now,
    now
  );

  db.prepare(
    `INSERT INTO discord_forge_versions
      (project_id, version, change_note, entry_file, files_json, edited_by, created_at)
     VALUES (?, 1, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.changeNote || 'Initial creation',
    entryFile,
    filesJson,
    params.ownerId,
    now
  );

  return getForgedProjectById(id)!;
}

export function updateForgedProjectVersion(params: {
  projectId: string;
  title?: string;
  entryFile?: string;
  summary?: string;
  controls?: string;
  files: ForgeVirtualFile[];
  changeNote: string;
  editedBy: string;
}): ForgedProject | null {
  const cur = getForgedProjectById(params.projectId);
  if (!cur) return null;
  const nextVersion = cur.currentVersion + 1;
  const now = new Date().toISOString();
  const stampedFiles = stampForgeMetadata(params.files, cur.id);
  const nextEntry = sanitizeArchiveEntryPath(params.entryFile || cur.entryFile || stampedFiles[0]?.path || 'index.html');
  const filesJson = JSON.stringify(stampedFiles);

  db.prepare(
    `UPDATE discord_forge_projects
     SET title = ?, entry_file = ?, current_version = ?, summary = ?, controls = ?, files_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    (params.title || cur.title).slice(0, 120),
    nextEntry,
    nextVersion,
    (params.summary || cur.summary).slice(0, 1000),
    (params.controls !== undefined ? params.controls : cur.controls).slice(0, 1000),
    filesJson,
    now,
    cur.id
  );

  db.prepare(
    `INSERT INTO discord_forge_versions
      (project_id, version, change_note, entry_file, files_json, edited_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cur.id,
    nextVersion,
    params.changeNote.slice(0, 500),
    nextEntry,
    filesJson,
    params.editedBy,
    now
  );

  return getForgedProjectById(cur.id);
}

export function rollbackForgedProject(
  projectId: string,
  targetVersion: number | undefined,
  actorId: string
): { ok: boolean; project?: ForgedProject; restoredFrom?: number; error?: string } {
  const cur = getForgedProjectById(projectId);
  if (!cur) return { ok: false, error: 'لم أجد المشروع المطلوب.' };
  const goalVersion = targetVersion ?? cur.currentVersion - 1;
  if (goalVersion < 1 || goalVersion >= cur.currentVersion) {
    return {
      ok: false,
      error: `لا توجد نسخة صالحة للرجوع إليها (النسخة الحالية هي v${cur.currentVersion}).`,
    };
  }
  const verRow = db
    .prepare('SELECT * FROM discord_forge_versions WHERE project_id = ? AND version = ?')
    .get(cur.id, goalVersion) as RawForgeVersionRow | undefined;
  if (!verRow) {
    return { ok: false, error: `النسخة v${goalVersion} غير موجودة في السجل.` };
  }
  const files = safeParseFilesJson(verRow.files_json);
  if (files.length === 0) {
    return { ok: false, error: `ملفات النسخة v${goalVersion} فارغة أو تالفة.` };
  }
  const updated = updateForgedProjectVersion({
    projectId: cur.id,
    entryFile: verRow.entry_file,
    files,
    changeNote: `استرجاع النسخة السابقة v${goalVersion}`,
    editedBy: actorId,
  });
  return updated
    ? { ok: true, project: updated, restoredFrom: goalVersion }
    : { ok: false, error: 'تعذر استرجاع النسخة.' };
}

export function buildDownloadableArtifact(
  project: ForgedProject,
  opts?: { forceZip?: boolean }
): { buffer: Buffer; filename: string; isZip: boolean } {
  const forceZip = Boolean(opts?.forceZip);
  if (!forceZip && project.files.length === 1) {
    const onlyFile = project.files[0];
    const ext = onlyFile.path.includes('.') ? onlyFile.path.split('.').pop()! : 'txt';
    const baseName =
      (project.kind === 'game' || project.kind === 'app') && /^(html|htm)$/i.test(ext)
        ? `${project.slug}_v${project.currentVersion}.${ext}`
        : onlyFile.path.includes('/')
          ? onlyFile.path.split('/').pop()!
          : onlyFile.path;
    return {
      buffer: fileVirtualToBuffer(onlyFile),
      filename: sanitizeArchiveEntryPath(baseName, `tiro_${project.id}.${ext}`),
      isZip: false,
    };
  }

  const zipBuf = buildZipBuffer(
    project.files.map((f) => ({
      name: f.path,
      data: fileVirtualToBuffer(f),
    }))
  );
  return {
    buffer: zipBuf,
    filename: `${project.slug}_v${project.currentVersion}.zip`,
    isZip: true,
  };
}

export function isWebPlayableProject(project: ForgedProject): boolean {
  return (
    project.files.some((f) => /\.(html|htm)$/i.test(f.path)) &&
    /\.(html|htm)$/i.test(project.entryFile)
  );
}

// ── AI Generation & Editing via Cascading LLM Engine ────────────────────────

const FORGE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short display title of the game or file.' },
    slug: {
      type: 'string',
      description: 'Short lowercase ASCII underscore filename base (e.g. neon_space_shooter).',
    },
    entryFile: {
      type: 'string',
      description:
        'Main entry filename (e.g. game.html for a single-file HTML5 game, index.html for multi-file web project, or exact requested filename like app.py / data.csv).',
    },
    summary: {
      type: 'string',
      description: 'Clear summary of what was created or modified (matching user language).',
    },
    controls: {
      type: 'string',
      description: 'How to play/run + keyboard/touch controls (or empty if plain data file).',
    },
    files: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path, e.g. game.html or src/main.py' },
          content: { type: 'string', description: 'Complete, ready-to-run file content with zero placeholders.' },
        },
        required: ['path', 'content'],
      },
      description: 'All files making up the deliverable.',
    },
  },
  required: ['title', 'slug', 'entryFile', 'summary', 'files'],
};

function parseForgeAiJson(rawText: string): {
  title: string;
  slug: string;
  entryFile: string;
  summary: string;
  controls: string;
  files: ForgeVirtualFile[];
} {
  let clean = (rawText || '').trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  }
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    clean = clean.slice(firstBrace, lastBrace + 1);
  }
  const parsed = JSON.parse(clean) as {
    title?: unknown;
    slug?: unknown;
    entryFile?: unknown;
    summary?: unknown;
    controls?: unknown;
    files?: unknown;
  };
  const filesRaw = Array.isArray(parsed.files) ? parsed.files : [];
  const files: ForgeVirtualFile[] = [];
  for (const f of filesRaw) {
    if (!f || typeof f !== 'object') continue;
    const item = f as { path?: unknown; content?: unknown };
    const cleanPath = sanitizeArchiveEntryPath(
      String(item.path || ''),
      `file_${files.length + 1}.txt`
    );
    const content = typeof item.content === 'string' ? item.content : String(item.content ?? '');
    if (content.trim()) {
      files.push({ path: cleanPath, content });
    }
  }
  if (files.length === 0) {
    throw new Error('لم يرجع النموذج محتوى ملفات صالح.');
  }
  const title = String(parsed.title || 'TIRO Creation').trim() || 'TIRO Creation';
  const slug = sanitizeFilenameSlug(String(parsed.slug || title), 'tiro_creation');
  const entryFile = sanitizeArchiveEntryPath(
    String(parsed.entryFile || files[0].path),
    files[0].path
  );
  return {
    title,
    slug,
    entryFile,
    summary: String(parsed.summary || '').trim(),
    controls: String(parsed.controls || '').trim(),
    files,
  };
}

export async function generateForgedGameOrFile(params: {
  prompt: string;
  kind: ForgeKind;
  preferredExtension?: string;
  multiFileZip?: boolean;
  includeDatabase?: boolean;
  reservedProjectId?: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  appBaseUrl: string;
}): Promise<{
  ok: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  playUrl?: string;
  downloadUrl?: string;
  dbApiUrl?: string;
  error?: string;
}> {
  const reservedId =
    params.reservedProjectId && /^[a-z0-9_-]{6,32}$/i.test(params.reservedProjectId)
      ? params.reservedProjectId
      : generateForgeId(params.kind);
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  const dbEndpoint = `${baseUrl}/api/app-db/${reservedId}`;
  const isPlayableWebGame =
    params.kind === 'game' &&
    (!params.preferredExtension || /^(html|htm|web|zip)$/i.test(params.preferredExtension));
  const isFullStackApp =
    params.kind === 'app' || Boolean(params.includeDatabase);

  const dbInstructionBlock = `
LIVE PERSISTENT SERVER DATABASE & AUTH API (ALREADY LIVE FOR THIS APP — NO SETUP NEEDED):
- Base URL helper in client JS:
  const TIRO_DB_BASE = (typeof location !== 'undefined' && location.protocol.startsWith('http') && location.host === '${new URL(baseUrl).host}' ? '' : '${baseUrl}') + '/api/app-db/${reservedId}';
- Available real REST endpoints (JSON over fetch, CORS-enabled so it works BOTH at /play/${reservedId}/ AND when opened locally from a downloaded file!):
  * List records:   GET    \${TIRO_DB_BASE}/<collection>?q=<search>&limit=100 -> { ok: true, collection, items: [{ id, data, createdAt, updatedAt }] }
  * Create record:  POST   \${TIRO_DB_BASE}/<collection>  body JSON object -> { ok: true, id, data, createdAt, updatedAt }
  * Update record:  PUT    \${TIRO_DB_BASE}/<collection>/<id>  body JSON object -> { ok: true, id, data, updatedAt }
  * Delete record:  DELETE \${TIRO_DB_BASE}/<collection>/<id> -> { ok: true, deleted: true }
  * List collections summary: GET \${TIRO_DB_BASE} -> { ok: true, collections: [{ collection, count }] }
  * Optional Real Accounts / Auth (if app needs user login/signup):
    - POST \${TIRO_DB_BASE}/auth/register  { username, password, displayName } -> { ok: true, token, user: { id, username, displayName, role } }
    - POST \${TIRO_DB_BASE}/auth/login     { username, password } -> { ok: true, token, user }
    - GET  \${TIRO_DB_BASE}/auth/me (Header: Authorization: Bearer <token>) -> { ok: true, user }
- CRITICAL: Persist ALL app data (tasks, products, posts, profiles, settings, orders, scores, etc.) to TIRO_DB_BASE via real fetch() calls — NEVER fake persistence with static arrays only! Show clean loading/saving states and an optional "Database Status / Synced" badge.`;

  const sysPrompt = isFullStackApp
    ? `You are TIRO Forge — an elite Full-Stack Application Architect. Build a COMPLETE, production-grade, database-connected interactive Web Application.

STRICT ARCHITECTURE RULES:
1. Build a rich, modern, responsive web application (${params.multiFileZip ? 'index.html + style.css + app.js' : 'self-contained index.html with all modern CSS & ES6 JS inline so downloading the single file works anywhere AND hosting at /play/ works live'}).
2. REAL DATABASE CONNECTION:
${dbInstructionBlock}
3. UI & FUNCTIONALITY EXCELLENCE:
   - Clean, deliberate visual hierarchy, dark or light theme fitting the app domain, crisp SVG icons (inline SVG, zero broken external image links), responsive desktop + mobile layout, modals/drawers, search/filters, forms with validation, toast notifications, and full Arabic/English support matching the user's language.
   - Seed sensible starter sample records ONLY if the database collection is initially empty (check GET count === 0 first, never overwrite existing database records!).
   - Zero placeholders, zero "// TODO", zero mock-only buttons — every button, tab, form, edit, delete, and search must genuinely execute against the live database API.`
    : isPlayableWebGame
      ? `You are TIRO Forge — an elite game studio architect. Build a COMPLETE, genuinely fun, visually stunning, 100% self-contained playable HTML5 game.

STRICT ENGINEERING RULES:
1. Deliver a single self-contained HTML file (e.g. "${params.preferredExtension === 'zip' ? 'index.html' : 'game.html'}"${params.multiFileZip ? ' plus clean separate style.css / game.js if multi-file is explicitly requested' : ' with ALL CSS + JavaScript + WebAudio synth inline so the user can double-click the downloaded .html file offline and play immediately with ZERO external CDN dependencies'}).
2. VISUAL & GAMEPLAY EXCELLENCE:
   - Rich dark/vibrant aesthetic, smooth 60fps requestAnimationFrame loop with delta-time clamping (dt <= 0.05).
   - Responsive Canvas scaling, polished HUD (score, high score saved in localStorage, lives/HP/level/combo), animated player & enemies/obstacles, glowing particles, screen shake, floating damage/score popups.
   - Procedural Web Audio API sound effects (jump, shoot, hit, coin, powerup, level-up, game over) + mute button, unlocked safely on first user gesture.
   - Complete game states: polished Start / Title screen with difficulty or Start button, active gameplay, Pause (P / Esc / Pause button), and Game Over screen with instant Restart button.
   - Full DUAL CONTROLS: PC keyboard (Arrows / WASD / Space) + Mouse (where applicable) AND responsive on-screen Mobile Touch buttons / virtual joystick or tap zones so it plays smoothly on BOTH PC and phone!
   - Full Arabic + English UI polish (matching the user's prompt language; default Arabic/bilingual HUD if user prompted in Arabic, with dir="rtl" only on UI overlays while keeping Canvas coordinates unaffected).
3. ZERO placeholders, ZERO "TODO", ZERO broken assets, ZERO external unbundled scripts/images that could fail offline.`
      : `You are TIRO Forge — an expert software engineer, app architect, and file creator.
Create COMPLETE, production-ready, fully functional downloadable file(s) fulfilling the user's exact request.
- If the user asks for a multi-file project (website, Discord bot, Python/Pygame game, Node/Express + SQLite/Firebase app, React app, etc.), output ALL required files cleanly organized.
- If the user asks for a single file (e.g. .py, .js, .ts, .html, .css, .json, .csv, .md, .txt, .sql, .svg, .lua), output that exact complete file with zero stubs, zero "// rest of code", and proper syntax.`;

  const userPrompt = [
    `Request: ${params.prompt}`,
    `Kind: ${params.kind}`,
    isFullStackApp ? `Live Database Project ID: ${reservedId}` : '',
    params.preferredExtension ? `Preferred format/extension: ${params.preferredExtension}` : '',
    params.multiFileZip ? 'Output style: Multi-file project (packaged as ZIP).' : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const aiRes = await runUnifiedAi({
      providerOrder: ['grok', 'openai', 'gemini'],
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'medium',
      system_instruction: sysPrompt,
      input: userPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FORGE_JSON_SCHEMA,
      },
      timeoutMs: 95_000,
    });

    const parsed = parseForgeAiJson(aiRes.output_text);
    const project = createForgedProjectRecord({
      id: reservedId,
      guildId: params.guildId,
      channelId: params.channelId,
      ownerId: params.ownerId,
      ownerUsername: params.ownerUsername,
      title: parsed.title,
      slug: parsed.slug,
      kind: params.kind,
      entryFile: parsed.entryFile,
      summary: parsed.summary,
      controls: parsed.controls,
      files: parsed.files,
      changeNote: 'النسخة الأولى (v1)',
    });

    const artifact = buildDownloadableArtifact(project, {
      forceZip: Boolean(params.multiFileZip) || project.files.length > 1,
    });
    const playUrl = isWebPlayableProject(project) ? `${baseUrl}/play/${project.id}/` : undefined;
    const downloadUrl = `${baseUrl}/download/${project.id}`;

    return {
      ok: true,
      project,
      artifact,
      playUrl,
      downloadUrl,
      dbApiUrl: isFullStackApp ? dbEndpoint : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    return { ok: false, error: `تعذر توليد الملف/التطبيق الآن: ${msg}` };
  }
}

export async function editForgedGameOrFile(params: {
  editInstruction: string;
  projectQuery?: string;
  externalFiles?: ForgeVirtualFile[];
  externalTitle?: string;
  guildId: string;
  channelId: string;
  actorId: string;
  actorUsername: string;
  appBaseUrl: string;
  forceZip?: boolean;
}): Promise<{
  ok: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  playUrl?: string;
  downloadUrl?: string;
  error?: string;
}> {
  let targetProject = findTargetForgedProject({
    query: params.projectQuery,
    ownerId: params.actorId,
    guildId: params.guildId,
    channelId: params.channelId,
  });

  // If caller attached/replied with raw files (HTML/code/ZIP) and either has an embedded ID or wants to import it for editing
  if (params.externalFiles && params.externalFiles.length > 0) {
    const embeddedId = params.externalFiles
      .map((f) => extractForgeIdFromContent(f.content))
      .find(Boolean);
    if (embeddedId) {
      const byId = getForgedProjectById(embeddedId);
      if (byId) targetProject = byId;
    }
    if (!targetProject) {
      const entry = params.externalFiles[0].path;
      const detectedKind: ForgeKind = /\.(html|htm)$/i.test(entry)
        ? 'game'
        : params.externalFiles.length > 1
          ? 'project'
          : 'file';
      targetProject = createForgedProjectRecord({
        guildId: params.guildId,
        channelId: params.channelId,
        ownerId: params.actorId,
        ownerUsername: params.actorUsername,
        title: params.externalTitle || entry,
        slug: sanitizeFilenameSlug(entry.replace(/\.[^.]+$/, ''), 'uploaded_project'),
        kind: detectedKind,
        entryFile: entry,
        summary: `استيراد ملف خارجي: ${entry}`,
        controls: '',
        files: params.externalFiles,
        changeNote: 'استيراد النسخة الأصلية للتعديل',
      });
    }
  }

  if (!targetProject) {
    return {
      ok: false,
      error:
        'لم أجد لعبة أو ملفاً محفوظاً للتعديل بعد! اطلب مني أولاً صناعة لعبة أو ملف، أو أرفق الملف مع طلب التعديل.',
    };
  }

  const editableFiles = targetProject.files.filter(
    (f) => f.encoding !== 'base64' && !/\.(exe|png|tga|wav)$/i.test(f.path)
  );
  const isNativeExeProject =
    targetProject.entryFile.toLowerCase().endsWith('.exe') &&
    targetProject.files.some((f) => f.path === 'src/tiro_engine.hpp');

  const existingFilesBlock = editableFiles
    .map(
      (f) =>
        `=== FILE: ${f.path} ===\n${f.content.slice(0, 65_000)}\n=== END FILE: ${f.path} ===`
    )
    .join('\n\n');

  // Automatically learn from user-reported bugs & fixes so future games improve continuously
  void recordGameLessonFromFeedback({
    text: params.editInstruction,
    engineStyle: isNativeExeProject ? 'tiro_native_exe' : 'web_threejs_gta',
    source: params.actorId === 'web_studio_owner' ? 'studio_feedback' : 'discord_feedback',
  }).catch(() => {});

  const learnedBlock = buildLearnedGameLessonsPromptBlock(
    isNativeExeProject ? 'tiro_native_exe' : 'all'
  );

  const editSysPrompt = `You are TIRO Forge — an expert code & game modifier.
You are updating an EXISTING complete deliverable ("${targetProject.title}", v${targetProject.currentVersion}, kind=${targetProject.kind}).

${learnedBlock}
STRICT EDITING RULES:
1. Preserve ALL existing working features, physics, graphics, audio, UI, and controls unless explicitly changed by the user's edit request.
2. Implement EVERY requested change thoroughly, cleanly, and without breaking existing functionality or leaving placeholders/TODOs.
3. Return the COMPLETE updated file content for every modified file (and include all kept text/source files so the project remains 100% complete and runnable).
4. ${isNativeExeProject ? 'THIS IS A NATIVE WIN32 C++/OPENGL .EXE GAME: modify only src/game_rules.hpp, data/world.cfg, and/or src/main.cpp (do NOT touch binary .exe/textures/audio files — the .exe will be recompiled automatically from src/!).' : 'Ensure any new HTML5 game features support BOTH PC keyboard/mouse and mobile touch controls smoothly.'}`;

  const editUserPrompt = [
    `Project Title: ${targetProject.title} (ID: ${targetProject.id}, Current Version: v${targetProject.currentVersion})`,
    `Requested Modifications: ${params.editInstruction}`,
    `Current Project Files:\n\n${existingFilesBlock}`,
  ].join('\n\n');

  try {
    const aiRes = await runUnifiedAi({
      providerOrder: ['grok', 'openai', 'gemini'],
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'medium',
      system_instruction: editSysPrompt,
      input: editUserPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FORGE_JSON_SCHEMA,
      },
      timeoutMs: 90_000,
    });

    const parsed = parseForgeAiJson(aiRes.output_text);

    // Merge returned files with existing files (preserving binary assets untouched)
    const mergedMap = new Map<string, ForgeVirtualFile>();
    for (const oldFile of targetProject.files) {
      mergedMap.set(oldFile.path, oldFile);
    }
    for (const newFile of parsed.files) {
      if (/\.(exe|png|tga|wav)$/i.test(newFile.path)) continue;
      mergedMap.set(newFile.path, { ...newFile, encoding: 'utf8' });
    }

    if (isNativeExeProject) {
      const cppSources = Array.from(mergedMap.values()).filter(
        (f) => f.encoding !== 'base64' && /^src\/.*\.(cpp|hpp|h)$/i.test(f.path)
      );
      const exeName = targetProject.entryFile;
      const recompiled = await compileWin32OpenGlExe({
        sourceFiles: cppSources.map((s) => ({ path: s.path, content: s.content })),
        entryCppPath: 'src/main.cpp',
        exeFilename: exeName,
      });
      if (!recompiled.ok || !recompiled.exeBuffer) {
        return {
          ok: false,
          error: `تعذر إعادة ترجمة ملف التشغيل ${exeName} بعد التعديل: ${recompiled.compilerError || 'Compile error'}`,
        };
      }
      mergedMap.set(exeName, {
        path: exeName,
        content: recompiled.exeBuffer.toString('base64'),
        encoding: 'base64',
      });
    }

    const mergedFiles = Array.from(mergedMap.values());

    const updated = updateForgedProjectVersion({
      projectId: targetProject.id,
      title: parsed.title || targetProject.title,
      entryFile: parsed.entryFile || targetProject.entryFile,
      summary: parsed.summary || targetProject.summary,
      controls: parsed.controls || targetProject.controls,
      files: mergedFiles,
      changeNote: params.editInstruction.slice(0, 300),
      editedBy: params.actorId,
    });

    if (!updated) {
      return { ok: false, error: 'تعذر حفظ النسخة المعدلة في قاعدة البيانات.' };
    }

    const artifact = buildDownloadableArtifact(updated, {
      forceZip: Boolean(params.forceZip) || updated.files.length > 1,
    });
    const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
    const playUrl = isWebPlayableProject(updated) ? `${baseUrl}/play/${updated.id}/` : undefined;
    const downloadUrl = `${baseUrl}/download/${updated.id}`;

    return { ok: true, project: updated, artifact, playUrl, downloadUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    return { ok: false, error: `تعذر تعديل اللعبة/الملف الآن: ${msg}` };
  }
}

// ── Per-App Persistent Database Helpers & Auth ──────────────────────────────

function sanitizeCollectionName(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 64);
  if (!clean || clean === 'auth') return '';
  return clean;
}

function getAppAuthSecret(): string {
  const existing = getSetting('forge_app_auth_secret');
  if (existing) return existing;
  const generated = crypto.randomBytes(32).toString('hex');
  setSetting('forge_app_auth_secret', generated);
  return generated;
}

function hashAppPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyAppPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const check = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'));
}

function signAppToken(payload: { projectId: string; userId: string; username: string; role: string }): string {
  const data = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAppAuthSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyAppToken(token: string, expectedProjectId: string): {
  projectId: string;
  userId: string;
  username: string;
  role: string;
} | null {
  const [data, sig] = String(token || '').split('.');
  if (!data || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getAppAuthSecret())
    .update(data)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as {
      projectId?: string;
      userId?: string;
      username?: string;
      role?: string;
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    if (parsed.projectId !== expectedProjectId || !parsed.userId) return null;
    return {
      projectId: parsed.projectId,
      userId: parsed.userId,
      username: parsed.username || '',
      role: parsed.role || 'member',
    };
  } catch {
    return null;
  }
}

export function listAppDbCollections(projectId: string): Array<{ collection: string; count: number }> {
  return db
    .prepare(
      `SELECT collection, COUNT(*) as count
       FROM discord_forge_app_db
       WHERE project_id = ? AND collection NOT LIKE '\\_%' ESCAPE '\\'
       GROUP BY collection
       ORDER BY collection ASC`
    )
    .all(projectId) as Array<{ collection: string; count: number }>;
}

// ── Express Web Play, Download & Live App Database Routes ───────────────────

export function registerForgeRoutes(app: Express): void {
  // CORS preflight & headers for per-app DB API (allows downloaded local HTML files to sync too)
  app.use('/api/app-db', (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Per-app authentication: register
  app.post('/api/app-db/:projectId/auth/register', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    if (!getForgedProjectById(projectId)) {
      res.status(404).json({ ok: false, error: 'App not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const username = String(body.username || body.email || '').trim().toLowerCase().slice(0, 80);
    const password = String(body.password || '');
    const displayName = String(body.displayName || username).trim().slice(0, 80);
    if (!username || password.length < 4) {
      res.status(400).json({ ok: false, error: 'Username and password (min 4 chars) required.' });
      return;
    }

    const existingRows = db
      .prepare('SELECT record_id, data_json FROM discord_forge_app_db WHERE project_id = ? AND collection = ?')
      .all(projectId, '_users') as Array<{ record_id: string; data_json: string }>;
    const taken = existingRows.some((r) => {
      try {
        return (JSON.parse(r.data_json) as { username?: string }).username === username;
      } catch {
        return false;
      }
    });
    if (taken) {
      res.status(409).json({ ok: false, error: 'Username already exists.' });
      return;
    }

    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const role = existingRows.length === 0 ? 'admin' : 'member';
    const now = new Date().toISOString();
    const recordData = {
      username,
      displayName,
      role,
      passwordHash: hashAppPassword(password),
    };
    db.prepare(
      `INSERT INTO discord_forge_app_db (project_id, collection, record_id, data_json, created_at, updated_at)
       VALUES (?, '_users', ?, ?, ?, ?)`
    ).run(projectId, userId, JSON.stringify(recordData), now, now);

    const token = signAppToken({ projectId, userId, username, role });
    res.status(201).json({ ok: true, token, user: { id: userId, username, displayName, role } });
  });

  // Per-app authentication: login
  app.post('/api/app-db/:projectId/auth/login', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    if (!getForgedProjectById(projectId)) {
      res.status(404).json({ ok: false, error: 'App not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const username = String(body.username || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const rows = db
      .prepare('SELECT record_id, data_json FROM discord_forge_app_db WHERE project_id = ? AND collection = ?')
      .all(projectId, '_users') as Array<{ record_id: string; data_json: string }>;

    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.data_json) as {
          username?: string;
          displayName?: string;
          role?: string;
          passwordHash?: string;
        };
        if (parsed.username === username && parsed.passwordHash && verifyAppPassword(password, parsed.passwordHash)) {
          const role = parsed.role || 'member';
          const token = signAppToken({ projectId, userId: r.record_id, username, role });
          res.json({
            ok: true,
            token,
            user: {
              id: r.record_id,
              username,
              displayName: parsed.displayName || username,
              role,
            },
          });
          return;
        }
      } catch {
        // skip
      }
    }
    res.status(401).json({ ok: false, error: 'Invalid credentials.' });
  });

  // Per-app authentication: session verification
  app.get('/api/app-db/:projectId/auth/me', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const session = verifyAppToken(token, projectId);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    const row = db
      .prepare(
        'SELECT record_id, data_json FROM discord_forge_app_db WHERE project_id = ? AND collection = ? AND record_id = ?'
      )
      .get(projectId, '_users', session.userId) as { record_id: string; data_json: string } | undefined;
    if (!row) {
      res.status(401).json({ ok: false, error: 'User not found' });
      return;
    }
    const parsed = JSON.parse(row.data_json) as {
      username?: string;
      displayName?: string;
      role?: string;
    };
    res.json({
      ok: true,
      user: {
        id: row.record_id,
        username: parsed.username || session.username,
        displayName: parsed.displayName || session.username,
        role: parsed.role || session.role,
      },
    });
  });

  // App DB: list all collections & counts for a project
  app.get('/api/app-db/:projectId', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    if (!getForgedProjectById(projectId)) {
      res.status(404).json({ ok: false, error: 'App not found.' });
      return;
    }
    res.json({ ok: true, projectId, collections: listAppDbCollections(projectId) });
  });

  // App DB: list/search records in a collection
  app.get('/api/app-db/:projectId/:collection', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const collection = sanitizeCollectionName(String(req.params.collection || ''));
    if (!getForgedProjectById(projectId) || !collection) {
      res.status(404).json({ ok: false, error: 'App or collection not found.' });
      return;
    }
    const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 200));
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = db
      .prepare(
        `SELECT record_id, data_json, created_at, updated_at
         FROM discord_forge_app_db
         WHERE project_id = ? AND collection = ?
         ORDER BY updated_at DESC
         LIMIT ?`
      )
      .all(projectId, collection, limit) as Array<{
      record_id: string;
      data_json: string;
      created_at: string;
      updated_at: string;
    }>;

    const items = rows
      .map((r) => {
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(r.data_json) as Record<string, unknown>;
        } catch {
          data = {};
        }
        return {
          id: r.record_id,
          ...data,
          data,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        };
      })
      .filter((item) => !q || JSON.stringify(item).toLowerCase().includes(q));

    res.json({ ok: true, projectId, collection, count: items.length, items });
  });

  // App DB: create record in a collection
  app.post('/api/app-db/:projectId/:collection', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const collection = sanitizeCollectionName(String(req.params.collection || ''));
    if (!getForgedProjectById(projectId) || !collection) {
      res.status(404).json({ ok: false, error: 'App or collection not found.' });
      return;
    }
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const payloadObj =
      rawBody.data && typeof rawBody.data === 'object' && !Array.isArray(rawBody.data)
        ? (rawBody.data as Record<string, unknown>)
        : rawBody;
    const recordId =
      typeof rawBody.id === 'string' && /^[a-z0-9_-]{3,48}$/i.test(rawBody.id)
        ? rawBody.id
        : `rec_${crypto.randomBytes(6).toString('hex')}`;
    const serialized = JSON.stringify(payloadObj).slice(0, 200_000);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO discord_forge_app_db (project_id, collection, record_id, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id, collection, record_id) DO UPDATE SET
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`
    ).run(projectId, collection, recordId, serialized, now, now);

    res.status(201).json({
      ok: true,
      id: recordId,
      ...payloadObj,
      data: payloadObj,
      createdAt: now,
      updatedAt: now,
    });
  });

  // App DB: get single record
  app.get('/api/app-db/:projectId/:collection/:recordId', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const collection = sanitizeCollectionName(String(req.params.collection || ''));
    const recordId = String(req.params.recordId || '').trim();
    if (!collection || !recordId) {
      res.status(400).json({ ok: false, error: 'Invalid collection or recordId.' });
      return;
    }
    const row = db
      .prepare(
        'SELECT record_id, data_json, created_at, updated_at FROM discord_forge_app_db WHERE project_id = ? AND collection = ? AND record_id = ?'
      )
      .get(projectId, collection, recordId) as
      | { record_id: string; data_json: string; created_at: string; updated_at: string }
      | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Record not found.' });
      return;
    }
    const data = JSON.parse(row.data_json) as Record<string, unknown>;
    res.json({ ok: true, id: row.record_id, ...data, data, createdAt: row.created_at, updatedAt: row.updated_at });
  });

  // App DB: update/upsert record
  const handleUpsertRecord = (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const collection = sanitizeCollectionName(String(req.params.collection || ''));
    const recordId = String(req.params.recordId || '').trim().slice(0, 64);
    if (!getForgedProjectById(projectId) || !collection || !recordId) {
      res.status(404).json({ ok: false, error: 'App, collection, or record not found.' });
      return;
    }
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const patchObj =
      rawBody.data && typeof rawBody.data === 'object' && !Array.isArray(rawBody.data)
        ? (rawBody.data as Record<string, unknown>)
        : rawBody;
    const existing = db
      .prepare(
        'SELECT data_json, created_at FROM discord_forge_app_db WHERE project_id = ? AND collection = ? AND record_id = ?'
      )
      .get(projectId, collection, recordId) as { data_json: string; created_at: string } | undefined;
    const prevObj = existing ? (JSON.parse(existing.data_json) as Record<string, unknown>) : {};
    const merged = req.method === 'PATCH' ? { ...prevObj, ...patchObj } : patchObj;
    const now = new Date().toISOString();
    const createdAt = existing?.created_at || now;

    db.prepare(
      `INSERT INTO discord_forge_app_db (project_id, collection, record_id, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id, collection, record_id) DO UPDATE SET
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`
    ).run(projectId, collection, recordId, JSON.stringify(merged).slice(0, 200_000), createdAt, now);

    res.json({ ok: true, id: recordId, ...merged, data: merged, createdAt, updatedAt: now });
  };
  app.put('/api/app-db/:projectId/:collection/:recordId', handleUpsertRecord);
  app.patch('/api/app-db/:projectId/:collection/:recordId', handleUpsertRecord);

  // App DB: delete record
  app.delete('/api/app-db/:projectId/:collection/:recordId', (req: Request, res: Response) => {
    const projectId = String(req.params.projectId || '').trim();
    const collection = sanitizeCollectionName(String(req.params.collection || ''));
    const recordId = String(req.params.recordId || '').trim();
    const info = db
      .prepare(
        'DELETE FROM discord_forge_app_db WHERE project_id = ? AND collection = ? AND record_id = ?'
      )
      .run(projectId, collection, recordId);
    res.json({ ok: true, deleted: info.changes > 0 });
  });

  // Redirect /play/:id -> /play/:id/ so relative multi-file asset paths resolve properly
  app.get('/play/:id', (req: Request, res: Response, next) => {
    const id = String(req.params.id || '').trim();
    if (!/^[a-z0-9_-]{6,32}$/i.test(id)) {
      res.status(404).type('text/plain').send('Not Found');
      return;
    }
    if (!req.path.endsWith('/')) {
      res.redirect(302, `/play/${id}/`);
      return;
    }
    next();
  });

  // Live playable HTML entry or relative project file inside /play/:id/*
  app.get(['/play/:id/', '/play/:id/*'], (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const project = getForgedProjectById(id);
    if (!project) {
      res.status(404).type('text/plain; charset=utf-8').send('Game or app not found.');
      return;
    }

    const rawSubPath =
      typeof (req.params as Record<string, string>)['0'] === 'string'
        ? (req.params as Record<string, string>)['0']
        : '';
    const requestedPath = rawSubPath
      ? sanitizeArchiveEntryPath(rawSubPath, project.entryFile)
      : project.entryFile;

    const matchedFile =
      project.files.find((f) => f.path.toLowerCase() === requestedPath.toLowerCase()) ??
      (!rawSubPath
        ? project.files.find((f) => /\.(html|htm)$/i.test(f.path)) ?? project.files[0]
        : null);

    if (!matchedFile) {
      res.status(404).type('text/plain; charset=utf-8').send('File not found in project.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.type(guessMimeType(matchedFile.path)).send(fileVirtualToBuffer(matchedFile));
  });

  // Direct file / ZIP download endpoint
  app.get(['/download/:id.zip', '/download/:id'], (req: Request, res: Response) => {
    const rawId = String(req.params.id || '').trim();
    const forceZip = req.path.endsWith('.zip') || req.query.zip === '1';
    const id = rawId.replace(/\.zip$/i, '');
    const project = getForgedProjectById(id);
    if (!project) {
      res.status(404).type('text/plain; charset=utf-8').send('File not found.');
      return;
    }
    const artifact = buildDownloadableArtifact(project, { forceZip });
    const encodedName = encodeURIComponent(artifact.filename);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${artifact.filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
    );
    res
      .type(artifact.isZip ? 'application/zip' : guessMimeType(artifact.filename))
      .send(artifact.buffer);
  });
}
