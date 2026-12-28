export type PsTool =
  | 'select'
  | 'text'
  | 'brush'
  | 'eraser'
  | 'shape'
  | 'wand'
  | 'eyedropper';

export type PsBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export type PsShapeType = 'rect' | 'circle' | 'arrow' | 'badge' | 'line';

export interface PsLayerFilters {
  brightness: number; // 0..200 (100 default)
  contrast: number; // 0..200 (100 default)
  saturate: number; // 0..250 (100 default)
  hueRotate: number; // -180..180
  blur: number; // 0..24 px
  grayscale: number; // 0..100
  sepia: number; // 0..100
  invert: number; // 0..100
}

export interface PsLayer {
  id: string;
  name: string;
  type: 'image' | 'text' | 'shape' | 'paint';
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: PsBlendMode;
  x: number; // center X in canvas px
  y: number; // center Y in canvas px
  width: number;
  height: number;
  rotation: number; // degrees
  flipX?: boolean;
  flipY?: boolean;
  filters: PsLayerFilters;
  // Image / Paint layer data
  src?: string;
  // Text layer properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  align?: 'left' | 'center' | 'right';
  dir?: 'rtl' | 'ltr';
  lineHeight?: number;
  letterSpacing?: number;
  // Shape layer properties
  shape?: PsShapeType;
  fillColor?: string;
  fillGradientEnd?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
}

export interface PsDocument {
  id?: string;
  title: string;
  width: number;
  height: number;
  isThumbnail: boolean;
  bgType: 'transparent' | 'solid' | 'gradient';
  bgColor: string;
  bgGradientEnd: string;
  bgGradientAngle: number;
  vignette: number; // 0..1
  layers: PsLayer[];
}

export interface FontCatalogItem {
  family: string;
  category: string;
  lang: 'ar' | 'en' | 'both';
  weights: string;
}

export interface CustomFontItem {
  family: string;
  weights: string;
  css_url: string;
  source: string;
}

export const DEFAULT_FILTERS: PsLayerFilters = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  hueRotate: 0,
  blur: 0,
  grayscale: 0,
  sepia: 0,
  invert: 0,
};

export const BLEND_MODES: Array<{ value: PsBlendMode; label: string }> = [
  { value: 'source-over', label: 'عادي (Normal)' },
  { value: 'multiply', label: 'ضرب (Multiply)' },
  { value: 'screen', label: 'شاشة (Screen)' },
  { value: 'overlay', label: 'تراكب (Overlay)' },
  { value: 'soft-light', label: 'ضوء ناعم (Soft Light)' },
  { value: 'hard-light', label: 'ضوء حاد (Hard Light)' },
  { value: 'darken', label: 'تغميق (Darken)' },
  { value: 'lighten', label: 'تفتيح (Lighten)' },
  { value: 'color-dodge', label: 'تفتيح لوني (Color Dodge)' },
  { value: 'color-burn', label: 'حرق لوني (Color Burn)' },
  { value: 'difference', label: 'فرق (Difference)' },
  { value: 'exclusion', label: 'استبعاد (Exclusion)' },
  { value: 'hue', label: 'درجة اللون (Hue)' },
  { value: 'saturation', label: 'تشبع (Saturation)' },
  { value: 'color', label: 'لون (Color)' },
  { value: 'luminosity', label: 'إضاءة (Luminosity)' },
];

export const CANVAS_PRESETS: Array<{ label: string; width: number; height: number; isThumb: boolean }> = [
  { label: 'صورة مصغرة YouTube (1280×720)', width: 1280, height: 720, isThumb: true },
  { label: 'صورة مصغرة Full HD (1920×1080)', width: 1920, height: 1080, isThumb: true },
  { label: 'منشور Instagram (1080×1080)', width: 1080, height: 1080, isThumb: false },
  { label: 'ستوري / ريلز (1080×1920)', width: 1080, height: 1920, isThumb: false },
  { label: 'غلاف X / Twitter (1500×500)', width: 1500, height: 500, isThumb: false },
  { label: 'بنر Discord (960×540)', width: 960, height: 540, isThumb: false },
  { label: 'بوستر A4 رقمي (1240×1754)', width: 1240, height: 1754, isThumb: false },
  { label: 'أيقونة / شعار (512×512)', width: 512, height: 512, isThumb: false },
];

export const EXPORT_FORMATS: Array<{ id: string; ext: string; label: string; note: string }> = [
  { id: 'png', ext: '.png', label: 'PNG', note: 'شفافية كاملة وجودة عالية' },
  { id: 'jpg', ext: '.jpg', label: 'JPG', note: 'خفيف ومثالي للنشر السريع' },
  { id: 'webp', ext: '.webp', label: 'WEBP', note: 'حديث وأصغر حجماً للويب' },
  { id: 'avif', ext: '.avif', label: 'AVIF', note: 'ضغط متقدم بجودة فائقة' },
  { id: 'psd', ext: '.psd', label: 'PSD', note: 'ملف Adobe Photoshop حقيقي' },
  { id: 'pdf', ext: '.pdf', label: 'PDF', note: 'مستند طباعة وعرض احترافي' },
  { id: 'svg', ext: '.svg', label: 'SVG', note: 'فيكتور قياسي قابل للتكبير' },
  { id: 'tiff', ext: '.tiff', label: 'TIFF', note: 'جودة طباعة غير مضغوطة' },
  { id: 'gif', ext: '.gif', label: 'GIF', note: 'صورة ويب قياسية' },
  { id: 'bmp', ext: '.bmp', label: 'BMP', note: 'Bitmap 32-bit خام' },
  { id: 'tga', ext: '.tga', label: 'TGA', note: 'خامة محركات الألعاب RGBA' },
  { id: 'ico', ext: '.ico', label: 'ICO', note: 'أيقونة ويندوز / متصفح متعددة الأحجام' },
  { id: 'zip', ext: '.zip', label: 'ZIP Bundle', note: 'حزمة PNG+JPG+WEBP+PSD+SVG+مشروع' },
  { id: 'tiroproj', ext: '.tiroproj', label: 'Project', note: 'ملف مشروع طبقات قابل لإعادة الفتح' },
];

export interface ThumbnailTemplate {
  id: string;
  labelAr: string;
  subtitleAr: string;
  bgColor: string;
  bgGradientEnd: string;
  bgGradientAngle: number;
  vignette: number;
  layers: Array<Omit<PsLayer, 'id'>>;
}

export const THUMBNAIL_TEMPLATES: ThumbnailTemplate[] = [
  {
    id: 'gaming_vice',
    labelAr: 'جيمنج نيون / GTA',
    subtitleAr: 'عنوان ضخم بحدود سوداء وتوهج نيون',
    bgColor: '#120526',
    bgGradientEnd: '#db2777',
    bgGradientAngle: 135,
    vignette: 0.45,
    layers: [
      {
        name: 'شارة حصرية',
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 1020,
        y: 120,
        width: 260,
        height: 68,
        rotation: -4,
        filters: { ...DEFAULT_FILTERS },
        shape: 'badge',
        fillColor: '#f59e0b',
        fillGradientEnd: '#ea580c',
        borderColor: '#ffffff',
        borderWidth: 4,
        borderRadius: 16,
      },
      {
        name: 'نص الشارة',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 1020,
        y: 120,
        width: 240,
        height: 54,
        rotation: -4,
        filters: { ...DEFAULT_FILTERS },
        text: 'حصري 2026!',
        fontFamily: 'Lalezar',
        fontSize: 40,
        fontWeight: '400',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 4,
        shadowColor: '#000000',
        shadowBlur: 12,
        shadowOffsetX: 2,
        shadowOffsetY: 3,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.1,
        letterSpacing: 0,
      },
      {
        name: 'العنوان الرئيسي',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 640,
        y: 350,
        width: 1040,
        height: 170,
        rotation: -2,
        filters: { ...DEFAULT_FILTERS },
        text: 'أضخم تسريب في التاريخ!',
        fontFamily: 'Lalezar',
        fontSize: 118,
        fontWeight: '400',
        color: '#fde047',
        strokeColor: '#09090b',
        strokeWidth: 16,
        shadowColor: '#ec4899',
        shadowBlur: 36,
        shadowOffsetX: 0,
        shadowOffsetY: 10,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.08,
        letterSpacing: 0,
      },
      {
        name: 'العنوان الفرعي',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 640,
        y: 520,
        width: 900,
        height: 90,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        text: 'كل التفاصيل المخفية أمامك الآن',
        fontFamily: 'Cairo',
        fontSize: 54,
        fontWeight: '900',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 9,
        shadowColor: '#000000',
        shadowBlur: 22,
        shadowOffsetX: 0,
        shadowOffsetY: 6,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.2,
        letterSpacing: 0,
      },
    ],
  },
  {
    id: 'reaction_bold',
    labelAr: 'ريأكشن وصدمة',
    subtitleAr: 'سهم أحمر لافت وألوان متباينة',
    bgColor: '#090d16',
    bgGradientEnd: '#1d4ed8',
    bgGradientAngle: 120,
    vignette: 0.5,
    layers: [
      {
        name: 'سهم توجيه',
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 880,
        y: 360,
        width: 240,
        height: 110,
        rotation: -20,
        filters: { ...DEFAULT_FILTERS },
        shape: 'arrow',
        fillColor: '#ef4444',
        borderColor: '#ffffff',
        borderWidth: 6,
      },
      {
        name: 'عنوان صادم',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 420,
        y: 330,
        width: 720,
        height: 220,
        rotation: -3,
        filters: { ...DEFAULT_FILTERS },
        text: 'مستحيل!\nشوف شو صار',
        fontFamily: 'Cairo',
        fontSize: 102,
        fontWeight: '900',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 14,
        shadowColor: '#ef4444',
        shadowBlur: 32,
        shadowOffsetX: 0,
        shadowOffsetY: 8,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.12,
        letterSpacing: 0,
      },
    ],
  },
  {
    id: 'tech_clean',
    labelAr: 'تقني وشروحات',
    subtitleAr: 'أسلوب نظيف، حديث، وعالي الوضوح',
    bgColor: '#06111c',
    bgGradientEnd: '#0f766e',
    bgGradientAngle: 150,
    vignette: 0.35,
    layers: [
      {
        name: 'شريط خلفي للنص',
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 0.92,
        blendMode: 'source-over',
        x: 640,
        y: 350,
        width: 820,
        height: 185,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        shape: 'rect',
        fillColor: '#0f172a',
        borderColor: '#2dd4bf',
        borderWidth: 4,
        borderRadius: 24,
      },
      {
        name: 'عنوان الشرح',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 640,
        y: 350,
        width: 760,
        height: 140,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        text: 'تعلم الفوتوشوب في 10 دقائق',
        fontFamily: 'Tajawal',
        fontSize: 72,
        fontWeight: '900',
        color: '#5eead4',
        strokeColor: '#020617',
        strokeWidth: 6,
        shadowColor: '#000000',
        shadowBlur: 18,
        shadowOffsetX: 0,
        shadowOffsetY: 6,
        align: 'center',
        dir: 'rtl',
        lineHeight: 1.15,
        letterSpacing: 0,
      },
    ],
  },
  {
    id: 'versus_battle',
    labelAr: 'مقارنة VS',
    subtitleAr: 'انقسام لوني قوي للمقارنات والتحديات',
    bgColor: '#7f1d1d',
    bgGradientEnd: '#1e3a8a',
    bgGradientAngle: 90,
    vignette: 0.4,
    layers: [
      {
        name: 'دائرة VS',
        type: 'shape',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 640,
        y: 360,
        width: 190,
        height: 190,
        rotation: 0,
        filters: { ...DEFAULT_FILTERS },
        shape: 'circle',
        fillColor: '#f59e0b',
        fillGradientEnd: '#b45309',
        borderColor: '#ffffff',
        borderWidth: 8,
      },
      {
        name: 'نص VS',
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 640,
        y: 360,
        width: 180,
        height: 110,
        rotation: -5,
        filters: { ...DEFAULT_FILTERS },
        text: 'VS',
        fontFamily: 'Anton',
        fontSize: 100,
        fontWeight: '400',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 10,
        shadowColor: '#000000',
        shadowBlur: 16,
        shadowOffsetX: 0,
        shadowOffsetY: 6,
        align: 'center',
        dir: 'ltr',
        lineHeight: 1,
        letterSpacing: 2,
      },
    ],
  },
];

export function makeLayerId(prefix = 'lyr'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function buildCssFilter(f: PsLayerFilters): string {
  const parts: string[] = [];
  if (f.brightness !== 100) parts.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) parts.push(`contrast(${f.contrast}%)`);
  if (f.saturate !== 100) parts.push(`saturate(${f.saturate}%)`);
  if (f.hueRotate !== 0) parts.push(`hue-rotate(${f.hueRotate}deg)`);
  if (f.blur > 0) parts.push(`blur(${f.blur}px)`);
  if (f.grayscale > 0) parts.push(`grayscale(${f.grayscale}%)`);
  if (f.sepia > 0) parts.push(`sepia(${f.sepia}%)`);
  if (f.invert > 0) parts.push(`invert(${f.invert}%)`);
  return parts.length ? parts.join(' ') : 'none';
}

export function injectGoogleFontLink(family: string, weights = '400;700', explicitCssUrl?: string): void {
  if (typeof document === 'undefined' || !family) return;
  const id = `tiro-font-${family.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  if (document.getElementById(id)) return;
  const cleanFamily = family.trim().replace(/\s+/g, '+');
  const wList = weights
    .split(/[;,]/)
    .map((w) => Number(w.trim()))
    .filter((n) => Number.isFinite(n) && n >= 100 && n <= 900)
    .sort((a, b) => a - b);
  const href =
    explicitCssUrl ||
    (wList.length > 1
      ? `https://fonts.googleapis.com/css2?family=${cleanFamily}:wght@${wList.join(';')}&display=swap`
      : `https://fonts.googleapis.com/css2?family=${cleanFamily}&display=swap`);
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}
