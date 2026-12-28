import sharp from 'sharp';
import type { Client, TextBasedChannel } from 'discord.js';
import { db } from './db.ts';

export interface ScreenshotEntry {
  messageId?: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  roleColor?: string;
  content: string;
  oldContent?: string;
  timestampIso: string;
  channelName?: string;
  badge?: 'PROOF' | 'DELETED' | 'EDITED';
  attachmentNames?: string[];
}

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text: string, maxCharsPerLine = 66, maxLines = 10): string[] {
  const clean = (text || '').replace(/\r/g, '').trim() || '(رسالة بدون نص)';
  const rawParagraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length < maxLines) lines.push('');
      continue;
    }
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (candidate.length > maxCharsPerLine) {
        if (current) lines.push(current);
        if (w.length > maxCharsPerLine) {
          for (let i = 0; i < w.length; i += maxCharsPerLine) {
            if (lines.length >= maxLines) break;
            lines.push(w.slice(i, i + maxCharsPerLine));
          }
          current = '';
        } else {
          current = w;
        }
      } else {
        current = candidate;
      }
      if (lines.length >= maxLines) break;
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.length > 0 ? lines.slice(0, maxLines) : ['(رسالة بدون نص)'];
}

function formatDiscordLikeTimestamp(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Africa/Algiers',
    })
      .format(d)
      .replace(',', '');
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

async function fetchCircularAvatarPng(url: string | null | undefined, size = 44): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const rawBuf = Buffer.from(await res.arrayBuffer());
    const circleMask = Buffer.from(
      `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`
    );
    return await sharp(rawBuf)
      .resize(size, size, { fit: 'cover' })
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

export async function renderDiscordMessagesScreenshotPng(params: {
  channelName: string;
  serverName?: string;
  titleNote?: string;
  entries: ScreenshotEntry[];
}): Promise<Buffer> {
  const width = 940;
  const headerH = 62;
  const footerH = 38;
  const sidePad = 24;
  const avatarSize = 44;
  const rowGap = 14;
  const entries = params.entries.slice(0, 8);

  const prepared = entries.map((e) => {
    const mainLines = wrapTextLines(e.content, 64, 9);
    const oldLines = e.oldContent ? wrapTextLines(`الأصل قبل التعديل: ${e.oldContent}`, 60, 4) : [];
    const attLine =
      e.attachmentNames && e.attachmentNames.length > 0
        ? `📎 مرفقات: ${e.attachmentNames.slice(0, 3).join(' • ')}`
        : '';
    const blockH =
      34 + // author row
      mainLines.length * 24 +
      (oldLines.length > 0 ? oldLines.length * 21 + 16 : 0) +
      (attLine ? 24 : 0) +
      18;
    return { entry: e, mainLines, oldLines, attLine, blockH };
  });

  const totalBodyH = prepared.reduce((sum, p) => sum + p.blockH + rowGap, 16);
  const totalH = Math.max(200, headerH + totalBodyH + footerH);

  // Fetch avatars in parallel
  const avatarMap = new Map<string, Buffer | null>();
  await Promise.all(
    Array.from(new Set(entries.map((e) => e.authorAvatarUrl || ''))).map(async (url) => {
      if (!url) return;
      avatarMap.set(url, await fetchCircularAvatarPng(url, avatarSize));
    })
  );

  const composites: Array<{ input: Buffer; left: number; top: number }> = [];
  const rowSvgChunks: string[] = [];

  let cursorY = headerH + 14;
  for (const item of prepared) {
    const { entry, mainLines, oldLines, attLine, blockH } = item;
    const avatarX = sidePad;
    const avatarY = cursorY + 4;
    const textLeft = sidePad + avatarSize + 16;
    const textRight = width - sidePad - 12;

    const avBuf = entry.authorAvatarUrl ? avatarMap.get(entry.authorAvatarUrl) || null : null;
    if (avBuf) {
      composites.push({ input: avBuf, left: avatarX, top: avatarY });
    } else {
      const letter = escapeXml((entry.authorName || '?').trim().slice(0, 1).toUpperCase());
      rowSvgChunks.push(`
        <circle cx="${avatarX + avatarSize / 2}" cy="${avatarY + avatarSize / 2}" r="${avatarSize / 2}" fill="#5865f2" />
        <text x="${avatarX + avatarSize / 2}" y="${avatarY + avatarSize / 2 + 6}" text-anchor="middle" fill="#ffffff" font-family="Noto Kufi Arabic, Noto Sans, DejaVu Sans, sans-serif" font-size="18" font-weight="700">${letter}</text>
      `);
    }

    const nameColor = entry.roleColor && /^#[0-9a-f]{6}$/i.test(entry.roleColor) ? entry.roleColor : '#f2f3f5';
    const timeStr = escapeXml(formatDiscordLikeTimestamp(entry.timestampIso));
    const safeName = escapeXml(entry.authorName.slice(0, 36));
    const badgeColor =
      entry.badge === 'DELETED'
        ? '#ed4245'
        : entry.badge === 'EDITED'
          ? '#faa61a'
          : '#5865f2';
    const badgeLabel =
      entry.badge === 'DELETED'
        ? 'محذوفة'
        : entry.badge === 'EDITED'
          ? 'معدّلة'
          : 'دليل موثق';

    rowSvgChunks.push(`
      <rect x="${sidePad - 8}" y="${cursorY - 4}" width="${width - (sidePad - 8) * 2}" height="${blockH}" rx="10" fill="${entry.badge ? '#2b2d31' : 'rgba(255,255,255,0.02)'}" stroke="${entry.badge === 'DELETED' ? 'rgba(237,66,69,0.45)' : entry.badge === 'PROOF' ? 'rgba(88,101,242,0.45)' : 'rgba(255,255,255,0.05)'}" stroke-width="1" />
      <text x="${textLeft}" y="${cursorY + 21}" fill="${nameColor}" font-family="Noto Kufi Arabic, Noto Sans, DejaVu Sans, sans-serif" font-size="17" font-weight="700">${safeName}</text>
      <text x="${textLeft + Math.min(340, Math.max(95, entry.authorName.length * 10 + 18))}" y="${cursorY + 21}" fill="#949ba4" font-family="Noto Sans, DejaVu Sans, sans-serif" font-size="12.5">${timeStr}</text>
      ${
        entry.badge
          ? `<rect x="${width - sidePad - 102}" y="${cursorY + 5}" width="88" height="22" rx="6" fill="${badgeColor}" />
             <text x="${width - sidePad - 58}" y="${cursorY + 20}" text-anchor="middle" fill="#ffffff" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="11.5" font-weight="700">${badgeLabel}</text>`
          : ''
      }
    `);

    let lineY = cursorY + 48;
    for (const line of mainLines) {
      const isRtl = hasArabicChars(line);
      rowSvgChunks.push(
        isRtl
          ? `<text x="${textRight}" y="${lineY}" text-anchor="end" direction="rtl" fill="#dbdee1" font-family="Noto Kufi Arabic, Noto Naskh Arabic, Noto Sans, sans-serif" font-size="16">${escapeXml(line)}</text>`
          : `<text x="${textLeft}" y="${lineY}" fill="#dbdee1" font-family="Noto Sans, DejaVu Sans, sans-serif" font-size="16">${escapeXml(line)}</text>`
      );
      lineY += 24;
    }

    if (oldLines.length > 0) {
      const boxH = oldLines.length * 21 + 10;
      rowSvgChunks.push(
        `<rect x="${textLeft}" y="${lineY - 12}" width="${width - textLeft - sidePad - 14}" height="${boxH}" rx="6" fill="rgba(250,166,26,0.09)" stroke="rgba(250,166,26,0.35)" stroke-width="1" />`
      );
      for (const ol of oldLines) {
        const isRtl = hasArabicChars(ol);
        rowSvgChunks.push(
          isRtl
            ? `<text x="${textRight - 10}" y="${lineY + 6}" text-anchor="end" direction="rtl" fill="#fcd34d" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="13.5">${escapeXml(ol)}</text>`
            : `<text x="${textLeft + 10}" y="${lineY + 6}" fill="#fcd34d" font-family="Noto Sans, sans-serif" font-size="13.5">${escapeXml(ol)}</text>`
        );
        lineY += 21;
      }
      lineY += 10;
    }

    if (attLine) {
      rowSvgChunks.push(
        `<text x="${textRight}" y="${lineY}" text-anchor="end" direction="rtl" fill="#93c5fd" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="13.5">${escapeXml(attLine)}</text>`
      );
    }

    cursorY += blockH + rowGap;
  }

  const safeChannel = escapeXml(params.channelName.replace(/^#/, '') || 'chat');
  const safeServer = escapeXml(params.serverName || 'Discord');
  const safeTitleNote = escapeXml(params.titleNote || 'لقطة سجل محادثة موثقة');

  const svg = `
<svg width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${width}" height="${totalH}" rx="14" fill="#313338" />
  <rect width="${width}" height="${headerH}" fill="#2b2d31" />
  <line x1="0" y1="${headerH}" x2="${width}" y2="${headerH}" stroke="#1e1f22" stroke-width="2" />
  <text x="${sidePad}" y="38" fill="#80848e" font-family="Noto Sans, DejaVu Sans, sans-serif" font-size="24" font-weight="700">#</text>
  <text x="${sidePad + 24}" y="37" fill="#f2f3f5" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="18" font-weight="700">${safeChannel}</text>
  <text x="${width - sidePad}" y="36" text-anchor="end" direction="rtl" fill="#b5bac1" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="13.5">${safeServer} • ${safeTitleNote}</text>

  ${rowSvgChunks.join('\n')}

  <rect x="0" y="${totalH - footerH}" width="${width}" height="${footerH}" fill="#232428" />
  <text x="${sidePad}" y="${totalH - 14}" fill="#949ba4" font-family="Noto Sans, sans-serif" font-size="12">STAR VICE • TIRO Evidence Capture</text>
  <text x="${width - sidePad}" y="${totalH - 14}" text-anchor="end" direction="rtl" fill="#949ba4" font-family="Noto Kufi Arabic, Noto Sans, sans-serif" font-size="12">توثيق تلقائي من السجل والشات</text>
</svg>`;

  const baseBuf = await sharp(Buffer.from(svg)).png().toBuffer();
  if (composites.length === 0) return baseBuf;

  return await sharp(baseBuf).composite(composites).png().toBuffer();
}

export async function findEvidenceMessagesForScreenshot(params: {
  client: Client;
  guildId: string;
  channelId?: string;
  liveChannel?: TextBasedChannel | null;
  authorId?: string;
  keyword?: string;
  messageId?: string;
  limit?: number;
}): Promise<ScreenshotEntry[]> {
  const { client, guildId, channelId, liveChannel, authorId, keyword, messageId } = params;
  const maxResults = Math.min(Math.max(1, params.limit || 4), 8);
  const kwLower = (keyword || '').trim().toLowerCase();
  const candidates = new Map<string, ScreenshotEntry & { score: number }>();

  const avatarCache = new Map<string, string>();
  const getAvatar = async (uid: string): Promise<string> => {
    if (!uid) return '';
    if (avatarCache.has(uid)) return avatarCache.get(uid)!;
    const cached = client.users.cache.get(uid) ?? (await client.users.fetch(uid).catch(() => null));
    const url = cached?.displayAvatarURL({ size: 128, extension: 'png' }) || '';
    avatarCache.set(uid, url);
    return url;
  };

  // 1. Live channel messages (freshest context)
  if (liveChannel && 'messages' in liveChannel && typeof liveChannel.messages?.fetch === 'function') {
    try {
      const fetched = await liveChannel.messages.fetch({ limit: 50 });
      for (const m of fetched.values()) {
        if (!m.content && m.attachments.size === 0) continue;
        if (authorId && m.author.id !== authorId) continue;
        if (messageId && m.id !== messageId) continue;
        const cLow = (m.content || '').toLowerCase();
        if (kwLower && !cLow.includes(kwLower)) continue;
        // Skip the very question asking for proof itself
        if (/(?:ما\s*قلت|سكرين\s*شوت|screenshot|أثبت|اثبت)/i.test(m.content || '') && !messageId && !kwLower) {
          continue;
        }
        const score = (m.id === messageId ? 100 : 0) + (kwLower && cLow.includes(kwLower) ? 50 : 10);
        candidates.set(m.id, {
          messageId: m.id,
          authorId: m.author.id,
          authorName: m.member?.displayName || m.author.globalName || m.author.username,
          authorAvatarUrl: m.author.displayAvatarURL({ size: 128, extension: 'png' }),
          roleColor: m.member?.displayHexColor && m.member.displayHexColor !== '#000000' ? m.member.displayHexColor : undefined,
          content: m.content || '(مرفق)',
          timestampIso: m.createdAt.toISOString(),
          channelName: 'name' in liveChannel && typeof liveChannel.name === 'string' ? liveChannel.name : 'chat',
          badge: 'PROOF',
          attachmentNames: Array.from(m.attachments.values()).map((a) => a.name || 'file'),
          score,
        });
      }
    } catch {
      // non-fatal
    }
  }

  // 2. Persistent deleted & edited logs in SQLite (even if user deleted the evidence!)
  if (guildId) {
    const logSqlWhere: string[] = ['guild_id = ?'];
    const logParams: Array<string | number> = [guildId];
    if (authorId) {
      logSqlWhere.push('author_id = ?');
      logParams.push(authorId);
    }
    if (channelId && !kwLower) {
      logSqlWhere.push('channel_id = ?');
      logParams.push(channelId);
    }
    if (messageId) {
      logSqlWhere.push('message_id = ?');
      logParams.push(messageId);
    }
    if (kwLower) {
      logSqlWhere.push('(LOWER(content) LIKE ? OR LOWER(old_content) LIKE ?)');
      logParams.push(`%${kwLower}%`, `%${kwLower}%`);
    }
    logParams.push(20);
    const logs = db
      .prepare(
        `SELECT * FROM discord_message_logs WHERE ${logSqlWhere.join(' AND ')} ORDER BY id DESC LIMIT ?`
      )
      .all(...logParams) as Array<{
      message_id: string;
      channel_name: string;
      author_id: string;
      author_tag: string;
      event_type: string;
      content: string;
      old_content: string;
      attachments_json: string;
      created_at: string;
    }>;

    for (const l of logs) {
      if (candidates.has(l.message_id)) continue;
      let atts: Array<{ name?: string }> = [];
      try {
        atts = JSON.parse(l.attachments_json || '[]') as Array<{ name?: string }>;
      } catch {
        atts = [];
      }
      candidates.set(l.message_id, {
        messageId: l.message_id,
        authorId: l.author_id,
        authorName: l.author_tag || l.author_id,
        authorAvatarUrl: await getAvatar(l.author_id),
        content: l.content || l.old_content || '(رسالة محذوفة)',
        oldContent: l.old_content || undefined,
        timestampIso: l.created_at,
        channelName: l.channel_name || 'log',
        badge: l.event_type === 'delete' ? 'DELETED' : l.event_type === 'edit' ? 'EDITED' : 'PROOF',
        attachmentNames: atts.map((a) => a.name || 'file'),
        score: kwLower ? 60 : 25,
      });
    }

    // 3. Persistent recent snapshots table (covers messages outside Discord's recent 50 fetch)
    const snapWhere: string[] = ['guild_id = ?'];
    const snapParams: Array<string | number> = [guildId];
    if (authorId) {
      snapWhere.push('author_id = ?');
      snapParams.push(authorId);
    }
    if (messageId) {
      snapWhere.push('message_id = ?');
      snapParams.push(messageId);
    }
    if (kwLower) {
      snapWhere.push('LOWER(content) LIKE ?');
      snapParams.push(`%${kwLower}%`);
    }
    snapParams.push(20);
    const snaps = db
      .prepare(
        `SELECT * FROM tiro_recent_msg_snapshots WHERE ${snapWhere.join(' AND ')} ORDER BY created_at DESC LIMIT ?`
      )
      .all(...snapParams) as Array<{
      message_id: string;
      channel_name: string;
      author_id: string;
      author_tag: string;
      content: string;
      attachments_json: string;
      created_at: string;
    }>;

    for (const s of snaps) {
      if (candidates.has(s.message_id)) continue;
      let atts: Array<{ name?: string }> = [];
      try {
        atts = JSON.parse(s.attachments_json || '[]') as Array<{ name?: string }>;
      } catch {
        atts = [];
      }
      candidates.set(s.message_id, {
        messageId: s.message_id,
        authorId: s.author_id,
        authorName: s.author_tag || s.author_id,
        authorAvatarUrl: await getAvatar(s.author_id),
        content: s.content || '(مرفق)',
        timestampIso: s.created_at,
        channelName: s.channel_name || 'chat',
        badge: 'PROOF',
        attachmentNames: atts.map((a) => a.name || 'file'),
        score: kwLower ? 55 : 20,
      });
    }
  }

  // Sort best matches, then order chronologically for readable screenshot flow
  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || Date.parse(b.timestampIso) - Date.parse(a.timestampIso))
    .slice(0, maxResults)
    .sort((a, b) => Date.parse(a.timestampIso) - Date.parse(b.timestampIso))
    .map(({ score: _s, ...entry }) => entry);
}
