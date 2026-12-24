import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { type Guild, PermissionFlagsBits } from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import {
  convertImageBufferForDiscord,
  resolveEmojiForReact,
  searchEmojiGg,
} from './discordEmojis.ts';
import { generateCustomImagePng } from './discordStudio.ts';
import { runGoogleGroundedSearch, searchGeneralWebImages } from './discordWeb.ts';

const execFileAsync = promisify(execFile);

const DISCORD_MAX_SOUNDBOARD_BYTES = 500 * 1024; // 512 KB Discord cap with safety headroom
const DISCORD_MAX_STICKER_BYTES = 512 * 1024;

export interface WebSoundCandidate {
  title: string;
  audioUrl: string;
  pageUrl?: string;
}

const ARABIC_SOUND_KEYWORDS: Array<{ re: RegExp; en: string }> = [
  { re: /(ضحك|ههه|مضحك|نكته|نكتة|ككك)/i, en: 'laugh meme' },
  { re: /(تصفيق|برافو|زقف)/i, en: 'applause clap' },
  { re: /(صدمة|مصدوم|واو|اوميقاد|omg|سبرايز)/i, en: 'vine boom' },
  { re: /(حزن|حزين|كئيب|فشل|خسارة|بكاء)/i, en: 'sad violin' },
  { re: /(نار|حماس|اسطوري|فخم|فوز|انتصار)/i, en: 'airhorn victory' },
  { re: /(غضب|عصب|انفجار|قنبلة)/i, en: 'explosion' },
  { re: /(جرس|تنبيه|رسالة|اشعار|إشعار)/i, en: 'bell notification' },
  { re: /(خطأ|غلط|ممنوع|رفض)/i, en: 'wrong buzzer' },
  { re: /(صح|موافق|نجاح|تمام)/i, en: 'correct ding' },
  { re: /(طبول|نكتة بايخة|دم تش)/i, en: 'ba dum tss' },
  { re: /(صوت صرصور|صمت|احراج|إحراج)/i, en: 'crickets' },
  { re: /(مياو|قط|قطة)/i, en: 'meow cat' },
  { re: /(نباح|كلب)/i, en: 'bark dog' },
  { re: /(انمي|أنمي|ناروتو|ون بيس|جوجو)/i, en: 'anime sound' },
  { re: /(تيرو|بوق|بوري)/i, en: 'airhorn' },
  { re: /(موسيقى|راب|انترو)/i, en: 'bruh' },
];

const STICKER_TAG_MAP: Array<{ re: RegExp; tag: string }> = [
  { re: /(ضحك|مضحك|ههه|lol|laugh|kek|pepe|meme)/i, tag: 'joy' },
  { re: /(حب|قلب|عشق|غرام|بوس|love|heart|kiss|cute|kawaii)/i, tag: 'heart' },
  { re: /(حزن|بكاء|دموع|زعل|sad|cry|sob|tears)/i, tag: 'sob' },
  { re: /(غضب|معصب|عصب|angry|rage|mad|bonk)/i, tag: 'rage' },
  { re: /(نار|حماس|فخم|اسطوري|fire|flame|lit|hype)/i, tag: 'fire' },
  { re: /(قط|قطة|قطه|بسه|مياو|cat|kitty|neko)/i, tag: 'cat' },
  { re: /(كلب|جرو|dog|puppy|doge)/i, tag: 'dog' },
  { re: /(جمجمة|ميت|شبح|skull|dead|ghost)/i, tag: 'skull' },
  { re: /(صح|موافق|تمام|اوكي|thumbsup|ok|yes|like)/i, tag: 'thumbsup' },
  { re: /(تصفيق|برافو|clap|gg)/i, tag: 'clap' },
  { re: /(نجم|نجمة|تاج|فخامة|star|crown|king|cool|sunglasses)/i, tag: 'sunglasses' },
  { re: /(احتفال|حفلة|مبروك|هدية|party|gift|celebrate)/i, tag: 'tada' },
  { re: /(انمي|أنمي|anime|chibi|uwu)/i, tag: 'star_struck' },
  { re: /(صدمة|واو|shocked|wow|omg)/i, tag: 'astonished' },
];

export function mapStickerTagToDiscordShortname(rawTagOrQuery?: string): string {
  const txt = (rawTagOrQuery || '').trim();
  if (!txt) return 'sparkles';
  for (const item of STICKER_TAG_MAP) {
    if (item.re.test(txt)) return item.tag;
  }
  const asciiWord = txt
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  if (
    /^(smile|joy|heart|sob|fire|cat|dog|rage|star|thumbsup|clap|skull|sparkles|tada|sunglasses|wink|blush|cool|100|eyes|crown|rocket|wave|cry|laughing|thinking)$/.test(
      asciiWord
    )
  ) {
    return asciiWord;
  }
  return 'sparkles';
}

function hasExpressionsPermission(guild: Guild): boolean {
  const me = guild.members.me;
  if (!me) return false;
  return (
    me.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
    me.permissions.has(PermissionFlagsBits.CreateGuildExpressions) ||
    me.permissions.has(PermissionFlagsBits.Administrator)
  );
}

function isSafePublicMediaUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (/localhost|127\.0\.0\.1|10\.|192\.168\.|169\.254\./i.test(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function translateArabicSoundQuery(query: string): Promise<string> {
  const q = query.trim();
  for (const item of ARABIC_SOUND_KEYWORDS) {
    if (item.re.test(q)) return item.en;
  }
  if (!/[\u0600-\u06FF]/.test(q)) return q;
  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      system_instruction:
        'Convert the Arabic sound effect / meme audio query into 1 to 3 concise English keywords for MyInstants soundboard search. Output ONLY the English keywords.',
      input: q,
      thinking_level: 'minimal',
    });
    const out = res.output_text?.trim();
    return out && out.length >= 2 ? out.slice(0, 60) : 'meme sound';
  } catch {
    return 'meme sound';
  }
}

export async function searchWebSoundboardSounds(
  query: string,
  limit = 6
): Promise<WebSoundCandidate[]> {
  const effectiveQ = await translateArabicSoundQuery(query);
  const results: WebSoundCandidate[] = [];
  const seen = new Set<string>();
  const maxItems = Math.max(1, Math.min(10, limit));

  try {
    const searchUrl = `https://www.myinstants.com/en/search/?name=${encodeURIComponent(effectiveQ)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const html = await res.text();
      // Match MyInstants play('/media/sounds/xxx.mp3', ...) paired with nearby title/link
      const cardRegex =
        /play\(\s*['"](\/media\/sounds\/[^'"]+\.(?:mp3|wav|ogg))['"][^)]*\)[^>]*?(?:title=['"]([^'"]+)['"])?[\s\S]{0,400}?(?:class="instant-link[^"]*"[^>]*href="([^"]+)"[^>]*>([^<]+)<)?/gi;
      let match: RegExpExecArray | null;
      while ((match = cardRegex.exec(html)) !== null && results.length < maxItems) {
        const audioPath = match[1]?.trim();
        if (!audioPath) continue;
        const fullAudioUrl = `https://www.myinstants.com${audioPath}`;
        if (seen.has(fullAudioUrl)) continue;
        seen.add(fullAudioUrl);

        const rawTitle = (match[4] || match[2] || audioPath.split('/').pop()?.replace(/\.\w+$/, '') || effectiveQ)
          .replace(/^Play\s+/i, '')
          .replace(/&amp;/g, '&')
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .trim();
        const pagePath = match[3]?.trim();
        results.push({
          title: rawTitle.slice(0, 60),
          audioUrl: fullAudioUrl,
          pageUrl: pagePath ? `https://www.myinstants.com${pagePath}` : searchUrl,
        });
      }

      // Simpler fallback sweep if markup order varied
      if (results.length === 0) {
        const simpleAudioRegex = /\/media\/sounds\/([a-zA-Z0-9_.-]+\.(?:mp3|wav|ogg))/gi;
        for (const m of html.matchAll(simpleAudioRegex)) {
          const fullAudioUrl = `https://www.myinstants.com${m[0]}`;
          if (seen.has(fullAudioUrl)) continue;
          seen.add(fullAudioUrl);
          results.push({
            title: m[1].replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').slice(0, 60),
            audioUrl: fullAudioUrl,
            pageUrl: searchUrl,
          });
          if (results.length >= maxItems) break;
        }
      }
    }
  } catch {
    // fallback below
  }

  // Grounded Google search fallback for direct audio file links if MyInstants returned nothing
  if (results.length === 0) {
    try {
      const web = await runGoogleGroundedSearch(
        `site:myinstants.com OR filetype:mp3 ${effectiveQ} sound effect`,
        'general'
      );
      for (const l of web.links) {
        if (/\.(mp3|ogg|wav)(\?|$)/i.test(l.url) && isSafePublicMediaUrl(l.url) && !seen.has(l.url)) {
          seen.add(l.url);
          results.push({ title: l.title.slice(0, 60), audioUrl: l.url });
        }
      }
    } catch {
      // ignore
    }
  }

  return results;
}

export async function convertAudioBufferForSoundboard(
  rawBuf: Buffer
): Promise<{ ok: true; buffer: Buffer; bytes: number } | { ok: false; error: string }> {
  const tmpId = `tiro-snd-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const inFile = path.join(os.tmpdir(), `${tmpId}-in`);
  const outMp3 = path.join(os.tmpdir(), `${tmpId}-out.mp3`);

  try {
    await fs.writeFile(inFile, rawBuf);
    const profiles: Array<{ seconds: string; bitrate: string; channels: string }> = [
      { seconds: '4.8', bitrate: '96k', channels: '2' },
      { seconds: '4.8', bitrate: '64k', channels: '1' },
      { seconds: '4.0', bitrate: '48k', channels: '1' },
      { seconds: '3.0', bitrate: '32k', channels: '1' },
    ];

    for (const p of profiles) {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          inFile,
          '-vn',
          '-t',
          p.seconds,
          '-af',
          'loudnorm=I=-14:TP=-1.5:LRA=11',
          '-c:a',
          'libmp3lame',
          '-ar',
          '44100',
          '-ac',
          p.channels,
          '-b:a',
          p.bitrate,
          outMp3,
        ],
        { timeout: 12_000 }
      ).catch(() => {});

      const stat = await fs.stat(outMp3).catch(() => null);
      if (stat && stat.size > 500 && stat.size <= DISCORD_MAX_SOUNDBOARD_BYTES) {
        const outBuf = await fs.readFile(outMp3);
        return { ok: true, buffer: outBuf, bytes: outBuf.length };
      }
    }

    return {
      ok: false,
      error: 'تعذر ضغط الصوت إلى مقاس ديسكورد المسموح للساوند بورد (الحد الأقصى ~5 ثوانٍ و512 KB).',
    };
  } finally {
    await Promise.all([fs.unlink(inFile).catch(() => {}), fs.unlink(outMp3).catch(() => {})]);
  }
}

export async function addSoundboardSoundToGuild(
  guild: Guild,
  input: {
    name?: string;
    audioUrl?: string;
    searchQuery?: string;
    volume?: number;
    emojiInput?: string;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  soundId?: string;
  name?: string;
  volume?: number;
  emoji?: string;
  sourceTitle?: string;
  error?: string;
}> {
  if (!guild.members.me) {
    await guild.members.fetchMe().catch(() => null);
  }
  if (!hasExpressionsPermission(guild)) {
    return {
      ok: false,
      error: 'البوت يحتاج صلاحية **Manage Expressions / Create Expressions** لإضافة أصوات إلى الساوند بورد.',
    };
  }

  const candidates: Array<{ url: string; title: string }> = [];
  if (input.audioUrl && isSafePublicMediaUrl(input.audioUrl)) {
    candidates.push({
      url: input.audioUrl.trim(),
      title: input.name?.trim() || 'custom_sound',
    });
  } else if (input.searchQuery?.trim()) {
    const found = await searchWebSoundboardSounds(input.searchQuery.trim(), 5);
    for (const f of found) {
      candidates.push({ url: f.audioUrl, title: f.title });
    }
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      error: 'لم أجد مقطعاً صوتياً مناسباً في البحث. أرسل رابطاً مباشراً أو أرفق ملف صوت/فيديو مع الأمر.',
    };
  }

  let emojiId: string | undefined;
  let emojiName: string | undefined;
  if (input.emojiInput?.trim()) {
    const resolved = resolveEmojiForReact(guild, input.emojiInput.trim());
    if (resolved) {
      if (/^\d{15,22}$/.test(resolved)) emojiId = resolved;
      else emojiName = resolved;
    }
  }

  const safeVolume =
    typeof input.volume === 'number' && Number.isFinite(input.volume)
      ? Math.max(0.05, Math.min(1, input.volume > 1 ? input.volume / 100 : input.volume))
      : 1;

  let lastErr = 'تعذر رفع الصوت إلى الساوند بورد.';
  for (const cand of candidates) {
    try {
      const res = await fetch(cand.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 StarViceDiscordBot/1.0' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        lastErr = `فشل تحميل ملف الصوت (HTTP ${res.status}).`;
        continue;
      }
      const rawBuf = Buffer.from(await res.arrayBuffer());
      if (rawBuf.length < 400 || rawBuf.length > 15 * 1024 * 1024) {
        lastErr = 'حجم ملف الصوت غير مناسب للتحميل.';
        continue;
      }

      const converted = await convertAudioBufferForSoundboard(rawBuf);
      if (!converted.ok) {
        lastErr = converted.error;
        continue;
      }

      const rawName = (input.name?.trim() || cand.title || 'Sound').replace(/\s+/g, ' ').trim();
      const safeName = rawName.length >= 2 ? rawName.slice(0, 32) : `${rawName || 'snd'}_1`;

      const created = await guild.soundboardSounds.create({
        file: converted.buffer,
        contentType: 'audio/mpeg',
        name: safeName,
        volume: safeVolume,
        ...(emojiId ? { emojiId } : emojiName ? { emojiName } : {}),
        reason: input.reason || 'Added via Tiro',
      });

      return {
        ok: true,
        soundId: created.soundId,
        name: created.name,
        volume: created.volume,
        emoji: created.emoji?.name || undefined,
        sourceTitle: cand.title,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/maximum number of soundboard/i.test(msg)) {
        return {
          ok: false,
          error: 'وصل السيرفر للحد الأقصى من أصوات الساوند بورد المسموحة! احذف صوتاً قديماً أو فعّل البوست.',
        };
      }
      lastErr = msg;
    }
  }

  return { ok: false, error: lastErr };
}

export async function listGuildSoundboardSounds(guild: Guild) {
  const fetched = await guild.soundboardSounds.fetch().catch(() => guild.soundboardSounds.cache);
  return Array.from(fetched.values()).map((s) => ({
    soundId: s.soundId,
    name: s.name,
    volume: s.volume,
    emoji: s.emoji?.name || (s.emoji?.id ? `<:${s.emoji.name || 'e'}:${s.emoji.id}>` : null),
    available: s.available,
  }));
}

export async function deleteGuildSoundboardSound(
  guild: Guild,
  nameOrId: string
): Promise<{ ok: boolean; deletedName?: string; error?: string }> {
  const target = nameOrId.trim();
  if (!target) return { ok: false, error: 'حدد اسم أو ID الصوت في الساوند بورد.' };
  const list = await guild.soundboardSounds.fetch().catch(() => guild.soundboardSounds.cache);
  const found = Array.from(list.values()).find(
    (s) => s.soundId === target || s.name.toLowerCase() === target.toLowerCase() || s.name.toLowerCase().includes(target.toLowerCase())
  );
  if (!found) return { ok: false, error: `لم أجد صوتاً باسم «${target}» في الساوند بورد.` };
  const deletedName = found.name;
  await guild.soundboardSounds.delete(found.soundId);
  return { ok: true, deletedName };
}

export async function addStickerToGuild(
  guild: Guild,
  input: {
    name?: string;
    tags?: string;
    description?: string;
    imageUrl?: string;
    searchQuery?: string;
    animatedOnly?: boolean;
    generateWithAi?: boolean;
    userId?: string;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  stickerId?: string;
  name?: string;
  tags?: string;
  url?: string;
  sourceOrigin?: 'direct' | 'ai' | 'emoji.gg' | 'web';
  error?: string;
}> {
  if (!guild.members.me) {
    await guild.members.fetchMe().catch(() => null);
  }
  if (!hasExpressionsPermission(guild)) {
    return {
      ok: false,
      error: 'البوت يحتاج صلاحية **Manage Expressions / Create Expressions** لإضافة ستيكرات للسيرفر.',
    };
  }

  const candidates: Array<{
    buffer?: Buffer;
    url?: string;
    title: string;
    origin: 'direct' | 'ai' | 'emoji.gg' | 'web';
    animatedHint?: boolean;
  }> = [];

  if (input.imageUrl && isSafePublicMediaUrl(input.imageUrl)) {
    candidates.push({
      url: input.imageUrl.trim(),
      title: input.name?.trim() || 'Sticker',
      origin: 'direct',
      animatedHint: /\.gif(\?|$)/i.test(input.imageUrl),
    });
  } else if (input.generateWithAi && (input.searchQuery || input.name)) {
    const prompt = `Clean Discord sticker illustration, bold expressive outline, transparent or clean minimal background, centered subject: ${
      input.searchQuery || input.name
    }`;
    const gen = await generateCustomImagePng(prompt, {
      userId: input.userId || guild.ownerId,
      guildId: guild.id,
      aspect: 'square',
    });
    if (gen.ok && gen.artifact) {
      candidates.push({
        buffer: gen.artifact.buffer,
        title: input.name?.trim() || input.searchQuery?.trim() || 'AI Sticker',
        origin: 'ai',
      });
    }
  }

  if (candidates.length === 0 && input.searchQuery?.trim()) {
    const q = input.searchQuery.trim();
    const webImgs = await searchGeneralWebImages(q, {
      animatedOnly: Boolean(input.animatedOnly),
      limit: 5,
      transparentPreferred: true,
    });
    for (const w of webImgs) {
      candidates.push({
        url: w.imageUrl,
        title: input.name?.trim() || q,
        origin: 'web',
        animatedHint: Boolean(input.animatedOnly) || /\.gif(\?|$)/i.test(w.imageUrl),
      });
    }

    const emojiMatches = await searchEmojiGg(q, {
      animatedOnly: Boolean(input.animatedOnly),
      limit: 4,
    });
    for (const em of emojiMatches) {
      candidates.push({
        url: em.image,
        title: input.name?.trim() || em.title,
        origin: 'emoji.gg',
        animatedHint: em.animated,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      error: 'لم أجد صورة مناسبة لتحويلها إلى ستيكر. أرفق صورة/ستيكر أو اكتب وصفاً للبحث أو التصميم.',
    };
  }

  const mappedTag = mapStickerTagToDiscordShortname(
    input.tags || input.searchQuery || input.name
  );
  const rawDesc = (input.description?.trim() || input.searchQuery?.trim() || 'Added via Tiro').slice(0, 100);
  const safeDesc = rawDesc.length >= 2 ? rawDesc : 'Added via Tiro';

  let lastErr = 'تعذر رفع الستيكر إلى السيرفر.';
  for (const cand of candidates) {
    try {
      let rawBuf = cand.buffer;
      let animatedHint = Boolean(cand.animatedHint);
      if (!rawBuf && cand.url) {
        const res = await fetch(cand.url, {
          headers: { 'User-Agent': 'Mozilla/5.0 StarViceDiscordBot/1.0' },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) {
          lastErr = `تعذر تحميل الصورة (HTTP ${res.status}).`;
          continue;
        }
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('svg')) {
          lastErr = 'الرابط لا يشير إلى صورة صالحة.';
          continue;
        }
        rawBuf = Buffer.from(await res.arrayBuffer());
        if (rawBuf.length < 150 || rawBuf.length > 10 * 1024 * 1024) {
          lastErr = 'حجم الصورة غير مناسب للستيكر.';
          continue;
        }
        if (ct.includes('gif')) animatedHint = true;
      }
      if (!rawBuf) continue;

      const converted = await convertImageBufferForDiscord(rawBuf, 'sticker', animatedHint);
      if (!converted || converted.buffer.length > DISCORD_MAX_STICKER_BYTES) {
        lastErr = 'تعذر تحويل الصورة إلى ستيكر ديسكورد بحجم 320x320 أقل من 512 KB.';
        continue;
      }

      const rawTitle = (input.name?.trim() || cand.title || 'Sticker').replace(/\s+/g, ' ').trim();
      const safeName = rawTitle.length >= 2 ? rawTitle.slice(0, 30) : `${rawTitle || 'st'}_1`;

      const created = await guild.stickers.create({
        file: {
          attachment: converted.buffer,
          name: 'sticker.png',
        },
        name: safeName,
        tags: mappedTag,
        description: safeDesc,
        reason: input.reason || `Added sticker via Tiro (${cand.origin})`,
      });

      return {
        ok: true,
        stickerId: created.id,
        name: created.name,
        tags: created.tags || mappedTag,
        url: created.url,
        sourceOrigin: cand.origin,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/maximum number of stickers/i.test(msg)) {
        return {
          ok: false,
          error: 'وصل السيرفر للحد الأقصى من الستيكرات المسموحة! احذف ستيكراً قديماً أو فعّل البوست.',
        };
      }
      lastErr = msg;
    }
  }

  return { ok: false, error: lastErr };
}

export async function listGuildStickers(guild: Guild) {
  const fetched = await guild.stickers.fetch().catch(() => guild.stickers.cache);
  return Array.from(fetched.values()).map((s) => ({
    id: s.id,
    name: s.name,
    tags: s.tags || null,
    url: s.url,
  }));
}

export async function deleteGuildSticker(
  guild: Guild,
  nameOrId: string
): Promise<{ ok: boolean; deletedName?: string; error?: string }> {
  const target = nameOrId.trim();
  if (!target) return { ok: false, error: 'حدد اسم أو ID الستيكر لحذفه.' };
  const list = await guild.stickers.fetch().catch(() => guild.stickers.cache);
  const found = Array.from(list.values()).find(
    (s) => s.id === target || s.name.toLowerCase() === target.toLowerCase() || s.name.toLowerCase().includes(target.toLowerCase())
  );
  if (!found) return { ok: false, error: `لم أجد ستيكر باسم «${target}» في السيرفر.` };
  const deletedName = found.name;
  await found.delete('Deleted via Tiro');
  return { ok: true, deletedName };
}
