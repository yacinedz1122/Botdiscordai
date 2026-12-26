import {
  ChannelType,
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type OverwriteResolvable,
  type Role,
} from 'discord.js';
import { runUnifiedAi } from './aiCascade.ts';
import {
  PERMISSION_MAP,
  listPermissionNamesFromBitfield,
  resolvePermissionBits,
} from './discordServerArchitect.ts';

// ==========================================
// 1. RICH ARABIC & ENGLISH COLOR ENGINE
// ==========================================

const NAMED_COLORS: Array<[RegExp, number]> = [
  // Reset / default
  [/^(?:default|none|clear|reset|transparent|افتراضي|بدون\s*لون|بدون|مسح\s*اللون|شيل\s*اللون|عادي|شفاف)$/i, 0],

  // Reds & Crimsons
  [/^(?:dark\s*red|crimson|maroon|burgundy|أحمر\s*داكن|احمر\s*داكن|أحمر\s*غامق|احمر\s*غامق|عنابي|قرمزي|دموي|نبيتي)$/i, 0x991b1b],
  [/^(?:neon\s*red|bright\s*red|scarlet|أحمر\s*نيون|احمر\s*نيون|أحمر\s*فاتح|احمر\s*فاتح|أحمر\s*فلاش|احمر\s*فلاش|قرمزي\s*فاتح)$/i, 0xff1e42],
  [/^(?:red|أحمر|احمر|حمراء)$/i, 0xef4444],
  [/^(?:coral|مرجاني|سلموني|خوخي\s*غامق)$/i, 0xf97066],

  // Oranges & Golds & Yellows
  [/^(?:dark\s*orange|burnt\s*orange|برتقالي\s*غامق|برتقالي\s*داكن|نحاسي)$/i, 0xc2410c],
  [/^(?:orange|neon\s*orange|برتقالي|اورنج|أورنج|برتقالي\s*نيون)$/i, 0xf97316],
  [/^(?:peach|خوخي|مشمشي)$/i, 0xfdba74],
  [/^(?:amber|كهرماني|عسلي)$/i, 0xf59e0b],
  [/^(?:dark\s*gold|bronze|برونزي|ذهبي\s*غامق|ذهبي\s*داكن)$/i, 0xb45309],
  [/^(?:gold|ذهبي|ذهب|جولد)$/i, 0xeab308],
  [/^(?:bright\s*yellow|neon\s*yellow|lemon|أصفر\s*نيون|اصفر\s*نيون|أصفر\s*فاتح|اصفر\s*فاتح|ليموني)$/i, 0xfef08a],
  [/^(?:yellow|أصفر|اصفر|صفراء)$/i, 0xfacc15],
  [/^(?:cream|beige|كريمي|بيج|عاجي)$/i, 0xf5f5dc],

  // Greens & Teals
  [/^(?:neon\s*green|lime|bright\s*green|أخضر\s*نيون|اخضر\s*نيون|أخضر\s*فسفوري|اخضر\s*فسفوري|ليمي|فستقي)$/i, 0x22ff88],
  [/^(?:dark\s*green|forest|أخضر\s*داكن|اخضر\s*داكن|أخضر\s*غامق|اخضر\s*غامق|زيتي|غابة)$/i, 0x166534],
  [/^(?:emerald|زمردي)$/i, 0x10b981],
  [/^(?:mint|نعناعي|أخضر\s*فاتح|اخضر\s*فاتح)$/i, 0x6ee7b7],
  [/^(?:green|أخضر|اخضر|خضراء)$/i, 0x22c55e],
  [/^(?:olive|زيتوني)$/i, 0x65a30d],
  [/^(?:tiffany|تيفاني)$/i, 0x0abab5],
  [/^(?:teal|dark\s*cyan|تركواز\s*غامق|بترولي)$/i, 0x0d9488],
  [/^(?:turquoise|تركواز|فيروزي)$/i, 0x2dd4bf],

  // Blues & Cyans
  [/^(?:cyan|aqua|neon\s*blue|neon\s*cyan|سماوي\s*نيون|سماوي|أكوا|اكوا|سيان|أزرق\s*نيون|ازرق\s*نيون)$/i, 0x06b6d4],
  [/^(?:sky\s*blue|light\s*blue|baby\s*blue|أزرق\s*سماوي|ازرق\s*سماوي|أزرق\s*فاتح|ازرق\s*فاتح|لبني)$/i, 0x38bdf8],
  [/^(?:royal\s*blue|أزرق\s*ملكي|ازرق\s*ملكي)$/i, 0x2563eb],
  [/^(?:navy|dark\s*blue|midnight\s*blue|كحلي|أزرق\s*داكن|ازرق\s*داكن|أزرق\s*غامق|ازرق\s*غامق|ليلي)$/i, 0x1e3a8a],
  [/^(?:blue|أزرق|ازرق|زرقاء)$/i, 0x3b82f6],
  [/^(?:indigo|نيلي|إنديغو|انديغو)$/i, 0x6366f1],

  // Purples & Pinks
  [/^(?:lavender|lilac|لافندر|ليلكي|موف\s*فاتح|بنفسجي\s*فاتح)$/i, 0xc084fc],
  [/^(?:dark\s*purple|deep\s*purple|plum|بنفسجي\s*غامق|بنفسجي\s*داكن|موف\s*غامق|باذنجاني)$/i, 0x581c87],
  [/^(?:violet|neon\s*purple|بنفسجي\s*نيون|أرجواني|ارجواني|فايولت)$/i, 0x8b5cf6],
  [/^(?:purple|موف|بنفسجي)$/i, 0x9333ea],
  [/^(?:magenta|fuchsia|فوشي|فوشيا|ماجنتا)$/i, 0xd946ef],
  [/^(?:hot\s*pink|neon\s*pink|وردي\s*نيون|زهري\s*نيون|وردي\s*غامق|بمبي\s*نيون)$/i, 0xff2e93],
  [/^(?:rose|روز|وردي\s*ناعم)$/i, 0xf43f5e],
  [/^(?:pink|light\s*pink|baby\s*pink|وردي|زهري|بينك|بمبي|وردي\s*فاتح)$/i, 0xec4899],

  // Neutrals & Browns
  [/^(?:pure\s*white|white|أبيض|ابيض|بيضاء|لؤلؤي|ثلجي)$/i, 0xf8fafc],
  [/^(?:silver|light\s*gray|light\s*grey|فضي|رمادي\s*فاتح|رصاصي\s*فاتح)$/i, 0xcbd5e1],
  [/^(?:gray|grey|slate|رمادي|رصاصي|سلفر)$/i, 0x64748b],
  [/^(?:dark\s*gray|dark\s*grey|charcoal|رمادي\s*غامق|رمادي\s*داكن|فحمي)$/i, 0x334155],
  [/^(?:black|obsidian|أسود|اسود|سوداء)$/i, 0x09090b],
  [/^(?:brown|chocolate|بني|شوكولاتة|قهوة|كستنائي)$/i, 0x78350f],
];

export function formatHexColor(num: number): string {
  const clamped = Math.max(0, Math.min(0xffffff, Math.floor(num)));
  if (clamped === 0) return '#000000';
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

/**
 * Parses hex (#rrggbb, rrggbb, 0xrrggbb, #rgb), rgb(r,g,b), or EN/AR color names into Discord integer color.
 * Note: Discord treats 0x000000 as "default/no color"; for literal pure black we use 0x010101 unless user explicitly asked to clear/default.
 */
export function parseRoleColor(input: unknown): number | null {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return Math.max(0, Math.min(0xffffff, Math.floor(input)));
  }
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  // Hex formats: #rrggbb, rrggbb, 0xrrggbb
  const hex6 = raw.match(/^(?:#|0x)?([0-9a-fA-F]{6})$/);
  if (hex6) {
    const val = Number.parseInt(hex6[1], 16);
    return val === 0 ? 0x010101 : val;
  }

  // Short hex: #rgb
  const hex3 = raw.match(/^#([0-9a-fA-F]{3})$/);
  if (hex3) {
    const expanded = hex3[1]
      .split('')
      .map((c) => c + c)
      .join('');
    const val = Number.parseInt(expanded, 16);
    return val === 0 ? 0x010101 : val;
  }

  // rgb(r, g, b)
  const rgbMatch = raw.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgbMatch) {
    const r = Math.min(255, Number(rgbMatch[1]));
    const g = Math.min(255, Number(rgbMatch[2]));
    const b = Math.min(255, Number(rgbMatch[3]));
    const val = (r << 16) | (g << 8) | b;
    return val === 0 ? 0x010101 : val;
  }

  // Exact match against EN/AR dictionary
  const normalized = raw.replace(/^(?:لون|اللون|خليه|خلّيه|اجعله)\s+/i, '').trim();
  for (const [re, hex] of NAMED_COLORS) {
    if (re.test(normalized)) {
      return hex;
    }
  }

  // Loose contains check for phrases like "أحمر نيون جميل" or "dark purple vibe"
  const looseOrdered: Array<[RegExp, number]> = [
    [/أحمر\s*نيون|احمر\s*نيون|neon\s*red/i, 0xff1e42],
    [/أحمر\s*داكن|احمر\s*داكن|أحمر\s*غامق|احمر\s*غامق|dark\s*red|crimson|عنابي|قرمزي/i, 0x991b1b],
    [/أخضر\s*نيون|اخضر\s*نيون|فسفوري|neon\s*green|lime/i, 0x22ff88],
    [/أزرق\s*نيون|ازرق\s*نيون|سماوي\s*نيون|neon\s*blue|cyan|aqua/i, 0x06b6d4],
    [/أزرق\s*ملكي|ازرق\s*ملكي|royal\s*blue/i, 0x2563eb],
    [/أزرق\s*داكن|ازرق\s*داكن|كحلي|navy|dark\s*blue/i, 0x1e3a8a],
    [/بنفسجي\s*نيون|أرجواني|ارجواني|neon\s*purple|violet/i, 0x8b5cf6],
    [/بنفسجي\s*غامق|موف\s*غامق|dark\s*purple/i, 0x581c87],
    [/وردي\s*نيون|زهري\s*نيون|hot\s*pink|neon\s*pink/i, 0xff2e93],
    [/ذهبي|ذهب|gold/i, 0xeab308],
    [/برتقالي|orange/i, 0xf97316],
    [/أصفر|اصفر|yellow/i, 0xfacc15],
    [/زمردي|emerald/i, 0x10b981],
    [/تركواز|فيروزي|turquoise|teal/i, 0x2dd4bf],
    [/سماوي|لبني|sky\s*blue|light\s*blue/i, 0x38bdf8],
    [/أخضر|اخضر|green/i, 0x22c55e],
    [/أزرق|ازرق|blue/i, 0x3b82f6],
    [/بنفسجي|موف|purple/i, 0x9333ea],
    [/فوشي|فوشيا|magenta|fuchsia/i, 0xd946ef],
    [/وردي|زهري|pink/i, 0xec4899],
    [/أحمر|احمر|red/i, 0xef4444],
    [/فضي|silver/i, 0xcbd5e1],
    [/برونزي|bronze/i, 0xb45309],
    [/رمادي|رصاصي|gray|grey/i, 0x64748b],
    [/أبيض|ابيض|white/i, 0xf8fafc],
    [/أسود|اسود|black/i, 0x010101],
    [/بني|brown/i, 0x78350f],
  ];
  for (const [re, hex] of looseOrdered) {
    if (re.test(normalized)) return hex;
  }

  return null;
}

const PALETTE_PRESETS: Record<string, number[]> = {
  rainbow: [0xff1e42, 0xf97316, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0x8b5cf6, 0xec4899],
  neon: [0xff1e42, 0xff2e93, 0x00f5d4, 0x00bbf9, 0xfee440, 0x9b5de5, 0x22ff88],
  pastel: [0xffb3ba, 0xffdfba, 0xffffba, 0xbaffc9, 0xbae1ff, 0xe0b3ff, 0xffc6ff],
  royal: [0xeab308, 0xd97706, 0x991b1b, 0x581c87, 0x1e3a8a, 0x0f766e, 0x334155],
  warm: [0x991b1b, 0xef4444, 0xf97316, 0xf59e0b, 0xeab308, 0xfacc15, 0xfdba74],
  cool: [0x1e3a8a, 0x2563eb, 0x3b82f6, 0x38bdf8, 0x06b6d4, 0x14b8a6, 0x10b981],
  fire: [0x7f1d1d, 0xb91c1c, 0xef4444, 0xf97316, 0xf59e0b, 0xfde047],
  ocean: [0x0c4a6e, 0x0369a1, 0x0284c7, 0x06b6d4, 0x22d3ee, 0x67e8f9],
  sunset: [0x4c1d95, 0x7e22ce, 0xc026d3, 0xec4899, 0xf43f5e, 0xf97316, 0xfacc15],
  dark: [0x0f172a, 0x1e293b, 0x334155, 0x475569, 0x1e1b4b, 0x3b0764, 0x450a0a],
  monochrome: [0xf8fafc, 0xe2e8f0, 0xcbd5e1, 0x94a3b8, 0x64748b, 0x475569, 0x334155, 0x1e293b],
  emerald: [0x064e3b, 0x047857, 0x059669, 0x10b981, 0x34d399, 0x6ee7b7],
};

function normalizePaletteName(theme: string): string {
  const t = theme.trim().toLowerCase();
  if (/قوس\s*قزح|رينبو|rainbow/i.test(t)) return 'rainbow';
  if (/نيون|فلاش|ساط|neon|cyber/i.test(t)) return 'neon';
  if (/باستيل|ناعم|هادئ|pastel|soft/i.test(t)) return 'pastel';
  if (/ملكي|فخم|ذهبي|royal|luxury/i.test(t)) return 'royal';
  if (/دافئ|حار|warm/i.test(t)) return 'warm';
  if (/بارد|ثلجي|cool|ice/i.test(t)) return 'cool';
  if (/نار|جحيم|fire|lava/i.test(t)) return 'fire';
  if (/محيط|بحر|ماء|ocean|sea/i.test(t)) return 'ocean';
  if (/غروب|سنسيت|sunset/i.test(t)) return 'sunset';
  if (/داكن|غامق|مظلم|dark|goth/i.test(t)) return 'dark';
  if (/رمادي|أبيض\s*وأسود|اسود\s*وابيض|مونو|mono|gray/i.test(t)) return 'monochrome';
  if (/زمرد|طبيعة|غابة|emerald|forest|nature/i.test(t)) return 'emerald';
  return 'rainbow';
}

function interpolateHex(startHex: number, endHex: number, ratio: number): number {
  const t = Math.max(0, Math.min(1, ratio));
  const r1 = (startHex >> 16) & 0xff;
  const g1 = (startHex >> 8) & 0xff;
  const b1 = startHex & 0xff;
  const r2 = (endHex >> 16) & 0xff;
  const g2 = (endHex >> 8) & 0xff;
  const b2 = endHex & 0xff;
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  const val = (r << 16) | (g << 8) | b;
  return val === 0 ? 0x010101 : val;
}

export function buildRoleColorPalette(opts: {
  count: number;
  theme?: string;
  startColor?: string;
  endColor?: string;
}): number[] {
  const count = Math.max(1, Math.min(250, Math.floor(opts.count)));
  const start = opts.startColor ? parseRoleColor(opts.startColor) : null;
  const end = opts.endColor ? parseRoleColor(opts.endColor) : null;

  if (start !== null && end !== null) {
    if (count === 1) return [start];
    return Array.from({ length: count }, (_, idx) => interpolateHex(start, end, idx / (count - 1)));
  }

  const presetKey = normalizePaletteName(opts.theme || 'rainbow');
  const stops = PALETTE_PRESETS[presetKey] || PALETTE_PRESETS.rainbow;
  if (count <= stops.length) {
    if (count === 1) return [stops[0]];
    return Array.from({ length: count }, (_, idx) => {
      const pos = (idx / (count - 1)) * (stops.length - 1);
      const low = Math.floor(pos);
      const high = Math.min(stops.length - 1, Math.ceil(pos));
      return interpolateHex(stops[low], stops[high], pos - low);
    });
  }

  return Array.from({ length: count }, (_, idx) => {
    const pos = (idx / (count - 1)) * (stops.length - 1);
    const low = Math.floor(pos);
    const high = Math.min(stops.length - 1, Math.ceil(pos));
    return interpolateHex(stops[low], stops[high], pos - low);
  });
}

// ==========================================
// 2. HIERARCHY & SAFETY CHECKS
// ==========================================

export function canManageGuildRoles(member: GuildMember, guildOwnerId: string, isMaster: boolean): boolean {
  return (
    isMaster ||
    guildOwnerId === member.id ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageRoles)
  );
}

export function canManageGuildChannels(member: GuildMember, guildOwnerId: string, isMaster: boolean): boolean {
  return (
    isMaster ||
    guildOwnerId === member.id ||
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageChannels)
  );
}

export function isRoleEditableByBot(role: Role, botMember: GuildMember | null, everyoneId: string): { ok: boolean; reason?: string } {
  if (role.id === everyoneId) {
    return { ok: false, reason: 'لا يمكن تغيير لون أو اسم رتبة @everyone في ديسكورد (فقط صلاحياتها).' };
  }
  if (role.managed) {
    return { ok: false, reason: `الرتبة «${role.name}» تابعة لبوت/تكامل تلقائي ولا يمكن تعديلها.` };
  }
  if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return { ok: false, reason: 'البوت لا يملك صلاحية Manage Roles.' };
  }
  if (role.position >= botMember.roles.highest.position) {
    return { ok: false, reason: `رتبة البوت أقل من أو تساوي رتبة «${role.name}» — ارفع رتبة البوت فوقها في إعدادات السيرفر.` };
  }
  return { ok: true };
}

export function isRoleEditableByActor(
  role: Role,
  actor: GuildMember,
  guildOwnerId: string,
  isMaster: boolean,
  everyoneId: string
): { ok: boolean; reason?: string } {
  if (isMaster || guildOwnerId === actor.id) return { ok: true };
  if (role.id === everyoneId) return { ok: true };
  if (role.position >= actor.roles.highest.position) {
    return { ok: false, reason: `لا يمكنك تعديل رتبة «${role.name}» لأنها أعلى من أو تساوي رتبتك.` };
  }
  return { ok: true };
}

// ==========================================
// 3. SMART ROLE DESIGNER FROM DESCRIPTION
// ==========================================

export type RoleTier =
  | 'owner'
  | 'admin'
  | 'moderator'
  | 'staff'
  | 'vip'
  | 'member'
  | 'muted'
  | 'decorative';

export interface DesignedRoleSpec {
  name: string;
  colorHex: string;
  colorInt: number;
  hoist: boolean;
  mentionable: boolean;
  tier: RoleTier;
  permissions: string[];
  purpose: string;
}

const TIER_DEFAULT_PERMS: Record<RoleTier, string[]> = {
  owner: ['Administrator'],
  admin: [
    'Administrator',
    'ManageGuild',
    'ManageRoles',
    'ManageChannels',
    'KickMembers',
    'BanMembers',
    'ModerateMembers',
    'ManageMessages',
    'ManageThreads',
    'ViewAuditLog',
    'MuteMembers',
    'DeafenMembers',
    'MoveMembers',
    'MentionEveryone',
  ],
  moderator: [
    'ViewChannel',
    'SendMessages',
    'ReadMessageHistory',
    'ManageMessages',
    'ManageThreads',
    'KickMembers',
    'ModerateMembers',
    'MuteMembers',
    'DeafenMembers',
    'MoveMembers',
    'ViewAuditLog',
    'Connect',
    'Speak',
    'AttachFiles',
    'EmbedLinks',
    'AddReactions',
  ],
  staff: [
    'ViewChannel',
    'SendMessages',
    'ReadMessageHistory',
    'ManageMessages',
    'ModerateMembers',
    'MuteMembers',
    'MoveMembers',
    'Connect',
    'Speak',
    'AttachFiles',
    'EmbedLinks',
    'AddReactions',
    'UseApplicationCommands',
  ],
  vip: [
    'ViewChannel',
    'SendMessages',
    'ReadMessageHistory',
    'EmbedLinks',
    'AttachFiles',
    'AddReactions',
    'UseExternalEmojis',
    'UseExternalStickers',
    'ChangeNickname',
    'SendVoiceMessages',
    'Connect',
    'Speak',
    'Stream',
    'UseSoundboard',
    'UseExternalSounds',
    'SendPolls',
  ],
  member: [
    'ViewChannel',
    'SendMessages',
    'SendMessagesInThreads',
    'CreatePublicThreads',
    'ReadMessageHistory',
    'AddReactions',
    'AttachFiles',
    'EmbedLinks',
    'UseApplicationCommands',
    'Connect',
    'Speak',
    'UseVAD',
  ],
  muted: [],
  decorative: [],
};

const TIER_PRIORITY: Record<RoleTier, number> = {
  owner: 0,
  admin: 1,
  moderator: 2,
  staff: 3,
  vip: 4,
  member: 5,
  decorative: 6,
  muted: 7,
};

function inferRoleTier(name: string, purpose: string, rawTier?: string): RoleTier {
  const validTiers: RoleTier[] = ['owner', 'admin', 'moderator', 'staff', 'vip', 'member', 'muted', 'decorative'];
  if (rawTier && validTiers.includes(rawTier as RoleTier)) {
    return rawTier as RoleTier;
  }
  const blob = `${name} ${purpose}`.toLowerCase();
  if (/muted|ميوت|مكتوم|مسجون|ممنوع|prison|jail|timeout/i.test(blob)) return 'muted';
  if (/founder|owner|أونر|اونر|مؤسس|مالك|رئيس/i.test(blob)) return 'owner';
  if (/admin|أدمن|ادمن|مدير|مشرف\s*عام|كبير\s*الإدارة/i.test(blob)) return 'admin';
  if (/mod|مود|مراقب|منسق/i.test(blob)) return 'moderator';
  if (/staff|إدارة|ادارة|دعم|support|helper|مساعد|ستاف/i.test(blob)) return 'staff';
  if (/vip|بوست|boost|مميز|داعم|نخبة|legend|اسطورة|أسطورة|sponsor|شريك/i.test(blob)) return 'vip';
  if (/لون|color|أحمر|أزرق|أخضر|بنفسجي|ذهبي|وردي|أصفر|أبيض|أسود|زينة|شكل/i.test(blob)) return 'decorative';
  return 'member';
}

export async function designRolesFromDescription(
  description: string,
  existingRoleNames: string[],
  allowAdminGrant: boolean
): Promise<{ roles: DesignedRoleSpec[]; usedFallback: boolean }> {
  const cleanDesc = description.trim();
  const validPermNames = Object.keys(PERMISSION_MAP);

  const prompt = [
    `You are an expert Discord Server Architect. Design Discord roles STRICTLY matching this user description:`,
    `"${cleanDesc}"`,
    ``,
    `Existing role names (avoid duplicating exact names): ${existingRoleNames.slice(0, 60).join(', ') || 'none'}`,
    ``,
    `Rules:`,
    `- Return roles ordered from HIGHEST rank to LOWEST rank.`,
    `- Keep names natural, stylish, in the same language as the description (Arabic if described in Arabic), max 40 chars.`,
    `- Do NOT invent unrelated roles that the user didn't ask for.`,
    `- Pick fitting, harmonious hex colors (#RRGGBB). If the user asks for specific colors/gradients/themes, follow them EXACTLY.`,
    `- For tier:`,
    `  * "owner" / "admin" for top leadership`,
    `  * "moderator" / "staff" for moderation/support`,
    `  * "vip" for VIP / boosters / supporters / special perks`,
    `  * "member" for normal members`,
    `  * "muted" for mute/jail/restricted roles (MUST have permissions: [])`,
    `  * "decorative" for color-only/tag/level/hobby roles (MUST have permissions: [])`,
    `- Only use exact Discord permission names from this list: ${validPermNames.join(', ')}`,
    allowAdminGrant
      ? `- You may grant Administrator ONLY to owner/admin roles explicitly described as full-admin.`
      : `- Do NOT grant Administrator (the caller does not have Administrator permission). Give granular moderation permissions instead.`,
    `- Set hoist=true for main hierarchy ranks (admin/mod/staff/vip/member), hoist=false for muted or small cosmetic tags unless asked.`,
  ].join('\n');

  try {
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
            roles: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  colorHex: { type: 'string' },
                  hoist: { type: 'boolean' },
                  mentionable: { type: 'boolean' },
                  tier: {
                    type: 'string',
                    enum: ['owner', 'admin', 'moderator', 'staff', 'vip', 'member', 'muted', 'decorative'],
                  },
                  permissions: { type: 'array', items: { type: 'string' } },
                  purpose: { type: 'string' },
                },
                required: ['name', 'colorHex', 'hoist', 'mentionable', 'tier', 'permissions', 'purpose'],
              },
            },
          },
          required: ['roles'],
        },
      },
    });

    const parsed = JSON.parse(res.output_text || '{}') as {
      roles?: Array<{
        name?: string;
        colorHex?: string;
        hoist?: boolean;
        mentionable?: boolean;
        tier?: string;
        permissions?: string[];
        purpose?: string;
      }>;
    };

    const existingLower = new Set(existingRoleNames.map((n) => n.trim().toLowerCase()));
    const seen = new Set<string>();
    const out: DesignedRoleSpec[] = [];

    for (const r of parsed.roles || []) {
      const name = String(r.name || '').trim().slice(0, 90);
      if (!name) continue;
      const key = name.toLowerCase();
      if (existingLower.has(key) || seen.has(key)) continue;
      seen.add(key);

      const tier = inferRoleTier(name, String(r.purpose || ''), r.tier);
      const parsedColor = parseRoleColor(r.colorHex) ?? 0x9333ea;
      const rawPerms =
        tier === 'muted' || tier === 'decorative'
          ? []
          : Array.isArray(r.permissions) && r.permissions.length > 0
            ? r.permissions.map((p) => String(p))
            : TIER_DEFAULT_PERMS[tier];

      const filteredBits = resolvePermissionBits(rawPerms).filter((b) =>
        allowAdminGrant ? true : b !== PermissionFlagsBits.Administrator
      );
      const finalBitfield = filteredBits.reduce((acc, b) => acc | b, 0n);

      out.push({
        name,
        colorHex: formatHexColor(parsedColor),
        colorInt: parsedColor,
        hoist: tier === 'muted' ? false : Boolean(r.hoist),
        mentionable: tier === 'muted' ? false : Boolean(r.mentionable),
        tier,
        permissions: listPermissionNamesFromBitfield(finalBitfield),
        purpose: String(r.purpose || '').trim().slice(0, 140),
      });
    }

    if (out.length > 0) {
      out.sort((a, b) => TIER_PRIORITY[a.tier] - TIER_PRIORITY[b.tier]);
      return { roles: out.slice(0, 60), usedFallback: false };
    }
  } catch (err) {
    console.warn('[DiscordDesigner] AI role design failed, using deterministic fallback:', err);
  }

  // Deterministic fallback when AI is temporarily unavailable
  const fallbackRoles: DesignedRoleSpec[] = [];
  const lower = cleanDesc.toLowerCase();
  const candidates: Array<{ match: RegExp; name: string; tier: RoleTier; color: number; hoist: boolean; purpose: string }> = [
    { match: /أونر|اونر|owner|founder|مؤسس|مالك/i, name: '👑 Owner', tier: 'owner', color: 0xeab308, hoist: true, purpose: 'صلاحيات المالك الكاملة' },
    { match: /أدمن|ادمن|إدارة|ادارة|admin|مدير/i, name: '🛡️ Admin', tier: 'admin', color: 0xef4444, hoist: true, purpose: 'إدارة السيرفر والأعضاء' },
    { match: /مود|مراقب|mod/i, name: '⚔️ Moderator', tier: 'moderator', color: 0xf97316, hoist: true, purpose: 'تنظيم الشات والصوتي' },
    { match: /دعم|ستاف|staff|support|helper/i, name: '🎧 Support', tier: 'staff', color: 0x3b82f6, hoist: true, purpose: 'مساعدة الأعضاء والتذاكر' },
    { match: /vip|مميز|داعم|بوست/i, name: '💎 VIP', tier: 'vip', color: 0xa855f7, hoist: true, purpose: 'مزايا خاصة وصور وستريم' },
    { match: /عضو|أعضاء|اعضاء|member/i, name: '👤 Member', tier: 'member', color: 0x10b981, hoist: true, purpose: 'صلاحيات العضو الأساسية' },
    { match: /ميوت|مكتوم|مسجون|muted|jail/i, name: '🔇 Muted', tier: 'muted', color: 0x475569, hoist: false, purpose: 'منع الكتابة والتحدث' },
  ];
  const existingLower = new Set(existingRoleNames.map((n) => n.trim().toLowerCase()));
  for (const c of candidates) {
    if (c.match.test(lower) && !existingLower.has(c.name.toLowerCase())) {
      const perms = resolvePermissionBits(TIER_DEFAULT_PERMS[c.tier]).filter((b) =>
        allowAdminGrant ? true : b !== PermissionFlagsBits.Administrator
      );
      const bits = perms.reduce((acc, b) => acc | b, 0n);
      fallbackRoles.push({
        name: c.name,
        colorHex: formatHexColor(c.color),
        colorInt: c.color,
        hoist: c.hoist,
        mentionable: c.tier !== 'muted',
        tier: c.tier,
        permissions: listPermissionNamesFromBitfield(bits),
        purpose: c.purpose,
      });
    }
  }
  return { roles: fallbackRoles, usedFallback: true };
}

// ==========================================
// 4. SMART ROOM DESIGNER WITH AUTO PERMISSIONS
// ==========================================

export type RoomPermissionProfile =
  | 'public_chat'
  | 'read_only'
  | 'staff_only'
  | 'admin_only'
  | 'vip_only'
  | 'media_only'
  | 'voice_public'
  | 'voice_staff'
  | 'voice_vip'
  | 'private_roles';

export interface DesignedRoomChannelSpec {
  name: string;
  type: 'text' | 'voice' | 'announcement' | 'forum' | 'stage';
  topic: string;
  permissionProfile: RoomPermissionProfile;
  allowedRoles: string[];
  deniedRoles: string[];
  extraAllowPerms: string[];
  extraDenyPerms: string[];
  slowmodeSeconds: number;
  userLimit: number;
}

export interface DesignedRoomCategorySpec {
  categoryName: string;
  permissionProfile: RoomPermissionProfile;
  allowedRoles: string[];
  channels: DesignedRoomChannelSpec[];
}

export async function designRoomsFromDescription(
  description: string,
  existingRoles: Array<{ id: string; name: string }>,
  existingCategories: string[]
): Promise<{ categories: DesignedRoomCategorySpec[]; usedFallback: boolean }> {
  const cleanDesc = description.trim();
  const roleSummary = existingRoles
    .filter((r) => r.name !== '@everyone')
    .slice(0, 60)
    .map((r) => r.name)
    .join(', ');

  const prompt = [
    `You are an expert Discord Server Architect. Design Discord categories and rooms STRICTLY matching this user description:`,
    `"${cleanDesc}"`,
    ``,
    `Existing server roles (match their names in allowedRoles/deniedRoles when relevant): ${roleSummary || 'none'}`,
    `Existing categories: ${existingCategories.slice(0, 40).join(', ') || 'none'}`,
    ``,
    `Rules:`,
    `- Strictly honor the user's description (language, room types, topics, permissions). Do NOT add unrelated rooms!`,
    `- Give EVERY channel the most accurate permissionProfile:`,
    `  * "read_only" -> rules, announcements, updates, welcome, info, logs-read`,
    `  * "staff_only" -> hidden from @everyone, visible only to staff/mod/admin/support roles`,
    `  * "admin_only" -> hidden from @everyone, visible only to admin/owner roles`,
    `  * "vip_only" -> hidden from @everyone, visible only to VIP/booster/staff/admin roles`,
    `  * "media_only" -> images/videos/clips/memes channels`,
    `  * "voice_public" -> open voice rooms`,
    `  * "voice_staff" -> staff-only voice rooms`,
    `  * "voice_vip" -> VIP-only voice rooms`,
    `  * "private_roles" -> visible ONLY to specific roles listed in allowedRoles`,
    `  * "public_chat" -> normal public chat/commands/bot/suggestions rooms`,
    `- Set realistic slowmodeSeconds (0 normally, 3-15 for busy chat or suggestions/ads if appropriate) and userLimit (0 for unlimited voice, 2-99 if described like "روم صوتي لشخصين" or "سكواد 4").`,
    `- If a room mentions a muted role being blocked, or custom permissions, include them in deniedRoles / extraAllowPerms / extraDenyPerms using Discord permission names.`,
  ].join('\n');

  try {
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
                  categoryName: { type: 'string' },
                  permissionProfile: {
                    type: 'string',
                    enum: [
                      'public_chat',
                      'read_only',
                      'staff_only',
                      'admin_only',
                      'vip_only',
                      'media_only',
                      'voice_public',
                      'voice_staff',
                      'voice_vip',
                      'private_roles',
                    ],
                  },
                  allowedRoles: { type: 'array', items: { type: 'string' } },
                  channels: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        type: { type: 'string', enum: ['text', 'voice', 'announcement', 'forum', 'stage'] },
                        topic: { type: 'string' },
                        permissionProfile: {
                          type: 'string',
                          enum: [
                            'public_chat',
                            'read_only',
                            'staff_only',
                            'admin_only',
                            'vip_only',
                            'media_only',
                            'voice_public',
                            'voice_staff',
                            'voice_vip',
                            'private_roles',
                          ],
                        },
                        allowedRoles: { type: 'array', items: { type: 'string' } },
                        deniedRoles: { type: 'array', items: { type: 'string' } },
                        extraAllowPerms: { type: 'array', items: { type: 'string' } },
                        extraDenyPerms: { type: 'array', items: { type: 'string' } },
                        slowmodeSeconds: { type: 'number' },
                        userLimit: { type: 'number' },
                      },
                      required: ['name', 'type', 'topic', 'permissionProfile'],
                    },
                  },
                },
                required: ['categoryName', 'channels'],
              },
            },
          },
          required: ['categories'],
        },
      },
    });

    const parsed = JSON.parse(res.output_text || '{}') as { categories?: DesignedRoomCategorySpec[] };
    const cleanCats: DesignedRoomCategorySpec[] = [];
    for (const cat of parsed.categories || []) {
      const catName = String(cat.categoryName || '').trim().slice(0, 90);
      const chans: DesignedRoomChannelSpec[] = [];
      for (const ch of cat.channels || []) {
        const chName = String(ch.name || '').trim().slice(0, 90);
        if (!chName) continue;
        const chType = (
          ['text', 'voice', 'announcement', 'forum', 'stage'].includes(ch.type) ? ch.type : 'text'
        ) as DesignedRoomChannelSpec['type'];
        chans.push({
          name: chName,
          type: chType,
          topic: String(ch.topic || '').trim().slice(0, 400),
          permissionProfile: (ch.permissionProfile || cat.permissionProfile || 'public_chat') as RoomPermissionProfile,
          allowedRoles: Array.isArray(ch.allowedRoles) ? ch.allowedRoles.map((r) => String(r).trim()).filter(Boolean) : [],
          deniedRoles: Array.isArray(ch.deniedRoles) ? ch.deniedRoles.map((r) => String(r).trim()).filter(Boolean) : [],
          extraAllowPerms: Array.isArray(ch.extraAllowPerms) ? ch.extraAllowPerms.map((p) => String(p).trim()).filter(Boolean) : [],
          extraDenyPerms: Array.isArray(ch.extraDenyPerms) ? ch.extraDenyPerms.map((p) => String(p).trim()).filter(Boolean) : [],
          slowmodeSeconds:
            typeof ch.slowmodeSeconds === 'number' && Number.isFinite(ch.slowmodeSeconds)
              ? Math.max(0, Math.min(21600, Math.floor(ch.slowmodeSeconds)))
              : 0,
          userLimit:
            typeof ch.userLimit === 'number' && Number.isFinite(ch.userLimit)
              ? Math.max(0, Math.min(99, Math.floor(ch.userLimit)))
              : 0,
        });
      }
      if (chans.length > 0) {
        cleanCats.push({
          categoryName: catName,
          permissionProfile: (cat.permissionProfile || 'public_chat') as RoomPermissionProfile,
          allowedRoles: Array.isArray(cat.allowedRoles) ? cat.allowedRoles.map((r) => String(r).trim()).filter(Boolean) : [],
          channels: chans,
        });
      }
    }

    if (cleanCats.length > 0) {
      return { categories: cleanCats.slice(0, 20), usedFallback: false };
    }
  } catch (err) {
    console.warn('[DiscordDesigner] AI room design failed, using deterministic fallback:', err);
  }

  return { categories: [], usedFallback: true };
}

function findMatchingGuildRoles(guild: Guild, queries: string[]): Role[] {
  const matched = new Map<string, Role>();
  const allRoles = Array.from(guild.roles.cache.values()).filter((r) => r.id !== guild.roles.everyone.id);
  for (const raw of queries) {
    const q = raw.trim().toLowerCase();
    if (!q) continue;
    for (const role of allRoles) {
      const rn = role.name.toLowerCase();
      if (rn === q || rn.includes(q) || q.includes(rn)) {
        matched.set(role.id, role);
      }
    }
  }
  return Array.from(matched.values());
}

export function resolveDiscordChannelType(type: DesignedRoomChannelSpec['type']): ChannelType {
  switch (type) {
    case 'voice':
      return ChannelType.GuildVoice;
    case 'announcement':
      return ChannelType.GuildAnnouncement;
    case 'forum':
      return ChannelType.GuildForum;
    case 'stage':
      return ChannelType.GuildStageVoice;
    default:
      return ChannelType.GuildText;
  }
}

export function buildChannelOverwritesFromSpec(
  guild: Guild,
  spec: {
    permissionProfile: RoomPermissionProfile;
    allowedRoles?: string[];
    deniedRoles?: string[];
    extraAllowPerms?: string[];
    extraDenyPerms?: string[];
  },
  botMember: GuildMember | null,
  freeWillReadOnly: boolean
): { overwrites: OverwriteResolvable[]; appliedSummary: string } {
  const everyoneId = guild.roles.everyone.id;
  const map = new Map<string, { allow: Set<bigint>; deny: Set<bigint> }>();

  const ensure = (id: string) => {
    let entry = map.get(id);
    if (!entry) {
      entry = { allow: new Set<bigint>(), deny: new Set<bigint>() };
      map.set(id, entry);
    }
    return entry;
  };

  const allowBits = (id: string, bits: bigint[]) => {
    const e = ensure(id);
    for (const b of bits) {
      e.deny.delete(b);
      e.allow.add(b);
    }
  };
  const denyBits = (id: string, bits: bigint[]) => {
    const e = ensure(id);
    for (const b of bits) {
      e.allow.delete(b);
      e.deny.add(b);
    }
  };

  const allRoles = Array.from(guild.roles.cache.values()).filter((r) => r.id !== everyoneId);
  const staffRoles = allRoles.filter(
    (r) =>
      r.permissions.has(PermissionFlagsBits.Administrator) ||
      r.permissions.has(PermissionFlagsBits.ManageGuild) ||
      r.permissions.has(PermissionFlagsBits.ManageMessages) ||
      r.permissions.has(PermissionFlagsBits.ModerateMembers) ||
      /admin|mod|staff|owner|support|إدارة|ادارة|أدمن|ادمن|مود|دعم|مراقب/i.test(r.name)
  );
  const adminRoles = allRoles.filter(
    (r) =>
      r.permissions.has(PermissionFlagsBits.Administrator) ||
      r.permissions.has(PermissionFlagsBits.ManageGuild) ||
      /admin|owner|founder|أدمن|ادمن|أونر|اونر|مؤسس|مدير/i.test(r.name)
  );
  const vipRoles = allRoles.filter((r) => /vip|boost|مميز|داعم|بوست|نخبة|sponsor/i.test(r.name));
  const mutedRoles = allRoles.filter((r) => /muted|ميوت|مكتوم|مسجون|jail/i.test(r.name));

  const explicitAllowed = findMatchingGuildRoles(guild, spec.allowedRoles || []);
  const explicitDenied = findMatchingGuildRoles(guild, spec.deniedRoles || []);

  const profile = spec.permissionProfile;
  let appliedSummary: string = profile;

  if (freeWillReadOnly) {
    allowBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);
    denyBits(everyoneId, [
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.CreatePrivateThreads,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
    ]);
    appliedSummary = 'freewill_read_only';
  } else if (profile === 'read_only') {
    allowBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions]);
    denyBits(everyoneId, [
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.CreatePrivateThreads,
      PermissionFlagsBits.SendPolls,
    ]);
    for (const r of [...staffRoles, ...explicitAllowed]) {
      allowBits(r.id, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ManageMessages,
      ]);
    }
    appliedSummary = 'للقراءة فقط (الكل يرى، الإدارة تكتب)';
  } else if (profile === 'staff_only' || profile === 'voice_staff') {
    denyBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]);
    const targets = explicitAllowed.length > 0 ? [...staffRoles, ...explicitAllowed] : staffRoles;
    for (const r of targets) {
      allowBits(r.id, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.Stream,
      ]);
    }
    appliedSummary = `خاص بالإدارة فقط (${targets.length} رتبة)`;
  } else if (profile === 'admin_only') {
    denyBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]);
    const targets = explicitAllowed.length > 0 ? [...adminRoles, ...explicitAllowed] : adminRoles;
    for (const r of targets) {
      allowBits(r.id, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
      ]);
    }
    appliedSummary = `خاص بالأدمن فقط (${targets.length} رتبة)`;
  } else if (profile === 'vip_only' || profile === 'voice_vip') {
    denyBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]);
    const targets = [...vipRoles, ...staffRoles, ...explicitAllowed];
    for (const r of targets) {
      allowBits(r.id, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.Stream,
      ]);
    }
    appliedSummary = `خاص بالـ VIP والإدارة (${targets.length} رتبة)`;
  } else if (profile === 'private_roles') {
    denyBits(everyoneId, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect]);
    for (const r of explicitAllowed) {
      allowBits(r.id, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.Stream,
      ]);
    }
    appliedSummary = `خاص برتب محددة (${explicitAllowed.map((r) => r.name).join(', ') || 'لا توجد رتب مطابقة'})`;
  } else if (profile === 'media_only') {
    allowBits(everyoneId, [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AddReactions,
    ]);
    appliedSummary = 'وسائط وميديا (صور/روابط مفعّلة)';
  } else {
    // public_chat / voice_public
    allowBits(everyoneId, [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.UseVAD,
    ]);
    appliedSummary = profile === 'voice_public' ? 'صوتي عام' : 'عام للجميع';
  }

  // Always block muted roles from sending/speaking if they exist
  for (const r of mutedRoles) {
    denyBits(r.id, [
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.CreatePrivateThreads,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Speak,
    ]);
  }

  // Apply explicit denied roles
  for (const r of explicitDenied) {
    denyBits(r.id, [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
    ]);
  }

  // Apply extra allow/deny permissions on @everyone (unless private/staff/admin/vip where extras apply to allowed roles)
  const extraAllowBits = resolvePermissionBits(spec.extraAllowPerms || []);
  const extraDenyBits = resolvePermissionBits(spec.extraDenyPerms || []);
  if (!freeWillReadOnly) {
    if (extraAllowBits.length > 0) {
      if (['staff_only', 'admin_only', 'vip_only', 'private_roles', 'voice_staff', 'voice_vip'].includes(profile)) {
        for (const r of explicitAllowed) allowBits(r.id, extraAllowBits);
      } else {
        allowBits(everyoneId, extraAllowBits);
      }
    }
    if (extraDenyBits.length > 0) {
      denyBits(everyoneId, extraDenyBits);
    }
  }

  // Bot always keeps full control so Tiro never locks himself out
  if (botMember) {
    allowBits(botMember.id, [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
    ]);
  }

  const overwrites: OverwriteResolvable[] = [];
  for (const [id, entry] of map.entries()) {
    overwrites.push({
      id,
      allow: Array.from(entry.allow),
      deny: Array.from(entry.deny),
    });
  }
  return { overwrites, appliedSummary };
}
