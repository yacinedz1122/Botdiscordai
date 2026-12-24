import {
  ChannelType,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
} from 'discord.js';

// ==========================================
// 1. UNICODE FANCY FONT DECODER & ENCODER
// ==========================================

export type DetectedFontStyle =
  | 'bold'
  | 'italic'
  | 'bold_italic'
  | 'script'
  | 'script_bold'
  | 'fraktur'
  | 'fraktur_bold'
  | 'double_struck'
  | 'sans'
  | 'sans_bold'
  | 'sans_italic'
  | 'sans_bold_italic'
  | 'monospace'
  | 'small_caps'
  | 'fullwidth'
  | 'normal';

const SMALL_CAPS_TO_ASCII: Record<string, string> = {
  ᴀ: 'a', ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ꜰ: 'f', ғ: 'f', ɢ: 'g', ʜ: 'h',
  ɪ: 'i', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n', ᴏ: 'o', ᴘ: 'p', ǫ: 'q',
  ʀ: 'r', ꜱ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z',
};

const ASCII_TO_SMALL_CAPS: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
  j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
  s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

const UNICODE_BMP_EXCEPTIONS: Record<number, { ascii: string; style: DetectedFontStyle }> = {
  0x210e: { ascii: 'h', style: 'italic' },
  0x212c: { ascii: 'B', style: 'script' },
  0x2130: { ascii: 'E', style: 'script' },
  0x2131: { ascii: 'F', style: 'script' },
  0x210b: { ascii: 'H', style: 'script' },
  0x2110: { ascii: 'I', style: 'script' },
  0x2112: { ascii: 'L', style: 'script' },
  0x2133: { ascii: 'M', style: 'script' },
  0x211b: { ascii: 'R', style: 'script' },
  0x212f: { ascii: 'e', style: 'script' },
  0x210a: { ascii: 'g', style: 'script' },
  0x2134: { ascii: 'o', style: 'script' },
  0x212d: { ascii: 'C', style: 'fraktur' },
  0x210c: { ascii: 'H', style: 'fraktur' },
  0x2111: { ascii: 'I', style: 'fraktur' },
  0x211c: { ascii: 'R', style: 'fraktur' },
  0x2128: { ascii: 'Z', style: 'fraktur' },
  0x2102: { ascii: 'C', style: 'double_struck' },
  0x210d: { ascii: 'H', style: 'double_struck' },
  0x2115: { ascii: 'N', style: 'double_struck' },
  0x2119: { ascii: 'P', style: 'double_struck' },
  0x211a: { ascii: 'Q', style: 'double_struck' },
  0x211d: { ascii: 'R', style: 'double_struck' },
  0x2124: { ascii: 'Z', style: 'double_struck' },
};

const MATH_RANGES: Array<{
  style: DetectedFontStyle;
  upperStart: number;
  lowerStart: number;
  digitStart?: number;
}> = [
  { style: 'bold', upperStart: 0x1d400, lowerStart: 0x1d41a, digitStart: 0x1d7ce },
  { style: 'italic', upperStart: 0x1d434, lowerStart: 0x1d44e },
  { style: 'bold_italic', upperStart: 0x1d468, lowerStart: 0x1d482 },
  { style: 'script', upperStart: 0x1d49c, lowerStart: 0x1d4b6 },
  { style: 'script_bold', upperStart: 0x1d4d0, lowerStart: 0x1d4ea },
  { style: 'fraktur', upperStart: 0x1d504, lowerStart: 0x1d51e },
  { style: 'double_struck', upperStart: 0x1d538, lowerStart: 0x1d552, digitStart: 0x1d7d8 },
  { style: 'fraktur_bold', upperStart: 0x1d56c, lowerStart: 0x1d586 },
  { style: 'sans', upperStart: 0x1d5a0, lowerStart: 0x1d5ba, digitStart: 0x1d7e2 },
  { style: 'sans_bold', upperStart: 0x1d5d4, lowerStart: 0x1d5ee, digitStart: 0x1d7ec },
  { style: 'sans_italic', upperStart: 0x1d608, lowerStart: 0x1d622 },
  { style: 'sans_bold_italic', upperStart: 0x1d63c, lowerStart: 0x1d656 },
  { style: 'monospace', upperStart: 0x1d670, lowerStart: 0x1d68a, digitStart: 0x1d7f6 },
];

export function decodeUnicodeChar(ch: string): { decoded: string; style: DetectedFontStyle } {
  if (SMALL_CAPS_TO_ASCII[ch]) {
    return { decoded: SMALL_CAPS_TO_ASCII[ch], style: 'small_caps' };
  }
  const cp = ch.codePointAt(0);
  if (cp === undefined) return { decoded: ch, style: 'normal' };

  if (UNICODE_BMP_EXCEPTIONS[cp]) {
    const ex = UNICODE_BMP_EXCEPTIONS[cp];
    return { decoded: ex.ascii, style: ex.style };
  }

  for (const r of MATH_RANGES) {
    if (cp >= r.upperStart && cp < r.upperStart + 26) {
      return { decoded: String.fromCharCode(65 + (cp - r.upperStart)), style: r.style };
    }
    if (cp >= r.lowerStart && cp < r.lowerStart + 26) {
      return { decoded: String.fromCharCode(97 + (cp - r.lowerStart)), style: r.style };
    }
    if (r.digitStart !== undefined && cp >= r.digitStart && cp < r.digitStart + 10) {
      return { decoded: String.fromCharCode(48 + (cp - r.digitStart)), style: r.style };
    }
  }

  // Fullwidth ASCII (！..～)
  if (cp >= 0xff01 && cp <= 0xff5e) {
    return { decoded: String.fromCharCode(cp - 0xfee0), style: 'fullwidth' };
  }
  // Circled letters (Ⓐ..Ⓩ, ⓐ..ⓩ)
  if (cp >= 0x24b6 && cp <= 0x24cf) {
    return { decoded: String.fromCharCode(65 + (cp - 0x24b6)), style: 'normal' };
  }
  if (cp >= 0x24d0 && cp <= 0x24e9) {
    return { decoded: String.fromCharCode(97 + (cp - 0x24d0)), style: 'normal' };
  }
  // Regional indicator / Squared letters (🇦..🇿)
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) {
    return { decoded: String.fromCharCode(97 + (cp - 0x1f1e6)), style: 'normal' };
  }

  return { decoded: ch, style: 'normal' };
}

export function decodeUnicodeText(input: string): string {
  let out = '';
  for (const ch of input) {
    out += decodeUnicodeChar(ch).decoded;
  }
  return out.normalize('NFKC');
}

export function detectDominantFontStyle(input: string): DetectedFontStyle {
  const counts = new Map<DetectedFontStyle, number>();
  for (const ch of input) {
    const { style } = decodeUnicodeChar(ch);
    if (style !== 'normal') {
      counts.set(style, (counts.get(style) || 0) + 1);
    }
  }
  let best: DetectedFontStyle = 'normal';
  let bestCount = 0;
  for (const [style, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = style;
      bestCount = cnt;
    }
  }
  return best;
}

export function encodeTextToUnicodeFont(text: string, style: DetectedFontStyle): string {
  if (style === 'normal') return text;
  if (style === 'small_caps') {
    return text
      .split('')
      .map((c) => ASCII_TO_SMALL_CAPS[c.toLowerCase()] || c)
      .join('');
  }
  if (style === 'fullwidth') {
    return text
      .split('')
      .map((c) => {
        const code = c.charCodeAt(0);
        if (code >= 0x21 && code <= 0x7e) return String.fromCharCode(code + 0xfee0);
        if (c === ' ') return '　';
        return c;
      })
      .join('');
  }

  const range = MATH_RANGES.find((r) => r.style === style);
  if (!range) return text;

  const reverseException = new Map<string, string>();
  for (const [cpStr, info] of Object.entries(UNICODE_BMP_EXCEPTIONS)) {
    if (info.style === style) {
      reverseException.set(info.ascii, String.fromCodePoint(Number(cpStr)));
    }
  }

  let result = '';
  for (const c of text) {
    const code = c.charCodeAt(0);
    if (reverseException.has(c)) {
      result += reverseException.get(c)!;
    } else if (code >= 65 && code <= 90) {
      result += String.fromCodePoint(range.upperStart + (code - 65));
    } else if (code >= 97 && code <= 122) {
      result += String.fromCodePoint(range.lowerStart + (code - 97));
    } else if (range.digitStart !== undefined && code >= 48 && code <= 57) {
      result += String.fromCodePoint(range.digitStart + (code - 48));
    } else {
      result += c;
    }
  }
  return result;
}

// ==========================================
// 2. NORMALIZATION + ARABIC-ENGLISH RESOLVER
// ==========================================

const ARABIC_TO_ENGLISH_SYNONYMS: Array<[RegExp, string[]]> = [
  [/^(?:الشات|شات|دردشه|الدردشه|سوالف|سواليف|عام|العام|رئيسي|الرئيسي)$/, ['chat', 'general', 'main', 'lounge', 'talk']],
  [/^(?:صوت|الصوت|صوتي|الصوتي|فويس|الفويس|مكالمه|روم صوتي)$/, ['voice', 'vc', 'audio', 'speak', 'chill']],
  [/^(?:العاب|الالعاب|ألعاب|قيمنق|جيمز|لعب)$/, ['games', 'gaming', 'play', 'fun']],
  [/^(?:تذاكر|التذاكر|تكت|التكت|تكتات|دعم|الدعم|مساعده|المساعده)$/, ['ticket', 'tickets', 'support', 'help']],
  [/^(?:قوانين|القوانين|شروط|الشروط)$/, ['rules', 'info', 'guidelines']],
  [/^(?:اخبار|الاخبار|أخبار|اعلانات|الاعلانات|تحديثات)$/, ['news', 'announcements', 'updates', 'announcement']],
  [/^(?:اداره|الاداره|إدارة|مشرفين|المشرفين|ستاف)$/, ['admin', 'staff', 'mod', 'mods', 'moderation']],
  [/^(?:سجل|السجل|سجلات|لوق|الوق|لوقات)$/, ['log', 'logs', 'audit', 'modlog']],
  [/^(?:صور|الصور|ميديا|الميديا|فيديوهات|ميمز)$/, ['media', 'pics', 'images', 'memes', 'gallery']],
  [/^(?:ترحيب|الترحيب|استقبال)$/, ['welcome', 'arrivals', 'lobby']],
  [/^(?:اوامر|الاوامر|أوامر|بوتات|البوتات|بوت)$/, ['commands', 'cmds', 'bot', 'bots']],
  [/^(?:قران|القران|قرآن|القرآن|تلاوه|ذكر)$/, ['quran', 'islamic', 'audio']],
  [/^(?:اغاني|الاغاني|موسيقى|الموسيقى)$/, ['music', 'songs', 'radio']],
  [/^(?:vip|في اي بي|كبار الشخصيات|مميز)$/, ['vip', 'premium', 'booster']],
  [/^(?:تيرو)$/, ['tiro']],
  [/^(?:احمد|أحمد)$/, ['ahmed', 'ahmad', 'a7mad']],
  [/^(?:محمد|محمّد)$/, ['mohamed', 'mohammed', 'muhammad', 'mhmd']],
  [/^(?:علي)$/, ['ali']],
  [/^(?:عمر)$/, ['omar', 'umar']],
  [/^(?:يوسف)$/, ['youssef', 'yusuf', 'yousuf']],
  [/^(?:خالد)$/, ['khaled', 'khalid']],
  [/^(?:عبدالله|عبد الله)$/, ['abdullah', 'abdallah']],
  [/^(?:ساره|سارة)$/, ['sara', 'sarah']],
  [/^(?:فهد)$/, ['fahad', 'fahd']],
  [/^(?:سعود)$/, ['saud']],
  [/^(?:ياسين)$/, ['yassin', 'yasin']],
  [/^(?:ادمن|أدمن)$/, ['admin', 'administrator', 'owner']],
  [/^(?:مشرف|مود)$/, ['mod', 'moderator']],
  [/^(?:عضو|اعضاء|أعضاء)$/, ['member', 'members']],
];

const ARABIC_CHAR_TO_LATIN: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'a', ى: 'a', ء: '', ئ: 'e', ؤ: 'o',
  ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh',
  ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z',
  ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n',
  ه: 'h', ة: 'a', و: 'o', ي: 'y',
};

export function normalizeArabicAndFancy(raw: string): string {
  const decoded = decodeUnicodeText(raw);
  return decoded
    .toLowerCase()
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '') // RTL/LTR/zero-width
    .replace(/\p{M}+/gu, '') // combining marks & Zalgo
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Arabic tashkeel & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[『』【】「」〔〕《》〈〉・│┃╭╰╮╯✦✧⚡★☆●•◈❖✿❀♡♥_|\-~`'".,!?/\\()[\]{}:;#@]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ') // emojis
    .replace(/\s+/g, ' ')
    .trim();
}

export function transliterateArabicToLatin(text: string): string {
  const norm = normalizeArabicAndFancy(text);
  let out = '';
  for (const ch of norm) {
    if (ARABIC_CHAR_TO_LATIN[ch] !== undefined) {
      out += ARABIC_CHAR_TO_LATIN[ch];
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function stripVowelsAndLeet(s: string): string {
  return s
    .replace(/4/g, 'a')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    .replace(/5/g, 's')
    .replace(/7/g, 'h')
    .replace(/9/g, 'q')
    .replace(/(.)\1+/g, '$1');
}

function toConsonantSkeleton(latin: string): string {
  const cleaned = stripVowelsAndLeet(latin.toLowerCase())
    .replace(/\s+/g, '')
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/sh/g, 's')
    .replace(/ch/g, 's')
    .replace(/v/g, 'f')
    .replace(/p/g, 'b')
    .replace(/q/g, 'k')
    .replace(/j/g, 'g')
    .replace(/c([eiy])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/[aeiouyw]+/g, '');
  return cleaned;
}

function expandSearchVariants(rawQuery: string): string[] {
  const norm = normalizeArabicAndFancy(rawQuery);
  const variants = new Set<string>();
  if (norm) variants.add(norm);
  const compact = norm.replace(/\s+/g, '');
  if (compact) variants.add(compact);

  // Iteratively strip leading Arabic prepositions and room/role/member prefixes
  let stripped = norm;
  for (let i = 0; i < 3; i++) {
    const next = stripped
      .replace(/^(?:في|ف|ب|من|على|ع|الى|إلى|ل|حق)\s+/g, '')
      .replace(/^(?:ال)?(?:روم|غرفه|غرفة|قناه|قناة|شات|رتبه|رتبة|رول|شخص|عضو|سيرفر)\s+/g, '')
      .trim();
    if (next === stripped) break;
    stripped = next;
  }
  if (stripped && stripped !== norm) {
    variants.add(stripped);
    variants.add(stripped.replace(/\s+/g, ''));
  }

  const strippedNoAl = stripped.replace(/^ال(?=\S{2,})/g, '').trim();
  if (strippedNoAl && strippedNoAl !== stripped) {
    variants.add(strippedNoAl);
    variants.add(strippedNoAl.replace(/\s+/g, ''));
  }

  for (const [re, syns] of ARABIC_TO_ENGLISH_SYNONYMS) {
    if (re.test(norm) || re.test(stripped) || (strippedNoAl && re.test(strippedNoAl))) {
      for (const s of syns) variants.add(s);
    }
    // Reverse check: if English query matches a synonym, also add Arabic words!
    if (syns.includes(norm) || syns.includes(stripped) || (strippedNoAl && syns.includes(strippedNoAl))) {
      const arWords = re.source
        .replace(/[^ء-ي\s|]/g, ' ')
        .split('|')
        .map((w) => w.trim())
        .filter(Boolean);
      for (const aw of arWords) variants.add(aw);
    }
  }

  // Phonetic Latin version of Arabic text
  const targetForPhonetic = strippedNoAl || stripped || norm;
  const hasArabic = /[\u0600-\u06FF]/.test(norm);
  if (hasArabic) {
    const phonetic = transliterateArabicToLatin(targetForPhonetic);
    if (phonetic) {
      variants.add(phonetic);
      variants.add(phonetic.replace(/\s+/g, ''));
      variants.add(stripVowelsAndLeet(phonetic).replace(/\s+/g, ''));
      const skel = toConsonantSkeleton(phonetic);
      if (skel.length >= 2) variants.add(skel);
    }
  } else {
    variants.add(stripVowelsAndLeet(norm).replace(/\s+/g, ''));
    const skel = toConsonantSkeleton(norm);
    if (skel.length >= 2) variants.add(skel);
  }

  return Array.from(variants).filter((v) => v.length >= 1);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function scoreNameMatch(candidateRawNames: string[], queryRaw: string): number {
  const variants = expandSearchVariants(queryRaw);
  if (variants.length === 0) return 0;

  let best = 0;
  for (const candRaw of candidateRawNames) {
    if (!candRaw) continue;
    const candNorm = normalizeArabicAndFancy(candRaw);
    if (!candNorm) continue;
    const candNoAl = candNorm.replace(/^ال(?=\S{2,})/g, '').trim();
    const candCompact = candNorm.replace(/\s+/g, '');
    const candNoAlCompact = candNoAl.replace(/\s+/g, '');
    const candLatin = /[\u0600-\u06FF]/.test(candNorm)
      ? transliterateArabicToLatin(candNoAl || candNorm).replace(/\s+/g, '')
      : stripVowelsAndLeet(candCompact);
    const candSkel = toConsonantSkeleton(candLatin);
    const candForms = Array.from(
      new Set(
        [candNorm, candNoAl, candCompact, candNoAlCompact, candLatin, candSkel].filter(
          (f) => f && f.length >= 2
        )
      )
    );

    for (const v of variants) {
      for (const cf of candForms) {
        if (cf === v) return 100;
        if (cf.startsWith(v) || v.startsWith(cf)) {
          best = Math.max(best, 88);
        } else if (cf.includes(v) && v.length >= 2) {
          best = Math.max(best, 78);
        } else if (v.includes(cf) && cf.length >= 3) {
          best = Math.max(best, 72);
        } else if (v.length >= 3 && cf.length >= 3) {
          const dist = levenshtein(v, cf);
          const maxLen = Math.max(v.length, cf.length);
          const ratio = 1 - dist / maxLen;
          if (ratio >= 0.62) {
            best = Math.max(best, Math.round(ratio * 75));
          }
        }
      }
    }
  }
  return best;
}

// ==========================================
// 3. SMART GUILD FINDERS (Unicode + Arabic)
// ==========================================

export interface SmartFindChannelOptions {
  preferText?: boolean;
  preferVoice?: boolean;
  requireText?: boolean;
  requireVoice?: boolean;
  excludeCategory?: boolean;
}

export function smartFindChannel(
  guild: Guild,
  queryOrId: string,
  options?: SmartFindChannelOptions
): GuildBasedChannel | null {
  const clean = queryOrId.trim();
  if (!clean) return null;
  const id = clean.match(/(\d{15,22})/)?.[1];
  if (id) {
    const byId = guild.channels.cache.get(id);
    if (byId) {
      if (options?.requireText && !byId.isTextBased()) {
        // Skip mismatched type if explicit requirement
      } else if (
        options?.requireVoice &&
        byId.type !== ChannelType.GuildVoice &&
        byId.type !== ChannelType.GuildStageVoice
      ) {
        // Skip mismatched type
      } else {
        return byId;
      }
    }
  }

  let bestCh: GuildBasedChannel | null = null;
  let bestEffectiveScore = 0;
  let bestRawScore = 0;
  const cleanedNameQuery = clean.replace(/^#/, '');

  for (const ch of guild.channels.cache.values()) {
    const isCat = ch.type === ChannelType.GuildCategory;
    const isVoice = ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice;
    const isText = ch.isTextBased() && !isVoice && !isCat;

    if (options?.excludeCategory && isCat) continue;
    if (options?.requireText && !isText) continue;
    if (options?.requireVoice && !isVoice) continue;

    const rawScore = scoreNameMatch([ch.name], cleanedNameQuery);
    if (rawScore < 48) continue;

    let bonus = 0;
    if (options?.preferText) {
      if (isText) bonus += 4;
      else if (isVoice) bonus -= 2;
      else if (isCat) bonus -= 6;
    } else if (options?.preferVoice) {
      if (isVoice) bonus += 4;
      else if (isText) bonus -= 2;
      else if (isCat) bonus -= 6;
    }

    const effectiveScore = rawScore + bonus;
    if (
      effectiveScore > bestEffectiveScore ||
      (effectiveScore === bestEffectiveScore && rawScore > bestRawScore)
    ) {
      bestEffectiveScore = effectiveScore;
      bestRawScore = rawScore;
      bestCh = ch;
    }
  }
  return bestRawScore >= 48 ? bestCh : null;
}

export function smartFindRole(guild: Guild, queryOrId: string): Role | null {
  const clean = queryOrId.trim();
  if (!clean) return null;
  const id = clean.match(/(\d{15,22})/)?.[1];
  if (id) {
    const byId = guild.roles.cache.get(id);
    if (byId) return byId;
  }

  let bestRole: Role | null = null;
  let bestScore = 0;
  for (const r of guild.roles.cache.values()) {
    const score = scoreNameMatch([r.name], clean.replace(/^@/, ''));
    if (score > bestScore) {
      bestScore = score;
      bestRole = r;
    }
  }
  return bestScore >= 48 ? bestRole : null;
}

export async function smartFindMember(guild: Guild, queryOrId: string): Promise<GuildMember | null> {
  const clean = queryOrId.trim();
  if (!clean) return null;
  const id = clean.match(/(\d{15,22})/)?.[1];
  if (id) {
    const m = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
    if (m) return m;
  }

  const scanCache = (): { bestMember: GuildMember | null; bestScore: number } => {
    let bestMember: GuildMember | null = null;
    let bestScore = 0;
    const strippedQuery = clean.replace(/^@/, '');
    for (const m of guild.members.cache.values()) {
      const candidates = [
        m.displayName,
        m.nickname || '',
        m.user.globalName || '',
        m.user.username,
      ];
      const score = scoreNameMatch(candidates, strippedQuery);
      if (score > bestScore) {
        bestScore = score;
        bestMember = m;
      }
    }
    return { bestMember, bestScore };
  };

  let res = scanCache();
  if (res.bestScore >= 68 && res.bestMember) {
    return res.bestMember;
  }

  if (guild.members.cache.size < Math.min(guild.memberCount, 300)) {
    await guild.members.fetch({ time: 2000 }).catch(() => {});
    res = scanCache();
  }

  return res.bestScore >= 48 ? res.bestMember : null;
}

export function analyzeNameAnalysis(rawName: string): {
  original: string;
  decodedUnicode: string;
  normalizedCore: string;
  phoneticLatin: string;
  detectedFont: DetectedFontStyle;
} {
  return {
    original: rawName,
    decodedUnicode: decodeUnicodeText(rawName),
    normalizedCore: normalizeArabicAndFancy(rawName),
    phoneticLatin: transliterateArabicToLatin(rawName),
    detectedFont: detectDominantFontStyle(rawName),
  };
}

// ==========================================
// 4. SERVER CHANNEL STYLE DETECTOR & APPLIER
// ==========================================

export interface ServerStyleBlueprint {
  prefixTemplate: string; // e.g. "╭・{emoji}・" or "『⚡』" or "・"
  suffixTemplate: string; // e.g. "』" or ""
  wordSeparator: string;  // e.g. "-" or "・" or " "
  fontStyle: DetectedFontStyle;
  usesEmojiSlot: boolean;
  hasLeadingUnicodeDashSeparator: boolean;
  sampleUsed: string[];
}

function pickTopicEmoji(name: string): string {
  const n = normalizeArabicAndFancy(name);
  if (/(chat|talk|general|شات|دردش|عام)/.test(n)) return '💬';
  if (/(voice|vc|صوت|فويس)/.test(n)) return '🎙️';
  if (/(game|gaming|play|العاب|ألعاب|لعب|قيمنق)/.test(n)) return '🎮';
  if (/(rule|info|قوانين|شروط)/.test(n)) return '📜';
  if (/(news|announce|اخبار|أخبار|اعلان)/.test(n)) return '📢';
  if (/(welcome|lobby|ترحيب|استقبال)/.test(n)) return '👋';
  if (/(ticket|support|تذكر|تكت|دعم)/.test(n)) return '🎫';
  if (/(media|pic|photo|صور|ميديا)/.test(n)) return '🖼️';
  if (/(music|song|اغاني|موسيقى)/.test(n)) return '🎵';
  if (/(quran|قران|قرآن)/.test(n)) return '📖';
  if (/(log|mod|admin|ادار|سجل|لوق|حماي)/.test(n)) return '🛡️';
  if (/(command|bot|بوت|اوامر)/.test(n)) return '🤖';
  if (/(meme|fun|ضحك|ميمز)/.test(n)) return '😂';
  return '✨';
}

export function detectServerChannelStyle(
  guild: Guild,
  options?: { parentId?: string; channelType?: ChannelType; excludeChannelId?: string }
): ServerStyleBlueprint {
  const allChannels = Array.from(guild.channels.cache.values()).filter(
    (c) =>
      c.id !== options?.excludeChannelId &&
      c.type !== ChannelType.GuildCategory &&
      (!options?.channelType || c.type === options.channelType)
  );

  // Prefer sibling channels in the same category first
  const siblings = options?.parentId
    ? allChannels.filter((c) => c.parentId === options.parentId)
    : [];
  const pool = siblings.length >= 2 ? siblings : allChannels;
  const sampleNames = pool.map((c) => c.name).slice(0, 15);

  if (sampleNames.length === 0) {
    return {
      prefixTemplate: '',
      suffixTemplate: '',
      wordSeparator: '-',
      fontStyle: 'normal',
      usesEmojiSlot: false,
      hasLeadingUnicodeDashSeparator: false,
      sampleUsed: [],
    };
  }

  // Detect dominant Unicode font across samples
  const fontCounts = new Map<DetectedFontStyle, number>();
  for (const s of sampleNames) {
    const f = detectDominantFontStyle(s);
    if (f !== 'normal') fontCounts.set(f, (fontCounts.get(f) || 0) + 1);
  }
  let fontStyle: DetectedFontStyle = 'normal';
  let maxFontVotes = 0;
  for (const [f, cnt] of fontCounts.entries()) {
    if (cnt > maxFontVotes) {
      fontStyle = f;
      maxFontVotes = cnt;
    }
  }

  // Analyze common prefix / suffix around the first word/letter chunk
  const prefixPatterns: string[] = [];
  const suffixPatterns: string[] = [];
  let emojiSlotVotes = 0;

  for (const name of sampleNames) {
    const match = name.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}].*?)$/u);
    if (match) {
      let rawPrefix = match[1];
      if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(rawPrefix)) {
        emojiSlotVotes++;
        rawPrefix = rawPrefix.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '{emoji}');
      }
      if (rawPrefix) prefixPatterns.push(rawPrefix);
    }
    const sufMatch = name.match(/([^\p{L}\p{N}\s]+)$/u);
    if (sufMatch && !/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]+$/u.test(sufMatch[1])) {
      suffixPatterns.push(sufMatch[1]);
    }
  }

  const mostCommon = (arr: string[]) => {
    const m = new Map<string, number>();
    for (const item of arr) m.set(item, (m.get(item) || 0) + 1);
    let top = '';
    let topCount = 0;
    for (const [k, c] of m.entries()) {
      if (c > topCount) {
        top = k;
        topCount = c;
      }
    }
    return { value: top, count: topCount };
  };

  const topPrefix = mostCommon(prefixPatterns);
  const topSuffix = mostCommon(suffixPatterns);

  let wordSeparator = '-';
  if (sampleNames.some((s) => s.includes('・'))) wordSeparator = '・';
  else if (sampleNames.some((s) => s.includes('｜'))) wordSeparator = '｜';
  else if (sampleNames.some((s) => s.includes(' ')) && options?.channelType === ChannelType.GuildVoice) wordSeparator = ' ';

  return {
    prefixTemplate: topPrefix.count >= 1 ? topPrefix.value : '',
    suffixTemplate: topSuffix.count >= 2 ? topSuffix.value : '',
    wordSeparator,
    fontStyle,
    usesEmojiSlot: emojiSlotVotes >= Math.ceil(sampleNames.length / 3),
    hasLeadingUnicodeDashSeparator: sampleNames.some((s) => s.includes('・')),
    sampleUsed: sampleNames.slice(0, 6),
  };
}

export function formatChannelNameWithStyle(
  desiredName: string,
  blueprint: ServerStyleBlueprint,
  options?: { isVoice?: boolean }
): string {
  // Clean raw prefixes from desiredName if any
  const core = desiredName
    .trim()
    .replace(/^#/, '')
    .replace(/^[『【「〔《〈╭╰・│┃✦✧⚡★☆\s]+/u, '')
    .replace(/[』】」〕》〉\s]+$/u, '')
    .trim();

  if (!core) return desiredName.slice(0, 90);

  // Extract user-supplied leading emoji if any, else pick topic emoji if server uses emoji slot
  const emojiLead = core.match(/^([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]+)\s*(.*)$/u);
  const explicitEmoji = emojiLead?.[1] || '';
  const textOnly = (emojiLead?.[2] ?? core).trim() || core;

  const styledCore = encodeTextToUnicodeFont(textOnly, blueprint.fontStyle);
  const sepJoined = options?.isVoice
    ? styledCore
    : styledCore.replace(/\s+/g, blueprint.wordSeparator);

  let prefix = blueprint.prefixTemplate;
  if (prefix.includes('{emoji}')) {
    prefix = prefix.replace('{emoji}', explicitEmoji || pickTopicEmoji(textOnly));
  } else if (explicitEmoji) {
    prefix = prefix ? `${explicitEmoji}${prefix}` : `${explicitEmoji}・`;
  } else if (blueprint.usesEmojiSlot && !prefix) {
    prefix = `${pickTopicEmoji(textOnly)}・`;
  }

  return `${prefix}${sepJoined}${blueprint.suffixTemplate}`.slice(0, 95);
}
