import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { Ytdl, chooseFormat } from '@distube/ytdl-core';
import { db } from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_ephemeral_video_downloads (
    token TEXT PRIMARY KEY,
    file_path TEXT NOT NULL,
    filename TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const TEMP_VIDEO_ROOT = path.join(os.tmpdir(), 'tiro_temp_videos');
const BIN_DIR = path.join(os.tmpdir(), 'tiro_bin');
const YT_DLP_PATH = path.join(BIN_DIR, 'yt-dlp_linux');
const DISCORD_SAFE_ATTACH_BYTES = 9.4 * 1024 * 1024; // ~9.4 MB fits safely under Discord's 10MB limit
const MAX_DOWNLOAD_BYTES = 95 * 1024 * 1024;

let ytDlpBootstrapPromise: Promise<string | null> | null = null;

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
    if (low.startsWith('::ffff:')) return isPrivateOrBlockedIp(low.slice(7));
    return false;
  }
  return true;
}

export async function validateSafeVideoUrl(rawUrl: string): Promise<URL> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('يرجى إرسال رابط الفيديو المطلوب تحميله.');
  }
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('رابط الفيديو غير صالح.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يدعم التحميل روابط HTTP و HTTPS فقط.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('غير مسموح بالوصول إلى عناوين داخلية.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('غير مسموح بالوصول إلى عناوين الشبكة الخاصة.');
    }
    return parsed;
  }
  const resolved = await dns.lookup(host, { all: true }).catch(() => []);
  if (resolved.length === 0 || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error(`تعذر التحقق بأمان من النطاق (${host}).`);
  }
  return parsed;
}

function sanitizeVideoFilename(raw: string, fallback = 'tiro_video.mp4'): string {
  const clean = String(raw || '')
    .replace(/[^\w.\-\u0600-\u06FF\s]/g, '_')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 64);
  if (!clean) return fallback;
  return /\.(mp4|mov|webm|mkv|m4v)$/i.test(clean) ? clean : `${clean}.mp4`;
}

function runCommandWithOutput(
  cmd: string,
  args: string[],
  timeoutMs = 75_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 16_000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 16_000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : -1, stdout, stderr });
    });
  });
}

async function ensureYtDlpBinary(): Promise<string | null> {
  if (fs.existsSync(YT_DLP_PATH)) {
    try {
      const st = fs.statSync(YT_DLP_PATH);
      if (st.size > 5_000_000) return YT_DLP_PATH;
    } catch {
      // re-download
    }
  }
  if (ytDlpBootstrapPromise) return ytDlpBootstrapPromise;

  ytDlpBootstrapPromise = (async () => {
    try {
      fs.mkdirSync(BIN_DIR, { recursive: true });
      const dlUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
      const resp = await fetch(dlUrl, {
        headers: { 'User-Agent': 'STAR-VICE-TIRO-Downloader' },
        signal: AbortSignal.timeout(45_000),
      });
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 5_000_000) return null;
      const tmpBin = `${YT_DLP_PATH}.${process.pid}.tmp`;
      fs.writeFileSync(tmpBin, buf, { mode: 0o755 });
      fs.chmodSync(tmpBin, 0o755);
      fs.renameSync(tmpBin, YT_DLP_PATH);
      return YT_DLP_PATH;
    } catch {
      return null;
    } finally {
      ytDlpBootstrapPromise = null;
    }
  })();

  return ytDlpBootstrapPromise;
}

async function downloadStreamToFile(
  url: string,
  destPath: string,
  headers?: Record<string, string>
): Promise<{ ok: boolean; sizeBytes: number; contentType: string }> {
  const resp = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      ...(headers || {}),
    },
    signal: AbortSignal.timeout(55_000),
  });
  if (!resp.ok || !resp.body) {
    return { ok: false, sizeBytes: 0, contentType: '' };
  }
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  const lenHeader = Number(resp.headers.get('content-length') || 0);
  if (lenHeader > MAX_DOWNLOAD_BYTES) {
    return { ok: false, sizeBytes: lenHeader, contentType: ct };
  }

  const reader = resp.body.getReader();
  const out = fs.createWriteStream(destPath);
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_DOWNLOAD_BYTES) {
        out.destroy();
        fs.rmSync(destPath, { force: true });
        return { ok: false, sizeBytes: total, contentType: ct };
      }
      await new Promise<void>((resolve, reject) => {
        out.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
      });
    }
    await new Promise<void>((resolve) => out.end(resolve));
    return { ok: total > 4096, sizeBytes: total, contentType: ct };
  } catch {
    out.destroy();
    fs.rmSync(destPath, { force: true });
    return { ok: false, sizeBytes: total, contentType: ct };
  }
}

async function compressVideoForDiscord(inputPath: string, outputPath: string): Promise<boolean> {
  // Probe duration to calculate target bitrate for <= 8.5 MB
  const probe = await runCommandWithOutput(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', inputPath],
    10_000
  );
  const duration = Math.max(2, Math.min(600, parseFloat(probe.stdout.trim()) || 30));
  if (duration > 180) {
    // Do not overly crush long 3+ min videos; serve via one-time purge link instead
    return false;
  }
  const targetTotalKbps = Math.floor((8.2 * 8192) / duration);
  const videoKbps = Math.max(220, Math.min(2500, targetTotalKbps - 96));

  const res = await runCommandWithOutput(
    'ffmpeg',
    [
      '-y',
      '-i',
      inputPath,
      '-vf',
      "scale='min(960,iw)':-2",
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-b:v',
      `${videoKbps}k`,
      '-maxrate',
      `${Math.round(videoKbps * 1.25)}k`,
      '-bufsize',
      `${videoKbps * 2}k`,
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      outputPath,
    ],
    65_000
  );

  if (res.code !== 0 || !fs.existsSync(outputPath)) return false;
  const st = fs.statSync(outputPath);
  return st.size > 4096 && st.size <= DISCORD_SAFE_ATTACH_BYTES;
}

async function tryPlatformFallbackDownload(
  urlObj: URL,
  workDir: string
): Promise<{ filePath: string; title: string; platform: string } | null> {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, '');
  const fullUrl = urlObj.toString();

  // 1. Direct media file or video/* response
  if (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(fullUrl)) {
    const out = path.join(workDir, 'direct_video.mp4');
    const dl = await downloadStreamToFile(fullUrl, out);
    if (dl.ok) {
      return { filePath: out, title: 'video', platform: host };
    }
  }

  // 2. TikTok fallback via TikWM public API (no watermark HD/SD mp4)
  if (host.includes('tiktok.com')) {
    try {
      const apiRes = await fetch(
        `https://www.tikwm.com/api/?url=${encodeURIComponent(fullUrl)}&hd=1`,
        {
          headers: { 'User-Agent': 'STAR-VICE-TIRO-Downloader' },
          signal: AbortSignal.timeout(12_000),
        }
      );
      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          code?: number;
          data?: { hdplay?: string; play?: string; title?: string };
        };
        const mediaUrl = json.data?.hdplay || json.data?.play;
        if (mediaUrl) {
          const out = path.join(workDir, 'tiktok_video.mp4');
          const dl = await downloadStreamToFile(mediaUrl, out);
          if (dl.ok) {
            return {
              filePath: out,
              title: (json.data?.title || 'tiktok_video').slice(0, 80),
              platform: 'TikTok',
            };
          }
        }
      }
    } catch {
      // continue
    }
  }

  // 3. X / Twitter fallback via FxTwitter JSON API
  if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com') {
    const match = urlObj.pathname.match(/^\/([^/]+)\/status\/(\d+)/);
    if (match) {
      try {
        const fxRes = await fetch(`https://api.fxtwitter.com/${match[1]}/status/${match[2]}`, {
          headers: { 'User-Agent': 'STAR-VICE-TIRO-Downloader' },
          signal: AbortSignal.timeout(10_000),
        });
        if (fxRes.ok) {
          const fx = (await fxRes.json()) as {
            tweet?: {
              text?: string;
              media?: {
                videos?: Array<{ url?: string }>;
              };
            };
          };
          const vidUrl = fx.tweet?.media?.videos?.[0]?.url;
          if (vidUrl) {
            const out = path.join(workDir, 'x_video.mp4');
            const dl = await downloadStreamToFile(vidUrl, out);
            if (dl.ok) {
              return {
                filePath: out,
                title: (fx.tweet?.text || 'x_video').slice(0, 80),
                platform: 'X (Twitter)',
              };
            }
          }
        }
      } catch {
        // continue
      }
    }
  }

  // 4. YouTube fallback via @distube/ytdl-core
  if (host.includes('youtube.com') || host === 'youtu.be') {
    try {
      const ytdl = new Ytdl();
      const info = await ytdl.getInfo(fullUrl).catch(() => null);
      if (info) {
        const combined = chooseFormat(info.formats, {
          quality: 'highest',
          filter: (f: { hasVideo?: boolean; hasAudio?: boolean; container?: string }) =>
            Boolean(f?.hasVideo && f?.hasAudio),
        });
        if (combined?.url) {
          const out = path.join(workDir, 'youtube_video.mp4');
          const dl = await downloadStreamToFile(combined.url, out);
          if (dl.ok) {
            return {
              filePath: out,
              title: info.videoDetails?.title || 'youtube_video',
              platform: 'YouTube',
            };
          }
        }
      }
    } catch {
      // continue
    }
  }

  // 5. Generic HTML og:video / <video><source> fallback
  try {
    const pageRes = await fetch(fullUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (pageRes.ok) {
      const ct = (pageRes.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('video/')) {
        const buf = Buffer.from(await pageRes.arrayBuffer());
        if (buf.length > 4096 && buf.length <= MAX_DOWNLOAD_BYTES) {
          const out = path.join(workDir, 'web_video.mp4');
          fs.writeFileSync(out, buf);
          return { filePath: out, title: 'web_video', platform: host };
        }
      } else if (ct.includes('text/html')) {
        const html = await pageRes.text();
        const vidMatch =
          html.match(/property=["']og:video(?::secure_url)?["'][^>]*content=["'](https?:\/\/[^"']+)["']/i)?.[1] ||
          html.match(/content=["'](https?:\/\/[^"']+)["'][^>]*property=["']og:video(?::secure_url)?["']/i)?.[1] ||
          html.match(/<video[^>]+src=["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i)?.[1] ||
          html.match(/<source[^>]+src=["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i)?.[1];
        if (vidMatch) {
          const decoded = vidMatch.replace(/&amp;/g, '&');
          const safeMediaUrl = await validateSafeVideoUrl(decoded).catch(() => null);
          if (safeMediaUrl) {
            const out = path.join(workDir, 'page_video.mp4');
            const dl = await downloadStreamToFile(safeMediaUrl.toString(), out);
            if (dl.ok) {
              const ogTitle =
                html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] || 'video';
              return { filePath: out, title: ogTitle.slice(0, 80), platform: host };
            }
          }
        }
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export interface VideoDownloadDeliveryResult {
  ok: boolean;
  title?: string;
  platform?: string;
  filename?: string;
  sizeBytes?: number;
  attachmentBuffer?: Buffer;
  oneTimeDownloadUrl?: string;
  purgedImmediately?: boolean;
  error?: string;
}

export async function downloadPlatformVideoAndPurge(params: {
  url: string;
  appBaseUrl: string;
}): Promise<VideoDownloadDeliveryResult> {
  let safeUrl: URL;
  try {
    safeUrl = await validateSafeVideoUrl(params.url);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'رابط الفيديو غير صالح.' };
  }

  fs.mkdirSync(TEMP_VIDEO_ROOT, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(TEMP_VIDEO_ROOT, 'dl_'));

  let downloadedFilePath = '';
  let videoTitle = 'video';
  let platformName = safeUrl.hostname.replace(/^www\./, '');
  let keepTempForOneTimeLink = false;

  try {
    // 1. Try yt-dlp_linux first (supports 1,000+ platforms cleanly with ffmpeg merge)
    const ytDlpBin = await ensureYtDlpBinary();
    if (ytDlpBin) {
      const outTpl = path.join(workDir, '%(title).60s.%(ext)s');
      const ytRes = await runCommandWithOutput(
        ytDlpBin,
        [
          '--no-playlist',
          '--no-warnings',
          '--restrict-filenames',
          '--max-filesize',
          '95M',
          '--ffmpeg-location',
          '/usr/bin',
          '-f',
          'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
          '--merge-output-format',
          'mp4',
          '-o',
          outTpl,
          safeUrl.toString(),
        ],
        80_000
      );

      if (ytRes.code === 0) {
        const produced = fs
          .readdirSync(workDir)
          .filter((f) => /\.(mp4|mkv|webm|mov|m4v)$/i.test(f) && !f.endsWith('.part'))
          .map((f) => path.join(workDir, f))
          .filter((p) => fs.statSync(p).size > 4096);
        if (produced.length > 0) {
          downloadedFilePath = produced[0];
          videoTitle = path.basename(downloadedFilePath).replace(/\.[^.]+$/, '');
        }
      }
    }

    // 2. Multi-platform specialized API / ytdl-core / og:video fallbacks
    if (!downloadedFilePath) {
      const fb = await tryPlatformFallbackDownload(safeUrl, workDir);
      if (fb) {
        downloadedFilePath = fb.filePath;
        videoTitle = fb.title;
        platformName = fb.platform;
      }
    }

    if (!downloadedFilePath || !fs.existsSync(downloadedFilePath)) {
      return {
        ok: false,
        error:
          'تعذر استخراج الفيديو من هذا الرابط (تأكد أن المنشور عام Public وليس حساباً خاصاً أو يتطلب تسجيل دخول).',
      };
    }

    let fileStat = fs.statSync(downloadedFilePath);
    const cleanFilename = sanitizeVideoFilename(videoTitle, 'tiro_video.mp4');

    // 3. If > 9.4MB, try fast smart compression so it still sends directly inside Discord if possible
    if (fileStat.size > DISCORD_SAFE_ATTACH_BYTES) {
      const compressedPath = path.join(workDir, 'compressed_discord.mp4');
      const compressedOk = await compressVideoForDiscord(downloadedFilePath, compressedPath);
      if (compressedOk) {
        downloadedFilePath = compressedPath;
        fileStat = fs.statSync(compressedPath);
      }
    }

    // Case A: Fits cleanly inside Discord attachment -> read into memory & PURGE disk + DB immediately!
    if (fileStat.size <= DISCORD_SAFE_ATTACH_BYTES) {
      const buffer = fs.readFileSync(downloadedFilePath);
      // Note: finally block removes workDir completely, and zero rows are saved to DB
      return {
        ok: true,
        title: videoTitle,
        platform: platformName,
        filename: cleanFilename,
        sizeBytes: buffer.length,
        attachmentBuffer: buffer,
        purgedImmediately: true,
      };
    }

    // Case B: Larger than Discord's attachment cap -> store ONE-TIME ephemeral file that self-destructs immediately upon download (or after 10 min)
    const token = crypto.randomBytes(12).toString('hex');
    const finalTempPath = path.join(TEMP_VIDEO_ROOT, `ephemeral_${token}.mp4`);
    fs.renameSync(downloadedFilePath, finalTempPath);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO discord_ephemeral_video_downloads (token, file_path, filename, size_bytes, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(token, finalTempPath, cleanFilename, fileStat.size, expiresAt, now.toISOString());

    const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
    keepTempForOneTimeLink = false; // workDir is empty now because file moved out
    return {
      ok: true,
      title: videoTitle,
      platform: platformName,
      filename: cleanFilename,
      sizeBytes: fileStat.size,
      oneTimeDownloadUrl: `${baseUrl}/api/temp-video/${token}`,
      purgedImmediately: false,
    };
  } finally {
    if (!keepTempForOneTimeLink) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}

export function purgeExpiredEphemeralVideos(): number {
  const nowIso = new Date().toISOString();
  const expired = db
    .prepare('SELECT token, file_path FROM discord_ephemeral_video_downloads WHERE expires_at <= ?')
    .all(nowIso) as Array<{ token: string; file_path: string }>;

  let purged = 0;
  for (const row of expired) {
    try {
      if (row.file_path && fs.existsSync(row.file_path)) {
        fs.rmSync(row.file_path, { force: true });
      }
    } catch {
      // ignore
    }
    db.prepare('DELETE FROM discord_ephemeral_video_downloads WHERE token = ?').run(row.token);
    purged++;
  }
  return purged;
}

export function registerTempVideoDownloadRoute(app: Express): void {
  app.get('/api/temp-video/:token', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,48}$/i.test(token)) {
      res.status(404).type('text/plain; charset=utf-8').send('Download link invalid or already purged.');
      return;
    }

    const row = db
      .prepare('SELECT * FROM discord_ephemeral_video_downloads WHERE token = ?')
      .get(token) as
      | {
          token: string;
          file_path: string;
          filename: string;
          size_bytes: number;
          expires_at: string;
        }
      | undefined;

    const isExpired = Boolean(row && row.expires_at <= new Date().toISOString());
    if (!row || !row.file_path || !fs.existsSync(row.file_path) || isExpired) {
      if (row) {
        try {
          if (row.file_path && fs.existsSync(row.file_path)) {
            fs.rmSync(row.file_path, { force: true });
          }
        } catch {
          // ignore
        }
        db.prepare('DELETE FROM discord_ephemeral_video_downloads WHERE token = ?').run(token);
      }
      res.status(404).type('text/plain; charset=utf-8').send('Video already downloaded and purged from database.');
      return;
    }

    const encodedName = encodeURIComponent(row.filename);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(fs.statSync(row.file_path).size));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${row.filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
    );
    res.type('video/mp4');

    let cleaned = false;
    const purgeNow = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        if (fs.existsSync(row.file_path)) {
          fs.rmSync(row.file_path, { force: true });
        }
      } catch {
        // ignore
      }
      db.prepare('DELETE FROM discord_ephemeral_video_downloads WHERE token = ?').run(token);
    };

    const stream = fs.createReadStream(row.file_path);
    stream.on('error', () => {
      purgeNow();
      if (!res.headersSent) res.status(500).end();
    });
    res.on('close', purgeNow);
    res.on('finish', purgeNow);
    stream.pipe(res);
  });
}
