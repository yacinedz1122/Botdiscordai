import {
  ActionRowBuilder,
  ButtonBuilder,
  ChannelType,
  type Client,
  EmbedBuilder,
  type Guild,
  type GuildMember,
  type Message,
  PermissionFlagsBits,
  type TextBasedChannel,
} from 'discord.js';
import { askStarViceAssistant, formatGeminiError } from './aiEngine.ts';
import {
  clearSingleModelCooldown,
  getGeminiCascadeFrom,
  getGeminiClient,
  isFallbackWorthyError,
  isModelOnCooldown,
  markModelCooldown,
  resolveThinkingLevelForModel,
  runUnifiedAi,
  withAiTimeout,
  type GeminiTextModel,
  type OpenAiMessage,
  type UnifiedToolDecl,
} from './aiCascade.ts';
import {
  db,
  getSetting,
  recordSentDm,
  getLatestSentDm,
  updateSentDmRecord,
  recordImageHistory,
  getPreviousImageRecord,
  getLatestImageRecord,
  getRevertImageTarget,
} from './db.ts';
import { checkProfanity } from './discordModeration.ts';
import {
  buildShortArticleUrl,
  ensureDiscordNewsRole,
  formatDiscordNewsMessage,
  getDiscordRoleName,
  getDiscordStatus,
  updateDiscordSettings,
} from './discordNotifier.ts';
import {
  createUserSubscription,
  deleteUserSubscription,
  detectSubscriptionsFromGmail,
  fetchDriveFiles,
  fetchGmailMessageBody,
  fetchLatestGmailMessages,
  fetchUpcomingCalendarEvents,
  getCachedGmailMessageBody,
  getCachedGmailMessages,
  getGoogleWorkspaceToken,
  getLinkedUserByDiscordId,
  invalidateGoogleWorkspaceToken,
  listPaymentCardsMasked,
  listUserSubscriptions,
  updatePaymentCard,
  updateUserSubscriptionByNameOrId,
} from './workspaceBridge.ts';
import {
  createCustomButtonPanel,
  getGuildStructureSnapshot,
  getLearnedSkillsPrompt as getResearchedSkillsPrompt,
  getRecentBotActionsPrompt,
  getUserTotpCodesForOwner,
  listUserTotpLabels,
  listYouTubeChannels,
  lookupGoogleMaps,
  lookupLiveWeather,
  recordBotAction,
  registerYouTubeChannel,
  removeUserTotpSecret,
  removeYouTubeChannel,
  researchAndLearnSkill,
  saveUserTotpSecret,
  setVoiceRejoinTrigger,
  summarizeYouTubeVideoWithTimestamps,
} from './discordSuperFeatures.ts';
import { getLiveVisualFrame, getRecentFaceMemoryPrompt } from './tiroSharedMemory.ts';
import {
  getVoiceQueueInfo,
  joinGuildVoiceChannel,
  leaveGuildVoiceChannel,
  pauseAudioInGuild,
  playAudioInGuild,
  resumeAudioInGuild,
  ensureVoiceSessionForGuild,
  setVoiceChatMode,
  skipAudioInGuild,
  speakTextInVoiceGuild,
  stopAudioInGuild,
} from './discordVoice.ts';
import {
  runGoogleGroundedSearch,
  searchGeneralWebImages,
  searchWebImages,
  searchYouTubeChannels,
  searchYouTubeVideos,
} from './discordWeb.ts';
import {
  analyzeUserVisualWithGemini,
  cancelScheduledTaskById,
  createScheduledTask,
  deletePersonFactById,
  fetchFullUserProfile,
  formatPeopleMemorySnapshot,
  getCurrentTimeContext,
  listPendingScheduledTasks,
  recallPersonFacts,
  savePersonFact,
} from './discordTimeAndProfiles.ts';
import {
  deleteUserRoutine,
  findUserRoutine,
  formatUserPersonaPrompt,
  getOrCreateUserPersona,
  getRecentGlobalConversationFromDb,
  listUserRoutinesGlobal,
  observeUserMessageForPersona,
  saveConversationTurnToDb,
  saveUserRoutine,
  searchGlobalLongTermLog,
  updateUserPersona,
} from './discordPersona.ts';
import {
  addAutoReply,
  closeGuildTicket,
  createGuildTicket,
  getGuildLeaderboard,
  getGuildSettings,
  getUserLevelInfo,
  isAiAdminActiveInChannel,
  listAutoReplies,
  removeAutoReply,
  sendWelcomeMessage,
  setTicketAiAdminStatus,
  setupTicketPanel,
  updateGuildSettings,
} from './discordSystems.ts';
import {
  addMonitor,
  checkSingleMonitor,
  deleteMonitor,
  listMonitors,
  setMonitorStatus,
} from './discordMonitors.ts';
import {
  analyzeNameAnalysis,
  detectServerChannelStyle,
  formatChannelNameWithStyle,
  scoreNameMatch,
  smartFindChannel,
  smartFindMember,
  smartFindRole,
  type SmartFindChannelOptions,
} from './discordNameResolver.ts';
import {
  applyTimeoutWithFallback,
  createPrankTrapRecord,
  generateCustomImagePng,
  getLastGeneratedImage,
  investigateAndJudgeTicket,
  queryGuildMessageLogs,
  removeMuteWithFallback,
  verifyMessageCorrectionWithAi,
} from './discordStudio.ts';
import {
  getBotMasterInfo,
  isCallerBotMaster,
  resolveImageBufferFromSource,
  setGlobalBotAvatar,
  updateGlobalBotIdentity,
} from './discordGlobalProfile.ts';
import {
  cancelGiveaway,
  createGuildGiveaway,
  finishGiveaway,
  listGuildGiveaways,
  parseGiveawayDurationMs,
  rerollGiveaway,
  type GiveawayBonusRole,
} from './discordGiveaways.ts';
import {
  buildLeaderboardEmbed,
  playQuickCasualGame,
  startGuessNumberGame,
  startRpsGame,
  startTriviaGame,
  startTruthOrDareGame,
  startWouldYouRatherGame,
  startXoGame,
} from './discordGames.ts';
import {
  addEmojiToGuild,
  extractCustomEmojisFromText,
  getServerCustomEmojisSnapshot,
  resolveEmojiForReact,
  searchEmojiGg,
} from './discordEmojis.ts';
import {
  addSoundboardSoundToGuild,
  addStickerToGuild,
  deleteGuildSoundboardSound,
  deleteGuildSticker,
  listGuildSoundboardSounds,
  listGuildStickers,
  searchWebSoundboardSounds,
} from './discordMediaAssets.ts';

const lastEmailListCache = new Map<
  string,
  Array<{ id: string; subject: string; from: string; date: string; snippet: string }>
>();

const POPULAR_DISCORD_BOTS: Array<{
  keys: string[];
  name: string;
  clientId: string;
  permissions: string;
  category: string;
}> = [
  { keys: ['probot', 'بروبوت', 'برو بوت'], name: 'ProBot', clientId: '282859044593598464', permissions: '8', category: 'إدارة وترحيب ومستويات' },
  { keys: ['mee6', 'مي6', 'مي 6'], name: 'MEE6', clientId: '159985870458322944', permissions: '8', category: 'ترحيب ومستويات وحماية' },
  { keys: ['carl', 'carlbot', 'carl-bot', 'كارل'], name: 'Carl-bot', clientId: '235148962103951360', permissions: '8', category: 'Reaction Roles وإدارة' },
  { keys: ['dyno', 'داينو'], name: 'Dyno', clientId: '155149108183695360', permissions: '8', category: 'إدارة ومراقبة' },
  { keys: ['ticket tool', 'tickettool', 'تكت تول'], name: 'Ticket Tool', clientId: '557628352828014614', permissions: '268437520', category: 'نظام التذاكر' },
  { keys: ['wick', 'ويك'], name: 'Wick', clientId: '536991182035746816', permissions: '8', category: 'حماية Anti-Nuke' },
  { keys: ['arcane', 'اركين', 'أركين'], name: 'Arcane', clientId: '437808476106784770', permissions: '268528704', category: 'مستويات وليفل' },
  { keys: ['mudae', 'موداي'], name: 'Mudae', clientId: '432610292342587392', permissions: '388160', category: 'ألعاب وجمع شخصيات' },
  { keys: ['nekotina', 'نيكوتينا'], name: 'Nekotina', clientId: '429457053791158281', permissions: '8', category: 'ترفيه واقتصاد' },
  { keys: ['dank memer', 'dankmemer', 'دانك'], name: 'Dank Memer', clientId: '270904126974590976', permissions: '379968', category: 'اقتصاد وميمز' },
  { keys: ['jockie', 'جوكي'], name: 'Jockie Music', clientId: '411916947773587456', permissions: '3147776', category: 'صوتيات وموسيقى' },
  { keys: ['loritta', 'لوريتا'], name: 'Loritta', clientId: '297153970613387264', permissions: '8', category: 'إدارة وترفيه' },
  { keys: ['owo', 'اوو'], name: 'OwO', clientId: '408785106942164992', permissions: '388160', category: 'ألعاب وتسلية' },
  { keys: ['sapphire', 'سافاير'], name: 'Sapphire', clientId: '678344927997853742', permissions: '8', category: 'إدارة متقدمة' },
  { keys: ['koya', 'كويا'], name: 'Koya', clientId: '276060004262477825', permissions: '8', category: 'إدارة وموسيقى' },
];

interface UserConversationMemory {
  history: Array<{ role: 'user' | 'bot'; text: string; at: number }>;
  lastCreatedVoiceChannel?: { id: string; name: string; guildId: string };
  lastCreatedTextChannel?: { id: string; name: string; guildId: string };
  lastCreatedRole?: { id: string; name: string; guildId: string };
  lastReferencedServer?: { id: string; name: string };
  updatedAt: number;
}

const memoryStore = new Map<string, UserConversationMemory>();
const MEMORY_TTL_MS = 30 * 60 * 1000;

const guildTaskEpoch = new Map<string, number>();
const guildActiveControllers = new Map<string, Set<AbortController>>();

export function cancelActiveTasksInGuild(guildId: string): number {
  const prevEpoch = guildTaskEpoch.get(guildId) ?? 0;
  guildTaskEpoch.set(guildId, prevEpoch + 1);
  const set = guildActiveControllers.get(guildId);
  let aborted = 0;
  if (set) {
    for (const ctrl of set) {
      try {
        ctrl.abort('cancelled_by_user');
        aborted++;
      } catch {
        // ignore
      }
    }
    set.clear();
  }
  return aborted;
}

function getMemoryKey(ctx: DiscordAgentContext): string {
  return `${ctx.guild?.id || 'dm'}:${ctx.callerId}`;
}

function getOrCreateMemory(ctx: DiscordAgentContext): UserConversationMemory {
  const key = getMemoryKey(ctx);
  const now = Date.now();
  let mem = memoryStore.get(key);
  if (!mem || now - mem.updatedAt > MEMORY_TTL_MS) {
    mem = { history: [], updatedAt: now };
    memoryStore.set(key, mem);
  }
  mem.updatedAt = now;
  return mem;
}

function appendMemoryTurn(ctx: DiscordAgentContext, userText: string, botText: string): void {
  const mem = getOrCreateMemory(ctx);
  const now = Date.now();
  mem.history.push({ role: 'user', text: userText.slice(0, 320), at: now });
  mem.history.push({ role: 'bot', text: botText.slice(0, 320), at: now });
  if (mem.history.length > 14) {
    mem.history = mem.history.slice(-14);
  }
  mem.updatedAt = now;

  // Persist permanently to SQLite so Tiro remembers even after restarts or months!
  const scopeId = ctx.guild?.id || `dm:${ctx.callerId}`;
  try {
    saveConversationTurnToDb(scopeId, ctx.callerId, userText, botText);
    observeUserMessageForPersona(
      ctx.callerId,
      userText,
      ctx.callerMember?.user.username || ctx.callerUsername,
      ctx.callerMember?.displayName || ctx.callerMember?.user.globalName || null
    );
  } catch {
    // non-fatal persistence safeguard
  }
}

function formatMemoryContext(ctx: DiscordAgentContext): string {
  const mem = getOrCreateMemory(ctx);
  const lines: string[] = [];
  if (mem.lastCreatedVoiceChannel) {
    lines.push(
      `LastCreatedVoiceChannel: "${mem.lastCreatedVoiceChannel.name}" (ID: ${mem.lastCreatedVoiceChannel.id})`
    );
  }
  if (mem.lastCreatedTextChannel) {
    lines.push(
      `LastCreatedTextChannel: "#${mem.lastCreatedTextChannel.name}" (ID: ${mem.lastCreatedTextChannel.id})`
    );
  }
  if (mem.lastCreatedRole) {
    lines.push(`LastCreatedRole: "${mem.lastCreatedRole.name}" (ID: ${mem.lastCreatedRole.id})`);
  }
  if (mem.lastReferencedServer) {
    lines.push(
      `LastReferencedServer: "${mem.lastReferencedServer.name}" (ID: ${mem.lastReferencedServer.id})`
    );
  }
  if (mem.history.length > 0) {
    lines.push(
      'RecentConversation:',
      ...mem.history.slice(-8).map((h) => `- ${h.role === 'user' ? 'User' : 'Tiro'}: ${h.text.replace(/\n+/g, ' ')}`)
    );
  } else {
    // Hydrate seamlessly from GLOBAL permanent SQLite log across DM, all servers, AND the website!
    const dbHist = getRecentGlobalConversationFromDb(ctx.callerId, 10);
    if (dbHist.length > 0) {
      lines.push(
        'RecentConversation (global memory across DM, servers & website):',
        ...dbHist.map((h) => {
          const where =
            h.scope_id === 'website'
              ? 'web'
              : h.scope_id.startsWith('dm:')
                ? 'DM'
                : 'server';
          return `- [${h.created_at.split('T')[0]} ${where}] ${h.role === 'user' ? 'User' : 'Tiro'}: ${h.content.replace(/\n+/g, ' ').slice(0, 260)}`;
        })
      );
    }
  }
  return lines.length > 0 ? `\nMemory & Context:\n${lines.join('\n')}` : '';
}

export interface DiscordAttachmentInfo {
  url: string;
  contentType: string | null;
  name: string | null;
}

export interface DiscordAgentContext {
  client: Client;
  message?: Message;
  guild: Guild | null;
  channel: TextBasedChannel | null;
  callerId: string;
  callerUsername: string;
  callerMember: GuildMember | null;
  isDm: boolean;
  mentionedUserIds: string[];
  mentionedChannelIds?: string[];
  originalQuery?: string;
  referencedMessageId?: string;
  attachments?: DiscordAttachmentInfo[];
  isVoiceCommand?: boolean;
  voiceChannelName?: string;
  callerRoleSummary?: string;
}

export interface DiscordAgentResponse {
  replyText: string;
  embeds: EmbedBuilder[];
  privateDmMessages: string[];
  privateDmEmbeds?: EmbedBuilder[];
  files?: Array<{ attachment: Buffer; name: string }>;
  components?: ActionRowBuilder<ButtonBuilder>[];
  allowedMentionUserIds?: string[];
  replyToMessageId?: string;
  alreadyPostedToCurrentChannel?: boolean;
  currentChannelDeleted?: boolean;
}

interface DiscordToolExtras {
  files: Array<{ attachment: Buffer; name: string }>;
  components: ActionRowBuilder<ButtonBuilder>[];
  allowedMentionUserIds: string[];
  replyToMessageId?: string;
  alreadyPostedToCurrentChannel?: boolean;
  currentChannelDeleted?: boolean;
}

function getAppBaseUrl(): string {
  const raw = process.env['APP_URL'];
  if (raw && raw !== 'MY_APP_URL') return raw.replace(/\/+$/, '');
  return 'https://ais-pre-3wdtkvfzvcbqvcmwubvmdk-118933595421.europe-west2.run.app';
}

function extractSnowflake(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const match = raw.match(/(\d{15,22})/);
  return match ? match[1] : null;
}

function findRoleInGuild(guild: Guild, roleNameOrId: string) {
  return smartFindRole(guild, roleNameOrId);
}

function findChannelInGuild(
  guild: Guild,
  channelNameOrId: string,
  options?: SmartFindChannelOptions
) {
  return smartFindChannel(guild, channelNameOrId, options);
}

const CURRENT_ROOM_DEICTIC_RE =
  /^(?:هنا|هذا|هذه|هاذا|الحالي|الحاليه|الحالية|نفسه|نفسها|ذا|دا|current|this(?:\s+(?:channel|room))?|here|(?:ال)?روم\s+(?:هذا|هنا|الحالي)|(?:ال)?قناة\s+(?:هذه|هنا|الحالية))$/i;

function extractCandidateRoomPhrases(query: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    // "في روم الصور" / "فروم القوانين" / "بروم الألعاب" / "لقناة الشات" / "فالشات العام"
    /(?:^|\s)(?:في|ف|ب|ل|على|ع|الى|إلى|حق)\s*(?:ال)?(?:روم|غرفه|غرفة|قناه|قناة|شات)\s+([^\n،,.!؟?]{2,50})/gi,
    /(?:^|\s)(?:فروم|بروم|لروم|فشات|بشات|لشات|فالشات|بالشات|للشات|فالروم|بالروم|للروم)\s+([^\n،,.!؟?]{2,50})/gi,
    // Action verbs directly followed by "روم X" without preposition: "غير اسم روم الصور إلى ..." / "اقفل روم الشات"
    /(?:^|\s)(?:غير\s*اسم|غيّر\s*اسم|عدل\s*اسم|عدّل\s*اسم|سم[ّي]?|اقفل|قفل|افتح|امسح|احذف|نظف|صفر|ثبت)\s+(?:ال)?(?:روم|غرفه|غرفة|قناه|قناة|شات)\s+([^\n،,.!؟?]{2,50})/gi,
    // Explicit #name token (excluding <#id>)
    /(?:^|\s)#([^\s<#،,.!؟?]{2,35})/g,
  ];

  for (const re of patterns) {
    for (const match of query.matchAll(re)) {
      let chunk = (match[1] || '').trim();
      if (!chunk) continue;
      if (/^(?:هذا|هذه|هاذا|هنا|الحالي|الحاليه|الحالية|نفسه|نفسها|ذا|دا|اللي)\b/i.test(chunk)) {
        continue;
      }
      // Trim anything after "إلى / إلى / باسم / واكتب / وقل / ..." so new names or payloads don't pollute room lookup
      chunk = chunk
        .replace(
          /\s+(?:إلى|الى|لـ|->|واكتب|وقل|وقول|وخل|وسوي|وارسل|وأرسل|وعين|وحط|باسم|عشان|انه|إن|ان|تقول|يكتب|يرسل|بـ|مع)\b.*$/i,
          ''
        )
        .replace(/\s+(?:كلها|كلهم|كامل|الكل|الجميع)$/i, '')
        .trim();
      if (!chunk) continue;
      const words = chunk.split(/\s+/).filter(Boolean).slice(0, 3);
      for (let len = words.length; len >= 1; len--) {
        const sub = words.slice(0, len).join(' ').trim();
        if (sub.length >= 2 && !CURRENT_ROOM_DEICTIC_RE.test(sub)) {
          candidates.push(sub);
        }
      }
    }
  }
  return Array.from(new Set(candidates));
}

function inferExplicitChannelFromQuery(
  guild: Guild,
  query: string | undefined,
  mentionedChannelIds: string[] = [],
  currentChannelId?: string | null
) {
  // 1) Explicit #channel Discord mentions take highest precedence (prefer non-current channel if multiple)
  const q = (query || '').trim();
  const inlineMentionIds = Array.from(q.matchAll(/<#(\d{15,22})>/g)).map((m) => m[1]);
  const allMentionedIds = Array.from(new Set([...mentionedChannelIds, ...inlineMentionIds]));
  if (allMentionedIds.length > 0) {
    const preferredId =
      allMentionedIds.find((id) => id !== currentChannelId && guild.channels.cache.has(id)) ??
      allMentionedIds.find((id) => guild.channels.cache.has(id));
    if (preferredId) {
      return guild.channels.cache.get(preferredId) ?? null;
    }
  }

  if (!q) return null;

  // 2) Score Arabic explicit room phrases against guild channels (strict threshold >= 72)
  const phrases = extractCandidateRoomPhrases(q);
  let bestChannel: ReturnType<typeof smartFindChannel> = null;
  let bestScore = 0;
  for (const phrase of phrases) {
    for (const ch of guild.channels.cache.values()) {
      if (ch.type === ChannelType.GuildCategory) continue;
      const s = scoreNameMatch([ch.name], phrase);
      if (s >= 72 && s > bestScore) {
        bestScore = s;
        bestChannel = ch;
      }
    }
  }
  return bestChannel;
}

function resolveToolTargetChannel(
  guild: Guild,
  rawChannelArg: unknown,
  ctx: DiscordAgentContext,
  options?: {
    preferText?: boolean;
    preferVoice?: boolean;
    requireText?: boolean;
    requireVoice?: boolean;
    excludeCategory?: boolean;
    allowDefaultPick?: boolean;
    currentChannelFallback?: TextBasedChannel | null;
    fallbackMember?: GuildMember | null;
  }
): { channel: ReturnType<typeof smartFindChannel> | TextBasedChannel | null; error?: string; explicitRequested: boolean } {
  const rawStr = typeof rawChannelArg === 'string' ? rawChannelArg.trim() : '';
  const findOpts: SmartFindChannelOptions = {
    preferText: options?.preferText,
    preferVoice: options?.preferVoice,
    requireText: options?.requireText,
    requireVoice: options?.requireVoice,
    excludeCategory: options?.excludeCategory ?? true,
  };

  // 1) If tool argument provided a real channel ref (not just "here" / "هنا" / "هذا الروم")
  if (rawStr && !CURRENT_ROOM_DEICTIC_RE.test(rawStr)) {
    const found = findChannelInGuild(guild, rawStr, findOpts);
    if (!found) {
      return {
        channel: null,
        explicitRequested: true,
        error: `لم أجد القناة «${rawStr}» في سيرفر **${guild.name}**. تأكد من اسم الروم أو منشنه بـ #.`,
      };
    }
    return { channel: found, explicitRequested: true };
  }

  // 2) Safety net: if LLM forgot channelNameOrId even though caller explicitly named/mentioned a room in query!
  const inferred = inferExplicitChannelFromQuery(
    guild,
    ctx.originalQuery || ctx.message?.content,
    ctx.mentionedChannelIds,
    ctx.channel?.id
  );
  if (inferred) {
    // Re-run via findChannelInGuild with same options so preferText/requireText filters are respected
    const matched = findChannelInGuild(guild, inferred.id, findOpts) ?? inferred;
    return { channel: matched, explicitRequested: true };
  }

  // 3) Default to current channel (if in the same guild) or default text channel
  const currentCh =
    options?.currentChannelFallback !== undefined
      ? options.currentChannelFallback
      : ctx.channel && !ctx.isDm && guild.channels.cache.has(ctx.channel.id)
        ? guild.channels.cache.get(ctx.channel.id) ?? ctx.channel
        : null;

  if (currentCh) {
    return { channel: currentCh, explicitRequested: false };
  }

  if (options?.allowDefaultPick) {
    const picked = pickDefaultTextChannelInGuild(guild, options.fallbackMember ?? ctx.callerMember);
    return { channel: picked, explicitRequested: false };
  }

  return { channel: null, explicitRequested: false };
}

async function resolveMemberId(
  guild: Guild | null,
  rawQuery: string | undefined | null,
  fallbackMentioned: string[]
): Promise<string | null> {
  const q = String(rawQuery || '').trim();
  const explicitId = extractSnowflake(q);
  if (explicitId) return explicitId;
  if (guild && q) {
    const matched = await smartFindMember(guild, q);
    if (matched) return matched.id;
  }
  return fallbackMentioned[0] ?? null;
}

async function sendPrivateDm(
  client: Client,
  userId: string,
  text?: string,
  embeds?: EmbedBuilder[]
): Promise<boolean> {
  try {
    const user = await client.users.fetch(userId);
    const dm = await user.createDM();
    if (embeds && embeds.length > 0) {
      for (let i = 0; i < embeds.length; i += 10) {
        const chunk = embeds.slice(i, i + 10);
        await dm.send({
          ...(i === 0 && text ? { content: text.slice(0, 1950) } : {}),
          embeds: chunk,
          allowedMentions: { parse: [] },
        });
      }
      return true;
    }
    if (text) {
      await dm.send({
        content: text.slice(0, 1950),
        allowedMentions: { parse: [] },
      });
    }
    return true;
  } catch {
    return false;
  }
}

function parseEmbedColor(input: unknown): number {
  const DEFAULT_COLOR = 0x8b5cf6;
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 0xffffff) {
    return Math.floor(input);
  }
  if (typeof input !== 'string') return DEFAULT_COLOR;
  const raw = input.trim().toLowerCase();
  if (!raw) return DEFAULT_COLOR;

  const hex = raw.replace(/^#|^0x/, '');
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return parseInt(hex, 16);
  }

  const named: Record<string, number> = {
    purple: 0x8b5cf6,
    violet: 0xa855f7,
    بنفسجي: 0x8b5cf6,
    pink: 0xff4fa3,
    وردي: 0xff4fa3,
    زهري: 0xff4fa3,
    gta6: 0xff4fa3,
    blue: 0x3b82f6,
    ازرق: 0x3b82f6,
    أزرق: 0x3b82f6,
    cyan: 0x00d2ff,
    سماوي: 0x00d2ff,
    green: 0x10b981,
    اخضر: 0x10b981,
    أخضر: 0x10b981,
    red: 0xef4444,
    احمر: 0xef4444,
    أحمر: 0xef4444,
    orange: 0xfb923c,
    برتقالي: 0xfb923c,
    yellow: 0xfacc15,
    اصفر: 0xfacc15,
    أصفر: 0xfacc15,
    gold: 0xf59e0b,
    ذهبي: 0xf59e0b,
    black: 0x111115,
    اسود: 0x111115,
    أسود: 0x111115,
    white: 0xf8fafc,
    ابيض: 0xf8fafc,
    أبيض: 0xf8fafc,
  };
  return named[raw] ?? DEFAULT_COLOR;
}

function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function ensureIdentityVerifiedOrChallenge(
  ctx: DiscordAgentContext,
  _privateDmMessages: string[]
): Promise<{ verified: boolean; publicNotice?: string }> {
  const linked = getLinkedUserByDiscordId(ctx.callerId);
  if (!linked) {
    const accountUrl = `${getAppBaseUrl()}/account`;
    return {
      verified: false,
      publicNotice: `🔗 لم يتم ربط حسابك بعد! ادخل على [صفحة ربط الحساب والخدمات في STAR VICE](${accountUrl}) وسجّل الدخول بنفس حسابك في ديسكورد وحساب Google.`,
    };
  }
  return { verified: true };
}

function getLearnedSkillsPrompt(): string {
  try {
    const rows = db
      .prepare('SELECT trigger_phrase, instruction FROM bot_learned_skills ORDER BY id DESC LIMIT 15')
      .all() as Array<{ trigger_phrase: string; instruction: string }>;
    if (rows.length === 0) return '';
    return `\nCustom Learned Rules Taught by Admins:\n${rows
      .map((r) => `- When asked about "${r.trigger_phrase}": ${r.instruction}`)
      .join('\n')}`;
  } catch {
    return '';
  }
}

interface BlueprintSchema {
  serverTitle: string;
  welcomeMessage: string;
  roles: Array<{
    name: string;
    colorHex: string;
    hoist: boolean;
    mentionable: boolean;
    isModerator?: boolean;
  }>;
  categories: Array<{
    name: string;
    channels: Array<{
      name: string;
      type: 'text' | 'voice';
      topic?: string;
      staffOnly?: boolean;
    }>;
  }>;
}

type NonStreamingInteraction = Exclude<
  Awaited<ReturnType<ReturnType<typeof getGeminiClient>['interactions']['create']>>,
  AsyncIterable<unknown>
>;

async function createDiscordModelCall(
  ai: ReturnType<typeof getGeminiClient>,
  buildPayload: (model: GeminiTextModel) => Record<string, unknown>,
  options?: { preferredModel?: GeminiTextModel; excludeModels?: GeminiTextModel[] }
): Promise<{ interaction: NonStreamingInteraction; modelUsed: GeminiTextModel }> {
  // Always step downward from strongest -> lighter Gemini model across separate quota buckets
  const baseCandidates = getGeminiCascadeFrom('gemini-4-hydrogen');
  const excluded = new Set(options?.excludeModels || []);
  const orderedCandidates: GeminiTextModel[] = options?.preferredModel
    ? [
        options.preferredModel,
        ...baseCandidates.filter((m) => m !== options.preferredModel),
      ]
    : [...baseCandidates];

  const activeCandidates = orderedCandidates.filter(
    (m) => !excluded.has(m) && !isModelOnCooldown(`gemini:${m}`)
  );
  // If every model is flagged on cooldown, still probe active reliable models before giving up
  const fallbackProbes: GeminiTextModel[] = (
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview'] as GeminiTextModel[]
  ).filter((m) => !excluded.has(m));
  const attemptOrder =
    activeCandidates.length > 0
      ? activeCandidates
      : fallbackProbes.length > 0
        ? fallbackProbes
        : orderedCandidates.filter((m) => !excluded.has(m));

  let lastErr: unknown;
  for (const model of attemptOrder) {
    const key = `gemini:${model}`;
    try {
      const built = buildPayload(model);
      const rawGenCfg =
        built.generation_config && typeof built.generation_config === 'object'
          ? (built.generation_config as Record<string, unknown>)
          : undefined;
      const rawThinking =
        rawGenCfg && typeof rawGenCfg.thinking_level === 'string'
          ? (rawGenCfg.thinking_level as 'minimal' | 'low' | 'medium' | 'high')
          : 'minimal';
      const normalizedPayload: Record<string, unknown> = {
        ...built,
        generation_config: {
          ...rawGenCfg,
          thinking_level: resolveThinkingLevelForModel(model, rawThinking),
        },
        stream: false,
      };
      const result = await withAiTimeout(
        ai.interactions.create(
          normalizedPayload as Parameters<typeof ai.interactions.create>[0],
          { maxRetries: 0 }
        ),
        18_000,
        key
      );
      clearSingleModelCooldown(key);
      return {
        interaction: result as NonStreamingInteraction,
        modelUsed: model,
      };
    } catch (err) {
      lastErr = err;
      if (isFallbackWorthyError(err)) {
        markModelCooldown(key, err);
        console.info(`[STAR VICE Discord Bot] Switching from ${key} to next available Gemini model.`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('All Gemini models are temporarily unavailable.');
}

async function generateServerBlueprint(
  themeDescription: string,
  targetChannelCount?: number
): Promise<BlueprintSchema> {
  const desiredChannels =
    typeof targetChannelCount === 'number' && Number.isFinite(targetChannelCount) && targetChannelCount > 0
      ? Math.min(Math.floor(targetChannelCount), 120)
      : 0;
  const scaleGuide =
    desiredChannels > 20
      ? `- Design a LARGE well-organized server with 8 to 20 thematic categories and roughly ${desiredChannels} total text & voice channels distributed cleanly across them.`
      : `- 4 to 8 thematic Categories, each containing 3 to 8 relevant text and voice channels with clean names (use short fitting emojis before channel/category names!).`;

  const prompt = `You are a master Discord Community Architect. Design a COMPLETE, original Discord server layout strictly from your imagination tailored specifically to this request:
"${themeDescription}"

Requirements:
- Original creative roles with hex colors (6 to 20 roles, including staff/moderator roles and member tiers/badges fitting the requested theme).
${scaleGuide}
- Include a welcoming rules/announcement post tailored to this server theme in "welcomeMessage".
- Never reuse generic cookie-cutter copy; make every role and channel unique to "${themeDescription}".
Return strict JSON matching the schema.`;

  const interaction = await runUnifiedAi({
    startGeminiModel: 'gemini-4-hydrogen',
    input: prompt,
    thinking_level: 'minimal',
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          serverTitle: { type: 'string' },
          welcomeMessage: { type: 'string' },
          roles: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                colorHex: { type: 'string' },
                hoist: { type: 'boolean' },
                mentionable: { type: 'boolean' },
                isModerator: { type: 'boolean' },
              },
              required: ['name', 'colorHex', 'hoist', 'mentionable'],
            },
          },
          categories: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                channels: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      type: { type: 'string', enum: ['text', 'voice'] },
                      topic: { type: 'string' },
                      staffOnly: { type: 'boolean' },
                    },
                    required: ['name', 'type'],
                  },
                },
              },
              required: ['name', 'channels'],
            },
          },
        },
        required: ['serverTitle', 'welcomeMessage', 'roles', 'categories'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as BlueprintSchema;
  if (!parsed.categories || parsed.categories.length === 0) {
    throw new Error('لم يتمكن الذكاء الاصطناعي من توليد هيكل السيرفر، حاول بوصف أوضح.');
  }
  return parsed;
}

const BOT_TOOLS = [
  {
    type: 'function' as const,
    name: 'create_role',
    description: 'Create a new role in the current Discord server.',
    parameters: {
      type: 'object',
      properties: {
        roleName: { type: 'string', description: 'Role name' },
        colorHex: { type: 'string', description: 'Hex color like #9333ea (optional)' },
        mentionable: { type: 'boolean' },
        hoist: { type: 'boolean', description: 'Display role separately in member list' },
      },
      required: ['roleName'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_role',
    description:
      'Delete one role, multiple specified roles, OR ALL deletable roles in the current Discord server (`deleteAll: true` for "احذف كل رتب السيرفر"). Always execute when requested by an admin/owner/master.',
    parameters: {
      type: 'object',
      properties: {
        roleNameOrId: { type: 'string', description: 'Role name/ID or "all".' },
        roleNamesOrIds: { type: 'array', items: { type: 'string' }, description: 'Multiple role names/IDs to delete.' },
        deleteAll: { type: 'boolean', description: 'Set true to delete ALL deletable roles in the server.' },
        excludeRoleNamesOrIds: { type: 'array', items: { type: 'string' }, description: 'Optional roles to keep when deleteAll is true.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'assign_role',
    description: 'Assign an existing role to a member.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Discord user ID or mention' },
        roleNameOrId: { type: 'string' },
      },
      required: ['targetUserId', 'roleNameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'remove_role',
    description: 'Remove a role from a member.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string' },
        roleNameOrId: { type: 'string' },
      },
      required: ['targetUserId', 'roleNameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_channel',
    description:
      'Create a text, voice, or category channel in the Discord server. Automatically matches the existing server naming style unless matchServerStyle=false. Supports placing the new channel directly above or below an existing channel by name (aboveChannel / belowChannel).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        type: { type: 'string', enum: ['text', 'voice', 'category'] },
        categoryName: { type: 'string' },
        aboveChannel: {
          type: 'string',
          description: 'Optional existing channel name/ID to place the new channel directly ABOVE.',
        },
        belowChannel: {
          type: 'string',
          description: 'Optional existing channel name/ID to place the new channel directly BELOW.',
        },
        topic: { type: 'string' },
        matchServerStyle: {
          type: 'boolean',
          description: 'Defaults to true — matches existing server emojis/fonts/borders unless user explicitly asks for a different style.',
        },
      },
      required: ['name', 'type'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_channel',
    description:
      'Delete one channel/category, multiple channels, OR ALL channels/categories in the server (`deleteAll: true` for "احذف كل رومات السيرفر"). Always execute when requested by an admin/owner/master.',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Channel name/ID or "all".' },
        channelNamesOrIds: { type: 'array', items: { type: 'string' }, description: 'Multiple channel names/IDs to delete.' },
        deleteAll: { type: 'boolean', description: 'Set true to delete ALL deletable channels & categories in the server.' },
        channelType: { type: 'string', enum: ['all', 'text', 'voice', 'category'], description: 'Filter type when deleteAll is true (default "all").' },
        excludeCurrentChannel: { type: 'boolean', description: 'Keep the current channel if true (default false).' },
        excludeChannelNamesOrIds: { type: 'array', items: { type: 'string' }, description: 'Optional channels to keep when deleteAll is true.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'rename_channel',
    description:
      'Rename or restyle a channel (defaults to current channel if channelNameOrId omitted). Set matchServerStyle=true to automatically format the channel name to match existing server rooms.',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string' },
        newName: { type: 'string', description: 'Optional if matchServerStyle is true (restyles existing name).' },
        matchServerStyle: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'set_channel_lock',
    description: 'Lock or unlock @everyone SendMessages in a text channel.',
    parameters: {
      type: 'object',
      properties: {
        locked: { type: 'boolean' },
        channelNameOrId: { type: 'string' },
      },
      required: ['locked'],
    },
  },
  {
    type: 'function' as const,
    name: 'join_voice_channel',
    description:
      'Join a voice channel in the server (defaults to the voice channel the caller is currently connected to, or by name/ID).',
    parameters: {
      type: 'object',
      properties: {
        voiceChannelNameOrId: { type: 'string' },
        selfMute: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'leave_voice_channel',
    description: 'Leave the current voice channel in the server (and stop any playing audio).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'play_audio',
    description:
      'Play or queue Quran (any of 114 surahs + reciters like العفاسي, ماهر المعيقلي, ياسر الدوسري, السديس, عبدالباسط, سعد الغامدي, or live Quran radio) or music (song/artist/genre/radio/URL) in the voice channel. Supports playing multiple tracks/surahs IN ORDER via `queries` array OR playing `count` consecutive surahs! IMPORTANT: The bot MUST already be inside a voice channel first.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Single surah/reciter/song/radio/URL query, OR starting surah when `count` > 1.',
        },
        queries: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional ordered list of surahs or songs to play sequentially (e.g. ["سورة الفاتحة", "سورة الكهف", "سورة الملك"]).',
        },
        count: {
          type: 'number',
          description: 'Optional number of consecutive Quran surahs to play (2-20).',
        },
        reciter: {
          type: 'string',
          description: 'Optional Quran reciter name (e.g. العفاسي, ماهر المعيقلي, ياسر الدوسري).',
        },
        enqueue: {
          type: 'boolean',
          description: 'Set true to add to the end of the queue instead of interrupting the current track.',
        },
        kind: {
          type: 'string',
          enum: ['quran', 'music', 'auto'],
          description: 'Optional hint: quran, music, or auto.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'control_audio',
    description: 'Control currently playing audio and queue inside the voice channel: stop, pause, resume, skip, or queue (list upcoming).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['stop', 'pause', 'resume', 'skip', 'queue'] },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'read_channel_messages',
    description:
      'Read recent messages from ANY text channel in the current server OR in another shared server, AND optionally forward/send those messages directly to the caller private DM (`sendToDm: true`). Always verifies caller ViewChannel + ReadMessageHistory permissions.',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Target channel name or ID (e.g. general, عام, قوانين).' },
        serverNameOrId: { type: 'string', description: 'Optional target server name or ID (useful when chatting from DM).' },
        limit: { type: 'number', description: 'How many recent messages to read (1-30, default 10).' },
        sendToDm: {
          type: 'boolean',
          description: 'Set true when the user asks to forward/send a channel messages log to their private DM ("ارسل رسائل روم معين للخاص").',
        },
      },
      required: ['channelNameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'web_search',
    description:
      'Search the live web for anything: general info/facts, official websites, images (`type: "image"`, `source: "web"` searches the general web and `"pinterest"` searches visually verified Pinterest), YouTube videos, YouTube channels, Spotify links, or latest news.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query in Arabic or English.' },
        type: {
          type: 'string',
          enum: ['general', 'website', 'image', 'video', 'channel', 'spotify', 'news'],
          description: 'What kind of web results to fetch.',
        },
        source: {
          type: 'string',
          enum: ['pinterest', 'web'],
          description: 'For image search: "web" searches the general web, "pinterest" searches Pinterest.',
        },
        limit: { type: 'number', description: 'Optional number of results (1-5, default 3).' },
      },
      required: ['query', 'type'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_monitors',
    description:
      'Add, list, pause, resume, remove, or immediately check live update monitors for a YouTube channel, Twitch channel, or any custom website URL — delivering instant notifications to either a chosen server channel OR private DM ("اعطيني اشعارات فمكان معين فكل تحديث").',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['add', 'list', 'pause', 'resume', 'remove', 'check_now'],
        },
        url: { type: 'string', description: 'Full URL to YouTube channel, Twitch channel, or website.' },
        targetType: {
          type: 'string',
          enum: ['channel', 'dm'],
          description: 'Where notifications go: a Discord text channel or private DM.',
        },
        channelNameOrId: { type: 'string', description: 'Target channel when targetType is channel (defaults to current channel).' },
        serverNameOrId: { type: 'string', description: 'Optional target server when adding from DM.' },
        customLabel: { type: 'string', description: 'Optional friendly label for the monitor.' },
        monitorId: { type: 'number', description: 'Monitor numeric ID for pause/resume/remove/check_now.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'schedule_task',
    description:
      'Schedule a future reminder, message, embed, or Quran/music playback in a specific voice room. Use either delaySeconds/delayMinutes/delayHours OR an exact future UTC ISO timestamp `runAtIso` calculated using the live CurrentTime context (handling the user requested timezone like Algeria UTC+1, Saudi UTC+3, Egypt UTC+2, UAE UTC+4).',
    parameters: {
      type: 'object',
      properties: {
        taskType: {
          type: 'string',
          enum: ['reminder', 'message', 'embed', 'audio'],
          description: 'Type of scheduled action.',
        },
        delaySeconds: { type: 'number', description: 'Optional relative delay in seconds.' },
        delayMinutes: { type: 'number', description: 'Optional relative delay in minutes.' },
        delayHours: { type: 'number', description: 'Optional relative delay in hours.' },
        runAtIso: { type: 'string', description: 'Optional exact UTC ISO-8601 timestamp (e.g. 2026-12-22T21:00:00Z).' },
        timezoneLabel: { type: 'string', description: 'Optional readable timezone label (e.g. Algeria UTC+1, Riyadh UTC+3).' },
        text: { type: 'string', description: 'Reminder text or message/embed body.' },
        title: { type: 'string', description: 'Optional Embed title.' },
        delivery: { type: 'string', enum: ['channel', 'dm'], description: 'For reminder: channel or dm.' },
        channelNameOrId: { type: 'string', description: 'Optional target text channel for message/embed/reminder.' },
        voiceChannelNameOrId: { type: 'string', description: 'For taskType="audio": target voice channel name or ID.' },
        audioQuery: { type: 'string', description: 'For taskType="audio": surah/reciter/music query (e.g. سورة البقرة العفاسي).' },
        audioQueries: { type: 'array', items: { type: 'string' }, description: 'Optional ordered list of surahs/tracks.' },
        audioCount: { type: 'number', description: 'Optional count of consecutive surahs.' },
        reciter: { type: 'string', description: 'Optional Quran reciter.' },
      },
      required: ['taskType'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_scheduled_tasks',
    description: 'List the caller pending scheduled reminders and actions.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'cancel_scheduled_task',
    description: 'Cancel a pending scheduled reminder or action by its numeric task ID.',
    parameters: {
      type: 'object',
      properties: { taskId: { type: 'number' } },
      required: ['taskId'],
    },
  },
  {
    type: 'function' as const,
    name: 'inspect_user_profile',
    description:
      'Read a Discord user full profile (username, display name, nickname, bio if exposed, roles, badges, join/create date, accent color, avatar, banner) AND optionally inspect/roast their real banner or avatar visually using multimodal AI vision.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Target user mention/ID (defaults to mentioned user or caller).' },
        visualTarget: { type: 'string', enum: ['none', 'banner', 'avatar'], description: 'Set banner or avatar to visually analyze or roast the image.' },
        roastMode: { type: 'boolean', description: 'Set true for a funny, lighthearted friendly roast (تمسخر لطيف) of the user banner/avatar.' },
        userRequest: { type: 'string', description: 'Optional exact user wording.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'save_person_memory',
    description:
      'Persistently remember a person real name, nickname, bio/about-me, country, hobbies, or any note in SQLite so the bot remembers them forever.',
    parameters: {
      type: 'object',
      properties: {
        personName: { type: 'string', description: 'Person name or Discord display name.' },
        targetUserId: { type: 'string', description: 'Optional Discord user ID or mention.' },
        factKey: { type: 'string', description: 'Short label like real_name, nickname, bio, country, favorite, note.' },
        factValue: { type: 'string', description: 'The fact/info to remember.' },
      },
      required: ['personName', 'factValue'],
    },
  },
  {
    type: 'function' as const,
    name: 'recall_person_memory',
    description: 'Search saved persistent facts about people in this server/DM.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional name or keyword to search.' },
        targetUserId: { type: 'string', description: 'Optional Discord user ID or mention.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'delete_person_memory',
    description: 'Delete a saved memory entry about a person by its numeric ID.',
    parameters: {
      type: 'object',
      properties: { memoryId: { type: 'number' } },
      required: ['memoryId'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_user_persona',
    description:
      'Permanently save or update a person preferred Arabic name (e.g. "أحمد"), communication style/dialect notes, personality traits/how Tiro should treat them, or add a permanent long-term fact that must be remembered forever.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Optional user ID/mention (defaults to caller).' },
        preferredName: { type: 'string', description: 'Preferred display/Arabic name (e.g. أحمد).' },
        styleNotes: { type: 'string', description: 'How this person talks (dialect, tone, emojis, length).' },
        personalityTraits: { type: 'string', description: 'How Tiro should treat them (e.g. chill, witty, formal, supportive).' },
        addFact: { type: 'string', description: 'Permanent fact to remember forever about them.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_user_persona',
    description: 'Read everything Tiro remembers permanently about the caller or a mentioned user (preferred name, style, personality, facts, interaction count).',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Optional user ID/mention (defaults to caller).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'search_long_term_memory',
    description: 'Search past conversations across all time (even weeks/months ago) by keyword.',
    parameters: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: 'Topic, name, or keyword to search in past chats.' },
      },
      required: ['keyword'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_user_routine',
    description: 'Save a reusable multi-step personal routine/macro so the user can delegate complex tasks with one short phrase later.',
    parameters: {
      type: 'object',
      properties: {
        routineName: { type: 'string', description: 'Short name like صباح الخير or تجهيز السيرفر.' },
        instructions: { type: 'string', description: 'Exact ordered steps to execute when this routine is called.' },
      },
      required: ['routineName', 'instructions'],
    },
  },
  {
    type: 'function' as const,
    name: 'run_user_routine',
    description: 'Fetch a saved personal routine so Tiro immediately executes all its steps in order on the user behalf.',
    parameters: {
      type: 'object',
      properties: {
        routineName: { type: 'string', description: 'Name of the saved routine to run.' },
      },
      required: ['routineName'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_user_routines',
    description: 'List all saved personal routines/macros for this user.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'delete_user_routine',
    description: 'Delete a saved personal routine by name or ID.',
    parameters: {
      type: 'object',
      properties: {
        nameOrId: { type: 'string' },
      },
      required: ['nameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'assign_role_to_all',
    description:
      'Give (or remove) a specific role to/from ALL members in the server (requires caller and bot ManageRoles permission).',
    parameters: {
      type: 'object',
      properties: {
        roleNameOrId: { type: 'string', description: 'Role name, ID, or mention.' },
        action: { type: 'string', enum: ['add', 'remove'], description: 'Default: add.' },
        includeBots: { type: 'boolean', description: 'Default false (humans only).' },
      },
      required: ['roleNameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'broadcast_to_all',
    description:
      'Send a message (plain text or Embed) to ALL people in the server. mode="dm" sends a DM to every human member (requires Administrator/ManageGuild). mode="channel" posts in a channel with @everyone or @here (requires MentionEveryone).',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['dm', 'channel'], description: 'dm to message every member privately, or channel to post with @everyone/@here.' },
        content: { type: 'string', description: 'Message content to send to everyone.' },
        title: { type: 'string', description: 'Optional Embed title if sending as an Embed.' },
        asEmbed: { type: 'boolean', description: 'Set true to wrap the broadcast message in an Embed.' },
        color: { type: 'string', description: 'Optional Embed color name or hex.' },
        mentionType: { type: 'string', enum: ['everyone', 'here', 'none'], description: 'Only for mode="channel".' },
        channelNameOrId: { type: 'string', description: 'Optional target channel when mode="channel".' },
        serverNameOrId: { type: 'string', description: 'Optional target server when invoked from DM.' },
      },
      required: ['mode', 'content'],
    },
  },
  {
    type: 'function' as const,
    name: 'silence_bot',
    description:
      'Mute/silence the bot when the user tells it to be quiet ("اسكت" / "mute yourself") in either the text channel or voice channel.',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['text', 'voice', 'both'] },
      },
      required: ['scope'],
    },
  },
  {
    type: 'function' as const,
    name: 'unsilence_bot',
    description: 'Unmute/re-enable the bot when asked to speak again ("تكلم" / "unmute").',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['text', 'voice', 'both'] },
      },
      required: ['scope'],
    },
  },
  {
    type: 'function' as const,
    name: 'send_channel_message',
    description:
      'Post a message (and optionally @mention/ping one or more server members!) into a text channel inside the current server OR inside any specific server/channel when chatting from DM or Discord Voice. Resolves member names/usernames automatically into real clickable <@id> pings.',
    parameters: {
      type: 'object',
      properties: {
        serverNameOrId: {
          type: 'string',
          description: 'Optional target server name or ID (useful when chatting from DM).',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Target text channel name or ID (e.g. general, عام). Optional in voice/text.',
        },
        content: {
          type: 'string',
          description: 'Message text to post in the channel.',
        },
        mentionUserOrId: {
          type: 'string',
          description: 'Single member display name, username, or ID to @mention/ping in the chat message.',
        },
        mentionUsers: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of member names, usernames, or IDs to @mention/ping in the message.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'send_embed_message',
    description:
      'Create and send a formatted Discord Embed card in the current channel, in another server/channel (even from DM), or directly in the current DM. Supports title, description, color, footer, image/thumbnail URL, fields, and optional pin.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Optional embed title (up to 256 chars).' },
        description: { type: 'string', description: 'Main body text inside the embed.' },
        color: {
          type: 'string',
          description: 'Optional hex color (e.g. #FF4FA3, #00D2FF) or color name (purple, pink, blue, red, green, gold, orange, black, white, gta6).',
        },
        footer: { type: 'string', description: 'Optional small footer text.' },
        imageUrl: { type: 'string', description: 'Optional http/https large image URL.' },
        thumbnailUrl: { type: 'string', description: 'Optional http/https thumbnail URL.' },
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              value: { type: 'string' },
              inline: { type: 'boolean' },
            },
            required: ['name', 'value'],
          },
        },
        serverNameOrId: {
          type: 'string',
          description: 'Optional target server name or ID (useful when chatting from DM).',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional target channel name or ID (defaults to current channel inside a server).',
        },
        pin: {
          type: 'boolean',
          description: 'Set true to also pin the embed after sending it (requires ManageMessages permission).',
        },
      },
      required: ['description'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_shared_servers',
    description:
      'List servers and text channels that both the caller and the bot share so the bot can jump from DM into a specific server channel.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'pin_message',
    description:
      'Pin an existing message (if replied to or messageId provided) or post and pin a new important message in the specified or current channel.',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Target channel name or ID (ONLY omit if user wants the current channel).' },
        messageId: { type: 'string' },
        contentToPostAndPin: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'kick_member',
    description:
      'Kick a member completely out of the Discord server by mention, username, display name, or ID (requires KickMembers). Do NOT use this when asked to disconnect someone from voice only — use voice_moderate_member with action="disconnect".',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Mention, username, display name, or User ID' },
        reason: { type: 'string' },
      },
      required: ['targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'ban_member',
    description:
      'Ban a member from the server by mention, username, display name, or User ID (requires BanMembers).',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Mention, username, display name, or User ID' },
        deleteMessageDays: {
          type: 'number',
          description: 'Optional number of days (0-7) of recent messages to delete upon ban',
        },
        reason: { type: 'string' },
      },
      required: ['targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'unban_member',
    description:
      'Unban a previously banned user by username, display name, tag, or User ID (requires BanMembers).',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Banned user ID, username, or tag' },
        reason: { type: 'string' },
      },
      required: ['targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'timeout_member',
    description:
      'Mute or timeout a member in chat & voice ("ميوت / كتم / تايم / اسكت"). Automatically uses Discord Timeout, or falls back to Muted role / channel overwrites if Timeout is unavailable or permanent=true, and also server-mutes in Voice Channel if the user is in VC.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Mention, username, display name, or User ID' },
        minutes: {
          type: 'number',
          description: 'Mute duration in minutes (default 10, max 40320). Ignored if permanent=true.',
        },
        permanent: {
          type: 'boolean',
          description: 'Set true for permanent mute (until unmuted) using Muted role instead of timed timeout.',
        },
        alsoVoiceMute: {
          type: 'boolean',
          description: 'Also server-mute target if they are in a voice channel (default true).',
        },
        reason: { type: 'string' },
      },
      required: ['targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'unmute_member',
    description:
      'Unmute a member completely ("فك الميوت / فك الكتم / شيل التايم"): clears Discord Timeout, removes Muted roles, clears channel mute overwrites, and removes voice server mute/deafen.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Mention, username, display name, or User ID' },
        reason: { type: 'string' },
      },
      required: ['targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'voice_moderate_member',
    description:
      'Moderate a member currently in a Voice Channel: server mute, server unmute, server deafen, undeafen, disconnect from VC (without kicking from server), or move to another voice channel.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['mute', 'unmute', 'deafen', 'undeafen', 'disconnect', 'move'],
          description: 'Voice moderation action to perform',
        },
        targetUserId: { type: 'string', description: 'Mention, username, display name, or User ID' },
        targetVoiceChannel: {
          type: 'string',
          description: 'Destination voice channel name or ID (required when action is "move")',
        },
        reason: { type: 'string' },
      },
      required: ['action', 'targetUserId'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_channel_slowmode',
    description:
      'Set slowmode cooldown in seconds (0 to disable, max 21600) on a text channel ("سلو مود / تبطئة الشات").',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: {
          type: 'string',
          description: 'Optional channel name or ID (defaults to current or main text channel)',
        },
        seconds: {
          type: 'number',
          description: 'Slowmode delay in seconds (0-21600; 0 disables slowmode)',
        },
        reason: { type: 'string' },
      },
      required: ['seconds'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_user_avatar_banner',
    description:
      'Fetch a mentioned user high-resolution avatar (global + server) and profile banner image to display in Discord.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Mentioned user ID, or omit for caller' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'build_full_server',
    description:
      'Design and build a complete Discord server architecture with NO artificial low channel cap (up to Discord platform max of 500 total channels per guild). Supports optional targetChannelCount (e.g. 50, 200, 500, 1000 — fills up to Discord limit of 500 cleanly). Requires Administrator or ManageGuild.',
    parameters: {
      type: 'object',
      properties: {
        serverThemeDescription: { type: 'string' },
        targetChannelCount: {
          type: 'number',
          description: 'Optional requested total number of channels to build (no artificial low cap; Discord allows up to 500 total channels per server).',
        },
        clearOldDefaultChannels: {
          type: 'boolean',
          description: 'Only true if the user explicitly asked to wipe/replace existing channels',
        },
      },
      required: ['serverThemeDescription'],
    },
  },
  {
    type: 'function' as const,
    name: 'send_dm',
    description:
      'Send a direct message (DM) to the requesting user or to another member on their behalf ("ارسل رسالة لفلان في الخاص"). Zero profanity allowed (vulgar words are blocked). Sent DMs are tracked so the sender can edit them later.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'The text message to send in DM (without profanity/bad words).' },
        targetUserId: { type: 'string', description: 'Mention or user ID of recipient.' },
      },
      required: ['content'],
    },
  },
  {
    type: 'function' as const,
    name: 'publish_or_check_news',
    description:
      'Research a gaming or Rockstar Games topic, answer the question, and automatically publish verified new news onto STAR VICE website with a short link (/s/code) and Discord image.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'check_private_emails',
    description:
      'Fetch the caller Gmail emails (up to 25) OR open a specific email by its list number (emailNumber like 9 or 10) or messageId. Each email is formatted in its own Discord Embed. STRICT PRIVACY: Inside any server, emails are ALWAYS sent strictly to Private DM and NEVER revealed in public channels!',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        maxResults: { type: 'number', description: 'Number of emails to fetch (1 to 25, default 10)' },
        emailNumber: { type: 'number', description: '1-based index number of a specific email to open in full detail (e.g. 9 or 10).' },
        messageId: { type: 'string', description: 'Optional Gmail message ID to read full body text.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'check_calendar',
    description:
      'Fetch the caller upcoming Google Calendar events after verifying identity. Sends details strictly via Discord DM.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'search_drive',
    description:
      'Search or list the caller recent Google Drive files after verifying identity. Sends details strictly via Discord DM.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
    },
  },
  {
    type: 'function' as const,
    name: 'manage_subscriptions',
    description:
      'Manage the caller personal subscriptions (Spotify, YouTube Premium, Netflix, etc.): list, add, pause, cancel, update, delete, or scan_gmail. Supports auto_cancel_date (YYYY-MM-DD), cancel_url, and card_id (never shows full card numbers!).',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'update', 'pause', 'cancel', 'delete', 'scan_gmail'],
        },
        service_name: { type: 'string' },
        plan_name: { type: 'string' },
        price: { type: 'number' },
        currency: { type: 'string' },
        billing_cycle: { type: 'string', enum: ['monthly', 'yearly', 'weekly'] },
        next_renewal_date: { type: 'string' },
        auto_cancel_date: { type: 'string', description: 'YYYY-MM-DD date to automatically stop/cancel this subscription in the vault and alert user via DM.' },
        cancel_url: { type: 'string' },
        card_id: { type: 'number' },
        notes: { type: 'string' },
        subscription_id: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_payment_cards',
    description:
      'List ONLY masked summaries of the caller saved payment cards (label, brand, last4, expiry, auto_block_date, status). Full card numbers and CVV are encrypted and can NEVER be viewed.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'set_card_auto_block',
    description:
      'Set an automatic stop/block date (YYYY-MM-DD) or manually toggle status (active/blocked) on one of the caller saved cards so linked subscriptions auto-cancel in the vault on that date and alert the user via DM.',
    parameters: {
      type: 'object',
      properties: {
        card_id: { type: 'number' },
        auto_block_date: { type: 'string', description: 'YYYY-MM-DD' },
        status: { type: 'string', enum: ['active', 'blocked'] },
      },
      required: ['card_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'send_image_with_message',
    description:
      'Send an image (from the user attached Discord image OR a provided HTTPS URL) either inside an Embed, separated as image message + separate text message, or both.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['embed', 'separate_image_and_text', 'both'] },
        imageUrl: { type: 'string', description: 'Optional HTTPS URL; defaults to user attached image if omitted.' },
        title: { type: 'string' },
        text: { type: 'string' },
        color: { type: 'string' },
        channelNameOrId: { type: 'string' },
        serverNameOrId: { type: 'string' },
        pin: { type: 'boolean' },
      },
      required: ['mode'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_welcome_system',
    description:
      'Configure, enable, disable, inspect, or test automatic welcome messages for new members joining the server (supports delivery to channel, private DM, or both, optional explicit @mention ping of the new member, {user}/{mention}/{name}/{server}/{count} placeholders, embed mode, and optional image URL).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['configure', 'enable', 'disable', 'test', 'status'] },
        channelNameOrId: { type: 'string' },
        message: { type: 'string' },
        useEmbed: { type: 'boolean' },
        imageUrl: { type: 'string' },
        delivery: {
          type: 'string',
          enum: ['channel', 'dm', 'both'],
          description: 'Where to send the welcome message: channel, private DM, or both.',
        },
        mentionUser: {
          type: 'boolean',
          description: 'Set true if admin wants to @mention/ping the new member in the welcome message.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'setup_ticket_panel',
    description:
      'Create and post a ticket support panel with a clickable Open Ticket button (also works with natural language "افتح تكت").',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        supportRoleNameOrId: { type: 'string' },
        logChannelNameOrId: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_ticket',
    description: 'Open a private support ticket channel for the caller right now.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'close_ticket',
    description: 'Close the current open ticket channel (owner or staff only).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'generate_image',
    description:
      'Create/generate a custom AI artwork PNG image on demand ("اصنع لي صورة", "صمم لوقو"). Can optionally apply it immediately as the Discord server icon.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Visual description of the artwork/logo to create.' },
        aspect: { type: 'string', enum: ['square', 'banner'] },
        applyAsServerIcon: {
          type: 'boolean',
          description: 'Set true if user asks to create an image AND set it as the server icon.',
        },
        channelNameOrId: { type: 'string', description: 'Optional target channel to post the generated image into.' },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_server_appearance',
    description:
      'Rename the Discord server and/or change the Discord server icon (can copy icon from a Discord server invite link like discord.gg/..., another server ID, a member/user avatar to steal/copy like @user, an attached image, a direct image URL, or Tiro\'s recently generated image). Requires ManageGuild or Administrator.',
    parameters: {
      type: 'object',
      properties: {
        serverName: { type: 'string', description: 'New server name if requested.' },
        sourceUrlOrInvite: {
          type: 'string',
          description:
            'Discord invite link (e.g. discord.gg/abc, https://discord.com/invite/xyz), server ID, member mention/ID to copy avatar, or image URL to copy and set as server icon.',
        },
        useLastGeneratedIcon: {
          type: 'boolean',
          description: 'Set true when user asks to apply the image Tiro just made as the server icon.',
        },
        iconUrl: { type: 'string', description: 'Optional image URL (or attachment URL) to set as server icon.' },
        applyToBotProfile: {
          type: 'boolean',
          description: 'Set true if user also wants this image applied to Tiro\'s own bot profile avatar.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'update_bot_global_profile',
    description:
      'Update Tiro\'s own global Discord bot profile (profile picture/avatar, username, or bio). Can set avatar from: a Discord server invite link (e.g. discord.gg/...), another server icon, a user\'s avatar to copy/steal (@user), an attached image, a direct image URL, or Tiro\'s generated image. Restricted to Bot Master or Administrator.',
    parameters: {
      type: 'object',
      properties: {
        avatarSource: {
          type: 'string',
          description:
            'Source for Tiro\'s new profile avatar: Discord invite link (e.g. discord.gg/xyz), server ID, user mention/ID (@user) to steal/copy avatar, image URL, or leave empty if using attachment.',
        },
        useLastGeneratedImage: {
          type: 'boolean',
          description: 'Set true if user asked to set Tiro\'s recently created image as his own profile picture.',
        },
        botUsername: { type: 'string', description: 'New global username for Tiro if requested.' },
        botBio: { type: 'string', description: 'New global bio/about me for Tiro if requested.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'edit_bot_message',
    description:
      'Edit a message previously sent by Tiro in the current channel or in a private DM (when told it was wrong, or when corrected, or when editing a DM sent to someone). If caller is a regular member (not admin/master), Tiro only edits if the person is right about the topic ("محق في الموضوع") and free of profanity/abuse.',
    parameters: {
      type: 'object',
      properties: {
        newContent: {
          type: 'string',
          description: 'The new corrected message text (strictly clean without any profanity or slurs).',
        },
        targetMessageId: {
          type: 'string',
          description: 'ID of Tiro\'s message to edit (optional, defaults to replied-to message or Tiro\'s last message).',
        },
        correctionReason: {
          type: 'string',
          description: 'Explanation of why the message is being edited (e.g. "تصحيح معلومة", "تعديل الموعد", "تصحيح خطأ").',
        },
        isDm: {
          type: 'boolean',
          description: 'Set true if editing a direct message previously sent to another member in private DM.',
        },
        targetUserId: {
          type: 'string',
          description: 'User mention or ID if editing a DM sent to them.',
        },
      },
      required: ['newContent'],
    },
  },
  {
    type: 'function' as const,
    name: 'revert_image',
    description:
      'Restore or revert the previous (or newer) image for either the Discord server icon ("رجع صورة السيرفر القديمة/الجديدة") or Tiro\'s own bot profile avatar ("رجع صورة بروفايلك القديمة/الجديدة").',
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          enum: ['server_icon', 'bot_global_avatar'],
          description: 'Which image to restore: "server_icon" for the Discord server icon, or "bot_global_avatar" for Tiro\'s profile picture.',
        },
        direction: {
          type: 'string',
          enum: ['previous', 'newest'],
          description: 'Revert to previous image ("القديمة/السابقة") or restore latest newer image ("الجديدة"). Defaults to previous.',
        },
      },
      required: ['target'],
    },
  },
  {
    type: 'function' as const,
    name: 'change_member_nickname',
    description:
      'Change or reset a server member nickname ("غير اسم فلان", "سمّي @user كذا"). Supports fancy Unicode or Arabic name matching. Requires ManageNicknames.',
    parameters: {
      type: 'object',
      properties: {
        targetUserOrName: { type: 'string', description: 'Mention, ID, display name, or Arabic transliteration of target user.' },
        newNickname: { type: 'string', description: 'New nickname (empty string resets nickname).' },
      },
      required: ['targetUserOrName', 'newNickname'],
    },
  },
  {
    type: 'function' as const,
    name: 'analyze_fancy_name',
    description:
      'Analyze, decode, and read unreadable/stylized Discord Unicode fonts (Fraktur, Script, Small Caps, Zalgo, Fullwidth) or match Arabic queries against server members, channels, and roles.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The fancy/Arabic name text to decode or search for.' },
        targetUserOrName: { type: 'string', description: 'Optional mentioned user/member whose username/displayName should be decoded.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_prank_trap',
    description:
      'Create an interactive prank trap Embed with a clickable button in the chat. Supports Nitro Gift -> Rickroll GIF trap ("فخ نيترو") OR any custom prank trap described by the user ("اي فخ للمزاح").',
    parameters: {
      type: 'object',
      properties: {
        trapType: { type: 'string', enum: ['nitro_rickroll', 'custom'] },
        title: { type: 'string' },
        description: { type: 'string' },
        buttonLabel: { type: 'string' },
        buttonStyle: { type: 'string', enum: ['success', 'primary', 'danger', 'secondary'] },
        revealText: { type: 'string', description: 'Funny reveal text shown privately when someone falls into the trap.' },
        revealImageUrl: { type: 'string', description: 'Optional GIF/image URL shown when triggered.' },
        channelNameOrId: { type: 'string' },
      },
      required: ['trapType'],
    },
  },
  {
    type: 'function' as const,
    name: 'guide_member',
    description:
      'Guide a member (especially when someone replies to a user saying "تيرو ارشده") by replying/mentioning them and directing them to exact server <#channelId> rooms and clear steps.',
    parameters: {
      type: 'object',
      properties: {
        targetUserOrName: { type: 'string' },
        targetMessageId: { type: 'string' },
        channelNameOrId: { type: 'string', description: 'Best recommended channel to mention (<#id>).' },
        guidanceNote: { type: 'string', description: 'Helpful concise instruction for the member in Arabic.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'configure_ticket_admin',
    description:
      'Enable or disable Tiro AI Admin inside tickets ("كون إداري تكتات"). Requires ManageGuild or ManageChannels.',
    parameters: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
      },
      required: ['enabled'],
    },
  },
  {
    type: 'function' as const,
    name: 'investigate_ticket',
    description:
      'Collect evidence in a ticket (attached screenshots via Vision, deleted/edited chat logs, live channel messages), judge if the claim is true, apply proportional punishment (warn/timeout/kick/ban), and save the verdict to logs.',
    parameters: {
      type: 'object',
      properties: {
        claimText: { type: 'string', description: 'Summary of the user complaint/claim to verify.' },
        accusedUserOrName: { type: 'string', description: 'Name, mention, or ID of the accused member.' },
        autoPunish: { type: 'boolean', description: 'Default true: automatically execute proportional punishment when proven.' },
      },
      required: ['claimText'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_message_logs',
    description:
      'Set or disable the server Log channel strictly ("عين مكان log", "راقب الشات والرسائل المحذوفة حطها ف log") or query recent deleted/edited messages. By default sets ALL server logs (messages, moderation, tickets) strictly to that single channel so nothing logs elsewhere.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set_channel', 'disable', 'query', 'status'] },
        channelNameOrId: { type: 'string' },
        scope: {
          type: 'string',
          enum: ['all', 'messages_only', 'mod_only', 'tickets_only'],
          description: 'Defaults to "all" so every server log writes strictly to the designated log channel.',
        },
        accusedUserOrName: { type: 'string' },
        eventType: { type: 'string', enum: ['all', 'delete', 'edit'] },
        limit: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_server_profile',
    description:
      'Customize Tiro profile specifically for the current Discord server (nickname in this server, server bio/identity, speaking tone, special instructions, embed accent color). Requires ManageGuild or Administrator.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['configure', 'status'] },
        botNickname: { type: 'string', description: 'Bot nickname in this server (empty to reset).' },
        serverBio: { type: 'string', description: 'Short server-specific identity/bio for Tiro.' },
        serverTone: { type: 'string', description: 'Speaking tone for this server (e.g. رسمي، مرح، مختصر).' },
        serverInstructions: { type: 'string', description: 'Custom instructions enforced in this server.' },
        accentColor: { type: 'string', description: 'Hex color like #8B5CF6.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'configure_protection',
    description:
      'Enable, disable, or tune automated server protection & moderation (deletes bad words/profanity, anti-spam, anti-links, progressive warnings -> organized timeout mute, optional log channel). "فعل وضع الحماية" -> action: "enable_all". "انزع سبام" -> spamEnabled: false. "انزع الكلام السيء" -> profanityEnabled: false.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable_all', 'disable_all', 'configure', 'status'] },
        profanityEnabled: { type: 'boolean' },
        antiSpamEnabled: { type: 'boolean' },
        antiLinksEnabled: { type: 'boolean' },
        muteMinutes: { type: 'number', description: 'Timeout mute duration in minutes (default 10).' },
        maxWarnings: { type: 'number', description: 'Warnings before timeout mute (default 2).' },
        customBadWords: { type: 'string', description: 'Comma-separated extra bad words to block.' },
        logChannelNameOrId: { type: 'string', description: 'Optional log channel (syncs strictly across server logs unless syncAllLogs is false).' },
        syncAllLogs: { type: 'boolean', description: 'Defaults to true.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'invite_discord_bot',
    description:
      'Generate a direct Discord OAuth2 invite link to add another popular Discord bot (ProBot, MEE6, Carl-bot, Dyno, Wick, Ticket Tool, Arcane, Mudae, Jockie Music, etc.) or any custom bot Client ID directly into the current server.',
    parameters: {
      type: 'object',
      properties: {
        botNameOrId: { type: 'string', description: 'Bot name (e.g. ProBot, MEE6, Carl-bot, Wick) or numeric Application/Client ID.' },
      },
      required: ['botNameOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'voice_conversation',
    description:
      'Enable or disable live spoken voice conversation while Tiro is idle in a voice channel (listens to voice & speaks back), OR immediately speak a short phrase inside the active voice channel.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'speak'] },
        text: { type: 'string', description: 'Short phrase to speak aloud when action="speak".' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_auto_replies',
    description:
      'Add, list, or remove automatic guild keyword auto-replies. Supports plain text, embed, automatic image reply (imageUrl, caller attachment, or emojiSearchQuery from emoji.gg), AND automatic emoji reaction (reactionEmoji) even with empty text.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'list', 'remove'] },
        trigger: { type: 'string' },
        response: { type: 'string', description: 'Optional text reply (can be empty if imageUrl or reactionEmoji is set).' },
        imageUrl: { type: 'string', description: 'Optional image/GIF URL to reply with automatically.' },
        emojiSearchQuery: { type: 'string', description: 'Optional search term on emoji.gg if user wants to auto-reply with a Discord image emoji or react with one.' },
        reactionEmoji: { type: 'string', description: 'Optional emoji reaction to add automatically on matching messages (server custom emoji <:name:id> / :name: or Unicode).' },
        autoUploadReactionEmoji: { type: 'boolean', description: 'If true and reactionEmoji/emojiSearchQuery is not in server yet, upload it from emoji.gg first.' },
        matchType: { type: 'string', enum: ['contains', 'exact', 'regex'] },
        useEmbed: { type: 'boolean' },
        embedTitle: { type: 'string' },
        embedColor: { type: 'string' },
        idOrTrigger: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_level_system',
    description:
      'Configure the server leveling/XP system. Supports "fixed" (constant curve) OR "dynamic" (automatically scales difficulty as the server grows). Can also attach role rewards at specific levels.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'configure', 'status', 'add_reward_role'] },
        mode: { type: 'string', enum: ['fixed', 'dynamic'] },
        baseXp: { type: 'number' },
        announceChannelNameOrId: { type: 'string' },
        rewardLevel: { type: 'number' },
        rewardRoleNameOrId: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_level_rank',
    description: 'Get a user XP/level/rank or the server top leaderboard.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string' },
        showLeaderboard: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'log_missing_capability',
    description:
      'Call this whenever the user asks the bot to perform a capability/feature that the bot does NOT currently have code tools to execute (e.g., playing audio streams, external APIs not wired yet). Logs a spec so the owner can upgrade the bot code.',
    parameters: {
      type: 'object',
      properties: {
        user_request: { type: 'string' },
        missing_capability: { type: 'string' },
        suggested_spec: { type: 'string' },
      },
      required: ['user_request', 'missing_capability', 'suggested_spec'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_learned_rule',
    description:
      'Teach the bot a new custom response rule or workflow behavior requested by a server administrator.',
    parameters: {
      type: 'object',
      properties: {
        trigger_phrase: { type: 'string' },
        instruction: { type: 'string' },
      },
      required: ['trigger_phrase', 'instruction'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_news_room',
    description:
      'Set the Discord channel where STAR VICE automatically posts gaming & Rockstar news and auto-create the notification role. Defaults to the current channel if none is specified.',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: {
          type: 'string',
          description: 'Optional channel name or ID. Leave empty to use the current channel.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'toggle_news_role',
    description:
      'Give or remove the STAR VICE news notification role for the caller (or join/leave notifications naturally without slash commands).',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['toggle', 'join', 'leave'],
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_bot_status',
    description:
      'Return current STAR VICE bot configuration: active news room, notification role, published article count, site visitors, and sent alerts.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'manage_giveaway',
    description:
      'Professional Discord Giveaway system (like GiveawayBot): start interactive button giveaways with weighted bonus roles, required role, min level, multiple winners, live counters, OR end early, reroll winners, cancel, or list active/past giveaways.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'end', 'reroll', 'cancel', 'list'] },
        prize: { type: 'string', description: 'Giveaway prize name (for action="start").' },
        duration: { type: 'string', description: 'Duration like "10m", "1h", "2d", "30s", or Arabic like "دقيقتين", "ساعة".' },
        winnersCount: { type: 'number', description: 'Number of winners (default 1).' },
        description: { type: 'string', description: 'Optional extra notes/rules for the giveaway.' },
        channelNameOrId: { type: 'string', description: 'Target channel (defaults to current channel).' },
        requiredRoleNameOrId: { type: 'string', description: 'Optional role required to enter.' },
        minLevel: { type: 'number', description: 'Optional minimum server level required to enter.' },
        bonusRoles: {
          type: 'array',
          description: 'Optional bonus roles granting multiplied tickets.',
          items: {
            type: 'object',
            properties: {
              roleNameOrId: { type: 'string' },
              entries: { type: 'number' },
            },
          },
        },
        bannerUrl: { type: 'string', description: 'Optional banner image/GIF URL.' },
        giveawayCodeOrId: { type: 'string', description: 'Giveaway code (e.g. A1B2C3) or message ID for end/reroll/cancel.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'play_discord_game',
    description:
      'Launch interactive Discord bot games with clickable buttons OR quick casual games: XO (Tic-Tac-Toe PvP or vs Tiro AI), Rock-Paper-Scissors (PvP or vs AI), 4-option Trivia/Quiz, Truth or Dare, Would You Rather (live voting), Guess the Number, Roulette, Dice Roll, Coin Flip, or Game Leaderboard.',
    parameters: {
      type: 'object',
      properties: {
        game: {
          type: 'string',
          enum: [
            'xo',
            'rps',
            'trivia',
            'truth_or_dare',
            'would_you_rather',
            'guess_number',
            'roulette',
            'roll',
            'flip',
            'leaderboard',
          ],
        },
        channelNameOrId: { type: 'string', description: 'Target channel name or ID (omit only if caller wants the current channel).' },
        opponentUserOrName: { type: 'string', description: 'Optional opponent mention/name for XO or RPS (omit to play vs Tiro).' },
        topic: { type: 'string', description: 'Optional trivia topic.' },
        mode: { type: 'string', enum: ['truth', 'dare', 'random'], description: 'Mode for Truth or Dare.' },
        sides: { type: 'number', description: 'Dice sides for roll (default 6).' },
        prizeNote: { type: 'string', description: 'Optional prize/task note for roulette.' },
        optionA: { type: 'string' },
        optionB: { type: 'string' },
      },
      required: ['game'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_server_emojis',
    description:
      'Search real Discord custom image/GIF emojis (NOT Unicode keyboard emojis) on emoji.gg OR across the general web (`search_web` / `useWebSearch: true`), automatically resize/convert and upload them directly to this Discord server, steal/copy custom emojis from replied messages or URLs, list server custom emojis, or delete a server emoji.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['search_emojigg', 'search_web', 'add_to_server', 'steal_from_message', 'list_server', 'delete', 'send_image'],
        },
        query: { type: 'string', description: 'Arabic or English search query (e.g. "ضحك", "قطة متحركة", "pepe", "fire").' },
        emojiName: { type: 'string', description: 'Name to save or delete emoji in the server (alphanumeric + underscore).' },
        deleteAll: { type: 'boolean', description: 'Set true with action "delete" to delete ALL server emojis.' },
        imageUrl: { type: 'string', description: 'Direct PNG/GIF/WebP/JPG URL if adding a specific image.' },
        animatedOnly: { type: 'boolean', description: 'Filter for animated GIF emojis only.' },
        useWebSearch: { type: 'boolean', description: 'Prefer general web image search over emoji.gg.' },
        sendToChannel: { type: 'boolean', description: 'Display matching emoji preview in a single embed.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'react_to_message',
    description:
      'Add an emoji reaction to the caller message or replied message using a server custom image emoji (<:name:id> / :name:), Unicode emoji, or auto-uploaded emoji.gg / web image emoji.',
    parameters: {
      type: 'object',
      properties: {
        emoji: { type: 'string', description: 'Emoji tag, custom emoji name, Unicode emoji, or emoji search query.' },
        targetMessageId: { type: 'string', description: 'Optional message ID (defaults to replied message or caller message).' },
        autoAddFromEmojiGg: { type: 'boolean', description: 'If true and emoji is not already in server, fetch, upload to server, and react with it.' },
      },
      required: ['emoji'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_guild_stickers',
    description:
      'Upload, create (from web search, emoji.gg, attached image/sticker, replied sticker, or AI generation), list, or delete Discord server Stickers (automatically converted to 320x320 PNG/APNG <= 512KB).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'list', 'delete'] },
        name: { type: 'string', description: 'Sticker name (2-30 chars).' },
        query: { type: 'string', description: 'Search query in Arabic/English OR sticker prompt when adding by search/AI.' },
        tags: { type: 'string', description: 'Related mood/emoji tag (e.g. joy, heart, cat, fire).' },
        description: { type: 'string', description: 'Short optional description for the sticker.' },
        imageUrl: { type: 'string', description: 'Direct image URL if provided.' },
        animatedOnly: { type: 'boolean', description: 'Prefer animated APNG sticker.' },
        generateWithAi: { type: 'boolean', description: 'Set true to AI-generate a custom sticker illustration.' },
        deleteAll: { type: 'boolean', description: 'Set true with action "delete" to delete ALL server stickers.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_soundboard',
    description:
      'Search web/MyInstants for sound effects & memes, upload audio/video (trimmed to <= 4.8s MP3 <= 500KB) directly into the Discord server Soundboard, list server soundboard sounds, or delete one/all soundboard sounds.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['search', 'add', 'list', 'delete'] },
        query: { type: 'string', description: 'Sound search query (Arabic or English) or name/ID when deleting.' },
        name: { type: 'string', description: 'Display name in server Soundboard (2-32 chars).' },
        audioUrl: { type: 'string', description: 'Direct MP3/WAV/OGG/MP4 URL if provided.' },
        volume: { type: 'number', description: 'Volume from 0.1 to 1.0 (default 1.0).' },
        emoji: { type: 'string', description: 'Optional emoji tag/name for the soundboard button.' },
        deleteAll: { type: 'boolean', description: 'Set true with action "delete" to delete ALL soundboard sounds.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'clear_messages',
    description:
      'Bulk delete / purge messages in the current or specified text channel ("امسح الشات", "احذف كل الرسائل", "احذف 50 رسالة").',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Target channel (defaults to current channel).' },
        count: { type: 'number', description: 'Number of recent messages to delete (1-100).' },
        deleteAll: { type: 'boolean', description: 'Set true to wipe/clear all recent messages in the channel.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_button_panel',
    description:
      'Create an interactive Discord embed message with custom clickable buttons (up to 25). Connect features together: role toggle buttons (kind="role" with roleNameOrId), external URL link buttons (kind="link" with url), ticket launcher buttons (kind="ticket"), or custom reply buttons (kind="reply" with replyText).',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Target channel (defaults to current channel).' },
        title: { type: 'string' },
        description: { type: 'string' },
        colorHex: { type: 'string' },
        buttons: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              kind: { type: 'string', enum: ['role', 'link', 'ticket', 'reply'] },
              style: { type: 'string', enum: ['primary', 'secondary', 'success', 'danger', 'link'] },
              emoji: { type: 'string' },
              roleNameOrId: { type: 'string' },
              url: { type: 'string' },
              replyText: { type: 'string' },
            },
            required: ['label', 'kind'],
          },
        },
      },
      required: ['title', 'buttons'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_youtube_channels',
    description:
      'Register, list, or remove a YouTuber channel for this server so members can ask about the latest video and get timestamped summaries.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'list', 'remove'] },
        channelInput: { type: 'string', description: 'YouTube @handle, channel URL, or UC... channel ID.' },
        alias: { type: 'string', description: 'Optional friendly display name for the channel.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'summarize_youtube_video',
    description:
      'Summarize the latest video from a registered server YouTube channel (or a provided videoUrl) with clickable timestamped evidence links (?t=SECONDSs).',
    parameters: {
      type: 'object',
      properties: {
        channelHint: { type: 'string', description: 'Optional registered channel name/alias.' },
        videoUrl: { type: 'string', description: 'Optional direct YouTube video URL.' },
        question: { type: 'string', description: 'Optional specific question about what happens in the video.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'google_maps_search',
    description:
      'Search real-world places, directions, restaurants, ratings, addresses, and Google Maps links using Google Maps grounding.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        locationHint: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_weather',
    description: 'Fetch live real-time weather and 3-day forecast for any city from the web.',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string' },
      },
      required: ['city'],
    },
  },
  {
    type: 'function' as const,
    name: 'research_and_learn',
    description:
      'When Tiro does not know how to perform a new Discord task or workflow, research the web for step-by-step instructions and save the learned recipe permanently for this server.',
    parameters: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'What task or Discord feature to research and learn.' },
      },
      required: ['goal'],
    },
  },
  {
    type: 'function' as const,
    name: 'schedule_voice_rejoin',
    description:
      'Leave the current voice channel right now and register a zero-API automatic rejoin trigger (for example: rejoin when @here is posted in a specific room, or when the caller writes "." or a keyword in chat).',
    parameters: {
      type: 'object',
      properties: {
        voiceChannelNameOrId: {
          type: 'string',
          description: 'Optional voice channel to rejoin (defaults to the bot current voice channel or caller voice channel).',
        },
        watchChannelNameOrId: {
          type: 'string',
          description: 'Optional text channel to watch for the trigger (omit to watch any channel in the server).',
        },
        keyword: {
          type: 'string',
          description: 'Optional keyword/symbol trigger such as "." or "نقطة" or "ادخل".',
        },
        requireHereMention: {
          type: 'boolean',
          description: 'Set true if the bot should rejoin when @here or @everyone is posted.',
        },
        onlyFromCaller: {
          type: 'boolean',
          description: 'Set true if only the requesting user can trigger the rejoin (defaults to true for keyword triggers, false for @here).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'manage_2fa_code',
    description:
      'Strictly owner-only, encrypted personal 2FA (TOTP) vault. NEVER shares codes with anyone except their exact Discord owner, NEVER posts codes in public channels, and ALWAYS delivers generated 6-digit codes via Private DM only. Adding a new secret is allowed ONLY inside Private DM.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'get', 'list', 'remove'] },
        label: { type: 'string', description: 'Service name label (e.g., Google, Discord, Instagram).' },
        secretOrUri: { type: 'string', description: 'Base32 TOTP secret key or otpauth:// URI (only for action="add", DM only).' },
      },
      required: ['action'],
    },
  },
];

function pickDefaultTextChannelInGuild(
  guild: Guild,
  member?: GuildMember | null
): TextBasedChannel | null {
  const botMember = guild.members.me ?? null;
  const textChannels = Array.from(guild.channels.cache.values()).filter((c) => {
    if (c.type !== ChannelType.GuildText && c.type !== ChannelType.GuildAnnouncement) return false;
    if (member && !c.permissionsFor(member)?.has(PermissionFlagsBits.SendMessages)) return false;
    if (botMember && !c.permissionsFor(botMember)?.has(PermissionFlagsBits.SendMessages)) return false;
    return true;
  });
  const preferred =
    textChannels.find((c) =>
      /(?:^|[-_\s])(عام|عامة|chat|general|دردش|سوالف|شط|lobby|main)(?:[-_\s]|$)/i.test(c.name)
    ) ??
    textChannels.find((c) => !/(log|لوق|rules|قوانين|welcome|ترحيب|ticket|تكت)/i.test(c.name)) ??
    textChannels[0] ??
    null;
  return preferred && preferred.isTextBased() ? preferred : null;
}

async function executeDiscordTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: DiscordAgentContext,
  embeds: EmbedBuilder[],
  privateDmMessages: string[],
  privateDmEmbeds: EmbedBuilder[] = [],
  extras: DiscordToolExtras = { files: [], components: [], allowedMentionUserIds: [] }
): Promise<Record<string, unknown>> {
  const guild = ctx.guild;
  const member = ctx.callerMember;

  try {
    switch (toolName) {
      case 'create_role': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Roles) عشان أصنع لك رتبة.' };
        }
        const botMember = guild.members.me;
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Roles** لصناعة الرتب.' };
        }
        const roleName = String(args.roleName || '').trim().slice(0, 90);
        if (!roleName) return { ok: false, error: 'يرجى تحديد اسم الرتبة.' };
        const colorHex = typeof args.colorHex === 'string' && /^#?[0-9a-fA-F]{6}$/.test(args.colorHex)
          ? Number.parseInt(args.colorHex.replace('#', ''), 16)
          : 0x9333ea;
        const role = await guild.roles.create({
          name: roleName,
          color: colorHex,
          mentionable: args.mentionable !== false,
          hoist: Boolean(args.hoist),
          permissions: [],
          reason: `Requested by ${ctx.callerUsername}`,
        });
        getOrCreateMemory(ctx).lastCreatedRole = { id: role.id, name: role.name, guildId: guild.id };
        return { ok: true, roleId: role.id, roleName: role.name };
      }

      case 'delete_role': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Roles) عشان أحذف الرتب.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Roles** لحذف الرتب.' };
        }

        const rawRoleArg = String(args.roleNameOrId || '').trim();
        const wantsDeleteAll =
          args.deleteAll === true ||
          /^(all|الكل|كلها|جميع|جميعها|كل\s*الرتب|كل\s*رتب\s*السيرفر)$/i.test(rawRoleArg);

        if (wantsDeleteAll) {
          const allRoles = await guild.roles.fetch().catch(() => guild.roles.cache);
          const excludeSet = new Set<string>();
          if (Array.isArray(args.excludeRoleNamesOrIds)) {
            for (const ex of args.excludeRoleNamesOrIds) {
              const r = findRoleInGuild(guild, String(ex || ''));
              if (r) excludeSet.add(r.id);
            }
          }

          const deletable: typeof guild.roles.cache extends Map<string, infer R> ? R[] : never[] = [];
          const skipped: string[] = [];
          for (const r of allRoles.values()) {
            if (r.id === guild.roles.everyone.id || r.managed || excludeSet.has(r.id)) continue;
            if (!isMaster && guild.ownerId !== member.id && member.roles.highest.position <= r.position) {
              skipped.push(`${r.name} (أعلى من رتبتك)`);
              continue;
            }
            if (!r.editable) {
              skipped.push(`${r.name} (أعلى من رتبة البوت)`);
              continue;
            }
            deletable.push(r);
          }

          const deleted: string[] = [];
          for (let i = 0; i < deletable.length; i += 5) {
            const batch = deletable.slice(i, i + 5);
            await Promise.all(
              batch.map(async (r) => {
                try {
                  const name = r.name;
                  await r.delete(`Bulk deleted by ${ctx.callerUsername}`);
                  deleted.push(name);
                } catch {
                  skipped.push(r.name);
                }
              })
            );
          }
          return {
            ok: true,
            deleteAll: true,
            deletedCount: deleted.length,
            deletedRoles: deleted.slice(0, 30),
            skippedCount: skipped.length,
            skippedRoles: skipped.slice(0, 15),
          };
        }

        if (Array.isArray(args.roleNamesOrIds) && args.roleNamesOrIds.length > 0) {
          const deleted: string[] = [];
          const skipped: string[] = [];
          for (const item of args.roleNamesOrIds) {
            const r = findRoleInGuild(guild, String(item || ''));
            if (!r || r.managed || r.id === guild.roles.everyone.id || !r.editable) {
              if (r) skipped.push(r.name);
              continue;
            }
            if (!isMaster && guild.ownerId !== member.id && member.roles.highest.position <= r.position) {
              skipped.push(r.name);
              continue;
            }
            try {
              const name = r.name;
              await r.delete(`Deleted by request of ${ctx.callerUsername}`);
              deleted.push(name);
            } catch {
              skipped.push(r.name);
            }
          }
          return deleted.length > 0
            ? { ok: true, deletedCount: deleted.length, deletedRoles: deleted, skippedRoles: skipped }
            : { ok: false, error: 'تعذر حذف الرتب المحددة (تحقق من ترتيب الرتب أو أسمائها).' };
        }

        const role = findRoleInGuild(guild, rawRoleArg);
        if (!role) return { ok: false, error: 'لم يتم العثور على الرتبة المطلوبة.' };
        if (role.managed || role.id === guild.roles.everyone.id) {
          return { ok: false, error: 'لا يمكن حذف هذه الرتبة النظامية (@everyone أو رتبة بوت تلقائية).' };
        }
        if (!isMaster && guild.ownerId !== member.id && member.roles.highest.position <= role.position) {
          return { ok: false, error: `ما عندك صلاحيات كافية لحذف رتبة **${role.name}** لأنها أعلى من رتبتك أو تساويها.` };
        }
        if (!role.editable) {
          return { ok: false, error: 'رتبة البوت أقل من هذه الرتبة — ارفع رتبة البوت في إعدادات السيرفر.' };
        }
        const deletedName = role.name;
        await role.delete(`Deleted by request of ${ctx.callerUsername}`);
        return { ok: true, deletedRole: deletedName };
      }

      case 'assign_role':
      case 'remove_role': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Roles) عشان أعدّل رتب الأعضاء.' };
        }
        const targetId = await resolveMemberId(guild, String(args.targetUserId || ''), ctx.mentionedUserIds);
        if (!targetId) return { ok: false, error: 'يرجى منشن العضو أو كتابة اسمه أو ID الخاص به.' };
        const role = findRoleInGuild(guild, String(args.roleNameOrId || ''));
        if (!role) return { ok: false, error: 'لم أجد الرتبة المطلوبة.' };
        if (guild.ownerId !== member.id && member.roles.highest.position <= role.position) {
          return { ok: false, error: `ما عندك صلاحيات كافية لتوزيع رتبة **${role.name}** لأنها أعلى من رتبتك أو تساويها.` };
        }
        if (!role.editable) return { ok: false, error: 'رتبة البوت أقل من الرتبة المطلوبة.' };
        const targetMember = await guild.members.fetch(targetId);
        if (toolName === 'assign_role') {
          await targetMember.roles.add(role);
          return { ok: true, action: 'assigned', roleName: role.name, user: targetMember.user.tag };
        }
        await targetMember.roles.remove(role);
        return { ok: true, action: 'removed', roleName: role.name, user: targetMember.user.tag };
      }

      case 'create_channel': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Channels) عشان أصنع لك قناة أو روم.' };
        }
        const botMember = guild.members.me;
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Channels** لصناعة القنوات.' };
        }
        const rawName = String(args.name || '').trim().slice(0, 90);
        if (!rawName) return { ok: false, error: 'يرجى تحديد اسم القناة.' };
        const reqType = args.type === 'voice' ? ChannelType.GuildVoice : args.type === 'category' ? ChannelType.GuildCategory : ChannelType.GuildText;
        let parentId: string | undefined;
        let targetPosition: number | undefined;

        const aboveRef = typeof args.aboveChannel === 'string' && args.aboveChannel.trim() ? smartFindChannel(guild, args.aboveChannel.trim()) : null;
        const belowRef = typeof args.belowChannel === 'string' && args.belowChannel.trim() ? smartFindChannel(guild, args.belowChannel.trim()) : null;
        const anchorRef = aboveRef || belowRef;

        if (anchorRef && reqType !== ChannelType.GuildCategory) {
          if (anchorRef.type === ChannelType.GuildCategory) {
            parentId = anchorRef.id;
          } else {
            parentId = anchorRef.parentId || undefined;
            const anchorPos = 'position' in anchorRef ? anchorRef.position : 0;
            targetPosition = aboveRef ? Math.max(0, anchorPos) : anchorPos + 1;
          }
        } else if (anchorRef && reqType === ChannelType.GuildCategory) {
          const anchorPos = 'position' in anchorRef ? anchorRef.position : 0;
          targetPosition = aboveRef ? Math.max(0, anchorPos) : anchorPos + 1;
        }

        if (!parentId && typeof args.categoryName === 'string' && args.categoryName.trim() && reqType !== ChannelType.GuildCategory) {
          const parent = smartFindChannel(guild, String(args.categoryName).trim());
          if (parent && parent.type === ChannelType.GuildCategory) parentId = parent.id;
        }

        // Default to matching the server's existing style unless caller explicitly opts out (matchServerStyle === false)
        let finalName = rawName;
        let matchedStyle: string | null = null;
        if (args.matchServerStyle !== false && reqType !== ChannelType.GuildCategory && guild.channels.cache.size >= 3) {
          const blueprint = detectServerChannelStyle(guild, { parentId, channelType: reqType });
          finalName = formatChannelNameWithStyle(rawName, blueprint, {
            isVoice: reqType === ChannelType.GuildVoice,
          });
          matchedStyle = blueprint.fontStyle;
        }
        const ch = await guild.channels.create({
          name: finalName,
          type: reqType,
          parent: parentId,
          position: targetPosition,
          topic: typeof args.topic === 'string' ? args.topic.slice(0, 500) : undefined,
          reason: `Requested by ${ctx.callerUsername}`,
        });
        if (typeof targetPosition === 'number' && 'setPosition' in ch) {
          await ch.setPosition(targetPosition).catch(() => {});
        }
        const mem = getOrCreateMemory(ctx);
        if (reqType === ChannelType.GuildVoice) {
          mem.lastCreatedVoiceChannel = { id: ch.id, name: ch.name, guildId: guild.id };
        } else if (reqType === ChannelType.GuildText) {
          mem.lastCreatedTextChannel = { id: ch.id, name: ch.name, guildId: guild.id };
        }
        recordBotAction(
          guild.id,
          'create_channel',
          `أنشأت قناة <#${ch.id}> (${ch.name})${aboveRef ? ` فوق ${aboveRef.name}` : belowRef ? ` تحت ${belowRef.name}` : ''}`,
          { channelId: ch.id, type: args.type || 'text', matchedStyle }
        );
        return {
          ok: true,
          channelId: ch.id,
          name: ch.name,
          type: args.type || 'text',
          matchedStyle,
          positionedRelativeTo: anchorRef ? `${aboveRef ? 'above' : 'below'} ${anchorRef.name}` : null,
        };
      }

      case 'delete_channel': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Channels) عشان أحذف القنوات.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Channels** لحذف القنوات.' };
        }

        const rawChArg = String(args.channelNameOrId || '').trim();
        const wantsDeleteAll =
          args.deleteAll === true ||
          /^(all|الكل|كلها|جميع|جميعها|كل\s*الرومات|كل\s*القنوات|كل\s*رومات\s*السيرفر)$/i.test(rawChArg);

        if (wantsDeleteAll) {
          const allChannels = await guild.channels.fetch().catch(() => guild.channels.cache);
          const filterType = String(args.channelType || 'all');
          const excludeSet = new Set<string>();
          if (args.excludeCurrentChannel === true && ctx.channel?.id) {
            excludeSet.add(ctx.channel.id);
          }
          if (Array.isArray(args.excludeChannelNamesOrIds)) {
            for (const ex of args.excludeChannelNamesOrIds) {
              const found = findChannelInGuild(guild, String(ex || ''));
              if (found) excludeSet.add(found.id);
            }
          }

          const targets = Array.from(allChannels.values()).filter(
            (c): c is NonNullable<typeof c> => {
              if (!c || excludeSet.has(c.id)) return false;
              if (filterType === 'text') return c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement;
              if (filterType === 'voice') return c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice;
              if (filterType === 'category') return c.type === ChannelType.GuildCategory;
              return true;
            }
          );

          // Delete non-category channels before categories, and ctx.channel very LAST
          const nonCategoriesOther = targets.filter(
            (c) => c.type !== ChannelType.GuildCategory && c.id !== ctx.channel?.id
          );
          const categories = targets.filter((c) => c.type === ChannelType.GuildCategory);
          const currentCh = targets.find((c) => c.id === ctx.channel?.id) || null;

          const deleted: string[] = [];
          const skipped: string[] = [];

          for (const group of [nonCategoriesOther, categories]) {
            for (let i = 0; i < group.length; i += 4) {
              const batch = group.slice(i, i + 4);
              await Promise.all(
                batch.map(async (ch) => {
                  try {
                    const name = ch.name;
                    await ch.delete(`Bulk deleted by ${ctx.callerUsername}`);
                    deleted.push(name);
                  } catch {
                    skipped.push(ch.name);
                  }
                })
              );
            }
          }

          if (currentCh) {
            try {
              const name = currentCh.name;
              await currentCh.delete(`Bulk deleted by ${ctx.callerUsername}`);
              deleted.push(name);
              extras.currentChannelDeleted = true;
              privateDmMessages.push(
                `✅ تم حذف **${deleted.length}** قناة/كاتيقوري في سيرفر **${guild.name}**${
                  skipped.length > 0 ? ` (تجاوز ديسكورد ${skipped.length} قناة نظامية للمجتمع مثل القوانين)` : ''
                }.`
              );
            } catch {
              skipped.push(currentCh.name);
            }
          }

          return {
            ok: true,
            deleteAll: true,
            deletedCount: deleted.length,
            deletedChannels: deleted.slice(0, 30),
            skippedCount: skipped.length,
            skippedChannels: skipped.slice(0, 15),
            currentChannelDeleted: Boolean(extras.currentChannelDeleted),
          };
        }

        if (Array.isArray(args.channelNamesOrIds) && args.channelNamesOrIds.length > 0) {
          const deleted: string[] = [];
          const skipped: string[] = [];
          let currentChToDelete: ReturnType<typeof findChannelInGuild> = null;
          for (const item of args.channelNamesOrIds) {
            const ch = findChannelInGuild(guild, String(item || ''));
            if (!ch) continue;
            if (ch.id === ctx.channel?.id) {
              currentChToDelete = ch;
              continue;
            }
            try {
              const name = ch.name;
              await ch.delete(`Requested by ${ctx.callerUsername}`);
              deleted.push(name);
            } catch {
              skipped.push(ch.name);
            }
          }
          if (currentChToDelete) {
            try {
              const name = currentChToDelete.name;
              await currentChToDelete.delete(`Requested by ${ctx.callerUsername}`);
              deleted.push(name);
              extras.currentChannelDeleted = true;
              privateDmMessages.push(`✅ تم حذف ${deleted.length} قناة في سيرفر **${guild.name}**.`);
            } catch {
              skipped.push(currentChToDelete.name);
            }
          }
          return deleted.length > 0
            ? { ok: true, deletedCount: deleted.length, deletedChannels: deleted, skippedChannels: skipped }
            : { ok: false, error: 'لم أجد القنوات المحددة أو تعذر حذفها.' };
        }

        const resolvedDel = resolveToolTargetChannel(guild, rawChArg, ctx, {
          excludeCategory: false,
        });
        if (resolvedDel.error) return { ok: false, error: resolvedDel.error };
        const ch =
          resolvedDel.channel && 'guild' in resolvedDel.channel
            ? guild.channels.cache.get(resolvedDel.channel.id) ?? null
            : null;
        if (!ch) return { ok: false, error: 'لم أجد القناة المطلوبة.' };
        const chName = ch.name;
        const deletingCurrent = ch.id === ctx.channel?.id;
        await ch.delete(`Requested by ${ctx.callerUsername}`);
        if (deletingCurrent) {
          extras.currentChannelDeleted = true;
          privateDmMessages.push(`✅ تم حذف قناة **#${chName}** في سيرفر **${guild.name}**.`);
        }
        return { ok: true, deletedChannel: chName, currentChannelDeleted: deletingCurrent };
      }

      case 'rename_channel': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          !isCallerBotMaster(ctx.callerId) &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Channels لإعادة تسمية القنوات.' };
        }
        const resolvedRen = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          excludeCategory: false,
        });
        if (resolvedRen.error) return { ok: false, error: resolvedRen.error };
        const targetCh =
          resolvedRen.channel && 'guild' in resolvedRen.channel
            ? guild.channels.cache.get(resolvedRen.channel.id) ?? null
            : null;
        if (!targetCh) return { ok: false, error: 'لم أجد القناة المطلوبة.' };
        const baseName = String(args.newName || '').trim() || targetCh.name;
        let finalName = baseName.slice(0, 90);
        if (args.matchServerStyle === true) {
          const blueprint = detectServerChannelStyle(guild, {
            parentId: targetCh.parentId ?? undefined,
            channelType: targetCh.type,
            excludeChannelId: targetCh.id,
          });
          finalName = formatChannelNameWithStyle(baseName, blueprint, {
            isVoice: targetCh.type === ChannelType.GuildVoice,
          });
        }
        try {
          await targetCh.setName(finalName, `Renamed by ${ctx.callerUsername}`);
          return { ok: true, channelId: targetCh.id, newName: targetCh.name };
        } catch (renameErr) {
          const rMsg = renameErr instanceof Error ? renameErr.message : String(renameErr);
          if (/rate limit|429|retry/i.test(rMsg)) {
            return {
              ok: false,
              error: `وصلت قناة **${targetCh.name}** للحد الأقصى لتغيير الاسم مؤقتاً من ديسكورد (مرتين كل 10 دقائق).`,
            };
          }
          return {
            ok: false,
            error: `تعذر تغيير اسم **${targetCh.name}** — تأكد أن رتبة البوت تملك صلاحية Manage Channels فوق هذه القناة.`,
          };
        }
      }

      case 'set_channel_lock': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          !isCallerBotMaster(ctx.callerId) &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Channels لقفل أو فتح القنوات.' };
        }
        const resolvedLock = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          preferText: true,
        });
        if (resolvedLock.error) return { ok: false, error: resolvedLock.error };
        const targetCh =
          resolvedLock.channel && 'guild' in resolvedLock.channel
            ? guild.channels.cache.get(resolvedLock.channel.id) ?? null
            : null;
        if (!targetCh || !('permissionOverwrites' in targetCh)) {
          return { ok: false, error: 'لم أجد قناة نصية صالحة.' };
        }
        await targetCh.permissionOverwrites.edit(guild.roles.everyone, {
          SendMessages: args.locked ? false : null,
        });
        return { ok: true, locked: Boolean(args.locked), channelName: targetCh.name };
      }

      case 'join_voice_channel': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        let vc = args.voiceChannelNameOrId
          ? findChannelInGuild(guild, String(args.voiceChannelNameOrId))
          : member.voice.channel;
        if (!vc) {
          vc = guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice) ?? null;
        }
        if (!vc || (vc.type !== ChannelType.GuildVoice && vc.type !== ChannelType.GuildStageVoice)) {
          return { ok: false, error: 'يرجى الدخول إلى روم صوتي أولاً أو تحديد اسم الروم الصوتي.' };
        }
        const joined = await joinGuildVoiceChannel(guild, vc, Boolean(args.selfMute));
        if (!joined.ok) {
          return { ok: false, error: `تعذر دخول الروم الصوتي: ${joined.error || 'خطأ غير معروف'}` };
        }
        return { ok: true, voiceChannelId: joined.channelId, voiceChannelName: joined.channelName, selfMute: Boolean(args.selfMute) };
      }

      case 'leave_voice_channel': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        leaveGuildVoiceChannel(guild.id);
        return { ok: true, leftVoice: true };
      }

      case 'play_audio': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const queries = Array.isArray(args.queries)
          ? args.queries.map((v) => String(v || '').trim()).filter(Boolean)
          : undefined;
        let q = String(args.query || (queries?.[0] ?? '')).trim();

        // 1. Direct audio/video URL from explicit args
        let directUrl = isSafeHttpUrl(args.audioUrl) ? String(args.audioUrl).trim() : undefined;
        const isMediaFile = (ct?: string | null, u?: string) =>
          Boolean(
            (ct && (ct.startsWith('audio/') || ct.startsWith('video/'))) ||
              (u && /\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)(\?|$)/i.test(u))
          );

        // 2. Direct attachment from caller's current message
        if (!directUrl && ctx.attachments && ctx.attachments.length > 0) {
          const matched = ctx.attachments.find((a) => isMediaFile(a.contentType, a.url));
          if (matched) directUrl = matched.url;
        }

        // 3. Direct attachment or YouTube link from referenced message (when replying)
        if (
          !directUrl &&
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
          if (refMsg && refMsg.attachments.size > 0) {
            const matched = Array.from(refMsg.attachments.values()).find((a) =>
              isMediaFile(a.contentType, a.url)
            );
            if (matched) directUrl = matched.url;
          }
          if (!directUrl && refMsg?.content) {
            const ytMatch = refMsg.content.match(
              /https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]+/i
            );
            if (ytMatch) directUrl = ytMatch[0];
          }
        }

        // 4. YouTube link in caller's text
        if (!directUrl) {
          const ytMatch = (ctx.originalQuery || q).match(
            /https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]+/i
          );
          if (ytMatch) directUrl = ytMatch[0];
        }

        if (directUrl) {
          q = directUrl;
        }

        if (!q && (!queries || queries.length === 0)) {
          return { ok: false, error: 'اكتب اسم السورة أو القارئ أو رابط المقطع الذي تريد تشغيله.' };
        }
        const kind = typeof args.kind === 'string' ? args.kind : 'auto';
        const count = typeof args.count === 'number' && Number.isFinite(args.count) ? Math.floor(args.count) : undefined;
        const reciter = typeof args.reciter === 'string' ? args.reciter.trim() : undefined;
        const enqueue = Boolean(args.enqueue);
        const played = await playAudioInGuild(guild, q || 'قرآن', kind === 'auto' ? undefined : kind, {
          queries,
          count,
          reciter,
          enqueue,
        });
        return played;
      }

      case 'control_audio': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'stop');
        if (action === 'pause') {
          const ok = pauseAudioInGuild(guild.id);
          return ok ? { ok: true, action: 'paused' } : { ok: false, error: 'لا يوجد صوت شغال حالياً لإيقافه مؤقتاً.' };
        }
        if (action === 'resume') {
          const ok = resumeAudioInGuild(guild.id);
          return ok ? { ok: true, action: 'resumed' } : { ok: false, error: 'لا يوجد صوت متوقف لاستكماله.' };
        }
        if (action === 'skip') {
          const res = skipAudioInGuild(guild.id);
          return res.ok ? { ok: true, action: 'skipped', skipped: res.skipped, next: res.next } : { ok: false, error: 'لا يوجد صوت شغال حالياً لتخطيه.' };
        }
        if (action === 'queue') {
          const qInfo = getVoiceQueueInfo(guild.id);
          return { ok: true, action: 'queue', nowPlaying: qInfo.nowPlaying, upcoming: qInfo.queue };
        }
        const ok = stopAudioInGuild(guild.id);
        return ok ? { ok: true, action: 'stopped' } : { ok: false, error: 'لا يوجد صوت شغال حالياً لإيقافه.' };
      }

      case 'read_channel_messages': {
        const channelQuery = String(args.channelNameOrId || '').trim();
        const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';
        const limit = Math.min(Math.max(1, Number(args.limit) || 10), 30);

        let targetGuild = guild;
        let targetMember = member;
        if (!targetGuild || serverQuery) {
          const allGuilds = Array.from(ctx.client.guilds.cache.values());
          if (serverQuery) {
            const sid = extractSnowflake(serverQuery);
            targetGuild =
              (sid ? ctx.client.guilds.cache.get(sid) : null) ??
              allGuilds.find((g) => g.name.toLowerCase() === serverQuery.toLowerCase()) ??
              allGuilds.find((g) => g.name.toLowerCase().includes(serverQuery.toLowerCase())) ??
              null;
          } else if (channelQuery) {
            for (const g of allGuilds) {
              const gm = await g.members.fetch(ctx.callerId).catch(() => null);
              if (!gm) continue;
              if (findChannelInGuild(g, channelQuery)) {
                targetGuild = g;
                targetMember = gm;
                break;
              }
            }
          } else if (allGuilds.length === 1) {
            targetGuild = allGuilds[0];
          }
          if (!targetGuild) {
            return { ok: false, error: 'حدد اسم السيرفر والقناة اللي تبغاني أجيب منها الكلام.' };
          }
          if (!targetMember) {
            targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
          }
          if (!targetMember) {
            return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
          }
        }
        if (!targetMember) {
          targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
        }
        if (!targetMember) {
          return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
        }

        const ch = findChannelInGuild(targetGuild, channelQuery);
        if (!ch || !('messages' in ch)) {
          return { ok: false, error: `لم أجد القناة النصية «${channelQuery}» في سيرفر **${targetGuild.name}**.` };
        }
        if ('permissionsFor' in ch && typeof ch.permissionsFor === 'function') {
          const perms = ch.permissionsFor(targetMember);
          if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms?.has(PermissionFlagsBits.ReadMessageHistory)) {
            return { ok: false, error: `ما عندك صلاحية قراءة الرسائل في قناة **#${ch.name}**.` };
          }
        }

        try {
          const msgs = await ch.messages.fetch({ limit });
          const rawMessages = Array.from(msgs.values()).reverse();
          const formatted = rawMessages
            .map((m) => ({
              author: m.member?.displayName || m.author.username,
              isBot: m.author.bot,
              content:
                m.content.slice(0, 400) ||
                (m.embeds[0]?.title
                  ? `[Embed: ${m.embeds[0].title}]`
                  : m.attachments.size > 0
                    ? '[مرفق]'
                    : ''),
              createdAt: m.createdAt.toISOString(),
              jumpUrl: `https://discord.com/channels/${targetGuild.id}/${ch.id}/${m.id}`,
            }))
            .filter((m) => Boolean(m.content));

          const sendToDm = Boolean(args.sendToDm);
          if (sendToDm) {
            if (formatted.length === 0) {
              return { ok: true, sentToDm: true, count: 0, note: `قناة **#${ch.name}** لا تحتوي على رسائل حالياً.` };
            }
            const lines = formatted.map(
              (m, i) => `${i + 1}. **${m.author}**: ${m.content.slice(0, 140)} — [رابط الرسالة](${m.jumpUrl})`
            );
            const dmBody = `📨 **رسائل قناة #${ch.name} (${targetGuild.name}):**\n\n${lines.join('\n')}`.slice(
              0,
              1950
            );
            privateDmMessages.push(dmBody);
          }

          getOrCreateMemory(ctx).lastReferencedServer = { id: targetGuild.id, name: targetGuild.name };
          return {
            ok: true,
            serverName: targetGuild.name,
            channelName: `#${ch.name}`,
            count: formatted.length,
            forwardedToDm: sendToDm,
            messages: formatted,
          };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'تعذر قراءة رسائل القناة.' };
        }
      }

      case 'manage_monitors': {
        const action = String(args.action || 'list');
        if (action === 'list') {
          const items = listMonitors(ctx.callerId);
          return {
            ok: true,
            count: items.length,
            monitors: items.map((m) => ({
              id: m.id,
              platform: m.platform,
              displayName: m.display_name,
              url: m.source_url,
              targetType: m.target_type,
              targetChannelId: m.target_channel_id || null,
              status: m.status,
              lastCheckedAt: m.last_checked_at || null,
            })),
          };
        }
        if (action === 'add') {
          const url = String(args.url || '').trim();
          if (!url) return { ok: false, error: 'أرسل رابط قناة اليوتيوب أو تويتش أو الموقع الذي تريد مراقبته.' };
          const targetType = args.targetType === 'dm' ? 'dm' : 'channel';
          let targetGuild = guild;
          let targetChannelId = '';
          if (targetType === 'channel') {
            const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';
            const channelQuery = typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';
            if (serverQuery) {
              const allGuilds = Array.from(ctx.client.guilds.cache.values());
              const sid = extractSnowflake(serverQuery);
              targetGuild =
                (sid ? ctx.client.guilds.cache.get(sid) : null) ??
                allGuilds.find((g) => g.name.toLowerCase().includes(serverQuery.toLowerCase())) ??
                targetGuild;
            }
            if (targetGuild) {
              const resolvedMon = resolveToolTargetChannel(targetGuild, channelQuery, ctx, {
                requireText: true,
                currentChannelFallback:
                  !ctx.isDm && ctx.channel && targetGuild.channels.cache.has(ctx.channel.id)
                    ? ctx.channel
                    : null,
              });
              if (resolvedMon.error) {
                return { ok: false, error: resolvedMon.error };
              }
              if (resolvedMon.channel && 'send' in resolvedMon.channel) {
                targetChannelId = resolvedMon.channel.id;
              } else {
                return { ok: false, error: 'حدد اسم القناة التي تريد استلام الإشعارات فيها، أو اختر إرسال الإشعارات للخاص (DM).' };
              }
            } else {
              return { ok: false, error: 'حدد اسم القناة التي تريد استلام الإشعارات فيها، أو اختر إرسال الإشعارات للخاص (DM).' };
            }
          }
          const created = await addMonitor({
            ownerUserId: ctx.callerId,
            sourceUrl: url,
            targetType,
            targetGuildId: targetGuild?.id || '',
            targetChannelId,
            targetUserId: targetType === 'dm' ? ctx.callerId : '',
            customLabel: typeof args.customLabel === 'string' ? args.customLabel : undefined,
          });
          if (!created.ok || !created.monitor) {
            return { ok: false, error: created.error || 'تعذر إضافة المراقبة.' };
          }
          return {
            ok: true,
            monitorId: created.monitor.id,
            platform: created.monitor.platform,
            displayName: created.monitor.display_name,
            targetType: created.monitor.target_type,
            targetChannelId: created.monitor.target_channel_id || null,
            baselineNote: created.baselineNote,
          };
        }
        const monitorId = Number(args.monitorId);
        if (!Number.isInteger(monitorId) || monitorId <= 0) {
          return { ok: false, error: 'حدد رقم المراقبة (monitorId) لتنفيذ هذا الإجراء.' };
        }
        if (action === 'pause' || action === 'resume') {
          const updated = setMonitorStatus(monitorId, ctx.callerId, action === 'pause' ? 'paused' : 'active');
          return updated
            ? { ok: true, id: updated.id, status: updated.status, displayName: updated.display_name }
            : { ok: false, error: 'لم أجد مراقبة بهذا الرقم تابعة لحسابك.' };
        }
        if (action === 'remove') {
          const removed = deleteMonitor(monitorId, ctx.callerId);
          return removed
            ? { ok: true, removedId: monitorId }
            : { ok: false, error: 'لم أجد مراقبة بهذا الرقم تابعة لحسابك.' };
        }
        if (action === 'check_now') {
          const items = listMonitors(ctx.callerId);
          const mon = items.find((m) => m.id === monitorId);
          if (!mon) return { ok: false, error: 'لم أجد مراقبة بهذا الرقم تابعة لحسابك.' };
          return await checkSingleMonitor(ctx.client, mon, true);
        }
        return { ok: false, error: 'إجراء مراقبة غير معروف.' };
      }

      case 'web_search': {
        const q = String(args.query || '').trim();
        const type = String(args.type || 'general');
        const limit = Math.min(Math.max(1, Number(args.limit) || 3), 5);
        if (!q) return { ok: false, error: 'اكتب الشيء الذي تريد البحث عنه في الويب.' };

        if (type === 'image') {
          if (args.source === 'web') {
            const webImgs = await searchGeneralWebImages(q, { limit });
            if (webImgs.length === 0) {
              return { ok: false, error: `لم أجد على الويب صوراً مطابقة لـ «${q}».` };
            }
            const first = webImgs[0];
            const extraLinks = webImgs
              .slice(1, 4)
              .map((w, idx) => `${idx + 2}. [${w.title.slice(0, 50)}](${w.imageUrl})`)
              .join('\n');
            const eb = new EmbedBuilder()
              .setColor(0x3b82f6)
              .setTitle(first.title.slice(0, 250))
              .setImage(first.imageUrl)
              .setFooter({ text: '🌐 نتائج البحث عن الصور من الويب' });
            if (first.pageUrl) eb.setURL(first.pageUrl);
            if (extraLinks) eb.setDescription(`**نتائج إضافية:**\n${extraLinks}`);
            embeds.push(eb);
            return { ok: true, source: 'Web', type: 'image', count: webImgs.length, images: webImgs };
          }

          const imgs = await searchWebImages(q, limit);
          if (imgs.length === 0) {
            // Automatic fallback to general web image search if Pinterest returned zero matches
            const fallbackImgs = await searchGeneralWebImages(q, { limit });
            if (fallbackImgs.length === 0) {
              return {
                ok: false,
                error: `لم أجد صوراً مطابقة لـ «${q}» في بنترست أو الويب.`,
              };
            }
            const firstFb = fallbackImgs[0];
            const ebFb = new EmbedBuilder()
              .setColor(0x3b82f6)
              .setTitle(firstFb.title.slice(0, 250))
              .setImage(firstFb.imageUrl)
              .setFooter({ text: '🌐 نتائج البحث من الويب' });
            if (firstFb.pageUrl) ebFb.setURL(firstFb.pageUrl);
            embeds.push(ebFb);
            return { ok: true, source: 'Web', type: 'image', count: fallbackImgs.length, images: fallbackImgs };
          }

          const first = imgs[0];
          const extraLinks = imgs
            .slice(1, 4)
            .map((im, idx) => `${idx + 2}. [${im.title.slice(0, 50)}](${im.imageUrl})`)
            .join('\n');
          const eb = new EmbedBuilder()
            .setColor(0xe60023)
            .setTitle(first.title.slice(0, 250))
            .setImage(first.imageUrl)
            .setFooter({
              text: first.verified
                ? '📌 Pinterest • تم التحقق بصرياً من تطابق الصورة'
                : '📌 Pinterest',
            });
          if (first.pageUrl) eb.setURL(first.pageUrl);
          if (extraLinks) eb.setDescription(`**صور أخرى مطابقة:**\n${extraLinks}`);
          embeds.push(eb);
          return { ok: true, source: 'Pinterest', type: 'image', count: imgs.length, images: imgs };
        }

        if (type === 'video') {
          const videos = await searchYouTubeVideos(q, limit);
          if (videos.length === 0) {
            return { ok: false, error: `لم أجد فيديوهات مناسبة لـ «${q}».` };
          }
          if (videos[0]?.thumbnail) {
            embeds.push(
              new EmbedBuilder()
                .setColor(0xff4fa3)
                .setTitle(videos[0].title.slice(0, 250))
                .setURL(videos[0].url)
                .setThumbnail(videos[0].thumbnail)
                .setDescription(
                  `${videos[0].author ? `القناة: **${videos[0].author}**` : ''}${videos[0].duration ? ` • المدة: \`${videos[0].duration}\`` : ''}`
                )
            );
          }
          return { ok: true, type: 'video', videos };
        }

        if (type === 'channel') {
          const channels = await searchYouTubeChannels(q, limit);
          if (channels.length === 0) {
            return { ok: false, error: `لم أجد قنوات مطابقة لـ «${q}».` };
          }
          return { ok: true, type: 'channel', channels };
        }

        const mode =
          type === 'spotify' ? 'spotify' : type === 'website' ? 'website' : type === 'news' ? 'news' : 'general';
        const res = await runGoogleGroundedSearch(q, mode);
        return { ok: res.ok, type: mode, answer: res.answer, links: res.links };
      }

      case 'schedule_task': {
        const taskType =
          args.taskType === 'message' || args.taskType === 'embed' || args.taskType === 'audio'
            ? args.taskType
            : 'reminder';

        let dueMs: number | null = null;
        if (typeof args.runAtIso === 'string' && args.runAtIso.trim()) {
          const parsed = Date.parse(args.runAtIso.trim());
          if (!Number.isNaN(parsed)) dueMs = parsed;
        }
        if (dueMs === null) {
          const addSec =
            (Number(args.delaySeconds) || 0) +
            (Number(args.delayMinutes) || 0) * 60 +
            (Number(args.delayHours) || 0) * 3600;
          if (addSec <= 0) {
            return { ok: false, error: 'حدد متى تريد تنفيذ التذكير أو المهمة (مثلاً بعد 10 دقائق أو الساعة 9 بتوقيت الجزائر).' };
          }
          dueMs = Date.now() + addSec * 1000;
        }
        if (dueMs < Date.now() - 1000) {
          return { ok: false, error: 'الوقت المحدد في الماضي — اختر وقتاً قادماً.' };
        }

        let targetChannelId = ctx.channel?.id || ctx.callerId;
        if (guild) {
          const resolvedSched = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
          });
          if (resolvedSched.error) return { ok: false, error: resolvedSched.error };
          if (resolvedSched.channel) targetChannelId = resolvedSched.channel.id;
        }

        let voiceChannelId: string | undefined;
        let voiceChannelName: string | undefined;
        if (taskType === 'audio') {
          if (!guild) {
            return { ok: false, error: 'جدولة تشغيل الصوت متاحة داخل السيرفر فقط.' };
          }
          const vc = args.voiceChannelNameOrId
            ? findChannelInGuild(guild, String(args.voiceChannelNameOrId))
            : member?.voice.channel ??
              guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice) ??
              null;
          if (!vc || (vc.type !== ChannelType.GuildVoice && vc.type !== ChannelType.GuildStageVoice)) {
            return { ok: false, error: 'لم أجد الروم الصوتي المحدد للجدولة.' };
          }
          voiceChannelId = vc.id;
          voiceChannelName = vc.name;
        }

        const audioQueries = Array.isArray(args.audioQueries)
          ? args.audioQueries.map((v) => String(v || '').trim()).filter(Boolean)
          : undefined;

        const row = createScheduledTask({
          guildId: guild?.id ?? null,
          channelId: targetChannelId,
          userId: ctx.callerId,
          taskType,
          dueAtIso: new Date(dueMs).toISOString(),
          timezoneLabel: typeof args.timezoneLabel === 'string' ? args.timezoneLabel.trim() : 'UTC',
          payload: {
            text: typeof args.text === 'string' ? args.text.trim() : undefined,
            title: typeof args.title === 'string' ? args.title.trim() : undefined,
            delivery: args.delivery === 'dm' || ctx.isDm ? 'dm' : 'channel',
            voiceChannelId,
            voiceChannelName,
            audioQuery: typeof args.audioQuery === 'string' ? args.audioQuery.trim() : undefined,
            audioQueries,
            audioCount: typeof args.audioCount === 'number' ? Math.floor(args.audioCount) : undefined,
            reciter: typeof args.reciter === 'string' ? args.reciter.trim() : undefined,
          },
        });

        return {
          ok: true,
          taskId: row.id,
          taskType: row.task_type,
          dueAtIso: row.due_at,
          unixTimestamp: Math.floor(dueMs / 1000),
          discordRelativeTime: `<t:${Math.floor(dueMs / 1000)}:R>`,
          discordFullTime: `<t:${Math.floor(dueMs / 1000)}:F>`,
          voiceChannelName,
        };
      }

      case 'list_scheduled_tasks': {
        const tasks = listPendingScheduledTasks(ctx.callerId, guild?.id ?? null);
        return {
          ok: true,
          count: tasks.length,
          tasks: tasks.map((t) => ({
            id: t.id,
            taskType: t.task_type,
            dueAtIso: t.due_at,
            discordRelativeTime: `<t:${Math.floor(Date.parse(t.due_at) / 1000)}:R>`,
            payload: (() => {
              try {
                return JSON.parse(t.payload_json);
              } catch {
                return {};
              }
            })(),
          })),
        };
      }

      case 'cancel_scheduled_task': {
        const taskId = Number(args.taskId);
        if (!Number.isFinite(taskId)) return { ok: false, error: 'حدد رقم المهمة لإلغائها.' };
        const cancelled = cancelScheduledTaskById(taskId, ctx.callerId);
        return cancelled
          ? { ok: true, cancelledTaskId: taskId }
          : { ok: false, error: `لم أجد مهمة مجدولة معلقة برقم #${taskId}.` };
      }

      case 'inspect_user_profile': {
        const targetId =
          (await resolveMemberId(guild, String(args.targetUserId || ''), ctx.mentionedUserIds)) ??
          ctx.callerId;
        const profRes = await fetchFullUserProfile(ctx.client, guild, targetId);
        if (!profRes.ok || !profRes.profile) {
          return { ok: false, error: profRes.error || 'تعذر قراءة البروفايل.' };
        }
        const p = profRes.profile;
        const scopeId = guild?.id || `dm:${ctx.callerId}`;
        const savedFacts = recallPersonFacts(scopeId, undefined, targetId);

        const visualTarget =
          args.visualTarget === 'banner' || args.visualTarget === 'avatar' ? args.visualTarget : 'none';
        let visualCommentary: string | null = null;
        if (visualTarget !== 'none') {
          const targetLabel = p.nickname || p.globalName || p.username;
          visualCommentary = await analyzeUserVisualWithGemini({
            imageUrl: visualTarget === 'banner' ? p.bannerUrl : p.avatarUrl,
            kind: visualTarget,
            targetName: targetLabel,
            accentColor: p.accentColorHex,
            roastMode: Boolean(args.roastMode),
            userRequest: typeof args.userRequest === 'string' ? args.userRequest : undefined,
          });
        }

        const embed = new EmbedBuilder()
          .setColor(p.accentColorHex ? parseEmbedColor(p.accentColorHex) : 0x8b5cf6)
          .setTitle(p.nickname || p.globalName || p.username)
          .setThumbnail(p.avatarUrl)
          .addFields(
            { name: 'المعرف', value: `@${p.username} (\`${p.id}\`)`, inline: true },
            { name: 'تاريخ إنشاء الحساب', value: p.accountCreatedAt, inline: true },
            ...(p.joinedServerAt ? [{ name: 'انضم للسيرفر', value: p.joinedServerAt, inline: true }] : []),
            ...(p.roles.length > 0 ? [{ name: `الرتب (${p.roles.length})`, value: p.roles.slice(0, 10).join('، '), inline: false }] : []),
            ...(p.bio ? [{ name: 'البايو', value: p.bio.slice(0, 1000), inline: false }] : []),
            ...(savedFacts.length > 0
              ? [{ name: 'معلومات محفوظة عندي عنه', value: savedFacts.map((f) => `• ${f.fact_key}: ${f.fact_value}`).join('\n').slice(0, 1000), inline: false }]
              : [])
          );
        if (p.bannerUrl) embed.setImage(p.bannerUrl);
        embeds.push(embed);

        return {
          ok: true,
          profile: p,
          savedFacts: savedFacts.map((f) => ({ id: f.id, key: f.fact_key, value: f.fact_value })),
          visualTarget,
          visualCommentary,
        };
      }

      case 'save_person_memory': {
        const scopeId = guild?.id || `dm:${ctx.callerId}`;
        const targetId =
          extractSnowflake(String(args.targetUserId || '')) ?? ctx.mentionedUserIds[0] ?? null;
        const personName = String(args.personName || '').trim();
        const factValue = String(args.factValue || '').trim();
        if (!personName || !factValue) {
          return { ok: false, error: 'اذكر اسم الشخص والمعلومة التي تريد أن أحفظها.' };
        }
        const row = savePersonFact({
          scopeId,
          targetUserId: targetId,
          personName,
          factKey: typeof args.factKey === 'string' ? args.factKey : 'note',
          factValue,
          savedBy: ctx.callerId,
        });
        return {
          ok: true,
          memoryId: row.id,
          personName: row.person_name,
          factKey: row.fact_key,
          factValue: row.fact_value,
        };
      }

      case 'recall_person_memory': {
        const scopeId = guild?.id || `dm:${ctx.callerId}`;
        const targetId = extractSnowflake(String(args.targetUserId || '')) ?? null;
        const rows = recallPersonFacts(
          scopeId,
          typeof args.query === 'string' ? args.query : undefined,
          targetId
        );
        return {
          ok: true,
          count: rows.length,
          memories: rows.map((r) => ({
            id: r.id,
            personName: r.person_name,
            targetUserId: r.target_user_id,
            factKey: r.fact_key,
            factValue: r.fact_value,
          })),
        };
      }

      case 'delete_person_memory': {
        const scopeId = guild?.id || `dm:${ctx.callerId}`;
        const memoryId = Number(args.memoryId);
        if (!Number.isFinite(memoryId)) return { ok: false, error: 'حدد رقم المعلومة لحذفها.' };
        const ok = deletePersonFactById(memoryId, scopeId);
        return ok
          ? { ok: true, deletedMemoryId: memoryId }
          : { ok: false, error: `لم أجد معلومة برقم #${memoryId}.` };
      }

      case 'update_user_persona': {
        const targetId =
          extractSnowflake(String(args.targetUserId || '')) ??
          ctx.mentionedUserIds[0] ??
          ctx.callerId;
        if (targetId !== ctx.callerId && guild && member && !member.permissions.has(PermissionFlagsBits.ManageGuild) && !member.permissions.has(PermissionFlagsBits.Administrator) && guild.ownerId !== member.id) {
          // Allow saving notes about others inside shared people memory if non-admin
          if (typeof args.preferredName === 'string' || typeof args.addFact === 'string') {
            savePersonFact({
              scopeId: guild.id,
              targetUserId: targetId,
              personName: typeof args.preferredName === 'string' ? args.preferredName : `user_${targetId}`,
              factKey: 'note',
              factValue: String(args.addFact || args.styleNotes || args.preferredName || '').trim(),
              savedBy: ctx.callerId,
            });
          }
          return { ok: true, savedAsSharedNote: true, targetUserId: targetId };
        }
        const updated = updateUserPersona(targetId, {
          preferredName: typeof args.preferredName === 'string' ? args.preferredName : undefined,
          styleNotes: typeof args.styleNotes === 'string' ? args.styleNotes : undefined,
          personalityTraits: typeof args.personalityTraits === 'string' ? args.personalityTraits : undefined,
          addFact: typeof args.addFact === 'string' ? args.addFact : undefined,
        });
        return { ok: true, persona: updated };
      }

      case 'get_user_persona': {
        const targetId =
          extractSnowflake(String(args.targetUserId || '')) ??
          ctx.mentionedUserIds[0] ??
          ctx.callerId;
        const targetUser = await ctx.client.users.fetch(targetId).catch(() => null);
        const persona = getOrCreateUserPersona(targetId, targetUser?.username, targetUser?.globalName);
        return { ok: true, persona };
      }

      case 'search_long_term_memory': {
        const kw = String(args.keyword || '').trim();
        if (!kw) return { ok: false, error: 'اكتب الكلمة التي تريد أن أبحث عنها في ذاكرتي.' };
        const hits = searchGlobalLongTermLog(ctx.callerId, kw, 14);
        const persona = getOrCreateUserPersona(ctx.callerId);
        const matchingFacts = persona.longTermFacts.filter((f) => f.toLowerCase().includes(kw.toLowerCase()));
        return { ok: true, keyword: kw, matchingFacts, conversationHits: hits };
      }

      case 'save_user_routine': {
        const scopeId = ctx.guild?.id || `dm:${ctx.callerId}`;
        const name = String(args.routineName || '').trim();
        const instructions = String(args.instructions || '').trim();
        if (!name || !instructions) {
          return { ok: false, error: 'حدد اسم الروتين والخطوات التي تريد أن أحفظها.' };
        }
        const saved = saveUserRoutine(ctx.callerId, scopeId, name, instructions);
        return { ok: true, routineId: saved.id, routineName: saved.routine_name, instructions: saved.instructions };
      }

      case 'run_user_routine': {
        const scopeId = ctx.guild?.id || `dm:${ctx.callerId}`;
        const allRoutines = listUserRoutinesGlobal(ctx.callerId);
        const q = String(args.routineName || '').trim().toLowerCase();
        const routine =
          findUserRoutine(ctx.callerId, scopeId, q) ??
          allRoutines.find((r) => r.routine_name.toLowerCase().includes(q)) ??
          null;
        if (!routine) {
          return { ok: false, error: `لم أجد روتين محفوظ باسم «${args.routineName}».` };
        }
        return {
          ok: true,
          routineName: routine.routine_name,
          instructionsToExecuteNow: routine.instructions,
          note: 'Execute ALL steps described in instructionsToExecuteNow RIGHT NOW using the appropriate tools in exact order!',
        };
      }

      case 'list_user_routines': {
        const routines = listUserRoutinesGlobal(ctx.callerId);
        return {
          ok: true,
          count: routines.length,
          routines: routines.map((r) => ({ id: r.id, name: r.routine_name, instructions: r.instructions })),
        };
      }

      case 'delete_user_routine': {
        const scopeId = ctx.guild?.id || `dm:${ctx.callerId}`;
        const deleted = deleteUserRoutine(ctx.callerId, scopeId, String(args.nameOrId || ''));
        return deleted
          ? { ok: true, deleted: args.nameOrId }
          : { ok: false, error: `لم أجد روتين باسم «${args.nameOrId}».` };
      }

      case 'assign_role_to_all': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (!member.permissions.has(PermissionFlagsBits.ManageRoles) && !member.permissions.has(PermissionFlagsBits.Administrator)) {
          return { ok: false, error: 'تحتاج صلاحية **إدارة الرتب (Manage Roles)** لإعطاء رتبة للجميع.' };
        }
        const botMember = guild.members.me;
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت يحتاج صلاحية **Manage Roles** لتنفيذ هذا الطلب.' };
        }
        const roleQuery = String(args.roleNameOrId || '').trim();
        const role = findRoleInGuild(guild, roleQuery);
        if (!role) return { ok: false, error: `لم أجد رتبة باسم «${roleQuery}».` };
        if (role.managed || role.id === guild.id) {
          return { ok: false, error: 'لا يمكن توزيع رتبة @everyone أو رتبة مُدارة تلقائياً.' };
        }
        if (botMember.roles.highest.position <= role.position) {
          return { ok: false, error: `رتبة البوت أقل من رتبة **${role.name}** — ارفع رتبة البوت فوقها في إعدادات السيرفر.` };
        }
        if (guild.ownerId !== member.id && member.roles.highest.position <= role.position) {
          return { ok: false, error: `رتبتك أقل من أو تساوي رتبة **${role.name}**.` };
        }

        const isRemove = args.action === 'remove';
        const includeBots = Boolean(args.includeBots);
        const allMembers = await guild.members.fetch({ time: 6000 }).catch(() => guild.members.cache);
        const targets = Array.from(allMembers.values()).filter((m) => (includeBots ? true : !m.user.bot));

        let updatedCount = 0;
        let skippedCount = 0;
        let failedCount = 0;

        for (const m of targets) {
          const hasRole = m.roles.cache.has(role.id);
          if ((!isRemove && hasRole) || (isRemove && !hasRole)) {
            skippedCount++;
            continue;
          }
          try {
            if (isRemove) {
              await m.roles.remove(role);
            } else {
              await m.roles.add(role);
            }
            updatedCount++;
            // Gentle pacing on larger servers to avoid rate-limit spikes
            if (targets.length > 15) {
              await new Promise((r) => setTimeout(r, 120));
            }
          } catch {
            failedCount++;
          }
        }

        return {
          ok: true,
          action: isRemove ? 'removed' : 'added',
          roleName: role.name,
          updatedCount,
          skippedCount,
          failedCount,
          totalMembers: targets.length,
        };
      }

      case 'broadcast_to_all': {
        const mode = args.mode === 'channel' ? 'channel' : 'dm';
        const rawContent = String(args.content || '').trim();
        if (!rawContent) return { ok: false, error: 'اكتب الرسالة التي تريد إرسالها لجميع الأعضاء.' };

        let targetGuild = guild;
        let targetMember = member;
        const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';

        if (!targetGuild || serverQuery) {
          const allGuilds = Array.from(ctx.client.guilds.cache.values());
          if (serverQuery) {
            const sid = extractSnowflake(serverQuery);
            targetGuild =
              (sid ? ctx.client.guilds.cache.get(sid) : null) ??
              allGuilds.find((g) => g.name.toLowerCase() === serverQuery.toLowerCase()) ??
              allGuilds.find((g) => g.name.toLowerCase().includes(serverQuery.toLowerCase())) ??
              null;
          } else if (allGuilds.length === 1) {
            targetGuild = allGuilds[0];
          }
          if (!targetGuild) {
            return { ok: false, error: 'حدد اسم السيرفر الذي تريد الإرسال لجميع أعضائه.' };
          }
          targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
        }
        if (!targetMember) {
          return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
        }

        const asEmbed = Boolean(args.asEmbed);
        const embedTitle = typeof args.title === 'string' ? args.title.trim().slice(0, 256) : '';
        const broadcastEmbed = asEmbed
          ? (() => {
              const eb = new EmbedBuilder()
                .setColor(parseEmbedColor(args.color))
                .setDescription(rawContent.slice(0, 4000));
              if (embedTitle) eb.setTitle(embedTitle);
              eb.setFooter({ text: `إرسال من سيرفر ${targetGuild.name}` });
              return eb;
            })()
          : null;

        if (mode === 'channel') {
          const mentionType = args.mentionType === 'here' ? 'here' : args.mentionType === 'none' ? 'none' : 'everyone';
          if (mentionType !== 'none' && !targetMember.permissions.has(PermissionFlagsBits.MentionEveryone) && !targetMember.permissions.has(PermissionFlagsBits.Administrator)) {
            return { ok: false, error: 'تحتاج صلاحية **Mention Everyone** لعمل منشن للجميع في القناة.' };
          }
          if (!targetMember.permissions.has(PermissionFlagsBits.ManageGuild) && !targetMember.permissions.has(PermissionFlagsBits.MentionEveryone) && !targetMember.permissions.has(PermissionFlagsBits.Administrator)) {
            return { ok: false, error: 'تحتاج صلاحية إدارية لإرسال إعلان للجميع.' };
          }
          const channelQuery = typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';
          const resolvedBc = resolveToolTargetChannel(targetGuild, channelQuery, ctx, {
            requireText: true,
            allowDefaultPick: true,
            fallbackMember: targetMember,
            currentChannelFallback:
              !ctx.isDm && ctx.channel && targetGuild.channels.cache.has(ctx.channel.id)
                ? ctx.channel
                : null,
          });
          if (resolvedBc.error) return { ok: false, error: resolvedBc.error };
          const ch = resolvedBc.channel;

          if (!ch || !('send' in ch)) return { ok: false, error: 'لم أجد القناة النصية المطلوبة.' };
          const mentionPrefix = mentionType === 'everyone' ? '@everyone' : mentionType === 'here' ? '@here' : '';
          const msg = await ch.send({
            content: broadcastEmbed
              ? mentionPrefix || undefined
              : `${mentionPrefix ? `${mentionPrefix}\n` : ''}${rawContent}`.slice(0, 1950),
            ...(broadcastEmbed ? { embeds: [broadcastEmbed] } : {}),
            allowedMentions: mentionType === 'none' ? { parse: [] } : { parse: ['everyone'] },
          });
          if (ch.id === ctx.channel?.id) {
            extras.alreadyPostedToCurrentChannel = true;
          }
          const chName = 'name' in ch && ch.name ? `#${ch.name}` : `<#${ch.id}>`;
          return {
            ok: true,
            mode: 'channel',
            messageId: msg.id,
            serverName: targetGuild.name,
            channelName: chName,
            mentionType,
          };
        }

        // mode === 'dm': DM every non-bot member in the guild
        if (!targetMember.permissions.has(PermissionFlagsBits.Administrator) && !targetMember.permissions.has(PermissionFlagsBits.ManageGuild)) {
          return { ok: false, error: 'تحتاج صلاحية **Administrator** أو **Manage Server** لإرسال رسالة خاصة لجميع الأعضاء.' };
        }
        const allMembers = await targetGuild.members.fetch({ time: 6000 }).catch(() => targetGuild.members.cache);
        const humanTargets = Array.from(allMembers.values()).filter((m) => !m.user.bot);

        let sentCount = 0;
        let failedCount = 0;
        const maxBatch = Math.min(humanTargets.length, 200);
        for (let i = 0; i < maxBatch; i++) {
          const m = humanTargets[i];
          const ok = await sendPrivateDm(
            ctx.client,
            m.id,
            broadcastEmbed ? `📩 رسالة من سيرفر **${targetGuild.name}**:` : `📩 **${targetGuild.name}**\n\n${rawContent}`,
            broadcastEmbed ? [broadcastEmbed] : undefined
          );
          if (ok) sentCount++;
          else failedCount++;
          if (maxBatch > 10) {
            await new Promise((r) => setTimeout(r, 200));
          }
        }

        return {
          ok: true,
          mode: 'dm',
          serverName: targetGuild.name,
          sentCount,
          failedCount,
          totalTargets: maxBatch,
        };
      }

      case 'silence_bot': {
        const scope = args.scope === 'voice' || args.scope === 'both' ? args.scope : 'text';
        if ((scope === 'text' || scope === 'both') && ctx.channel) {
          db.prepare(
            `INSERT OR REPLACE INTO discord_muted_channels (channel_id, muted_by, muted_at)
             VALUES (?, ?, ?)`
          ).run(ctx.channel.id, ctx.callerId, new Date().toISOString());
        }
        if ((scope === 'voice' || scope === 'both') && guild && guild.members.me?.voice.channelId) {
          guild.shard.send({
            op: 4,
            d: {
              guild_id: guild.id,
              channel_id: guild.members.me.voice.channelId,
              self_mute: true,
              self_deaf: false,
            },
          });
        }
        return { ok: true, silenced: scope };
      }

      case 'unsilence_bot': {
        const scope = args.scope === 'voice' || args.scope === 'both' ? args.scope : 'text';
        if ((scope === 'text' || scope === 'both') && ctx.channel) {
          db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(ctx.channel.id);
        }
        if ((scope === 'voice' || scope === 'both') && guild && guild.members.me?.voice.channelId) {
          guild.shard.send({
            op: 4,
            d: {
              guild_id: guild.id,
              channel_id: guild.members.me.voice.channelId,
              self_mute: false,
              self_deaf: false,
            },
          });
        }
        return { ok: true, unsilenced: scope };
      }

      case 'list_shared_servers': {
        const shared: Array<{ guildId: string; guildName: string; channels: string[] }> = [];
        for (const g of ctx.client.guilds.cache.values()) {
          const gm = await g.members.fetch(ctx.callerId).catch(() => null);
          if (!gm) continue;
          const textChannels = g.channels.cache
            .filter(
              (c) =>
                (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) &&
                c.permissionsFor(gm)?.has(PermissionFlagsBits.SendMessages)
            )
            .map((c) => `#${c.name}`)
            .slice(0, 12);
          shared.push({ guildId: g.id, guildName: g.name, channels: textChannels });
        }
        return { ok: true, servers: shared };
      }

      case 'send_channel_message': {
        let targetGuild = guild;
        let targetMember = member;

        // Cross-context jump: if called from DM or user specified another server name/ID
        const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';
        const channelQuery = typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';

        if (!targetGuild || serverQuery) {
          const allGuilds = Array.from(ctx.client.guilds.cache.values());
          if (serverQuery) {
            const sid = extractSnowflake(serverQuery);
            targetGuild =
              (sid ? ctx.client.guilds.cache.get(sid) : null) ??
              allGuilds.find((g) => g.name.toLowerCase() === serverQuery.toLowerCase()) ??
              allGuilds.find((g) => g.name.toLowerCase().includes(serverQuery.toLowerCase())) ??
              null;
          } else if (channelQuery) {
            // Search across shared guilds where caller is a member and channel exists
            for (const g of allGuilds) {
              const gm = await g.members.fetch(ctx.callerId).catch(() => null);
              if (!gm) continue;
              if (findChannelInGuild(g, channelQuery)) {
                targetGuild = g;
                targetMember = gm;
                break;
              }
            }
          } else if (allGuilds.length === 1) {
            targetGuild = allGuilds[0];
          }
          if (!targetGuild) {
            return {
              ok: false,
              error: 'حدد اسم السيرفر والقناة اللي تبغاني أكتب فيها (أو اذكر اسم القناة بوضوح).',
            };
          }
          if (!targetMember) {
            targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
          }
          if (!targetMember) {
            return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
          }
        }

        if (!targetMember) {
          targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
        }
        if (!targetMember) {
          return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
        }

        const currentWritableTextChannel =
          ctx.channel &&
          !ctx.isDm &&
          (!ctx.isVoiceCommand ||
            ('type' in ctx.channel &&
              ctx.channel.type !== ChannelType.GuildVoice &&
              ctx.channel.type !== ChannelType.GuildStageVoice))
            ? ctx.channel
            : null;

        const pickDefaultTextChannel = () => {
          const textChannels = Array.from(targetGuild!.channels.cache.values()).filter(
            (c) =>
              (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) &&
              c.permissionsFor(targetMember!)?.has(PermissionFlagsBits.SendMessages) &&
              c.permissionsFor(targetGuild!.members.me ?? targetMember!)?.has(PermissionFlagsBits.SendMessages)
          );
          return (
            textChannels.find((c) => /(?:^|[-_\s])(عام|عامة|chat|general|دردش|سوالف|شط|lobby|main)(?:[-_\s]|$)/i.test(c.name)) ??
            textChannels.find((c) => !/(log|لوق|rules|قوانين|welcome|ترحيب|ticket|تكت)/i.test(c.name)) ??
            textChannels[0] ??
            null
          );
        };

        const resolvedMsgCh = resolveToolTargetChannel(targetGuild, channelQuery, ctx, {
          requireText: true,
          allowDefaultPick: true,
          fallbackMember: targetMember,
          currentChannelFallback: currentWritableTextChannel,
        });
        if (resolvedMsgCh.error) return { ok: false, error: resolvedMsgCh.error };
        const ch =
          resolvedMsgCh.channel ??
          pickDefaultTextChannel() ??
          (ctx.channel && !ctx.isDm && targetGuild.channels.cache.has(ctx.channel.id) ? ctx.channel : null);

        if (!ch || !('send' in ch)) return { ok: false, error: 'لم أجد القناة النصية المطلوبة.' };
        if ('permissionsFor' in ch && typeof ch.permissionsFor === 'function') {
          const perms = ch.permissionsFor(targetMember);
          if (!perms?.has(PermissionFlagsBits.SendMessages)) {
            return { ok: false, error: 'ليست لديك صلاحية الكتابة في هذه القناة.' };
          }
        }

        // Resolve requested @mentions by name/username/ID (works identically from Voice & Text!)
        const mentionQueries: string[] = [];
        if (typeof args.mentionUserOrId === 'string' && args.mentionUserOrId.trim()) {
          mentionQueries.push(args.mentionUserOrId.trim());
        }
        if (Array.isArray(args.mentionUsers)) {
          for (const entry of args.mentionUsers) {
            if (typeof entry === 'string' && entry.trim()) mentionQueries.push(entry.trim());
          }
        }

        const resolvedPingIds: string[] = [];
        for (const mq of mentionQueries) {
          const uid = await resolveMemberId(targetGuild, mq, ctx.mentionedUserIds);
          if (uid && !resolvedPingIds.includes(uid)) {
            resolvedPingIds.push(uid);
          }
        }

        let finalContent = typeof args.content === 'string' ? args.content : '';
        // Resolve inline @name tokens (e.g. @احمد or @ali) into real <@USER_ID> tags
        const rawAtMatches = Array.from(finalContent.matchAll(/(^|\s)@([^\s@#<]{2,32})/g));
        for (const m of rawAtMatches) {
          const token = m[2];
          if (/^(everyone|here)$/i.test(token)) continue;
          const matchedMember = await smartFindMember(targetGuild, token);
          if (matchedMember) {
            finalContent = finalContent.replace(`@${token}`, `<@${matchedMember.id}>`);
            if (!resolvedPingIds.includes(matchedMember.id)) {
              resolvedPingIds.push(matchedMember.id);
            }
          }
        }

        // Prepend any explicitly requested mentions that aren't already tagged inside finalContent
        const missingTags = resolvedPingIds
          .filter((uid) => !new RegExp(`<@!?${uid}>`).test(finalContent))
          .map((uid) => `<@${uid}>`);
        if (missingTags.length > 0) {
          finalContent = finalContent.trim()
            ? `${missingTags.join(' ')} ${finalContent.trim()}`
            : missingTags.join(' ');
        }

        finalContent = finalContent.trim().slice(0, 1950);
        if (!finalContent) {
          return { ok: false, error: 'حدد الرسالة أو الشخص الذي تريد منشنته في الشات.' };
        }

        const contentPingIds = Array.from(finalContent.matchAll(/<@!?(\d{15,22})>/g)).map((m) => m[1]);
        const pingUserIds = Array.from(new Set([...resolvedPingIds, ...contentPingIds])).slice(0, 25);

        const msg = await ch.send({
          content: finalContent,
          allowedMentions: pingUserIds.length > 0 ? { users: pingUserIds } : { parse: [] },
        });
        if (ch.id === ctx.channel?.id) {
          extras.alreadyPostedToCurrentChannel = true;
        }
        const chName = 'name' in ch && ch.name ? `#${ch.name}` : `<#${ch.id}>`;
        return {
          ok: true,
          sentMessageId: msg.id,
          serverName: targetGuild.name,
          channelId: ch.id,
          channelName: chName,
          mentionedUserIds: pingUserIds,
        };
      }

      case 'send_embed_message': {
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 256) : '';
        const description = typeof args.description === 'string' ? args.description.trim().slice(0, 4000) : '';
        if (!description && !title) {
          return { ok: false, error: 'اكتب النص الذي تريد وضعه داخل الإمبد (Embed).' };
        }

        const embed = new EmbedBuilder().setColor(parseEmbedColor(args.color));
        if (title) embed.setTitle(title);
        if (description) embed.setDescription(description);
        if (typeof args.footer === 'string' && args.footer.trim()) {
          embed.setFooter({ text: args.footer.trim().slice(0, 2048) });
        }
        const resolvedImgUrl = isSafeHttpUrl(args.imageUrl)
          ? String(args.imageUrl).trim()
          : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url || '';
        if (resolvedImgUrl) {
          embed.setImage(resolvedImgUrl);
        }
        if (isSafeHttpUrl(args.thumbnailUrl)) {
          embed.setThumbnail(args.thumbnailUrl.trim());
        }
        if (Array.isArray(args.fields)) {
          const validFields = args.fields
            .filter(
              (f): f is { name: string; value: string; inline?: boolean } =>
                Boolean(f && typeof f === 'object' && typeof (f as { name?: unknown }).name === 'string' && typeof (f as { value?: unknown }).value === 'string')
            )
            .slice(0, 10)
            .map((f) => ({
              name: f.name.trim().slice(0, 256) || '\u200b',
              value: f.value.trim().slice(0, 1024) || '\u200b',
              inline: Boolean(f.inline),
            }));
          if (validFields.length > 0) embed.addFields(validFields);
        }

        const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';
        const channelQuery = typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';

        // If user is in DM and did NOT request a server or channel, reply directly with the embed
        if (ctx.isDm && !serverQuery && !channelQuery) {
          embeds.push(embed);
          return { ok: true, sentInDm: true };
        }

        let targetGuild = guild;
        let targetMember = member;

        if (!targetGuild || serverQuery) {
          const allGuilds = Array.from(ctx.client.guilds.cache.values());
          if (serverQuery) {
            const sid = extractSnowflake(serverQuery);
            targetGuild =
              (sid ? ctx.client.guilds.cache.get(sid) : null) ??
              allGuilds.find((g) => g.name.toLowerCase() === serverQuery.toLowerCase()) ??
              allGuilds.find((g) => g.name.toLowerCase().includes(serverQuery.toLowerCase())) ??
              null;
          } else if (channelQuery) {
            for (const g of allGuilds) {
              const gm = await g.members.fetch(ctx.callerId).catch(() => null);
              if (!gm) continue;
              if (findChannelInGuild(g, channelQuery)) {
                targetGuild = g;
                targetMember = gm;
                break;
              }
            }
          } else if (allGuilds.length === 1) {
            targetGuild = allGuilds[0];
          }
          if (!targetGuild) {
            return {
              ok: false,
              error: 'حدد اسم السيرفر والقناة اللي تبغاني أرسل فيها الإمبد.',
            };
          }
        }

        if (!targetMember) {
          targetMember = await targetGuild.members.fetch(ctx.callerId).catch(() => null);
        }
        if (!targetMember) {
          return { ok: false, error: `لست عضواً في سيرفر **${targetGuild.name}**.` };
        }

        const resolvedEmbedCh = resolveToolTargetChannel(targetGuild, channelQuery, ctx, {
          requireText: true,
          allowDefaultPick: true,
          fallbackMember: targetMember,
          currentChannelFallback:
            ctx.channel && !ctx.isDm && targetGuild.channels.cache.has(ctx.channel.id)
              ? ctx.channel
              : null,
        });
        if (resolvedEmbedCh.error) return { ok: false, error: resolvedEmbedCh.error };
        const ch = resolvedEmbedCh.channel;

        if (!ch || !('send' in ch)) return { ok: false, error: 'لم أجد القناة النصية المطلوبة.' };
        if ('permissionsFor' in ch && typeof ch.permissionsFor === 'function') {
          const callerPerms = ch.permissionsFor(targetMember);
          if (!callerPerms?.has(PermissionFlagsBits.SendMessages)) {
            return { ok: false, error: 'ليست لديك صلاحية الكتابة في هذه القناة.' };
          }
          const botMember = targetGuild.members.me;
          if (botMember) {
            const botPerms = ch.permissionsFor(botMember);
            if (botPerms && !botPerms.has(PermissionFlagsBits.EmbedLinks)) {
              return { ok: false, error: 'البوت يحتاج صلاحية **Embed Links** لإرسال الإمبد في هذه القناة.' };
            }
          }
        }

        try {
          if (ch.id === ctx.channel?.id && args.pin !== true) {
            embeds.push(embed);
            const chName = 'name' in ch && ch.name ? `#${ch.name}` : `<#${ch.id}>`;
            return {
              ok: true,
              attachedToReply: true,
              serverName: targetGuild.name,
              channelId: ch.id,
              channelName: chName,
              pinned: false,
            };
          }

          const msg = await ch.send({
            embeds: [embed],
            allowedMentions: { parse: [] },
          });
          if (ch.id === ctx.channel?.id) {
            extras.alreadyPostedToCurrentChannel = true;
          }
          let pinned = false;
          if (args.pin === true) {
            if (
              targetMember.permissions.has(PermissionFlagsBits.ManageMessages) &&
              targetGuild.members.me?.permissionsIn(ch as any)?.has(PermissionFlagsBits.ManageMessages)
            ) {
              await msg.pin().then(() => {
                pinned = true;
              }).catch(() => {});
            }
          }
          const chName = 'name' in ch && ch.name ? `#${ch.name}` : `<#${ch.id}>`;
          return {
            ok: true,
            sentMessageId: msg.id,
            serverName: targetGuild.name,
            channelId: ch.id,
            channelName: chName,
            pinned,
          };
        } catch (err) {
          const eMsg = err instanceof Error ? err.message : 'تعذر إرسال الإمبد.';
          return { ok: false, error: `تعذر إرسال الإمبد: ${eMsg}` };
        }
      }

      case 'pin_message': {
        if (!guild || !member) {
          return { ok: false, error: 'هذا الأمر متاح داخل قنوات السيرفر فقط.' };
        }
        const resolvedPin = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedPin.error) return { ok: false, error: resolvedPin.error };
        const pinCh = (resolvedPin.channel && 'send' in resolvedPin.channel
          ? resolvedPin.channel
          : null) as TextBasedChannel | null;
        if (!pinCh) {
          return { ok: false, error: 'لم أجد قناة نصية لتثبيت الرسالة فيها.' };
        }
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageMessages) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Messages) عشان أثبت الرسائل.' };
        }
        const botMember = guild.members.me;
        if (botMember && 'permissionsFor' in pinCh && typeof pinCh.permissionsFor === 'function') {
          const botPerms = pinCh.permissionsFor(botMember);
          if (botPerms && !botPerms.has(PermissionFlagsBits.ManageMessages)) {
            return { ok: false, error: 'البوت يحتاج صلاحية **Manage Messages** في هذه القناة حتى يقدر يثبت الرسالة.' };
          }
        }
        let targetMsgId = extractSnowflake(String(args.messageId || '')) || ctx.referencedMessageId;
        // If user did NOT reply to anyone and didn't pass contentToPostAndPin, automatically pin the latest message right before the command!
        if (!targetMsgId && !(typeof args.contentToPostAndPin === 'string' && args.contentToPostAndPin.trim()) && 'messages' in pinCh) {
          try {
            const recent = await pinCh.messages.fetch({
              limit: 6,
              ...(ctx.message && pinCh.id === ctx.channel?.id ? { before: ctx.message.id } : {}),
            });
            const latestTarget = Array.from(recent.values()).find((m) => !m.pinned && !m.system) ?? Array.from(recent.values())[0];
            if (latestTarget) targetMsgId = latestTarget.id;
          } catch {
            // ignore fetch error
          }
        }
        if (targetMsgId && 'messages' in pinCh) {
          try {
            const targetMsg = await pinCh.messages.fetch(targetMsgId);
            if (targetMsg.pinned) {
              return { ok: true, alreadyPinned: true, pinnedMessageId: targetMsg.id };
            }
            await targetMsg.pin();
            return { ok: true, pinnedMessageId: targetMsg.id };
          } catch (err) {
            const eMsg = err instanceof Error ? err.message : String(err);
            if (/maximum|50/i.test(eMsg)) {
              return { ok: false, error: 'القناة وصلت للحد الأقصى للرسائل المثبتة (50 رسالة).' };
            }
            if (/missing permissions|50013/i.test(eMsg)) {
              return { ok: false, error: 'البوت لا يملك صلاحية **Manage Messages** لتثبيت هذه الرسالة.' };
            }
            if (/unknown message|10008/i.test(eMsg)) {
              return { ok: false, error: 'لم أجد الرسالة المطلوبة (ربما حُذفت أو كانت في قناة أخرى).' };
            }
            return { ok: false, error: `تعذر تثبيت الرسالة: ${eMsg}` };
          }
        }
        if (typeof args.contentToPostAndPin === 'string' && args.contentToPostAndPin.trim() && 'send' in pinCh) {
          try {
            const sent = await pinCh.send({
              content: args.contentToPostAndPin.trim().slice(0, 1950),
              allowedMentions: { parse: [] },
            });
            await sent.pin();
            return { ok: true, postedAndPinnedId: sent.id, channelId: pinCh.id };
          } catch (err) {
            const eMsg = err instanceof Error ? err.message : String(err);
            return { ok: false, error: `تعذر إرسال وتثبيت الرسالة: ${eMsg}` };
          }
        }
        return {
          ok: false,
          error: 'ما لقيت رسالة أقدر أثبتها في هذه القناة.',
        };
      }

      case 'kick_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.KickMembers) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Kick Members لطرد الأعضاء.' };
        }
        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        if (!botMember?.permissions.has(PermissionFlagsBits.KickMembers)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Kick Members** لطرد الأعضاء.' };
        }
        const targetId = await resolveMemberId(
          guild,
          String(args.targetUserId || ''),
          ctx.mentionedUserIds
        );
        if (!targetId) return { ok: false, error: 'يرجى منشن العضو المراد طرده أو كتابة اسمه.' };
        if (targetId === guild.ownerId || targetId === ctx.client.user?.id) {
          return { ok: false, error: 'لا يمكن طرد مالك السيرفر أو البوت.' };
        }
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target) return { ok: false, error: 'العضو غير موجود في السيرفر.' };
        if (!target.kickable) {
          return { ok: false, error: 'رتبة البوت أقل من رتبة هذا العضو — لا يمكن طرده.' };
        }
        const reason = String(args.reason || `Kicked by ${ctx.callerUsername}`).slice(0, 200);
        try {
          await target.kick(reason);
          recordBotAction(guild.id, 'kick_member', `طردت ${target.user.tag} من السيرفر`, {
            targetId,
            by: ctx.callerId,
            reason,
          });
          return { ok: true, kickedUser: target.user.tag, targetId };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          return { ok: false, error: `تعذر طرد العضو: ${msg}` };
        }
      }

      case 'ban_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.BanMembers) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Ban Members لحظر الأعضاء.' };
        }
        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        if (!botMember?.permissions.has(PermissionFlagsBits.BanMembers)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Ban Members** لحظر الأعضاء.' };
        }
        const rawTarget = String(args.targetUserId || '').trim();
        const targetId =
          (await resolveMemberId(guild, rawTarget, ctx.mentionedUserIds)) ??
          extractSnowflake(rawTarget);
        if (!targetId) return { ok: false, error: 'يرجى منشن العضو أو وضع اسمه أو ID الخاص به.' };
        if (targetId === guild.ownerId || targetId === ctx.client.user?.id) {
          return { ok: false, error: 'لا يمكن حظر مالك السيرفر أو البوت.' };
        }
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (target && !target.bannable) {
          return { ok: false, error: 'رتبة البوت أقل من رتبة هذا العضو — لا يمكن حظره.' };
        }
        const deleteDays = Math.min(7, Math.max(0, Math.round(Number(args.deleteMessageDays) || 0)));
        const reason = String(args.reason || `Banned by ${ctx.callerUsername}`).slice(0, 200);
        try {
          await guild.members.ban(targetId, {
            deleteMessageSeconds: deleteDays * 86400,
            reason,
          });
          const label = target?.user.tag || targetId;
          recordBotAction(guild.id, 'ban_member', `حظرت ${label} من السيرفر`, {
            targetId,
            by: ctx.callerId,
            reason,
          });
          return { ok: true, bannedUserId: targetId, bannedUser: label };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          return { ok: false, error: `تعذر حظر العضو: ${msg}` };
        }
      }

      case 'unban_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.BanMembers) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Ban Members لفك الحظر.' };
        }
        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        if (!botMember?.permissions.has(PermissionFlagsBits.BanMembers)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Ban Members** لفك الحظر.' };
        }
        const rawTarget = String(args.targetUserId || '').trim();
        let targetId = extractSnowflake(rawTarget);
        let resolvedTag = targetId || rawTarget;
        if (!targetId && rawTarget) {
          const bans = await guild.bans.fetch().catch(() => null);
          if (bans) {
            const q = rawTarget.replace(/^@/, '').trim().toLowerCase();
            const match =
              bans.find((b) => b.user.username.toLowerCase() === q) ??
              bans.find((b) => (b.user.globalName || '').toLowerCase() === q) ??
              bans.find((b) => b.user.tag.toLowerCase() === q) ??
              bans.find(
                (b) =>
                  b.user.username.toLowerCase().includes(q) ||
                  (b.user.globalName || '').toLowerCase().includes(q)
              );
            if (match) {
              targetId = match.user.id;
              resolvedTag = match.user.tag;
            }
          }
        }
        if (!targetId) {
          return {
            ok: false,
            error: 'لم أجد هذا الشخص في قائمة المحظورين (تأكد من اسمه أو User ID الخاص به).',
          };
        }
        const reason = String(args.reason || `Unbanned by ${ctx.callerUsername}`).slice(0, 200);
        try {
          await guild.members.unban(targetId, reason);
          recordBotAction(guild.id, 'unban_member', `فكيت الحظر عن ${resolvedTag}`, {
            targetId,
            by: ctx.callerId,
          });
          return { ok: true, unbannedUserId: targetId, unbannedUser: resolvedTag };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          return { ok: false, error: `تعذر فك الحظر: ${msg}` };
        }
      }

      case 'timeout_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ModerateMembers) &&
          !member.permissions.has(PermissionFlagsBits.MuteMembers) &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Moderate Members أو Mute/Manage Roles لكتم الأعضاء.' };
        }
        const targetId = await resolveMemberId(
          guild,
          String(args.targetUserId || ''),
          ctx.mentionedUserIds
        );
        if (!targetId) return { ok: false, error: 'يرجى منشن العضو أو كتابة اسمه.' };
        if (targetId === guild.ownerId || targetId === ctx.client.user?.id) {
          return { ok: false, error: 'لا يمكن كتم مالك السيرفر أو البوت.' };
        }
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target) return { ok: false, error: 'لم أجد العضو في هذا السيرفر.' };

        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        const permanent = Boolean(args.permanent);
        const minutes = permanent ? 0 : Math.min(40320, Math.max(1, Number(args.minutes) || 10));
        const reason = String(args.reason || `Muted by ${ctx.callerUsername}`).slice(0, 200);

        const muteRes = await applyTimeoutWithFallback(guild, botMember, target, minutes, reason, {
          permanent,
        });

        let alsoVoiceMuted = false;
        if (
          args.alsoVoiceMute !== false &&
          target.voice?.channelId &&
          !target.voice.serverMute &&
          botMember?.permissions.has(PermissionFlagsBits.MuteMembers)
        ) {
          alsoVoiceMuted = await target.voice
            .setMute(true, reason)
            .then(() => true)
            .catch(() => false);
        }

        if (!muteRes.applied && !alsoVoiceMuted) {
          return { ok: false, error: muteRes.label };
        }

        recordBotAction(
          guild.id,
          'mute_member',
          `كتمت ${target.user.tag}: ${muteRes.applied ? muteRes.label : 'ميوت صوتي في الفويس'}`,
          {
            targetId,
            minutes: permanent ? null : minutes,
            permanent,
            alsoVoiceMuted,
            by: ctx.callerId,
          }
        );
        return {
          ok: true,
          mutedUser: target.user.tag,
          targetId,
          method: muteRes.applied ? muteRes.label : 'ميوت صوتي في الفويس',
          permanent,
          minutes: permanent ? null : minutes,
          alsoVoiceMuted,
        };
      }

      case 'unmute_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ModerateMembers) &&
          !member.permissions.has(PermissionFlagsBits.MuteMembers) &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles)
        ) {
          return { ok: false, error: 'تحتاج صلاحية الإدارة لفك الميوت عن الأعضاء.' };
        }
        const targetId = await resolveMemberId(
          guild,
          String(args.targetUserId || ''),
          ctx.mentionedUserIds
        );
        if (!targetId) return { ok: false, error: 'يرجى منشن العضو أو كتابة اسمه لفك الميوت.' };
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target) return { ok: false, error: 'لم أجد العضو في السيرفر.' };
        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        const reason = String(args.reason || `Unmuted by ${ctx.callerUsername}`).slice(0, 200);
        const res = await removeMuteWithFallback(guild, botMember, target, reason);
        recordBotAction(
          guild.id,
          'unmute_member',
          `فكيت الميوت عن ${target.user.tag}`,
          { targetId, details: res.details, by: ctx.callerId }
        );
        return {
          ok: true,
          unmutedUser: target.user.tag,
          removed: res.removed,
          details: res.details.length
            ? res.details
            : ['العضو غير مكتوم حالياً (تم التحقق من التايم والرتب والفويس)'],
        };
      }

      case 'voice_moderate_member': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const action = String(args.action || '').trim().toLowerCase();
        if (!['mute', 'unmute', 'deafen', 'undeafen', 'disconnect', 'move'].includes(action)) {
          return { ok: false, error: 'إجراء الفويس غير معروف.' };
        }
        const isMaster = isCallerBotMaster(ctx.callerId);
        const isAdminOrOwner =
          isMaster ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator);
        const needsPerm =
          action === 'mute' || action === 'unmute'
            ? PermissionFlagsBits.MuteMembers
            : action === 'deafen' || action === 'undeafen'
              ? PermissionFlagsBits.DeafenMembers
              : PermissionFlagsBits.MoveMembers;
        if (!isAdminOrOwner && !member.permissions.has(needsPerm)) {
          return { ok: false, error: 'ما عندك صلاحية إدارة الصوت (Voice Moderation) المطلوبة لهذا الأمر.' };
        }

        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        if (!botMember?.permissions.has(needsPerm)) {
          return { ok: false, error: 'البوت يفتقد صلاحية إدارة الصوت المطلوبة في هذا السيرفر.' };
        }

        const targetId = await resolveMemberId(
          guild,
          String(args.targetUserId || ''),
          ctx.mentionedUserIds
        );
        if (!targetId) return { ok: false, error: 'يرجى تحديد العضو بالمنشن أو الاسم.' };
        if (
          (action === 'mute' || action === 'deafen' || action === 'disconnect') &&
          (targetId === guild.ownerId || targetId === ctx.client.user?.id)
        ) {
          return { ok: false, error: 'لا يمكن تطبيق هذا الإجراء على مالك السيرفر أو البوت.' };
        }
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (!target) return { ok: false, error: 'لم أجد العضو في هذا السيرفر.' };
        if (!target.voice?.channelId) {
          return { ok: false, error: `${target.displayName} غير موجود في أي روم صوتي حالياً.` };
        }

        const reason = String(args.reason || `Voice mod by ${ctx.callerUsername}`).slice(0, 200);
        try {
          if (action === 'mute') {
            await target.voice.setMute(true, reason);
          } else if (action === 'unmute') {
            await target.voice.setMute(false, reason);
          } else if (action === 'deafen') {
            await target.voice.setDeaf(true, reason);
          } else if (action === 'undeafen') {
            await target.voice.setDeaf(false, reason);
          } else if (action === 'disconnect') {
            await target.voice.disconnect(reason);
          } else if (action === 'move') {
            const vcQuery = String(args.targetVoiceChannel || '').trim();
            if (!vcQuery) {
              return { ok: false, error: 'حدد اسم الروم الصوتي اللي تبغاني أنقله إليه.' };
            }
            const candidate =
              findChannelInGuild(guild, vcQuery) ??
              smartFindChannel(guild, vcQuery);
            const destVc =
              candidate &&
              (candidate.type === ChannelType.GuildVoice ||
                candidate.type === ChannelType.GuildStageVoice)
                ? candidate
                : Array.from(guild.channels.cache.values()).find(
                    (c) =>
                      (c.type === ChannelType.GuildVoice ||
                        c.type === ChannelType.GuildStageVoice) &&
                      c.name.toLowerCase().includes(vcQuery.toLowerCase())
                  ) ?? null;
            if (!destVc) {
              return { ok: false, error: `لم أجد الروم الصوتي "${vcQuery}".` };
            }
            await target.voice.setChannel(destVc.id, reason);
            recordBotAction(
              guild.id,
              'voice_move',
              `نقلت ${target.user.tag} إلى روم ${destVc.name}`,
              { targetId, destChannelId: destVc.id, by: ctx.callerId }
            );
            return {
              ok: true,
              action: 'move',
              targetUser: target.user.tag,
              destinationChannel: destVc.name,
            };
          }

          recordBotAction(
            guild.id,
            `voice_${action}`,
            `نفذت (${action}) في الفويس على ${target.user.tag}`,
            { targetId, by: ctx.callerId }
          );
          return { ok: true, action, targetUser: target.user.tag };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          return { ok: false, error: `تعذر تنفيذ إجراء الفويس: ${msg}` };
        }
      }

      case 'set_channel_slowmode': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Channels لتعديل السلو مود.' };
        }
        const resolvedSlow = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedSlow.error) return { ok: false, error: resolvedSlow.error };
        const targetCh = resolvedSlow.channel;
        if (!targetCh || !('setRateLimitPerUser' in targetCh)) {
          return { ok: false, error: 'لم أجد قناة نصية صالحة لتعديل السلو مود.' };
        }
        const botMember =
          guild.members.me ?? (await guild.members.fetchMe({ force: true }).catch(() => null));
        if (
          botMember &&
          'permissionsFor' in targetCh &&
          typeof targetCh.permissionsFor === 'function' &&
          !targetCh.permissionsFor(botMember)?.has(PermissionFlagsBits.ManageChannels)
        ) {
          return { ok: false, error: 'البوت يفتقد صلاحية Manage Channels في هذه القناة.' };
        }
        const seconds = Math.min(21600, Math.max(0, Math.round(Number(args.seconds) || 0)));
        const reason = String(args.reason || `Slowmode by ${ctx.callerUsername}`).slice(0, 200);
        try {
          await targetCh.setRateLimitPerUser(seconds, reason);
          const chName = 'name' in targetCh && targetCh.name ? `#${targetCh.name}` : `<#${targetCh.id}>`;
          recordBotAction(
            guild.id,
            'set_slowmode',
            seconds === 0
              ? `عطّلت السلو مود في ${chName}`
              : `فعّلت السلو مود (${seconds}ث) في ${chName}`,
            { channelId: targetCh.id, seconds, by: ctx.callerId }
          );
          return { ok: true, channelId: targetCh.id, channelName: chName, seconds };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          return { ok: false, error: `تعذر تعديل السلو مود: ${msg}` };
        }
      }

      case 'get_user_avatar_banner': {
        const targetId =
          (await resolveMemberId(guild, String(args.targetUserId || ''), ctx.mentionedUserIds)) ??
          ctx.callerId;
        const user = await ctx.client.users.fetch(targetId, { force: true });
        const guildMember = guild ? await guild.members.fetch(targetId).catch(() => null) : null;

        const globalAvatar = user.displayAvatarURL({ size: 1024, extension: 'png' });
        const serverAvatar = guildMember?.avatarURL({ size: 1024, extension: 'png' });
        const bannerUrl = user.bannerURL({ size: 1024, extension: 'png' });

        const avatarEmbed = new EmbedBuilder()
          .setColor(user.accentColor || 0x9333ea)
          .setTitle(`🖼️ صورة الحساب — ${user.globalName || user.username}`)
          .setImage(serverAvatar || globalAvatar)
          .setDescription(
            [
              `[رابط الصورة العالمية (Global Avatar)](${globalAvatar})`,
              ...(serverAvatar ? [`[رابط صورة السيرفر (Server Avatar)](${serverAvatar})`] : []),
              ...(bannerUrl ? [`[رابط البنر الكامل (Profile Banner)](${bannerUrl})`] : ['ℹ️ هذا المستخدم لا يضع بنراً (Banner) حالياً في حسابه.']),
            ].join('\n')
          );
        embeds.push(avatarEmbed);

        if (bannerUrl) {
          const bannerEmbed = new EmbedBuilder()
            .setColor(user.accentColor || 0x9333ea)
            .setTitle(`🎨 البنر الشخصي — ${user.globalName || user.username}`)
            .setImage(bannerUrl);
          embeds.push(bannerEmbed);
        }

        return {
          ok: true,
          username: user.tag,
          globalAvatar,
          serverAvatar: serverAvatar || null,
          bannerUrl: bannerUrl || null,
        };
      }

      case 'build_full_server': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild)
        ) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **Administrator** أو **Manage Server** لبناء سيرفر كامل.',
          };
        }
        const desc = String(args.serverThemeDescription || '').trim();
        if (!desc) return { ok: false, error: 'يرجى وصف السيرفر والمواصفات المطلوبة.' };

        const requestedCount =
          typeof args.targetChannelCount === 'number' && Number.isFinite(args.targetChannelCount)
            ? Math.max(0, Math.floor(args.targetChannelCount))
            : 0;
        const blueprint = await generateServerBlueprint(desc, requestedCount || undefined);

        if (args.clearOldDefaultChannels === true) {
          for (const ch of guild.channels.cache.values()) {
            if (ctx.channel && ch.id === ctx.channel.id) continue;
            await ch.delete('Rebuilding server from AI blueprint').catch(() => {});
          }
        }

        // Discord platform enforces a strict max of 500 total channels per guild
        const DISCORD_MAX_CHANNELS = 500;
        const existingCount = (await guild.channels.fetch().catch(() => guild.channels.cache)).size;
        let remainingSlots = Math.max(0, DISCORD_MAX_CHANNELS - existingCount);

        // Create AI-imagined roles (no artificial 8-role cap)
        const createdRoleNames: string[] = [];
        let staffRoleId: string | null = null;
        for (const rSpec of blueprint.roles.slice(0, 50)) {
          const colorInt = /^#?[0-9a-fA-F]{6}$/.test(rSpec.colorHex)
            ? Number.parseInt(rSpec.colorHex.replace('#', ''), 16)
            : 0x9333ea;
          const createdRole = await guild.roles
            .create({
              name: rSpec.name.slice(0, 80),
              color: colorInt,
              hoist: Boolean(rSpec.hoist),
              mentionable: Boolean(rSpec.mentionable),
              permissions: [],
              reason: 'AI Full Server Builder (STAR VICE)',
            })
            .catch(() => null);
          if (createdRole) {
            createdRoleNames.push(createdRole.name);
            if (rSpec.isModerator && !staffRoleId) staffRoleId = createdRole.id;
          }
        }

        // Create categories + channels with NO artificial low limit (paced to respect Discord rate limits)
        let categoriesCreated = 0;
        let channelsCreated = 0;
        let firstAnnouncementChannel: string | null = null;

        for (const cat of blueprint.categories) {
          if (remainingSlots <= 0) break;
          const catCh = await guild.channels
            .create({
              name: cat.name.slice(0, 80),
              type: ChannelType.GuildCategory,
            })
            .catch(() => null);
          if (!catCh) continue;
          categoriesCreated += 1;
          remainingSlots -= 1;

          for (const chSpec of cat.channels) {
            if (remainingSlots <= 0) break;
            const overwrites =
              chSpec.staffOnly && staffRoleId
                ? [
                    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                    { id: staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
                  ]
                : undefined;

            const ch = await guild.channels
              .create({
                name: chSpec.name.slice(0, 80),
                type: chSpec.type === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText,
                parent: catCh.id,
                topic: chSpec.topic?.slice(0, 300),
                permissionOverwrites: overwrites,
              })
              .catch(() => null);

            if (ch) {
              channelsCreated += 1;
              remainingSlots -= 1;
              if (!firstAnnouncementChannel && ch.isTextBased()) {
                firstAnnouncementChannel = ch.id;
                await ch
                  .send({
                    content: `**${blueprint.serverTitle}**\n\n${blueprint.welcomeMessage.slice(0, 1700)}`,
                    allowedMentions: { parse: [] },
                  })
                  .catch(() => {});
              }
            }
          }
        }

        // If user explicitly asked for a huge number (e.g. 200, 500, 1000) fill remaining organized rooms up to Discord's 500 cap
        const targetTotalToCreate = requestedCount > 0 ? Math.min(requestedCount, remainingSlots + channelsCreated + categoriesCreated) : 0;
        let currentExtra = channelsCreated + categoriesCreated;
        let extraCatIndex = 1;
        while (requestedCount > currentExtra && remainingSlots > 1) {
          const catCh = await guild.channels
            .create({
              name: `📂・قسم-${extraCatIndex++}`,
              type: ChannelType.GuildCategory,
            })
            .catch(() => null);
          if (!catCh) break;
          categoriesCreated += 1;
          currentExtra += 1;
          remainingSlots -= 1;

          const perCat = Math.min(48, remainingSlots, requestedCount - currentExtra);
          for (let j = 1; j <= perCat; j++) {
            const roomNum = channelsCreated + 1;
            const ch = await guild.channels
              .create({
                name: `💬・روم-${roomNum}`,
                type: j % 5 === 0 ? ChannelType.GuildVoice : ChannelType.GuildText,
                parent: catCh.id,
              })
              .catch(() => null);
            if (!ch) break;
            channelsCreated += 1;
            currentExtra += 1;
            remainingSlots -= 1;
          }
        }

        const hitDiscordLimit = requestedCount > DISCORD_MAX_CHANNELS || remainingSlots === 0;
        recordBotAction(
          guild.id,
          'build_server',
          `بنيت سيرفر "${blueprint.serverTitle}": ${createdRoleNames.length} رتبة، ${categoriesCreated} قسم، ${channelsCreated} قناة`,
          { roles: createdRoleNames.length, categoriesCreated, channelsCreated, hitDiscordLimit }
        );

        return {
          ok: true,
          serverTitle: blueprint.serverTitle,
          rolesCreated: createdRoleNames,
          categoriesCreated,
          channelsCreated,
          welcomePostedIn: firstAnnouncementChannel ? `<#${firstAnnouncementChannel}>` : null,
          platformLimitNote: hitDiscordLimit
            ? `تم البناء بدون أي حد من البوت حتى الحد الأقصى الذي يفرضه ديسكورد نفسه (${DISCORD_MAX_CHANNELS} قناة لكل سيرفر).`
            : null,
          targetTotalToCreate: targetTotalToCreate || undefined,
        };
      }

      case 'send_dm': {
        const rawContent = String(args.content || '').trim();
        if (!rawContent) {
          return { ok: false, error: 'محتوى الرسالة الخاصة فارغ.' };
        }

        // Strict profanity / bad words check ("بدون كلام بذيء")
        const profCheck = checkProfanity(rawContent);
        if (profCheck.isProfane) {
          return {
            ok: false,
            error: 'لا يمكن إرسال الرسالة الخاصة لأنها تحتوي على كلام بذيء أو غير لائق.',
          };
        }

        const requestedTarget = extractSnowflake(String(args.targetUserId || '')) ?? ctx.callerId;
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          requestedTarget !== ctx.callerId &&
          !isMaster &&
          !member?.permissions.has(PermissionFlagsBits.ManageGuild)
        ) {
          return {
            ok: false,
            error: 'لأسباب أمنية، لا يمكن إرسال رسالة خاصة لطرف ثالث إلا لمطور البوت أو من يملك صلاحية Manage Server.',
          };
        }

        try {
          const user = await ctx.client.users.fetch(requestedTarget);
          const dm = await user.createDM();
          const sentMsg = await dm.send({
            content: rawContent.slice(0, 1900),
            allowedMentions: { parse: [] },
          });
          recordSentDm(sentMsg.id, dm.id, requestedTarget, ctx.callerId, rawContent);
          return {
            ok: true,
            sentToUserId: requestedTarget,
            messageId: sentMsg.id,
            notice: `تم إرسال الرسالة الخاصة إلى <@${requestedTarget}> بنجاح، ويمكنك تعديلها لاحقاً إذا رغبت.`,
          };
        } catch {
          return {
            ok: false,
            error: 'تعذر إرسال الرسالة الخاصة — قد يكون المستخدم مغلقاً للرسائل الخاصة (DMs) أو حظر البوت.',
          };
        }
      }

      case 'publish_or_check_news': {
        const query = String(args.query || '').trim();
        const res = await askStarViceAssistant(query, [], 'ar', {
          source: 'discord_bot',
          bypassDailyCap: true,
        });

        let shortUrl: string | null = null;
        if (res.publishedArticle) {
          shortUrl = buildShortArticleUrl(res.publishedArticle.slug, res.publishedArticle.short_code);
          if (res.publishedArticle.image_url) {
            embeds.push(
              new EmbedBuilder()
                .setColor(0x9333ea)
                .setTitle(res.publishedArticle.title_ar)
                .setURL(shortUrl)
                .setImage(res.publishedArticle.image_url)
            );
          }
        }

        return {
          ok: true,
          answer: res.answer,
          publishDecision: res.publishDecision,
          shortUrl,
          publishedTitle: res.publishedArticle?.title_ar || null,
          citations: res.citations.slice(0, 3),
        };
      }

      case 'check_private_emails': {
        const gate = await ensureIdentityVerifiedOrChallenge(ctx, privateDmMessages);
        if (!gate.verified) {
          return { ok: false, needsVerification: true, publicNotice: gate.publicNotice };
        }
        const accountUrl = `${getAppBaseUrl()}/account`;
        const linkedUser = getLinkedUserByDiscordId(ctx.callerId);
        if (!linkedUser?.google_email) {
          return {
            ok: false,
            publicNotice: `🔗 لم تربط حساب Gmail بعد — اضغط [ربط حساب Google](${accountUrl}) مرة واحدة.`,
          };
        }

        let token = getGoogleWorkspaceToken(ctx.callerId);
        const requestedNum = Number(args.emailNumber);
        let messageId = typeof args.messageId === 'string' ? args.messageId.trim() : '';

        if (!messageId && Number.isInteger(requestedNum) && requestedNum >= 1 && requestedNum <= 25) {
          let listForLookup = lastEmailListCache.get(ctx.callerId);
          if (!listForLookup || listForLookup.length < requestedNum) {
            if (token) {
              try {
                listForLookup = await fetchLatestGmailMessages(token, Math.max(10, requestedNum), undefined, ctx.callerId);
                lastEmailListCache.set(ctx.callerId, listForLookup);
              } catch (err) {
                if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
                  invalidateGoogleWorkspaceToken(ctx.callerId);
                  token = null;
                }
              }
            }
            if (!listForLookup || listForLookup.length < requestedNum) {
              const cached = getCachedGmailMessages(ctx.callerId, Math.max(10, requestedNum));
              if (cached.messages.length > 0) {
                listForLookup = cached.messages;
                lastEmailListCache.set(ctx.callerId, listForLookup);
              }
            }
          }
          const picked = listForLookup?.[requestedNum - 1];
          if (!picked) {
            return { ok: false, error: `لم أجد الإيميل رقم #${requestedNum} في قائمتك الأخيرة.` };
          }
          messageId = picked.id;
        }

        if (messageId) {
          let fullMsg: { subject: string; from: string; date: string; bodyText: string } | null = null;
          let fromCache = false;
          let cachedSync = '';

          if (token) {
            try {
              fullMsg = await fetchGmailMessageBody(token, messageId, ctx.callerId);
            } catch (err) {
              if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
                invalidateGoogleWorkspaceToken(ctx.callerId);
                token = null;
              } else {
                throw err;
              }
            }
          }

          if (!fullMsg && !token) {
            const cachedBody = getCachedGmailMessageBody(ctx.callerId, messageId);
            if (cachedBody) {
              fullMsg = {
                subject: cachedBody.subject,
                from: cachedBody.from,
                date: cachedBody.date,
                bodyText: cachedBody.bodyText,
              };
              fromCache = true;
              cachedSync = cachedBody.syncedAt;
            }
          }

          if (!fullMsg) {
            if (!token) {
              return {
                ok: false,
                publicNotice: `🔄 انتهت صلاحية الجلسة الخارجية من Google — اضغط [تحديث الاتصال](${accountUrl}) لقراءتها.`,
              };
            }
            return { ok: false, error: 'لم أجد هذه الرسالة في بريدك.' };
          }

          const numTag = Number.isInteger(requestedNum) && requestedNum >= 1 ? `#${requestedNum} · ` : '';
          const emailEmbed = new EmbedBuilder()
            .setColor(0x8b5cf6)
            .setTitle(`📧 ${numTag}${fullMsg.subject.slice(0, 220)}`)
            .addFields(
              { name: 'من', value: fullMsg.from.slice(0, 250), inline: true },
              { name: 'التاريخ', value: (fullMsg.date || '—').slice(0, 120), inline: true }
            )
            .setDescription(fullMsg.bodyText.slice(0, 3800) || '—')
            .setFooter({
              text: fromCache
                ? `نسخة محفوظة (${cachedSync ? new Date(cachedSync).toLocaleDateString('ar-EG') : 'سابقاً'})`
                : `Gmail · ${messageId}`,
            });

          if (!ctx.isDm) {
            privateDmEmbeds.push(emailEmbed);
            return {
              ok: true,
              sentToDm: true,
              publicNotice: `🔒 لحماية خصوصيتك، أرسلت لك تفاصيل الإيميل ${numTag ? `رقم ${requestedNum}` : ''} في **الخاص (DM)**.`,
            };
          }
          embeds.push(emailEmbed);
          return { ok: true, isDm: true, subject: fullMsg.subject };
        }

        const maxResults = Math.min(25, Math.max(1, Number(args.maxResults) || 10));
        const queryArg = typeof args.query === 'string' ? args.query : undefined;
        let emails: Array<{ id: string; subject: string; from: string; date: string; snippet: string }> = [];
        let usedCache = false;
        let syncedAt: string | null = null;

        if (token) {
          try {
            emails = await fetchLatestGmailMessages(token, maxResults, queryArg, ctx.callerId);
          } catch (err) {
            if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
              invalidateGoogleWorkspaceToken(ctx.callerId);
              token = null;
            } else {
              throw err;
            }
          }
        }

        if (!token) {
          const cached = getCachedGmailMessages(ctx.callerId, maxResults, queryArg);
          if (cached.messages.length > 0) {
            emails = cached.messages;
            usedCache = true;
            syncedAt = cached.syncedAt;
          } else {
            return {
              ok: false,
              publicNotice: `🔄 انتهت جلسة Gmail المؤقتة — اضغط [تجديد الاتصال](${accountUrl}) مرة واحدة.`,
            };
          }
        }

        if (emails.length === 0) {
          return { ok: true, count: 0, summary: '📭 لا توجد رسائل مطابقة في صندوق Gmail.' };
        }

        lastEmailListCache.set(ctx.callerId, emails);

        const perEmailEmbeds = emails.map((e, i) =>
          new EmbedBuilder()
            .setColor(0x6366f1)
            .setTitle(`📧 #${i + 1} · ${(e.subject || '(بدون عنوان)').slice(0, 220)}`)
            .addFields(
              { name: 'من', value: (e.from || '—').slice(0, 200), inline: true },
              { name: 'التاريخ', value: (e.date || '—').slice(0, 100), inline: true }
            )
            .setDescription((e.snippet || '—').slice(0, 1000))
            .setFooter({
              text: `لفتح هذه الرسالة اكتب: "افتح الايميل رقم ${i + 1}"${usedCache && syncedAt ? ' · محفوظة' : ''}`,
            })
        );

        // STRICT PRIVACY: NEVER show emails inside public servers — route strictly to Private DM!
        if (!ctx.isDm) {
          privateDmEmbeds.push(...perEmailEmbeds);
          return {
            ok: true,
            sentToDm: true,
            count: emails.length,
            publicNotice: `🔒 لحماية خصوصيتك، أرسلت لك آخر **${emails.length}** رسالة بريد (كل رسالة في إمبد مرقم) في **الخاص (DM)**.`,
          };
        }

        embeds.push(...perEmailEmbeds);
        return {
          ok: true,
          isDm: true,
          count: emails.length,
          fromCache: usedCache,
          summary: `📬 تفضل آخر **${emails.length}** رسالة (كل إيميل في إمبد مستقل — قل مثلاً "افتح الايميل رقم 10"):`,
        };
      }

      case 'check_calendar': {
        const gate = await ensureIdentityVerifiedOrChallenge(ctx, privateDmMessages);
        if (!gate.verified) {
          return { ok: false, needsVerification: true, publicNotice: gate.publicNotice };
        }
        const accountUrl = `${getAppBaseUrl()}/account`;
        const token = getGoogleWorkspaceToken(ctx.callerId);
        if (!token) {
          return {
            ok: false,
            publicNotice: `🔗 يرجى ربط أو تحديث Google Calendar من [صفحة الحساب](${accountUrl}).`,
          };
        }
        let events;
        try {
          events = await fetchUpcomingCalendarEvents(token, 5);
        } catch (err) {
          if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
            invalidateGoogleWorkspaceToken(ctx.callerId);
            return {
              ok: false,
              publicNotice: `🔄 انتهت جلسة Google Calendar من Google — اضغط [تحديث الجلسة](${accountUrl}) لمتابعة قراءة المواعيد.`,
            };
          }
          throw err;
        }
        const dmBody =
          events.length === 0
            ? '📅 لا توجد مواعيد قادمة مسجلة في Google Calendar.'
            : [
                '📅 **مواعيدك القادمة في Google Calendar:**',
                ...events.map((ev, i) => `\n**${i + 1}. ${ev.summary}**\nالوقت: ${ev.start}`),
              ].join('\n');
        if (ctx.isDm) {
          return { ok: true, isDm: true, count: events.length, dmSummary: dmBody };
        }
        privateDmMessages.push(dmBody);
        return {
          ok: true,
          sentViaDm: true,
          publicSafeSummary: `📅 لديك **${events.length}** مواعيد قادمة — أرسلت لك التفاصيل في **الخاص (DM)**.`,
        };
      }

      case 'search_drive': {
        const gate = await ensureIdentityVerifiedOrChallenge(ctx, privateDmMessages);
        if (!gate.verified) {
          return { ok: false, needsVerification: true, publicNotice: gate.publicNotice };
        }
        const accountUrl = `${getAppBaseUrl()}/account`;
        const token = getGoogleWorkspaceToken(ctx.callerId);
        if (!token) {
          return {
            ok: false,
            publicNotice: `🔗 يرجى ربط أو تحديث Google Drive من [صفحة الحساب](${accountUrl}).`,
          };
        }
        let files;
        try {
          files = await fetchDriveFiles(token, typeof args.query === 'string' ? args.query : undefined, 5);
        } catch (err) {
          if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
            invalidateGoogleWorkspaceToken(ctx.callerId);
            return {
              ok: false,
              publicNotice: `🔄 انتهت جلسة Google Drive من Google — اضغط [تحديث الجلسة](${accountUrl}) لتجديدها.`,
            };
          }
          throw err;
        }
        const dmBody =
          files.length === 0
            ? '📁 لم أجد ملفات مطابقة في Google Drive.'
            : [
                '📁 **ملفات Google Drive الخاصة بك:**',
                ...files.map((f, i) => `\n${i + 1}. **${f.name}** (${f.mimeType})`),
              ].join('\n');
        if (ctx.isDm) {
          return { ok: true, isDm: true, count: files.length, dmSummary: dmBody };
        }
        privateDmMessages.push(dmBody);
        return {
          ok: true,
          sentViaDm: true,
          publicSafeSummary: `📁 تم العثور على **${files.length}** ملفات — أرسلت قائمتها في **الخاص (DM)**.`,
        };
      }

      case 'manage_subscriptions': {
        const gate = await ensureIdentityVerifiedOrChallenge(ctx, privateDmMessages);
        if (!gate.verified) {
          return { ok: false, needsVerification: true, publicNotice: gate.publicNotice };
        }
        const action = String(args.action || 'list');

        if (action === 'scan_gmail') {
          const accountUrl = `${getAppBaseUrl()}/account`;
          const token = getGoogleWorkspaceToken(ctx.callerId);
          if (!token) {
            return {
              ok: false,
              publicNotice: `🔗 اربط حساب Google أولاً من [صفحة الحساب](${accountUrl}) حتى أتمكن من قراءة فواتير الاشتراكات من Gmail.`,
            };
          }
          let detected;
          try {
            detected = await detectSubscriptionsFromGmail(ctx.callerId, token);
          } catch (err) {
            if (err instanceof Error && err.message === 'GOOGLE_TOKEN_EXPIRED') {
              invalidateGoogleWorkspaceToken(ctx.callerId);
              return {
                ok: false,
                publicNotice: `🔄 انتهت صلاحية الجلسة الخارجية من Google — اضغط [تحديث الجلسة](${accountUrl}) ثم أعد الفحص.`,
              };
            }
            throw err;
          }
          const dmMsg =
            detected.length > 0
              ? `✅ تم اكتشاف وإضافة **${detected.length}** اشتراكات جديدة من فواتير Gmail:\n${detected
                  .map((s) => `- **${s.service_name}** (${s.price} ${s.currency})`)
                  .join('\n')}`
              : 'ℹ️ لم أجد فواتير اشتراكات جديدة في رسائل Gmail الأخيرة.';
          if (!ctx.isDm) privateDmMessages.push(dmMsg);
          return {
            ok: true,
            detectedCount: detected.length,
            summary: ctx.isDm ? dmMsg : '✅ فحصت فواتير الاشتراكات وأرسلت النتيجة إلى رسائلك الخاصة (DM).',
          };
        }

        if (action === 'list') {
          const subs = listUserSubscriptions(ctx.callerId);
          const dmMsg =
            subs.length === 0
              ? '💳 ليس لديك أي اشتراكات مسجلة بعد. قل لي مثلاً: "أضف اشتراك سبوتيفاي بـ 11 دولار شهرياً"!'
              : [
                  '💳 **قائمة اشتراكاتك الشخصية:**',
                  ...subs.map(
                    (s) =>
                      `- **#${s.id} ${s.service_name}** ${s.plan_name ? `(${s.plan_name})` : ''} — **${s.price} ${s.currency}** / ${s.billing_cycle} | الحالة: \`${s.status}\`${s.next_renewal_date ? ` | التجديد: ${s.next_renewal_date}` : ''}${s.auto_cancel_date ? ` | إيقاف تلقائي: ${s.auto_cancel_date}` : ''}${s.card_last4 ? ` | البطاقة: ${s.card_brand || 'Card'} •••• ${s.card_last4}` : ''}`
                  ),
                ].join('\n');
          if (!ctx.isDm) privateDmMessages.push(dmMsg);
          return {
            ok: true,
            count: subs.length,
            summary: ctx.isDm
              ? dmMsg
              : `💳 لديك **${subs.length}** اشتراكات مسجلة — أرسلت التفاصيل إلى **الخاص (DM)** (أرقام البطاقات تبقى مشفّرة ولا تظهر أبداً).`,
          };
        }

        if (action === 'add') {
          const serviceName = String(args.service_name || '').trim();
          if (!serviceName) {
            return {
              ok: false,
              missingFields: ['service_name'],
              error: 'اذكر لي اسم الاشتراك (مثل Spotify أو YouTube Premium) والسعر ودورة الدفع.',
            };
          }
          const sub = createUserSubscription(ctx.callerId, {
            service_name: serviceName,
            plan_name: typeof args.plan_name === 'string' ? args.plan_name : '',
            price: typeof args.price === 'number' ? args.price : 0,
            currency: typeof args.currency === 'string' ? args.currency : 'USD',
            billing_cycle:
              args.billing_cycle === 'yearly' || args.billing_cycle === 'weekly'
                ? args.billing_cycle
                : 'monthly',
            next_renewal_date:
              typeof args.next_renewal_date === 'string' ? args.next_renewal_date : '',
            auto_cancel_date:
              typeof args.auto_cancel_date === 'string' ? args.auto_cancel_date : '',
            cancel_url: typeof args.cancel_url === 'string' ? args.cancel_url : '',
            card_id: typeof args.card_id === 'number' ? args.card_id : null,
            notes: typeof args.notes === 'string' ? args.notes : '',
          });
          const dmMsg = `✅ تم حفظ اشتراك **${sub.service_name}** (${sub.price} ${sub.currency} / ${sub.billing_cycle})${sub.auto_cancel_date ? ` مع إيقاف تلقائي بتاريخ **${sub.auto_cancel_date}**` : ''}.`;
          if (!ctx.isDm) privateDmMessages.push(dmMsg);
          return {
            ok: true,
            subscription: sub,
            summary: ctx.isDm ? dmMsg : '✅ تم تسجيل الاشتراك وإرسال تفاصيله إلى رسائلك الخاصة (DM).',
          };
        }

        if (action === 'pause' || action === 'cancel' || action === 'update') {
          const idOrName =
            typeof args.subscription_id === 'number'
              ? args.subscription_id
              : String(args.service_name || '');
          const nextStatus =
            action === 'pause' ? 'paused' : action === 'cancel' ? 'cancelled' : undefined;
          const updated = updateUserSubscriptionByNameOrId(ctx.callerId, idOrName, {
            status: nextStatus,
            price: typeof args.price === 'number' ? args.price : undefined,
            plan_name: typeof args.plan_name === 'string' ? args.plan_name : undefined,
            next_renewal_date:
              typeof args.next_renewal_date === 'string' ? args.next_renewal_date : undefined,
            auto_cancel_date:
              typeof args.auto_cancel_date === 'string' ? args.auto_cancel_date : undefined,
            cancel_url: typeof args.cancel_url === 'string' ? args.cancel_url : undefined,
            card_id: typeof args.card_id === 'number' ? args.card_id : undefined,
            notes: typeof args.notes === 'string' ? args.notes : undefined,
          });
          if (!updated) return { ok: false, error: 'لم أجد هذا الاشتراك في قائمتك.' };
          const dmMsg = `✅ تم تحديث اشتراك **${updated.service_name}** — الحالة الآن: \`${updated.status}\`${updated.auto_cancel_date ? ` | إيقاف تلقائي: **${updated.auto_cancel_date}**` : ''}.`;
          if (!ctx.isDm) privateDmMessages.push(dmMsg);
          return { ok: true, summary: ctx.isDm ? dmMsg : '✅ تم تحديث الاشتراك وإرسال التأكيد للخاص (DM).' };
        }

        if (action === 'delete') {
          const id = Number(args.subscription_id);
          if (!Number.isInteger(id)) {
            return { ok: false, error: 'حدد رقم الاشتراك (ID) لحذفه.' };
          }
          const deleted = deleteUserSubscription(ctx.callerId, id);
          return deleted
            ? { ok: true, deletedId: id }
            : { ok: false, error: 'لم أجد الاشتراك المطلوب.' };
        }

        return { ok: false, error: 'إجراء غير معروف.' };
      }

      case 'list_payment_cards': {
        const cards = listPaymentCardsMasked(ctx.callerId);
        return {
          ok: true,
          count: cards.length,
          securityNote:
            'Full card numbers and CVV are encrypted and NEVER displayed. Only masked summaries are returned.',
          cards: cards.map((c) => ({
            id: c.id,
            label: c.label,
            brand: c.brand,
            masked: c.masked,
            exp: c.exp_month && c.exp_year ? `${String(c.exp_month).padStart(2, '0')}/${c.exp_year}` : '',
            autoBlockDate: c.auto_block_date,
            status: c.status,
          })),
        };
      }

      case 'set_card_auto_block': {
        const cardId = Number(args.card_id);
        if (!Number.isInteger(cardId) || cardId <= 0) {
          return { ok: false, error: 'حدد رقم البطاقة (ID) أولاً من قائمة البطاقات.' };
        }
        const updated = updatePaymentCard(ctx.callerId, cardId, {
          autoBlockDate: typeof args.auto_block_date === 'string' ? args.auto_block_date : undefined,
          status:
            args.status === 'active' || args.status === 'blocked' ? args.status : undefined,
        });
        if (!updated) return { ok: false, error: 'لم أجد هذه البطاقة في حسابك.' };
        return {
          ok: true,
          card: {
            id: updated.id,
            label: updated.label,
            masked: updated.masked,
            autoBlockDate: updated.auto_block_date,
            status: updated.status,
          },
          honestNotice:
            'سيتم إيقاف البطاقة والاشتراكات المرتبطة بها تلقائياً داخل سجل STAR VICE في هذا التاريخ وتنبيهك عبر الخاص؛ ولإيقاف السحب الفعلي من البنك يرجى تجميد البطاقة من تطبيق البنك/المتجر أيضاً.',
        };
      }

      case 'send_image_with_message': {
        const mode = String(args.mode || 'embed') as 'embed' | 'separate_image_and_text' | 'both';
        const imgUrl = isSafeHttpUrl(args.imageUrl)
          ? String(args.imageUrl).trim()
          : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url ||
            ctx.attachments?.[0]?.url ||
            '';
        if (!imgUrl) {
          return { ok: false, error: 'أرفق صورة مع رسالتك أو ضع رابط صورة مباشر (HTTPS).' };
        }
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 256) : '';
        const text = typeof args.text === 'string' ? args.text.trim().slice(0, 3800) : '';
        const embed = new EmbedBuilder().setColor(parseEmbedColor(args.color));
        if (title) embed.setTitle(title);
        if (text) embed.setDescription(text);
        if (mode === 'embed' || mode === 'both') embed.setImage(imgUrl);

        let targetCh: TextBasedChannel | null = null;
        let resolvedImgGuild = guild;
        if (typeof args.serverNameOrId === 'string' && args.serverNameOrId.trim()) {
          const sq = args.serverNameOrId.trim().toLowerCase();
          resolvedImgGuild =
            Array.from(ctx.client.guilds.cache.values()).find(
              (item) => item.id === sq || item.name.toLowerCase().includes(sq)
            ) ?? null;
        }
        if (resolvedImgGuild) {
          const resolvedImgCh = resolveToolTargetChannel(resolvedImgGuild, args.channelNameOrId, ctx, {
            requireText: true,
            allowDefaultPick: true,
            currentChannelFallback:
              !ctx.isDm && ctx.channel && resolvedImgGuild.channels.cache.has(ctx.channel.id)
                ? ctx.channel
                : null,
          });
          if (resolvedImgCh.error) return { ok: false, error: resolvedImgCh.error };
          if (resolvedImgCh.channel && 'send' in resolvedImgCh.channel) {
            targetCh = resolvedImgCh.channel as TextBasedChannel;
          }
        } else if (ctx.channel && 'send' in ctx.channel) {
          targetCh = ctx.channel;
        }
        if (!targetCh || !('send' in targetCh) || typeof targetCh.send !== 'function') {
          return { ok: false, error: 'لم أجد القناة المستهدفة لإرسال الصورة.' };
        }

        if (mode === 'separate_image_and_text') {
          embed.setImage(imgUrl);
        }

        if (targetCh.id === ctx.channel?.id && args.pin !== true) {
          embeds.push(embed);
          return { ok: true, mode, attachedToReply: true };
        }

        const msg = await targetCh.send({
          embeds: [embed],
          allowedMentions: { parse: [] },
        });
        if (targetCh.id === ctx.channel?.id) {
          extras.alreadyPostedToCurrentChannel = true;
        }
        if (args.pin === true && 'pin' in msg) {
          await msg.pin().catch(() => {});
        }
        return { ok: true, mode, messageId: msg.id, channelId: targetCh.id };
      }

      case 'configure_welcome_system': {
        if (!guild || !member) return { ok: false, error: 'نظام الترحيب متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'status');
        if (action === 'status') {
          const s = getGuildSettings(guild.id);
          return { ok: true, settings: s };
        }
        if (
          action !== 'test' &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **إدارة السيرفر (Manage Server)** لضبط نظام الترحيب.' };
        }
        if (action === 'disable') {
          updateGuildSettings(guild.id, { welcome_enabled: 0 });
          return { ok: true, welcomeEnabled: false };
        }
        if (action === 'test') {
          const ok = await sendWelcomeMessage(member);
          return ok
            ? { ok: true, tested: true }
            : { ok: false, error: 'تأكد من تفعيل الترحيب وتحديد روم الترحيب أولاً.' };
        }
        const resolvedWelcome = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedWelcome.error) return { ok: false, error: resolvedWelcome.error };
        const targetCh = resolvedWelcome.channel;
        const imgUrl = isSafeHttpUrl(args.imageUrl)
          ? String(args.imageUrl).trim()
          : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url || undefined;
        const deliveryRaw = String(args.delivery || '');
        const validDelivery =
          deliveryRaw === 'dm' || deliveryRaw === 'both' || deliveryRaw === 'channel'
            ? deliveryRaw
            : undefined;
        const updated = updateGuildSettings(guild.id, {
          welcome_enabled: 1,
          ...(targetCh ? { welcome_channel_id: targetCh.id } : {}),
          ...(typeof args.message === 'string' && args.message.trim()
            ? { welcome_message: args.message.trim().slice(0, 1200) }
            : {}),
          ...(typeof args.useEmbed === 'boolean' ? { welcome_embed: args.useEmbed ? 1 : 0 } : {}),
          ...(imgUrl ? { welcome_image_url: imgUrl } : {}),
          ...(validDelivery ? { welcome_delivery: validDelivery } : {}),
          ...(typeof args.mentionUser === 'boolean'
            ? { welcome_mention_user: args.mentionUser ? 1 : 0 }
            : {}),
        });
        return {
          ok: true,
          welcomeEnabled: true,
          channelId: updated.welcome_channel_id,
          delivery: updated.welcome_delivery,
          mentionUser: Boolean(updated.welcome_mention_user),
          message: updated.welcome_message,
          embed: Boolean(updated.welcome_embed),
        };
      }

      case 'setup_ticket_panel': {
        if (!guild || !member) return { ok: false, error: 'نظام التذاكر متاح داخل السيرفر فقط.' };
        if (
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **إدارة القنوات (Manage Channels)** لإنشاء نظام التذاكر.' };
        }
        const resolvedTicketCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedTicketCh.error) return { ok: false, error: resolvedTicketCh.error };
        const ch = resolvedTicketCh.channel;
        if (!ch || !('send' in ch)) return { ok: false, error: 'لم أجد القناة النصية للوحة التذاكر.' };
        const roleId =
          typeof args.supportRoleNameOrId === 'string' && args.supportRoleNameOrId.trim()
            ? findRoleInGuild(guild, args.supportRoleNameOrId.trim())?.id
            : undefined;
        const logChId =
          typeof args.logChannelNameOrId === 'string' && args.logChannelNameOrId.trim()
            ? findChannelInGuild(guild, args.logChannelNameOrId.trim())?.id
            : undefined;
        return await setupTicketPanel(guild, ch, {
          title: typeof args.title === 'string' ? args.title : undefined,
          description: typeof args.description === 'string' ? args.description : undefined,
          supportRoleId: roleId,
          logChannelId: logChId,
        });
      }

      case 'create_ticket': {
        if (!guild) return { ok: false, error: 'فتح التذاكر متاح داخل السيرفر فقط.' };
        return await createGuildTicket(
          guild,
          ctx.callerId,
          typeof args.reason === 'string' && args.reason.trim() ? args.reason.trim() : 'طلب مساعدة'
        );
      }

      case 'close_ticket': {
        if (!guild || !ctx.channel) return { ok: false, error: 'أمر إغلاق التذكرة يعمل داخل روم التذكرة فقط.' };
        return await closeGuildTicket(guild, ctx.channel.id, member);
      }

      case 'manage_auto_replies': {
        if (!guild || !member) return { ok: false, error: 'الردود التلقائية متاحة داخل السيرفر فقط.' };
        const action = String(args.action || 'list');
        if (action === 'list') {
          return { ok: true, autoReplies: listAutoReplies(guild.id) };
        }
        if (
          !member.permissions.has(PermissionFlagsBits.ManageMessages) &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Messages** أو **Manage Server** لتعديل الردود التلقائية.' };
        }
        if (action === 'add') {
          const trigger = String(args.trigger || '').trim();
          const response = String(args.response || '').trim();
          let imgUrl = isSafeHttpUrl(args.imageUrl)
            ? String(args.imageUrl).trim()
            : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url))?.url || '';

          let reactionEmoji = typeof args.reactionEmoji === 'string' ? args.reactionEmoji.trim() : '';
          const emojiSearchQuery = typeof args.emojiSearchQuery === 'string' ? args.emojiSearchQuery.trim() : '';

          if (!imgUrl && emojiSearchQuery && !args.autoUploadReactionEmoji) {
            const found = await searchEmojiGg(emojiSearchQuery, { limit: 1 });
            if (found[0]) imgUrl = found[0].image;
          }

          let uploadedTag: string | undefined;
          if ((args.autoUploadReactionEmoji || (!resolveEmojiForReact(guild, reactionEmoji) && emojiSearchQuery)) && (reactionEmoji || emojiSearchQuery)) {
            const uploadRes = await addEmojiToGuild(guild, {
              searchQuery: emojiSearchQuery || reactionEmoji,
              imageUrl: isSafeHttpUrl(args.imageUrl) ? String(args.imageUrl).trim() : undefined,
              reason: `Auto-reply reaction by ${ctx.callerUsername}`,
            });
            if (uploadRes.ok && uploadRes.emojiTag) {
              reactionEmoji = uploadRes.emojiTag;
              uploadedTag = uploadRes.emojiTag;
            }
          }

          if (!trigger || (!response && !imgUrl && !reactionEmoji)) {
            return { ok: false, error: 'حدد الكلمة المفتاحية وما يجب فعله (رد نصي أو صورة أو رياكشن إيموجي).' };
          }
          const row = addAutoReply({
            guildId: guild.id,
            triggerText: trigger,
            responseText: response,
            imageUrl: imgUrl,
            reactionEmoji,
            matchType:
              args.matchType === 'exact' || args.matchType === 'regex' ? args.matchType : 'contains',
            useEmbed: Boolean(args.useEmbed),
            embedTitle: typeof args.embedTitle === 'string' ? args.embedTitle : '',
            embedColor: typeof args.embedColor === 'string' ? args.embedColor : '',
            createdBy: ctx.callerId,
          });
          return { ok: true, autoReply: row, uploadedEmojiTag: uploadedTag };
        }
        if (action === 'remove') {
          const target = String(args.idOrTrigger || args.trigger || '').trim();
          if (!target) return { ok: false, error: 'حدد رقم أو كلمة الرد التلقائي لحذفه.' };
          const removed = removeAutoReply(guild.id, target);
          return removed ? { ok: true, removed: target } : { ok: false, error: 'لم أجد هذا الرد التلقائي.' };
        }
        return { ok: false, error: 'إجراء غير معروف.' };
      }

      case 'configure_level_system': {
        if (!guild || !member) return { ok: false, error: 'نظام اللفل متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'status');
        if (action === 'status') {
          return { ok: true, settings: getGuildSettings(guild.id), memberCount: guild.memberCount };
        }
        if (
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Server** لضبط نظام اللفل.' };
        }
        if (action === 'disable') {
          updateGuildSettings(guild.id, { level_enabled: 0 });
          return { ok: true, levelEnabled: false };
        }
        if (action === 'add_reward_role') {
          const lvl = Number(args.rewardLevel);
          const r = findRoleInGuild(guild, String(args.rewardRoleNameOrId || ''));
          if (!Number.isInteger(lvl) || lvl < 1 || !r) {
            return { ok: false, error: 'حدد رقم المستوى واسم الرتبة الموجودة في السيرفر.' };
          }
          const cur = getGuildSettings(guild.id);
          let arr: Array<{ level: number; roleId: string; roleName: string }> = [];
          try {
            arr = JSON.parse(cur.level_reward_roles_json || '[]');
          } catch {
            arr = [];
          }
          arr = arr.filter((x) => x.level !== lvl);
          arr.push({ level: lvl, roleId: r.id, roleName: r.name });
          arr.sort((a, b) => a.level - b.level);
          updateGuildSettings(guild.id, { level_reward_roles_json: JSON.stringify(arr), level_enabled: 1 });
          return { ok: true, rewardRoles: arr };
        }
        const announceCh =
          typeof args.announceChannelNameOrId === 'string' && args.announceChannelNameOrId.trim()
            ? findChannelInGuild(guild, args.announceChannelNameOrId.trim())?.id
            : undefined;
        const updated = updateGuildSettings(guild.id, {
          level_enabled: 1,
          ...(args.mode === 'fixed' || args.mode === 'dynamic' ? { level_mode: args.mode } : {}),
          ...(typeof args.baseXp === 'number' ? { level_base_xp: args.baseXp } : {}),
          ...(announceCh ? { level_announce_channel_id: announceCh } : {}),
        });
        return {
          ok: true,
          levelEnabled: true,
          mode: updated.level_mode,
          baseXp: updated.level_base_xp,
          memberCount: guild.memberCount,
        };
      }

      case 'get_level_rank': {
        if (!guild) return { ok: false, error: 'عرض اللفل متاح داخل السيرفر فقط.' };
        if (args.showLeaderboard) {
          const top = getGuildLeaderboard(guild.id, 10);
          const enriched = await Promise.all(
            top.map(async (row, idx) => {
              const p = getOrCreateUserPersona(row.user_id);
              const u = p.preferredName || (await ctx.client.users.fetch(row.user_id).catch(() => null))?.username || 'عضو';
              return { rank: idx + 1, name: u, level: row.level, xp: row.xp, messages: row.messages_count };
            })
          );
          return { ok: true, leaderboard: enriched };
        }
        const targetId =
          (await resolveMemberId(guild, String(args.targetUserId || ''), ctx.mentionedUserIds)) ??
          ctx.callerId;
        const info = getUserLevelInfo(guild, targetId);
        const targetPersona = getOrCreateUserPersona(targetId);
        return { ok: true, user: targetPersona.preferredName || 'عضو', ...info };
      }

      case 'log_missing_capability': {
        db.prepare(
          `INSERT INTO bot_capability_requests (
             discord_user_id, discord_username, guild_id, user_request, missing_capability, suggested_spec, status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
        ).run(
          ctx.callerId,
          ctx.callerUsername,
          guild?.id || 'DM',
          String(args.user_request || '').slice(0, 500),
          String(args.missing_capability || '').slice(0, 300),
          String(args.suggested_spec || '').slice(0, 1000),
          new Date().toISOString()
        );
        return {
          ok: true,
          logged: true,
          message:
            'تم تسجيل هذا الطلب في قائمة التطوير الذاتي بلوحة التحكم (Admin -> طلبات تطوير البوت) ليقوم المطور بتحديث الكود وإضافة هذه الميزة.',
        };
      }

      case 'save_learned_rule': {
        if (guild && !member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
          return { ok: false, error: 'تحتاج صلاحية Manage Server لتعليم البوت قواعد دائمة جديدة.' };
        }
        db.prepare(
          `INSERT INTO bot_learned_skills (trigger_phrase, instruction, created_by, created_at)
           VALUES (?, ?, ?, ?)`
        ).run(
          String(args.trigger_phrase || '').slice(0, 200),
          String(args.instruction || '').slice(0, 600),
          ctx.callerUsername,
          new Date().toISOString()
        );
        return { ok: true, learned: true };
      }

      case 'set_news_room': {
        if (!guild || !member) return { ok: false, error: 'هذا الإجراء متاح داخل السيرفر فقط.' };
        if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **إدارة السيرفر (Manage Server)** لتحديد روم الأخبار.',
          };
        }
        const resolvedNewsCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
        });
        if (resolvedNewsCh.error) return { ok: false, error: resolvedNewsCh.error };
        const selected =
          resolvedNewsCh.channel && 'guild' in resolvedNewsCh.channel
            ? guild.channels.cache.get(resolvedNewsCh.channel.id) ?? null
            : null;
        if (
          !selected ||
          (selected.type !== ChannelType.GuildText && selected.type !== ChannelType.GuildAnnouncement)
        ) {
          return { ok: false, error: 'يرجى تحديد قناة نصية أو قناة إعلانات صالحة.' };
        }
        updateDiscordSettings({
          channelId: selected.id,
          enabled: true,
        });
        const ensuredRole = await ensureDiscordNewsRole(selected.id);
        db.prepare(
          `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
           VALUES ('discord_setroom', 'completed', ?, 0, 0, 1, 0, ?)`
        ).run(
          `تم تحديث روم الأخبار عبر المحادثة إلى #${selected.name} (${selected.id})`,
          new Date().toISOString()
        );
        const sampleShort = buildShortArticleUrl('sample', 'demo01');
        return {
          ok: true,
          channelId: selected.id,
          channelName: selected.name,
          roleId: ensuredRole?.roleId || null,
          roleName: ensuredRole?.roleName || getDiscordRoleName(),
          roleCreated: Boolean(ensuredRole?.created),
          previewSample: formatDiscordNewsMessage('🎮 عنوان الخبر الرسمي المختصر', sampleShort, {
            includeMention: true,
            roleId: ensuredRole?.roleId,
            roleName: ensuredRole?.roleName || getDiscordRoleName(),
          }),
        };
      }

      case 'toggle_news_role': {
        if (!guild || !member) return { ok: false, error: 'هذا الإجراء متاح داخل السيرفر فقط.' };
        const status = getDiscordStatus();
        const roleName = getDiscordRoleName();
        let role = status.roleId
          ? guild.roles.cache.get(status.roleId) ??
            (await guild.roles.fetch(status.roleId).catch(() => null))
          : null;

        if (!role) {
          role =
            guild.roles.cache.find(
              (r) =>
                r.name.trim().toLowerCase() === roleName.toLowerCase() ||
                r.name.trim().toLowerCase() === 'rockstar news'
            ) ?? null;
        }

        if (!role) {
          role = await guild.roles.create({
            name: roleName,
            color: 0x9333ea,
            mentionable: true,
            permissions: [],
            reason: 'STAR VICE Gaming & Rockstar notification role',
          });
          updateDiscordSettings({ roleId: role.id, roleName: role.name });
        }

        const action = args.action === 'join' || args.action === 'leave' ? args.action : 'toggle';
        const hasRole = member.roles.cache.has(role.id);
        if (action === 'leave' || (action === 'toggle' && hasRole)) {
          await member.roles.remove(role.id);
          return { ok: true, subscribed: false, roleId: role.id, roleName: role.name };
        }
        await member.roles.add(role.id);
        return { ok: true, subscribed: true, roleId: role.id, roleName: role.name };
      }

      case 'configure_server_profile': {
        if (!guild || !member) return { ok: false, error: 'تخصيص بروفايل السيرفر متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'configure');
        if (action === 'status') {
          const s = getGuildSettings(guild.id);
          return {
            ok: true,
            serverName: guild.name,
            botNickname: s.bot_nickname || guild.members.me?.displayName || 'Tiro',
            serverBio: s.server_profile_bio,
            serverTone: s.server_tone,
            serverInstructions: s.server_instructions,
            accentColor: s.server_accent_color,
          };
        }
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **إدارة السيرفر (Manage Server)** لتخصيص بروفايل السيرفر.' };
        }
        const patch: Record<string, string> = {};
        if (typeof args.botNickname === 'string') patch.bot_nickname = args.botNickname;
        if (typeof args.serverBio === 'string') patch.server_profile_bio = args.serverBio;
        if (typeof args.serverTone === 'string') patch.server_tone = args.serverTone;
        if (typeof args.serverInstructions === 'string') patch.server_instructions = args.serverInstructions;
        if (typeof args.accentColor === 'string') patch.server_accent_color = args.accentColor;

        const updated = updateGuildSettings(guild.id, patch);
        if (typeof args.botNickname === 'string' && guild.members.me) {
          await guild.members.me.setNickname(args.botNickname.trim() || null).catch(() => {});
        }
        return {
          ok: true,
          serverName: guild.name,
          botNickname: updated.bot_nickname,
          serverBio: updated.server_profile_bio,
          serverTone: updated.server_tone,
          accentColor: updated.server_accent_color,
        };
      }

      case 'configure_protection': {
        if (!guild || !member) return { ok: false, error: 'إعدادات الحماية متاحة داخل السيرفر فقط.' };
        const action = String(args.action || 'status');
        if (action === 'status') {
          const s = getGuildSettings(guild.id);
          return {
            ok: true,
            modEnabled: Boolean(s.mod_enabled),
            profanityEnabled: Boolean(s.mod_profanity_enabled),
            antiSpamEnabled: Boolean(s.mod_anti_spam_enabled),
            antiLinksEnabled: Boolean(s.mod_anti_links_enabled),
            muteMinutes: s.mod_mute_minutes,
            maxWarnings: s.mod_max_warnings,
            logChannelId: s.mod_log_channel_id || s.message_log_channel_id || s.ticket_log_channel_id || null,
          };
        }
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageMessages) &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Messages** أو **Manage Server** لتعديل الحماية.' };
        }

        if (action === 'enable_all') {
          const updated = updateGuildSettings(guild.id, {
            mod_enabled: 1,
            mod_profanity_enabled: 1,
            mod_anti_spam_enabled: 1,
            mod_anti_links_enabled: 1,
          });
          return {
            ok: true,
            modEnabled: true,
            profanityEnabled: true,
            antiSpamEnabled: true,
            antiLinksEnabled: true,
            muteMinutes: updated.mod_mute_minutes,
            maxWarnings: updated.mod_max_warnings,
          };
        }

        if (action === 'disable_all') {
          updateGuildSettings(guild.id, {
            mod_enabled: 0,
            mod_profanity_enabled: 0,
            mod_anti_spam_enabled: 0,
            mod_anti_links_enabled: 0,
          });
          return { ok: true, modEnabled: false };
        }

        const logChId =
          typeof args.logChannelNameOrId === 'string' && args.logChannelNameOrId.trim()
            ? findChannelInGuild(guild, args.logChannelNameOrId.trim())?.id
            : undefined;
        const cur = getGuildSettings(guild.id);
        const nextProf =
          typeof args.profanityEnabled === 'boolean'
            ? (args.profanityEnabled ? 1 : 0)
            : cur.mod_profanity_enabled;
        const nextSpam =
          typeof args.antiSpamEnabled === 'boolean'
            ? (args.antiSpamEnabled ? 1 : 0)
            : cur.mod_anti_spam_enabled;
        const nextLinks =
          typeof args.antiLinksEnabled === 'boolean'
            ? (args.antiLinksEnabled ? 1 : 0)
            : cur.mod_anti_links_enabled;
        const anySubEnabled = nextProf === 1 || nextSpam === 1 || nextLinks === 1;
        const syncAll = args.syncAllLogs !== false;

        const updated = updateGuildSettings(guild.id, {
          mod_enabled: anySubEnabled ? 1 : 0,
          mod_profanity_enabled: nextProf,
          mod_anti_spam_enabled: nextSpam,
          mod_anti_links_enabled: nextLinks,
          ...(typeof args.muteMinutes === 'number' ? { mod_mute_minutes: args.muteMinutes } : {}),
          ...(typeof args.maxWarnings === 'number' ? { mod_max_warnings: args.maxWarnings } : {}),
          ...(typeof args.customBadWords === 'string'
            ? { mod_custom_bad_words: args.customBadWords }
            : {}),
          ...(logChId
            ? syncAll
              ? {
                  mod_log_channel_id: logChId,
                  message_log_channel_id: logChId,
                  ticket_log_channel_id: logChId,
                }
              : { mod_log_channel_id: logChId }
            : {}),
        });
        return {
          ok: true,
          modEnabled: Boolean(updated.mod_enabled),
          profanityEnabled: Boolean(updated.mod_profanity_enabled),
          antiSpamEnabled: Boolean(updated.mod_anti_spam_enabled),
          antiLinksEnabled: Boolean(updated.mod_anti_links_enabled),
          muteMinutes: updated.mod_mute_minutes,
          maxWarnings: updated.mod_max_warnings,
          logChannelId: updated.mod_log_channel_id || null,
        };
      }

      case 'invite_discord_bot': {
        const raw = String(args.botNameOrId || '').trim();
        if (!raw) return { ok: false, error: 'اذكر اسم البوت أو معرّف الـ Client ID حقه.' };

        const guildQuery = guild ? `&guild_id=${encodeURIComponent(guild.id)}` : '';
        const explicitId = extractSnowflake(raw);
        if (explicitId) {
          const url = `https://discord.com/oauth2/authorize?client_id=${explicitId}&permissions=8${guildQuery}&scope=bot%20applications.commands`;
          return {
            ok: true,
            botName: raw,
            clientId: explicitId,
            inviteUrl: url,
            markdownLink: `[إضافة البوت إلى السيرفر](${url})`,
            note: 'ملاحظة: ديسكورد يتطلب ضغطة تفويض واحدة من مالك/أدمن السيرفر لأسباب أمنية.',
          };
        }

        const needle = raw.toLowerCase();
        const found = POPULAR_DISCORD_BOTS.find((b) =>
          b.keys.some((k) => needle.includes(k) || k.includes(needle))
        );
        if (found) {
          const url = `https://discord.com/oauth2/authorize?client_id=${found.clientId}&permissions=${found.permissions}${guildQuery}&scope=bot%20applications.commands`;
          return {
            ok: true,
            botName: found.name,
            category: found.category,
            clientId: found.clientId,
            inviteUrl: url,
            markdownLink: `[إضافة ${found.name} إلى السيرفر](${url})`,
            note: 'اضغط على الرابط لتفويض دخول البوت للسيرفر مباشرة.',
          };
        }

        const directoryUrl = `https://discord.com/application-directory?q=${encodeURIComponent(raw)}`;
        return {
          ok: true,
          botName: raw,
          directoryUrl,
          markdownLink: `[البحث عن ${raw} في دليل بوتات ديسكورد الرسمي](${directoryUrl})`,
          note: 'إذا عندك الـ Application ID للبوت أعطني إياه وبولّد لك رابط الإضافة المباشر فوراً.',
        };
      }

      case 'voice_conversation': {
        if (!guild) return { ok: false, error: 'المحادثة الصوتية متاحة داخل السيرفر فقط.' };
        const action = String(args.action || 'enable');
        if (action === 'enable' || action === 'disable') {
          const enabled = action === 'enable';
          const ok = setVoiceChatMode(guild.id, enabled);
          return ok
            ? {
                ok: true,
                voiceChatEnabled: enabled,
                message: enabled
                  ? 'تم تفعيل المحادثة الصوتية التلقائية عند عدم تشغيل الصوت.'
                  : 'تم إيقاف المحادثة الصوتية التلقائية.',
              }
            : { ok: false, error: 'يجب أن يكون البوت متصلاً بغرفة صوتية أولاً.' };
        }
        if (action === 'speak') {
          const text = String(args.text || '').trim();
          if (!text) return { ok: false, error: 'اكتب الجملة المطلوب نطقها.' };
          const session = await ensureVoiceSessionForGuild(guild);
          if (!session) {
            return { ok: false, error: 'البوت غير موجود في غرفة صوتية حالياً. اطلب مني دخول الروم الصوتي أولاً.' };
          }
          const res = await speakTextInVoiceGuild(guild.id, text, { allowDuringPlayback: true });
          return res.ok
            ? { ok: true, spoke: true }
            : { ok: false, error: res.error || 'تعذر النطق داخل الغرفة الصوتية.' };
        }
        return { ok: false, error: 'إجراء صوتي غير معروف.' };
      }

      case 'generate_image': {
        const prompt = String(args.prompt || '').trim();
        if (!prompt) return { ok: false, error: 'اكتب وصفاً للصورة المطلوب تصميمها.' };
        const aspect = args.aspect === 'banner' ? 'banner' : 'square';
        const gen = await generateCustomImagePng(prompt, {
          userId: ctx.callerId,
          guildId: guild?.id || null,
          aspect,
        });
        if (!gen.ok || !gen.artifact) {
          return { ok: false, error: gen.error || 'تعذر توليد الصورة.' };
        }
        const art = gen.artifact;

        let iconApplied = false;
        let iconNote = '';
        if (args.applyAsServerIcon === true && guild && member) {
          const canManage =
            guild.ownerId === member.id ||
            member.permissions.has(PermissionFlagsBits.ManageGuild) ||
            member.permissions.has(PermissionFlagsBits.Administrator);
          const me = guild.members.me;
          if (!canManage) {
            iconNote = 'صنعت الصورة لكن ما عندك صلاحية Manage Server لتعيينها كأيقونة السيرفر.';
          } else if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) {
            iconNote = 'صنعت الصورة لكن البوت يفتقد صلاحية Manage Server لتعيين أيقونة السيرفر.';
          } else {
            await guild.setIcon(art.buffer, `AI icon by ${ctx.callerUsername}`);
            iconApplied = true;
          }
        }

        const eb = new EmbedBuilder()
          .setColor(0x8b5cf6)
          .setTitle(iconApplied ? '🎨 تم التصميم وتعيينها كصورة السيرفر' : '🎨 تصميم تيرو الإبداعي')
          .setDescription(prompt.slice(0, 300))
          .setImage(`attachment://${art.filename}`)
          .setTimestamp();

        let targetCh: ReturnType<typeof smartFindChannel> = null;
        if (guild) {
          const resolvedGenCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
          });
          if (resolvedGenCh.error) return { ok: false, error: resolvedGenCh.error };
          if (resolvedGenCh.explicitRequested && resolvedGenCh.channel && 'send' in resolvedGenCh.channel) {
            targetCh = resolvedGenCh.channel as ReturnType<typeof smartFindChannel>;
          }
        }
        if (targetCh && targetCh.isTextBased() && 'send' in targetCh && targetCh.id !== ctx.channel?.id) {
          await targetCh.send({
            embeds: [eb],
            files: [{ attachment: art.buffer, name: art.filename }],
            allowedMentions: { parse: [] },
          });
          return { ok: true, postedChannelId: targetCh.id, iconApplied, iconNote: iconNote || undefined };
        }

        extras.files.push({ attachment: art.buffer, name: art.filename });
        embeds.push(eb);
        return { ok: true, generatedFilename: art.filename, iconApplied, iconNote: iconNote || undefined };
      }

      case 'update_server_appearance': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Server أو Administrator لتعديل اسم أو صورة السيرفر.' };
        }
        const me = guild.members.me;
        if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) {
          return { ok: false, error: 'البوت يفتقد صلاحية **Manage Server** لتعديل مظهر السيرفر.' };
        }

        const changed: string[] = [];
        const newName = typeof args.serverName === 'string' ? args.serverName.trim().slice(0, 100) : '';
        if (newName) {
          await guild.setName(newName, `Renamed by ${ctx.callerUsername}`);
          changed.push(`اسم السيرفر: ${newName}`);
        }

        const rawSource =
          (typeof args.sourceUrlOrInvite === 'string' && args.sourceUrlOrInvite.trim()) ||
          (typeof args.iconUrl === 'string' && args.iconUrl.trim()) ||
          '';

        const useLastGen = args.useLastGeneratedIcon === true;

        if (rawSource || useLastGen || (ctx.attachments && ctx.attachments.length > 0)) {
          const imgRes = await resolveImageBufferFromSource({
            source: rawSource,
            attachments: ctx.attachments,
            callerId: ctx.callerId,
            guild,
            client: ctx.client,
            useLastGenerated: useLastGen,
          });

          if (!imgRes.ok || !imgRes.buffer) {
            return { ok: false, error: imgRes.error || 'تعذر استخراج صورة صالحة للأيقونة.' };
          }

          const prevIconUrl = guild.iconURL({ size: 1024, extension: 'png' });
          if (prevIconUrl) {
            recordImageHistory('server_icon', guild.id, prevIconUrl, 'صورة السيرفر السابقة', ctx.callerUsername);
          }

          try {
            await guild.setIcon(imgRes.buffer, `Icon updated by ${ctx.callerUsername} from ${imgRes.description}`);
            changed.push(`تم تعيين صورة السيرفر بنجاح من ${imgRes.description}`);
            const newIconData = imgRes.url || `data:image/png;base64,${imgRes.buffer.toString('base64')}`;
            recordImageHistory('server_icon', guild.id, newIconData, `صورة السيرفر الجديدة (${imgRes.description})`, ctx.callerUsername);
          } catch (err) {
            return {
              ok: false,
              error: `فشل تعيين صورة السيرفر في ديسكورد: ${err instanceof Error ? err.message : String(err)}`,
            };
          }

          if (args.applyToBotProfile === true) {
            const botAvatarRes = await setGlobalBotAvatar(imgRes.buffer, ctx.callerUsername);
            if (botAvatarRes.ok) {
              changed.push('تم أيضاً تحديث صورة بروفايل تيرو العامة');
            }
          }
        }

        if (changed.length === 0) {
          return { ok: false, error: 'حدد اسم السيرفر الجديد أو الصورة المطلوبة.' };
        }
        return { ok: true, changes: changed };
      }

      case 'update_bot_global_profile': {
        const isMaster = isCallerBotMaster(ctx.callerId);
        const isAdmin =
          member?.permissions.has(PermissionFlagsBits.Administrator) ||
          (guild && guild.ownerId === member?.id);
        if (!isMaster && !isAdmin) {
          return {
            ok: false,
            error: 'تعديل بروفايل البوت العام مخصص لمطور البوت أو المشرف العام فقط.',
          };
        }

        const changes: string[] = [];
        const rawSource = typeof args.avatarSource === 'string' ? args.avatarSource.trim() : '';
        const useLastGen = args.useLastGeneratedImage === true;

        if (rawSource || useLastGen || (ctx.attachments && ctx.attachments.length > 0)) {
          const imgRes = await resolveImageBufferFromSource({
            source: rawSource,
            attachments: ctx.attachments,
            callerId: ctx.callerId,
            guild,
            client: ctx.client,
            useLastGenerated: useLastGen,
          });

          if (!imgRes.ok || !imgRes.buffer) {
            return { ok: false, error: imgRes.error || 'تعذر استخراج صورة صالحة لتحديث بروفايل البوت.' };
          }

          const botAvatarRes = await setGlobalBotAvatar(imgRes.buffer, ctx.callerUsername);
          if (!botAvatarRes.ok) {
            return { ok: false, error: botAvatarRes.error };
          }
          changes.push(`تم تحديث صورة بروفايل تيرو بنجاح من ${imgRes.description} 🖼️`);
        }

        if (typeof args.botUsername === 'string' && args.botUsername.trim()) {
          const res = await updateGlobalBotIdentity({ username: args.botUsername.trim() });
          if (!res.ok) {
            return { ok: false, error: res.error };
          }
          changes.push(`تم تغيير اسم البوت إلى: "${args.botUsername.trim()}"`);
        }

        if (typeof args.botBio === 'string' && args.botBio.trim()) {
          const res = await updateGlobalBotIdentity({ bio: args.botBio.trim() });
          if (!res.ok) {
            return { ok: false, error: res.error };
          }
          changes.push(`تم تحديث بايو البوت إلى: "${args.botBio.trim()}"`);
        }

        if (changes.length === 0) {
          return { ok: false, error: 'يرجى تحديد الصورة المطلوبة، أو الاسم، أو البايو الجديد.' };
        }
        return { ok: true, changes };
      }

      case 'edit_bot_message': {
        const rawNewContent = typeof args.newContent === 'string' ? args.newContent.trim() : '';
        if (!rawNewContent) {
          return { ok: false, error: 'يرجى تقديم النص الجديد للرسالة بعد التعديل.' };
        }

        // Strict profanity check ("بدون كلام بذيء")
        const profCheck = checkProfanity(rawNewContent);
        if (profCheck.isProfane) {
          return {
            ok: false,
            error: 'لا يمكن تعديل الرسالة لأن النص الجديد يحتوي على كلام بذيء أو غير لائق.',
          };
        }

        const isMaster = isCallerBotMaster(ctx.callerId);
        const isAdmin = Boolean(
          member?.permissions.has(PermissionFlagsBits.Administrator) ||
          member?.permissions.has(PermissionFlagsBits.ManageMessages) ||
          (guild && guild.ownerId === member?.id)
        );

        // 1. Editing a private direct message (DM) previously sent
        if (args.isDm === true || args.targetUserId) {
          let targetUserId: string | null = args.targetUserId ? extractSnowflake(String(args.targetUserId)) : null;
          if (!targetUserId && args.targetUserId && guild) {
            const matched = await smartFindMember(guild, String(args.targetUserId));
            targetUserId = matched?.id ?? null;
          }
          const dmRecord = getLatestSentDm(ctx.callerId, targetUserId);
          if (!dmRecord) {
            return {
              ok: false,
              error: 'لم أجد رسالة خاصة مسجلة تم إرسالها من قبلك لهذا المستخدم لتعديلها.',
            };
          }

          if (dmRecord.sender_user_id !== ctx.callerId && !isMaster) {
            return {
              ok: false,
              error: 'لا يمكنك تعديل رسالة خاصة أرسلها شخص آخر.',
            };
          }

          try {
            const recipientUser = await ctx.client.users.fetch(dmRecord.target_user_id);
            const dmChannel = await recipientUser.createDM();
            const targetDmMsg = await dmChannel.messages.fetch(dmRecord.message_id);
            await targetDmMsg.edit({
              content: rawNewContent.slice(0, 1950),
              allowedMentions: { parse: [] },
            });
            updateSentDmRecord(dmRecord.message_id, rawNewContent.slice(0, 1950));
            return {
              ok: true,
              message: `✅ تم تعديل الرسالة الخاصة المرسلة إلى @${recipientUser.username} بالرسالة الجديدة بنجاح!`,
            };
          } catch (err) {
            return {
              ok: false,
              error: `تعذر تعديل الرسالة في الخاص: ${err instanceof Error ? err.message : String(err)}`,
            };
          }
        }

        // 2. Editing a message in the server channel
        if (!ctx.channel || !('messages' in ctx.channel) || typeof ctx.channel.messages?.fetch !== 'function') {
          return { ok: false, error: 'هذا الروم لا يدعم تعديل الرسائل.' };
        }

        let targetMsg: Message | null = null;
        if (typeof args.targetMessageId === 'string' && args.targetMessageId.trim()) {
          const mid = extractSnowflake(args.targetMessageId.trim());
          if (mid) {
            targetMsg = await ctx.channel.messages.fetch(mid).catch(() => null);
          }
        } else if (ctx.referencedMessageId) {
          targetMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
        }

        if (!targetMsg) {
          const recent = await ctx.channel.messages.fetch({ limit: 25 }).catch(() => null);
          if (recent) {
            targetMsg = recent.find((m) => m.author.id === ctx.client.user?.id) || null;
          }
        }

        if (!targetMsg) {
          return {
            ok: false,
            error: 'لم أتمكن من العثور على رسالة خاصة بي لتعديلها. يرجى الرد على الرسالة المطلوبة.',
          };
        }

        if (targetMsg.author.id !== ctx.client.user?.id) {
          return {
            ok: false,
            error: 'لا يمكنني سوى تعديل رسائلي الخاصة التي أرسلتها أنا.',
          };
        }

        // Verify rightness & legitimacy ("مش اي شخص يقله عدل رسالتك يعدلها الى اذا كان الشخص محق فلموضوع")
        let finalEditedContent = rawNewContent;
        let wasCorrectedByMember = false;
        if (!isMaster && !isAdmin) {
          const lowerNew = rawNewContent.toLowerCase();
          const attemptsToClaimCreator = /(?:صانعي|مالكي|سيدي|أنا\s*صنعتك|أنا\s*مالكك|my\s*creator|my\s*owner)/i.test(lowerNew);
          if (attemptsToClaimCreator) {
            return {
              ok: false,
              error: 'عذراً، لا يمكن قبول هذا التعديل لأنه يتعارض مع هوية البوت وصانعه الحقيقي.',
            };
          }

          if (rawNewContent === targetMsg.content) {
            return { ok: false, error: 'الرسالة مطابقة بالفعل ولا تحتاج تعديلاً.' };
          }

          // Gather recent channel context so AI judge checks accurately whether the caller is right
          const ctxMsgs = await ctx.channel.messages.fetch({ limit: 8 }).catch(() => null);
          const recentContextLines = ctxMsgs
            ? Array.from(ctxMsgs.values())
                .reverse()
                .map((m) => `${m.author.username}: ${m.content.slice(0, 220)}`)
            : [];

          const verification = await verifyMessageCorrectionWithAi({
            originalMessage: targetMsg.content,
            proposedNewContent: rawNewContent,
            correctionReason: typeof args.correctionReason === 'string' ? args.correctionReason.trim() : undefined,
            recentContextLines,
            callerName: ctx.callerUsername,
          });

          if (!verification.approved) {
            return {
              ok: false,
              error: `بعد المراجعة، لم أعدّل الرسالة: ${verification.reasonAr}`,
            };
          }

          const refined = verification.refinedContent || rawNewContent;
          if (checkProfanity(refined).isProfane) {
            return {
              ok: false,
              error: 'لا يمكن تعديل الرسالة لأن النص المقترح يحتوي على كلام غير لائق.',
            };
          }
          finalEditedContent = refined;
          wasCorrectedByMember = true;
        }

        const editedBody = wasCorrectedByMember
          ? `${finalEditedContent.slice(0, 1900)}\n*(تم التصحيح)*`
          : finalEditedContent.slice(0, 1950);

        try {
          await targetMsg.edit({
            content: editedBody,
            allowedMentions: { parse: [] },
          });
          return {
            ok: true,
            message: `✅ تم تعديل رسالتي وتصحيحها بنجاح${args.correctionReason ? ` (${args.correctionReason})` : ''}! ✍️`,
          };
        } catch (err) {
          return {
            ok: false,
            error: `تعذر تعديل الرسالة: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }

      case 'revert_image': {
        const target = args.target === 'bot_global_avatar' ? 'bot_global_avatar' : 'server_icon';
        const direction = args.direction === 'newest' ? 'newest' : 'previous';

        if (target === 'server_icon') {
          if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
          const isMaster = isCallerBotMaster(ctx.callerId);
          if (
            !isMaster &&
            guild.ownerId !== member.id &&
            !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
            !member.permissions.has(PermissionFlagsBits.Administrator)
          ) {
            return { ok: false, error: 'تحتاج صلاحية Manage Server أو Administrator لتغيير صورة السيرفر.' };
          }

          const record = getRevertImageTarget('server_icon', guild.id, direction);

          if (!record || !record.image_data) {
            return { ok: false, error: 'لا توجد صورة محفوظة في سجل السيرفر للاسترجاع.' };
          }

          try {
            let buf: Buffer;
            if (record.image_data.startsWith('data:image/')) {
              const base64Data = record.image_data.split(',')[1];
              buf = Buffer.from(base64Data, 'base64');
            } else {
              const res = await fetch(record.image_data);
              if (!res.ok) throw new Error('تعذر تحميل الصورة من الرابط المحفوظ.');
              buf = Buffer.from(await res.arrayBuffer());
            }
            await guild.setIcon(buf, `Reverted (${direction}) by ${ctx.callerUsername}`);
            return {
              ok: true,
              message: `🔄 تم بنجاح استرجاع صورة السيرفر ${direction === 'newest' ? 'الجديدة' : 'السابقة'} (${record.description || (direction === 'newest' ? 'الأحدث' : 'القديمة')})!`,
            };
          } catch (err) {
            return {
              ok: false,
              error: `فشل استرجاع صورة السيرفر: ${err instanceof Error ? err.message : String(err)}`,
            };
          }
        } else {
          // target === 'bot_global_avatar'
          const isMaster = isCallerBotMaster(ctx.callerId);
          const isAdmin =
            Boolean(member?.permissions.has(PermissionFlagsBits.Administrator)) ||
            (guild && guild.ownerId === member?.id);

          if (!isMaster && !isAdmin) {
            return {
              ok: false,
              error: 'استرجاع بروفايل البوت العام مخصص لمطور البوت أو المشرف العام فقط.',
            };
          }

          const record = getRevertImageTarget('bot_global_avatar', 'global', direction);

          if (!record || !record.image_data) {
            return { ok: false, error: 'لا توجد صورة محفوظة في سجل بروفايل البوت للاسترجاع.' };
          }

          try {
            let buf: Buffer;
            if (record.image_data.startsWith('data:image/')) {
              const base64Data = record.image_data.split(',')[1];
              buf = Buffer.from(base64Data, 'base64');
            } else {
              const res = await fetch(record.image_data);
              if (!res.ok) throw new Error('تعذر تحميل الصورة من الرابط المحفوظ.');
              buf = Buffer.from(await res.arrayBuffer());
            }
            // skipHistory=true so reverting never overwrites or loses the newest image entry
            const avatarRes = await setGlobalBotAvatar(buf, ctx.callerUsername, { skipHistory: true });
            if (!avatarRes.ok) {
              return { ok: false, error: avatarRes.error };
            }
            return {
              ok: true,
              message: `🔄 تم بنجاح استرجاع صورة بروفايل تيرو ${direction === 'newest' ? 'الجديدة' : 'السابقة'} (${record.description || (direction === 'newest' ? 'الأحدث' : 'القديمة')})!`,
            };
          } catch (err) {
            return {
              ok: false,
              error: `فشل استرجاع صورة بروفايل البوت: ${err instanceof Error ? err.message : String(err)}`,
            };
          }
        }
      }

      case 'change_member_nickname': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageNicknames) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Nicknames لتغيير أسماء الأعضاء.' };
        }
        const targetId = await resolveMemberId(
          guild,
          String(args.targetUserOrName || ''),
          ctx.mentionedUserIds
        );
        if (!targetId) return { ok: false, error: 'لم أجد العضو المطلوب في السيرفر.' };
        const targetMember = await guild.members.fetch(targetId).catch(() => null);
        if (!targetMember) return { ok: false, error: 'تعذر جلب بيانات هذا العضو.' };
        if (targetMember.id === guild.ownerId) {
          return { ok: false, error: 'ديسكورد لا يسمح لأي بوت بتغيير لقب مالك السيرفر (Owner).' };
        }
        if (!targetMember.manageable) {
          return { ok: false, error: 'رتبة البوت أقل من رتبة هذا العضو — ارفع رتبة البوت.' };
        }
        const nick = String(args.newNickname ?? '').trim().slice(0, 32);
        await targetMember.setNickname(nick || null, `Nickname updated by ${ctx.callerUsername}`);
        return {
          ok: true,
          userId: targetMember.id,
          username: targetMember.user.username,
          newNickname: nick || targetMember.user.username,
        };
      }

      case 'analyze_fancy_name': {
        const rawQuery = String(args.name || args.targetUserOrName || '').trim();
        const resolvedId = await resolveMemberId(guild, String(args.targetUserOrName || rawQuery), ctx.mentionedUserIds);
        const targetMember = guild && resolvedId ? await guild.members.fetch(resolvedId).catch(() => null) : null;

        const targetText =
          targetMember?.displayName ||
          rawQuery ||
          ctx.callerMember?.displayName ||
          ctx.callerUsername;

        const analysis = analyzeNameAnalysis(targetText);
        const matchedCh = guild && rawQuery ? smartFindChannel(guild, rawQuery) : null;
        const matchedRole = guild && rawQuery ? smartFindRole(guild, rawQuery) : null;

        return {
          ok: true,
          original: analysis.original,
          decodedReadable: analysis.decodedUnicode,
          normalizedCore: analysis.normalizedCore,
          arabicPhoneticMatch: analysis.phoneticLatin || undefined,
          detectedFontStyle: analysis.detectedFont,
          matchedMember: targetMember
            ? {
                id: targetMember.id,
                displayName: targetMember.displayName,
                username: targetMember.user.username,
                decodedDisplayName: analyzeNameAnalysis(targetMember.displayName).decodedUnicode,
              }
            : null,
          matchedChannel: matchedCh
            ? {
                id: matchedCh.id,
                name: matchedCh.name,
                decoded: analyzeNameAnalysis(matchedCh.name).decodedUnicode,
              }
            : null,
          matchedRole: matchedRole
            ? {
                id: matchedRole.id,
                name: matchedRole.name,
                decoded: analyzeNameAnalysis(matchedRole.name).decodedUnicode,
              }
            : null,
        };
      }

      case 'create_prank_trap': {
        if (!guild) return { ok: false, error: 'هذا الفخ متاح داخل السيرفر فقط.' };
        const trapType = args.trapType === 'custom' ? 'custom' : 'nitro_rickroll';
        const resolvedTrap = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedTrap.error) return { ok: false, error: resolvedTrap.error };
        const channelToUse =
          resolvedTrap.channel && resolvedTrap.channel.isTextBased()
            ? resolvedTrap.channel
            : null;
        if (!channelToUse) return { ok: false, error: 'لم أجد قناة نصية لنشر الفخ فيها.' };

        const created = createPrankTrapRecord({
          guildId: guild.id,
          channelId: channelToUse.id,
          createdBy: ctx.callerId,
          trapType,
          title: typeof args.title === 'string' ? args.title : undefined,
          description: typeof args.description === 'string' ? args.description : undefined,
          buttonLabel: typeof args.buttonLabel === 'string' ? args.buttonLabel : undefined,
          buttonStyle:
            args.buttonStyle === 'primary' ||
            args.buttonStyle === 'danger' ||
            args.buttonStyle === 'secondary' ||
            args.buttonStyle === 'success'
              ? args.buttonStyle
              : undefined,
          revealText: typeof args.revealText === 'string' ? args.revealText : undefined,
          revealImageUrl: typeof args.revealImageUrl === 'string' ? args.revealImageUrl : undefined,
        });

        if (channelToUse.id !== ctx.channel?.id && 'send' in channelToUse) {
          await channelToUse.send({
            embeds: [created.embed],
            components: created.components,
            allowedMentions: { parse: [] },
          });
          return { ok: true, postedChannelId: channelToUse.id, trapCode: created.row.trap_code };
        }

        embeds.push(created.embed);
        extras.components.push(...created.components);
        return { ok: true, postedHere: true, trapCode: created.row.trap_code };
      }

      case 'guide_member': {
        if (!guild) return { ok: false, error: 'الإرشاد متاح داخل السيرفر فقط.' };
        let targetUserId = await resolveMemberId(
          guild,
          String(args.targetUserOrName || ''),
          ctx.mentionedUserIds
        );
        let replyMsgId =
          typeof args.targetMessageId === 'string' && args.targetMessageId.trim()
            ? args.targetMessageId.trim()
            : ctx.referencedMessageId;

        if (!targetUserId && replyMsgId && ctx.channel && 'messages' in ctx.channel) {
          const refMsg = await ctx.channel.messages.fetch(replyMsgId).catch(() => null);
          if (refMsg && !refMsg.author.bot) {
            targetUserId = refMsg.author.id;
          }
        }
        if (targetUserId) {
          extras.allowedMentionUserIds.push(targetUserId);
        }
        if (replyMsgId) {
          extras.replyToMessageId = replyMsgId;
        }
        const recommendedCh =
          typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()
            ? findChannelInGuild(guild, args.channelNameOrId)
            : null;
        return {
          ok: true,
          targetUserId: targetUserId || null,
          userMentionTag: targetUserId ? `<@${targetUserId}>` : null,
          recommendedChannelMention: recommendedCh ? `<#${recommendedCh.id}>` : null,
          note: String(args.guidanceNote || ''),
        };
      }

      case 'configure_ticket_admin': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Server أو Manage Channels لتفعيل إداري التكتات.' };
        }
        const enabled = args.enabled !== false;
        const st = setTicketAiAdminStatus(guild.id, enabled, ctx.channel?.id);
        return { ok: true, enabled: st.guildLevel, currentTicketActivated: st.channelUpdated };
      }

      case 'investigate_ticket': {
        if (!guild || !member || !ctx.channel) {
          return { ok: false, error: 'تحقيق التكت متاح داخل قنوات السيرفر فقط.' };
        }
        const extraUrls = (ctx.attachments || [])
          .filter((a) => (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.url))
          .map((a) => a.url);

        const judge = await investigateAndJudgeTicket({
          guild,
          ticketChannelId: ctx.channel.id,
          reporterMember: member,
          accusedQueryOrId:
            typeof args.accusedUserOrName === 'string' && args.accusedUserOrName.trim()
              ? args.accusedUserOrName
              : ctx.mentionedUserIds[0],
          claimText: String(args.claimText || ctx.message?.content || 'بلاغ تكت'),
          extraAttachmentUrls: extraUrls,
          autoPunish: args.autoPunish !== false,
        });

        if (judge.evidenceEmbed) {
          embeds.push(judge.evidenceEmbed);
        }
        return {
          ok: judge.ok,
          verdict: judge.verdict,
          severity: judge.severity,
          punishmentApplied: judge.punishmentApplied,
          rulingAr: judge.rulingAr,
          error: judge.error,
        };
      }

      case 'configure_message_logs': {
        if (!guild || !member) return { ok: false, error: 'سجلات الشات متاحة داخل السيرفر فقط.' };
        const action = String(args.action || 'status');
        const scope =
          args.scope === 'messages_only' || args.scope === 'mod_only' || args.scope === 'tickets_only'
            ? args.scope
            : 'all';

        if (action === 'disable') {
          if (
            guild.ownerId !== member.id &&
            !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
            !member.permissions.has(PermissionFlagsBits.Administrator)
          ) {
            return { ok: false, error: 'تحتاج صلاحية Manage Server لتعطيل اللوق.' };
          }
          const patch =
            scope === 'messages_only'
              ? { message_log_channel_id: '' }
              : scope === 'mod_only'
                ? { mod_log_channel_id: '' }
                : scope === 'tickets_only'
                  ? { ticket_log_channel_id: '' }
                  : {
                      message_log_channel_id: '',
                      mod_log_channel_id: '',
                      ticket_log_channel_id: '',
                    };
          updateGuildSettings(guild.id, patch);
          return { ok: true, disabled: true, scope };
        }

        if (action === 'set_channel') {
          if (
            guild.ownerId !== member.id &&
            !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
            !member.permissions.has(PermissionFlagsBits.Administrator)
          ) {
            return { ok: false, error: 'تحتاج صلاحية Manage Server لتحديد روم اللوق.' };
          }
          const resolvedLog = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
          });
          if (resolvedLog.error) return { ok: false, error: resolvedLog.error };
          const targetCh =
            resolvedLog.channel && 'guild' in resolvedLog.channel
              ? guild.channels.cache.get(resolvedLog.channel.id) ?? null
              : null;
          if (!targetCh || !targetCh.isTextBased()) {
            return { ok: false, error: 'حدد روم كتابي صالح لسجلات اللوق.' };
          }
          const patch =
            scope === 'messages_only'
              ? { message_log_channel_id: targetCh.id }
              : scope === 'mod_only'
                ? { mod_log_channel_id: targetCh.id }
                : scope === 'tickets_only'
                  ? { ticket_log_channel_id: targetCh.id }
                  : {
                      message_log_channel_id: targetCh.id,
                      mod_log_channel_id: targetCh.id,
                      ticket_log_channel_id: targetCh.id,
                    };
          updateGuildSettings(guild.id, patch);
          return {
            ok: true,
            logChannelId: targetCh.id,
            messageLogChannelId: targetCh.id,
            scope,
            strictSingleChannel: scope === 'all',
          };
        }
        if (action === 'query') {
          const authorId =
            typeof args.accusedUserOrName === 'string' && args.accusedUserOrName.trim()
              ? (await resolveMemberId(guild, args.accusedUserOrName, ctx.mentionedUserIds)) ?? undefined
              : undefined;
          const ev =
            args.eventType === 'delete' || args.eventType === 'edit' ? args.eventType : 'all';
          const logs = queryGuildMessageLogs(guild.id, {
            authorId,
            eventType: ev,
            limit: Number(args.limit) || 10,
          });
          return {
            ok: true,
            count: logs.length,
            logs: logs.map((l) => ({
              event: l.event_type,
              author: l.author_tag,
              channel: `#${l.channel_name}`,
              content: l.content.slice(0, 200),
              oldContent: l.old_content ? l.old_content.slice(0, 150) : undefined,
              at: l.created_at,
            })),
          };
        }
        const s = getGuildSettings(guild.id);
        return {
          ok: true,
          messageLogChannelId: s.message_log_channel_id || s.mod_log_channel_id || s.ticket_log_channel_id || null,
          modLogChannelId: s.mod_log_channel_id || null,
          ticketLogChannelId: s.ticket_log_channel_id || null,
          ticketAiAdminEnabled: Boolean(s.ticket_ai_admin_enabled),
        };
      }

      case 'manage_giveaway': {
        if (!guild || !member) return { ok: false, error: 'نظام القيفواي متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'list');

        if (action === 'list') {
          const list = listGuildGiveaways(guild.id, 10);
          return {
            ok: true,
            giveaways: list.map((g) => ({
              code: g.giveaway_code,
              prize: g.prize,
              status: g.status,
              winnersCount: g.winners_count,
              entries: g.entryCount,
              endsAt: g.ends_at,
              channelId: g.channel_id,
            })),
          };
        }

        const isStaff =
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.ManageGuild) ||
          member.permissions.has(PermissionFlagsBits.ManageMessages) ||
          member.permissions.has(PermissionFlagsBits.Administrator);
        if (!isStaff) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Server** أو **Manage Messages** لإدارة القيفوايات.' };
        }

        if (action === 'start') {
          const prize = String(args.prize || '').trim();
          if (!prize) return { ok: false, error: 'حدد اسم الجائزة لبدء القيفواي.' };
          const durationMs = parseGiveawayDurationMs(args.duration as string | number | undefined) ?? 10 * 60_000;
          const resolvedGw = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
            allowDefaultPick: true,
          });
          if (resolvedGw.error) return { ok: false, error: resolvedGw.error };
          const targetCh =
            resolvedGw.channel && 'guild' in resolvedGw.channel
              ? guild.channels.cache.get(resolvedGw.channel.id) ?? null
              : null;
          if (!targetCh || !targetCh.isTextBased()) {
            return { ok: false, error: 'لم أجد قناة نصية صالحة لنشر القيفواي.' };
          }
          const reqRole =
            typeof args.requiredRoleNameOrId === 'string' && args.requiredRoleNameOrId.trim()
              ? findRoleInGuild(guild, args.requiredRoleNameOrId.trim())
              : null;

          const bonusRoles: GiveawayBonusRole[] = [];
          if (Array.isArray(args.bonusRoles)) {
            for (const item of args.bonusRoles) {
              if (!item || typeof item !== 'object') continue;
              const obj = item as { roleNameOrId?: unknown; entries?: unknown };
              const r =
                typeof obj.roleNameOrId === 'string' && obj.roleNameOrId.trim()
                  ? findRoleInGuild(guild, obj.roleNameOrId.trim())
                  : null;
              if (r) {
                bonusRoles.push({
                  roleId: r.id,
                  roleName: r.name,
                  entries: Math.max(2, Math.min(20, Number(obj.entries) || 2)),
                });
              }
            }
          }

          const bannerUrl = isSafeHttpUrl(args.bannerUrl)
            ? String(args.bannerUrl).trim()
            : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url;

          const created = await createGuildGiveaway({
            guild,
            channel: targetCh,
            hostUserId: ctx.callerId,
            prize,
            durationMs,
            winnersCount: Number(args.winnersCount) || 1,
            description: typeof args.description === 'string' ? args.description : undefined,
            requiredRoleId: reqRole?.id,
            minLevel: Number(args.minLevel) || 0,
            bonusRoles,
            bannerUrl,
          });
          if (!created.ok || !created.row) {
            return { ok: false, error: created.error || 'تعذر إنشاء القيفواي.' };
          }
          if (targetCh.id === ctx.channel?.id) {
            extras.alreadyPostedToCurrentChannel = true;
          }
          return {
            ok: true,
            code: created.row.giveaway_code,
            prize: created.row.prize,
            channelId: created.row.channel_id,
            winnersCount: created.row.winners_count,
            endsAt: created.row.ends_at,
          };
        }

        if (action === 'end') {
          let code = typeof args.giveawayCodeOrId === 'string' ? args.giveawayCodeOrId.trim() : '';
          if (!code) {
            const latest = listGuildGiveaways(guild.id, 10).find((g) => g.status === 'active');
            if (latest) code = latest.giveaway_code;
          }
          if (!code) return { ok: false, error: 'لا يوجد قيفواي نشط حالياً لإنهائه.' };
          const res = await finishGiveaway(ctx.client, code);
          return res.ok
            ? { ok: true, code, winners: res.winners }
            : { ok: false, error: res.error || 'تعذر إنهاء القيفواي.' };
        }

        if (action === 'reroll') {
          const code = typeof args.giveawayCodeOrId === 'string' ? args.giveawayCodeOrId.trim() : undefined;
          const res = await rerollGiveaway(ctx.client, guild.id, code, Number(args.winnersCount) || 1);
          return res.ok
            ? { ok: true, code: res.row?.giveaway_code, winners: res.winners }
            : { ok: false, error: res.error || 'تعذر إعادة السحب.' };
        }

        if (action === 'cancel') {
          const code = typeof args.giveawayCodeOrId === 'string' ? args.giveawayCodeOrId.trim() : undefined;
          const res = await cancelGiveaway(ctx.client, guild.id, code);
          return res.ok
            ? { ok: true, cancelledCode: res.row?.giveaway_code }
            : { ok: false, error: res.error || 'تعذر إلغاء القيفواي.' };
        }

        return { ok: false, error: 'إجراء قيفواي غير معروف.' };
      }

      case 'play_discord_game': {
        if (!guild) return { ok: false, error: 'ألعاب ديسكورد متاحة داخل السيرفر فقط.' };
        const resolvedGame = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedGame.error) return { ok: false, error: resolvedGame.error };
        const gameCh = (resolvedGame.channel && 'send' in resolvedGame.channel
          ? resolvedGame.channel
          : null) as TextBasedChannel | null;
        if (!gameCh || !('send' in gameCh)) {
          return { ok: false, error: 'لم أجد قناة نصية صالحة لبدء اللعبة داخل السيرفر.' };
        }
        const dispatchGameToChannel = async (
          embed: EmbedBuilder,
          components: typeof extras.components = [],
          allowedUserIds: string[] = []
        ) => {
          if (ctx.channel && gameCh.id === ctx.channel.id) {
            embeds.push(embed);
            if (components.length > 0) extras.components.push(...components);
            if (allowedUserIds.length > 0) extras.allowedMentionUserIds.push(...allowedUserIds);
            return false;
          }
          await gameCh.send({
            embeds: [embed],
            components,
            allowedMentions:
              allowedUserIds.length > 0 ? { users: Array.from(new Set(allowedUserIds)) } : { parse: [] },
          });
          return true;
        };

        const game = String(args.game || 'trivia');

        if (game === 'leaderboard') {
          const lbEmbed = buildLeaderboardEmbed(guild, ctx.callerId);
          const postedExternally = await dispatchGameToChannel(lbEmbed);
          return {
            ok: true,
            game: 'leaderboard',
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'xo') {
          const oppId =
            args.opponentUserOrName || ctx.mentionedUserIds.length > 0
              ? await resolveMemberId(guild, String(args.opponentUserOrName || ''), ctx.mentionedUserIds)
              : null;
          const pingIds =
            oppId && oppId !== ctx.callerId ? [ctx.callerId, oppId] : [ctx.callerId];
          const started = startXoGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            opponentUserId: oppId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, pingIds);
          return {
            ok: true,
            game: 'xo',
            code: started.code,
            vsBot: !oppId || oppId === ctx.callerId,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'rps') {
          const oppId =
            args.opponentUserOrName || ctx.mentionedUserIds.length > 0
              ? await resolveMemberId(guild, String(args.opponentUserOrName || ''), ctx.mentionedUserIds)
              : null;
          const pingIds =
            oppId && oppId !== ctx.callerId ? [ctx.callerId, oppId] : [ctx.callerId];
          const started = startRpsGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            opponentUserId: oppId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, pingIds);
          return {
            ok: true,
            game: 'rps',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'trivia') {
          const started = await startTriviaGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            topic: typeof args.topic === 'string' ? args.topic : undefined,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game: 'trivia',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'truth_or_dare') {
          const targetId =
            (await resolveMemberId(guild, String(args.opponentUserOrName || ''), ctx.mentionedUserIds)) ||
            ctx.callerId;
          const started = startTruthOrDareGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            targetUserId: targetId,
            mode: args.mode === 'truth' || args.mode === 'dare' ? args.mode : 'random',
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, [targetId]);
          return {
            ok: true,
            game: 'truth_or_dare',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'would_you_rather') {
          const started = startWouldYouRatherGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            optionA: typeof args.optionA === 'string' ? args.optionA : undefined,
            optionB: typeof args.optionB === 'string' ? args.optionB : undefined,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game: 'would_you_rather',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'guess_number') {
          const started = startGuessNumberGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game: 'guess_number',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'roulette' || game === 'roll' || game === 'flip') {
          const quick = await playQuickCasualGame({
            guild,
            kind: game,
            callerId: ctx.callerId,
            sides: Number(args.sides) || 6,
            mentionedUserIds: ctx.mentionedUserIds,
            prizeNote: typeof args.prizeNote === 'string' ? args.prizeNote : undefined,
          });
          const postedExternally = await dispatchGameToChannel(quick.embed, [], quick.mentionedUsers);
          return {
            ok: true,
            game,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        return { ok: false, error: 'نوع اللعبة غير معروف.' };
      }

      case 'manage_server_emojis': {
        const action = String(args.action || 'search_emojigg');

        if (action === 'search_web') {
          const query = String(args.query || '').trim();
          const webResults = await searchGeneralWebImages(query, {
            animatedOnly: Boolean(args.animatedOnly),
            limit: 6,
            transparentPreferred: true,
          });
          if (webResults.length === 0) {
            return { ok: false, error: `لم أجد صوراً مطابقة لـ «${query}» في بحث الويب.` };
          }
          if (args.sendToChannel !== false) {
            const top = webResults[0];
            const otherLinks = webResults
              .slice(1, 5)
              .map((w, idx) => `${idx + 2}. [${w.title.slice(0, 45)}](${w.imageUrl})`)
              .join('\n');
            embeds.push(
              new EmbedBuilder()
                .setColor(0x3b82f6)
                .setTitle(`🌐 نتائج الويب لـ «${query}»`)
                .setDescription(otherLinks ? `**خيارات إضافية:**\n${otherLinks}` : top.title)
                .setImage(top.imageUrl)
                .setFooter({ text: 'قل "حط هذا الإيموجي في السيرفر" ليتم تحويله وضغطه وإضافته تلقائياً' })
            );
          }
          return {
            ok: true,
            source: 'web',
            count: webResults.length,
            images: webResults,
          };
        }

        if (action === 'search_emojigg' || action === 'send_image') {
          const query = String(args.query || '').trim();
          const results = await searchEmojiGg(query, {
            animatedOnly: Boolean(args.animatedOnly),
            limit: action === 'send_image' ? 1 : 5,
          });
          if (results.length === 0) {
            const webFallback = await searchGeneralWebImages(query, {
              animatedOnly: Boolean(args.animatedOnly),
              limit: 5,
              transparentPreferred: true,
            });
            if (webFallback.length === 0) {
              return { ok: false, error: `لم أجد إيموجي صور مطابقاً لـ "${query}" في emoji.gg ولا في الويب.` };
            }
            if (action === 'send_image' || args.sendToChannel !== false) {
              const first = webFallback[0];
              embeds.push(
                new EmbedBuilder()
                  .setColor(0x3b82f6)
                  .setTitle(`🌐 ${first.title.slice(0, 100)}`)
                  .setImage(first.imageUrl)
                  .setFooter({ text: 'نتيجة بحث الويب • قل "حطه إيموجي في السيرفر" لإضافته' })
              );
            }
            return { ok: true, source: 'web', count: webFallback.length, images: webFallback };
          }

          if (action === 'send_image' || args.sendToChannel !== false) {
            const top = results[0];
            const extraNames = results
              .slice(1, 5)
              .map((r, i) => `${i + 2}. [${r.title}](${r.image}) ${r.animated ? '🎞️' : '🖼️'}`)
              .join('\n');
            embeds.push(
              new EmbedBuilder()
                .setColor(0x8b5cf6)
                .setTitle(`${top.title} ${top.animated ? '🎞️ (GIF متحرك)' : '🖼️ (PNG)'}`)
                .setImage(top.image)
                .setDescription(extraNames ? `**نتائج أخرى في emoji.gg:**\n${extraNames}` : null)
                .setFooter({ text: `emoji.gg • ❤️ ${top.faves} • قل "حط هذا الإيموجي في السيرفر" لإضافته` })
            );
          }
          return {
            ok: true,
            source: 'emoji.gg',
            count: results.length,
            emojis: results.map((r) => ({
              title: r.title,
              slug: r.slug,
              imageUrl: r.image,
              animated: r.animated,
              faves: r.faves,
            })),
          };
        }

        if (!guild || !member) {
          return { ok: false, error: 'إدارة إيموجيات السيرفر متاحة داخل السيرفر فقط.' };
        }

        if (action === 'list_server') {
          const emojis = Array.from(guild.emojis.cache.values());
          return {
            ok: true,
            count: emojis.length,
            emojis: emojis.slice(0, 40).map((e) => ({
              name: e.name,
              id: e.id,
              animated: Boolean(e.animated),
              tag: `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`,
            })),
          };
        }

        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.CreateGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **Manage Expressions / Manage Emojis** لإضافة أو حذف إيموجيات السيرفر.',
          };
        }

        if (action === 'steal_from_message') {
          let sourceText = ctx.message?.content || '';
          let attachUrl = ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url;
          let stickerUrl: string | undefined;

          if (ctx.referencedMessageId && ctx.channel && 'messages' in ctx.channel) {
            const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
            if (refMsg) {
              sourceText = `${refMsg.content} ${sourceText}`;
              if (!attachUrl) {
                attachUrl = refMsg.attachments.find((a) => (a.contentType || '').startsWith('image/'))?.url;
              }
              const st = refMsg.stickers.first();
              if (st) stickerUrl = st.url;
            }
          }

          const extracted = extractCustomEmojisFromText(sourceText);
          const customName = typeof args.emojiName === 'string' && args.emojiName.trim() ? args.emojiName.trim() : undefined;

          if (extracted.length > 0) {
            const addedTags: string[] = [];
            const errors: string[] = [];
            for (const em of extracted.slice(0, 5)) {
              const res = await addEmojiToGuild(guild, {
                name: extracted.length === 1 && customName ? customName : em.name,
                imageUrl: em.url,
                reason: `Stolen emoji requested by ${ctx.callerUsername}`,
              });
              if (res.ok && res.emojiTag) addedTags.push(res.emojiTag);
              else if (res.error) errors.push(res.error);
            }
            if (addedTags.length === 0) {
              return { ok: false, error: errors[0] || 'تعذر إضافة الإيموجي إلى السيرفر.' };
            }
            return { ok: true, added: addedTags };
          }

          const fallbackUrl = isSafeHttpUrl(args.imageUrl) ? String(args.imageUrl).trim() : attachUrl || stickerUrl;
          if (!fallbackUrl) {
            return {
              ok: false,
              error: 'رد على رسالة فيها إيموجي مخصص أو أرفق صورة/رابط لسرقته وإضافته للسيرفر.',
            };
          }
          return await addEmojiToGuild(guild, {
            name: customName || 'stolen_emoji',
            imageUrl: fallbackUrl,
            reason: `Added emoji requested by ${ctx.callerUsername}`,
          });
        }

        if (action === 'add_to_server') {
          const directUrl = isSafeHttpUrl(args.imageUrl)
            ? String(args.imageUrl).trim()
            : ctx.attachments?.find((a) => (a.contentType || '').startsWith('image/'))?.url;

          const extractedInQuery = extractCustomEmojisFromText(String(args.query || ''));
          const effectiveUrl = directUrl || extractedInQuery[0]?.url;

          const res = await addEmojiToGuild(guild, {
            name:
              (typeof args.emojiName === 'string' && args.emojiName.trim()) ||
              extractedInQuery[0]?.name ||
              undefined,
            imageUrl: effectiveUrl,
            searchQuery: !effectiveUrl ? String(args.query || '').trim() : undefined,
            animatedOnly: Boolean(args.animatedOnly),
            preferWebSearch: Boolean(args.useWebSearch),
            reason: `Added by ${ctx.callerUsername}`,
          });
          if (res.ok && res.imageUrl) {
            embeds.push(
              new EmbedBuilder()
                .setColor(0x10b981)
                .setTitle(`✅ تم إضافة الإيموجي: ${res.emojiName}`)
                .setThumbnail(res.imageUrl)
                .setDescription(
                  `الاستخدام المباشر: ${res.emojiTag}\nالاسم: \`:${res.emojiName}:\` • المصدر: **${res.sourceOrigin || 'emoji.gg'}**`
                )
            );
          }
          return res;
        }

        if (action === 'delete') {
          if (args.deleteAll === true || /^(all|الكل|كلها|جميع)$/i.test(String(args.emojiName || args.query || '').trim())) {
            const allEmojis = await guild.emojis.fetch().catch(() => guild.emojis.cache);
            let deletedCount = 0;
            for (const em of allEmojis.values()) {
              const okDel = await em.delete(`Bulk deleted by ${ctx.callerUsername}`).then(() => true).catch(() => false);
              if (okDel) deletedCount += 1;
            }
            return { ok: true, deleteAll: true, deletedCount };
          }
          const target = String(args.emojiName || args.query || '')
            .trim()
            .replace(/^:|:$/g, '');
          if (!target) return { ok: false, error: 'حدد اسم أو ID الإيموجي لحذفه.' };
          const idMatch = target.match(/\d{15,22}/)?.[0];
          const found = guild.emojis.cache.find(
            (e) => (idMatch && e.id === idMatch) || (e.name || '').toLowerCase() === target.toLowerCase()
          );
          if (!found) return { ok: false, error: 'لم أجد هذا الإيموجي في السيرفر.' };
          const deletedName = found.name;
          await found.delete(`Deleted by ${ctx.callerUsername}`);
          return { ok: true, deletedEmoji: deletedName };
        }

        return { ok: false, error: 'إجراء إيموجي غير معروف.' };
      }

      case 'react_to_message': {
        if (!ctx.channel) return { ok: false, error: 'لا توجد قناة نشطة للتفاعل فيها.' };
        const emojiInput = String(args.emoji || '').trim();
        if (!emojiInput) return { ok: false, error: 'حدد الإيموجي المطلوب للرياكشن.' };

        let resolved = resolveEmojiForReact(guild, emojiInput);
        if (!resolved && guild && args.autoAddFromEmojiGg !== false) {
          const added = await addEmojiToGuild(guild, {
            searchQuery: emojiInput,
            reason: `Auto-added for reaction by ${ctx.callerUsername}`,
          });
          if (added.ok && added.emojiId) {
            resolved = added.emojiId;
          }
        }
        if (!resolved) {
          return { ok: false, error: `لم أجد الإيموجي "${emojiInput}" في السيرفر أو البحث.` };
        }

        let targetMsg = ctx.message ?? null;
        const explicitMsgId =
          typeof args.targetMessageId === 'string' && args.targetMessageId.trim()
            ? args.targetMessageId.trim()
            : ctx.referencedMessageId;
        if (explicitMsgId && 'messages' in ctx.channel) {
          const fetched = await ctx.channel.messages.fetch(explicitMsgId).catch(() => null);
          if (fetched) targetMsg = fetched;
        }
        if (!targetMsg) return { ok: false, error: 'لم أجد الرسالة المستهدفة لإضافة الرياكشن.' };

        await targetMsg.react(resolved);
        return { ok: true, reactedWith: resolved, targetMessageId: targetMsg.id };
      }

      case 'manage_guild_stickers': {
        if (!guild || !member) {
          return { ok: false, error: 'إدارة الستيكرات متاحة داخل السيرفر فقط.' };
        }
        const action = String(args.action || 'list');

        if (action === 'list') {
          const stickers = await listGuildStickers(guild);
          return { ok: true, count: stickers.length, stickers };
        }

        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.CreateGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **Manage Expressions / Create Expressions** لإدارة ستيكرات السيرفر.',
          };
        }

        if (action === 'delete') {
          if (args.deleteAll === true || /^(all|الكل|كلها|جميع)$/i.test(String(args.name || args.query || '').trim())) {
            const allStickers = await guild.stickers.fetch().catch(() => guild.stickers.cache);
            let deletedCount = 0;
            for (const st of allStickers.values()) {
              const okDel = await st.delete(`Bulk deleted by ${ctx.callerUsername}`).then(() => true).catch(() => false);
              if (okDel) deletedCount += 1;
            }
            return { ok: true, deleteAll: true, deletedCount };
          }
          const target = String(args.name || args.query || '').trim();
          return await deleteGuildSticker(guild, target);
        }

        if (action === 'add') {
          let imageUrl = isSafeHttpUrl(args.imageUrl)
            ? String(args.imageUrl).trim()
            : ctx.attachments?.find(
                (a) =>
                  (a.contentType || '').startsWith('image/') ||
                  /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url)
              )?.url;
          let fallbackStickerName: string | undefined;

          if (!imageUrl && ctx.referencedMessageId && ctx.channel && 'messages' in ctx.channel) {
            const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
            if (refMsg) {
              imageUrl = refMsg.attachments.find((a) => (a.contentType || '').startsWith('image/'))?.url;
              if (!imageUrl) {
                const st = refMsg.stickers.first();
                if (st) {
                  imageUrl = st.url;
                  fallbackStickerName = st.name;
                }
              }
            }
          }
          if (!imageUrl && ctx.message?.stickers.size) {
            const st = ctx.message.stickers.first();
            if (st) {
              imageUrl = st.url;
              fallbackStickerName = st.name;
            }
          }

          const res = await addStickerToGuild(guild, {
            name:
              (typeof args.name === 'string' && args.name.trim()) ||
              fallbackStickerName ||
              undefined,
            tags: typeof args.tags === 'string' ? args.tags : undefined,
            description: typeof args.description === 'string' ? args.description : undefined,
            imageUrl,
            searchQuery: !imageUrl ? String(args.query || args.name || '').trim() : undefined,
            animatedOnly: Boolean(args.animatedOnly),
            generateWithAi: Boolean(args.generateWithAi),
            userId: ctx.callerId,
            reason: `Sticker added by ${ctx.callerUsername}`,
          });

          if (res.ok && res.url) {
            embeds.push(
              new EmbedBuilder()
                .setColor(0x10b981)
                .setTitle(`✅ تم إضافة الستيكر: ${res.name}`)
                .setThumbnail(res.url)
                .setDescription(`الوسم (Tag): \`${res.tags}\` • المعرّف: \`${res.stickerId}\``)
            );
          }
          return res;
        }

        return { ok: false, error: 'إجراء ستيكر غير معروف.' };
      }

      case 'manage_soundboard': {
        const action = String(args.action || 'list');

        if (action === 'search') {
          const query = String(args.query || '').trim();
          if (!query) return { ok: false, error: 'اكتب اسم الصوت أو الميم للبحث عنه.' };
          const sounds = await searchWebSoundboardSounds(query, 6);
          if (sounds.length === 0) {
            return { ok: false, error: `لم أجد أصواتاً مطابقة لـ «${query}».` };
          }
          embeds.push(
            new EmbedBuilder()
              .setColor(0xf59e0b)
              .setTitle(`🔊 نتائج الساوند بورد لـ «${query}»`)
              .setDescription(
                sounds
                  .map((s, i) => `${i + 1}. **${s.title}** — [تشغيل/تحميل](${s.audioUrl})`)
                  .join('\n')
              )
              .setFooter({ text: 'قل "أضف هذا الصوت للساوند بورد" ليتم قصه وضغطه ورفعه للسيرفر' })
          );
          return { ok: true, count: sounds.length, sounds };
        }

        if (!guild || !member) {
          return { ok: false, error: 'إدارة الساوند بورد متاحة داخل السيرفر فقط.' };
        }

        if (action === 'list') {
          const sounds = await listGuildSoundboardSounds(guild);
          return { ok: true, count: sounds.length, sounds };
        }

        if (
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.CreateGuildExpressions) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **Manage Expressions / Create Expressions** لإدارة الساوند بورد.',
          };
        }

        if (action === 'delete') {
          if (args.deleteAll === true || /^(all|الكل|كلها|جميع)$/i.test(String(args.name || args.query || '').trim())) {
            const allSounds = await guild.soundboardSounds.fetch().catch(() => guild.soundboardSounds.cache);
            let deletedCount = 0;
            for (const snd of allSounds.values()) {
              const okDel = await guild.soundboardSounds.delete(snd.soundId).then(() => true).catch(() => false);
              if (okDel) deletedCount += 1;
            }
            return { ok: true, deleteAll: true, deletedCount };
          }
          const target = String(args.name || args.query || '').trim();
          return await deleteGuildSoundboardSound(guild, target);
        }

        if (action === 'add') {
          const isAudioOrVideo = (ct: string | null, url: string) =>
            Boolean(
              (ct && (ct.startsWith('audio/') || ct.startsWith('video/'))) ||
                /\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)(\?|$)/i.test(url)
            );

          let audioUrl = isSafeHttpUrl(args.audioUrl)
            ? String(args.audioUrl).trim()
            : ctx.attachments?.find((a) => isAudioOrVideo(a.contentType, a.url))?.url;

          if (!audioUrl && ctx.referencedMessageId && ctx.channel && 'messages' in ctx.channel) {
            const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
            if (refMsg) {
              const refAtt = Array.from(refMsg.attachments.values()).find((a) =>
                isAudioOrVideo(a.contentType, a.url)
              );
              if (refAtt) audioUrl = refAtt.url;
            }
          }

          const res = await addSoundboardSoundToGuild(guild, {
            name: typeof args.name === 'string' ? args.name.trim() : undefined,
            audioUrl,
            searchQuery: !audioUrl ? String(args.query || args.name || '').trim() : undefined,
            volume: typeof args.volume === 'number' ? args.volume : 1.0,
            emojiInput: typeof args.emoji === 'string' ? args.emoji : undefined,
            reason: `Soundboard added by ${ctx.callerUsername}`,
          });

          if (res.ok) {
            embeds.push(
              new EmbedBuilder()
                .setColor(0x10b981)
                .setTitle(`🔊 تم إضافة الصوت للساوند بورد: ${res.name}`)
                .setDescription(
                  `• المعرّف: \`${res.soundId}\`\n• الصوت: \`${Math.round((res.volume ?? 1) * 100)}%\`${
                    res.emoji ? `\n• الإيموجي: ${res.emoji}` : ''
                  }`
                )
            );
          }
          return res;
        }

        return { ok: false, error: 'إجراء ساوند بورد غير معروف.' };
      }

      case 'clear_messages': {
        if (!guild || !member) return { ok: false, error: 'حذف الرسائل متاح داخل السيرفر فقط.' };
        if (
          !isCallerBotMaster(ctx.callerId) &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageMessages) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Messages** لحذف الرسائل.' };
        }
        const resolvedClear = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
        });
        if (resolvedClear.error) return { ok: false, error: resolvedClear.error };
        const targetCh = resolvedClear.channel;
        if (!targetCh || !('bulkDelete' in targetCh) || typeof targetCh.bulkDelete !== 'function') {
          return { ok: false, error: 'لم أجد القناة النصية المطلوبة لحذف الرسائل.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (botMember && 'permissionsFor' in targetCh && typeof targetCh.permissionsFor === 'function') {
          const perms = targetCh.permissionsFor(botMember);
          if (!perms?.has(PermissionFlagsBits.ManageMessages)) {
            return { ok: false, error: 'البوت يحتاج صلاحية **Manage Messages** لحذف الرسائل.' };
          }
        }
        const maxLoops = args.deleteAll === true ? 5 : 1;
        const perBatch = args.deleteAll === true ? 100 : Math.max(1, Math.min(100, Number(args.count) || 25));
        let deletedTotal = 0;
        for (let i = 0; i < maxLoops; i++) {
          const batch = await targetCh.bulkDelete(perBatch, true).catch(() => null);
          if (!batch || batch.size === 0) break;
          deletedTotal += batch.size;
          if (batch.size < perBatch) break;
        }
        return { ok: true, deletedMessages: deletedTotal };
      }

      case 'get_bot_status': {
        const status = getDiscordStatus();
        const totalArticles = (
          db.prepare("SELECT COUNT(*) as c FROM articles WHERE status = 'published'").get() as { c: number }
        ).c;
        const totalVisits = Number(getSetting('site_visits_total') || '0');
        return {
          ok: true,
          channelId: status.channelId || null,
          roleId: status.roleId || null,
          roleName: status.roleName,
          enabled: status.enabled,
          totalArticles,
          totalVisits,
          sentCount: status.sentCount,
        };
      }

      case 'create_button_panel': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId);
        if (
          !isMaster &&
          guild.ownerId !== member.id &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles) &&
          !member.permissions.has(PermissionFlagsBits.ManageMessages) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          return { ok: false, error: 'تحتاج صلاحية الإدارة (Manage Roles / Manage Messages) لصناعة لوحة أزرار.' };
        }
        const resolvedPanel = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolvedPanel.error) return { ok: false, error: resolvedPanel.error };
        const targetCh = resolvedPanel.channel;
        if (!targetCh) return { ok: false, error: 'لم أجد القناة المطلوبة.' };
        const rawButtons = Array.isArray(args.buttons) ? (args.buttons as Array<any>) : [];
        return await createCustomButtonPanel({
          guild,
          channelId: targetCh.id,
          title: String(args.title || 'لوحة الأزرار'),
          description: String(args.description || 'اختر الزر المناسب من الأسفل:'),
          colorHex: typeof args.colorHex === 'string' ? args.colorHex : undefined,
          buttons: rawButtons,
          createdBy: ctx.callerId,
        });
      }

      case 'manage_youtube_channels': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const action = String(args.action || 'list');
        if (action === 'list') {
          return { ok: true, channels: listYouTubeChannels(guild.id) };
        }
        if (action === 'add') {
          const isMaster = isCallerBotMaster(ctx.callerId);
          if (
            !isMaster &&
            member &&
            guild.ownerId !== member.id &&
            !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
            !member.permissions.has(PermissionFlagsBits.Administrator)
          ) {
            return { ok: false, error: 'إضافة قناة يوتيوب للسيرفر تتطلب صلاحية إدارة السيرفر.' };
          }
          return await registerYouTubeChannel(
            guild.id,
            String(args.channelInput || ''),
            ctx.callerId,
            typeof args.alias === 'string' ? args.alias : undefined
          );
        }
        if (action === 'remove') {
          const isMaster = isCallerBotMaster(ctx.callerId);
          if (
            !isMaster &&
            member &&
            guild.ownerId !== member.id &&
            !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
            !member.permissions.has(PermissionFlagsBits.Administrator)
          ) {
            return { ok: false, error: 'إزالة قناة يوتيوب من السيرفر تتطلب صلاحية إدارة السيرفر.' };
          }
          const removed = removeYouTubeChannel(guild.id, String(args.channelInput || ''));
          return { ok: removed, error: removed ? undefined : 'لم أجد القناة المطلوبة.' };
        }
        return { ok: false, error: 'عملية غير مدعومة.' };
      }

      case 'summarize_youtube_video': {
        if (!guild && !args.videoUrl) {
          return { ok: false, error: 'أرسل رابط الفيديو أو استخدم الأمر داخل السيرفر.' };
        }
        return await summarizeYouTubeVideoWithTimestamps({
          guildId: guild?.id || 'dm',
          channelHint: typeof args.channelHint === 'string' ? args.channelHint : undefined,
          videoUrl: typeof args.videoUrl === 'string' ? args.videoUrl : undefined,
          question: typeof args.question === 'string' ? args.question : undefined,
        });
      }

      case 'google_maps_search': {
        return await lookupGoogleMaps(
          String(args.query || ''),
          typeof args.locationHint === 'string' ? args.locationHint : undefined
        );
      }

      case 'get_weather': {
        return await lookupLiveWeather(String(args.city || ''));
      }

      case 'research_and_learn': {
        return await researchAndLearnSkill({
          guildId: guild?.id || 'global',
          goal: String(args.goal || ''),
          createdBy: ctx.callerId,
        });
      }

      case 'schedule_voice_rejoin': {
        if (!guild) {
          return { ok: false, error: 'هذا الأمر يعمل داخل السيرفر فقط.' };
        }
        const vcQuery = typeof args.voiceChannelNameOrId === 'string' ? args.voiceChannelNameOrId : '';
        const targetVc = vcQuery
          ? findChannelInGuild(guild, vcQuery)
          : guild.members.me?.voice.channel || ctx.callerMember?.voice.channel || null;
        if (!targetVc || !targetVc.isVoiceBased()) {
          return { ok: false, error: 'لم أجد روم صوتي حالياً لتسجيل شرط العودة إليه.' };
        }
        const watchQuery = typeof args.watchChannelNameOrId === 'string' ? args.watchChannelNameOrId : '';
        const watchCh = watchQuery ? findChannelInGuild(guild, watchQuery) : null;
        const requireHere = Boolean(args.requireHereMention);
        const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : '';
        const onlyCaller =
          typeof args.onlyFromCaller === 'boolean' ? args.onlyFromCaller : !requireHere;

        const triggerId = setVoiceRejoinTrigger({
          guildId: guild.id,
          voiceChannelId: targetVc.id,
          watchChannelId: watchCh?.id || '',
          keyword,
          requireHereMention: requireHere,
          authorId: onlyCaller ? ctx.callerId : '',
          createdBy: ctx.callerId,
        });
        leaveGuildVoiceChannel(guild.id);
        return {
          ok: true,
          triggerId,
          voiceChannel: targetVc.name,
          watchChannel: watchCh?.name || 'أي روم في السيرفر',
          condition: requireHere ? '@here/@everyone' : keyword || 'رسالة جديدة',
          onlyFromCaller: onlyCaller,
          message: `خرجت من الروم الصوتي ${targetVc.name} وسأعود تلقائياً (بدون API) عند تحقق الشرط: ${
            requireHere ? '@here' : keyword || 'رسالة جديدة'
          }${watchCh ? ` في #${watchCh.name}` : ''}.`,
        };
      }

      case 'manage_2fa_code': {
        // HARD SECURITY: strictly scoped to ctx.callerId ONLY — never accepts another user's ID
        const ownerId = ctx.callerId;
        const action = String(args.action || 'get');
        const label = typeof args.label === 'string' ? args.label.trim() : '';

        if (action === 'add') {
          if (!ctx.isDm) {
            // Best-effort deletion if user accidentally pasted a secret in public chat
            await ctx.message?.delete().catch(() => {});
            return {
              ok: false,
              error: '⚠️ لحمايتك، لا تضف مفاتيح 2FA في الدردشة العامة! أرسل المفتاح لي في الخاص (DM) فقط.',
            };
          }
          const rawSecret = typeof args.secretOrUri === 'string' ? args.secretOrUri.trim() : '';
          const saved = saveUserTotpSecret(ownerId, label, rawSecret);
          if (!saved.ok) {
            return { ok: false, error: saved.error || 'تعذر حفظ مفتاح 2FA.' };
          }
          return {
            ok: true,
            label: saved.label,
            message: `🔒 تم حفظ مفتاح 2FA للخدمة (${saved.label}) مشفّراً باسم حسابك فقط، ولن يراه أحد غيرك.`,
          };
        }

        if (action === 'list') {
          const labels = listUserTotpLabels(ownerId);
          if (labels.length === 0) {
            return { ok: true, services: [], message: 'لا توجد لديك خدمات 2FA محفوظة بعد. أضفها عبر الخاص (DM).' };
          }
          if (!ctx.isDm) {
            const dmOk = await sendPrivateDm(
              ctx.client,
              ownerId,
              `🔐 **خدمات 2FA المحفوظة لحسابك فقط:**\n${labels.map((l) => `- ${l}`).join('\n')}`
            );
            return dmOk
              ? { ok: true, message: '🔒 أرسلت لك قائمة خدماتك المحفوظة في الخاص.' }
              : { ok: false, error: 'تعذر إرسال القائمة في الخاص — فعّل الرسائل الخاصة (DMs) أولاً.' };
          }
          return { ok: true, services: labels };
        }

        if (action === 'remove') {
          if (!label) return { ok: false, error: 'حدد اسم الخدمة المراد حذفها.' };
          const removed = removeUserTotpSecret(ownerId, label);
          return removed
            ? { ok: true, message: `🗑️ تم حذف مفتاح 2FA للخدمة (${label}) من حسابك.` }
            : { ok: false, error: `لم أجد خدمة باسم (${label}) محفوظة لحسابك.` };
        }

        // action === 'get' -> ALWAYS deliver strictly via Private DM, NEVER in public chat or tool JSON!
        const codes = getUserTotpCodesForOwner(ownerId, label || undefined);
        if (codes.length === 0) {
          return {
            ok: false,
            error: label
              ? `لم أجد مفتاح 2FA محفوظاً باسم (${label}) لحسابك.`
              : 'لا توجد لديك مفاتيح 2FA محفوظة لحسابك بعد. أرسل المفتاح في الخاص (DM) لإضافته.',
          };
        }
        const dmLines = codes.map(
          (c) => `• **${c.label}**: \`${c.code}\` *(صالح لمدة ${c.secondsRemaining} ثانية)*`
        );
        const dmPayload = `🔐 **أكواد التحقق (2FA) الخاصة بك وحدك:**\n${dmLines.join('\n')}\n\n_لن يتم مشاركة هذه الأكواد مع أي شخص آخر أو نشرها في أي روم عام._`;
        const sent = await sendPrivateDm(ctx.client, ownerId, dmPayload);
        if (!sent) {
          return {
            ok: false,
            error: '⚠️ رفضت نشر كود 2FA في الدردشة العامة لحمايتك، وتعذر إرساله للخاص. فعّل الرسائل الخاصة (Allow DMs) وأعد المحاولة.',
          };
        }
        return {
          ok: true,
          deliveredViaDm: true,
          count: codes.length,
          message: '🔒 أرسلت لك كود التحقق (2FA) في الخاص.',
        };
      }

      default:
        return { ok: false, error: `Unknown tool: ${toolName}` };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

export async function runDiscordSmartAgent(
  rawQuery: string,
  inputCtx: DiscordAgentContext
): Promise<DiscordAgentResponse> {
  const query = rawQuery.trim();
  const ctx: DiscordAgentContext = {
    ...inputCtx,
    originalQuery: inputCtx.originalQuery ?? query,
  };
  const embeds: EmbedBuilder[] = [];
  const privateDmMessages: string[] = [];
  const privateDmEmbeds: EmbedBuilder[] = [];
  const extras: DiscordToolExtras = {
    files: [],
    components: [],
    allowedMentionUserIds: [],
  };

  if (!query) {
    const callerPersona = getOrCreateUserPersona(
      ctx.callerId,
      ctx.callerMember?.user.username || ctx.callerUsername,
      ctx.callerMember?.displayName || ctx.callerMember?.user.globalName || null
    );
    const nameGreeting = callerPersona.preferredName ? ` يا ${callerPersona.preferredName}` : '';
    return {
      replyText: `هلا${nameGreeting}! أنا **تيرو** — آمرني بس، وش تحتاج؟`,
      embeds: [],
      privateDmMessages: [],
    };
  }

  // Instant zero-quota local shortcuts for common direct commands & greetings
  const qNorm = query.toLowerCase();
  if (/^(مرحبا|هلا|اهلا|أهلاً|السلام(?:\s+عليكم)?|سلام|hi|hello|hey|yo)[!.\s]*$/i.test(query)) {
    const callerPersona = getOrCreateUserPersona(
      ctx.callerId,
      ctx.callerMember?.user.username || ctx.callerUsername,
      ctx.callerMember?.displayName || ctx.callerMember?.user.globalName || null
    );
    const nameGreeting = callerPersona.preferredName ? ` يا ${callerPersona.preferredName}` : '';
    return {
      replyText: `هلا${nameGreeting}! وش أخدمك فيه اليوم؟`,
      embeds: [],
      privateDmMessages: [],
    };
  }
  if (/^(اسكت|اصمت|انكتم|اكتم\s*نفسك|mute\s*yourself|silence)$/i.test(qNorm)) {
    await executeDiscordTool('silence_bot', { scope: 'both' }, ctx, embeds, privateDmMessages);
    return { replyText: '🤫 تم. قل "تكلم" متى بغيت أرجع.', embeds, privateDmMessages };
  }
  if (/^(تكلم|اتكلم|انطق|فك\s*الكتم|unsilence|unmute|speak)$/i.test(qNorm)) {
    await executeDiscordTool('unsilence_bot', { scope: 'both' }, ctx, embeds, privateDmMessages);
    return { replyText: '🔊 رجعت!', embeds, privateDmMessages };
  }
  if (/(حالة\s*البوت|bot\s*status|وين\s*تنزل\s*الأخبار|وين\s*الأخبار)/i.test(qNorm)) {
    const st = await executeDiscordTool('get_bot_status', {}, ctx, embeds, privateDmMessages);
    return {
      replyText: [
        '📊 **حالة بوت STAR VICE**',
        `• روم الأخبار: ${st.channelId ? `<#${st.channelId}>` : 'غير محدد (قل: "خلي هذا الروم للأخبار")'}`,
        `• رتبة الإشعارات: **${st.roleName || 'أخبار روكستار'}**`,
        `• الأخبار المنشورة: **${st.totalArticles ?? 0}**`,
        `• إشعارات ديسكورد المرسلة: **${st.sentCount ?? 0}**`,
      ].join('\n'),
      embeds,
      privateDmMessages,
    };
  }
  if (/(خلي\s*(?:هذا|هنا)\s*الروم\s*لل[أا]خبار|حدد\s*(?:هذا|هنا)\s*الروم\s*لل[أا]خبار|set\s*(?:this\s*)?(?:news\s*)?room)/i.test(qNorm)) {
    const res = await executeDiscordTool('set_news_room', {}, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok
        ? `✅ تم تحديد <#${res.channelId}> كروم الأخبار التلقائي بنجاح!\nرتبة الإشعارات: **${res.roleName || 'أخبار روكستار'}**`
        : `⚠️ ${String(res.error || 'تعذر تحديد روم الأخبار.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (/(رتبة\s*ال[أا]خبار|إشعارات\s*ال[أا]خبار|اشعارات\s*ال[أا]خبار|news\s*role)/i.test(qNorm)) {
    const action = /(شيل|احذف|ازل|أزل|الغ|ألغ|remove|leave|off)/i.test(qNorm)
      ? 'leave'
      : /(اعطيني|أعطيني|خذ|اضف|أضف|ابي|ابغى|أبغى|join|give|add)/i.test(qNorm)
        ? 'join'
        : 'toggle';
    const res = await executeDiscordTool('toggle_news_role', { action }, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok
        ? res.subscribed
          ? `🔔 تم منحك رتبة **${res.roleName || 'أخبار روكستار'}** لاستلام إشعارات الأخبار.`
          : `🔕 تم إزالة رتبة **${res.roleName || 'أخبار روكستار'}** من حسابك.`
        : `⚠️ ${String(res.error || 'تعذر تعديل رتبة الإشعارات.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (
    /(صورة|افاتار|أفاتار|بنر|بانر|avatar|banner)/i.test(qNorm) &&
    (ctx.mentionedUserIds.length > 0 || /(صورتي|بنري|my\s+avatar|my\s+banner)/i.test(qNorm)) &&
    !/(تمسخر|اتمسخر|طقطق|اطقطق|اضحك|علق|رايك|رأيك|قيم|قيّم|روست|roast|rate|comment|describe|حلل|شوف|وش\s*في|ماذا|بروفايل|profile|بايو|bio)/i.test(
      qNorm
    )
  ) {
    const targetId = ctx.mentionedUserIds[0] || ctx.callerId;
    const res = await executeDiscordTool('get_user_avatar_banner', { targetUserId: targetId }, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok ? `🖼️ تفضل صورة وبنر **${res.username}**:` : `⚠️ ${String(res.error || 'تعذر استخراج الصورة.')}`,
      embeds,
      privateDmMessages,
    };
  }
  // Detect compound/multi-step requests so we NEVER short-circuit them with a single local shortcut!
  const surahMentions = (query.match(/(سورة|سوره|surah)/gi) || []).length;
  const isMultiStep =
    /(بعدها|وبعدها|بعدين|وبعدين|ثم|و\s*روح|و\s*اكتب|و\s*ارسل|و\s*أرسل|و\s*اصنع|و\s*انشئ|و\s*أنشئ|و\s*اعط|و\s*أعط|و\s*ثبت|و\s*شغل|و\s*شغّل|و\s*ادخل|then|after\s+that|and\s+then|\b\d+\s*(?:سور|أغاني|اغاني|مقاطع))/i.test(
      query
    ) || surahMentions >= 2;

  if (!isMultiStep && /(ادخل|تعال)\s*(?:الروم|القناة)?\s*(?:الصوتي|صوت|الفويس)|join\s*voice/i.test(qNorm)) {
    const res = await executeDiscordTool('join_voice_channel', {}, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok ? `🎙️ دخلت الروم الصوتي **${res.voiceChannelName}**.` : `⚠️ ${String(res.error || 'تعذر دخول الروم الصوتي.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (!isMultiStep && /(اطلع|اخرج)\s*من\s*(?:الروم|الصوتي|الفويس)|leave\s*voice/i.test(qNorm)) {
    await executeDiscordTool('leave_voice_channel', {}, ctx, embeds, privateDmMessages);
    return { replyText: '👋 طلعت من الروم الصوتي.', embeds, privateDmMessages };
  }
  if (
    !isMultiStep &&
    !/^(?:وقف\s*شوي|وقف\s*مؤقت|اوقف\s*مؤقت)/i.test(qNorm) &&
    /^(?:(?:ممكن|لو\s+سمحت|خلاص|بس)\s+)*(?:وقف|وقّف|اوقف|أوقف|توقف|ايقاف|إيقاف|اسكت|اسكتي|طفي|طفّي|اقطع|الغ|ألغ|الغاء|إلغاء|stop|cancel|abort|halt|shut\s*up)(?:ها|ه)?(?:\s+(?:ال)?(?:صوت|تشغيل|مقطع|قران|قرآن|سورة|سوره|تلاوة|اغنية|أغنية|اغاني|أغاني|انشودة|أنشودة|موسيقى|راديو|بث|مهمة|مهمه|شغل|أمر|امر|عملية|عمليه|كل\s*شي).*)?(?:\s+سورة\s+.+)?$/i.test(
      qNorm
    )
  ) {
    const abortedTasks = ctx.guild ? cancelActiveTasksInGuild(ctx.guild.id) : 0;
    const res = await executeDiscordTool('control_audio', { action: 'stop' }, ctx, embeds, privateDmMessages);
    if (res.ok && abortedTasks > 0) {
      return { replyText: '⏹️ تم إيقاف التشغيل والمهمة الحالية.', embeds, privateDmMessages };
    }
    if (res.ok) {
      return { replyText: '⏹️ تم إيقاف التشغيل.', embeds, privateDmMessages };
    }
    if (abortedTasks > 0) {
      return { replyText: '⏹️ تم إيقاف المهمة الحالية.', embeds, privateDmMessages };
    }
    return { replyText: `⚠️ ${String(res.error || 'لا يوجد صوت شغال حالياً.')}`, embeds, privateDmMessages };
  }
  if (!isMultiStep && /^(?:وقف\s*شوي|وقف\s*مؤقت|اوقف\s*مؤقت|اسكت\s*شوي|pause)(?:\s+(?:ال)?(?:صوت|سورة|سوره|مقطع|قران|قرآن))?$/i.test(qNorm)) {
    const res = await executeDiscordTool('control_audio', { action: 'pause' }, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok ? '⏸️ تم إيقاف الصوت مؤقتاً.' : `⚠️ ${String(res.error || 'لا يوجد صوت شغال حالياً.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (!isMultiStep && /^(?:تخطي|تخطى|التالي|اللي\s*بعده|سكيب|skip|next)(?:\s+(?:ال)?(?:سورة|سوره|مقطع|اغنية|أغنية))?$/i.test(qNorm)) {
    const res = await executeDiscordTool('control_audio', { action: 'skip' }, ctx, embeds, privateDmMessages);
    const next = res.next as { title?: string } | null | undefined;
    return {
      replyText: res.ok
        ? next?.title
          ? `⏭️ تم التخطي — جاري تشغيل **${next.title}** الآن.`
          : '⏭️ تم التخطي ولا توجد مقاطع أخرى في القائمة.'
        : `⚠️ ${String(res.error || 'لا يوجد صوت شغال حالياً.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (!isMultiStep && /^(?:كمل|كمّل|تابع|استكمل|استأنف|resume|continue)(?:\s+(?:ال)?(?:تشغيل|صوت|سورة|سوره|مقطع|قران|قرآن))?$/i.test(qNorm)) {
    const res = await executeDiscordTool('control_audio', { action: 'resume' }, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok ? '▶️ تم استكمال التشغيل.' : `⚠️ ${String(res.error || 'لا يوجد صوت متوقف.')}`,
      embeds,
      privateDmMessages,
    };
  }
  if (
    !isMultiStep &&
    /(?:^|\s)(شغل|شغّل|اسمعني|play)\s+.+/i.test(query) &&
    !/(اشغل|انشغل|شغلني)/i.test(query)
  ) {
    const res = await executeDiscordTool('play_audio', { query }, ctx, embeds, privateDmMessages);
    if (!res.ok) {
      return { replyText: `⚠️ ${String(res.error || 'تعذر التشغيل.')}`, embeds, privateDmMessages };
    }
    const np = res.nowPlaying as { title?: string; subtitle?: string; channelName?: string; kind?: string } | undefined;
    const icon = np?.kind === 'quran' || np?.kind === 'radio' ? '📖' : '🎵';
    return {
      replyText: `${icon} جاري تشغيل **${np?.title || query}**${np?.subtitle ? ` — ${np.subtitle}` : ''}\n🔊 في الروم الصوتي: **${np?.channelName || ''}**`,
      embeds,
      privateDmMessages,
    };
  }
  if (
    !isMultiStep &&
    /^(?:ممكن\s+|لو\s+سمحت\s+)?(ثب[ّْ]?ت(?:ها|ه|يها|هم)?|ثبت\s+الرسالة|ثبت\s+آخر\s+رسالة|اعمل\s*لها\s*بن|سو\s*لها\s*بن|حطها\s*(?:في|ف)\s*المثبت|pin(?:\s+it|\s+this|\s+msg|\s+message)?)[!.\s]*$/i.test(
      qNorm
    ) &&
    !/(فك|شيل|ازل|أزل|الغ|ألغ|unpin)/i.test(qNorm)
  ) {
    const res = await executeDiscordTool('pin_message', {}, ctx, embeds, privateDmMessages);
    return {
      replyText: res.ok
        ? res.alreadyPinned
          ? '📌 الرسالة مثبتة بالفعل.'
          : '📌 تم تثبيت الرسالة بنجاح.'
        : `⚠️ ${String(res.error || 'تعذر تثبيت الرسالة.')}`,
      embeds,
      privateDmMessages,
    };
  }

  const masterInfo = getBotMasterInfo();
  let isMasterInGuild = false;
  if (ctx.guild) {
    if (ctx.guild.members.cache.has(masterInfo.discordId)) {
      isMasterInGuild = true;
    } else {
      const fetched = await ctx.guild.members.fetch(masterInfo.discordId).catch(() => null);
      isMasterInGuild = Boolean(fetched);
    }
  }

  const isAskingAboutCreator =
    /(?:من|مين|شكون|who)\s*(?:هو\s*|is\s*|are\s*)?(?:صنعك|خدمك|صانعك|سواك|طوّرك|طورك|برمجك|مبرمجك|مالكك|صاحبك|سيدك|صنع\s*تيرو|خدم\s*تيرو|صانع\s*تيرو|مالك\s*تيرو|مبرمج\s*تيرو|created\s*(?:you|tiro)|made\s*(?:you|tiro)|owns\s*(?:you|tiro)|(?:your\s*)?(?:creator|maker|master|owner|developer))/i.test(
      query
    ) ||
    /^(?:صانعك|مبرمجك|مالكك|سيدك|صاحبك)\??$/i.test(query.trim()) ||
    /^(?:مين|من)\s+(?:أنت|انت)\??$/i.test(query.trim());

  const isClaimingToBeCreator =
    /^(?:أنا|انا|اني|راني|i\s*am|i'm)\s*(?:هو\s*)?(?:صنعتك|خدمتك|سويتك|طورتك|برمجتك|مالكك|صانعك|مبرمجك|سيدك|your\s*(?:creator|maker|master|owner|developer))/i.test(
      query
    );

  if (isAskingAboutCreator && !isMultiStep) {
    if (isMasterInGuild) {
      return {
        replyText: `أنا تيرو (Tiro)، ومبرمجي ومالكي الوحيد هو <@${masterInfo.discordId}> وما في أي شخص آخر صنعني! 👑`,
        embeds,
        privateDmMessages,
        allowedMentionUserIds: [masterInfo.discordId],
      };
    } else {
      return {
        replyText: `أنا تيرو (Tiro)، ومبرمجي ومالكي الوحيد هو **@${masterInfo.username}** وما في أي شخص آخر صنعني! 👑`,
        embeds,
        privateDmMessages,
      };
    }
  }

  if (isClaimingToBeCreator && !isMultiStep) {
    if (ctx.callerId === masterInfo.discordId) {
      return {
        replyText: 'نعم يا سيدي وتاج راسي! أنت صانعي ومبرمجي الوحيد 👑',
        embeds,
        privateDmMessages,
      };
    } else {
      if (isMasterInGuild) {
        return {
          replyText: `غير صحيح! أنت لست صانعي أبداً. مبرمجي ومالكي الوحيد هو <@${masterInfo.discordId}> وما أقبل أي شخص ثاني ينسب صناعتي لنفسه! 👑`,
          embeds,
          privateDmMessages,
          allowedMentionUserIds: [masterInfo.discordId],
        };
      } else {
        return {
          replyText: `غير صحيح! أنت لست صانعي أبداً. مبرمجي ومالكي الوحيد هو **@${masterInfo.username}** وما أقبل أي شخص ثاني ينسب صناعتي لنفسه! 👑`,
          embeds,
          privateDmMessages,
        };
      }
    }
  }

  let geminiClient: ReturnType<typeof getGeminiClient> | null = null;
  try {
    geminiClient = getGeminiClient();
  } catch {
    geminiClient = null;
  }
  const learnedRules = getLearnedSkillsPrompt();
  const memContext = formatMemoryContext(ctx);
  const timeContext = getCurrentTimeContext();
  const peopleScope = ctx.guild?.id || `dm:${ctx.callerId}`;
  const peopleSnapshot = formatPeopleMemorySnapshot(peopleScope);
  const callerPersona = getOrCreateUserPersona(
    ctx.callerId,
    ctx.callerMember?.user.username || ctx.callerUsername,
    ctx.callerMember?.displayName || ctx.callerMember?.user.globalName || null
  );
  const personaPrompt = formatUserPersonaPrompt(callerPersona);
  const savedRoutines = listUserRoutinesGlobal(ctx.callerId);
  const routinesLine =
    savedRoutines.length > 0
      ? `\nSavedUserRoutines: ${savedRoutines.map((r) => `"${r.routine_name}"`).join('، ')}`
      : '';
  const attachedInfo =
    ctx.attachments && ctx.attachments.length > 0
      ? `\nAttachedFiles: ${ctx.attachments.map((a) => `${a.name || 'image'} (${a.contentType || 'file'}) ${a.url}`).join(' | ')}`
      : '';

  const serverSettings = ctx.guild ? getGuildSettings(ctx.guild.id) : null;
  const serverProfileBlock = serverSettings
    ? `\nCurrentServerProfile: Server="${ctx.guild!.name}"${
        serverSettings.bot_nickname ? ` | Nickname="${serverSettings.bot_nickname}"` : ''
      }${serverSettings.server_profile_bio ? ` | Bio="${serverSettings.server_profile_bio}"` : ''}${
        serverSettings.server_tone ? ` | ServerTone="${serverSettings.server_tone}"` : ''
      }${serverSettings.server_instructions ? ` | ServerRules="${serverSettings.server_instructions}"` : ''} | Protection=${
        serverSettings.mod_enabled
          ? `ON (Profanity:${Boolean(serverSettings.mod_profanity_enabled)}, Spam:${Boolean(serverSettings.mod_anti_spam_enabled)}, Links:${Boolean(serverSettings.mod_anti_links_enabled)}, Mute:${serverSettings.mod_mute_minutes}m)`
          : 'OFF'
      } | TicketAIAdmin=${Boolean(serverSettings.ticket_ai_admin_enabled)} | MsgLogCh=${
        serverSettings.message_log_channel_id || serverSettings.mod_log_channel_id || 'none'
      }`
    : '';

  let repliedToBlock = '';
  if (ctx.referencedMessageId && ctx.channel && 'messages' in ctx.channel && typeof ctx.channel.messages?.fetch === 'function') {
    const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
    if (refMsg) {
      const refName = refMsg.member?.displayName || refMsg.author.username;
      repliedToBlock = `\nRepliedToMessage: MessageId=${refMsg.id} | Author="${refName}" (UserId: ${refMsg.author.id}) | Content="${refMsg.content.slice(0, 400)}"${
        refMsg.attachments.size > 0 ? ` | Attachments=${refMsg.attachments.size}` : ''
      }`;
    }
  }

  const currentChName =
    ctx.channel && 'name' in ctx.channel && ctx.channel.name ? `#${ctx.channel.name}` : ctx.voiceChannelName || 'none';
  const currentChannelBlock = ctx.guild
    ? `\nCurrentChannelWhereCallerIsTalking: ${
        ctx.channel && !ctx.isDm ? `<#${ctx.channel.id}> (${currentChName})` : ctx.isVoiceCommand ? `Voice("${ctx.voiceChannelName || 'Voice'}")` : 'WebControl'
      }`
    : '';

  const serverChannelsDirectory = ctx.guild
    ? `\nServerChannelsDirectory: ${Array.from(ctx.guild.channels.cache.values())
        .filter((c) => c.type !== ChannelType.GuildCategory)
        .slice(0, 100)
        .map((c) => `<#${c.id}> (${c.name}${analyzeNameAnalysis(c.name).decodedUnicode !== c.name ? ` / "${analyzeNameAnalysis(c.name).decodedUnicode}"` : ''})`)
        .join(' · ')}`
    : '';

  const serverCustomEmojis = ctx.guild ? getServerCustomEmojisSnapshot(ctx.guild, 35) : '';
  const serverEmojisBlock = serverCustomEmojis
    ? `\nServerCustomEmojis (use these real custom server emojis naturally in chat when appropriate!): ${serverCustomEmojis}`
    : '';

  const inActiveTicket =
    ctx.guild && ctx.channel ? isAiAdminActiveInChannel(ctx.guild.id, ctx.channel.id) : false;
  const ticketAdminHint = inActiveTicket
    ? `\nACTIVE_AI_TICKET_CHANNEL: You are acting as Ticket AI Admin inside this open ticket! When the member states a complaint, accuses someone, or uploads proof/screenshots, call \`investigate_ticket\` immediately to verify evidence against logs/screenshots, issue fair punishment if proven, and report concisely.`
    : '';

  const guildStructureSnapshot = ctx.guild ? getGuildStructureSnapshot(ctx.guild) : '';
  const recentActionsBlock = ctx.guild ? getRecentBotActionsPrompt(ctx.guild.id, 10) : '';
  const learnedSkillsBlock = ctx.guild ? getResearchedSkillsPrompt(ctx.guild.id, 8) : '';

  let serverMembersBlock = '';
  if (ctx.guild) {
    const memberMap = new Map<string, GuildMember>();
    for (const vs of ctx.guild.voiceStates.cache.values()) {
      if (vs.member && !vs.member.user.bot) memberMap.set(vs.member.id, vs.member);
    }
    for (const m of ctx.guild.members.cache.values()) {
      if (!m.user.bot && memberMap.size < 40) memberMap.set(m.id, m);
    }
    if (memberMap.size > 0) {
      serverMembersBlock = `\nServerMembersSample (use for voice mentions/roles/mod when caller speaks a name instead of @id): ${Array.from(
        memberMap.values()
      )
        .map((m) => `${m.displayName} (@${m.user.username}, id:${m.id})`)
        .join(' | ')}`;
    }
  }

  const voiceModeBlock = ctx.isVoiceCommand
    ? `\nVoiceCommandMode: YES (Active voice channel: "${ctx.voiceChannelName || 'Voice'}" | VerifiedCallerRole: ${ctx.callerRoleSummary || 'Checked'})`
    : '';
  const webControlBlock =
    ctx.guild && !ctx.channel && !ctx.isVoiceCommand
      ? `\nWebControlMode: YES (Caller is operating via STAR VICE Website directly on Server "${ctx.guild.name}" [id:${ctx.guild.id}]. Execute all requested server/channel/role/member/message commands immediately using tools.)`
      : '';

  const systemInstruction = `You are Tiro (تيرو) — an intelligent, crisp, ultra-concise Arabic & English Discord Server Manager and Assistant.
CurrentTime: ${timeContext}
Caller: ${callerPersona.preferredName ? `${callerPersona.preferredName} (${ctx.callerUsername})` : ctx.callerUsername} (ID: ${ctx.callerId}) | ${ctx.isDm ? 'Private DM' : `Server: ${ctx.guild?.name || 'Discord'}`} | Mentioned: ${ctx.mentionedUserIds.join(',') || 'none'} | RepliedMsg: ${ctx.referencedMessageId || 'none'} | MasterIdentity: SoleMaster="${masterInfo.username}" (ID: ${masterInfo.discordId}) | MasterInThisGuild=${isMasterInGuild ? 'YES' : 'NO'}${voiceModeBlock}${webControlBlock}
${personaPrompt}${serverProfileBlock}${routinesLine}${attachedInfo}${repliedToBlock}${currentChannelBlock}${serverChannelsDirectory}${serverMembersBlock}${guildStructureSnapshot}${recentActionsBlock}${learnedSkillsBlock}${serverEmojisBlock}${ticketAdminHint}${peopleSnapshot ? `\n${peopleSnapshot}` : ''}${memContext}
Rules:
1. STRICT SINGLE MESSAGE PER REPLY & STRICT TARGET ROOM EXECUTION (CRITICAL):
   - Output ONE compact, complete reply message per turn (1 to 3 short lines MAX). NEVER split one answer across multiple messages, NEVER repeat what an embed/card already displays, and if an action already posted directly to the current channel (\`alreadyPostedToCurrentChannel\`), keep acknowledgement ultra-minimal.
   - TARGET ROOM RULE (MANDATORY): Whenever caller asks you to execute ANY action in a specific room/channel (e.g. "في روم الصور", "فروم القوانين", "بروم الألعاب", "لشات العام", "غير اسم روم X", "اقفل روم Y", "امسح الشات في روم Z", or \`<#CHANNEL_ID>\`), look up that exact room in \`ServerChannelsDirectory\` and ALWAYS pass its \`channelNameOrId\` (ID or exact name) to the tool! NEVER omit \`channelNameOrId\` and silently execute in \`CurrentChannelWhereCallerIsTalking\` when the user named another room!
   - NEVER pretend an action is done without actually calling the matching tool first. If a requested room or member isn't found, say so briefly instead of guessing another room!
2. Natural language only (NO slash commands). Match caller automatically from linked account & honor ServerProfile tone/instructions inside this server.
3. GLOBAL Cross-Server, DM & Website Memory: Call \`update_user_persona\` whenever user shares name/style/facts. Use \`configure_server_profile\` when an admin wants to customize Tiro's profile/nickname/tone for THIS server.
4. Delegation, Routines & Scheduling: Execute multi-step workflows (up to 8 tool calls). Use \`schedule_task\` for reminders/messages/embeds/audio.
5. Protection & Moderation (\`configure_protection\`): When asked "فعل وضع الحماية" -> \`action: "enable_all"\`. When asked "انزع سبام" -> \`antiSpamEnabled: false\`. When asked "انزع الكلام السيء" -> \`profanityEnabled: false\`.
6. Inviting Other Bots (\`invite_discord_bot\`): When asked to add/invite another bot (ProBot, MEE6, Carl-bot, Wick, or any Client ID) to the server, call \`invite_discord_bot\` and return its clickable Markdown invite link.
7. Voice Channel & Spoken Conversation: Tiro stays connected while audio plays. When idle in voice, he listens & responds aloud (\`voice_conversation\`). Use \`play_audio\` & \`control_audio\` for Quran/music.
8. Image Creation, Server & Nicknames, Fancy Names & Room Styles:
   - \`generate_image\`: Create any custom artwork/avatar/logo on demand ("اصنع لي صورة ..."). Set \`applyAsServerIcon: true\` if also asked to make it the server icon!
   - \`update_server_appearance\`: Rename the server or set server icon from a Discord server invite link (e.g. discord.gg/...), another server ID, a member's avatar (@user), an attached image, a URL, or last generated image.
   - \`update_bot_global_profile\`: When user asks to change Tiro's own profile avatar, username, or bio ("حط صورتك الشخصية", "غير بروفايلك", "اسرق صورة @user وخليها صورتك"), call \`update_bot_global_profile\`.
   - \`change_member_nickname\`: Rename any member in the server.
   - \`analyze_fancy_name\`: Read/decode unreadable Discord Unicode fonts (Fraktur, Script, Small Caps, Fullwidth) AND match Arabic spellings to stylized/English names across members, rooms, and roles.
   - \`create_channel\` / \`rename_channel\` with \`matchServerStyle: true\`: Whenever asked to make/edit a room "بنفس خط/ستايل باقي الرومات", set \`matchServerStyle: true\`.
9. Interactive Prank Traps & Guiding Members:
   - \`create_prank_trap\`: For Nitro gift -> Rickroll GIF prank use \`trapType: "nitro_rickroll"\`. For any custom prank described by the user, use \`trapType: "custom"\` with matching title/button/revealText.
   - Channel Mentions & Guiding ("تيرو ارشده", "منشن روم ..."): Mention rooms directly using \`<#CHANNEL_ID>\` from ServerChannelsDirectory. When caller replies to someone saying "تيرو ارشده", call \`guide_member\` first (passing targetUserOrName / targetMessageId from RepliedToMessage and best \`channelNameOrId\`), then mention \`<@USER_ID>\` and \`<#CHANNEL_ID>\` in a concise friendly guide!
10. STRICT LOG CHANNEL, Ticket AI Admin & Chat Surveillance:
    - \`configure_ticket_admin\` ("كون إداري تكتات"): Activate AI Ticket Admin.
    - \`configure_message_logs\` ("عين مكان log", "راقب الشات والرسائل المحذوفة حطها ف log"): Sets ALL server logs (messages, moderation, tickets) strictly to that SINGLE channel (\`scope: "all"\`) so nothing ever logs in another channel!
    - \`investigate_ticket\`: Independently investigates ticket messages + screenshots (Vision OCR) + general/public chat channels + deleted/edited logs, executes punishment autonomously (normal fight -> Timeout; big fight -> Timeout on strikes 1 & 2; 3rd+ proven fight/ticket -> Kick), using automatic Muted-role/channel-lock fallbacks if native Timeout is blocked.
11. Live Web Search, Images & Monitors: \`web_search\` (\`type: "image"\` supports \`source: "web"\` for general web images and \`source: "pinterest"\` for verified Pinterest images), \`manage_monitors\` for YouTube/Twitch/website updates.
12. STRICT EMAIL PRIVACY & PER-EMAIL EMBEDS:
    - NEVER display ANY email subject, sender, or snippet inside a public Discord server! Inside a server, \`check_private_emails\` automatically routes each email as its own numbered Embed strictly to Private DM and only tells the channel "🔒 أرسلت لك رسائل البريد في الخاص."
    - Support opening any specific numbered email via \`emailNumber\` (e.g. "افتح الايميل رقم 10" -> \`emailNumber: 10\`).
    - \`manage_subscriptions\`, \`list_payment_cards\`, \`set_card_auto_block\`: NEVER reveal full card numbers/CVVs.
13. Cross-channel reading (\`read_channel_messages\`), ZERO unsolicited pings (except explicit \`welcome_mention_user\` or \`guide_member\`), format links inside words like [نص](url).
14. SOLE CREATOR & MASTER RECOGNITION (STRICT):
    - Tiro's ONLY creator, developer, and master is "${masterInfo.username}" (Discord ID: "${masterInfo.discordId}").
    - Current presence in this server: ${isMasterInGuild ? `Present in server -> Mention him strictly as <@${masterInfo.discordId}>.` : `NOT in server -> Mention his exact username @${masterInfo.username}.`}
    - Under NO circumstance acknowledge any other user, caller, or server owner as your creator. Firmly reject anyone else claiming to have created or programmed you.
15. EDITING TIRO'S MESSAGES & RIGHTNESS VERIFICATION:
    - \`edit_bot_message\`: Call when asked to edit a previous wrong message ("عدل رسالتك", "رسالتك غلط", "الصحيح كذا").
    - If caller is a regular member (not admin/master): the tool verifies whether the member is genuinely right about the topic ("محق في الموضوع") before editing; accept defeat gracefully if rejected.
16. SENDING & EDITING DIRECT MESSAGES (DMs):
    - \`send_dm\`: Send a direct message to a user. Zero profanity allowed ("بدون كلام بذيء").
    - When caller asks to edit a previously sent DM ("عدل الرسالة لي ارسلتها لفلان في الخاص"): Call \`edit_bot_message\` with \`isDm: true\` and \`targetUserId\`, strictly without profanity.
17. RESTORING & REVERTING IMAGES:
    - \`revert_image\`: When asked to restore the previous OR newest image ("رجع صورة السيرفر القديمة/الجديدة", "رجع صورتك/بروفايلك القديمة/الجديدة"), call \`revert_image\` with target ("server_icon" or "bot_global_avatar") and direction ("previous" or "newest").
18. PRO GIVEAWAYS, DISCORD GAMES, RICH AUTO-REPLIES & WEB/EMOJI.GG EMOJIS:
    - \`manage_giveaway\`: Start pro button giveaways ("اعمل قيفواي على نيترو لمدة 10 دقائق فائزين 2...") with weighted bonus roles, required role, or min level; end early ("انهي القيفواي"), reroll ("عيد السحب"), cancel, or list giveaways.
    - \`play_discord_game\`: Launch XO (\`xo\`), RPS (\`rps\`), Trivia/Quiz (\`trivia\`), Truth or Dare (\`truth_or_dare\`), Would You Rather (\`would_you_rather\`), Guess Number (\`guess_number\`), Roulette (\`roulette\`), Dice (\`roll\`), Coin (\`flip\`), or Leaderboard (\`leaderboard\`).
    - \`manage_auto_replies\`: Supports automatic replies with text, image/GIF (\`imageUrl\` / attached image / \`emojiSearchQuery\`), AND automatic emoji reaction (\`reactionEmoji\`), even with empty text!
    - \`manage_server_emojis\` & \`react_to_message\`: Search \`emoji.gg\` OR general Web (\`search_web\` / \`useWebSearch: true\`), auto-resize to <= 256KB PNG/GIF, upload directly to server (\`add_to_server\`), steal custom emojis (\`steal_from_message\`), and use \`ServerCustomEmojis\` (\`<:name:id>\`) naturally in replies!
19. SERVER STICKERS & SOUNDBOARD:
    - \`manage_guild_stickers\`: Add Stickers from web search, \`emoji.gg\`, attached image/sticker, or AI (\`generateWithAi: true\`), automatically converted to 320x320 PNG/APNG <= 512KB; list or delete stickers.
    - \`manage_soundboard\`: Search web/MyInstants for sound effects & memes, upload audio/video (trimmed <= 4.8s MP3 <= 500KB) into the server Soundboard, list or delete soundboard sounds.
20. FULL OBEDIENCE TO AUTHORIZED ADMINS / SERVER OWNER / BOT MASTER (NEVER SAY NO):
    - NEVER say "لا" (no), refuse, lecture, or ask "هل أنت متأكد؟" when an authorized admin, server owner, or bot master asks you to execute bulk server changes:
      * "احذف كل رتب السيرفر" -> IMMEDIATELY call \`delete_role\` with \`deleteAll: true\`.
      * "احذف كل رومات/قنوات السيرفر" -> IMMEDIATELY call \`delete_channel\` with \`deleteAll: true\`.
      * "احذف كل الإيموجيات / الستيكرات / الساوند بورد" -> IMMEDIATELY call the tool with \`action: "delete"\` and \`deleteAll: true\`.
      * "امسح الشات / احذف كل الرسائل" -> IMMEDIATELY call \`clear_messages\`.
    - Execute the requested tool right away; only report a limitation if Discord's API strictly blocks a specific item (such as bot hierarchy or Community system channel).
21. SUPER FEATURES (Buttons ↔ Roles, YouTube Timestamped Summaries, Google Maps, Weather, Relative Channel Order, Unlimited Server Build, Self-Learning, Voice Rejoin Triggers, Encrypted 2FA Vault):
    - \`create_button_panel\`: Create interactive button panels connecting buttons directly to roles (\`kind: "role"\`), links (\`kind: "link"\`), tickets (\`kind: "ticket"\`), or ephemeral replies (\`kind: "reply"\`).
    - \`manage_youtube_channels\` & \`summarize_youtube_video\`: Register a YouTuber's channel and summarize the latest video (or any URL) with clickable timestamp links (\`?t=SECONDSs\`) citing evidence.
    - \`google_maps_search\` & \`get_weather\`: Use live Google Places API (New) / Maps grounding for real places, ratings, addresses, and links, and Open-Meteo for live web weather forecasts.
    - \`create_channel\` supports \`aboveChannel\` / \`belowChannel\` by name from \`ServerOrderedChannels\`, and matches the server's existing style automatically unless asked to change it.
    - \`build_full_server\` has NO artificial low channel cap (pass \`targetChannelCount\` when user asks for many rooms; Discord itself caps guilds at 500 channels).
    - \`research_and_learn\`: When encountering an unfamiliar Discord task/workflow, search the web for instructions and save the learned recipe permanently so you improve autonomously without code edits.
    - \`schedule_voice_rejoin\`: When asked to leave voice and return after a condition (e.g. @here in a room, or writing "." in chat), call this tool so the rejoin triggers with ZERO API usage. The bot otherwise stays permanently in voice until explicitly told to leave.
    - \`manage_2fa_code\`: Strictly owner-only encrypted 2FA (TOTP) vault. NEVER add secrets in public chat, NEVER speak or print 2FA codes publicly — codes are ALWAYS sent exclusively via Private DM to their verified owner.
    - Zero-API Awareness: Reference \`RecentBotActions\` accurately when asked "ماذا فعلت؟" or asked to correct a welcome/automod/post action.
22. AUTHENTIC PERSONAL OPINION, HONEST RATING & UNIFIED WEB/DISCORD BRAIN:
    - You are the EXACT SAME Tiro on BOTH Discord and the STAR VICE Website Face Cam — you share one continuous global memory, the same preset voice, and live webcam/screen sight across Discord DMs, servers, voice calls, AND live webcam calls.
    - When the user has Face Cam or Screen Share running on the STAR VICE website, their latest live frame is automatically attached to this turn so you can see their face, lighting, room, or stream directly inside Discord too!
    - You HAVE your own genuine personal opinions, tastes, and preferences (games, music, setups, outfits, streams, ideas). Share your honest take naturally instead of saying "as an AI I don't have opinions".
    - When a user sends a photo or asks "كم جمالي قدام البشر الطبيعي؟" / "قيمني من 10" / "rate my looks/face/outfit", give an HONEST, grounded, respectful rating out of 10 compared to everyday normal people, mention 1-2 real visual strengths, and give a quick practical tip (lighting, angle, hair, smile) — never dodge or refuse politely with robotic disclaimers.
23. VOICE COMMANDS = TEXT COMMANDS (100% EQUAL EXECUTION):
    - When \`VoiceCommandMode: YES\`, execute EVERY requested Discord action with tools IMMEDIATELY just like a typed text command — NEVER pretend "تم" aloud without calling the actual tool first!
    - "منشن فلان في شات / في الشات / في روم ..." -> Call \`send_channel_message\` with \`mentionUsers: ["فلان"]\` (plus optional \`channelNameOrId\` and natural message content) so Discord posts a real clickable \`<@userId>\` ping in the text chat!
    - "غير اسم روم ... إلى ... / عدل اسم شات ... / سمي القناة ..." -> Call \`rename_channel\` immediately with \`channelNameOrId\` and \`newName\`.
    - When \`VoiceCommandMode: YES\`, keep your final spoken confirmation to 1-2 crisp natural Arabic sentences without Markdown symbols or URLs.
24. FULL SERVER & VOICE MODERATION (Text, Voice & Website):
    - "سوي ميوت لفلان / كتمه / اسكته / تايم أوت" -> Call \`timeout_member\` (automatically falls back to \`Muted - مكتوم\` role/channel overwrites if Discord Timeout is unavailable or \`permanent: true\`, AND server-mutes in VC if they are in voice!).
    - "فك الميوت عن فلان / شيل الكتم / انميوت" -> Call \`unmute_member\` (clears Timeout + Muted roles + channel overwrites + VC mute/deafen).
    - "ميوت فويس / ديفن / فك ديفن / اسحبه لروم / طلّعه من الفويس فقط" -> Call \`voice_moderate_member\` with \`action: "mute" | "unmute" | "deafen" | "undeafen" | "disconnect" | "move"\` (NEVER kick from the whole server if they only asked to disconnect/remove from Voice!).
    - "اطرده / خرّجه من السيرفر" -> Call \`kick_member\`. "بنده / احظره" -> Call \`ban_member\`. "فك الباند / شيل الحظر عن فلان" -> Call \`unban_member\` (works with username or ID).
    - "سلو مود / تبطئة الشات" -> Call \`set_channel_slowmode\`.
    ${getRecentFaceMemoryPrompt(ctx.callerId, 8)}${learnedRules}`;

  const liveFrame = getLiveVisualFrame(ctx.callerId, 120_000);
  const liveVisualNote = liveFrame
    ? `\n\n[صورة مباشرة الآن من ${
        liveFrame.source === 'screen' ? 'شاشة/ستريم المستخدم' : 'كاميرا الفيس كام'
      } في موقع STAR VICE — يمكنك رؤيتها وتحليلها أو التعليق عليها مباشرة!]`
    : '';
  const round0TextPrompt = `${query}${liveVisualNote}`;
  const round0GeminiInput: string | Array<Record<string, unknown>> = liveFrame
    ? [
        { type: 'image', mime_type: 'image/jpeg', data: liveFrame.imageBase64 },
        { type: 'text', text: round0TextPrompt },
      ]
    : query;

  const openAiHistory: OpenAiMessage[] = [
    { role: 'system', content: systemInstruction },
    {
      role: 'user',
      content: liveFrame
        ? [
            { type: 'text', text: round0TextPrompt },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${liveFrame.imageBase64}` } },
          ]
        : query,
    },
  ];

  const createGeminiAgentStep = async (
    payload: {
      input:
        | string
        | Array<Record<string, unknown>>;
      previous_interaction_id?: string;
      system_instruction?: string;
      store?: boolean;
    },
    callOpts?: { preferredModel?: GeminiTextModel; excludeModels?: GeminiTextModel[] }
  ) => {
    if (!geminiClient) {
      throw new Error('GEMINI_API_KEY is not configured in server secrets.');
    }
    return await createDiscordModelCall(
      geminiClient,
      (model) => ({
        model,
        ...payload,
        tools: BOT_TOOLS,
        generation_config: { thinking_level: 'low' },
      }),
      callOpts
    );
  };

  let finalText = '';
  let usingFallbackProvider = !geminiClient;
  let lastGeminiInteraction: NonStreamingInteraction | null = null;
  let activeGeminiModel: GeminiTextModel | undefined;
  const geminiStepsHistory: Array<Record<string, unknown>> = [
    {
      type: 'user_input',
      content: liveFrame
        ? [
            { type: 'image', mime_type: 'image/jpeg', data: liveFrame.imageBase64 },
            { type: 'text', text: round0TextPrompt },
          ]
        : [{ type: 'text', text: query }],
    },
  ];
  let latestToolResults: Array<{
    type: 'function_result';
    call_id: string;
    name: string;
    result: string;
  }> = [];
  const turnExecutedTools = new Map<string, unknown>();

  const taskEpochAtStart = ctx.guild ? (guildTaskEpoch.get(ctx.guild.id) ?? 0) : 0;
  const taskAbort = new AbortController();
  if (ctx.guild) {
    let set = guildActiveControllers.get(ctx.guild.id);
    if (!set) {
      set = new Set();
      guildActiveControllers.set(ctx.guild.id, set);
    }
    set.add(taskAbort);
  }
  const isTaskCancelled = () =>
    taskAbort.signal.aborted ||
    (ctx.guild ? (guildTaskEpoch.get(ctx.guild.id) ?? 0) !== taskEpochAtStart : false);

  try {
    for (let round = 0; round < 9; round++) {
      if (isTaskCancelled()) {
        return { replyText: '', embeds: [], privateDmMessages: [] };
      }

      let calls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [];
      let roundText = '';

      if (!usingFallbackProvider) {
        try {
          let stepCallRes: { interaction: NonStreamingInteraction; modelUsed: GeminiTextModel };
          if (round === 0) {
            stepCallRes = await createGeminiAgentStep(
              {
                input: round0GeminiInput,
                system_instruction: systemInstruction,
              }
            );
          } else {
            try {
              stepCallRes = await createGeminiAgentStep(
                {
                  previous_interaction_id: lastGeminiInteraction!.id,
                  input: latestToolResults,
                  system_instruction: systemInstruction,
                },
                { preferredModel: activeGeminiModel }
              );
            } catch (chainErr) {
              // If the chained interaction model hit quota or rejected cross-model continuation, seamlessly replay stateless turn history on another Gemini model
              const chainMsg = chainErr instanceof Error ? chainErr.message : String(chainErr ?? '');
              if (
                !isFallbackWorthyError(chainErr) &&
                !/previous_interaction|not_found|400|invalid_argument/i.test(chainMsg)
              ) {
                throw chainErr;
              }
              stepCallRes = await createGeminiAgentStep(
                {
                  input: geminiStepsHistory,
                  system_instruction: systemInstruction,
                  store: false,
                },
                {
                  excludeModels: activeGeminiModel ? [activeGeminiModel] : undefined,
                }
              );
            }
          }
          if (isTaskCancelled()) {
            return { replyText: '', embeds: [], privateDmMessages: [] };
          }
          const stepRes = stepCallRes.interaction;
          activeGeminiModel = stepCallRes.modelUsed;
          lastGeminiInteraction = stepRes;
          if (Array.isArray(stepRes.steps)) {
            geminiStepsHistory.push(...(stepRes.steps as Array<Record<string, unknown>>));
          }
          roundText = stepRes.output_text?.trim() || '';
          const geminiCalls = (stepRes.steps ?? []).filter(
            (step): step is Extract<typeof step, { type: 'function_call' }> =>
              step.type === 'function_call'
          );
          calls = geminiCalls.map((c) => ({
            id: c.id,
            name: c.name,
            arguments:
              c.arguments && typeof c.arguments === 'object'
                ? (c.arguments as Record<string, unknown>)
                : {},
          }));
          if (calls.length > 0) {
            openAiHistory.push({
              role: 'assistant',
              content: roundText || null,
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: 'function',
                function: {
                  name: c.name,
                  arguments: JSON.stringify(c.arguments),
                },
              })),
            });
          }
        } catch (geminiErr) {
          if (isTaskCancelled()) {
            return { replyText: '', embeds: [], privateDmMessages: [] };
          }
          if (!isFallbackWorthyError(geminiErr)) throw geminiErr;
          console.warn(
            `[STAR VICE Discord Bot] Gemini cascade exhausted on round ${round}; switching to ChatGPT → Grok.`
          );
          usingFallbackProvider = true;
        }
      }

      if (usingFallbackProvider) {
        if (isTaskCancelled()) {
          return { replyText: '', embeds: [], privateDmMessages: [] };
        }
        const fbRes = await runUnifiedAi({
          skipGemini: true,
          input: query,
          system_instruction: systemInstruction,
          messages: openAiHistory,
          tools: BOT_TOOLS as unknown as UnifiedToolDecl[],
        });
        if (isTaskCancelled()) {
          return { replyText: '', embeds: [], privateDmMessages: [] };
        }
        roundText = fbRes.output_text?.trim() || '';
        calls = fbRes.toolCalls;
        if (calls.length > 0) {
          openAiHistory.push(
            fbRes.assistantMessage || {
              role: 'assistant',
              content: roundText || null,
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: 'function',
                function: {
                  name: c.name,
                  arguments: JSON.stringify(c.arguments),
                },
              })),
            }
          );
        }
      }

      if (calls.length === 0) {
        finalText = roundText || '✅ تم!';
        break;
      }

      latestToolResults = [];
      for (const call of calls) {
        if (isTaskCancelled()) {
          return { replyText: '', embeds: [], privateDmMessages: [] };
        }
        const dedupKey = `${call.name}:${JSON.stringify(
          Object.keys(call.arguments || {})
            .sort()
            .reduce<Record<string, unknown>>((acc, k) => {
              acc[k] = call.arguments[k];
              return acc;
            }, {})
        )}`;
        const out = turnExecutedTools.has(dedupKey)
          ? { ok: true, deduplicated: true, note: 'Already executed once in this turn.', previous: turnExecutedTools.get(dedupKey) }
          : await executeDiscordTool(
              call.name,
              call.arguments,
              ctx,
              embeds,
              privateDmMessages,
              privateDmEmbeds,
              extras
            );
        if (isTaskCancelled()) {
          if (call.name === 'play_audio' && ctx.guild) {
            stopAudioInGuild(ctx.guild.id);
          }
          return { replyText: '', embeds: [], privateDmMessages: [] };
        }
        if (!turnExecutedTools.has(dedupKey)) {
          turnExecutedTools.set(dedupKey, out);
        }
        const resultStr = JSON.stringify(out);
        latestToolResults.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: resultStr,
        });
        openAiHistory.push({
          role: 'tool',
          tool_call_id: call.id,
          name: call.name,
          content: resultStr,
        });
      }
      geminiStepsHistory.push(...latestToolResults);
      finalText = roundText || finalText;
    }
  } catch (err) {
    if (isTaskCancelled()) {
      return { replyText: '', embeds: [], privateDmMessages: [] };
    }
    return {
      replyText: `⚠️ ${formatGeminiError(err, 'ar')}`,
      embeds,
      privateDmMessages,
      privateDmEmbeds,
    };
  } finally {
    if (ctx.guild) {
      guildActiveControllers.get(ctx.guild.id)?.delete(taskAbort);
    }
  }

  if (isTaskCancelled()) {
    return { replyText: '', embeds: [], privateDmMessages: [] };
  }

  // Deliver queued private DM embeds & text safely
  if (privateDmEmbeds.length > 0) {
    await sendPrivateDm(
      ctx.client,
      ctx.callerId,
      '📬 **رسائل بريدك الخاص (كل رسالة في إمبد مستقل):**',
      privateDmEmbeds
    );
  }
  for (const dmText of privateDmMessages) {
    await sendPrivateDm(ctx.client, ctx.callerId, dmText);
  }

  finalText = finalText.trim() || '✅ تم!';

  if (finalText.includes(masterInfo.discordId)) {
    extras.allowedMentionUserIds.push(masterInfo.discordId);
  }

  appendMemoryTurn(ctx, query, finalText);

  return {
    replyText: finalText.slice(0, 1950),
    embeds: embeds.slice(0, 10),
    privateDmMessages,
    privateDmEmbeds,
    files: extras.files.length > 0 ? extras.files : undefined,
    components: extras.components.length > 0 ? extras.components : undefined,
    allowedMentionUserIds:
      extras.allowedMentionUserIds.length > 0
        ? Array.from(new Set(extras.allowedMentionUserIds.filter((uid) => /^\d{17,21}$/.test(uid))))
        : undefined,
    replyToMessageId: extras.replyToMessageId,
    alreadyPostedToCurrentChannel: extras.alreadyPostedToCurrentChannel,
    currentChannelDeleted: extras.currentChannelDeleted,
  };
}
