import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_LABELS, formatShortDate } from '../lib/formatters';
import { getArticleSummary, getArticleTitle } from '../lib/i18n';
import type { Article, Lang, VerificationStatus } from '../types';

export type ArticleCardVariant = 'featured' | 'row' | 'compact';

interface ArticleCardProps {
  article: Article;
  lang: Lang;
  onSelect: (slug: string) => void;
  variant?: ArticleCardVariant;
  indexNumber?: number;
}

const SIMPLE_STATUS_TEXT: Record<VerificationStatus, { ar: string; en: string; cls: string }> = {
  OFFICIAL: { ar: 'رسمي', en: 'Official', cls: 'text-emerald-400' },
  UNCONFIRMED: { ar: 'غير مؤكد', en: 'Unconfirmed', cls: 'text-amber-400' },
  FALSE_MISLEADING: { ar: 'مضلل', en: 'Misleading', cls: 'text-rose-400' },
};

function Thumbnail({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);

  if (imgError || !src) {
    return (
      <div
        className={`flex items-center justify-center bg-[#141418] text-zinc-500 ${className}`}
      >
        <ImageOff className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setImgError(true)}
      className={`object-cover transition-transform duration-300 group-hover:scale-[1.03] ${className}`}
    />
  );
}

export function ArticleCard({
  article,
  lang,
  onSelect,
  variant = 'featured',
  indexNumber,
}: ArticleCardProps) {
  const categoryLabel = CATEGORY_LABELS[article.category]?.[lang] ?? article.category;
  const title = getArticleTitle(article, lang);
  const summary = getArticleSummary(article, lang);
  const statusInfo =
    SIMPLE_STATUS_TEXT[article.verification_status] ?? SIMPLE_STATUS_TEXT.UNCONFIRMED;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(article.slug);
    }
  };

  if (variant === 'compact') {
    return (
      <article
        onClick={() => onSelect(article.slug)}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="group flex items-start gap-3.5 py-3.5 border-b border-white/10 last:border-b-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-purple-500"
      >
        {typeof indexNumber === 'number' && (
          <span className="font-mono text-xs font-bold text-zinc-500 group-hover:text-[#FF4FA3] tabular-nums pt-0.5 shrink-0 transition-colors">
            {String(indexNumber).padStart(2, '0')}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="font-semibold text-[#FF6DB6] truncate">{categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={article.published_at} className="tabular-nums shrink-0">
              {formatShortDate(article.published_at, lang)}
            </time>
          </div>
          <h3 className="text-sm font-bold text-zinc-100 leading-snug line-clamp-2 group-hover:text-white transition-colors">
            {title}
          </h3>
        </div>
        <div className="relative w-24 aspect-video shrink-0 overflow-hidden rounded bg-[#141418] ring-1 ring-white/10">
          <Thumbnail src={article.image_url} alt={title} className="w-full h-full" />
        </div>
      </article>
    );
  }

  if (variant === 'row') {
    return (
      <article
        onClick={() => onSelect(article.slug)}
        role="button"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="group flex flex-col sm:flex-row items-stretch sm:items-start gap-4 sm:gap-6 py-6 border-b border-white/10 cursor-pointer focus-visible:outline-2 focus-visible:outline-purple-500"
      >
        <div className="relative w-full sm:w-56 md:w-64 aspect-video shrink-0 overflow-hidden rounded-lg bg-[#141418] ring-1 ring-white/10">
          <Thumbnail src={article.image_url} alt={title} className="w-full h-full" />
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="font-semibold text-[#FF6DB6]">{categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={article.published_at} className="tabular-nums">
              {formatShortDate(article.published_at, lang)}
            </time>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${statusInfo.cls}`}>
              {lang === 'en' ? statusInfo.en : statusInfo.ar}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-white leading-snug text-balance group-hover:text-[#FF9AD0] transition-colors">
            {title}
          </h3>
          <p className="text-sm text-zinc-400 leading-relaxed line-clamp-2">
            {summary}
          </p>
        </div>
      </article>
    );
  }

  // Default: borderless Newswire 'featured' editorial tile
  return (
    <article
      onClick={() => onSelect(article.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="group flex flex-col gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-purple-500"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[#141418] ring-1 ring-white/10">
        <Thumbnail src={article.image_url} alt={title} className="w-full h-full" />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="font-semibold text-[#FF6DB6] truncate">{categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={article.published_at} className="tabular-nums shrink-0">
            {formatShortDate(article.published_at, lang)}
          </time>
          <span aria-hidden="true">·</span>
          <span className={`font-medium shrink-0 ${statusInfo.cls}`}>
            {lang === 'en' ? statusInfo.en : statusInfo.ar}
          </span>
        </div>

        <h3 className="text-base sm:text-lg font-bold text-white leading-snug text-balance group-hover:text-[#FF9AD0] transition-colors line-clamp-2">
          {title}
        </h3>

        <p className="text-sm text-zinc-400 leading-relaxed line-clamp-2">
          {summary}
        </p>
      </div>
    </article>
  );
}
