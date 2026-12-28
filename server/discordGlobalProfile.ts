import type { Request } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { Routes, type Client, type Guild } from 'discord.js';
import { db, getSetting, setSetting, recordImageHistory } from './db.ts';
import { runUnifiedAi, stripLoneSurrogates, type ContentBlock } from './aiCascade.ts';
import { getDiscordClient, restartDiscordBot } from './discordBot.ts';
import { getLastGeneratedImage } from './discordStudio.ts';
import { isBotSleeping } from './discordUpgrades.ts';

const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max image upload
  fileFilter: (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('الملف المرفق ليس صورة صالحة.'));
    }
  },
});

export const uploadAvatarMiddleware = upload.single('avatar');

export {
  getBotMasterInfo,
  isCallerBotMaster,
  redactPrivateEmails,
  type BotMasterInfo,
} from './db.ts';

/**
 * Extract invite code from user text or URL.
 */
export function extractDiscordInviteCode(text: string): string | null {
  if (!text) return null;
  const match = text.match(
    /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([a-zA-Z0-9\-_]+)/i
  );
  if (match) return match[1];

  // If text is a clean alphanumeric slug that is not a numeric Snowflake ID
  const trimmed = text.trim();
  if (/^[a-zA-Z0-9\-_]{2,32}$/.test(trimmed) && !/^\d{16,22}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export interface ResolveImageOptions {
  source?: string | null;
  attachments?: Array<{ url: string; contentType?: string | null; name?: string | null }>;
  callerId: string;
  guild?: Guild | null;
  client?: Client | null;
  useLastGenerated?: boolean;
}

export interface ResolveImageResult {
  ok: boolean;
  buffer?: Buffer;
  description?: string;
  url?: string;
  error?: string;
}

/**
 * Resolves an image buffer from Discord server invites, user mentions, server IDs,
 * direct URLs, uploaded attachments, or recently generated artwork.
 */
export async function resolveImageBufferFromSource(
  options: ResolveImageOptions
): Promise<ResolveImageResult> {
  const { source, attachments, callerId, guild, client: inputClient, useLastGenerated } = options;
  const client = inputClient || getDiscordClient();
  const rawSource = (source || '').trim();

  // 1. Check for Discord invite link or code
  const inviteCode = extractDiscordInviteCode(rawSource);
  if (inviteCode) {
    try {
      const res = await fetch(`https://discord.com/api/v10/invites/${encodeURIComponent(inviteCode)}`);
      if (!res.ok) {
        if (res.status === 404) {
          return { ok: false, error: `رابط الدعوة المحدد (${inviteCode}) غير صالح أو منتهي الصلاحية.` };
        }
        return { ok: false, error: `فشل قراءة رابط الدعوة (رمز الاستجابة: ${res.status}).` };
      }
      const data = (await res.json()) as {
        guild?: { id?: string; name?: string; icon?: string | null };
      };
      if (!data.guild) {
        return { ok: false, error: 'رابط الدعوة هذا لا يعود لسيرفر ديسكورد.' };
      }
      if (!data.guild.icon) {
        return { ok: false, error: `سيرفر "${data.guild.name || inviteCode}" لا يملك صورة أو أيقونة خاصة به.` };
      }
      const iconExt = data.guild.icon.startsWith('a_') ? 'gif' : 'png';
      const iconUrl = `https://cdn.discordapp.com/icons/${data.guild.id}/${data.guild.icon}.${iconExt}?size=1024`;
      const imgRes = await fetch(iconUrl);
      if (!imgRes.ok) {
        return { ok: false, error: 'تعذر تنزيل أيقونة السيرفر من خوادم ديسكورد.' };
      }
      const arrayBuf = await imgRes.arrayBuffer();
      return {
        ok: true,
        buffer: Buffer.from(arrayBuf),
        description: `أيقونة سيرفر "${data.guild.name || inviteCode}"`,
        url: iconUrl,
      };
    } catch (err) {
      return {
        ok: false,
        error: `خطأ أثناء جلب صورة السيرفر من رابط الدعوة: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // 2. Check for User Mention or User ID to steal/copy avatar
  const userMentionMatch = rawSource.match(/<@!?(\d{17,21})>/) || rawSource.match(/^(\d{17,21})$/);
  if (userMentionMatch && client) {
    const targetUserId = userMentionMatch[1];
    try {
      const targetUser = await client.users.fetch(targetUserId);
      if (targetUser) {
        const avatarUrl = targetUser.displayAvatarURL({ size: 1024, extension: 'png' });
        const res = await fetch(avatarUrl);
        if (res.ok) {
          const arrayBuf = await res.arrayBuffer();
          return {
            ok: true,
            buffer: Buffer.from(arrayBuf),
            description: `صورة بروفايل @${targetUser.username}`,
            url: avatarUrl,
          };
        }
      }
    } catch {
      // Not a user or user not found, continue checking other options
    }
  }

  // 3. Check for another Guild ID where bot is present
  const guildIdMatch = rawSource.match(/^(\d{17,21})$/);
  if (guildIdMatch && client) {
    const targetGuild = client.guilds.cache.get(guildIdMatch[1]);
    if (targetGuild) {
      const iconUrl = targetGuild.iconURL({ size: 1024, extension: 'png' });
      if (iconUrl) {
        try {
          const res = await fetch(iconUrl);
          if (res.ok) {
            const arrayBuf = await res.arrayBuffer();
            return {
              ok: true,
              buffer: Buffer.from(arrayBuf),
              description: `أيقونة سيرفر "${targetGuild.name}"`,
              url: iconUrl,
            };
          }
        } catch {
          // Fall through
        }
      } else {
        return { ok: false, error: `سيرفر "${targetGuild.name}" لا يملك أيقونة مخصصة.` };
      }
    }
  }

  // 4. Check for direct HTTP/HTTPS image URL
  const directUrlMatch = rawSource.match(/https?:\/\/[^\s<>"']+/i);
  if (directUrlMatch) {
    const directUrl = directUrlMatch[0];
    try {
      const res = await fetch(directUrl);
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(directUrl)) {
          const arrayBuf = await res.arrayBuffer();
          return {
            ok: true,
            buffer: Buffer.from(arrayBuf),
            description: 'الصورة من الرابط المباشر',
            url: directUrl,
          };
        }
      }
    } catch {
      // Fall through
    }
  }

  // 5. Check for message attachment
  const imgAttachment = attachments?.find(
    (a) => (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(a.name || '')
  );
  if (imgAttachment?.url) {
    try {
      const res = await fetch(imgAttachment.url);
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        return {
          ok: true,
          buffer: Buffer.from(arrayBuf),
          description: `الصورة المرفقة (${imgAttachment.name || 'image'})`,
          url: imgAttachment.url,
        };
      }
    } catch {
      // Fall through
    }
  }

  // 6. Check for recently generated image
  if (useLastGenerated || (!rawSource && !imgAttachment)) {
    const lastArt = getLastGeneratedImage(callerId, guild?.id);
    if (lastArt) {
      return {
        ok: true,
        buffer: lastArt.buffer,
        description: `آخر صورة صممها تيرو (${lastArt.filename})`,
      };
    }
    if (useLastGenerated) {
      return { ok: false, error: 'لم أجد صورة تم تصميمها مؤخراً — اطلب مني صناعة صورة أولاً.' };
    }
  }

  return {
    ok: false,
    error: 'لم أتمكن من العثور على صورة صالحة. يرجى إرفاق صورة، أو وضع رابط دعوة سيرفر، أو رابط صورة مباشر.',
  };
}

export async function setGlobalBotAvatar(
  avatarBuffer: Buffer,
  appliedBy = 'system',
  options?: { skipHistory?: boolean }
): Promise<{ ok: boolean; error?: string; avatarUrl?: string }> {
  const client = getDiscordClient();
  if (!client || !client.user) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }
  try {
    if (!options?.skipHistory) {
      const prevAvatar = client.user.displayAvatarURL({ size: 1024, extension: 'png' }) || getSetting('global_bot_avatar') || '';
      if (prevAvatar) {
        recordImageHistory('bot_global_avatar', 'global', prevAvatar, 'صورة بروفايل البوت السابقة', appliedBy);
      }
    }
    await client.user.setAvatar(avatarBuffer);
    const dataUri = `data:image/png;base64,${avatarBuffer.toString('base64')}`;
    setSetting('global_bot_avatar', dataUri);
    setSetting('bot_self_visual_desc_cache', '');
    if (!options?.skipHistory) {
      recordImageHistory('bot_global_avatar', 'global', dataUri, 'صورة بروفايل البوت الجديدة', appliedBy);
    }
    const currentAvatar = client.user.displayAvatarURL({ size: 512, extension: 'png' });
    return { ok: true, avatarUrl: currentAvatar };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.toLowerCase().includes('fast') || msg.toLowerCase().includes('rate limit')) {
      return {
        ok: false,
        error: 'ديسكورد يفرض حداً مؤقتاً لتغيير صورة بروفايل البوت (مرتان كل 10 دقائق تقريباً). يرجى الانتظار بضع دقائق ثم المحاولة.',
      };
    }
    return { ok: false, error: `فشل تحديث صورة بروفايل البوت: ${msg}` };
  }
}

export async function setGlobalBotBanner(
  bannerBuffer: Buffer | null,
  appliedBy = 'system'
): Promise<{ ok: boolean; error?: string }> {
  const client = getDiscordClient();
  if (!client || !client.user) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }
  try {
    const body = bannerBuffer
      ? { banner: bufferToDataUri(bannerBuffer) }
      : { banner: null };
    await client.rest.patch(Routes.user('@me'), { body });
    if (bannerBuffer) {
      setSetting('global_bot_banner', `set_by:${appliedBy}:${Date.now()}`);
    } else {
      setSetting('global_bot_banner', '');
    }
    setSetting('bot_self_visual_desc_cache', '');
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('fast')) {
      return {
        ok: false,
        error: 'ديسكورد يفرض حداً مؤقتاً لتغيير بنر البوت. انتظر بضع دقائق وحاول مرة أخرى.',
      };
    }
    return { ok: false, error: `فشل تحديث بنر البوت: ${msg}` };
  }
}

export type BotPresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type BotActivityKind = 'playing' | 'streaming' | 'watching' | 'listening' | 'competing' | 'custom';

const ACTIVITY_TYPE_MAP: Record<BotActivityKind | 'streaming', number> = {
  playing: 0,
  streaming: 1,
  listening: 2,
  watching: 3,
  custom: 4,
  competing: 5,
};

export function setGlobalBotPresence(input: {
  status?: BotPresenceStatus;
  activityText?: string | null;
  activityType?: BotActivityKind;
  activityUrl?: string | null;
  isMobile?: boolean;
}): { ok: boolean; error?: string; status?: BotPresenceStatus; activityText?: string } {
  const client = getDiscordClient();
  if (!client || !client.user) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }

  if (input.isMobile !== undefined) {
    const prevMobile = getSetting('global_bot_mobile_mode') === 'true';
    const newMobile = Boolean(input.isMobile);
    setSetting('global_bot_mobile_mode', newMobile ? 'true' : 'false');
    if (prevMobile !== newMobile) {
      void restartDiscordBot().catch(() => {});
    }
  }

  const savedStatus = (getSetting('global_bot_status') || 'online') as BotPresenceStatus;
  const status: BotPresenceStatus =
    input.status && ['online', 'idle', 'dnd', 'invisible'].includes(input.status)
      ? input.status
      : savedStatus;

  let activityType: BotActivityKind =
    input.activityType && input.activityType in ACTIVITY_TYPE_MAP
      ? input.activityType
      : ((getSetting('global_bot_activity_type') || 'custom') as BotActivityKind);

  let activityText =
    input.activityText !== undefined
      ? (input.activityText || '').trim().slice(0, 128)
      : getSetting('global_bot_activity_text') || '';

  const rawUrl = (input.activityUrl || '').trim();
  const twitchUrlMatch =
    rawUrl.match(/(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([a-zA-Z0-9_]+)/i) ||
    activityText.match(/(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([a-zA-Z0-9_]+)/i);

  let finalActivityUrl: string | undefined = undefined;
  if (twitchUrlMatch) {
    finalActivityUrl = `https://www.twitch.tv/${twitchUrlMatch[1]}`;
    if (!activityText || activityText.startsWith('http')) {
      activityText = twitchUrlMatch[1];
    }
  } else if (rawUrl) {
    finalActivityUrl = rawUrl;
  }

  const isStreaming = Boolean(finalActivityUrl) || activityType === 'streaming';
  const finalType: BotActivityKind = isStreaming ? 'streaming' : activityType;
  if (isStreaming && !finalActivityUrl) {
    finalActivityUrl = 'https://www.twitch.tv/starvice';
  }
  if (isStreaming && !activityText) {
    activityText = 'بث مباشر • STAR VICE';
  }
  const effectiveStatus: BotPresenceStatus =
    isStreaming && (status === 'invisible' || !input.status) ? 'online' : status;

  const activities = activityText
    ? [
        finalType === 'custom'
          ? { name: activityText, state: activityText, type: ACTIVITY_TYPE_MAP.custom }
          : {
              name: activityText,
              type: ACTIVITY_TYPE_MAP[finalType as BotActivityKind | 'streaming'] ?? 0,
              ...(finalActivityUrl ? { url: finalActivityUrl } : {}),
            },
      ]
    : [];

  try {
    client.user.setPresence({ status: effectiveStatus, activities });
    setSetting('global_bot_status', effectiveStatus);
    setSetting('global_bot_activity_type', finalType);
    setSetting('global_bot_activity_text', activityText);
    setSetting('global_bot_activity_url', finalActivityUrl || '');
    const mobileChanged = input.isMobile !== undefined;
    return {
      ok: true,
      status: effectiveStatus,
      activityText,
      ...(mobileChanged
        ? {
            note: 'تم تفعيل وضع الجوال (علامة الهاتف 📱) وإعادة اتصال البوت بالديسكورد بنجاح.',
          }
        : {}),
    };
  } catch (err) {
    return {
      ok: false,
      error: `فشل تحديث حالة البوت: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function restoreGlobalBotPresence(readyClient: Client<true>): void {
  try {
    if (isBotSleeping()) {
      readyClient.user.setPresence({ status: 'invisible', activities: [] });
      return;
    }
    const status = (getSetting('global_bot_status') || 'online') as BotPresenceStatus;
    const activityType = (getSetting('global_bot_activity_type') || 'custom') as BotActivityKind;
    const activityText = (getSetting('global_bot_activity_text') || '').trim();
    const activityUrl = (getSetting('global_bot_activity_url') || '').trim();
    const isStreaming = activityType === 'streaming' || Boolean(activityUrl);

    const activities = activityText
      ? [
          activityType === 'custom'
            ? { name: activityText, state: activityText, type: ACTIVITY_TYPE_MAP.custom }
            : {
                name: activityText,
                type: ACTIVITY_TYPE_MAP[isStreaming ? 'streaming' : activityType] ?? 0,
                ...(activityUrl ? { url: activityUrl } : {}),
              },
        ]
      : [];
    readyClient.user.setPresence({
      status: ['online', 'idle', 'dnd', 'invisible'].includes(status) ? status : 'online',
      activities,
    });
  } catch {
    // non-fatal
  }
}

export async function updateGlobalBotIdentity(input: {
  username?: string;
  avatarBuffer?: Buffer;
  bannerBuffer?: Buffer | null;
  bio?: string;
  status?: BotPresenceStatus;
  activityText?: string | null;
  activityType?: BotActivityKind;
}): Promise<{ ok: boolean; error?: string; username?: string; avatarUrl?: string; updatedFields?: string[] }> {
  const client = getDiscordClient();
  if (!client || !client.user) {
    return { ok: false, error: 'بوت ديسكورد غير متصل حالياً.' };
  }

  const updatedFields: string[] = [];
  const user = client.user;

  if (typeof input.username === 'string' && input.username.trim()) {
    const newName = input.username.trim().slice(0, 32);
    try {
      await user.setUsername(newName);
      setSetting('global_bot_username', newName);
      updatedFields.push('الاسم (username)');
    } catch (err) {
      return {
        ok: false,
        error: `فشل تغيير اسم البوت في ديسكورد: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (input.avatarBuffer && input.avatarBuffer.length > 0) {
    const avatarRes = await setGlobalBotAvatar(input.avatarBuffer);
    if (!avatarRes.ok) {
      return { ok: false, error: avatarRes.error };
    }
    updatedFields.push('صورة البروفايل (avatar)');
  }

  if (input.bannerBuffer !== undefined) {
    const bannerRes = await setGlobalBotBanner(input.bannerBuffer);
    if (!bannerRes.ok) {
      return { ok: false, error: bannerRes.error };
    }
    updatedFields.push(input.bannerBuffer ? 'بنر البروفايل (banner)' : 'إزالة بنر البروفايل');
  }

  if (typeof input.bio === 'string') {
    const bio = input.bio.trim().slice(0, 400);
    try {
      await client.rest.patch(Routes.currentApplication(), {
        body: { description: bio },
      });
    } catch (err) {
      return {
        ok: false,
        error: `فشل تحديث بايو البوت في ديسكورد: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    setSetting('global_bot_bio', bio);
    updatedFields.push('البايو (bio / About Me)');
  }

  if (input.status !== undefined || input.activityText !== undefined || input.activityType !== undefined) {
    const presRes = setGlobalBotPresence({
      status: input.status,
      activityText: input.activityText,
      activityType: input.activityType,
    });
    if (!presRes.ok) {
      return { ok: false, error: presRes.error };
    }
    updatedFields.push('حالة البروفايل (status/activity)');
  }

  if (updatedFields.length === 0) {
    return { ok: false, error: 'لم يتم إرسال أي تغييرات لبروفايل البوت.' };
  }

  const currentAvatar = user.displayAvatarURL({ size: 512, extension: 'png' }) || getSetting('global_bot_avatar') || '';
  return {
    ok: true,
    username: user.username,
    avatarUrl: currentAvatar,
    updatedFields,
  };
}

export function getGlobalBotIdentityInfo(): {
  username: string;
  avatarUrl: string;
  bio: string;
  status: string;
  activityText: string;
} {
  const client = getDiscordClient();
  const user = client?.user;
  return {
    username: user?.username || getSetting('global_bot_username') || 'Tiro',
    avatarUrl: user?.displayAvatarURL({ size: 512, extension: 'png' }) || getSetting('global_bot_avatar') || '',
    bio: getSetting('global_bot_bio') || 'STAR VICE AI Assistant',
    status: getSetting('global_bot_status') || 'online',
    activityText: getSetting('global_bot_activity_text') || '',
  };
}

export function bufferToDataUri(buffer: Buffer): string {
  let mime = 'image/png';
  if (buffer.length > 3 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    mime = 'image/gif';
  } else if (buffer.length > 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    mime = 'image/jpeg';
  } else if (
    buffer.length > 11 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    mime = 'image/webp';
  }
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

export async function setPerGuildBotProfile(input: {
  guildId: string;
  avatarBuffer?: Buffer | null;
  clearAvatar?: boolean;
  bannerBuffer?: Buffer | null;
  nick?: string | null;
  bio?: string | null;
}): Promise<{
  ok: boolean;
  error?: string;
  guildName?: string;
  avatarUrl?: string | null;
  nick?: string | null;
  updatedFields: string[];
}> {
  const client = getDiscordClient();
  if (!client || !client.isReady()) {
    return { ok: false, updatedFields: [], error: 'بوت ديسكورد غير متصل حالياً.' };
  }
  const guild = client.guilds.cache.get(input.guildId) ?? (await client.guilds.fetch(input.guildId).catch(() => null));
  if (!guild) {
    return { ok: false, updatedFields: [], error: 'السيرفر غير موجود أو البوت غير مضاف إليه.' };
  }

  const payload: Record<string, string | null> = {};
  const updatedFields: string[] = [];

  if (input.clearAvatar) {
    payload.avatar = null;
    updatedFields.push('إزالة الصورة الخاصة بالسيرفر والعودة للافتراضية');
  } else if (input.avatarBuffer && input.avatarBuffer.length > 0) {
    payload.avatar = bufferToDataUri(input.avatarBuffer);
    updatedFields.push('صورة البوت في هذا السيرفر فقط');
  }

  if (input.bannerBuffer && input.bannerBuffer.length > 0) {
    payload.banner = bufferToDataUri(input.bannerBuffer);
    updatedFields.push('بنر البوت في هذا السيرفر فقط');
  }

  if (input.nick !== undefined) {
    payload.nick = input.nick ? input.nick.trim().slice(0, 32) : null;
    updatedFields.push(`لقب البوت: ${input.nick || 'الاسم الافتراضي'}`);
  }

  if (input.bio !== undefined) {
    payload.bio = input.bio ? input.bio.trim().slice(0, 190) : null;
    updatedFields.push('بايو البوت في السيرفر');
  }

  if (Object.keys(payload).length === 0) {
    return { ok: false, updatedFields: [], error: 'لم يتم تحديد أي حقول لتحديثها.' };
  }

  try {
    await client.rest.patch(Routes.guildMember(guild.id, '@me'), { body: payload });

    if (input.clearAvatar) {
      db.prepare('UPDATE discord_guild_settings SET bot_guild_avatar_url = "" WHERE guild_id = ?').run(guild.id);
    } else if (input.avatarBuffer && input.avatarBuffer.length > 0) {
      const dataUri = bufferToDataUri(input.avatarBuffer);
      db.prepare('UPDATE discord_guild_settings SET bot_guild_avatar_url = ? WHERE guild_id = ?').run(dataUri, guild.id);
    }
    if (input.nick !== undefined) {
      db.prepare('UPDATE discord_guild_settings SET bot_nickname = ? WHERE guild_id = ?').run(input.nick || '', guild.id);
    }

    return {
      ok: true,
      guildName: guild.name,
      avatarUrl: payload.avatar,
      nick: payload.nick,
      updatedFields,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      updatedFields,
      error: `تعذر تحديث البروفايل في السيرفر: ${msg}`,
    };
  }
}

// ── Bot Self-Vision (Tiro sees his own Avatar, Banner & Visual Persona) ──────

let cachedBotBannerUrl: string | null = null;
let cachedBotBannerFetchedAt = 0;

async function classifyDominantColorsAr(buf: Buffer): Promise<string> {
  try {
    const { channels, dominant } = await sharp(buf).stats();
    const r = dominant?.r ?? Math.round(channels[0]?.mean ?? 128);
    const g = dominant?.g ?? Math.round(channels[1]?.mean ?? 128);
    const b = dominant?.b ?? Math.round(channels[2]?.mean ?? 128);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;

    const shade = brightness < 55 ? 'داكن جداً / أسود' : brightness < 110 ? 'غامق' : brightness > 205 ? 'أبيض / فاتح جداً' : 'متوسط الإضاءة';
    let hueName = 'رمادي/محايد';
    if (sat >= 0.18) {
      if (r >= g && r >= b) hueName = g > b + 35 ? 'أصفر/ذهبي/برتقالي' : b > g + 20 ? 'وردي/أرجواني' : 'أحمر';
      else if (g >= r && g >= b) hueName = b > r + 25 ? 'تركواز/سماوي' : 'أخضر';
      else hueName = r > g + 25 ? 'بنفسجي' : 'أزرق';
    }
    return `${hueName} (${shade})`;
  } catch {
    return '';
  }
}

export async function getBotSelfVisualProfile(params: {
  client: Client;
  guild?: Guild | null;
  includeVisionBlocks?: boolean;
}): Promise<{
  summaryText: string;
  blocks: ContentBlock[];
  avatarUrl: string | null;
  bannerUrl: string | null;
}> {
  const { client, guild, includeVisionBlocks } = params;
  if (!client.user) {
    return { summaryText: '', blocks: [], avatarUrl: null, bannerUrl: null };
  }

  const guildAvatar = guild?.members.me?.avatarURL({ size: 512, extension: 'png' }) || null;
  const globalAvatar = client.user.displayAvatarURL({ size: 512, extension: 'png' }) || null;
  const avatarUrl = guildAvatar || globalAvatar;

  if (Date.now() - cachedBotBannerFetchedAt > 5 * 60_000) {
    try {
      const fetchedSelf = await client.user.fetch(true);
      cachedBotBannerUrl = fetchedSelf.bannerURL({ size: 1024, extension: 'png' }) || null;
    } catch {
      cachedBotBannerUrl = client.user.bannerURL({ size: 1024, extension: 'png' }) || null;
    }
    cachedBotBannerFetchedAt = Date.now();
  }
  const bannerUrl = cachedBotBannerUrl;

  const cacheKey = `${avatarUrl || 'none'}|${bannerUrl || 'none'}`;
  const rawCache = getSetting('bot_self_visual_desc_cache') || '';
  let parsedCache: { key?: string; desc?: string } = {};
  try {
    if (rawCache) parsedCache = JSON.parse(rawCache) as { key?: string; desc?: string };
  } catch {
    parsedCache = {};
  }

  const blocks: ContentBlock[] = [];
  let avatarBuf: Buffer | null = null;
  let bannerBuf: Buffer | null = null;

  const needFetchBuffers = Boolean(includeVisionBlocks) || parsedCache.key !== cacheKey;
  if (needFetchBuffers) {
    const [aRes, bRes] = await Promise.all([
      avatarUrl ? fetch(avatarUrl, { signal: AbortSignal.timeout(4500) }).catch(() => null) : Promise.resolve(null),
      bannerUrl ? fetch(bannerUrl, { signal: AbortSignal.timeout(4500) }).catch(() => null) : Promise.resolve(null),
    ]);
    if (aRes?.ok) {
      avatarBuf = Buffer.from(await aRes.arrayBuffer());
    }
    if (bRes?.ok) {
      bannerBuf = Buffer.from(await bRes.arrayBuffer());
    }
  }

  if (includeVisionBlocks) {
    if (avatarBuf && avatarBuf.length > 0) {
      blocks.push({
        type: 'image',
        mime_type: 'image/png',
        data: avatarBuf.toString('base64'),
      });
    }
    if (bannerBuf && bannerBuf.length > 0) {
      blocks.push({
        type: 'image',
        mime_type: 'image/png',
        data: bannerBuf.toString('base64'),
      });
    }
  }

  let visualDescription = parsedCache.key === cacheKey ? (parsedCache.desc || '') : '';
  if (!visualDescription && (avatarBuf || bannerBuf)) {
    const avTone = avatarBuf ? await classifyDominantColorsAr(avatarBuf) : '';
    const bnTone = bannerBuf ? await classifyDominantColorsAr(bannerBuf) : '';
    try {
      const visionBlocks: ContentBlock[] = [];
      if (avatarBuf) visionBlocks.push({ type: 'image', mime_type: 'image/png', data: avatarBuf.toString('base64') });
      if (bannerBuf) visionBlocks.push({ type: 'image', mime_type: 'image/png', data: bannerBuf.toString('base64') });
      visionBlocks.push({
        type: 'text',
        text: `Describe TIRO's own Discord profile appearance concisely in Arabic (2 short sentences max):
1) Image 1 is TIRO's Avatar (dominant color signal: ${avTone || 'unknown'}): describe who/what is in the picture, main colors (e.g. black/white/blue/dark/light), vibe/style.
2) ${bannerBuf ? `Image 2 is TIRO's Banner (dominant color signal: ${bnTone || 'unknown'}): describe the banner image & colors.` : 'No banner set.'}`,
      });
      const aiRes = await runUnifiedAi({
        providerOrder: ['gemini', 'openai', 'grok'],
        startGeminiModel: 'gemini-3.5-flash-lite',
        thinking_level: 'low',
        input: visionBlocks,
        timeoutMs: 12_000,
      });
      const cleaned = stripLoneSurrogates(aiRes.output_text || '').replace(/\s+/g, ' ').trim();
      if (cleaned) {
        visualDescription = cleaned.slice(0, 420);
        setSetting('bot_self_visual_desc_cache', JSON.stringify({ key: cacheKey, desc: visualDescription }));
      }
    } catch {
      const fallbackParts = [
        avTone ? `صورتي الشخصية يغلب عليها اللون ${avTone}` : '',
        bnTone ? `والبنر يغلب عليه اللون ${bnTone}` : !bannerUrl ? 'ولا يوجد بنر موضوع حالياً' : '',
      ].filter(Boolean);
      visualDescription = fallbackParts.join('، ');
    }
  }

  const summaryText = visualDescription
    ? `\nBotSelfVisualIdentity (YOU CAN SEE YOUR OWN CURRENT AVATAR & BANNER — adopt their colors, character vibe & details naturally when asked about yourself, e.g. if your avatar/banner is black, white, anime, dark, cyberpunk, etc.):\n${visualDescription}${avatarUrl ? ` | AvatarSet=YES` : ''}${bannerUrl ? ` | BannerSet=YES` : ' | BannerSet=NO'}`
    : '';

  return { summaryText, blocks, avatarUrl, bannerUrl };
}

