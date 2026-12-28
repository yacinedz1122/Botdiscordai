import {
  AttachmentBuilder,
  ChannelType,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  ModalSubmitInteraction,
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
} from 'discord.js';
import { runDiscordSmartAgent } from './discordActions';
import { setPerGuildBotProfile } from './discordGlobalProfile';
import {
  buildAndSendInteractiveEmbed,
  buildCapabilitiesEmbed,
  generateAiInteractiveEmbedDesign,
  getGuildUpdatesChannelId,
  learnAndEvolveSkill,
  setGuildUpdatesChannel,
} from './discordCapabilities';
import { getBotMasterInfo, isCallerBotMaster, redactPrivateEmails } from './db';
import {
  claimDailyReward,
  getServerCurrencyConfig,
  getUserWallet,
  renderWalletImageBuffer,
  setServerCurrencyName,
  transferCoins,
} from './discordEconomy';
import { updateGuildSettings } from './discordSystems';
import {
  calculateDaysUntilEvent,
  fetchServerLatestAnnouncements,
  findBotOrServerInvite,
  fuzzyFindDiscordUsers,
  getChangelogList,
  getDynamicOrStaticConfirmation,
  getRandomDynamicMiniGame,
  getUserInviteCount,
  isBotSleeping,
  logAndNotifyOwnerFeedback,
  removeAutoBanTrapChannel,
  savePersistentStatusMessageRef,
  setAutoBanTrapChannel,
  setBotSleepMode,
  setPresenceMirrorTarget,
  syncMirroredPresenceNow,
  updatePersistentStatusMessage,
} from './discordUpgrades';
import { attachLatestUnboundCountdownMessageId } from './discordCountdowns';
import { createGuildGiveaway, parseGiveawayDurationMs } from './discordGiveaways';
import { generateCustomVideoMp4, type VideoAspect } from './discordVideoStudio';
import {
  isBotInVoiceChannel,
  joinGuildVoiceChannel,
  leaveGuildVoiceChannel,
  setVoiceChatMode,
  speakTextInVoiceGuild,
} from './discordVoice';
import { getMediaEvolutionStats, recordUserMediaFeedback } from './discordMediaEvolution';

// Safe recursive arithmetic evaluator (no eval / Function)
function evaluateSafeMath(expr: string): number | null {
  const clean = expr.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '');
  if (!clean || !/^[0-9+\-*/().%^]+$/.test(clean) || clean.length > 80) return null;
  let pos = 0;
  const peek = () => clean[pos];
  const parseNum = (): number => {
    const start = pos;
    while (pos < clean.length && /[0-9.]/.test(clean[pos])) pos++;
    const n = Number(clean.slice(start, pos));
    if (!Number.isFinite(n)) throw new Error('Invalid number');
    return n;
  };
  const parseFactor = (): number => {
    if (peek() === '+') { pos++; return parseFactor(); }
    if (peek() === '-') { pos++; return -parseFactor(); }
    if (peek() === '(') {
      pos++;
      const v = parseExpr();
      if (peek() !== ')') throw new Error('Missing )');
      pos++;
      return v;
    }
    return parseNum();
  };
  const parsePow = (): number => {
    let left = parseFactor();
    while (peek() === '^') {
      pos++;
      left = Math.pow(left, parseFactor());
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parsePow();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = clean[pos++];
      const right = parsePow();
      if (op === '*') left *= right;
      else if (op === '/') { if (right === 0) throw new Error('Div0'); left /= right; }
      else left %= right;
    }
    return left;
  };
  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = clean[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  try {
    const res = parseExpr();
    if (pos !== clean.length || !Number.isFinite(res)) return null;
    return Math.round(res * 1_000_000) / 1_000_000;
  } catch {
    return null;
  }
}

export interface SlashCommandMeta {
  name: string;
  description: string;
  optionsCount: number;
}

export const BOT_GAME_TYPES = [
  'hub',
  'mafia',
  'spyfall',
  'connect4',
  'xo',
  'rps',
  'hangman',
  'scramble',
  'flags',
  'math_blitz',
  'emoji_quiz',
  'memory_cards',
  'blackjack',
  'trivia',
  'truth_or_dare',
  'would_you_rather',
  'guess_number',
];

export const BOT_SLASH_DEFINITIONS = [
  new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Ask Tiro AI or command the bot across any mutual server or DM')
    .addStringOption((opt) =>
      opt.setName('prompt').setDescription('What would you like the bot to do or answer?').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID (optional)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('Send a plain text or broadcast message to a server channel')
    .addStringOption((opt) =>
      opt.setName('message').setDescription('Message text to send').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID').setAutocomplete(true)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target text channel')
    ),

  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Create a custom interactive embed with buttons (AI or Manual Modal)')
    .addStringOption((opt) =>
      opt.setName('ai_prompt').setDescription('Describe what embed & buttons you want AI to create')
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID').setAutocomplete(true)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target channel for embed')
    ),

  new SlashCommandBuilder()
    .setName('game')
    .setDescription('Play any Discord game (XO, RPS, Hangman, Trivia, Connect4, etc.)')
    .addStringOption((opt) =>
      opt.setName('type')
        .setDescription('Game type')
        .setRequired(true)
        .addChoices(
          ...BOT_GAME_TYPES.map((t) => ({ name: t.replace('_', ' ').toUpperCase(), value: t }))
        )
    )
    .addUserOption((opt) => opt.setName('opponent').setDescription('Optional opponent user'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Manage professional server giveaways')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Giveaway action')
        .setRequired(true)
        .addChoices(
          { name: 'Start Giveaway', value: 'start' },
          { name: 'End Giveaway', value: 'end' },
          { name: 'Reroll Winner', value: 'reroll' }
        )
    )
    .addStringOption((opt) => opt.setName('prize').setDescription('Prize title (for start)'))
    .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 10m, 1h, 2d)')),

  new SlashCommandBuilder()
    .setName('voice')
    .setDescription('Control voice channels, Quran playback, or music streaming')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Voice action')
        .setRequired(true)
        .addChoices(
          { name: 'Join Voice Channel', value: 'join' },
          { name: 'Leave Voice Channel', value: 'leave' },
          { name: 'Play Quran Surah or Audio', value: 'play' },
          { name: 'Pause / Resume / Stop', value: 'control' }
        )
    )
    .addStringOption((opt) => opt.setName('query').setDescription('Surah name or audio URL/query'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('role')
    .setDescription('Create, delete, assign, or remove server roles')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Role action')
        .setRequired(true)
        .addChoices(
          { name: 'Create Role', value: 'create' },
          { name: 'Delete Role', value: 'delete' },
          { name: 'Give Role to User', value: 'give' },
          { name: 'Remove Role from User', value: 'remove' }
        )
    )
    .addStringOption((opt) => opt.setName('name').setDescription('Role name or ID'))
    .addStringOption((opt) => opt.setName('color').setDescription('Hex color (e.g. #FF0000)'))
    .addUserOption((opt) => opt.setName('user').setDescription('Target user for assign/remove'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('channel')
    .setDescription('Create, delete, lock, unlock, or clear server channels')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Channel action')
        .setRequired(true)
        .addChoices(
          { name: 'Create Channel', value: 'create' },
          { name: 'Delete Channel', value: 'delete' },
          { name: 'Lock Channel', value: 'lock' },
          { name: 'Unlock Channel', value: 'unlock' },
          { name: 'Clear / Purge Messages', value: 'clear' }
        )
    )
    .addStringOption((opt) => opt.setName('name').setDescription('Channel name'))
    .addStringOption((opt) => opt.setName('type').setDescription('Type (text/voice)').addChoices({ name: 'Text', value: 'text' }, { name: 'Voice', value: 'voice' }))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('bot-profile')
    .setDescription('Configure per-server bot avatar, nickname, or bio strictly inside a specific server')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Profile action')
        .setRequired(true)
        .addChoices(
          { name: 'Change Avatar (URL)', value: 'avatar' },
          { name: 'Change Nickname', value: 'nick' },
          { name: 'Reset Avatar to Global', value: 'reset' }
        )
    )
    .addStringOption((opt) => opt.setName('value').setDescription('Image URL, nickname text, or AI description'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('learn')
    .setDescription('Teach Tiro a new skill or rule and optionally announce it to the updates channel')
    .addStringOption((opt) => opt.setName('trigger').setDescription('Trigger phrase or keyword').setRequired(true))
    .addStringOption((opt) => opt.setName('instruction').setDescription('What the bot should do when triggered').setRequired(true))
    .addBooleanOption((opt) => opt.setName('announce').setDescription('Announce update to updates channel?'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('updates')
    .setDescription('Configure bot updates channel and publish release logs')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Updates action')
        .setRequired(true)
        .addChoices(
          { name: 'Set Updates Channel Here', value: 'set' },
          { name: 'List Recent Updates', value: 'list' }
        )
    )
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('monitor')
    .setDescription('Monitor websites, YouTube, or Twitch channels for live updates')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Monitor action')
        .setRequired(true)
        .addChoices({ name: 'List Active Monitors', value: 'list' }, { name: 'Check Now', value: 'check' })
    )
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('balance')
    .setDescription('Check your Tiki wallet balance and visual card (offline-ready)')
    .addUserOption((opt) => opt.setName('user').setDescription('Target user (optional)')),

  new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Claim your daily Tiki reward (strict 24h cooldown)'),

  new SlashCommandBuilder()
    .setName('dily')
    .setDescription('استلم مكافأتك اليومية أو اعرف كم باقي من الوقت (بديل /daily)'),

  new SlashCommandBuilder()
    .setName('pay')
    .setDescription('Transfer Tiki coins securely to another user')
    .addUserOption((opt) => opt.setName('user').setDescription('Recipient').setRequired(true))
    .addNumberOption((opt) => opt.setName('amount').setDescription('Amount to transfer').setRequired(true).setMinValue(1)),

  new SlashCommandBuilder()
    .setName('currency')
    .setDescription('Admin: Customize currency display name inside this server')
    .addStringOption((opt) => opt.setName('name').setDescription('New display name (e.g. Tiki, Gold, Coins)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Check your tracked invites and earn Tiki rewards')
    .addUserOption((opt) => opt.setName('user').setDescription('Target user (optional)')),

  new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Admin: Configure welcome channel and optional mention auto-delete')
    .addChannelOption((opt) => opt.setName('channel').setDescription('Welcome channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addBooleanOption((opt) => opt.setName('enabled').setDescription('Enable welcome messages?'))
    .addBooleanOption((opt) => opt.setName('auto_delete').setDescription('Auto-delete welcome mention message?'))
    .addIntegerOption((opt) => opt.setName('delete_delay').setDescription('Seconds before auto-delete (2-60)').setMinValue(2).setMaxValue(60)),

  new SlashCommandBuilder()
    .setName('mod')
    .setDescription('Offline moderation: kick, ban, timeout, or clear messages')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Moderation action')
        .setRequired(true)
        .addChoices(
          { name: 'Kick Member', value: 'kick' },
          { name: 'Ban Member', value: 'ban' },
          { name: 'Timeout Member (min)', value: 'timeout' },
          { name: 'Clear Messages', value: 'clear' }
        )
    )
    .addUserOption((opt) => opt.setName('user').setDescription('Target member'))
    .addIntegerOption((opt) => opt.setName('amount').setDescription('Minutes (timeout) or messages count (clear)'))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason')),

  new SlashCommandBuilder()
    .setName('calc')
    .setDescription('Fast offline calculator (no AI quota needed)')
    .addStringOption((opt) => opt.setName('expression').setDescription('Math expression (e.g. 25 * 4 + 12)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('countdown')
    .setDescription('Countdown to Ramadan, Eid, New Year 2027, or YYYY-MM-DD')
    .addStringOption((opt) => opt.setName('event').setDescription('Event name or YYYY-MM-DD').setRequired(true)),

  new SlashCommandBuilder()
    .setName('find-user')
    .setDescription('Fuzzy search Discord users across shared servers (Arabic & English)')
    .addStringOption((opt) => opt.setName('query').setDescription('Username or nickname (e.g. فكرونة / fkrona)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('find-invite')
    .setDescription('Find official invite link for popular bots or shared servers')
    .addStringOption((opt) => opt.setName('query').setDescription('Bot or server name (e.g. ProBot, MEE6)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('changelog')
    .setDescription('View Tiro chronological feature changelog'),

  new SlashCommandBuilder()
    .setName('feedback')
    .setDescription('Send a bug report or feature suggestion directly to the bot owner')
    .addStringOption((opt) =>
      opt.setName('type')
        .setDescription('Report type')
        .setRequired(true)
        .addChoices({ name: 'Bug Report', value: 'bug' }, { name: 'Feature Suggestion', value: 'suggestion' })
    )
    .addStringOption((opt) => opt.setName('details').setDescription('Describe the bug or suggestion').setRequired(true)),

  new SlashCommandBuilder()
    .setName('trap')
    .setDescription('Admin: Designate or remove an Auto-Ban Trap channel')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Trap action')
        .setRequired(true)
        .addChoices({ name: 'Enable Trap Here', value: 'set' }, { name: 'Disable Trap Here', value: 'remove' })
    )
    .addStringOption((opt) => opt.setName('reason').setDescription('Ban reason')),

  new SlashCommandBuilder()
    .setName('sleep')
    .setDescription('Owner-only: Put Tiro into Invisible sleep mode'),

  new SlashCommandBuilder()
    .setName('wake')
    .setDescription('Owner-only: Wake Tiro back to online mode'),

  new SlashCommandBuilder()
    .setName('mirror')
    .setDescription('Owner-only: Mirror another user live Discord status & activity')
    .addBooleanOption((opt) => opt.setName('enabled').setDescription('Enable or disable mirroring').setRequired(true))
    .addUserOption((opt) => opt.setName('user').setDescription('Target user to mirror')),

  new SlashCommandBuilder()
    .setName('news')
    .setDescription('Summarize latest announcements from this server'),

  new SlashCommandBuilder()
    .setName('minigame')
    .setDescription('Launch a dynamic JSON mini-game (Trivia, Wordle, Hangman, Math, Akinator)')
    .addStringOption((opt) =>
      opt.setName('type')
        .setDescription('Game type')
        .setRequired(true)
        .addChoices(
          { name: 'Trivia', value: 'trivia' },
          { name: 'Wordle', value: 'wordle' },
          { name: 'Hangman', value: 'hangman' },
          { name: 'Math', value: 'math' },
          { name: 'Akinator', value: 'akinator' }
        )
    ),

  new SlashCommandBuilder()
    .setName('status-msg')
    .setDescription('Owner-only: Send & bind the persistent status message edited on restarts'),

  new SlashCommandBuilder()
    .setName('video')
    .setDescription('Generate a playable MP4 video with cinematic motion and optional AI voiceover')
    .addStringOption((opt) =>
      opt.setName('prompt').setDescription('Describe the video scenes you want to create').setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('aspect')
        .setDescription('Video aspect ratio')
        .addChoices(
          { name: '16:9 (Landscape / YouTube)', value: '16:9' },
          { name: '9:16 (Vertical / Reels & TikTok)', value: '9:16' },
          { name: '1:1 (Square)', value: '1:1' }
        )
    )
    .addIntegerOption((opt) =>
      opt
        .setName('scenes')
        .setDescription('Number of scenes (2 to 4)')
        .setMinValue(2)
        .setMaxValue(4)
    )
    .addStringOption((opt) =>
      opt.setName('style').setDescription('Visual style (e.g. anime, cinematic 3D, cyberpunk)')
    )
    .addBooleanOption((opt) =>
      opt.setName('voiceover').setDescription('Add AI voiceover narration in Arabic/English')
    ),

  new SlashCommandBuilder()
    .setName('voicechat')
    .setDescription('Start or control live AI voice conversation inside a Discord voice channel')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Choose voice chat action')
        .setRequired(true)
        .addChoices(
          { name: 'Join & Start AI Voice Chat', value: 'join' },
          { name: 'Leave Voice Channel', value: 'leave' },
          { name: 'Speak Text Live', value: 'say' },
          { name: 'Voice Status', value: 'status' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('text').setDescription('Text for Tiro to speak aloud (for say action)')
    ),

  new SlashCommandBuilder()
    .setName('evolve')
    .setDescription('View Tiro AI self-learning image & video stats or train it with feedback')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Check stats or rate the latest generated image/video')
        .addChoices(
          { name: 'View Evolution Stats', value: 'stats' },
          { name: 'Thumbs Up Last Media (Train +)', value: 'good' },
          { name: 'Thumbs Down Last Media (Learn Fix)', value: 'bad' }
        )
    )
    .addStringOption((opt) =>
      opt.setName('note').setDescription('Optional tip on what to improve (used with bad rating)')
    ),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Display complete catalog of Tiro bot capabilities and features'),
];

export async function registerBotSlashCommands(token: string, clientId: string): Promise<void> {
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const body = BOT_SLASH_DEFINITIONS.map((cmd) => cmd.toJSON());
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.info(`[STAR VICE Discord Bot] Successfully registered ${body.length} global slash commands.`);
  } catch (err) {
    console.error('[STAR VICE Discord Bot] Failed to register slash commands:', err);
  }
}

export function getSlashCommandMetadata(): SlashCommandMeta[] {
  return BOT_SLASH_DEFINITIONS.map((cmd) => ({
    name: cmd.name,
    description: cmd.description,
    optionsCount: cmd.options.length,
  }));
}

export async function handleSlashCommandInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
  const { commandName, options } = interaction;
  const serverArg = options.getString('server');
  const isOwner = isCallerBotMaster(interaction.user.id, interaction.user.username);

  if (isBotSleeping() && !(isOwner && commandName === 'wake')) {
    await interaction.reply({
      content: '😴 تيرو منطفي حالياً ولا يتكلم مع أحد (حتى المالك) إلى أن تقول **"اشتغل"** أو تستخدم `/wake`.',
      ephemeral: true,
    });
    return;
  }

  if (commandName === 'sleep') {
    if (!isOwner) {
      await interaction.reply({ content: '⛔ هذا الأمر مخصص لمالك البوت فقط.', ephemeral: true });
      return;
    }
    setBotSleepMode(true, interaction.client);
    await interaction.reply({ content: '😴 تم وضع تيرو على وضع التخفي وتجاهل الجميع حتى تستخدم `/wake` أو تقول **"اشتغل"**.', ephemeral: true });
    return;
  }

  if (commandName === 'wake') {
    if (!isOwner) {
      await interaction.reply({ content: '⛔ هذا الأمر مخصص لمالك البوت فقط.', ephemeral: true });
      return;
    }
    setBotSleepMode(false, interaction.client);
    await interaction.reply({ content: '⚡ تيرو رجع أونلاين وجاهز للجميع!', ephemeral: true });
    return;
  }

  if (commandName === 'help') {
    await interaction.reply({ embeds: [buildCapabilitiesEmbed()], ephemeral: true });
    return;
  }

  // ── Media Self-Evolution Stats & Training (/evolve) ─────────────────────────
  if (commandName === 'evolve') {
    const action = options.getString('action') || 'stats';
    if (action === 'good') {
      recordUserMediaFeedback(true);
      await interaction.reply({
        content: '🔥 ممتاز! رفعت تقييم آخر صورة/فيديو في ذاكرة التطور حتى يكرر تيرو نفس الأسلوب القوي مستقبلاً.',
        ephemeral: true,
      });
      return;
    }
    if (action === 'bad') {
      const note = options.getString('note') || '';
      recordUserMediaFeedback(false, note);
      await interaction.reply({
        content: note
          ? `📝 تم تسجيل ملاحظتك وتعلم قاعدة تحسين جديدة لتجنب: **${note.slice(0, 120)}**`
          : '📝 تم تسجيل التقييم السلبي في ذاكرة التطور ليحسّن تيرو المحاولات القادمة تلقائياً.',
        ephemeral: true,
      });
      return;
    }

    const st = getMediaEvolutionStats();
    const rulesPreview =
      st.topRules.length > 0
        ? st.topRules.map((r, i) => `${i + 1}. ${r.slice(0, 140)}`).join('\n')
        : 'جاري جمع أول القواعد الفنية...';
    const embed = new EmbedBuilder()
      .setColor(0x8b5cf6)
      .setTitle('🧠 مستوى تطور تيرو في الصور والفيديو')
      .setDescription(`**الرتبة الحالية:** ${st.levelTitle}`)
      .addFields(
        { name: 'الصور المقيّمة', value: `\`${st.totalImages}\``, inline: true },
        { name: 'الفيديوهات', value: `\`${st.totalVideos}\``, inline: true },
        { name: 'القواعد المتعلمة', value: `\`${st.learnedRulesCount}\``, inline: true },
        { name: 'متوسط جودة الصور', value: `\`${st.avgImageScore || 0}/10\``, inline: true },
        { name: 'آخر 10 صور', value: `\`${st.recentAvgImageScore || 0}/10\``, inline: true },
        { name: 'أفضل محرك حالياً', value: `\`${st.topProvider}\``, inline: true },
        { name: 'أهم القواعد التي تعلّمها', value: rulesPreview }
      )
      .setTimestamp();
    await interaction.reply({ embeds: [embed] });
    return;
  }

  // ── Free AI Video Generation (/video) ───────────────────────────────────────
  if (commandName === 'video') {
    const prompt = options.getString('prompt', true).trim();
    const rawAspect = options.getString('aspect') || '16:9';
    const aspect: VideoAspect =
      rawAspect === '9:16' || rawAspect === '1:1' ? rawAspect : '16:9';
    const scenes = options.getInteger('scenes') ?? 3;
    const style = options.getString('style') || '';
    const voiceover = options.getBoolean('voiceover') ?? false;

    await interaction.deferReply();
    const res = await generateCustomVideoMp4({
      prompt,
      aspect,
      sceneCount: scenes,
      style,
      voiceover,
      userId: interaction.user.id,
      guildId: interaction.guildId,
    });

    if (!res.ok || !res.artifact) {
      await interaction.editReply(`❌ ${res.error || 'تعذر صناعة الفيديو حالياً.'}`);
      return;
    }

    const art = res.artifact;
    const attachment = new AttachmentBuilder(art.buffer, { name: art.filename });
    await interaction.editReply({
      content: `🎬 **تم إنشاء الفيديو بنجاح!**\n📐 المقاس: \`${art.width}×${art.height}\` • المدة: \`${art.durationSec}s\` • المشاهد: \`${art.sceneCount}\`${art.hasVoiceover ? ' • مع تعليق صوتي AI' : ''}`,
      files: [attachment],
    });
    return;
  }

  // ── Live AI Voice Channel Conversation (/voicechat) ─────────────────────────
  if (commandName === 'voicechat') {
    if (!interaction.guild) {
      await interaction.reply({ content: '⚠️ هذا الأمر يعمل داخل السيرفرات فقط.', ephemeral: true });
      return;
    }
    const action = options.getString('action', true);
    if (action === 'status') {
      const st = isBotInVoiceChannel(interaction.guild);
      await interaction.reply({
        content: st.connected
          ? `🎙️ تيرو متصل في **${st.channelName}** • المحادثة الصوتية بالذكاء الاصطناعي: **${st.voiceChatEnabled ? 'مفعّلة ✅' : 'متوقفة ⏸️'}**`
          : '🔇 تيرو غير متصل بأي روم صوتي حالياً. ادخل روم صوتي واستخدم `/voicechat action:join`.',
        ephemeral: true,
      });
      return;
    }

    if (action === 'leave') {
      const left = leaveGuildVoiceChannel(interaction.guild.id);
      await interaction.reply({
        content: left ? '👋 خرجت من الروم الصوتي وأوقفت المحادثة الصوتية.' : '⚠️ لست متصلاً بروم صوتي حالياً.',
        ephemeral: true,
      });
      return;
    }

    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    const vc = member?.voice.channel;

    if (action === 'say') {
      const text = (options.getString('text') || '').trim();
      if (!text) {
        await interaction.reply({ content: '✍️ اكتب النص داخل خيار `text` لينطقه تيرو في الروم الصوتي.', ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const st = isBotInVoiceChannel(interaction.guild);
      if (!st.connected) {
        if (!vc) {
          await interaction.editReply('🎙️ ادخل روم صوتي أولاً حتى أنضم وأنطق النص.');
          return;
        }
        const joined = await joinGuildVoiceChannel(interaction.guild, vc, false);
        if (!joined.ok) {
          await interaction.editReply(`❌ تعذر دخول الروم الصوتي: ${joined.error || 'خطأ غير معروف'}`);
          return;
        }
      }
      const spoke = await speakTextInVoiceGuild(interaction.guild.id, text, {
        allowDuringPlayback: true,
        userId: interaction.user.id,
      });
      await interaction.editReply(spoke.ok ? `🗣️ تم نطق رسالتك داخل الروم الصوتي!` : `❌ ${spoke.error || 'تعذر تشغيل الصوت.'}`);
      return;
    }

    // join & start live AI voice conversation
    if (!vc) {
      await interaction.reply({ content: '🎙️ ادخل أي روم صوتي أولاً ثم أعد استخدام `/voicechat action:join`!', ephemeral: true });
      return;
    }
    await interaction.deferReply();
    const joined = await joinGuildVoiceChannel(interaction.guild, vc, false);
    if (!joined.ok) {
      await interaction.editReply(`❌ تعذر دخول الروم الصوتي: ${joined.error || 'تحقق من صلاحيات البوت (Connect/Speak).'}`);
      return;
    }
    setVoiceChatMode(interaction.guild.id, true);
    void speakTextInVoiceGuild(interaction.guild.id, 'هلا والله! دخلت معاكم الروم الصوتي، تكلموا معي عادي وأنا أسمعكم وأرد عليكم.', {
      allowDuringPlayback: true,
      userId: interaction.user.id,
    }).catch(() => {});
    await interaction.editReply(
      `🎙️ دخلت روم **${joined.channelName}** والمحادثة الصوتية بالذكاء الاصطناعي **مفعّلة**! تكلم بشكل طبيعي في المايك وتيرو بيسمعك ويرد عليك مباشرة بصوته.`
    );
    return;
  }

  // ── Offline-capable Tiki Economy ────────────────────────────────────────────
  if (commandName === 'balance') {
    const target = options.getUser('user') || interaction.user;
    await interaction.deferReply();
    const cfg = getServerCurrencyConfig(interaction.guildId || undefined);
    const wallet = getUserWallet(target.id, target.username);
    const buf = await renderWalletImageBuffer(
      target.id,
      target.username,
      target.displayAvatarURL({ size: 256, extension: 'png' }),
      interaction.guildId || undefined
    );
    const file = new AttachmentBuilder(buf, { name: 'tiki_wallet.png' });
    await interaction.editReply({
      content: `💳 محفظة **${target.username}**: **${wallet.balance.toLocaleString()} ${cfg.currencyName}** — اللقب: **${wallet.rank_title}**`,
      files: [file],
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'daily' || commandName === 'dily') {
    const claim = claimDailyReward(interaction.user.id, interaction.user.username, interaction.guildId || undefined);
    await interaction.reply({
      content: claim.ok
        ? `🎁 استلمت مكافأتك اليومية: **+${claim.reward?.toLocaleString()} ${claim.currencyName}** (سلسلة: **${claim.streak ?? 1}** أيام)!\n💳 رصيدك الجديد: **${claim.newBalance?.toLocaleString()} ${claim.currencyName}**`
        : `⏳ ${claim.error || 'انت استلمت المكافأة اليومية بالفعل، انتظر 24 ساعة.'}`,
      ephemeral: !claim.ok,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'pay') {
    const target = options.getUser('user', true);
    const amount = options.getNumber('amount', true);
    const res = transferCoins(
      interaction.user.id,
      interaction.user.username,
      target.id,
      target.username,
      amount,
      interaction.guildId || undefined
    );
    if (!res.ok) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await interaction.reply({
      content: `✅ تم تحويل **${amount.toLocaleString()} ${res.currencyName}** إلى <@${target.id}>!\n💳 رصيدك المتبقي: **${res.senderBalance?.toLocaleString()} ${res.currencyName}**`,
      allowedMentions: { users: [target.id] },
    });
    return;
  }

  if (commandName === 'currency') {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) && !isOwner) {
      await interaction.reply({ content: '⛔ يحتاج هذا الأمر صلاحية Administrator داخل سيرفر.', ephemeral: true });
      return;
    }
    const name = options.getString('name', true);
    setServerCurrencyName(interaction.guild.id, name);
    await interaction.reply({
      content: `✅ تم تغيير اسم عرض العملة في **${interaction.guild.name}** إلى **${name.trim().slice(0, 24)}** (الرصيد العام يظل متزامناً عبر جميع السيرفرات).`,
      ephemeral: true,
    });
    return;
  }

  if (commandName === 'invites') {
    if (!interaction.guild) {
      await interaction.reply({ content: '❌ يعمل هذا الأمر داخل السيرفرات فقط.', ephemeral: true });
      return;
    }
    const target = options.getUser('user') || interaction.user;
    const count = getUserInviteCount(interaction.guild.id, target.id);
    const cfg = getServerCurrencyConfig(interaction.guild.id);
    await interaction.reply({
      content: `📨 عدد الدعوات المسجلة لـ **${target.username}**: **${count}** دعوة (مكافأة الدعوة الواحدة: 150 ${cfg.currencyName}).`,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'welcome') {
    if (!interaction.guild || (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) && !isOwner)) {
      await interaction.reply({ content: '⛔ يتطلب صلاحية Manage Server.', ephemeral: true });
      return;
    }
    const ch = options.getChannel('channel', true);
    const enabled = options.getBoolean('enabled') ?? true;
    const autoDelete = options.getBoolean('auto_delete') ?? false;
    const deleteDelay = options.getInteger('delete_delay') ?? 5;
    updateGuildSettings(interaction.guild.id, {
      welcome_enabled: enabled ? 1 : 0,
      welcome_channel_id: ch.id,
      welcome_mention_auto_delete: autoDelete ? 1 : 0,
      welcome_mention_delete_delay_sec: deleteDelay,
    });
    await interaction.reply({
      content: `✅ تم ضبط الترحيب في <#${ch.id}> (مفعل: ${enabled ? 'نعم' : 'لا'} • حذف المنشن تلقائياً: ${autoDelete ? `نعم بعد ${deleteDelay} ثوانٍ` : 'لا'}).`,
      ephemeral: true,
    });
    return;
  }

  if (commandName === 'mod') {
    if (!interaction.guild) {
      await interaction.reply({ content: '❌ يعمل داخل السيرفرات فقط.', ephemeral: true });
      return;
    }
    const action = options.getString('action', true);
    const targetUser = options.getUser('user');
    const amount = options.getInteger('amount') ?? 10;
    const reason = options.getString('reason') || 'Moderation via /mod';
    const hasPerm =
      isOwner ||
      interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers) ||
      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
    if (!hasPerm) {
      await interaction.reply({ content: '⛔ لا تملك صلاحية إدارة الأعضاء.', ephemeral: true });
      return;
    }
    if (action === 'clear') {
      const ch = interaction.channel;
      if (!ch || !('bulkDelete' in ch)) {
        await interaction.reply({ content: '❌ هذه القناة لا تدعم حذف الرسائل.', ephemeral: true });
        return;
      }
      const deleted = await ch.bulkDelete(Math.min(100, Math.max(1, amount)), true).catch(() => null);
      await interaction.reply({ content: `🧹 تم مسح **${deleted?.size ?? 0}** رسالة.`, ephemeral: true });
      return;
    }
    if (!targetUser) {
      await interaction.reply({ content: '❌ حدد العضو المستهدف.', ephemeral: true });
      return;
    }
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
      await interaction.reply({ content: '❌ العضو غير موجود في السيرفر.', ephemeral: true });
      return;
    }
    if (action === 'kick') {
      await member.kick(reason);
      await interaction.reply({ content: `👢 تم طرد **${targetUser.tag}** (${reason}).` });
      return;
    }
    if (action === 'ban') {
      await member.ban({ reason });
      await interaction.reply({ content: `🔨 تم حظر **${targetUser.tag}** (${reason}).` });
      return;
    }
    if (action === 'timeout') {
      await member.timeout(Math.max(1, Math.min(40320, amount)) * 60_000, reason);
      await interaction.reply({ content: `🔇 تم إسكات **${targetUser.tag}** لمدة ${amount} دقيقة.` });
      return;
    }
  }

  if (commandName === 'giveaway') {
    const action = options.getString('action', true);
    if (action === 'start' && interaction.guild && interaction.channel) {
      const prize = options.getString('prize') || 'مفاجأة Tiki';
      const durStr = options.getString('duration') || '10m';
      const durationMs = parseGiveawayDurationMs(durStr) ?? 600_000;
      const gw = await createGuildGiveaway({
        guild: interaction.guild,
        channel: interaction.channel,
        hostUserId: interaction.user.id,
        prize,
        durationMs,
      });
      await interaction.reply({
        content: gw.ok ? `🎉 تم إنشاء القيفواي على **${prize}** بنجاح!` : `❌ ${gw.error}`,
        ephemeral: true,
      });
      return;
    }
  }

  if (commandName === 'calc') {
    const expr = options.getString('expression', true);
    const val = evaluateSafeMath(expr);
    await interaction.reply({
      content: val !== null ? `🧮 \`${expr}\` = **${val}**` : '❌ صيغة رياضية غير صالحة (مثال: `(12 + 8) * 5`).',
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'countdown') {
    const event = options.getString('event', true);
    await interaction.reply({ content: calculateDaysUntilEvent(event), allowedMentions: { parse: [] } });
    return;
  }

  if (commandName === 'find-user') {
    const q = options.getString('query', true);
    const matches = fuzzyFindDiscordUsers(interaction.client, q);
    if (matches.length === 0) {
      await interaction.reply({ content: `🔎 لم أجد أي عضو يطابق **"${q}"** في السيرفرات المشتركة.`, ephemeral: true });
      return;
    }
    const eb = new EmbedBuilder()
      .setColor(0x38bdf8)
      .setTitle(`🔎 نتائج البحث عن: ${q}`)
      .setDescription(
        matches
          .map((u, i) => `${i + 1}. **${u.displayName}** (\`${u.tag}\`)\n   • ID: \`${u.id}\` • السيرفر: **${u.guildName}** • تاريخ الإنشاء: \`${u.createdAt}\``)
          .join('\n\n')
      );
    await interaction.reply({ embeds: [eb], allowedMentions: { parse: [] } });
    return;
  }

  if (commandName === 'find-invite') {
    const q = options.getString('query', true);
    const found = await findBotOrServerInvite(interaction.client, q);
    if (!found) {
      await interaction.reply({ content: `🔎 لم أجد رابطاً معروفاً لـ **"${q}"**.`, ephemeral: true });
      return;
    }
    await interaction.reply({
      content: `🔗 **${found.name}** — ${found.note}:\n${found.url}`,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'changelog') {
    const items = getChangelogList(15);
    const eb = new EmbedBuilder()
      .setColor(0xa855f7)
      .setTitle('📜 سجل تطويرات وميزات تيرو (Changelog)')
      .setDescription(
        items.map((it) => `**v${it.version_num} — ${it.title}**\n${it.details}`).join('\n\n').slice(0, 3900)
      );
    await interaction.reply({ embeds: [eb], ephemeral: true });
    return;
  }

  if (commandName === 'feedback') {
    const type = options.getString('type', true) as 'bug' | 'suggestion';
    const details = options.getString('details', true);
    const res = await logAndNotifyOwnerFeedback({
      client: interaction.client,
      guildId: interaction.guildId || 'dm',
      channelId: interaction.channelId,
      userId: interaction.user.id,
      username: interaction.user.username,
      reportType: type,
      messageText: details,
    });
    await interaction.reply({
      content: `✅ تم استلام ${type === 'bug' ? 'البلاغ' : 'الاقتراح'} رقم \`#${res.id}\`${res.dmSent ? ' وإرساله مباشرة إلى المالك في الخاص' : ''}!`,
      ephemeral: true,
    });
    return;
  }

  if (commandName === 'trap') {
    if (!interaction.guild || (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) && !isOwner)) {
      await interaction.reply({ content: '⛔ هذا الأمر يحتاج صلاحية Administrator.', ephemeral: true });
      return;
    }
    const action = options.getString('action', true);
    if (action === 'set') {
      const reason = options.getString('reason') || undefined;
      setAutoBanTrapChannel(interaction.guild.id, interaction.channelId, interaction.user.tag, reason);
      await interaction.reply({
        content: `🪤 تم تفعيل **قناة فخ الباند التلقائي** في <#${interaction.channelId}>! أي عضو غير إداري يرسل رسالة هنا سيُحظر فوراً.`,
        ephemeral: true,
      });
    } else {
      removeAutoBanTrapChannel(interaction.channelId);
      await interaction.reply({ content: `✅ تم إلغاء فخ الباند التلقائي عن <#${interaction.channelId}>.`, ephemeral: true });
    }
    return;
  }

  if (commandName === 'mirror') {
    if (!isOwner) {
      await interaction.reply({ content: '⛔ هذا الأمر مخصص لمالك البوت فقط.', ephemeral: true });
      return;
    }
    const enabled = options.getBoolean('enabled', true);
    const target = options.getUser('user');
    if (enabled && !target) {
      await interaction.reply({ content: '❌ حدد الشخص الذي تريد تقليد حالته.', ephemeral: true });
      return;
    }
    setPresenceMirrorTarget(target?.id || '', interaction.guildId || '', enabled, interaction.client);
    const synced = enabled ? await syncMirroredPresenceNow(interaction.client).catch(() => null) : null;
    await interaction.reply({
      content: enabled
        ? `🪞 تم تفعيل **مرآة الحالة**! سأغيّر حالتي ونشاطي تلقائياً مثل <@${target!.id}>${
            synced?.mappedStatus ? ` (حالتي الآن: **${synced.mappedStatus === 'invisible' ? 'أوفلاين/مخفي' : synced.mappedStatus}** وأظل أتكلم بشكل طبيعي)` : ''
          }.`
        : '✅ تم إيقاف مرآة الحالة واستعادة حالتي الطبيعية.',
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (commandName === 'news') {
    if (!interaction.guild) {
      await interaction.reply({ content: '❌ يعمل داخل السيرفرات فقط.', ephemeral: true });
      return;
    }
    await interaction.deferReply();
    const res = await fetchServerLatestAnnouncements(interaction.guild);
    if (!res.ok) {
      await interaction.editReply('📰 لم أجد إعلانات حديثة في هذا السيرفر.');
      return;
    }
    const eb = new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle(`📰 آخر أخبار السيرفر (#${res.channelName})`)
      .setDescription(res.items.join('\n').slice(0, 3900));
    await interaction.editReply({ embeds: [eb] });
    return;
  }

  if (commandName === 'minigame') {
    const type = options.getString('type', true);
    const g = getRandomDynamicMiniGame(type);
    if (!g.ok || !g.data) {
      await interaction.reply({ content: '❌ لم أجد أسئلة لهذا النوع حالياً.', ephemeral: true });
      return;
    }
    const d = g.data;
    const text =
      type === 'trivia'
        ? `❓ **سؤال ثقافي (${g.difficulty}):**\n${d.q}\nالخيارات: ${(d.options as string[]).join(' • ')}\n||الإجابة: ${d.a}||`
        : type === 'math'
          ? `🧮 **تحدي حساب سريع:**\n${d.q}\n||الإجابة: ${d.a}||`
          : type === 'wordle' || type === 'hangman'
            ? `🔤 **تحدي التخمين (${type}):**\nالتلميح: ${d.hint}\nعدد الحروف: **${String(d.word || '').length}**\n||الكلمة: ${d.word}||`
            : `🧞 **خمن الشخصية (Akinator):**\n• ${(d.clues as string[]).join('\n• ')}\n||الشخصية: ${d.character}||`;
    await interaction.reply({ content: text, allowedMentions: { parse: [] } });
    return;
  }

  if (commandName === 'status-msg') {
    if (!isOwner || !interaction.channel || !('send' in interaction.channel)) {
      await interaction.reply({ content: '⛔ هذا الأمر مخصص لمالك البوت فقط داخل قناة نصية.', ephemeral: true });
      return;
    }
    const sent = await interaction.channel.send({
      content: '🟢 **حالة تيرو:** جاري الربط برسالة الحالة الدائمة...',
      allowedMentions: { parse: [] },
    });
    savePersistentStatusMessageRef(interaction.channel.id, sent.id);
    await updatePersistentStatusMessage(interaction.client, 'online');
    await interaction.reply({ content: '✅ تم حفظ هذه الرسالة! سيتم تعديل نفس الرسالة تلقائياً عند إعادة التشغيل أو الإيقاف.', ephemeral: true });
    return;
  }

  if (commandName === 'ask') {
    const prompt = options.getString('prompt', true);
    await interaction.deferReply();
    try {
      const agentRes = await runDiscordSmartAgent(serverArg ? `[Target Server: ${serverArg}] ${prompt}` : prompt, {
        client: interaction.client,
        callerId: interaction.user.id,
        callerUsername: interaction.user.tag,
        callerMember: interaction.guild && interaction.member ? (interaction.member as never) : null,
        isDm: !interaction.guildId,
        guild: interaction.guild ?? null,
        channel: interaction.channel ?? null,
        mentionedUserIds: [],
      });
      const sentAskMsg = await interaction.editReply({
        content: redactPrivateEmails(agentRes.replyText || 'Done.'),
        ...(agentRes.embeds && agentRes.embeds.length > 0 ? { embeds: agentRes.embeds.slice(0, 10) } : {}),
        ...(agentRes.components && agentRes.components.length > 0 ? { components: agentRes.components.slice(0, 5) } : {}),
        ...(agentRes.allowedMentionUserIds && agentRes.allowedMentionUserIds.length > 0
          ? { allowedMentions: { users: agentRes.allowedMentionUserIds } }
          : { allowedMentions: { parse: [] } }),
      });
      if (sentAskMsg?.id) {
        attachLatestUnboundCountdownMessageId(interaction.channelId, interaction.user.id, sentAskMsg.id);
      }
    } catch (err) {
      await interaction.editReply(`❌ Error executing request: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'embed') {
    const aiPrompt = options.getString('ai_prompt');
    const channel = options.getChannel('channel') || interaction.channel;
    if (!interaction.guild || !channel) {
      await interaction.reply({ content: '❌ This command requires a guild channel.', ephemeral: true });
      return;
    }

    if (aiPrompt) {
      await interaction.deferReply();
      try {
        const design = await generateAiInteractiveEmbedDesign(aiPrompt, interaction.guild);
        await buildAndSendInteractiveEmbed({
          guild: interaction.guild,
          channel: channel as never,
          title: design.title,
          description: design.description,
          colorHex: design.colorHex,
          footer: design.footer,
          fields: design.fields,
          buttons: design.buttons,
          createdBy: interaction.user.tag,
        });
        await interaction.editReply(`✅ Successfully generated and sent AI interactive embed to <#${channel.id}>!`);
      } catch (err) {
        await interaction.editReply(`❌ Failed to generate AI embed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`tiro_modal_embed:${channel.id}`)
      .setTitle('Custom Embed & Button Builder');

    const titleInput = new TextInputBuilder()
      .setCustomId('embed_title')
      .setLabel('Embed Title')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const descInput = new TextInputBuilder()
      .setCustomId('embed_desc')
      .setLabel('Embed Description (Markdown)')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true);

    const colorInput = new TextInputBuilder()
      .setCustomId('embed_color')
      .setLabel('Color HEX (e.g. #5865F2)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const btnInput = new TextInputBuilder()
      .setCustomId('embed_button')
      .setLabel('Button 1 (Label|Action|Value)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Verify|url|https://discord.com')
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(descInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(colorInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnInput)
    );

    await interaction.showModal(modal);
    return;
  }

  if (commandName === 'bot-profile') {
    const action = options.getString('action', true);
    const value = options.getString('value');
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: '❌ Please run this command inside the target server.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    try {
      if (action === 'avatar') {
        if (!value) {
          await interaction.editReply('❌ Please provide an image URL for the avatar.');
          return;
        }
        const imgRes = await fetch(value).catch(() => null);
        const buf = imgRes && imgRes.ok ? Buffer.from(await imgRes.arrayBuffer()) : undefined;
        await setPerGuildBotProfile({ guildId: guild.id, avatarBuffer: buf });
        await interaction.editReply(`✅ Successfully updated bot avatar strictly inside **${guild.name}**!`);
      } else if (action === 'nick') {
        if (!value) {
          await interaction.editReply('❌ Please provide a nickname.');
          return;
        }
        await setPerGuildBotProfile({ guildId: guild.id, nick: value });
        await interaction.editReply(`✅ Successfully updated bot nickname to **${value}** in **${guild.name}**!`);
      } else if (action === 'reset') {
        await setPerGuildBotProfile({ guildId: guild.id, clearAvatar: true });
        await interaction.editReply(`✅ Reset bot avatar to global default in **${guild.name}**.`);
      }
    } catch (err) {
      await interaction.editReply(`❌ Error updating bot profile: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'learn') {
    const trigger = options.getString('trigger', true);
    const instruction = options.getString('instruction', true);
    const announce = options.getBoolean('announce') ?? true;
    const guild = interaction.guild;

    await interaction.deferReply();
    try {
      await learnAndEvolveSkill({
        triggerPhrase: trigger,
        instruction,
        userProblemOrGoal: `Taught via /learn command by ${interaction.user.tag}`,
        announceUpdate: announce,
        guildId: guild?.id,
        createdBy: interaction.user.tag,
      });
      await interaction.editReply(`✅ Tiro successfully learned new skill for trigger **"${trigger}"** and evolved!`);
    } catch (err) {
      await interaction.editReply(`❌ Error learning skill: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'updates') {
    const action = options.getString('action', true);
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: '❌ Run this command inside a server.', ephemeral: true });
      return;
    }

    if (action === 'set') {
      const channel = interaction.channel;
      if (!channel) return;
      await setGuildUpdatesChannel(guild.id, channel.id);
      await interaction.reply({ content: `✅ Set updates announcement channel to <#${channel.id}> for **${guild.name}**.`, ephemeral: true });
      return;
    }

    if (action === 'list') {
      const updatesChId = getGuildUpdatesChannelId(guild.id);
      await interaction.reply({
        content: `📢 Updates channel is currently: ${updatesChId ? `<#${updatesChId}>` : 'Not set (use /updates set in desired channel)'}`,
        ephemeral: true,
      });
      return;
    }
    return;
  }

  await interaction.deferReply();
  try {
    const agentRes = await runDiscordSmartAgent(`Execute Discord command /${commandName} with options: ${JSON.stringify(options.data)}`, {
      client: interaction.client,
      callerId: interaction.user.id,
      callerUsername: interaction.user.tag,
      callerMember: interaction.guild && interaction.member ? (interaction.member as never) : null,
      isDm: !interaction.guildId,
      guild: interaction.guild ?? null,
      channel: interaction.channel ?? null,
      mentionedUserIds: [],
    });
    const sentCmdMsg = await interaction.editReply({
      content: redactPrivateEmails(agentRes.replyText || 'Command executed successfully.'),
      ...(agentRes.embeds && agentRes.embeds.length > 0 ? { embeds: agentRes.embeds.slice(0, 10) } : {}),
      ...(agentRes.components && agentRes.components.length > 0 ? { components: agentRes.components.slice(0, 5) } : {}),
      ...(agentRes.allowedMentionUserIds && agentRes.allowedMentionUserIds.length > 0
        ? { allowedMentions: { users: agentRes.allowedMentionUserIds } }
        : { allowedMentions: { parse: [] } }),
    });
    if (sentCmdMsg?.id) {
      attachLatestUnboundCountdownMessageId(interaction.channelId, interaction.user.id, sentCmdMsg.id);
    }
  } catch (err) {
    const errText = err instanceof Error ? err.message : String(err);
    const isQuota = errText.includes('429') || errText.includes('RESOURCE_EXHAUSTED') || errText.toLowerCase().includes('quota');
    await interaction.editReply(
      isQuota
        ? `⚠️ ${getDynamicOrStaticConfirmation(false)} (حد الذكاء الاصطناعي مؤقت — استخدم الأوامر المباشرة مثل /balance /daily /mod /calc /countdown)`
        : `❌ Command error: ${errText}`
    );
  }
}

export async function handleAutocompleteInteraction(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  if (focused.name === 'server') {
    const client = interaction.client;
    const guilds = Array.from(client.guilds.cache.values());
    const query = (focused.value || '').toLowerCase();
    const filtered = guilds
      .filter((g) => g.name.toLowerCase().includes(query) || g.id.includes(query))
      .slice(0, 25)
      .map((g) => ({ name: g.name, value: g.id }));
    await interaction.respond(filtered);
  }
}

export async function handleModalSubmitInteraction(interaction: ModalSubmitInteraction): Promise<void> {
  if (interaction.customId.startsWith('tiro_modal_embed:')) {
    const channelId = interaction.customId.split(':')[1];
    const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      await interaction.reply({ content: '❌ Target channel not found.', ephemeral: true });
      return;
    }

    const title = interaction.fields.getTextInputValue('embed_title');
    const description = interaction.fields.getTextInputValue('embed_desc');
    const colorHex = interaction.fields.getTextInputValue('embed_color') || '#5865F2';
    const buttonStr = interaction.fields.getTextInputValue('embed_button');

    const buttons = buttonStr
      ? [
          {
            label: buttonStr.split('|')[0] || 'Click',
            actionType: (buttonStr.split('|')[1] as 'url' | 'role_toggle' | 'ticket' | 'reply') || 'url',
            url: buttonStr.split('|')[2] || 'https://discord.com',
          },
        ]
      : [];

    await interaction.deferReply({ ephemeral: true });
    try {
      await buildAndSendInteractiveEmbed({
        guild: interaction.guild,
        channel: channel as never,
        title,
        description,
        colorHex,
        buttons: buttons as never,
        createdBy: interaction.user.tag,
      });
      await interaction.editReply(`✅ Successfully published custom interactive embed to <#${channelId}>!`);
    } catch (err) {
      await interaction.editReply(`❌ Error sending embed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
