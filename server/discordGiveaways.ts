import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  type Client,
  EmbedBuilder,
  type Guild,
  type GuildMember,
  PermissionFlagsBits,
  type TextBasedChannel,
} from 'discord.js';
import { db } from './db.ts';
import { getUserLevelInfo } from './discordSystems.ts';

export interface GiveawayBonusRole {
  roleId: string;
  roleName: string;
  entries: number;
}

export interface GiveawayRow {
  id: number;
  giveaway_code: string;
  guild_id: string;
  channel_id: string;
  message_id: string;
  host_user_id: string;
  prize: string;
  description: string;
  winners_count: number;
  required_role_id: string;
  min_level: number;
  bonus_roles_json: string;
  banner_url: string;
  ends_at: string;
  status: 'active' | 'ended' | 'cancelled';
  winners_json: string;
  created_at: string;
  ended_at: string;
}

const shortTimers = new Map<string, NodeJS.Timeout>();
const finishingLocks = new Set<string>();

export function parseGiveawayDurationMs(raw: string | number | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // If numeric passed bare, treat as minutes (unless <= 0)
    return Math.round(raw * 60_000);
  }
  const input = String(raw || '').trim().toLowerCase();
  if (!input) return null;

  // Handle common Arabic singular/dual phrases without leading digits
  if (/^(?:دقيقة|دقيقه|د)$/.test(input)) return 60_000;
  if (/^(?:دقيقتين|دقيقتان)$/.test(input)) return 2 * 60_000;
  if (/^(?:ساعة|ساعه)$/.test(input)) return 3_600_000;
  if (/^(?:ساعتين|ساعتان)$/.test(input)) return 2 * 3_600_000;
  if (/^(?:يوم)$/.test(input)) return 86_400_000;
  if (/^(?:يومين|يومان)$/.test(input)) return 2 * 86_400_000;
  if (/^(?:اسبوع|أسبوع)$/.test(input)) return 7 * 86_400_000;

  // Tokenize pairs like "1h 30m" or "10 دقائق" or "30 ثانية"
  let totalMs = 0;
  const regex =
    /(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|ث|ثانية|ثانيه|ثواني|m|min|mins|minute|minutes|د|دقيقة|دقيقه|دقائق|دقايق|h|hr|hrs|hour|hours|س|ساعة|ساعه|ساعات|d|day|days|ي|يوم|ايام|أيام|w|week|weeks|اسبوع|أسبوع|اسابيع|أسابيع)/gi;
  let matchedAny = false;
  for (const m of input.matchAll(regex)) {
    matchedAny = true;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (!Number.isFinite(val) || val <= 0) continue;
    if (/^(s|sec|secs|second|seconds|ث|ثانية|ثانيه|ثواني)$/.test(unit)) {
      totalMs += val * 1000;
    } else if (/^(m|min|mins|minute|minutes|د|دقيقة|دقيقه|دقائق|دقايق)$/.test(unit)) {
      totalMs += val * 60_000;
    } else if (/^(h|hr|hrs|hour|hours|س|ساعة|ساعه|ساعات)$/.test(unit)) {
      totalMs += val * 3_600_000;
    } else if (/^(d|day|days|ي|يوم|ايام|أيام)$/.test(unit)) {
      totalMs += val * 86_400_000;
    } else if (/^(w|week|weeks|اسبوع|أسبوع|اسابيع|أسابيع)$/.test(unit)) {
      totalMs += val * 7 * 86_400_000;
    }
  }

  if (matchedAny && totalMs > 0) {
    return Math.min(totalMs, 90 * 86_400_000);
  }

  // Fallback bare number -> minutes
  const bare = Number(input);
  if (Number.isFinite(bare) && bare > 0) {
    return Math.min(Math.round(bare * 60_000), 90 * 86_400_000);
  }
  return null;
}

function getEntryCount(giveawayId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) as c FROM discord_giveaway_entries WHERE giveaway_id = ?')
    .get(giveawayId) as { c: number } | undefined;
  return row?.c ?? 0;
}

function getTotalWeight(giveawayId: number): number {
  const row = db
    .prepare('SELECT COALESCE(SUM(weight), 0) as s FROM discord_giveaway_entries WHERE giveaway_id = ?')
    .get(giveawayId) as { s: number } | undefined;
  return row?.s ?? 0;
}

function parseBonusRoles(jsonStr: string): GiveawayBonusRole[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseWinners(jsonStr: string): string[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function buildGiveawayEmbedAndRow(
  row: GiveawayRow,
  entryCount = getEntryCount(row.id)
): { embed: EmbedBuilder; components: ActionRowBuilder<ButtonBuilder>[] } {
  const endTs = Math.floor(Date.parse(row.ends_at) / 1000);
  const bonusRoles = parseBonusRoles(row.bonus_roles_json);
  const winners = parseWinners(row.winners_json);
  const isEnded = row.status === 'ended';
  const isCancelled = row.status === 'cancelled';

  const eb = new EmbedBuilder()
    .setColor(isCancelled ? 0x64748b : isEnded ? 0x10b981 : 0xec4899)
    .setTitle(
      isCancelled
        ? `🚫 تم إلغاء القيفواي: ${row.prize}`
        : isEnded
          ? `🏆 انتهى القيفواي: ${row.prize}`
          : `🎉 قيفواي جديد: ${row.prize}`
    );

  const lines: string[] = [];
  if (row.description) {
    lines.push(row.description, '');
  }
  lines.push(`🎁 **الجائزة:** ${row.prize}`);
  lines.push(`👑 **المستضيف:** <@${row.host_user_id}>`);
  lines.push(`🥇 **عدد الفائزين:** \`${row.winners_count}\``);
  lines.push(`👥 **المشاركون:** \`${entryCount}\``);

  if (!isEnded && !isCancelled) {
    lines.push(`⏳ **ينتهي:** <t:${endTs}:R> (<t:${endTs}:F>)`);
  } else if (isEnded) {
    lines.push(`🏁 **انتهى:** <t:${endTs}:R>`);
    lines.push(
      winners.length > 0
        ? `🥳 **الفائزون:** ${winners.map((id) => `<@${id}>`).join(' ، ')}`
        : '😔 **الفائزون:** لم يشارك أحد في هذا القيفواي.'
    );
  }

  const reqParts: string[] = [];
  if (row.required_role_id) reqParts.push(`رتبة مطلوبة: <@&${row.required_role_id}>`);
  if (row.min_level > 0) reqParts.push(`أقل مستوى: \`${row.min_level}\``);
  if (reqParts.length > 0) {
    lines.push(`📌 **الشروط:** ${reqParts.join(' • ')}`);
  }
  if (bonusRoles.length > 0) {
    lines.push(
      `⭐ **فرص إضافية:** ${bonusRoles.map((b) => `<@&${b.roleId}> (×${b.entries})`).join(' · ')}`
    );
  }

  eb.setDescription(lines.join('\n').slice(0, 4000));
  if (row.banner_url && /^https?:\/\//i.test(row.banner_url)) {
    eb.setImage(row.banner_url);
  }
  eb.setFooter({ text: `Giveaway ID: ${row.giveaway_code}` }).setTimestamp(new Date(row.ends_at));

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tiro_gw_join:${row.giveaway_code}`)
      .setLabel(
        isCancelled
          ? 'ملغي'
          : isEnded
            ? `انتهى (${entryCount})`
            : `اشترك في السحب (${entryCount})`
      )
      .setEmoji('🎉')
      .setStyle(isEnded || isCancelled ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setDisabled(isEnded || isCancelled),
    new ButtonBuilder()
      .setCustomId(`tiro_gw_list:${row.giveaway_code}`)
      .setLabel('المشاركون')
      .setEmoji('👥')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embed: eb, components: [actionRow] };
}

function scheduleQuickFinishIfNeeded(client: Client, row: GiveawayRow): void {
  const remainingMs = Date.parse(row.ends_at) - Date.now();
  if (remainingMs > 60_000) return;
  const existing = shortTimers.get(row.giveaway_code);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    shortTimers.delete(row.giveaway_code);
    void finishGiveaway(client, row.giveaway_code).catch(() => {});
  }, Math.max(500, remainingMs));
  shortTimers.set(row.giveaway_code, timer);
}

export async function createGuildGiveaway(input: {
  guild: Guild;
  channel: TextBasedChannel;
  hostUserId: string;
  prize: string;
  durationMs: number;
  winnersCount?: number;
  description?: string;
  requiredRoleId?: string;
  minLevel?: number;
  bonusRoles?: GiveawayBonusRole[];
  bannerUrl?: string;
}): Promise<{ ok: boolean; row?: GiveawayRow; error?: string }> {
  if (!('send' in input.channel) || typeof input.channel.send !== 'function') {
    return { ok: false, error: 'هذه القناة لا تدعم إرسال القيفواي.' };
  }
  const me = input.guild.members.me ?? (await input.guild.members.fetchMe().catch(() => null));
  if (
    'permissionsFor' in input.channel &&
    typeof input.channel.permissionsFor === 'function' &&
    me
  ) {
    const perms = input.channel.permissionsFor(me);
    if (!perms?.has(PermissionFlagsBits.SendMessages) || !perms?.has(PermissionFlagsBits.EmbedLinks)) {
      return { ok: false, error: 'البوت يحتاج صلاحية Send Messages و Embed Links في تلك القناة.' };
    }
  }

  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const now = new Date();
  const safeDuration = Math.max(10_000, Math.min(input.durationMs, 90 * 86_400_000));
  const endsAt = new Date(now.getTime() + safeDuration).toISOString();
  const winnersCount = Math.max(1, Math.min(25, Math.floor(input.winnersCount || 1)));

  db.prepare(
    `INSERT INTO discord_giveaways
     (giveaway_code, guild_id, channel_id, message_id, host_user_id, prize, description, winners_count, required_role_id, min_level, bonus_roles_json, banner_url, ends_at, status, winners_json, created_at, ended_at)
     VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '[]', ?, '')`
  ).run(
    code,
    input.guild.id,
    input.channel.id,
    input.hostUserId,
    input.prize.trim().slice(0, 220),
    (input.description || '').trim().slice(0, 1500),
    winnersCount,
    input.requiredRoleId || '',
    Math.max(0, Math.floor(input.minLevel || 0)),
    JSON.stringify(input.bonusRoles || []),
    (input.bannerUrl || '').trim().slice(0, 500),
    endsAt,
    now.toISOString()
  );

  const row = db
    .prepare('SELECT * FROM discord_giveaways WHERE giveaway_code = ?')
    .get(code) as GiveawayRow;

  const built = buildGiveawayEmbedAndRow(row, 0);
  const sent = await input.channel.send({
    content: '🎉 **GIVEAWAY TIME!** 🎉',
    embeds: [built.embed],
    components: built.components,
    allowedMentions: { parse: [] },
  });

  db.prepare('UPDATE discord_giveaways SET message_id = ? WHERE id = ?').run(sent.id, row.id);
  row.message_id = sent.id;

  scheduleQuickFinishIfNeeded(input.guild.client, row);
  return { ok: true, row };
}

function drawWeightedWinners(giveawayId: number, count: number): string[] {
  const entries = db
    .prepare('SELECT user_id, weight FROM discord_giveaway_entries WHERE giveaway_id = ?')
    .all(giveawayId) as Array<{ user_id: string; weight: number }>;
  if (entries.length === 0) return [];

  const pool = entries.map((e) => ({
    userId: e.user_id,
    weight: Math.max(1, Math.min(20, Number(e.weight) || 1)),
  }));
  const picked: string[] = [];
  const target = Math.min(count, pool.length);

  for (let round = 0; round < target; round++) {
    const totalW = pool.reduce((sum, item) => sum + item.weight, 0);
    if (totalW <= 0) break;
    let roll = crypto.randomInt(totalW);
    let chosenIndex = 0;
    for (let i = 0; i < pool.length; i++) {
      if (roll < pool[i].weight) {
        chosenIndex = i;
        break;
      }
      roll -= pool[i].weight;
    }
    picked.push(pool[chosenIndex].userId);
    pool.splice(chosenIndex, 1);
  }
  return picked;
}

export async function finishGiveaway(
  client: Client,
  codeOrId: string
): Promise<{ ok: boolean; winners: string[]; row?: GiveawayRow; error?: string }> {
  const row = findGiveawayByCodeOrId(codeOrId);
  if (!row) return { ok: false, winners: [], error: 'لم يتم العثور على القيفواي المطلوب.' };
  if (row.status !== 'active') {
    return {
      ok: false,
      winners: parseWinners(row.winners_json),
      row,
      error: row.status === 'cancelled' ? 'هذا القيفواي ملغي بالفعل.' : 'هذا القيفواي انتهى بالفعل.',
    };
  }
  if (finishingLocks.has(row.giveaway_code)) {
    return { ok: false, winners: [], error: 'جاري إنهاء القيفواي الآن...' };
  }
  finishingLocks.add(row.giveaway_code);

  try {
    const winners = drawWeightedWinners(row.id, row.winners_count);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE discord_giveaways SET status = 'ended', winners_json = ?, ended_at = ? WHERE id = ?`
    ).run(JSON.stringify(winners), nowIso, row.id);

    const updatedRow = db
      .prepare('SELECT * FROM discord_giveaways WHERE id = ?')
      .get(row.id) as GiveawayRow;
    const entryCount = getEntryCount(updatedRow.id);
    const built = buildGiveawayEmbedAndRow(updatedRow, entryCount);

    const ch = await client.channels.fetch(updatedRow.channel_id).catch(() => null);
    if (ch && ch.isTextBased() && 'send' in ch) {
      if (updatedRow.message_id && 'messages' in ch) {
        const origMsg = await ch.messages.fetch(updatedRow.message_id).catch(() => null);
        if (origMsg) {
          await origMsg
            .edit({
              content: winners.length > 0 ? '🏆 **انتهى القيفواي!**' : '⏳ **انتهى القيفواي (بدون مشاركين)**',
              embeds: [built.embed],
              components: built.components,
            })
            .catch(() => {});
        }
      }

      if (winners.length > 0) {
        const mentions = winners.map((id) => `<@${id}>`).join(' ');
        await ch
          .send({
            content: `🎊 ألف مبروك ${mentions}! فزتم في القيفواي على **${updatedRow.prize}**! 🏆\n*(المستضيف: <@${updatedRow.host_user_id}>)*`,
            ...(updatedRow.message_id ? { reply: { messageReference: updatedRow.message_id, failIfNotExists: false } } : {}),
            allowedMentions: { users: Array.from(new Set([...winners, updatedRow.host_user_id])) },
          })
          .catch(() => {});

        // Private congratulations DM
        for (const wId of winners) {
          try {
            const u = await client.users.fetch(wId);
            const dm = await u.createDM();
            await dm.send({
              content: `🎉 مبروك! فزت في قيفواي **${updatedRow.prize}** في <#${updatedRow.channel_id}>!`,
              allowedMentions: { parse: [] },
            });
          } catch {
            // ignore closed DMs
          }
        }
      } else {
        await ch
          .send({
            content: `😔 انتهى القيفواي على **${updatedRow.prize}** ولم يشارك أي عضو.`,
            ...(updatedRow.message_id ? { reply: { messageReference: updatedRow.message_id, failIfNotExists: false } } : {}),
            allowedMentions: { parse: [] },
          })
          .catch(() => {});
      }
    }

    return { ok: true, winners, row: updatedRow };
  } finally {
    finishingLocks.delete(row.giveaway_code);
  }
}

export async function rerollGiveaway(
  client: Client,
  guildId: string,
  codeOrId?: string,
  winnersCount = 1
): Promise<{ ok: boolean; winners: string[]; row?: GiveawayRow; error?: string }> {
  const row = codeOrId
    ? findGiveawayByCodeOrId(codeOrId, guildId)
    : (db
        .prepare(
          `SELECT * FROM discord_giveaways WHERE guild_id = ? AND status = 'ended' ORDER BY id DESC LIMIT 1`
        )
        .get(guildId) as GiveawayRow | undefined);

  if (!row) return { ok: false, winners: [], error: 'لم يتم العثور على قيفواي منتهي لإعادة السحب.' };
  if (row.status === 'active') {
    return { ok: false, winners: [], error: 'هذا القيفواي ما زال شغالاً — يمكنك إنهاؤه أولاً.' };
  }

  const count = Math.max(1, Math.min(10, Math.floor(winnersCount || 1)));
  const newWinners = drawWeightedWinners(row.id, count);
  if (newWinners.length === 0) {
    return { ok: false, winners: [], error: 'لا يوجد مشاركون في هذا القيفواي لإعادة السحب.' };
  }

  db.prepare('UPDATE discord_giveaways SET winners_json = ? WHERE id = ?').run(
    JSON.stringify(newWinners),
    row.id
  );

  const ch = await client.channels.fetch(row.channel_id).catch(() => null);
  if (ch && ch.isTextBased() && 'send' in ch) {
    const mentions = newWinners.map((id) => `<@${id}>`).join(' ');
    await ch
      .send({
        content: `🔁 **إعادة سحب القيفواي (Reroll)!**\n🥳 الفائز الجديد على **${row.prize}**: ${mentions} — مبروك! 🎉`,
        ...(row.message_id ? { reply: { messageReference: row.message_id, failIfNotExists: false } } : {}),
        allowedMentions: { users: Array.from(new Set(newWinners)) },
      })
      .catch(() => {});
  }

  return { ok: true, winners: newWinners, row };
}

export async function cancelGiveaway(
  client: Client,
  guildId: string,
  codeOrId?: string
): Promise<{ ok: boolean; row?: GiveawayRow; error?: string }> {
  const row = codeOrId
    ? findGiveawayByCodeOrId(codeOrId, guildId)
    : (db
        .prepare(
          `SELECT * FROM discord_giveaways WHERE guild_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`
        )
        .get(guildId) as GiveawayRow | undefined);

  if (!row) return { ok: false, error: 'لم يتم العثور على قيفواي نشط لإلغائه.' };
  db.prepare(`UPDATE discord_giveaways SET status = 'cancelled', ended_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    row.id
  );
  const updated = db
    .prepare('SELECT * FROM discord_giveaways WHERE id = ?')
    .get(row.id) as GiveawayRow;
  const built = buildGiveawayEmbedAndRow(updated, getEntryCount(updated.id));

  const ch = await client.channels.fetch(updated.channel_id).catch(() => null);
  if (ch && ch.isTextBased() && 'messages' in ch && updated.message_id) {
    const msg = await ch.messages.fetch(updated.message_id).catch(() => null);
    if (msg) {
      await msg
        .edit({
          content: '🚫 **تم إلغاء القيفواي.**',
          embeds: [built.embed],
          components: built.components,
        })
        .catch(() => {});
    }
  }
  return { ok: true, row: updated };
}

export function findGiveawayByCodeOrId(codeOrId: string, guildId?: string): GiveawayRow | undefined {
  const clean = codeOrId.trim().replace(/^#/, '');
  const byCode = guildId
    ? db
        .prepare('SELECT * FROM discord_giveaways WHERE giveaway_code = ? AND guild_id = ? LIMIT 1')
        .get(clean.toUpperCase(), guildId)
    : db.prepare('SELECT * FROM discord_giveaways WHERE giveaway_code = ? LIMIT 1').get(clean.toUpperCase());
  if (byCode) return byCode as GiveawayRow;

  const byMsg = guildId
    ? db
        .prepare('SELECT * FROM discord_giveaways WHERE message_id = ? AND guild_id = ? LIMIT 1')
        .get(clean, guildId)
    : db.prepare('SELECT * FROM discord_giveaways WHERE message_id = ? LIMIT 1').get(clean);
  return (byMsg as GiveawayRow | undefined) ?? undefined;
}

export function listGuildGiveaways(guildId: string, limit = 10): Array<GiveawayRow & { entryCount: number }> {
  const rows = db
    .prepare('SELECT * FROM discord_giveaways WHERE guild_id = ? ORDER BY id DESC LIMIT ?')
    .all(guildId, Math.max(1, Math.min(25, limit))) as GiveawayRow[];
  return rows.map((r) => ({ ...r, entryCount: getEntryCount(r.id) }));
}

export async function handleGiveawayButtonInteraction(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (!interaction.customId.startsWith('tiro_gw_join:') && !interaction.customId.startsWith('tiro_gw_list:')) {
    return false;
  }

  const [action, code] = interaction.customId.split(':');
  const row = code ? findGiveawayByCodeOrId(code) : undefined;
  if (!row) {
    await interaction.reply({ content: '⚠️ لم يتم العثور على هذا القيفواي.', ephemeral: true });
    return true;
  }

  if (action === 'tiro_gw_list') {
    const count = getEntryCount(row.id);
    const totalW = getTotalWeight(row.id);
    const userEntry = db
      .prepare('SELECT weight FROM discord_giveaway_entries WHERE giveaway_id = ? AND user_id = ?')
      .get(row.id, interaction.user.id) as { weight: number } | undefined;
    const recent = db
      .prepare('SELECT user_id, weight FROM discord_giveaway_entries WHERE giveaway_id = ? ORDER BY joined_at DESC LIMIT 20')
      .all(row.id) as Array<{ user_id: string; weight: number }>;

    const chance =
      userEntry && totalW > 0
        ? ((userEntry.weight / totalW) * 100).toFixed(1)
        : '0.0';
    const preview =
      recent.length > 0
        ? recent.map((e, idx) => `${idx + 1}. <@${e.user_id}>${e.weight > 1 ? ` (×${e.weight})` : ''}`).join('\n')
        : 'لا يوجد مشاركون حتى الآن.';

    await interaction.reply({
      content:
        `👥 **إحصائيات القيفواي (${row.prize})**\n` +
        `• إجمالي المشاركين: \`${count}\` (مجموع التذاكر: \`${totalW}\`)\n` +
        `• حالتك: ${userEntry ? `مشترك ✅ (وزنك: ×${userEntry.weight} — فرصتك ~${chance}%)` : 'غير مشترك بعد'}\n\n` +
        `**أحدث المشاركين:**\n${preview}`,
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  // Handle join / leave toggle
  if (row.status !== 'active' || Date.parse(row.ends_at) <= Date.now()) {
    await interaction.reply({ content: '⏳ انتهى وقت الاشتراك في هذا القيفواي.', ephemeral: true });
    return true;
  }

  const existing = db
    .prepare('SELECT weight FROM discord_giveaway_entries WHERE giveaway_id = ? AND user_id = ?')
    .get(row.id, interaction.user.id) as { weight: number } | undefined;

  if (existing) {
    db.prepare('DELETE FROM discord_giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(
      row.id,
      interaction.user.id
    );
    const nextCount = getEntryCount(row.id);
    const built = buildGiveawayEmbedAndRow(row, nextCount);
    await interaction.update({ embeds: [built.embed], components: built.components }).catch(() => {});
    await interaction
      .followUp({ content: '👋 تم سحب مشاركتك من القيفواي.', ephemeral: true })
      .catch(() => {});
    return true;
  }

  // Verify entry requirements if configured
  const guild = interaction.guild;
  const member: GuildMember | null = guild
    ? guild.members.cache.get(interaction.user.id) ??
      (await guild.members.fetch(interaction.user.id).catch(() => null))
    : null;

  if (row.required_role_id && (!member || !member.roles.cache.has(row.required_role_id))) {
    await interaction.reply({
      content: `⛔ يتطلب الاشتراك الحصول على رتبة <@&${row.required_role_id}> أولاً.`,
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  if (row.min_level > 0 && guild) {
    const lvl = getUserLevelInfo(guild, interaction.user.id).level;
    if (lvl < row.min_level) {
      await interaction.reply({
        content: `⛔ يتطلب الاشتراك الوصول إلى **المستوى ${row.min_level}** على الأقل (مستواك الحالي: \`${lvl}\`).`,
        ephemeral: true,
      });
      return true;
    }
  }

  // Calculate bonus entry weight
  let weight = 1;
  const bonusRoles = parseBonusRoles(row.bonus_roles_json);
  if (member && bonusRoles.length > 0) {
    for (const br of bonusRoles) {
      if (member.roles.cache.has(br.roleId)) {
        weight = Math.max(weight, Math.min(20, Number(br.entries) || 1));
      }
    }
  }

  db.prepare(
    `INSERT OR REPLACE INTO discord_giveaway_entries (giveaway_id, user_id, weight, joined_at)
     VALUES (?, ?, ?, ?)`
  ).run(row.id, interaction.user.id, weight, new Date().toISOString());

  const nextCount = getEntryCount(row.id);
  const built = buildGiveawayEmbedAndRow(row, nextCount);
  await interaction.update({ embeds: [built.embed], components: built.components }).catch(() => {});
  await interaction
    .followUp({
      content:
        weight > 1
          ? `✅ تم تسجيلك في القيفواي بنجاح مع **${weight} تذاكر مضاعفة**! حظاً موفقاً 🍀`
          : '✅ تم تسجيل دخولك في القيفواي! حظاً موفقاً 🍀',
      ephemeral: true,
    })
    .catch(() => {});
  return true;
}

export async function pollDueGiveaways(client: Client): Promise<void> {
  if (!client.isReady()) return;
  const nowIso = new Date().toISOString();
  const due = db
    .prepare(
      `SELECT * FROM discord_giveaways
       WHERE status = 'active' AND ends_at <= ?
       ORDER BY ends_at ASC LIMIT 10`
    )
    .all(nowIso) as GiveawayRow[];

  for (const gw of due) {
    await finishGiveaway(client, gw.giveaway_code).catch(() => {});
  }
}
