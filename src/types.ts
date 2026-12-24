export type Lang = 'ar' | 'en';

export type VerificationStatus = 'OFFICIAL' | 'UNCONFIRMED' | 'FALSE_MISLEADING';

export type ArticleCategory =
  | 'gta_vi'
  | 'gta_online'
  | 'red_dead'
  | 'rockstar_updates'
  | 'rumors_leaks'
  | 'gaming_news';

export type PageRoute =
  | 'home'
  | 'latest'
  | 'gaming_news'
  | 'gta_vi'
  | 'gta_online'
  | 'red_dead'
  | 'rockstar_updates'
  | 'rumors_leaks'
  | 'about'
  | 'contact'
  | 'account'
  | 'article'
  | 'admin';

export interface FactCheckEvidence {
  sourceName: string;
  sourceUrl: string;
  sourceTier: string;
  claimChecked: string;
  verdict: string;
  checkedAt: string;
}

export interface SourceLink {
  title: string;
  url: string;
  isPrimary: boolean;
}

export interface Article {
  id: number;
  slug: string;
  short_code?: string;
  title_ar: string;
  summary_ar: string;
  content_ar: string;
  title_en: string;
  summary_en: string;
  content_en: string;
  category: ArticleCategory;
  verification_status: VerificationStatus;
  verification_reason_ar: string;
  verification_reason_en: string;
  fact_check_evidence: FactCheckEvidence[];
  ai_analysis_ar: string;
  ai_analysis_en: string;
  youtube_video_ar: string;
  youtube_title_ar: string;
  youtube_video_en: string;
  youtube_title_en: string;
  image_url: string;
  image_license: string;
  image_attribution: string;
  source_links: SourceLink[];
  published_at: string;
  discovered_at: string;
  last_verified_at: string;
  updated_at: string;
  is_featured: boolean;
  auto_published: boolean;
  status: 'published' | 'draft' | 'archived';
}

export interface SourceItem {
  id: number;
  name: string;
  url: string;
  domain: string;
  priority_tier: number;
  source_type: string;
  enabled: number;
  last_checked_at: string | null;
  last_status: string | null;
}

export interface VerificationHistoryItem {
  id: number;
  article_id: number;
  article_title?: string;
  article_title_en?: string;
  previous_status: string | null;
  new_status: VerificationStatus;
  reason_ar: string;
  evidence_summary_ar: string;
  verified_by: string;
  created_at: string;
}

export interface AiActivityLogItem {
  id: number;
  job_type: string;
  status: string;
  summary_ar: string;
  articles_discovered: number;
  articles_updated: number;
  sources_checked: number;
  error_message: string | null;
  duration_ms: number;
  created_at: string;
}

export interface ContactMessageItem {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  created_at: string;
}

export interface SchedulerStatus {
  active: boolean;
  isScanning: boolean;
  intervalMinutes: number;
  autoPublishEnabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
}

export interface DiscordStatus {
  tokenConfigured: boolean;
  enabled: boolean;
  channelId: string;
  roleId?: string;
  roleName?: string;
  siteUrl: string;
  ready: boolean;
  sentCount: number;
  lastSentAt: string | null;
  connected?: boolean;
  username?: string | null;
  messageContentEnabled?: boolean;
  dailyMentionsUsed?: number;
  dailyMentionsLimit?: number;
  mentionsPausedToday?: boolean;
}

export interface SiteStats {
  totalArticles: number;
  officialCount: number;
  unconfirmedCount: number;
  falseCount: number;
  autoPublishedCount: number;
  totalVisits: number;
  discordSentCount: number;
  dailyAiUsed?: number;
  dailyAiLimit?: number;
  archiveSince: string;
  latestPublishedAt: string | null;
}

export interface DiscordChannelOption {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
  type: number;
}

export interface LinkedAccountStatus {
  authenticated: boolean;
  oauthConfigured: boolean;
  redirectUri: string;
  botInviteUrl?: string;
  instagramOAuthConfigured?: boolean;
  instagramRedirectUri?: string;
  instagramWebhookUrl?: string;
  user?: {
    discordId: string;
    discordUsername: string;
    discordGlobalName: string;
    discordAvatar: string;
    googleConnected: boolean;
    googleEmail: string;
    googleName: string;
    googleAvatar: string;
    workspaceTokenActive: boolean;
    gmailCachedCount?: number;
    gmailLastSyncedAt?: string | null;
    hasPrivacyPin: boolean;
    instagramConnected?: boolean;
    instagramUsername?: string;
    instagramName?: string;
    instagramAvatar?: string;
  };
}

export interface SubscriptionItem {
  id: number;
  owner_discord_id: string;
  service_name: string;
  plan_name: string;
  price: number;
  currency: string;
  billing_cycle: 'monthly' | 'yearly' | 'weekly';
  next_renewal_date: string;
  auto_cancel_date?: string;
  auto_cancel_triggered?: number;
  cancel_url?: string;
  card_id?: number | null;
  card_label?: string;
  card_last4?: string;
  card_brand?: string;
  card_status?: string;
  status: 'active' | 'paused' | 'cancelled';
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentCardMaskedItem {
  id: number;
  owner_discord_id: string;
  label: string;
  brand: string;
  last4: string;
  masked: string;
  exp_month: number;
  exp_year: number;
  auto_block_date: string;
  status: 'active' | 'blocked' | 'expired';
  auto_block_triggered: number;
  created_at: string;
  updated_at: string;
}

export interface TiroPersonaItem {
  userId: string;
  preferredName: string | null;
  styleNotes: string;
  personalityTraits: string;
  samplePhrases: string[];
  longTermFacts: string[];
  interactionsCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
}

export interface UserRoutineItem {
  id: number;
  owner_user_id: string;
  scope_id: string;
  routine_name: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

export interface GlobalMemoryItem {
  scope_id: string;
  role: string;
  content: string;
  created_at: string;
}

export interface AwayStatusItem {
  isAway: boolean;
  autoOnOffline?: boolean;
  customNote: string;
  autoDisableOnReturn: boolean;
  activatedAt: string;
}

export interface InstagramAccountStatus {
  connected: boolean;
  instagramUserId: string;
  username: string;
  name: string;
  profilePictureUrl: string;
  tokenExpiresAt: string;
  awayEnabled: boolean;
  autoReplyAll: boolean;
  customAwayNote: string;
  updatedAt: string;
}

export interface InstagramInboxLogItem {
  id: number;
  sender_ig_id: string;
  sender_username: string;
  incoming_text: string;
  bot_reply: string;
  replied_automatically: number;
  created_at: string;
}

export interface MonitorItem {
  id: number;
  platform: 'youtube' | 'twitch' | 'website';
  source_url: string;
  display_name: string;
  target_type: 'channel' | 'dm';
  target_channel_id: string;
  status: 'active' | 'paused';
  last_checked_at: string;
}

export interface MissedMentionItem {
  id: number;
  guild_name: string;
  channel_name: string;
  sender_name: string;
  message_content: string;
  bot_reply: string;
  jump_url: string;
  delivered: number;
  created_at: string;
}

export interface GmailSummaryItem {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface BotCapabilityRequestItem {
  id: number;
  discord_user_id: string;
  discord_username: string;
  guild_id: string;
  user_request: string;
  missing_capability: string;
  suggested_spec: string;
  status: 'pending' | 'resolved';
  created_at: string;
}

export interface BotLearnedSkillItem {
  id: number;
  trigger_phrase: string;
  instruction: string;
  created_by: string;
  created_at: string;
}

export interface ManagedGuildSettings {
  guild_id: string;
  bot_nickname: string;
  server_profile_bio: string;
  server_tone: string;
  server_instructions: string;
  server_accent_color: string;
  mod_enabled: number;
  mod_profanity_enabled: number;
  mod_anti_spam_enabled: number;
  mod_anti_links_enabled: number;
  mod_mute_minutes: number;
  mod_max_warnings: number;
  mod_custom_bad_words: string;
  mod_log_channel_id: string;
  welcome_enabled: number;
  welcome_channel_id: string;
  welcome_message: string;
  level_enabled: number;
  level_mode: 'fixed' | 'dynamic';
  ticket_ai_admin_enabled: number;
  message_log_channel_id: string;
}

export interface ManagedGuildItem {
  guildId: string;
  name: string;
  iconUrl: string;
  memberCount: number;
  canManage: boolean;
  botCurrentNickname: string;
  textChannels: Array<{ id: string; name: string }>;
  settings: ManagedGuildSettings;
}

export interface PopularBotItem {
  name: string;
  clientId: string;
  permissions: string;
  category: string;
}
