import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import sharp from 'sharp';
import { db } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { buildZipBuffer } from './discordForge.ts';
import { sendAssetToDiscordTarget } from './discordDelivery.ts';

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
`);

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
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error: 'مفتاح GEMINI_API_KEY غير مفعّل لتوليد الصور المصغرة حالياً. يمكنك استخدام بحث صور الويب مع قوالب الثامبنيل الجاهزة!',
      });
      return;
    }

    const allowedRatios = new Set(['16:9', '9:16', '1:1', '4:3', '3:2']);
    const aspectRatio = allowedRatios.has(String(body.aspectRatio)) ? String(body.aspectRatio) : '16:9';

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
      if (!img?.data) {
        res.status(502).json({
          ok: false,
          error: 'لم يتم إرجاع صورة من النموذج. جرب استخدام بحث صور الويب مع قوالب الثامبنيل.',
        });
        return;
      }
      const mimeType = img.mime_type || 'image/png';
      res.json({ ok: true, dataUrl: `data:${mimeType};base64,${img.data}` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Thumbnail generation failed';
      res.status(502).json({
        ok: false,
        error: `تعذر توليد الصورة المصغرة (${msg.slice(0, 140)}). يمكنك استخدام بحث صور الويب وقوالب الثامبنيل الجاهزة فوراً.`,
      });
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

    const systemPrompt = `You are TIRO Photoshop Studio Director.
Translate the user's Arabic or English design instruction into a strict JSON object with "replyAr" (short Arabic summary) and "actions" array.
CRITICAL POLICY:
- NEVER propose generating an image via AI unless the user is explicitly creating a thumbnail (isThumbnailMode=${isThumbnailMode} or command explicitly says ثامبنيل / صورة مصغرة / thumbnail).
- For all normal photos/objects/backgrounds, use "search_web_image" instead!
Allowed action types:
1. {"type":"resize","width":1280,"height":720}
2. {"type":"set_background","color":"#0c0f18","gradientEnd":"#1e1b4b","gradientAngle":135}
3. {"type":"load_font","family":"Lalezar"} (any Google Font name)
4. {"type":"search_web_image","query":"english keywords for best web photos","autoRemoveBg":false}
5. {"type":"generate_thumbnail_bg","prompt":"detailed english scene prompt without text"} (ONLY allowed for thumbnails!)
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

      // Server-side guard: strip any generate_thumbnail_bg if not thumbnail mode or explicit thumbnail request
      const explicitThumb = isThumbnailMode || /(ثامبنيل|ثمنيل|صورة\s*مصغرة|مصغرة|thumbnail)/i.test(command);
      const safeActions = Array.isArray(parsed.actions)
        ? parsed.actions.filter((a) => {
            if (a && a.type === 'generate_thumbnail_bg' && !explicitThumb) return false;
            return true;
          })
        : [];

      res.json({
        ok: true,
        replyAr: parsed.replyAr || 'تم تنفيذ أمر التصميم على اللوحة.',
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
          `SELECT id, title, prompt, status, phase_note, progress, channel_id, discord_status, preview_data_url, project_json, error, created_at, updated_at
           FROM tiro_thumbnail_jobs
           ORDER BY created_at DESC
           LIMIT 25`
        )
        .all() as Array<Record<string, unknown>>;
      const jobs = rows.map((r) => ({
        ...r,
        logs: listThumbJobLogs(String(r.id), 60),
      }));
      res.json({ ok: true, jobs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list thumbnail jobs';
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

    const jobId = `thm_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    const targetChannelId =
      body.sendToDiscord && body.discordChannelId ? String(body.discordChannelId).trim() : '';

    db.prepare(
      `INSERT INTO tiro_thumbnail_jobs
        (id, title, prompt, status, phase_note, progress, channel_id, discord_status, preview_data_url, project_json, error, created_at, updated_at)
       VALUES (?, '', ?, 'queued', 'تمت جدولة بناء الصورة المصغرة...', 10, ?, '', '', '', '', ?, ?)`
    ).run(jobId, prompt.slice(0, 1200), targetChannelId, now, now);
    appendThumbJobLog(
      jobId,
      'queued',
      `تم استلام طلب الصورة المصغرة${targetChannelId ? ' · إرسال تلقائي لديسكورد عند الاكتمال' : ''}`
    );

    const updateThumb = (patch: {
      status?: string;
      phaseNote?: string;
      progress?: number;
      title?: string;
      previewDataUrl?: string;
      projectJson?: string;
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

    void (async () => {
      try {
        // STEP 1: Plan thumbnail concept (Grok -> ChatGPT -> Gemini, with clean fallback)
        updateThumb({ status: 'planning', phaseNote: 'تخطيط العنوان والألوان وتكوين الصورة المصغرة...', progress: 25 });
        let plan = {
          title: prompt.slice(0, 42),
          badge: 'جديد!',
          subtitle: '',
          searchQuery: 'neon city night gaming',
          primaryColor: '#fde047',
          accentColor: '#ec4899',
          bgStart: '#0d0924',
          bgEnd: '#831843',
          fontFamily: 'Lalezar',
        };
        try {
          const aiPlan = await runUnifiedAi({
            providerOrder: ['grok', 'openai', 'gemini'],
            startGeminiModel: 'gemini-3.5-flash-lite',
            system_instruction: `You are a YouTube Thumbnail Art Director. Given a user request, output strict JSON:
{"title":"punchy 2-5 words matching user language","badge":"short 1-2 word badge","subtitle":"short 3-6 words","searchQuery":"3-5 english keywords for dramatic web photo","primaryColor":"#fde047","accentColor":"#f97316","bgStart":"#0c0f1e","bgEnd":"#9d174d","fontFamily":"Lalezar or Cairo or Anton"}`,
            input: prompt,
            response_format: { type: 'text', mime_type: 'application/json' },
            timeoutMs: 18_000,
          });
          const pJson = JSON.parse(aiPlan.output_text || '{}') as Partial<typeof plan>;
          plan = {
            title: String(pJson.title || plan.title).slice(0, 48),
            badge: String(pJson.badge || plan.badge).slice(0, 18),
            subtitle: String(pJson.subtitle || '').slice(0, 60),
            searchQuery: String(pJson.searchQuery || plan.searchQuery).slice(0, 60),
            primaryColor: /^#[0-9a-f]{6}$/i.test(String(pJson.primaryColor)) ? String(pJson.primaryColor) : plan.primaryColor,
            accentColor: /^#[0-9a-f]{6}$/i.test(String(pJson.accentColor)) ? String(pJson.accentColor) : plan.accentColor,
            bgStart: /^#[0-9a-f]{6}$/i.test(String(pJson.bgStart)) ? String(pJson.bgStart) : plan.bgStart,
            bgEnd: /^#[0-9a-f]{6}$/i.test(String(pJson.bgEnd)) ? String(pJson.bgEnd) : plan.bgEnd,
            fontFamily: String(pJson.fontFamily || 'Cairo').slice(0, 32),
          };
          appendThumbJobLog(jobId, 'planning', `تم التخطيط عبر ${aiPlan.provider.toUpperCase()} (${aiPlan.modelUsed}): "${plan.title}"`);
        } catch {
          appendThumbJobLog(jobId, 'planning', 'تم استخدام التخطيط الذكي الاحتياطي لبناء الصورة المصغرة.');
        }

        // STEP 2: Fetch background image (AI thumbnail-only if opted-in & available, otherwise real web search)
        updateThumb({
          status: 'assets',
          title: plan.title,
          phaseNote: body.useAiBackground
            ? 'محاولة توليد خلفية ثامبنيل بالذكاء الاصطناعي...'
            : `البحث عن خلفية عالية الدقة من الويب: "${plan.searchQuery}"`,
          progress: 52,
        });

        let bgBuffer: Buffer | null = null;
        let bgDataUrl = '';
        if (body.useAiBackground && process.env.GEMINI_API_KEY) {
          try {
            const ai = new GoogleGenAI({
              apiKey: process.env.GEMINI_API_KEY.trim(),
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
            });
            const interaction = await ai.interactions.create({
              model: 'gemini-3.1-flash-lite-image',
              input: `High-CTR dramatic YouTube thumbnail background scene, no text or watermarks, cinematic lighting: ${prompt}`,
              response_format: { type: 'image', aspect_ratio: '16:9' },
              store: false,
            } as Parameters<typeof ai.interactions.create>[0]);
            const img = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
            if (img?.data) {
              bgBuffer = Buffer.from(img.data, 'base64');
              bgDataUrl = `data:${img.mime_type || 'image/png'};base64,${img.data}`;
              appendThumbJobLog(jobId, 'assets', 'تم توليد خلفية الثامبنيل بالذكاء الاصطناعي بنجاح.');
            }
          } catch {
            appendThumbJobLog(jobId, 'assets', 'توليد AI غير متاح بالمفتاح الحالي — جاري الجلب من صور الويب تلقائياً...');
          }
        }

        if (!bgBuffer) {
          const [ov, wm] = await Promise.allSettled([
            searchOpenverseImages(plan.searchQuery, 6),
            searchWikimediaImages(plan.searchQuery, 6),
          ]);
          const candidates = [
            ...(ov.status === 'fulfilled' ? ov.value : []),
            ...(wm.status === 'fulfilled' ? wm.value : []),
          ];
          for (const cand of candidates.slice(0, 5)) {
            try {
              const safeUrl = await validateExternalHttpUrl(cand.url);
              if (!safeUrl) continue;
              const imgRes = await fetch(safeUrl.toString(), {
                headers: { 'User-Agent': 'TIRO-Photoshop-Studio/1.0' },
                signal: AbortSignal.timeout(7000),
              });
              if (!imgRes.ok) continue;
              const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
              if (!ct.startsWith('image/')) continue;
              const arr = await imgRes.arrayBuffer();
              if (arr.byteLength > 20_000 && arr.byteLength < 8_000_000) {
                bgBuffer = Buffer.from(arr);
                const resizedBg = await sharp(bgBuffer).resize(1280, 720, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
                bgDataUrl = `data:image/jpeg;base64,${resizedBg.toString('base64')}`;
                appendThumbJobLog(jobId, 'assets', `تم جلب خلفية من الويب (${cand.source}).`);
                break;
              }
            } catch {
              // try next candidate
            }
          }
        }

        // STEP 3: Compose final 1280x720 thumbnail PNG with sharp + SVG overlay
        updateThumb({ status: 'composing', phaseNote: 'تجميع الطبقات والنصوص والحدود والتدرج اللوني...', progress: 78 });
        const width = 1280;
        const height = 720;
        const overlaySvg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
            <defs>
              <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="${plan.bgStart}" stop-opacity="${bgBuffer ? '0.52' : '1'}" />
                <stop offset="100%" stop-color="${plan.bgEnd}" stop-opacity="${bgBuffer ? '0.68' : '1'}" />
              </linearGradient>
              <radialGradient id="vig" cx="50%" cy="50%" r="65%">
                <stop offset="40%" stop-color="#000000" stop-opacity="0" />
                <stop offset="100%" stop-color="#000000" stop-opacity="0.72" />
              </radialGradient>
            </defs>
            <rect width="${width}" height="${height}" fill="url(#bgGrad)" />
            <rect width="${width}" height="${height}" fill="url(#vig)" />
            <rect x="860" y="64" width="320" height="72" rx="18" fill="${plan.accentColor}" stroke="#ffffff" stroke-width="5" transform="rotate(-3 1020 100)" />
            <text x="1020" y="114" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="38" font-weight="900" fill="#ffffff" transform="rotate(-3 1020 100)">${escapeXml(plan.badge)}</text>
            <text x="640" y="365" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="88" font-weight="900" fill="${plan.primaryColor}" stroke="#000000" stroke-width="14" paint-order="stroke fill">${escapeXml(plan.title)}</text>
            ${plan.subtitle ? `<text x="640" y="480" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="44" font-weight="800" fill="#ffffff" stroke="#000000" stroke-width="8" paint-order="stroke fill">${escapeXml(plan.subtitle)}</text>` : ''}
          </svg>`,
          'utf8'
        );

        let finalPng: Buffer;
        if (bgBuffer) {
          finalPng = await sharp(bgBuffer)
            .resize(width, height, { fit: 'cover' })
            .composite([{ input: overlaySvg, top: 0, left: 0 }])
            .png({ compressionLevel: 8 })
            .toBuffer();
        } else {
          finalPng = await sharp(overlaySvg).png({ compressionLevel: 8 }).toBuffer();
        }
        const previewDataUrl = `data:image/png;base64,${finalPng.toString('base64')}`;

        // Build editable PsDocument JSON so user can open & edit every layer on the Photoshop canvas!
        const editableDoc = {
          title: plan.title,
          width,
          height,
          isThumbnail: true,
          bgType: 'gradient',
          bgColor: plan.bgStart,
          bgGradientEnd: plan.bgEnd,
          bgGradientAngle: 135,
          vignette: 0.45,
          layers: [
            ...(bgDataUrl
              ? [
                  {
                    id: `lyr_bg_${jobId}`,
                    name: 'خلفية الصورة المصغرة',
                    type: 'image',
                    visible: true,
                    locked: false,
                    opacity: 0.85,
                    blendMode: 'source-over',
                    x: 640,
                    y: 360,
                    width: 1280,
                    height: 720,
                    rotation: 0,
                    filters: { brightness: 100, contrast: 112, saturate: 120, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
                    src: bgDataUrl,
                  },
                ]
              : []),
            {
              id: `lyr_badge_${jobId}`,
              name: 'شارة',
              type: 'shape',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'source-over',
              x: 1020,
              y: 100,
              width: 280,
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
              x: 1020,
              y: 100,
              width: 260,
              height: 54,
              rotation: -3,
              filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
              text: plan.badge,
              fontFamily: 'Cairo',
              fontSize: 38,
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
              x: 640,
              y: 350,
              width: 1040,
              height: 170,
              rotation: -2,
              filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
              text: plan.title,
              fontFamily: plan.fontFamily || 'Cairo',
              fontSize: 98,
              fontWeight: '900',
              color: plan.primaryColor,
              strokeColor: '#000000',
              strokeWidth: 15,
              shadowColor: plan.accentColor,
              shadowBlur: 32,
              shadowOffsetX: 0,
              shadowOffsetY: 8,
              align: 'center',
              dir: /[\u0600-\u06FF]/.test(plan.title) ? 'rtl' : 'ltr',
              lineHeight: 1.08,
              letterSpacing: 0,
            },
            ...(plan.subtitle
              ? [
                  {
                    id: `lyr_sub_${jobId}`,
                    name: 'عنوان فرعي',
                    type: 'text',
                    visible: true,
                    locked: false,
                    opacity: 1,
                    blendMode: 'source-over',
                    x: 640,
                    y: 490,
                    width: 900,
                    height: 90,
                    rotation: 0,
                    filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 },
                    text: plan.subtitle,
                    fontFamily: 'Tajawal',
                    fontSize: 48,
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
                  },
                ]
              : []),
          ],
        };

        updateThumb({
          status: 'completed',
          phaseNote: 'اكتملت الصورة المصغرة وجاهزة للمعاينة والتعديل والإرسال!',
          progress: 100,
          title: plan.title,
          previewDataUrl,
          projectJson: JSON.stringify(editableDoc),
        });

        // STEP 4: Automatic Discord Delivery if requested
        if (targetChannelId) {
          appendThumbJobLog(jobId, 'discord', 'جاري إرسال الصورة المصغرة إلى ديسكورد...');
          const sent = await sendAssetToDiscordTarget({
            channelId: targetChannelId,
            content: `🖼️ **صورة مصغرة جاهزة من استوديو TIRO:** ${plan.title}`,
            file: { buffer: finalPng, filename: `${sanitizeDownloadName(plan.title)}.png` },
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
