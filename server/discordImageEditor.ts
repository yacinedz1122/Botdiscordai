import sharp from 'sharp';

export interface SurgicalEditResult {
  matched: boolean;
  buffer?: Buffer;
  appliedSteps?: string[];
  hasTransparentBg?: boolean;
}

const GENERATIVE_ONLY_RE =
  /(?:اضف|أضف|ضيف|حط|ارسم|ركب|ركّب|البس|ألبس|لبّس|ازل|أزل|احذف|امسح|شيل)\s+(?:له\s+|لها\s+|لي\s+)?(?:نظار|قبعه|قبعة|طاقية|شعر|لحية|شنب|بدلة|بدله|ملابس|قميص|فستان|تيشيرت|جاكيت|سيارة|سياره|كلب|قط|قطة|شخص|شخصية|انسان|إنسان|قمر|شمس|نار|سيف|سلاح|مسدس|اجنحة|أجنحة|تاج|وشم|مكياج)|(?:غير|غيّر|بدل|بدّل|حول|حوّل)\s+(?:ال)?(?:خلفية|خلفيه|مكان|ملابس|لبس|بدلة|قميص|وجه|شعر|شخص|اسلوب|أسلوب|ستايل|شكل)|(?:حول(?:ه|ها)?|حوّل(?:ه|ها)?)\s*(?:إلى|الى|ل)?\s*(?:أنمي|انمي|كرتون|بيكسل|ثري دي|3d|رسم|لوحة|روبوت|تمثال|شبح)|\b(add|put|wear|remove|erase|delete)\s+(a\s+|the\s+|some\s+|his\s+|her\s+)?(glasses|sunglasses|hat|beard|mustache|suit|shirt|dress|jacket|car|dog|cat|person|people|man|woman|sword|gun|wings|crown|tattoo|fire|moon|snow|rain)\b|\b(change|replace)\s+(the\s+)?(background|scene|location|outfit|clothes|hair|face|person|style)\b|\b(turn|convert|make)\s+(it|him|her|this|them|me)\s+(into|look like)\s+(anime|cartoon|3d|pixel|painting|sketch|robot|zombie|statue)\b/i;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(Math.max(0, Math.min(1, l)) * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(Math.max(0, Math.min(1, hue2rgb(h + 1 / 3))) * 255),
    Math.round(Math.max(0, Math.min(1, hue2rgb(h))) * 255),
    Math.round(Math.max(0, Math.min(1, hue2rgb(h - 1 / 3))) * 255),
  ];
}

interface TargetColorDef {
  name: string;
  re: RegExp;
  hue: number;
  sat?: number;
  lightMul?: number;
  isNeutral?: 'white' | 'black' | 'gray';
}

const COLOR_MAP: TargetColorDef[] = [
  { name: 'red', re: /احمر|أحمر|حمراء|قرمزي|red|crimson/i, hue: 4, sat: 0.85 },
  { name: 'orange', re: /برتقالي|ناري|orange/i, hue: 28, sat: 0.88 },
  { name: 'gold', re: /ذهبي|دهبي|gold|golden/i, hue: 44, sat: 0.82 },
  { name: 'yellow', re: /اصفر|أصفر|صفراء|yellow/i, hue: 54, sat: 0.88 },
  { name: 'green', re: /اخضر|أخضر|خضراء|زمردي|green|emerald/i, hue: 128, sat: 0.72 },
  { name: 'cyan', re: /سماوي|تركواز|فيروزي|cyan|turquoise|teal|aqua/i, hue: 186, sat: 0.78 },
  { name: 'blue', re: /ازرق|أزرق|زرقاء|كحلي|blue|navy/i, hue: 218, sat: 0.82 },
  { name: 'purple', re: /بنفسجي|موف|أرجواني|ارجواني|purple|violet/i, hue: 278, sat: 0.76 },
  { name: 'pink', re: /وردي|زهري|فوشي|بينك|pink|magenta/i, hue: 332, sat: 0.78 },
  { name: 'black', re: /اسود|أسود|سوداء|black/i, hue: 0, isNeutral: 'black' },
  { name: 'white', re: /ابيض|أبيض|بيضاء|white/i, hue: 0, isNeutral: 'white' },
  { name: 'gray', re: /رمادي|رصاصي|سلفر|فضي|gray|grey|silver/i, hue: 0, isNeutral: 'gray' },
];

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractOverlayText(instruction: string): string | null {
  const patterns = [
    /(?:اكتب\s*على\s*الصورة|اكتب\s*عليها|اكتب\s*عليه|ضيف\s*نص|اضف\s*نص|أضف\s*نص|حط\s*نص|حط\s*كلمة|حط\s*جملة|علامة\s*مائية|ووترمارك|اكتب|أكتب)\s*[:\-]?\s*["«'']?([^"»''\n]{1,60})["»'']?/i,
    /(?:add\s+text|write\s+text|put\s+text|text\s+overlay|watermark|caption)\s*[:\-]?\s*["'']?([^"''\n]{1,60})["'']?/i,
  ];
  for (const re of patterns) {
    const m = instruction.match(re);
    if (m?.[1]) {
      const cleaned = m[1].replace(/\s+(?:بخط|في\s*الأسفل|في\s*الأعلى|فوق|تحت|بالنص|بالوسط|أبيض|أسود).*$/i, '').trim();
      if (cleaned.length >= 1) return cleaned.slice(0, 48);
    }
  }
  return null;
}

function parseSelectiveRecolor(instruction: string): {
  from: TargetColorDef | null;
  to: TargetColorDef | null;
} {
  // Pattern 1: "غير اللون الأحمر إلى أزرق" / "change red to blue"
  const pairAr = instruction.match(/(?:غير|غيّر|بدل|بدّل|حول|حوّل)\s+(?:ال)?لون\s+(?:ال)?([^\s،,]+)(?:\s+.*?)?\s+(?:إلى|الى|لـ?|ل)\s+(?:ال)?([^\s،,.!]+)/i);
  const pairEn = instruction.match(/(?:change|turn|shift|swap|recolor)\s+(?:the\s+)?(\w+)\s+(?:\w+\s+)?(?:to|into)\s+(\w+)/i);

  const matchColor = (token: string): TargetColorDef | null =>
    COLOR_MAP.find((c) => c.re.test(token)) ?? null;

  if (pairAr) {
    const from = matchColor(pairAr[1]);
    const to = matchColor(pairAr[2]);
    if (from && to && from.name !== to.name) return { from, to };
    if (to) return { from: null, to };
  }
  if (pairEn) {
    const from = matchColor(pairEn[1]);
    const to = matchColor(pairEn[2]);
    if (from && to && from.name !== to.name) return { from, to };
    if (to) return { from: null, to };
  }

  // Pattern 2: "غير لون ... لأحمر" / "خلي لونها أزرق" / "tint blue"
  const singleAr = instruction.match(/(?:غير|غيّر|خلي|خلّي|اجعل|حول|حوّل)\s+(?:لون(?:ها|ه)?|الإضاءة|الاضاءة|الفلتر|الجو|الطابع)\s+(?:إلى|الى|لـ?|ل|باللون\s+)?(?:ال)?([^\s،,.!]+)/i);
  const singleEn = instruction.match(/\b(?:tint|colorize|recolor)\s+(?:it\s+)?(?:in\s+|to\s+)?(\w+)/i);
  if (singleAr) {
    const to = matchColor(singleAr[1]);
    if (to) return { from: null, to };
  }
  if (singleEn) {
    const to = matchColor(singleEn[1]);
    if (to) return { from: null, to };
  }

  return { from: null, to: null };
}

async function applySelectiveRecolor(
  buffer: Buffer,
  from: TargetColorDef | null,
  to: TargetColorDef
): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = info.width * info.height;
  for (let p = 0; p < totalPixels; p++) {
    const i = p * 4;
    const a = data[i + 3];
    if (a < 10) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);

    let blend = 0;
    if (from) {
      if (from.isNeutral === 'black' && l < 0.25) {
        blend = Math.max(0, 1 - l / 0.25);
      } else if (from.isNeutral === 'white' && l > 0.78 && s < 0.22) {
        blend = Math.min(1, (l - 0.78) / 0.18);
      } else if (from.isNeutral === 'gray' && s < 0.18 && l >= 0.2 && l <= 0.85) {
        blend = Math.min(1, (0.18 - s) / 0.15);
      } else if (!from.isNeutral && s > 0.14 && l > 0.05 && l < 0.95) {
        const dist = hueDistance(h, from.hue);
        const tol = from.name === 'red' ? 32 : 38;
        if (dist <= tol) {
          blend = Math.pow(1 - dist / tol, 0.8) * Math.min(1, (s - 0.1) / 0.25);
        }
      }
    } else {
      // Smooth artistic tint across midtones while preserving whites, deep blacks & micro contrast
      const midWeight = 1 - Math.abs(l - 0.5) * 1.45;
      blend = Math.max(0, Math.min(0.62, midWeight * 0.55));
    }

    if (blend <= 0.01) continue;

    let targetRgb: [number, number, number];
    if (to.isNeutral === 'black') {
      targetRgb = hslToRgb(h, s * 0.15, l * 0.24);
    } else if (to.isNeutral === 'white') {
      targetRgb = hslToRgb(h, s * 0.1, Math.min(0.96, l * 0.5 + 0.5));
    } else if (to.isNeutral === 'gray') {
      targetRgb = hslToRgb(h, 0.04, l);
    } else {
      const targetSat = from ? Math.max(0.25, Math.min(0.92, s * 0.8 + (to.sat ?? 0.75) * 0.35)) : Math.max(s, to.sat ?? 0.7) * 0.8;
      targetRgb = hslToRgb(to.hue, targetSat, l);
    }

    data[i] = Math.round(r * (1 - blend) + targetRgb[0] * blend);
    data[i + 1] = Math.round(g * (1 - blend) + targetRgb[1] * blend);
    data[i + 2] = Math.round(b * (1 - blend) + targetRgb[2] * blend);
  }

  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

async function applyPortraitBokehBlur(buffer: Buffer, width: number, height: number): Promise<Buffer> {
  const blurred = await sharp(buffer)
    .blur(12)
    .modulate({ brightness: 0.94 })
    .toBuffer();

  // Radial oval mask keeping the central subject 100% razor-sharp while feathering outer background
  const maskSvg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="focus" cx="50%" cy="46%" rx="40%" ry="46%">
        <stop offset="0%" stop-color="white" stop-opacity="1"/>
        <stop offset="62%" stop-color="white" stop-opacity="0.96"/>
        <stop offset="86%" stop-color="white" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="white" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#focus)"/>
  </svg>`;

  const sharpWithMask = await sharp(buffer)
    .ensureAlpha()
    .composite([{ input: Buffer.from(maskSvg), blend: 'dest-in' }])
    .png()
    .toBuffer();

  return sharp(blurred)
    .ensureAlpha()
    .composite([{ input: sharpWithMask, blend: 'over' }])
    .png()
    .toBuffer();
}

async function applyVignette(buffer: Buffer, width: number, height: number): Promise<Buffer> {
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="vig" cx="50%" cy="50%" r="72%">
        <stop offset="52%" stop-color="black" stop-opacity="0"/>
        <stop offset="100%" stop-color="black" stop-opacity="0.58"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#vig)"/>
  </svg>`;
  return sharp(buffer)
    .composite([{ input: Buffer.from(svg), blend: 'over' }])
    .png()
    .toBuffer();
}

async function applyTextOverlay(
  buffer: Buffer,
  width: number,
  height: number,
  text: string,
  instruction: string
): Promise<Buffer> {
  const isTop = /فوق|أعلى|اعلى|بالأعلى|top/i.test(instruction);
  const isCenter = /وسط|منتصف|بنص|بالنص|center|middle/i.test(instruction);
  const fontSize = Math.max(26, Math.min(86, Math.round(width * 0.068)));
  const y = isTop
    ? Math.round(fontSize * 1.45)
    : isCenter
      ? Math.round(height * 0.52)
      : Math.round(height - fontSize * 0.9);
  const rectY = y - Math.round(fontSize * 0.95);
  const rectH = Math.round(fontSize * 1.38);

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="rgba(0,0,0,0.75)"/>
      </filter>
    </defs>
    <rect x="0" y="${rectY}" width="${width}" height="${rectH}" fill="rgba(0,0,0,0.34)"/>
    <text
      x="50%"
      y="${y}"
      text-anchor="middle"
      font-family="Noto Sans Arabic, DejaVu Sans, Arial, sans-serif"
      font-size="${fontSize}"
      font-weight="800"
      fill="#FFFFFF"
      filter="url(#shadow)"
      letter-spacing="0.5"
    >${escapeXml(text)}</text>
  </svg>`;

  return sharp(buffer)
    .composite([{ input: Buffer.from(svg), blend: 'over' }])
    .png()
    .toBuffer();
}

/**
 * Surgical, 100% detail-preserving local image editor powered by sharp.
 * Runs instantaneously with ZERO external rate limits and ZERO hallucination of faces, poses, or untouched pixels!
 */
export async function trySurgicalLocalImageEdit(
  sourceBuffer: Buffer,
  instruction: string,
  options?: {
    transparent?: boolean;
    removeBackgroundFn?: (buf: Buffer) => Promise<Buffer>;
  }
): Promise<SurgicalEditResult> {
  const clean = (instruction || '').trim();
  if (!clean || sourceBuffer.length < 256) return { matched: false };

  // If the user explicitly asks to add/replace/transform objects, clothing, faces, or scenes,
  // defer to the AI Vision precision editor instead of only tweaking pixels.
  if (GENERATIVE_ONLY_RE.test(clean)) {
    return { matched: false };
  }

  let current = sourceBuffer;
  const appliedSteps: string[] = [];
  let hasTransparentBg = false;

  const meta = await sharp(current).metadata().catch(() => null);
  const w = meta?.width || 1024;
  const h = meta?.height || 1024;

  // 1. Background removal / cutout
  const wantsCutout =
    options?.transparent === true ||
    /بدون\s*خلفية|خلفية\s*شفافة|شيل\s*الخلفية|امسح\s*الخلفية|فرغ\s*الخلفية|ازل\s*الخلفية|أزل\s*الخلفية|\b(remove\s*background|transparent\s*bg|transparent\s*background|cutout|no\s*background)\b/i.test(
      clean
    );
  if (wantsCutout && options?.removeBackgroundFn) {
    current = await options.removeBackgroundFn(current);
    hasTransparentBg = true;
    appliedSteps.push('عزل الخلفية بدقة شفافة');
  }

  // 2. Portrait bokeh background blur
  const wantsBgBlur =
    /ضبابية|ضبابي|طمس\s*الخلفية|غبش|عزل\s*الخلفية|بوكيه|\b(blur\s*(the\s*)?background|bokeh|portrait\s*blur|depth\s*blur)\b/i.test(
      clean
    ) && !wantsCutout;
  if (wantsBgBlur) {
    current = await applyPortraitBokehBlur(current, w, h);
    appliedSteps.push('ضبابية احترافية للخلفية مع الحفاظ على دقة الهدف');
  }

  // 3. Selective recolor / hue tint
  const recolor = parseSelectiveRecolor(clean);
  if (recolor.to) {
    current = await applySelectiveRecolor(current, recolor.from, recolor.to);
    appliedSteps.push(
      recolor.from
        ? `تغيير اللون ${recolor.from.name} → ${recolor.to.name} مع حفظ كامل التفاصيل`
        : `تلوين ناعم بالدرجة ${recolor.to.name} مع حفظ كامل التفاصيل`
    );
  }

  // 4. Lighting, exposure, contrast & color grading presets
  let pipeline = sharp(current);
  let gradeApplied = false;

  if (/أبيض\s*و\s*أسود|ابيض\s*و\s*اسود|أسود\s*و\s*أبيض|اسود\s*و\s*ابيض|أحادي\s*اللون|\b(b&w|black\s*and\s*white|grayscale|greyscale|monochrome|noir)\b/i.test(clean)) {
    pipeline = pipeline.grayscale().linear(1.12, -8);
    appliedSteps.push('فلتر أبيض وأسود سينمائي');
    gradeApplied = true;
  } else if (/كلاسيك|قديم|فينتاج|سيبيا|\b(vintage|retro|sepia)\b/i.test(clean)) {
    pipeline = pipeline.recomb([
      [0.393, 0.769, 0.189],
      [0.349, 0.686, 0.168],
      [0.272, 0.534, 0.131],
    ]).modulate({ brightness: 0.98, saturation: 0.92 });
    appliedSteps.push('طابع كلاسيكي دافئ');
    gradeApplied = true;
  } else if (/سايبربانك|نيون|\b(cyberpunk|neon)\b/i.test(clean)) {
    pipeline = pipeline.modulate({ saturation: 1.45, brightness: 0.96, hue: 14 }).linear(1.14, -10);
    appliedSteps.push('ألوان نيون سايبربانك');
    gradeApplied = true;
  } else if (/سينمائي|احترافي|\b(cinematic|film\s*look|hdr)\b/i.test(clean)) {
    pipeline = pipeline.modulate({ saturation: 1.16, brightness: 1.02 }).linear(1.14, -9).sharpen({ sigma: 0.8 });
    appliedSteps.push('تعديل ألوان سينمائي متوازن');
    gradeApplied = true;
  }

  if (/ليلي|مظلم|أغمق|اغمق|ظلام|\b(darker|darken|night\s*mood|low\s*key)\b/i.test(clean)) {
    pipeline = pipeline.modulate({ brightness: 0.74, saturation: 0.96 }).linear(1.08, -6);
    appliedSteps.push('تعتيم وإضاءة ليلية متوازنة');
    gradeApplied = true;
  } else if (/أفتح|افتح|سطوع|نورها|إضاءة\s*أعلى|اضاءة\s*اعلى|منور|\b(brighter|brighten|lighten|more\s*light|exposure)\b/i.test(clean)) {
    pipeline = pipeline.modulate({ brightness: 1.22, saturation: 1.04 });
    appliedSteps.push('رفع الإضاءة والسطوع بدون فقدان التفاصيل');
    gradeApplied = true;
  }

  if (/دافئ|دافئة|غروب|ذهبي|\b(warm|warmth|sunset|golden)\b/i.test(clean)) {
    pipeline = pipeline.tint({ r: 255, g: 224, b: 196 }).modulate({ saturation: 1.12 });
    appliedSteps.push('إضاءة دافئة ذهبية');
    gradeApplied = true;
  } else if (/بارد|ثلجي|\b(cool|cold\s*tone|icy)\b/i.test(clean)) {
    pipeline = pipeline.tint({ r: 204, g: 228, b: 255 }).modulate({ saturation: 1.08 });
    appliedSteps.push('تدرج لوني بارد');
    gradeApplied = true;
  }

  if (/ألوان\s*أقوى|تشبع|واضح\s*أكثر|\b(vivid|vibrant|saturate|pop)\b/i.test(clean)) {
    pipeline = pipeline.modulate({ saturation: 1.32 }).linear(1.06, -4);
    appliedSteps.push('تعزيز تشبع وحيوية الألوان');
    gradeApplied = true;
  }
  if (/تباين|\b(contrast)\b/i.test(clean)) {
    pipeline = pipeline.linear(1.22, -16);
    appliedSteps.push('تعزيز التباين');
    gradeApplied = true;
  }

  // 5. Quality enhancement / sharpen / HD upscale
  if (/حسن\s*الجودة|تحسين\s*الجودة|ارفع\s*الجودة|وضح|وضوح|حدة|حاده|حادة|\b(enhance|sharpen|crisp|hd|4k|upscale|improve\s*quality|deblur)\b/i.test(clean)) {
    const targetW = w < 1024 ? Math.min(2048, w * 2) : w;
    const targetH = h < 1024 ? Math.min(2048, h * 2) : h;
    pipeline = pipeline
      .resize(targetW, targetH, { kernel: sharp.kernel.lanczos3 })
      .sharpen({ sigma: 1.15, m1: 0.9, m2: 2.2 })
      .modulate({ saturation: 1.05, brightness: 1.02 });
    appliedSteps.push('تحسين الحدة والوضوح بدقة عالية (HD)');
    gradeApplied = true;
  }

  // 6. Geometry transforms (flip / mirror / rotate / zoom / square crop)
  if (/اقلب|اعكس|مرآة|مراة|\b(flip|mirror)\b/i.test(clean)) {
    pipeline = pipeline.flop();
    appliedSteps.push('عكس أفقي (مرآة)');
    gradeApplied = true;
  }
  if (/دور|لف\s*الصورة|\b(rotate)\b/i.test(clean)) {
    const degMatch = clean.match(/\b(90|180|270)\b/);
    const deg = degMatch ? Number(degMatch[1]) : 90;
    pipeline = pipeline.rotate(deg);
    appliedSteps.push(`تدوير ${deg}°`);
    gradeApplied = true;
  }
  if (/زووم|قرّب|قرب\s*الصورة|\b(zoom\s*in|crop\s*closer)\b/i.test(clean)) {
    const cw = Math.round(w * 0.72);
    const ch = Math.round(h * 0.72);
    pipeline = pipeline
      .extract({
        left: Math.round((w - cw) / 2),
        top: Math.round((h - ch) / 2),
        width: cw,
        height: ch,
      })
      .resize(w, h, { kernel: sharp.kernel.lanczos3 });
    appliedSteps.push('تقريب ناعم على منتصف الصورة');
    gradeApplied = true;
  }

  if (gradeApplied) {
    current = await pipeline.png().toBuffer();
  }

  const finalMeta = await sharp(current).metadata().catch(() => null);
  const fw = finalMeta?.width || w;
  const fh = finalMeta?.height || h;

  // 7. Vignette
  if (/فينيت|تعتيم\s*الأطراف|تعتيم\s*الاطراف|\b(vignette)\b/i.test(clean)) {
    current = await applyVignette(current, fw, fh);
    appliedSteps.push('تعتيم ناعم للأطراف (Vignette)');
  }

  // 8. Border / frame
  if (/إطار|اطار|برواز|\b(border|frame)\b/i.test(clean)) {
    const pad = Math.max(12, Math.round(Math.min(fw, fh) * 0.032));
    current = await sharp(current)
      .extend({
        top: pad,
        bottom: pad,
        left: pad,
        right: pad,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .png()
      .toBuffer();
    appliedSteps.push('إضافة إطار أنيق');
  }

  // 9. Clean text / watermark overlay
  const overlayText = extractOverlayText(clean);
  if (overlayText) {
    const m2 = await sharp(current).metadata().catch(() => null);
    current = await applyTextOverlay(current, m2?.width || fw, m2?.height || fh, overlayText, clean);
    appliedSteps.push(`إضافة نص "${overlayText}"`);
  }

  if (appliedSteps.length === 0) {
    return { matched: false };
  }

  return {
    matched: true,
    buffer: current,
    appliedSteps,
    hasTransparentBg,
  };
}

/**
 * Builds an ultra-strict detail-locking prompt for generative AI edits so the model preserves
 * the original face, identity, pose, lighting, clothing, and background verbatim except the requested edit.
 */
export function buildPrecisionEditPrompt(
  visionDescription: string,
  editInstruction: string,
  transparent = false
): string {
  const locked = visionDescription.trim().slice(0, 320);
  const bgClause = transparent
    ? ' Isolated cleanly on a pure flat solid background with crisp edges, zero shadows.'
    : '';
  return (
    `EXACT IMAGE EDIT — preserve every untouched detail verbatim: same subject identity, exact face structure, expression, pose, camera angle, framing, lighting direction, clothing folds, textures, and background layout. ` +
    `Original scene: ${locked}. ` +
    `APPLY ONLY THIS CHANGE: ${editInstruction.trim().slice(0, 140)}. ` +
    `Zero distortion, zero altered faces, ultra-sharp photorealistic continuity.${bgClause}`
  ).slice(0, 460);
}
