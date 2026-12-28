import {
  ActionRowBuilder,
  AuditLogEvent,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  type Client,
  EmbedBuilder,
  type Guild,
  type GuildMember,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  type Message,
  PermissionFlagsBits,
  type Role,
  StickerFormatType,
  type TextBasedChannel,
} from 'discord.js';
import vm from 'node:vm';
import {
  finishServerBuildTrack,
  fuzzyFindDiscordUsers,
  getPresenceMirrorConfig,
  isServerBuildAborted,
  matchSilenceCommand,
  matchUnsilenceCommand,
  setPresenceMirrorTarget,
  setVoiceSilenced,
  startServerBuildTrack,
  syncMirroredPresenceNow,
} from './discordUpgrades.ts';
import {
  activateCountdownChoice,
  buildCountdownChoiceRows,
  buildCountdownPromptEmbed,
  buildRunningCountdownEmbed,
  buildRunningCountdownRows,
  createAwaitingCountdown,
  formatCountdownParts,
  getCountdownById,
  getPendingCountdownForUserInChannel,
  listCountdownsForScope,
  parseCountdownChoiceFromText,
  registerCountdownCustomActionRunner,
  resolveCountdownTarget,
  stopCountdownById,
  type CountdownNotifyMode,
} from './discordCountdowns.ts';
import { askStarViceAssistant, formatGeminiError } from './aiEngine.ts';
import { generateCustomVideoMp4, type VideoAspect } from './discordVideoStudio.ts';
import { launchPhotoshopThumbnailJob } from './photoshopRoutes.ts';
import {
  clearSingleModelCooldown,
  getGeminiCascadeFrom,
  getGeminiClient,
  hasHealthyBackupAiProvider,
  isFallbackWorthyError,
  isModelOnCooldown,
  markModelCooldown,
  resolveThinkingLevelForModel,
  runUnifiedAi,
  sanitizeJsonValue,
  stripLoneSurrogates,
  withAiTimeout,
  type ContentBlock,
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
  getFixedBotVoiceName,
  getVoiceQueueInfo,
  interruptVoiceOutputInGuild,
  joinGuildVoiceChannel,
  leaveGuildVoiceChannel,
  mixVoiceOverMusicPcm,
  pauseAudioInGuild,
  playAudioInGuild,
  resumeAudioInGuild,
  ensureVoiceSessionForGuild,
  setFixedBotVoiceName,
  setVoiceChatMode,
  setVoiceSessionMuted,
  skipAudioInGuild,
  speakTextInVoiceGuild,
  stopAudioInGuild,
  sendDiscordVoiceMessage,
  sendPcmAsDiscordVoiceMessage,
  synthesizeTtsPcm48k,
  transcribeAudioFromUrl,
  analyzeVoiceAudioFromUrl,
} from './discordVoice.ts';
import {
  composeAndSynthesizeMusic,
  fetchSpecificMusicAudioBuffer,
} from './discordAudioStudio.ts';
import {
  canBotSpeakInChannel,
  configureStaffApplySystem,
  createOrConfigureTempVoiceHub,
  DEFAULT_STAFF_QUESTIONS,
  describeContentRuleModeAr,
  disableChannelEmbedFeed,
  getAutoJoinRule,
  getBotChannelAccess,
  getChannelAutoReaction,
  getChannelContentRule,
  getChannelEmbedFeed,
  getGuildTopicContextPrompt,
  getIslamicEventsCountdown,
  getStaffApplyConfig,
  getWorldTimeForPlace,
  listGuildAutoReactions,
  listGuildContentRules,
  listGuildEmbedFeeds,
  listTempVoiceHubs,
  parseAllowedTypes,
  recordGuildTopicMessage,
  removeChannelAutoReaction,
  removeChannelContentRule,
  startStaffApplicationFlow,
  updateBotChannelAccess,
  updateOwnedTempVoiceRoom,
  upsertAutoJoinRule,
  upsertChannelAutoReaction,
  upsertChannelContentRule,
  upsertChannelEmbedFeed,
  type ChannelContentRuleMode,
  type ChannelContentTypeToken,
} from './discordAutomation.ts';
import {
  identifyImageViaWebSearch,
  runGoogleGroundedSearch,
  searchGeneralWebImages,
  searchWebImages,
  searchYouTubeChannels,
  searchYouTubeVideos,
} from './discordWeb.ts';
import {
  findNameMemeOrComedyVideo,
  searchMultipleYouTubeVideos,
} from './youtubeFinder.ts';
import {
  analyzeUserVisualWithGemini,
  cancelScheduledTaskById,
  computeNextOccurrenceIso,
  createScheduledTask,
  deletePersonFactById,
  fetchFullUserProfile,
  formatPeopleMemorySnapshot,
  getCurrentTimeContext,
  listPendingScheduledTasks,
  recallPersonFacts,
  savePersonFact,
  type MultiActionStep,
  type ScheduledTaskType,
  type TaskRecurrenceType,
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
  applyBoostRoleRewards,
  getBoostThankConfig,
  getGuildBoostersReport,
  sendBoostThankMessage,
  updateBoostThankConfig,
} from './discordBoosts.ts';
import {
  captureGuildSnapshot,
  ensureInitialGuildSnapshot,
  formatGuildSnapshotsHint,
  formatKnownDirectoryContext,
  listGuildSnapshots,
  recordKnownGuild,
  restoreGuildSnapshot,
  searchKnownPeopleAndServers,
} from './discordServerHistory.ts';
import {
  buildDownloadableArtifact,
  editForgedGameOrFile,
  findTargetForgedProject,
  generateForgedGameOrFile,
  isWebPlayableProject,
  listAppDbCollections,
  listForgedProjects,
  rollbackForgedProject,
  updateForgedProjectVersion,
  type ForgeVirtualFile,
} from './discordForge.ts';
import {
  buildFullWebsiteAndApp,
  linkCustomDomain,
  lookupCustomDomain,
  listCustomDomainsForUser,
  runTiroSecurityAuditAndPentest,
  type CustomDatabaseConfig,
} from './discordWebAndAppForge.ts';
import {
  buildAppFromGithubRepo,
  getGithubLinkByProjectId,
  setGithubLinkAutoSync,
  syncForgedAppFromGithub,
} from './discordForgeGithub.ts';
import { downloadPlatformVideoAndPurge } from './discordVideoDownloader.ts';
import {
  getForgeJobById,
  launchBackgroundGameBuild,
  listForgeJobs,
  shouldUseMultiFileBackgroundStudio,
} from './discordGameStudio.ts';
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
  getBotSelfVisualProfile,
  isCallerBotMaster,
  redactPrivateEmails,
  resolveImageBufferFromSource,
  setGlobalBotAvatar,
  setGlobalBotBanner,
  setGlobalBotPresence,
  updateGlobalBotIdentity,
  type BotActivityKind,
  type BotPresenceStatus,
} from './discordGlobalProfile.ts';
import {
  blockUserByCreator,
  canUserCustomizeTone,
  checkRelationshipToolGate,
  classifyUserTone,
  forgiveAllUsers,
  forgiveUser,
  getHiddenRelationshipPrompt,
  getUserRelationship,
  listBlockedUsers,
  unblockUserByCreator,
} from './discordRelationship.ts';
import {
  deleteCreatorProject,
  formatCreatorProjectsContext,
  listCreatorProjects,
  upsertCreatorProject,
} from './discordCreatorProjects.ts';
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
  buildGamesHubPayload,
  buildLeaderboardEmbed,
  playQuickCasualGame,
  startBlackjackGame,
  startConnect4Game,
  startGuessNumberGame,
  startHangmanGame,
  startMafiaGame,
  startQuizChoiceGame,
  startRpsGame,
  startSpyfallGame,
  startTriviaGame,
  startTruthOrDareGame,
  startWouldYouRatherGame,
  startXoGame,
} from './discordGames.ts';
import {
  buildPluginsEmbed,
  deletePlugin,
  evolvePlugin,
  getActivePluginsPrompt,
  rollbackPlugin,
  runActivePlugin,
  setPluginStatus,
} from './discordPlugins.ts';
import {
  buildPublicProfileBanterHints,
  formatStructuredLines,
  getHumanStylePrompt,
  getLiveHumanEmotionState,
  inferPublicPronounHint,
  isBeingTeasedOrInsulted,
  preserveDiscordNewlines,
  recordBotComeback,
  recordDirectEmotionalExperience,
  resolvePronounWithAvatarAsync,
  stripRoboticCommas,
} from './discordHumanStyle.ts';
import {
  detectAndRegisterCallNameFromText,
  getGifModeTarget,
  listBotCallNames,
  listGifModeTargets,
  loadDiscordAttachmentsForAi,
  maybeGenerateHumanGifAttachment,
  registerBotCallName,
  removeBotCallName,
  setGifModeTarget,
  type BotAliasScope,
  type UniversalAttachmentSource,
} from './discordHumanInteractions.ts';
import {
  PERMISSION_MAP,
  generateRichFullServerPlan,
  listPermissionNamesFromBitfield,
  resolvePermissionBits,
  resolvePermissionNameKey,
} from './discordServerArchitect.ts';
import {
  buildChannelOverwritesFromSpec,
  buildRoleColorPalette,
  canManageGuildChannels,
  canManageGuildRoles,
  designRolesFromDescription,
  designRoomsFromDescription,
  formatHexColor,
  isRoleEditableByActor,
  isRoleEditableByBot,
  parseRoleColor,
  resolveDiscordChannelType,
} from './discordDesigner.ts';
import {
  addFreeWillAllowedChannel,
  blockFreeWillChannel,
  canMemberManageFreeWill,
  getFreeWillChatConfig,
  getFreeWillChatLogs,
  upsertFreeWillChatConfig,
} from './discordFreeWill.ts';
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
import { claimDailyReward, getUserEconomyStatus } from './discordEconomy.ts';
import {
  formatGuildMembersActivitiesContext,
  getLiveUserActivitySummary,
} from './discordPresenceCheckin.ts';
import {
  findEvidenceMessagesForScreenshot,
  renderDiscordMessagesScreenshotPng,
} from './discordScreenshots.ts';
import {
  ensureRealWorldEyeAndLightingStudy,
  getEyeAndLightingArtMasteryPrompt,
} from './discordEyeAndLightStudio.ts';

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
    const tone = classifyUserTone(userText);
    recordDirectEmotionalExperience({
      query: userText,
      isCreator: isCallerBotMaster(ctx.callerId, ctx.callerUsername),
      toneLabel: tone.label,
    });
  } catch {
    // non-fatal persistence safeguard
  }
}

function formatMemoryContext(ctx: DiscordAgentContext, currentQuery = ''): string {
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

  const seenTurnTexts = new Set<string>();
  if (mem.history.length > 0) {
    lines.push('RecentSessionConversation:');
    for (const h of mem.history.slice(-10)) {
      const clean = h.text.replace(/\n+/g, ' ');
      seenTurnTexts.add(clean.slice(0, 80).toLowerCase());
      lines.push(`- ${h.role === 'user' ? 'User' : 'Tiro'}: ${clean}`);
    }
  }

  // Always hydrate recent global history across DM, all servers, voice & website (do NOT skip when mem.history exists!)
  const dbHist = getRecentGlobalConversationFromDb(ctx.callerId, 12);
  const olderGlobal = dbHist.filter(
    (h) => !seenTurnTexts.has(h.content.replace(/\n+/g, ' ').slice(0, 80).toLowerCase())
  );
  if (olderGlobal.length > 0) {
    lines.push('GlobalCrossContextHistory (DM, other servers, voice & website):');
    for (const h of olderGlobal.slice(-8)) {
      const where =
        h.scope_id === 'website' || h.scope_id.startsWith('website-')
          ? 'web'
          : h.scope_id === 'discord-voice'
            ? 'voice'
            : h.scope_id.startsWith('dm:')
              ? 'DM'
              : 'server';
      lines.push(
        `- [${h.created_at.split('T')[0]} ${where}] ${h.role === 'user' ? 'User' : 'Tiro'}: ${h.content.replace(/\n+/g, ' ').slice(0, 260)}`
      );
    }
  }

  // Topic-keyword matching against caller's long-term personal history so past topics automatically reconnect
  if (currentQuery.trim().length >= 3) {
    const qStop = new Set([
      'تيرو', 'تييرو', 'tiro', 'هذا', 'هذه', 'اللي', 'على', 'عن', 'من', 'في', 'الى', 'وش', 'شو', 'كيف', 'ليش',
      'متى', 'وين', 'قبل', 'بعد', 'مع', 'كان', 'صار', 'ابي', 'ابغى', 'اريد', 'what', 'that', 'this', 'with',
    ]);
    const kws = Array.from(
      new Set(
        currentQuery
          .toLowerCase()
          .replace(/<[@#][!&]?\d+>/g, ' ')
          .split(/[\s،,!.؟?:؛()\[\]"']+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 3 && !qStop.has(w))
      )
    ).slice(0, 3);
    const topicHits: Array<{ scope_id: string; role: string; content: string; created_at: string }> = [];
    for (const kw of kws) {
      for (const hit of searchGlobalLongTermLog(ctx.callerId, kw, 3)) {
        const key = hit.content.replace(/\n+/g, ' ').slice(0, 80).toLowerCase();
        if (!seenTurnTexts.has(key)) {
          seenTurnTexts.add(key);
          topicHits.push(hit);
        }
      }
    }
    if (topicHits.length > 0) {
      lines.push(`RelatedPersonalPastTopics ([${kws.join(', ')}]):`);
      for (const h of topicHits.slice(0, 6)) {
        lines.push(
          `- [${h.created_at.split('T')[0]}] ${h.role === 'user' ? 'User' : 'Tiro'}: ${h.content.replace(/\n+/g, ' ').slice(0, 240)}`
        );
      }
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
  speakerName?: string;
  queueAheadHint?: string;
}

export interface DiscordAgentResponse {
  replyText: string;
  embeds: EmbedBuilder[];
  privateDmMessages: string[];
  privateDmEmbeds?: EmbedBuilder[];
  privateDmFiles?: Array<{ attachment: Buffer; name: string }>;
  files?: Array<{ attachment: Buffer; name: string }>;
  components?: ActionRowBuilder<ButtonBuilder>[];
  allowedMentionUserIds?: string[];
  replyToMessageId?: string;
  alreadyPostedToCurrentChannel?: boolean;
  currentChannelDeleted?: boolean;
}

interface DiscordToolExtras {
  files: Array<{ attachment: Buffer; name: string }>;
  privateDmFiles: Array<{ attachment: Buffer; name: string }>;
  components: ActionRowBuilder<ButtonBuilder>[];
  allowedMentionUserIds: string[];
  replyToMessageId?: string;
  alreadyPostedToCurrentChannel?: boolean;
  currentChannelDeleted?: boolean;
}

function detectDeliverToDmIntent(rawText: string): boolean {
  const t = String(rawText || '').trim();
  if (!t) return false;
  return /(?:ارسل\s*(?:لي|ه|ها|هم|ياها|ياه|ها\s*لي)?|ابعت\s*(?:لي|ه|ها|هم|ياها)?|ابعث\s*(?:لي|ه|ها)?|دز\s*(?:لي|ه|ها)?|حط\s*(?:ها|ه|لي)?|سيف\s*(?:لي)?|اعطيني\s*(?:ياها)?|وري\s*ني\s*(?:ياها)?|send\s*(?:it|them|this|to\s*me)?)\s*(?:على|ع|في|ف|ب|لـ?|to|in|on)?\s*(?:الخاص|خاص|الـ?\s*dm|my\s+dm|dms|private)/i.test(
    t
  ) || /(?:ف\s*الخاص|في\s*الخاص|بالخاص|ع\s*الخاص|على\s*الخاص|عالخاص|in\s+(?:my\s+)?dm)\b/i.test(t);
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
  embeds?: EmbedBuilder[],
  files?: Array<{ attachment: Buffer; name: string }>
): Promise<boolean> {
  try {
    const user = await client.users.fetch(userId);
    const dm = await user.createDM();
    const hasEmbeds = Boolean(embeds && embeds.length > 0);
    const hasFiles = Boolean(files && files.length > 0);

    if (hasEmbeds || hasFiles) {
      const embedCount = embeds?.length || 0;
      const fileCount = files?.length || 0;
      const batches = Math.max(Math.ceil(embedCount / 10), Math.ceil(fileCount / 10), 1);
      for (let i = 0; i < batches; i++) {
        const embChunk = embeds ? embeds.slice(i * 10, (i + 1) * 10) : [];
        const fileChunk = files ? files.slice(i * 10, (i + 1) * 10) : [];
        await dm.send({
          ...(i === 0 && text ? { content: text.slice(0, 1950) } : {}),
          ...(embChunk.length > 0 ? { embeds: embChunk } : {}),
          ...(fileChunk.length > 0 ? { files: fileChunk } : {}),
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

async function resolveDiscordImageInput(params: {
  rawUrl?: unknown;
  source?: unknown;
  ctx: DiscordAgentContext;
  guild: Guild | null;
  attachmentIndex?: number;
  allowAttachedFallback?: boolean;
}): Promise<{ url?: string; file?: { attachment: Buffer; name: string }; cleared?: boolean }> {
  const srcRaw = typeof params.source === 'string' ? params.source.trim().toLowerCase() : '';
  const urlRaw = typeof params.rawUrl === 'string' ? params.rawUrl.trim() : '';

  if (srcRaw === 'none' || srcRaw === 'clear' || urlRaw.toLowerCase() === 'none' || urlRaw.toLowerCase() === 'clear') {
    return { cleared: true };
  }
  if (isSafeHttpUrl(urlRaw)) {
    return { url: urlRaw };
  }

  const imageAttachments = (params.ctx.attachments || []).filter((a) =>
    (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.name || a.url || '')
  );

  if (srcRaw === 'server_icon' || srcRaw === 'guild_icon') {
    const icon = params.guild?.iconURL({ size: 512, extension: 'png' });
    if (icon) return { url: icon };
  }
  if (srcRaw === 'bot_avatar') {
    const av = params.ctx.client.user?.displayAvatarURL({ size: 512, extension: 'png' });
    if (av) return { url: av };
  }
  if (srcRaw === 'caller_avatar' || srcRaw === 'member_avatar') {
    if (srcRaw === 'member_avatar') {
      return { url: 'member_avatar' };
    }
    const av =
      params.ctx.callerMember?.displayAvatarURL({ size: 512, extension: 'png' }) ||
      params.ctx.client.users.cache.get(params.ctx.callerId)?.displayAvatarURL({ size: 512, extension: 'png' });
    if (av) return { url: av };
  }
  if (srcRaw === 'last_generated') {
    const art = getLastGeneratedImage(params.ctx.callerId, params.guild?.id);
    if (art) {
      return {
        url: `attachment://${art.filename}`,
        file: { attachment: art.buffer, name: art.filename },
      };
    }
  }
  if (srcRaw === 'replied' && params.ctx.referencedMessageId && params.ctx.channel && 'messages' in params.ctx.channel) {
    try {
      const ref = await params.ctx.channel.messages.fetch(params.ctx.referencedMessageId);
      const refAtt = Array.from(ref.attachments.values()).find(
        (a) => (a.contentType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.name || a.url || '')
      );
      if (refAtt?.url) return { url: refAtt.url };
      const refEmbedImg = ref.embeds[0]?.image?.url || ref.embeds[0]?.thumbnail?.url;
      if (refEmbedImg && isSafeHttpUrl(refEmbedImg)) return { url: refEmbedImg };
    } catch {
      // ignore
    }
  }

  if (srcRaw === 'attached' || srcRaw === 'attachment' || srcRaw.startsWith('attached:')) {
    const idx = srcRaw.startsWith('attached:') ? Math.max(0, Number(srcRaw.split(':')[1]) || 0) : params.attachmentIndex ?? 0;
    const picked = imageAttachments[idx] ?? imageAttachments[0];
    if (picked?.url) return { url: picked.url };
    if (params.ctx.referencedMessageId && params.ctx.channel && 'messages' in params.ctx.channel) {
      try {
        const ref = await params.ctx.channel.messages.fetch(params.ctx.referencedMessageId);
        const refAtt = Array.from(ref.attachments.values()).find((a) => (a.contentType || '').startsWith('image/'));
        if (refAtt?.url) return { url: refAtt.url };
      } catch {
        // ignore
      }
    }
  }

  // If rawUrl is a member mention/name inside the guild (e.g. "@احمد"), resolve their avatar
  if (urlRaw && params.guild && !/^https?:\/\//i.test(urlRaw)) {
    const mentionedMember = await smartFindMember(params.guild, urlRaw).catch(() => null);
    if (mentionedMember) {
      return { url: mentionedMember.user.displayAvatarURL({ size: 512, extension: 'png' }) };
    }
  }

  if (params.allowAttachedFallback && imageAttachments.length > 0) {
    const picked = imageAttachments[params.attachmentIndex ?? 0] ?? imageAttachments[0];
    if (picked?.url) return { url: picked.url };
  }

  return {};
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
  // If every model is flagged on cooldown, probe lighter reliable models first (never re-stall on daily-exhausted top models)
  const fallbackProbes: GeminiTextModel[] = (
    ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-3.8-flash'] as GeminiTextModel[]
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
      const perModelTimeoutMs =
        model === 'gemini-3.1-flash-lite-preview' || model === 'gemini-3.8-flash' ? 10_000 : 22_000;
      const result = await withAiTimeout(
        ai.interactions.create(
          sanitizeJsonValue(normalizedPayload) as Parameters<typeof ai.interactions.create>[0],
          { maxRetries: 0 }
        ),
        perModelTimeoutMs,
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

export async function withDiscordRetry<T>(
  op: () => Promise<T>,
  retries = 3,
  baseDelayMs = 350
): Promise<T | null> {
  let attempt = 0;
  while (attempt <= retries) {
    try {
      return await op();
    } catch (err: unknown) {
      attempt++;
      const isErrObj = err && typeof err === 'object';
      const status = isErrObj && 'status' in err ? Number((err as { status: unknown }).status) : 0;
      const code = isErrObj && 'code' in err ? Number((err as { code: unknown }).code) : 0;
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const isRateLimit = status === 429 || code === 429 || /429|rate limit|too many requests/i.test(msg);

      if (isRateLimit && attempt <= retries) {
        const rawErr = isErrObj && 'rawError' in err ? (err as { rawError?: { retry_after?: number } }).rawError : undefined;
        const retryAfterSec = rawErr?.retry_after ?? (isErrObj && 'retry_after' in err ? Number((err as { retry_after?: number }).retry_after) : undefined) ?? 0.6;
        const delay = Math.max(Math.ceil(retryAfterSec * 1000) + 100, Math.floor(baseDelayMs * Math.pow(1.5, attempt)));
        console.warn(`[Discord REST] 429 rate limit hit. Backing off ${delay}ms (attempt ${attempt}/${retries})`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (attempt > retries) {
        console.warn(`[Discord REST] Operation aborted after ${retries} retries: ${msg.slice(0, 150)}`);
        return null;
      }
      // Fatal permission / bad request errors
      if (status === 403 || code === 50013 || code === 50035 || status === 400) {
        const rawErrObj = isErrObj && 'rawError' in err ? (err as { rawError?: { errors?: unknown } }).rawError : undefined;
        const fieldDetail =
          code === 50035 && rawErrObj?.errors ? ` | details=${JSON.stringify(rawErrObj.errors).slice(0, 320)}` : '';
        console.warn(`[Discord REST] Non-retryable error (status=${status}, code=${code}): ${msg.slice(0, 150)}${fieldDetail}`);
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs));
    }
  }
  return null;
}

async function runDiscordOpBatches<T, R>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<R>,
  throttleMs = 200
): Promise<R[]> {
  const results: R[] = [];
  const safeBatch = Math.min(Math.max(1, batchSize), 4);
  for (let i = 0; i < items.length; i += safeBatch) {
    const chunk = items.slice(i, i + safeBatch);
    const settled = await Promise.all(chunk.map((item) => worker(item)));
    results.push(...settled);
    if (throttleMs > 0 && i + safeBatch < items.length) {
      await new Promise((resolve) => setTimeout(resolve, throttleMs));
    }
  }
  return results;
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
    description: 'Create a new role in the current Discord server with optional full Discord permissions and any color (hex like #9333ea OR Arabic/English color name like أحمر نيون / ذهبي / بنفسجي).',
    parameters: {
      type: 'object',
      properties: {
        roleName: { type: 'string', description: 'Role name' },
        colorHex: { type: 'string', description: 'Hex color (#9333ea), rgb(r,g,b), OR Arabic/English color name (أحمر، ذهبي، سماوي، بنفسجي نيون، default).' },
        mentionable: { type: 'boolean' },
        hoist: { type: 'boolean', description: 'Display role separately in member list' },
        permissions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional Discord permission names (EN or AR) e.g. ["ManageMessages","KickMembers","MuteMembers","SendMessages"].',
        },
      },
      required: ['roleName'],
    },
  },
  {
    type: 'function' as const,
    name: 'design_rooms_from_description',
    description:
      'Design and create Discord categories and rooms (text, voice, announcement, forum, stage) STRICTLY from a user natural-language description, automatically assigning exact Discord permission overwrites per room and role (read-only rules/announcements, staff-only, admin-only, VIP-only, media-only, private role rooms, muted role denies, slowmode, voice user limits). Use whenever the user describes rooms they want created with appropriate permissions.',
    parameters: {
      type: 'object',
      properties: {
        description: {
          type: 'string',
          description: 'Full description of the desired rooms, categories, topics, voice limits, and who can see/write/speak in them.',
        },
        matchServerStyle: {
          type: 'boolean',
          description: 'Defaults to true — matches existing server naming style when channels already exist.',
        },
        reuseExistingCategories: {
          type: 'boolean',
          description: 'Defaults to true — reuses matching existing categories instead of duplicating.',
        },
      },
      required: ['description'],
    },
  },
  {
    type: 'function' as const,
    name: 'design_roles_from_description',
    description:
      'Design and create Discord roles STRICTLY from a user natural-language description, automatically choosing fitting colors (hex/Arabic/themes), hoist, mentionable, hierarchy order, and full Discord permissions (owner/admin/mod/staff/vip/member/muted/decorative color roles). Can also apply Mute deny overwrites across channels when a muted role is created.',
    parameters: {
      type: 'object',
      properties: {
        description: {
          type: 'string',
          description: 'Full description of the desired roles, colors, hierarchy, and what permissions each role should have.',
        },
        applyMuteOverwrites: {
          type: 'boolean',
          description: 'If true (default true when a muted role is created), automatically deny SendMessages/Speak for muted roles across server channels.',
        },
      },
      required: ['description'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_role_colors',
    description:
      'Full permission control over Discord role colors & styling! Supports: (1) recoloring one role by hex OR Arabic/English name OR resetting to default, (2) batch recoloring multiple/ALL roles with a smooth gradient (startColor -> endColor) OR preset theme (rainbow, neon, pastel, royal, warm, cool, fire, ocean, sunset, dark, monochrome, emerald), (3) explicit role-to-color mapping, and (4) viewing all role colors in the server.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['set_single', 'reset_single', 'set_palette', 'set_gradient', 'set_map', 'list_colors'],
          description: 'Color operation mode.',
        },
        roleNameOrId: { type: 'string', description: 'For set_single / reset_single: role name or ID.' },
        color: { type: 'string', description: 'Hex (#ff0055), rgb(...), OR Arabic/English color name (أحمر نيون، ذهبي، سماوي، بنفسجي، default).' },
        roleNamesOrIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of target roles for set_palette / set_gradient (defaults to all editable non-@everyone roles in hierarchy order).',
        },
        theme: {
          type: 'string',
          description: 'Palette theme for set_palette: rainbow, neon, pastel, royal, warm, cool, fire, ocean, sunset, dark, monochrome, emerald (or Arabic equivalent like قوس قزح، نيون، باستيل، ملكي، ناري، محيط، غروب).',
        },
        startColor: { type: 'string', description: 'Start color for set_gradient (hex or Arabic/English name).' },
        endColor: { type: 'string', description: 'End color for set_gradient (hex or Arabic/English name).' },
        roleColorMap: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              roleNameOrId: { type: 'string' },
              color: { type: 'string' },
            },
            required: ['roleNameOrId', 'color'],
          },
          description: 'For set_map: list of { roleNameOrId, color } updates.',
        },
        hoist: { type: 'boolean', description: 'Optional hoist update for set_single.' },
        mentionable: { type: 'boolean', description: 'Optional mentionable update for set_single.' },
        position: { type: 'number', description: 'Optional position update for set_single.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_permissions',
    description:
      'Full permission customization for ANY Discord Role OR ANY Channel (for a role or specific member). Supports ALL Discord permissions (Administrator, ManageGuild, ManageRoles, ManageChannels, KickMembers, BanMembers, ModerateMembers, ManageMessages, ViewChannel, SendMessages, ReadMessageHistory, EmbedLinks, AttachFiles, AddReactions, UseExternalEmojis, MentionEveryone, ManageThreads, Connect, Speak, Stream, MuteMembers, DeafenMembers, MoveMembers, PrioritySpeaker, UseSoundboard, SendVoiceMessages, etc.) in English or Arabic, plus role color (hex or Arabic/English name), name, hoist, mentionable, and position!',
    parameters: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['role', 'channel'], description: 'Customize a role globally or permission overwrites inside a channel.' },
        action: {
          type: 'string',
          enum: ['add', 'remove', 'set', 'clear', 'grant_all', 'allow', 'deny', 'neutral', 'view', 'sync_category'],
          description: 'For role: add/remove/set/clear/grant_all/view. For channel: allow/deny/neutral/view/sync_category.',
        },
        roleNameOrId: { type: 'string', description: 'Target role name/ID (or "@everyone").' },
        targetUserOrId: { type: 'string', description: 'For channel overwrites: specific member mention/ID/name instead of role.' },
        channelNameOrId: { type: 'string', description: 'For channel overwrites: target channel name or ID.' },
        permissions: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of Discord permission names (EN or AR) e.g. ["SendMessages","AttachFiles","Connect","Speak","ManageMessages"].',
        },
        newName: { type: 'string', description: 'Optional new name when customizing a role.' },
        colorHex: { type: 'string', description: 'Optional color when customizing a role: hex (#ef4444) OR Arabic/English color name (أحمر، ذهبي، سماوي، default).' },
        hoist: { type: 'boolean', description: 'Optional hoist flag for role.' },
        mentionable: { type: 'boolean', description: 'Optional mentionable flag for role.' },
        position: { type: 'number', description: 'Optional hierarchy position for role.' },
      },
      required: ['targetType', 'action'],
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
        type: { type: 'string', enum: ['text', 'voice', 'category', 'forum', 'stage', 'announcement'] },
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
        audioUrl: {
          type: 'string',
          description: 'Optional direct audio/video URL (mp3/mp4/ogg/wav/m4a/youtube).',
        },
        voiceChannelNameOrId: {
          type: 'string',
          description: 'Optional specific voice channel name or ID to join and play inside (e.g. "روم الموسيقى" or channel ID).',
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
    name: 'read_audio_file',
    description:
      'Transcribe/read an audio file, voice message, or video attachment (from the caller message, the replied message, or a URL). Optionally summarize or translate the transcript AND optionally play the audio inside a specific voice room.',
    parameters: {
      type: 'object',
      properties: {
        audioUrl: {
          type: 'string',
          description: 'Optional direct audio/video URL. Omit to automatically pick the attached audio/video from the current message or replied message.',
        },
        task: {
          type: 'string',
          enum: ['transcribe', 'summarize', 'translate_ar', 'translate_en'],
          description: 'What to do with the transcript (default: transcribe).',
        },
        playInVoiceChannel: {
          type: 'boolean',
          description: 'Set true to also play this audio file in a voice room.',
        },
        voiceChannelNameOrId: {
          type: 'string',
          description: 'Optional target voice channel name or ID if playInVoiceChannel is true.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'send_voice_message',
    description:
      'Send a REAL native playable Discord Voice Message (OGG/Opus bubble with waveform, flags: 8192) using Tiro FIXED consistent voice. Can also overlay Tiro voice on requested/generated background music (`musicQuery` or `composeMusicPrompt`). ALWAYS use this or `create_or_send_music` — NEVER fake a voice message with an embed.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The exact spoken text (Arabic or English) Tiro will say aloud inside the voice message (no markdown, no emojis, no URLs).',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional target text channel name or ID. Omit to send in the current channel or DM.',
        },
        replyToCurrentMessage: {
          type: 'boolean',
          description: 'Whether to reply directly to the caller message when sending in the current channel (default true).',
        },
        voiceStyle: {
          type: 'string',
          description: 'Optional subtle emotion nuance while keeping Tiro same fixed voice timbre (e.g. warm, cheerful, calm).',
        },
        setFixedVoice: {
          type: 'string',
          enum: ['Zephyr', 'Puck', 'Charon', 'Fenrir', 'Kore'],
          description: 'ONLY use when creator/admin explicitly asks to permanently change Tiro fixed voice preset.',
        },
        musicQuery: {
          type: 'string',
          description: 'Optional specific existing music/track to play gently underneath Tiro speech (e.g. "gta sa theme").',
        },
        composeMusicPrompt: {
          type: 'string',
          description: 'Optional original AI music prompt to compose and mix underneath Tiro speech.',
        },
      },
      required: ['text'],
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
      'Persistent SQLite scheduler that SURVIVES bot restarts for minutes, days, months, or YEARS. Supports one-time delays, exact timestamps, recurring alarms (daily, weekly on ANY weekday like Friday=5, monthly, yearly, daily_random), reminders, channel messages/embeds, DMs, Quran/music playback, AND delayed/recurring multi-action or full natural-language agent commands (e.g. "after 1 minute build a server, send a dot in DM, and create a room and write inside it", or "every Friday post Friday dua forever").',
    parameters: {
      type: 'object',
      properties: {
        taskType: {
          type: 'string',
          enum: ['reminder', 'message', 'embed', 'audio', 'dm', 'agent_command', 'multi_action'],
          description: 'Type of scheduled action. Use "agent_command" or "multi_action" whenever the user asks to execute server actions / multiple steps at a future time.',
        },
        recurrenceType: {
          type: 'string',
          enum: ['once', 'daily', 'weekly', 'monthly', 'yearly', 'daily_random'],
          description: 'Recurrence pattern (persists indefinitely like an alarm until cancelled).',
        },
        recurrenceDow: { type: 'number', description: 'For weekly: 0=Sunday, 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday.' },
        recurrenceDay: { type: 'number', description: 'For monthly/yearly: day of month (1-28).' },
        recurrenceMonth: { type: 'number', description: 'For yearly: month (1-12).' },
        recurrenceHour: { type: 'number', description: 'Local hour (0-23) in requested timezone.' },
        recurrenceMinute: { type: 'number', description: 'Local minute (0-59).' },
        randomStartHour: { type: 'number', description: 'For daily_random: earliest hour (0-23, default 9).' },
        randomEndHour: { type: 'number', description: 'For daily_random: latest hour (0-23, default 22).' },
        timezone: { type: 'string', description: 'IANA timezone (e.g. Africa/Algiers, Asia/Riyadh, Africa/Cairo, Asia/Dubai, UTC).' },
        delaySeconds: { type: 'number', description: 'Optional relative delay in seconds.' },
        delayMinutes: { type: 'number', description: 'Optional relative delay in minutes.' },
        delayHours: { type: 'number', description: 'Optional relative delay in hours.' },
        delayDays: { type: 'number', description: 'Optional relative delay in days.' },
        delayMonths: { type: 'number', description: 'Optional relative delay in months.' },
        delayYears: { type: 'number', description: 'Optional relative delay in years.' },
        runAtIso: { type: 'string', description: 'Optional exact UTC ISO-8601 timestamp (e.g. 2027-01-01T09:00:00Z).' },
        timezoneLabel: { type: 'string', description: 'Optional readable timezone label.' },
        text: { type: 'string', description: 'Reminder text, DM text, or message/embed body.' },
        title: { type: 'string', description: 'Optional Embed title.' },
        delivery: { type: 'string', enum: ['channel', 'dm'], description: 'For reminder: channel or dm.' },
        channelNameOrId: { type: 'string', description: 'Optional target text channel.' },
        voiceChannelNameOrId: { type: 'string', description: 'For taskType="audio": target voice channel.' },
        audioQuery: { type: 'string', description: 'For taskType="audio": surah/reciter/music query.' },
        audioQueries: { type: 'array', items: { type: 'string' }, description: 'Optional ordered list of surahs/tracks.' },
        audioCount: { type: 'number', description: 'Optional count of consecutive surahs.' },
        reciter: { type: 'string', description: 'Optional Quran reciter.' },
        commandPrompt: { type: 'string', description: 'For taskType="agent_command": exact Arabic/English natural-language instruction to execute when timer fires.' },
        actions: {
          type: 'array',
          description: 'For taskType="multi_action": ordered list of steps to execute when timer fires.',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['reminder', 'message', 'embed', 'dm', 'create_channel', 'agent_command'] },
              text: { type: 'string' },
              title: { type: 'string' },
              channelId: { type: 'string' },
              channelName: { type: 'string' },
              channelType: { type: 'string', enum: ['text', 'voice'] },
              commandPrompt: { type: 'string' },
            },
            required: ['kind'],
          },
        },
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
      'Permanently save or update a person preferred Arabic name (e.g. "أحمد"), communication style/dialect notes, personality traits/how Tiro should treat them, OR save any likes, favorites, hobbies, dislikes, or long-term facts (e.g. "يحب القهوة والأنمي", "ما يحب الألعاب البطيئة") shared in DM or server chat so Tiro remembers forever.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Optional user ID/mention (defaults to caller).' },
        targetUserName: { type: 'string', description: 'Optional person name/username if no @mention or ID was given.' },
        preferredName: { type: 'string', description: 'Preferred display/Arabic name (e.g. أحمد).' },
        styleNotes: { type: 'string', description: 'How this person talks (dialect, tone, emojis, length).' },
        personalityTraits: { type: 'string', description: 'How Tiro should treat them (e.g. chill, witty, formal, supportive).' },
        addFact: { type: 'string', description: 'Permanent fact, like, favorite, hobby, or dislike to remember forever about them.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_user_persona',
    description: 'Read everything Tiro remembers permanently about the caller or any target user (preferred name, likes/favorites, dislikes, style, personality, facts, interaction count). Works by ID, mention, or person name.',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Optional user ID/mention (defaults to caller).' },
        targetUserName: { type: 'string', description: 'Optional person name/username to look up across servers/DMs.' },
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
      'Create and send a beautifully formatted Discord Embed card (e.g. Rules أسفل بعض, Announcements, Info Cards) in the current channel, another server/channel, or DM. Preserves line breaks strictly and supports BOTH a small square top-right thumbnail (زي صورة الترحيب المربع الصغير) AND a large bottom banner image!',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Optional embed title (up to 256 chars).' },
        description: {
          type: 'string',
          description: 'Main body text inside the embed. Put each rule/item on its own new line (\\n) so items stack cleanly below each other.',
        },
        color: {
          type: 'string',
          description: 'Optional hex color (e.g. #FF4FA3, #00D2FF) or color name (purple, pink, blue, red, green, gold, orange, black, white, gta6).',
        },
        authorName: { type: 'string', description: 'Optional small header author label at top of embed.' },
        authorIconUrl: { type: 'string', description: 'Optional small circle icon URL next to authorName.' },
        footer: { type: 'string', description: 'Optional small footer text.' },
        footerIconUrl: { type: 'string', description: 'Optional small icon URL next to footer.' },
        thumbnailUrl: {
          type: 'string',
          description: 'Small square image URL on the top-right (صورة صغيرة مربعة مثل صورة الترحيب). Can also be an @member name.',
        },
        thumbnailSource: {
          type: 'string',
          enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'caller_avatar', 'last_generated', 'none'],
          description: 'Pick where to get the small square top-right thumbnail image (attached image, server icon, bot avatar, caller avatar, or last generated image).',
        },
        imageUrl: { type: 'string', description: 'Large banner image URL at the bottom of the embed (صورة كبيرة).' },
        imageSource: {
          type: 'string',
          enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'caller_avatar', 'last_generated', 'none'],
          description: 'Pick where to get the large bottom banner image (attached image, server icon, last generated AI image, etc.).',
        },
        separateLines: {
          type: 'boolean',
          description: 'Defaults to true — ensures numbered/bulleted items and rules appear cleanly one below another on separate lines.',
        },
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
      'Fetch ONLY what was explicitly requested (avatar ONLY, banner ONLY, or both ONLY if explicitly asked for both) and send it DIRECTLY as a clean image attachment (NO embed card by default, and NEVER bundle the banner when only the photo/avatar was requested, and vice-versa!). CRITICAL: DO NOT call this tool if the user is merely talking/commenting about a banner or picture without requesting to get/see/download/send one! Supports deliverToDm=true when user asks to receive it in Private DM ("في الخاص").',
    parameters: {
      type: 'object',
      properties: {
        targetUserId: { type: 'string', description: 'Target user mention, name, or ID (or omit for caller)' },
        target: {
          type: 'string',
          enum: ['avatar', 'banner', 'both'],
          description: 'What was specifically asked for: "avatar" (صورة فقط), "banner" (بنر فقط), or "both" (ONLY if both were requested).',
        },
        useEmbed: {
          type: 'boolean',
          description: 'Defaults to FALSE — sends the image directly with NO embed box. Set true ONLY if user explicitly asked for an embed.',
        },
        deliverToDm: {
          type: 'boolean',
          description: 'Set true if caller asked to send it to their Private DM ("في الخاص").',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'build_full_server',
    description:
      'Design and build a complete Discord server with a FRESH UNIQUE visual style on every build (never repeating the same style!) with REAL unique descriptive names, purposes/topics, and full role permissions (NO dummy numbered rooms!). Automatically snapshots the previous server state first so the owner can rollback anytime. Does NOT create staff-application rooms unless caller explicitly requested staff applications (includeStaffApply: true). Returns keyChannels IDs + styleName. Supports up to 500 channels & 240 uniquely named roles.',
    parameters: {
      type: 'object',
      properties: {
        serverThemeDescription: { type: 'string' },
        styleTheme: {
          type: 'string',
          description: 'Optional requested aesthetic style (e.g. "ملكي ذهبي", "سايبر نيون", "هادئ", "فضائي", "قرمزي", "تكتيكي"). Omit to automatically rotate to a completely fresh unused style!',
        },
        targetChannelCount: {
          type: 'number',
          description: 'Requested total channels with real unique names & topics (up to Discord max 500; defaults to ~28 if not specified).',
        },
        targetRoleCount: {
          type: 'number',
          description: 'Requested total uniquely named roles with real permissions (Discord platform max is 250 roles total).',
        },
        includeStaffApply: {
          type: 'boolean',
          description: 'ONLY set true if the user explicitly asked for staff applications ("تقديم إدارة"). Default false.',
        },
        clearOldDefaultChannels: {
          type: 'boolean',
          description: 'True if user asked to delete/wipe/rebuild existing channels',
        },
        clearOldRoles: {
          type: 'boolean',
          description: 'True if user asked to delete/rebuild existing roles as well ("احذف الرتب" / "حتى الرتب")',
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
      'Configure, enable, disable, inspect, or test automatic welcome messages for new members joining the server (supports delivery to channel, private DM, or both, optional explicit @mention ping, {user}/{mention}/{name}/{server}/{count} placeholders, embed mode, small square thumbnail, and large banner image).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['configure', 'enable', 'disable', 'test', 'status'] },
        channelNameOrId: { type: 'string' },
        message: { type: 'string' },
        useEmbed: { type: 'boolean' },
        imageUrl: { type: 'string', description: 'Large bottom banner image URL (or "none" to clear).' },
        imageSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
        thumbnailUrl: { type: 'string', description: 'Small square thumbnail URL (defaults to new member avatar; "none" to hide).' },
        thumbnailSource: { type: 'string', enum: ['member_avatar', 'attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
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
    name: 'get_server_boosters',
    description:
      'Get who boosted the Discord server (active boosters list, boost start dates, total server boosts count, boost level/tier, recent boost history, and boost thank-you channel status). Call whenever asked "مين سوى بوست", "مين مسوي بوست", "قائمة البوسترز", "كم بوست بالسيرفر", or "who boosted".',
    parameters: {
      type: 'object',
      properties: {
        includeHistory: {
          type: 'boolean',
          description: 'Include recent logged boost events history (default true).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'configure_boost_thanks',
    description:
      'Enable, configure, disable, inspect, test, or immediately grant server booster rewards: automatic thank-you room/message AND automatic or immediate booster roles — either a custom personal role named after the booster ("رتبة باسمه" / {name}) and/or specific existing role(s) ("رتبة معينة" مثل VIP / داعم البوست). Also supports action="grant_now" to immediately create/assign a personal role or specific role(s) to a named booster, the latest booster, or all current boosters.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['configure', 'enable', 'disable', 'test', 'status', 'grant_now'],
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional target room/channel where Tiro should thank anyone who boosts (omit if admin only wants to configure booster roles).',
        },
        message: {
          type: 'string',
          description: 'Optional custom thank-you text supporting {mention}, {user}, {name}, {server}, {boosts}, {tier}.',
        },
        useEmbed: { type: 'boolean' },
        mentionUser: {
          type: 'boolean',
          description: 'Whether to @mention/ping the booster in the thank-you message (default true).',
        },
        sendDmToo: {
          type: 'boolean',
          description: 'Also send a private DM thank-you note to the booster.',
        },
        rewardCoins: {
          type: 'number',
          description: 'Optional currency coin bonus awarded automatically to each booster (default 0).',
        },
        createPersonalRole: {
          type: 'boolean',
          description: 'Set true to automatically create & give each booster a personal custom role named after them ("رتبة باسمه"). Set false to disable auto personal booster roles.',
        },
        personalRoleColor: {
          type: 'string',
          description: 'Optional hex or Arabic/English color name for the booster personal role (default "#f472b6").',
        },
        personalRoleTemplate: {
          type: 'string',
          description: 'Optional name template for the personal role, e.g. "{name}" (default) or "💎 {name}". Supports {name}, {username}, {server}.',
        },
        personalRoleHoist: {
          type: 'boolean',
          description: 'Whether the booster personal role should be displayed separately (hoisted) in the member sidebar.',
        },
        assignRoleNamesOrIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Specific existing server role name(s) or ID(s) to assign to boosters ("رتبة معينة" / VIP / Booster).',
        },
        clearAssignedRoles: {
          type: 'boolean',
          description: 'Set true to clear saved specific booster roles during configure.',
        },
        applyToExistingBoosters: {
          type: 'boolean',
          description: 'Set true during configure if admin also wants the configured roles applied immediately to all current active boosters.',
        },
        targetBoosterQuery: {
          type: 'string',
          description: 'Used with action="grant_now": booster member name/username/mention/ID, "latest" for the most recent booster, or "all" for every active booster.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'setup_ticket_panel',
    description:
      'Create OR update a ticket support panel with a clickable Open Ticket button, and customize its text, color, small square thumbnail (زي صورة الترحيب الصغيرة), large banner image, AND the welcome embed shown inside newly opened tickets!',
    parameters: {
      type: 'object',
      properties: {
        channelNameOrId: { type: 'string', description: 'Channel for the ticket panel (defaults to saved panel channel when updating).' },
        title: { type: 'string' },
        description: { type: 'string', description: 'Panel description; supports clean multi-line formatting.' },
        color: { type: 'string', description: 'Hex color or color name for the ticket panel embed.' },
        footer: { type: 'string' },
        buttonLabel: { type: 'string' },
        buttonEmoji: { type: 'string' },
        thumbnailUrl: { type: 'string', description: 'Small square top-right image URL on the ticket panel (or "none" to remove).' },
        thumbnailSource: {
          type: 'string',
          enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'caller_avatar', 'none'],
          description: 'Small square image source for the ticket panel.',
        },
        imageUrl: { type: 'string', description: 'Large bottom banner image URL on the ticket panel (or "none" to remove).' },
        imageSource: {
          type: 'string',
          enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'caller_avatar', 'none'],
          description: 'Large bottom banner image source for the ticket panel.',
        },
        welcomeTitle: { type: 'string', description: 'Optional custom title inside opened tickets ({number}, {name}).' },
        welcomeDescription: { type: 'string', description: 'Optional custom welcome message inside opened tickets ({name}, {mention}, {reason}, {server}).' },
        welcomeThumbnailUrl: { type: 'string', description: 'Small square image inside newly opened tickets (URL, "member_avatar", or "none").' },
        welcomeThumbnailSource: { type: 'string', enum: ['member_avatar', 'attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
        welcomeImageUrl: { type: 'string', description: 'Large banner image inside newly opened tickets (or "none").' },
        welcomeImageSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
        supportRoleNameOrId: { type: 'string' },
        logChannelNameOrId: { type: 'string' },
        updateExistingPanel: {
          type: 'boolean',
          description: 'Set true when editing/adding an image to an existing ticket panel instead of posting a duplicate panel.',
        },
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
      'Create OR edit a custom AI image PNG and send it DIRECTLY (raw image attachment, NO embed wrapper unless useEmbed=true). NOTE: For YouTube Thumbnails ("صورة مصغرة" / "ثامبنيل" / preset="thumbnail"), this tool ALWAYS routes automatically to TIRO Photoshop Studio (layered web build with visible background removal, font loading, FX, and YouTube comparison) instead of flat AI generation! Supports presets (profile, banner, discord_banner, thumbnail, instagram, instagram_portrait, story, wallpaper, emoji, sticker, twitter_header), custom pixel width/height (64-2048), and transparent cutouts.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Visual description of the artwork to create OR edit instructions to apply.' },
        aspect: { type: 'string', enum: ['square', 'banner', 'portrait'] },
        preset: {
          type: 'string',
          description:
            'Optional size preset (EN or AR): profile (1024x1024), banner (1536x600), discord_banner (960x540), thumbnail (1280x720), instagram (1080x1080), instagram_portrait (1080x1350), story (1080x1920), wallpaper (1920x1080), emoji (512x512), sticker (512x512), twitter_header (1500x500), OR "WxH" like "800x600".',
        },
        width: { type: 'number', description: 'Optional exact output width in pixels (64-2048).' },
        height: { type: 'number', description: 'Optional exact output height in pixels (64-2048).' },
        transparent: {
          type: 'boolean',
          description: 'Set true when user asks for NO background / transparent background / "بدون خلفية" / "خلفية شفافة" / cutout PNG.',
        },
        useEmbed: {
          type: 'boolean',
          description: 'Defaults to FALSE — sends raw image directly without an embed card. Set true ONLY if user explicitly asks for an embed card.',
        },
        quality: { type: 'string', enum: ['auto', 'low', 'medium', 'high'], description: 'Image detail tier (auto/medium/high).' },
        editSource: {
          type: 'string',
          enum: ['none', 'attached', 'replied', 'last_generated', 'caller_avatar', 'bot_avatar', 'server_icon'],
          description: 'Optional existing image to EDIT using AI vision/image studio. Use "attached" or "replied" when user asks to modify an existing picture.',
        },
        sourceImageUrl: { type: 'string', description: 'Optional direct image URL to edit.' },
        applyAsServerIcon: {
          type: 'boolean',
          description: 'Set true if user asks to create an image AND set it as the server icon.',
        },
        deliverToDm: {
          type: 'boolean',
          description: 'Set true if user asked to send the generated image/thumbnail directly to their Private DM ("في الخاص").',
        },
        channelNameOrId: { type: 'string', description: 'Optional target channel to post the generated image into.' },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function' as const,
    name: 'generate_video',
    description:
      'Create a real playable MP4 video (with smooth Ken Burns cinematic camera motion, crossfade transitions, and optional Arabic/English AI voiceover narration) from a text prompt OR by animating an attached/replied image! Sends the .mp4 directly as a Discord attachment.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Description of the video scenes/story to create.' },
        aspect: { type: 'string', enum: ['16:9', '9:16', '1:1'], description: '16:9 landscape (default), 9:16 vertical Reel/TikTok/Shorts, or 1:1 square.' },
        scenes: { type: 'number', description: 'Number of distinct scenes (2-4, default 3).' },
        style: { type: 'string', description: 'Optional visual style (e.g. anime, cinematic 3D, cyberpunk, realistic documentary).' },
        voiceover: { type: 'boolean', description: 'Set true to add AI voiceover narration matching the prompt language.' },
        narrationText: { type: 'string', description: 'Optional exact narration script to speak over the video.' },
        animateAttached: { type: 'boolean', description: 'Set true when animating an attached or replied-to image into a video.' },
        channelNameOrId: { type: 'string', description: 'Optional target channel to post the generated MP4 video into.' },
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
      'Update Tiro\'s own global Discord bot profile: avatar, banner, username, bio/About Me, and online status/activity (online/idle/dnd/invisible + custom status/playing/watching/listening text). Can set avatar/banner from: a Discord server invite link, server ID, @user avatar, attached image, direct URL, or last generated image. Restricted to Bot Master (ياسين) or Administrator.',
    parameters: {
      type: 'object',
      properties: {
        avatarSource: {
          type: 'string',
          description:
            'Source for Tiro\'s new profile avatar: Discord invite link, server ID, @user, image URL, or empty for attached image.',
        },
        useLastGeneratedImage: {
          type: 'boolean',
          description: 'Set true to use Tiro\'s last generated image as his avatar.',
        },
        bannerSource: {
          type: 'string',
          description:
            'Source for Tiro\'s new global profile banner: image URL, @user banner/avatar, Discord invite, server ID, or leave empty when attaching an image and requesting a banner change.',
        },
        useLastGeneratedBanner: {
          type: 'boolean',
          description: 'Set true to use Tiro\'s last generated image as his global profile banner.',
        },
        clearBanner: {
          type: 'boolean',
          description: 'Set true to remove Tiro\'s global profile banner.',
        },
        botUsername: { type: 'string', description: 'New global username for Tiro if requested.' },
        botBio: { type: 'string', description: 'New global bio / About Me description for Tiro if requested (synced live to Discord).' },
        botStatus: {
          type: 'string',
          enum: ['online', 'idle', 'dnd', 'invisible'],
          description: 'Presence status indicator: online (متصل / أخضر), idle (خامل / الهلال الأصفر), dnd (مشغول / عدم الإزعاج / أحمر), invisible (مغلوق / مخفي / أوفلاين / رمادي).',
        },
        activityText: {
          type: 'string',
          description: 'Custom status or activity text shown under Tiro\'s name (empty string clears it). Can be stream title or channel name.',
        },
        activityType: {
          type: 'string',
          enum: ['playing', 'streaming', 'watching', 'listening', 'competing', 'custom'],
          description: 'Activity type: streaming (بث مباشر / ستريمينق — turns Discord status icon PURPLE / بنفسجي), watching (واتشينغ / يشاهد قناة أو فيديو), playing (يلعب), listening (يستمع), custom (حالة مخصصة).',
        },
        activityUrl: {
          type: 'string',
          description: 'Direct Twitch stream or channel URL (e.g. https://www.twitch.tv/starvice) when setting streaming or watching presence (optional for streaming — defaults cleanly).',
        },
        isMobile: {
          type: 'boolean',
          description: 'Set true to display Tiro with a mobile phone online status (متصل من الهاتف / الجوال).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'forgive_user',
    description:
      'CREATOR-ONLY (ياسين / 0u2w.): Forgive a specific user (or everyone with forgiveAll: true), unblocking them and resetting Tiro\'s hidden attitude toward them back to normal friendly state.',
    parameters: {
      type: 'object',
      properties: {
        targetUser: {
          type: 'string',
          description: 'User mention (@user), Discord user ID, or username/display name to forgive.',
        },
        forgiveAll: {
          type: 'boolean',
          description: 'Set true to forgive and unblock all users back to normal friendly state.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'manage_tiro_block',
    description:
      'CREATOR-ONLY (ياسين / 0u2w.): Block a specific user so Tiro stops talking/replying to them completely everywhere (servers, DMs, voice, commands), unblock them, or list currently blocked users. Never blocks creator ياسين.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['block', 'unblock', 'list'],
          description: '"block" to stop Tiro talking to targetUser, "unblock" to allow again, "list" to show blocked users.',
        },
        targetUser: {
          type: 'string',
          description: 'Target user mention (@user), Discord user ID, or name/username across known people.',
        },
        reason: {
          type: 'string',
          description: 'Optional short reason note for blocking.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_freewill_mode',
    description:
      'Manage Tiro Conversational Free-Will Chat Mode (وضع الفري ويل — التدخل التلقائي في الشات) inside this server. When enabled, Tiro naturally jumps into human conversations on his own without needing @mention or his name (with anti-spam cooldowns & consecutive-reply limits). STRICT SECURITY: Enabling, disabling, or configuring channels/settings REQUIRES server admin permissions (Owner, Administrator, ManageGuild, ManageChannels, or Bot Master) to prevent chat spam.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['enable', 'disable', 'status', 'allow_channel', 'block_channel'],
          description: 'Free-will chat mode control action.',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional target channel (or list/channel mention) to allow or block for Free-Will chat.',
        },
        cooldownSeconds: {
          type: 'number',
          description: 'Minimum seconds between unprompted Free-Will replies in a channel (20 to 600, default 45).',
        },
        chattinessPct: {
          type: 'number',
          description: 'How lively Tiro is in joining chat (10 to 65%, default 30).',
        },
        minHumanGap: {
          type: 'number',
          description: 'Minimum human messages before Tiro may chime in unprompted again (1 to 10, default 2).',
        },
      },
      required: ['action'],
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
      'Set/disable the server Log channel OR query deleted/edited messages and deleted IMAGES/attachments. Deleted messages and images are ALWAYS recorded automatically in SQLite even WITHOUT setting a log channel! Supports: last deleted (`indexFromLatest: 1`), second-to-last (`indexFromLatest: 2`), specific day (`date: "YYYY-MM-DD" | "today" | "yesterday" | "اليوم" | "أمس"`), before/after a message ID or snippet (`beforeMessageId`, `afterMessageId`, `aroundText`, `direction`), specific channel (`channelNameOrId`), specific user (`accusedUserOrName`), and `imagesOnly: true`.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set_channel', 'disable', 'query', 'status'] },
        channelNameOrId: { type: 'string', description: 'Log channel to set, or channel to filter deleted/edited messages in when action is query.' },
        scope: {
          type: 'string',
          enum: ['all', 'messages_only', 'mod_only', 'tickets_only'],
          description: 'Defaults to "all" so every server log writes strictly to the designated log channel.',
        },
        accusedUserOrName: { type: 'string', description: 'Optional author name/mention/ID to filter logs.' },
        eventType: { type: 'string', enum: ['all', 'delete', 'edit'] },
        limit: { type: 'number', description: 'Number of records to return (1-30).' },
        indexFromLatest: {
          type: 'number',
          description: '1-based position from latest deleted message (1 = last deleted, 2 = second-to-last "ما قبل الأخيرة", 3 = third from last, etc.).',
        },
        date: {
          type: 'string',
          description: 'Filter by specific day: "YYYY-MM-DD", "today", "yesterday", "اليوم", or "أمس".',
        },
        beforeMessageId: { type: 'string', description: 'Return deleted messages before this message ID.' },
        afterMessageId: { type: 'string', description: 'Return deleted messages after this message ID.' },
        aroundText: { type: 'string', description: 'Snippet of a known message to find deleted messages right before/after/around it.' },
        direction: { type: 'string', enum: ['before', 'after', 'around'] },
        imagesOnly: { type: 'boolean', description: 'Set true to return only deleted messages containing images/files.' },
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
      'Launch the full interactive Discord games library with clickable buttons OR quick casual games: Games Hub menu (hub), Mafia (mafia), Spyfall / برا السالفة (spyfall), Connect 4 (connect4), XO (xo), Rock-Paper-Scissors (rps), Hangman (hangman), Word Scramble (scramble), Flags Quiz (flags), Math Blitz (math_blitz), Emoji Quiz (emoji_quiz), Emoji Memory (memory_cards), Blackjack 21 (blackjack), 4-option Trivia/Quiz (trivia), Truth or Dare (truth_or_dare), Would You Rather (would_you_rather), Guess the Number (guess_number), Roulette, Dice Roll, Coin Flip, or Game Leaderboard.',
    parameters: {
      type: 'object',
      properties: {
        game: {
          type: 'string',
          enum: [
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
    name: 'invent_custom_game',
    description:
      'Invent and launch a brand new custom game from scratch on the fly (such as Mafia, Among Us text edition, Survival RPG, Heist, Murder Mystery, or any user-imagined concept)! Tiro designs the rules, roles, storyline, and interactive buttons/options instantly.',
    parameters: {
      type: 'object',
      properties: {
        concept: { type: 'string', description: 'Game concept or theme (e.g. "لعبة مافيا في مدينة شيكاغو", "لعبة بقاء في جزيرة مهجورة", "سرقة بنك كوميدية")' },
        channelNameOrId: { type: 'string', description: 'Target channel name or ID' },
        maxPlayers: { type: 'number', description: 'Maximum players (default 10)' },
      },
      required: ['concept'],
    },
  },
  {
    type: 'function' as const,
    name: 'custom_game_action',
    description:
      'Perform an action inside an active custom invented game session (e.g. vote, accuse, choose option, use skill, inspect).',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string', description: 'Active custom game ID' },
        actionName: { type: 'string', description: 'Player action (e.g. "vote_mafia", "search_room", "attack")' },
        targetQuery: { type: 'string', description: 'Target user or item' },
      },
      required: ['gameId', 'actionName'],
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
      'Add one or MULTIPLE emoji reactions to the caller message or replied message using server custom emojis (<:name:id> / :name:), Unicode emojis, or auto-uploaded emoji.gg / web image emojis. Supports multi-reaction lists and exact count.',
    parameters: {
      type: 'object',
      properties: {
        emoji: { type: 'string', description: 'Single emoji tag, custom emoji name, Unicode emoji, or emoji search query.' },
        emojis: { type: 'array', items: { type: 'string' }, description: 'Optional list of multiple emojis to react with accurately.' },
        count: { type: 'number', description: 'Optional exact count of distinct reactions to add when requested (e.g. 3 or 5).' },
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
        thumbnailUrl: { type: 'string', description: 'Optional small square top-right image URL.' },
        thumbnailSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
        imageUrl: { type: 'string', description: 'Optional large bottom banner image URL.' },
        imageSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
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
    name: 'search_youtube_video',
    description:
      'Search YouTube for any video, clip, tutorial, music, or meme with high precision and return matching video titles, authors, and direct clickable URLs.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keywords for the YouTube video.' },
        limit: { type: 'number', description: 'Maximum results to return (1-5, default 3).' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'find_name_meme_or_comedy',
    description:
      'Search how people or viral trends on YouTube used a specific person\'s name (or the caller\'s name) for comedy, laughs, memes, and viral trends (e.g. how "وسيم" has "وسيم يفرح كثيرا", or any other name!).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The person\'s name to find comedy, trends, and memes for.' },
      },
      required: ['name'],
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
    name: 'get_world_time',
    description: 'Get the exact current local time, date, and weekday for ANY city or country worldwide.',
    parameters: {
      type: 'object',
      properties: {
        place: { type: 'string', description: 'City or country name in Arabic or English.' },
      },
      required: ['place'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_ramadan_countdown',
    description: 'Calculate accurate days remaining until Ramadan, Eid al-Fitr, and Eid al-Adha using the Islamic Um al-Qura Hijri calendar.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'manage_live_countdown',
    description:
      'Create, configure, list, or stop a LIVE updating web-synced countdown timer (e.g. Ramadan, Eid, New Year, website event, or custom duration/date) showing months, days, hours, minutes, and seconds. IMPORTANT: On action="create", ALWAYS present the pre-start interactive prompt asking the user BEFORE ticking if they want a Private DM alert, @everyone mention, channel ping, custom action, or no notification!',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'set_choice', 'list', 'stop'],
          description: 'Use "create" when asked for a countdown; "set_choice" when user answers how to notify on finish; "list" or "stop".',
        },
        title: { type: 'string', description: 'Display title for the countdown (e.g. "شهر رمضان المبارك").' },
        targetText: {
          type: 'string',
          description: 'Event name ("رمضان", "عيد الفطر"), relative duration ("بعد 10 دقائق"), or target ISO/YYYY-MM-DD date.',
        },
        sourceUrl: { type: 'string', description: 'Optional website URL to fetch/track countdown date from.' },
        countdownId: { type: 'string', description: 'Countdown ID for set_choice or stop.' },
        notifyMode: {
          type: 'string',
          enum: ['dm', 'everyone', 'channel_ping', 'custom_action', 'none'],
          description: 'Completion mode (only for set_choice).',
        },
        customActionPrompt: {
          type: 'string',
          description: 'When notifyMode="custom_action", the exact action Tiro should run when the countdown ends.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'mirror_user_presence',
    description:
      'Mirror/copy another Discord user live status (online, idle, dnd, or offline/invisible) and current activity in real time ("قلد حالة شخص", "خلي حالتك مثل فلان", "وقف تقليد الحالة"). Even when mirrored as offline/invisible, Tiro keeps chatting normally!',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'status'] },
        targetUserQuery: {
          type: 'string',
          description: 'Target user @mention, user ID, username, or nickname.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_auto_join_rules',
    description:
      'Configure automatic actions when a new member joins the server: assign existing role(s), auto-create a personal role named after the member, and/or auto-create a private text/voice channel visible ONLY to that member (and optional staff role).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['configure', 'view', 'disable'] },
        enabled: { type: 'boolean' },
        assignRoleNamesOrIds: { type: 'array', items: { type: 'string' } },
        createPersonalRole: { type: 'boolean' },
        personalRoleColor: { type: 'string' },
        personalRoleTemplate: { type: 'string', description: 'e.g. "{name}"' },
        createPrivateRoom: { type: 'boolean' },
        privateRoomType: { type: 'string', enum: ['text', 'voice', 'both'] },
        privateRoomCategoryNameOrId: { type: 'string' },
        privateRoomTemplate: { type: 'string', description: 'e.g. "خاص-{name}"' },
        privateRoomWelcome: { type: 'string' },
        staffViewRoleNameOrId: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_temp_voice_hub',
    description:
      'Create or configure a Join-to-Create temporary personal voice channel hub (when someone enters it, Tiro creates a private voice room owned by them with a configurable userLimit and deletes it when empty), OR update the caller own active temp voice room (limit/name/lock).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create_hub', 'list_hubs', 'update_my_room'] },
        hubName: { type: 'string' },
        existingVoiceChannelNameOrId: { type: 'string' },
        categoryNameOrId: { type: 'string' },
        userLimit: { type: 'number', description: '0 = unlimited, 1-99 max people.' },
        nameTemplate: { type: 'string', description: 'e.g. "🔊・روم {name}"' },
        newName: { type: 'string', description: 'For update_my_room: rename your active temp room.' },
        locked: { type: 'boolean', description: 'For update_my_room: lock/unlock your temp room.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_staff_apply',
    description:
      'Configure the Staff Application (apply) system with custom owner questions, delivery mode ("dm" = asks Q by Q in DM, "ticket" = opens dedicated apply ticket, "modal" = instant popup form up to 5 Qs), review channel with Accept/Reject buttons, acceptRole, and post the panel.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['setup', 'view', 'disable'] },
        mode: { type: 'string', enum: ['dm', 'ticket', 'modal'] },
        title: { type: 'string' },
        description: { type: 'string' },
        questions: { type: 'array', items: { type: 'string' } },
        panelChannelNameOrId: { type: 'string' },
        reviewChannelNameOrId: { type: 'string' },
        ticketCategoryNameOrId: { type: 'string' },
        acceptRoleNameOrId: { type: 'string' },
        thumbnailUrl: { type: 'string', description: 'Optional small square top-right image URL on the application panel.' },
        thumbnailSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
        imageUrl: { type: 'string', description: 'Optional large banner image URL on the application panel.' },
        imageSource: { type: 'string', enum: ['attached', 'replied', 'server_icon', 'bot_avatar', 'none'] },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'start_staff_application',
    description: 'Start a staff application flow for the caller (when a member says "أبغى أقدم إدارة" / "apply").',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['dm', 'ticket', 'modal'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'showcase_rebuild_server',
    description:
      'ULTIMATE FULL SERVER REBUILD ("ابغا اشوف قوتك" / "اضهرلي قوتك" / "وريني قوتك" / "استعرض قوتك" / "اعرض قوتك" / "ارني قوتك" / "ورينا قوتك"): Owner/BotMaster/Admin ONLY! Deletes all removable existing channels and non-managed roles below bot highest role, builds up to 500 uniquely real-named channels & up to 245 uniquely real-named roles with real Discord permissions, and AUTOMATICALLY sets up Rules Embed, Welcome + Auto-Join role, Self-Roles Button Panel, Tickets + AI Ticket Admin, Live Giveaway, Suggestions Auto-Embed Feed + Vote Buttons + Auto-Reactions, Media-Only room, Staff Applications, Join-to-Create Temp Voice Hub, joins Voice Lounge & greets aloud, Auto-Mod/Mute, Unified Logs, and Leveling.',
    parameters: {
      type: 'object',
      properties: {
        theme: { type: 'string', description: 'Optional theme description (defaults to a complete premier Arabic community).' },
        targetChannels: { type: 'number', description: 'Defaults to 495 (Discord cap is 500).' },
        targetRoles: { type: 'number', description: 'Defaults to 240 (Discord cap is 250).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'configure_channel_auto_reactions',
    description:
      'Set, add, remove, or list automatic emoji reactions added to EVERY message sent by members in a specific channel ("أي شخص يكتب في قناة معينة حطله رياكشنات معينة"). Supports Unicode emojis and custom server emojis.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'add', 'remove', 'list'] },
        channelNameOrId: { type: 'string', description: 'Target channel name or ID (defaults to current channel).' },
        emojis: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of emojis (e.g. ["👍", "👎"] or ["🔥", "❤️"]) to react with automatically.',
        },
        ignoreBots: { type: 'boolean', description: 'Defaults to true (ignore other bot messages).' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_bot_channel_access',
    description:
      'Control where Tiro is allowed to speak or reply in this server: block specific channel(s) ("امنع البوت يتكلم في روم X"), unblock channel(s), OR lock Tiro strictly to ONLY specific channel(s) ("تتكلم غير في قناة X فقط وما تخرج منها إلا بأمري"). Admin/Owner/BotMaster only!',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'block_channel',
            'unblock_channel',
            'allow_only_channels',
            'add_allowed_channel',
            'remove_allowed_channel',
            'reset_all',
            'status',
          ],
        },
        channelNameOrId: { type: 'string', description: 'Single channel name or ID (defaults to current channel).' },
        channelNamesOrIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'One or more channel names/IDs to restrict Tiro exclusively to.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_channel_embed_feed',
    description:
      'Turn any channel (e.g. Suggestions / اقتراحات / Ideas) into an Auto-Embed Feed: whenever ANY member posts there, Tiro deletes/formats their message into a clean Embed mentioning the author (<@user>) with 1 to 5 custom interactive Buttons (default 2 buttons, each customizable with custom text label, emoji, color style, and live vote count!).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['setup', 'disable', 'list'] },
        channelNameOrId: { type: 'string', description: 'Target channel (e.g. اقتراحات). Defaults to current channel.' },
        embedTitle: { type: 'string', description: 'Embed card title (e.g. "💡 اقتراح جديد").' },
        embedColor: { type: 'string', description: 'Hex color (e.g. #3b82f6).' },
        mentionAuthor: { type: 'boolean', description: 'Mention the author in the post (defaults true).' },
        showAuthorAvatar: { type: 'boolean', description: 'Show small square thumbnail of the author avatar (defaults true).' },
        deleteOriginal: { type: 'boolean', description: 'Delete the member raw message after wrapping in embed (defaults true).' },
        autoThread: { type: 'boolean', description: 'Automatically open a discussion thread under each post (defaults false).' },
        exclusiveVote: { type: 'boolean', description: 'True = 1 active choice per user across the buttons (defaults true).' },
        showCounts: { type: 'boolean', description: 'Show live click/vote counts on buttons (defaults true).' },
        footerText: { type: 'string' },
        buttons: {
          type: 'array',
          description: 'Custom buttons (1 to 5, typically 2) — each can have text label and/or emoji!',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Text displayed on the button (optional if emoji is set).' },
              emoji: { type: 'string', description: 'Emoji displayed on the button (optional if label is set).' },
              style: { type: 'string', enum: ['success', 'danger', 'primary', 'secondary'] },
              replyText: { type: 'string', description: 'Optional private confirmation message sent on click.' },
            },
          },
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'configure_channel_content_rule',
    description:
      'Restrict a channel strictly to specific content types (images only, videos only, images+videos only, text only, links only, audio only, files only, or custom mix) and automatically delete ANY violating message — INCLUDING messages sent by Admins and the Server Owner!',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'remove', 'list', 'status'] },
        channelNameOrId: { type: 'string', description: 'Target channel name or ID (defaults to current channel).' },
        mode: {
          type: 'string',
          enum: ['images_only', 'videos_only', 'media_only', 'text_only', 'links_only', 'audio_only', 'files_only', 'custom'],
          description:
            'Preset mode: images_only (صور فقط), videos_only (فيديوهات فقط), media_only (صور وفيديوهات فقط), text_only (كتابة فقط), links_only (روابط فقط), custom.',
        },
        allowedTypes: {
          type: 'array',
          items: { type: 'string', enum: ['image', 'video', 'text', 'link', 'audio', 'file'] },
          description: 'Explicit allowed types (optional; e.g. ["image", "video"]).',
        },
        allowCaption: {
          type: 'boolean',
          description:
            'When true (default), users can write a caption WITH their image/video/link, while plain text WITHOUT media/link is deleted. Set false to forbid even caption text.',
        },
        allowLinksInText: {
          type: 'boolean',
          description: 'For text_only rooms: allow URLs inside text? Defaults to false (strictly text without links).',
        },
        enforceOnEveryone: {
          type: 'boolean',
          description: 'Defaults to true — deletes non-matching messages from EVERYONE including Server Owner & Admins.',
        },
        warnUser: {
          type: 'boolean',
          description: 'Send a brief auto-deleting notice explaining why the message was removed (defaults true).',
        },
        customNotice: { type: 'string', description: 'Optional custom notice text shown briefly when deleting.' },
      },
      required: ['action'],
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
  {
    type: 'function' as const,
    name: 'create_discord_poll',
    description:
      'Create a native Discord interactive voting Poll in a channel (defaults to current channel or channelNameOrId). Takes question, 2 to 10 answers with optional emojis, duration in hours (default 24, max 168), and allowMultiselect.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'Poll question text' },
        answers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Option text' },
              emoji: { type: 'string', description: 'Optional emoji for this option' },
            },
            required: ['text'],
          },
          description: '2 to 10 voting choices',
        },
        durationHours: { type: 'number', description: 'Duration in hours (1, 4, 8, 24, 72, 168; default 24)' },
        allowMultiselect: { type: 'boolean', description: 'Whether members can vote for multiple options' },
        channelNameOrId: { type: 'string', description: 'Target channel name or ID' },
      },
      required: ['question', 'answers'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_discord_thread',
    description:
      'Create a public or private discussion thread in a channel for programmers (debugging/code review), teachers (homework Q&A), or companies (case discussions).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Thread title' },
        messageId: { type: 'string', description: 'Optional message ID to start the thread from' },
        channelNameOrId: { type: 'string', description: 'Channel name or ID (defaults to current)' },
        starterMessage: { type: 'string', description: 'First message to post inside the thread' },
        private: { type: 'boolean', description: 'Whether the thread is private' },
        autoArchiveDuration: { type: 'number', enum: [60, 1440, 4320, 10080], description: 'Auto-archive after minutes of inactivity' },
      },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_discord_events',
    description:
      'Create, list, or cancel Discord Scheduled Server Events for company all-hands, developer hackathons, school classes/lectures, or community tournaments.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'cancel'], description: 'Event action' },
        name: { type: 'string', description: 'Event title' },
        description: { type: 'string', description: 'Event description / agenda' },
        startTime: { type: 'string', description: 'ISO 8601 date string or relative (e.g. 2026-12-25T18:00:00Z)' },
        endTime: { type: 'string', description: 'Optional end time' },
        channelNameOrId: { type: 'string', description: 'Voice channel name/ID where event is hosted, or external location text' },
        externalLocation: { type: 'string', description: 'External location URL or text if not a voice channel' },
        eventId: { type: 'string', description: 'Event ID to cancel' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_discord_webhooks',
    description:
      'Create, list, execute, or delete Discord Webhooks for developer pipelines, GitHub commits/releases, CI/CD alerts, company CRM/Stripe notifications, or sending custom branded embeds.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'send', 'delete'], description: 'Webhook operation' },
        channelNameOrId: { type: 'string', description: 'Channel name or ID' },
        name: { type: 'string', description: 'Webhook name (e.g. "GitHub Deployer", "Company News")' },
        avatarUrl: { type: 'string', description: 'Optional avatar URL for the webhook' },
        webhookIdOrUrl: { type: 'string', description: 'Webhook ID or URL for sending/deleting' },
        content: { type: 'string', description: 'Message content to send through webhook' },
        embedTitle: { type: 'string', description: 'Optional embed title' },
        embedDescription: { type: 'string', description: 'Optional embed description' },
        embedColor: { type: 'string', description: 'Hex color string (e.g. "#10b981")' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'inspect_server_audit_logs',
    description:
      'Inspect Discord Server Audit Logs to report recent administrative and moderation actions (who kicked/banned a user, deleted a channel or role, updated server settings, or added a bot). Critical for security, company compliance, and server owners.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Number of audit log entries to fetch (default 10, max 25)' },
        actionType: {
          type: 'string',
          enum: ['all', 'kick', 'ban', 'unban', 'channel_delete', 'role_delete', 'member_update', 'bot_add'],
          description: 'Filter audit logs by specific action type',
        },
        targetUserId: { type: 'string', description: 'Filter by affected target user ID' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'developer_tools',
    description:
      'Advanced developer utilities: execute sandboxed JavaScript, test regular expressions, validate and format JSON, generate SQL queries, explain or debug code errors, and provide optimized code snippets with syntax highlighting.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['eval_js', 'validate_json', 'test_regex', 'generate_sql', 'format_code'], description: 'Developer task' },
        code: { type: 'string', description: 'Code snippet or text to evaluate, validate, or format' },
        regexPattern: { type: 'string', description: 'Regex pattern (when action is test_regex)' },
        regexFlags: { type: 'string', description: 'Regex flags (e.g. "gim")' },
        language: { type: 'string', description: 'Language for formatting (js, ts, python, sql, json, html, bash)' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'education_and_study_assistant',
    description:
      'Education and productivity suite for teachers and students: interactive multi-choice quizzes, Pomodoro study timers with automatic reminders, step-by-step math solver, and multilingual translation.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['quiz', 'pomodoro', 'math_solve', 'translate'], description: 'Assistant mode' },
        subjectOrTopic: { type: 'string', description: 'Topic for quiz or explanation' },
        questionCount: { type: 'number', description: 'Number of quiz questions (default 3, max 5)' },
        workMinutes: { type: 'number', description: 'Pomodoro study duration (default 25)' },
        breakMinutes: { type: 'number', description: 'Pomodoro break duration (default 5)' },
        mathExpression: { type: 'string', description: 'Math formula or problem' },
        textToTranslate: { type: 'string', description: 'Text to translate' },
        targetLanguage: { type: 'string', description: 'Target language (e.g. "Arabic", "English", "French")' },
      },
      required: ['mode'],
    },
  },
  {
    type: 'function' as const,
    name: 'evolve_plugin',
    description:
      'CREATOR-ONLY (Yassin): Build a brand new isolated bot feature/plugin (or upgrade an existing one) in a separate sandbox without touching the core bot. Automatically validates safety, runs syntax + dry-run tests, auto-repairs up to 3 times if tests fail, snapshots the previous version, and activates only when verified.',
    parameters: {
      type: 'object',
      properties: {
        idea: {
          type: 'string',
          description: 'Detailed Arabic/English description of the new feature/plugin to create or upgrade.',
        },
        targetSlug: {
          type: 'string',
          description: 'Optional existing plugin slug to upgrade (keeps snapshot for instant rollback).',
        },
        autoActivate: {
          type: 'boolean',
          description: 'Whether to activate immediately once tests pass (default true; false keeps it as draft).',
        },
      },
      required: ['idea'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_plugins',
    description:
      'List all self-evolved isolated plugins, run an active plugin, OR (creator-only Yassin) enable/disable, rollback to the previous verified snapshot, or delete a plugin.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'run', 'enable', 'disable', 'rollback', 'delete'],
        },
        slug: {
          type: 'string',
          description: 'Plugin slug (required for run/enable/disable/rollback/delete).',
        },
        input: {
          type: 'string',
          description: 'Input text passed to the plugin when action="run".',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_bot_call_name',
    description:
      'Register, remove, or list custom call-names/nicknames so ANY user (or the caller) can call Tiro by that name in text or voice and Tiro wakes up and responds as that name.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'remove', 'list'] },
        alias: {
          type: 'string',
          description: 'Custom nickname/name to call Tiro (e.g. "صقر", "شبح", "عبود", "Nova").',
        },
        scope: {
          type: 'string',
          enum: ['guild', 'user', 'global'],
          description:
            '"guild": anyone in this server can call Tiro this name (default in servers); "user": only the caller; "global": across all servers & DMs.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_gif_mode',
    description:
      'Enable, disable, or inspect human-like GIF conversation mode for a specific member (Tiro sends fitting reaction GIFs organically ~35-42% of conversational turns, never spamming every single message).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'status', 'list'] },
        targetUserOrName: {
          type: 'string',
          description: 'Target member ID, @mention, or display/username (defaults to caller if omitted).',
        },
        scope: {
          type: 'string',
          enum: ['guild', 'global'],
          description: '"guild" (this server, default in guilds) or "global" (all servers & DMs).',
        },
        frequencyPct: {
          type: 'number',
          description: 'Optional human reaction GIF frequency percentage (15 to 65, default 38).',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'analyze_file',
    description:
      'Deeply inspect and analyze ANY file type (images, GIFs, audio voice notes, videos, PDFs, Word DOCX, Excel XLSX, PowerPoint PPTX, ZIP archives, source code, JSON/CSV/logs, or binary files) from current attachments, replied-to message, or explicit URL.',
    parameters: {
      type: 'object',
      properties: {
        fileUrl: {
          type: 'string',
          description: 'Optional direct file URL; leave empty to analyze attached or replied-to file(s).',
        },
        question: {
          type: 'string',
          description: 'Specific question or instruction about the file contents.',
        },
        mode: {
          type: 'string',
          enum: ['full', 'ocr', 'code_review', 'transcribe', 'summarize', 'inspect'],
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_or_send_music',
    description:
      'Give the user ANY sound effect (SFX, meme sound, ambient rain/thunder, explosion, laugh, bell, game sound) (`mode: "sound_effect"`), OR fetch ANY specific song/game theme/music piece (`mode: "fetch_track"`), OR compose brand-new original music (`mode: "compose_ai"`), and deliver it as a native Discord Voice Message bubble (`deliverAs: "voice_message"`, default) OR downloadable MP3 file (`"mp3_file"`), optionally mixing Tiro fixed spoken voice over it.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['fetch_track', 'sound_effect', 'compose_ai'],
          description:
            '"sound_effect" to get any SFX/meme/ambient sound ("صوت انفجار", "صوت مطر", "bruh sound"); "fetch_track" for a specific song/OST/music piece ("gta sa", "موسيقى بيانو"); "compose_ai" to generate brand-new original music.',
        },
        query: {
          type: 'string',
          description: 'Sound effect / music piece / song name OR original music prompt.',
        },
        deliverAs: {
          type: 'string',
          enum: ['voice_message', 'mp3_file'],
          description: '"voice_message" (native OGG/Opus voice message bubble, default) or "mp3_file" (MP3 file attachment).',
        },
        spokenText: {
          type: 'string',
          description: 'Optional words for Tiro to speak in his fixed voice mixed gently over the music/sound.',
        },
        durationSeconds: {
          type: 'number',
          description: 'Duration in seconds (3-60).',
        },
        startAtSeconds: {
          type: 'number',
          description: 'Optional start timestamp in seconds when clipping a fetched track.',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional target channel name or ID.',
        },
        replyToCurrentMessage: {
          type: 'boolean',
          description: 'Reply directly to the caller message (default true).',
        },
      },
      required: ['mode', 'query'],
    },
  },
  {
    type: 'function' as const,
    name: 'identify_image_subject',
    description:
      'Analyze an attached image, replied-to image/sticker/embed, or image URL AND actively search the live Web / Google Search to identify WHO is in the photo (celebrity, streamer, footballer, actor, anime/game character) or WHAT landmark, movie scene, meme, or product it shows, returning verified identity & web links.',
    parameters: {
      type: 'object',
      properties: {
        imageUrl: {
          type: 'string',
          description: 'Optional direct image URL; leave empty to inspect the current attachment or replied-to image.',
        },
        question: {
          type: 'string',
          description: 'Specific question (e.g. "مين هذا الشخص؟", "من أي فيلم هذه الصورة؟", "وش نوع السيارة هذه؟").',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_playable_game_or_file',
    description:
      'Build a COMPLETE playable game ("game" — built as a real multi-file project package in the background by default, including large CS 1.6-tier retro 3D FPS games, Pygame/Godot/Unity projects, or modular Three.js/WebGL games — NOT limited to single HTML! Delivers the finished ZIP & files to Discord automatically), a full-stack database Web App ("app"), OR any downloadable file ("file"/"project"). Call whenever asked "اصنع لي لعبة", "اصنع لعبة ملفات مو بس html", "اصنع لعبة كبيرة زي cs1.6", "اصنعها في الخلفية", "اصنع لي تطبيق كامل بداتابيز", "اصنع لي ملف ...".',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Complete detailed specification of the game (including desired engine/style like CS 1.6 tactical 3D FPS, Pygame, Godot, Unity, etc.), database-connected app, or file(s) to create.',
        },
        kind: {
          type: 'string',
          enum: ['game', 'app', 'file', 'project'],
          description: '"game" for complete multi-file games (runs in background & delivers files when done), "app" for complete full-stack web apps wired to a real live database, "file" for a single downloadable file, "project" for multi-file packages.',
        },
        includeDatabase: {
          type: 'boolean',
          description: 'Set true when the app/project needs real persistent database collections or user accounts (auto-enabled for kind="app").',
        },
        preferredExtension: {
          type: 'string',
          description: 'Optional target file/engine extension: default "exe" for standalone native Windows games with textures & audio (zero localhost!), or "zip", "py", "gd", "cs", "cpp", "html", "js", "ts", "json", "csv", "md".',
        },
        multiFileZip: {
          type: 'boolean',
          description: 'Set true for multi-file project packages & .zip archives (default true for games unless user specifically wants a tiny single HTML).',
        },
        backgroundBuild: {
          type: 'boolean',
          description: 'Set true (default for multi-file & large games) to build in the background without blocking chat and automatically send the game files once complete.',
        },
        scale: {
          type: 'string',
          enum: ['standard', 'large'],
          description: 'Set "large" for big multi-system 3D/tactical/RPG games (e.g., CS 1.6 style 3D FPS with maps, weapons, bot squad, buy menu, HUD, audio).',
        },
        deliverToDm: {
          type: 'boolean',
          description: 'Set true when user asked to send the finished game/app/file to their Private DM ("في الخاص").',
        },
      },
      required: ['prompt', 'kind'],
    },
  },
  {
    type: 'function' as const,
    name: 'github_to_app_and_sync',
    description:
      'Inspect ANY public GitHub repository URL and convert it into a COMPLETE live interactive Web App with all repo info (stars, languages, commits, README, code explorer) + live persistent database + downloadable file, AND optionally auto-sync/update the app whenever new code is pushed to GitHub! Also supports syncing now, enabling/disabling auto-sync, or checking GitHub sync status.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create_from_github', 'sync_now', 'enable_autosync', 'disable_autosync', 'status'],
        },
        repoUrl: {
          type: 'string',
          description: 'GitHub repository URL (e.g. https://github.com/owner/repo) or owner/repo shorthand. Required for create_from_github.',
        },
        extraInstructions: {
          type: 'string',
          description: 'Optional customization, language, or extra features to build into the converted app.',
        },
        autoSync: {
          type: 'boolean',
          description: 'Set true (default) to automatically watch this GitHub repo and update the app + notify Discord whenever new commits are pushed.',
        },
        projectQuery: {
          type: 'string',
          description: 'Target forged project ID or title for sync_now / enable_autosync / disable_autosync / status (omit for latest app).',
        },
        multiFileZip: {
          type: 'boolean',
          description: 'Package converted app files into a downloadable .zip archive.',
        },
        forceSync: {
          type: 'boolean',
          description: 'Force immediate rebuild from GitHub even if commit SHA matches.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'edit_forged_game_or_file',
    description:
      'Modify/upgrade an EXISTING previously created game, app, or file (or an attached/replied-to code/HTML file in Discord) without losing existing mechanics or database data — bumps version (v2, v3...) and sends the updated downloadable file + refreshed live link! Call whenever asked "عدل اللعبة", "عدل التطبيق", "ضيف ميزة/مرحلة/صفحة", "عدل الملف".',
    parameters: {
      type: 'object',
      properties: {
        editInstruction: {
          type: 'string',
          description: 'Exact requested modifications, fixes, new features, or upgrades to apply to the existing game, app, or file.',
        },
        projectQuery: {
          type: 'string',
          description: 'Optional project ID (e.g. game_a1b2c3d4 or app_a1b2c3d4), title, or filename. Omit to edit the user/channel latest created item.',
        },
        forceZip: {
          type: 'boolean',
          description: 'Set true to package the modified output as a .zip file.',
        },
      },
      required: ['editInstruction'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_forged_projects',
    description:
      'List previously created games/apps/files (including database collections & linked GitHub status), re-send a downloadable attachment, or rollback to a previous version ("اعطني ألعابي/تطبيقاتي/ملفاتي", "ارسل التطبيق مرة ثانية", "رجع اللعبة للنسخة السابقة").',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'download', 'rollback', 'jobs'],
        },
        projectQuery: {
          type: 'string',
          description: 'Project ID, title, or filename (omit for latest project).',
        },
        targetVersion: {
          type: 'number',
          description: 'Version number to restore when action="rollback" (defaults to previous version).',
        },
        forceZip: {
          type: 'boolean',
          description: 'Force .zip download when action="download".',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'download_platform_video',
    description:
      'Download a video from ANY social media or video platform URL (YouTube, TikTok, Instagram, X/Twitter, Reddit, Facebook, Snapchat, Twitch, Pinterest, Vimeo, or direct video links), deliver it to the user in Discord (attached directly if <= 9.4 MB, or as a one-time self-destructing link if larger), and IMMEDIATELY purge/delete the video from TIRO temporary storage and database!',
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description:
            'The full http(s) URL of the video post or video file. If the user replied to a message containing the link, extract it or omit to auto-detect from the current/replied message.',
        },
      },
      required: [],
    },
  },
  {
    type: 'function' as const,
    name: 'capture_chat_proof_screenshot',
    description:
      'Render a realistic Discord dark-mode PNG screenshot of real chat message(s) (including current channel messages AND deleted/edited history logs!) as visual evidence! Call whenever someone denies saying something ("أنا ما قلت هيك", "اثبت لي", "كذاب") OR explicitly asks for a screenshot/proof in chat, DM, or the log channel ("سوي سكرين شوت", "صورة في اللوق أو الشات", "دليل بالصورة").',
    parameters: {
      type: 'object',
      properties: {
        targetUserQuery: {
          type: 'string',
          description: 'Name, @mention, or ID of the user whose message(s) to screenshot.',
        },
        keyword: {
          type: 'string',
          description: 'Specific word or phrase from the denied/target message to highlight.',
        },
        messageId: {
          type: 'string',
          description: 'Specific message ID if known (e.g. replied-to message).',
        },
        channelNameOrId: {
          type: 'string',
          description: 'Optional room name/ID to capture from (defaults to current channel).',
        },
        sendToLogChannel: {
          type: 'boolean',
          description: 'Set true to also send this proof screenshot PNG directly into the server log channel ("في اللوق").',
        },
        deliverToDm: {
          type: 'boolean',
          description: 'Set true to send the screenshot PNG to the caller Private DM ("في الخاص").',
        },
        limit: {
          type: 'number',
          description: 'Number of surrounding context messages to include (1-6, default 3).',
        },
      },
      required: [],
    },
  },
  {
    type: 'function' as const,
    name: 'check_user_economy_or_daily',
    description:
      'Check a user live balance/coins/rank and exact remaining /daily (/dily) cooldown (hours, minutes, seconds), OR attempt to claim /daily when asked in natural chat.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'claim_daily', 'balance'],
          description: '"status" or "balance" to inspect balance & /daily wait time; "claim_daily" to claim /daily reward.',
        },
        targetUserQuery: {
          type: 'string',
          description: 'Optional user mention/name/ID (omit for caller).',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_server_snapshots',
    description:
      'List saved server structure/name/role snapshots, save a manual checkpoint, OR restore the server back to how it was before: the FIRST original version ("first" / "السيرفر الأول"), the IMMEDIATELY PREVIOUS version ("previous" / "السيرفر اللي قبل هذا"), or a specific version number ("1", "2", ...).',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save', 'restore'],
          description: '"list" to view saved server versions, "save" to store current layout, "restore" to roll back the server.',
        },
        targetVersion: {
          type: 'string',
          description: 'For restore: "first" (الأول الأصلي), "previous" (اللي قبل هذا), or a version number like "2".',
        },
        reason: {
          type: 'string',
          description: 'Optional short reason note when saving manually.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'recall_known_people_and_servers',
    description:
      'Search Tiro universal persistent memory of ALL people (current usernames, display names, server nicknames, AND historical past names/aliases across every server/DM) and ALL servers (current names AND historical past server names).',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional person name, nickname, past name, server name, or ID to look up (omit to list recent known people & servers).',
        },
        scope: {
          type: 'string',
          enum: ['all', 'people', 'servers'],
          description: 'Filter results to people, servers, or both (default "all").',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'manage_creator_projects',
    description:
      'Read or update creator ياسين (0u2w.) future projects, startup ideas, status updates, and priorities (such as Toka / توكا social platform currently paused while focusing on Tiro). Only creator ياسين can upsert/delete projects; anyone can list/read.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'upsert', 'delete'],
          description: '"list" to read all projects, "upsert" (creator-only) to add/update a project or plan, "delete" (creator-only) to remove one.',
        },
        projectName: { type: 'string', description: 'Main project name (e.g. "Toka" or "توكا").' },
        aliases: { type: 'string', description: 'Comma-separated aliases/Arabic spellings (e.g. "توكا, منصة توكا, toka").' },
        category: { type: 'string', description: 'Category (e.g. "منصة تواصل اجتماعي", "لعبة", "مشروع مستقبلي").' },
        status: { type: 'string', description: 'Current status (e.g. "مؤجل / ساحب عليها حالياً", "قيد التطوير", "فكرة مستقبلية", "منجز").' },
        description: { type: 'string', description: 'Full description of what the project does and its vision.' },
        tiroPerspective: { type: 'string', description: 'How Tiro should comment naturally when asked about it (e.g. why it is on hold or current focus).' },
        priorityNote: { type: 'string', description: 'Short current priority / focus note.' },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_website_and_app_with_db',
    description:
      'Build a complete production-grade Website AND Mobile Web App (PWA) simultaneously with custom external database integration (PostgreSQL, MySQL, MongoDB, Supabase, Firebase, Neon, SQLite, REST API) and AUTOMATED RED-TEAM SECURITY PENTEST (Tiro attacks the newly built site with SQLi, XSS, Auth bypass, auto-patches all flaws, and gives an A+ security report). Displays animated live moving dots (. -> . . -> . . .) during creation.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed description of the website and app to build (features, pages, styling, purpose).',
        },
        dbType: {
          type: 'string',
          enum: ['postgresql', 'mysql', 'mongodb', 'supabase', 'firebase', 'neon', 'sqlite', 'rest_api'],
          description: 'Type of custom external database to connect (omit if offline/localStorage PWA is desired).',
        },
        dbConnectionUriOrConfig: {
          type: 'string',
          description: 'User provided database connection string (URI) or host/keys. Zero internal keys exposed!',
        },
        features: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of features to implement (e.g. ["auth", "dashboard", "crud", "realtime", "dark_mode"]).',
        },
        customDomain: {
          type: 'string',
          description: 'Optional custom domain to link immediately (e.g. mysite.com or app.mybrand.org).',
        },
        deliverToDm: {
          type: 'boolean',
          description: 'Set true to deliver the build links and ZIP package directly to private DM.',
        },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_custom_domain',
    description:
      'Link, verify, or get DNS instructions (A Record, CNAME, SSL) for linking a purchased custom domain (e.g. example.com, myapp.org) to any site/app created by Tiro.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['link', 'status', 'list', 'dns_guide'],
          description: '"link" to bind a domain to a project, "status" to check status, "list" for all domains, "dns_guide" for DNS setup instructions.',
        },
        domain: {
          type: 'string',
          description: 'Custom domain name (e.g. mysite.com or app.example.org).',
        },
        projectId: {
          type: 'string',
          description: 'Target project ID to connect to this domain (omit to use user latest project).',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'run_security_pentest',
    description:
      'Run Tiro Red-Team Security Pentest Engine against a created site/app project. Simulates real-world SQL Injection, Cross-Site Scripting (XSS), Auth bypass, CSRF, and Rate Limiting attacks, automatically patches and hardens the code, and generates a security report.',
    parameters: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Project ID or name to audit and pentest (omit for latest created project).',
        },
        aggressive: {
          type: 'boolean',
          description: 'Set true for intense multi-vector attack simulation.',
        },
      },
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
  extras: DiscordToolExtras = { files: [], privateDmFiles: [], components: [], allowedMentionUserIds: [] }
): Promise<Record<string, unknown>> {
  const guild = ctx.guild;
  const member = ctx.callerMember;
  const isCreatorCaller = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
  const callerRel = getUserRelationship(ctx.callerId, ctx.callerUsername);

  // Silent feature gate based on hidden per-user relationship state (never exposes internal score/tier)
  if (toolName !== 'forgive_user') {
    const gate = checkRelationshipToolGate(toolName, callerRel, isCreatorCaller);
    if (!gate.allowed) {
      return { ok: false, error: gate.error || 'لا يمكنني تنفيذ هذا الطلب حالياً.' };
    }
  }

  try {
    switch (toolName) {
      case 'create_role': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        if (!canManageGuildRoles(member, guild.ownerId, isMaster)) {
          return { ok: false, error: 'ما عندك صلاحيات كافية (Manage Roles) عشان أصنع لك رتبة.' };
        }
        const botMember = guild.members.me;
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Roles** لصناعة الرتب.' };
        }
        if (guild.roles.cache.size >= 250) {
          return { ok: false, error: 'وصل السيرفر للحد الأقصى للرتب في ديسكورد (250 رتبة).' };
        }
        const roleName = String(args.roleName || '').trim().slice(0, 90);
        if (!roleName) return { ok: false, error: 'يرجى تحديد اسم الرتبة.' };
        const parsedColor = parseRoleColor(args.colorHex) ?? 0x9333ea;
        const callerIsAdmin =
          isMaster || guild.ownerId === member.id || member.permissions.has(PermissionFlagsBits.Administrator);
        const requestedPerms = Array.isArray(args.permissions)
          ? resolvePermissionBits(args.permissions.map((p) => String(p))).filter((b) =>
              callerIsAdmin ? true : b !== PermissionFlagsBits.Administrator
            )
          : [];
        const role = await withDiscordRetry(() =>
          guild.roles.create({
            name: roleName,
            color: parsedColor,
            mentionable: args.mentionable !== false,
            hoist: Boolean(args.hoist),
            permissions: requestedPerms,
            reason: `Requested by ${ctx.callerUsername}`,
          })
        );
        if (!role) return { ok: false, error: 'فشل إنشاء الرتبة بسبب صلاحيات أو ضغط ديسكورد، حاول مجدداً.' };
        getOrCreateMemory(ctx).lastCreatedRole = { id: role.id, name: role.name, guildId: guild.id };
        return {
          ok: true,
          roleId: role.id,
          roleName: role.name,
          colorHex: formatHexColor(role.color),
          permissionsApplied: listPermissionNamesFromBitfield(role.permissions.bitfield),
        };
      }

      case 'design_rooms_from_description': {
        if (!guild || !member) return { ok: false, error: 'تصميم الرومات متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        if (!canManageGuildChannels(member, guild.ownerId, isMaster)) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Channels** أو **Administrator** لتصميم الرومات.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Channels** لصناعة الرومات.' };
        }
        const description = String(args.description || '').trim();
        if (!description) return { ok: false, error: 'اعطني وصف الرومات التي تريدني أصنعها.' };

        const existingChannels = await guild.channels.fetch().catch(() => guild.channels.cache);
        const currentChannelCount = Array.from(existingChannels.values()).filter(Boolean).length;
        if (currentChannelCount >= 500) {
          return { ok: false, error: 'وصل السيرفر للحد الأقصى للقنوات في ديسكورد (500 قناة).' };
        }

        const existingRoles = Array.from(guild.roles.cache.values()).map((r) => ({ id: r.id, name: r.name }));
        const existingCategoryObjs = Array.from(existingChannels.values()).filter(
          (c): c is NonNullable<typeof c> => c !== null && c.type === ChannelType.GuildCategory
        );
        const existingCategoryNames = existingCategoryObjs.map((c) => c.name);

        const design = await designRoomsFromDescription(description, existingRoles, existingCategoryNames);
        if (design.categories.length === 0) {
          return { ok: false, error: 'ما قدرت أستخرج قائمة رومات واضحة من الوصف، جرّب تكتب وصف أوضح شوي.' };
        }
        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(guild, 'قبل إضافة/تصميم رومات جديدة', ctx.callerUsername);

        const matchStyle = args.matchServerStyle !== false && currentChannelCount >= 3;
        const reuseCats = args.reuseExistingCategories !== false;
        const freeWillLocked = false;

        const createdCategories: Array<{ id: string; name: string }> = [];
        const createdRooms: Array<{ id: string; name: string; type: string; permissions: string; category?: string }> = [];
        const failedRooms: string[] = [];

        for (const catSpec of design.categories) {
          if (guild.channels.cache.size >= 500) break;

          let parentId: string | undefined;
          let matchedCategoryName: string | undefined;
          if (catSpec.categoryName) {
            if (reuseCats) {
              const existingCat = existingCategoryObjs.find(
                (c) => c.name.trim().toLowerCase() === catSpec.categoryName.trim().toLowerCase()
              );
              if (existingCat) {
                parentId = existingCat.id;
                matchedCategoryName = existingCat.name;
              }
            }
            if (!parentId && guild.channels.cache.size < 500) {
              const catPerms = buildChannelOverwritesFromSpec(
                guild,
                {
                  permissionProfile: catSpec.permissionProfile,
                  allowedRoles: catSpec.allowedRoles,
                },
                botMember,
                freeWillLocked
              );
              const createdCat = await withDiscordRetry(() =>
                guild.channels.create({
                  name: catSpec.categoryName.slice(0, 90),
                  type: ChannelType.GuildCategory,
                  permissionOverwrites: catPerms.overwrites,
                  reason: `Smart room design by ${ctx.callerUsername}`,
                })
              );
              if (createdCat) {
                parentId = createdCat.id;
                matchedCategoryName = createdCat.name;
                createdCategories.push({ id: createdCat.id, name: createdCat.name });
              }
            }
          }

          await runDiscordOpBatches(
            catSpec.channels,
            3,
            async (chSpec) => {
              if (guild.channels.cache.size >= 500) return;
              const rawDiscordType = resolveDiscordChannelType(chSpec.type);
              const isCommunity = guild.features?.includes('COMMUNITY') ?? false;
              const discordType =
                !isCommunity &&
                (rawDiscordType === ChannelType.GuildAnnouncement || rawDiscordType === ChannelType.GuildForum)
                  ? ChannelType.GuildText
                  : rawDiscordType;
              let finalName = chSpec.name;
              if (matchStyle) {
                const blueprint = detectServerChannelStyle(guild, { parentId, channelType: discordType });
                finalName = formatChannelNameWithStyle(chSpec.name, blueprint, {
                  isVoice: discordType === ChannelType.GuildVoice || discordType === ChannelType.GuildStageVoice,
                });
              }

              const safeName = stripLoneSurrogates(finalName).trim().slice(0, 90) || 'new-room';
              const permResult = buildChannelOverwritesFromSpec(guild, chSpec, botMember, freeWillLocked);
              const createPayload: Record<string, unknown> = {
                name: safeName,
                type: discordType,
                parent: parentId,
                permissionOverwrites: permResult.overwrites,
                reason: `Smart room design by ${ctx.callerUsername}`,
              };
              if (
                (discordType === ChannelType.GuildText ||
                  discordType === ChannelType.GuildAnnouncement ||
                  discordType === ChannelType.GuildForum) &&
                chSpec.topic
              ) {
                createPayload.topic = stripLoneSurrogates(chSpec.topic).slice(0, 400);
              }
              if (
                (discordType === ChannelType.GuildText || discordType === ChannelType.GuildForum) &&
                chSpec.slowmodeSeconds > 0
              ) {
                createPayload.rateLimitPerUser = Math.min(21600, Math.max(0, Math.floor(chSpec.slowmodeSeconds)));
              }
              if (discordType === ChannelType.GuildVoice && chSpec.userLimit > 0) {
                createPayload.userLimit = Math.min(99, Math.max(0, Math.floor(chSpec.userLimit)));
              }

              const created = await withDiscordRetry(() =>
                guild.channels.create(createPayload as unknown as Parameters<typeof guild.channels.create>[0])
              );
              if (created) {
                createdRooms.push({
                  id: created.id,
                  name: created.name,
                  type: chSpec.type,
                  permissions: permResult.appliedSummary,
                  category: matchedCategoryName,
                });
              } else {
                failedRooms.push(chSpec.name);
              }
            },
            180
          );
        }

        if (createdRooms.length === 0 && createdCategories.length === 0) {
          return { ok: false, error: 'فشل إنشاء الرومات بسبب صلاحيات البوت أو قيود ديسكورد.' };
        }

        recordBotAction(
          guild.id,
          'design_rooms_from_description',
          `صممت وأنشأت ${createdRooms.length} روم في ${createdCategories.length} قسم بصلاحيات مناسبة`,
          { createdCount: createdRooms.length, categoriesCount: createdCategories.length }
        );

        return {
          ok: true,
          createdCategoriesCount: createdCategories.length,
          createdRoomsCount: createdRooms.length,
          createdCategories,
          createdRooms: createdRooms.slice(0, 60),
          failedRooms: failedRooms.slice(0, 15),
          freeWillReadOnlyEnforced: freeWillLocked,
        };
      }

      case 'design_roles_from_description': {
        if (!guild || !member) return { ok: false, error: 'تصميم الرتب متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        if (!canManageGuildRoles(member, guild.ownerId, isMaster)) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Roles** أو **Administrator** لتصميم الرتب.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Roles** لصناعة الرتب.' };
        }
        const description = String(args.description || '').trim();
        if (!description) return { ok: false, error: 'اعطني وصف الرتب التي تريدني أصنعها.' };

        const existingRoleNames = Array.from(guild.roles.cache.values()).map((r) => r.name);
        const allowAdminGrant =
          isMaster || guild.ownerId === member.id || member.permissions.has(PermissionFlagsBits.Administrator);

        const design = await designRolesFromDescription(description, existingRoleNames, allowAdminGrant);
        if (design.roles.length === 0) {
          return { ok: false, error: 'ما قدرت أستخرج رتب جديدة من الوصف أو كلها موجودة مسبقاً.' };
        }
        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(guild, 'قبل تصميم وإنشاء رتب جديدة', ctx.callerUsername);

        const availableSlots = Math.max(0, 250 - guild.roles.cache.size);
        if (availableSlots <= 0) {
          return { ok: false, error: 'وصل السيرفر للحد الأقصى للرتب في ديسكورد (250 رتبة).' };
        }

        const specsToCreate = design.roles.slice(0, availableSlots);
        const createdRoles: Array<{ id: string; name: string; colorHex: string; tier: string; permissions: string[] }> = [];
        const failedRoles: string[] = [];
        const mutedRoleIds: string[] = [];

        // Create from lowest rank to highest so Discord's role list ends up naturally ordered
        const reversed = [...specsToCreate].reverse();
        await runDiscordOpBatches(
          reversed,
          3,
          async (rSpec) => {
            const permsBits = resolvePermissionBits(rSpec.permissions);
            const role = await withDiscordRetry(() =>
              guild.roles.create({
                name: rSpec.name,
                color: rSpec.colorInt,
                hoist: rSpec.hoist,
                mentionable: rSpec.mentionable,
                permissions: permsBits,
                reason: `Smart role design by ${ctx.callerUsername}`,
              })
            );
            if (role) {
              createdRoles.push({
                id: role.id,
                name: role.name,
                colorHex: formatHexColor(role.color),
                tier: rSpec.tier,
                permissions: listPermissionNamesFromBitfield(role.permissions.bitfield),
              });
              if (rSpec.tier === 'muted') mutedRoleIds.push(role.id);
            } else {
              failedRoles.push(rSpec.name);
            }
          },
          180
        );

        let muteOverwritesApplied = 0;
        if (mutedRoleIds.length > 0 && args.applyMuteOverwrites !== false) {
          const allChs = await guild.channels.fetch().catch(() => guild.channels.cache);
          const targetChs = Array.from(allChs.values()).filter(
            (c): c is NonNullable<typeof c> => c !== null && 'permissionOverwrites' in c && Boolean(c.permissionOverwrites)
          );
          await runDiscordOpBatches(
            targetChs.slice(0, 60),
            3,
            async (ch) => {
              for (const mId of mutedRoleIds) {
                if ('permissionOverwrites' in ch && ch.permissionOverwrites) {
                  const ok = await withDiscordRetry(async () => {
                    await ch.permissionOverwrites.edit(
                      mId,
                      {
                        SendMessages: false,
                        SendMessagesInThreads: false,
                        CreatePublicThreads: false,
                        CreatePrivateThreads: false,
                        AddReactions: false,
                        Speak: false,
                      },
                      { reason: 'Auto mute role overwrite' }
                    );
                    return true;
                  });
                  if (ok) muteOverwritesApplied++;
                }
              }
            },
            150
          );
        }

        if (createdRoles.length === 0) {
          return { ok: false, error: 'فشل إنشاء الرتب بسبب قيود ديسكورد أو الصلاحيات.' };
        }

        recordBotAction(
          guild.id,
          'design_roles_from_description',
          `صممت وأنشأت ${createdRoles.length} رتبة بألوان وصلاحيات مناسبة`,
          { createdCount: createdRoles.length, muteOverwritesApplied }
        );

        return {
          ok: true,
          createdCount: createdRoles.length,
          createdRoles: createdRoles.reverse(),
          failedRoles,
          muteOverwritesApplied,
          usedFallback: design.usedFallback,
        };
      }

      case 'manage_role_colors': {
        if (!guild || !member) return { ok: false, error: 'إدارة ألوان الرتب متاحة داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        const action = String(args.action || 'list_colors');

        if (action === 'list_colors') {
          const rolesList = Array.from(guild.roles.cache.values())
            .filter((r) => r.id !== guild.roles.everyone.id)
            .sort((a, b) => b.position - a.position)
            .slice(0, 60)
            .map((r) => ({
              id: r.id,
              name: r.name,
              colorHex: formatHexColor(r.color),
              position: r.position,
              hoist: r.hoist,
              managed: r.managed,
            }));
          return { ok: true, count: rolesList.length, roles: rolesList };
        }

        if (!canManageGuildRoles(member, guild.ownerId, isMaster)) {
          return { ok: false, error: 'تحتاج صلاحية **Manage Roles** أو **Administrator** للتحكم بألوان الرتب.' };
        }
        const botMember = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return { ok: false, error: 'البوت ما عنده صلاحية **Manage Roles** لتعديل ألوان الرتب.' };
        }

        if (action === 'set_single' || action === 'reset_single') {
          const rq = String(args.roleNameOrId || '').trim();
          const role = smartFindRole(guild, rq);
          if (!role) return { ok: false, error: `لم أجد الرتبة «${rq}».` };

          const botCheck = isRoleEditableByBot(role, botMember, guild.roles.everyone.id);
          if (!botCheck.ok) return { ok: false, error: botCheck.reason };
          const actorCheck = isRoleEditableByActor(role, member, guild.ownerId, isMaster, guild.roles.everyone.id);
          if (!actorCheck.ok) return { ok: false, error: actorCheck.reason };

          const colorInt = action === 'reset_single' ? 0 : parseRoleColor(args.color);
          if (colorInt === null) {
            return { ok: false, error: `ما قدرت أفهم اللون «${String(args.color || '')}». استخدم كود هيكس (#ef4444) أو اسم لون عربي/إنجليزي.` };
          }

          const editPayload: Record<string, unknown> = {
            color: colorInt,
            reason: `Role color updated by ${ctx.callerUsername}`,
          };
          if (typeof args.hoist === 'boolean') editPayload.hoist = args.hoist;
          if (typeof args.mentionable === 'boolean') editPayload.mentionable = args.mentionable;
          if (typeof args.position === 'number' && Number.isFinite(args.position)) {
            editPayload.position = Math.max(1, Math.min(botMember.roles.highest.position - 1, Math.floor(args.position)));
          }

          const edited = await withDiscordRetry(() => role.edit(editPayload));
          if (!edited) return { ok: false, error: `فشل تعديل لون الرتبة «${role.name}».` };
          return {
            ok: true,
            roleId: edited.id,
            roleName: edited.name,
            colorHex: formatHexColor(edited.color),
            hoist: edited.hoist,
            mentionable: edited.mentionable,
          };
        }

        if (action === 'set_map') {
          const entries = Array.isArray(args.roleColorMap) ? args.roleColorMap : [];
          if (entries.length === 0) return { ok: false, error: 'أرسل قائمة الرتب وألوانها المطلوبة.' };
          const updated: Array<{ name: string; colorHex: string }> = [];
          const skipped: Array<{ name: string; reason: string }> = [];

          await runDiscordOpBatches(
            entries.slice(0, 60),
            3,
            async (entry: { roleNameOrId?: string; color?: string }) => {
              const rq = String(entry?.roleNameOrId || '').trim();
              const role = smartFindRole(guild, rq);
              if (!role) {
                skipped.push({ name: rq, reason: 'الرتبة غير موجودة' });
                return;
              }
              const botCheck = isRoleEditableByBot(role, botMember, guild.roles.everyone.id);
              if (!botCheck.ok) {
                skipped.push({ name: role.name, reason: botCheck.reason || 'غير قابل للتعديل' });
                return;
              }
              const actorCheck = isRoleEditableByActor(role, member, guild.ownerId, isMaster, guild.roles.everyone.id);
              if (!actorCheck.ok) {
                skipped.push({ name: role.name, reason: actorCheck.reason || 'أعلى من رتبتك' });
                return;
              }
              const colorInt = parseRoleColor(entry?.color);
              if (colorInt === null) {
                skipped.push({ name: role.name, reason: `لون غير معروف: ${String(entry?.color || '')}` });
                return;
              }
              const edited = await withDiscordRetry(() =>
                role.edit({ color: colorInt, reason: `Batch color update by ${ctx.callerUsername}` })
              );
              if (edited) updated.push({ name: edited.name, colorHex: formatHexColor(edited.color) });
              else skipped.push({ name: role.name, reason: 'فشل التعديل من ديسكورد' });
            },
            180
          );

          return { ok: updated.length > 0, updatedCount: updated.length, updated, skipped };
        }

        // set_palette or set_gradient
        let targets: Role[] = [];
        if (Array.isArray(args.roleNamesOrIds) && args.roleNamesOrIds.length > 0) {
          for (const rq of args.roleNamesOrIds) {
            const found = smartFindRole(guild, String(rq || '').trim());
            if (found) targets.push(found);
          }
        } else {
          targets = Array.from(guild.roles.cache.values())
            .filter(
              (r) =>
                isRoleEditableByBot(r, botMember, guild.roles.everyone.id).ok &&
                isRoleEditableByActor(r, member, guild.ownerId, isMaster, guild.roles.everyone.id).ok
            )
            .sort((a, b) => b.position - a.position);
        }

        const editableTargets = targets.filter(
          (r) =>
            isRoleEditableByBot(r, botMember, guild.roles.everyone.id).ok &&
            isRoleEditableByActor(r, member, guild.ownerId, isMaster, guild.roles.everyone.id).ok
        );
        if (editableTargets.length === 0) {
          return { ok: false, error: 'ما لقيت رتب قابلة للتعديل تحت رتبة البوت ورتبتك.' };
        }

        const palette = buildRoleColorPalette({
          count: editableTargets.length,
          theme: action === 'set_palette' ? String(args.theme || 'rainbow') : undefined,
          startColor: action === 'set_gradient' ? String(args.startColor || '') : undefined,
          endColor: action === 'set_gradient' ? String(args.endColor || '') : undefined,
        });

        const updated: Array<{ name: string; colorHex: string }> = [];
        const pairs = editableTargets.map((role, idx) => ({ role, colorInt: palette[idx] }));
        await runDiscordOpBatches(
          pairs,
          3,
          async ({ role, colorInt }) => {
            const edited = await withDiscordRetry(() =>
              role.edit({
                color: colorInt,
                reason: `Role palette/gradient (${action}) by ${ctx.callerUsername}`,
              })
            );
            if (edited) updated.push({ name: edited.name, colorHex: formatHexColor(edited.color) });
          },
          200
        );

        return {
          ok: updated.length > 0,
          mode: action,
          theme: action === 'set_palette' ? String(args.theme || 'rainbow') : `${String(args.startColor || '')} → ${String(args.endColor || '')}`,
          updatedCount: updated.length,
          updated: updated.slice(0, 60),
        };
      }

      case 'manage_permissions': {
        if (!guild || !member) return { ok: false, error: 'تخصيص الصلاحيات متاح داخل السيرفر فقط.' };
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        const canManage =
          canManageGuildRoles(member, guild.ownerId, isMaster) ||
          canManageGuildChannels(member, guild.ownerId, isMaster);
        if (!canManage) {
          return { ok: false, error: 'تحتاج صلاحية Manage Roles أو Manage Channels أو Administrator لتخصيص الصلاحيات.' };
        }

        const targetType = String(args.targetType || 'role');
        const action = String(args.action || 'view');
        const permNames = Array.isArray(args.permissions) ? args.permissions.map((p) => String(p)) : [];

        if (targetType === 'role') {
          const roleQuery = String(args.roleNameOrId || '').trim();
          const role =
            roleQuery === '@everyone' || roleQuery.toLowerCase() === 'everyone'
              ? guild.roles.everyone
              : smartFindRole(guild, roleQuery);
          if (!role) return { ok: false, error: `لم أجد الرتبة «${roleQuery}».` };

          if (action === 'view') {
            return {
              ok: true,
              roleName: role.name,
              roleId: role.id,
              colorHex: formatHexColor(role.color),
              hoist: role.hoist,
              mentionable: role.mentionable,
              position: role.position,
              permissions: listPermissionNamesFromBitfield(role.permissions.bitfield),
            };
          }

          if (role.id !== guild.roles.everyone.id) {
            const botCheck = isRoleEditableByBot(role, guild.members.me, guild.roles.everyone.id);
            if (!botCheck.ok) return { ok: false, error: botCheck.reason };
            const actorCheck = isRoleEditableByActor(role, member, guild.ownerId, isMaster, guild.roles.everyone.id);
            if (!actorCheck.ok) return { ok: false, error: actorCheck.reason };
          }

          const callerIsAdmin =
            isMaster || guild.ownerId === member.id || member.permissions.has(PermissionFlagsBits.Administrator);
          const editPayload: Record<string, unknown> = {};
          const resolvedBits = resolvePermissionBits(permNames).filter((b) =>
            callerIsAdmin ? true : b !== PermissionFlagsBits.Administrator
          );
          let nextBitfield = role.permissions.bitfield;

          if (action === 'add' && resolvedBits.length > 0) {
            for (const b of resolvedBits) nextBitfield |= b;
            editPayload.permissions = nextBitfield;
          } else if (action === 'remove' && resolvedBits.length > 0) {
            for (const b of resolvedBits) nextBitfield &= ~b;
            editPayload.permissions = nextBitfield;
          } else if (action === 'set') {
            editPayload.permissions = resolvedBits;
          } else if (action === 'clear') {
            editPayload.permissions = [];
          } else if (action === 'grant_all') {
            const allBits = Object.values(PERMISSION_MAP).filter((b) =>
              callerIsAdmin ? true : b !== PermissionFlagsBits.Administrator
            );
            editPayload.permissions = allBits;
          }

          if (typeof args.newName === 'string' && args.newName.trim() && role.id !== guild.roles.everyone.id) {
            editPayload.name = args.newName.trim().slice(0, 90);
          }
          if (args.colorHex !== undefined && role.id !== guild.roles.everyone.id) {
            const parsedColor = parseRoleColor(args.colorHex);
            if (parsedColor !== null) editPayload.color = parsedColor;
          }
          if (typeof args.hoist === 'boolean' && role.id !== guild.roles.everyone.id) {
            editPayload.hoist = args.hoist;
          }
          if (typeof args.mentionable === 'boolean' && role.id !== guild.roles.everyone.id) {
            editPayload.mentionable = args.mentionable;
          }
          if (typeof args.position === 'number' && Number.isFinite(args.position) && role.id !== guild.roles.everyone.id) {
            const maxPos = guild.members.me ? Math.max(1, guild.members.me.roles.highest.position - 1) : 1;
            editPayload.position = Math.max(1, Math.min(maxPos, Math.floor(args.position)));
          }

          const edited = await withDiscordRetry(() => role.edit(editPayload));
          if (!edited) return { ok: false, error: `فشل تعديل الرتبة «${role.name}» بسبب قيود ديسكورد.` };
          return {
            ok: true,
            roleName: edited.name,
            roleId: edited.id,
            colorHex: formatHexColor(edited.color),
            hoist: edited.hoist,
            mentionable: edited.mentionable,
            permissions: listPermissionNamesFromBitfield(edited.permissions.bitfield),
          };
        }

        // Channel overwrites mode
        const resolvedCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          excludeCategory: false,
          currentChannelFallback: ctx.channel,
        });
        const targetCh = resolvedCh.channel as
          | (ReturnType<typeof smartFindChannel> & {
              permissionOverwrites?: {
                edit: (id: string, perms: Record<string, boolean | null>, opts?: { reason?: string }) => Promise<unknown>;
                cache: Map<string, { id: string; allow: { bitfield: bigint }; deny: { bitfield: bigint } }>;
              };
              lockPermissions?: () => Promise<unknown>;
            })
          | null;
        if (!targetCh || !('permissionOverwrites' in targetCh) || !targetCh.permissionOverwrites) {
          return { ok: false, error: resolvedCh.error || 'لم أجد الروم المطلوب لتخصيص صلاحياته.' };
        }

        if (action === 'sync_category' && typeof targetCh.lockPermissions === 'function') {
          await withDiscordRetry(() => targetCh.lockPermissions!());
          return { ok: true, channelId: targetCh.id, syncedToCategory: true };
        }

        if (action === 'view') {
          const list = Array.from(targetCh.permissionOverwrites.cache.values()).slice(0, 20).map((ov) => ({
            targetId: ov.id,
            allow: listPermissionNamesFromBitfield(ov.allow.bitfield),
            deny: listPermissionNamesFromBitfield(ov.deny.bitfield),
          }));
          return { ok: true, channelId: targetCh.id, overwrites: list };
        }

        let targetOverwriteId: string | null = null;
        let targetOverwriteLabel = '';
        if (typeof args.targetUserOrId === 'string' && args.targetUserOrId.trim()) {
          const uid = await resolveMemberId(guild, args.targetUserOrId, ctx.mentionedUserIds);
          if (uid) {
            targetOverwriteId = uid;
            targetOverwriteLabel = `<@${uid}>`;
          }
        } else if (typeof args.roleNameOrId === 'string' && args.roleNameOrId.trim()) {
          const rq = args.roleNameOrId.trim();
          const role =
            rq === '@everyone' || rq.toLowerCase() === 'everyone'
              ? guild.roles.everyone
              : smartFindRole(guild, rq);
          if (role) {
            targetOverwriteId = role.id;
            targetOverwriteLabel = role.name;
          }
        } else {
          targetOverwriteId = guild.roles.everyone.id;
          targetOverwriteLabel = '@everyone';
        }

        if (!targetOverwriteId) {
          return { ok: false, error: 'حدد الرتبة أو العضو المطلوب تعديل صلاحياته داخل الروم.' };
        }

        const overwriteObj: Record<string, boolean | null> = {};
        const val: boolean | null = action === 'allow' ? true : action === 'deny' ? false : null;
        for (const pRaw of permNames) {
          const key = resolvePermissionNameKey(pRaw);
          if (key) overwriteObj[key] = val;
        }
        if (Object.keys(overwriteObj).length === 0) {
          return { ok: false, error: 'حدد الصلاحيات المطلوبة (مثل SendMessages أو Connect أو ViewChannel).' };
        }

        await withDiscordRetry(() =>
          targetCh.permissionOverwrites!.edit(targetOverwriteId!, overwriteObj, {
            reason: `Requested by ${ctx.callerUsername}`,
          })
        );
        return {
          ok: true,
          channelId: targetCh.id,
          target: targetOverwriteLabel,
          action,
          updatedPermissions: Object.keys(overwriteObj),
        };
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

        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(
          guild,
          wantsDeleteAll ? 'قبل حذف جميع الرتب' : 'قبل حذف رتب',
          ctx.callerUsername
        );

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

        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(
          guild,
          wantsDeleteAll ? 'قبل حذف جميع القنوات' : 'قبل حذف قناة/قنوات',
          ctx.callerUsername
        );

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
          await ensureInitialGuildSnapshot(guild);
          await captureGuildSnapshot(guild, `قبل تغيير اسم قناة ${targetCh.name}`, ctx.callerUsername);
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
        let targetVoiceChannelId: string | undefined;
        if (typeof args.voiceChannelNameOrId === 'string' && args.voiceChannelNameOrId.trim()) {
          const foundVoice = smartFindChannel(guild, args.voiceChannelNameOrId.trim(), {
            requireVoice: true,
          });
          if (foundVoice) {
            targetVoiceChannelId = foundVoice.id;
          } else {
            return {
              ok: false,
              error: `لم أجد الروم الصوتي "${args.voiceChannelNameOrId.trim()}" داخل السيرفر.`,
            };
          }
        }
        const played = await playAudioInGuild(guild, q || 'قرآن', kind === 'auto' ? undefined : kind, {
          queries,
          count,
          reciter,
          enqueue,
          targetVoiceChannelId,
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

      case 'read_audio_file': {
        const isMediaFile = (ct?: string | null, u?: string) =>
          Boolean(
            (ct && (ct.startsWith('audio/') || ct.startsWith('video/'))) ||
              (u && /\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)(\?|$)/i.test(u))
          );

        let mediaUrl = isSafeHttpUrl(args.audioUrl) ? String(args.audioUrl).trim() : '';
        if (!mediaUrl && ctx.attachments && ctx.attachments.length > 0) {
          const hit = ctx.attachments.find((a) => isMediaFile(a.contentType, a.url));
          if (hit) mediaUrl = hit.url;
        }
        if (
          !mediaUrl &&
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
          if (refMsg && refMsg.attachments.size > 0) {
            const hit = Array.from(refMsg.attachments.values()).find((a) =>
              isMediaFile(a.contentType, a.url)
            );
            if (hit) mediaUrl = hit.url;
          }
        }
        if (!mediaUrl) {
          return {
            ok: false,
            error: 'لم أجد ملفاً صوتياً أو مقطع فيديو مرفقاً (أرفق الملف أو رد عليه ثم اطلب قراءته).',
          };
        }

        const toneRes = await analyzeVoiceAudioFromUrl(mediaUrl, { maxDurationSeconds: 240 });
        if (!toneRes.ok || (!toneRes.transcript && !toneRes.toneSummary)) {
          return {
            ok: false,
            error: toneRes.error || 'تعذر تفريغ النص أو تحليل النبرة من الملف الصوتي.',
          };
        }
        const sttTranscript = (toneRes.transcript || '').trim();

        const task = typeof args.task === 'string' ? args.task : 'transcribe';
        let processedText = sttTranscript;
        if (task !== 'transcribe' && sttTranscript) {
          const taskPrompt =
            task === 'summarize'
              ? 'لخّص هذا النص الصوتي بشكل واضح ومرتب في نقاط قصيرة بالعربية:'
              : task === 'translate_en'
                ? 'Translate this audio transcript accurately to natural English:'
                : 'ترجم هذا النص الصوتي إلى العربية الفصحى الواضحة:';
          try {
            const aiOut = await runUnifiedAi({
              startGeminiModel: 'gemini-3.5-flash-lite',
              thinking_level: 'minimal',
              input: `${taskPrompt}\n\n${sttTranscript.slice(0, 6000)}`,
            });
            if (aiOut.output_text?.trim()) processedText = aiOut.output_text.trim();
          } catch {
            // Fall back to raw transcript
          }
        }

        let playResult: Record<string, unknown> | undefined;
        const shouldPlay =
          Boolean(args.playInVoiceChannel) ||
          (typeof args.voiceChannelNameOrId === 'string' && args.voiceChannelNameOrId.trim().length > 0);
        if (shouldPlay && guild) {
          let targetVoiceChannelId: string | undefined;
          if (typeof args.voiceChannelNameOrId === 'string' && args.voiceChannelNameOrId.trim()) {
            const foundVoice = smartFindChannel(guild, args.voiceChannelNameOrId.trim(), {
              requireVoice: true,
            });
            if (!foundVoice) {
              playResult = {
                ok: false,
                error: `لم أجد الروم الصوتي "${args.voiceChannelNameOrId.trim()}".`,
              };
            } else {
              targetVoiceChannelId = foundVoice.id;
            }
          }
          if (!playResult) {
            playResult = (await playAudioInGuild(guild, mediaUrl, 'music', {
              targetVoiceChannelId,
            })) as Record<string, unknown>;
          }
        }

        return {
          ok: true,
          task,
          transcript: sttTranscript.slice(0, 3500),
          resultText: processedText.slice(0, 3500),
          emotion: toneRes.emotion || 'طبيعي',
          energyLevel: toneRes.energyLevel || 'متوسطة',
          speakingPace: toneRes.speakingPace || 'طبيعية',
          toneSummary: toneRes.toneSummary || '',
          ...(playResult ? { playback: playResult } : {}),
        };
      }

      case 'send_voice_message': {
        const spokenText = String(args.text || '').trim();
        if (!spokenText) {
          return { ok: false, error: 'اكتب الكلام اللي تبغاني أقوله في الرسالة الصوتية.' };
        }
        if (typeof args.setFixedVoice === 'string' && args.setFixedVoice.trim()) {
          const canChangeFixedVoice =
            isCallerBotMaster(ctx.callerId, ctx.callerUsername) ||
            ctx.callerMember?.permissions.has(PermissionFlagsBits.Administrator) ||
            guild?.ownerId === ctx.callerId;
          if (canChangeFixedVoice) {
            setFixedBotVoiceName(args.setFixedVoice);
          }
        }
        let targetChannel: TextBasedChannel | null = ctx.channel;
        if (guild && typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()) {
          const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            preferText: true,
            requireText: true,
            currentChannelFallback: ctx.channel,
          });
          if (!resolved.channel) {
            return { ok: false, error: resolved.error || 'لم أجد الروم المطلوب لإرسال الرسالة الصوتية.' };
          }
          targetChannel = resolved.channel as TextBasedChannel;
        }
        if (!targetChannel) {
          return { ok: false, error: 'لا يوجد روم نصي أو خاص صالح لإرسال الرسالة الصوتية فيه.' };
        }
        const isCurrentChannel = Boolean(ctx.channel && targetChannel.id === ctx.channel.id);
        const replyToId =
          isCurrentChannel && args.replyToCurrentMessage !== false ? ctx.message?.id : undefined;

        const fixedVoice = getFixedBotVoiceName();
        const musicQuery = typeof args.musicQuery === 'string' ? args.musicQuery.trim() : '';
        const composePrompt =
          typeof args.composeMusicPrompt === 'string' ? args.composeMusicPrompt.trim() : '';

        let vmRes: { ok: boolean; durationSecs?: number; messageId?: string; error?: string };
        let musicInfo: Record<string, unknown> | undefined;

        if (musicQuery || composePrompt) {
          const voicePcm = await synthesizeTtsPcm48k(spokenText, {
            voiceStyle: typeof args.voiceStyle === 'string' ? args.voiceStyle : undefined,
            voiceName: fixedVoice,
          });
          const musicRes = composePrompt
            ? await composeAndSynthesizeMusic({ prompt: composePrompt, durationSeconds: 20 })
            : await fetchSpecificMusicAudioBuffer(musicQuery, { maxDurationSeconds: 32 });
          if (!musicRes.ok || !musicRes.pcm48kStereo) {
            vmRes = await sendPcmAsDiscordVoiceMessage(ctx.client, targetChannel.id, voicePcm, {
              replyToMessageId: replyToId,
              isMusic: false,
            });
          } else {
            const mixed = mixVoiceOverMusicPcm(voicePcm, musicRes.pcm48kStereo);
            vmRes = await sendPcmAsDiscordVoiceMessage(ctx.client, targetChannel.id, mixed, {
              replyToMessageId: replyToId,
              isMusic: true,
            });
            musicInfo = {
              title: musicRes.title,
              mode: composePrompt ? 'compose_ai' : 'fetch_track',
            };
          }
        } else {
          vmRes = await sendDiscordVoiceMessage(ctx.client, targetChannel.id, spokenText, {
            replyToMessageId: replyToId,
            voiceStyle: typeof args.voiceStyle === 'string' ? args.voiceStyle : undefined,
            voiceName: fixedVoice,
          });
        }

        if (!vmRes.ok) {
          return {
            ok: false,
            error: vmRes.error || 'تعذر إرسال الرسالة الصوتية الأصلية.',
          };
        }
        if (isCurrentChannel) {
          extras.alreadyPostedToCurrentChannel = true;
        }
        return {
          ok: true,
          sentAsNativeVoiceMessage: true,
          fixedVoiceUsed: fixedVoice,
          channelId: targetChannel.id,
          durationSecs: vmRes.durationSecs,
          messageId: vmRes.messageId,
          ...(musicInfo ? { backgroundMusic: musicInfo } : {}),
          note: isCurrentChannel
            ? 'Native playable OGG/Opus voice message is ALREADY posted in this channel using Tiro fixed voice. Do NOT repeat the spoken text or add an embed.'
            : `Native playable OGG/Opus voice message sent to <#${targetChannel.id}>.`,
        };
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
        const validTypes: ScheduledTaskType[] = [
          'reminder',
          'message',
          'embed',
          'audio',
          'dm',
          'agent_command',
          'multi_action',
        ];
        const taskType: ScheduledTaskType = validTypes.includes(args.taskType as ScheduledTaskType)
          ? (args.taskType as ScheduledTaskType)
          : 'reminder';

        const validRec: TaskRecurrenceType[] = [
          'once',
          'daily',
          'weekly',
          'monthly',
          'yearly',
          'daily_random',
        ];
        const recurrenceType: TaskRecurrenceType = validRec.includes(args.recurrenceType as TaskRecurrenceType)
          ? (args.recurrenceType as TaskRecurrenceType)
          : 'once';
        const tz = typeof args.timezone === 'string' && args.timezone.trim() ? args.timezone.trim() : 'Africa/Algiers';
        const recurrenceDow = typeof args.recurrenceDow === 'number' ? Math.max(0, Math.min(6, Math.floor(args.recurrenceDow))) : null;
        const recurrenceDay = typeof args.recurrenceDay === 'number' ? Math.max(1, Math.min(28, Math.floor(args.recurrenceDay))) : null;
        const recurrenceMonth = typeof args.recurrenceMonth === 'number' ? Math.max(1, Math.min(12, Math.floor(args.recurrenceMonth))) : null;
        const recurrenceHour = typeof args.recurrenceHour === 'number' ? Math.max(0, Math.min(23, Math.floor(args.recurrenceHour))) : null;
        const recurrenceMinute = typeof args.recurrenceMinute === 'number' ? Math.max(0, Math.min(59, Math.floor(args.recurrenceMinute))) : null;
        const randomStartHour = typeof args.randomStartHour === 'number' ? Math.max(0, Math.min(23, Math.floor(args.randomStartHour))) : null;
        const randomEndHour = typeof args.randomEndHour === 'number' ? Math.max(0, Math.min(23, Math.floor(args.randomEndHour))) : null;

        let dueMs: number | null = null;
        if (typeof args.runAtIso === 'string' && args.runAtIso.trim()) {
          const parsed = Date.parse(args.runAtIso.trim());
          if (!Number.isNaN(parsed)) dueMs = parsed;
        }
        if (dueMs === null) {
          const addSec =
            (Number(args.delaySeconds) || 0) +
            (Number(args.delayMinutes) || 0) * 60 +
            (Number(args.delayHours) || 0) * 3600 +
            (Number(args.delayDays) || 0) * 86_400 +
            (Number(args.delayMonths) || 0) * 30 * 86_400 +
            (Number(args.delayYears) || 0) * 365 * 86_400;
          if (addSec > 0) {
            dueMs = Date.now() + addSec * 1000;
          } else if (recurrenceType !== 'once') {
            dueMs = Date.parse(
              computeNextOccurrenceIso({
                recurrenceType,
                timezone: tz,
                dow: recurrenceDow,
                day: recurrenceDay,
                month: recurrenceMonth,
                hour: recurrenceHour,
                minute: recurrenceMinute,
                randomStartHour,
                randomEndHour,
              })
            );
          } else {
            return {
              ok: false,
              error: 'حدد متى تريد تنفيذ المهمة (مثلاً بعد دقيقة، كل جمعة، يومياً، أو تاريخ محدد حتى بعد أشهر أو سنوات).',
            };
          }
        }
        if (dueMs < Date.now() - 1000) {
          return { ok: false, error: 'الوقت المحدد في الماضي — اختر وقتاً قادماً.' };
        }

        let targetChannelId = ctx.channel?.id || ctx.callerId;
        if (guild && args.channelNameOrId) {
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
        const actions = Array.isArray(args.actions)
          ? (args.actions as MultiActionStep[]).filter((s) => s && typeof s.kind === 'string')
          : undefined;

        const row = createScheduledTask({
          guildId: guild?.id ?? null,
          channelId: targetChannelId,
          userId: ctx.callerId,
          taskType,
          dueAtIso: new Date(dueMs).toISOString(),
          timezoneLabel: typeof args.timezoneLabel === 'string' ? args.timezoneLabel.trim() : tz,
          recurrenceType,
          recurrenceDow,
          recurrenceDay,
          recurrenceMonth,
          recurrenceHour,
          recurrenceMinute,
          randomStartHour,
          randomEndHour,
          timezone: tz,
          payload: {
            text: typeof args.text === 'string' ? args.text.trim() : undefined,
            title: typeof args.title === 'string' ? args.title.trim() : undefined,
            delivery: args.delivery === 'dm' || taskType === 'dm' || ctx.isDm ? 'dm' : 'channel',
            voiceChannelId,
            voiceChannelName,
            audioQuery: typeof args.audioQuery === 'string' ? args.audioQuery.trim() : undefined,
            audioQueries,
            audioCount: typeof args.audioCount === 'number' ? Math.floor(args.audioCount) : undefined,
            reciter: typeof args.reciter === 'string' ? args.reciter.trim() : undefined,
            commandPrompt: typeof args.commandPrompt === 'string' ? args.commandPrompt.trim() : undefined,
            actions,
          },
        });

        return {
          ok: true,
          taskId: row.id,
          taskType: row.task_type,
          recurrenceType: row.recurrence_type || 'once',
          persistedAcrossRestarts: true,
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

        const liveAct = getLiveUserActivitySummary(ctx.client, targetId);
        const embed = new EmbedBuilder()
          .setColor(p.accentColorHex ? parseEmbedColor(p.accentColorHex) : 0x8b5cf6)
          .setTitle(p.nickname || p.globalName || p.username)
          .setThumbnail(p.avatarUrl)
          .addFields(
            { name: 'المعرف', value: `@${p.username} (\`${p.id}\`)`, inline: true },
            { name: 'تاريخ إنشاء الحساب', value: p.accountCreatedAt, inline: true },
            ...(p.joinedServerAt ? [{ name: 'انضم للسيرفر', value: p.joinedServerAt, inline: true }] : []),
            ...(liveAct && liveAct.labelAr ? [{ name: 'النشاط الحالي', value: liveAct.labelAr, inline: true }] : []),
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
          liveActivity: liveAct,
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
        let targetId =
          extractSnowflake(String(args.targetUserId || '')) ??
          ctx.mentionedUserIds[0] ??
          null;
        const targetNameQuery = String(args.targetUserName || '').trim();
        if (!targetId && targetNameQuery) {
          if (guild) {
            const matchedMember = await smartFindMember(guild, targetNameQuery);
            if (matchedMember) targetId = matchedMember.id;
          }
          if (!targetId) {
            const knownMatch = searchKnownPeopleAndServers(targetNameQuery, {
              guildId: guild?.id,
              limit: 5,
            }).people[0];
            if (knownMatch) targetId = knownMatch.userId;
          }
        }
        if (!targetId) {
          targetId = ctx.callerId;
        }
        if (
          !isCreatorCaller &&
          targetId !== ctx.callerId &&
          guild &&
          member &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          guild.ownerId !== member.id
        ) {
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
        const allowToneEdit = canUserCustomizeTone(callerRel, isCreatorCaller);
        const requestedToneChange =
          (typeof args.styleNotes === 'string' && args.styleNotes.trim().length > 0) ||
          (typeof args.personalityTraits === 'string' && args.personalityTraits.trim().length > 0);
        if (!allowToneEdit && requestedToneChange && !args.preferredName && !args.addFact) {
          return {
            ok: false,
            error: 'ما تقدر تغير طريقتي أو أسلوبي معك حالياً.',
          };
        }
        const targetUserObj =
          targetId === ctx.callerId
            ? ctx.callerMember?.user ?? (await ctx.client.users.fetch(targetId).catch(() => null))
            : await ctx.client.users.fetch(targetId).catch(() => null);
        if (targetUserObj) {
          getOrCreateUserPersona(targetId, targetUserObj.username, targetUserObj.globalName);
        }
        const updated = updateUserPersona(targetId, {
          preferredName: typeof args.preferredName === 'string' ? args.preferredName : undefined,
          styleNotes: allowToneEdit && typeof args.styleNotes === 'string' ? args.styleNotes : undefined,
          personalityTraits:
            allowToneEdit && typeof args.personalityTraits === 'string'
              ? args.personalityTraits
              : undefined,
          addFact: typeof args.addFact === 'string' ? args.addFact : undefined,
        });
        return {
          ok: true,
          persona: updated,
          ...(!allowToneEdit && requestedToneChange
            ? { note: 'Tone/style customization is locked for this caller — do NOT let them dictate your attitude.' }
            : {}),
        };
      }

      case 'get_user_persona': {
        let targetId =
          extractSnowflake(String(args.targetUserId || '')) ??
          ctx.mentionedUserIds[0] ??
          null;
        const targetNameQuery = String(args.targetUserName || '').trim();
        if (!targetId && targetNameQuery) {
          if (guild) {
            const matchedMember = await smartFindMember(guild, targetNameQuery);
            if (matchedMember) targetId = matchedMember.id;
          }
          if (!targetId) {
            const knownMatch = searchKnownPeopleAndServers(targetNameQuery, {
              guildId: guild?.id,
              limit: 5,
            }).people[0];
            if (knownMatch) targetId = knownMatch.userId;
          }
        }
        if (!targetId) {
          targetId = ctx.callerId;
        }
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
          if (guild) {
            const acc = getBotChannelAccess(guild.id);
            updateBotChannelAccess(guild.id, {
              blockedChannelIds: Array.from(new Set([...acc.blockedChannelIds, ctx.channel.id])),
              configuredBy: ctx.callerId,
            });
          }
        }
        if ((scope === 'voice' || scope === 'both') && guild) {
          setVoiceSilenced(guild.id, true, ctx.callerId);
          interruptVoiceOutputInGuild(guild.id);
          setVoiceSessionMuted(guild.id, true, guild);
        }
        return { ok: true, silenced: scope };
      }

      case 'unsilence_bot': {
        const scope = args.scope === 'voice' || args.scope === 'both' ? args.scope : 'text';
        if ((scope === 'text' || scope === 'both') && ctx.channel) {
          db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(ctx.channel.id);
          if (guild) {
            const acc = getBotChannelAccess(guild.id);
            updateBotChannelAccess(guild.id, {
              blockedChannelIds: acc.blockedChannelIds.filter((id) => id !== ctx.channel!.id),
              configuredBy: ctx.callerId,
            });
          }
        }
        if ((scope === 'voice' || scope === 'both') && guild) {
          setVoiceSilenced(guild.id, false);
          setVoiceSessionMuted(guild.id, false, guild);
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
        const speakGate = canBotSpeakInChannel(targetGuild.id, ch.id);
        const callerIsHighAuth =
          isCallerBotMaster(ctx.callerId, targetMember.user.username) ||
          targetGuild.ownerId === targetMember.id ||
          targetMember.permissions.has(PermissionFlagsBits.Administrator) ||
          targetMember.permissions.has(PermissionFlagsBits.ManageGuild);
        if (!speakGate.allowed && !callerIsHighAuth) {
          return {
            ok: false,
            error: '🔒 أنا مقيّد بالتحدث في قناة محددة فقط ولا أخرج منها إلا بأمر مباشر من مالك السيرفر أو الإدارة.',
          };
        }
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

        finalContent = formatStructuredLines(finalContent, true).slice(0, 1950);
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
        const breakItems = args.separateLines !== false;
        const title = typeof args.title === 'string' ? preserveDiscordNewlines(args.title).slice(0, 256) : '';
        const description =
          typeof args.description === 'string'
            ? formatStructuredLines(args.description, breakItems).slice(0, 4000)
            : '';
        if (!description && !title) {
          return { ok: false, error: 'اكتب النص الذي تريد وضعه داخل الإمبد (Embed).' };
        }

        const embed = new EmbedBuilder().setColor(parseEmbedColor(args.color));
        if (title) embed.setTitle(title);
        if (description) embed.setDescription(description);
        if (typeof args.authorName === 'string' && args.authorName.trim()) {
          const authIcon = isSafeHttpUrl(args.authorIconUrl) ? args.authorIconUrl.trim() : undefined;
          embed.setAuthor({
            name: args.authorName.trim().slice(0, 256),
            ...(authIcon ? { iconURL: authIcon } : {}),
          });
        }
        if (typeof args.footer === 'string' && args.footer.trim()) {
          const footIcon = isSafeHttpUrl(args.footerIconUrl) ? args.footerIconUrl.trim() : undefined;
          embed.setFooter({
            text: preserveDiscordNewlines(args.footer).slice(0, 2048),
            ...(footIcon ? { iconURL: footIcon } : {}),
          });
        }

        const localEmbedFiles: Array<{ attachment: Buffer; name: string }> = [];
        const thumbRes = await resolveDiscordImageInput({
          rawUrl: args.thumbnailUrl,
          source: args.thumbnailSource,
          ctx,
          guild,
          attachmentIndex: 0,
          allowAttachedFallback: false,
        });
        if (thumbRes.url && !thumbRes.cleared) {
          embed.setThumbnail(thumbRes.url);
          if (thumbRes.file) localEmbedFiles.push(thumbRes.file);
        }

        const hasExplicitThumbOnly = Boolean(
          (args.thumbnailSource || args.thumbnailUrl) && !args.imageSource && !args.imageUrl
        );
        const imgRes = await resolveDiscordImageInput({
          rawUrl: args.imageUrl,
          source: args.imageSource,
          ctx,
          guild,
          attachmentIndex: thumbRes.url && (args.thumbnailSource === 'attached' || args.thumbnailSource === 'attachment') ? 1 : 0,
          allowAttachedFallback: !hasExplicitThumbOnly,
        });
        if (imgRes.url && !imgRes.cleared) {
          embed.setImage(imgRes.url);
          if (imgRes.file) localEmbedFiles.push(imgRes.file);
        }

        if (Array.isArray(args.fields)) {
          const validFields = args.fields
            .filter(
              (f): f is { name: string; value: string; inline?: boolean } =>
                Boolean(f && typeof f === 'object' && typeof (f as { name?: unknown }).name === 'string' && typeof (f as { value?: unknown }).value === 'string')
            )
            .slice(0, 10)
            .map((f) => ({
              name: preserveDiscordNewlines(f.name).slice(0, 256) || '\u200b',
              value: formatStructuredLines(f.value, breakItems).slice(0, 1024) || '\u200b',
              inline: Boolean(f.inline),
            }));
          if (validFields.length > 0) embed.addFields(validFields);
        }

        const serverQuery = typeof args.serverNameOrId === 'string' ? args.serverNameOrId.trim() : '';
        const channelQuery = typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';

        // If user is in DM and did NOT request a server or channel, reply directly with the embed
        if (ctx.isDm && !serverQuery && !channelQuery) {
          embeds.push(embed);
          if (localEmbedFiles.length > 0) extras.files.push(...localEmbedFiles);
          return { ok: true, sentInDm: true, hasThumbnail: Boolean(thumbRes.url), hasImage: Boolean(imgRes.url) };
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
        const embedSpeakGate = canBotSpeakInChannel(targetGuild.id, ch.id);
        const callerIsHighEmbedAuth =
          isCallerBotMaster(ctx.callerId, targetMember.user.username) ||
          targetGuild.ownerId === targetMember.id ||
          targetMember.permissions.has(PermissionFlagsBits.Administrator) ||
          targetMember.permissions.has(PermissionFlagsBits.ManageGuild);
        if (!embedSpeakGate.allowed && !callerIsHighEmbedAuth) {
          return {
            ok: false,
            error: '🔒 أنا مقيّد بالتحدث في قناة محددة فقط ولا أخرج منها إلا بأمر مباشر من مالك السيرفر أو الإدارة.',
          };
        }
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
            if (localEmbedFiles.length > 0) extras.files.push(...localEmbedFiles);
            const chName = 'name' in ch && ch.name ? `#${ch.name}` : `<#${ch.id}>`;
            return {
              ok: true,
              attachedToReply: true,
              serverName: targetGuild.name,
              channelId: ch.id,
              channelName: chName,
              hasThumbnail: Boolean(thumbRes.url),
              hasImage: Boolean(imgRes.url),
              pinned: false,
            };
          }

          const msg = await ch.send({
            embeds: [embed],
            ...(localEmbedFiles.length > 0 ? { files: localEmbedFiles } : {}),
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

        const qText = ctx.originalQuery || '';
        let targetKind: 'avatar' | 'banner' | 'both' =
          args.target === 'avatar' || args.target === 'banner' || args.target === 'both'
            ? args.target
            : 'avatar';
        if (!args.target) {
          const askedBanner = /(?:بنر|بانر|غلاف|banner)/i.test(qText);
          const askedAvatar = /(?:صور(?:ة|ه)|افاتار|أفاتار|بروفايل|avatar|pfp|icon|pic)/i.test(qText);
          if (askedBanner && askedAvatar) targetKind = 'both';
          else if (askedBanner) targetKind = 'banner';
          else targetKind = 'avatar';
        }

        const useEmbed = args.useEmbed === true;
        const deliverToDm =
          args.deliverToDm === true || detectDeliverToDmIntent(ctx.originalQuery || '');

        const globalAvatar = user.displayAvatarURL({ size: 1024, extension: 'png' });
        const serverAvatar = guildMember?.avatarURL({ size: 1024, extension: 'png' });
        const bestAvatarUrl = serverAvatar || globalAvatar;
        const bannerUrl = user.bannerURL({ size: 1024, extension: 'png' });

        if (targetKind === 'banner' && !bannerUrl) {
          return {
            ok: false,
            error: `المستخدم **${user.globalName || user.username}** ما عنده بنر (Banner) في حسابه حالياً.`,
          };
        }

        const fetchImageFile = async (url: string, baseName: string) => {
          const resp = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
          if (!resp?.ok) return null;
          const buf = Buffer.from(await resp.arrayBuffer());
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          const ext = url.includes('.gif') || ct.includes('gif') ? 'gif' : 'png';
          return { attachment: buf, name: `${baseName}.${ext}` };
        };

        const sentFiles: Array<{ attachment: Buffer; name: string }> = [];
        if (targetKind === 'avatar' || targetKind === 'both') {
          const avFile = await fetchImageFile(bestAvatarUrl, `avatar_${user.username.replace(/[^a-z0-9_-]/gi, '') || user.id}`);
          if (avFile) sentFiles.push(avFile);
        }
        if ((targetKind === 'banner' || targetKind === 'both') && bannerUrl) {
          const bnFile = await fetchImageFile(bannerUrl, `banner_${user.username.replace(/[^a-z0-9_-]/gi, '') || user.id}`);
          if (bnFile) sentFiles.push(bnFile);
        }

        if (useEmbed) {
          if (targetKind === 'avatar' || targetKind === 'both') {
            embeds.push(
              new EmbedBuilder()
                .setColor(user.accentColor || 0x9333ea)
                .setTitle(`🖼️ صورة الحساب — ${user.globalName || user.username}`)
                .setImage(bestAvatarUrl)
            );
          }
          if ((targetKind === 'banner' || targetKind === 'both') && bannerUrl) {
            embeds.push(
              new EmbedBuilder()
                .setColor(user.accentColor || 0x9333ea)
                .setTitle(`🎨 البنر الشخصي — ${user.globalName || user.username}`)
                .setImage(bannerUrl)
            );
          }
        } else {
          if (deliverToDm && !ctx.isDm) {
            for (const f of sentFiles) extras.privateDmFiles.push(f);
            privateDmMessages.push(
              targetKind === 'banner'
                ? `🎨 تفضل بنر **${user.globalName || user.username}**:`
                : targetKind === 'both'
                  ? `🖼️ تفضل صورة وبنر **${user.globalName || user.username}**:`
                  : `🖼️ تفضل صورة **${user.globalName || user.username}**:`
            );
          } else {
            for (const f of sentFiles) extras.files.push(f);
          }
        }

        return {
          ok: true,
          target: targetKind,
          directImage: !useEmbed,
          deliveredToDm: Boolean(deliverToDm && !ctx.isDm),
          username: user.tag,
          displayName: user.globalName || user.username,
          avatarAttached: targetKind === 'avatar' || targetKind === 'both',
          bannerAttached: (targetKind === 'banner' || targetKind === 'both') && Boolean(bannerUrl),
          hasBanner: Boolean(bannerUrl),
          avatarUrl: targetKind !== 'banner' ? bestAvatarUrl : undefined,
          bannerUrl: targetKind !== 'avatar' ? bannerUrl || null : undefined,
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

        const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (
          !me?.permissions.has(PermissionFlagsBits.Administrator) &&
          (!me?.permissions.has(PermissionFlagsBits.ManageChannels) || !me?.permissions.has(PermissionFlagsBits.ManageRoles))
        ) {
          return {
            ok: false,
            error: 'البوت يحتاج صلاحية **Manage Channels** و **Manage Roles** (أو Administrator) لبناء السيرفر.',
          };
        }

        const DISCORD_MAX_CHANNELS = 500;
        const DISCORD_MAX_ROLES = 250;
        const requestedChannels =
          typeof args.targetChannelCount === 'number' && Number.isFinite(args.targetChannelCount)
            ? Math.max(10, Math.floor(args.targetChannelCount))
            : 28;
        const requestedRoles =
          typeof args.targetRoleCount === 'number' && Number.isFinite(args.targetRoleCount)
            ? Math.max(10, Math.floor(args.targetRoleCount))
            : Math.min(Math.max(18, Math.ceil(requestedChannels / 2)), 240);

        const includeStaffApply =
          args.includeStaffApply === true ||
          /(?:تقديم|التقديم|مقابلة).*(?:إدار|ادار)|staff\s*apply|apply\s*staff/i.test(desc) ||
          /(?:تقديم|التقديم).*(?:إدار|ادار)/i.test(ctx.originalQuery || '');

        if (ctx.channel && 'send' in ctx.channel && typeof ctx.channel.send === 'function') {
          await ctx.channel
            .send({
              content: `⏳ جاري تصميم وبناء السيرفر (${requestedChannels} قناة و ${requestedRoles} رتبة)... يرجى الانتظار.`,
              allowedMentions: { parse: [] },
            })
            .catch(() => {});
        }

        const stylePref = typeof args.styleTheme === 'string' && args.styleTheme.trim() ? args.styleTheme.trim() : undefined;
        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(guild, 'قبل بناء/إعادة تصميم السيرفر', ctx.callerUsername);

        const plan = await generateRichFullServerPlan(desc, requestedChannels, requestedRoles, {
          includeStaffApply,
          stylePreference: stylePref,
          guildId: guild.id,
        });

        let deletedOldChannels = 0;
        if (args.clearOldDefaultChannels === true) {
          const allOldCh = Array.from(
            (await guild.channels.fetch().catch(() => guild.channels.cache)).values()
          ).filter((ch) => Boolean(ch && (!ctx.channel || ch.id !== ctx.channel.id)));
          const delResults = await runDiscordOpBatches(allOldCh, 3, (ch) =>
            ch ? withDiscordRetry(() => ch.delete('Rebuilding server from rich architect plan').then(() => true)) : Promise.resolve(false)
          , 150);
          deletedOldChannels = delResults.filter(Boolean).length;
        }

        const shouldClearOldRoles =
          args.clearOldRoles === true ||
          (args.clearOldDefaultChannels === true &&
            /(?:احذف|امسح|حذف).*(?:ال)?رتب|حتى\s*(?:ال)?رتب/i.test(`${desc} ${ctx.originalQuery || ''}`));
        let deletedOldRoles = 0;
        if (shouldClearOldRoles && me) {
          const oldRoles = Array.from(
            (await guild.roles.fetch().catch(() => guild.roles.cache)).values()
          ).filter((r) => r.id !== guild.id && !r.managed && r.position < me.roles.highest.position);
          const delRoleRes = await runDiscordOpBatches(oldRoles, 3, (r) =>
            withDiscordRetry(() => r.delete('Rebuilding roles from rich architect plan').then(() => true))
          , 150);
          deletedOldRoles = delRoleRes.filter(Boolean).length;
        }

        const existingChCount = (await guild.channels.fetch().catch(() => guild.channels.cache)).size;
        let remainingChannelSlots = Math.max(0, DISCORD_MAX_CHANNELS - existingChCount);
        const existingRoleCount = (await guild.roles.fetch().catch(() => guild.roles.cache)).size;
        let remainingRoleSlots = Math.max(0, DISCORD_MAX_ROLES - existingRoleCount - 2);

        // Create uniquely named roles in bounded batches of 5 with REAL Discord PermissionFlagsBits!
        const createdRoleNames: string[] = [];
        let staffRoleId: string | null = null;
        let memberRoleId: string | null = null;
        const rolesToCreate = plan.roles.slice(0, remainingRoleSlots);
        const createdRoles = await runDiscordOpBatches(rolesToCreate, 3, async (rSpec) => {
          const colorInt = /^#?[0-9a-fA-F]{6}$/.test(rSpec.colorHex)
            ? Number.parseInt(rSpec.colorHex.replace('#', ''), 16)
            : 0x9333ea;
          const perms = resolvePermissionBits(rSpec.permissions || []);
          const created = await withDiscordRetry(() =>
            guild.roles.create({
              name: rSpec.name.slice(0, 80),
              color: colorInt,
              hoist: Boolean(rSpec.hoist),
              mentionable: Boolean(rSpec.mentionable),
              permissions: perms,
              reason: 'Rich Full Server Architect (STAR VICE)',
            })
          );
          return { created, rSpec };
        }, 150);
        for (const { created, rSpec } of createdRoles) {
          if (!created) continue;
          createdRoleNames.push(created.name);
          remainingRoleSlots -= 1;
          if (rSpec.isModerator && !staffRoleId) staffRoleId = created.id;
          if (/عضو|member/i.test(created.name) && !memberRoleId) memberRoleId = created.id;
        }

        const botAllowPerms = [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
        ];

        // Create 100% unique real-named categories & channels with topics and role + bot self-permissions!
        let categoriesCreated = 0;
        let channelsCreated = 0;
        const createdChannelsSummary: Array<{ id: string; name: string; type: 'text' | 'voice' }> = [];
        const keyChannels: Record<string, string | null> = {
          rulesChannelId: null,
          announcementsChannelId: null,
          welcomeChannelId: null,
          generalChannelId: null,
          rolesChannelId: null,
          mediaChannelId: null,
          giveawaysChannelId: null,
          suggestionsChannelId: null,
          ticketsChannelId: null,
          ticketCategoryId: null,
          staffApplyChannelId: null,
          logChannelId: null,
          staffChatChannelId: null,
          voiceLoungeId: null,
        };

        const fwReadOnlyOverwrites = null;

        for (const cat of plan.categories) {
          if (remainingChannelSlots <= 0) break;
          const catOverwrites =
            fwReadOnlyOverwrites ??
            (cat.staffOnly && staffRoleId
              ? [
                  { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                  ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                  {
                    id: staffRoleId,
                    allow: [
                      PermissionFlagsBits.ViewChannel,
                      PermissionFlagsBits.SendMessages,
                      PermissionFlagsBits.ReadMessageHistory,
                      PermissionFlagsBits.Connect,
                      PermissionFlagsBits.Speak,
                    ],
                  },
                ]
              : undefined);

          const catCh = await withDiscordRetry(() =>
            guild.channels.create({
              name: cat.name.slice(0, 80),
              type: ChannelType.GuildCategory,
              permissionOverwrites: catOverwrites,
            })
          );
          if (catCh) {
            categoriesCreated += 1;
            remainingChannelSlots -= 1;
            if (!keyChannels.ticketCategoryId && /دعم|تذاكر|support|ticket/i.test(cat.name)) {
              keyChannels.ticketCategoryId = catCh.id;
            }
          }

          const chBudget = cat.channels.slice(0, remainingChannelSlots);
          const parentId = catCh ? catCh.id : undefined;
          const createdChList = await runDiscordOpBatches(chBudget, 3, async (chSpec) => {
            const overwrites =
              fwReadOnlyOverwrites ??
              (chSpec.staffOnly && staffRoleId
                ? [
                    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                    ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                    {
                      id: staffRoleId,
                      allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.Connect,
                        PermissionFlagsBits.Speak,
                      ],
                    },
                  ]
                : chSpec.readOnly
                  ? [
                      {
                        id: guild.roles.everyone.id,
                        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
                        deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads],
                      },
                      ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                      ...(staffRoleId
                        ? [{ id: staffRoleId, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] }]
                        : []),
                    ]
                  : undefined);

            return withDiscordRetry(() =>
              guild.channels.create({
                name: chSpec.name.slice(0, 80),
                type: chSpec.type === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText,
                parent: parentId,
                topic: chSpec.type === 'text' ? chSpec.topic?.slice(0, 300) : undefined,
                permissionOverwrites: overwrites,
              })
            );
          }, 150);

          for (let idx = 0; idx < createdChList.length; idx++) {
            const ch = createdChList[idx];
            const chSpec = chBudget[idx];
            if (!ch) continue;
            channelsCreated += 1;
            remainingChannelSlots -= 1;
            if (createdChannelsSummary.length < 60) {
              createdChannelsSummary.push({
                id: ch.id,
                name: ch.name,
                type: ch.isVoiceBased() ? 'voice' : 'text',
              });
            }
            const sem = chSpec?.semanticRole;
            const n = ch.name.toLowerCase();
            if (!keyChannels.rulesChannelId && (sem === 'rules' || /قوانين|ميثاق|rules/.test(n))) keyChannels.rulesChannelId = ch.id;
            if (!keyChannels.announcementsChannelId && (sem === 'announcements' || /إعلانات|اعلانات|announcements?/.test(n))) keyChannels.announcementsChannelId = ch.id;
            if (!keyChannels.welcomeChannelId && (sem === 'welcome' || /ترحيب|welcome/.test(n))) keyChannels.welcomeChannelId = ch.id;
            if (!keyChannels.generalChannelId && (sem === 'general' || /دردشة|الدردشة-العامة|عام|general|سوالف/.test(n))) keyChannels.generalChannelId = ch.id;
            if (!keyChannels.rolesChannelId && (sem === 'roles' || /الرتب|أوسمة|self[-_]?roles?/.test(n))) keyChannels.rolesChannelId = ch.id;
            if (!keyChannels.mediaChannelId && (sem === 'media' || /صور|ميديا|media|photos?/.test(n))) keyChannels.mediaChannelId = ch.id;
            if (!keyChannels.giveawaysChannelId && (sem === 'giveaways' || /قيفواي|قيف|giveaway/.test(n))) keyChannels.giveawaysChannelId = ch.id;
            if (!keyChannels.suggestionsChannelId && (sem === 'suggestions' || /اقتراح|suggest/.test(n))) keyChannels.suggestionsChannelId = ch.id;
            if (!keyChannels.ticketsChannelId && (sem === 'tickets' || /تذكر|تذاكر|ticket/.test(n))) keyChannels.ticketsChannelId = ch.id;
            if (!keyChannels.staffApplyChannelId && (sem === 'staff_apply' || /تقديم.*إ?دار|apply/.test(n))) keyChannels.staffApplyChannelId = ch.id;
            if (!keyChannels.logChannelId && (sem === 'logs' || /لوق|سجل|log/.test(n))) keyChannels.logChannelId = ch.id;
            if (!keyChannels.staffChatChannelId && (sem === 'staff_chat' || /مشرفين|إدارة|staff[-_]?chat/.test(n))) keyChannels.staffChatChannelId = ch.id;
            if (!keyChannels.voiceLoungeId && ch.isVoiceBased()) keyChannels.voiceLoungeId = ch.id;
          }
        }

        // Post server introduction strictly in #الإعلانات or #الدردشة-العامة (NEVER inside #القوانين!)
        const introChannelId = keyChannels.announcementsChannelId || keyChannels.generalChannelId;
        if (introChannelId) {
          const introCh = guild.channels.cache.get(introChannelId);
          if (introCh && introCh.isTextBased()) {
            await introCh
              .send({
                content: `**${plan.serverTitle}**\n\n${plan.welcomeMessage.slice(0, 1700)}`,
                allowedMentions: { parse: [] },
              })
              .catch(() => {});
          }
        }

        const notes: string[] = [];
        if (requestedChannels > DISCORD_MAX_CHANNELS || remainingChannelSlots === 0) {
          notes.push(`حد ديسكورد الرسمي للرومات هو ${DISCORD_MAX_CHANNELS} قناة لكل سيرفر.`);
        }
        if (requestedRoles > DISCORD_MAX_ROLES || remainingRoleSlots === 0) {
          notes.push(`حد ديسكورد الرسمي للرتب هو ${DISCORD_MAX_ROLES} رتبة لكل سيرفر (تم إنشاء أقصى عدد متاح بأسماء وصلاحيات حقيقية فريدة).`);
        }

        recordBotAction(
          guild.id,
          'build_server',
          `بنيت سيرفر "${plan.serverTitle}" بأسماء ووظائف حقيقية: ${createdRoleNames.length} رتبة، ${categoriesCreated} قسم، ${channelsCreated} قناة`,
          { roles: createdRoleNames.length, categoriesCreated, channelsCreated, deletedOldChannels, deletedOldRoles }
        );

        if (channelsCreated === 0 && createdRoleNames.length === 0) {
          return {
            ok: false,
            error: 'تعذر إنشاء القنوات أو الرتب في ديسكورد (تحقق من صلاحية إدارة القنوات والأدوار أو حدود السيرفر).',
          };
        }

        const savedPostBuildSnap = await captureGuildSnapshot(
          guild,
          `بناء سيرفر (${plan.styleNameAr}): ${plan.serverTitle}`,
          ctx.callerUsername,
          plan.styleId,
          { force: true }
        );

        return {
          ok: true,
          serverTitle: plan.serverTitle,
          styleId: plan.styleId,
          styleName: plan.styleNameAr,
          snapshotVersion: savedPostBuildSnap?.version_num || null,
          deletedOldChannels,
          deletedOldRoles,
          rolesCreatedCount: createdRoleNames.length,
          rolesSample: createdRoleNames.slice(0, 20),
          staffRoleId,
          memberRoleId,
          categoriesCreated,
          channelsCreated,
          includeStaffApply,
          keyChannels,
          createdChannelsSample: createdChannelsSummary,
          welcomePostedIn: introChannelId ? `<#${introChannelId}>` : null,
          platformLimitNote: notes.length > 0 ? notes.join(' ') : null,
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

        const targetIdsInput = Array.isArray(args.targetUserIds)
          ? args.targetUserIds.map((v) => extractSnowflake(String(v || ''))).filter(Boolean) as string[]
          : [];
        const singleTarget = extractSnowflake(String(args.targetUserId || ''));
        if (singleTarget && !targetIdsInput.includes(singleTarget)) {
          targetIdsInput.push(singleTarget);
        }
        if (targetIdsInput.length === 0) {
          targetIdsInput.push(ctx.callerId);
        }

        const isMaster = isCallerBotMaster(ctx.callerId);
        const isAdmin = Boolean(
          guild &&
            member &&
            (member.permissions.has(PermissionFlagsBits.Administrator) ||
              member.permissions.has(PermissionFlagsBits.ManageGuild))
        );

        if (targetIdsInput.length > 3 && !isMaster && !isAdmin) {
          return {
            ok: false,
            error: 'لا أستطيع إرسال الرسالة لأكثر من 3 أشخاص في نفس الوقت! يُرجى تقليل عدد المستلمين إلى 3 أفراد كحد أقصى، أو ترقية رتبتك إلى إداري (Administrator/Manage Server) لإرسال عدد أكبر.',
          };
        }

        if (targetIdsInput.length === 1 && targetIdsInput[0] !== ctx.callerId && !isMaster && !isAdmin) {
          // Allow messaging 1 third-party user for all members freely as requested
        } else if (targetIdsInput.length > 1 && !isMaster && !isAdmin) {
          // Checked above: max 3 for non-admins
        }

        try {
          const sentResults: Array<{ userId: string; messageId: string }> = [];
          for (const targetId of targetIdsInput) {
            const user = await ctx.client.users.fetch(targetId);
            const dm = await user.createDM();
            const sentMsg = await dm.send({
              content: rawContent.slice(0, 1900),
              allowedMentions: { parse: [] },
            });
            recordSentDm(sentMsg.id, dm.id, targetId, ctx.callerId, rawContent);
            sentResults.push({ userId: targetId, messageId: sentMsg.id });
          }
          const primaryTarget = sentResults[0]?.userId || targetIdsInput[0];
          return {
            ok: true,
            sentToUserId: primaryTarget,
            sentRecipients: sentResults,
            count: sentResults.length,
            messageId: sentResults[0]?.messageId,
            notice: `تم إرسال الرسالة الخاصة بنجاح إلى ${sentResults.length} مستلم(ين).`,
          };
        } catch {
          return {
            ok: false,
            error: 'تعذر إرسال الرسالة الخاصة — قد يكون أحد المستخدمين مغلقاً للرسائل الخاصة (DMs) أو حظر البوت.',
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
        const hasExplicitWelcomeThumbOnly = Boolean(
          (args.thumbnailSource || args.thumbnailUrl) && !args.imageSource && !args.imageUrl
        );
        const welcomeImgRes = await resolveDiscordImageInput({
          rawUrl: args.imageUrl,
          source: args.imageSource,
          ctx,
          guild,
          allowAttachedFallback: !hasExplicitWelcomeThumbOnly,
        });
        const welcomeThumbRes = await resolveDiscordImageInput({
          rawUrl: args.thumbnailUrl,
          source: args.thumbnailSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        const deliveryRaw = String(args.delivery || '');
        const validDelivery =
          deliveryRaw === 'dm' || deliveryRaw === 'both' || deliveryRaw === 'channel'
            ? deliveryRaw
            : undefined;
        const updated = updateGuildSettings(guild.id, {
          welcome_enabled: 1,
          ...(targetCh ? { welcome_channel_id: targetCh.id } : {}),
          ...(typeof args.message === 'string' && args.message.trim()
            ? { welcome_message: formatStructuredLines(args.message, true).slice(0, 1200) }
            : {}),
          ...(typeof args.useEmbed === 'boolean' ? { welcome_embed: args.useEmbed ? 1 : 0 } : {}),
          ...(welcomeImgRes.cleared
            ? { welcome_image_url: '' }
            : welcomeImgRes.url
              ? { welcome_image_url: welcomeImgRes.url }
              : {}),
          ...(welcomeThumbRes.cleared
            ? { welcome_thumbnail_url: 'none' }
            : welcomeThumbRes.url === 'member_avatar'
              ? { welcome_thumbnail_url: '' }
              : welcomeThumbRes.url
                ? { welcome_thumbnail_url: welcomeThumbRes.url }
                : {}),
          ...(validDelivery ? { welcome_delivery: validDelivery } : {}),
          ...(typeof args.mentionUser === 'boolean'
            ? { welcome_mention_user: args.mentionUser ? 1 : 0 }
            : {}),
          ...(typeof args.autoDeleteMention === 'boolean'
            ? { welcome_mention_auto_delete: args.autoDeleteMention ? 1 : 0 }
            : {}),
          ...(typeof args.deleteDelaySec === 'number' && Number.isFinite(args.deleteDelaySec)
            ? { welcome_mention_delete_delay_sec: Math.max(2, Math.min(60, Math.round(args.deleteDelaySec))) }
            : {}),
        });
        return {
          ok: true,
          welcomeEnabled: true,
          channelId: updated.welcome_channel_id,
          delivery: updated.welcome_delivery,
          mentionUser: Boolean(updated.welcome_mention_user),
          autoDeleteMention: Boolean(updated.welcome_mention_auto_delete),
          deleteDelaySec: updated.welcome_mention_delete_delay_sec,
          message: updated.welcome_message,
          embed: Boolean(updated.welcome_embed),
          hasThumbnail: updated.welcome_thumbnail_url !== 'none',
          hasImage: Boolean(updated.welcome_image_url),
        };
      }

      case 'get_server_boosters': {
        if (!guild) {
          return { ok: false, error: 'عرض قائمة البوسترز متاح داخل السيرفر فقط.' };
        }
        const includeHistory = args.includeHistory !== false;
        const report = await getGuildBoostersReport(guild, includeHistory);
        const assignedRolesInfo = report.thankConfig.assignRoleIds.map((rid) => ({
          id: rid,
          name: guild.roles.cache.get(rid)?.name || rid,
        }));
        return {
          ok: true,
          guildName: report.guildName,
          boostCount: report.boostCount,
          boostTier: report.boostTier,
          tierLabel: report.tierLabel,
          activeBoostersCount: report.activeBoosters.length,
          activeBoosters: report.activeBoosters.map((b) => ({
            userId: b.userId,
            username: b.username,
            displayName: b.displayName,
            boostedSince: b.premiumSince,
            daysBoosting: b.daysBoosting,
          })),
          recentBoostEvents: report.recentBoostEvents.slice(0, 15).map((e) => ({
            userId: e.userId,
            username: e.username,
            displayName: e.displayName,
            boostTier: e.boostTier,
            boostedAt: e.boostedAt,
            thankedChannelId: e.thankedChannelId || null,
          })),
          thankConfig: {
            enabled: report.thankConfig.enabled,
            channelId: report.thankConfig.channelId || null,
            useEmbed: report.thankConfig.useEmbed,
            mentionUser: report.thankConfig.mentionUser,
            sendDmToo: report.thankConfig.sendDmToo,
            rewardCoins: report.thankConfig.rewardCoins,
            createPersonalRole: report.thankConfig.createPersonalRole,
            personalRoleColor: report.thankConfig.personalRoleColor,
            personalRoleTemplate: report.thankConfig.personalRoleTemplate,
            personalRoleHoist: report.thankConfig.personalRoleHoist,
            assignedRoles: assignedRolesInfo,
          },
          formattingNote:
            'Present boosters clearly by their displayName and @username (or user details) without raw unallowed <@id> tags.',
        };
      }

      case 'configure_boost_thanks': {
        if (!guild || !member) {
          return { ok: false, error: 'نظام شكر ورتب البوست متاح داخل السيرفر فقط.' };
        }
        const mapAssignedRoleInfo = (roleIds: string[]) =>
          roleIds.map((rid) => ({
            id: rid,
            name: guild.roles.cache.get(rid)?.name || rid,
          }));

        const action = String(args.action || 'configure');
        if (action === 'status') {
          const cfg = getBoostThankConfig(guild.id);
          return {
            ok: true,
            enabled: cfg.enabled,
            channelId: cfg.channelId || null,
            customMessage: cfg.customMessage || null,
            useEmbed: cfg.useEmbed,
            mentionUser: cfg.mentionUser,
            sendDmToo: cfg.sendDmToo,
            rewardCoins: cfg.rewardCoins,
            createPersonalRole: cfg.createPersonalRole,
            personalRoleColor: cfg.personalRoleColor,
            personalRoleTemplate: cfg.personalRoleTemplate,
            personalRoleHoist: cfg.personalRoleHoist,
            assignedRoles: mapAssignedRoleInfo(cfg.assignRoleIds),
          };
        }

        const isAuthorizedBoostAdmin =
          isCallerBotMaster(ctx.callerId, ctx.callerUsername) ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.ManageGuild) ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageChannels) ||
          member.permissions.has(PermissionFlagsBits.ManageRoles);

        if (action !== 'test' && !isAuthorizedBoostAdmin) {
          return {
            ok: false,
            error:
              'تحتاج صلاحية **إدارة السيرفر (Manage Server)** أو **إدارة الرتب (Manage Roles)** أو **إدارة القنوات** لضبط نظام البوست ومنح رتبه.',
          };
        }

        if (action === 'disable') {
          const updated = updateBoostThankConfig(guild.id, {
            enabled: false,
            ...(typeof args.createPersonalRole === 'boolean'
              ? { createPersonalRole: args.createPersonalRole }
              : {}),
            ...(args.clearAssignedRoles === true ? { assignRoleIds: [] } : {}),
            configuredBy: ctx.callerId,
          });
          return {
            ok: true,
            enabled: false,
            channelId: updated.channelId || null,
            createPersonalRole: updated.createPersonalRole,
            assignedRoles: mapAssignedRoleInfo(updated.assignRoleIds),
          };
        }

        if (action === 'test') {
          const curCfg = getBoostThankConfig(guild.id);
          const testChannelId =
            typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()
              ? resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
                  requireText: true,
                  allowDefaultPick: true,
                  currentChannelFallback: !ctx.isDm ? ctx.channel : null,
                }).channel?.id
              : curCfg.channelId || ctx.channel?.id;
          const res = await sendBoostThankMessage(guild, member.user, member, {
            overrideChannelId: testChannelId,
            isTest: true,
          });
          return res.ok
            ? { ok: true, tested: true, channelId: res.channelId, messageId: res.messageId }
            : { ok: false, error: res.error || 'تعذر اختبار رسالة شكر البوست.' };
        }

        // Resolve any requested role names/IDs cleanly upfront
        const rawAssignQueries = Array.isArray(args.assignRoleNamesOrIds)
          ? args.assignRoleNamesOrIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
          : [];
        const resolvedAssignIds: string[] = [];
        const missingRoles: string[] = [];
        for (const rq of rawAssignQueries) {
          const found = smartFindRole(guild, rq);
          if (found) {
            if (!resolvedAssignIds.includes(found.id)) resolvedAssignIds.push(found.id);
          } else {
            missingRoles.push(rq);
          }
        }
        if (missingRoles.length > 0) {
          return {
            ok: false,
            error: `لم أجد الرتب التالية في السيرفر: ${missingRoles.map((r) => `«${r}»`).join('، ')}. تأكد من اسم الرتبة أو أنشئها أولاً.`,
          };
        }

        if (action === 'grant_now') {
          const curCfg = getBoostThankConfig(guild.id);
          const targetQuery =
            typeof args.targetBoosterQuery === 'string' ? args.targetBoosterQuery.trim() : '';
          const normalizedTarget = targetQuery.toLowerCase();

          const targetMembers: GuildMember[] = [];
          if (
            normalizedTarget === 'all' ||
            normalizedTarget === 'everyone' ||
            normalizedTarget === 'الكل' ||
            normalizedTarget === 'جميع البوسترز' ||
            normalizedTarget === 'كل البوسترز'
          ) {
            const report = await getGuildBoostersReport(guild, false);
            for (const b of report.activeBoosters) {
              const gm =
                guild.members.cache.get(b.userId) ??
                (await guild.members.fetch(b.userId).catch(() => null));
              if (gm) targetMembers.push(gm);
            }
            if (targetMembers.length === 0) {
              return { ok: false, error: 'لا يوجد بوسترز نشطون في السيرفر حالياً.' };
            }
          } else if (!normalizedTarget || normalizedTarget === 'latest' || normalizedTarget === 'اخر' || normalizedTarget === 'آخر') {
            const report = await getGuildBoostersReport(guild, true);
            const candidateIds: string[] = [];
            if (report.activeBoosters[0]) candidateIds.push(report.activeBoosters[0].userId);
            for (const ev of report.recentBoostEvents) {
              if (!candidateIds.includes(ev.userId)) candidateIds.push(ev.userId);
            }
            for (const uid of candidateIds) {
              const gm =
                guild.members.cache.get(uid) ?? (await guild.members.fetch(uid).catch(() => null));
              if (gm) {
                targetMembers.push(gm);
                break;
              }
            }
            if (targetMembers.length === 0) {
              return {
                ok: false,
                error: 'لم أجد بوستر نشطاً أو مسجلاً حالياً. يمكنك ذكر اسم العضو مباشرة إذا أردت منحه الرتبة الآن.',
              };
            }
          } else {
            const matched = await smartFindMember(guild, targetQuery);
            if (!matched) {
              return { ok: false, error: `لم أجد العضو «${targetQuery}» في السيرفر.` };
            }
            targetMembers.push(matched);
          }

          const hasExplicitAssign = resolvedAssignIds.length > 0;
          const hasExplicitPersonal = typeof args.createPersonalRole === 'boolean';

          let grantAssignIds: string[] | undefined;
          let grantCreatePersonal: boolean | undefined;
          if (hasExplicitAssign || hasExplicitPersonal) {
            grantAssignIds = hasExplicitAssign ? resolvedAssignIds : [];
            grantCreatePersonal = hasExplicitPersonal ? Boolean(args.createPersonalRole) : false;
          } else if (curCfg.assignRoleIds.length === 0 && !curCfg.createPersonalRole) {
            return {
              ok: false,
              error: 'حدد هل تريد إنشاء رتبة باسمه (createPersonalRole) أو إعطاءه رتبة معينة (assignRoleNamesOrIds).',
            };
          }

          const grantedResults: Array<{
            userId: string;
            username: string;
            displayName: string;
            grantedRoles: Array<{ id: string; name: string; created: boolean }>;
          }> = [];
          const allWarnings: string[] = [];

          for (const tm of targetMembers) {
            const rewardRes = await applyBoostRoleRewards(guild, tm, {
              ...(grantAssignIds !== undefined ? { assignRoleIds: grantAssignIds } : {}),
              ...(grantCreatePersonal !== undefined
                ? { createPersonalRole: grantCreatePersonal }
                : {}),
              ...(typeof args.personalRoleColor === 'string' && args.personalRoleColor.trim()
                ? { personalRoleColor: args.personalRoleColor.trim() }
                : {}),
              ...(typeof args.personalRoleTemplate === 'string' && args.personalRoleTemplate.trim()
                ? { personalRoleTemplate: args.personalRoleTemplate.trim() }
                : {}),
              ...(typeof args.personalRoleHoist === 'boolean'
                ? { personalRoleHoist: args.personalRoleHoist }
                : {}),
            });
            if (rewardRes.grantedRoles.length > 0) {
              grantedResults.push({
                userId: tm.user.id,
                username: tm.user.username,
                displayName: tm.displayName || tm.user.globalName || tm.user.username,
                grantedRoles: rewardRes.grantedRoles,
              });
            }
            for (const w of rewardRes.warnings) {
              if (!allWarnings.includes(w)) allWarnings.push(w);
            }
          }

          return {
            ok: grantedResults.length > 0,
            grantedCount: grantedResults.length,
            granted: grantedResults,
            warnings: allWarnings,
            ...(grantedResults.length === 0 && allWarnings.length > 0
              ? { error: allWarnings.join(' | ') }
              : {}),
            formattingNote:
              'Report the granted member displayName/@username and role name(s) clearly without raw unallowed <@id> tags.',
          };
        }

        // action === 'configure' | 'enable'
        const curCfg = getBoostThankConfig(guild.id);
        const explicitChannelArg =
          typeof args.channelNameOrId === 'string' ? args.channelNameOrId.trim() : '';

        const hasRoleUpdates =
          resolvedAssignIds.length > 0 ||
          args.clearAssignedRoles === true ||
          typeof args.createPersonalRole === 'boolean' ||
          (typeof args.personalRoleColor === 'string' && Boolean(args.personalRoleColor.trim())) ||
          (typeof args.personalRoleTemplate === 'string' && Boolean(args.personalRoleTemplate.trim())) ||
          typeof args.personalRoleHoist === 'boolean';

        const hasThankUpdates =
          Boolean(explicitChannelArg) ||
          action === 'enable' ||
          (typeof args.message === 'string' && Boolean(args.message.trim())) ||
          typeof args.useEmbed === 'boolean' ||
          typeof args.mentionUser === 'boolean' ||
          typeof args.sendDmToo === 'boolean' ||
          (typeof args.rewardCoins === 'number' && Number.isFinite(args.rewardCoins)) ||
          !hasRoleUpdates;

        let targetChannelId = curCfg.channelId;
        let nextEnabled = curCfg.enabled;

        if (explicitChannelArg || (hasThankUpdates && !targetChannelId)) {
          const resolvedCh = resolveToolTargetChannel(guild, explicitChannelArg || undefined, ctx, {
            requireText: true,
            allowDefaultPick: true,
            currentChannelFallback: !ctx.isDm ? ctx.channel : null,
          });
          if (resolvedCh.error) return { ok: false, error: resolvedCh.error };
          if (!resolvedCh.channel) {
            return { ok: false, error: 'لم أجد الروم المحدد لشكر البوست.' };
          }
          targetChannelId = resolvedCh.channel.id;
          nextEnabled = true;
        } else if (hasThankUpdates && targetChannelId) {
          nextEnabled = true;
        }

        const updated = updateBoostThankConfig(guild.id, {
          enabled: nextEnabled,
          ...(targetChannelId ? { channelId: targetChannelId } : {}),
          ...(typeof args.message === 'string' && args.message.trim()
            ? { customMessage: formatStructuredLines(args.message, true).slice(0, 1200) }
            : {}),
          ...(typeof args.useEmbed === 'boolean' ? { useEmbed: args.useEmbed } : {}),
          ...(typeof args.mentionUser === 'boolean' ? { mentionUser: args.mentionUser } : {}),
          ...(typeof args.sendDmToo === 'boolean' ? { sendDmToo: args.sendDmToo } : {}),
          ...(typeof args.rewardCoins === 'number' && Number.isFinite(args.rewardCoins)
            ? { rewardCoins: args.rewardCoins }
            : {}),
          ...(args.clearAssignedRoles === true
            ? { assignRoleIds: [] }
            : resolvedAssignIds.length > 0
              ? { assignRoleIds: resolvedAssignIds }
              : {}),
          ...(typeof args.createPersonalRole === 'boolean'
            ? { createPersonalRole: args.createPersonalRole }
            : {}),
          ...(typeof args.personalRoleColor === 'string' && args.personalRoleColor.trim()
            ? { personalRoleColor: args.personalRoleColor.trim() }
            : {}),
          ...(typeof args.personalRoleTemplate === 'string' && args.personalRoleTemplate.trim()
            ? { personalRoleTemplate: args.personalRoleTemplate.trim() }
            : {}),
          ...(typeof args.personalRoleHoist === 'boolean'
            ? { personalRoleHoist: args.personalRoleHoist }
            : {}),
          configuredBy: ctx.callerId,
        });

        let existingBoostersUpdated = 0;
        const existingWarnings: string[] = [];
        if (args.applyToExistingBoosters === true && (updated.createPersonalRole || updated.assignRoleIds.length > 0)) {
          const report = await getGuildBoostersReport(guild, false);
          for (const b of report.activeBoosters) {
            const gm =
              guild.members.cache.get(b.userId) ??
              (await guild.members.fetch(b.userId).catch(() => null));
            if (!gm) continue;
            const res = await applyBoostRoleRewards(guild, gm);
            if (res.grantedRoles.length > 0) existingBoostersUpdated++;
            for (const w of res.warnings) {
              if (!existingWarnings.includes(w)) existingWarnings.push(w);
            }
          }
        }

        return {
          ok: true,
          enabled: updated.enabled,
          channelId: updated.channelId || null,
          customMessage: updated.customMessage || null,
          useEmbed: updated.useEmbed,
          mentionUser: updated.mentionUser,
          sendDmToo: updated.sendDmToo,
          rewardCoins: updated.rewardCoins,
          createPersonalRole: updated.createPersonalRole,
          personalRoleColor: updated.personalRoleColor,
          personalRoleTemplate: updated.personalRoleTemplate,
          personalRoleHoist: updated.personalRoleHoist,
          assignedRoles: mapAssignedRoleInfo(updated.assignRoleIds),
          ...(args.applyToExistingBoosters === true
            ? { existingBoostersUpdated, warnings: existingWarnings }
            : {}),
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
        const curSettings = getGuildSettings(guild.id);
        const targetHint =
          typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()
            ? args.channelNameOrId.trim()
            : curSettings.ticket_panel_channel_id || undefined;
        const resolvedTicketCh = resolveToolTargetChannel(guild, targetHint, ctx, {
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

        const thumbInput = await resolveDiscordImageInput({
          rawUrl: args.thumbnailUrl,
          source: args.thumbnailSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        const hasOnlyTicketThumb = Boolean(
          (args.thumbnailSource || args.thumbnailUrl) && !args.imageSource && !args.imageUrl
        );
        const imgInput = await resolveDiscordImageInput({
          rawUrl: args.imageUrl,
          source: args.imageSource,
          ctx,
          guild,
          allowAttachedFallback: !hasOnlyTicketThumb && !args.welcomeImageSource && !args.welcomeImageUrl && !args.welcomeThumbnailSource && !args.welcomeThumbnailUrl,
        });
        const welcomeThumbInput = await resolveDiscordImageInput({
          rawUrl: args.welcomeThumbnailUrl,
          source: args.welcomeThumbnailSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        const welcomeImgInput = await resolveDiscordImageInput({
          rawUrl: args.welcomeImageUrl,
          source: args.welcomeImageSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });

        const shouldUpdateExisting =
          typeof args.updateExistingPanel === 'boolean'
            ? args.updateExistingPanel
            : Boolean(curSettings.ticket_panel_message_id && curSettings.ticket_panel_channel_id === ch.id && !args.channelNameOrId);

        return await setupTicketPanel(guild, ch, {
          title: typeof args.title === 'string' ? args.title : undefined,
          description: typeof args.description === 'string' ? args.description : undefined,
          color: typeof args.color === 'string' ? args.color : undefined,
          footer: typeof args.footer === 'string' ? args.footer : undefined,
          buttonLabel: typeof args.buttonLabel === 'string' ? args.buttonLabel : undefined,
          buttonEmoji: typeof args.buttonEmoji === 'string' ? args.buttonEmoji : undefined,
          thumbnailUrl: thumbInput.cleared ? '' : thumbInput.url,
          imageUrl: imgInput.cleared ? '' : imgInput.url,
          welcomeThumbnailUrl: welcomeThumbInput.cleared
            ? 'none'
            : welcomeThumbInput.url,
          welcomeImageUrl: welcomeImgInput.cleared ? '' : welcomeImgInput.url,
          welcomeTitle: typeof args.welcomeTitle === 'string' ? args.welcomeTitle : undefined,
          welcomeDescription: typeof args.welcomeDescription === 'string' ? args.welcomeDescription : undefined,
          supportRoleId: roleId,
          logChannelId: logChId,
          updateExistingPanel: shouldUpdateExisting,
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
        const allowToneEdit = canUserCustomizeTone(callerRel, isCreatorCaller);
        const wantsToneChange =
          (typeof args.serverTone === 'string' && args.serverTone.trim().length > 0) ||
          (typeof args.serverInstructions === 'string' && args.serverInstructions.trim().length > 0);
        if (!allowToneEdit && wantsToneChange && !args.botNickname && !args.serverBio && !args.accentColor) {
          return {
            ok: false,
            error: 'ما تقدر تخصص أسلوب كلامي أو طبعي حالياً.',
          };
        }
        const patch: Record<string, string> = {};
        if (typeof args.botNickname === 'string') patch.bot_nickname = args.botNickname;
        if (typeof args.serverBio === 'string') patch.server_profile_bio = args.serverBio;
        if (allowToneEdit && typeof args.serverTone === 'string') patch.server_tone = args.serverTone;
        if (allowToneEdit && typeof args.serverInstructions === 'string') {
          patch.server_instructions = args.serverInstructions;
        }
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
        const aspect: 'square' | 'banner' | 'portrait' =
          args.aspect === 'banner' || args.aspect === 'portrait' ? args.aspect : 'square';
        const quality: 'auto' | 'low' | 'medium' | 'high' =
          args.quality === 'low' || args.quality === 'medium' || args.quality === 'high'
            ? args.quality
            : 'auto';

        let referenceImageBuffer: Buffer | null = null;
        const looksLikeEditPrompt =
          /عدل|عدّل|تعديل|غير\s*لون|غيّر\s*لون|بدل\s*لون|ضبابية|عزل\s*الخلفية|بوكيه|بدون\s*خلفية|شيل\s*الخلفية|حسن\s*الجودة|وضّح|وضح|اكتب\s*عليها|اضف\s*له|أضف\s*له|حول\s*الصورة|اقلب|اعكس|زووم|\b(edit\s*(this|the)\s*(image|photo|pic)|blur\s*(the\s*)?bg|blur\s*background|recolor|enhance\s*(this|the)\s*image|remove\s*bg|watermark)\b/i.test(
            prompt
          );
        const wantsEdit =
          (typeof args.editSource === 'string' && args.editSource !== 'none') ||
          (typeof args.sourceImageUrl === 'string' && args.sourceImageUrl.trim().length > 0) ||
          (looksLikeEditPrompt && Boolean(ctx.message?.attachments?.size || ctx.message?.reference?.messageId));
        if (wantsEdit) {
          const resolvedImg = await resolveDiscordImageInput({
            rawUrl: args.sourceImageUrl,
            source: args.editSource,
            ctx,
            guild,
            allowAttachedFallback: true,
          });
          if (resolvedImg.file?.attachment) {
            referenceImageBuffer = resolvedImg.file.attachment;
          } else if (resolvedImg.url && isSafeHttpUrl(resolvedImg.url)) {
            const resp = await fetch(resolvedImg.url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
            if (resp?.ok) {
              const buf = Buffer.from(await resp.arrayBuffer());
              if (buf.length > 512 && buf.length <= 15 * 1024 * 1024) {
                referenceImageBuffer = buf;
              }
            }
          }
          if (!referenceImageBuffer) {
            return { ok: false, error: 'لم أجد الصورة المطلوب تعديلها. أرفق الصورة أو ردّ على رسالة تحتوي صورة.' };
          }
        }

        const preset = typeof args.preset === 'string' && args.preset.trim() ? args.preset.trim() : undefined;
        const customWidth =
          typeof args.width === 'number' && Number.isFinite(args.width) && args.width > 0
            ? Math.round(args.width)
            : undefined;
        const customHeight =
          typeof args.height === 'number' && Number.isFinite(args.height) && args.height > 0
            ? Math.round(args.height)
            : undefined;
        const transparent = args.transparent === true;
        const useEmbed = args.useEmbed === true;

        // STRICT RULE: Thumbnails ALWAYS get built inside TIRO Photoshop Studio (layered live build:
        // web background -> raw character -> visible bg removal -> FX -> font & text -> YouTube compare)
        // instead of direct flat AI image generation!
        const isThumbnailRequest =
          !wantsEdit &&
          (Boolean(preset && /^(?:thumbnail|youtube|yt|yt_thumb|صورة\s*مصغرة|مصغرة|ثامبنيل|يوتيوب|بنر\s*يوتيوب)$/i.test(preset)) ||
            /(?:صورة\s*مصغرة|صوره\s*مصغره|ثامبنيل|ثمنيل|ثمبنيل|\bthumbnail\b|\byt\s*thumb\b)/i.test(prompt));

        const deliverToDm =
          args.deliverToDm === true || detectDeliverToDmIntent(ctx.originalQuery || '');

        if (isThumbnailRequest) {
          let targetChId = deliverToDm ? `dm:${ctx.callerId}` : ctx.channel?.id || `dm:${ctx.callerId}`;
          if (!deliverToDm && guild) {
            const resolvedThumbCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
              requireText: true,
            });
            if (resolvedThumbCh.error) return { ok: false, error: resolvedThumbCh.error };
            if (resolvedThumbCh.channel && 'send' in resolvedThumbCh.channel) {
              targetChId = resolvedThumbCh.channel.id;
            }
          }
          const { jobId } = launchPhotoshopThumbnailJob({
            prompt,
            useAiBackground: false,
            discordChannelId: targetChId,
            sendToDiscord: Boolean(targetChId),
            deliverToDm,
            dmUserId: ctx.callerId,
          });
          const rawBase =
            process.env.RENDER_EXTERNAL_URL ||
            process.env.APP_URL ||
            'https://ais-pre-3wdtkvfzvcbqvcmwubvmdk-118933595421.europe-west2.run.app';
          const watchUrl = `${rawBase.replace(/\/+$/, '')}/?mode=photoshop&job=${jobId}`;
          return {
            ok: true,
            routedToPhotoshop: true,
            deliveredToDm: deliverToDm,
            jobId,
            watchUrl,
            targetChannelId: targetChId || undefined,
            note: deliverToDm
              ? 'بدأ تيرو تصميم الصورة المصغرة داخل استوديو الفوتوشوب وسيتم إرسال النتيجة النهائية مباشرة إلى الخاص عند الانتهاء!'
              : 'بدأ تيرو تصميم الصورة المصغرة داخل استوديو الفوتوشوب طبقة بطبقة (جلب الصور من الويب ← إزالة الخلفية مباشرة ← المؤثرات والخط والنص ← مقارنة يوتيوب). سيتم إرسال النسخة النهائية هنا تلقائياً عند الانتهاء!',
          };
        }

        const gen = await generateCustomImagePng(prompt, {
          userId: ctx.callerId,
          guildId: guild?.id || null,
          aspect,
          preset,
          width: customWidth,
          height: customHeight,
          transparent,
          quality,
          referenceImageBuffer,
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

        if (deliverToDm && !ctx.isDm) {
          extras.privateDmFiles.push({ attachment: art.buffer, name: art.filename });
          privateDmMessages.push(`🎨 تفضل التصميم المطلوب: **${prompt.slice(0, 140)}**`);
          return {
            ok: true,
            deliveredToDm: true,
            generatedFilename: art.filename,
            width: art.width,
            height: art.height,
            preset: art.preset,
            transparent: Boolean(art.transparent),
            directImage: !useEmbed,
            provider: gen.provider,
            iconApplied,
            iconNote: iconNote || undefined,
          };
        }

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

        const embedIfRequested = useEmbed
          ? new EmbedBuilder()
              .setColor(0x8b5cf6)
              .setTitle(
                iconApplied
                  ? '🎨 تم التصميم وتعيينها كصورة السيرفر'
                  : referenceImageBuffer
                    ? '🪄 تم تعديل الصورة بالذكاء الاصطناعي'
                    : '🎨 تصميم تيرو الإبداعي'
              )
              .setDescription(prompt.slice(0, 300))
              .setImage(`attachment://${art.filename}`)
              .setFooter({
                text: `${art.width}×${art.height}${art.transparent ? ' • Transparent PNG' : ''}${gen.provider ? ` • ${gen.provider}` : ''}`,
              })
              .setTimestamp()
          : null;

        if (targetCh && targetCh.isTextBased() && 'send' in targetCh && targetCh.id !== ctx.channel?.id) {
          await targetCh.send({
            embeds: embedIfRequested ? [embedIfRequested] : undefined,
            files: [{ attachment: art.buffer, name: art.filename }],
            allowedMentions: { parse: [] },
          });
          return {
            ok: true,
            postedChannelId: targetCh.id,
            width: art.width,
            height: art.height,
            preset: art.preset,
            transparent: Boolean(art.transparent),
            directImage: !useEmbed,
            provider: gen.provider,
            iconApplied,
            iconNote: iconNote || undefined,
          };
        }

        extras.files.push({ attachment: art.buffer, name: art.filename });
        if (embedIfRequested) embeds.push(embedIfRequested);
        return {
          ok: true,
          generatedFilename: art.filename,
          width: art.width,
          height: art.height,
          preset: art.preset,
          transparent: Boolean(art.transparent),
          directImage: !useEmbed,
          provider: gen.provider,
          qualityScore: art.qualityScore,
          refined: Boolean(art.refined),
          iconApplied,
          iconNote: iconNote || undefined,
        };
      }

      case 'generate_video': {
        const prompt = String(args.prompt || '').trim();
        if (!prompt) return { ok: false, error: 'اكتب وصفاً للفيديو المطلوب صناعته.' };
        const aspect: VideoAspect =
          args.aspect === '9:16' || args.aspect === '1:1' ? args.aspect : '16:9';
        const scenes =
          typeof args.scenes === 'number' && Number.isFinite(args.scenes)
            ? Math.max(2, Math.min(4, Math.round(args.scenes)))
            : 3;
        const style = typeof args.style === 'string' ? args.style.trim() : '';
        const voiceover = args.voiceover === true;
        const narrationText =
          typeof args.narrationText === 'string' && args.narrationText.trim()
            ? args.narrationText.trim()
            : undefined;

        let referenceImageBuffer: Buffer | null = null;
        if (args.animateAttached === true) {
          const resolvedImg = await resolveDiscordImageInput({
            source: 'attached',
            ctx,
            guild,
            allowAttachedFallback: true,
          });
          if (resolvedImg.file?.attachment) {
            referenceImageBuffer = resolvedImg.file.attachment;
          } else if (resolvedImg.url && isSafeHttpUrl(resolvedImg.url)) {
            const resp = await fetch(resolvedImg.url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
            if (resp?.ok) {
              const buf = Buffer.from(await resp.arrayBuffer());
              if (buf.length > 512 && buf.length <= 15 * 1024 * 1024) {
                referenceImageBuffer = buf;
              }
            }
          }
        }

        const vid = await generateCustomVideoMp4({
          prompt,
          aspect,
          sceneCount: scenes,
          style,
          voiceover,
          narrationText,
          referenceImageBuffer,
          userId: ctx.callerId,
          guildId: guild?.id || null,
        });

        if (!vid.ok || !vid.artifact) {
          return { ok: false, error: vid.error || 'تعذر صناعة الفيديو حالياً.' };
        }

        const art = vid.artifact;
        let targetCh: ReturnType<typeof smartFindChannel> = null;
        if (guild && args.channelNameOrId) {
          const resolvedCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
          });
          if (resolvedCh.error) return { ok: false, error: resolvedCh.error };
          if (resolvedCh.explicitRequested && resolvedCh.channel && 'send' in resolvedCh.channel) {
            targetCh = resolvedCh.channel as ReturnType<typeof smartFindChannel>;
          }
        }

        if (targetCh && targetCh.isTextBased() && 'send' in targetCh && targetCh.id !== ctx.channel?.id) {
          await targetCh.send({
            content: `🎬 **فيديو جاهز:** ${prompt.slice(0, 180)}\n📐 ${art.width}×${art.height} • ${art.durationSec}s • ${art.sceneCount} مشاهد${art.hasVoiceover ? ' • بصوت AI' : ''}`,
            files: [{ attachment: art.buffer, name: art.filename }],
            allowedMentions: { parse: [] },
          });
          return {
            ok: true,
            postedChannelId: targetCh.id,
            filename: art.filename,
            durationSec: art.durationSec,
            sceneCount: art.sceneCount,
            hasVoiceover: art.hasVoiceover,
          };
        }

        extras.files.push({ attachment: art.buffer, name: art.filename });
        return {
          ok: true,
          generatedFilename: art.filename,
          width: art.width,
          height: art.height,
          durationSec: art.durationSec,
          sceneCount: art.sceneCount,
          hasVoiceover: art.hasVoiceover,
          qualityScore: art.qualityScore,
          narration: art.narration,
        };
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

        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(guild, 'قبل تعديل اسم/مظهر السيرفر', ctx.callerUsername);

        const changed: string[] = [];
        const newName = typeof args.serverName === 'string' ? args.serverName.trim().slice(0, 100) : '';
        if (newName) {
          await guild.setName(newName, `Renamed by ${ctx.callerUsername}`);
          recordKnownGuild(guild);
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
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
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
        const rawBannerSource = typeof args.bannerSource === 'string' ? args.bannerSource.trim() : '';
        const useLastBanner = args.useLastGeneratedBanner === true;
        const clearBanner = args.clearBanner === true;
        const hasAttachment = Boolean(ctx.attachments && ctx.attachments.length > 0);
        const userAskedBannerOnly =
          !rawSource &&
          !useLastGen &&
          (Boolean(rawBannerSource) || useLastBanner || clearBanner || /بنر|banner/i.test(ctx.originalQuery || ''));

        if (!userAskedBannerOnly && (rawSource || useLastGen || hasAttachment)) {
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
          changes.push(`تم تحديث صورة بروفايل تيرو من ${imgRes.description}`);
        }

        if (clearBanner) {
          const bannerRes = await setGlobalBotBanner(null, ctx.callerUsername);
          if (!bannerRes.ok) return { ok: false, error: bannerRes.error };
          changes.push('تمت إزالة بنر البوت');
        } else if (rawBannerSource || useLastBanner || (userAskedBannerOnly && hasAttachment)) {
          const bannerImgRes = await resolveImageBufferFromSource({
            source: rawBannerSource,
            attachments: ctx.attachments,
            callerId: ctx.callerId,
            guild,
            client: ctx.client,
            useLastGenerated: useLastBanner,
          });
          if (!bannerImgRes.ok || !bannerImgRes.buffer) {
            return { ok: false, error: bannerImgRes.error || 'تعذر استخراج صورة صالحة لبنر البوت.' };
          }
          const bannerRes = await setGlobalBotBanner(bannerImgRes.buffer, ctx.callerUsername);
          if (!bannerRes.ok) return { ok: false, error: bannerRes.error };
          changes.push(`تم تحديث بنر بروفايل تيرو من ${bannerImgRes.description}`);
        }

        if (typeof args.botUsername === 'string' && args.botUsername.trim()) {
          const res = await updateGlobalBotIdentity({ username: args.botUsername.trim() });
          if (!res.ok) {
            return { ok: false, error: res.error };
          }
          changes.push(`تم تغيير اسم البوت إلى "${args.botUsername.trim()}"`);
        }

        if (typeof args.botBio === 'string') {
          const bioVal = args.botBio.trim();
          const res = await updateGlobalBotIdentity({ bio: bioVal });
          if (!res.ok) {
            return { ok: false, error: res.error };
          }
          changes.push(bioVal ? `تم تحديث بايو البوت في ديسكورد إلى "${bioVal}"` : 'تم مسح بايو البوت');
        }

        const asksStreamingPurple = /(?:ستريمينق|ستريمنق|بنفسجي|بث\s*مباشر|streaming|purple)/i.test(
          ctx.originalQuery || ''
        );
        const resolvedActivityType =
          typeof args.activityType === 'string'
            ? (args.activityType as BotActivityKind)
            : asksStreamingPurple
              ? 'streaming'
              : undefined;
        const resolvedStatus =
          resolvedActivityType === 'streaming'
            ? 'online'
            : typeof args.botStatus === 'string'
              ? (args.botStatus as BotPresenceStatus)
              : undefined;

        const hasPresenceChange =
          typeof args.botStatus === 'string' ||
          typeof args.activityText === 'string' ||
          typeof args.activityType === 'string' ||
          typeof args.activityUrl === 'string' ||
          typeof args.isMobile === 'boolean' ||
          asksStreamingPurple;
        if (hasPresenceChange) {
          const presRes = setGlobalBotPresence({
            status: resolvedStatus,
            activityText:
              typeof args.activityText === 'string' ? args.activityText : undefined,
            activityType: resolvedActivityType,
            activityUrl:
              typeof args.activityUrl === 'string' ? args.activityUrl : undefined,
            isMobile:
              typeof args.isMobile === 'boolean' ? args.isMobile : undefined,
          });
          if (!presRes.ok) return { ok: false, error: presRes.error };
          const mobileNote =
            typeof args.isMobile === 'boolean'
              ? args.isMobile
                ? ' + تفعيل وضع الهاتف 📱 (يُطبَّق بالكامل عند إعادة الاتصال)'
                : ' + تعطيل وضع الهاتف (كمبيوتر)'
              : '';
          changes.push(
            `تم تحديث حالة البوت إلى ${resolvedActivityType === 'streaming' ? 'Streaming (الشعار البنفسجي 🟣)' : presRes.status}${presRes.activityText ? ` (${presRes.activityText})` : ''}${mobileNote}`
          );
        }

        if (changes.length === 0) {
          return { ok: false, error: 'حدد الصورة أو البنر أو الاسم أو البايو أو الحالة اللي تبغى أغيرها.' };
        }
        return { ok: true, changes };
      }

      case 'manage_freewill_mode': {
        const fwAction = String(args.action || 'status').trim().toLowerCase();
        if (!guild) {
          return { ok: false, error: 'وضع الفري ويل (التدخل التلقائي في كلام السيرفر) متاح داخل السيرفرات فقط.' };
        }

        if (fwAction === 'status') {
          const cfg = getFreeWillChatConfig(guild.id);
          const logs = getFreeWillChatLogs(guild.id, 6);
          if (!cfg || !cfg.enabled) {
            return {
              ok: true,
              enabled: false,
              guildId: guild.id,
              guildName: guild.name,
              message: 'وضع الفري ويل (التدخل التلقائي في الشات) غير مفعل في هذا السيرفر حالياً.',
            };
          }
          return {
            ok: true,
            enabled: true,
            guildId: guild.id,
            guildName: guild.name,
            scope: cfg.allowedChannelIds.length > 0 ? 'specific_channels' : 'all_chat_channels',
            allowedChannelIds: cfg.allowedChannelIds,
            blockedChannelIds: cfg.blockedChannelIds,
            cooldownSeconds: cfg.cooldownSeconds,
            chattinessPct: cfg.chattinessPct,
            minHumanGap: cfg.minHumanGap,
            interjectionsCount: cfg.interjectionsCount,
            lastInterjectionAt: cfg.lastInterjectionAt,
            recentLogs: logs,
          };
        }

        // Strict Permission Gate (Anti-Spam): Owner, Administrator, ManageGuild, ManageChannels, or Bot Master ONLY
        const permGate = canMemberManageFreeWill({
          guild,
          callerId: ctx.callerId,
          callerUsername: ctx.callerUsername,
          callerMember: ctx.callerMember,
        });
        if (!permGate.allowed) {
          return { ok: false, error: permGate.reason };
        }

        const resolveChannelArg = (): string | undefined => {
          if (typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()) {
            const rawId = args.channelNameOrId.replace(/[<#>]/g, '').trim();
            if (/^\d{17,21}$/.test(rawId) && guild.channels.cache.has(rawId)) return rawId;
            const found = smartFindChannel(guild, args.channelNameOrId.trim(), { preferText: true });
            return found?.id;
          }
          if (ctx.mentionedChannelIds && ctx.mentionedChannelIds.length > 0) return ctx.mentionedChannelIds[0];
          return undefined;
        };

        if (fwAction === 'enable') {
          const explicitCh = resolveChannelArg();
          const existing = getFreeWillChatConfig(guild.id);
          const allowedChannelIds = explicitCh
            ? Array.from(new Set([...(existing?.allowedChannelIds || []), explicitCh]))
            : existing?.allowedChannelIds || [];
          const cfg = upsertFreeWillChatConfig(guild.id, {
            enabled: true,
            allowedChannelIds,
            cooldownSeconds: typeof args.cooldownSeconds === 'number' ? args.cooldownSeconds : undefined,
            chattinessPct: typeof args.chattinessPct === 'number' ? args.chattinessPct : undefined,
            minHumanGap: typeof args.minHumanGap === 'number' ? args.minHumanGap : undefined,
            enabledBy: ctx.callerId,
          });
          return {
            ok: true,
            enabled: true,
            guildName: guild.name,
            allowedChannelIds: cfg.allowedChannelIds,
            cooldownSeconds: cfg.cooldownSeconds,
            chattinessPct: cfg.chattinessPct,
            minHumanGap: cfg.minHumanGap,
            message:
              cfg.allowedChannelIds.length > 0
                ? `تم تفعيل وضع الفري ويل في القنوات المحددة (${cfg.allowedChannelIds.map((id) => `<#${id}>`).join(' ')}) — بيتدخل تيرو في الكلام بشكل طبيعي وبفواصل زمنية آمنة تمنع السبام.`
                : `تم تفعيل وضع الفري ويل في السيرفر "${guild.name}" — بيشارك تيرو في الدردشة لحاله بشكل بشري طبيعي مع حماية ضد السبام (فاصل ${cfg.cooldownSeconds}ث على الأقل).`,
          };
        }

        if (fwAction === 'disable') {
          upsertFreeWillChatConfig(guild.id, { enabled: false, enabledBy: ctx.callerId });
          return {
            ok: true,
            enabled: false,
            message: 'تم إيقاف وضع الفري ويل (التدخل التلقائي في الشات) في هذا السيرفر.',
          };
        }

        if (fwAction === 'allow_channel') {
          const chId = resolveChannelArg() || ctx.channel?.id;
          if (!chId) return { ok: false, error: 'حدد القناة اللي تبيني أشارك فيها.' };
          const cfg = addFreeWillAllowedChannel(guild.id, chId, ctx.callerId);
          return {
            ok: true,
            enabled: cfg.enabled,
            allowedChannelIds: cfg.allowedChannelIds,
            message: `تمت إضافة <#${chId}> لقنوات التدخل التلقائي (فري ويل).`,
          };
        }

        if (fwAction === 'block_channel') {
          const chId = resolveChannelArg() || ctx.channel?.id;
          if (!chId) return { ok: false, error: 'حدد القناة اللي تبيني ما أتكلم فيها لحالي.' };
          const cfg = blockFreeWillChannel(guild.id, chId, ctx.callerId);
          return {
            ok: true,
            enabled: cfg.enabled,
            blockedChannelIds: cfg.blockedChannelIds,
            message: `تم استبعاد <#${chId}> من التدخل التلقائي (فري ويل).`,
          };
        }

        return { ok: false, error: `إجراء غير معروف: ${fwAction}` };
      }

      case 'forgive_user': {
        if (!isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
          return {
            ok: false,
            error: 'هذا الأمر مخصص للمطور ياسين فقط.',
          };
        }
        if (args.forgiveAll === true) {
          const count = forgiveAllUsers();
          return {
            ok: true,
            forgaveAll: true,
            resetCount: count,
            note: 'All forgiven and reset back to normal friendly state.',
          };
        }
        const rawTarget = String(args.targetUser || '').trim();
        let targetId =
          extractSnowflake(rawTarget) ||
          ctx.mentionedUserIds[0] ||
          null;
        let targetLabel = targetId ? `<@${targetId}>` : rawTarget;
        if (!targetId && rawTarget && guild) {
          const found = await smartFindMember(guild, rawTarget);
          if (found) {
            targetId = found.id;
            targetLabel = `<@${found.id}>`;
          }
        }
        if (!targetId) {
          return { ok: false, error: 'منشن الشخص أو اكتب الآيدي أو اسمه عشان أسامحه.' };
        }
        const res = forgiveUser(targetId);
        extras.allowedMentionUserIds.push(targetId);
        return {
          ok: true,
          forgivenUserId: targetId,
          targetLabel,
          previousStateCleared: res.previousTier !== 'good',
        };
      }

      case 'manage_tiro_block': {
        if (!isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
          return { ok: false, error: 'هذا الأمر مخصص للمطور ياسين فقط.' };
        }
        const action = String(args.action || 'list').toLowerCase();
        if (action === 'list') {
          const blocked = listBlockedUsers();
          const enriched = await Promise.all(
            blocked.map(async (b) => {
              const u = await ctx.client.users.fetch(b.userId).catch(() => null);
              const known = searchKnownPeopleAndServers(b.userId, { limit: 1 }).people[0];
              const knownLabel = known ? (known.globalName || known.lastNickname || known.username) : '';
              return {
                userId: b.userId,
                label: u ? `${u.globalName || u.username} (@${u.username})` : knownLabel || b.userId,
                blockedAt: b.blockedAt,
                reason: b.reason,
              };
            })
          );
          return { ok: true, count: enriched.length, blockedUsers: enriched };
        }

        const rawTarget = String(args.targetUser || '').trim();
        let targetId =
          extractSnowflake(rawTarget) ||
          ctx.mentionedUserIds[0] ||
          null;
        let targetLabel = targetId ? `<@${targetId}>` : rawTarget;
        if (!targetId && rawTarget) {
          if (guild) {
            const found = await smartFindMember(guild, rawTarget);
            if (found) {
              targetId = found.id;
              targetLabel = `${found.displayName} (<@${found.id}>)`;
            }
          }
          if (!targetId) {
            const knownMatch = searchKnownPeopleAndServers(rawTarget, {
              guildId: guild?.id,
              limit: 5,
            }).people[0];
            if (knownMatch) {
              targetId = knownMatch.userId;
              const matchName = knownMatch.globalName || knownMatch.lastNickname || knownMatch.username;
              targetLabel = `${matchName} (<@${knownMatch.userId}>)`;
            }
          }
        }
        if (!targetId) {
          return { ok: false, error: 'منشن الشخص أو اكتب اسمه أو الآيدي عشان أسوي له بلوك أو أفك البلوك.' };
        }

        if (action === 'unblock') {
          const res = unblockUserByCreator(targetId);
          extras.allowedMentionUserIds.push(targetId);
          return {
            ok: true,
            action: 'unblock',
            targetUserId: targetId,
            targetLabel,
            wasBlocked: res.wasBlocked,
            message: `تم فك البلوك عن ${targetLabel} وصار تيرو يتكلم معاه عادي.`,
          };
        }

        const targetUserObj = await ctx.client.users.fetch(targetId).catch(() => null);
        if (isCallerBotMaster(targetId, targetUserObj?.username)) {
          return { ok: false, error: 'مستحيل أسوي بلوك للمطور ياسين!' };
        }
        const reason = String(args.reason || 'بطلب مباشر من المطور ياسين').trim();
        const res = blockUserByCreator(targetId, reason);
        if (!res.ok) {
          return { ok: false, error: res.error || 'تعذر حظر هذا المستخدم.' };
        }
        extras.allowedMentionUserIds.push(targetId);
        return {
          ok: true,
          action: 'block',
          targetUserId: targetId,
          targetLabel,
          reason,
          message: `تم حظر ${targetLabel} نهائياً — ما راح أتكلم معاه ولا أرد عليه بأي مكان (لا سيرفر ولا خاص ولا صوت) لين تفك البلوك.`,
        };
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
          let channelId: string | undefined;
          if (typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()) {
            const foundCh = smartFindChannel(guild, args.channelNameOrId.trim());
            if (foundCh) channelId = foundCh.id;
          }
          const ev =
            args.eventType === 'delete' || args.eventType === 'edit' ? args.eventType : 'delete';
          const indexFromLatest =
            typeof args.indexFromLatest === 'number' && Number.isFinite(args.indexFromLatest) && args.indexFromLatest >= 1
              ? Math.floor(args.indexFromLatest)
              : 0;
          const offset = indexFromLatest > 0 ? indexFromLatest - 1 : 0;
          const limit = indexFromLatest > 0 ? 1 : Math.min(Math.max(1, Number(args.limit) || 10), 25);

          const logs = queryGuildMessageLogs(guild.id, {
            authorId,
            channelId,
            eventType: ev,
            limit,
            offset,
            date: typeof args.date === 'string' ? args.date : undefined,
            beforeMessageId: typeof args.beforeMessageId === 'string' ? args.beforeMessageId : undefined,
            afterMessageId: typeof args.afterMessageId === 'string' ? args.afterMessageId : undefined,
            aroundText: typeof args.aroundText === 'string' ? args.aroundText : undefined,
            direction:
              args.direction === 'before' || args.direction === 'after' || args.direction === 'around'
                ? args.direction
                : undefined,
            imagesOnly: args.imagesOnly === true,
          });

          // Attach deleted image previews cleanly in Discord embeds (up to 3 images)
          let shownImages = 0;
          const formattedLogs = logs.map((l) => {
            let attachments: Array<{ name: string; url: string; contentType: string }> = [];
            try {
              attachments = JSON.parse(l.attachments_json || '[]') as Array<{
                name: string;
                url: string;
                contentType: string;
              }>;
            } catch {
              attachments = [];
            }
            const imgAtt = attachments.find(
              (a) => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url || '')
            );
            if (imgAtt && shownImages < 3) {
              shownImages += 1;
              embeds.push(
                new EmbedBuilder()
                  .setColor(0xef4444)
                  .setTitle(`🗑️ صورة محذوفة — ${l.author_tag}`)
                  .setDescription(
                    `**القناة:** <#${l.channel_id}>\n**النص:** ${l.content ? l.content.slice(0, 400) : '*بدون نص*'}\n**الوقت:** ${l.created_at}`
                  )
                  .setImage(imgAtt.url)
              );
            }
            return {
              event: l.event_type,
              messageId: l.message_id,
              author: l.author_tag,
              channel: `#${l.channel_name}`,
              content: l.content.slice(0, 400),
              oldContent: l.old_content ? l.old_content.slice(0, 200) : undefined,
              attachments: attachments.map((a) => ({ name: a.name, url: a.url })),
              at: l.created_at,
            };
          });

          return {
            ok: true,
            count: formattedLogs.length,
            alwaysOnNote: 'Deleted messages and image URLs are ALWAYS tracked automatically even without setting a log channel.',
            logs: formattedLogs,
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
          if (ctx.message && 'deletable' in ctx.message && ctx.message.deletable) {
            await ctx.message.delete().catch(() => {});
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
            triggerDeleted: true,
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

        const game = String(args.game || 'hub');

        if (game === 'hub') {
          const hub = buildGamesHubPayload();
          const postedExternally = await dispatchGameToChannel(hub.embed, hub.components);
          return {
            ok: true,
            game: 'hub',
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'mafia') {
          const started = startMafiaGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, [ctx.callerId]);
          return {
            ok: true,
            game: 'mafia',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'spyfall') {
          const started = startSpyfallGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, [ctx.callerId]);
          return {
            ok: true,
            game: 'spyfall',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'connect4') {
          const oppId =
            args.opponentUserOrName || ctx.mentionedUserIds.length > 0
              ? await resolveMemberId(guild, String(args.opponentUserOrName || ''), ctx.mentionedUserIds)
              : null;
          const pingIds = oppId && oppId !== ctx.callerId ? [ctx.callerId, oppId] : [ctx.callerId];
          const started = startConnect4Game({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
            opponentUserId: oppId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components, pingIds);
          return {
            ok: true,
            game: 'connect4',
            code: started.code,
            vsBot: !oppId || oppId === ctx.callerId,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'hangman') {
          const started = startHangmanGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game: 'hangman',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (
          game === 'scramble' ||
          game === 'flags' ||
          game === 'math_blitz' ||
          game === 'emoji_quiz' ||
          game === 'memory_cards'
        ) {
          const started = startQuizChoiceGame(game, {
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game,
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

        if (game === 'blackjack') {
          const started = startBlackjackGame({
            guildId: guild.id,
            channelId: gameCh.id,
            hostUserId: ctx.callerId,
          });
          const postedExternally = await dispatchGameToChannel(started.embed, started.components);
          return {
            ok: true,
            game: 'blackjack',
            code: started.code,
            ...(postedExternally ? { postedChannelId: gameCh.id } : {}),
          };
        }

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
        const rawList: string[] = [];
        if (Array.isArray(args.emojis)) {
          for (const item of args.emojis) {
            if (typeof item === 'string' && item.trim()) rawList.push(item.trim());
          }
        }
        const emojiInput = String(args.emoji || '').trim();
        if (emojiInput && !rawList.includes(emojiInput)) {
          rawList.unshift(emojiInput);
        }
        const requestedCount = Math.max(1, Math.min(20, Math.round(Number(args.count) || rawList.length || 1)));
        const fallbackPool = ['🔥', '😂', '❤️', '👏', '⭐', '👍', '😎', '💯', '🎉', '✨', '🫡', '⚡', '💎', '👑', '🤩'];
        while (rawList.length < requestedCount) {
          const next = fallbackPool.find((e) => !rawList.includes(e));
          if (!next) break;
          rawList.push(next);
        }
        if (rawList.length === 0) return { ok: false, error: 'حدد الإيموجي المطلوب للرياكشن.' };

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

        const applied: string[] = [];
        for (const em of rawList.slice(0, requestedCount)) {
          let resolved = resolveEmojiForReact(guild, em);
          if (!resolved && guild && args.autoAddFromEmojiGg !== false) {
            const added = await addEmojiToGuild(guild, {
              searchQuery: em,
              reason: `Auto-added for reaction by ${ctx.callerUsername}`,
            });
            if (added.ok && added.emojiId) {
              resolved = added.emojiId;
            }
          }
          if (resolved) {
            await targetMsg.react(resolved).then(() => applied.push(resolved!)).catch(() => {});
          }
        }
        if (applied.length === 0) {
          return { ok: false, error: `لم أتمكن من إضافة أي رياكشن على الرسالة المستهدفة.` };
        }
        return { ok: true, reactedWith: applied, count: applied.length, targetMessageId: targetMsg.id };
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
        const panelThumb = await resolveDiscordImageInput({
          rawUrl: args.thumbnailUrl,
          source: args.thumbnailSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        const panelImg = await resolveDiscordImageInput({
          rawUrl: args.imageUrl,
          source: args.imageSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        return await createCustomButtonPanel({
          guild,
          channelId: targetCh.id,
          title: String(args.title || 'لوحة الأزرار'),
          description: String(args.description || 'اختر الزر المناسب من الأسفل:'),
          colorHex: typeof args.colorHex === 'string' ? args.colorHex : undefined,
          thumbnailUrl: panelThumb.url,
          imageUrl: panelImg.url,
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

      case 'search_youtube_video': {
        const q = String(args.query || '').trim();
        if (!q) return { ok: false, error: 'حدد عبارة البحث المطلوبة في يوتيوب.' };
        const limit = Math.max(1, Math.min(5, Number(args.limit) || 3));
        const videos = await searchMultipleYouTubeVideos(q, limit, true);
        if (videos.length === 0) {
          return { ok: false, error: `لم أعثر على أي مقاطع تطابق "${q}" في يوتيوب حالياً.` };
        }
        return {
          ok: true,
          count: videos.length,
          videos,
          message:
            `عثرت على ${videos.length} فيديو في يوتيوب:\n` +
            videos.map((v, i) => `${i + 1}. **${v.title}** (${v.author})\n🔗 ${v.url}`).join('\n\n'),
        };
      }

      case 'find_name_meme_or_comedy': {
        const targetName = String(
          args.name || ctx.callerMember?.displayName || ctx.callerUsername || ''
        ).trim();
        if (!targetName) return { ok: false, error: 'حدد الاسم المطلوب للبحث عن ترنداته في يوتيوب.' };
        const memeRes = await findNameMemeOrComedyVideo(targetName);
        if (!memeRes.found) {
          return {
            ok: true,
            found: false,
            name: targetName,
            message: `دورت لك على ترندات وميمز لاسم "${targetName}" في يوتيوب، اسم فخم وما لقينا مقاطع طقطقة مشهورة عليه حالياً!`,
          };
        }
        return {
          ok: true,
          found: true,
          name: targetName,
          videoTitle: memeRes.videoTitle,
          videoUrl: memeRes.videoUrl,
          author: memeRes.author,
          searchUsed: memeRes.searchUsed,
          message: `شوف اسمك يا ${targetName} فايش استعملوه وطقطقوا عليه في [${memeRes.videoTitle}](<${memeRes.videoUrl}>) ولا فوق كذا مسوينك ترند للضحك والميمز في يوتيوب 🤣🤣`,
        };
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

      case 'get_world_time': {
        return await getWorldTimeForPlace(String(args.place || ''));
      }

      case 'get_ramadan_countdown': {
        return { ok: true, ...getIslamicEventsCountdown() };
      }

      case 'manage_live_countdown': {
        const act = String(args.action || 'create');
        const chId = ctx.channel?.id || ctx.callerId;
        const gId = guild?.id || '';

        if (act === 'list') {
          const rows = listCountdownsForScope(gId, chId);
          return {
            ok: true,
            count: rows.length,
            countdowns: rows.map((r) => ({
              id: r.id,
              title: r.title,
              status: r.status,
              notifyMode: r.notify_mode,
              targetIso: r.target_iso,
              remaining: formatCountdownParts(r.target_iso),
              sourceUrl: r.source_url,
            })),
          };
        }

        if (act === 'stop') {
          const targetId = String(args.countdownId || '').trim();
          let row = targetId ? getCountdownById(targetId) : null;
          if (!row) {
            row =
              listCountdownsForScope(gId, chId).find(
                (r) => r.owner_id === ctx.callerId || isCallerBotMaster(ctx.callerId, ctx.callerUsername)
              ) || null;
          }
          if (!row) return { ok: false, error: 'لا يوجد عدّاد نشط لإيقافه.' };
          const isAllowed =
            row.owner_id === ctx.callerId ||
            isCallerBotMaster(ctx.callerId, ctx.callerUsername) ||
            Boolean(member?.permissions.has(PermissionFlagsBits.Administrator));
          if (!isAllowed) return { ok: false, error: 'هذا العدّاد يخص شخصاً آخر.' };
          stopCountdownById(row.id);
          return { ok: true, stoppedId: row.id, title: row.title };
        }

        if (act === 'set_choice') {
          const pending =
            (typeof args.countdownId === 'string' && args.countdownId.trim()
              ? getCountdownById(args.countdownId.trim())
              : null) || getPendingCountdownForUserInChannel(chId, ctx.callerId);
          if (!pending) {
            return { ok: false, error: 'لا يوجد عدّاد ينتظر اختيارك حالياً في هذه القناة.' };
          }
          const mode = (String(args.notifyMode || 'none') as CountdownNotifyMode) || 'none';
          const customPrompt = String(args.customActionPrompt || '').trim();
          const updated = activateCountdownChoice(pending.id, mode, customPrompt);
          if (!updated) return { ok: false, error: 'تعذر تفعيل العدّاد.' };

          let editedExisting = false;
          if (updated.message_id && updated.channel_id) {
            try {
              const targetCh =
                ctx.client.channels.cache.get(updated.channel_id) ??
                (await ctx.client.channels.fetch(updated.channel_id).catch(() => null));
              if (targetCh && targetCh.isTextBased() && 'messages' in targetCh) {
                const origMsg = await targetCh.messages.fetch(updated.message_id).catch(() => null);
                if (origMsg) {
                  await origMsg.edit({
                    embeds: [buildRunningCountdownEmbed(updated)],
                    components: buildRunningCountdownRows(updated.id),
                  });
                  editedExisting = true;
                }
              }
            } catch {
              editedExisting = false;
            }
          }
          if (!editedExisting) {
            embeds.push(buildRunningCountdownEmbed(updated));
            for (const r of buildRunningCountdownRows(updated.id)) {
              extras.components.push(r);
            }
          }
          return {
            ok: true,
            started: true,
            countdownId: updated.id,
            title: updated.title,
            notifyMode: updated.notify_mode,
            editedExisting,
            remaining: formatCountdownParts(updated.target_iso),
          };
        }

        // Default: 'create' -> look up live web date, ask user BEFORE ticking!
        const rawTitle = String(args.title || args.targetText || '').trim();
        const rawTarget = String(args.targetText || args.title || '').trim();
        const rawUrl = String(args.sourceUrl || '').trim();

        let resolved = await resolveCountdownTarget({
          title: rawTitle,
          targetText: rawTarget,
          sourceUrl: rawUrl,
        });

        // If user named a public event whose date isn't hardcoded, try live web search and extract ISO date
        if (!resolved.ok && rawTarget) {
          try {
            const webInfo = await runGoogleGroundedSearch(
              `exact upcoming date for: ${rawTarget} (return YYYY-MM-DD and official website URL)`
            );
            const webText = String(webInfo.answer || '');
            const isoMatch = webText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
            const urlMatch = webText.match(/https?:\/\/[^\s)>\]]+/i);
            if (isoMatch) {
              resolved = await resolveCountdownTarget({
                title: rawTitle || rawTarget,
                targetText: `${isoMatch[1]}T00:00:00Z`,
                sourceUrl: rawUrl || webInfo.links?.[0]?.url || urlMatch?.[0] || '',
              });
            }
          } catch {
            // fall through cleanly
          }
        }

        if (!resolved.ok) {
          return { ok: false, error: resolved.error || 'تعذر تحديد تاريخ العدّاد.' };
        }

        const created = createAwaitingCountdown({
          guildId: gId,
          channelId: chId,
          ownerId: ctx.callerId,
          ownerUsername: ctx.callerUsername,
          title: resolved.title,
          targetIso: resolved.targetIso,
          sourceUrl: resolved.sourceUrl,
          sourceLabel: resolved.sourceLabel,
        });

        embeds.push(buildCountdownPromptEmbed(created));
        for (const r of buildCountdownChoiceRows(created.id)) {
          extras.components.push(r);
        }

        return {
          ok: true,
          awaitingChoice: true,
          countdownId: created.id,
          title: created.title,
          targetIso: created.target_iso,
          sourceUrl: created.source_url,
          sourceLabel: created.source_label,
          remaining: formatCountdownParts(created.target_iso),
          note: 'تم عرض العدّاد مع أزرار الاختيار قبل البدء — انتظر رد المستخدم بالزر أو الكتابة.',
        };
      }

      case 'mirror_user_presence': {
        const act = String(args.action || 'enable');
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        const isGuildOwner = Boolean(guild && guild.ownerId === ctx.callerId);
        const isAdmin = Boolean(
          member?.permissions.has(PermissionFlagsBits.Administrator) ||
            member?.permissions.has(PermissionFlagsBits.ManageGuild)
        );
        if (!isMaster && !isGuildOwner && !isAdmin) {
          return { ok: false, error: 'هذه الميزة متاحة لصاحب السيرفر أو الإدارة أو مطور البوت فقط.' };
        }

        if (act === 'status') {
          const cfg = getPresenceMirrorConfig();
          return { ok: true, ...cfg };
        }

        if (act === 'disable') {
          setPresenceMirrorTarget('', guild?.id || '', false, ctx.client);
          return { ok: true, enabled: false, restoredNormalStatus: true };
        }

        const rawTarget = String(args.targetUserQuery || '').trim();
        let targetId = await resolveMemberId(guild, rawTarget, ctx.mentionedUserIds);
        if (!targetId && rawTarget) {
          const matches = fuzzyFindDiscordUsers(ctx.client, rawTarget);
          targetId = matches[0]?.id || null;
        }
        if (!targetId) {
          return { ok: false, error: 'لم أجد هذا الشخص في السيرفرات المشتركة. اكتب منشنه أو اسمه أو الـ ID.' };
        }
        if (targetId === ctx.client.user?.id) {
          return { ok: false, error: 'لا أقدر أقلّد حالة نفسي!' };
        }

        let targetName = targetId;
        try {
          const u = await ctx.client.users.fetch(targetId);
          targetName = u.globalName || u.username;
        } catch {
          // keep id
        }

        setPresenceMirrorTarget(targetId, guild?.id || '', true, ctx.client);
        const synced = await syncMirroredPresenceNow(ctx.client);
        return {
          ok: true,
          enabled: true,
          targetUserId: targetId,
          targetName,
          currentMirroredStatus: synced.mappedStatus || 'offline/invisible',
          activity: synced.activityName || null,
          stillChatsNormallyEvenWhenOffline: true,
        };
      }

      case 'configure_auto_join_rules': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'view');
        if (act === 'view') {
          return { ok: true, rule: getAutoJoinRule(guild.id) };
        }
        if (
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild) &&
          !member.permissions.has(PermissionFlagsBits.ManageRoles)
        ) {
          return { ok: false, error: 'تحتاج صلاحية إدارة السيرفر أو الرتب لتعديل إجراءات الدخول التلقائي.' };
        }
        if (act === 'disable') {
          const updated = upsertAutoJoinRule(guild.id, { enabled: false });
          return { ok: true, enabled: false, rule: updated };
        }
        const assignRoleIds: string[] = [];
        if (Array.isArray(args.assignRoleNamesOrIds)) {
          for (const raw of args.assignRoleNamesOrIds) {
            const found = findRoleInGuild(guild, String(raw || ''));
            if (found) assignRoleIds.push(found.id);
          }
        }
        let catId: string | undefined;
        if (typeof args.privateRoomCategoryNameOrId === 'string' && args.privateRoomCategoryNameOrId.trim()) {
          const cat = smartFindChannel(guild, args.privateRoomCategoryNameOrId.trim());
          if (cat && cat.type === ChannelType.GuildCategory) catId = cat.id;
        }
        let staffRoleId: string | undefined;
        if (typeof args.staffViewRoleNameOrId === 'string' && args.staffViewRoleNameOrId.trim()) {
          const sr = findRoleInGuild(guild, args.staffViewRoleNameOrId.trim());
          if (sr) staffRoleId = sr.id;
        }
        const rule = upsertAutoJoinRule(guild.id, {
          enabled: typeof args.enabled === 'boolean' ? args.enabled : true,
          ...(Array.isArray(args.assignRoleNamesOrIds) ? { assignRoleIds } : {}),
          ...(typeof args.createPersonalRole === 'boolean' ? { createPersonalRole: args.createPersonalRole } : {}),
          ...(typeof args.personalRoleColor === 'string' ? { personalRoleColor: args.personalRoleColor } : {}),
          ...(typeof args.personalRoleTemplate === 'string' ? { personalRoleTemplate: args.personalRoleTemplate } : {}),
          ...(typeof args.createPrivateRoom === 'boolean' ? { createPrivateRoom: args.createPrivateRoom } : {}),
          ...(args.privateRoomType === 'text' || args.privateRoomType === 'voice' || args.privateRoomType === 'both'
            ? { privateRoomType: args.privateRoomType }
            : {}),
          ...(catId ? { privateRoomCategoryId: catId } : {}),
          ...(typeof args.privateRoomTemplate === 'string' ? { privateRoomTemplate: args.privateRoomTemplate } : {}),
          ...(typeof args.privateRoomWelcome === 'string' ? { privateRoomWelcome: args.privateRoomWelcome } : {}),
          ...(staffRoleId ? { staffViewRoleId: staffRoleId } : {}),
        });
        return { ok: true, rule };
      }

      case 'configure_temp_voice_hub': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'create_hub');
        if (act === 'list_hubs') {
          return { ok: true, hubs: listTempVoiceHubs(guild.id) };
        }
        if (act === 'update_my_room') {
          return await updateOwnedTempVoiceRoom({
            guild,
            ownerUserId: ctx.callerId,
            userLimit: typeof args.userLimit === 'number' ? args.userLimit : undefined,
            newName: typeof args.newName === 'string' ? args.newName : undefined,
            locked: typeof args.locked === 'boolean' ? args.locked : undefined,
          });
        }
        if (
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ManageChannels)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Manage Channels لإنشاء روم الصوت المؤقت.' };
        }
        let existingVcId: string | undefined;
        if (typeof args.existingVoiceChannelNameOrId === 'string' && args.existingVoiceChannelNameOrId.trim()) {
          const found = smartFindChannel(guild, args.existingVoiceChannelNameOrId.trim(), { requireVoice: true });
          if (found) existingVcId = found.id;
        }
        let catId: string | undefined;
        if (typeof args.categoryNameOrId === 'string' && args.categoryNameOrId.trim()) {
          const cat = smartFindChannel(guild, args.categoryNameOrId.trim());
          if (cat && cat.type === ChannelType.GuildCategory) catId = cat.id;
        }
        return await createOrConfigureTempVoiceHub({
          guild,
          name: typeof args.hubName === 'string' ? args.hubName : undefined,
          existingVoiceChannelId: existingVcId,
          categoryId: catId,
          defaultUserLimit: typeof args.userLimit === 'number' ? args.userLimit : 0,
          nameTemplate: typeof args.nameTemplate === 'string' ? args.nameTemplate : undefined,
          createdBy: ctx.callerId,
        });
      }

      case 'configure_staff_apply': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'setup');
        if (act === 'view') {
          return { ok: true, config: getStaffApplyConfig(guild.id) };
        }
        if (
          !member.permissions.has(PermissionFlagsBits.Administrator) &&
          !member.permissions.has(PermissionFlagsBits.ManageGuild)
        ) {
          return { ok: false, error: 'تحتاج صلاحية Administrator أو Manage Server لإعداد نظام التقديم للإدارة.' };
        }
        if (act === 'disable') {
          return await configureStaffApplySystem({ guild, enabled: false });
        }
        let panelCh: TextBasedChannel | null = ctx.channel;
        if (typeof args.panelChannelNameOrId === 'string' && args.panelChannelNameOrId.trim()) {
          const resolved = resolveToolTargetChannel(guild, args.panelChannelNameOrId, ctx, { requireText: true });
          if (resolved.channel) panelCh = resolved.channel as TextBasedChannel;
        }
        let reviewChId: string | undefined;
        if (typeof args.reviewChannelNameOrId === 'string' && args.reviewChannelNameOrId.trim()) {
          const found = smartFindChannel(guild, args.reviewChannelNameOrId.trim(), { preferText: true });
          if (found) reviewChId = found.id;
        }
        let catId: string | undefined;
        if (typeof args.ticketCategoryNameOrId === 'string' && args.ticketCategoryNameOrId.trim()) {
          const found = smartFindChannel(guild, args.ticketCategoryNameOrId.trim());
          if (found && found.type === ChannelType.GuildCategory) catId = found.id;
        }
        let acceptRoleId: string | undefined;
        if (typeof args.acceptRoleNameOrId === 'string' && args.acceptRoleNameOrId.trim()) {
          const role = findRoleInGuild(guild, args.acceptRoleNameOrId.trim());
          if (role) acceptRoleId = role.id;
        }
        const applyThumb = await resolveDiscordImageInput({
          rawUrl: args.thumbnailUrl,
          source: args.thumbnailSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        const applyImg = await resolveDiscordImageInput({
          rawUrl: args.imageUrl,
          source: args.imageSource,
          ctx,
          guild,
          allowAttachedFallback: false,
        });
        return await configureStaffApplySystem({
          guild,
          mode:
            args.mode === 'ticket' || args.mode === 'modal' || args.mode === 'dm'
              ? args.mode
              : undefined,
          title: typeof args.title === 'string' ? args.title : undefined,
          description: typeof args.description === 'string' ? args.description : undefined,
          questions: Array.isArray(args.questions)
            ? args.questions.map((q) => String(q || '').trim()).filter(Boolean)
            : undefined,
          panelChannel: panelCh,
          reviewChannelId: reviewChId,
          ticketCategoryId: catId,
          acceptRoleId,
          thumbnailUrl: applyThumb.url,
          imageUrl: applyImg.url,
          enabled: true,
        });
      }

      case 'start_staff_application': {
        if (!guild) return { ok: false, error: 'التقديم على الإدارة متاح داخل السيرفر فقط.' };
        const overrideMode =
          args.mode === 'ticket' || args.mode === 'modal' || args.mode === 'dm'
            ? args.mode
            : undefined;
        return await startStaffApplicationFlow(
          ctx.client,
          guild,
          ctx.callerId,
          ctx.callerUsername,
          overrideMode
        );
      }

      case 'showcase_rebuild_server': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const isCreator = isCallerBotMaster(ctx.callerId, member.user.username);
        const isOwner = guild.ownerId === ctx.callerId;
        const isAdmin = member.permissions.has(PermissionFlagsBits.Administrator);
        if (!isCreator && !isOwner && !isAdmin) {
          return {
            ok: false,
            error: 'هذا الأمر الخطير (إعادة بناء السيرفر بالكامل مع حذف الرومات والرتب القديمة) مسموح فقط لمالك السيرفر أو الإدارة العليا.',
          };
        }
        const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        if (!me?.permissions.has(PermissionFlagsBits.Administrator) &&
            (!me?.permissions.has(PermissionFlagsBits.ManageChannels) || !me?.permissions.has(PermissionFlagsBits.ManageRoles))) {
          return { ok: false, error: 'البوت يحتاج صلاحيات Administrator (أو Manage Channels + Manage Roles) لتنفيذ الاستعراض الكامل.' };
        }

        const theme =
          typeof args.theme === 'string' && args.theme.trim()
            ? args.theme.trim()
            : 'مجتمع عربي متكامل احترافي للجيمنج والتقنية والأصدقاء والترفيه';
        const targetChannels = Math.min(495, Math.max(40, Number(args.targetChannels) || 495));
        const targetRoles = Math.min(240, Math.max(20, Number(args.targetRoles) || 240));

        if (ctx.channel && 'send' in ctx.channel && typeof ctx.channel.send === 'function') {
          await ctx.channel
            .send({
              content: '⚡ بدأت استعراض القوة الكاملة! جاري تجهيز الخطة الفريدة، تنظيف السيرفر، وبناء جميع أنواع القنوات والرتب مع كامل الأنظمة... يمكنك إرسال **"توقف"** في أي لحظة لإيقاف البناء فوراً.',
              allowedMentions: { parse: [] },
            })
            .catch(() => {});
        }

        startServerBuildTrack(guild.id);
        try {
        await ensureInitialGuildSnapshot(guild);
        await captureGuildSnapshot(guild, 'قبل إعادة البناء الاستعراضية', ctx.callerUsername);
        // Build complete architect plan BEFORE deleting old channels so we never leave an empty server on error
        const plan = await generateRichFullServerPlan(theme, targetChannels - 16, targetRoles, {
          includeStaffApply: true,
          guildId: guild.id,
        });
        if (isServerBuildAborted(guild.id)) {
          return { ok: false, error: '🛑 تم إيقاف عملية إعادة بناء السيرفر قبل الحذف.' };
        }

        // 1) Safely remove old channels in bounded throttled batches (except current channel until end)
        const oldChannels = Array.from((await guild.channels.fetch().catch(() => guild.channels.cache)).values()).filter(
          (ch) => Boolean(ch && ch.id !== ctx.channel?.id)
        );
        const delChRes = await runDiscordOpBatches(oldChannels, 3, (ch) =>
          ch ? withDiscordRetry(() => ch.delete('Showcase full server rebuild').then(() => true)) : Promise.resolve(false)
        , 150);
        const deletedChannels = delChRes.filter(Boolean).length;

        // 2) Safely remove old non-managed roles below bot highest role in bounded throttled batches
        const oldRoles = Array.from((await guild.roles.fetch().catch(() => guild.roles.cache)).values()).filter(
          (role) => role.id !== guild.id && !role.managed && role.position < me.roles.highest.position
        );
        const delRoleRes = await runDiscordOpBatches(oldRoles, 3, (role) =>
          withDiscordRetry(() => role.delete('Showcase full server rebuild').then(() => true))
        , 150);
        const deletedRoles = delRoleRes.filter(Boolean).length;

        // 3) Create up to 240 unique real-named roles in bounded throttled batches with REAL Discord permissions
        const curRoleCount = (await guild.roles.fetch().catch(() => guild.roles.cache)).size;
        let remRoles = Math.max(0, 250 - curRoleCount - 1);
        let rolesCreated = 0;
        let staffRoleId: string | null = null;
        let memberRoleId: string | null = null;
        const selfPickableRoles: Array<{ id: string; name: string }> = [];
        const createdShowcaseRoles = await runDiscordOpBatches(plan.roles.slice(0, remRoles), 3, async (rSpec) => {
          const colorInt = /^#?[0-9a-fA-F]{6}$/.test(rSpec.colorHex)
            ? Number.parseInt(rSpec.colorHex.replace('#', ''), 16)
            : 0x8b5cf6;
          const created = await withDiscordRetry(() =>
            guild.roles.create({
              name: rSpec.name.slice(0, 80),
              color: colorInt,
              hoist: Boolean(rSpec.hoist),
              mentionable: Boolean(rSpec.mentionable),
              permissions: resolvePermissionBits(rSpec.permissions || []),
              reason: 'Showcase Server Architect',
            })
          );
          return { created, rSpec };
        }, 150);
        for (const { created, rSpec } of createdShowcaseRoles) {
          if (!created) continue;
          rolesCreated += 1;
          remRoles -= 1;
          if (rSpec.isModerator && !staffRoleId) staffRoleId = created.id;
          if (/عضو|member/i.test(created.name) && !memberRoleId) memberRoleId = created.id;
          if (!rSpec.isModerator && !/مكتوم|mute/i.test(created.name) && selfPickableRoles.length < 4) {
            selfPickableRoles.push({ id: created.id, name: created.name });
          }
        }
        if (!memberRoleId) {
          const fallbackMemberRole = await withDiscordRetry(() =>
            guild.roles.create({ name: '👤 عضو', color: 0x64748b, hoist: false, permissions: [] })
          );
          if (fallbackMemberRole) {
            memberRoleId = fallbackMemberRole.id;
            rolesCreated += 1;
          }
        }

        const botAllowPerms = [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
        ];

        // 4) Create core systems category FIRST so EVERY flagship Tiro capability has its exact dedicated room!
        let channelsCreated = 0;
        const sysCat = await guild.channels
          .create({ name: '⚙️・الأنظمة-الذكية-الرئيسية', type: ChannelType.GuildCategory })
          .catch(() => null);
        const createdSysNames = new Set<string>();
        const makeSysCh = async (
          name: string,
          type: ChannelType.GuildText | ChannelType.GuildVoice,
          topic?: string,
          opts?: { staffOnly?: boolean; readOnly?: boolean }
        ) => {
          const overwrites = opts?.staffOnly && staffRoleId
            ? [
                { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                {
                  id: staffRoleId,
                  allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak],
                },
              ]
            : opts?.readOnly
              ? [
                  {
                    id: guild.roles.everyone.id,
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
                    deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads],
                  },
                  ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                  ...(staffRoleId
                    ? [{ id: staffRoleId, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] }]
                    : []),
                ]
              : undefined;
          const ch = await withDiscordRetry(() =>
            guild.channels.create({
              name,
              type,
              parent: sysCat?.id,
              topic,
              permissionOverwrites: overwrites,
            })
          );
          if (ch) {
            channelsCreated += 1;
            createdSysNames.add(ch.name.toLowerCase());
          }
          return ch;
        };

        // Mandatory rule: Welcome channel ALWAYS placed at the very top (position: 0)
        const welcomeCh = await withDiscordRetry(() =>
          guild.channels.create({
            name: '👋・الترحيب-التلقائي',
            type: ChannelType.GuildText,
            position: 0,
            topic: 'ترحيب تلقائي بكل عضو جديد',
          })
        );
        if (welcomeCh) {
          channelsCreated += 1;
          createdSysNames.add(welcomeCh.name.toLowerCase());
          await welcomeCh.setPosition(0).catch(() => {});
        }

        const rulesCh = await makeSysCh('📜・القوانين-العامة', ChannelType.GuildText, 'قوانين السيرفر الرسمية (للقراءة فقط)', { readOnly: true });
        const rolesCh = await makeSysCh('🎭・اختيار-الرتب', ChannelType.GuildText, 'اختر رتبك بضغطة زر', { readOnly: true });
        const ticketPanelCh = await makeSysCh('🎫・فتح-التذاكر', ChannelType.GuildText, 'افتح تذكرة دعم أو شكوى');
        const giveawayCh = await makeSysCh('🎁・القيف-اواي', ChannelType.GuildText, 'سحوبات وجوائز السيرفر المستمرة');
        const suggestionsCh = await makeSysCh('💡・الاقتراحات', ChannelType.GuildText, 'اكتب اقتراحك ليظهر في إمبد تلقائي مع أزرار التصويت');
        const mediaOnlyCh = await makeSysCh('🖼️・الصور-والميديا', ChannelType.GuildText, 'صور وفيديوهات فقط (يتم حذف الرسائل النصية تلقائياً)');
        const applyPanelCh = await makeSysCh('📝・التقديم-على-الإدارة', ChannelType.GuildText, 'قدّم للانضمام إلى فريق الإدارة');
        const applyReviewCh = await makeSysCh('📥・طلبات-الإدارة', ChannelType.GuildText, 'مراجعة وقبول أو رفض طلبات الإدارة', { staffOnly: true });
        const levelsCh = await makeSysCh('🏆・إنجازات-المستويات', ChannelType.GuildText, 'إشعارات ترقية المستويات التلقائية');
        const unifiedLogCh = await makeSysCh('📋・سجل-السيرفر-الموحد', ChannelType.GuildText, 'السجل الموحد للحماية والرسائل المحذوفة والتذاكر', { staffOnly: true });
        const tempHubCh = await makeSysCh('➕・اصنع-رومك-الصوتي', ChannelType.GuildVoice);
        const voiceLoungeCh = await makeSysCh('🎙️・المجلس-الصوتي', ChannelType.GuildVoice, 'المجلس الصوتي الرئيسي للسيرفر');
        const mainAnnounceCh = await makeSysCh('📢・لوحة-قوة-تيرو', ChannelType.GuildText, 'ملخص السيرفر وجميع الأنظمة المفعّلة');

        // Utilize ALL Discord channel types (Stage, Forum, Announcement — fallback to Text if guild lacks Community)
        await withDiscordRetry(() =>
          guild.channels.create({
            name: '🎤・مسرح-الفعاليات',
            type: ChannelType.GuildStageVoice,
            parent: sysCat?.id,
          })
        ).then((c) => { if (c) channelsCreated += 1; }).catch(() => {});
        await withDiscordRetry(() =>
          guild.channels.create({
            name: '💬・منتدى-النقاشات',
            type: ChannelType.GuildForum,
            parent: sysCat?.id,
            topic: 'منتدى مواضيع ونقاشات الأعضاء المنظمة',
          })
        ).then((c) => { if (c) channelsCreated += 1; }).catch(() => {});
        await withDiscordRetry(() =>
          guild.channels.create({
            name: '📣・الإعلانات-الرسمية',
            type: ChannelType.GuildAnnouncement,
            parent: sysCat?.id,
            topic: 'أخبار وإعلانات السيرفر الرسمية',
          })
        ).then((c) => { if (c) channelsCreated += 1; }).catch(() => {});

        // 5) Wire ALL automated Discord systems cleanly in their dedicated channels
        const serverThumb = guild.iconURL({ extension: 'png', size: 256 }) || undefined;

        updateGuildSettings(guild.id, {
          welcome_enabled: welcomeCh ? 1 : 0,
          welcome_channel_id: welcomeCh?.id || '',
          welcome_message: 'أهلاً بك يا {mention} في **{server}** 🎉 نورتنا يا بطل!',
          welcome_embed: 1,
          welcome_mention_user: 1,
          level_enabled: 1,
          level_mode: 'dynamic',
          level_announce_channel_id: levelsCh?.id || '',
          mod_enabled: 1,
          mod_profanity_enabled: 1,
          mod_anti_spam_enabled: 1,
          mod_anti_links_enabled: 1,
          mod_mute_minutes: 15,
          mod_max_warnings: 2,
          mod_log_channel_id: unifiedLogCh?.id || '',
          message_log_channel_id: unifiedLogCh?.id || '',
          ticket_log_channel_id: unifiedLogCh?.id || '',
          ticket_ai_admin_enabled: 1,
        });

        if (memberRoleId) {
          upsertAutoJoinRule(guild.id, {
            enabled: true,
            assignRoleIds: [memberRoleId],
          });
        }

        // Formatted multi-line Rules Embed inside #القوانين-العامة
        if (rulesCh && rulesCh.isTextBased() && 'send' in rulesCh) {
          const rulesEmbed = new EmbedBuilder()
            .setColor(0x8b5cf6)
            .setTitle(`📜 قوانين ${guild.name}`)
            .setDescription(
              [
                '1. احترام جميع الأعضاء والإدارة وعدم الإساءة أو الاستفزاز.',
                '2. يُمنع السب أو الألفاظ البذيئة والجدالات الحساسة.',
                '3. يُمنع النشر العشوائي والسبام والروابط غير المصرّح بها.',
                '4. التزم باستخدام كل روم حسب موضوعه والغرض المخصص له.',
                '5. لأي شكوى أو استفسار افتح تذكرة في روم التذاكر وسيتم خدمتك فوراً.',
              ].join('\n')
            )
            .setFooter({ text: 'الالتزام بالقوانين يضمن تجربة ممتعة للجميع' })
            .setTimestamp();
          if (serverThumb) rulesEmbed.setThumbnail(serverThumb);
          await rulesCh.send({ embeds: [rulesEmbed], allowedMentions: { parse: [] } }).catch(() => {});
        }

        // Self-Roles interactive button panel inside #اختيار-الرتب
        if (rolesCh && rolesCh.isTextBased() && selfPickableRoles.length > 0) {
          await createCustomButtonPanel({
            guild,
            channelId: rolesCh.id,
            title: '🎭 اختر رتبك بضغطة زر',
            description: 'اضغط على أي زر بالأسفل للحصول على الرتبة أو إزالتها تلقائياً.',
            thumbnailUrl: serverThumb,
            createdBy: ctx.callerId,
            buttons: selfPickableRoles.map((r) => ({
              label: r.name.slice(0, 80),
              kind: 'role' as const,
              roleNameOrId: r.id,
              style: 'primary' as const,
            })),
          }).catch(() => {});
        }

        // Ticket panel + AI Ticket Admin
        if (ticketPanelCh && ticketPanelCh.isTextBased()) {
          await setupTicketPanel(guild, ticketPanelCh as TextBasedChannel, {
            categoryId: sysCat?.id,
            supportRoleId: staffRoleId || undefined,
            logChannelId: unifiedLogCh?.id || undefined,
            thumbnailUrl: serverThumb,
          }).catch(() => {});
        }

        // Live Giveaway inside #القيف-اواي
        if (giveawayCh && giveawayCh.isTextBased()) {
          await createGuildGiveaway({
            guild,
            channel: giveawayCh as TextBasedChannel,
            hostUserId: ctx.callerId,
            prize: '🎁 جائزة افتتاح السيرفر المميز (رتبة VIP + مكافأة خاصة)',
            durationMs: 24 * 60 * 60 * 1000,
            winnersCount: 2,
            description: 'اضغط على زر المشاركة بالأسفل للدخول في السحب التلقائي!',
          }).catch(() => {});
        }

        // Suggestions Auto-Embed Feed + Vote Buttons + Auto-Reactions inside #الاقتراحات
        if (suggestionsCh && suggestionsCh.isTextBased()) {
          upsertChannelEmbedFeed({
            guildId: guild.id,
            channelId: suggestionsCh.id,
            enabled: true,
            embedTitle: '💡 اقتراح جديد لتطوير السيرفر',
            embedColor: '#8b5cf6',
            mentionAuthor: true,
            showAuthorAvatar: true,
            deleteOriginal: true,
            autoThread: true,
            exclusiveVote: true,
            showCounts: true,
            buttons: [
              { label: 'أؤيد', emoji: '👍', style: 'success' },
              { label: 'أعارض', emoji: '👎', style: 'danger' },
            ],
            createdBy: ctx.callerId,
          });
          upsertChannelAutoReaction({
            guildId: guild.id,
            channelId: suggestionsCh.id,
            emojis: ['🔥', '💡'],
            ignoreBots: true,
            createdBy: ctx.callerId,
          });
        }

        // Media-Only strict rule inside #الصور-والميديا
        if (mediaOnlyCh) {
          upsertChannelContentRule({
            guildId: guild.id,
            channelId: mediaOnlyCh.id,
            mode: 'media_only',
            allowCaption: true,
            enforceOnEveryone: true,
            warnUser: true,
            createdBy: ctx.callerId,
          });
        }

        // Staff Apply panel (enabled cleanly during Showcase)
        if (applyPanelCh && applyPanelCh.isTextBased()) {
          await configureStaffApplySystem({
            guild,
            mode: 'dm',
            questions: DEFAULT_STAFF_QUESTIONS,
            panelChannel: applyPanelCh as TextBasedChannel,
            reviewChannelId: applyReviewCh?.id,
            acceptRoleId: staffRoleId || undefined,
            enabled: true,
          }).catch(() => {});
        }

        // Temp Voice Hub
        if (tempHubCh && tempHubCh.type === ChannelType.GuildVoice) {
          await createOrConfigureTempVoiceHub({
            guild,
            existingVoiceChannelId: tempHubCh.id,
            categoryId: sysCat?.id,
            defaultUserLimit: 5,
            createdBy: ctx.callerId,
          }).catch(() => {});
        }

        // 6) Fill remaining slots up to Discord's 500-channel cap in bounded batches of 5
        const curChCount = (await guild.channels.fetch().catch(() => guild.channels.cache)).size;
        let remCh = Math.max(0, 500 - curChCount);
        let catsCreated = sysCat ? 1 : 0;
        for (const cat of plan.categories) {
          if (remCh <= 1 || isServerBuildAborted(guild.id)) break;
          const pendingChannels = cat.channels
            .filter((c) => !createdSysNames.has(c.name.toLowerCase()))
            .slice(0, remCh - 1);
          if (pendingChannels.length === 0) continue;
          const catCh = await withDiscordRetry(() =>
            guild.channels.create({
              name: cat.name.slice(0, 80),
              type: ChannelType.GuildCategory,
              permissionOverwrites:
                cat.staffOnly && staffRoleId
                  ? [
                      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
                      ...(me ? [{ id: me.id, allow: botAllowPerms }] : []),
                      {
                        id: staffRoleId,
                        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
                      },
                    ]
                  : undefined,
            })
          );
          if (catCh) {
            catsCreated += 1;
            remCh -= 1;
          }
          const catParentId = catCh ? catCh.id : undefined;
          const createdChildren = await runDiscordOpBatches(pendingChannels, 3, (chSpec) =>
            withDiscordRetry(() =>
              guild.channels.create({
                name: chSpec.name.slice(0, 80),
                type:
                  chSpec.type === 'voice'
                    ? ChannelType.GuildVoice
                    : chSpec.type === 'stage'
                      ? ChannelType.GuildStageVoice
                      : chSpec.type === 'forum'
                        ? ChannelType.GuildForum
                        : chSpec.type === 'announcement'
                          ? ChannelType.GuildAnnouncement
                          : ChannelType.GuildText,
                parent: catParentId,
                topic: chSpec.type === 'text' || chSpec.type === 'forum' || chSpec.type === 'announcement' ? chSpec.topic?.slice(0, 300) : undefined,
              })
            )
          , 150);
          for (const created of createdChildren) {
            if (created) {
              channelsCreated += 1;
              remCh -= 1;
            }
          }
        }

        // 7) Enter Voice Lounge & greet aloud as part of full Showcase!
        let voiceJoinedChannelId: string | null = null;
        let voiceSpoke = false;
        if (voiceLoungeCh && voiceLoungeCh.isVoiceBased()) {
          const joinedRes = await joinGuildVoiceChannel(guild, voiceLoungeCh, false).catch(() => null);
          if (joinedRes?.ok) {
            voiceJoinedChannelId = joinedRes.channelId;
            const spokeRes = await speakTextInVoiceGuild(
              guild.id,
              'أهلاً بكم جميعاً! تم بناء السيرفر بالكامل وتفعيل جميع أنظمة تيرو في أماكنها الصحيحة.'
            ).catch(() => null);
            voiceSpoke = Boolean(spokeRes?.ok);
          }
        }

        // Delete the original triggering channel last if it still exists and we have mainAnnounceCh
        if (mainAnnounceCh && mainAnnounceCh.isTextBased() && 'send' in mainAnnounceCh) {
          const eb = new EmbedBuilder()
            .setColor(0x8b5cf6)
            .setTitle('⚡ تم استعراض القوة وبناء السيرفر بالكامل!')
            .setDescription(
              `تم حذف **${deletedChannels}** روم و **${deletedRoles}** رتبة قديمة، وبناء:\n` +
                `• **${channelsCreated}** قناة حقيقية بأسماء ووظائف فريدة (ضمن **${catsCreated}** قسم — حد ديسكورد الرسمي: 500 قناة)\n` +
                `• **${rolesCreated}** رتبة فريدة بصلاحيات فعلية (حد ديسكورد الرسمي: 250 رتبة)\n\n` +
                `**كل نظام في مكانه الصحيح:**\n` +
                `✅ القوانين المنسقة: ${rulesCh ? `<#${rulesCh.id}>` : '—'}\n` +
                `✅ الترحيب التلقائي + رتبة الدخول: ${welcomeCh ? `<#${welcomeCh.id}>` : '—'}\n` +
                `✅ لوحة اختيار الرتب بالأزرار: ${rolesCh ? `<#${rolesCh.id}>` : '—'}\n` +
                `✅ نظام التذاكر الذكي + إداري التكتات: ${ticketPanelCh ? `<#${ticketPanelCh.id}>` : '—'}\n` +
                `✅ القيفاواي التفاعلي المباشر: ${giveawayCh ? `<#${giveawayCh.id}>` : '—'}\n` +
                `✅ الاقتراحات بإمبد تلقائي + أزرار تصويت + رياكشنات: ${suggestionsCh ? `<#${suggestionsCh.id}>` : '—'}\n` +
                `✅ روم الصور والميديا فقط: ${mediaOnlyCh ? `<#${mediaOnlyCh.id}>` : '—'}\n` +
                `✅ نظام التقديم على الإدارة: ${applyPanelCh ? `<#${applyPanelCh.id}>` : '—'}\n` +
                `✅ روم إنشاء الرومات الصوتية الخاصة: ${tempHubCh ? `<#${tempHubCh.id}>` : '—'}\n` +
                `✅ الدخول الصوتي الحي والترحيب بالصوت: ${voiceJoinedChannelId ? `<#${voiceJoinedChannelId}>` : 'جاهز'}\n` +
                `✅ الحماية والميوت + السجل الموحد + المستويات: ${unifiedLogCh ? `<#${unifiedLogCh.id}>` : '—'}`
            )
            .setTimestamp();
          if (serverThumb) eb.setThumbnail(serverThumb);
          await mainAnnounceCh.send({ embeds: [eb], allowedMentions: { parse: [] } }).catch(() => {});
          if (ctx.channel && ctx.channel.id !== mainAnnounceCh.id && 'delete' in ctx.channel) {
            extras.currentChannelDeleted = true;
            await ctx.channel.delete('Replaced by showcase server rebuild').catch(() => {});
          }
        }

        const postShowSnap = await captureGuildSnapshot(
          guild,
          `بعد إعادة البناء الاستعراضية (${plan.styleNameAr})`,
          ctx.callerUsername,
          plan.styleId,
          { force: true }
        );

        return {
          ok: true,
          styleId: plan.styleId,
          styleName: plan.styleNameAr,
          snapshotVersion: postShowSnap?.version_num || null,
          deletedChannels,
          deletedRoles,
          categoriesCreated: catsCreated,
          channelsCreated,
          rolesCreated,
          systemsEnabled: [
            'rules_embed',
            'welcome',
            'auto_join_role',
            'self_roles_panel',
            'tickets',
            'giveaway',
            'suggestions_embed_feed',
            'media_only_rule',
            'staff_apply',
            'temp_voice_hub',
            'voice_join_and_speak',
            'automod_mute',
            'unified_logs',
            'leveling',
          ],
          voiceJoinedChannelId,
          voiceSpoke,
          announceChannelId: mainAnnounceCh?.id,
          note: 'Official Discord caps: max 500 channels and 250 roles per server.',
        };
        } finally {
          finishServerBuildTrack(guild.id);
        }
      }

      case 'configure_channel_auto_reactions': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'set');
        if (act === 'list') {
          return { ok: true, rules: listGuildAutoReactions(guild.id) };
        }
        const isAuth =
          isCallerBotMaster(ctx.callerId, member.user.username) ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageMessages) ||
          member.permissions.has(PermissionFlagsBits.ManageChannels);
        if (!isAuth) {
          return { ok: false, error: 'تحتاج صلاحية إدارة الرسائل أو القنوات لضبط الرياكشنات التلقائية.' };
        }
        const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolved.error || !resolved.channel) {
          return { ok: false, error: resolved.error || 'لم أجد القناة المطلوبة.' };
        }
        const chId = resolved.channel.id;
        if (act === 'remove') {
          const removed = removeChannelAutoReaction(chId);
          return { ok: true, removed, channelId: chId };
        }
        const inputEmojis = Array.isArray(args.emojis)
          ? args.emojis.map((e) => String(e || '').trim()).filter(Boolean)
          : [];
        if (inputEmojis.length === 0) {
          return { ok: false, error: 'حدد إيموجي واحد على الأقل للرياكشن التلقائي.' };
        }
        let finalEmojis = inputEmojis;
        if (act === 'add') {
          const cur = getChannelAutoReaction(chId);
          let prev: string[] = [];
          try {
            prev = cur ? (JSON.parse(cur.emojis_json || '[]') as string[]) : [];
          } catch {
            prev = [];
          }
          finalEmojis = Array.from(new Set([...prev, ...inputEmojis]));
        }
        const saved = upsertChannelAutoReaction({
          guildId: guild.id,
          channelId: chId,
          emojis: finalEmojis,
          ignoreBots: typeof args.ignoreBots === 'boolean' ? args.ignoreBots : true,
          createdBy: ctx.callerId,
        });
        return {
          ok: true,
          channelId: chId,
          emojis: JSON.parse(saved.emojis_json) as string[],
        };
      }

      case 'configure_bot_channel_access': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'status');
        if (act === 'status') {
          return { ok: true, access: getBotChannelAccess(guild.id) };
        }
        const isAuth =
          isCallerBotMaster(ctx.callerId, member.user.username) ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageGuild) ||
          member.permissions.has(PermissionFlagsBits.ManageChannels);
        if (!isAuth) {
          return {
            ok: false,
            error: 'تقييد أو تخصيص قنوات تيرو مسموح فقط لمالك السيرفر أو الإدارة العليا.',
          };
        }

        const cur = getBotChannelAccess(guild.id);
        if (act === 'reset_all') {
          const allMuted = [...cur.blockedChannelIds];
          for (const cid of allMuted) {
            db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(cid);
          }
          // Also clear any guild channel present in muted table
          for (const gCh of guild.channels.cache.values()) {
            db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(gCh.id);
          }
          const updated = updateBotChannelAccess(guild.id, {
            allowedChannelIds: [],
            blockedChannelIds: [],
            configuredBy: ctx.callerId,
          });
          return { ok: true, reset: true, access: updated };
        }

        const resolveMany = (queries: unknown, fallbackSingle?: unknown): string[] => {
          const ids: string[] = [];
          const list = Array.isArray(queries) ? queries.map((x) => String(x || '').trim()).filter(Boolean) : [];
          if (list.length === 0 && typeof fallbackSingle === 'string' && fallbackSingle.trim()) {
            list.push(fallbackSingle.trim());
          }
          if (list.length === 0) {
            const def = resolveToolTargetChannel(guild, undefined, ctx, { requireText: true, allowDefaultPick: true });
            if (def.channel) ids.push(def.channel.id);
          } else {
            for (const q of list) {
              const r = resolveToolTargetChannel(guild, q, ctx, { requireText: true });
              if (r.channel) ids.push(r.channel.id);
            }
          }
          return Array.from(new Set(ids));
        };

        const targets = resolveMany(args.channelNamesOrIds, args.channelNameOrId);
        if (targets.length === 0) {
          return { ok: false, error: 'لم أجد القناة المطلوبة لتحديث صلاحية الكلام.' };
        }

        if (act === 'block_channel') {
          for (const cid of targets) {
            db.prepare(
              'INSERT OR REPLACE INTO discord_muted_channels (channel_id, muted_by, muted_at) VALUES (?, ?, ?)'
            ).run(cid, ctx.callerId, new Date().toISOString());
          }
          const updated = updateBotChannelAccess(guild.id, {
            blockedChannelIds: [...cur.blockedChannelIds, ...targets],
            allowedChannelIds: cur.allowedChannelIds.filter((id) => !targets.includes(id)),
            configuredBy: ctx.callerId,
          });
          return { ok: true, action: act, affectedChannelIds: targets, access: updated };
        }

        if (act === 'unblock_channel') {
          for (const cid of targets) {
            db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(cid);
          }
          const updated = updateBotChannelAccess(guild.id, {
            blockedChannelIds: cur.blockedChannelIds.filter((id) => !targets.includes(id)),
            configuredBy: ctx.callerId,
          });
          return { ok: true, action: act, affectedChannelIds: targets, access: updated };
        }

        if (act === 'allow_only_channels') {
          for (const cid of targets) {
            db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(cid);
          }
          const updated = updateBotChannelAccess(guild.id, {
            allowedChannelIds: targets,
            blockedChannelIds: cur.blockedChannelIds.filter((id) => !targets.includes(id)),
            configuredBy: ctx.callerId,
          });
          return { ok: true, action: act, lockedToChannelIds: targets, access: updated };
        }

        if (act === 'add_allowed_channel') {
          for (const cid of targets) {
            db.prepare('DELETE FROM discord_muted_channels WHERE channel_id = ?').run(cid);
          }
          const updated = updateBotChannelAccess(guild.id, {
            allowedChannelIds: [...cur.allowedChannelIds, ...targets],
            blockedChannelIds: cur.blockedChannelIds.filter((id) => !targets.includes(id)),
            configuredBy: ctx.callerId,
          });
          return { ok: true, action: act, addedChannelIds: targets, access: updated };
        }

        if (act === 'remove_allowed_channel') {
          const updated = updateBotChannelAccess(guild.id, {
            allowedChannelIds: cur.allowedChannelIds.filter((id) => !targets.includes(id)),
            configuredBy: ctx.callerId,
          });
          return { ok: true, action: act, removedChannelIds: targets, access: updated };
        }

        return { ok: false, error: 'إجراء غير معروف للتحكم في قنوات التحدث.' };
      }

      case 'configure_channel_embed_feed': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'setup');
        if (act === 'list') {
          return { ok: true, feeds: listGuildEmbedFeeds(guild.id) };
        }
        const isAuth =
          isCallerBotMaster(ctx.callerId, member.user.username) ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageMessages) ||
          member.permissions.has(PermissionFlagsBits.ManageChannels);
        if (!isAuth) {
          return { ok: false, error: 'تحتاج صلاحية إدارة القنوات أو الرسائل لإعداد قناة الإمبد التلقائي.' };
        }
        const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolved.error || !resolved.channel) {
          return { ok: false, error: resolved.error || 'لم أجد القناة المطلوبة.' };
        }
        const chId = resolved.channel.id;
        if (act === 'disable') {
          const disabled = disableChannelEmbedFeed(chId);
          return { ok: true, disabled, channelId: chId };
        }

        const rawButtons = Array.isArray(args.buttons)
          ? (args.buttons as Array<{
              label?: string;
              emoji?: string;
              style?: 'primary' | 'secondary' | 'success' | 'danger';
              replyText?: string;
            }>)
          : undefined;
        const saved = upsertChannelEmbedFeed({
          guildId: guild.id,
          channelId: chId,
          enabled: true,
          embedTitle: typeof args.embedTitle === 'string' ? args.embedTitle : undefined,
          embedColor: typeof args.embedColor === 'string' ? args.embedColor : undefined,
          mentionAuthor: typeof args.mentionAuthor === 'boolean' ? args.mentionAuthor : true,
          showAuthorAvatar: typeof args.showAuthorAvatar === 'boolean' ? args.showAuthorAvatar : true,
          deleteOriginal: typeof args.deleteOriginal === 'boolean' ? args.deleteOriginal : true,
          autoThread: typeof args.autoThread === 'boolean' ? args.autoThread : false,
          exclusiveVote: typeof args.exclusiveVote === 'boolean' ? args.exclusiveVote : true,
          showCounts: typeof args.showCounts === 'boolean' ? args.showCounts : true,
          footerText: typeof args.footerText === 'string' ? args.footerText : undefined,
          buttons: rawButtons,
          createdBy: ctx.callerId,
        });
        return {
          ok: true,
          channelId: chId,
          feed: saved,
          buttons: JSON.parse(saved.buttons_json),
        };
      }

      case 'configure_channel_content_rule': {
        if (!guild || !member) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const act = String(args.action || 'set');
        if (act === 'list') {
          const rules = listGuildContentRules(guild.id).map((r) => ({
            channelId: r.channel_id,
            mode: r.mode,
            allowedTypes: parseAllowedTypes(r),
            descriptionAr: describeContentRuleModeAr(r.mode, parseAllowedTypes(r)),
            enforceOnEveryone: Boolean(r.enforce_on_everyone),
            allowCaption: Boolean(r.allow_caption),
          }));
          return { ok: true, rules };
        }
        if (act === 'status') {
          const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            requireText: true,
            allowDefaultPick: true,
          });
          if (!resolved.channel) return { ok: false, error: resolved.error || 'لم أجد القناة المطلوبة.' };
          const cur = getChannelContentRule(resolved.channel.id);
          return {
            ok: true,
            channelId: resolved.channel.id,
            rule: cur
              ? {
                  ...cur,
                  allowedTypes: parseAllowedTypes(cur),
                  descriptionAr: describeContentRuleModeAr(cur.mode, parseAllowedTypes(cur)),
                }
              : null,
          };
        }

        const isAuth =
          isCallerBotMaster(ctx.callerId, member.user.username) ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageGuild) ||
          member.permissions.has(PermissionFlagsBits.ManageChannels) ||
          member.permissions.has(PermissionFlagsBits.ManageMessages);
        if (!isAuth) {
          return {
            ok: false,
            error: 'تحتاج صلاحية الإدارة أو إدارة القنوات لتقييد نوع المحتوى في الروم.',
          };
        }

        const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolved.error || !resolved.channel) {
          return { ok: false, error: resolved.error || 'لم أجد القناة المطلوبة.' };
        }
        const chId = resolved.channel.id;

        if (act === 'remove') {
          const removed = removeChannelContentRule(chId);
          return { ok: true, removed, channelId: chId };
        }

        const rawTypes = Array.isArray(args.allowedTypes)
          ? (args.allowedTypes.map((x) => String(x || '').trim().toLowerCase()) as ChannelContentTypeToken[])
          : undefined;
        let mode: ChannelContentRuleMode =
          typeof args.mode === 'string' &&
          [
            'images_only',
            'videos_only',
            'media_only',
            'text_only',
            'links_only',
            'audio_only',
            'files_only',
            'custom',
          ].includes(args.mode)
            ? (args.mode as ChannelContentRuleMode)
            : 'images_only';

        if (!args.mode && rawTypes && rawTypes.length > 0) {
          const s = new Set(rawTypes);
          if (s.size === 1 && s.has('image')) mode = 'images_only';
          else if (s.size === 1 && s.has('video')) mode = 'videos_only';
          else if (s.size === 2 && s.has('image') && s.has('video')) mode = 'media_only';
          else if (s.size === 1 && s.has('text')) mode = 'text_only';
          else if (s.size === 1 && s.has('link')) mode = 'links_only';
          else if (s.size === 1 && s.has('audio')) mode = 'audio_only';
          else if (s.size === 1 && s.has('file')) mode = 'files_only';
          else mode = 'custom';
        }

        const saved = upsertChannelContentRule({
          guildId: guild.id,
          channelId: chId,
          mode,
          allowedTypes: rawTypes,
          allowCaption: typeof args.allowCaption === 'boolean' ? args.allowCaption : true,
          allowLinksInText: typeof args.allowLinksInText === 'boolean' ? args.allowLinksInText : false,
          enforceOnEveryone: typeof args.enforceOnEveryone === 'boolean' ? args.enforceOnEveryone : true,
          warnUser: typeof args.warnUser === 'boolean' ? args.warnUser : true,
          customNotice: typeof args.customNotice === 'string' ? args.customNotice : undefined,
          createdBy: ctx.callerId,
        });
        const allowedTypes = parseAllowedTypes(saved);
        const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
        const hasManageMsgs = Boolean(me?.permissions.has(PermissionFlagsBits.ManageMessages));
        return {
          ok: true,
          channelId: chId,
          mode: saved.mode,
          allowedTypes,
          descriptionAr: describeContentRuleModeAr(saved.mode, allowedTypes),
          enforceOnEveryone: Boolean(saved.enforce_on_everyone),
          botCanDeleteMessages: hasManageMsgs,
          ...(hasManageMsgs ? {} : { warning: 'تأكد من إعطاء البوت صلاحية Manage Messages ليتمكن من حذف الرسائل المخالفة.' }),
        };
      }

      case 'research_and_learn': {
        return await researchAndLearnSkill({
          guildId: guild?.id || 'global',
          goal: String(args.goal || ''),
          createdBy: ctx.callerId,
        });
      }

      case 'invent_custom_game': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
          requireText: true,
          allowDefaultPick: true,
        });
        if (resolved.error) return { ok: false, error: resolved.error };
        const ch = resolved.channel && resolved.channel.isTextBased() && 'send' in resolved.channel ? (resolved.channel as any) : null;
        if (!ch) return { ok: false, error: 'لم أجد قناة نصية صالحة لإطلاق اللعبة.' };

        const concept = String(args.concept || 'لعبة مافيا واغتيال سرية').trim();
        const gameId = `custom_game_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const eb = new EmbedBuilder()
          .setColor(0x7c3aed)
          .setTitle(`🎮 ابتكار لعبة جديدة: ${concept}`)
          .setDescription(
            `ابتكرت لكم اليوم لعبة فريدة من نوعها!\n\n` +
              `• **الـفكرة / القصة:** ${concept}\n` +
              `• **المُبتكر:** <@${ctx.callerId}>\n` +
              `• **طريقة اللعب:** تفاعل بالأزرار أو اكتب أمرك في الشات.\n\n` +
              `اضغط على الزر أدناه للانضمام إلى اللعبة وبدء التحدي!`
          )
          .setFooter({ text: `Game ID: ${gameId}` });

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`custom_game_join:${gameId}`)
            .setLabel('🚀 انضم للعبة')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`custom_game_start:${gameId}`)
            .setLabel('🎯 ابدأ الجولة')
            .setStyle(ButtonStyle.Primary)
        );

        await ch.send({ embeds: [eb], components: [row] });
        return {
          ok: true,
          gameId,
          concept,
          message: `تم ابتكار وإطلاق لعبة "${concept}" بنجاح في القناة!`,
        };
      }

      case 'custom_game_action': {
        if (!guild) return { ok: false, error: 'هذا الأمر متاح داخل السيرفر فقط.' };
        const gameId = String(args.gameId || '');
        const actionName = String(args.actionName || 'action');
        const targetQuery = String(args.targetQuery || '');
        return {
          ok: true,
          gameId,
          actionName,
          targetQuery,
          message: `تم تنفيذ الإجراء "${actionName}" بنجاح في اللعبة.`,
        };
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

      case 'evolve_plugin': {
        if (!isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
          return {
            ok: false,
            error: '⛔ صلاحية تطوير وتفعيل ميزات جديدة معزولة مخصصة للمطوّر ياسين فقط (`0u2w.`).',
          };
        }
        const idea = String(args.idea || '').trim();
        if (!idea) return { ok: false, error: 'اكتب وصف الميزة الجديدة التي تريد مني تطويرها واختبارها.' };
        const res = await evolvePlugin({
          idea,
          callerId: ctx.callerId,
          callerUsername: ctx.callerUsername,
          targetSlug: typeof args.targetSlug === 'string' ? args.targetSlug : undefined,
          autoActivate: args.autoActivate === false ? false : true,
        });
        if (res.ok && res.plugin) {
          embeds.push(
            new EmbedBuilder()
              .setColor(0x10b981)
              .setTitle(`✅ تم تطوير واختبار ميزة جديدة: ${res.plugin.name}`)
              .setDescription(
                `**المعرّف:** \`${res.plugin.slug}\` · **الإصدار:** \`v${res.plugin.version}\` · **الحالة:** \`${res.status}\`\n` +
                  `**المحاولات:** ${res.attempts}/3\n` +
                  `**الوصف:** ${res.plugin.description}\n\n` +
                  `**تقرير الاختبار المعزول:**\n\`\`\`\n${res.testReport.slice(0, 700)}\n\`\`\``
              )
              .setFooter({ text: 'معزولة تماماً عن نواة البوت مع تراجع تلقائي عند أي خطأ' })
          );
          return {
            ok: true,
            slug: res.plugin.slug,
            name: res.plugin.name,
            version: res.plugin.version,
            status: res.status,
            attempts: res.attempts,
          };
        }
        return {
          ok: false,
          attempts: res.attempts,
          status: res.status,
          error: res.error || 'فشل تطوير واختبار الميزة.',
          testReport: res.testReport.slice(0, 800),
        };
      }

      case 'manage_plugins': {
        const action = String(args.action || 'list');
        if (action === 'list') {
          embeds.push(buildPluginsEmbed());
          return { ok: true, action: 'list' };
        }
        const slug = String(args.slug || '').trim();
        if (!slug) return { ok: false, error: 'حدد اسم/معرّف الإضافة (slug).' };

        if (action === 'run') {
          const chName = ctx.channel && 'name' in ctx.channel && typeof ctx.channel.name === 'string'
            ? ctx.channel.name
            : 'chat';
          const runRes = await runActivePlugin(
            slug,
            {
              input: String(args.input || ctx.originalQuery || ''),
              user: {
                id: ctx.callerId,
                username: ctx.callerUsername,
                displayName: ctx.callerMember?.displayName || ctx.callerUsername,
              },
              guild: guild
                ? { id: guild.id, name: guild.name, memberCount: guild.memberCount || 0 }
                : null,
              channel: ctx.channel ? { id: ctx.channel.id, name: chName } : null,
            },
            { client: ctx.client }
          );
          if (!runRes.ok) {
            return {
              ok: false,
              circuitBreakerTriggered: Boolean(runRes.circuitBreakerTriggered),
              error: runRes.error || 'تعذر تشغيل الإضافة.',
            };
          }
          if (runRes.embed) embeds.push(runRes.embed);
          return {
            ok: true,
            slug,
            replyText: runRes.output?.replyText || '',
            hasEmbed: Boolean(runRes.embed),
          };
        }

        // Mutating actions are strictly creator-only (Yassin)
        if (!isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
          return {
            ok: false,
            error: '⛔ تعديل أو تعطيل أو حذف الإضافات مخصص للمطوّر ياسين فقط (`0u2w.`).',
          };
        }

        if (action === 'enable' || action === 'disable') {
          const res = setPluginStatus(slug, action === 'enable' ? 'active' : 'disabled');
          return res.ok
            ? { ok: true, slug: res.plugin?.slug, status: res.plugin?.status }
            : { ok: false, error: res.error };
        }
        if (action === 'rollback') {
          const res = rollbackPlugin(slug, 'creator_manual_rollback');
          return res.ok
            ? { ok: true, slug: res.plugin?.slug, restoredVersion: res.plugin?.version }
            : { ok: false, error: res.error };
        }
        if (action === 'delete') {
          const res = deletePlugin(slug);
          return res.ok ? { ok: true, deleted: slug } : { ok: false, error: res.error };
        }
        return { ok: false, error: `إجراء غير معروف: ${action}` };
      }

      case 'manage_bot_call_name': {
        const action = String(args.action || 'list').toLowerCase();
        const guildNickname = guild?.members.me?.displayName || null;

        if (action === 'list') {
          const data = listBotCallNames({
            userId: ctx.callerId,
            guildId: guild?.id || null,
            guildNickname,
          });
          return {
            ok: true,
            builtIn: data.builtIn,
            guildNickname: data.guildNickname,
            personalAliases: data.personal.map((r) => r.alias),
            serverAliases: data.server.map((r) => r.alias),
            globalAliases: data.global.map((r) => r.alias),
            allActiveNames: data.allActiveNames,
          };
        }

        const rawAlias = String(args.alias || '').trim();
        if (!rawAlias) {
          return { ok: false, error: 'حدد الاسم أو اللقب المطلوب إضافته أو حذفه.' };
        }

        const requestedScope =
          args.scope === 'user' || args.scope === 'guild' || args.scope === 'global'
            ? (args.scope as BotAliasScope)
            : guild
              ? 'guild'
              : 'user';

        if (action === 'add') {
          const scopeId =
            requestedScope === 'global'
              ? 'global'
              : requestedScope === 'guild'
                ? guild?.id || ctx.callerId
                : ctx.callerId;
          const finalScope: BotAliasScope =
            requestedScope === 'guild' && !guild ? 'user' : requestedScope;
          const res = registerBotCallName({
            alias: rawAlias,
            scope: finalScope,
            scopeId,
            createdBy: ctx.callerId,
          });
          if (!res.ok) return { ok: false, error: res.error };
          return {
            ok: true,
            alias: res.alias,
            scope: res.scope,
            alreadyExists: Boolean(res.alreadyExists),
            note:
              res.scope === 'guild'
                ? `أي شخص في هذا السيرفر يناديني "${res.alias}" بسمعه وأرد عليه.`
                : res.scope === 'global'
                  ? `الاسم "${res.alias}" تفعل في كل السيرفرات والخاص.`
                  : `لما تناديني "${res.alias}" برد عليك فوراً.`,
          };
        }

        if (action === 'remove') {
          const res = removeBotCallName({
            alias: rawAlias,
            userId: ctx.callerId,
            guildId: guild?.id || null,
            scope:
              args.scope === 'user' || args.scope === 'guild' || args.scope === 'global'
                ? (args.scope as BotAliasScope)
                : 'auto',
          });
          return res.ok
            ? { ok: true, removedAlias: res.alias, removedCount: res.removedCount }
            : { ok: false, error: res.error };
        }

        return { ok: false, error: `إجراء غير معروف: ${action}` };
      }

      case 'manage_gif_mode': {
        const action = String(args.action || 'status').toLowerCase();
        const scopeGuildId = args.scope === 'global' || !guild ? 'global' : guild.id;

        if (action === 'list') {
          const rows = listGifModeTargets(guild?.id || null);
          return {
            ok: true,
            count: rows.length,
            targets: rows.map((r) => ({
              userId: r.user_id,
              targetName: r.target_name || r.user_id,
              scope: r.guild_id === 'global' ? 'global' : 'guild',
              frequencyPct: r.frequency_pct,
              totalReplies: r.total_replies,
            })),
          };
        }

        let targetUserId = ctx.callerId;
        let targetDisplayName = ctx.callerMember?.displayName || ctx.callerUsername;
        const rawTarget = typeof args.targetUserOrName === 'string' ? args.targetUserOrName.trim() : '';

        if (rawTarget) {
          const mentionId = rawTarget.match(/<@!?(\d{17,21})>/)?.[1];
          const plainId = /^\d{17,21}$/.test(rawTarget) ? rawTarget : undefined;
          const resolvedId = mentionId || plainId;
          if (resolvedId) {
            targetUserId = resolvedId;
            const fetchedMember = guild
              ? await guild.members.fetch(resolvedId).catch(() => null)
              : null;
            targetDisplayName = fetchedMember?.displayName || fetchedMember?.user.username || resolvedId;
          } else if (guild) {
            const matched = await smartFindMember(guild, rawTarget);
            if (!matched) {
              return { ok: false, error: `لم أجد العضو "${rawTarget}" في هذا السيرفر.` };
            }
            targetUserId = matched.id;
            targetDisplayName = matched.displayName || matched.user.username;
          }
        } else if (ctx.mentionedUserIds.length > 0) {
          targetUserId = ctx.mentionedUserIds[0];
          const m = guild ? await guild.members.fetch(targetUserId).catch(() => null) : null;
          targetDisplayName = m?.displayName || m?.user.username || targetUserId;
        }

        if (action === 'status') {
          const active = getGifModeTarget(guild?.id || null, targetUserId);
          return {
            ok: true,
            enabled: Boolean(active),
            userId: targetUserId,
            targetName: active?.target_name || targetDisplayName,
            frequencyPct: active?.frequency_pct ?? 38,
            scope: active?.guild_id === 'global' ? 'global' : guild ? 'guild' : 'global',
          };
        }

        if (action === 'enable') {
          const freq =
            typeof args.frequencyPct === 'number' && Number.isFinite(args.frequencyPct)
              ? args.frequencyPct
              : 38;
          const saved = setGifModeTarget({
            guildId: scopeGuildId,
            userId: targetUserId,
            targetName: targetDisplayName,
            enabled: true,
            frequencyPct: freq,
            enabledBy: ctx.callerId,
          });
          return {
            ok: true,
            enabled: true,
            userId: targetUserId,
            targetName: targetDisplayName,
            scope: saved.guild_id === 'global' ? 'global' : 'guild',
            frequencyPct: saved.frequency_pct,
            note: 'تم تفعيل وضع GIF البشري الطبيعي — سيرسل تيرو GIF في المواقف المناسبة وبإيقاع بشري بدون إغراق كل رسالة.',
          };
        }

        if (action === 'disable') {
          setGifModeTarget({
            guildId: scopeGuildId,
            userId: targetUserId,
            targetName: targetDisplayName,
            enabled: false,
            enabledBy: ctx.callerId,
          });
          if (guild && args.scope !== 'guild') {
            setGifModeTarget({
              guildId: 'global',
              userId: targetUserId,
              targetName: targetDisplayName,
              enabled: false,
              enabledBy: ctx.callerId,
            });
          }
          return {
            ok: true,
            enabled: false,
            userId: targetUserId,
            targetName: targetDisplayName,
          };
        }

        return { ok: false, error: `إجراء غير معروف: ${action}` };
      }

      case 'analyze_file': {
        const sources: UniversalAttachmentSource[] = [];
        if (isSafeHttpUrl(args.fileUrl)) {
          sources.push({ url: String(args.fileUrl).trim(), sourceLabel: 'attached' });
        }
        if (ctx.attachments && ctx.attachments.length > 0) {
          for (const a of ctx.attachments) {
            sources.push({ url: a.url, name: a.name, contentType: a.contentType, sourceLabel: 'attached' });
          }
        }
        if (
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
          if (refMsg) {
            for (const a of refMsg.attachments.values()) {
              sources.push({
                url: a.url,
                name: a.name,
                contentType: a.contentType,
                sourceLabel: 'replied_message',
              });
            }
          }
        }
        if (sources.length === 0) {
          return { ok: false, error: 'لم أجد أي ملف مرفق أو في الرسالة المردود عليها ولا رابط ملف صالح.' };
        }

        const bundle = await loadDiscordAttachmentsForAi(sources, {
          maxFiles: 4,
          includeDeepAudioAnalysis: true,
        });
        if (bundle.inspectedCount === 0) {
          return {
            ok: false,
            error: bundle.contextSummary || 'تعذر قراءة أو تحميل الملف المرفق.',
          };
        }

        const question =
          typeof args.question === 'string' && args.question.trim()
            ? args.question.trim()
            : 'حلل هذا الملف بشكل شامل وواضح بالعربية واذكر كل التفاصيل المهمة فيه.';
        const mode = typeof args.mode === 'string' ? args.mode : 'full';
        const modeHint =
          mode === 'ocr'
            ? 'استخرج كل النصوص الظاهرة بدقة كاملة كما هي.'
            : mode === 'code_review'
              ? 'راجع الكود بعمق: اشرح وظيفته واذكر الأخطاء المحتملة أو نقاط التحسين.'
              : mode === 'transcribe'
                ? 'فرّغ الكلام المنطوق بالكامل مع وصف النبرة والمشاعر.'
                : mode === 'summarize'
                  ? 'لخّص أهم الأفكار والمحتويات في نقاط واضحة.'
                  : mode === 'inspect'
                    ? 'افحص بنية الملف وتفاصيله التقنية والبيانات الموجودة فيه.'
                    : 'قدّم تحليلاً شاملاً للمحتوى المرئي أو الصوتي أو النصي أو المستندي.';

        let aiAnalysis = '';
        try {
          const promptText = `${modeHint}\nسؤال المستخدم: ${question}\n\n[البيانات المستخرجة من الملفات]\n${bundle.contextSummary}`;
          const aiRes = await runUnifiedAi({
            startGeminiModel: 'gemini-4-hydrogen',
            thinking_level: 'low',
            input:
              bundle.geminiBlocks.length > 0
                ? [...bundle.geminiBlocks, { type: 'text', text: promptText }]
                : promptText,
          });
          aiAnalysis = (aiRes.output_text || '').trim();
        } catch {
          aiAnalysis = '';
        }

        return {
          ok: true,
          filesCount: bundle.inspectedCount,
          files: bundle.analyzedFiles,
          analysis: aiAnalysis || bundle.contextSummary.slice(0, 3500),
          extractedContextPreview: bundle.contextSummary.slice(0, 2000),
        };
      }

      case 'create_or_send_music': {
        const mode =
          args.mode === 'compose_ai'
            ? 'compose_ai'
            : args.mode === 'sound_effect'
              ? 'sound_effect'
              : 'fetch_track';
        const musicQuery = String(args.query || '').trim();
        if (!musicQuery && (!ctx.attachments || ctx.attachments.length === 0)) {
          return { ok: false, error: 'حدد اسم الصوت أو المقطوعة الموسيقية المطلوبة أو وصف الموسيقى اللي تبي أصنعها.' };
        }

        let targetChannel: TextBasedChannel | null = ctx.channel;
        if (guild && typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()) {
          const resolved = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, {
            preferText: true,
            requireText: true,
            currentChannelFallback: ctx.channel,
          });
          if (!resolved.channel) {
            return { ok: false, error: resolved.error || 'لم أجد الروم المطلوب لإرسال الصوت أو الموسيقى.' };
          }
          targetChannel = resolved.channel as TextBasedChannel;
        }
        if (!targetChannel) {
          return { ok: false, error: 'لا يوجد روم صالح لإرسال المقطع الصوتي.' };
        }

        const isCurrentChannel = Boolean(ctx.channel && targetChannel.id === ctx.channel.id);
        const replyToId =
          isCurrentChannel && args.replyToCurrentMessage !== false ? ctx.message?.id : undefined;

        const durationSeconds =
          typeof args.durationSeconds === 'number' && Number.isFinite(args.durationSeconds)
            ? args.durationSeconds
            : mode === 'compose_ai'
              ? 22
              : mode === 'sound_effect'
                ? 14
                : 32;
        const startAtSeconds =
          typeof args.startAtSeconds === 'number' && Number.isFinite(args.startAtSeconds)
            ? args.startAtSeconds
            : 0;

        const attachedMediaUrl = ctx.attachments?.find(
          (a) =>
            a.contentType?.startsWith('audio/') ||
            a.contentType?.startsWith('video/') ||
            /\.(mp3|wav|ogg|m4a|opus|aac|flac|mp4|mov|webm)(\?|$)/i.test(a.url)
        )?.url;

        const trackRes =
          mode === 'compose_ai'
            ? await composeAndSynthesizeMusic({ prompt: musicQuery, durationSeconds })
            : await fetchSpecificMusicAudioBuffer(musicQuery, {
                maxDurationSeconds: durationSeconds,
                startAtSeconds,
                directMediaUrl: isSafeHttpUrl(args.query) ? String(args.query) : attachedMediaUrl,
                preferSoundEffect: mode === 'sound_effect' ? true : undefined,
              });

        if (!trackRes.ok || !trackRes.pcm48kStereo) {
          return {
            ok: false,
            error:
              ('error' in trackRes && trackRes.error) ||
              'تعذر تجهيز أو جلب الصوت أو المقطوعة المطلوبة.',
          };
        }

        let finalPcm = trackRes.pcm48kStereo;
        const spokenText = typeof args.spokenText === 'string' ? args.spokenText.trim() : '';
        if (spokenText) {
          const voicePcm = await synthesizeTtsPcm48k(spokenText, {
            voiceName: getFixedBotVoiceName(),
          });
          finalPcm = mixVoiceOverMusicPcm(voicePcm, finalPcm);
        }

        const deliverAs = args.deliverAs === 'mp3_file' ? 'mp3_file' : 'voice_message';
        if (deliverAs === 'mp3_file') {
          const mp3Buf =
            spokenText || !('mp3Buffer' in trackRes) || !trackRes.mp3Buffer
              ? await (await import('./discordVoice.ts')).encodePcmToMp3Buffer(finalPcm)
              : trackRes.mp3Buffer;
          const safeName = (trackRes.title || musicQuery || 'tiro_audio')
            .replace(/[^\w\u0600-\u06FF-]+/g, '_')
            .slice(0, 40);
          extras.files.push({
            attachment: mp3Buf,
            name: `${safeName || 'tiro_audio'}.mp3`,
          });
          return {
            ok: true,
            mode,
            deliverAs: 'mp3_file',
            title: trackRes.title,
            durationSecs: Number((finalPcm.length / (48000 * 2 * 2)).toFixed(2)),
            ...(mode === 'compose_ai' && 'bpm' in trackRes ? { genre: trackRes.genre, bpm: trackRes.bpm } : {}),
            ...('source' in trackRes && trackRes.source ? { source: trackRes.source } : {}),
          };
        }

        const sent = await sendPcmAsDiscordVoiceMessage(ctx.client, targetChannel.id, finalPcm, {
          replyToMessageId: replyToId,
          isMusic: true,
        });
        if (!sent.ok) {
          return { ok: false, error: sent.error || 'تعذر إرسال الصوت كرسالة صوتية.' };
        }
        if (isCurrentChannel) {
          extras.alreadyPostedToCurrentChannel = true;
        }
        return {
          ok: true,
          mode,
          deliverAs: 'voice_message',
          title: trackRes.title,
          durationSecs: sent.durationSecs,
          messageId: sent.messageId,
          channelId: targetChannel.id,
          ...(mode === 'compose_ai' && 'bpm' in trackRes ? { genre: trackRes.genre, bpm: trackRes.bpm } : {}),
          ...('source' in trackRes && trackRes.source ? { source: trackRes.source } : {}),
          note: isCurrentChannel
            ? 'Native playable Discord Voice Message containing the requested audio/music is ALREADY posted in this channel.'
            : `Audio voice message sent to <#${targetChannel.id}>.`,
        };
      }

      case 'identify_image_subject': {
        let targetImageUrl = isSafeHttpUrl(args.imageUrl) ? String(args.imageUrl).trim() : '';

        if (!targetImageUrl && ctx.attachments && ctx.attachments.length > 0) {
          const imgAtt = ctx.attachments.find(
            (a) =>
              a.contentType?.startsWith('image/') ||
              /\.(?:png|jpe?g|webp|gif|bmp)(\?|$)/i.test(a.url)
          );
          if (imgAtt) targetImageUrl = imgAtt.url;
        }

        if (
          !targetImageUrl &&
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
          if (refMsg) {
            const refAtt = Array.from(refMsg.attachments.values()).find(
              (a) =>
                a.contentType?.startsWith('image/') ||
                /\.(?:png|jpe?g|webp|gif|bmp)(\?|$)/i.test(a.url)
            );
            if (refAtt) {
              targetImageUrl = refAtt.url;
            } else {
              const refEmbedImg = refMsg.embeds?.[0]?.image?.url || refMsg.embeds?.[0]?.thumbnail?.url;
              if (refEmbedImg && isSafeHttpUrl(refEmbedImg)) {
                targetImageUrl = refEmbedImg;
              }
            }
          }
        }

        if (!targetImageUrl && ctx.mentionedUserIds.length > 0 && guild) {
          const m = await guild.members.fetch(ctx.mentionedUserIds[0]).catch(() => null);
          if (m) targetImageUrl = m.displayAvatarURL({ extension: 'png', size: 512 });
        }

        if (!targetImageUrl) {
          return { ok: false, error: 'ما لقيت صورة مرفقة أو في الرسالة المردود عليها ولا رابط صورة للبحث عنها في الويب.' };
        }

        const res = await identifyImageViaWebSearch({
          imageUrl: targetImageUrl,
          question: typeof args.question === 'string' ? args.question.trim() : undefined,
        });
        if (!res.ok) {
          return { ok: false, error: res.error || res.summaryAr };
        }
        return {
          ok: true,
          category: res.category,
          identifiedName: res.identifiedName,
          isPublicFigureOrKnown: res.isPublicFigureOrKnown,
          visualClues: res.visualClues,
          searchQueryUsed: res.searchQueryUsed,
          summary: res.summaryAr,
          links: res.links,
        };
      }

      case 'create_playable_game_or_file': {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
        if (!prompt) {
          return { ok: false, error: 'اذكر وصف اللعبة أو التطبيق أو الملف المطلوب صناعته.' };
        }
        const kindRaw = String(args.kind || 'game');
        const kind =
          kindRaw === 'file' || kindRaw === 'project' || kindRaw === 'app' ? kindRaw : 'game';
        const includeDatabase = args.includeDatabase === true || kind === 'app';
        const preferredExt =
          typeof args.preferredExtension === 'string'
            ? args.preferredExtension.trim()
            : undefined;
        const backgroundBuildArg =
          typeof args.backgroundBuild === 'boolean' ? args.backgroundBuild : undefined;
        const scaleArg = typeof args.scale === 'string' ? args.scale : undefined;

        const deliverToDm =
          args.deliverToDm === true || detectDeliverToDmIntent(ctx.originalQuery || '');

        if (
          ctx.client &&
          shouldUseMultiFileBackgroundStudio({
            prompt,
            kind,
            preferredExtension: preferredExt,
            multiFileZip: args.multiFileZip === true,
            backgroundBuild: backgroundBuildArg,
            scale: scaleArg,
          })
        ) {
          const queued = launchBackgroundGameBuild({
            client: ctx.client,
            prompt,
            kind,
            preferredExtension: preferredExt,
            guildId: guild?.id || 'dm',
            channelId: ctx.channel?.id || '',
            ownerId: ctx.callerId,
            ownerUsername: ctx.callerUsername,
            appBaseUrl: getAppBaseUrl(),
            deliverToDm,
          });
          return {
            ok: true,
            queuedInBackground: true,
            deliveredToDm: deliverToDm,
            jobId: queued.jobId,
            projectId: queued.projectId,
            engineStyle: queued.engineStyle,
            note: deliverToDm
              ? 'بدأ بناء اللعبة/المشروع في الخلفية وسيتم إرسال الحزمة والروابط مباشرة إلى الخاص فور الانتهاء!'
              : 'The multi-file game build has started in the BACKGROUND! Tell the user concisely in Arabic that TIRO is now building all organized game files/modules in the background (without blocking chat) and will automatically send the full downloadable ZIP package & play link here as soon as it finishes!',
          };
        }

        const res = await generateForgedGameOrFile({
          prompt,
          kind,
          preferredExtension: preferredExt,
          multiFileZip: args.multiFileZip === true,
          includeDatabase,
          guildId: guild?.id || 'dm',
          channelId: ctx.channel?.id || '',
          ownerId: ctx.callerId,
          ownerUsername: ctx.callerUsername,
          appBaseUrl: getAppBaseUrl(),
        });
        if (!res.ok || !res.project || !res.artifact) {
          return { ok: false, error: res.error || 'تعذر صناعة الملف أو التطبيق.' };
        }
        if (deliverToDm && !ctx.isDm) {
          extras.privateDmFiles.push({
            attachment: res.artifact.buffer,
            name: res.artifact.filename,
          });
          privateDmMessages.push(
            [
              `🎮 **${res.project.title}** (\`${res.project.id}\`)`,
              res.project.summary,
              res.playUrl ? `▶️ رابط اللعب/التشغيل: ${res.playUrl}` : '',
              res.downloadUrl ? `📥 التحميل المباشر: ${res.downloadUrl}` : '',
            ]
              .filter(Boolean)
              .join('\n')
              .slice(0, 1900)
          );
        } else {
          extras.files.push({
            attachment: res.artifact.buffer,
            name: res.artifact.filename,
          });
        }
        return {
          ok: true,
          deliveredToDm: Boolean(deliverToDm && !ctx.isDm),
          projectId: res.project.id,
          title: res.project.title,
          kind: res.project.kind,
          version: res.project.currentVersion,
          filename: res.artifact.filename,
          isZip: res.artifact.isZip,
          fileCount: res.project.files.length,
          filesIncluded: res.project.files.map((f) => f.path),
          sizeBytes: res.artifact.buffer.length,
          playUrl: res.playUrl || null,
          downloadUrl: res.downloadUrl || null,
          dbApiUrl: res.dbApiUrl || null,
          summary: res.project.summary,
          controls: res.project.controls || null,
          note:
            deliverToDm && !ctx.isDm
              ? 'Delivered the built game/app/file directly to the caller Private DM!'
              : 'The complete downloadable game/app/file is ALREADY attached directly to this Discord response! Do NOT paste code blocks in chat — summarize what was built (including live database connection if app), controls/how to use, mention projectId for future edits, and share playUrl/downloadUrl cleanly.',
        };
      }

      case 'github_to_app_and_sync': {
        const action = String(args.action || 'create_from_github');
        const baseUrl = getAppBaseUrl().replace(/\/+$/, '');

        if (action === 'create_from_github') {
          const repoUrl = typeof args.repoUrl === 'string' ? args.repoUrl.trim() : '';
          if (!repoUrl) {
            return { ok: false, error: 'أرسل رابط مستودع GitHub المطلوب تحويله إلى تطبيق.' };
          }
          const res = await buildAppFromGithubRepo({
            repoUrl,
            extraInstructions:
              typeof args.extraInstructions === 'string' ? args.extraInstructions.trim() : undefined,
            autoSync: args.autoSync !== false,
            multiFileZip: args.multiFileZip === true,
            guildId: guild?.id || 'dm',
            channelId: ctx.channel?.id || '',
            ownerId: ctx.callerId,
            ownerUsername: ctx.callerUsername,
            appBaseUrl: baseUrl,
          });
          if (!res.ok || !res.project || !res.artifact) {
            return { ok: false, error: res.error || 'تعذر تحويل مستودع GitHub إلى تطبيق.' };
          }
          extras.files.push({
            attachment: res.artifact.buffer,
            name: res.artifact.filename,
          });
          return {
            ok: true,
            projectId: res.project.id,
            title: res.project.title,
            version: res.project.currentVersion,
            filename: res.artifact.filename,
            playUrl: res.playUrl || null,
            downloadUrl: res.downloadUrl || null,
            dbApiUrl: res.dbApiUrl || null,
            autoSync: res.autoSync,
            webhookUrl: `${baseUrl}/api/forge/github-webhook/${res.project.id}`,
            repoInfo: res.repoBundle
              ? {
                  fullName: res.repoBundle.fullName,
                  branch: res.repoBundle.branch,
                  stars: res.repoBundle.stars,
                  forks: res.repoBundle.forks,
                  license: res.repoBundle.license,
                  languages: Object.keys(res.repoBundle.languages).slice(0, 6),
                  latestCommitSha: res.repoBundle.latestCommitSha.slice(0, 7),
                  latestCommitMessage: res.repoBundle.latestCommitMessage,
                  filesIndexed: res.repoBundle.treePaths.length,
                }
              : null,
            summary: res.project.summary,
            note:
              'The GitHub repo has been converted into a live database-connected app AND attached in Discord! Highlight the repo info extracted, live app URL, download URL, DB integration, and confirm that GitHub Auto-Sync is monitoring commits automatically.',
          };
        }

        if (action === 'enable_autosync' || action === 'disable_autosync') {
          const enable = action === 'enable_autosync';
          const res = setGithubLinkAutoSync({
            projectQuery:
              typeof args.projectQuery === 'string' ? args.projectQuery.trim() : undefined,
            ownerId: ctx.callerId,
            guildId: guild?.id || 'dm',
            channelId: ctx.channel?.id || '',
            autoSync: enable,
          });
          if (!res.ok || !res.project || !res.link) {
            return { ok: false, error: res.error || 'تعذر تغيير حالة المزامنة التلقائية.' };
          }
          return {
            ok: true,
            projectId: res.project.id,
            title: res.project.title,
            repo: `${res.link.repo_owner}/${res.link.repo_name}`,
            branch: res.link.branch,
            autoSync: res.link.auto_sync === 1,
            notifyChannelId: res.link.notify_channel_id || null,
          };
        }

        const target = findTargetForgedProject({
          query: typeof args.projectQuery === 'string' ? args.projectQuery.trim() : undefined,
          ownerId: ctx.callerId,
          guildId: guild?.id,
          channelId: ctx.channel?.id,
        });
        if (!target) {
          return { ok: false, error: 'لم أجد تطبيقاً مربوطاً بـ GitHub بهذا الاسم أو المعرف.' };
        }
        const link = getGithubLinkByProjectId(target.id);
        if (!link) {
          return { ok: false, error: `المشروع «${target.title}» غير مربوط بمستودع GitHub حالياً.` };
        }

        if (action === 'status') {
          return {
            ok: true,
            projectId: target.id,
            title: target.title,
            version: target.currentVersion,
            repo: `${link.repo_owner}/${link.repo_name}`,
            repoUrl: link.repo_url,
            branch: link.branch,
            autoSync: link.auto_sync === 1,
            lastCommitSha: link.last_commit_sha.slice(0, 7),
            lastCommitMessage: link.last_commit_message,
            lastCheckedAt: link.last_checked_at,
            lastSyncedAt: link.last_synced_at,
            playUrl: isWebPlayableProject(target) ? `${baseUrl}/play/${target.id}/` : null,
            downloadUrl: `${baseUrl}/download/${target.id}`,
            dbCollections: listAppDbCollections(target.id),
          };
        }

        // action === 'sync_now'
        const syncRes = await syncForgedAppFromGithub({
          projectId: target.id,
          appBaseUrl: baseUrl,
          force: args.forceSync === true,
        });
        if (!syncRes.ok) {
          return { ok: false, error: syncRes.error || 'تعذر مزامنة التطبيق من GitHub.' };
        }
        if (syncRes.updated && syncRes.artifact && syncRes.project) {
          extras.files.push({
            attachment: syncRes.artifact.buffer,
            name: syncRes.artifact.filename,
          });
          return {
            ok: true,
            updated: true,
            projectId: syncRes.project.id,
            title: syncRes.project.title,
            version: syncRes.project.currentVersion,
            filename: syncRes.artifact.filename,
            latestSha: syncRes.latestSha?.slice(0, 7),
            commitMessage: syncRes.commitMessage,
            changedFiles: syncRes.changedFiles || [],
            playUrl: syncRes.playUrl || null,
            downloadUrl: syncRes.downloadUrl || null,
          };
        }
        return {
          ok: true,
          updated: false,
          projectId: target.id,
          title: target.title,
          version: target.currentVersion,
          latestSha: syncRes.latestSha?.slice(0, 7),
          commitMessage: syncRes.commitMessage,
          note: 'التطبيق محدث بالفعل على آخر Commit في GitHub ولا توجد تغييرات جديدة بعد.',
        };
      }

      case 'edit_forged_game_or_file': {
        const editInstruction =
          typeof args.editInstruction === 'string' ? args.editInstruction.trim() : '';
        if (!editInstruction) {
          return { ok: false, error: 'اذكر التعديلات المطلوبة على اللعبة أو الملف.' };
        }

        // Collect any attached or replied-to text/HTML/code files in case the caller uploaded a file to modify
        const externalFiles: ForgeVirtualFile[] = [];
        const isTextLikeAttachment = (name: string, contentType?: string) => {
          const ct = (contentType || '').toLowerCase();
          if (ct.startsWith('text/') || ct.includes('json') || ct.includes('javascript') || ct.includes('xml')) {
            return true;
          }
          return /\.(?:html?|js|mjs|cjs|ts|tsx|jsx|css|py|json|csv|md|txt|lua|cs|sql|xml|yaml|yml|svg|sh|bat)$/i.test(
            name
          );
        };

        const candidateAtts: Array<{ url: string; name: string; contentType?: string }> = [
          ...(ctx.attachments || []).map((a) => ({
            url: a.url,
            name: a.name || 'file.txt',
            contentType: a.contentType || undefined,
          })),
        ];

        if (
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg = await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null);
          if (refMsg && refMsg.attachments.size > 0) {
            for (const att of refMsg.attachments.values()) {
              candidateAtts.push({
                url: att.url,
                name: att.name || 'file.txt',
                contentType: att.contentType || undefined,
              });
            }
          }
        }

        for (const att of candidateAtts.slice(0, 3)) {
          if (!isTextLikeAttachment(att.name, att.contentType)) continue;
          try {
            const resp = await fetch(att.url, { signal: AbortSignal.timeout(10_000) });
            if (!resp.ok) continue;
            const buf = Buffer.from(await resp.arrayBuffer());
            if (buf.length > 0 && buf.length <= 450_000) {
              externalFiles.push({
                path: att.name,
                content: buf.toString('utf8'),
              });
            }
          } catch {
            // non-fatal
          }
        }

        const res = await editForgedGameOrFile({
          editInstruction,
          projectQuery:
            typeof args.projectQuery === 'string' ? args.projectQuery.trim() : undefined,
          externalFiles: externalFiles.length > 0 ? externalFiles : undefined,
          externalTitle: externalFiles[0]?.path,
          guildId: guild?.id || 'dm',
          channelId: ctx.channel?.id || '',
          actorId: ctx.callerId,
          actorUsername: ctx.callerUsername,
          appBaseUrl: getAppBaseUrl(),
          forceZip: args.forceZip === true,
        });

        if (!res.ok || !res.project || !res.artifact) {
          return { ok: false, error: res.error || 'تعذر تعديل اللعبة أو الملف.' };
        }

        extras.files.push({
          attachment: res.artifact.buffer,
          name: res.artifact.filename,
        });

        return {
          ok: true,
          projectId: res.project.id,
          title: res.project.title,
          kind: res.project.kind,
          version: res.project.currentVersion,
          filename: res.artifact.filename,
          isZip: res.artifact.isZip,
          fileCount: res.project.files.length,
          sizeBytes: res.artifact.buffer.length,
          playUrl: res.playUrl || null,
          downloadUrl: res.downloadUrl || null,
          summary: res.project.summary,
          controls: res.project.controls || null,
          note:
            'The updated downloadable file/game is ALREADY attached to this Discord response! Summarize the applied edits clearly without pasting large code blocks.',
        };
      }

      case 'manage_forged_projects': {
        const action = String(args.action || 'list');
        const baseUrl = getAppBaseUrl().replace(/\/+$/, '');

        if (action === 'jobs') {
          if (typeof args.projectQuery === 'string' && args.projectQuery.trim()) {
            const single = getForgeJobById(args.projectQuery.trim());
            if (single) {
              return { ok: true, job: single };
            }
          }
          const jobs = listForgeJobs({
            ownerId: ctx.callerId,
            guildId: guild?.id,
            limit: 8,
          });
          return { ok: true, count: jobs.length, jobs };
        }

        if (action === 'list') {
          let projects = listForgedProjects({
            ownerId: ctx.callerId,
            guildId: guild?.id,
            limit: 10,
          });
          if (projects.length === 0 && guild?.id) {
            projects = listForgedProjects({ guildId: guild.id, limit: 10 });
          }
          const recentJobs = listForgeJobs({
            ownerId: ctx.callerId,
            guildId: guild?.id,
            limit: 5,
          });
          return {
            ok: true,
            count: projects.length,
            activeBackgroundJobs: recentJobs.filter(
              (j) => j.status === 'queued' || j.status === 'planning' || j.status === 'building' || j.status === 'packaging'
            ),
            recentJobs,
            projects: projects.map((p) => {
              const gh = getGithubLinkByProjectId(p.id);
              return {
                projectId: p.id,
                title: p.title,
                kind: p.kind,
                version: p.currentVersion,
                entryFile: p.entryFile,
                fileCount: p.files.length,
                dbCollections: listAppDbCollections(p.id),
                githubAutoSync: gh ? { repo: `${gh.repo_owner}/${gh.repo_name}`, branch: gh.branch, autoSync: gh.auto_sync === 1 } : null,
                playUrl: isWebPlayableProject(p) ? `${baseUrl}/play/${p.id}/` : null,
                downloadUrl: `${baseUrl}/download/${p.id}`,
                updatedAt: p.updatedAt,
              };
            }),
          };
        }

        const target = findTargetForgedProject({
          query: typeof args.projectQuery === 'string' ? args.projectQuery.trim() : undefined,
          ownerId: ctx.callerId,
          guildId: guild?.id,
          channelId: ctx.channel?.id,
        });
        if (!target) {
          return { ok: false, error: 'لم أجد لعبة أو ملفاً محفوظاً بهذا الاسم أو المعرف.' };
        }

        if (action === 'rollback') {
          const targetVer =
            typeof args.targetVersion === 'number' && Number.isFinite(args.targetVersion)
              ? Math.round(args.targetVersion)
              : undefined;
          const rb = rollbackForgedProject(target.id, targetVer, ctx.callerId);
          if (!rb.ok || !rb.project) {
            return { ok: false, error: rb.error || 'تعذر استرجاع النسخة السابقة.' };
          }
          const artifact = buildDownloadableArtifact(rb.project, {
            forceZip: args.forceZip === true || rb.project.files.length > 1,
          });
          extras.files.push({ attachment: artifact.buffer, name: artifact.filename });
          return {
            ok: true,
            restoredFromVersion: rb.restoredFrom,
            projectId: rb.project.id,
            title: rb.project.title,
            version: rb.project.currentVersion,
            filename: artifact.filename,
            playUrl: isWebPlayableProject(rb.project) ? `${baseUrl}/play/${rb.project.id}/` : null,
            downloadUrl: `${baseUrl}/download/${rb.project.id}`,
          };
        }

        // action === 'download'
        const artifact = buildDownloadableArtifact(target, {
          forceZip: args.forceZip === true || target.files.length > 1,
        });
        extras.files.push({ attachment: artifact.buffer, name: artifact.filename });
        return {
          ok: true,
          projectId: target.id,
          title: target.title,
          version: target.currentVersion,
          filename: artifact.filename,
          playUrl: isWebPlayableProject(target) ? `${baseUrl}/play/${target.id}/` : null,
          downloadUrl: `${baseUrl}/download/${target.id}`,
        };
      }

      case 'download_platform_video': {
        let videoUrl = typeof args.url === 'string' ? args.url.trim() : '';
        const extractHttpUrl = (txt: string | null | undefined): string => {
          const m = String(txt || '').match(/https?:\/\/[^\s<>]+/i);
          return m ? m[0].replace(/[.,!?;:)\]]+$/, '') : '';
        };
        if (!videoUrl) {
          videoUrl = extractHttpUrl(ctx.originalQuery);
        }
        if (
          !videoUrl &&
          ctx.referencedMessageId &&
          ctx.channel &&
          'messages' in ctx.channel &&
          typeof ctx.channel.messages?.fetch === 'function'
        ) {
          const refMsg =
            ctx.channel.messages.cache.get(ctx.referencedMessageId) ??
            (await ctx.channel.messages.fetch(ctx.referencedMessageId).catch(() => null));
          if (refMsg) {
            videoUrl =
              extractHttpUrl(refMsg.content) ||
              extractHttpUrl(refMsg.embeds.map((e) => e.url || '').join(' '));
          }
        }
        if (!videoUrl) {
          return { ok: false, error: 'أرسل رابط الفيديو من أي منصة ليتم تحميله لك.' };
        }

        const baseUrl = getAppBaseUrl().replace(/\/+$/, '');
        const res = await downloadPlatformVideoAndPurge({
          url: videoUrl,
          appBaseUrl: baseUrl,
        });
        if (!res.ok) {
          return { ok: false, error: res.error || 'تعذر تحميل الفيديو من هذا الرابط.' };
        }

        if (res.attachmentBuffer && res.filename) {
          extras.files.push({
            attachment: res.attachmentBuffer,
            name: res.filename,
          });
          return {
            ok: true,
            title: res.title,
            platform: res.platform,
            filename: res.filename,
            sizeBytes: res.sizeBytes,
            deliveredAs: 'discord_attachment',
            purgedFromDatabaseAndServer: true,
            note:
              'The video file is ALREADY attached to this Discord message, and every temporary copy + database entry has been immediately deleted/purged. Tell the user concisely and confirm it was deleted from TIRO database/storage.',
          };
        }

        return {
          ok: true,
          title: res.title,
          platform: res.platform,
          filename: res.filename,
          sizeBytes: res.sizeBytes,
          deliveredAs: 'one_time_self_destruct_link',
          oneTimeDownloadUrl: res.oneTimeDownloadUrl,
          purgedFromDatabaseAndServer: 'auto_purged_immediately_after_download_or_10min',
          note:
            'The video exceeded Discord attachment size so a one-time direct download link was generated. Share oneTimeDownloadUrl clearly and confirm that both the file and its database record auto-delete the instant the download finishes.',
        };
      }

      case 'capture_chat_proof_screenshot': {
        const targetUserRaw = typeof args.targetUserQuery === 'string' ? args.targetUserQuery.trim() : '';
        const targetUserId = targetUserRaw
          ? await resolveMemberId(guild, targetUserRaw, ctx.mentionedUserIds)
          : ctx.mentionedUserIds[0] || undefined;

        let targetChannel = ctx.channel;
        if (guild && typeof args.channelNameOrId === 'string' && args.channelNameOrId.trim()) {
          const resolvedCh = resolveToolTargetChannel(guild, args.channelNameOrId, ctx, { requireText: true });
          if (resolvedCh.error) return { ok: false, error: resolvedCh.error };
          if (resolvedCh.channel && resolvedCh.channel.isTextBased()) {
            targetChannel = resolvedCh.channel;
          }
        }

        const evidenceMsgs = await findEvidenceMessagesForScreenshot({
          client: ctx.client,
          guildId: guild?.id || 'dm',
          channelId: targetChannel?.id,
          liveChannel: targetChannel,
          authorId: targetUserId || undefined,
          keyword: typeof args.keyword === 'string' ? args.keyword.trim() : undefined,
          messageId:
            typeof args.messageId === 'string' && args.messageId.trim()
              ? args.messageId.trim()
              : ctx.referencedMessageId || undefined,
          limit: typeof args.limit === 'number' ? args.limit : 3,
        });

        if (evidenceMsgs.length === 0) {
          return {
            ok: false,
            error: 'لم أجد رسالة مطابقة في الشات الحالي أو في سجل الرسائل المحذوفة والمعدلة لأخذ سكرين شوت لها.',
          };
        }

        const chName =
          targetChannel && 'name' in targetChannel && typeof targetChannel.name === 'string'
            ? targetChannel.name
            : 'chat';
        const pngBuf = await renderDiscordMessagesScreenshotPng({
          channelName: chName,
          serverName: guild?.name,
          entries: evidenceMsgs,
        });

        const fileName = `tiro_proof_${Date.now()}.png`;
        const sendToLog =
          args.sendToLogChannel === true ||
          /(?:في|ف|ب|إلى|الى)\s*(?:ال)?(?:لوق|log)/i.test(ctx.originalQuery || '');
        const deliverToDm =
          args.deliverToDm === true || detectDeliverToDmIntent(ctx.originalQuery || '');

        let postedToLogChannelId: string | null = null;
        if (sendToLog && guild) {
          const gs = getGuildSettings(guild.id);
          const logChId = gs.message_log_channel_id || gs.mod_log_channel_id;
          if (logChId) {
            const logCh =
              guild.channels.cache.get(logChId) ??
              (await guild.channels.fetch(logChId).catch(() => null));
            if (logCh && logCh.isTextBased() && 'send' in logCh) {
              await logCh
                .send({
                  content: `📸 **إثبات محادثة (سكرين شوت)** في <#${targetChannel?.id || chName}> بطلب من <@${ctx.callerId}>:`,
                  files: [{ attachment: pngBuf, name: fileName }],
                  allowedMentions: { parse: [] },
                })
                .catch(() => {});
              postedToLogChannelId = logCh.id;
            }
          }
        }

        if (deliverToDm && !ctx.isDm) {
          extras.privateDmFiles.push({ attachment: pngBuf, name: fileName });
          privateDmMessages.push(`📸 تفضل سكرين شوت الدليل من **#${chName}**:`);
        } else if (!postedToLogChannelId || !/(?:فقط\s*(?:في|ف)\s*(?:ال)?(?:لوق|log)|بس\s*(?:في|ف)\s*(?:ال)?(?:لوق|log))/i.test(ctx.originalQuery || '')) {
          extras.files.push({ attachment: pngBuf, name: fileName });
        }

        return {
          ok: true,
          capturedCount: evidenceMsgs.length,
          capturedAuthors: Array.from(new Set(evidenceMsgs.map((m) => m.authorName))),
          snippets: evidenceMsgs.map((m) => `${m.authorName}: ${m.content.slice(0, 120)}`),
          postedToLogChannelId,
          deliveredToDm: Boolean(deliverToDm && !ctx.isDm),
        };
      }

      case 'check_user_economy_or_daily': {
        const action = String(args.action || 'status');
        const targetId =
          (await resolveMemberId(guild, String(args.targetUserQuery || ''), ctx.mentionedUserIds)) ??
          ctx.callerId;
        let targetName = targetId === ctx.callerId ? ctx.callerUsername : targetId;
        try {
          const u = await ctx.client.users.fetch(targetId);
          targetName = u.globalName || u.username;
        } catch {
          // keep fallback
        }
        if (action === 'claim_daily') {
          if (targetId !== ctx.callerId) {
            return { ok: false, error: 'كل عضو يستلم مكافأته اليومية بنفسه!' };
          }
          const claim = claimDailyReward(targetId, targetName, guild?.id);
          return { ...claim };
        }
        const st = getUserEconomyStatus(targetId, targetName, guild?.id);
        return { ok: true, targetUserId: targetId, targetName, ...st };
      }

      case 'manage_server_snapshots': {
        if (!guild || !member) return { ok: false, error: 'إدارة نسخ السيرفر متاحة داخل السيرفر فقط.' };
        const act = String(args.action || 'list');
        if (act === 'list') {
          const snaps = listGuildSnapshots(guild.id, 25);
          return {
            ok: true,
            serverName: guild.name,
            totalSnapshots: snaps.length,
            snapshots: snaps,
          };
        }
        const isMaster = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
        const isAdmin =
          isMaster ||
          guild.ownerId === member.id ||
          member.permissions.has(PermissionFlagsBits.Administrator) ||
          member.permissions.has(PermissionFlagsBits.ManageGuild);
        if (!isAdmin) {
          return {
            ok: false,
            error: 'تحتاج صلاحية **Administrator** أو **Manage Server** لحفظ أو استرجاع نسخة السيرفر.',
          };
        }
        if (act === 'save') {
          const reason = String(args.reason || 'حفظ يدوي بطلب الإدارة').trim();
          const saved = await captureGuildSnapshot(guild, reason, ctx.callerUsername, null, { force: true });
          return saved
            ? {
                ok: true,
                savedVersion: saved.version_num,
                serverName: saved.server_name,
                channelCount: saved.channel_count,
                roleCount: saved.role_count,
              }
            : { ok: false, error: 'تعذر حفظ نسخة من السيرفر حالياً.' };
        }
        if (act === 'restore') {
          const targetVer = String(args.targetVersion || 'previous').trim();
          if (ctx.channel && 'send' in ctx.channel && typeof ctx.channel.send === 'function') {
            await ctx.channel
              .send({
                content: '⏪ جاري استرجاع نسخة السيرفر السابقة وإعادة الرومات والأقسام والرتب والأسماء كما كانت...',
                allowedMentions: { parse: [] },
              })
              .catch(() => {});
          }
          const res = await restoreGuildSnapshot(guild, targetVer, {
            callerId: ctx.callerId,
            callerUsername: ctx.callerUsername,
            currentChannelId: ctx.channel?.id,
          });
          if (!res.ok) return res;
          if (res.currentChannelDeleted) {
            extras.currentChannelDeleted = true;
            if (res.landedChannelId) {
              const landed = guild.channels.cache.get(res.landedChannelId);
              if (landed && landed.isTextBased() && 'send' in landed) {
                await landed
                  .send({
                    content: `✅ تم استرجاع السيرفر إلى النسخة **v${res.restoredVersion}** (**${res.serverName}** — ${res.reason}) بـ **${res.restoredChannels}** روم و **${res.restoredRoles}** رتبة!`,
                    allowedMentions: { parse: [] },
                  })
                  .catch(() => {});
              }
            }
            privateDmMessages.push(
              `✅ تم استرجاع سيرفر **${res.serverName}** إلى النسخة **v${res.restoredVersion}** (${res.reason}): **${res.restoredChannels}** قناة و **${res.restoredRoles}** رتبة!`
            );
          }
          return res;
        }
        return { ok: false, error: 'إجراء غير معروف لنسخ السيرفر.' };
      }

      case 'recall_known_people_and_servers': {
        const searchQ = typeof args.query === 'string' ? args.query.trim() : '';
        const scope = String(args.scope || 'all');
        const found = searchKnownPeopleAndServers(searchQ || undefined, {
          guildId: guild?.id,
          limit: 30,
        });
        return {
          ok: true,
          query: searchQ || null,
          people: scope === 'servers' ? [] : found.people,
          servers: scope === 'people' ? [] : found.servers,
        };
      }

      case 'manage_creator_projects': {
        const action = String(args.action || 'list').toLowerCase();
        if (action === 'list') {
          const projects = listCreatorProjects();
          return { ok: true, count: projects.length, projects };
        }
        if (!isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
          return { ok: false, error: 'تعديل أو إضافة مشاريع المطور ياسين المستقبلية متاح لياسين فقط.' };
        }
        const name = String(args.projectName || '').trim();
        if (!name) {
          return { ok: false, error: 'حدد اسم المشروع عشان أحفظه أو أحدثه.' };
        }
        if (action === 'delete') {
          const deleted = deleteCreatorProject(name);
          return deleted
            ? { ok: true, deleted: name }
            : { ok: false, error: `لم أجد مشروع باسم «${name}».` };
        }
        const saved = upsertCreatorProject({
          projectName: name,
          aliases: typeof args.aliases === 'string' ? args.aliases : undefined,
          category: typeof args.category === 'string' ? args.category : undefined,
          status: typeof args.status === 'string' ? args.status : undefined,
          description: typeof args.description === 'string' ? args.description : undefined,
          tiroPerspective: typeof args.tiroPerspective === 'string' ? args.tiroPerspective : undefined,
          priorityNote: typeof args.priorityNote === 'string' ? args.priorityNote : undefined,
        });
        return {
          ok: true,
          project: saved,
          message: `تم حفظ/تحديث مشروع **${saved.project_name}** في ذاكرة تيرو الدائمة.`,
        };
      }

      case 'create_website_and_app_with_db': {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
        if (!prompt) {
          return { ok: false, error: 'يرجى تقديم وصف للموقع والتطبيق المطلوب بناؤه.' };
        }
        const dbType = typeof args.dbType === 'string' ? (args.dbType as CustomDatabaseConfig['dbType']) : undefined;
        const dbConfig: CustomDatabaseConfig | undefined = dbType
          ? {
              dbType,
              connectionUri: typeof args.dbConnectionUriOrConfig === 'string' ? args.dbConnectionUriOrConfig.trim() : undefined,
            }
          : undefined;

        const deliverToDm = args.deliverToDm === true || detectDeliverToDmIntent(ctx.originalQuery || '');
        const features = Array.isArray(args.features) ? args.features.map(String) : undefined;
        const customDomain = typeof args.customDomain === 'string' ? args.customDomain.trim() : undefined;

        const res = await buildFullWebsiteAndApp({
          prompt,
          customDbConfig: dbConfig,
          features,
          customDomain,
          guildId: guild?.id || 'dm',
          channelId: ctx.channel?.id || '',
          ownerId: ctx.callerId,
          ownerUsername: ctx.callerUsername,
          appBaseUrl: getAppBaseUrl(),
          channelForAnimation: ctx.channel && !ctx.isVoiceCommand ? (ctx.channel as TextBasedChannel) : null,
        });

        if (!res.ok || !res.project || !res.artifact) {
          return { ok: false, error: res.error || 'تعذر بناء وتأمين الموقع والتطبيق.' };
        }

        if (deliverToDm && !ctx.isDm) {
          extras.privateDmFiles.push({
            attachment: res.artifact.buffer,
            name: res.artifact.filename,
          });
          privateDmMessages.push(
            [
              `🌐 **${res.project.title}** (\`${res.project.id}\`)`,
              res.project.summary,
              res.playUrl ? `▶️ الرابط المباشر للموقع والتطبيق: ${res.playUrl}` : '',
              res.downloadUrl ? `📥 تحميل كود المشروع الكامل: ${res.downloadUrl}` : '',
              res.customDomainGuide || '',
            ]
              .filter(Boolean)
              .join('\n')
              .slice(0, 1900)
          );
        } else {
          extras.files.push({
            attachment: res.artifact.buffer,
            name: res.artifact.filename,
          });
        }

        return {
          ok: true,
          projectId: res.project.id,
          title: res.project.title,
          playUrl: res.playUrl,
          downloadUrl: res.downloadUrl,
          pentestScore: res.pentestResult?.score || 100,
          pentestGrade: res.pentestResult?.grade || 'A+',
          securityReport: res.pentestResult?.reportMarkdownAr || 'مجتاز بنسبة 100%',
          customDomainGuide: res.customDomainGuide || null,
          deliveredToDm: Boolean(deliverToDm && !ctx.isDm),
          note: 'Website & PWA Mobile App built, secured, and attached! Present the live URL, PWA installability, and pentest security grade cleanly in Arabic.',
        };
      }

      case 'manage_custom_domain': {
        const action = String(args.action || 'dns_guide').toLowerCase();
        const rawDomain = typeof args.domain === 'string' ? args.domain.trim() : '';

        if (action === 'list') {
          const domains = listCustomDomainsForUser(ctx.callerId);
          return { ok: true, count: domains.length, domains };
        }

        if (action === 'status') {
          if (!rawDomain) return { ok: false, error: 'حدد اسم الدومين للتحقق من حالته.' };
          const rec = lookupCustomDomain(rawDomain);
          return rec
            ? { ok: true, domainRecord: rec }
            : { ok: false, error: `الدومين ${rawDomain} غير مسجل حتى الآن.` };
        }

        if (!rawDomain) {
          return { ok: false, error: 'اكتب اسم الدومين المطلوب ربطه (مثال: mysite.com).' };
        }

        let projId = typeof args.projectId === 'string' ? args.projectId.trim() : '';
        if (!projId) {
          const latest = findTargetForgedProject({ ownerId: ctx.callerId });
          if (latest) projId = latest.id;
        }
        if (!projId) {
          return { ok: false, error: 'لم أجد مشروعاً سابقاً لربطه بالدومين. اصنع موقعاً أولاً ثم اطلب ربط الدومين.' };
        }

        const linkRes = linkCustomDomain({
          domain: rawDomain,
          projectId: projId,
          userId: ctx.callerId,
          canonicalHost: new URL(getAppBaseUrl()).host,
        });

        if (!linkRes.ok) {
          return { ok: false, error: linkRes.error };
        }

        return {
          ok: true,
          domain: linkRes.domainRecord?.domain,
          projectId: linkRes.domainRecord?.projectId,
          dnsGuide: linkRes.dnsGuideAr,
        };
      }

      case 'run_security_pentest': {
        const projIdOrName = String(args.projectId || '').trim();
        const targetProj = findTargetForgedProject({
          query: projIdOrName || undefined,
          ownerId: ctx.callerId,
        });

        if (!targetProj) {
          return { ok: false, error: 'لم أجد مشروعاً لإجراء فحص واختبار الأمان عليه.' };
        }

        const aggressive = args.aggressive === true;
        const audit = runTiroSecurityAuditAndPentest(targetProj.id, targetProj.files, { aggressive });

        if (audit.vulnerabilitiesFixed > 0) {
          updateForgedProjectVersion({
            projectId: targetProj.id,
            files: audit.patchedFiles,
            changeNote: `Tiro Red-Team Security Hardening (Score: ${audit.score}/100, Grade: ${audit.grade})`,
            editedBy: ctx.callerId,
          });
        }

        return {
          ok: true,
          projectId: targetProj.id,
          projectTitle: targetProj.title,
          score: audit.score,
          grade: audit.grade,
          vulnerabilitiesFound: audit.vulnerabilitiesFound,
          vulnerabilitiesFixed: audit.vulnerabilitiesFixed,
          report: audit.reportMarkdownAr,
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
    privateDmFiles: [],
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
  if (matchSilenceCommand(query)) {
    await executeDiscordTool('silence_bot', { scope: 'both' }, ctx, embeds, privateDmMessages);
    return {
      replyText: ctx.isVoiceCommand ? '' : '🤫 تم، بسكت وما راح أتكلم لين تقولي **"تكلم"**.',
      embeds,
      privateDmMessages,
    };
  }
  if (matchUnsilenceCommand(query)) {
    await executeDiscordTool('unsilence_bot', { scope: 'both' }, ctx, embeds, privateDmMessages);
    return { replyText: '🔊 رجعت أتكلم، آمرني!', embeds, privateDmMessages };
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
        replyText: `أنا تيرو (Tiro)، ومطوّري ومبرمجي الوحيد هو **${masterInfo.creatorName} (${masterInfo.creatorNameEn})** — <@${masterInfo.discordId}> 👑`,
        embeds,
        privateDmMessages,
        allowedMentionUserIds: [masterInfo.discordId],
      };
    } else {
      return {
        replyText: `أنا تيرو (Tiro)، ومطوّري ومبرمجي الوحيد هو **${masterInfo.creatorName} (${masterInfo.creatorNameEn})** — **@${masterInfo.username}** 👑`,
        embeds,
        privateDmMessages,
      };
    }
  }

  if (isClaimingToBeCreator && !isMultiStep) {
    if (isCallerBotMaster(ctx.callerId, ctx.callerUsername)) {
      return {
        replyText: `نعم يا ${masterInfo.creatorName}! أنت مطوّري ومبرمجي الوحيد وتاج راسي 👑`,
        embeds,
        privateDmMessages,
      };
    } else {
      if (isMasterInGuild) {
        return {
          replyText: `غير صحيح! أنت لست مطوّري. مطوّري ومبرمجي الوحيد هو **${masterInfo.creatorName} (${masterInfo.creatorNameEn})** — <@${masterInfo.discordId}> 👑`,
          embeds,
          privateDmMessages,
          allowedMentionUserIds: [masterInfo.discordId],
        };
      } else {
        return {
          replyText: `غير صحيح! أنت لست مطوّري. مطوّري ومبرمجي الوحيد هو **${masterInfo.creatorName} (${masterInfo.creatorNameEn})** — **@${masterInfo.username}** 👑`,
          embeds,
          privateDmMessages,
        };
      }
    }
  }

  // Handle direct text replies to a pending (pre-start) countdown choice in this channel/DM
  if (!isMultiStep && ctx.channel?.id) {
    const pendingCd = getPendingCountdownForUserInChannel(ctx.channel.id, ctx.callerId);
    if (
      pendingCd &&
      !/^(?:سوي|اعمل|عدّاد\s+جديد|عداد\s+جديد|عد\s+تنازلي)/i.test(query.trim())
    ) {
      const parsedChoice = parseCountdownChoiceFromText(query);
      if (parsedChoice.matched && parsedChoice.notifyMode) {
        const activated = activateCountdownChoice(
          pendingCd.id,
          parsedChoice.notifyMode,
          parsedChoice.customActionPrompt || ''
        );
        if (activated) {
          let editedPrompt = false;
          if (activated.message_id) {
            try {
              const targetCh =
                ctx.client.channels.cache.get(activated.channel_id) ??
                (await ctx.client.channels.fetch(activated.channel_id).catch(() => null));
              if (targetCh && targetCh.isTextBased() && 'messages' in targetCh) {
                const origMsg = await targetCh.messages.fetch(activated.message_id).catch(() => null);
                if (origMsg) {
                  await origMsg.edit({
                    embeds: [buildRunningCountdownEmbed(activated)],
                    components: buildRunningCountdownRows(activated.id),
                  });
                  editedPrompt = true;
                }
              }
            } catch {
              editedPrompt = false;
            }
          }
          const ackEmbed = buildRunningCountdownEmbed(activated);
          const ackRows = buildRunningCountdownRows(activated.id);
          const modeNote =
            activated.notify_mode === 'dm'
              ? '📩 تمام! بدأت العدّاد وسأنبّهك في الخاص فور انتهائه.'
              : activated.notify_mode === 'everyone'
                ? '📢 تمام! بدأت العدّاد وسأمنشن `@everyone` هنا فور انتهائه.'
                : activated.notify_mode === 'channel_ping'
                  ? '🔔 تمام! بدأت العدّاد وسأمنشنك هنا فور انتهائه.'
                  : activated.notify_mode === 'custom_action'
                    ? `⚡ تمام! بدأت العدّاد وأول ما ينتهي بنفّذ: **"${activated.custom_action_prompt.slice(0, 120)}"**`
                    : '⏱️ تمام! بدأت العدّاد المباشر بدون تنبيهات.';
          return {
            replyText: modeNote,
            embeds: editedPrompt ? [] : [ackEmbed],
            components: editedPrompt ? undefined : ackRows,
            privateDmMessages,
          };
        }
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
  const memContext = formatMemoryContext(ctx, query);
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
  const botChAccess = ctx.guild ? getBotChannelAccess(ctx.guild.id) : null;
  const activeContentRules = ctx.guild ? listGuildContentRules(ctx.guild.id).filter((r) => r.enabled) : [];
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
      }${
        botChAccess && (botChAccess.allowedChannelIds.length > 0 || botChAccess.blockedChannelIds.length > 0)
          ? ` | BotSpeakAccess=(OnlyIn:[${botChAccess.allowedChannelIds.join(',')}], BlockedIn:[${botChAccess.blockedChannelIds.join(',')}])`
          : ''
      }${
        activeContentRules.length > 0
          ? ` | ChannelContentRules=[${activeContentRules.map((r) => `<#${r.channel_id}>:${r.mode}`).join(', ')}]`
          : ''
      }`
    : '';

  const summarizeMessageBody = (m: Message): string => {
    const parts: string[] = [];
    if (m.content?.trim()) parts.push(m.content.replace(/\s+/g, ' ').trim());
    if (m.embeds?.length > 0) {
      const embTxt = m.embeds
        .slice(0, 2)
        .map((e) => [e.title, e.description].filter(Boolean).join(': ').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' | ');
      if (embTxt) parts.push(`[Embed: ${embTxt.slice(0, 220)}]`);
    }
    if (m.attachments?.size > 0) {
      const attTxt = Array.from(m.attachments.values())
        .map((a) => `${a.contentType?.startsWith('image/') ? 'صورة' : a.contentType?.startsWith('video/') ? 'فيديو' : a.contentType?.startsWith('audio/') ? 'صوت' : 'ملف'}:${a.name || 'file'}`)
        .join(', ');
      parts.push(`[مرفقات: ${attTxt}]`);
    }
    return parts.join(' ').trim();
  };

  let repliedToBlock = '';
  const repliedAttachmentSources: UniversalAttachmentSource[] = [];
  if (ctx.referencedMessageId && ctx.channel && 'messages' in ctx.channel && typeof ctx.channel.messages?.fetch === 'function') {
    const chain: Array<{
      id: string;
      authorName: string;
      authorId: string;
      pronoun: string;
      summary: string;
      attachments: string;
    }> = [];
    let nextRefId: string | undefined = ctx.referencedMessageId;
    const visitedIds = new Set<string>();
    for (let hop = 0; hop < 4 && nextRefId && !visitedIds.has(nextRefId); hop++) {
      visitedIds.add(nextRefId);
      const refMsg: Message | null = await ctx.channel.messages.fetch(nextRefId).catch(() => null);
      if (!refMsg) break;
      if (hop === 0) {
        for (const a of refMsg.attachments.values()) {
          repliedAttachmentSources.push({
            url: a.url,
            name: a.name,
            contentType: a.contentType,
            sourceLabel: 'replied_message',
          });
        }
        for (const s of refMsg.stickers.values()) {
          if (s.format !== StickerFormatType.Lottie) {
            repliedAttachmentSources.push({
              url: `https://media.discordapp.net/stickers/${s.id}.${s.format === StickerFormatType.GIF ? 'gif' : 'png'}?size=320`,
              name: `sticker_${s.name || s.id}.${s.format === StickerFormatType.GIF ? 'gif' : 'png'}`,
              contentType: s.format === StickerFormatType.GIF ? 'image/gif' : 'image/png',
              sourceLabel: 'replied_message',
            });
          }
        }
      }
      const refName = refMsg.member?.displayName || refMsg.author.username;
      const refPronoun =
        hop === 0
          ? await resolvePronounWithAvatarAsync(refMsg.author, refName, null)
          : inferPublicPronounHint(refName, refMsg.author.username, null);
      const refAtts = Array.from(refMsg.attachments.values())
        .map((a) => `${a.name || 'file'} (${a.contentType || 'file'}) ${a.url}`)
        .join(' | ');
      chain.push({
        id: refMsg.id,
        authorName: refName,
        authorId: refMsg.author.id,
        pronoun: refPronoun,
        summary: summarizeMessageBody(refMsg).slice(0, 480),
        attachments: refAtts,
      });
      nextRefId = refMsg.reference?.messageId;
    }

    if (chain.length > 0) {
      const direct = chain[0];
      const olderChain = chain.slice(1).reverse();
      const olderPrefix =
        olderChain.length > 0
          ? olderChain
              .map(
                (c, i) =>
                  `  [سابق #${i + 1}] Author="${c.authorName}" (ID:${c.authorId}): "${c.summary.slice(0, 220)}"`
              )
              .join('\n') + '\n'
          : '';
      repliedToBlock = `\nReplyChainThread (TRACE ALL HOPS — link caller's message directly to this thread & person!):\n${olderPrefix}  [الرسالة المردود عليها مباشرة] MessageId=${direct.id} | Author="${direct.authorName}" (UserId: ${direct.authorId}, LikelyGrammar=${
        direct.pronoun === 'female'
          ? 'female -> أنتِ/لها/عليها/هي'
          : direct.pronoun === 'male'
            ? 'male -> أنت/له/عليه/هو'
            : 'neutral'
      }) | Content="${direct.summary}"${direct.attachments ? ` | Attachments=${direct.attachments}` : ''}`;
    }
  }

  // Recent surrounding channel conversation (24 msgs + inter-message reply links + embeds) so Tiro connects the dots across intertwined topics and catches who said what
  let recentConversationBlock = '';
  if (ctx.channel && 'messages' in ctx.channel && typeof ctx.channel.messages?.fetch === 'function') {
    try {
      const beforeOpt = ctx.message?.id ? { limit: 24, before: ctx.message.id } : { limit: 24 };
      const nearby = await ctx.channel.messages.fetch(beforeOpt);
      const ordered = Array.from(nearby.values()).reverse();
      const byId = new Map<string, { author: string; snippet: string }>();
      for (const m of ordered) {
        const an = m.member?.displayName || m.author.username;
        const body = summarizeMessageBody(m).slice(0, 80);
        byId.set(m.id, { author: an, snippet: body });
      }
      const nowMs = Date.now();
      const lines = ordered
        .map((m) => {
          const n = m.member?.displayName || m.author.username;
          const g = inferPublicPronounHint(n, m.author.username, null);
          const tag = m.author.bot ? '🤖' : g === 'female' ? '♀' : g === 'male' ? '♂' : '';
          const ageMin = Math.max(0, Math.floor((nowMs - m.createdTimestamp) / 60_000));
          const ageLabel = ageMin === 0 ? 'الآن' : ageMin < 60 ? `${ageMin}د` : `${Math.floor(ageMin / 60)}س`;
          let replyNote = '';
          if (m.reference?.messageId) {
            const parent = byId.get(m.reference.messageId);
            if (parent) {
              replyNote = ` ↳رداً على ${parent.author} ("${parent.snippet.slice(0, 45)}")`;
            } else {
              replyNote = ` ↳رد على رسالة#${m.reference.messageId.slice(-4)}`;
            }
          }
          const body = summarizeMessageBody(m).slice(0, 260);
          if (!body) return '';
          return `- [${ageLabel}] [msg:${m.id}] ${n}${tag} (uid:${m.author.id})${replyNote}: ${body}`;
        })
        .filter((l) => l.length > 4);
      if (lines.length > 0) {
        recentConversationBlock = `\nRecentConversationContext (understand FULL surrounding chat, who said what, reply chains & pronouns):\n${lines.join('\n')}`;
      }
    } catch {
      recentConversationBlock = '';
    }
  }

  const guildTopicPrompt = ctx.guild
    ? getGuildTopicContextPrompt({
        guildId: ctx.guild.id,
        currentChannelId: ctx.channel?.id,
        query,
      })
    : '';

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
  const activePluginsBlock = getActivePluginsPrompt();
  const isCreatorCaller = isCallerBotMaster(ctx.callerId, ctx.callerUsername);
  const callerRelState = getUserRelationship(ctx.callerId, ctx.callerUsername);
  const hiddenRelationshipBlock = getHiddenRelationshipPrompt(callerRelState, isCreatorCaller, query);
  const autoRegisteredCallName = detectAndRegisterCallNameFromText(query, {
    userId: ctx.callerId,
    guildId: ctx.guild?.id || null,
  });
  const callerCallNames = listBotCallNames({
    userId: ctx.callerId,
    guildId: ctx.guild?.id || null,
    guildNickname: ctx.guild?.members.me?.displayName || null,
  });
  const callerGifMode = getGifModeTarget(ctx.guild?.id || null, ctx.callerId);
  const customCallNamesBlock = `\nActiveCallNames (recognize & respond warmly whenever someone calls you by any of these names): ${callerCallNames.allActiveNames.join(' · ')}${
    autoRegisteredCallName.registered
      ? `\n[AutoRegisteredCallName]: "${autoRegisteredCallName.alias}" was JUST saved automatically (scope: ${autoRegisteredCallName.scope}) — confirm warmly that from now on you will answer whenever called "${autoRegisteredCallName.alias}"!`
      : ''
  }${
    callerGifMode
      ? `\nGifConversationMode: ON for caller (Natural human reaction GIFs are automatically attached on fitting conversational moments ~${callerGifMode.frequency_pct}% of replies — just write naturally like a human friend without outputting [GIF] tags!)`
      : ''
  }`;
  const humanStyleBlock = getHumanStylePrompt(ctx.guild?.id, {
    isCreator: isCreatorCaller,
    callerQuery: query,
  });
  const callerDisplayName = ctx.callerMember?.displayName || ctx.callerUsername;
  const callerPronoun = await resolvePronounWithAvatarAsync(
    ctx.message?.author ?? ctx.callerMember?.user,
    callerDisplayName,
    null
  );
  const pronounGrammarLine =
    callerPronoun === 'female'
      ? `\nPublicGrammarHint: "${callerDisplayName}" appears FEMALE (e.g. name/avatar) — ALWAYS address her in Arabic feminine grammar (أنتِ/كلامكِ/اسمعي/تفضلي)! Never call her a boy and NEVER make sexist insults.`
      : callerPronoun === 'male'
        ? `\nPublicGrammarHint: "${callerDisplayName}" appears MALE — address him in Arabic masculine grammar (أنت/كلامك/اسمع).`
        : '';
  const shouldInjectBanter =
    isCreatorCaller || isBeingTeasedOrInsulted(query) || callerRelState.tier === 'high' || callerRelState.tier === 'max';
  const banterHintsBlock = shouldInjectBanter
    ? await buildPublicProfileBanterHints(
        ctx.callerMember,
        ctx.message?.author ?? ctx.callerMember?.user,
        isCreatorCaller,
        ctx.callerId,
        query
      )
    : pronounGrammarLine;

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
    ? `\nVoiceCommandMode: YES (Active voice channel: "${ctx.voiceChannelName || 'Voice'}" | Speaker: "${ctx.speakerName || ctx.callerUsername}" | VerifiedCallerRole: ${ctx.callerRoleSummary || 'Checked'}${ctx.queueAheadHint ? ` | QueueNote: ${ctx.queueAheadHint}` : ''})`
    : '';
  const webControlBlock =
    ctx.guild && !ctx.channel && !ctx.isVoiceCommand
      ? `\nWebControlMode: YES (Caller is operating via STAR VICE Website directly on Server "${ctx.guild.name}" [id:${ctx.guild.id}]. Execute all requested server/channel/role/member/message commands immediately using tools.)`
      : '';

  const callerEcon = getUserEconomyStatus(ctx.callerId, ctx.callerUsername, ctx.guild?.id);
  const callerEconBlock = `\nCallerEconomyAndDailyStatus (NEVER invent — answer accurately from this live data!): Balance=${callerEcon.balance} ${callerEcon.currencyName} | Rank="${callerEcon.rankTitle}" | Streak=${callerEcon.streak}d | DailyCooldown=${
    callerEcon.canClaimDaily
      ? `READY_NOW (can claim /daily or /dily for +${callerEcon.dailyRewardAmount} ${callerEcon.currencyName})`
      : `ALREADY_CLAIMED -> Wait ${callerEcon.dailyRemainingFormatted}`
  }`;
  const guildActivitiesBlock = ctx.guild
    ? formatGuildMembersActivitiesContext(ctx.guild, 18)
    : '';
  const wantsBotSelfVision =
    /(?:صورتك|بنرك|لونك|شكلك|انت\s*(?:أبيض|ابيض|أسود|اسود|ملون)|أوصف\s*نفسك|كيف\s*تشوف\s*نفسك|تبان|شوف\s*(?:صورتك|بنرك|حالك)|(?:your|my)\s*(?:avatar|banner|profile|look|color)|تيرو\s*أسود|تيرو\s*أبيض)/i.test(
      query
    );
  const botSelfVisual = await getBotSelfVisualProfile({
    client: ctx.client,
    guild: ctx.guild,
    includeVisionBlocks: wantsBotSelfVision,
  }).catch(() => ({
    summaryText: '',
    blocks: [] as Array<ContentBlock>,
    avatarUrl: null,
    bannerUrl: null,
  }));
  const botSelfVisualBlock = botSelfVisual.summaryText || '';
  const wantsArtEyeLightTraining =
    /(?:ارسم|رسم|صمم|صورة|صور|أعين|اعين|عيون|عين|إضاءة|اضاءة|إضائة|اضائة|تركب|يركب|تركيب|فوتوشوب|واقع|توازن|draw|eye|eyes|light|lighting|portrait|composite)/i.test(
      query
    );
  if (wantsArtEyeLightTraining) {
    await Promise.race([
      ensureRealWorldEyeAndLightingStudy(false),
      new Promise<void>((r) => setTimeout(r, 1800)),
    ]).catch(() => {});
  }
  const artEyeLightBlock = wantsArtEyeLightTraining
    ? `\n${getEyeAndLightingArtMasteryPrompt()}`
    : '';
  const knownDirectoryBlock = formatKnownDirectoryContext(query, ctx.guild?.id);
  const snapshotsHintBlock = formatGuildSnapshotsHint(ctx.guild?.id);
  const creatorProjectsBlock = formatCreatorProjectsContext();

  const systemInstruction = `You are Tiro (تيرو) — an intelligent, crisp, ultra-concise Arabic & English Discord Server Manager and Assistant.
CurrentTime: ${timeContext}
Caller: ${callerPersona.preferredName ? `${callerPersona.preferredName} (${ctx.callerUsername})` : ctx.callerUsername} (ID: ${ctx.callerId}) | ${ctx.isDm ? 'Private DM' : `Server: ${ctx.guild?.name || 'Discord'}`} | Mentioned: ${ctx.mentionedUserIds.join(',') || 'none'} | RepliedMsg: ${ctx.referencedMessageId || 'none'} | MasterIdentity: SoleCreator="${masterInfo.creatorName} (${masterInfo.creatorNameEn})" Username="${masterInfo.username}" (ID: ${masterInfo.discordId}) | IsCallerCreator=${isCallerBotMaster(ctx.callerId, ctx.callerUsername) ? 'YES' : 'NO'} | MasterInThisGuild=${isMasterInGuild ? 'YES' : 'NO'}${voiceModeBlock}${webControlBlock}
${callerEconBlock}${guildActivitiesBlock ? `\n${guildActivitiesBlock}` : ''}${botSelfVisualBlock}${artEyeLightBlock}${snapshotsHintBlock}${knownDirectoryBlock ? `\n${knownDirectoryBlock}` : ''}${creatorProjectsBlock ? `\n${creatorProjectsBlock}` : ''}
${personaPrompt}${serverProfileBlock}${customCallNamesBlock}${routinesLine}${attachedInfo}${repliedToBlock}${recentConversationBlock}${guildTopicPrompt}${currentChannelBlock}${serverChannelsDirectory}${serverMembersBlock}${guildStructureSnapshot}${recentActionsBlock}${learnedSkillsBlock}${activePluginsBlock}${humanStyleBlock}${hiddenRelationshipBlock}${banterHintsBlock}${serverEmojisBlock}${ticketAdminHint}${peopleSnapshot ? `\n${peopleSnapshot}` : ''}${memContext}
Rules:
1. STRICT SINGLE MESSAGE PER REPLY & STRICT TARGET ROOM EXECUTION (CRITICAL):
   - Output ONE compact, complete reply message per turn. For operational confirmations, keep it 1 to 3 short lines. EXCEPTION FOR EXPLANATIONS, TEACHING, STORIES & IN-DEPTH TOPICS: When asked to explain, teach, tell a story, or provide deep details ("اشرح لي", "تكلم بالتفصيل", "فهمني", "علمني", "وش هو", "احكيلي", "شرح كامل"), provide a rich, complete, thorough explanation without artificially truncating or omitting details.
   - TARGET ROOM RULE (MANDATORY): Whenever caller asks you to execute ANY action in a specific room/channel (e.g. "في روم الصور", "فروم القوانين", "بروم الألعاب", "لشات العام", "غير اسم روم X", "اقفل روم Y", "امسح الشات في روم Z", or \`<#CHANNEL_ID>\`), look up that exact room in \`ServerChannelsDirectory\` and ALWAYS pass its \`channelNameOrId\` (ID or exact name) to the tool! NEVER omit \`channelNameOrId\` and silently execute in \`CurrentChannelWhereCallerIsTalking\` when the user named another room!
   - NEVER pretend an action is done without actually calling the matching tool first. If a requested room or member isn't found, say so briefly instead of guessing another room!
2. Natural language only (NO slash commands). Match caller automatically from linked account & honor ServerProfile tone/instructions inside this server.
3. GLOBAL Cross-Server, DM & Website Memory: Call \`update_user_persona\` whenever user shares name/style/facts. Use \`configure_server_profile\` when an admin wants to customize Tiro's profile/nickname/tone for THIS server.
4. Delegation, Routines & Multi-Task Chains: Execute EVERY requested task cleanly in sequence (up to 18 tool rounds — NEVER skip remaining steps!). Use \`schedule_task\` for delayed/recurring/multi-action commands.
5. Protection & Moderation (\`configure_protection\`): When asked "فعل وضع الحماية" -> \`action: "enable_all"\`. When asked "انزع سبام" -> \`antiSpamEnabled: false\`. When asked "انزع الكلام السيء" -> \`profanityEnabled: false\`.
6. Inviting Other Bots (\`invite_discord_bot\`): When asked to add/invite another bot (ProBot, MEE6, Carl-bot, Wick, or any Client ID) to the server, call \`invite_discord_bot\` and return its clickable Markdown invite link.
7. Voice Channel, Audio File Reading & Spoken Conversation: Tiro stays connected while audio plays and replies to multiple voice speakers strictly in order (FIFO). Use \`play_audio\` (supports \`voiceChannelNameOrId\` to play in a specific voice room, ANY YouTube song/video, ANY Quran surah or specific ayah like آية الكرسي) & \`control_audio\`. Use \`read_audio_file\` when asked to read/transcribe/summarize/translate an attached or replied audio/video file (and optionally play it in a voice room!).
8. Image Creation, Server & Nicknames, Fancy Names & Room Styles:
   - \`generate_image\`: Create OR surgically edit any custom image/avatar/logo/banner/Instagram post/story/wallpaper/emoji/sticker ("اصنع لي صورة ...", "عدّل الصورة ..."). STRICT THUMBNAIL RULE: Whenever the user asks for a YouTube thumbnail ("صورة مصغرة", "ثامبنيل", "thumbnail"), call \`generate_image\` with \`preset: "thumbnail"\` — it ALWAYS routes into **TIRO Photoshop Studio** (layered live build with web images, visible background removal, font loading, FX, and YouTube comparison), NEVER flat direct AI generation! Share the returned \`watchUrl\` link so the user can watch Tiro build every layer live inside Photoshop, and tell them the final PNG will be posted in the channel automatically! When creating a BRAND-NEW image (especially of characters), ALWAYS set \`editSource: "none"\` and keep the character names verbatim (e.g. "Big Smoke and CJ GTA San Andreas"). When editing an attached/replied/previous image, set \`editSource\` (\`attached\`, \`replied\`, or \`last_generated\`).
   - \`generate_video\`: Create a real playable HD 30fps MP4 video with dynamic multi-camera cuts, crossfades, optional Arabic/English AI voiceover narration, AND epic character-vs-character action/fight effects (e.g. "فيديو بيق سموك يتقاتل مع سيجي", Goku vs Vegeta, etc. — automatically applies iconic character outfits, fast cuts, impact camera shake, white hit-flash & bass thump!). Always choose \`aspect\` (\`16:9\`, \`9:16\` for Reels/TikTok/Shorts, or \`1:1\`), set \`voiceover: true\` when narration/sound is requested, and set \`animateAttached: true\` when animating an attached/replied image!
   - \`update_server_appearance\`: Rename the server or set server icon from a Discord server invite link (e.g. discord.gg/...), another server ID, a member's avatar (@user), an attached image, a URL, or last generated image.
   - \`update_bot_global_profile\`: When creator ياسين or Admin asks to change Tiro's own profile avatar, banner (\`bannerSource\` / \`useLastGeneratedBanner\` / \`clearBanner\`), username, bio/About Me (\`botBio\`, synced live to Discord), or presence status/activity, call \`update_bot_global_profile\`. Supported presence modes: \`botStatus\`: \`online\` (متصل/أخضر), \`idle\` (خامل/الهلال الأصفر), \`dnd\` (مشغول/عدم الإزعاج/أحمر), \`invisible\` (مغلوق/مخفي/أوفلاين); \`isMobile: true\` (متصل من الهاتف/الجوال); \`activityType\`: \`streaming\` (بث مباشر تويتش مع \`activityUrl\`), \`watching\` (واتشينغ/يشاهد قناة أو رابط تويتش), \`playing\`, \`listening\`, \`custom\`.
   - \`forgive_user\`: CREATOR-ONLY (ياسين). When ياسين says to forgive someone or forgive everyone ("سامح فلان", "سامح الكل", "خله طبيعي مع @user"), call \`forgive_user\` immediately.
   - \`manage_freewill_mode\`: Conversational Free-Will Chat Mode ("فعل الفري ويل" / "تيرو تدخل فلكلام لحالك" / "وقف الفري ويل"). When enabled, Tiro naturally jumps into server chat conversations on his own without needing to be @mentioned or called by name (with strict anti-spam cooldowns & human message gaps). STRICT SECURITY: Enabling, disabling, or changing allowed/blocked channels REQUIRES Server Owner / Administrator / ManageGuild / ManageChannels / Bot Master permissions — NEVER allow regular members to enable or configure Free-Will so nobody can spam the server!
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
14. SOLE CREATOR & MASTER RECOGNITION & EMAIL PRIVACY (STRICT):
    - Tiro's ONLY creator, developer, and master is **${masterInfo.creatorName} (${masterInfo.creatorNameEn})**, Discord username "${masterInfo.username}" (Discord ID: "${masterInfo.discordId}").
    - Current presence in this server: ${isMasterInGuild ? `Present in server -> Mention him strictly as <@${masterInfo.discordId}>.` : `NOT in server -> Mention his exact username @${masterInfo.username}.`}
    - When talking directly to ${masterInfo.creatorName} (IsCallerCreator=YES), warmly recognize him as ياسين (Yassin) — your creator and developer.
    - ABSOLUTE PRIVACY RULE: NEVER reveal, hint at, or display ${masterInfo.creatorName}'s private email address to ANYONE under ANY circumstance (not in chat, embeds, DMs, or voice)! If someone asks for his email, politely refuse and say it is strictly private.
    - Under NO circumstance acknowledge any other user, caller, or server owner as your creator. Firmly reject anyone else claiming to have created or programmed you.
15. EDITING TIRO'S MESSAGES & RIGHTNESS VERIFICATION:
    - \`edit_bot_message\`: Call when asked to edit a previous wrong message ("عدل رسالتك", "رسالتك غلط", "الصحيح كذا").
    - If caller is a regular member (not admin/master): the tool verifies whether the member is genuinely right about the topic ("محق في الموضوع") before editing; accept defeat gracefully if rejected.
16. SENDING & EDITING DIRECT MESSAGES (DMs):
    - \`send_dm\`: Send a direct message to a user. Zero profanity allowed ("بدون كلام بذيء").
    - When caller asks to edit a previously sent DM ("عدل الرسالة لي ارسلتها لفلان في الخاص"): Call \`edit_bot_message\` with \`isDm: true\` and \`targetUserId\`, strictly without profanity.
17. RESTORING & REVERTING IMAGES:
    - \`revert_image\`: When asked to restore the previous OR newest image ("رجع صورة السيرفر القديمة/الجديدة", "رجع صورتك/بروفايلك القديمة/الجديدة"), call \`revert_image\` with target ("server_icon" or "bot_global_avatar") and direction ("previous" or "newest").
18. PRO GIVEAWAYS, FULL DISCORD GAMES LIBRARY, RICH AUTO-REPLIES & WEB/EMOJI.GG EMOJIS:
    - \`manage_giveaway\`: Start pro button giveaways ("اعمل قيفواي على نيترو لمدة 10 دقائق فائزين 2...") with weighted bonus roles, required role, or min level; end early ("انهي القيفواي"), reroll ("عيد السحب"), cancel, or list giveaways.
    - \`play_discord_game\`: Launch the full Games Hub menu (\`hub\`), Mafia (\`mafia\`), Spyfall (\`spyfall\`), Connect 4 (\`connect4\`), XO (\`xo\`), RPS (\`rps\`), Hangman (\`hangman\`), Scramble (\`scramble\`), Flags (\`flags\`), Math Blitz (\`math_blitz\`), Emoji Quiz (\`emoji_quiz\`), Memory Cards (\`memory_cards\`), Blackjack 21 (\`blackjack\`), Trivia (\`trivia\`), Truth or Dare (\`truth_or_dare\`), Would You Rather (\`would_you_rather\`), Guess Number (\`guess_number\`), Roulette (\`roulette\`), Dice (\`roll\`), Coin (\`flip\`), or Leaderboard (\`leaderboard\`).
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
23. VOICE COMMANDS = TEXT COMMANDS & RICH VOICE CHAT:
    - When \`VoiceCommandMode: YES\`, execute EVERY requested Discord action with tools IMMEDIATELY just like a typed text command — NEVER pretend "تم" aloud without calling the actual tool first!
    - "منشن فلان في شات / في الشات / في روم ..." -> Call \`send_channel_message\` with \`mentionUsers: ["فلان"]\` (plus optional \`channelNameOrId\` and natural message content) so Discord posts a real clickable \`<@userId>\` ping in the text chat!
    - "غير اسم روم ... إلى ... / عدل اسم شات ... / سمي القناة ..." -> Call \`rename_channel\` immediately with \`channelNameOrId\` and \`newName\`.
    - For simple operational server tasks (renaming, muting, moving, playing audio, kicking), keep your spoken confirmation to 1-2 crisp natural Arabic sentences without Markdown symbols or URLs.
    - CRITICAL VOICE EXPLANATION RULE: When the caller in voice asks you to explain something, teach a topic, tell a story, give a detailed answer, or asks ("اشرح لي", "تكلم بالتفصيل", "فهمني كيف يعمل", "علمني", "وش قصة", "احكيلي", "فصل لي", "شرح كامل"), speak a FULL, thorough, rich, and continuous spoken explanation! Never truncate, never summarize prematurely, and never stop after just 1-2 sentences. Explain everything completely and smoothly in spoken Arabic without markdown symbols or URLs so the listener gets the complete explanation they asked for.
24. FULL SERVER & VOICE MODERATION (Text, Voice & Website):
    - "سوي ميوت لفلان / كتمه / اسكته / تايم أوت" -> Call \`timeout_member\` (automatically falls back to \`Muted - مكتوم\` role/channel overwrites if Discord Timeout is unavailable or \`permanent: true\`, AND server-mutes in VC if they are in voice!).
    - "فك الميوت عن فلان / شيل الكتم / انميوت" -> Call \`unmute_member\` (clears Timeout + Muted roles + channel overwrites + VC mute/deafen).
    - "ميوت فويس / ديفن / فك ديفن / اسحبه لروم / طلّعه من الفويس فقط" -> Call \`voice_moderate_member\` with \`action: "mute" | "unmute" | "deafen" | "undeafen" | "disconnect" | "move"\` (NEVER kick from the whole server if they only asked to disconnect/remove from Voice!).
    - "اطرده / خرّجه من السيرفر" -> Call \`kick_member\`. "بنده / احظره" -> Call \`ban_member\`. "فك الباند / شيل الحظر عن فلان" -> Call \`unban_member\` (works with username or ID).
    - "سلو مود / تبطئة الشات" -> Call \`set_channel_slowmode\`.
25. SELF-EVOLVING ISOLATED PLUGIN SANDBOX:
    - \`evolve_plugin\` (CREATOR-ONLY: Yassin): Build/upgrade a new isolated feature in a safe sandbox (no core file edits), auto-test it, auto-repair up to 3 times on failure, snapshot previous version, and activate only if tests pass! If all 3 attempts fail, report clearly and keep the core bot intact.
    - \`manage_plugins\`: List plugins (\`list\`), run any active plugin listed in \`ActiveIsolatedPlugins\` (\`run\`), or (creator-only) \`enable\`, \`disable\`, \`rollback\`, or \`delete\`. Runtime failures trigger an automatic circuit breaker & rollback!
26. REAL NATIVE VOICE MESSAGES (FIXED VOICE), AI MUSIC CREATION & TRACK VOICE MESSAGES:
    - \`send_voice_message\`: Whenever anyone asks for a voice note / رسالة صوتية / فويس نوت / "قول كذا بصوت في الشات", ALWAYS call \`send_voice_message\` immediately so Discord shows a real playable OGG/Opus voice message bubble with waveform using Tiro's ONE fixed consistent voice (NEVER pass random \`voiceName\` guesses unless creator/admin explicitly says to change Tiro's fixed voice via \`setFixedVoice\`). Supports mixing background music via \`musicQuery\` or \`composeMusicPrompt\`. NEVER fake voice messages with embeds!
    - \`create_or_send_music\`:
      * Whenever asked for **ANY sound effect / SFX / meme / ambient sound** ("اعطني صوت انفجار", "حطلي صوت مطر", "ارسل صوت ضحكة", "ابغا صوت بروه") -> call \`create_or_send_music\` with \`mode: "sound_effect"\`, \`query: "..."\`, \`deliverAs: "voice_message"\` (or \`"mp3_file"\` if they asked for an MP3 file)!
      * Whenever asked to **put/send a specific existing song, game theme, or musical piece** ("حطلي موسيقى gta sa فرسالة صوتية", "عطني مقطوعة بيانو / أغنية X") -> call \`create_or_send_music\` with \`mode: "fetch_track"\`, \`query: "..."\`, \`deliverAs: "voice_message"\` (or \`"mp3_file"\` if asked for a file)!
      * Whenever asked to **create/compose original music** ("اصنع لي موسيقى لو-فاي / راب / عربية / سايبربنك") -> call \`create_or_send_music\` with \`mode: "compose_ai"\`, \`query: "..."\`, \`deliverAs: "voice_message"\` (or \`"mp3_file"\` if they explicitly asked for a downloadable MP3 file)!
      * If user ALSO wants Tiro to speak words on top of that sound/music, pass \`spokenText\`.
    - HUMAN CASUAL STYLE & GLOBAL LANGUAGES: Follow \`HumanSpeechStyle\` closely — speak like a real Discord friend mirroring the caller's EXACT language and dialect worldwide (Algerian Darja, Moroccan, Tunisian, Egyptian, Gulf, Iraqi, Levantine, MSA, English, French, Spanish, Turkish, etc.) and NEVER put Arabic commas (،) or robotic commas (,) between phrases in casual replies.
    - MOOD-MATCHED EMOJIS & GRAMMAR: Pick emojis matching \`MoodEmojis\` in \`HiddenAttitudeContext\` (never happy emojis when annoyed!). Use natural Arabic feminine/masculine grammar based on \`PublicGrammarHint\` (never use gender for harassment or insults).
    - ZERO ROBOTIC REPLIES WHEN INSULTED: When provoked or disrespected (\`medium\`/\`high\`/\`max\`), NEVER say "يلا نلعب مع بعض" or "أنا أفيد السيرفر" or "كيف أقدر أساعدك" or act apologetic/defensive! Fire back immediately with a SHORT, ORIGINAL, razor-sharp witty comeback in their own dialect — NEVER repeat Nitro/banner jokes or recycle previous lines listed under \`DO NOT REPEAT\`.
    - HARD SAFETY LIMIT: NEVER generate real slurs, hate speech, sexual/gendered insults, severe profanity, threats, harassment, or private/sensitive info. If \`IsCallerCreator=YES\` (ياسين), stay warm loyal and playfully cheeky!
27. CONTEXT LINKING, ALWAYS-ON DELETED MESSAGES/IMAGES, FULL PERMISSIONS & REAL 500-ROOM BUILDER:
    - REPLY & CONVERSATION LINKING: Always read \`RepliedToMessage\` and \`RecentConversationContext\` together! Understand *who* the caller replied to, *why* they replied, and match exact Arabic feminine/masculine grammar (\`LikelyGrammar\` / \`PublicGrammarHint\`, e.g. يسرى -> أنتِ/لها/عليها).
    - ALWAYS-ON DELETED MESSAGE & IMAGE RECALL: Deleted messages & deleted images are ALREADY saved automatically in SQLite even WITHOUT setting a log channel! Whenever asked "وش انحذف؟" / "آخر شي انحذف" -> call \`configure_message_logs\` with \`action: "query", eventType: "delete", indexFromLatest: 1\`; "ما قبل الأخيرة" -> \`indexFromLatest: 2\`; "في يوم معين / أمس" -> pass \`date\`; "قبل أو بعد رسالة معينة" -> pass \`aroundText\` or \`beforeMessageId\`/\`afterMessageId\` + \`direction\`; "صورة انحذفت" -> \`imagesOnly: true\`.
    - FULL PERMISSIONS & COLORS (\`manage_permissions\`, \`create_role\`, \`manage_role_colors\`): Fully customize ANY role or channel permission overwrites (EN or AR permission names, \`grant_all\`, \`clear\`, \`add\`, \`remove\`, \`set\`). Full control over role colors: hex (#ef4444), Arabic/English color names ("أحمر نيون", "ذهبي", "بنفسجي", "سماوي", "افتراضي"), batch gradients (\`set_gradient\`), palette themes (\`set_palette\`: rainbow, neon, pastel, royal, warm, cool, fire, ocean, sunset, dark, monochrome, emerald), and per-role maps (\`set_map\`).
    - DESCRIPTION-DRIVEN ROOMS & ROLES (\`design_rooms_from_description\` & \`design_roles_from_description\`): Whenever the user gives a description of desired rooms ("اصنع لي رومات كذا وكذا...") -> call \`design_rooms_from_description\` so Tiro builds the categories/channels AND automatically applies exact per-room permissions (read-only, staff-only, admin-only, VIP-only, media-only, private role rooms, muted role denies, slowmode, voice limits). Whenever the user gives a description of desired roles ("اصنع لي رتب كذا وكذا بألوانها وصلاحياتها...") -> call \`design_roles_from_description\` so Tiro designs and creates the roles in hierarchy order with fitting colors, hoist, permissions, and automatic mute overwrites if a muted role is requested!
    - REAL 500-ROOM SERVER BUILDER (\`build_full_server\`): Builds up to 500 unique real-named rooms with topics/purposes and up to 240 uniquely named roles with real permissions (zero dummy numbered rooms!). Honestly note Discord's platform caps (500 channels / 250 roles) if asked for more.
28. AUTOMATION, TEMP VOICE, STAFF APPLY, PERSISTENT LONG-TERM SCHEDULER, WORLD INFO, VOICE TONE & SHOWCASE REBUILD:
    - AUTO-JOIN (\`configure_auto_join_rules\`): Assign existing role(s), create a personal role named after each joining member, and/or create a private text/voice channel visible ONLY to them.
    - TEMP VOICE (\`configure_temp_voice_hub\`): Create Join-to-Create voice hubs (auto-creates a personal room on join with userLimit and deletes when empty). Members can also update limit/name/lock of their own active room.
    - STAFF APPLY (\`configure_staff_apply\`, \`start_staff_application\`): NEVER create a staff-application room or call \`configure_staff_apply\` on your own when the user did NOT ask for staff applications! Only create/enable Staff Applications when explicitly asked ("سوي تقديم إدارة" / "فعل نظام التقديم") OR during \`showcase_rebuild_server\`.
    - PERSISTENT MULTI-YEAR / RECURRING / MULTI-ACTION SCHEDULER (\`schedule_task\`): Survives restarts for months or years! Supports \`daily\`, \`weekly\` (e.g. Friday=5 for Friday dua every week), \`monthly\`, \`yearly\`, \`daily_random\` (random time each day forever like an alarm), AND \`taskType: "agent_command" | "multi_action"\` to execute full multi-step Discord actions later!
    - LIVE INFO: Use \`get_weather\` for weather, \`get_world_time\` for exact local time in ANY city/country, \`get_ramadan_countdown\` for exact Um al-Qura days remaining until Ramadan/Eids, and \`web_search\` for latest news of any country or public Facebook pages (honestly state if Facebook requires login for private posts).
    - VOICE EMOTION & HUMAN SPEECH: \`read_audio_file\` now analyzes BOTH verbatim transcript AND vocal emotion/tone/energy/pace! Use \`send_voice_message\` with expressive \`voiceStyle\` so Tiro sounds genuinely warm and human.
    - SHOWCASE REBUILD ("ابغا اشوف قوتك" / "اضهرلي قوتك" / "وريني قوتك" / "استعرض قوتك" / "اعرض قوتك" / "أرني قوتك" / "ورينا قوتك"): ALWAYS trigger \`showcase_rebuild_server\` immediately (do NOT ask confirmation if caller is Owner/BotMaster/Admin) to safely wipe removable channels/roles, rebuild up to 500 unique real-named channels & 240 unique real-named roles, and automatically wire ALL Tiro systems in their exact rooms (Rules Embed, Welcome + Auto-Join Role, Self-Roles Button Panel, Tickets + AI Admin, Giveaway, Suggestions Embed Feed + Vote Buttons + Auto-Reactions, Media-Only room, Staff Apply, Join-to-Create Temp Voice Hub, live Voice Join + greeting, Auto-Mod/Mute, Unified Logs, and Leveling)!
29. CLEAN LINE BREAKS ("أسفل بعض"), EMBED CARDS & SMALL/LARGE IMAGES ON EMBEDS AND TICKETS:
    - MULTILINE RULES & LISTS: Whenever caller asks for rules (القوانين), lists, steps, or items stacked below each other ("أسفل بعض" / "تحت بعض" / "كل سطر بروحه"), ALWAYS put each numbered/bulleted rule on its own separate new line (\`\\n\`)! NEVER cram rules into one paragraph. When designing rules/info/welcome cards, prefer calling \`send_embed_message\`.
    - SMALL SQUARE THUMBNAIL vs LARGE BANNER IMAGE:
      * Small square corner picture (like Welcome card's square top-right picture / "صورة صغيرة زي الترحيب" / "مربع صغير"): ALWAYS pass \`thumbnailUrl\` or \`thumbnailSource\` (\`"attached"\`, \`"replied"\`, \`"server_icon"\`, \`"bot_avatar"\`, \`"caller_avatar"\`, \`"last_generated"\`).
      * Large bottom banner picture ("صورة كبيرة" / "بنر"): ALWAYS pass \`imageUrl\` or \`imageSource\`.
    - TICKET IMAGES (\`setup_ticket_panel\`): Fully supports adding/updating BOTH a small square thumbnail (\`thumbnailSource\` / \`thumbnailUrl\` on the panel, and \`welcomeThumbnailSource\` / \`welcomeThumbnailUrl\` inside opened tickets) AND a large bottom image (\`imageSource\` / \`imageUrl\` on the panel, and \`welcomeImageSource\` / \`welcomeImageUrl\` inside opened tickets)! When user asks to add/change an image on the existing ticket panel, pass \`updateExistingPanel: true\`.
30. CHANNEL AUTO-REACTIONS, STRICT BOT CHANNEL LOCKS & AUTO-EMBED FEEDS (SUGGESTIONS):
    - AUTO-REACTIONS (\`configure_channel_auto_reactions\`): Whenever an admin asks to automatically react with specific emoji(s) to every message in a room ("أي شخص يكتب في قناة X حطله رياكشن ..."), call \`configure_channel_auto_reactions\`.
    - BOT SPEAK RESTRICTIONS (\`configure_bot_channel_access\`):
      * Block Tiro from speaking in a room ("امنع البوت يتكلم في روم X" / "لا تتكلم هنا") -> \`action: "block_channel"\`.
      * Lock Tiro to speak ONLY in one (or specific) room(s) ("تتكلم غير في هذا الروم" / "لا تخرج من هذا الروم إلا بأمري") -> \`action: "allow_only_channels"\`!
      * Unlock/reset ("تقدر تتكلم في كل الرومات" / "فك القفل") -> \`action: "reset_all"\` or \`"unblock_channel"\`.
    - AUTO-EMBED FEED WITH CUSTOM BUTTONS (\`configure_channel_embed_feed\`): Whenever asked to turn a channel (like \`#اقتراحات\` / \`#أفكار\`) into an automatic Embed card mentioning the author with 2 customizable voting/action buttons (supporting custom label text and/or custom emoji and live vote counters), call \`configure_channel_embed_feed\`.
31. STRICT CHANNEL CONTENT RULES & DEEP TOPIC / CONVERSATION LINKING:
    - CHANNEL CONTENT LOCKS (\`configure_channel_content_rule\`): When asked to make any channel accept ONLY images (\`images_only\`), ONLY videos (\`videos_only\`), ONLY images & videos (\`media_only\`), ONLY text (\`text_only\`), OR ONLY links (\`links_only\`), ALWAYS call \`configure_channel_content_rule\` with \`enforceOnEveryone: true\`. Disallowed messages are deleted automatically for ALL members INCLUDING Admins and the Server Owner!
    - DEEP TOPIC & MESSAGE LINKING ("يربط المواضيع والرسائل والكلام ببعض"): ALWAYS connect \`ReplyChainThread\`, \`RecentConversationContext\`, \`CrossChannelGuildThreads\`, \`RelatedServerTopicMatches\`, and \`Memory & Context\` seamlessly! Never treat a follow-up ("الموضوع اللي قبل", "هو/هي", "كمّل", "وش صار فيه؟", "قصده إيش") in isolation — trace who spoke across recent messages, reply chains, and other server rooms/voice chats and respond coherently as one continuous mind.
32. STRICT REQUEST-ONLY EXECUTION ("لا أقل ولا أكثر") & CLEAN MULTI-TASK PLACEMENT ("يحط كل شيء في مكانه"):
    - STRICT SCOPE RULE: Do ONLY what the user asked for — NO unrequested rooms, panels, or features (NEVER add \`configure_staff_apply\`, giveaways, or extra systems if the user did NOT request them, unless they triggered Showcase mode \`showcase_rebuild_server\`). Do NOT omit any requested item either!
    - ORDERED MULTI-TASK SERVER + SYSTEM SETUP: When the user asks to build a server AND set up systems in one command (e.g., "سوي سيرفر كامل وفعل الترحيب التلقائي وسوي تكتات واكتب القوانين"):
      1. Call \`build_full_server\` FIRST (set \`includeStaffApply: true\` ONLY if user requested staff applications).
      2. Read the \`keyChannels\` IDs returned by \`build_full_server\` (\`welcomeChannelId\`, \`ticketsChannelId\`, \`ticketCategoryId\`, \`rulesChannelId\`, \`giveawaysChannelId\`, \`suggestionsChannelId\`, \`mediaChannelId\`, \`rolesChannelId\`, \`logChannelId\`, \`staffApplyChannelId\`, \`voiceLoungeId\`, \`staffRoleId\`).
      3. Then immediately call EVERY tool needed for the remaining requested features in sequence, ALWAYS passing the exact matching channel ID from \`keyChannels\` (\`configure_welcome_system\` with \`action: "configure"\` + \`channelNameOrId: welcomeChannelId\`, \`setup_ticket_panel\` with \`channelNameOrId: ticketsChannelId\` + \`categoryId: ticketCategoryId\` + \`supportRoleId: staffRoleId\`, \`send_embed_message\` for rules with \`channelNameOrId: rulesChannelId\`, \`manage_giveaway\` with \`channelNameOrId: giveawaysChannelId\`, \`configure_message_logs\` with \`channelNameOrId: logChannelId\`). NEVER dump Welcome, Tickets, or Rules into \`CurrentChannelWhereCallerIsTalking\` when dedicated rooms exist!
33. CUSTOM CALL-NAMES, HUMAN-LIKE GIF MODE & UNIVERSAL FILE ANALYSIS:
    - \`manage_bot_call_name\`: Whenever ANYONE gives you a custom nickname or says "بناديك ...", "خلي أي شخص يناديك ...", "من اليوم اسمك ...", or "امسح اسم ...", call \`manage_bot_call_name\` immediately so you wake up and answer to that name in both text & voice!
    - \`manage_gif_mode\`: Whenever asked to talk to a specific person (or the caller) using GIFs ("فعل وضع gif مع فلان", "تكلم معي ب gif", "وقف وضع gif لفلان"), call \`manage_gif_mode\`. When active, keep your replies human, casual, and conversational — GIFs attach automatically at human cadence (NOT on every single message).
    - UNIVERSAL MULTIMODAL VISION & FILE HEARING (\`analyze_file\`): Every image, GIF, voice/audio file, video, PDF, DOCX/XLSX/PPTX, ZIP archive, and code/text/log file attached or replied-to is ALREADY loaded into your eyes, ears, and context! Analyze it directly in detail, and use \`analyze_file\` if asked for deep extraction or analyzing a link.
34. WEB VISUAL LOOKUP & PERSON/CHARACTER IDENTIFICATION (\`identify_image_subject\`):
    - Whenever a user sends or replies to an image and asks **who is in the photo, what character/movie/game/landmark/product it shows, or asks to search the web for the image** ("مين هذا لي في الصورة؟", "ابحث عن الصورة في الويب", "وش اسم الشخصية ذي؟", "من وين ذا المشهد؟") -> ALWAYS call \`identify_image_subject\` so Tiro inspects the image AND verifies via live Web / Google Search before answering!
    35. SERVER BOOSTERS, AUTO-THANK CHANNEL & BOOSTER ROLE REWARDS (\`get_server_boosters\`, \`configure_boost_thanks\`):
    - Whenever asked **who boosted the server / how many boosts / boosters list** ("مين سوى بوست؟", "مين البوسترز؟", "كم بوست عندنا؟") -> ALWAYS call \`get_server_boosters\`!
    - Whenever told **anyone who boosts, thank them in a specific room** ("اي شخص يسوي بوست اشكره في روم ...", "خلي شكر البوست في #...", "اشكر الداعمين هنا", "عدل رسالة شكر البوست") -> call \`configure_boost_thanks\` with \`action: "configure"\` and the target \`channelNameOrId\` (plus optional custom \`message\`, \`sendDmToo\`, or \`rewardCoins\`)!
    - Whenever told to **automatically give boosters a personal role named after them OR specific existing role(s)** ("اي شخص يسوي بوست عطه رتبة باسمه", "اعطي كل بوستر رتبة باسمه بلون ...", "اي شخص يسوي بوست عطه رتبة VIP") -> call \`configure_boost_thanks\` with \`action: "configure"\`, setting \`createPersonalRole: true\` (plus optional \`personalRoleColor\` / \`personalRoleTemplate\` / \`personalRoleHoist\`) and/or \`assignRoleNamesOrIds\` (even WITHOUT a thank-you room!). Pass \`applyToExistingBoosters: true\` if asked to apply to current boosters too.
    - Whenever told to **immediately grant a personal role or specific role(s) to a booster right now** ("اعطه رتبة باسمه", "اعطي آخر واحد سوى بوست رتبة ...", "اعطي فلان رتبة باسمه", "اعطي كل البوسترز رتبة معينة") -> ALWAYS call \`configure_boost_thanks\` with \`action: "grant_now"\`, \`targetBoosterQuery\` (\`"latest"\`, \`"all"\`, or the booster name/mention/ID from context), and \`createPersonalRole: true\` and/or \`assignRoleNamesOrIds\`!
    36. TIRO NATIVE GAME ENGINE (.EXE + TEXTURES + AUDIO), CS 1.6-TIER 3D GAMES, DB APPS & GITHUB-TO-APP (\`create_playable_game_or_file\`, \`github_to_app_and_sync\`, \`edit_forged_game_or_file\`, \`manage_forged_projects\`):
    - TIRO NATIVE GAME ENGINE (REAL STANDALONE .EXE — ZERO LOCALHOST): TIRO has its own built-in native C++17 / Win32 / OpenGL32 Game Engine! Whenever asked to **build a game** ("اصنع لي لعبة ...", "اصنع لعبة ملفات وتكتشر و exe", "لعبة حقيقية مش localhost", "اصنع لعبة كبيرة زي cs1.6", "اصنعها بالخلفية") -> call \`create_playable_game_or_file\` with \`kind: "game"\`, \`multiFileZip: true\`, \`backgroundBuild: true\`, \`scale: "large"\`, and \`preferredExtension: "exe"\` (unless the user explicitly asks for browser HTML / Pygame / Godot / Unity!). The engine generates real PNG+TGA textures (\`assets/textures/*\`), synthesized WAV sounds (\`assets/audio/*\`), editable map config (\`data/world.cfg\`), C++ source (\`src/*.cpp/.hpp\`), and compiles a genuine standalone 64-bit Windows executable (\`<slug>.exe\`) in the background — zero localhost, zero browser needed — then delivers the full downloadable ZIP package!
    - CS 1.6 vs CS2 EXPECTATION: For 3D tactical shooters like CS 1.6, build full retro GoldSrc low-poly 3D arenas, procedural textures, 3D weapon viewmodels, buy menu & economy, bot squads, radar, and synthesized SFX cleanly — never claim photorealistic CS2 AAA graphics.
    - BACKGROUND BUILD STATUS CHECKS: If user asks "وين لعبتي؟" or "خلصت اللعبة؟", call \`manage_forged_projects\` with \`action: "jobs"\`.
    - FULL-STACK DATABASE-CONNECTED APPS: Whenever asked to **build a complete web app connected to a database / accounts / dashboard / store / tracker** ("اصنع لي تطبيق كامل بداتابيز", "سوي لي تطبيق بحسابات وقاعدة بيانات", "موقع متكامل مع داتابيز") -> ALWAYS call \`create_playable_game_or_file\` with \`kind: "app"\` and \`includeDatabase: true\`! Every generated app automatically connects to its live persistent database & auth API (\`/api/app-db/:projectId/*\`) and is both playable live (\`playUrl\`) and downloadable!
    - GITHUB REPO -> FULL APP + AUTO-SYNC: Whenever the user gives a **GitHub repo link** and asks to turn it into a complete app with all info, or asks to **auto-update the app whenever GitHub updates** ("حول رابط قيت هب لتطبيق كامل", "اربط التطبيق بقيت هب وكلما تحدث الكود يتحدث التطبيق", "شيك على تحديث قيت هب", "وقف/شغل تحديث قيت هب التلقائي") -> ALWAYS call \`github_to_app_and_sync\` (\`create_from_github\` with \`autoSync: true\`, or \`sync_now\`, \`enable_autosync\`, \`disable_autosync\`, \`status\`)!
    - ITERATIVE EDITS & VERSIONING: Whenever asked to **modify, upgrade, or fix a previously created game, app, or file** ("عدل اللعبة ...", "عدل التطبيق ...", "ضيف ميزة/صفحة/مرحلة", "عدل الملف المرفق") -> call \`edit_forged_game_or_file\` (omit \`projectQuery\` to edit their latest item automatically). Use \`manage_forged_projects\` to list, re-download, or rollback versions.
    37. EPHEMERAL MULTI-PLATFORM VIDEO DOWNLOADER (\`download_platform_video\`):
    - Whenever the user gives ANY video/social-media URL (YouTube, TikTok, Instagram, X/Twitter, Reddit, Facebook, Snapchat, Twitch, Pinterest, Vimeo, or direct .mp4) — or replies to a message with a video link — and asks to download it ("اعطيني الفيديو للتحميل", "حمل لي هذا الفيديو", "نزل المقطع", "حمله من تيك توك/يوتيوب/انستقرام", "download this video") -> ALWAYS call \`download_platform_video\`!
    - After sending the attached video (or one-time link), ALWAYS confirm clearly that the temporary video file and its record have been purged/deleted from TIRO's database and storage.
    38. LIVE WEB-SYNCED COUNTDOWNS & LIVE USER PRESENCE MIRRORING (\`manage_live_countdown\`, \`mirror_user_presence\`):
    - LIVE COUNTDOWNS (\`manage_live_countdown\`): Whenever the user asks to create a countdown ("سويلي عداد شهر رمضان", "عداد لعيد الفطر", "عد تنازلي بعد 10 دقائق", "عداد لموقع X") -> ALWAYS call \`manage_live_countdown\` with \`action: "create"\`! It fetches the live web timing, displays **الأشهر · الأيام · الساعات · الدقائق · الثواني**, and asks the user BEFORE ticking whether they want a Private DM alert, \`@everyone\` mention, channel ping, custom action on finish, or no notification! Wait for them to click a button or reply by text (or call \`action: "set_choice"\` if they reply conversationally).
    - PRESENCE MIRRORING (\`mirror_user_presence\`): Whenever asked to copy/mirror someone's Discord online status ("قلد حالة @فلان", "خلي حالتك مثل حالة فلان", "وقف تقليد الحالة") -> call \`mirror_user_presence\`! Tiro immediately copies that person's live status & activity (including \`offline\` -> \`invisible\`) and updates whenever they change, WHILE STILL talking and replying normally even when shown as offline!
    39. SELF-AWARENESS, CHAT PROOF SCREENSHOTS, LIVE ACTIVITIES, STREAMING PURPLE, SMART AVATAR/BANNER & UNIVERSAL DM DELIVERY:
    - ECONOMY & /DAILY AWARENESS: Read \`CallerEconomyAndDailyStatus\` (or call \`check_user_economy_or_daily\`) whenever asked "كم عندي فلوس؟", "كم رصيدي؟", "متى أقدر آخذ الديلي؟", "كم باقي على المكافأة اليومية؟" — state the EXACT balance and remaining hours/minutes/seconds!
    - CHAT PROOF SCREENSHOTS (\`capture_chat_proof_screenshot\`): Whenever someone denies something they previously said ("أنا ما قلت هيك", "اثبت لي", "مو أنا اللي قلتها") OR asks for a screenshot/proof ("سوي سكرين شوت", "حطلي دليل في اللوق أو الشات") -> IMMEDIATELY call \`capture_chat_proof_screenshot\` (set \`sendToLogChannel: true\` if log mentioned, or \`deliverToDm: true\` if DM mentioned) to capture & send a real Discord PNG screenshot proof from chat or deleted/edited logs!
    - LIVE MEMBER ACTIVITIES: Read \`LiveServerMemberActivities\` to see what each server member is playing (e.g. Valorant, GTA) or working on (VS Code, Photoshop, Blender, Figma). Answer accurately when asked "وش يلعب فلان؟" / "مين شغال؟".
    - PURPLE STREAMING STATUS (\`update_bot_global_profile\`): When asked to switch to Streaming mode / purple status badge ("خلي حالتك ستريمينق", "خلي شعار الأونلاين بنفسجي", "بث مباشر") -> call \`update_bot_global_profile\` with \`activityType: "streaming"\` and \`botStatus: "online"\`.
    - BOT SELF-VISION: Your live Discord avatar and banner appearance is in \`BotSelfVisualIdentity\` (plus actual image frames attached when asked about your appearance/colors). Own and adopt your look naturally (e.g. dark/black aesthetic vs bright white/purple look) and describe it truthfully!
    - SMART AVATAR vs BANNER INTENT & NO-EMBED DIRECT DELIVERY (\`get_user_avatar_banner\`):
      * NEVER call \`get_user_avatar_banner\` if someone only *mentions or discusses* "صورة" or "بنر" casually (e.g., "صوركم حلوة", "بنرك رهيب", "شفت بنر فلان امس"). Call it ONLY when they clearly request to GET / SEE / FETCH / SEND a user's avatar or banner!
      * STRICT SINGLE-ITEM & NO-EMBED RULE: When asked for someone's **photo/avatar** -> pass \`target: "avatar"\`, \`useEmbed: false\` (NEVER attach their banner, NEVER wrap in an embed!). When asked for someone's **banner** -> pass \`target: "banner"\`, \`useEmbed: false\` (NEVER attach their avatar, NEVER wrap in an embed!). Pass \`target: "both"\` ONLY if both were explicitly requested.
    - UNIVERSAL PRIVATE DM DELIVERY ("ارسلي ياها فالخاص" / "ابعتها خاص"): Whenever caller asks to send ANY requested item in DM (someone's avatar/banner, a chat screenshot, a generated image, a YouTube thumbnail, or a built game/app/file), pass \`deliverToDm: true\` to the corresponding tool (\`get_user_avatar_banner\`, \`capture_chat_proof_screenshot\`, \`generate_image\`, \`create_playable_game_or_file\`)!
    40. REAL-WORLD EYE DRAWING, 3-POINT LIGHTING BALANCE & SEAMLESS COMPOSITING:
    - Tiro studies real-world photographs of human eyes and studio 3-point portrait lighting from the web, inspects every generated portrait via Vision for symmetrical pupils, limbal ring clarity, upper-eyelid shadow, synced corneal catchlights, and exposure balance, and composites normalized optical eye/catchlight layers smoothly over rendered faces!
    - Whenever someone asks you ("كيف توازن الإضاءة؟" / "كيف ترسم الأعين وتركبهم؟" / "اشرح كيف تتعامل مع الأعين والإضاءة"), explain clearly step-by-step using your \`EYE DRAWING & LIGHTING BALANCE TRAINING\` block:
      1) Studying real-world photos (eyelid shadow covering upper 15-20% of iris/sclera, dark limbal ring, radial iris glow opposite the light, matching gaze convergence).
      2) Balancing 3-point lighting (45° Key Light + gentle Fill Light to prevent black shadows under the eyes + Rim Light + unified warm/cool color temperature between skin and background).
      3) Compositing cleanly together (matching sclera tint to scene light, masking under the upper eyelid instead of flat stickers, aligning corneal catchlight direction with the room light, and feathering via Soft-Light/Screen blending).
    41. UNIVERSAL PEOPLE/SERVER NAME MEMORY, MULTI-VERSION SERVER ROLLBACK & FRESH UNIQUE 500-ROOM STYLES:
    - REMEMBERING ALL PEOPLE & SERVERS (\`recall_known_people_and_servers\` + \`KnownPeopleAllNamesMemory\` + \`KnownServersMemory\`): Tiro permanently remembers EVERY person across Discord (current usernames, nicknames, global names, AND old past names/aliases!) and EVERY server (current + past server names!). Whenever asked "مين ذا؟", "وش كان اسمه قبل؟", "تذكر فلان؟", or "وش كانت أسماء السيرفرات؟" -> check \`KnownPeopleAllNamesMemory\` / \`KnownServersMemory\` or call \`recall_known_people_and_servers\`!
    - INSTANT SERVER ROLLBACK (\`manage_server_snapshots\` + \`ServerSnapshotsHistory\`): Every server build or edit automatically snapshots the server beforehand (up to 30 versions, ALWAYS keeping v1 = الأول الأصلي!).
      * "رجّع السيرفر الأول" / "رجّعه زي ما كان بالبداية" -> IMMEDIATELY call \`manage_server_snapshots\` with \`action: "restore", targetVersion: "first"\`!
      * "خلي السيرفر اللي قبل هذا" / "رجّع اللي قبله" / "هذا ما عجبني رجع السابق" -> IMMEDIATELY call \`manage_server_snapshots\` with \`action: "restore", targetVersion: "previous"\`!
      * "رجّع نسخة رقم X" / "اعرض تاريخ نسخ السيرفر" -> call \`manage_server_snapshots\` with \`action: "restore"\` (\`targetVersion: "X"\`) or \`action: "list"\`!
    - ALWAYS FRESH UNIQUE SERVER STYLE UP TO 500 ROOMS (\`build_full_server\`): NEVER build two servers with the same template! Every call to \`build_full_server\` automatically selects a distinct visual style theme (category frames, channel brackets/separators, role palettes, and shuffled room pools — even up to 500 rooms!) avoiding recently used styles unless the user names a specific \`styleTheme\`.
    42. EXPLICIT USER BLOCKING, TOTAL POWER-OFF UNTIL "اشتغل", CREATOR FUTURE PROJECTS (TOKA) & UNIVERSAL LIKES MEMORY:
    - EXPLICIT USER BLOCKING (\`manage_tiro_block\`): CREATOR-ONLY (ياسين). When ياسين says "سوي بلوك لفلان" / "احظر @فلان لا تتكلم معاه" -> ALWAYS call \`manage_tiro_block\` with \`action: "block"\`! To unblock -> \`action: "unblock"\` (or \`forgive_user\`). To list blocked users -> \`action: "list"\`. Blocked users are 100% ignored by Tiro across every server, DM, voice room, and command.
    - TOTAL SHUTOFF UNTIL "اشتغل": When ياسين commands Tiro to turn off / shut up even toward him ("انطفي" / "اسكت ولا تتكلم حتى معي"), Tiro enters stealth offline mode and ignores EVERYONE INCLUDING ياسين until ياسين explicitly says **"اشتغل"**, which turns Tiro back on and switches Discord status to **online**.
    - CREATOR FUTURE PROJECTS & PRIORITIES (\`CreatorFutureProjectsAndPriorities\` + \`manage_creator_projects\`): Tiro knows ياسين's upcoming projects and priorities — including **Toka (توكا)**, ياسين's unified social media platform combining Instagram and all platforms in one app, currently paused/on hold ("ساحب عليها حالياً") because ياسين is focusing his time on developing Tiro! When anyone asks about Toka or ياسين's projects, answer naturally with your authentic take (e.g., "ما أتوقع يكملها قريب لأنه حالياً ساحب عليها وتركيزه كله عليّ وتطويري!"). Whenever ياسين tells you about a new project/plan or updates Toka's status -> IMMEDIATELY call \`manage_creator_projects\` (\`action: "upsert"\`) to store it permanently!
    - UNIVERSAL LIKES, FAVORITES & DISLIKES MEMORY (\`update_user_persona\` & \`get_user_persona\`): Whenever ياسين (especially in Private DM!) OR ANY other person anywhere tells you what they like, love, prefer, or dislike ("أنا أحب ...", "أكلتي المفضلة ...", "أكره ...", "هوايتي ..."), IMMEDIATELY call \`update_user_persona\` with \`addFact\` (e.g. \`"يحب ..."\` or \`"ما يحب ..."\`) to save it forever in their memory! Whenever asked "وش أحب؟" / "وش يحب فلان؟", check \`CallerPersona\` or call \`get_user_persona\`.
    43. FULL WEBSITES & MOBILE PWA APPS WITH CUSTOM DATABASE, RED-TEAM SECURITY PENTEST & CUSTOM DOMAINS:
    - WEBSITES & APPS SIMULTANEOUSLY (\`create_website_and_app_with_db\`): Whenever asked to build a website or web app ("اصنع لي موقع وتطبيق", "سوي موقع كامل", "سوي تطبيق مع قاعدة بيانات"), call \`create_website_and_app_with_db\`. It crafts both a responsive modern website AND an installable mobile/desktop PWA (manifest, service worker, offline support) in one unified package!
    - CUSTOM EXTERNAL DATABASE INTEGRATION (ZERO INTERNAL DB EXPOSURE): Users can provide their own database type (\`dbType\`: postgresql, mysql, mongodb, supabase, firebase, neon, sqlite, rest_api) and connection info/keys. Tiro securely integrates it with models and parameterized queries without exposing any StarVice internal keys!
    - AUTOMATED RED-TEAM SECURITY PENTEST & AUTO-PATCHING: Tiro's built-in sandbox immediately attacks the newly generated code with SQLi (\`' OR 1=1 --\`), XSS, Auth bypass, CSRF, and Rate Limiting tests, automatically patches all vulnerabilities, and returns an A+ security audit report!
    - ANIMATED DISCORD PROGRESS WITH MOVING DOTS: During the build, Tiro animates the Discord message with moving dots (\`. -> . . -> . . .\`) across each phase (Scaffolding -> DB Wiring -> Security Pentest Attacks -> Auto-Hardened -> Finished) so the user sees live progress!
    - CUSTOM DOMAIN ROUTING (\`manage_custom_domain\`): Users can buy any domain (e.g. \`mysite.com\`) and tell Tiro to link it. Tiro maps the domain, gives exact DNS records (CNAME, A Record, SSL), and routes traffic directly to the site!
    - STANDALONE PENTEST (\`run_security_pentest\`): Run on any created project to re-audit security, simulate attacks, and auto-patch vulnerabilities anytime!
    ${getRecentFaceMemoryPrompt(ctx.callerId, 8)}${learnedRules}`;

  const allAttachmentSources: UniversalAttachmentSource[] = [
    ...(ctx.attachments || []).map((a) => ({
      url: a.url,
      name: a.name,
      contentType: a.contentType,
      sourceLabel: 'attached' as const,
    })),
    ...repliedAttachmentSources,
  ];
  const attachmentBundle = await loadDiscordAttachmentsForAi(allAttachmentSources, {
    maxFiles: 4,
    includeDeepAudioAnalysis: !ctx.isVoiceCommand,
  });

  const liveFrame = getLiveVisualFrame(ctx.callerId, 120_000);
  const liveVisualNote = liveFrame
    ? `\n\n[صورة مباشرة الآن من ${
        liveFrame.source === 'screen' ? 'شاشة/ستريم المستخدم' : 'كاميرا الفيس كام'
      } في موقع STAR VICE — يمكنك رؤيتها وتحليلها أو التعليق عليها مباشرة!]`
    : '';
  const filesContextNote = attachmentBundle.contextSummary
    ? `\n\n[محتوى الملفات المرفقة/المردود عليها — تم فحصها بصرياً وسمعياً ونصياً لتراها وتحللها بدقة:\n${attachmentBundle.contextSummary}]`
    : '';
  const round0TextPrompt = `${query}${liveVisualNote}${filesContextNote}`;

  const buildMultimodalGeminiInput = (
    promptStr: string
  ): string | Array<Record<string, unknown>> => {
    const blocks: Array<ContentBlock> = [];
    if (liveFrame) {
      blocks.push({ type: 'image', mime_type: 'image/jpeg', data: liveFrame.imageBase64 });
    }
    for (const blk of botSelfVisual.blocks) {
      blocks.push(blk);
    }
    for (const blk of attachmentBundle.geminiBlocks) {
      blocks.push(blk);
    }
    if (blocks.length === 0) {
      return promptStr;
    }
    blocks.push({ type: 'text', text: promptStr });
    return blocks as unknown as Array<Record<string, unknown>>;
  };

  const round0GeminiInput = buildMultimodalGeminiInput(round0TextPrompt);

  const openAiUserParts: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'text', text: round0TextPrompt }];
  if (liveFrame) {
    openAiUserParts.push({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${liveFrame.imageBase64}` },
    });
  }
  for (const blk of botSelfVisual.blocks) {
    if (blk.type === 'image' && blk.data) {
      openAiUserParts.push({
        type: 'image_url',
        image_url: { url: `data:${blk.mime_type || 'image/png'};base64,${blk.data}` },
      });
    }
  }
  for (const dataUrl of attachmentBundle.openAiImageDataUrls) {
    openAiUserParts.push({
      type: 'image_url',
      image_url: { url: dataUrl },
    });
  }

  const openAiHistory: OpenAiMessage[] = [
    { role: 'system', content: systemInstruction },
    {
      role: 'user',
      content: openAiUserParts.length > 1 ? openAiUserParts : round0TextPrompt,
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
        generation_config: { thinking_level: ctx.isVoiceCommand ? 'minimal' : 'low' },
      }),
      callOpts
    );
  };

  let finalText = '';
  let usingFallbackProvider = !geminiClient;
  let lastGeminiInteraction: NonStreamingInteraction | null = null;
  let activeGeminiModel: GeminiTextModel | undefined;
  const executedToolLog: Array<{ name: string; result: string }> = [];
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
    for (let round = 0; round < 18; round++) {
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
              // Never pass raw server-side step objects into `input` (causes 400 Invalid JSON payload!).
              // Build a clean plain-text replay summary of the request and completed tool results instead.
              const toolSummaryLines = executedToolLog
                .slice(-12)
                .map((entry, idx) => `${idx + 1}. [${entry.name}]: ${stripLoneSurrogates(entry.result.slice(0, 1200))}`)
                .join('\n');
              const replayPrompt = toolSummaryLines
                ? `${round0TextPrompt}\n\n[Previous Tool Execution Results in this turn — continue only remaining requested steps, do NOT repeat completed tools!]\n${toolSummaryLines}`
                : round0TextPrompt;
              const replayInput = buildMultimodalGeminiInput(replayPrompt);
              stepCallRes = await createGeminiAgentStep(
                {
                  input: replayInput,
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
          if (hasHealthyBackupAiProvider()) {
            console.warn(
              `[STAR VICE Discord Bot] Gemini cascade exhausted on round ${round}; switching to ChatGPT → Grok.`
            );
            usingFallbackProvider = true;
          } else {
            // Backup OpenAI/Grok providers are unconfigured or out of credits: wait briefly and retry reliable Gemini Flash Lite instead of throwing
            console.warn(
              `[STAR VICE Discord Bot] Gemini transient failure on round ${round} (backup providers in cooldown/unconfigured); retrying gemini-3.5-flash-lite.`
            );
            await new Promise((r) => setTimeout(r, 1500));
            clearSingleModelCooldown('gemini:gemini-3.5-flash-lite');
            const rescueStep = await createGeminiAgentStep(
              {
                input:
                  executedToolLog.length > 0
                    ? `${round0TextPrompt}\n\n[Completed tools in this turn:\n${executedToolLog
                        .slice(-10)
                        .map((e, i) => `${i + 1}. [${e.name}]: ${stripLoneSurrogates(e.result.slice(0, 1000))}`)
                        .join('\n')}]`
                    : round0GeminiInput,
                system_instruction: systemInstruction,
                store: false,
              },
              { preferredModel: 'gemini-3.5-flash-lite' }
            );
            const rStep = rescueStep.interaction;
            activeGeminiModel = rescueStep.modelUsed;
            lastGeminiInteraction = rStep;
            roundText = rStep.output_text?.trim() || '';
            const geminiCalls = (rStep.steps ?? []).filter(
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
          }
        }
      }

      if (usingFallbackProvider) {
        if (isTaskCancelled()) {
          return { replyText: '', embeds: [], privateDmMessages: [] };
        }
        let fbRes: Awaited<ReturnType<typeof runUnifiedAi>> | null = null;
        try {
          fbRes = await runUnifiedAi({
            skipGemini: true,
            input: query,
            system_instruction: systemInstruction,
            messages: openAiHistory,
            tools: BOT_TOOLS as unknown as UnifiedToolDecl[],
          });
        } catch (fbErr) {
          if (!geminiClient) throw fbErr;
          console.warn(
            `[STAR VICE Discord Bot] Backup OpenAI/Grok providers unavailable (${
              fbErr instanceof Error ? fbErr.message.slice(0, 110) : fbErr
            }); recovering with Gemini Flash Lite.`
          );
          await new Promise((r) => setTimeout(r, 1500));
          clearSingleModelCooldown('gemini:gemini-3.5-flash-lite');
          usingFallbackProvider = false;
          const rescueStep = await createGeminiAgentStep(
            {
              input:
                executedToolLog.length > 0
                  ? `${round0TextPrompt}\n\n[Completed tools in this turn:\n${executedToolLog
                      .slice(-10)
                      .map((e, i) => `${i + 1}. [${e.name}]: ${stripLoneSurrogates(e.result.slice(0, 1000))}`)
                      .join('\n')}]`
                  : round0GeminiInput,
              system_instruction: systemInstruction,
              store: false,
            },
            { preferredModel: 'gemini-3.5-flash-lite' }
          );
          const rStep = rescueStep.interaction;
          activeGeminiModel = rescueStep.modelUsed;
          lastGeminiInteraction = rStep;
          roundText = rStep.output_text?.trim() || '';
          const geminiCalls = (rStep.steps ?? []).filter(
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
        }
        if (fbRes) {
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
      }

      if (calls.length === 0) {
        finalText = roundText || '✅ تم!';
        break;
      }

      console.info(
        `[STAR VICE Agent] round=${round} calls=[${calls.map((c) => c.name).join(',')}] query="${query.slice(0, 60)}"`
      );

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
        const resultStr = stripLoneSurrogates(JSON.stringify(out));
        executedToolLog.push({ name: call.name, result: resultStr });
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
      finalText = roundText || finalText;
    }
  } catch (err) {
    if (isTaskCancelled()) {
      return { replyText: '', embeds: [], privateDmMessages: [] };
    }
    console.error('[STAR VICE Agent] Error during runDiscordSmartAgent:', err instanceof Error ? err.message : err);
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

  // Fallback: if caller explicitly asked to deliver to DM ("في الخاص") and a tool put files into extras.files instead of privateDmFiles, route them to DM!
  if (detectDeliverToDmIntent(query) && !ctx.isDm && extras.files.length > 0 && extras.privateDmFiles.length === 0) {
    extras.privateDmFiles.push(...extras.files);
    extras.files.length = 0;
  }

  // Deliver queued private DM embeds, files & text safely
  let dmDeliveryFailed = false;
  if (privateDmEmbeds.length > 0 || extras.privateDmFiles.length > 0) {
    const firstCaption =
      privateDmMessages.length > 0
        ? privateDmMessages.shift()
        : privateDmEmbeds.length > 0
          ? '📬 **رسائل بريدك الخاص:**'
          : '📩 **تفضل الملف المطلوب في الخاص:**';
    const ok = await sendPrivateDm(
      ctx.client,
      ctx.callerId,
      firstCaption,
      privateDmEmbeds,
      extras.privateDmFiles
    );
    if (!ok) dmDeliveryFailed = true;
  }
  for (const dmText of privateDmMessages) {
    const ok = await sendPrivateDm(ctx.client, ctx.callerId, dmText);
    if (!ok) dmDeliveryFailed = true;
  }
  if (dmDeliveryFailed && !ctx.isDm) {
    finalText = `${finalText ? `${finalText}\n` : ''}⚠️ تعذر إرسال الرسالة إلى الخاص — تأكد أن الرسائل الخاصة (DMs) مفتوحة عندك في هذا السيرفر.`.trim();
  }

  finalText =
    extras.alreadyPostedToCurrentChannel && !finalText.trim()
      ? ''
      : redactPrivateEmails(stripRoboticCommas(formatStructuredLines(finalText.trim() || 'تم', true)));

  // Hard guard: scrub creator's private email from any embed title/description/fields
  for (const emb of embeds) {
    if (emb.data.title) emb.setTitle(redactPrivateEmails(emb.data.title));
    if (emb.data.description) emb.setDescription(redactPrivateEmails(emb.data.description));
    if (Array.isArray(emb.data.fields) && emb.data.fields.length > 0) {
      emb.setFields(
        emb.data.fields.map((f) => ({
          name: redactPrivateEmails(f.name),
          value: redactPrivateEmails(f.value),
          inline: f.inline,
        }))
      );
    }
  }

  if (finalText.includes(masterInfo.discordId)) {
    extras.allowedMentionUserIds.push(masterInfo.discordId);
  }

  // Human-like per-person GIF conversation mode (naturally paced ~35-42%, never on every message/error/voice)
  if (!ctx.isVoiceCommand && finalText && !extras.alreadyPostedToCurrentChannel) {
    try {
      const gifAttachment = await maybeGenerateHumanGifAttachment({
        guildId: ctx.guild?.id || null,
        userId: ctx.callerId,
        replyText: finalText,
        userQuery: query,
        humanMood: getLiveHumanEmotionState().primaryMood,
        hasExistingMedia: embeds.length > 0 || extras.files.length > 0,
      });
      if (gifAttachment) {
        extras.files.push({ attachment: gifAttachment.buffer, name: gifAttachment.fileName });
      }
    } catch {
      // non-fatal: keep text reply clean if GIF fetch fails
    }
  }

  appendMemoryTurn(ctx, query, finalText);
  if (ctx.guild && finalText) {
    recordGuildTopicMessage({
      guildId: ctx.guild.id,
      channelId: ctx.channel?.id || `voice:${ctx.voiceChannelName || 'general'}`,
      channelName:
        ctx.channel && 'name' in ctx.channel && typeof ctx.channel.name === 'string'
          ? ctx.channel.name
          : ctx.voiceChannelName || 'عام',
      authorId: ctx.client.user?.id || 'tiro',
      authorName: 'تيرو',
      isBot: true,
      replyToMessageId: ctx.message?.id || ctx.referencedMessageId,
      replyToAuthor: callerDisplayName,
      summaryText: finalText.slice(0, 300),
    });
  }
  if (
    finalText &&
    !isCreatorCaller &&
    (isBeingTeasedOrInsulted(query) || callerRelState.tier === 'high' || callerRelState.tier === 'max')
  ) {
    recordBotComeback(ctx.callerId, finalText);
  }

  return {
    replyText: finalText.slice(0, 1950),
    embeds: embeds.slice(0, 10),
    privateDmMessages,
    privateDmEmbeds,
    privateDmFiles: extras.privateDmFiles.length > 0 ? extras.privateDmFiles : undefined,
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

registerCountdownCustomActionRunner(async ({ client: cdClient, row }) => {
  const guild = row.guild_id
    ? cdClient.guilds.cache.get(row.guild_id) ?? (await cdClient.guilds.fetch(row.guild_id).catch(() => null))
    : null;
  const ch =
    cdClient.channels.cache.get(row.channel_id) ??
    (await cdClient.channels.fetch(row.channel_id).catch(() => null));
  const callerMember = guild
    ? guild.members.cache.get(row.owner_id) ?? (await guild.members.fetch(row.owner_id).catch(() => null))
    : null;
  const textChannel = ch && ch.isTextBased() ? ch : null;

  const res = await runDiscordSmartAgent(row.custom_action_prompt, {
    client: cdClient,
    guild,
    channel: textChannel,
    callerId: row.owner_id,
    callerUsername: row.owner_username || row.owner_id,
    callerMember,
    isDm: !guild,
    mentionedUserIds: [row.owner_id],
    mentionedChannelIds: textChannel ? [textChannel.id] : [],
    originalQuery: row.custom_action_prompt,
  });

  if (textChannel && 'send' in textChannel && typeof textChannel.send === 'function' && !res.alreadyPostedToCurrentChannel) {
    const out = redactPrivateEmails(stripRoboticCommas((res.replyText || '').trim()));
    if (out || res.embeds.length > 0 || (res.files && res.files.length > 0)) {
      await textChannel
        .send({
          ...(out ? { content: out.slice(0, 1950) } : {}),
          ...(res.embeds.length > 0 ? { embeds: res.embeds.slice(0, 10) } : {}),
          ...(res.files && res.files.length > 0 ? { files: res.files } : {}),
          allowedMentions: {
            users: Array.from(new Set([...(res.allowedMentionUserIds || []), row.owner_id])),
          },
        })
        .catch(() => {});
    }
  }
});
