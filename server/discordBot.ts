import {
  Client,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  REST,
  Routes,
} from 'discord.js';
import { cancelActiveTasksInGuild, runDiscordSmartAgent } from './discordActions.ts';
import { runUnifiedAi } from './aiCascade.ts';
import { db, getBotMasterInfo, isCallerBotMaster } from './db.ts';
import { ensureDiscordNewsRole, getDiscordStatus } from './discordNotifier.ts';
import { isAddressingTiroDirectly } from './discordWeb.ts';
import { startDiscordTaskScheduler } from './discordTimeAndProfiles.ts';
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

function isChannelSilenced(channelId: string): boolean {
  const row = db
    .prepare('SELECT channel_id FROM discord_muted_channels WHERE channel_id = ?')
    .get(channelId) as { channel_id: string } | undefined;
  return Boolean(row);
}

function isExplicitUnsilenceCommand(text: string): boolean {
  return /(تكلم|اتكلم|انطق|فك\s*الكتم|unmute|unsilence|speak|talk again)/i.test(text);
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

    startDiscordTaskScheduler(readyClient);

    registerVoiceSpeechHandler(async (guild, userId, channelId, transcript, meta) => {
      const text = transcript.trim();
      if (!text) return null;

      // Ignore only pure vocalized noise / hesitation fragments (keep real short replies like نعم/لا/ايه/طيب/ok)
      const normalized = text.replace(/[.,!?؟،…~`'"()[\]]+/g, '').trim();
      if (normalized.length < 1) return null;
      if (/^(امم+|ممم+|اه+|آه+|أه+|اوه+|ههه+|uh+|um+|hmm+|hm+|ah+|oh+)$/i.test(normalized)) {
        return null;
      }

      // During active playback (Quran/music), wake on ANY command/stop/control word or wake name
      const hasWakeOrPlaybackCmd =
        /(?:^|[\s،,!.؟?:])(?:يا\s+)?(?:تيرو|تييرو|tiro|وقف|وقّف|اوقف|أوقف|توقف|ايقاف|إيقاف|اسكت|طفي|طفّي|اقطع|الغ|ألغ|شيل|كمل|كمّل|تابع|تخطي|تخطى|غير|غيّر|عدل|عدّل|بدل|شغل|شغّل|منشن|اطرد|طرد|باند|حظر|ميوت|اسحب|رتب|رتبة|روم|رومات|امسح|احذف|سوي|انشئ|stop|cancel|abort|halt|pause|resume|skip|mute|kick|ban|role|channel|delete|rename|mention)/i.test(
          normalized
        );
      if (meta?.isPlayingAudio && !hasWakeOrPlaybackCmd) {
        return null;
      }

      // Strip optional leading OR trailing wake word prefix/suffix for instant matching
      const strippedCmd = normalized
        .replace(/^(?:يا\s+)?(?:تيرو|تييرو|tiro)[\s،,:-]*/i, '')
        .replace(/[\s،,:-]*(?:يا\s+)?(?:تيرو|تييرو|tiro)$/i, '')
        .trim();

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
      if (
        directPlayMatch &&
        !hasRejoinCondition &&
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
      const isMaster = isCallerBotMaster(userId);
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
        /(?:منشن|يمنشن|نادي|ناد|تاغ|غير|غيّر|عدل|عدّل|بدل|بدّل|سمي|سمّي|تغيير|تعديل|تحديث|احذف|امسح|حذف|مسح|انشئ|اصنع|سوي|ابني|اطرد|طرد|خر[ّ]?ج|طل[ّ]?ع|باند|بن[ّ]?د|تبنيد|حظر|احظر|تايم|كتم|كت[ّ]?م|ميوت|انميوت|ديفن|اسحب|انقل|اعط|اعطي|ارفع|نزل|حط|ضيف|اضف|أضف|قفل|اقفل|سكر|غلق|افتح|ثبت|علق|فك|شيل|سلو\s*مود|اكتب|ارسل|أرسل|انشر|قل|قول|خلي|خل|اعمل|افعل|جيب|هات|عطني|اعطيني|وري|فرجيني|اقرأ|اقرا|لخص|ملخص|شغل|اسمعني|وقف|تخطي|كمل|قران|قرآن|سوره|سورة|اغنيه|أغنية|انشوده|أنشودة|راديو|موسيقى|اخرج|اطلع|ادخل|ارجع|لما|بعد\s*خبر|اذا\s*جا|نقطة|نقطه|here|2fa|totp|تحقق|كود|مصادق|ابحث|دور|بحث|جوجل|ماب|خرائط|خريطه|خريطة|موقع|مطعم|مكان|اخبار|أخبار|طقس|جو|حراره|حرارة|مطر|وقت|ساعه|ساعة|تاريخ|ذكرني|تذكير|منبه|امبد|إمبد|لعبه|لعبة|العب|مسابقه|مسابقة|يوتيوب|قناة|فيديو|ايموجي|ستيكر|ساوند|ايميل|بريد|اشتراك|بطاق|صورة|صوره|ارسم|تعلم|تعلّم|شرح|ماذا\s*فعلت|وش\s*سويت|بروفايل|افاتار|أفاتار|بنر|قيف|تكت|روم|رومات|قنوات|شات|غرفة|غرفه|فويس|سيرفر|رتبه|رتبة|رتب|رول|رسالة|رساله|اعلان|إعلان|حالة|البوت|mention|tag|ping|rename|change|edit|channel|room|chat|voice|server|role|kick|ban|unban|mute|unmute|deafen|undeafen|disconnect|move|slowmode|timeout|send|write|post|tell|pin|play|quran|surah|leave|join|search|weather|remind|embed|game|youtube|video|summarize|maps|location|emoji|sticker|sound|email|image|draw|learn|avatar|banner|giveaway|ticket|status)/i.test(
          text
        );

      const speakerName = callerMember?.displayName || callerMember?.user.username || 'صاحبي';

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
          const faceMem = getRecentFaceMemoryPrompt(userId, 5);
          const textPrompt = liveFrame
            ? `المتحدث (${speakerName}): ${text}\n[تصلني الآن صورة حية من ${
                liveFrame.source === 'screen' ? 'شاشة/ستريم المستخدم' : 'كاميرا الفيس كام'
              } من الموقع — علق على ما تراه بشكل طبيعي وودود إذا كان ذا صلة]`
            : `المتحدث (${speakerName}): ${text}`;

          const fastRes = await runUnifiedAi({
            startGeminiModel: 'gemini-3.5-flash-lite',
            thinking_level: 'minimal',
            system_instruction:
              'أنت تيرو (Tiro)، نفس الشخص والصوت والذاكرة الموجودة في فيس كام موقع STAR VICE وفي ديسكورد Tiro#3385. ' +
              'لديك شخصيتك ورأيك الخاص الصريح: إذا سألك عن رأيك في شيء أو عن جماله/شكله مقارنة بالبشر الطبيعيين، أعطه رأياً صريحاً ولطيفاً وتقييماً واقعياً من 10 مع نقطة قوة ونصيحة بسيطة بدون تهرّب آلي. ' +
              'وإذا وصلك إطار من كاميرا الفيس كام أو مشاركة الشاشة الآن، تفاعل معه كأنك تراه أمامك في مكالمة فيديو! ' +
              'رد بجملة واحدة أو جملتين قصيرتين وطبيعيتين مناسبتين للنطق الصوتي فقط، بدون أي رموز تعبيرية أو روابط أو تنسيق.\n' +
              personaPrompt +
              globalHistoryBlock +
              faceMem,
            input: liveFrame
              ? [
                  { type: 'image', mime_type: 'image/jpeg', data: liveFrame.imageBase64 },
                  { type: 'text', text: textPrompt },
                ]
              : textPrompt,
          });
          const out = (fastRes.output_text || '').trim();
          if (out) {
            try {
              saveConversationTurnToDb('discord-voice', userId, text, out);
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
      });
      const rawReply = (result.replyText || '').trim();
      // Hard security guard: NEVER speak a 2FA/TOTP code out loud in a voice channel
      if (/(2fa|totp|كود\s*التحقق|رمز\s*التحقق|المصادقة)/i.test(text + ' ' + rawReply) && /\b\d{6}\b/.test(rawReply)) {
        return 'أرسلت لك كود التحقق في الخاص.';
      }
      // Humanize Discord <#channelId> / <@userId> / <@&roleId> tokens so TTS reads natural Arabic names instead of numeric IDs
      const spokenReply = rawReply
        .replace(/<#(\d+)>/g, (_m, cid) => guild.channels.cache.get(cid)?.name || 'الروم')
        .replace(/<@!?(\d+)>/g, (_m, uid) => guild.members.cache.get(uid)?.displayName || 'الشخص')
        .replace(/<@&(\d+)>/g, (_m, rid) => guild.roles.cache.get(rid)?.name || 'الرتبة')
        .trim();
      return spokenReply || 'تم.';
    });

    void restorePersistentVoiceChannels(readyClient).catch(() => {});
  });

  discordClient.on('guildMemberAdd', async (member) => {
    try {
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
        await handleModalSubmitInteraction(interaction);
        return;
      }
      if (!interaction.isButton()) return;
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
  });

  discordClient.on('messageDelete', (deletedMsg) => {
    void handleLoggedMessageDelete(deletedMsg).catch(() => {});
  });

  discordClient.on('messageUpdate', (oldMsg, newMsg) => {
    void handleLoggedMessageUpdate(oldMsg, newMsg).catch(() => {});
  });

  discordClient.on('messageCreate', async (message) => {
    try {
      if (!discordClient.user) return;
      if (message.author.id === discordClient.user.id) return;
      if (markAndCheckMessageProcessed(message.id)) return;
      const botId = discordClient.user.id;
      const isDm = !message.guild;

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
      if (!isDm && !includeMessageContent) return;

      const isMentioned = !isDm && message.mentions.has(botId);
      let isReplyToBot = false;
      if (!isDm && message.reference?.messageId) {
        try {
          const referenced = await message.fetchReference();
          isReplyToBot = referenced.author.id === botId;
        } catch {
          isReplyToBot = false;
        }
      }

      const wakeWordMatched =
        !isDm &&
        !isMentioned &&
        !isReplyToBot &&
        /(?:^|[\s،,!.؟?:])(?:يا\s+)?(?:تيرو|تييرو|tiro)(?:$|[\s،,!.؟?:])/i.test(message.content);

      // Capture snapshot for deleted/edited message surveillance before moderation
      if (!isDm && message.guild) {
        recordChatMessageSnapshot(message);

        // Protection & moderation runs first, followed passively by XP & keyword auto-replies
        const moderated = await moderateIncomingMessage(message).catch(() => false);
        if (moderated) return;

        void awardMessageXp(message).catch(() => {});
        // Skip keyword auto-reply when user is directly addressing Tiro so it never sends two replies
        if (!isMentioned && !isReplyToBot && !wakeWordMatched) {
          const autoMatched = await matchAndSendAutoReply(message).catch(() => false);
          if (autoMatched) return;
        }
      }

      const channelName = 'name' in message.channel && typeof message.channel.name === 'string' ? message.channel.name : '';
      const looksLikeTicketChannel =
        !isDm && /(?:^|[-_])(ticket|تكت|تذكر|شكو|بلاغ|report|dispute)(?:[-_]|$|\d)/i.test(channelName);

      const inAiAdminTicket =
        !isDm && message.guild
          ? isAiAdminActiveInChannel(message.guild.id, message.channel.id) || looksLikeTicketChannel
          : false;

      // Auto-analyze and judge disputes in ticket channels even without explicit @Tiro mention
      if (
        !isDm &&
        message.guild &&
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
            if ('sendTyping' in message.channel && typeof message.channel.sendTyping === 'function') {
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

      if (!isDm && !isMentioned && !isReplyToBot && !wakeWordMatched && !inAiAdminTicket) return;

      const cleanedQuery = message.content
        .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
        .trim();

      if (!isDm && isChannelSilenced(message.channel.id) && !isExplicitUnsilenceCommand(cleanedQuery)) {
        return;
      }

      if (wakeWordMatched) {
        const directCall = /^(?:يا\s+)?(?:تيرو|تييرو|tiro)(?:[\s،,!.؟?:]|$)/i.test(cleanedQuery) ||
          /(?:يا\s+تيرو|يا\s+تييرو|hey\s+tiro|hi\s+tiro|yo\s+tiro|ok\s+tiro)/i.test(cleanedQuery);
        if (!directCall) {
          let recentContext = '';
          if ('messages' in message.channel && typeof message.channel.messages?.fetch === 'function') {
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
          const addressedToBot = await isAddressingTiroDirectly(cleanedQuery, recentContext).catch(() => true);
          if (!addressedToBot) return;
        }
      }

      if ('sendTyping' in message.channel && typeof message.channel.sendTyping === 'function') {
        await message.channel.sendTyping().catch(() => {});
      }

      const mentionedUserIds = Array.from(message.mentions.users.keys()).filter((id) => id !== botId);
      const mentionedChannelIds = Array.from(message.mentions.channels.keys());
      const callerMember = message.guild
        ? message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null))
        : null;

      const attachments = Array.from(message.attachments.values()).map((a) => ({
        url: a.url,
        contentType: a.contentType,
        name: a.name,
      }));

      const result = await runDiscordSmartAgent(cleanedQuery, {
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
        originalQuery: cleanedQuery,
        referencedMessageId: message.reference?.messageId,
        attachments,
      });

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
      const sanitizedText = (result.replyText || '')
        .replace(/<@!?(\d+)>/g, (full, uid) => (allowedUsersSet.has(uid) ? full : ''))
        .replace(/<@&\d+>/g, '')
        .replace(/@(everyone|here)/gi, '$1')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      const replyContent = sanitizedText
        ? truncateForDiscord(sanitizedText)
        : result.embeds.length === 0 && (!result.files || result.files.length === 0)
          ? 'هلا! أنا هنا معك، كيف أقدر أساعدك؟'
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
          let sentViaReply = false;
          if (result.replyToMessageId && 'messages' in message.channel && typeof message.channel.messages?.fetch === 'function') {
            try {
              const targetMsg = await message.channel.messages.fetch(result.replyToMessageId);
              await targetMsg.reply(payload);
              sentViaReply = true;
            } catch {
              sentViaReply = false;
            }
          }
          if (!sentViaReply) {
            if ('send' in message.channel && typeof message.channel.send === 'function') {
              await message.channel.send(payload);
            } else {
              await message.reply(payload);
            }
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر الرد الآن.';
      if (/unknown channel|10003/i.test(msg)) {
        return;
      }
      console.error('[STAR VICE Discord Bot] messageCreate handler error:', msg);
      const cleanMsg =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')
          ? 'تم بلوغ حد الطلبات المؤقت لمحرك الذكاء الاصطناعي. حاول مجدداً بعد قليل، بينما الأوامر المباشرة (مثل: صورة @عضو، اسكت، تكلم، حالة البوت، رتبة الأخبار) تعمل فوراً.'
          : msg;
      const errPayload = {
        content: truncateForDiscord(`⚠️ ${cleanMsg}`, 400),
        allowedMentions: { parse: [] as const, repliedUser: false },
      };
      if ('send' in message.channel && typeof message.channel.send === 'function') {
        await message.channel.send(errPayload).catch(() => {});
      } else {
        await message.reply(errPayload).catch(() => {});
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
