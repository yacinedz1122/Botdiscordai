import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { type Guild, PermissionFlagsBits } from 'discord.js';
import { searchGeneralWebImages } from './discordWeb.ts';

const execFileAsync = promisify(execFile);

export interface EmojiGgEntry {
  id: number;
  title: string;
  slug: string;
  image: string;
  description: string;
  category: number;
  faves: number;
  animated: boolean;
}

const EMOJI_GG_API = 'https://emoji.gg/api';
const CACHE_TTL_MS = 30 * 60 * 1000;
const DISCORD_MAX_EMOJI_BYTES = 256 * 1024;

let cachedCatalog: EmojiGgEntry[] = [];
let cacheFetchedAt = 0;

const ARABIC_TO_ENGLISH_EMOJI_KEYWORDS: Array<{ re: RegExp; terms: string[] }> = [
  { re: /(ضحك|يضحك|مضحك|نكت|ههه|ككك|فطس|ميت ضحك)/i, terms: ['laugh', 'kekw', 'lol', 'haha', 'pepelaugh', 'funny'] },
  { re: /(حب|قلب|قلوب|غرام|عشق|بوس|قبله)/i, terms: ['heart', 'love', 'kiss', 'blush', 'cute'] },
  { re: /(حزن|حزين|بكاء|يبكي|دموع|زعل|زعلان)/i, terms: ['sad', 'cry', 'tears', 'sob', 'pepehands'] },
  { re: /(غضب|معصب|عصب|زعلان|قهر)/i, terms: ['angry', 'mad', 'rage', 'bonk'] },
  { re: /(نار|حريق|فخم|اسطوري|حماس|ولع)/i, terms: ['fire', 'flame', 'lit', 'hype'] },
  { re: /(قط|قطة|قطه|بسه|بسس|مياو|هر)/i, terms: ['cat', 'kitty', 'meow', 'neko'] },
  { re: /(كلب|جرو)/i, terms: ['dog', 'doge', 'puppy', 'cheems'] },
  { re: /(انمي|أنمي|اوتاكو|مانجا)/i, terms: ['anime', 'chibi', 'uwu', 'neko'] },
  { re: /(جيم|قيمنق|العاب|ألعاب|لعب|قيمر)/i, terms: ['gamer', 'gaming', 'controller', 'gg', 'pog'] },
  { re: /(تاج|ملك|ملكي|فخامة)/i, terms: ['crown', 'king', 'royal'] },
  { re: /(ترحيب|هلا|اهلا|أهلا|سلام|تحية)/i, terms: ['welcome', 'wave', 'hi', 'hello'] },
  { re: /(صح|تأكيد|موافق|تم|اوكي|تمام)/i, terms: ['check', 'verify', 'yes', 'tick'] },
  { re: /(غلط|خطأ|رفض|لا|ممنوع|بان)/i, terms: ['cross', 'no', 'wrong', 'ban'] },
  { re: /(نجم|نجمة|نجمه|لمعان|بريق)/i, terms: ['star', 'sparkle', 'glow'] },
  { re: /(فلوس|مال|كاش|عملة|ذهب|غني)/i, terms: ['money', 'cash', 'coin', 'stonks', 'rich'] },
  { re: /(موسيقى|اغاني|أغاني|رقص|حفلة)/i, terms: ['music', 'dance', 'party', 'vibe'] },
  { re: /(احتفال|مبروك|قيفواي|فوز|هدية)/i, terms: ['party', 'confetti', 'gift', 'celebrate', 'trophy'] },
  { re: /(كيوت|لطيف|بيبي)/i, terms: ['cute', 'kawaii', 'blush', 'uwu', 'hug'] },
  { re: /(جمجمة|ميت|شبح)/i, terms: ['skull', 'dead', 'ghost'] },
  { re: /(سيف|قتال|سلاح|مسدس)/i, terms: ['sword', 'gun', 'fight', 'shield'] },
  { re: /(تفكير|هاه|استفهام|شك|مشبوه)/i, terms: ['think', 'hmm', 'confused', 'sus', 'question'] },
  { re: /(تصفيق|برافو)/i, terms: ['clap', 'gg', 'bravo'] },
  { re: /(عين|عيون|نظرة|مراقبة)/i, terms: ['eyes', 'peek', 'stare'] },
  { re: /(نيترو|ديسكورد|بوست)/i, terms: ['nitro', 'boost', 'discord', 'wumpus'] },
  { re: /(صدمة|مصدوم|واو)/i, terms: ['shocked', 'pog', 'omg', 'wow'] },
  { re: /(نوم|نايم|تعبان|نعسان)/i, terms: ['sleep', 'tired', 'bed', 'snore'] },
  { re: /(قهوة|شاي|كوب)/i, terms: ['coffee', 'tea', 'sip'] },
  { re: /(متحرك|جيف|gif|animated)/i, terms: [] },
];

export async function getEmojiGgCatalog(forceRefresh = false): Promise<EmojiGgEntry[]> {
  if (!forceRefresh && cachedCatalog.length > 0 && Date.now() - cacheFetchedAt < CACHE_TTL_MS) {
    return cachedCatalog;
  }

  try {
    const res = await fetch(EMOJI_GG_API, {
      headers: {
        'User-Agent': 'StarViceDiscordBot/1.0 (+https://emoji.gg)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`emoji.gg API status ${res.status}`);
    const data = (await res.json()) as Array<Record<string, unknown>>;
    if (Array.isArray(data) && data.length > 0) {
      cachedCatalog = data
        .filter((item) => typeof item.image === 'string' && typeof item.title === 'string')
        .map((item) => {
          const img = String(item.image);
          return {
            id: Number(item.id) || 0,
            title: String(item.title),
            slug: String(item.slug || ''),
            image: img,
            description: String(item.description || ''),
            category: Number(item.category) || 0,
            faves: Number(item.faves) || 0,
            animated: img.toLowerCase().endsWith('.gif'),
          };
        });
      cacheFetchedAt = Date.now();
    }
  } catch (err) {
    console.warn(
      '[STAR VICE Emoji.gg] Fetch error:',
      err instanceof Error ? err.message : String(err)
    );
  }
  return cachedCatalog;
}

function expandSearchTerms(query: string): string[] {
  const clean = query.trim().toLowerCase();
  const terms = new Set<string>();
  for (const token of clean.split(/[\s،,._-]+/).filter((t) => t.length >= 2)) {
    terms.add(token);
  }
  for (const map of ARABIC_TO_ENGLISH_EMOJI_KEYWORDS) {
    if (map.re.test(query)) {
      for (const t of map.terms) terms.add(t);
    }
  }
  return Array.from(terms);
}

export async function searchEmojiGg(
  query: string,
  options?: { animatedOnly?: boolean; limit?: number }
): Promise<EmojiGgEntry[]> {
  const catalog = await getEmojiGgCatalog();
  if (catalog.length === 0) return [];

  const animatedRequested =
    options?.animatedOnly || /(متحرك|جيف|\bgif\b|animated)/i.test(query);
  const terms = expandSearchTerms(query).filter(
    (t) => !['gif', 'animated', 'متحرك', 'جيف', 'ايموجي', 'إيموجي', 'emoji'].includes(t)
  );
  const limit = Math.max(1, Math.min(20, options?.limit || 8));

  const pool = animatedRequested ? catalog.filter((e) => e.animated) : catalog;

  if (terms.length === 0) {
    return [...pool].sort((a, b) => b.faves - a.faves).slice(0, limit);
  }

  const scored = pool
    .map((entry) => {
      const titleLower = entry.title.toLowerCase();
      const slugLower = entry.slug.toLowerCase();
      const descLower = entry.description.toLowerCase();
      let score = 0;

      for (const term of terms) {
        if (titleLower === term || slugLower === term) score += 100;
        else if (titleLower.includes(term)) score += 45;
        else if (slugLower.includes(term)) score += 35;
        else if (descLower.includes(term)) score += 15;
      }
      if (score > 0) {
        score += Math.min(25, Math.log10(Math.max(1, entry.faves) + 1) * 8);
      }
      return { entry, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.entry);
}

export function sanitizeDiscordEmojiName(raw: string, fallbackPrefix = 'emoji'): string {
  const ascii = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (ascii.length >= 2) {
    return ascii.slice(0, 32);
  }
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${fallbackPrefix}_${suffix}`.slice(0, 32);
}

export function extractCustomEmojisFromText(text: string): Array<{
  tag: string;
  animated: boolean;
  name: string;
  id: string;
  url: string;
}> {
  const found: Array<{
    tag: string;
    animated: boolean;
    name: string;
    id: string;
    url: string;
  }> = [];
  const seenIds = new Set<string>();
  const regex = /<(a?):([a-zA-Z0-9_]{1,32}):(\d{15,22})>/g;
  for (const m of text.matchAll(regex)) {
    const animated = m[1] === 'a';
    const name = m[2];
    const id = m[3];
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    found.push({
      tag: m[0],
      animated,
      name,
      id,
      url: `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}?size=256`,
    });
  }
  return found;
}

export async function convertImageBufferForDiscord(
  rawBuf: Buffer,
  target: 'emoji' | 'sticker',
  isAnimatedHint = false
): Promise<{ buffer: Buffer; animated: boolean; ext: 'png' | 'gif' | 'apng' } | null> {
  const maxBytes = target === 'emoji' ? DISCORD_MAX_EMOJI_BYTES : 512 * 1024;

  // Fast path if already small PNG or GIF for emoji
  if (target === 'emoji' && rawBuf.length <= maxBytes) {
    const isPng = rawBuf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const isGif = rawBuf.subarray(0, 3).toString('ascii') === 'GIF';
    if (isPng) return { buffer: rawBuf, animated: false, ext: 'png' };
    if (isGif) return { buffer: rawBuf, animated: true, ext: 'gif' };
  }

  const tmpId = `tiro-img-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const inFile = path.join(os.tmpdir(), `${tmpId}-in`);
  const outPng = path.join(os.tmpdir(), `${tmpId}-out.png`);
  const outGif = path.join(os.tmpdir(), `${tmpId}-out.gif`);
  const outApng = path.join(os.tmpdir(), `${tmpId}-out.apng`);

  try {
    await fs.writeFile(inFile, rawBuf);
    const isGifSig = rawBuf.subarray(0, 3).toString('ascii') === 'GIF';
    const animated = isAnimatedHint || isGifSig;

    if (target === 'emoji') {
      if (animated) {
        for (const [size, fps] of [
          [112, 12],
          [88, 10],
          [64, 8],
        ]) {
          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-i',
              inFile,
              '-vf',
              `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease,split[s0][s1];[s0]palettegen=max_colors=96:reserve_transparent=1[p];[s1][p]paletteuse`,
              outGif,
            ],
            { timeout: 10_000 }
          ).catch(() => {});
          const stat = await fs.stat(outGif).catch(() => null);
          if (stat && stat.size > 0 && stat.size <= maxBytes) {
            const buf = await fs.readFile(outGif);
            return { buffer: buf, animated: true, ext: 'gif' };
          }
        }
      }

      for (const size of [128, 96, 64]) {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            inFile,
            '-vf',
            `scale=${size}:${size}:force_original_aspect_ratio=decrease`,
            '-frames:v',
            '1',
            outPng,
          ],
          { timeout: 10_000 }
        ).catch(() => {});
        const stat = await fs.stat(outPng).catch(() => null);
        if (stat && stat.size > 0 && stat.size <= maxBytes) {
          const buf = await fs.readFile(outPng);
          return { buffer: buf, animated: false, ext: 'png' };
        }
      }
      return null;
    }

    // Sticker mode: exact 320x320 PNG or APNG <= 512 KB
    if (animated) {
      for (const [size, fps] of [
        [320, 14],
        [256, 10],
        [192, 8],
      ]) {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            inFile,
            '-vf',
            `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
            '-f',
            'apng',
            '-plays',
            '0',
            outApng,
          ],
          { timeout: 12_000 }
        ).catch(() => {});
        const stat = await fs.stat(outApng).catch(() => null);
        if (stat && stat.size > 0 && stat.size <= maxBytes) {
          const buf = await fs.readFile(outApng);
          return { buffer: buf, animated: true, ext: 'apng' };
        }
      }
    }

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        inFile,
        '-vf',
        'scale=320:320:force_original_aspect_ratio=decrease,pad=320:320:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
        '-frames:v',
        '1',
        outPng,
      ],
      { timeout: 10_000 }
    ).catch(() => {});
    const stat = await fs.stat(outPng).catch(() => null);
    if (stat && stat.size > 0 && stat.size <= maxBytes) {
      const buf = await fs.readFile(outPng);
      return { buffer: buf, animated: false, ext: 'png' };
    }
    return null;
  } finally {
    await Promise.all([
      fs.unlink(inFile).catch(() => {}),
      fs.unlink(outPng).catch(() => {}),
      fs.unlink(outGif).catch(() => {}),
      fs.unlink(outApng).catch(() => {}),
    ]);
  }
}

export async function downloadDiscordEmojiBuffer(
  imageUrl: string,
  target: 'emoji' | 'sticker' = 'emoji'
): Promise<{ ok: true; buffer: Buffer; animated: boolean; bytes: number; ext: 'png' | 'gif' | 'apng' } | { ok: false; error: string }> {
  try {
    const res = await fetch(imageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 StarViceDiscordBot/1.0' },
      signal: AbortSignal.timeout(8500),
    });
    if (!res.ok) {
      return { ok: false, error: `تعذر تحميل الصورة (HTTP ${res.status}).` };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('svg')) {
      return { ok: false, error: 'الرابط لا يشير إلى صورة صالحة.' };
    }
    const rawBuf = Buffer.from(await res.arrayBuffer());
    if (rawBuf.length < 100 || rawBuf.length > 8 * 1024 * 1024) {
      return { ok: false, error: 'حجم الصورة غير مناسب للتحميل.' };
    }

    const animatedHint = contentType.includes('gif') || /\.gif(\?|$)/i.test(imageUrl);
    const converted = await convertImageBufferForDiscord(rawBuf, target, animatedHint);
    if (!converted) {
      return {
        ok: false,
        error: `تعذر ضغط الصورة أو تحويلها إلى حجم ديسكورد المسموح (${target === 'emoji' ? '256 KB' : '512 KB'}).`,
      };
    }
    return {
      ok: true,
      buffer: converted.buffer,
      animated: converted.animated,
      bytes: converted.buffer.length,
      ext: converted.ext,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل تحميل الصورة.',
    };
  }
}

export async function addEmojiToGuild(
  guild: Guild,
  input: {
    name?: string;
    imageUrl?: string;
    searchQuery?: string;
    animatedOnly?: boolean;
    preferWebSearch?: boolean;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  emojiTag?: string;
  emojiId?: string;
  emojiName?: string;
  animated?: boolean;
  imageUrl?: string;
  sourceTitle?: string;
  sourceOrigin?: 'emoji.gg' | 'web' | 'direct';
  error?: string;
}> {
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (
    !me ||
    (!me.permissions.has(PermissionFlagsBits.ManageGuildExpressions) &&
      !me.permissions.has(PermissionFlagsBits.CreateGuildExpressions) &&
      !me.permissions.has(PermissionFlagsBits.Administrator))
  ) {
    return {
      ok: false,
      error: 'البوت يحتاج صلاحية **Manage Expressions / Manage Emojis** لإضافة إيموجيات للسيرفر.',
    };
  }

  const candidates: Array<{ url: string; name: string; title: string; origin: 'emoji.gg' | 'web' | 'direct' }> = [];
  if (input.imageUrl && /^https?:\/\//i.test(input.imageUrl)) {
    candidates.push({
      url: input.imageUrl.trim(),
      name: sanitizeDiscordEmojiName(input.name || 'custom_emoji'),
      title: input.name || 'custom_emoji',
      origin: 'direct',
    });
  } else if (input.searchQuery) {
    if (!input.preferWebSearch) {
      const matches = await searchEmojiGg(input.searchQuery, {
        animatedOnly: input.animatedOnly,
        limit: 6,
      });
      for (const m of matches) {
        candidates.push({
          url: m.image,
          name: sanitizeDiscordEmojiName(input.name || m.title, 'emojigg'),
          title: m.title,
          origin: 'emoji.gg',
        });
      }
    }

    // Also include or fall back to open Web image search!
    if (input.preferWebSearch || candidates.length === 0) {
      const webImgs = await searchGeneralWebImages(input.searchQuery, {
        animatedOnly: input.animatedOnly,
        limit: 6,
        transparentPreferred: true,
      });
      for (const w of webImgs) {
        candidates.push({
          url: w.imageUrl,
          name: sanitizeDiscordEmojiName(input.name || input.searchQuery || w.title, 'web_emoji'),
          title: w.title,
          origin: 'web',
        });
      }
    }
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      error: 'لم أجد صورة أو إيموجي مطابقاً في emoji.gg ولا في بحث الويب.',
    };
  }

  let lastErr = 'تعذر رفع الإيموجي إلى السيرفر.';
  for (const cand of candidates) {
    const dl = await downloadDiscordEmojiBuffer(cand.url, 'emoji');
    if (!dl.ok) {
      lastErr = dl.error;
      continue;
    }

    try {
      const created = await guild.emojis.create({
        attachment: dl.buffer,
        name: cand.name,
        reason: input.reason || `Added via Tiro (${cand.origin})`,
      });
      const tag = `<${created.animated ? 'a' : ''}:${created.name}:${created.id}>`;
      return {
        ok: true,
        emojiTag: tag,
        emojiId: created.id,
        emojiName: created.name || cand.name,
        animated: Boolean(created.animated),
        imageUrl: created.imageURL({ size: 256 }),
        sourceTitle: cand.title,
        sourceOrigin: cand.origin,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Maximum number of emojis')) {
        return {
          ok: false,
          error: 'وصل السيرفر للحد الأقصى من الإيموجيات المسموحة! احذف إيموجي قديماً أو فعّل البوست.',
        };
      }
      lastErr = msg;
    }
  }

  return { ok: false, error: lastErr };
}

export function resolveEmojiForReact(guild: Guild | null, rawInput: string): string | null {
  const clean = rawInput.trim();
  if (!clean) return null;

  // Custom emoji tag <:name:123456> or <a:name:123456>
  const customTag = clean.match(/^<a?:[a-zA-Z0-9_]+:(\d{15,22})>$/);
  if (customTag) return customTag[1];

  // Raw numeric snowflake ID
  if (/^\d{15,22}$/.test(clean)) return clean;

  // Strip surrounding colons like :pepe_laugh:
  const nameClean = clean.replace(/^:|:$/g, '').toLowerCase();
  if (guild && nameClean) {
    const exact = guild.emojis.cache.find((e) => (e.name || '').toLowerCase() === nameClean);
    if (exact) return exact.id;
    const partial = guild.emojis.cache.find((e) =>
      (e.name || '').toLowerCase().includes(nameClean)
    );
    if (partial) return partial.id;
  }

  // Only pass non-ASCII Unicode emojis or standard ASCII emoji characters safely
  if (/[\p{Extended_Pictographic}\u2600-\u27BF]/u.test(clean)) {
    return clean;
  }

  return null;
}

export function getServerCustomEmojisSnapshot(guild: Guild, limit = 30): string {
  const emojis = Array.from(guild.emojis.cache.values()).slice(0, limit);
  if (emojis.length === 0) return '';
  return emojis
    .map((e) => `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`)
    .join(' ');
}
