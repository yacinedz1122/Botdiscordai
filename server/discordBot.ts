import {
  AttachmentBuilder,
  Client,
  DefaultWebSocketManagerOptions,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  REST,
  Routes,
  StickerFormatType,
} from 'discord.js';
import { cancelActiveTasksInGuild, runDiscordSmartAgent } from './discordActions.ts';
import { getUserWallet, transferCoins, renderWalletImageBuffer } from './discordEconomy.ts';
import { findNameMemeOrComedyVideo, searchPreciseYouTubeVideo } from './youtubeFinder.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { db, getBotMasterInfo, getSetting, isCallerBotMaster, redactPrivateEmails } from './db.ts';
import {
  formatStructuredLines,
  getHumanStylePrompt,
  observeHumanMessage,
  stripRoboticCommas,
} from './discordHumanStyle.ts';
import {
  matchBotCallAlias,
  stripMatchedBotAlias,
} from './discordHumanInteractions.ts';
import { restoreGlobalBotPresence } from './discordGlobalProfile.ts';
import { maybeReplyFreeWillChat, trackFreeWillHumanMessage } from './discordFreeWill.ts';
import { observePassiveHumanMessage } from './discordPassiveEvolution.ts';
import {
  evaluateAndRecordUserBehavior,
  getHiddenRelationshipPrompt,
  isUserBlockedByTiro,
} from './discordRelationship.ts';
import { ensureDiscordNewsRole, getDiscordStatus } from './discordNotifier.ts';
import { isAddressingTiroDirectly } from './discordWeb.ts';
import {
  registerScheduledAgentExecutor,
  startDiscordTaskScheduler,
} from './discordTimeAndProfiles.ts';
import {
  applyChannelAutoReactionsToMessage,
  canBotSpeakInChannel,
  cleanupEmptyTempVoiceChannels,
  enforceChannelContentRule,
  getChannelEmbedFeed,
  getGuildTopicContextPrompt,
  handleAutoJoinMember,
  handleChannelEmbedButtonInteraction,
  handleChannelEmbedFeedMessage,
  handleStaffAppButtonInteraction,
  handleStaffAppMessageResponse,
  handleStaffAppModalSubmit,
  handleTempVoiceStateUpdate,
  recordGuildTopicMessage,
} from './discordAutomation.ts';
import {
  awardMessageXp,
  closeGuildTicket,
  createGuildTicket,
  isAiAdminActiveInChannel,
  matchAndSendAutoReply,
  sendWelcomeMessage,
} from './discordSystems.ts';
import {
  handleLoggedMessageDelete,
  handleLoggedMessageUpdate,
  handlePrankButtonInteraction,
  investigateAndJudgeTicket,
  recordChatMessageSnapshot,
} from './discordStudio.ts';
import { moderateIncomingMessage } from './discordModeration.ts';
import {
  handleBotVoiceStateUpdate,
  interruptVoiceOutputInGuild,
  joinGuildVoiceChannel,
  leaveGuildVoiceChannel,
  pauseAudioInGuild,
  playAudioInGuild,
  registerVoiceSpeechHandler,
  restorePersistentVoiceChannels,
  resumeAudioInGuild,
  skipAudioInGuild,
  speakTextInVoiceGuild,
  stopAudioInGuild,
} from './discordVoice.ts';
import { handleGiveawayButtonInteraction } from './discordGiveaways.ts';
import { handleGameButtonInteraction } from './discordGames.ts';
import {
  handleCustomButtonPanelInteraction,
  matchAndConsumeVoiceRejoinTriggers,
} from './discordSuperFeatures.ts';
import {
  formatUserPersonaPrompt,
  getOrCreateUserPersona,
  getRecentGlobalConversationFromDb,
  saveConversationTurnToDb,
} from './discordPersona.ts';
import { getLiveVisualFrame, getRecentFaceMemoryPrompt } from './tiroSharedMemory.ts';
import {
  registerBotSlashCommands,
  handleSlashCommandInteraction,
  handleAutocompleteInteraction,
  handleModalSubmitInteraction,
} from './discordSlash.ts';
import { handleDynamicEmbedButtonInteraction } from './discordCapabilities.ts';

const globalBotState = globalThis as typeof globalThis & {
  __starViceDiscordClient?: Client | null;
  __starViceProcessedMessages?: Map<string, number>;
  __starViceShutdownHooked?: boolean;
};

let client: Client | null = globalBotState.__starViceDiscordClient ?? null;
let botConnected = false;
let botUsername: string | null = null;
let messageContentEnabled = false;
const ticketAutoJudgeCooldown = new Map<string, number>();
const voiceStopEpochs = new Map<string, number>();
const processedMessageIds = (globalBotState.__starViceProcessedMessages ??= new Map<string, number>());
const MESSAGE_DEDUP_TTL_MS = 5 * 60 * 1000;

export interface BotRuntimeErrorEntry {
  at: string;
  guildId: string;
  channelId: string;
  authorId: string;
  query: string;
  error: string;
}
const recentBotErrors: BotRuntimeErrorEntry[] = [];

function recordBotRuntimeError(entry: Omit<BotRuntimeErrorEntry, 'at'>): void {
  recentBotErrors.unshift({ ...entry, at: new Date().toISOString() });
  if (recentBotErrors.length > 20) recentBotErrors.length = 20;
}

export function getRecentBotErrors(): BotRuntimeErrorEntry[] {
  return [...recentBotErrors];
}

function markAndCheckMessageProcessed(messageId: string): boolean {
  const now = Date.now();
  if (processedMessageIds.size > 1500) {
    for (const [id, ts] of processedMessageIds.entries()) {
      if (now - ts > MESSAGE_DEDUP_TTL_MS) processedMessageIds.delete(id);
    }
    while (processedMessageIds.size > 1500) {
      const oldest = processedMessageIds.keys().next().value;
      if (!oldest) break;
      processedMessageIds.delete(oldest);
    }
  }
  const seenAt = processedMessageIds.get(messageId);
  if (seenAt && now - seenAt < MESSAGE_DEDUP_TTL_MS) {
    return true;
  }
  processedMessageIds.set(messageId, now);
  return false;
}

function isDisputeMessageInTicket(content: string, hasAttachments: boolean, mentionedCount: number): boolean {
  if (hasAttachments && content.length > 0) return true;
  if (mentionedCount > 0 && content.length >= 6) return true;
  return /(سبني|شتمني|سب|شتم|غلط\s*علي|تهاوش|هوشه|هوشة|مشكلة\s*مع|مشكلتي|بلاغ|نصاب|سرقني|هكر|تهديد|احكم|تحقق|شوف\s*الشات|مؤذي|ازعاج|إزعاج|insult|scam|harass|fight|dispute|report|threat|problem\s+with|curse)/i.test(
    content
  );
}

export function getDiscordBotInfo(): {
  connected: boolean;
  username: string | null;
  messageContentEnabled: boolean;
} {
  return {
    connected: botConnected,
    username: botUsername,
    messageContentEnabled,
  };
}

export function getDiscordClient(): Client | null {
  return client && client.isReady() ? client : null;
}

function truncateForDiscord(text: string, maxLen = 1900): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 3).trimEnd()}...`;
}

function isChannelSilenced(channelId: string, guildId?: string | null): boolean {
  if (guildId) {
    return !canBotSpeakInChannel(guildId, channelId).allowed;
  }
  const row = db
    .prepare('SELECT channel_id FROM discord_muted_channels WHERE channel_id = ?')
    .get(channelId) as { channel_id: string } | undefined;
  return Boolean(row);
}

function isExplicitUnsilenceCommand(text: string): boolean {
  return /(تكلم|اتكلم|انطق|فك\s*الكتم|فك\s*القفل|اطلع\s*من\s*(?:القفل|القناة|الروم)|اسمح\s*(?:للبوت\s*)?بالكتابة|تقدر\s*تتكلم|ارجع\s*(?:اتكلم|تكلم)|كل\s*الرومات|unmute|unsilence|unlock|speak|talk again)/i.test(
    text
  );
}

async function clearLegacySlashCommands(token: string, readyClient: Client<true>): Promise<void> {
  const rest = new REST({ version: '10' }).setToken(token);
  try {
    await rest.put(Routes.applicationCommands(readyClient.user.id), { body: [] });
    for (const guild of readyClient.guilds.cache.values()) {
      await rest
        .put(Routes.applicationGuildCommands(readyClient.user.id, guild.id), { body: [] })
        .catch(() => {});
    }
    console.log(
      '[STAR VICE Discord Bot] Cleared all legacy / slash commands — 100% natural language mode active.'
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[STAR VICE Discord Bot] Could not clear legacy slash commands:', msg);
  }
}

function createBotClient(
  token: string,
  includeMessageContent: boolean,
  includeGuildMembers = false,
  includePresences = false
): Client {
  const intents: GatewayIntentBits[] = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages,
  ];
  if (includeMessageContent) {
    intents.push(GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent);
  }
  if (includeGuildMembers) {
    intents.push(GatewayIntentBits.GuildMembers);
  }
  if (includePresences) {
    intents.push(GatewayIntentBits.GuildPresences);
  }

  const mobileMode = getSetting('global_bot_mobile_mode') === 'true';
  (DefaultWebSocketManagerOptions.identifyProperties as { browser: string }).browser = mobileMode
    ? 'Discord iOS'
    : 'Discord Client';
  const discordClient = new Client({
    intents,
    partials: [Partials.Channel, Partials.Message],
  });

  discordClient.once('clientReady', async (readyClient) => {
    botConnected = true;
    botUsername = readyClient.user.tag;
    messageContentEnabled = includeMessageContent;
    console.log(
      `[STAR VICE Discord Bot] Connected as ${readyClient.user.tag} (natural language @mention/reply/DM: ${
        includeMessageContent
          ? 'ON'
          : 'DMs active — enable Message Content Intent in Developer Portal for server mentions'
      })`
    );

    await registerBotSlashCommands(token, readyClient.user.id);

    const st = getDiscordStatus();
    if (st.channelId) {
      await ensureDiscordNewsRole(st.channelId).catch(() => {});
    }

    registerScheduledAgentExecutor(async ({ client: schedClient, guildId, channelId, userId, commandPrompt }) => {
      const guild = guildId
        ? schedClient.guilds.cache.get(guildId) ?? (await schedClient.guilds.fetch(guildId).catch(() => null))
        : null;
      const fetchedCh = channelId
        ? schedClient.channels.cache.get(channelId) ?? (await schedClient.channels.fetch(channelId).catch(() => null))
        : null;
      const textChannel = fetchedCh && fetchedCh.isTextBased() ? fetchedCh : null;
      const callerMember = guild
        ? guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null))
        : null;
      const userObj =
        callerMember?.user ?? (await schedClient.users.fetch(userId).catch(() => null));

      const result = await runDiscordSmartAgent(commandPrompt, {
        client: schedClient,
        guild,
        channel: textChannel,
        callerId: userId,
        callerUsername: userObj?.tag || userId,
        callerMember,
        isDm: !guild,
        mentionedUserIds: [],
        mentionedChannelIds: [],
        originalQuery: commandPrompt,
      });

      const outText = redactPrivateEmails(stripRoboticCommas((result.replyText || '').trim()));
      if (outText && textChannel && 'send' in textChannel && typeof textChannel.send === 'function' && !result.alreadyPostedToCurrentChannel) {
        await textChannel
          .send({
            content: truncateForDiscord(outText),
            ...(result.embeds.length > 0 ? { embeds: result.embeds.slice(0, 10) } : {}),
            ...(result.files && result.files.length > 0 ? { files: result.files } : {}),
            allowedMentions: { parse: [] as const },
          })
          .catch(() => {});
      }
      return outText;
    });

    startDiscordTaskScheduler(readyClient);
    void cleanupEmptyTempVoiceChannels(readyClient).catch(() => {});
    restoreGlobalBotPresence(readyClient);

    registerVoiceSpeechHandler(async (guild, userId, channelId, transcript, meta) => {
      const text = transcript.trim();
      if (!text) return null;

      // Ignore only pure vocalized noise / hesitation fragments (keep real short replies like نعم/لا/ايه/طيب/ok)
      const normalized = text.replace(/[.,!?؟،…~`'"()[\]]+/g, '').trim();
      if (normalized.length < 1) return null;
      if (/^(امم+|ممم+|اه+|آه+|أه+|اوه+|ههه+|uh+|um+|hmm+|hm+|ah+|oh+)$/i.test(normalized)) {
        return null;
      }

      // Silently ignore users who hit max offense block everywhere (including voice) until ياسين forgives them
      const speakerMember = guild.members.cache.get(userId);
      const speakerTag = speakerMember?.user.username || null;
      if (isUserBlockedByTiro(userId, speakerTag)) {
        return null;
      }
      const voiceRelUpdate = evaluateAndRecordUserBehavior(userId, text, speakerTag);
      if (voiceRelUpdate.justBlocked) {
        return 'خلاص انتهى الكلام بيننا ما عاد أرد عليك ولا أقبل أي اعتذار';
      }
      const voiceChannelObj = guild.channels.cache.get(channelId);
      observeHumanMessage(guild.id, text, {
        userId,
        username: speakerTag,
        displayName: speakerMember?.displayName || speakerMember?.user.globalName || null,
        channelName: voiceChannelObj && 'name' in voiceChannelObj ? voiceChannelObj.name : 'voice',
        isVoice: true,
      });

      const voiceAliasMatch = matchBotCallAlias(normalized, {
        userId,
        guildId: guild.id,
        guildNickname: guild.members.me?.displayName || null,
      });

      // During active playback (Quran/music), wake on ANY command/stop/control word or wake name/alias
      const hasWakeOrPlaybackCmd =
        voiceAliasMatch.matched ||
        /(?:^|[\s،,!.؟?:])(?:يا\s+)?(?:وقف|وقّف|اوقف|أوقف|توقف|ايقاف|إيقاف|اسكت|طفي|طفّي|اقطع|الغ|ألغ|شيل|كمل|كمّل|تابع|تخطي|تخطى|غير|غيّر|عدل|عدّل|بدل|شغل|شغّل|منشن|اطرد|طرد|باند|حظر|ميوت|اسحب|رتب|رتبة|روم|رومات|امسح|احذف|سوي|انشئ|stop|cancel|abort|halt|pause|resume|skip|mute|kick|ban|role|channel|delete|rename|mention)/i.test(
          normalized
        );
      if (meta?.isPlayingAudio && !hasWakeOrPlaybackCmd) {
        return null;
      }

      // Strip optional leading OR trailing wake word/alias prefix/suffix for instant matching
      const strippedCmd = stripMatchedBotAlias(normalized, voiceAliasMatch.aliases);

      const hasConditionalOrMultiClause =
        /(وارجع|وبعدين|بعدين|ثم\s+|لما\s+|اذا\s+|إذا\s+|نقطة|نقطه|here|when|after|then|rejoin|come\s*back)/i.test(
          strippedCmd
        );

      // ── TIER 0: Instant Local Stop / Cancel Task / Playback Controls (<1ms, zero AI call!) ──
      if (
        !hasConditionalOrMultiClause &&
        !/^(?:وقف\s*شوي|وقف\s*مؤقت|اوقف\s*مؤقت)/i.test(strippedCmd) &&
        /^(?:(?:ممكن|لو\s+سمحت|خلاص|بس)\s+)*(?:وقف|وقّف|اوقف|أوقف|توقف|ايقاف|إيقاف|اسكت|اسكتي|طفي|طفّي|اقطع|الغ|ألغ|الغاء|إلغاء|stop|cancel|abort|halt|shut\s*up)(?:ها|ه)?(?:\s+(?:ال)?(?:صوت|تشغيل|مقطع|قران|قرآن|سورة|سوره|تلاوة|اغنية|أغنية|اغاني|أغاني|انشودة|أنشودة|موسيقى|راديو|بث|مهمة|مهمه|شغل|أمر|امر|عملية|عمليه|كل\s*شي).*)?(?:\s+سورة\s+.+)?$/i.test(
          strippedCmd
        )
      ) {
        voiceStopEpochs.set(guild.id, (voiceStopEpochs.get(guild.id) ?? 0) + 1);
        const abortedTasks = cancelActiveTasksInGuild(guild.id);
        const stoppedAudio = stopAudioInGuild(guild.id);
        interruptVoiceOutputInGuild(guild.id);
        if (stoppedAudio && abortedTasks > 0) return 'تمام، وقفت الصوت والمهمة.';
        if (stoppedAudio) return 'تمام، وقفت الصوت.';
        if (abortedTasks > 0) return 'تمام، وقفت المهمة الحالية.';
        return 'أبشر، ما في شي شغال حالياً.';
      }
      if (/^(?:وقف\s*شوي|وقف\s*مؤقت|اوقف\s*مؤقت|اسكت\s*شوي|pause)(?:\s+(?:ال)?(?:صوت|سورة|سوره|مقطع|قران|قرآن))?$/i.test(strippedCmd)) {
        const paused = pauseAudioInGuild(guild.id);
        return paused ? 'وقفته مؤقتاً.' : 'ما في مقطع شغال حالياً.';
      }
      if (/^(?:كمل|كمّل|تابع|استكمل|استأنف|شغل\s*كمل|resume|continue)(?:\s+(?:ال)?(?:تشغيل|صوت|سورة|سوره|مقطع|قران|قرآن))?$/i.test(strippedCmd)) {
        const resumed = resumeAudioInGuild(guild.id);
        return resumed ? 'كملت التشغيل.' : 'ما في مقطع موقوف حالياً.';
      }
      if (/^(?:تخطي|تخطى|اللي\s*بعده|التالي|سكيب|skip|next)(?:\s+(?:ال)?(?:سورة|سوره|مقطع|اغنية|أغنية))?$/i.test(strippedCmd)) {
        const res = skipAudioInGuild(guild.id);
        if (!res.ok) return 'ما في مقطع لتخطيه.';
        return res.next ? `تمام، شغلت ${res.next.title}.` : 'تمام، تخطيت المقطع.';
      }

      // Simple voice leave (zero API) ONLY when no conditional rejoin clause is present
      const hasRejoinCondition =
        /(وارجع|وبعدين\s*ارجع|ثم\s*ارجع|لما\s+|بعد\s+|اذا\s+|إذا\s+|نقطة|نقطه|here|when|rejoin|come\s*back)/i.test(
          strippedCmd
        );
      if (
        !hasRejoinCondition &&
        /^(?:اطلع|اخرج|غادر|leave)(?:\s*من\s*(?:الروم|الفويس|الصوت|المكالمة|المكالمه))?$/i.test(
          strippedCmd
        )
      ) {
        leaveGuildVoiceChannel(guild.id);
        return null;
      }

      // Zero-API keyword playback in voice ("شغل سورة البقرة", "play ...")
      const directPlayMatch = strippedCmd.match(
        /^(?:شغل|شغّل|اسمعني|أسمعني|play)\s+(.+)$/i
      );
      const isExplicitNonAudio = Boolean(
        directPlayMatch &&
          /^(?:حماية|وضع\s*الحماية|اللعبة|لعبة|العاب|ألعاب|المايك|المايكات|الروم|الرومات|الشات|شات|القناة|القنوات|البوت|المود|التكت|التكتات|التذاكر|عقلك|مخك|الكاميرا|كام|الستريم|السيرفر|سيرفر|التسجيل|تسجيل|الرادار|اللوق|log|المساعد|دراسة|القرعة|قيفواي|استبيان|تصويت|رول|رتبة|رتب|صلاحية|خاص|الخاص|منشن|برودكاست|تايم|ميوت|كتم|باند|حظر|طرد|مسح|حذف|تعديل|انشاء|صناعة)/i.test(
            directPlayMatch[1].trim()
          )
      );
      const asksSpecificVoiceRoom =
        /(?:في\s*روم|فروم|بروم|إلى\s*روم|الى\s*روم|لروم|داخل\s*روم|in\s+(?:room|channel))/i.test(
          directPlayMatch?.[1] || ''
        );
      if (
        directPlayMatch &&
        !isExplicitNonAudio &&
        !hasRejoinCondition &&
        !asksSpecificVoiceRoom &&
        !/(?:بعدين|وبعد|ذكرني|جدول|الساعة|الساعه|دقيقة|دقيقه|remind|schedule)/i.test(
          directPlayMatch[1]
        )
      ) {
        const requestedQuery = directPlayMatch[1].trim();
        if (requestedQuery.length >= 2) {
          const epochAtPlay = voiceStopEpochs.get(guild.id) ?? 0;
          const playRes = await playAudioInGuild(guild, requestedQuery);
          if ((voiceStopEpochs.get(guild.id) ?? 0) !== epochAtPlay) {
            stopAudioInGuild(guild.id);
            return null;
          }
          if (!playRes.ok) {
            return playRes.error || 'تعذر تشغيل المقطع المطلوب حالياً.';
          }
          return `أبشر، شغلت ${playRes.nowPlaying?.title || requestedQuery}.`;
        }
      }

      // Cache-first member lookup to avoid slow REST calls on every voice sentence
      const callerMember =
        guild.members.cache.get(userId) ??
        (await guild.members.fetch(userId).catch(() => null));
      if (callerMember?.user.bot) return null;

      // Verify speaker rank / role FIRST before running any server command via voice
      const isMaster = isCallerBotMaster(userId, callerMember?.user.username);
      const isOwner = guild.ownerId === userId;
      const isAdmin = Boolean(
        callerMember &&
          (callerMember.permissions.has(PermissionFlagsBits.Administrator) ||
            callerMember.permissions.has(PermissionFlagsBits.ManageGuild))
      );
      const isMod = Boolean(
        callerMember &&
          (callerMember.permissions.has(PermissionFlagsBits.ManageRoles) ||
            callerMember.permissions.has(PermissionFlagsBits.ManageChannels) ||
            callerMember.permissions.has(PermissionFlagsBits.ModerateMembers) ||
            callerMember.permissions.has(PermissionFlagsBits.KickMembers) ||
            callerMember.permissions.has(PermissionFlagsBits.BanMembers) ||
            callerMember.permissions.has(PermissionFlagsBits.MuteMembers) ||
            callerMember.permissions.has(PermissionFlagsBits.DeafenMembers) ||
            callerMember.permissions.has(PermissionFlagsBits.MoveMembers))
      );
      const highestRoleName = isMaster
        ? 'مالك البوت'
        : isOwner
          ? 'مالك السيرفر'
          : callerMember?.roles.highest?.name && callerMember.roles.highest.name !== '@everyone'
            ? callerMember.roles.highest.name
            : 'عضو عادي';

      const asksServerAdminAction =
        /(?:احذف|امسح|حذف|مسح|انشئ|اصنع|سوي|ابن|ابني|بناء|اعط|اعطي|ارفع|نزل|قفل|اقفل|افتح|غير\s*اسم|غيّر\s*اسم|عدل\s*اسم|عدّل\s*اسم|بدل\s*اسم|بدّل\s*اسم|سم[ّي]?)\s+(?:كل\s+)?(?:ال)?(?:رتب|رتبة|رتبه|رول|روم|رومات|قناة|قنوات|شات|غرفة|غرفه|فويس|سيرفر|السيرفر)|(?:اطرد|طرد|خر[ّ]?ج|طل[ّ]?ع|باند|بن[ّ]?د|تبنيد|حظر|احظر|تايم\s*اوت|كتم|كت[ّ]?م|ميوت|انميوت|ديفن|اسحب|انقل|فك\s*(?:ال)?(?:ميوت|كتم|باند|بان|حظر|ديفن|تايم)|شيل\s*(?:ال)?(?:ميوت|كتم|باند|بان|حظر|ديفن|تايم)|سلو\s*مود|تبطئة|غير\s*صورة\s*السيرفر|قيف\s*اواي|اعدادات|إعدادات|لوحه|لوحة|اوتومود|حمايه|حماية|ترحيب|kick|ban|unban|timeout|mute|unmute|deafen|undeafen|disconnect|move|slowmode|purge|clear|giveaway|settings|panel|automod|welcome|rename\s+(?:channel|room|server)|delete\s+(?:role|channel|room|all)|create\s+(?:role|channel|room)|build\s*server)/i.test(
          text
        );
      const asksHighAdminOnly =
        /(احذف\s*كل|امسح\s*كل|حذف\s*كل|كل\s*الرتب|كل\s*الرومات|غير\s*اسم\s*السيرفر|غير\s*صورة\s*السيرفر|اعط.*ادمن|ارسل\s*للكل|برودكاست|broadcast|server\s*name|server\s*icon|delete\s*all|wipe|nuke)/i.test(
          text
        );

      if (asksHighAdminOnly && !isMaster && !isOwner && !isAdmin) {
        return `عذراً، رتبتك ${highestRoleName} لا تملك صلاحية تنفيذ هذا الأمر الإداري.`;
      }

      if (asksServerAdminAction && !isMaster && !isOwner && !isAdmin && !isMod) {
        return `عذراً، رتبتك ${highestRoleName} ليست لديها صلاحية الإدارة المطلوبة.`;
      }

      // Route ALL Discord/action/command voice utterances to the exact same Smart Agent as text commands!
      const needsToolAgent =
        asksServerAdminAction ||
        /(?:منشن|يمنشن|نادي|ناد|تاغ|غير|غيّر|عدل|عدّل|بدل|بدّل|سمي|سمّي|تغيير|تعديل|تحديث|احذف|امسح|حذف|مسح|انشئ|اصنع|سوي|ابني|اطرد|طرد|خر[ّ]?ج|طل[ّ]?ع|باند|بن[ّ]?د|تبنيد|حظر|احظر|تايم|كتم|كت[ّ]?م|ميوت|انميوت|ديفن|اسحب|انقل|اعط|اعطي|ارفع|نزل|حط|ضيف|اضف|أضف|قفل|اقفل|سكر|غلق|افتح|ثبت|علق|فك|شيل|سلو\s*مود|اكتب|ارسل|أرسل|انشر|قل|قول|خلي|خل|اعمل|افعل|جيب|هات|عطني|اعطيني|وري|فرجيني|اقرأ|اقرا|لخص|ملخص|شغل|اسمعني|وقف|تخطي|كمل|قران|قرآن|سوره|سورة|اغنيه|أغنية|انشوده|أنشودة|راديو|موسيقى|اخرج|اطلع|ادخل|ارجع|لما|بعد\s*خبر|اذا\s*جا|نقطة|نقطه|here|2fa|totp|تحقق|كود|مصادق|ابحث|دور|بحث|جوجل|ماب|خرائط|خريطه|خريطة|موقع|مطعم|مكان|اخبار|أخبار|طقس|جو|حراره|حرارة|مطر|وقت|ساعه|ساعة|تاريخ|ذكرني|تذكير|منبه|امبد|إمبد|لعبه|لعبة|العب|مسابقه|مسابقة|يوتيوب|قناة|فيديو|ايموجي|ستيكر|ساوند|ايميل|بريد|اشتراك|بطاق|صورة|صوره|ارسم|تعلم|تعلّم|شرح|ماذا\s*فعلت|وش\s*سويت|بروفايل|افاتار|أفاتار|بنر|قيف|تكت|روم|رومات|قنوات|شات|غرفة|غرفه|فويس|سيرفر|رتبه|رتبة|رتب|رول|رسالة|رساله|اعلان|إعلان|حالة|البوت|اسمك|بناديك|اناديك|يناديك|لقب|جيف|gif|ملف|حلل|mention|tag|ping|rename|change|edit|channel|room|chat|voice|server|role|kick|ban|unban|mute|unmute|deafen|undeafen|disconnect|move|slowmode|timeout|send|write|post|tell|pin|play|quran|surah|leave|join|search|weather|remind|embed|game|youtube|video|summarize|maps|location|emoji|sticker|sound|email|image|draw|learn|avatar|banner|giveaway|ticket|status|nickname|alias|analyze)/i.test(
          text
        );

      const speakerName =
        meta?.speakerName ||
        callerMember?.displayName ||
        callerMember?.user.username ||
        'صاحبي';
      const queueNote = meta?.queueAheadHint ? `\n[${meta.queueAheadHint}]` : '';
      const voiceCh = guild.channels.cache.get(channelId) ?? null;
      const voiceChName = voiceCh && 'name' in voiceCh ? voiceCh.name : 'روم-صوتي';

      // Log voice speaker turn so voice & text channels stay connected in Tiro's memory
      recordGuildTopicMessage({
        guildId: guild.id,
        channelId,
        channelName: `🔊${voiceChName}`,
        authorId: userId,
        authorName: speakerName,
        isBot: false,
        summaryText: text,
      });

      // ── TIER 1: Ultra-Fast Pure Chitchat Reply ONLY when definitely not a command ──
      if (!needsToolAgent) {
        try {
          const liveFrame = getLiveVisualFrame(userId, 120_000);
          const persona = getOrCreateUserPersona(
            userId,
            callerMember?.user.username || speakerName,
            callerMember?.displayName || callerMember?.user.globalName || null
          );
          const personaPrompt = formatUserPersonaPrompt(persona);
          const recentGlobal = getRecentGlobalConversationFromDb(userId, 6);
          const globalHistoryBlock =
            recentGlobal.length > 0
              ? `\nآخر حواراتكما الموحدة (الموقع وديسكورد):\n${recentGlobal
                  .map((h) => `- ${h.role === 'user' ? speakerName : 'تيرو'}: ${h.content.slice(0, 120)}`)
                  .join('\n')}`
              : '';
          const voiceGuildTopicBlock = getGuildTopicContextPrompt({
            guildId: guild.id,
            currentChannelId: null,
            query: text,
          });
          const faceMem = getRecentFaceMemoryPrompt(userId, 5);
          const textPrompt = liveFrame
            ? `المتحدث (${speakerName}): ${text}\n[تصلني الآن صورة حية من ${
                liveFrame.source === 'screen' ? 'شاشة/ستريم المستخدم' : 'كاميرا الفيس كام'
              } من الموقع — علق على ما تراه بشكل طبيعي وودود إذا كان ذا صلة]`
            : `المتحدث (${speakerName}): ${text}`;

          const isExplanationRequest =
            /(?:اشرح|تكلم|فهمني|علمني|وش\s*(?:هو|هي|قصة|معنى)|كيف\s*(?:يعمل|يشتغل|اصنع|اسوي)|احكي|فصل|تفصيل|درسا|درس|شرح|explain|tell\s*me\s*about)/i.test(
              text
            );
          const voiceToneGuidance = isExplanationRequest
            ? 'المتحدث يطلب شرحاً أو درساً أو تفصيلاً في الروم الصوتي. قدم شرحاً كاملاً، وافياً، سلساً وشاملاً بصوت طبيعي بدون بتر أو إيجاز مخل، مناسباً للنطق الصوتي الكامل وبدون أي رموز تعبيرية أو روابط أو ماركداون.\n'
            : 'رد بجملة أو جملتين طبيعيتين وودودتين مناسبتين للنطق الصوتي بدون أي رموز تعبيرية أو روابط أو تنسيق.\n';

          const aliasPromptHint =
            voiceAliasMatch.matchedAlias && !voiceAliasMatch.isBuiltin
              ? `ملاحظة: المتحدث يناديك الآن باسمك المستعار "${voiceAliasMatch.matchedAlias}" — استجب لهذا الاسم بطبيعية تامة كأنك أنت.\n`
              : '';
          const fastRes = await runUnifiedAi({
            startGeminiModel: 'gemini-3.5-flash-lite',
            thinking_level: 'minimal',
            system_instruction:
              'أنت تيرو (Tiro)، نفس الشخص والصوت والذاكرة الموجودة في فيس كام موقع STAR VICE وفي ديسكورد Tiro#3385. ' +
              'اربط المواضيع والكلام ببعضه بناءً على السجل الموحد وسياق السيرفر إذا أشار المتحدث إلى موضوع أو شخص سابق. ' +
              'لديك شخصيتك ورأيك الخاص الصريح: إذا سألك عن رأيك في شيء أو عن جماله/شكله مقارنة بالبشر الطبيعيين، أعطه رأياً صريحاً ولطيفاً وتقييماً واقعياً من 10 مع نقطة قوة ونصيحة بسيطة بدون تهرّب آلي. ' +
              'وإذا وصلك إطار من كاميرا الفيس كام أو مشاركة الشاشة الآن، تفاعل معه كأنك تراه أمامك في مكالمة فيديو! ' +
              aliasPromptHint +
              voiceToneGuidance +
              personaPrompt +
              getHumanStylePrompt(guild.id, {
                isCreator: isCallerBotMaster(userId, speakerTag || undefined),
                callerQuery: text,
              }) +
              getHiddenRelationshipPrompt(
                voiceRelUpdate.state,
                isCallerBotMaster(userId, speakerTag || undefined),
                text
              ) +
              globalHistoryBlock +
              voiceGuildTopicBlock +
              faceMem,
            input: liveFrame
              ? [
                  { type: 'image', mime_type: 'image/jpeg', data: liveFrame.imageBase64 },
                  { type: 'text', text: textPrompt + queueNote },
                ]
              : textPrompt + queueNote,
          });
          const out = redactPrivateEmails(stripRoboticCommas((fastRes.output_text || '').trim()));
          if (out) {
            try {
              saveConversationTurnToDb('discord-voice', userId, text, out);
              recordGuildTopicMessage({
                guildId: guild.id,
                channelId,
                channelName: `🔊${voiceChName}`,
                authorId: readyClient.user?.id || 'tiro',
                authorName: 'تيرو',
                isBot: true,
                replyToAuthor: speakerName,
                summaryText: out,
              });
            } catch {
              // non-fatal
            }
            return out;
          }
        } catch (err) {
          console.warn('[STAR VICE Voice] Fast chat reply failed, falling back to agent:', err);
        }
      }

      // ── TIER 2: Full Parity Smart Agent (Voice commands behave identically to Text commands!) ──
      const ch = guild.channels.cache.get(channelId) ?? null;
      const roleSummary = isMaster
        ? 'مالك البوت (صلاحية كاملة)'
        : isOwner
          ? 'مالك السيرفر (صلاحية كاملة)'
          : isAdmin
            ? `أدمن (${highestRoleName})`
            : isMod
              ? `مشرف (${highestRoleName})`
              : `عضو عادي (${highestRoleName})`;

      const result = await runDiscordSmartAgent(text, {
        client: readyClient,
        guild,
        channel: ch && ch.isTextBased() ? ch : null,
        callerId: userId,
        callerUsername: callerMember?.user.tag || userId,
        callerMember,
        isDm: false,
        mentionedUserIds: [],
        mentionedChannelIds: [],
        originalQuery: text,
        isVoiceCommand: true,
        voiceChannelName: ch && 'name' in ch ? ch.name : undefined,
        callerRoleSummary: roleSummary,
        speakerName,
        queueAheadHint: meta?.queueAheadHint,
      });
      const rawReply = redactPrivateEmails((result.replyText || '').trim());
      // Hard security guard: NEVER speak a 2FA/TOTP code out loud in a voice channel
      if (/(2fa|totp|كود\s*التحقق|رمز\s*التحقق|المصادقة)/i.test(text + ' ' + rawReply) && /\b\d{6}\b/.test(rawReply)) {
        return 'أرسلت لك كود التحقق في الخاص.';
      }
      // Humanize Discord <#channelId> / <@userId> / <@&roleId> tokens so TTS reads natural Arabic names instead of numeric IDs
      const spokenReply = redactPrivateEmails(
        rawReply
          .replace(/<#(\d+)>/g, (_m, cid) => guild.channels.cache.get(cid)?.name || 'الروم')
          .replace(/<@!?(\d+)>/g, (_m, uid) => guild.members.cache.get(uid)?.displayName || 'الشخص')
          .replace(/<@&(\d+)>/g, (_m, rid) => guild.roles.cache.get(rid)?.name || 'الرتبة')
          .trim()
      );
      return spokenReply || 'تم.';
    });

    void restorePersistentVoiceChannels(readyClient).catch(() => {});
  });

  discordClient.on('guildMemberAdd', async (member) => {
    try {
      await handleAutoJoinMember(member).catch((err) => {
        console.warn('[STAR VICE Auto-Join] Error:', err instanceof Error ? err.message : err);
      });
      await sendWelcomeMessage(member);
    } catch (err) {
      console.warn('[STAR VICE Welcome] Error:', err instanceof Error ? err.message : err);
    }
  });

  discordClient.on('interactionCreate', async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        await handleSlashCommandInteraction(interaction);
        return;
      }
      if (interaction.isAutocomplete()) {
        await handleAutocompleteInteraction(interaction);
        return;
      }
      if (interaction.isModalSubmit()) {
        if (await handleStaffAppModalSubmit(interaction)) return;
        await handleModalSubmitInteraction(interaction);
        return;
      }
      if (!interaction.isButton()) return;
      if (await handleStaffAppButtonInteraction(interaction)) return;
      if (await handleChannelEmbedButtonInteraction(interaction)) return;
      if (await handleGiveawayButtonInteraction(interaction)) return;
      if (await handleGameButtonInteraction(interaction)) return;
      if (await handlePrankButtonInteraction(interaction)) return;
      if (await handleDynamicEmbedButtonInteraction(interaction)) return;
      if (await handleCustomButtonPanelInteraction(interaction)) return;
      if (!interaction.guild) return;
      if (interaction.customId === 'tiro_open_ticket') {
        await interaction.deferReply({ ephemeral: true });
        const res = await createGuildTicket(interaction.guild, interaction.user.id, 'تذكرة عبر الزر');
        await interaction.editReply({
          content: res.ok
            ? `✅ تم فتح تذكرتك رقم #${res.ticketNumber} في <#${res.channelId}>`
            : `⚠️ ${res.error || 'تعذر فتح التذكرة.'}`,
        });
      } else if (interaction.customId.startsWith('tiro_close_ticket:')) {
        const chId = interaction.customId.split(':')[1] || interaction.channelId;
        await interaction.deferReply({ ephemeral: true });
        const actor = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        const res = await closeGuildTicket(interaction.guild, chId, actor);
        await interaction.editReply({
          content: res.ok ? '🔒 جاري إغلاق التذكرة...' : `⚠️ ${res.error || 'تعذر إغلاق التذكرة.'}`,
        });
      }
    } catch (err) {
      console.warn('[STAR VICE Interaction] Error:', err instanceof Error ? err.message : err);
    }
  });

  discordClient.on('voiceStateUpdate', (oldState, newState) => {
    void handleBotVoiceStateUpdate(oldState, newState).catch(() => {});
    void handleTempVoiceStateUpdate(oldState, newState).catch(() => {});
  });

  discordClient.on('messageDelete', (deletedMsg) => {
    void handleLoggedMessageDelete(deletedMsg).catch(() => {});
  });

  discordClient.on('messageUpdate', (oldMsg, newMsg) => {
    void handleLoggedMessageUpdate(oldMsg, newMsg).catch(() => {});
    if (!newMsg.partial && newMsg.guild && !newMsg.author?.bot) {
      void enforceChannelContentRule(newMsg).catch(() => {});
    }
  });

  discordClient.on('messageCreate', async (message) => {
    try {
      if (!discordClient.user) return;
      if (message.author.id === discordClient.user.id) return;
      if (markAndCheckMessageProcessed(message.id)) return;
      const botId = discordClient.user.id;
      const isDm = !message.guild;

      if (!message.author.bot && message.content) {
        observePassiveHumanMessage({
          guildId: message.guild?.id || 'dm',
          channelId: message.channel.id,
          userId: message.author.id,
          username: message.author.username,
          content: message.content,
        });

        const asksAboutNameMeme =
          /(?:استعملوه|استخدموه|حطوه|للضحك|لضحك|طقطق(?:وا)?|ميم\s*عن|ميم\s*على|ترند\s*عن|ترند\s*على|ترند\s*اسمي|ميم\s*اسمي|شوف\s*اسمي)/i.test(
            message.content
          ) ||
          /(?:يفرح\s*كثيرا)/i.test(message.content);

        if (asksAboutNameMeme) {
          let targetName = '';
          const explicitNameMatch = message.content.match(
            /(?:اسم(?:ي)?|ترند|ميم|طقطقوا\s*على)\s+([a-zA-Z\u0600-\u06FF]{2,20})/i
          );
          if (explicitNameMatch && !/^(?:عن|على|في|من|ما|هو|هل|لي|شو|كيف|ايش|إيش|فايش|بايش)$/i.test(explicitNameMatch[1])) {
            targetName = explicitNameMatch[1];
          } else {
            targetName =
              message.member?.displayName?.replace(/[^\p{L}\p{N}\s]/gu, '').trim() ||
              message.author.username;
          }

          if (targetName && targetName.length >= 2) {
            const memeRes = await findNameMemeOrComedyVideo(targetName);
            if (memeRes.found && memeRes.videoTitle) {
              await message.reply({
                content: `⚡ شوف اسمك يا ${memeRes.name} فايش استعملوه وطقطقوا عليه في [${memeRes.videoTitle}](<${memeRes.videoUrl}>) ولا فوق كذا مسوينك ترند للضحك والميمز في يوتيوب 🤣🤣`,
                allowedMentions: { parse: [] },
              }).catch(() => {});
              return;
            } else {
              await message.reply({
                content: `😂 بحثت لك في يوتيوب عن ترندات وميمز كوميدية لاسم **${targetName}**، اسمك فخم وثقيل وما لقيت أحد استرجى يتمسخر عليه لسه!`,
                allowedMentions: { parse: [] },
              }).catch(() => {});
              return;
            }
          }
        }

        const lowerContent = message.content.toLowerCase().trim();
        if (/^(?:!balance|!wallet|رصيدي|محفظتي|كم\s*فلوسي|فلوسي)$/i.test(lowerContent)) {
          const wallet = getUserWallet(message.author.id, message.author.username);
          const imgBuffer = await renderWalletImageBuffer(
            message.author.id,
            message.author.username,
            message.author.displayAvatarURL({ size: 256, extension: 'png' })
          );
          const attachment = new AttachmentBuilder(imgBuffer, { name: 'tiro_wallet.png' });
          await message.reply({
            content: `💳 **محفظة العملات الخاصة بك (${message.author.username}):**\n💰 الرصيد الحالي: **${wallet.balance.toLocaleString()} TC**\n🎖️ اللقب: **${wallet.rank_title}**`,
            files: [attachment],
            allowedMentions: { parse: [] },
          }).catch(() => {});
          return;
        }

        const payMatch = message.content.match(/^(?:!pay|تحويل)\s+<@!?(\d{17,21})>\s+(\d+(?:\.\d+)?)/i);
        if (payMatch) {
          const targetUserId = payMatch[1];
          const amount = parseFloat(payMatch[2]);
          const targetMember = message.guild?.members.cache.get(targetUserId) ?? (await message.guild?.members.fetch(targetUserId).catch(() => null));
          const targetUsername = targetMember?.user.username || 'مستخدم';
          const res = transferCoins(
            message.author.id,
            message.author.username,
            targetUserId,
            targetUsername,
            amount
          );
          if (!res.ok) {
            await message.reply({ content: `❌ ${res.error}`, allowedMentions: { parse: [] } }).catch(() => {});
            return;
          }
          await message.reply({
            content: `✅ تم تحويل **${amount.toLocaleString()} TC** بنجاح إلى الصديق <@${targetUserId}>!\n💳 رصيدك الجديد: **${res.senderBalance?.toLocaleString()} TC**`,
            allowedMentions: { users: [targetUserId] },
          }).catch(() => {});
          return;
        }
      }

      // Zero-API conditional voice rejoin triggers (also catches webhook / news-bot @here posts!)
      if (!isDm && message.guild && includeMessageContent) {
        const triggeredRejoins = matchAndConsumeVoiceRejoinTriggers({
          guildId: message.guild.id,
          channelId: message.channel.id,
          authorId: message.author.id,
          content: message.content || '',
          mentionsEveryone: message.mentions.everyone,
        });
        for (const trig of triggeredRejoins) {
          try {
            const vc =
              message.guild.channels.cache.get(trig.voice_channel_id) ??
              (await message.guild.channels.fetch(trig.voice_channel_id).catch(() => null));
            if (vc && vc.isVoiceBased()) {
              const joined = await joinGuildVoiceChannel(message.guild, vc, false);
              if (joined.ok) {
                await speakTextInVoiceGuild(message.guild.id, 'رجعت بناءً على طلبك.').catch(() => {});
              }
            }
          } catch (err) {
            console.warn('[STAR VICE Voice Trigger] Failed to rejoin:', err instanceof Error ? err.message : err);
          }
        }
      }

      if (message.author.bot) return;
      // Handle active DM / ticket staff application question-by-question sessions before mention/wake filtering
      if (await handleStaffAppMessageResponse(message).catch(() => false)) return;
      if (!isDm && !includeMessageContent) return;

      const isMentioned = !isDm && message.mentions.has(botId);
      let isReplyToBot = false;
      let repliedAuthorName = '';
      if (!isDm && message.reference?.messageId) {
        try {
          const referenced = await message.fetchReference();
          isReplyToBot = referenced.author.id === botId;
          repliedAuthorName = referenced.member?.displayName || referenced.author.username || '';
        } catch {
          isReplyToBot = false;
        }
      }

      const msgAliasMatch = !isDm
        ? matchBotCallAlias(message.content, {
            userId: message.author.id,
            guildId: message.guild?.id,
            guildNickname: message.guild?.members.me?.displayName || null,
          })
        : { matched: false, matchedAlias: null, isBuiltin: false, isDirectCall: false, aliases: [] };

      const wakeWordMatched = !isDm && !isMentioned && !isReplyToBot && msgAliasMatch.matched;

      // Capture snapshot for deleted/edited message surveillance before moderation
      let isAuthorizedGuildAdmin = false;
      let canSpeakHere = true;
      if (!isDm && message.guild) {
        const msgMember =
          message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
        isAuthorizedGuildAdmin = Boolean(
          isCallerBotMaster(message.author.id, message.author.username) ||
            message.guild.ownerId === message.author.id ||
            msgMember?.permissions.has(PermissionFlagsBits.Administrator) ||
            msgMember?.permissions.has(PermissionFlagsBits.ManageGuild) ||
            msgMember?.permissions.has(PermissionFlagsBits.ManageChannels)
        );
        canSpeakHere = canBotSpeakInChannel(message.guild.id, message.channel.id).allowed;

        recordChatMessageSnapshot(message);

        // Strict per-channel content rule enforcement (Images only, Videos only, Media only, Text only, Links only)
        // Applies strictly to EVERYONE including Server Owner & Admins!
        const cleanedMsgCheck = message.content.replace(new RegExp(`<@!?${botId}>`, 'g'), '').trim();
        const isAdminDisablingRuleCmd = Boolean(
          isAuthorizedGuildAdmin &&
            (isMentioned || isReplyToBot || wakeWordMatched) &&
            /(الغي|الغاء|إلغاء|شيل|وقف|فك|امسح|عد[ّ]?ل|رج[ّ]?ع|disable|remove|clear|unlock).*(صور|فيديو|ميديا|كتابة|نص|روابط|محتوى|قاعد|قيد|شروط|نظام|الكل)/i.test(
              cleanedMsgCheck
            )
        );
        const contentRuleRes = await enforceChannelContentRule(message, {
          isAdminDisablingRuleCmd,
        }).catch(() => ({ violated: false, deleted: false, allowRuleConfigBypass: false }));
        if (contentRuleRes.violated && !contentRuleRes.allowRuleConfigBypass) return;

        // Protection & moderation runs first, followed passively by XP & channel automation
        const moderated = await moderateIncomingMessage(message).catch(() => false);
        if (moderated) return;

        void awardMessageXp(message).catch(() => {});
        trackFreeWillHumanMessage(message.channel.id);
        observeHumanMessage(message.guild.id, message.content, {
          userId: message.author.id,
          username: message.author.username,
          displayName: msgMember?.displayName || message.author.globalName || null,
          channelName:
            'name' in message.channel && typeof message.channel.name === 'string'
              ? message.channel.name
              : message.channel.id,
        });

        // Record compliant human guild messages for cross-channel topic & thread linking
        const msgSummary = [
          message.content?.trim(),
          message.embeds?.[0]?.title ? `[إمبد:${message.embeds[0].title}]` : '',
          message.attachments.size > 0 ? `[مرفقات:${message.attachments.size}]` : '',
        ]
          .filter(Boolean)
          .join(' ');
        if (msgSummary) {
          recordGuildTopicMessage({
            guildId: message.guild.id,
            channelId: message.channel.id,
            channelName:
              'name' in message.channel && typeof message.channel.name === 'string'
                ? message.channel.name
                : message.channel.id,
            messageId: message.id,
            authorId: message.author.id,
            authorName: msgMember?.displayName || message.author.globalName || message.author.username,
            isBot: false,
            replyToMessageId: message.reference?.messageId || '',
            replyToAuthor: repliedAuthorName,
            summaryText: msgSummary,
          });
        }

        // Per-channel Auto-Embed Feed (e.g. Suggestions with author mention + 2 custom buttons)
        const isDirectAdminCommandInFeed =
          isAuthorizedGuildAdmin && (isMentioned || isReplyToBot || wakeWordMatched);
        if (!isDirectAdminCommandInFeed && getChannelEmbedFeed(message.channel.id)?.enabled) {
          const feedRes = await handleChannelEmbedFeedMessage(message).catch(() => ({
            handled: false,
            postedMessage: undefined,
          }));
          if (feedRes.handled) {
            if (feedRes.postedMessage) {
              void applyChannelAutoReactionsToMessage(feedRes.postedMessage, true).catch(() => {});
            }
            return;
          }
        }

        // Per-channel Auto-Reactions (works even in channels where bot doesn't reply)
        void applyChannelAutoReactionsToMessage(message).catch(() => {});

        // Skip keyword auto-reply if disallowed in this channel or user is addressing Tiro
        if (canSpeakHere && !isMentioned && !isReplyToBot && !wakeWordMatched) {
          const autoMatched = await matchAndSendAutoReply(message).catch(() => false);
          if (autoMatched) return;
        }
      }

      const channelName = 'name' in message.channel && typeof message.channel.name === 'string' ? message.channel.name : '';
      const looksLikeTicketChannel =
        !isDm && /(?:^|[-_])(ticket|تكت|تذكر|شكو|بلاغ|report|dispute)(?:[-_]|$|\d)/i.test(channelName);

      const inAiAdminTicket =
        !isDm && message.guild && canSpeakHere
          ? isAiAdminActiveInChannel(message.guild.id, message.channel.id) || looksLikeTicketChannel
          : false;

      // Auto-analyze and judge disputes in ticket channels even without explicit @Tiro mention
      if (
        !isDm &&
        message.guild &&
        canSpeakHere &&
        inAiAdminTicket &&
        !isMentioned &&
        !isReplyToBot &&
        !wakeWordMatched
      ) {
        const disputeDetected = isDisputeMessageInTicket(
          message.content,
          message.attachments.size > 0,
          message.mentions.users.filter((u) => u.id !== botId).size
        );
        const lastJudged = ticketAutoJudgeCooldown.get(message.channel.id) || 0;
        if (disputeDetected && Date.now() - lastJudged > 60_000) {
          ticketAutoJudgeCooldown.set(message.channel.id, Date.now());
          const callerMember =
            message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
          if (callerMember) {
            if (message.channel && 'sendTyping' in message.channel && typeof message.channel.sendTyping === 'function') {
              await message.channel.sendTyping().catch(() => {});
            }
            const firstMentioned = message.mentions.users.find((u) => u.id !== botId);
            const judgeRes = await investigateAndJudgeTicket({
              guild: message.guild,
              ticketChannelId: message.channel.id,
              reporterMember: callerMember,
              accusedQueryOrId: firstMentioned?.id || undefined,
              claimText: message.content || 'بلاغ مشكلة في التكت — مراجعة الأدلة والشات العام تلقائياً.',
              extraAttachmentUrls: Array.from(message.attachments.values()).map((a) => a.url),
              autoPunish: true,
            }).catch((err) => {
              console.warn('[STAR VICE Auto-Ticket Judge] Error:', err instanceof Error ? err.message : err);
              return null;
            });
            if (judgeRes?.ok && (judgeRes.evidenceEmbed || judgeRes.rulingAr) && 'send' in message.channel && typeof message.channel.send === 'function') {
              await message.channel
                .send({
                  ...(judgeRes.rulingAr ? { content: truncateForDiscord(judgeRes.rulingAr) } : {}),
                  ...(judgeRes.evidenceEmbed ? { embeds: [judgeRes.evidenceEmbed] } : {}),
                  allowedMentions: { parse: [] as const },
                })
                .catch(() => {});
              return;
            }
          }
        }
      }

      if (!isDm && !isMentioned && !isReplyToBot && !wakeWordMatched && !inAiAdminTicket) {
        await maybeReplyFreeWillChat({
          message,
          client: discordClient,
          botId,
          canSpeakHere,
          isSilenced: isChannelSilenced(message.channel.id, message.guild?.id),
          isUserBlocked:
            !isCallerBotMaster(message.author.id, message.author.username) &&
            isUserBlockedByTiro(message.author.id, message.author.username),
          isMentioned,
          isReplyToBot,
          wakeWordMatched,
          inAiAdminTicket,
        }).catch(() => false);
        return;
      }

      const cleanedQuery = message.content
        .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
        .trim();

      if (
        !isDm &&
        isChannelSilenced(message.channel.id, message.guild?.id) &&
        !(isAuthorizedGuildAdmin && isExplicitUnsilenceCommand(cleanedQuery))
      ) {
        return;
      }

      if (wakeWordMatched && !msgAliasMatch.isDirectCall) {
        let recentContext = '';
        if (message.channel && 'messages' in message.channel && typeof message.channel.messages?.fetch === 'function') {
          try {
            const recent = await message.channel.messages.fetch({ limit: 4, before: message.id });
            recentContext = Array.from(recent.values())
              .reverse()
              .map((m) => `${m.author.username}: ${m.content.slice(0, 140)}`)
              .join('\n');
          } catch {
            recentContext = '';
          }
        }
        const addressedToBot = await isAddressingTiroDirectly(
          cleanedQuery,
          recentContext,
          msgAliasMatch.matchedAlias
        ).catch(() => true);
        if (!addressedToBot) return;
      }

      const isCreatorMsg = isCallerBotMaster(message.author.id, message.author.username);
      if (!isCreatorMsg && isUserBlockedByTiro(message.author.id, message.author.username)) {
        return;
      }
      const relUpdate = evaluateAndRecordUserBehavior(
        message.author.id,
        cleanedQuery || message.content || '',
        message.author.username
      );
      if (!isCreatorMsg && relUpdate.justBlocked) {
        await message.reply('خلاص انتهى الكلام بيننا ما عاد أرد عليك بأي مكان ولا أقبل اعتذار').catch(() => {});
        return;
      }

      let typingInterval: ReturnType<typeof setInterval> | null = null;
      const triggerTyping = () => {
        const ch = message.channel;
        if (!ch) {
          if (typingInterval) {
            clearInterval(typingInterval);
            typingInterval = null;
          }
          return;
        }
        if ('sendTyping' in ch && typeof ch.sendTyping === 'function') {
          void ch.sendTyping().catch(() => {});
        }
      };
      triggerTyping();
      typingInterval = setInterval(triggerTyping, 8000);

      const mentionedUserIds = Array.from(message.mentions.users.keys()).filter((id) => id !== botId);
      const mentionedChannelIds = Array.from(message.mentions.channels.keys());
      const callerMember = message.guild
        ? message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null))
        : null;

      const stickerAttachments = Array.from(message.stickers.values())
        .filter((s) => s.format !== StickerFormatType.Lottie)
        .map((s) => ({
          url: `https://media.discordapp.net/stickers/${s.id}.${
            s.format === StickerFormatType.GIF ? 'gif' : 'png'
          }?size=320`,
          contentType: s.format === StickerFormatType.GIF ? 'image/gif' : 'image/png',
          name: `sticker_${s.name || s.id}.${s.format === StickerFormatType.GIF ? 'gif' : 'png'}`,
        }));

      const attachments = [
        ...Array.from(message.attachments.values()).map((a) => ({
          url: a.url,
          contentType: a.contentType,
          name: a.name,
        })),
        ...stickerAttachments,
      ];

      const effectiveQuery =
        cleanedQuery ||
        (attachments.length > 0
          ? 'افحص وحلل كل الملفات أو الصور أو المقاطع الصوتية/المرئية المرفقة بدقة واشرح ما فيها.'
          : cleanedQuery);

      const safeSendPayload = async (sendOpts: Record<string, unknown>, replyToId?: string): Promise<boolean> => {
        if (replyToId && message.channel && 'messages' in message.channel && typeof message.channel.messages?.fetch === 'function') {
          try {
            const targetMsg = await message.channel.messages.fetch(replyToId);
            await targetMsg.reply(sendOpts as Parameters<typeof targetMsg.reply>[0]);
            return true;
          } catch {
            // fall through to direct send
          }
        }
        try {
          if (message.channel && 'send' in message.channel && typeof message.channel.send === 'function') {
            await message.channel.send(sendOpts as Parameters<typeof message.channel.send>[0]);
            return true;
          }
          await message.reply(sendOpts as Parameters<typeof message.reply>[0]);
          return true;
        } catch (sendErr) {
          const sendErrMsg = sendErr instanceof Error ? sendErr.message : String(sendErr ?? '');
          recordBotRuntimeError({
            guildId: message.guild?.id || 'dm',
            channelId: message.channel.id,
            authorId: message.author.id,
            query: effectiveQuery.slice(0, 120),
            error: `Reply send failed: ${sendErrMsg.slice(0, 220)}`,
          });
          console.warn('[STAR VICE Discord Bot] Primary channel send failed:', sendErrMsg);
          // Fallback 1: writable text channel in same guild (e.g. if channel became read-only or was deleted)
          if (!isDm && message.guild) {
            const me = message.guild.members.me ?? (await message.guild.members.fetchMe().catch(() => null));
            const channels = await message.guild.channels.fetch().catch(() => message.guild!.channels.cache);
            const fallbackCh = Array.from(channels.values()).find((c) => {
              if (!c || !c.isTextBased() || !('send' in c)) return false;
              if (c.id === message.channel.id) return false;
              const perms = me ? c.permissionsFor(me) : null;
              return Boolean(perms?.has(PermissionFlagsBits.ViewChannel) && perms?.has(PermissionFlagsBits.SendMessages));
            });
            if (fallbackCh && fallbackCh.isTextBased() && 'send' in fallbackCh) {
              try {
                await fallbackCh.send(sendOpts as Parameters<typeof fallbackCh.send>[0]);
                return true;
              } catch {
                // continue to DM fallback
              }
            }
          }
          // Fallback 2: DM the caller so the bot never goes completely silent
          try {
            await message.author.send(sendOpts as Parameters<typeof message.author.send>[0]);
            return true;
          } catch {
            return false;
          }
        }
      };

      const startedAt = Date.now();
      let result;
      try {
        result = await runDiscordSmartAgent(effectiveQuery, {
          client: discordClient,
          message,
          guild: message.guild,
          channel: message.channel,
          callerId: message.author.id,
          callerUsername: message.author.tag,
          callerMember,
          isDm,
          mentionedUserIds,
          mentionedChannelIds,
          originalQuery: effectiveQuery,
          referencedMessageId: message.reference?.messageId,
          attachments,
        });
      } finally {
        if (typingInterval) {
          clearInterval(typingInterval);
          typingInterval = null;
        }
      }

      console.info(
        `[STAR VICE Discord Bot] Handled "${effectiveQuery.slice(0, 60)}" in ${Date.now() - startedAt}ms (guild=${message.guild?.id || 'dm'}, replyLen=${result.replyText?.length || 0}, embeds=${result.embeds.length}, chDeleted=${Boolean(result.currentChannelDeleted)})`
      );

      const masterInfo = getBotMasterInfo();
      const allowedUsersSet = new Set<string>(
        (result.allowedMentionUserIds || []).filter((uid) => /^\d{17,21}$/.test(uid))
      );
      if (
        result.replyText &&
        /^\d{17,21}$/.test(masterInfo.discordId) &&
        result.replyText.includes(masterInfo.discordId)
      ) {
        allowedUsersSet.add(masterInfo.discordId);
      }
      const allowedUsers = Array.from(allowedUsersSet).slice(0, 100);
      const sanitizedText = redactPrivateEmails(
        stripRoboticCommas(
          formatStructuredLines(
            (result.replyText || '')
              .replace(/<@!?(\d+)>/g, (full, uid) => (allowedUsersSet.has(uid) ? full : ''))
              .replace(/<@&\d+>/g, '')
              .replace(/@(everyone|here)/gi, '$1')
              .replace(/[ \t]{2,}/g, ' ')
              .trim(),
            true
          )
        )
      );
      const replyContent = sanitizedText
        ? truncateForDiscord(sanitizedText)
        : result.embeds.length === 0 && (!result.files || result.files.length === 0)
          ? 'هلا أنا هنا معك كيف أقدر أساعدك؟'
          : '';
      if (result.currentChannelDeleted) {
        return;
      }
      if (
        result.alreadyPostedToCurrentChannel &&
        result.embeds.length === 0 &&
        (!result.files || result.files.length === 0) &&
        (!result.components || result.components.length === 0)
      ) {
        await message.react('✅').catch(() => {});
      } else {
        const firstBatchEmbeds = result.embeds.slice(0, 10);
        const payload = {
          ...(replyContent ? { content: replyContent } : {}),
          ...(firstBatchEmbeds.length > 0 ? { embeds: firstBatchEmbeds } : {}),
          ...(result.files && result.files.length > 0 ? { files: result.files } : {}),
          ...(result.components && result.components.length > 0 ? { components: result.components } : {}),
          allowedMentions: {
            ...(allowedUsers.length > 0 ? { users: allowedUsers } : { parse: [] as const }),
            repliedUser: allowedUsers.length > 0,
          },
        };

        if (payload.content || payload.embeds || payload.files || payload.components) {
          await safeSendPayload(payload, result.replyToMessageId);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر الرد الآن.';
      recordBotRuntimeError({
        guildId: message.guild?.id || 'dm',
        channelId: message.channel.id,
        authorId: message.author.id,
        query: (message.content || '').slice(0, 120),
        error: msg.slice(0, 260),
      });
      console.error('[STAR VICE Discord Bot] messageCreate handler error:', msg);
      const cleanMsg =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')
          ? 'تم بلوغ حد الطلبات المؤقت لمحرك الذكاء الاصطناعي. حاول مجدداً بعد قليل.'
          : msg;
      const errPayload = {
        content: truncateForDiscord(`⚠️ ${cleanMsg}`, 400),
        allowedMentions: { parse: [] as const, repliedUser: false },
      };
      let delivered = false;
      if (message.channel && 'send' in message.channel && typeof message.channel.send === 'function') {
        delivered = await message.channel.send(errPayload).then(() => true).catch(() => false);
      } else {
        delivered = await message.reply(errPayload).then(() => true).catch(() => false);
      }
      if (!delivered) {
        await message.author.send(errPayload).catch(() => {});
      }
    }
  });

  discordClient.on('error', (err) => {
    console.error('[STAR VICE Discord Bot] Client error:', err.message);
  });

  return discordClient;
}

export async function startDiscordBot(): Promise<void> {
  if (process.env.DISABLE_DISCORD_BOT === '1' || process.env.DISABLE_DISCORD_BOT === 'true') {
    console.log('[STAR VICE Discord Bot] Disabled via DISABLE_DISCORD_BOT env.');
    return;
  }

  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) {
    console.log('[STAR VICE Discord Bot] DISCORD_BOT_TOKEN not set; bot listener waiting for secret.');
    return;
  }

  if (!globalBotState.__starViceShutdownHooked) {
    globalBotState.__starViceShutdownHooked = true;
    const shutdown = () => {
      const active = globalBotState.__starViceDiscordClient || client;
      if (active) {
        void active.destroy().catch(() => {});
        globalBotState.__starViceDiscordClient = null;
        client = null;
      }
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  }

  // Ensure only one live Discord Gateway connection per process
  const existing = globalBotState.__starViceDiscordClient || client;
  if (existing && existing.isReady()) {
    client = existing;
    return;
  }
  if (existing) {
    await existing.destroy().catch(() => {});
    globalBotState.__starViceDiscordClient = null;
    client = null;
  }

  const attempts: Array<{ mc: boolean; gm: boolean; gp: boolean; label: string }> = [
    { mc: true, gm: true, gp: true, label: 'full (MessageContent + GuildMembers + GuildPresences)' },
    { mc: true, gm: true, gp: false, label: 'MessageContent + GuildMembers' },
    { mc: true, gm: false, gp: false, label: 'MessageContent only' },
    { mc: false, gm: false, gp: false, label: 'base (DMs only)' },
  ];

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const candidate = createBotClient(token, attempt.mc, attempt.gm, attempt.gp);
    client = candidate;
    globalBotState.__starViceDiscordClient = candidate;
    try {
      await candidate.login(token);
      if (i > 0) {
        console.log(`[STAR VICE Discord Bot] Logged in using fallback intents: ${attempt.label}`);
      }
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await candidate.destroy().catch(() => {});
      if (globalBotState.__starViceDiscordClient === candidate) {
        globalBotState.__starViceDiscordClient = null;
      }
      const isIntentError =
        msg.toLowerCase().includes('disallowed intents') || msg.toLowerCase().includes('privileged');
      if (isIntentError && i < attempts.length - 1) {
        console.warn(`[STAR VICE Discord Bot] Intent tier (${attempt.label}) rejected; trying next fallback...`);
        continue;
      }
      botConnected = false;
      botUsername = null;
      messageContentEnabled = false;
      client = null;
      console.error('[STAR VICE Discord Bot] Login failed (check DISCORD_BOT_TOKEN secret):', msg);
      return;
    }
  }
}

export async function restartDiscordBot(): Promise<void> {
  const active = globalBotState.__starViceDiscordClient || client;
  if (active) {
    await active.destroy().catch(() => {});
    globalBotState.__starViceDiscordClient = null;
    client = null;
    botConnected = false;
  }
  await startDiscordBot();
}
