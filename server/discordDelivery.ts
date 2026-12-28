import type { Express, Request, Response } from 'express';
import { ChannelType } from 'discord.js';
import { getDiscordClient } from './discordBot.ts';

export interface DiscordTargetChannel {
  id: string;
  label: string;
  guildId: string;
  guildName: string;
  kind: 'guild' | 'dm';
}

export function listDiscordDeliveryTargets(): {
  connected: boolean;
  botUsername: string;
  targets: DiscordTargetChannel[];
} {
  const client = getDiscordClient();
  if (!client || !client.isReady()) {
    return { connected: false, botUsername: '', targets: [] };
  }

  const targets: DiscordTargetChannel[] = [];
  for (const guild of client.guilds.cache.values()) {
    const textChannels = guild.channels.cache
      .filter(
        (ch) =>
          ch.type === ChannelType.GuildText ||
          ch.type === ChannelType.GuildAnnouncement
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const ch of textChannels.values()) {
      targets.push({
        id: ch.id,
        label: `#${ch.name} (${guild.name})`,
        guildId: guild.id,
        guildName: guild.name,
        kind: 'guild',
      });
    }
  }

  // Include cached DM channels if any
  for (const ch of client.channels.cache.values()) {
    if (ch.type === ChannelType.DM && 'recipient' in ch && ch.recipient) {
      targets.push({
        id: ch.id,
        label: `DM · ${ch.recipient.username}`,
        guildId: 'dm',
        guildName: 'الرسائل الخاصة',
        kind: 'dm',
      });
    }
  }

  return {
    connected: true,
    botUsername: client.user?.username || 'Tiro',
    targets: targets.slice(0, 80),
  };
}

export async function sendAssetToDiscordTarget(params: {
  channelId?: string;
  dmUserId?: string;
  content: string;
  file?: {
    buffer: Buffer;
    filename: string;
  };
}): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const client = getDiscordClient();
  if (!client || !client.isReady()) {
    return {
      ok: false,
      error: 'بوت ديسكورد غير متصل حالياً على الخادم.',
    };
  }

  const rawChannel = String(params.channelId || '').trim();
  const explicitDmUser =
    String(params.dmUserId || '').trim() ||
    (rawChannel.startsWith('dm:') ? rawChannel.slice(3).trim() : '');

  if (explicitDmUser) {
    try {
      const user = await client.users.fetch(explicitDmUser);
      const dm = await user.createDM();
      const canAttach = Boolean(params.file && params.file.buffer.length <= 9.4 * 1024 * 1024);
      const sent = await dm.send({
        content: params.content.slice(0, 1950),
        files:
          canAttach && params.file
            ? [{ attachment: params.file.buffer, name: params.file.filename }]
            : [],
      });
      return { ok: true, messageId: sent.id };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Discord DM error');
      return { ok: false, error: `تعذر الإرسال في الخاص: ${msg.slice(0, 140)}` };
    }
  }

  const cleanChannelId = rawChannel;
  if (!cleanChannelId) {
    return { ok: false, error: 'اختر قناة ديسكورد للإرسال.' };
  }

  try {
    const ch =
      client.channels.cache.get(cleanChannelId) ??
      (await client.channels.fetch(cleanChannelId).catch(() => null));
    if (!ch || !ch.isTextBased() || !('send' in ch) || typeof ch.send !== 'function') {
      return { ok: false, error: 'القناة المحددة غير متاحة أو لا تقبل الرسائل النصية.' };
    }

    const canAttach = Boolean(params.file && params.file.buffer.length <= 9.4 * 1024 * 1024);
    const sent = await ch.send({
      content: params.content.slice(0, 1950),
      files:
        canAttach && params.file
          ? [{ attachment: params.file.buffer, name: params.file.filename }]
          : [],
    });
    return { ok: true, messageId: sent.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? 'Discord send error');
    return { ok: false, error: `تعذر الإرسال إلى ديسكورد: ${msg.slice(0, 140)}` };
  }
}

export function registerDiscordDeliveryRoutes(app: Express): void {
  app.get('/api/discord-delivery/targets', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, ...listDiscordDeliveryTargets() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list Discord targets';
      res.status(500).json({ ok: false, error: msg, connected: false, targets: [] });
    }
  });
}
