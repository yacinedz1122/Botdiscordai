import { PermissionFlagsBits } from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';

export interface ArchitectRoleSpec {
  name: string;
  colorHex: string;
  hoist: boolean;
  mentionable: boolean;
  isModerator?: boolean;
  permissions: string[];
}

export interface ArchitectChannelSpec {
  name: string;
  type: 'text' | 'voice' | 'stage' | 'forum' | 'announcement';
  topic: string;
  staffOnly?: boolean;
  readOnly?: boolean;
}

export interface ArchitectCategorySpec {
  name: string;
  staffOnly?: boolean;
  channels: ArchitectChannelSpec[];
}

export interface FullServerPlan {
  serverTitle: string;
  welcomeMessage: string;
  roles: ArchitectRoleSpec[];
  categories: ArchitectCategorySpec[];
}

// ==========================================
// 1. ALL DISCORD PERMISSIONS MAP (EN + AR ALIASES)
// ==========================================

export const PERMISSION_MAP: Record<string, bigint> = {
  Administrator: PermissionFlagsBits.Administrator,
  ManageGuild: PermissionFlagsBits.ManageGuild,
  ManageRoles: PermissionFlagsBits.ManageRoles,
  ManageChannels: PermissionFlagsBits.ManageChannels,
  ManageWebhooks: PermissionFlagsBits.ManageWebhooks,
  ManageGuildExpressions: PermissionFlagsBits.ManageGuildExpressions,
  ManageEvents: PermissionFlagsBits.ManageEvents,
  ManageNicknames: PermissionFlagsBits.ManageNicknames,
  ChangeNickname: PermissionFlagsBits.ChangeNickname,
  ManageMessages: PermissionFlagsBits.ManageMessages,
  ManageThreads: PermissionFlagsBits.ManageThreads,
  KickMembers: PermissionFlagsBits.KickMembers,
  BanMembers: PermissionFlagsBits.BanMembers,
  ModerateMembers: PermissionFlagsBits.ModerateMembers,
  ViewAuditLog: PermissionFlagsBits.ViewAuditLog,
  ViewGuildInsights: PermissionFlagsBits.ViewGuildInsights,
  ViewChannel: PermissionFlagsBits.ViewChannel,
  SendMessages: PermissionFlagsBits.SendMessages,
  SendMessagesInThreads: PermissionFlagsBits.SendMessagesInThreads,
  CreatePublicThreads: PermissionFlagsBits.CreatePublicThreads,
  CreatePrivateThreads: PermissionFlagsBits.CreatePrivateThreads,
  ReadMessageHistory: PermissionFlagsBits.ReadMessageHistory,
  EmbedLinks: PermissionFlagsBits.EmbedLinks,
  AttachFiles: PermissionFlagsBits.AttachFiles,
  AddReactions: PermissionFlagsBits.AddReactions,
  UseExternalEmojis: PermissionFlagsBits.UseExternalEmojis,
  UseExternalStickers: PermissionFlagsBits.UseExternalStickers,
  MentionEveryone: PermissionFlagsBits.MentionEveryone,
  SendTTSMessages: PermissionFlagsBits.SendTTSMessages,
  SendVoiceMessages: PermissionFlagsBits.SendVoiceMessages,
  UseApplicationCommands: PermissionFlagsBits.UseApplicationCommands,
  CreateInstantInvite: PermissionFlagsBits.CreateInstantInvite,
  Connect: PermissionFlagsBits.Connect,
  Speak: PermissionFlagsBits.Speak,
  Stream: PermissionFlagsBits.Stream,
  UseVAD: PermissionFlagsBits.UseVAD,
  PrioritySpeaker: PermissionFlagsBits.PrioritySpeaker,
  MuteMembers: PermissionFlagsBits.MuteMembers,
  DeafenMembers: PermissionFlagsBits.DeafenMembers,
  MoveMembers: PermissionFlagsBits.MoveMembers,
  RequestToSpeak: PermissionFlagsBits.RequestToSpeak,
  UseSoundboard: PermissionFlagsBits.UseSoundboard,
  UseExternalSounds: PermissionFlagsBits.UseExternalSounds,
  SendPolls: PermissionFlagsBits.SendPolls,
};

const AR_PERM_ALIASES: Array<[RegExp, string]> = [
  [/ادمن|أدمن|مسؤول\s*كامل|صلاحيات\s*كاملة|admin/i, 'Administrator'],
  [/ادارة\s*السيرفر|إدارة\s*السيرفر|manage\s*server|manage\s*guild/i, 'ManageGuild'],
  [/ادارة\s*الرتب|إدارة\s*الرتب|manage\s*roles/i, 'ManageRoles'],
  [/ادارة\s*الرومات|إدارة\s*الرومات|ادارة\s*القنوات|إدارة\s*القنوات|manage\s*channels/i, 'ManageChannels'],
  [/ويب\s*هوك|webhook/i, 'ManageWebhooks'],
  [/ايموج|إيموج|ستيكر|emoji|sticker/i, 'ManageGuildExpressions'],
  [/فعاليات|ايفنت|events?/i, 'ManageEvents'],
  [/الالقاب|الألقاب|النيكنيم|nicknames?/i, 'ManageNicknames'],
  [/تغيير\s*اسمه|change\s*nickname/i, 'ChangeNickname'],
  [/مسح\s*الرسائل|ادارة\s*الرسائل|إدارة\s*الرسائل|manage\s*messages/i, 'ManageMessages'],
  [/ادارة\s*الثريد|إدارة\s*الثريد|manage\s*threads/i, 'ManageThreads'],
  [/طرد|kick/i, 'KickMembers'],
  [/حظر|باند|ban/i, 'BanMembers'],
  [/تايم\s*اوت|تايم\s*أوت|كتم|ميوت\s*كتابي|timeout|moderate/i, 'ModerateMembers'],
  [/سجل\s*التدقيق|الاوديت|audit/i, 'ViewAuditLog'],
  [/رؤية\s*(?:القناة|الروم|الشات)|مشاهدة|عرض\s*القناة|view\s*channel/i, 'ViewChannel'],
  [/ارسال\s*رسائل|إرسال\s*رسائل|كتابة|الكتابة|send\s*messages/i, 'SendMessages'],
  [/قراءة\s*السجل|السجل|تاريخ\s*الرسائل|history/i, 'ReadMessageHistory'],
  [/روابط|امبد|إمبد|embed/i, 'EmbedLinks'],
  [/صور|ملفات|مرفقات|attach|files?/i, 'AttachFiles'],
  [/رياكشن|تفاعلات|reactions?/i, 'AddReactions'],
  [/منشن\s*الكل|افريون|everyone|here/i, 'MentionEveryone'],
  [/رسائل\s*صوتية|فويس\s*نوت|voice\s*messages?/i, 'SendVoiceMessages'],
  [/دعوة|انفايت|invite/i, 'CreateInstantInvite'],
  [/دخول\s*الصوتي|دخول\s*الفويس|connect/i, 'Connect'],
  [/التحدث|كلام|تكلم|مايك|speak/i, 'Speak'],
  [/بث|ستريم|مشاركة\s*الشاشة|stream|video/i, 'Stream'],
  [/ميوت\s*صوتي|كتم\s*صوتي|mute\s*members/i, 'MuteMembers'],
  [/ديفن|deafen/i, 'DeafenMembers'],
  [/سحب|نقل|move\s*members/i, 'MoveMembers'],
  [/اولوية|أولوية|priority/i, 'PrioritySpeaker'],
  [/ساوند\s*بورد|soundboard/i, 'UseSoundboard'],
  [/استطلاع|تصويت|polls?/i, 'SendPolls'],
];

export function resolvePermissionBits(names: string[]): bigint[] {
  const out = new Set<bigint>();
  for (const raw of names || []) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    // Exact key (case-insensitive)
    const directKey = Object.keys(PERMISSION_MAP).find(
      (k) => k.toLowerCase() === clean.toLowerCase().replace(/[\s_-]+/g, '')
    );
    if (directKey) {
      out.add(PERMISSION_MAP[directKey]);
      continue;
    }
    // Arabic / loose alias
    for (const [re, key] of AR_PERM_ALIASES) {
      if (re.test(clean) && PERMISSION_MAP[key]) {
        out.add(PERMISSION_MAP[key]);
      }
    }
  }
  return Array.from(out);
}

export function resolvePermissionNameKey(raw: string): keyof typeof PERMISSION_MAP | null {
  const clean = String(raw || '').trim();
  const direct = Object.keys(PERMISSION_MAP).find(
    (k) => k.toLowerCase() === clean.toLowerCase().replace(/[\s_-]+/g, '')
  );
  if (direct) return direct;
  for (const [re, key] of AR_PERM_ALIASES) {
    if (re.test(clean) && PERMISSION_MAP[key]) return key;
  }
  return null;
}

export function listPermissionNamesFromBitfield(bitfield: bigint): string[] {
  const active: string[] = [];
  for (const [name, flag] of Object.entries(PERMISSION_MAP)) {
    if ((bitfield & flag) === flag) active.push(name);
  }
  return active;
}

// ==========================================
// 2. CURATED REAL-NAME POOLS (ZERO NUMBERED DUMMY ROOMS/ROLES)
// ==========================================

interface CuratedCluster {
  category: string;
  staffOnly?: boolean;
  readOnly?: boolean;
  channels: Array<{ name: string; type: 'text' | 'voice'; topic: string; staffOnly?: boolean }>;
}

const CURATED_CLUSTERS: CuratedCluster[] = [
  {
    category: '📌・الاستقبال والمعلومات',
    readOnly: true,
    channels: [
      { name: '📜・القوانين-العامة', type: 'text', topic: 'دستور السيرفر والقواعد الأساسية للجميع' },
      { name: '📢・الإعلانات-الرسمية', type: 'text', topic: 'أهم أخبار السيرفر والتحديثات الرسمية' },
      { name: '👋・الترحيب-بالأعضاء', type: 'text', topic: 'استقبال الأعضاء الجدد والتعريف بالمجتمع' },
      { name: '🗺️・دليل-السيرفر', type: 'text', topic: 'خريطة الأقسام والرومات وكيفية استخدام السيرفر' },
      { name: '🎭・اختيار-الرتب', type: 'text', topic: 'اختر رتب الاهتمامات والألعاب والمنطقة' },
      { name: '🚀・مزايا-البوست', type: 'text', topic: 'مكافآت داعمي السيرفر بالبوست والنيترو' },
      { name: '🤝・الشراكات-والتحالفات', type: 'text', topic: 'شروط الشراكة والسيرفرات المتحالفة' },
      { name: '❓・الأسئلة-الشائعة', type: 'text', topic: 'إجابات سريعة على أكثر الأسئلة تكراراً' },
      { name: '🔗・الروابط-المهمة', type: 'text', topic: 'حسابات السيرفر وروابط الدعوة الرسمية' },
      { name: '🗓️・جدول-الفعاليات', type: 'text', topic: 'مواعيد البطولات والسهرات الأسبوعية' },
    ],
  },
  {
    category: '💬・المجتمع والدردشة',
    channels: [
      { name: '💭・الدردشة-العامة', type: 'text', topic: 'المجلس الرئيسي للسوالف اليومية' },
      { name: '☕・قهوة-الصباح', type: 'text', topic: 'سوالف الصباح والروتين اليومي' },
      { name: '🌙・سهر-الليل', type: 'text', topic: 'نقاشات ووناسة آخر الليل' },
      { name: '👋・تعارف-الأعضاء', type: 'text', topic: 'عرّف بنفسك واهتماماتك للمجتمع' },
      { name: '😂・الميمز-والنكت', type: 'text', topic: 'أقوى الميمز والمواقف المضحكة' },
      { name: '🧠・نقاشات-عميقة', type: 'text', topic: 'حوارات فكرية وثقافية هادئة' },
      { name: '📝・مواقف-وقصص', type: 'text', topic: 'شارك قصصك وتجاربك اليومية' },
      { name: '📊・استطلاعات-يومية', type: 'text', topic: 'صوّت وشارك برأيك في مواضيع متنوعة' },
      { name: '🎯・التحدي-اليومي', type: 'text', topic: 'مهمة أو سؤال جديد كل يوم' },
      { name: '💬・اللغة-الإنجليزية', type: 'text', topic: 'ممارسة المحادثة باللغة الإنجليزية' },
      { name: '🥐・الزاوية-الفرنسية', type: 'text', topic: 'مساحة للدردشة باللغة الفرنسية' },
      { name: '🎉・التهاني-والمناسبات', type: 'text', topic: 'مباركات الأعياد والنجاحات وأعياد الميلاد' },
      { name: '💭・فضفضة-هادئة', type: 'text', topic: 'مساحة محترمة لمشاركة المشاعر والأفكار' },
      { name: '🌟・رسائل-إيجابية', type: 'text', topic: 'كلمات تشجيع وتحفيز يومية' },
      { name: '🗣️・مناظرات-الجمهور', type: 'text', topic: 'نقاشات منظمة حول مواضيع مثيرة' },
    ],
  },
  {
    category: '🌍・السوالف حسب الدول',
    channels: [
      { name: '🇩🇿・مجلس-الجزائر', type: 'text', topic: 'تجمع وسوالف الأعضاء من الجزائر' },
      { name: '🇲🇦・مجلس-المغرب', type: 'text', topic: 'تجمع وسوالف الأعضاء من المغرب' },
      { name: '🇹🇳・مجلس-تونس', type: 'text', topic: 'تجمع وسوالف الأعضاء من تونس' },
      { name: '🇸🇦・مجلس-السعودية', type: 'text', topic: 'تجمع وسوالف الأعضاء من السعودية' },
      { name: '🇪🇬・مجلس-مصر', type: 'text', topic: 'تجمع وسوالف الأعضاء من مصر' },
      { name: '🇦🇪・مجلس-الإمارات', type: 'text', topic: 'تجمع وسوالف الأعضاء من الإمارات' },
      { name: '🇰🇼・مجلس-الكويت', type: 'text', topic: 'تجمع وسوالف الأعضاء من الكويت' },
      { name: '🇶🇦・مجلس-قطر', type: 'text', topic: 'تجمع وسوالف الأعضاء من قطر' },
      { name: '🇮🇶・مجلس-العراق', type: 'text', topic: 'تجمع وسوالف الأعضاء من العراق' },
      { name: '🇯🇴・مجلس-الأردن', type: 'text', topic: 'تجمع وسوالف الأعضاء من الأردن' },
      { name: '🇱🇧・مجلس-لبنان', type: 'text', topic: 'تجمع وسوالف الأعضاء من لبنان' },
      { name: '🇸🇾・مجلس-سوريا', type: 'text', topic: 'تجمع وسوالف الأعضاء من سوريا' },
      { name: '🇵🇸・مجلس-فلسطين', type: 'text', topic: 'تجمع وسوالف الأعضاء من فلسطين' },
      { name: '🇾🇪・مجلس-اليمن', type: 'text', topic: 'تجمع وسوالف الأعضاء من اليمن' },
      { name: '🇸🇩・مجلس-السودان', type: 'text', topic: 'تجمع وسوالف الأعضاء من السودان' },
      { name: '🇴🇲・مجلس-عمان', type: 'text', topic: 'تجمع وسوالف الأعضاء من عمان' },
      { name: '🇧🇭・مجلس-البحرين', type: 'text', topic: 'تجمع وسوالف الأعضاء من البحرين' },
      { name: '🇱🇾・مجلس-ليبيا', type: 'text', topic: 'تجمع وسوالف الأعضاء من ليبيا' },
    ],
  },
  {
    category: '🎮・عالم الألعاب والتحديات',
    channels: [
      { name: '🎮・أخبار-الألعاب', type: 'text', topic: 'آخر إعلانات وتحديثات الألعاب العالمية' },
      { name: '🤝・البحث-عن-فريق', type: 'text', topic: 'ابحث عن سكواد أو شريك للعب' },
      { name: '🎯・فالورانت', type: 'text', topic: 'تكتيكات وكليبات Valorant' },
      { name: '⚔️・فورتنايت', type: 'text', topic: 'تحديات وبطولات Fortnite' },
      { name: '⛏️・ماينكرافت', type: 'text', topic: 'عالم البناء والسيرفرات في Minecraft' },
      { name: '🚗・قراند-أونلاين', type: 'text', topic: 'مهمات وتجمعات GTA Online و RP' },
      { name: '⚽・فيفا-إف-سي', type: 'text', topic: 'مباريات وتشكيلات EA FC' },
      { name: '🔫・كول-أوف-ديوتي', type: 'text', topic: 'ساحات Warzone و Modern Warfare' },
      { name: '🧙・ليج-أوف-ليجندز', type: 'text', topic: 'نقاشات وفرق League of Legends' },
      { name: '🛸・روكيت-ليق', type: 'text', topic: 'لقطات وتحديات Rocket League' },
      { name: '📱・ببجي-موبايل', type: 'text', topic: 'سكوادات وبطولات PUBG Mobile' },
      { name: '🔥・فري-فاير', type: 'text', topic: 'كلانات ومباريات Free Fire' },
      { name: '🚀・روبلوكس', type: 'text', topic: 'أفضل المابات وتجمعات Roblox' },
      { name: '🛡️・أوفر-واتش', type: 'text', topic: 'أبطال وفرق Overwatch' },
      { name: '🏹・أبيكس-ليجندز', type: 'text', topic: 'مباريات وتصنيفات Apex Legends' },
      { name: '🎲・ألعاب-الورق-والمافيا', type: 'text', topic: 'جلسات مافيا وUNO ولودو' },
      { name: '🏆・نتائج-البطولات', type: 'text', topic: 'ترتيب الفائزين وجوائز البطولات' },
      { name: '💻・تجميعات-البي-سي', type: 'text', topic: 'مواصفات الأجهزة ومشاكل الأداء' },
      { name: '🎬・لقطات-الجيمينج', type: 'text', topic: 'أفضل الكليبات واللحظات الحاسمة' },
      { name: '🛒・تخفيضات-ستيم-وإيبك', type: 'text', topic: 'عروض الألعاب المجانية والخصومات' },
    ],
  },
  {
    category: '🎧・الرومات الصوتية والمجالس',
    channels: [
      { name: '🎙️・الديوانية-الرئيسية', type: 'voice', topic: 'الروم الصوتي المفتوح للجميع' },
      { name: '☕・جلسة-رايقة', type: 'voice', topic: 'سوالف هادئة بدون إزعاج' },
      { name: '🌙・سهرة-الليل', type: 'voice', topic: 'جلسات السهر الطويلة' },
      { name: '🎶・استماع-موسيقى', type: 'voice', topic: 'تشغيل الأغاني والألحان مع الجميع' },
      { name: '📖・تلاوات-قرآنية', type: 'voice', topic: 'روم هادئ للاستماع للقرآن الكريم' },
      { name: '🎬・سينما-السيرفر', type: 'voice', topic: 'مشاهدة الأفلام والأنمي مع الأعضاء' },
      { name: '📚・مذاكرة-وتركيز', type: 'voice', topic: 'روم هادئ للدراسة والعمل الجماعي' },
      { name: '🎤・المايك-المفتوح', type: 'voice', topic: 'غناء وشعر ومواهب صوتية' },
      { name: '🕵️・جلسة-المافيا', type: 'voice', topic: 'غرفة صوتية لألعاب المافيا والغموض' },
      { name: '🎮・سكواد-ألفا', type: 'voice', topic: 'غرفة اللعب الأولى للفرق' },
      { name: '🎮・سكواد-بيتا', type: 'voice', topic: 'غرفة اللعب الثانية للفرق' },
      { name: '🎮・سكواد-جاما', type: 'voice', topic: 'غرفة اللعب الثالثة للفرق' },
      { name: '👥・جلسة-ثنائية-هادئة', type: 'voice', topic: 'مساحة لمحادثة شخصين' },
      { name: '💤・الاستراحة-والغياب', type: 'voice', topic: 'غرفة الغياب المؤقت AFK' },
      { name: '📻・إذاعة-المجتمع', type: 'voice', topic: 'بث مباشر وبرامج صوتية' },
    ],
  },
  {
    category: '🎨・الفنون والتصميم والإبداع',
    channels: [
      { name: '🖼️・معرض-التصاميم', type: 'text', topic: 'اعرض تصاميمك وبوستراتك للمجتمع' },
      { name: '✏️・الرسم-الرقمي-واليدوي', type: 'text', topic: 'لوحات ورسومات الأعضاء المبدعين' },
      { name: '📸・عدسة-التصوير', type: 'text', topic: 'صور فوتوغرافية ولحظات فنية' },
      { name: '🎞️・المونتاج-والموشن', type: 'text', topic: 'تعديلات الفيديو والمؤثرات البصرية' },
      { name: '🧩・أدوات-وملحقات-التصميم', type: 'text', topic: 'خطوط وفرش وقوالب مجانية' },
      { name: '💡・نقد-وتطوير-التصاميم', type: 'text', topic: 'اطلب رأي المصممين لتطوير عملك' },
      { name: '✨・معرض-البروفايلات', type: 'text', topic: 'أفتارات وبنرات وتنسيقات جميلة' },
      { name: '📝・الخواطر-والشعر', type: 'text', topic: 'كتابات أدبية وقصائد وقصص قصيرة' },
      { name: '🎵・الإنتاج-الموسيقي', type: 'text', topic: 'بيتات وألحان وهندسة صوتية' },
      { name: '🤖・صور-الذكاء-الاصطناعي', type: 'text', topic: 'تجارب توليد الصور والإبداع بالذكاء الاصطناعي' },
    ],
  },
  {
    category: '💻・التقنية والبرمجة والتطوير',
    channels: [
      { name: '💬・نقاشات-التقنية', type: 'text', topic: 'أخبار الهواتف والحواسيب والتكنولوجيا' },
      { name: '🐍・بايثون-Python', type: 'text', topic: 'مشاريع ومساعدة في لغة بايثون' },
      { name: '🟨・جافاسكريبت-وتيب-سكريبت', type: 'text', topic: 'تطوير الويب والبوتات بـ JS/TS' },
      { name: '🤖・تطوير-بوتات-ديسكورد', type: 'text', topic: 'أكواد وأفكار لبوتات ديسكورد' },
      { name: '🌐・تصميم-المواقع-الويب', type: 'text', topic: 'HTML و CSS و React وتجربة المستخدم' },
      { name: '📱・تطبيقات-الجوال', type: 'text', topic: 'تطوير Android و iOS و Flutter' },
      { name: '🔐・الأمن-السيبراني', type: 'text', topic: 'نصائح الحماية والشبكات والأخلاقيات' },
      { name: '🧠・هندسة-الذكاء-الاصطناعي', type: 'text', topic: 'نماذج AI وتطبيقات التعلم الآلي' },
      { name: '🛠️・مساعدة-وحل-الأخطاء', type: 'text', topic: 'اطرح مشكلتك البرمجية لنساعدك' },
      { name: '🚀・استعراض-المشاريع', type: 'text', topic: 'شارك مشروعك واحصل على تقييم' },
      { name: '📚・مصادر-التعلم-المجانية', type: 'text', topic: 'دورات ومقالات ومواقع تعليمية' },
      { name: '🖥️・أنظمة-لينكس-والتيرمينال', type: 'text', topic: 'حيل وأوامر Linux والسيرفرات' },
    ],
  },
  {
    category: '🎬・الأفلام والأنمي والثقافة',
    channels: [
      { name: '🍿・ترشيحات-الأفلام', type: 'text', topic: 'أفضل الأفلام العالمية والعربية' },
      { name: '📺・نقاشات-المسلسلات', type: 'text', topic: 'تقييمات ومراجعات المسلسلات' },
      { name: '⛩️・عالم-الأنمي', type: 'text', topic: 'أحدث حلقات ومواسم الأنمي' },
      { name: '📖・المانجا-والمانهوا', type: 'text', topic: 'فصول المانجا والمانهوا الأسبوعية' },
      { name: '⚠️・حرق-الأحداث', type: 'text', topic: 'نقاشات الحرق المفتوح للأفلام والأنمي' },
      { name: '📚・نادي-القراءة-والكتب', type: 'text', topic: 'ملخصات وتوصيات الكتب والروايات' },
      { name: '🏛️・التاريخ-والحضارات', type: 'text', topic: 'حقائق وقصص من التاريخ البشري' },
      { name: '🌌・العلوم-والفضاء', type: 'text', topic: 'اكتشافات الفلك والفيزياء والطبيعة' },
      { name: '🎙️・توصيات-البودكاست', type: 'text', topic: 'حلقات بودكاست مفيدة وممتعة' },
      { name: '🎧・ركن-الموسيقى', type: 'text', topic: 'مشاركة المقاطع الموسيقية والأغاني' },
    ],
  },
  {
    category: '⚽・الرياضة والحياة اليومية',
    channels: [
      { name: '⚽・كرة-القدم-العالمية', type: 'text', topic: 'نتائج وأخبار الدوريات الكبرى' },
      { name: '🏆・البطولات-العربية', type: 'text', topic: 'أخبار المنتخبات والأندية العربية' },
      { name: '🥊・الفنون-القتالية', type: 'text', topic: 'UFC والملاكمة والرياضات القتالية' },
      { name: '🏎️・الفورمولا-والسيارات', type: 'text', topic: 'سباقات F1 وعالم السيارات' },
      { name: '💪・اللياقة-والجيم', type: 'text', topic: 'تمارين ونصائح التغذية الصحية' },
      { name: '🍳・المطبخ-والوصفات', type: 'text', topic: 'شارك وصفاتك وأكلاتك المفضلة' },
      { name: '✈️・السفر-والسياحة', type: 'text', topic: 'تجارب السفر وأجمل الوجهات' },
      { name: '🐾・عالم-الحيوانات-الأليفة', type: 'text', topic: 'صور ونصائح العناية بالحيوانات' },
      { name: '👗・الأزياء-والستايل', type: 'text', topic: 'تنسيقات الملابس والعطور والموضة' },
      { name: '💼・العمل-والدراسة', type: 'text', topic: 'نصائح الإنتاجية والوظائف والتعليم' },
    ],
  },
  {
    category: '🕌・الواحة الإسلامية',
    channels: [
      { name: '📖・آيات-وتأملات', type: 'text', topic: 'مشاركة آيات من القرآن الكريم وتدبرها' },
      { name: '🤲・الأذكار-والأدعية', type: 'text', topic: 'أذكار الصباح والمساء والأدعية المأثورة' },
      { name: '🕌・الفوائد-والدروس', type: 'text', topic: 'مقاطع ومقولات دينية نافعة' },
      { name: '🌙・ركن-رمضان-والمناسبات', type: 'text', topic: 'جداول الطاعات وتبادل التهاني' },
      { name: '🎧・صوتيات-القرآن', type: 'text', topic: 'روابط وتلاوات خاشعة لمختلف القراء' },
    ],
  },
  {
    category: '🎓・الدراسة والتطوير الذاتي',
    channels: [
      { name: '📚・النقاش-الدراسي', type: 'text', topic: 'تبادل الخبرات بين الطلاب' },
      { name: '🧮・الرياضيات-والفيزياء', type: 'text', topic: 'مساعدة في المسائل العلمية' },
      { name: '🧪・الكيمياء-والأحياء', type: 'text', topic: 'شروحات ومصادر العلوم الطبيعية' },
      { name: '📝・تنظيم-الوقت', type: 'text', topic: 'خطط الدراسة والعادات الإنتاجية' },
      { name: '🗣️・تعلم-اللغات', type: 'text', topic: 'موارد وممارسة اللغات الجديدة' },
      { name: '🎓・الجامعات-والمنح', type: 'text', topic: 'أخبار القبول والمنح الدراسية' },
      { name: '📖・ملخصات-ومراجع', type: 'text', topic: 'مشاركة الملفات والملخصات المفيدة' },
      { name: '🎯・أهداف-الأسبوع', type: 'text', topic: 'اكتب أهدافك وتابع إنجازاتك' },
    ],
  },
  {
    category: '🎉・الفعاليات والمسابقات والبوتات',
    channels: [
      { name: '🎁・القيفواي-والهدايا', type: 'text', topic: 'سحوبات وجوائز السيرفر المستمرة' },
      { name: '🏆・مسابقات-الأسبوع', type: 'text', topic: 'منافسات وتحديات بجوائز مميزة' },
      { name: '🤖・أوامر-البوتات', type: 'text', topic: 'استخدم أوامر البوتات والذكاء الاصطناعي هنا' },
      { name: '🎲・ألعاب-تيرو', type: 'text', topic: 'مافيا، جاسوس، إكس أو، أعلام وتحديات' },
      { name: '📈・الترقيات-والمستويات', type: 'text', topic: 'إشعارات ارتفاع مستوى الأعضاء' },
      { name: '💰・اقتصاد-السيرفر', type: 'text', topic: 'النقاط والمتجر والمكافآت' },
      { name: '🔢・لعبة-العد', type: 'text', topic: 'تحدي العد المتواصل مع الأعضاء' },
      { name: '🔤・كلمة-ورى-كلمة', type: 'text', topic: 'لعبة تسلسل الكلمات السريعة' },
      { name: '🕵️・الألغاز-والفوازير', type: 'text', topic: 'تحديات ذكاء يومية' },
      { name: '📸・مقاطع-الفعاليات', type: 'text', topic: 'ذكريات وصور المسابقات الماضية' },
    ],
  },
  {
    category: '🆘・الدعم والتذاكر والاقتراحات',
    channels: [
      { name: '🎫・فتح-تذكرة-دعم', type: 'text', topic: 'تواصل مع الإدارة لأي مساعدة أو شكوى' },
      { name: '💡・صندوق-الاقتراحات', type: 'text', topic: 'أفكارك لتطوير السيرفر للأفضل' },
      { name: '🐞・الإبلاغ-عن-الأخطاء', type: 'text', topic: 'أبلغ عن أي خلل في السيرفر أو البوتات' },
      { name: '⚖️・الاعتراض-على-العقوبات', type: 'text', topic: 'مراجعة قرارات الميوت أو الحظر' },
      { name: '📝・التقديم-على-الإدارة', type: 'text', topic: 'انضم لفريق الإشراف والمساعدة' },
      { name: '🎙️・غرفة-الدعم-الصوتي', type: 'voice', topic: 'تحدث مباشرة مع فريق الدعم' },
      { name: '⏳・انتظار-الدعم', type: 'voice', topic: 'انتظر هنا حتى يسحبك أحد المشرفين' },
    ],
  },
  {
    category: '🛍️・المتجر والتبادل والخدمات',
    channels: [
      { name: '📢・إعلانات-الخدمات', type: 'text', topic: 'خدمات التصميم والبرمجة والمونتاج' },
      { name: '🔄・سوق-التبادل', type: 'text', topic: 'تبادل آمن تحت إشراف الضمان' },
      { name: '🎨・طلبات-التصميم', type: 'text', topic: 'اطلب شعار أو بنر أو بروفايل' },
      { name: '💻・طلبات-البرمجة', type: 'text', topic: 'اطلب موقع أو بوت أو أداة مخصصة' },
      { name: '⭐・تقييمات-العملاء', type: 'text', topic: 'آراء وتجارب الأعضاء مع الخدمات' },
      { name: '🛡️・نظام-الوساطة', type: 'text', topic: 'قوانين الضمان والوسيط المعتمد' },
    ],
  },
  {
    category: '🛡️・الإدارة والإشراف (خاص)',
    staffOnly: true,
    channels: [
      { name: '👑・اجتماعات-الإدارة-العليا', type: 'text', topic: 'قرارات وخطط الملاك والمدراء', staffOnly: true },
      { name: '🛡️・شات-المشرفين', type: 'text', topic: 'التنسيق اليومي بين طاقم الإشراف', staffOnly: true },
      { name: '📋・سجل-الرسائل-المحذوفة', type: 'text', topic: 'مراقبة الرسائل المحذوفة والمعدّلة', staffOnly: true },
      { name: '⚖️・سجل-العقوبات', type: 'text', topic: 'توثيق التحذيرات والميوت والطرد والحظر', staffOnly: true },
      { name: '🎫・أرشيف-التذاكر', type: 'text', topic: 'نسخ التذاكر المغلقة للرجوع إليها', staffOnly: true },
      { name: '🤖・إعدادات-البوتات', type: 'text', topic: 'إدارة البوتات والأتمتة', staffOnly: true },
      { name: '📌・مهام-الطاقم', type: 'text', topic: 'توزيع المسؤوليات الأسبوعية', staffOnly: true },
      { name: '🔊・اجتماع-الطاقم', type: 'voice', topic: 'غرفة اجتماعات الإدارة الصوتية', staffOnly: true },
    ],
  },
];

// Huge curated role pool with real names, hex colors, and REAL Discord permissions
const CURATED_ROLES: ArchitectRoleSpec[] = [
  { name: '👑 المالك', colorHex: '#f59e0b', hoist: true, mentionable: false, isModerator: true, permissions: ['Administrator'] },
  { name: '⚡ شريك المؤسس', colorHex: '#f97316', hoist: true, mentionable: false, isModerator: true, permissions: ['Administrator'] },
  { name: '🛡️ الإدارة العليا', colorHex: '#ef4444', hoist: true, mentionable: false, isModerator: true, permissions: ['ManageGuild', 'ManageRoles', 'ManageChannels', 'BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages', 'ViewAuditLog', 'MoveMembers', 'MuteMembers'] },
  { name: '⚔️ كبير المشرفين', colorHex: '#dc2626', hoist: true, mentionable: false, isModerator: true, permissions: ['BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages', 'ManageThreads', 'MoveMembers', 'MuteMembers', 'DeafenMembers', 'ViewAuditLog'] },
  { name: '🔧 مشرف عام', colorHex: '#e11d48', hoist: true, mentionable: false, isModerator: true, permissions: ['KickMembers', 'ModerateMembers', 'ManageMessages', 'MuteMembers', 'MoveMembers'] },
  { name: '🌱 مشرف متدرب', colorHex: '#fb7185', hoist: true, mentionable: false, isModerator: true, permissions: ['ModerateMembers', 'ManageMessages'] },
  { name: '🎫 فريق الدعم', colorHex: '#0ea5e9', hoist: true, mentionable: true, isModerator: true, permissions: ['ManageThreads', 'ReadMessageHistory', 'SendMessages', 'AttachFiles', 'EmbedLinks'] },
  { name: '🎉 منظم فعاليات', colorHex: '#a855f7', hoist: true, mentionable: true, permissions: ['ManageEvents', 'MentionEveryone', 'PrioritySpeaker', 'MoveMembers'] },
  { name: '🛡️ الوسيط المعتمد', colorHex: '#14b8a6', hoist: true, mentionable: true, permissions: ['ManageThreads', 'AttachFiles', 'EmbedLinks'] },
  { name: '🤖 مطور البوتات', colorHex: '#6366f1', hoist: true, mentionable: true, permissions: ['ManageWebhooks', 'UseApplicationCommands', 'ManageGuildExpressions'] },
  { name: '🎨 مصمم السيرفر', colorHex: '#ec4899', hoist: true, mentionable: true, permissions: ['ManageGuildExpressions', 'AttachFiles', 'EmbedLinks'] },
  { name: '🎬 صانع محتوى', colorHex: '#f43f5e', hoist: true, mentionable: true, permissions: ['Stream', 'AttachFiles', 'EmbedLinks', 'UseExternalEmojis'] },
  { name: '📺 ستريمر معتمد', colorHex: '#9333ea', hoist: true, mentionable: true, permissions: ['Stream', 'PrioritySpeaker', 'EmbedLinks'] },
  { name: '💎 داعم البوست', colorHex: '#f472b6', hoist: true, mentionable: false, permissions: ['UseExternalEmojis', 'UseExternalStickers', 'ChangeNickname', 'AttachFiles', 'UseSoundboard'] },
  { name: '🌟 عضو VIP', colorHex: '#eab308', hoist: true, mentionable: false, permissions: ['UseExternalEmojis', 'AttachFiles', 'EmbedLinks', 'ChangeNickname', 'SendVoiceMessages'] },
  { name: '🏛️ قدماء السيرفر', colorHex: '#d97706', hoist: true, mentionable: false, permissions: ['UseExternalEmojis', 'AttachFiles', 'AddReactions'] },
  { name: '🔥 أسطورة النشاط', colorHex: '#ea580c', hoist: false, mentionable: false, permissions: ['UseExternalEmojis', 'SendVoiceMessages', 'AttachFiles'] },
  { name: '⭐ عضو مميز', colorHex: '#84cc16', hoist: false, mentionable: false, permissions: ['UseExternalEmojis', 'AddReactions', 'ChangeNickname'] },
  { name: '✅ عضو موثق', colorHex: '#22c55e', hoist: false, mentionable: false, permissions: ['SendMessages', 'ReadMessageHistory', 'AddReactions', 'Connect', 'Speak', 'AttachFiles', 'EmbedLinks'] },
  { name: '🆕 عضو جديد', colorHex: '#94a3b8', hoist: false, mentionable: false, permissions: ['SendMessages', 'ReadMessageHistory', 'AddReactions', 'Connect', 'Speak'] },
  { name: '🔇 مكتوم', colorHex: '#475569', hoist: false, mentionable: false, permissions: [] },
];

// Additional diverse role names by domain (for big servers up to Discord's 250-role cap)
const EXTRA_ROLE_GROUPS: Array<{ prefix: string; colorHex: string; names: string[] }> = [
  {
    prefix: '🎮',
    colorHex: '#6366f1',
    names: ['لاعب فالورانت', 'لاعب فورتنايت', 'بناء ماينكرافت', 'عصابة قراند', 'بطل فيفا', 'مقاتل كود', 'ساحر ليج', 'طيار روكيت', 'بطل ببجي', 'صياد أبيكس', 'لاعب روبلوكس', 'بطل أوفرواتش', 'محترف فري فاير', 'لاعب شطرنج', 'ملك المافيا', 'بطل UNO', 'سائق فورزا', 'محترف تكن', 'بطل ستريت فايتر', 'مستكشف إلدن رينج'],
  },
  {
    prefix: '🌍',
    colorHex: '#0ea5e9',
    names: ['الجزائر', 'المغرب', 'تونس', 'السعودية', 'مصر', 'الإمارات', 'الكويت', 'قطر', 'العراق', 'الأردن', 'لبنان', 'سوريا', 'فلسطين', 'اليمن', 'السودان', 'عمان', 'البحرين', 'ليبيا', 'موريتانيا', 'المغتربون'],
  },
  {
    prefix: '🎨',
    colorHex: '#ec4899',
    names: ['مصمم جرافيك', 'رسام رقمي', 'فنان تقليدي', 'مصور فوتوغرافي', 'مونتير فيديو', 'مصمم موشن', 'خطاط عربي', 'مصمم UI/UX', 'كاتب محتوى', 'شاعر وأديب', 'ملحن وموسيقي', 'فنان 3D', 'مؤدي صوتي', 'صانع ميمز', 'مهندس صوت'],
  },
  {
    prefix: '💻',
    colorHex: '#10b981',
    names: ['مبرمج بايثون', 'مطور ويب', 'مطور جافاسكريبت', 'مطور تايب سكريبت', 'مطور تطبيقات', 'خبير لينكس', 'مهندس ذكاء اصطناعي', 'متخصص أمن سيبراني', 'مطور ألعاب', 'خبير قواعد بيانات', 'مطور DevOps', 'مهندس شبكات', 'محلل بيانات', 'هاوي إلكترونيات', 'مطور إضافات'],
  },
  {
    prefix: '📚',
    colorHex: '#f59e0b',
    names: ['عاشق القراءة', 'مهتم بالتاريخ', 'عالم فضاء', 'باحث علمي', 'محب الأنمي', 'قارئ مانجا', 'ناقد أفلام', 'متابع مسلسلات', 'طالب متفوق', 'متعلم لغات', 'مدرب لياقة', 'طاهي هاوي', 'مسافر ومستكشف', 'محب القهوة', 'مهتم بالاقتصاد'],
  },
  {
    prefix: '🔔',
    colorHex: '#8b5cf6',
    names: ['تنبيه الإعلانات', 'تنبيه الفعاليات', 'تنبيه القيفواي', 'تنبيه الألعاب', 'تنبيه الأفلام', 'تنبيه الأنمي', 'تنبيه الأخبار', 'تنبيه البطولات', 'تنبيه العروض', 'تنبيه التحديثات', 'تنبيه التلاوات', 'تنبيه السهرات', 'تنبيه المسابقات', 'تنبيه البثوث', 'تنبيه التقنية'],
  },
  {
    prefix: '🏅',
    colorHex: '#f97316',
    names: ['مستوى المبتدئ', 'مستوى النشيط', 'مستوى المثابر', 'مستوى المتألق', 'مستوى الفضّي', 'مستوى الذهبي', 'مستوى البلاتيني', 'مستوى الماسي', 'مستوى النخبة', 'مستوى الأسطوري', 'مستوى الإمبراطور', 'حارس القوانين', 'سفير المجتمع', 'صديق البوت', 'روح السيرفر'],
  },
  {
    prefix: '✨',
    colorHex: '#14b8a6',
    names: ['اللون القرمزي', 'اللون الزمردي', 'اللون الياقوتي', 'اللون الفيروزي', 'اللون الذهبي', 'اللون البنفسجي', 'اللون السماوي', 'اللون المرجاني', 'اللون الليلي', 'اللون الفضي', 'اللون النيون', 'اللون الكهرماني', 'اللون الوردي', 'اللون الثلجي', 'اللون الرمادي'],
  },
  {
    prefix: '⚽',
    colorHex: '#22c55e',
    names: ['مشجع ريال مدريد', 'مشجع برشلونة', 'مشجع ليفربول', 'مشجع مان سيتي', 'مشجع الهلال', 'مشجع النصر', 'مشجع الأهلي', 'مشجع الزمالك', 'مشجع الوداد', 'مشجع الرجاء', 'مشجع مولودية', 'مشجع وفاق سطيف', 'مشجع الترجي', 'مشجع يوفنتوس', 'مشجع بايرن'],
  },
  {
    prefix: '🕰️',
    colorHex: '#64748b',
    names: ['مناوبة الصباح', 'مناوبة الظهر', 'مناوبة المساء', 'مناوبة الليل', 'نادي الفجر', 'فريق الطوارئ', 'فريق التحرير', 'فريق الترحيب', 'فريق الجودة', 'فريق الأفكار', 'فريق البطولات', 'فريق التغطية', 'فريق الترجمة', 'فريق الشروحات', 'فريق الأرشيف'],
  },
  {
    prefix: '🌍',
    colorHex: '#06b6d4',
    names: ['الجزائر', 'المغرب', 'تونس', 'مصر', 'السعودية', 'الإمارات', 'الكويت', 'قطر', 'البحرين', 'عُمان', 'العراق', 'الأردن', 'فلسطين', 'سوريا', 'لبنان', 'ليبيا', 'السودان', 'اليمن', 'موريتانيا', 'المغتربين'],
  },
  {
    prefix: '🗣️',
    colorHex: '#3b82f6',
    names: ['متحدث عربية', 'متحدث إنجليزية', 'متحدث فرنسية', 'متحدث إسبانية', 'متحدث تركية', 'متحدث ألمانية', 'متحدث يابانية', 'متحدث كورية', 'متحدث إيطالية', 'متحدث روسية'],
  },
  {
    prefix: '🎮',
    colorHex: '#a855f7',
    names: ['لاعب فيفا', 'لاعب فورتنايت', 'لاعب فالورانت', 'لاعب ماينكرافت', 'لاعب قراند', 'لاعب كود', 'لاعب ببجي', 'لاعب روكيت ليق', 'لاعب ليج', 'لاعب أوفر واتش', 'لاعب أبكس', 'لاعب روبلوكس', 'لاعب في آر', 'لاعب موبايل', 'لاعب بي سي', 'لاعب بلايستيشن', 'لاعب إكس بوكس', 'لاعب نينتندو'],
  },
  {
    prefix: '📚',
    colorHex: '#10b981',
    names: ['محب القراءة', 'محب التاريخ', 'محب العلوم', 'محب الفلك', 'محب الفلسفة', 'محب الشعر', 'محب التصوير', 'محب الطبخ', 'محب السفر', 'محب الرياضة', 'محب الشطرنج', 'محب المانجا', 'محب الأفلام', 'محب المسلسلات', 'محب الوثائقيات', 'محب البودكاست', 'محب التقنية', 'محب الذكاء الاصطناعي'],
  },
];

// Additional realistic themed room expansions (each with unique name & topic — NO numbers!)
const EXTRA_THEMATIC_EXPANSIONS: CuratedCluster[] = [
  {
    category: '🕹️・ألعاب الاستراتيجية والألغاز',
    channels: [
      { name: '♟️・الشطرنج-والتكتيك', type: 'text', topic: 'مباريات وتحليلات الشطرنج' },
      { name: '🏛️・سيفلايزيشن-والحضارات', type: 'text', topic: 'خطط بناء الإمبراطوريات' },
      { name: '🗺️・هارتس-أوف-آيرون', type: 'text', topic: 'حروب وتكتيكات تاريخية' },
      { name: '🧩・سودوكو-والألغاز', type: 'text', topic: 'ألغاز منطقية يومية' },
      { name: '🎲・رول-بلاي-الطاولة', type: 'text', topic: 'مغامرات Dungeons & Dragons' },
      { name: '⚔️・إيج-أوف-إمبايرز', type: 'text', topic: 'تحديات Age of Empires' },
      { name: '🃏・بوكيمون-البطاقات', type: 'text', topic: 'مجموعات وتبادل بطاقات' },
      { name: '🎙️・غرفة-الشطرنج', type: 'voice', topic: 'لعب وتعليق صوتي على المباريات' },
    ],
  },
  {
    category: '📺・اليوتيوب والستريم',
    channels: [
      { name: '📹・قنوات-الأعضاء', type: 'text', topic: 'شارك رابط قناتك وفيديوهاتك' },
      { name: '🔴・إشعارات-البث-المباشر', type: 'text', topic: 'تنبيهات عند بدء أي بث مباشر' },
      { name: '🎬・تحليل-الخوارزميات', type: 'text', topic: 'نصائح نمو المشاهدات والمشتركين' },
      { name: '🖼️・مراجعة-الثمنيل', type: 'text', topic: 'تقييم الصور المصغرة للفيديوهات' },
      { name: '🎙️・إعدادات-المايك-والصوت', type: 'text', topic: 'ميكروفونات OBS وفلاتر الصوت' },
      { name: '💡・أفكار-فيديوهات', type: 'text', topic: 'عصف ذهني لمحتوى جديد' },
      { name: '🤝・تعاون-صناع-المحتوى', type: 'text', topic: 'ابحث عن شريك لتصوير فيديو مشترك' },
      { name: '🎙️・غرفة-البودكاست', type: 'voice', topic: 'تسجيل حلقات وبثوث حوارية' },
    ],
  },
  {
    category: '📱・الهواتف والأنظمة',
    channels: [
      { name: '🍎・عالم-آيفون-وآبل', type: 'text', topic: 'iOS وتطبيقات وتحديثات Apple' },
      { name: '🤖・عالم-أندرويد', type: 'text', topic: 'تطبيقات وتخصيص أجهزة Android' },
      { name: '💻・تحديثات-ويندوز', type: 'text', topic: 'حلول ومميزات Windows' },
      { name: '🎧・السماعات-والإكسسوارات', type: 'text', topic: 'مراجعات السماعات والماوس والكيبورد' },
      { name: '⌚・الساعات-الذكية', type: 'text', topic: 'الأجهزة القابلة للارتداء' },
      { name: '🎮・أجهزة-الكونسول', type: 'text', topic: 'PlayStation و Xbox و Nintendo Switch' },
      { name: '🛠️・صيانة-الهواتف', type: 'text', topic: 'مشاكل البطاريات والشاشات والنظام' },
      { name: '⚡・خلفيات-وثيمات', type: 'text', topic: 'أجمل خلفيات الهواتف والحاسوب' },
    ],
  },
  {
    category: '🌌・العلوم والمعرفة',
    channels: [
      { name: '🪐・الفلك-والكواكب', type: 'text', topic: 'النجوم والمجرات والرحلات الفضائية' },
      { name: '⚛️・الفيزياء-والكون', type: 'text', topic: 'مفاهيم الفيزياء بطريقة مبسطة' },
      { name: '🧬・الطب-والأحياء', type: 'text', topic: 'معلومات طبية واكتشافات علمية' },
      { name: '🧠・علم-النفس', type: 'text', topic: 'فهم السلوك البشري وتطوير الذات' },
      { name: '🌿・الطبيعة-والبيئة', type: 'text', topic: 'الحياة البرية والاستدامة' },
      { name: '📐・العمارة-والهندسة', type: 'text', topic: 'تصاميم المباني والاختراعات الهندسية' },
      { name: '💡・معلومات-مدهشة', type: 'text', topic: 'حقائق غريبة وممتعة يومياً' },
      { name: '🗣️・مقهى-العلماء', type: 'voice', topic: 'نقاشات معرفية صوتية' },
    ],
  },
  {
    category: '💰・ريادة الأعمال والمال',
    channels: [
      { name: '💼・أفكار-مشاريع', type: 'text', topic: 'مناقشة المشاريع الناشئة والصغيرة' },
      { name: '🧑‍💻・العمل-الحر', type: 'text', topic: 'تجارب الفريلانس والمنصات العالمية' },
      { name: '📈・الأسواق-والاقتصاد', type: 'text', topic: 'أخبار الاقتصاد والمال العام' },
      { name: '📣・التسويق-الرقمي', type: 'text', topic: 'استراتيجيات الإعلانات وبناء العلامة' },
      { name: '🛒・التجارة-الإلكترونية', type: 'text', topic: 'المتاجر الإلكترونية والمنتجات' },
      { name: '📄・السيرة-الذاتية', type: 'text', topic: 'تطوير الـ CV ومقابلات العمل' },
      { name: '🎙️・قاعة-العصف-الذهني', type: 'voice', topic: 'مناقشة الأفكار والخطط صوتياً' },
    ],
  },
  {
    category: '🎨・الأنشطة الإبداعية والهوايات',
    channels: [
      { name: '☕・تذوق-القهوة', type: 'text', topic: 'طرق التحضير والمقاهي المفضلة' },
      { name: '🍰・الحلويات-والمخبوزات', type: 'text', topic: 'وصفات الكيك والحلويات' },
      { name: '🌱・الزراعة-المنزلية', type: 'text', topic: 'العناية بالنباتات والحدائق' },
      { name: '🧩・المقتنيات-والفانكوز', type: 'text', topic: 'فيقرز ومجموعات الهواة' },
      { name: '🎸・الآلات-الموسيقية', type: 'text', topic: 'عزف الغيتار والبيانو والعود' },
      { name: '♟️・ألعاب-الطاولة', type: 'text', topic: 'توصيات Board Games للعائلة والأصدقاء' },
      { name: '🧵・الأعمال-اليدوية', type: 'text', topic: 'الكروشيه والحرف والفنون اليدوية' },
      { name: '📖・يوميات-مكتوبة', type: 'text', topic: 'مقتطفات وتأملات الأعضاء اليومية' },
    ],
  },
  {
    category: '🌟・زوايا المجتمع الإضافية',
    channels: [
      { name: '🌅・إشراقة-اليوم', type: 'text', topic: 'صورة أو كلمة تبدأ بها يومك' },
      { name: '🌆・غروب-المدينة', type: 'text', topic: 'لقطات السماء والغروب من مدينتك' },
      { name: '🎁・أجمل-ما-قرأت', type: 'text', topic: 'اقتباسات ملهمة من كتب أو مقالات' },
      { name: '💬・سؤال-وجواب-سريع', type: 'text', topic: 'اسأل أي سؤال عفوي للأعضاء' },
      { name: '🏆・إنجازات-الشهر', type: 'text', topic: 'احتفل بما أنجزته هذا الشهر' },
      { name: '🗺️・أماكن-تستحق-الزيارة', type: 'text', topic: 'توصيات مطاعم ومعالم ومدن' },
      { name: '🎵・أغنية-في-بالك', type: 'text', topic: 'الأغنية التي تستمع لها اليوم' },
      { name: '🤝・ابحث-عن-صديق-مذاكرة', type: 'text', topic: 'تنسيق جلسات التركيز الثنائية' },
    ],
  },
  {
    category: '🔊・قاعات صوتية متخصصة',
    channels: [
      { name: '🎙️・نقاشات-التقنية', type: 'voice', topic: 'حديث صوتي حول التكنولوجيا والذكاء الاصطناعي' },
      { name: '🎨・ورشة-المصممين', type: 'voice', topic: 'عمل ومشاركة شاشة للتصميم' },
      { name: '💻・ورشة-المبرمجين', type: 'voice', topic: 'برمجة جماعية وحل أخطاء مباشر' },
      { name: '⚽・تحليل-المباريات', type: 'voice', topic: 'متابعة وتعليق صوتي وقت المباريات' },
      { name: '🍿・سهرة-الأنمي', type: 'voice', topic: 'مشاهدة ونقاش حلقات الأنمي' },
      { name: '📖・نادي-الكتاب', type: 'voice', topic: 'قراءة ومناقشة فصل من كتاب' },
      { name: '🗣️・ممارسة-الإنجليزية', type: 'voice', topic: 'تدريب صوتي باللغة الإنجليزية' },
      { name: '🗣️・ممارسة-الفرنسية', type: 'voice', topic: 'تدريب صوتي باللغة الفرنسية' },
    ],
  },
];

const STAFF_APPLY_CHANNEL_RE = /(?:تقديم.*إ?دار|التقديم.*إ?دار|staff[-_\s]?apply|apply[-_\s]?staff|طلبات[-_\s]?الإ?دار)/i;

function isStaffApplyRoom(name: string): boolean {
  return STAFF_APPLY_CHANNEL_RE.test(name);
}

// Generate even more unique real-world channel names via AI when user asks for 200-500 unique rooms
async function fetchAiThemedCategories(
  themeDescription: string,
  needChannels: number,
  existingNames: Set<string>,
  includeStaffApply = false
): Promise<ArchitectCategorySpec[]> {
  if (needChannels <= 0) return [];
  const categories: ArchitectCategorySpec[] = [];
  const batchTarget = Math.min(needChannels, 90);
  try {
    const prompt =
      `Generate ${Math.max(1, Math.ceil(batchTarget / 8))} creative unique Discord categories with about 6-10 UNIQUE real Arabic channels each (total ~${batchTarget} channels) specifically tailored to the custom theme: "${themeDescription}".\n` +
      `Rules:\n` +
      `- EVERY channel name MUST be unique, descriptive, real-sounding, with one fitting emoji prefix (NO numbers like room-1, روم-2, شات-3!).\n` +
      `- Avoid duplicating these already-used names: ${Array.from(existingNames).slice(0, 60).join(', ')}.\n` +
      (includeStaffApply
        ? `- You may include staff application rooms if relevant.\n`
        : `- DO NOT create any staff application / recruitment room ("التقديم على الإدارة" / "staff-apply") unless explicitly asked.\n`) +
      `- Focus on theme-specific discussion, media, voice, and activity rooms (foundational rules/welcome/tickets/logs are already created).\n` +
      `- Give EVERY channel a short meaningful Arabic topic explaining its exact purpose.\n` +
      `- Mix text and voice channels naturally (~80% text, ~20% voice).`;

    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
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
                      },
                      required: ['name', 'type', 'topic'],
                    },
                  },
                },
                required: ['name', 'channels'],
              },
            },
          },
          required: ['categories'],
        },
      },
    });
    const parsed = JSON.parse(res.output_text || '{}') as { categories?: ArchitectCategorySpec[] };
    for (const cat of parsed.categories || []) {
      const cleanChannels: ArchitectChannelSpec[] = [];
      for (const ch of cat.channels || []) {
        const key = ch.name.trim().toLowerCase();
        if (!key || existingNames.has(key) || /\b(?:روم|قسم|room|chat)[-_ ]?\d+\b/i.test(ch.name)) continue;
        if (!includeStaffApply && isStaffApplyRoom(ch.name)) continue;
        existingNames.add(key);
        cleanChannels.push({
          name: ch.name.trim().slice(0, 80),
          type: ch.type === 'voice' ? 'voice' : 'text',
          topic: (ch.topic || `مساحة مخصصة لـ ${ch.name}`).slice(0, 280),
        });
      }
      if (cleanChannels.length > 0) {
        categories.push({
          name: cat.name.trim().slice(0, 80),
          channels: cleanChannels,
        });
      }
    }
  } catch {
    // Fallback cleanly to curated thematic library below
  }
  return categories;
}

// Combinatorial real-world topic rooms for ultra-large (300–500) servers with zero bare numbers!
const DOMAIN_ADJECTIVES = [
  'الاحترافي', 'اليومي', 'الكلاسيكي', 'الموسمي', 'الإبداعي', 'التقني', 'المفتوح', 'النخبوي',
  'التنافسي', 'التعليمي', 'الاستكشافي', 'الثقافي', 'الهادئ', 'السريع', 'المتقدم', 'المشترك',
];
const DOMAIN_TOPICS: Array<{ emoji: string; base: string; purpose: string; type: 'text' | 'voice' }> = [
  { emoji: '🎯', base: 'تحديات-الذكاء', purpose: 'تحديات ذهنية ومسابقات تفكير', type: 'text' },
  { emoji: '🗺️', base: 'استكشاف-الأفكار', purpose: 'مناقشة مشاريع ومقترحات جديدة', type: 'text' },
  { emoji: '🎬', base: 'مراجعة-الوسائط', purpose: 'تحليل ونقد الأفلام والمقاطع', type: 'text' },
  { emoji: '📚', base: 'مكتبة-المعارف', purpose: 'مشاركة المراجع والمقالات القيمة', type: 'text' },
  { emoji: '🛠️', base: 'مختبر-التجارب', purpose: 'اختبار الأدوات والأفكار الجديدة', type: 'text' },
  { emoji: '🎨', base: 'مرسم-الألوان', purpose: 'مساحة للفن والرسومات والتنسيق', type: 'text' },
  { emoji: '💡', base: 'منصة-الإلهام', purpose: 'إلهام يومي ومقولات محفزة', type: 'text' },
  { emoji: '🤝', base: 'شبكة-التعاون', purpose: 'ربط الأعضاء للعمل على أهداف مشتركة', type: 'text' },
  { emoji: '📊', base: 'رصد-الآراء', purpose: 'تحليلات واستفتاءات حول مواضيع الساعة', type: 'text' },
  { emoji: '🌐', base: 'جسور-الحوار', purpose: 'تواصل وتبادل ثقافي بين الجميع', type: 'text' },
  { emoji: '🎙️', base: 'مجلس-الصوت', purpose: 'جلسة صوتية حرة للمجتمع', type: 'voice' },
  { emoji: '🎧', base: 'استراحة-الألحان', purpose: 'استرخاء وموسيقى هادئة', type: 'voice' },
  { emoji: '🏆', base: 'ساحة-المنافسة', purpose: 'مواجهات ومباريات بين الفرق', type: 'text' },
  { emoji: '🧩', base: 'ركن-التركيب', purpose: 'حل الألغاز والأفكار المعقدة', type: 'text' },
  { emoji: '📝', base: 'دفتر-الملاحظات', purpose: 'ملخصات ونصائح سريعة', type: 'text' },
  { emoji: '✨', base: 'واحة-الإنجاز', purpose: 'عرض التقدم والأعمال المكتملة', type: 'text' },
  { emoji: '🔥', base: 'ترند-الأسبوع', purpose: 'أبرز المواضيع المتداولة حالياً', type: 'text' },
  { emoji: '🧭', base: 'بوصلة-التطوير', purpose: 'نصائح النمو الشخصي والمهني', type: 'text' },
  { emoji: '🧪', base: 'تجارب-المجتمع', purpose: 'استعراض أفكار وتطبيقات الأعضاء', type: 'text' },
  { emoji: '🎙️', base: 'ندوة-الخبراء', purpose: 'حوار صوتي حول موضوع محدد', type: 'voice' },
];

export async function generateRichFullServerPlan(
  themeDescription: string,
  targetChannelCount = 28,
  targetRoleCount = 25,
  options?: { includeStaffApply?: boolean }
): Promise<FullServerPlan> {
  const includeStaffApply = Boolean(options?.includeStaffApply);
  const desiredTotalChannels = Math.min(Math.max(10, Math.floor(targetChannelCount)), 495);
  // Discord hard max = 250 roles total (leave ~5 buffer for @everyone / bot roles)
  const desiredRoles = Math.min(Math.max(10, Math.floor(targetRoleCount)), 240);

  const usedChannelNames = new Set<string>();
  const categories: ArchitectCategorySpec[] = [];
  let totalCount = 0;

  // 1) Reserve essential foundational skeleton FIRST so rules, announcements, welcome, general chat,
  //    media, voice, tickets, suggestions, giveaways, and mod/logs always exist in their proper places!
  const essentialClusters: CuratedCluster[] = [
    {
      category: '📌・الاستقبال والمعلومات',
      readOnly: true,
      channels: [
        { name: '📜・القوانين-العامة', type: 'text', topic: 'دستور السيرفر والقواعد الأساسية للجميع' },
        { name: '📢・الإعلانات-الرسمية', type: 'text', topic: 'أهم أخبار السيرفر والتحديثات الرسمية' },
        { name: '👋・الترحيب-بالأعضاء', type: 'text', topic: 'استقبال الأعضاء الجدد والتعريف بالمجتمع' },
        { name: '🎭・اختيار-الرتب', type: 'text', topic: 'اختر رتب الاهتمامات والألعاب والمنطقة' },
      ],
    },
    {
      category: '💬・المجتمع والدردشة',
      channels: [
        { name: '💭・الدردشة-العامة', type: 'text', topic: 'المجلس الرئيسي للسوالف اليومية' },
        { name: '🖼️・الصور-والميديا', type: 'text', topic: 'مشاركة الصور والفيديوهات والميمز' },
        { name: '🤖・أوامر-البوتات', type: 'text', topic: 'استخدم أوامر البوتات والذكاء الاصطناعي هنا' },
        { name: '🎁・القيفواي-والهدايا', type: 'text', topic: 'سحوبات وجوائز السيرفر المستمرة' },
      ],
    },
    {
      category: '🎧・الرومات الصوتية والمجالس',
      channels: [
        { name: '🎙️・الديوانية-الرئيسية', type: 'voice', topic: 'الروم الصوتي المفتوح للجميع' },
        { name: '🎮・غرفة-اللعب-الصوتية', type: 'voice', topic: 'تجمع الأعضاء للعب والتواصل الصوتي' },
      ],
    },
    {
      category: '🆘・الدعم والتذاكر والاقتراحات',
      channels: [
        { name: '🎫・فتح-تذكرة-دعم', type: 'text', topic: 'تواصل مع الإدارة لأي مساعدة أو شكوى' },
        { name: '💡・صندوق-الاقتراحات', type: 'text', topic: 'أفكارك لتطوير السيرفر للأفضل' },
        ...(includeStaffApply
          ? [{ name: '📝・التقديم-على-الإدارة', type: 'text' as const, topic: 'انضم لفريق الإشراف والمساعدة' }]
          : []),
      ],
    },
    {
      category: '🛡️・الإدارة والإشراف (خاص)',
      staffOnly: true,
      channels: [
        { name: '🛡️・شات-المشرفين', type: 'text', topic: 'التنسيق اليومي بين طاقم الإشراف', staffOnly: true },
        { name: '📋・سجل-الرسائل-واللوق', type: 'text', topic: 'مراقبة السجلات والرسائل المحذوفة والعقوبات', staffOnly: true },
      ],
    },
  ];

  for (const cluster of essentialClusters) {
    if (totalCount + 1 >= desiredTotalChannels) break;
    const fresh: ArchitectChannelSpec[] = [];
    for (const ch of cluster.channels) {
      if (!includeStaffApply && isStaffApplyRoom(ch.name)) continue;
      const k = ch.name.toLowerCase();
      if (usedChannelNames.has(k)) continue;
      if (totalCount + 1 + fresh.length >= desiredTotalChannels) break;
      usedChannelNames.add(k);
      fresh.push({
        name: ch.name,
        type: ch.type,
        topic: ch.topic,
        staffOnly: cluster.staffOnly || ch.staffOnly,
        readOnly: cluster.readOnly,
      });
    }
    if (fresh.length > 0) {
      categories.push({
        name: cluster.category,
        staffOnly: cluster.staffOnly,
        channels: fresh,
      });
      totalCount += 1 + fresh.length;
    }
  }

  // 2) Add AI custom themed categories tailored specifically to the user's description
  const remainingForAi = Math.max(0, desiredTotalChannels - totalCount);
  const aiInitial = await fetchAiThemedCategories(
    themeDescription,
    Math.min(remainingForAi, 90),
    usedChannelNames,
    includeStaffApply
  );
  for (const cat of aiInitial) {
    if (totalCount + 1 >= desiredTotalChannels) break;
    const roomBudget = desiredTotalChannels - totalCount - 1;
    const sliced = cat.channels.slice(0, roomBudget);
    if (sliced.length > 0) {
      categories.push({ ...cat, channels: sliced });
      totalCount += 1 + sliced.length;
    }
  }

  // 3) Fill remaining budget from curated thematic clusters & expansions (deduplicated, respects includeStaffApply)
  for (const cluster of [...CURATED_CLUSTERS, ...EXTRA_THEMATIC_EXPANSIONS]) {
    if (totalCount + 1 >= desiredTotalChannels) break;
    const fresh: ArchitectChannelSpec[] = [];
    for (const ch of cluster.channels) {
      if (!includeStaffApply && isStaffApplyRoom(ch.name)) continue;
      const k = ch.name.toLowerCase();
      if (usedChannelNames.has(k)) continue;
      if (totalCount + 1 + fresh.length >= desiredTotalChannels) break;
      usedChannelNames.add(k);
      fresh.push({
        name: ch.name,
        type: ch.type,
        topic: ch.topic,
        staffOnly: cluster.staffOnly || (ch as { staffOnly?: boolean }).staffOnly,
        readOnly: cluster.readOnly,
      });
    }
    if (fresh.length > 0) {
      const existingCat = categories.find((c) => c.name === cluster.category);
      if (existingCat) {
        existingCat.channels.push(...fresh);
        totalCount += fresh.length;
      } else {
        categories.push({
          name: cluster.category,
          staffOnly: cluster.staffOnly,
          channels: fresh,
        });
        totalCount += 1 + fresh.length;
      }
    }
  }

  // 3) If still aiming for up to 500 channels, synthesize unique real descriptive names (NO bare numbers!)
  let adjIdx = 0;
  let extraCats = 0;
  const extraCatTitles = [
    '🌐・مساحات-المجتمع-الواسعة',
    '🚀・مبادرات-ومشاريع-الأعضاء',
    '🧭・زوايا-الحوار-المتنوعة',
    '🎭・ملتقى-الهوايات-والإبداع',
    '🏆・ساحات-التنافس-والمرح',
    '📚・أكاديمية-المعرفة-والنقاش',
    '🌟・مجالس-النخبة-والإلهام',
    '🎙️・قاعات-الاجتماعات-المفتوحة',
  ];
  while (totalCount + 1 < desiredTotalChannels && adjIdx < DOMAIN_ADJECTIVES.length) {
    const adj = DOMAIN_ADJECTIVES[adjIdx++];
    const catName = extraCatTitles[extraCats++ % extraCatTitles.length] + `-${adj}`;
    const fresh: ArchitectChannelSpec[] = [];
    for (const tpl of DOMAIN_TOPICS) {
      if (totalCount + 1 + fresh.length >= desiredTotalChannels) break;
      const realName = `${tpl.emoji}・${tpl.base}-${adj}`;
      const k = realName.toLowerCase();
      if (usedChannelNames.has(k)) continue;
      usedChannelNames.add(k);
      fresh.push({
        name: realName.slice(0, 80),
        type: tpl.type,
        topic: `${tpl.purpose} (${adj})`,
      });
    }
    if (fresh.length > 0) {
      categories.push({ name: catName.slice(0, 80), channels: fresh });
      totalCount += 1 + fresh.length;
    }
  }

  // Build unique roles list with REAL Discord permissions
  const roles: ArchitectRoleSpec[] = [];
  const usedRoleNames = new Set<string>();
  for (const r of CURATED_ROLES) {
    if (roles.length >= desiredRoles) break;
    usedRoleNames.add(r.name.toLowerCase());
    roles.push(r);
  }
  for (const grp of EXTRA_ROLE_GROUPS) {
    for (const baseName of grp.names) {
      if (roles.length >= desiredRoles) break;
      const fullName = `${grp.prefix} ${baseName}`;
      if (usedRoleNames.has(fullName.toLowerCase())) continue;
      usedRoleNames.add(fullName.toLowerCase());
      roles.push({
        name: fullName.slice(0, 80),
        colorHex: grp.colorHex,
        hoist: false,
        mentionable: grp.prefix === '🔔',
        permissions:
          grp.prefix === '🏅'
            ? ['UseExternalEmojis', 'AddReactions', 'ChangeNickname']
            : grp.prefix === '🎨' || grp.prefix === '💻'
              ? ['AttachFiles', 'EmbedLinks', 'SendMessagesInThreads']
              : [],
      });
    }
  }

  const randomizedTheme = themeDescription.trim() || 'مجتمع عربي متكامل';
  const seedHash = Array.from(randomizedTheme).reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const selectedAdj = DOMAIN_ADJECTIVES[seedHash % DOMAIN_ADJECTIVES.length] || 'الرئيسي';
  const finalTitle = `${randomizedTheme.slice(0, 50)} ✦ ${selectedAdj}`;

  return {
    serverTitle: finalTitle,
    welcomeMessage:
      `أهلاً بك في **${finalTitle}**! تم تصميم هذا السيرفر خصيصاً بنمط فريد ومتكامل، مع أقسام ورومات ورتب حقيقية ومخصصة بالكامل لخدمتكم.`,
    roles,
    categories,
  };
}
