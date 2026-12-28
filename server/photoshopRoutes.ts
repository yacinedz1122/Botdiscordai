import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import sharp, { type OverlayOptions } from 'sharp';
import { db } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { buildZipBuffer } from './discordForge.ts';
import { sendAssetToDiscordTarget } from './discordDelivery.ts';
import {
  addManualThumbnailLesson,
  buildThumbnailLessonsPromptBlock,
  bumpThumbnailLessonScore,
  deleteThumbnailLesson,
  listThumbnailLessons,
  pickBestThumbnailLessonForPrompt,
  recordThumbnailStyleFromYouTube,
  wrapThumbnailTitleLines,
  type ThumbnailLayoutArchetype,
} from './tiroEngine/thumbnailTrainer.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS tiro_photoshop_projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    width INTEGER NOT NULL DEFAULT 1280,
    height INTEGER NOT NULL DEFAULT 720,
    is_thumbnail INTEGER NOT NULL DEFAULT 0,
    data_json TEXT NOT NULL,
    preview_data_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_ps_projects_time
    ON tiro_photoshop_projects (updated_at DESC);

  CREATE TABLE IF NOT EXISTS tiro_custom_fonts (
    family TEXT PRIMARY KEY,
    weights TEXT NOT NULL DEFAULT '400;700',
    css_url TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'google_fonts',
    added_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tiro_thumbnail_jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    phase_note TEXT NOT NULL DEFAULT '',
    progress INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT NOT NULL DEFAULT '',
    discord_status TEXT NOT NULL DEFAULT '',
    preview_data_url TEXT NOT NULL DEFAULT '',
    project_json TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_thumb_jobs_time
    ON tiro_thumbnail_jobs (created_at DESC);

  CREATE TABLE IF NOT EXISTS tiro_thumbnail_job_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_thumb_job_logs_job
    ON tiro_thumbnail_job_logs (job_id, id ASC);

  CREATE TABLE IF NOT EXISTS tiro_thumbnail_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL,
    step_index INTEGER NOT NULL,
    phase TEXT NOT NULL DEFAULT 'build',
    label TEXT NOT NULL,
    project_json TEXT NOT NULL,
    preview_data_url TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tiro_thumb_snapshots_job
    ON tiro_thumbnail_snapshots (job_id, step_index ASC);
`);

// Safe migration for YouTube reference comparison & self-critique columns
for (const ddl of [
  `ALTER TABLE tiro_thumbnail_jobs ADD COLUMN youtube_refs_json TEXT NOT NULL DEFAULT '[]'`,
  `ALTER TABLE tiro_thumbnail_jobs ADD COLUMN critique_json TEXT NOT NULL DEFAULT '{}'`,
  `ALTER TABLE tiro_thumbnail_jobs ADD COLUMN character_names_json TEXT NOT NULL DEFAULT '[]'`,
]) {
  try {
    db.exec(ddl);
  } catch {
    // column already exists
  }
}

const delayMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function appendThumbJobLog(jobId: string, phase: string, message: string): void {
  try {
    db.prepare(
      `INSERT INTO tiro_thumbnail_job_logs (job_id, phase, message, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(jobId, phase.slice(0, 32), message.slice(0, 400), new Date().toISOString());
  } catch {
    // non-fatal
  }
}

function saveThumbSnapshot(
  jobId: string,
  stepIndex: number,
  phase: string,
  label: string,
  projectJson: string,
  previewDataUrl: string
): void {
  try {
    db.prepare(
      `INSERT INTO tiro_thumbnail_snapshots (job_id, step_index, phase, label, project_json, preview_data_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(jobId, stepIndex, phase.slice(0, 32), label.slice(0, 180), projectJson, previewDataUrl, new Date().toISOString());
  } catch {
    // non-fatal
  }
}

function listThumbSnapshots(jobId: string, limit = 24) {
  return db
    .prepare(
      `SELECT id, job_id, step_index, phase, label, project_json, preview_data_url, created_at
       FROM tiro_thumbnail_snapshots
       WHERE job_id = ?
       ORDER BY step_index ASC, id ASC
       LIMIT ?`
    )
    .all(jobId, Math.max(1, Math.min(40, limit)));
}

function listThumbJobLogs(jobId: string, limit = 60) {
  return db
    .prepare(
      `SELECT id, job_id, phase, message, created_at
       FROM tiro_thumbnail_job_logs
       WHERE job_id = ?
       ORDER BY id ASC
       LIMIT ?`
    )
    .all(jobId, Math.max(1, Math.min(120, limit)));
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface WebImageResult {
  id: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  source: string;
  license?: string;
}

const DEFAULT_FONT_CATALOG: Array<{ family: string; category: string; lang: 'ar' | 'en' | 'both'; weights: string }> = [
  // Arabic & Bilingual Display / Editorial Fonts
  { family: 'Cairo', category: 'sans-serif', lang: 'both', weights: '400;600;700;800;900' },
  { family: 'Tajawal', category: 'sans-serif', lang: 'both', weights: '400;500;700;800;900' },
  { family: 'Almarai', category: 'sans-serif', lang: 'both', weights: '400;700;800' },
  { family: 'Changa', category: 'display', lang: 'both', weights: '400;600;700;800' },
  { family: 'Lalezar', category: 'display', lang: 'both', weights: '400' },
  { family: 'IBM Plex Sans Arabic', category: 'sans-serif', lang: 'both', weights: '400;500;600;700' },
  { family: 'Readex Pro', category: 'sans-serif', lang: 'both', weights: '400;500;600;700' },
  { family: 'Noto Kufi Arabic', category: 'sans-serif', lang: 'both', weights: '400;600;700;800;900' },
  { family: 'Rubik', category: 'sans-serif', lang: 'both', weights: '400;500;700;800;900' },
  { family: 'Alexandria', category: 'sans-serif', lang: 'both', weights: '400;600;700;800;900' },
  { family: 'El Messiri', category: 'serif', lang: 'both', weights: '400;600;700' },
  { family: 'Amiri', category: 'serif', lang: 'both', weights: '400;700' },
  { family: 'Aref Ruqaa', category: 'handwriting', lang: 'ar', weights: '400;700' },
  { family: 'Marhey', category: 'display', lang: 'ar', weights: '400;600;700' },
  { family: 'Reem Kufi', category: 'display', lang: 'both', weights: '400;600;700' },
  { family: 'Lateef', category: 'serif', lang: 'ar', weights: '400;700' },
  { family: 'Harmattan', category: 'sans-serif', lang: 'ar', weights: '400;700' },
  { family: 'Rakkas', category: 'display', lang: 'both', weights: '400' },
  { family: 'Lemonada', category: 'display', lang: 'both', weights: '400;600;700' },
  { family: 'Vazirmatn', category: 'sans-serif', lang: 'both', weights: '400;600;700;800;900' },
  // Bold YouTube / Gaming / Thumbnail English Fonts
  { family: 'Anton', category: 'display', lang: 'en', weights: '400' },
  { family: 'Bebas Neue', category: 'display', lang: 'en', weights: '400' },
  { family: 'Oswald', category: 'display', lang: 'en', weights: '400;600;700' },
  { family: 'Bangers', category: 'display', lang: 'en', weights: '400' },
  { family: 'Luckiest Guy', category: 'display', lang: 'en', weights: '400' },
  { family: 'Montserrat', category: 'sans-serif', lang: 'en', weights: '400;600;700;800;900' },
  { family: 'Poppins', category: 'sans-serif', lang: 'en', weights: '400;600;700;800;900' },
  { family: 'Inter', category: 'sans-serif', lang: 'en', weights: '400;500;600;700;800;900' },
  { family: 'Roboto', category: 'sans-serif', lang: 'en', weights: '400;500;700;900' },
  { family: 'Archivo Black', category: 'display', lang: 'en', weights: '400' },
  { family: 'Teko', category: 'display', lang: 'en', weights: '400;600;700' },
  { family: 'Orbitron', category: 'display', lang: 'en', weights: '400;600;700;800;900' },
  { family: 'Cinzel', category: 'serif', lang: 'en', weights: '400;600;700;900' },
  { family: 'Playfair Display', category: 'serif', lang: 'en', weights: '400;600;700;900' },
  { family: 'Permanent Marker', category: 'handwriting', lang: 'en', weights: '400' },
  { family: 'Pacifico', category: 'handwriting', lang: 'en', weights: '400' },
  { family: 'Righteous', category: 'display', lang: 'en', weights: '400' },
  { family: 'JetBrains Mono', category: 'monospace', lang: 'en', weights: '400;600;700' },
  { family: 'Black Ops One', category: 'display', lang: 'en', weights: '400' },
  { family: 'Russo One', category: 'display', lang: 'en', weights: '400' },
  { family: 'Press Start 2P', category: 'display', lang: 'en', weights: '400' },
  { family: 'Barlow Condensed', category: 'display', lang: 'en', weights: '400;600;700;800;900' },
];

const MAX_PROXY_BYTES = 12 * 1024 * 1024;
const MAX_EXPORT_INPUT_BYTES = 20 * 1024 * 1024;

// ── SSRF Protection Helper ───────────────────────────────────────────────────
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    return false;
  }
  return true;
}

async function validateExternalHttpUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  if (net.isIP(host)) {
    return isPrivateIp(host) ? null : parsed;
  }
  try {
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length) return null;
    if (addrs.some((a) => isPrivateIp(a.address))) return null;
  } catch {
    return null;
  }
  return parsed;
}

function parseDataUrl(input: string): { buffer: Buffer; mime: string } | null {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(input.trim());
  if (!m) return null;
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  return { buffer, mime: m[1].toLowerCase() };
}

function sanitizeDownloadName(raw: string, fallback = 'tiro_design'): string {
  const clean = String(raw || '')
    .replace(/[^\w\u0600-\u06FF\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return clean || fallback;
}

function encodeGoogleFontFamilyParam(family: string, weights = '400;700'): string {
  const cleanFamily = family.trim().replace(/\s+/g, '+');
  const cleanW = weights
    .split(/[;,]/)
    .map((w) => Number(w.trim()))
    .filter((n) => Number.isFinite(n) && n >= 100 && n <= 900)
    .sort((a, b) => a - b);
  if (cleanW.length > 1) {
    return `family=${cleanFamily}:wght@${cleanW.join(';')}`;
  }
  return `family=${cleanFamily}`;
}

// ── Binary Format Encoders (BMP, TGA, ICO, PSD, PDF) ─────────────────────────
function encodeBmp32(rgba: Buffer, width: number, height: number): Buffer {
  const rowBytes = width * 4;
  const imgSize = rowBytes * height;
  const fileSize = 54 + imgSize;
  const buf = Buffer.alloc(fileSize);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14); // DIB header size
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(-height, 22); // top-down
  buf.writeUInt16LE(1, 26); // planes
  buf.writeUInt16LE(32, 28); // bpp
  buf.writeUInt32LE(0, 30); // BI_RGB
  buf.writeUInt32LE(imgSize, 34);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    buf[54 + o] = rgba[o + 2]; // B
    buf[54 + o + 1] = rgba[o + 1]; // G
    buf[54 + o + 2] = rgba[o]; // R
    buf[54 + o + 3] = rgba[o + 3]; // A
  }
  return buf;
}

function encodeTga32(rgba: Buffer, width: number, height: number): Buffer {
  const header = Buffer.alloc(18);
  header[2] = 2; // uncompressed true-color
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = 32; // 32 bpp
  header[17] = 0x28; // top-left origin + 8 alpha bits
  const body = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    body[o] = rgba[o + 2]; // B
    body[o + 1] = rgba[o + 1]; // G
    body[o + 2] = rgba[o]; // R
    body[o + 3] = rgba[o + 3]; // A
  }
  return Buffer.concat([header, body]);
}

function encodeIco(pngBuffers: Array<{ size: number; data: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngBuffers.length, 4);

  const dir = Buffer.alloc(16 * pngBuffers.length);
  let offset = 6 + dir.length;
  pngBuffers.forEach((item, idx) => {
    const dOff = idx * 16;
    dir[dOff] = item.size >= 256 ? 0 : item.size;
    dir[dOff + 1] = item.size >= 256 ? 0 : item.size;
    dir[dOff + 2] = 0;
    dir[dOff + 3] = 0;
    dir.writeUInt16LE(1, dOff + 4);
    dir.writeUInt16LE(32, dOff + 6);
    dir.writeUInt32LE(item.data.length, dOff + 8);
    dir.writeUInt32LE(offset, dOff + 12);
    offset += item.data.length;
  });

  return Buffer.concat([header, dir, ...pngBuffers.map((p) => p.data)]);
}

/**
 * Valid Adobe Photoshop PSD (v1) RGB 8-bit 4-channel (RGBA) binary writer.
 * Opens natively in Adobe Photoshop, Photopea, GIMP, and Krita.
 */
function encodePsdRgba(rgba: Buffer, width: number, height: number): Buffer {
  const header = Buffer.alloc(26);
  header.write('8BPS', 0, 'ascii');
  header.writeUInt16BE(1, 4); // PSD version 1
  // 6 reserved bytes = 0
  header.writeUInt16BE(4, 12); // channels: R, G, B, A
  header.writeUInt32BE(height, 14);
  header.writeUInt32BE(width, 18);
  header.writeUInt16BE(8, 22); // depth 8-bit
  header.writeUInt16BE(3, 24); // RGB color mode

  const colorModeLen = Buffer.alloc(4); // 0
  const imageResourcesLen = Buffer.alloc(4); // 0
  const layerMaskLen = Buffer.alloc(4); // 0 (composite image data directly)

  const compression = Buffer.alloc(2); // 0 = raw uncompressed
  const pixelCount = width * height;
  const planar = Buffer.alloc(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    planar[i] = rgba[o]; // R plane
    planar[pixelCount + i] = rgba[o + 1]; // G plane
    planar[pixelCount * 2 + i] = rgba[o + 2]; // B plane
    planar[pixelCount * 3 + i] = rgba[o + 3]; // A plane
  }

  return Buffer.concat([header, colorModeLen, imageResourcesLen, layerMaskLen, compression, planar]);
}

/**
 * Minimal valid PDF 1.4 embedding a JPEG image at exact aspect ratio.
 */
function encodePdfFromJpeg(jpeg: Buffer, width: number, height: number): Buffer {
  const ptsW = Math.max(100, Math.min(1440, width * 0.75));
  const ptsH = Math.max(60, ptsW * (height / Math.max(1, width)));

  const objects: Buffer[] = [];
  objects.push(Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'ascii'));
  objects.push(Buffer.from('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', 'ascii'));
  objects.push(
    Buffer.from(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 4 0 R >> >> /MediaBox [0 0 ${ptsW.toFixed(2)} ${ptsH.toFixed(2)}] /Contents 5 0 R >>\nendobj\n`,
      'ascii'
    )
  );
  const imgHeader = Buffer.from(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    'ascii'
  );
  const imgFooter = Buffer.from('\nendstream\nendobj\n', 'ascii');
  objects.push(Buffer.concat([imgHeader, jpeg, imgFooter]));

  const streamContent = `q ${ptsW.toFixed(2)} 0 0 ${ptsH.toFixed(2)} 0 0 cm /Im0 Do Q\n`;
  objects.push(
    Buffer.from(
      `5 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
      'ascii'
    )
  );

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;
  for (const obj of objects) {
    offsets.push(cursor);
    chunks.push(obj);
    cursor += obj.length;
  }
  const xrefPos = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'ascii'));
  return Buffer.concat(chunks);
}

// ── Background Removal (Edge Flood-Fill + Tolerance + Soft Feather) ──────────
function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
}

function removeBackgroundFromRaw(
  raw: Buffer,
  width: number,
  height: number,
  opts: {
    mode: 'auto_edges' | 'color_key';
    targetColor?: { r: number; g: number; b: number };
    tolerance: number;
    feather: number;
  }
): Buffer {
  const out = Buffer.from(raw);
  const tol = Math.max(4, Math.min(180, opts.tolerance));
  const feather = Math.max(0, Math.min(60, opts.feather));
  const total = width * height;

  if (opts.mode === 'color_key' && opts.targetColor) {
    const { r: tr, g: tg, b: tb } = opts.targetColor;
    for (let i = 0; i < total; i++) {
      const o = i * 4;
      const d = colorDist(out[o], out[o + 1], out[o + 2], tr, tg, tb);
      if (d <= tol) {
        out[o + 3] = 0;
      } else if (feather > 0 && d < tol + feather) {
        const factor = (d - tol) / feather;
        out[o + 3] = Math.round(out[o + 3] * factor);
      }
    }
    return out;
  }

  // Auto edge flood-fill: collect representative border colors & flood inward
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 16));
  const stepY = Math.max(1, Math.floor(height / 16));
  for (let x = 0; x < width; x += stepX) {
    const top = x * 4;
    const bot = ((height - 1) * width + x) * 4;
    samples.push([out[top], out[top + 1], out[top + 2]]);
    samples.push([out[bot], out[bot + 1], out[bot + 2]]);
  }
  for (let y = 0; y < height; y += stepY) {
    const left = y * width * 4;
    const right = (y * width + (width - 1)) * 4;
    samples.push([out[left], out[left + 1], out[left + 2]]);
    samples.push([out[right], out[right + 1], out[right + 2]]);
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBgPixel = (idx: number): boolean => {
    const o = idx * 4;
    if (out[o + 3] < 10) return true;
    const r = out[o];
    const g = out[o + 1];
    const b = out[o + 2];
    for (let s = 0; s < samples.length; s++) {
      if (colorDist(r, g, b, samples[s][0], samples[s][1], samples[s][2]) <= tol) {
        return true;
      }
    }
    return false;
  };

  // Seed borders
  for (let x = 0; x < width; x++) {
    const topIdx = x;
    const botIdx = (height - 1) * width + x;
    if (!visited[topIdx] && isBgPixel(topIdx)) {
      visited[topIdx] = 1;
      queue[tail++] = topIdx;
    }
    if (!visited[botIdx] && isBgPixel(botIdx)) {
      visited[botIdx] = 1;
      queue[tail++] = botIdx;
    }
  }
  for (let y = 0; y < height; y++) {
    const lIdx = y * width;
    const rIdx = y * width + (width - 1);
    if (!visited[lIdx] && isBgPixel(lIdx)) {
      visited[lIdx] = 1;
      queue[tail++] = lIdx;
    }
    if (!visited[rIdx] && isBgPixel(rIdx)) {
      visited[rIdx] = 1;
      queue[tail++] = rIdx;
    }
  }

  while (head < tail) {
    const idx = queue[head++];
    out[idx * 4 + 3] = 0;
    const x = idx % width;
    const y = (idx - x) / width;
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];
    for (let k = 0; k < 4; k++) {
      const n = neighbors[k];
      if (n >= 0 && !visited[n]) {
        if (isBgPixel(n)) {
          visited[n] = 1;
          queue[tail++] = n;
        } else if (feather > 0) {
          // soft anti-halo edge
          const o = n * 4;
          let minD = 999;
          for (let s = 0; s < samples.length; s++) {
            const d = colorDist(out[o], out[o + 1], out[o + 2], samples[s][0], samples[s][1], samples[s][2]);
            if (d < minD) minD = d;
          }
          if (minD < tol + feather) {
            const factor = Math.max(0, Math.min(1, (minD - tol) / feather));
            out[o + 3] = Math.round(out[o + 3] * factor);
          }
        }
      }
    }
  }

  return out;
}

// ── Web Image Search (Openverse + Wikimedia Commons, zero API keys needed) ───
async function searchOpenverseImages(q: string, limit = 16): Promise<WebImageResult[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${limit}&mature=false`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'TIRO-Photoshop-Studio/1.0' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      width?: number;
      height?: number;
      source?: string;
      license?: string;
    }>;
  };
  return (data.results || [])
    .filter((item) => item.url && /^https?:\/\//i.test(item.url))
    .map((item, idx) => ({
      id: item.id || `ov_${idx}`,
      title: String(item.title || q).slice(0, 100),
      url: String(item.url),
      thumbnailUrl: String(item.thumbnail || item.url),
      width: Number(item.width || 1000),
      height: Number(item.height || 700),
      source: item.source || 'Openverse',
      license: item.license || '',
    }));
}

async function searchWikimediaImages(q: string, limit = 14): Promise<WebImageResult[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=640&format=json`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'TIRO-Photoshop-Studio/1.0' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            width?: number;
            height?: number;
            mime?: string;
          }>;
        }
      >;
    };
  };
  const pages = Object.values(data.query?.pages || {});
  const results: WebImageResult[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.url || !info.mime?.startsWith('image/')) continue;
    results.push({
      id: `wm_${p.pageid || results.length}`,
      title: String(p.title || q).replace(/^File:/i, '').slice(0, 100),
      url: info.url,
      thumbnailUrl: info.thumburl || info.url,
      width: Number(info.width || 1000),
      height: Number(info.height || 700),
      source: 'Wikimedia Commons',
    });
  }
  return results;
}

// ── Self-Improving YouTube Thumbnail Helpers ────────────────────────────────
interface YouTubeRefThumb {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  watchUrl: string;
}

interface CharacterAsset {
  name: string;
  query: string;
  rawBuffer: Buffer;
  rawDataUrl: string;
  cutoutPng: Buffer;
  glowPng: Buffer;
  cutoutDataUrl: string;
  width: number;
  height: number;
  source: string;
}

interface VisualMetrics {
  brightness: number;
  contrast: number;
  saturation: number;
}

interface ThumbnailPlan {
  title: string;
  badge: string;
  subtitle: string;
  characters: Array<{ name: string; searchQuery: string }>;
  backgroundQuery: string;
  youtubeQuery: string;
  primaryColor: string;
  accentColor: string;
  bgStart: string;
  bgEnd: string;
  fontFamily: string;
  layoutArchetype?: ThumbnailLayoutArchetype;
  styleKey?: string;
  hasVs: boolean;
  extras: {
    arrow: boolean;
    circle?: boolean;
    sparks: boolean;
    lightning: boolean;
    speedlines: boolean;
    starburst: boolean;
    contrastBoost: number;
    satBoost: number;
    titleScale: number;
    rimGlowStrength: number;
  };
}

interface ThumbnailCritique {
  score: number;
  passed: boolean;
  round: number;
  missing: string[];
  upgradeActions: string[];
  fixesApplied: string[];
  summaryAr: string;
  provider: string;
  ytAvgContrast?: number;
  ytAvgSaturation?: number;
  draftContrast?: number;
  draftSaturation?: number;
}

async function downloadSafeImageBuffer(rawUrl: string, minBytes = 8_000, maxBytes = 8_000_000): Promise<Buffer | null> {
  try {
    const safeUrl = await validateExternalHttpUrl(rawUrl);
    if (!safeUrl) return null;
    const res = await fetch(safeUrl.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TIRO-Photoshop-Studio/1.0)',
        Accept: 'image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/') && !/\.(jpg|jpeg|png|webp)(\?|$)/i.test(rawUrl)) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < minBytes || arr.byteLength > maxBytes) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

async function searchYouTubeThumbnails(query: string, limit = 6): Promise<YouTubeRefThumb[]> {
  const results: YouTubeRefThumb[] = [];
  const seen = new Set<string>();
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      // Attempt structured ytInitialData parse first
      const mData = html.match(/var ytInitialData = (\{.+?\});<\/script>/s);
      if (mData?.[1]) {
        const videoRegex = /"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})".*?"title":\{"runs":\[\{"text":"((?:\\.|[^"\\])*)"/gs;
        let match: RegExpExecArray | null;
        while ((match = videoRegex.exec(mData[1])) !== null && results.length < limit) {
          const vid = match[1];
          if (seen.has(vid)) continue;
          seen.add(vid);
          let title = vid;
          try {
            title = JSON.parse(`"${match[2]}"`);
          } catch {
            title = match[2];
          }
          results.push({
            videoId: vid,
            title: String(title || query).slice(0, 90),
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            watchUrl: `https://www.youtube.com/watch?v=${vid}`,
          });
        }
      }
      // Regex fallback if markup differed
      if (results.length < 3) {
        const idMatches = html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g);
        for (const m of idMatches) {
          const vid = m[1];
          if (seen.has(vid)) continue;
          seen.add(vid);
          results.push({
            videoId: vid,
            title: query.slice(0, 60),
            thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            watchUrl: `https://www.youtube.com/watch?v=${vid}`,
          });
          if (results.length >= limit) break;
        }
      }
    }
  } catch {
    // fallback handled below
  }
  return results;
}

async function measureVisualMetrics(buf: Buffer): Promise<VisualMetrics> {
  try {
    const small = await sharp(buf)
      .resize(160, 90, { fit: 'cover' })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const pixels = small.length / 4;
    let sumLum = 0;
    let sumLumSq = 0;
    let sumSat = 0;
    for (let i = 0; i < small.length; i += 4) {
      const r = small[i];
      const g = small[i + 1];
      const b = small[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : ((mx - mn) / mx) * 100;
      sumLum += lum;
      sumLumSq += lum * lum;
      sumSat += sat;
    }
    const brightness = sumLum / pixels;
    const variance = Math.max(0, sumLumSq / pixels - brightness * brightness);
    return {
      brightness: Math.round(brightness),
      contrast: Math.round(Math.sqrt(variance)),
      saturation: Math.round(sumSat / pixels),
    };
  } catch {
    return { brightness: 110, contrast: 50, saturation: 40 };
  }
}

async function createCutoutAndGlow(
  imgBuf: Buffer,
  glowColorHex: string,
  targetHeight = 560
): Promise<{ cutoutPng: Buffer; glowPng: Buffer; width: number; height: number } | null> {
  try {
    const resized = await sharp(imgBuf)
      .resize({ height: targetHeight, width: 560, fit: 'inside', withoutEnlargement: false })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { data, info } = resized;
    const w = info.width;
    const h = info.height;

    // Count existing transparent pixels
    let transparentCount = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 40) transparentCount++;
    }
    const alreadyCutout = transparentCount / (w * h) > 0.08;

    let cleanRaw: Buffer = data;
    if (!alreadyCutout) {
      cleanRaw = removeBackgroundFromRaw(data, w, h, {
        mode: 'auto_edges',
        tolerance: 42,
        feather: 22,
      });
      let newTrans = 0;
      for (let i = 3; i < cleanRaw.length; i += 4) {
        if (cleanRaw[i] < 40) newTrans++;
      }
      // If background was complex photo and edge flood-fill removed too little, apply soft portrait alpha vignette
      if (newTrans / (w * h) < 0.07) {
        const maskSvg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
            <defs>
              <radialGradient id="pm" cx="50%" cy="44%" r="50%">
                <stop offset="58%" stop-color="#ffffff" stop-opacity="1"/>
                <stop offset="88%" stop-color="#ffffff" stop-opacity="0.72"/>
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <ellipse cx="${Math.round(w / 2)}" cy="${Math.round(h * 0.48)}" rx="${Math.round(w * 0.46)}" ry="${Math.round(h * 0.48)}" fill="url(#pm)"/>
          </svg>`
        );
        const masked = await sharp(cleanRaw, { raw: { width: w, height: h, channels: 4 } })
          .composite([{ input: maskSvg, blend: 'dest-in' }])
          .png()
          .toBuffer();
        const rawBack = await sharp(masked).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        cleanRaw = rawBack.data;
      }
    }

    const cutoutPng = await sharp(cleanRaw, { raw: { width: w, height: h, channels: 4 } })
      .modulate({ saturation: 1.15, brightness: 1.04 })
      .linear(1.1, -6)
      .png()
      .toBuffer();

    // Parse glow RGB
    const hx = glowColorHex.replace('#', '');
    const gr = parseInt(hx.slice(0, 2) || 'ff', 16) || 255;
    const gg = parseInt(hx.slice(2, 4) || 'a5', 16) || 165;
    const gb = parseInt(hx.slice(4, 6) || '00', 16) || 0;

    // Build tinted rim-light glow silhouette
    const alphaBuf = await sharp(cutoutPng).extractChannel(3).toBuffer();
    const glowRaw = await sharp({
      create: { width: w, height: h, channels: 4, background: { r: gr, g: gg, b: gb, alpha: 1 } },
    })
      .joinChannel(alphaBuf)
      .png()
      .toBuffer();

    // Resize raw silhouette mask then blur for lush outer rim-light
    const glowPng = await sharp(glowRaw)
      .resize(w + 36, h + 36, { fit: 'contain', background: { r: gr, g: gg, b: gb, alpha: 0 } })
      .blur(12)
      .png()
      .toBuffer();

    return { cutoutPng, glowPng, width: w, height: h };
  } catch {
    return null;
  }
}

async function fetchCharacterCutout(
  name: string,
  searchQuery: string,
  glowColor: string,
  usedUrls: Set<string>,
  skipFirst = false
): Promise<CharacterAsset | null> {
  const queries = [
    `${searchQuery} transparent png render`,
    `${searchQuery} character portrait`,
    searchQuery,
  ];
  for (const q of queries) {
    const [ov, wm] = await Promise.allSettled([
      searchOpenverseImages(q, 8),
      searchWikimediaImages(q, 6),
    ]);
    const candidates = [
      ...(ov.status === 'fulfilled' ? ov.value : []),
      ...(wm.status === 'fulfilled' ? wm.value : []),
    ].filter((c) => !usedUrls.has(c.url));

    const slice = skipFirst ? candidates.slice(1, 7) : candidates.slice(0, 6);
    for (const cand of slice) {
      const buf = await downloadSafeImageBuffer(cand.url, 12_000, 7_000_000);
      if (!buf) continue;
      const meta = await sharp(buf).metadata().catch(() => null);
      if (!meta || (meta.width || 0) < 160 || (meta.height || 0) < 160) continue;
      const cut = await createCutoutAndGlow(buf, glowColor, 540);
      if (!cut) continue;
      usedUrls.add(cand.url);
      const compactRaw = await sharp(buf)
        .resize({ height: 520, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      const compactCut = await sharp(cut.cutoutPng)
        .resize({ height: 520, fit: 'inside' })
        .png({ compressionLevel: 8 })
        .toBuffer();
      return {
        name,
        query: searchQuery,
        rawBuffer: compactRaw,
        rawDataUrl: `data:image/jpeg;base64,${compactRaw.toString('base64')}`,
        cutoutPng: cut.cutoutPng,
        glowPng: cut.glowPng,
        cutoutDataUrl: `data:image/png;base64,${compactCut.toString('base64')}`,
        width: cut.width,
        height: cut.height,
        source: cand.source,
      };
    }
  }
  return null;
}

async function renderThumbnailComposition(opts: {
  jobId: string;
  plan: ThumbnailPlan;
  bgBuffer: Buffer | null;
  bgDataUrl: string;
  characters: CharacterAsset[];
  stage?: {
    showFx?: boolean;
    showText?: boolean;
    characterModes?: Array<'raw' | 'cutout'>;
  };
}): Promise<{ pngBuffer: Buffer; previewDataUrl: string; editableDoc: Record<string, unknown> }> {
  const { jobId, plan, bgBuffer, bgDataUrl, characters } = opts;
  const showFx = opts.stage?.showFx !== false;
  const showText = opts.stage?.showText !== false;
  const charModes = opts.stage?.characterModes || [];
  const W = 1280;
  const H = 720;

  // Base background: Pro YouTube Depth-of-Field blur + punchy saturation/contrast grading
  let basePng: Buffer;
  if (bgBuffer) {
    basePng = await sharp(bgBuffer)
      .resize(W, H, { fit: 'cover' })
      .blur(showFx ? 3.2 : 0.6)
      .modulate({
        saturation: Math.max(0.95, Math.min(2.1, showFx ? plan.extras.satBoost * 1.12 : 1.08)),
        brightness: showFx ? 0.88 : 0.96,
      })
      .linear(Math.max(1.05, Math.min(1.5, showFx ? plan.extras.contrastBoost * 1.06 : 1.04)), showFx ? -14 : 0)
      .png()
      .toBuffer();
  } else {
    basePng = await sharp({
      create: { width: W, height: H, channels: 4, background: plan.bgStart },
    })
      .png()
      .toBuffer();
  }

  // Atmospheric gradient + extra effects behind characters
  const speedlinesSvg = showFx && plan.extras.speedlines
    ? Array.from({ length: 22 })
        .map((_, idx) => {
          const angle = (idx / 22) * Math.PI * 2;
          const x1 = 640 + Math.cos(angle) * 210;
          const y1 = 360 + Math.sin(angle) * 140;
          const x2 = 640 + Math.cos(angle) * 860;
          const y2 = 360 + Math.sin(angle) * 860;
          return `<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${x2.toFixed(0)}" y2="${y2.toFixed(0)}" stroke="${idx % 2 === 0 ? '#ffffff' : plan.primaryColor}" stroke-opacity="0.18" stroke-width="${idx % 3 === 0 ? 6 : 3}" />`;
        })
        .join('')
    : '';

  const starburstSvg = showFx && plan.extras.starburst
    ? `<circle cx="640" cy="360" r="380" fill="${plan.accentColor}" fill-opacity="0.28" />
       <circle cx="640" cy="360" r="210" fill="${plan.primaryColor}" fill-opacity="0.22" />`
    : '';

  const lightningSvg = showFx && plan.extras.lightning
    ? `<path d="M645 0 L610 190 L665 215 L600 410 L655 435 L590 720" fill="none" stroke="${plan.primaryColor}" stroke-width="14" stroke-opacity="0.45" stroke-linejoin="round" />
       <path d="M645 0 L610 190 L665 215 L600 410 L655 435 L590 720" fill="none" stroke="#ffffff" stroke-width="5" stroke-opacity="0.9" stroke-linejoin="round" />`
    : '';

  const isSplitVs = showFx && (plan.hasVs || plan.layoutArchetype === 'split_vs_diagonal' || characters.length === 2);
  const splitBarSvg = isSplitVs
    ? `<polygon points="602,0 698,0 598,720 502,720" fill="${plan.primaryColor}" fill-opacity="0.24" />
       <line x1="650" y1="0" x2="550" y2="720" stroke="#ffffff" stroke-width="10" stroke-opacity="0.88" />
       <line x1="650" y1="0" x2="550" y2="720" stroke="${plan.primaryColor}" stroke-width="22" stroke-opacity="0.32" />`
    : '';

  const backFxSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${plan.bgStart}" stop-opacity="${bgBuffer ? (showFx ? '0.54' : '0.18') : '1'}" />
          <stop offset="100%" stop-color="${plan.bgEnd}" stop-opacity="${bgBuffer ? (showFx ? '0.68' : '0.24') : '1'}" />
        </linearGradient>
        <radialGradient id="glowLeft" cx="${isSplitVs ? '22%' : '26%'}" cy="48%" r="48%">
          <stop offset="0%" stop-color="${plan.accentColor}" stop-opacity="${showFx ? '0.64' : '0.14'}" />
          <stop offset="100%" stop-color="${plan.accentColor}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="glowRight" cx="${isSplitVs ? '78%' : '76%'}" cy="48%" r="48%">
          <stop offset="0%" stop-color="${plan.primaryColor}" stop-opacity="${showFx ? '0.56' : '0.14'}" />
          <stop offset="100%" stop-color="${plan.primaryColor}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#bgGrad)" />
      <rect width="${W}" height="${H}" fill="url(#glowLeft)" />
      <rect width="${W}" height="${H}" fill="url(#glowRight)" />
      ${starburstSvg}
      ${speedlinesSvg}
      ${splitBarSvg}
      ${lightningSvg}
    </svg>`,
    'utf8'
  );

  const composites: OverlayOptions[] = [{ input: backFxSvg, top: 0, left: 0 }];
  const editableLayers: Array<Record<string, unknown>> = [];

  if (bgDataUrl) {
    editableLayers.push({
      id: `lyr_bg_${jobId}`,
      name: 'خلفية الصورة المصغرة',
      type: 'image',
      visible: true,
      locked: false,
      opacity: 0.9,
      blendMode: 'source-over',
      x: 640,
      y: 360,
      width: 1280,
      height: 720,
      rotation: 0,
      filters: {
        brightness: 100,
        contrast: Math.round(plan.extras.contrastBoost * 100),
        saturate: Math.round(plan.extras.satBoost * 100),
        hueRotate: 0,
        blur: 0,
        grayscale: 0,
        sepia: 0,
        invert: 0,
      },
      src: bgDataUrl,
    });
  }

  // Place requested character cutouts with rim-light glow!
  const charCount = characters.length;
  const slots =
    charCount === 1
      ? [{ cx: 955, bottomY: 730, scale: 1.24 }]
      : charCount === 2
        ? [
            { cx: 285, bottomY: 732, scale: 1.18 },
            { cx: 995, bottomY: 732, scale: 1.18 },
          ]
        : [
            { cx: 225, bottomY: 732, scale: 1.05 },
            { cx: 1055, bottomY: 732, scale: 1.05 },
            { cx: 640, bottomY: 738, scale: 1.1 },
          ];

  for (let i = 0; i < Math.min(charCount, slots.length); i++) {
    const ch = characters[i];
    const slot = slots[i];
    const mode = charModes[i] || 'cutout';
    const isRaw = mode === 'raw';
    const drawH = Math.round(Math.min(isRaw ? 460 : 675, ch.height * slot.scale));
    const drawW = Math.round((ch.width / Math.max(1, ch.height)) * drawH);
    const left = Math.round(slot.cx - drawW / 2);
    const top = Math.round(isRaw ? 360 - drawH / 2 : slot.bottomY - drawH + 14);

    if (isRaw) {
      const rawBuf = await sharp(ch.rawBuffer)
        .resize(drawW, drawH, { fit: 'cover' })
        .png()
        .toBuffer();
      const frameSvg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${drawW + 12}" height="${drawH + 12}">
          <rect x="3" y="3" width="${drawW + 6}" height="${drawH + 6}" rx="12" fill="none" stroke="#f59e0b" stroke-width="5" stroke-dasharray="14 8" />
        </svg>`,
        'utf8'
      );
      composites.push({ input: rawBuf, left: Math.max(-80, left), top: Math.max(-60, top) });
      composites.push({ input: frameSvg, left: Math.max(-80, left - 6), top: Math.max(-60, top - 6) });
    } else {
      const glowBuf = await sharp(ch.glowPng)
        .resize(drawW + 56, drawH + 56, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const charBuf = await sharp(ch.cutoutPng)
        .resize(drawW, drawH, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .modulate({ saturation: 1.2, brightness: 1.07 })
        .linear(1.12, -6)
        .sharpen({ sigma: 0.9 })
        .png()
        .toBuffer();
      composites.push({ input: glowBuf, left: Math.max(-90, left - 28), top: Math.max(-70, top - 28) });
      composites.push({ input: charBuf, left: Math.max(-90, left), top: Math.max(-70, top) });
    }

    editableLayers.push({
      id: `lyr_char_${i}_${jobId}`,
      name: isRaw ? `شخصية (قبل القص): ${ch.name}` : `شخصية (مقصوصة): ${ch.name}`,
      type: 'image',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x: slot.cx,
      y: Math.round(top + drawH / 2),
      width: drawW,
      height: drawH,
      rotation: 0,
      filters: isRaw
        ? { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 }
        : { brightness: 105, contrast: 112, saturate: 116, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
      src: isRaw ? ch.rawDataUrl : ch.cutoutDataUrl,
    });
  }

  // Foreground FX (sparks, focal arrow, VS badge, vignette, badge, title & subtitle)
  const sparksSvg = plan.extras.sparks
    ? Array.from({ length: 28 })
        .map((_, idx) => {
          const sx = (idx * 97 + 43) % 1240;
          const sy = (idx * 61 + 29) % 700;
          const sr = 2 + (idx % 5) * 1.6;
          const col = idx % 2 === 0 ? plan.primaryColor : '#ffffff';
          return `<circle cx="${sx}" cy="${sy}" r="${sr.toFixed(1)}" fill="${col}" fill-opacity="${(0.35 + (idx % 4) * 0.16).toFixed(2)}" />`;
        })
        .join('')
    : '';

  const arrowSvg = plan.extras.arrow
    ? `<g transform="translate(${charCount === 1 ? 690 : 540}, ${charCount === 1 ? 260 : 185}) rotate(${charCount === 1 ? 24 : 14})">
         <path d="M-86 -24 L12 -24 L12 -52 L96 0 L12 52 L12 24 L-86 24 Z" fill="#000000" fill-opacity="0.48" transform="translate(8, 10)" />
         <path d="M-86 -24 L12 -24 L12 -52 L96 0 L12 52 L12 24 L-86 24 Z" fill="#FF1E2D" stroke="#ffffff" stroke-width="8" stroke-linejoin="round" />
       </g>`
    : '';

  const circleCalloutSvg = plan.extras.circle
    ? `<circle cx="${charCount === 1 ? 940 : 640}" cy="${charCount === 1 ? 255 : 275}" r="118" fill="none" stroke="#FF1E2D" stroke-width="14" stroke-opacity="0.95" />
       <circle cx="${charCount === 1 ? 940 : 640}" cy="${charCount === 1 ? 255 : 275}" r="127" fill="none" stroke="#ffffff" stroke-width="4" stroke-opacity="0.82" />`
    : '';

  const vsSvg =
    plan.hasVs || charCount === 2
      ? `<g transform="translate(610, 290)">
           <circle cx="4" cy="8" r="72" fill="#000000" fill-opacity="0.55" />
           <circle cx="0" cy="0" r="72" fill="${plan.accentColor}" stroke="#ffffff" stroke-width="9" />
           <text x="0" y="24" text-anchor="middle" font-family="Noto Sans Arabic, Noto Kufi Arabic, DejaVu Sans, Arial, sans-serif" font-size="66" font-weight="900" fill="#FFE600" stroke="#000000" stroke-width="10" paint-order="stroke fill">VS</text>
         </g>`
      : '';

  // Stacked 1–2 line ultra-bold Arabic/English typography (NEVER tiny 1-line text!)
  const titleLines = wrapThumbnailTitleLines(plan.title, charCount === 1 ? 12 : 16);
  const longestLine = Math.max(...titleLines.map((l) => l.length), 1);
  const lineFactor = longestLine > 20 ? 0.68 : longestLine > 15 ? 0.8 : longestLine > 11 ? 0.92 : 1.04;
  const titleFontSize = Math.round(
    (titleLines.length > 1 ? 92 : 104) * lineFactor * Math.max(0.88, Math.min(1.26, plan.extras.titleScale))
  );
  const titleCenterX = charCount === 1 ? 395 : 640;
  const baseTitleY = charCount === 1 ? (titleLines.length > 1 ? 330 : 385) : titleLines.length > 1 ? 500 : 560;
  const lineGap = Math.round(titleFontSize * 1.08);
  const titleIsRtl = /[\u0600-\u06FF]/.test(plan.title || '');
  const badgeIsRtl = /[\u0600-\u06FF]/.test(plan.badge || '');
  const subIsRtl = /[\u0600-\u06FF]/.test(plan.subtitle || '');
  const subLen = (plan.subtitle || '').length;
  const subFontSize = subLen > 34 ? 34 : subLen > 22 ? 38 : 44;
  const svgFont = 'Noto Sans Arabic, Noto Kufi Arabic, DejaVu Sans, Arial, sans-serif';

  const titleSvgBlock = titleLines
    .map((line, idx) => {
      const yPos = baseTitleY + idx * lineGap;
      const fillRef = idx === 0 ? 'url(#titleGoldGrad)' : '#FFFFFF';
      return `<g transform="rotate(-2.4 ${titleCenterX} ${yPos})">
        <text x="${titleCenterX + 6}" y="${yPos + 8}" text-anchor="middle" direction="${titleIsRtl ? 'rtl' : 'ltr'}" unicode-bidi="plaintext" font-family="${svgFont}" font-size="${titleFontSize}" font-weight="900" fill="#000000" fill-opacity="0.72" stroke="#000000" stroke-width="22" stroke-linejoin="round" paint-order="stroke fill">${escapeXml(line)}</text>
        <text x="${titleCenterX}" y="${yPos}" text-anchor="middle" direction="${titleIsRtl ? 'rtl' : 'ltr'}" unicode-bidi="plaintext" font-family="${svgFont}" font-size="${titleFontSize}" font-weight="900" fill="${fillRef}" stroke="#000000" stroke-width="20" stroke-linejoin="round" paint-order="stroke fill">${escapeXml(line)}</text>
      </g>`;
    })
    .join('');

  const ribbonTop = Math.max(210, baseTitleY - titleFontSize - 10);
  const ribbonHeight = Math.min(340, titleLines.length * lineGap + (plan.subtitle ? 98 : 40));

  const frontSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="titleGoldGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFF78A" />
          <stop offset="52%" stop-color="${plan.primaryColor}" />
          <stop offset="100%" stop-color="#FF9500" />
        </linearGradient>
        <radialGradient id="vig" cx="50%" cy="48%" r="66%">
          <stop offset="44%" stop-color="#000000" stop-opacity="0" />
          <stop offset="100%" stop-color="#000000" stop-opacity="${showFx ? '0.78' : '0.2'}" />
        </radialGradient>
        <linearGradient id="bottomShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#000000" stop-opacity="0" />
          <stop offset="100%" stop-color="#000000" stop-opacity="${showText ? '0.86' : '0.18'}" />
        </linearGradient>
        <linearGradient id="leftTextBacking" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#000000" stop-opacity="0.72" />
          <stop offset="72%" stop-color="#000000" stop-opacity="0.48" />
          <stop offset="100%" stop-color="#000000" stop-opacity="0" />
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#vig)" />
      <rect x="0" y="380" width="${W}" height="340" fill="url(#bottomShade)" />
      ${showFx ? sparksSvg : ''}
      ${showFx ? circleCalloutSvg : ''}
      ${showFx ? arrowSvg : ''}
      ${showFx ? vsSvg : ''}
      ${
        showText
          ? `${charCount === 1 ? `<rect x="0" y="${ribbonTop}" width="760" height="${ribbonHeight}" fill="url(#leftTextBacking)" />` : ''}
             <g transform="rotate(-3.5 215 80)">
               <rect x="64" y="48" width="302" height="72" rx="16" fill="#000000" fill-opacity="0.55" transform="translate(5, 7)" />
               <rect x="64" y="48" width="302" height="72" rx="16" fill="${plan.accentColor}" stroke="#ffffff" stroke-width="6" />
               <text x="215" y="96" text-anchor="middle" direction="${badgeIsRtl ? 'rtl' : 'ltr'}" unicode-bidi="plaintext" font-family="${svgFont}" font-size="35" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="6" paint-order="stroke fill">${escapeXml(plan.badge)}</text>
             </g>
             ${titleSvgBlock}
             ${
               plan.subtitle
                 ? `<g transform="translate(${titleCenterX}, ${Math.min(676, baseTitleY + (titleLines.length - 1) * lineGap + 78)})">
                      <rect x="-320" y="-38" width="640" height="54" rx="14" fill="#000000" fill-opacity="0.62" stroke="${plan.primaryColor}" stroke-opacity="0.45" stroke-width="2" />
                      <text x="0" y="1" text-anchor="middle" direction="${subIsRtl ? 'rtl' : 'ltr'}" unicode-bidi="plaintext" font-family="${svgFont}" font-size="${subFontSize}" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="8" stroke-linejoin="round" paint-order="stroke fill">${escapeXml(plan.subtitle)}</text>
                    </g>`
                 : ''
             }`
          : ''
      }
    </svg>`,
    'utf8'
  );
  composites.push({ input: frontSvg, top: 0, left: 0 });

  const pngBuffer = await sharp(basePng)
    .composite(composites)
    .png({ compressionLevel: 8 })
    .toBuffer();

  // Add editable badge, VS, arrow, title & subtitle layers
  if (showFx && plan.extras.arrow) {
    editableLayers.push({
      id: `lyr_arrow_${jobId}`,
      name: 'سهم تركيز',
      type: 'shape',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      x: charCount === 1 ? 710 : 540,
      y: charCount === 1 ? 260 : 190,
      width: 165,
      height: 88,
      rotation: charCount === 1 ? 28 : 15,
      filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
      shape: 'arrow',
      fillColor: '#ef4444',
      borderColor: '#ffffff',
      borderWidth: 6,
    });
  }
  if (showText) {
    editableLayers.push(
      {
        id: `lyr_badge_${jobId}`,
        name: 'شارة',
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 209,
        y: 80,
        width: 290,
        height: 68,
        rotation: -3,
        filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
        shape: 'badge',
        fillColor: plan.accentColor,
        borderColor: '#ffffff',
        borderWidth: 4,
        borderRadius: 16,
      },
      {
        id: `lyr_btxt_${jobId}`,
        name: 'نص الشارة',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 209,
        y: 80,
        width: 260,
        height: 52,
        rotation: -3,
        filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
        text: plan.badge,
        fontFamily: 'Cairo',
        fontSize: 34,
        fontWeight: '900',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 4,
        shadowColor: '#000000',
        shadowBlur: 10,
        shadowOffsetX: 0,
        shadowOffsetY: 3,
        align: 'center',
        dir: /[\u0600-\u06FF]/.test(plan.badge) ? 'rtl' : 'ltr',
        lineHeight: 1.1,
        letterSpacing: 0,
      },
      {
        id: `lyr_title_${jobId}`,
        name: 'العنوان الرئيسي',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: titleCenterX,
        y: baseTitleY - 12,
        width: 960,
        height: 150,
        rotation: -2.4,
        filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
        text: plan.title,
        fontFamily: plan.fontFamily || 'Lalezar',
        fontSize: titleFontSize,
        fontWeight: '900',
        color: plan.primaryColor,
        strokeColor: '#000000',
        strokeWidth: 20,
        shadowColor: '#000000',
        shadowBlur: 24,
        shadowOffsetX: 6,
        shadowOffsetY: 8,
        align: 'center',
        dir: /[\u0600-\u06FF]/.test(plan.title) ? 'rtl' : 'ltr',
        lineHeight: 1.08,
        letterSpacing: 0,
      }
    );
    if (plan.subtitle) {
      editableLayers.push({
        id: `lyr_sub_${jobId}`,
        name: 'عنوان فرعي',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: titleCenterX,
        y: Math.min(676, baseTitleY + (titleLines.length - 1) * lineGap + 78),
        width: 840,
        height: 80,
        rotation: 0,
        filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
        text: plan.subtitle,
        fontFamily: 'Tajawal',
        fontSize: subFontSize,
        fontWeight: '900',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 9,
        shadowColor: '#000000',
        shadowBlur: 18,
        shadowOffsetX: 0,
        shadowOffsetY: 5,
        align: 'center',
        dir: /[\u0600-\u06FF]/.test(plan.subtitle) ? 'rtl' : 'ltr',
        lineHeight: 1.15,
        letterSpacing: 0,
      });
    }
  }

  return {
    pngBuffer,
    previewDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    editableDoc: {
      title: plan.title,
      width: W,
      height: H,
      isThumbnail: true,
      bgType: 'gradient',
      bgColor: plan.bgStart,
      bgGradientEnd: plan.bgEnd,
      bgGradientAngle: 135,
      vignette: 0.48,
      layers: editableLayers,
    },
  };
}

async function compareThumbnailWithYouTube(opts: {
  prompt: string;
  round: number;
  draftPng: Buffer;
  ytRefBuffers: Buffer[];
  plan: ThumbnailPlan;
  charactersFound: number;
  charactersRequested: number;
  hasBackground: boolean;
  priorFixes: string[];
}): Promise<ThumbnailCritique> {
  const draftMetrics = await measureVisualMetrics(opts.draftPng);
  const ytMetricsList = await Promise.all(opts.ytRefBuffers.map((b) => measureVisualMetrics(b)));
  const ytAvgContrast = ytMetricsList.length
    ? Math.round(ytMetricsList.reduce((s, m) => s + m.contrast, 0) / ytMetricsList.length)
    : 62;
  const ytAvgSaturation = ytMetricsList.length
    ? Math.round(ytMetricsList.reduce((s, m) => s + m.saturation, 0) / ytMetricsList.length)
    : 48;

  // Try real Gemini Vision multimodal comparison against actual YouTube thumbnails first
  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY.trim(),
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const draftSmall = await sharp(opts.draftPng).resize(640, 360, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
      const contents: Array<Record<string, unknown>> = [
        {
          type: 'text',
          text: `You are a brutal top YouTube Thumbnail Art Director.
User wanted: "${opts.prompt}".
The FIRST image is OUR draft thumbnail (round ${opts.round}).
The remaining ${opts.ytRefBuffers.length} image(s) are REAL competing YouTube thumbnails for the same topic.
Compare our draft strictly against those YouTube thumbnails.
Return ONLY valid JSON:
{
  "score": 0-100,
  "passed": boolean (true only if score >= 82 and strongly competitive with YouTube),
  "missing": ["concise Arabic bullet describing what is missing or weak compared to YouTube"],
  "upgradeActions": ["one or more of: boost_contrast, boost_saturation, add_arrow, add_sparks, add_lightning, add_speedlines, add_starburst, enlarge_title, add_vs_flash, refetch_character, switch_background"],
  "summaryAr": "one concise Arabic sentence summarizing the comparison verdict"
}`,
        },
        {
          type: 'image',
          data: draftSmall.toString('base64'),
          mime_type: 'image/jpeg',
        },
      ];
      for (const ytBuf of opts.ytRefBuffers.slice(0, 3)) {
        const ytSmall = await sharp(ytBuf).resize(480, 270, { fit: 'cover' }).jpeg({ quality: 78 }).toBuffer();
        contents.push({
          type: 'image',
          data: ytSmall.toString('base64'),
          mime_type: 'image/jpeg',
        });
      }
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: contents,
        response_format: { type: 'text', mime_type: 'application/json' },
        store: false,
      } as Parameters<typeof ai.interactions.create>[0]);
      const rawText = String((interaction as { output_text?: string }).output_text || '{}');
      const parsed = JSON.parse(rawText) as {
        score?: number;
        passed?: boolean;
        missing?: string[];
        upgradeActions?: string[];
        summaryAr?: string;
      };
      const score = Math.max(0, Math.min(100, Number(parsed.score ?? 70)));
      return {
        score,
        passed: Boolean(parsed.passed ?? score >= 82),
        round: opts.round,
        missing: Array.isArray(parsed.missing) ? parsed.missing.slice(0, 5).map(String) : [],
        upgradeActions: Array.isArray(parsed.upgradeActions) ? parsed.upgradeActions.slice(0, 6).map(String) : [],
        fixesApplied: opts.priorFixes,
        summaryAr: String(parsed.summaryAr || `تمت المقارنة المباشرة مع ${opts.ytRefBuffers.length} صور مصغرة من يوتيوب.`),
        provider: 'gemini-vision',
        ytAvgContrast,
        ytAvgSaturation,
        draftContrast: draftMetrics.contrast,
        draftSaturation: draftMetrics.saturation,
      };
    } catch {
      // fall through cleanly to deterministic + numeric comparison
    }
  }

  // Objective numeric benchmark fallback against downloaded YouTube thumbnails
  const missing: string[] = [];
  const upgradeActions: string[] = [];
  let score = 66;

  if (opts.hasBackground) score += 8;
  else {
    missing.push('خلفية سينمائية حقيقية تعكس مضمون الطلب');
    upgradeActions.push('switch_background');
  }

  if (opts.charactersRequested > 0 && opts.charactersFound < opts.charactersRequested) {
    missing.push(`نقص في الشخصيات المطلوبة (${opts.charactersFound}/${opts.charactersRequested})`);
    upgradeActions.push('refetch_character');
  } else if (opts.charactersFound > 0) {
    score += 10;
  }

  if (draftMetrics.contrast + 4 < ytAvgContrast) {
    missing.push(`التباين أقل من متوسط يوتيوب (${draftMetrics.contrast} مقابل ${ytAvgContrast})`);
    upgradeActions.push('boost_contrast');
  } else {
    score += 6;
  }

  if (draftMetrics.saturation + 5 < ytAvgSaturation) {
    missing.push(`تشبع الألوان أضعف من صور يوتيوب الرائجة (${draftMetrics.saturation} مقابل ${ytAvgSaturation})`);
    upgradeActions.push('boost_saturation');
  } else {
    score += 5;
  }

  if (!opts.plan.extras.starburst) {
    missing.push('توهج خلفي يبرز الشخصيات والعنوان عن الخلفية');
    upgradeActions.push('add_starburst');
  } else score += 3;

  if (!opts.plan.extras.sparks) {
    missing.push('جزيئات ولمعان إضافي لإعطاء طابع احترافي جذاب');
    upgradeActions.push('add_sparks');
  } else score += 2;

  if (!opts.plan.extras.speedlines && opts.round === 1) {
    missing.push('خطوط حركة ديناميكية لزيادة قوة الجذب البصري');
    upgradeActions.push('add_speedlines');
  } else if (opts.plan.extras.speedlines) score += 3;

  if (!opts.plan.extras.arrow && opts.round === 1) {
    missing.push('سهم تركيز بصري يوجّه عين المشاهد');
    upgradeActions.push('add_arrow');
  } else if (opts.plan.extras.arrow) score += 2;

  if (opts.plan.extras.titleScale < 1.08 && opts.round === 1) {
    missing.push('حجم العنوان يحتاج تكبيراً ليُقرأ بسهولة على الجوال');
    upgradeActions.push('enlarge_title');
  } else score += 3;

  const clampedScore = Math.max(0, Math.min(98, score));
  return {
    score: clampedScore,
    passed: clampedScore >= 82 && upgradeActions.length === 0,
    round: opts.round,
    missing,
    upgradeActions,
    fixesApplied: opts.priorFixes,
    summaryAr:
      clampedScore >= 82
        ? `ممتاز! النتيجة تنافس صور يوتيوب بدرجة ${clampedScore}/100 (تباين ${draftMetrics.contrast} وتشبع ${draftMetrics.saturation}).`
        : `تم رصد ${missing.length} نواقص بعد المقارنة مع صور يوتيوب (${clampedScore}/100) — جاري إصلاحها تلقائياً.`,
    provider: ytMetricsList.length > 0 ? 'youtube-benchmark' : 'ctr-analyzer',
    ytAvgContrast,
    ytAvgSaturation,
    draftContrast: draftMetrics.contrast,
    draftSaturation: draftMetrics.saturation,
  };
}

export function registerPhotoshopRoutes(app: Express): void {
  // ── 1. Web Image Search ────────────────────────────────────────────────────
  app.get('/api/photoshop/web-images', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({ ok: false, error: 'اكتب كلمة البحث عن الصورة.' });
      return;
    }
    try {
      const [ov, wm] = await Promise.allSettled([
        searchOpenverseImages(q, 16),
        searchWikimediaImages(q, 12),
      ]);
      const merged: WebImageResult[] = [];
      const seen = new Set<string>();
      for (const list of [
        ov.status === 'fulfilled' ? ov.value : [],
        wm.status === 'fulfilled' ? wm.value : [],
      ]) {
        for (const item of list) {
          if (seen.has(item.url)) continue;
          seen.add(item.url);
          merged.push(item);
        }
      }
      res.json({ ok: true, query: q, results: merged.slice(0, 28) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Web image search failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 1b. YouTube Thumbnail Training & Learned Lessons API ───────────────────
  app.get('/api/photoshop/lessons', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, lessons: listThumbnailLessons(60) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list thumbnail lessons';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/photoshop/lessons', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        titleAr?: string;
        patternNotes?: string;
        layoutArchetype?: ThumbnailLayoutArchetype;
        primaryColor?: string;
        accentColor?: string;
      };
      const titleAr = String(body.titleAr || '').trim();
      const patternNotes = String(body.patternNotes || '').trim();
      if (titleAr.length < 3 || patternNotes.length < 4) {
        res.status(400).json({ ok: false, error: 'اكتب عنوان القاعدة والملاحظة لتدريب تيرو على الصور المصغرة.' });
        return;
      }
      const lesson = addManualThumbnailLesson({
        titleAr,
        patternNotes,
        layoutArchetype: body.layoutArchetype,
        primaryColor: body.primaryColor,
        accentColor: body.accentColor,
      });
      res.json({ ok: true, lesson, lessons: listThumbnailLessons(60) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save thumbnail lesson';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.delete('/api/photoshop/lessons/:id', (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'معرّف غير صالح.' });
        return;
      }
      deleteThumbnailLesson(id);
      res.json({ ok: true, lessons: listThumbnailLessons(60) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete thumbnail lesson';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/photoshop/train-from-youtube', async (req: Request, res: Response) => {
    try {
      const topic = String((req.body || {}).topic || '').trim();
      if (topic.length < 2) {
        res.status(400).json({ ok: false, error: 'اكتب موضوع أو نوع صور يوتيوب للتدريب عليه.' });
        return;
      }
      const refs = await searchYouTubeThumbnails(`${topic} thumbnail`, 6);
      const metrics: VisualMetrics[] = [];
      for (const r of refs.slice(0, 4)) {
        const b = await downloadSafeImageBuffer(r.thumbnailUrl, 4_000, 3_000_000);
        if (b) metrics.push(await measureVisualMetrics(b));
      }
      const avgContrast = metrics.length
        ? Math.round(metrics.reduce((s, m) => s + m.contrast, 0) / metrics.length)
        : 72;
      const avgSaturation = metrics.length
        ? Math.round(metrics.reduce((s, m) => s + m.saturation, 0) / metrics.length)
        : 66;
      const learned = recordThumbnailStyleFromYouTube({
        topicQuery: topic,
        avgContrast: Math.max(66, avgContrast),
        avgSaturation: Math.max(58, avgSaturation),
        layoutArchetype: /vs|ضد|مواجهة/i.test(topic) ? 'split_vs_diagonal' : 'hero_right_stack',
        notes: `تدريب مباشر على ${refs.length} صورة مصغرة من يوتيوب لموضوع "${topic}" — متوسط التباين ${avgContrast} والتشبع ${avgSaturation}.`,
      });
      res.json({
        ok: true,
        analyzedCount: refs.length,
        learned,
        refs: refs.slice(0, 4),
        lessons: listThumbnailLessons(60),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'YouTube training failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 2. CORS-Safe SSRF-Hardened Image Proxy ─────────────────────────────────
  app.get('/api/photoshop/proxy-image', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }
    const safeUrl = await validateExternalHttpUrl(rawUrl);
    if (!safeUrl) {
      res.status(403).send('URL not allowed');
      return;
    }
    try {
      const upstream = await fetch(safeUrl.toString(), {
        headers: {
          'User-Agent': 'TIRO-Photoshop-Studio/1.0',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        res.status(502).send('Failed to fetch upstream image');
        return;
      }
      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Not an image');
        return;
      }
      const arr = await upstream.arrayBuffer();
      if (arr.byteLength > MAX_PROXY_BYTES) {
        res.status(413).send('Image too large');
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arr));
    } catch {
      res.status(502).send('Upstream image fetch failed');
    }
  });

  // ── 3. Background Removal (Auto Edge Flood-Fill or Color Key) ──────────────
  app.post('/api/photoshop/remove-bg', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        imageDataUrl?: string;
        imageUrl?: string;
        mode?: 'auto_edges' | 'color_key';
        targetColor?: { r: number; g: number; b: number };
        tolerance?: number;
        feather?: number;
      };

      let inputBuffer: Buffer | null = null;
      if (body.imageDataUrl) {
        const parsed = parseDataUrl(body.imageDataUrl);
        if (!parsed) {
          res.status(400).json({ ok: false, error: 'صيغة الصورة غير صالحة.' });
          return;
        }
        inputBuffer = parsed.buffer;
      } else if (body.imageUrl) {
        const safeUrl = await validateExternalHttpUrl(body.imageUrl);
        if (!safeUrl) {
          res.status(403).json({ ok: false, error: 'رابط الصورة غير مسموح به.' });
          return;
        }
        const upstream = await fetch(safeUrl.toString(), {
          headers: { 'User-Agent': 'TIRO-Photoshop-Studio/1.0' },
          signal: AbortSignal.timeout(10000),
        });
        if (!upstream.ok) {
          res.status(502).json({ ok: false, error: 'تعذر جلب الصورة من الويب.' });
          return;
        }
        inputBuffer = Buffer.from(await upstream.arrayBuffer());
      }

      if (!inputBuffer || inputBuffer.length > MAX_EXPORT_INPUT_BYTES) {
        res.status(400).json({ ok: false, error: 'حجم الصورة غير مناسب أو مفقود.' });
        return;
      }

      const decoded = await sharp(inputBuffer)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const mode = body.mode === 'color_key' ? 'color_key' : 'auto_edges';
      const cleaned = removeBackgroundFromRaw(decoded.data, decoded.info.width, decoded.info.height, {
        mode,
        targetColor: body.targetColor,
        tolerance: typeof body.tolerance === 'number' ? body.tolerance : 34,
        feather: typeof body.feather === 'number' ? body.feather : 18,
      });

      const outPng = await sharp(cleaned, {
        raw: { width: decoded.info.width, height: decoded.info.height, channels: 4 },
      })
        .png()
        .toBuffer();

      res.json({
        ok: true,
        width: decoded.info.width,
        height: decoded.info.height,
        dataUrl: `data:image/png;base64,${outPng.toString('base64')}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Background removal failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 4. Fonts Catalog & Dynamic Web Font Loader (Google Fonts) ──────────────
  app.get('/api/photoshop/fonts', (_req: Request, res: Response) => {
    const custom = db
      .prepare('SELECT family, weights, css_url, source, added_at FROM tiro_custom_fonts ORDER BY added_at DESC')
      .all() as Array<{ family: string; weights: string; css_url: string; source: string; added_at: string }>;
    res.json({ ok: true, builtIn: DEFAULT_FONT_CATALOG, custom });
  });

  app.post('/api/photoshop/fonts/load', async (req: Request, res: Response) => {
    const rawFamily = String((req.body || {}).family || '').trim();
    const cleanFamily = rawFamily.replace(/[^A-Za-z0-9\s\-]/g, '').trim();
    if (!cleanFamily || cleanFamily.length < 2) {
      res.status(400).json({ ok: false, error: 'اكتب اسم الخط المطلوب بالإنجليزية (مثال: Oswald أو Tajawal أو Pacifico).' });
      return;
    }

    const weights = String((req.body || {}).weights || '400;700').trim();
    const cssUrl = `https://fonts.googleapis.com/css2?${encodeGoogleFontFamilyParam(cleanFamily, weights)}&display=swap`;
    try {
      const checkRes = await fetch(cssUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(7000),
      });
      if (!checkRes.ok) {
        // Fallback to default weight if custom weights rejected
        const fallbackUrl = `https://fonts.googleapis.com/css2?family=${cleanFamily.replace(/\s+/g, '+')}&display=swap`;
        const fbRes = await fetch(fallbackUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(7000),
        });
        if (!fbRes.ok) {
          res.status(404).json({ ok: false, error: `لم يتم العثور على الخط "${cleanFamily}" في مكتبة Google Fonts.` });
          return;
        }
        db.prepare(
          `INSERT OR REPLACE INTO tiro_custom_fonts (family, weights, css_url, source, added_at)
           VALUES (?, '400', ?, 'google_fonts', ?)`
        ).run(cleanFamily, fallbackUrl, new Date().toISOString());
        res.json({ ok: true, family: cleanFamily, weights: '400', cssUrl: fallbackUrl });
        return;
      }

      db.prepare(
        `INSERT OR REPLACE INTO tiro_custom_fonts (family, weights, css_url, source, added_at)
         VALUES (?, ?, ?, 'google_fonts', ?)`
      ).run(cleanFamily, weights, cssUrl, new Date().toISOString());
      res.json({ ok: true, family: cleanFamily, weights, cssUrl });
    } catch {
      res.status(502).json({ ok: false, error: 'تعذر الاتصال بخدمة تحميل الخطوط حالياً.' });
    }
  });

  // ── 5. Real Multi-Format Binary Exporter (ALL Formats) ─────────────────────
  app.post('/api/photoshop/export', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        format?: string;
        imageDataUrl?: string;
        svgContent?: string;
        projectJson?: string;
        fileName?: string;
        quality?: number;
        width?: number;
        height?: number;
      };

      const format = String(body.format || 'png').trim().toLowerCase().replace(/^\./, '');
      const baseName = sanitizeDownloadName(body.fileName || 'tiro_design');
      const quality = Math.max(20, Math.min(100, Number(body.quality || 92)));

      if (format === 'tiroproj' || format === 'json') {
        const json = String(body.projectJson || '{}');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${format}"`);
        res.send(Buffer.from(json, 'utf8'));
        return;
      }

      if (format === 'svg' && body.svgContent) {
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.svg"`);
        res.send(Buffer.from(body.svgContent, 'utf8'));
        return;
      }

      const parsed = body.imageDataUrl ? parseDataUrl(body.imageDataUrl) : null;
      if (!parsed || parsed.buffer.length > MAX_EXPORT_INPUT_BYTES) {
        res.status(400).json({ ok: false, error: 'بيانات الصورة غير صالحة للتصدير.' });
        return;
      }

      const baseSharp = sharp(parsed.buffer);
      const meta = await baseSharp.metadata();
      const width = Number(body.width || meta.width || 1280);
      const height = Number(body.height || meta.height || 720);

      if (format === 'png') {
        const out = await sharp(parsed.buffer).png({ compressionLevel: 8 }).toBuffer();
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.png"`);
        res.send(out);
        return;
      }

      if (format === 'jpg' || format === 'jpeg') {
        const out = await sharp(parsed.buffer)
          .flatten({ background: { r: 255, g: 255, b: 255 } })
          .jpeg({ quality, mozjpeg: true })
          .toBuffer();
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${format}"`);
        res.send(out);
        return;
      }

      if (format === 'webp') {
        const out = await sharp(parsed.buffer).webp({ quality }).toBuffer();
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.webp"`);
        res.send(out);
        return;
      }

      if (format === 'avif') {
        const out = await sharp(parsed.buffer).avif({ quality: Math.min(90, quality) }).toBuffer();
        res.setHeader('Content-Type', 'image/avif');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.avif"`);
        res.send(out);
        return;
      }

      if (format === 'tiff' || format === 'tif') {
        const out = await sharp(parsed.buffer).tiff({ quality }).toBuffer();
        res.setHeader('Content-Type', 'image/tiff');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.tiff"`);
        res.send(out);
        return;
      }

      if (format === 'gif') {
        const out = await sharp(parsed.buffer).gif().toBuffer();
        res.setHeader('Content-Type', 'image/gif');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.gif"`);
        res.send(out);
        return;
      }

      if (format === 'svg') {
        const pngB64 = parsed.buffer.toString('base64');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n  <image href="data:${parsed.mime};base64,${pngB64}" width="${width}" height="${height}" />\n</svg>`;
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.svg"`);
        res.send(Buffer.from(svg, 'utf8'));
        return;
      }

      if (format === 'bmp') {
        const raw = await sharp(parsed.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const out = encodeBmp32(raw.data, raw.info.width, raw.info.height);
        res.setHeader('Content-Type', 'image/bmp');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.bmp"`);
        res.send(out);
        return;
      }

      if (format === 'tga') {
        const raw = await sharp(parsed.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const out = encodeTga32(raw.data, raw.info.width, raw.info.height);
        res.setHeader('Content-Type', 'image/x-tga');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.tga"`);
        res.send(out);
        return;
      }

      if (format === 'ico') {
        const sizes = [256, 64, 32, 16];
        const pngs = await Promise.all(
          sizes.map(async (sz) => ({
            size: sz,
            data: await sharp(parsed.buffer)
              .resize(sz, sz, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
              .png()
              .toBuffer(),
          }))
        );
        const out = encodeIco(pngs);
        res.setHeader('Content-Type', 'image/x-icon');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.ico"`);
        res.send(out);
        return;
      }

      if (format === 'psd') {
        const raw = await sharp(parsed.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const out = encodePsdRgba(raw.data, raw.info.width, raw.info.height);
        res.setHeader('Content-Type', 'image/vnd.adobe.photoshop');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.psd"`);
        res.send(out);
        return;
      }

      if (format === 'pdf') {
        const jpeg = await sharp(parsed.buffer)
          .flatten({ background: { r: 12, g: 14, b: 20 } })
          .jpeg({ quality })
          .toBuffer({ resolveWithObject: true });
        const out = encodePdfFromJpeg(jpeg.data, jpeg.info.width, jpeg.info.height);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
        res.send(out);
        return;
      }

      if (format === 'zip') {
        const pngBuf = await sharp(parsed.buffer).png().toBuffer();
        const jpgBuf = await sharp(parsed.buffer).flatten({ background: { r: 12, g: 14, b: 20 } }).jpeg({ quality }).toBuffer();
        const webpBuf = await sharp(parsed.buffer).webp({ quality }).toBuffer();
        const raw = await sharp(parsed.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const psdBuf = encodePsdRgba(raw.data, raw.info.width, raw.info.height);
        const svgStr =
          body.svgContent ||
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image href="data:image/png;base64,${pngBuf.toString('base64')}" width="${width}" height="${height}"/></svg>`;
        const zipBuf = buildZipBuffer([
          { name: `${baseName}.png`, data: pngBuf },
          { name: `${baseName}.jpg`, data: jpgBuf },
          { name: `${baseName}.webp`, data: webpBuf },
          { name: `${baseName}.psd`, data: psdBuf },
          { name: `${baseName}.svg`, data: Buffer.from(svgStr, 'utf8') },
          { name: `${baseName}.tiroproj`, data: Buffer.from(body.projectJson || '{}', 'utf8') },
        ]);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}_bundle.zip"`);
        res.send(zipBuf);
        return;
      }

      res.status(400).json({ ok: false, error: `الصيغة .${format} غير معروفة.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 6. Thumbnail-Only AI Generation Guard ──────────────────────────────────
  app.post('/api/photoshop/generate-thumbnail', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      purpose?: string;
      prompt?: string;
      aspectRatio?: string;
    };

    // Strict user rule: ONLY generate images when creating a thumbnail!
    if (body.purpose !== 'thumbnail') {
      res.status(403).json({
        ok: false,
        error: 'توليد الصور بالذكاء الاصطناعي مخصص حصراً لصناعة الصور المصغرة (Thumbnails). استخدم بحث صور الويب لبقية التصاميم.',
      });
      return;
    }

    const prompt = String(body.prompt || '').trim();
    if (prompt.length < 4) {
      res.status(400).json({ ok: false, error: 'اكتب وصف الصورة المصغرة المطلوبة.' });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const allowedRatios = new Set(['16:9', '9:16', '1:1', '4:3', '3:2']);
    const aspectRatio = allowedRatios.has(String(body.aspectRatio)) ? String(body.aspectRatio) : '16:9';
    const [rw, rh] =
      aspectRatio === '9:16'
        ? [720, 1280]
        : aspectRatio === '1:1'
          ? [1024, 1024]
          : aspectRatio === '4:3'
            ? [1200, 900]
            : [1280, 720];

    // 1. Try Gemini thumbnail AI image generation if configured
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const interaction = await ai.interactions.create({
          model: 'gemini-3.1-flash-lite-image',
          input: `YouTube/gaming high-CTR dramatic thumbnail background scene, clean composition with open negative space for bold title text, no text/letters/watermarks: ${prompt}`,
          response_format: {
            type: 'image',
            aspect_ratio: aspectRatio as '16:9' | '9:16' | '1:1' | '4:3' | '3:2',
          },
          store: false,
        } as Parameters<typeof ai.interactions.create>[0]);

        const img = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
        if (img?.data) {
          const mimeType = img.mime_type || 'image/png';
          res.json({ ok: true, dataUrl: `data:${mimeType};base64,${img.data}`, fallbackUsed: false });
          return;
        }
      } catch (err) {
        console.warn('[Thumbnail AI] Falling back to web background:', err instanceof Error ? err.message.slice(0, 120) : err);
      }
    }

    // 2. Seamless automatic fallback: fetch real dramatic web photo matching prompt and color-grade it!
    try {
      let searchTerms = prompt.replace(/صورة مصغرة|ثامبنيل|خلفية|اصنعلي|اريد/gi, ' ').trim();
      if (!searchTerms || searchTerms.length < 3) searchTerms = 'epic neon dramatic gaming';
      const [ov, wm] = await Promise.allSettled([
        searchOpenverseImages(searchTerms, 8),
        searchWikimediaImages(searchTerms, 6),
      ]);
      const candidates = [
        ...(ov.status === 'fulfilled' ? ov.value : []),
        ...(wm.status === 'fulfilled' ? wm.value : []),
      ];
      for (const cand of candidates.slice(0, 6)) {
        const buf = await downloadSafeImageBuffer(cand.url, 14_000, 8_000_000);
        if (!buf) continue;
        const gradSvg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${rw}" height="${rh}">
            <defs>
              <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#0f172a" stop-opacity="0.32"/>
                <stop offset="100%" stop-color="#831843" stop-opacity="0.45"/>
              </linearGradient>
              <radialGradient id="v" cx="50%" cy="50%" r="68%">
                <stop offset="48%" stop-color="#000000" stop-opacity="0"/>
                <stop offset="100%" stop-color="#000000" stop-opacity="0.68"/>
              </radialGradient>
            </defs>
            <rect width="${rw}" height="${rh}" fill="url(#g)"/>
            <rect width="${rw}" height="${rh}" fill="url(#v)"/>
          </svg>`
        );
        const graded = await sharp(buf)
          .resize(rw, rh, { fit: 'cover' })
          .modulate({ saturation: 1.28, brightness: 0.96 })
          .linear(1.16, -8)
          .composite([{ input: gradSvg, top: 0, left: 0 }])
          .jpeg({ quality: 88 })
          .toBuffer();
        res.json({
          ok: true,
          dataUrl: `data:image/jpeg;base64,${graded.toString('base64')}`,
          fallbackUsed: true,
          notice: `تم جلب خلفية احترافية من الويب (${cand.source}) وتجهيزها سينمائياً لأن توليد AI يتطلب مفتاحاً مدفوعاً أو مشغول حالياً.`,
        });
        return;
      }
    } catch {
      // fall through to synthesized dramatic backdrop
    }

    // 3. Guaranteed synthesized cinematic backdrop so thumbnail creation never errors out
    try {
      const backdropSvg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${rw}" height="${rh}">
          <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#090c1d"/>
              <stop offset="50%" stop-color="#311042"/>
              <stop offset="100%" stop-color="#0e7490"/>
            </linearGradient>
            <radialGradient id="glow1" cx="24%" cy="50%" r="48%">
              <stop offset="0%" stop-color="#f43f5e" stop-opacity="0.62"/>
              <stop offset="100%" stop-color="#f43f5e" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="glow2" cx="80%" cy="42%" r="44%">
              <stop offset="0%" stop-color="#fde047" stop-opacity="0.5"/>
              <stop offset="100%" stop-color="#fde047" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <rect width="${rw}" height="${rh}" fill="url(#bg)"/>
          <rect width="${rw}" height="${rh}" fill="url(#glow1)"/>
          <rect width="${rw}" height="${rh}" fill="url(#glow2)"/>
        </svg>`
      );
      const png = await sharp(backdropSvg).png().toBuffer();
      res.json({
        ok: true,
        dataUrl: `data:image/png;base64,${png.toString('base64')}`,
        fallbackUsed: true,
        notice: 'تم إنشاء خلفية سينمائية جاهزة فوراً لمتابعة تصميم الصورة المصغرة.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Thumbnail generation failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 7. Tiro Smart Photoshop Action Planner ─────────────────────────────────
  app.post('/api/photoshop/ai-command', async (req: Request, res: Response) => {
    const command = String((req.body || {}).command || '').trim();
    const isThumbnailMode = Boolean((req.body || {}).isThumbnailMode);
    if (command.length < 3) {
      res.status(400).json({ ok: false, error: 'اكتب أمر التصميم المطلوب لتيرو.' });
      return;
    }

    // Always route full thumbnail creation requests to the live layered Photoshop builder!
    const wantsFullThumbnailBuild =
      /(اصنع|صمم|صمّم|سوي|سوّي|اعمل|انشئ|أنشئ|build|create|make|design)/i.test(command) &&
      /(ثامبنيل|ثمنيل|صورة\s*مصغرة|مصغرة|thumbnail)/i.test(command);
    if (wantsFullThumbnailBuild) {
      res.json({
        ok: true,
        replyAr:
          'تمام! راح أصنع الصورة المصغرة داخل الفوتوشوب طبقة بطبقة مباشرة: أجلب الصور من الويب، أزيل الخلفية قدامك، أحط المؤثرات والخط والنص، وأقارنها بصور يوتيوب.',
        actions: [{ type: 'launch_photoshop_thumbnail_job', prompt: command }],
      });
      return;
    }

    const systemPrompt = `You are TIRO Photoshop Studio Director.
Translate the user's Arabic or English design instruction into a strict JSON object with "replyAr" (short Arabic summary) and "actions" array.
CRITICAL POLICY:
- NEVER propose generating an image via AI directly for thumbnails! If the user asks to create/design a thumbnail, return {"type":"launch_photoshop_thumbnail_job","prompt":"the user's request"} so it is built layer-by-layer inside Photoshop (web images -> visible background removal -> FX -> font & text -> YouTube compare).
- For all normal photos/objects/backgrounds, use "search_web_image" instead!
Allowed action types:
1. {"type":"resize","width":1280,"height":720}
2. {"type":"set_background","color":"#0c0f18","gradientEnd":"#1e1b4b","gradientAngle":135}
3. {"type":"load_font","family":"Lalezar"} (any Google Font name)
4. {"type":"search_web_image","query":"english keywords for best web photos","autoRemoveBg":false}
5. {"type":"launch_photoshop_thumbnail_job","prompt":"full thumbnail request"}
6. {"type":"add_text","text":"...","fontFamily":"Cairo","fontSize":84,"color":"#ffffff","strokeColor":"#000000","strokeWidth":8,"x":640,"y":360,"shadowBlur":20}
7. {"type":"add_shape","shape":"rect"|"circle"|"arrow"|"badge","color":"#f59e0b","x":640,"y":360,"width":280,"height":90}
8. {"type":"remove_bg_selected","tolerance":36,"feather":18}
9. {"type":"export_hint","format":"png"|"psd"|"webp"|"pdf"|"svg"|"ico"|"jpg"}

Return ONLY valid JSON: {"replyAr":"...","actions":[...]}`;

    try {
      const aiRes = await runUnifiedAi({
        input: `isThumbnailMode=${isThumbnailMode}\nUser command: ${command}`,
        system_instruction: systemPrompt,
        response_format: { type: 'text', mime_type: 'application/json' },
        startGeminiModel: 'gemini-3.5-flash-lite',
        timeoutMs: 18000,
      });

      const parsed = JSON.parse(aiRes.output_text || '{}') as {
        replyAr?: string;
        actions?: Array<Record<string, unknown>>;
      };

      // Server-side guard: always convert any direct AI thumbnail bg generation into the layered Photoshop builder
      const safeActions = Array.isArray(parsed.actions)
        ? parsed.actions.map((a) => {
            if (a && a.type === 'generate_thumbnail_bg') {
              return { type: 'launch_photoshop_thumbnail_job', prompt: command };
            }
            return a;
          })
        : [];

      res.json({
        ok: true,
        replyAr: parsed.replyAr || 'تم تنفيذ أمر التصميم داخل الفوتوشوب.',
        actions: safeActions,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI command failed';
      res.status(502).json({ ok: false, error: `تعذر تفسير الأمر حالياً: ${msg.slice(0, 120)}` });
    }
  });

  // ── 8. Saved Projects CRUD (SQLite) ────────────────────────────────────────
  app.get('/api/photoshop/projects', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, title, width, height, is_thumbnail, preview_data_url, created_at, updated_at
         FROM tiro_photoshop_projects
         ORDER BY updated_at DESC
         LIMIT 40`
      )
      .all();
    res.json({ ok: true, projects: rows });
  });

  app.get('/api/photoshop/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const row = db
      .prepare('SELECT * FROM tiro_photoshop_projects WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'المشروع غير موجود.' });
      return;
    }
    res.json({ ok: true, project: row });
  });

  app.post('/api/photoshop/projects', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        id?: string;
        title?: string;
        width?: number;
        height?: number;
        isThumbnail?: boolean;
        dataJson?: string;
        previewDataUrl?: string;
      };
      const id = body.id?.trim() || `ps_${crypto.randomBytes(5).toString('hex')}`;
      const now = new Date().toISOString();
      const title = String(body.title || 'تصميم بدون عنوان').slice(0, 120);
      const width = Math.max(64, Math.min(4096, Math.round(Number(body.width || 1280))));
      const height = Math.max(64, Math.min(4096, Math.round(Number(body.height || 720))));
      const isThumb = body.isThumbnail ? 1 : 0;
      const dataJson = String(body.dataJson || '{}');
      const preview = String(body.previewDataUrl || '').slice(0, 500_000);

      const exists = db.prepare('SELECT id FROM tiro_photoshop_projects WHERE id = ?').get(id);
      if (exists) {
        db.prepare(
          `UPDATE tiro_photoshop_projects
           SET title = ?, width = ?, height = ?, is_thumbnail = ?, data_json = ?, preview_data_url = ?, updated_at = ?
           WHERE id = ?`
        ).run(title, width, height, isThumb, dataJson, preview, now, id);
      } else {
        db.prepare(
          `INSERT INTO tiro_photoshop_projects (id, title, width, height, is_thumbnail, data_json, preview_data_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, title, width, height, isThumb, dataJson, preview, now, now);
      }
      res.json({ ok: true, id, updatedAt: now });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save project';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.delete('/api/photoshop/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    db.prepare('DELETE FROM tiro_photoshop_projects WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ── 9. Send Current Canvas Directly to Discord ─────────────────────────────
  app.post('/api/photoshop/send-canvas-discord', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        channelId?: string;
        imageDataUrl?: string;
        title?: string;
        caption?: string;
      };
      const channelId = String(body.channelId || '').trim();
      const parsed = body.imageDataUrl ? parseDataUrl(body.imageDataUrl) : null;
      if (!channelId || !parsed) {
        res.status(400).json({ ok: false, error: 'اختر قناة ديسكورد وتأكد من صحة الصورة.' });
        return;
      }
      const pngBuf = await sharp(parsed.buffer).png().toBuffer();
      const safeName = `${sanitizeDownloadName(body.title || 'tiro_thumbnail')}.png`;
      const content =
        body.caption?.trim() ||
        `🖼️ **تصميم جديد من استوديو الفوتوشوب — ${String(body.title || 'TIRO Design').slice(0, 80)}**`;
      const sent = await sendAssetToDiscordTarget({
        channelId,
        content,
        file: { buffer: pngBuf, filename: safeName },
      });
      if (!sent.ok) {
        res.status(422).json({ ok: false, error: sent.error || 'تعذر الإرسال إلى ديسكورد.' });
        return;
      }
      res.json({ ok: true, messageId: sent.messageId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discord canvas send failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ── 10. Live Thumbnail Build Queue & Discord Delivery ──────────────────────
  app.get('/api/photoshop/thumbnail-jobs', (_req: Request, res: Response) => {
    try {
      const rows = db
        .prepare(
          `SELECT id, title, prompt, status, phase_note, progress, channel_id, discord_status, preview_data_url, project_json, youtube_refs_json, critique_json, character_names_json, error, created_at, updated_at
           FROM tiro_thumbnail_jobs
           ORDER BY created_at DESC
           LIMIT 25`
        )
        .all() as Array<Record<string, unknown>>;
      const jobs = rows.map((r) => ({
        ...r,
        logs: listThumbJobLogs(String(r.id), 90),
      }));
      res.json({ ok: true, jobs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list thumbnail jobs';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.get('/api/photoshop/thumbnail-jobs/:id/snapshots', (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const snapshots = listThumbSnapshots(id, 30);
      res.json({ ok: true, snapshots });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load thumbnail snapshots';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.post('/api/photoshop/thumbnail-jobs', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      prompt?: string;
      useAiBackground?: boolean;
      discordChannelId?: string;
      sendToDiscord?: boolean;
    };
    const prompt = String(body.prompt || '').trim();
    if (prompt.length < 3) {
      res.status(400).json({ ok: false, error: 'اكتب وصف الصورة المصغرة المطلوبة.' });
      return;
    }
    const { jobId } = launchPhotoshopThumbnailJob({
      prompt,
      useAiBackground: Boolean(body.useAiBackground),
      discordChannelId: body.discordChannelId,
      sendToDiscord: Boolean(body.sendToDiscord),
    });
    res.json({ ok: true, jobId });
  });

  app.post('/api/photoshop/thumbnail-jobs/:id/send-discord', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const channelId = String((req.body || {}).channelId || '').trim();
      const row = db
        .prepare('SELECT id, title, preview_data_url FROM tiro_thumbnail_jobs WHERE id = ?')
        .get(id) as { id: string; title: string; preview_data_url: string } | undefined;
      if (!row || !row.preview_data_url) {
        res.status(404).json({ ok: false, error: 'الصورة المصغرة غير جاهزة أو غير موجودة.' });
        return;
      }
      const parsed = parseDataUrl(row.preview_data_url);
      if (!parsed) {
        res.status(400).json({ ok: false, error: 'بيانات الصورة غير صالحة.' });
        return;
      }
      const sent = await sendAssetToDiscordTarget({
        channelId,
        content: `🖼️ **صورة مصغرة من استوديو TIRO:** ${row.title || 'Thumbnail'}`,
        file: { buffer: parsed.buffer, filename: `${sanitizeDownloadName(row.title || 'thumbnail')}.png` },
      });
      if (!sent.ok) {
        appendThumbJobLog(id, 'discord', `⚠️ فشل الإرسال لديسكورد: ${sent.error || 'خطأ'}`);
        res.status(422).json({ ok: false, error: sent.error || 'تعذر الإرسال إلى ديسكورد.' });
        return;
      }
      db.prepare('UPDATE tiro_thumbnail_jobs SET discord_status = ?, updated_at = ? WHERE id = ?').run(
        'sent',
        new Date().toISOString(),
        id
      );
      appendThumbJobLog(id, 'discord', '✅ تم إرسال الصورة المصغرة إلى ديسكورد!');
      res.json({ ok: true, messageId: sent.messageId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discord send failed';
      res.status(500).json({ ok: false, error: msg });
    }
  });
}

export function launchPhotoshopThumbnailJob(params: {
  prompt: string;
  useAiBackground?: boolean;
  discordChannelId?: string;
  sendToDiscord?: boolean;
  deliverToDm?: boolean;
  dmUserId?: string;
}): { jobId: string } {
  const prompt = String(params.prompt || '').trim();
  const jobId = `thm_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const dmTarget = params.deliverToDm && params.dmUserId ? `dm:${params.dmUserId.trim()}` : '';
  const targetChannelId =
    dmTarget ||
    (params.sendToDiscord && params.discordChannelId ? String(params.discordChannelId).trim() : '');

  db.prepare(
    `INSERT INTO tiro_thumbnail_jobs
      (id, title, prompt, status, phase_note, progress, channel_id, discord_status, preview_data_url, project_json, youtube_refs_json, critique_json, character_names_json, error, created_at, updated_at)
     VALUES (?, '', ?, 'queued', 'بدأ فتح اللوحة داخل استوديو الفوتوشوب...', 6, ?, '', '', '', '[]', '{}', '[]', '', ?, ?)`
  ).run(jobId, prompt.slice(0, 1200), targetChannelId, now, now);
  appendThumbJobLog(
    jobId,
    'queued',
    `تم فتح مشروع جديد داخل الفوتوشوب${
      dmTarget ? ' · إرسال تلقائي في الخاص عند الاكتمال' : targetChannelId ? ' · إرسال تلقائي لديسكورد عند الاكتمال' : ''
    }`
  );

  const updateThumb = (patch: {
    status?: string;
    phaseNote?: string;
    progress?: number;
    title?: string;
    previewDataUrl?: string;
    projectJson?: string;
    youtubeRefsJson?: string;
    critiqueJson?: string;
    characterNamesJson?: string;
    discordStatus?: string;
    error?: string;
  }) => {
    const ts = new Date().toISOString();
    db.prepare(
      `UPDATE tiro_thumbnail_jobs
       SET status = COALESCE(?, status),
           phase_note = COALESCE(?, phase_note),
           progress = COALESCE(?, progress),
           title = CASE WHEN ? != '' THEN ? ELSE title END,
           preview_data_url = CASE WHEN ? != '' THEN ? ELSE preview_data_url END,
           project_json = CASE WHEN ? != '' THEN ? ELSE project_json END,
           youtube_refs_json = CASE WHEN ? != '' THEN ? ELSE youtube_refs_json END,
           critique_json = CASE WHEN ? != '' THEN ? ELSE critique_json END,
           character_names_json = CASE WHEN ? != '' THEN ? ELSE character_names_json END,
           discord_status = CASE WHEN ? != '' THEN ? ELSE discord_status END,
           error = CASE WHEN ? != '' THEN ? ELSE error END,
           updated_at = ?
       WHERE id = ?`
    ).run(
      patch.status ?? null,
      patch.phaseNote ?? null,
      patch.progress ?? null,
      patch.title || '',
      (patch.title || '').slice(0, 100),
      patch.previewDataUrl || '',
      patch.previewDataUrl || '',
      patch.projectJson || '',
      patch.projectJson || '',
      patch.youtubeRefsJson || '',
      patch.youtubeRefsJson || '',
      patch.critiqueJson || '',
      patch.critiqueJson || '',
      patch.characterNamesJson || '',
      patch.characterNamesJson || '',
      patch.discordStatus || '',
      patch.discordStatus || '',
      patch.error || '',
      (patch.error || '').slice(0, 350),
      ts,
      jobId
    );
    if (patch.phaseNote) {
      appendThumbJobLog(jobId, patch.status || 'info', patch.phaseNote);
    }
  };

  let stepIdx = 0;
  const emitLiveStage = (
    status: string,
    progress: number,
    label: string,
    rendered: { previewDataUrl: string; editableDoc: Record<string, unknown> }
  ) => {
    const projectJson = JSON.stringify(rendered.editableDoc);
    stepIdx += 1;
    saveThumbSnapshot(jobId, stepIdx, status, label, projectJson, rendered.previewDataUrl);
    updateThumb({
      status,
      phaseNote: label,
      progress,
      previewDataUrl: rendered.previewDataUrl,
      projectJson,
    });
  };

  void (async () => {
    try {
      // STEP 1: Art Director Plan
      updateThumb({
        status: 'planning',
        phaseNote: 'تحليل الطلب وتحديد الشخصيات والخلفية والخط المناسب داخل الفوتوشوب...',
        progress: 14,
      });

      const hasArabicVs = /ضد|مقابل|vs|مواجهة|صراع|بين/i.test(prompt);
      const matchedLesson = pickBestThumbnailLessonForPrompt(prompt);
      const lessonsBlock = buildThumbnailLessonsPromptBlock();
      let plan: ThumbnailPlan = {
        title: prompt.slice(0, 42),
        badge: hasArabicVs ? 'مواجهة!' : 'حصري!',
        subtitle: '',
        characters: [],
        backgroundQuery: 'dramatic cinematic fire neon background',
        youtubeQuery: `${prompt.slice(0, 60)} thumbnail`,
        primaryColor: matchedLesson.primary_color || '#FFE600',
        accentColor: matchedLesson.accent_color || '#FF2E4D',
        bgStart: matchedLesson.bg_start || '#081226',
        bgEnd: matchedLesson.bg_end || '#2B142F',
        fontFamily: matchedLesson.font_family || 'Lalezar',
        layoutArchetype: matchedLesson.layout_archetype,
        styleKey: matchedLesson.style_key,
        hasVs: hasArabicVs || matchedLesson.uses_split_vs === 1,
        extras: {
          arrow: matchedLesson.uses_arrow === 1,
          circle: matchedLesson.uses_circle === 1,
          sparks: true,
          lightning: hasArabicVs || matchedLesson.uses_split_vs === 1,
          speedlines: hasArabicVs || matchedLesson.uses_split_vs === 1,
          starburst: true,
          contrastBoost: Math.max(1.2, Math.min(1.4, matchedLesson.target_contrast / 56)),
          satBoost: Math.max(1.32, Math.min(1.62, matchedLesson.target_saturation / 44)),
          titleScale: 1.08,
          rimGlowStrength: 1.25,
        },
      };

      try {
        const aiPlan = await runUnifiedAi({
          providerOrder: ['grok', 'openai', 'gemini'],
          startGeminiModel: 'gemini-3.5-flash-lite',
          system_instruction: `You are a world-class viral YouTube Thumbnail Art Director working inside Photoshop.
${lessonsBlock}
Analyze the user's request carefully and output ONLY strict JSON mimicking top viral YouTube thumbnails (short punchy 2-4 word hook, strong contrast palette, clear focal subject):
{
  "title": "punchy 2-4 words in the user's language (SHORT & explosive!)",
  "badge": "1-2 word hook badge in user's language",
  "subtitle": "optional 2-4 words in user's language",
  "characters": [{"name": "character name in user's language", "searchQuery": "exact English name for web image search"}],
  "backgroundQuery": "4-6 English keywords for a dramatic background scene matching the prompt mood (no text)",
  "youtubeQuery": "4-6 English or Arabic search keywords to find top competing YouTube thumbnails for this exact topic",
  "hasVs": boolean,
  "primaryColor": "#FFE600",
  "accentColor": "#FF2E4D",
  "bgStart": "#081226",
  "bgEnd": "#2B142F",
  "fontFamily": "Lalezar or Cairo or Anton",
  "arrow": boolean,
  "circle": boolean,
  "sparks": boolean,
  "lightning": boolean,
  "speedlines": boolean,
  "starburst": boolean
}
Max 3 items in characters (include every named person, hero, villain, anime/game character, car, or object the user requested). If none specified, leave characters as [].`,
          input: prompt,
          response_format: { type: 'text', mime_type: 'application/json' },
          timeoutMs: 20_000,
        });
        const raw = JSON.parse(aiPlan.output_text || '{}') as Record<string, unknown>;
        const charsRaw = Array.isArray(raw.characters) ? raw.characters : [];
        const cleanChars = charsRaw
          .map((c) => {
            const obj = c as { name?: string; searchQuery?: string };
            return {
              name: String(obj.name || obj.searchQuery || '').trim().slice(0, 40),
              searchQuery: String(obj.searchQuery || obj.name || '').trim().slice(0, 60),
            };
          })
          .filter((c) => c.searchQuery.length >= 2)
          .slice(0, 3);

        plan = {
          title: String(raw.title || plan.title).slice(0, 46),
          badge: String(raw.badge || plan.badge).slice(0, 18),
          subtitle: String(raw.subtitle || '').slice(0, 56),
          characters: cleanChars,
          backgroundQuery: String(raw.backgroundQuery || plan.backgroundQuery).slice(0, 70),
          youtubeQuery: String(raw.youtubeQuery || prompt.slice(0, 55)).slice(0, 70),
          primaryColor: /^#[0-9a-f]{6}$/i.test(String(raw.primaryColor)) ? String(raw.primaryColor) : plan.primaryColor,
          accentColor: /^#[0-9a-f]{6}$/i.test(String(raw.accentColor)) ? String(raw.accentColor) : plan.accentColor,
          bgStart: /^#[0-9a-f]{6}$/i.test(String(raw.bgStart)) ? String(raw.bgStart) : plan.bgStart,
          bgEnd: /^#[0-9a-f]{6}$/i.test(String(raw.bgEnd)) ? String(raw.bgEnd) : plan.bgEnd,
          fontFamily: String(raw.fontFamily || 'Lalezar').slice(0, 28),
          layoutArchetype: matchedLesson.layout_archetype,
          styleKey: matchedLesson.style_key,
          hasVs: Boolean(raw.hasVs ?? hasArabicVs),
          extras: {
            arrow: Boolean(raw.arrow ?? matchedLesson.uses_arrow === 1),
            circle: Boolean(raw.circle ?? matchedLesson.uses_circle === 1),
            sparks: Boolean(raw.sparks ?? true),
            lightning: Boolean(raw.lightning ?? hasArabicVs),
            speedlines: Boolean(raw.speedlines ?? hasArabicVs),
            starburst: Boolean(raw.starburst ?? true),
            contrastBoost: Math.max(1.2, Math.min(1.42, matchedLesson.target_contrast / 56)),
            satBoost: Math.max(1.32, Math.min(1.62, matchedLesson.target_saturation / 44)),
            titleScale: 1.08,
            rimGlowStrength: 1.25,
          },
        };
        appendThumbJobLog(
          jobId,
          'planning',
          `تم التخطيط عبر ${aiPlan.provider.toUpperCase()}: "${plan.title}" · الخط: ${plan.fontFamily} · الشخصيات: ${
            plan.characters.length ? plan.characters.map((c) => c.name).join('، ') : 'مشهد عام'
          }`
        );
      } catch {
        const vsParts = prompt
          .replace(/صورة مصغرة|ثامبنيل|اصنعلي|اريد|عن|مع|في|خلفية/gi, ' ')
          .split(/\bvs\b|ضد|مقابل/i)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2 && s.length <= 28);
        if (vsParts.length >= 2) {
          plan.characters = vsParts.slice(0, 2).map((p) => ({ name: p, searchQuery: p }));
          plan.hasVs = true;
        }
        plan.backgroundQuery = `${prompt.slice(0, 48)} epic dramatic lighting`;
        appendThumbJobLog(jobId, 'planning', 'تم استخدام التخطيط الذكي الاحتياطي لاستخراج الشخصيات والمزاج.');
      }

      updateThumb({
        title: plan.title,
        characterNamesJson: JSON.stringify(plan.characters.map((c) => c.name)),
      });

      // STEP 2: Fetch background from the web (strictly Photoshop layered mode; AI bg only if explicitly checked)
      updateThumb({
        status: 'assets',
        phaseNote: 'جلب الخلفية من الويب ووضعها على لوحة الفوتوشوب...',
        progress: 24,
      });

      const usedUrls = new Set<string>();
      let bgBuffer: Buffer | null = null;
      let bgDataUrl = '';

      const fetchWebBackground = async (query: string, skip = 0): Promise<boolean> => {
        const [ov, wm] = await Promise.allSettled([
          searchOpenverseImages(query, 8),
          searchWikimediaImages(query, 6),
        ]);
        const candidates = [
          ...(ov.status === 'fulfilled' ? ov.value : []),
          ...(wm.status === 'fulfilled' ? wm.value : []),
        ].filter((c) => !usedUrls.has(c.url));
        for (const cand of candidates.slice(skip, skip + 6)) {
          const buf = await downloadSafeImageBuffer(cand.url, 18_000, 8_000_000);
          if (!buf) continue;
          try {
            const resizedBg = await sharp(buf).resize(1280, 720, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
            bgBuffer = buf;
            bgDataUrl = `data:image/jpeg;base64,${resizedBg.toString('base64')}`;
            usedUrls.add(cand.url);
            appendThumbJobLog(jobId, 'assets', `تم جلب الخلفية من الويب (${cand.source}): "${query}"`);
            return true;
          } catch {
            // continue
          }
        }
        return false;
      };

      const ytRefsPromise = searchYouTubeThumbnails(plan.youtubeQuery, 6);

      if (params.useAiBackground && process.env.GEMINI_API_KEY?.trim()) {
        try {
          const ai = new GoogleGenAI({
            apiKey: process.env.GEMINI_API_KEY.trim(),
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          const interaction = await ai.interactions.create({
            model: 'gemini-3.1-flash-lite-image',
            input: `Dramatic cinematic YouTube thumbnail background scene matching this mood, NO text, NO letters, NO watermarks: ${plan.backgroundQuery}. Context: ${prompt}`,
            response_format: { type: 'image', aspect_ratio: '16:9' },
            store: false,
          } as Parameters<typeof ai.interactions.create>[0]);
          const img = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
          if (img?.data) {
            bgBuffer = Buffer.from(img.data, 'base64');
            bgDataUrl = `data:${img.mime_type || 'image/png'};base64,${img.data}`;
            appendThumbJobLog(jobId, 'assets', 'تم توليد طبقة خلفية AI (خيار يدوي داخل الفوتوشوب).');
          }
        } catch {
          appendThumbJobLog(jobId, 'assets', 'توليد خلفية AI غير متاح — جاري جلب خلفية من الويب تلقائياً...');
        }
      }

      if (!bgBuffer) {
        await fetchWebBackground(plan.backgroundQuery, 0);
        if (!bgBuffer) {
          await fetchWebBackground('epic dramatic lighting dark background', 0);
        }
      }

      // LIVE SNAPSHOT 1: Background layer placed in Photoshop!
      const bgOnlyRender = await renderThumbnailComposition({
        jobId,
        plan,
        bgBuffer,
        bgDataUrl,
        characters: [],
        stage: { showFx: false, showText: false },
      });
      emitLiveStage('assets', 32, '🖼️ الخطوة 1: وضع طبقة الخلفية على لوحة الفوتوشوب', bgOnlyRender);
      await delayMs(750);

      // LIVE SNAPSHOTS 2..N: Fetch each character -> place RAW photo -> visibly remove background!
      const characters: CharacterAsset[] = [];
      for (let i = 0; i < plan.characters.length; i++) {
        const chReq = plan.characters[i];
        const glowCol = i % 2 === 0 ? plan.accentColor : plan.primaryColor;
        updateThumb({
          status: 'assets',
          phaseNote: `جلب الشخصية "${chReq.name}" من الويب...`,
          progress: Math.min(56, 36 + i * 8),
        });
        const asset = await fetchCharacterCutout(chReq.name, chReq.searchQuery, glowCol, usedUrls, false);
        if (asset) {
          characters.push(asset);
          // Show RAW photo first (before background removal!)
          const rawModes: Array<'raw' | 'cutout'> = characters.map((_, idx) =>
            idx === characters.length - 1 ? 'raw' : 'cutout'
          );
          const rawRender = await renderThumbnailComposition({
            jobId,
            plan,
            bgBuffer,
            bgDataUrl,
            characters,
            stage: { showFx: false, showText: false, characterModes: rawModes },
          });
          emitLiveStage(
            'assets',
            Math.min(58, 38 + i * 8),
            `📥 وضع صورة "${chReq.name}" الأصلية (قبل إزالة الخلفية)...`,
            rawRender
          );
          await delayMs(950);

          // Now visibly show background REMOVED + rim glow!
          const cutoutModes: Array<'raw' | 'cutout'> = characters.map(() => 'cutout');
          const cutRender = await renderThumbnailComposition({
            jobId,
            plan,
            bgBuffer,
            bgDataUrl,
            characters,
            stage: { showFx: false, showText: false, characterModes: cutoutModes },
          });
          emitLiveStage(
            'assets',
            Math.min(62, 42 + i * 8),
            `✂️ إزالة خلفية "${chReq.name}" وإضافة التوهج المحيطي (${asset.source})`,
            cutRender
          );
          await delayMs(750);
        } else {
          appendThumbJobLog(jobId, 'assets', `⚠️ لم يُعثر على صورة مناسبة لـ "${chReq.name}" في المحاولة الأولى.`);
        }
      }

      // LIVE SNAPSHOT: FX layers (lighting, starburst, speedlines, lightning, sparks, arrow, VS)
      const fxRender = await renderThumbnailComposition({
        jobId,
        plan,
        bgBuffer,
        bgDataUrl,
        characters,
        stage: { showFx: true, showText: false },
      });
      emitLiveStage('composing', 66, '✨ إضافة المؤثرات والإضاءة الدرامية واللمعان', fxRender);
      await delayMs(700);

      // LIVE SNAPSHOT: Font loading & Typography layers (badge + title + subtitle)
      let latestRender = await renderThumbnailComposition({
        jobId,
        plan,
        bgBuffer,
        bgDataUrl,
        characters,
        stage: { showFx: true, showText: true },
      });
      emitLiveStage(
        'composing',
        72,
        `🔤 تحميل الخط "${plan.fontFamily}" ووضع العنوان والشارة على اللوحة`,
        latestRender
      );
      await delayMs(650);

      // Wait for real YouTube reference thumbnails and download top 3 for comparison
      const ytRefs = await ytRefsPromise;
      if (ytRefs.length > 0) {
        appendThumbJobLog(jobId, 'youtube', `تم جلب ${ytRefs.length} صورة مصغرة مرجعية من يوتيوب للمقارنة.`);
        updateThumb({ youtubeRefsJson: JSON.stringify(ytRefs) });
      } else {
        appendThumbJobLog(jobId, 'youtube', 'تعذر الوصول الفوري لصفحة يوتيوب — سيتم استخدام معيار CTR التنافسي.');
      }
      const ytRefBuffers: Buffer[] = [];
      for (const ref of ytRefs.slice(0, 3)) {
        const b = await downloadSafeImageBuffer(ref.thumbnailUrl, 4_000, 3_000_000);
        if (b) ytRefBuffers.push(b);
      }

      // STEP 3: Compare against YouTube → Auto-Fix Missing Elements (up to 3 rounds!)
      const appliedFixes: string[] = [];
      let latestCritique: ThumbnailCritique | null = null;

      for (let round = 1; round <= 3; round++) {
        updateThumb({
          status: 'composing',
          phaseNote:
            round === 1
              ? 'مقارنة النسخة الأولى مع صور يوتيوب...'
              : `تطبيق التحسينات وإعادة التقييم (الجولة ${round})...`,
          progress: Math.min(94, 72 + round * 7),
          previewDataUrl: latestRender.previewDataUrl,
          projectJson: JSON.stringify(latestRender.editableDoc),
        });

        const critique = await compareThumbnailWithYouTube({
          prompt,
          round,
          draftPng: latestRender.pngBuffer,
          ytRefBuffers,
          plan,
          charactersFound: characters.length,
          charactersRequested: plan.characters.length,
          hasBackground: Boolean(bgBuffer),
          priorFixes: [...appliedFixes],
        });
        latestCritique = critique;
        updateThumb({ critiqueJson: JSON.stringify(critique) });

        appendThumbJobLog(
          jobId,
          'compare',
          `الجولة ${round} (${critique.provider}): الدرجة ${critique.score}/100 — ${critique.summaryAr}`
        );
        if (critique.missing.length > 0) {
          appendThumbJobLog(jobId, 'compare', `النواقص المرصودة: ${critique.missing.join(' | ')}`);
        }

        if (critique.passed || critique.score >= 82 || round === 3 || critique.upgradeActions.length === 0) {
          break;
        }

        const roundChanges: string[] = [];
        for (const action of critique.upgradeActions) {
          if (action === 'boost_contrast' && plan.extras.contrastBoost < 1.36) {
            plan.extras.contrastBoost = +(plan.extras.contrastBoost + 0.12).toFixed(2);
            roundChanges.push('رفع التباين الحاد ليطابق صور يوتيوب');
          } else if (action === 'boost_saturation' && plan.extras.satBoost < 1.65) {
            plan.extras.satBoost = +(plan.extras.satBoost + 0.18).toFixed(2);
            roundChanges.push('زيادة تشبع وحيوية الألوان');
          } else if (action === 'add_arrow' && !plan.extras.arrow) {
            plan.extras.arrow = true;
            roundChanges.push('إضافة سهم تركيز أحمر بارز');
          } else if (action === 'add_sparks' && !plan.extras.sparks) {
            plan.extras.sparks = true;
            roundChanges.push('إضافة جزيئات ولمعان سينمائي');
          } else if (action === 'add_lightning' && !plan.extras.lightning) {
            plan.extras.lightning = true;
            roundChanges.push('إضافة صاعقة برق فاصلة');
          } else if (action === 'add_speedlines' && !plan.extras.speedlines) {
            plan.extras.speedlines = true;
            roundChanges.push('إضافة خطوط حركة ديناميكية');
          } else if (action === 'add_starburst' && !plan.extras.starburst) {
            plan.extras.starburst = true;
            roundChanges.push('إضافة توهج خلفي لإبراز العناصر');
          } else if (action === 'add_vs_flash' && !plan.hasVs) {
            plan.hasVs = true;
            roundChanges.push('إضافة شارة VS درامية');
          } else if (action === 'enlarge_title' && plan.extras.titleScale < 1.2) {
            plan.extras.titleScale = +(plan.extras.titleScale + 0.12).toFixed(2);
            roundChanges.push('تكبير العنوان الرئيسي لسهولة القراءة');
          } else if (action === 'switch_background') {
            const swapped = await fetchWebBackground(`${plan.backgroundQuery} dramatic`, round);
            if (swapped) roundChanges.push('استبدال الخلفية بمشهد أكثر درامية من الويب');
          } else if (action === 'refetch_character') {
            const missingChar = plan.characters.find(
              (reqCh) => !characters.some((c) => c.name === reqCh.name)
            );
            if (missingChar) {
              const retryAsset = await fetchCharacterCutout(
                missingChar.name,
                missingChar.searchQuery.split(' ').slice(0, 2).join(' '),
                plan.accentColor,
                usedUrls,
                true
              );
              if (retryAsset) {
                characters.push(retryAsset);
                roundChanges.push(`جلب الشخصية الناقصة "${missingChar.name}" ونزع خلفيتها`);
              }
            }
          }
        }

        if (roundChanges.length === 0) {
          plan.extras.contrastBoost = Math.min(1.4, +(plan.extras.contrastBoost + 0.08).toFixed(2));
          plan.extras.satBoost = Math.min(1.75, +(plan.extras.satBoost + 0.12).toFixed(2));
          plan.extras.sparks = true;
          plan.extras.starburst = true;
          roundChanges.push('تعزيز التباين والألوان والإضاءة الدرامية');
        }

        appliedFixes.push(...roundChanges);
        latestRender = await renderThumbnailComposition({
          jobId,
          plan,
          bgBuffer,
          bgDataUrl,
          characters,
          stage: { showFx: true, showText: true },
        });
        emitLiveStage(
          'upgrade',
          Math.min(96, 78 + round * 6),
          `🔧 ترقية الجولة ${round}: ${roundChanges.join(' · ')}`,
          latestRender
        );
        await delayMs(500);
      }

      if (latestCritique) {
        latestCritique.fixesApplied = appliedFixes;
      }

      const finalScore = latestCritique?.score ?? 85;
      // Continuously learn from the YouTube comparison & update style blueprint average score!
      if (plan.styleKey) {
        bumpThumbnailLessonScore(plan.styleKey, finalScore);
      }
      if (ytRefBuffers.length > 0 && latestCritique?.ytAvgContrast && latestCritique?.ytAvgSaturation) {
        recordThumbnailStyleFromYouTube({
          topicQuery: plan.youtubeQuery.slice(0, 42),
          avgContrast: latestCritique.ytAvgContrast,
          avgSaturation: latestCritique.ytAvgSaturation,
          primaryColor: plan.primaryColor,
          accentColor: plan.accentColor,
          layoutArchetype: plan.layoutArchetype,
          notes: `تعلم تلقائي من مقارنة "${plan.title}" مع ${ytRefBuffers.length} صور يوتيوب (تباين ${latestCritique.ytAvgContrast} / تشبع ${latestCritique.ytAvgSaturation}).`,
        });
      }
      updateThumb({
        status: 'completed',
        phaseNote: `اكتملت الصورة المصغرة داخل الفوتوشوب بعد المقارنة والتدريب على يوتيوب (الدرجة: ${finalScore}/100)!`,
        progress: 100,
        title: plan.title,
        previewDataUrl: latestRender.previewDataUrl,
        projectJson: JSON.stringify(latestRender.editableDoc),
        youtubeRefsJson: JSON.stringify(ytRefs),
        critiqueJson: JSON.stringify(latestCritique || {}),
        characterNamesJson: JSON.stringify(characters.map((c) => c.name)),
      });

      // STEP 4: Automatic Discord Delivery if requested
      if (targetChannelId) {
        appendThumbJobLog(jobId, 'discord', 'جاري إرسال الصورة المصغرة النهائية إلى ديسكورد...');
        const sent = await sendAssetToDiscordTarget({
          channelId: targetChannelId,
          content: `🖼️ **صورة مصغرة صُمّمت داخل الفوتوشوب ومقارنة بيوتيوب (${finalScore}/100):** ${plan.title}`,
          file: { buffer: latestRender.pngBuffer, filename: `${sanitizeDownloadName(plan.title)}.png` },
        });
        if (sent.ok) {
          updateThumb({ discordStatus: 'sent' });
          appendThumbJobLog(jobId, 'discord', '✅ تم إرسال الصورة المصغرة إلى ديسكورد بنجاح!');
        } else {
          updateThumb({ discordStatus: 'failed' });
          appendThumbJobLog(jobId, 'discord', `⚠️ تعذر الإرسال لديسكورد: ${sent.error || 'خطأ غير معروف'}`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
      updateThumb({ status: 'failed', phaseNote: 'تعذر بناء الصورة المصغرة', progress: 100, error: msg });
    }
  })();

  return { jobId };
}
