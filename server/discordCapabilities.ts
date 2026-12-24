import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Guild,
  GuildBasedChannel,
  TextBasedChannel,
} from 'discord.js';
import {
  BotUpdateRecord,
  createBotUpdateRecord,
  createCustomButtonRecord,
  db,
  getCustomButtonByCode,
  incrementCustomButtonClick,
  listBotUpdates,
  listLearnedSkills,
  saveLearnedSkillRecord,
} from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';

export { listBotUpdates, listLearnedSkills };

export interface BotCapabilityItem {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  slashCommand: string;
}

export const BOT_CAPABILITIES_CATALOG: BotCapabilityItem[] = [
  {
    id: 'remote_dm_control',
    titleAr: 'التحكم بالسيرفرات عن بُعد عبر الخاص (DM)',
    titleEn: 'Remote Cross-Server DM Control',
    descriptionAr: 'إرسال رسائل، إنشاء وحذف رتب ورومات، وإدارة أي سيرفر من الرسائل الخاصة مباشرة.',
    slashCommand: '/ask',
  },
  {
    id: 'per_guild_profile',
    titleAr: 'صورة وبروفايل مخصص لكل سيرفر',
    titleEn: 'Per-Server Bot Avatar & Nickname',
    descriptionAr: 'تغيير صورة البوت واسمه داخل سيرفر معين دون التأثير على صورته في بقية السيرفرات.',
    slashCommand: '/bot-profile',
  },
  {
    id: 'interactive_embeds',
    titleAr: 'صانع الإمبدات والأزرار التفاعلية',
    titleEn: 'AI & Manual Interactive Embeds',
    descriptionAr: 'توليد إمبدات وأزرار مخصصة بالذكاء الاصطناعي أو عبر نموذج Slash التفاعلي.',
    slashCommand: '/embed',
  },
  {
    id: 'games_suite',
    titleAr: 'مجموعة ألعاب ديسكورد (13+ لعبة)',
    titleEn: 'Interactive Discord Games Suite',
    descriptionAr: 'ألعاب XO، هانغمان، سكرامبل، بطاقات الذاكرة، كونكت 4، سباي فول، لو خيروك، حقيقة أم جرأة والمزيد.',
    slashCommand: '/game',
  },
  {
    id: 'giveaways',
    titleAr: 'نظام قيف اواي احترافي',
    titleEn: 'Professional Giveaway System',
    descriptionAr: 'سحوبات مؤقتة مع أزرار دخول، شروط رتب، سحب عادل فوري وإعادة سحب.',
    slashCommand: '/giveaway',
  },
  {
    id: 'voice_audio',
    titleAr: 'التحكم الصوتي وتشغيل المقاطع',
    titleEn: 'Voice Channels & Audio Playback',
    descriptionAr: 'دخول الرومات الصوتية وتشغيل الصوتيات والقرآن والأناشيد والمقاطع الصوتية.',
    slashCommand: '/voice',
  },
  {
    id: 'roles_channels',
    titleAr: 'إدارة الرتب والقنوات والإشراف',
    titleEn: 'Roles, Channels & Moderation',
    descriptionAr: 'إنشاء وتعديل وحذف الرتب والرومات وتنفيذ أوامر الإدارة بدون تعقيد.',
    slashCommand: '/role',
  },
  {
    id: 'self_learning',
    titleAr: 'التعلم الذاتي والتطور المستمر',
    titleEn: 'Self-Learning & Adaptive Skills',
    descriptionAr: 'يتعلم البوت من كلامك ويحفظ قواعد ومهارات جديدة ليطبقها تلقائياً لاحقاً.',
    slashCommand: '/learn',
  },
  {
    id: 'updates_changelog',
    titleAr: 'روم التحديثات التلقائية',
    titleEn: 'Dedicated Bot Updates Channel',
    descriptionAr: 'نشر شرح تفصيلي لأي تحديث أو ميزة جديدة في روم التحديثات المخصص بالسيرفر.',
    slashCommand: '/updates',
  },
  {
    id: 'web_monitors',
    titleAr: 'مراقبة المواقع واليوتيوب وتويتش',
    titleEn: 'Website & Creator Monitors',
    descriptionAr: 'مراقبة المواقع والقنوات وإرسال إشعارات فورية عند أي جديد.',
    slashCommand: '/monitor',
  },
];

export function getBotCapabilitiesCompactPrompt(): string {
  return BOT_CAPABILITIES_CATALOG.map(
    (c) => `- ${c.titleAr} (${c.slashCommand}): ${c.descriptionAr}`
  ).join('\n');
}

export function buildCapabilitiesEmbed(): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle('🤖 دليل قدرات وميزات البوت')
    .setDescription('يمكنك استخدام جميع هذه الميزات عبر الكلام الطبيعي أو عبر أوامر `/` التفاعلية:')
    .setColor(0x5865f2)
    .setTimestamp();

  for (const item of BOT_CAPABILITIES_CATALOG) {
    embed.addFields({
      name: `${item.titleAr} — \`${item.slashCommand}\``,
      value: item.descriptionAr,
      inline: false,
    });
  }

  return embed;
}

export function getGuildUpdatesChannelId(guildId: string): string {
  try {
    const row = db
      .prepare('SELECT bot_updates_channel_id FROM discord_guild_settings WHERE guild_id = ?')
      .get(guildId) as { bot_updates_channel_id?: string | null } | undefined;
    return row?.bot_updates_channel_id?.trim() || '';
  } catch {
    return '';
  }
}

export async function setGuildUpdatesChannel(guildId: string, channelId: string): Promise<void> {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO discord_guild_settings (guild_id, bot_updates_channel_id, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       bot_updates_channel_id = excluded.bot_updates_channel_id,
       updated_at = excluded.updated_at`
  ).run(guildId, channelId, now);
}

export function parseUpdateDetails(raw: string | string[]): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((x) => String(x).trim()).filter(Boolean);
    }
  } catch {
    // fallback to newline split
  }
  return raw
    .split('\n')
    .map((x) => x.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

export function buildBotUpdateEmbed(update: BotUpdateRecord): EmbedBuilder {
  const details = parseUpdateDetails(update.details_json);
  const embed = new EmbedBuilder()
    .setTitle(`📢 تحديث جديد: ${update.title}`)
    .setDescription(update.summary)
    .setColor(0x10b981)
    .setFooter({ text: `${update.category || 'update'}${update.version_tag ? ` · ${update.version_tag}` : ''} · ${update.created_by || 'Tiro'}` })
    .setTimestamp(update.created_at ? new Date(update.created_at) : new Date());

  if (details.length > 0) {
    embed.addFields({
      name: 'التفاصيل',
      value: details.map((d) => `• ${d}`).join('\n').slice(0, 1024),
    });
  }

  return embed;
}

export async function recordAndAnnounceBotUpdate(input: {
  client?: Client | null;
  guildId?: string;
  channelId?: string;
  title: string;
  summary: string;
  category?: string;
  versionTag?: string;
  details?: string[];
  createdBy?: string;
}): Promise<{ update: BotUpdateRecord; announcedCount: number }> {
  const targetGuildId = input.guildId || '';
  const targetChannelId =
    input.channelId || (targetGuildId ? getGuildUpdatesChannelId(targetGuildId) : '');

  const record = createBotUpdateRecord({
    title: input.title,
    summary: input.summary,
    category: input.category || 'feature',
    versionTag: input.versionTag || '',
    details: input.details || [],
    postedGuildId: targetGuildId,
    postedChannelId: targetChannelId,
    createdBy: input.createdBy || 'Tiro',
  });

  let announcedCount = 0;
  const cl = input.client;
  if (cl && cl.isReady()) {
    const embed = buildBotUpdateEmbed(record);
    const channelIds = new Set<string>();

    if (targetChannelId) {
      channelIds.add(targetChannelId);
    } else if (targetGuildId) {
      const chId = getGuildUpdatesChannelId(targetGuildId);
      if (chId) channelIds.add(chId);
    } else {
      for (const guild of cl.guilds.cache.values()) {
        const chId = getGuildUpdatesChannelId(guild.id);
        if (chId) channelIds.add(chId);
      }
    }

    for (const chId of channelIds) {
      try {
        const ch = await cl.channels.fetch(chId);
        if (ch && ch.isTextBased() && 'send' in ch) {
          await (ch as TextBasedChannel & { send: (payload: unknown) => Promise<unknown> }).send({
            embeds: [embed],
          });
          announcedCount++;
        }
      } catch (err) {
        console.warn('[STAR VICE Updates] Failed announcing update to channel', chId, err);
      }
    }
  }

  return { update: record, announcedCount };
}

export async function learnAndEvolveSkill(input: {
  client?: Client | null;
  guildId?: string;
  triggerPhrase: string;
  instruction: string;
  userProblemOrGoal?: string;
  skillType?: string;
  createdBy?: string;
  announceUpdate?: boolean;
}): Promise<{ skill: ReturnType<typeof saveLearnedSkillRecord>; announcedCount: number }> {
  const skill = saveLearnedSkillRecord({
    triggerPhrase: input.triggerPhrase,
    instruction: input.instruction,
    skillType: input.skillType || 'rule',
    actionJson: input.userProblemOrGoal ? { goal: input.userProblemOrGoal } : {},
    scopeId: input.guildId || 'global',
    createdBy: input.createdBy || 'Admin',
  });

  let announcedCount = 0;
  if (input.announceUpdate) {
    const res = await recordAndAnnounceBotUpdate({
      client: input.client,
      guildId: input.guildId,
      title: `مهارة جديدة: ${input.triggerPhrase}`,
      summary: input.instruction,
      category: 'learning',
      details: input.userProblemOrGoal ? [input.userProblemOrGoal] : [],
      createdBy: input.createdBy || 'Tiro',
    });
    announcedCount = res.announcedCount;
  }

  return { skill, announcedCount };
}

export interface InteractiveButtonInput {
  label: string;
  style?: 'primary' | 'secondary' | 'success' | 'danger' | 'link';
  emoji?: string;
  actionType: 'url' | 'reply' | 'role_toggle' | 'dm' | 'ai_prompt';
  value: string;
}

export interface EmbedDesignInput {
  title: string;
  description: string;
  colorHex?: string;
  footer?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  buttons?: InteractiveButtonInput[];
}

function parseColorHex(hex?: string): number {
  if (!hex) return 0x5865f2;
  const cleaned = hex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : 0x5865f2;
}

function mapButtonStyle(style?: string): ButtonStyle {
  switch ((style || '').toLowerCase()) {
    case 'secondary':
      return ButtonStyle.Secondary;
    case 'success':
      return ButtonStyle.Success;
    case 'danger':
      return ButtonStyle.Danger;
    case 'link':
      return ButtonStyle.Link;
    default:
      return ButtonStyle.Primary;
  }
}

export async function generateAiInteractiveEmbedDesign(
  prompt: string,
  guild?: Guild | null
): Promise<EmbedDesignInput> {
  const sysPrompt = [
    'You are a Discord UI designer. Return ONLY valid JSON (no markdown fences) matching this shape:',
    '{"title":"string","description":"string","colorHex":"#5865F2","footer":"string","fields":[{"name":"string","value":"string","inline":true}],"buttons":[{"label":"string","style":"primary|secondary|success|danger|link","actionType":"url|reply","value":"string"}]}',
    'Keep labels short, crisp, max 3 fields, max 3 buttons. Reply in the same language as the user prompt.',
    guild ? `Server name: ${guild.name}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await runUnifiedAi({
      system_instruction: sysPrompt,
      input: prompt,
      thinking_level: 'low',
    });
    const rawText = (res.output_text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(rawText) as Partial<EmbedDesignInput>;
    return {
      title: String(parsed.title || 'إعلان تفاعلي').slice(0, 250),
      description: String(parsed.description || prompt).slice(0, 4000),
      colorHex: typeof parsed.colorHex === 'string' ? parsed.colorHex : '#5865F2',
      footer: typeof parsed.footer === 'string' ? parsed.footer.slice(0, 200) : undefined,
      fields: Array.isArray(parsed.fields)
        ? parsed.fields.slice(0, 5).map((f) => ({
            name: String(f.name || 'معلومة').slice(0, 250),
            value: String(f.value || '-').slice(0, 1000),
            inline: Boolean(f.inline),
          }))
        : [],
      buttons: Array.isArray(parsed.buttons)
        ? parsed.buttons.slice(0, 5).map((b) => ({
            label: String(b.label || 'تفاعل').slice(0, 80),
            style: b.style || 'primary',
            emoji: typeof b.emoji === 'string' ? b.emoji : undefined,
            actionType: b.actionType === 'url' ? 'url' : 'reply',
            value: String(b.value || 'تم الضغط على الزر!'),
          }))
        : [],
    };
  } catch {
    return {
      title: 'إعلان تفاعلي',
      description: prompt.slice(0, 2000),
      colorHex: '#5865F2',
      fields: [],
      buttons: [
        {
          label: 'تأكيد',
          style: 'success',
          actionType: 'reply',
          value: 'تم تسجيل تفاعلك بنجاح ✅',
        },
      ],
    };
  }
}

export async function buildAndSendInteractiveEmbed(input: {
  guild: Guild | null;
  channel: GuildBasedChannel | (TextBasedChannel & { id: string; send: (payload: unknown) => Promise<{ id: string }> });
  title: string;
  description: string;
  colorHex?: string;
  footer?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  buttons?: Array<
    InteractiveButtonInput | { label: string; action?: string; value?: string; style?: string; emoji?: string; actionType?: string }
  >;
  createdBy?: string;
}): Promise<{ messageId: string }> {
  const embed = new EmbedBuilder()
    .setTitle(input.title.slice(0, 256))
    .setDescription(input.description.slice(0, 4096))
    .setColor(parseColorHex(input.colorHex))
    .setTimestamp();

  if (input.footer) {
    embed.setFooter({ text: input.footer.slice(0, 2048) });
  }
  if (input.fields && input.fields.length > 0) {
    embed.addFields(
      input.fields.slice(0, 10).map((f) => ({
        name: f.name.slice(0, 256),
        value: f.value.slice(0, 1024),
        inline: Boolean(f.inline),
      }))
    );
  }

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  const rawButtons = (input.buttons || []).slice(0, 5);

  if (rawButtons.length > 0) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const btn of rawButtons) {
      const actionType = (('actionType' in btn && btn.actionType) || ('action' in btn && btn.action) || 'reply')
        .toString()
        .toLowerCase();
      const value = String(btn.value || 'تم التفاعل!').trim();
      const label = String(btn.label || 'اضغط هنا').slice(0, 80);

      if ((actionType === 'url' || actionType === 'link') && /^https?:\/\//i.test(value)) {
        const b = new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(value);
        if (btn.emoji) b.setEmoji(btn.emoji);
        row.addComponents(b);
      } else {
        const buttonCode = crypto.randomBytes(6).toString('hex');
        createCustomButtonRecord({
          buttonCode,
          guildId: input.guild?.id || '',
          channelId: input.channel.id,
          label,
          style: btn.style || 'primary',
          emoji: btn.emoji || '',
          actionType,
          actionPayload: { value },
          createdBy: input.createdBy || '',
        });

        const b = new ButtonBuilder()
          .setCustomId(`tiro_dyn_btn:${buttonCode}`)
          .setLabel(label)
          .setStyle(mapButtonStyle(btn.style === 'link' ? 'primary' : btn.style));
        if (btn.emoji) b.setEmoji(btn.emoji);
        row.addComponents(b);
      }
    }
    components.push(row);
  }

  if (!('send' in input.channel)) {
    throw new Error('Selected channel cannot receive messages.');
  }

  const sent = await (input.channel as { send: (payload: unknown) => Promise<{ id: string }> }).send({
    embeds: [embed],
    components,
  });

  return { messageId: sent.id };
}

export async function handleDynamicEmbedButtonInteraction(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (!interaction.customId.startsWith('tiro_dyn_btn:')) {
    return false;
  }
  const code = interaction.customId.slice('tiro_dyn_btn:'.length);
  const record = getCustomButtonByCode(code);
  if (!record) {
    await interaction.reply({ content: '⚠️ هذا الزر لم يعد متاحاً.', ephemeral: true });
    return true;
  }

  incrementCustomButtonClick(code);
  let payload: { value?: string } = {};
  try {
    payload = JSON.parse(record.action_payload_json || '{}') as { value?: string };
  } catch {
    payload = {};
  }

  const val = String(payload.value || 'تم التفاعل بنجاح!').trim();
  const actionType = (record.action_type || 'reply').toLowerCase();

  if (actionType === 'role_toggle' && interaction.guild) {
    try {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      const role =
        interaction.guild.roles.cache.get(val) ||
        interaction.guild.roles.cache.find((r) => r.name.toLowerCase() === val.toLowerCase());
      if (!role) {
        await interaction.reply({ content: `⚠️ لم يتم العثور على الرتبة: ${val}`, ephemeral: true });
        return true;
      }
      if (member.roles.cache.has(role.id)) {
        await member.roles.remove(role);
        await interaction.reply({ content: `➖ تمت إزالة رتبة **${role.name}** منك.`, ephemeral: true });
      } else {
        await member.roles.add(role);
        await interaction.reply({ content: `✅ تم منحك رتبة **${role.name}**.`, ephemeral: true });
      }
      return true;
    } catch (err) {
      await interaction.reply({
        content: `❌ تعذر تحديث الرتبة: ${err instanceof Error ? err.message : String(err)}`,
        ephemeral: true,
      });
      return true;
    }
  }

  if (actionType === 'dm') {
    try {
      await interaction.user.send(val);
      await interaction.reply({ content: '📩 تم إرسال رسالة لك في الخاص.', ephemeral: true });
    } catch {
      await interaction.reply({ content: '⚠️ تعذر إرسال رسالة لك في الخاص (الخاص مغلق).', ephemeral: true });
    }
    return true;
  }

  await interaction.reply({ content: val, ephemeral: true });
  return true;
}
