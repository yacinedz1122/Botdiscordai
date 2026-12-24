import type { ArticleCategory, Lang, VerificationStatus } from '../types';

export const CATEGORY_LABELS: Record<ArticleCategory, { ar: string; en: string }> = {
  gaming_news: { ar: 'أخبار الألعاب', en: 'Gaming News' },
  gta_vi: { ar: 'GTA VI', en: 'GTA VI' },
  gta_online: { ar: 'GTA Online', en: 'GTA Online' },
  red_dead: { ar: 'Red Dead', en: 'Red Dead' },
  rockstar_updates: { ar: 'روكستار', en: 'Rockstar' },
  rumors_leaks: { ar: 'الشائعات', en: 'Fact Checks' },
};

export const VERIFICATION_META: Record<
  VerificationStatus,
  {
    code: string;
    labelAr: string;
    labelEn: string;
    textClass: string;
    accentLineClass: string;
    surfaceClass: string;
  }
> = {
  OFFICIAL: {
    code: 'OFFICIAL',
    labelAr: 'مؤكد رسمياً',
    labelEn: 'Confirmed Official',
    textClass: 'text-emerald-400',
    accentLineClass: 'border-emerald-500/40',
    surfaceClass: 'bg-emerald-950/35 border-emerald-500/30',
  },
  UNCONFIRMED: {
    code: 'UNCONFIRMED',
    labelAr: 'غير مؤكد',
    labelEn: 'Unconfirmed',
    textClass: 'text-amber-400',
    accentLineClass: 'border-amber-500/40',
    surfaceClass: 'bg-amber-950/35 border-amber-500/30',
  },
  FALSE_MISLEADING: {
    code: 'FALSE / MISLEADING',
    labelAr: 'زائف / مضلل',
    labelEn: 'False / Misleading',
    textClass: 'text-rose-400',
    accentLineClass: 'border-rose-500/40',
    surfaceClass: 'bg-rose-950/35 border-rose-500/30',
  },
};

export function formatLocalizedDate(iso: string | null | undefined, lang: Lang = 'ar'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatArabicDate(iso: string | null | undefined): string {
  return formatLocalizedDate(iso, 'ar');
}

export function formatShortDate(iso: string | null | undefined, lang: Lang = 'ar'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function estimateReadMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}
