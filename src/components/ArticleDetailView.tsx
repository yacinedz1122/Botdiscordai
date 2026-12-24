import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  ImageOff,
  Link2,
  Play,
  Scale,
  ShieldCheck,
  Youtube,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_LABELS, formatLocalizedDate } from '../lib/formatters';
import {
  getArticleAnalysis,
  getArticleContent,
  getArticleSummary,
  getArticleTitle,
  getArticleVerificationReason,
  getArticleVideo,
} from '../lib/i18n';
import {
  buildArticleBlocksWithInlineSources,
  type InlineSegment,
} from '../lib/inlineSourceLinker';
import type { Article, Lang } from '../types';
import { ArticleCard } from './ArticleCard';
import { RichTextLinks } from './RichTextLinks';
import { VerificationBadge } from './VerificationBadge';

interface ArticleDetailViewProps {
  article: Article;
  related: Article[];
  lang: Lang;
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
  onAskAiAboutArticle: (title: string) => void;
}

export function ArticleDetailView({
  article,
  related,
  lang,
  onBack,
  onSelectArticle,
  onAskAiAboutArticle,
}: ArticleDetailViewProps) {
  const [imgError, setImgError] = useState(false);
  const [ytThumbError, setYtThumbError] = useState(false);
  const [videoOverrideLang, setVideoOverrideLang] = useState<Lang | null>(null);
  const [showVideoPlayer, setShowVideoPlayer] = useState(false);
  const [copiedShortLink, setCopiedShortLink] = useState(false);
  const [readProgress, setReadProgress] = useState(0);

  const isEn = lang === 'en';
  const shortUrl = article.short_code
    ? `${window.location.origin}/s/${article.short_code}`
    : `${window.location.origin}/article/${encodeURIComponent(article.slug)}`;

  useEffect(() => {
    setImgError(false);
    setYtThumbError(false);
    setVideoOverrideLang(null);
    setShowVideoPlayer(false);
    setCopiedShortLink(false);
    setReadProgress(0);
  }, [article.id, lang]);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        setReadProgress(0);
        return;
      }
      const pct = Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100));
      setReadProgress(pct);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const effectiveVideoLang = videoOverrideLang ?? lang;
  const activeVideo = getArticleVideo(article, effectiveVideoLang);
  const hasBothVideos = Boolean(
    article.youtube_video_ar &&
      article.youtube_video_en &&
      article.youtube_video_ar !== article.youtube_video_en
  );

  const categoryLabel = CATEGORY_LABELS[article.category]?.[lang] ?? article.category;
  const title = getArticleTitle(article, lang);
  const summary = getArticleSummary(article, lang);
  const content = getArticleContent(article, lang);
  const verificationReason = getArticleVerificationReason(article, lang);
  const aiAnalysis = getArticleAnalysis(article, lang);

  const readingMinutes = useMemo(() => {
    const words = `${summary} ${content} ${aiAnalysis}`.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 180));
  }, [summary, content, aiAnalysis]);

  const blocks = useMemo(
    () =>
      buildArticleBlocksWithInlineSources(
        content,
        article.source_links,
        article.fact_check_evidence,
        lang
      ),
    [content, article.source_links, article.fact_check_evidence, lang]
  );

  const renderInlineSegments = (segments: InlineSegment[]) =>
    segments.map((seg, segIdx) => {
      if (seg.type === 'text') {
        return <span key={segIdx}>{seg.text}</span>;
      }
      return (
        <a
          key={segIdx}
          href={seg.url}
          target="_blank"
          rel="noopener noreferrer"
          title={seg.url}
          className="inline font-bold bg-gradient-to-r from-[#00D2FF] via-[#815BFF] to-[#FF4FA3] bg-clip-text text-transparent hover:opacity-80 transition-opacity [box-decoration-break:clone]"
        >
          {seg.label}
        </a>
      );
    });

  const BackIcon = isEn ? ArrowLeft : ArrowRight;
  const ytThumbUrl = activeVideo.videoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(activeVideo.videoId)}/hqdefault.jpg`
    : '';

  return (
    <>
      {/* Subtle GTA VI Gradient Reading Progress Bar */}
      <div
        className="fixed top-16 inset-x-0 z-30 h-[2px] bg-white/5 pointer-events-none"
        aria-hidden="true"
      >
        <div
          className="h-full bg-gradient-to-r from-[#FF4FA3] via-[#A855F7] to-[#FB923C] transition-[width] duration-150"
          style={{ width: `${readProgress}%` }}
        />
      </div>

      <article className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {/* Top Breadcrumb & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <BackIcon className="w-4 h-4 text-[#FF4FA3]" aria-hidden="true" />
            <span>{isEn ? 'Back to Newsroom' : 'العودة إلى واجهة الأخبار'}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shortUrl);
                setCopiedShortLink(true);
                setTimeout(() => setCopiedShortLink(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 hover:text-sky-300 text-xs font-semibold transition-colors cursor-pointer"
              dir="ltr"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-mono">
                {article.short_code ? `/s/${article.short_code}` : '/article'}
              </span>
              {copiedShortLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onAskAiAboutArticle(title)}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-md bg-gradient-to-r from-[#FF4FA3]/20 via-purple-600/25 to-[#FB923C]/20 border border-purple-400/40 hover:border-[#FF4FA3]/60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Bot className="w-4 h-4 text-[#FF4FA3]" aria-hidden="true" />
              <span>{isEn ? 'Ask About This Story' : 'اسأل المحرر الذكي عن الخبر'}</span>
            </button>
          </div>
        </div>

        {/* Editorial Headline & Artwork Masthead */}
        <header className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-zinc-400 tabular-nums">
              <span className="font-bold bg-gradient-to-r from-[#FF4FA3] to-[#FB923C] bg-clip-text text-transparent">
                {categoryLabel}
              </span>
              <span aria-hidden="true">·</span>
              <time dateTime={article.published_at}>
                {formatLocalizedDate(article.published_at, lang)}
              </time>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-zinc-300">
                <Clock className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span>{isEn ? `${readingMinutes} min read` : `${readingMinutes} دقائق قراءة`}</span>
              </span>
            </div>

            <VerificationBadge status={article.verification_status} variant="panel" lang={lang} />
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-black text-white leading-[1.2] text-balance max-w-4xl">
            {title}
          </h1>

          <p className="text-base sm:text-xl text-zinc-300 leading-relaxed max-w-3xl font-normal">
            {summary}
          </p>

          <figure className="overflow-hidden rounded-xl bg-[#111115] border border-white/10 shadow-2xl shadow-black/50">
            <div className="relative aspect-[16/9] w-full bg-[#14141A]">
              {!imgError && article.image_url ? (
                <img
                  src={article.image_url}
                  alt={title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#14141A] text-zinc-500 p-8 gap-2">
                  <ImageOff className="w-10 h-10" aria-hidden="true" />
                  <span className="text-sm text-center max-w-md">{title}</span>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/50 to-transparent" />
            </div>
            <figcaption className="px-4 sm:px-5 py-2.5 border-t border-white/10 bg-[#0C0C10] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                <span>{article.image_license}</span>
              </span>
              <span className="text-zinc-500">{article.image_attribution}</span>
            </figcaption>
          </figure>
        </header>

        {/* Main Asymmetric Reading Canvas (7 cols Story / 5 cols Sticky Verification Desk) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Article Body & Media */}
          <div className="lg:col-span-7 space-y-8">
            {/* Editorial Body Prose (Sources woven inline with GTA 6 Blue-Pink gradient links) */}
            <div className="space-y-5 text-base sm:text-[17px] text-zinc-200 leading-[1.9] max-w-prose">
              {blocks.map((block, idx) => {
                if (block.type === 'heading') {
                  return (
                    <h2
                      key={idx}
                      className="text-xl sm:text-2xl font-extrabold text-white pt-4 pb-2 border-b border-white/10"
                    >
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === 'list') {
                  return (
                    <ul key={idx} className="space-y-3 py-1">
                      {block.items.map((itemSegments, itemIdx) => (
                        <li
                          key={itemIdx}
                          className="flex items-start gap-3 text-sm sm:text-base text-zinc-200 leading-relaxed"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#00D2FF] to-[#FF4FA3] mt-2.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{renderInlineSegments(itemSegments)}</span>
                        </li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p
                    key={idx}
                    className={
                      idx === 0
                        ? 'text-zinc-100 text-[17px] sm:text-[18px] leading-[1.9]'
                        : undefined
                    }
                  >
                    {renderInlineSegments(block.segments)}
                  </p>
                );
              })}
            </div>

            {/* AI Editorial Analysis Card with Vice Gradient Hairline */}
            {aiAnalysis && (
              <section className="overflow-hidden rounded-xl border border-white/10 bg-[#101016]">
                <div className="h-[2px] w-full bg-gradient-to-r from-[#FF4FA3] via-[#A855F7] to-[#FB923C]" />
                <div className="p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Bot className="w-4 h-4 text-[#FF4FA3]" aria-hidden="true" />
                      <span>
                        {isEn ? 'Editorial Context & Analysis' : 'تحليل وقراءة STAR VICE للخبر'}
                      </span>
                    </div>
                    <a
                      href={shortUrl}
                      className="text-xs font-bold bg-gradient-to-r from-[#00D2FF] via-[#815BFF] to-[#FF4FA3] bg-clip-text text-transparent hover:opacity-80 transition-opacity"
                    >
                      {isEn ? 'Short Link' : 'الرابط المختصر'}
                    </a>
                  </div>
                  <RichTextLinks
                    text={aiAnalysis}
                    variant="gta6"
                    className="text-sm sm:text-base text-zinc-300 leading-relaxed"
                  />
                </div>
              </section>
            )}

            {/* Embedded YouTube Breakdown with Actual Thumbnail Backdrop */}
            {activeVideo.videoId && (
              <section className="rounded-xl border border-white/10 bg-[#101016] overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-white/10 bg-[#14141C] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Youtube className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {effectiveVideoLang === 'en'
                          ? 'Related Video Coverage'
                          : 'تغطية مرئية مرتبطة بالخبر'}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">{activeVideo.title}</div>
                    </div>
                  </div>

                  {hasBothVideos && (
                    <div className="flex items-center gap-1 bg-black/40 p-1 rounded-md border border-white/10 shrink-0">
                      <button
                        type="button"
                        onClick={() => setVideoOverrideLang('ar')}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          effectiveVideoLang === 'ar'
                            ? 'bg-purple-600 text-white'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        عربي
                      </button>
                      <button
                        type="button"
                        onClick={() => setVideoOverrideLang('en')}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          effectiveVideoLang === 'en'
                            ? 'bg-purple-600 text-white'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        EN
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative aspect-video w-full bg-[#09090D] flex items-center justify-center overflow-hidden">
                  {showVideoPlayer ? (
                    <iframe
                      key={`${activeVideo.videoId}-${effectiveVideoLang}`}
                      src={`https://www.youtube-nocookie.com/embed/${activeVideo.videoId}?rel=0&autoplay=1`}
                      title={activeVideo.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowVideoPlayer(true)}
                      className="relative flex flex-col items-center justify-center gap-3 px-6 text-center cursor-pointer group w-full h-full"
                    >
                      {!ytThumbError && ytThumbUrl && (
                        <img
                          src={ytThumbUrl}
                          alt={activeVideo.title}
                          referrerPolicy="no-referrer"
                          onError={() => setYtThumbError(true)}
                          className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:opacity-60 group-hover:scale-[1.02] transition-all duration-300"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/35" />
                      <span className="relative z-10 w-16 h-16 rounded-full bg-gradient-to-r from-[#FF4FA3] via-[#A855F7] to-[#FB923C] text-white flex items-center justify-center shadow-xl shadow-black/60 group-hover:scale-105 transition-transform">
                        <Play className="w-7 h-7 fill-current ms-0.5" aria-hidden="true" />
                      </span>
                      <div className="relative z-10 space-y-1 max-w-md">
                        <div className="text-sm font-bold text-white line-clamp-2">
                          {activeVideo.title}
                        </div>
                        <div className="text-xs text-zinc-300">
                          {isEn ? 'Click to watch video' : 'اضغط لتشغيل الفيديو'}
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                <div className="px-4 sm:px-5 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                  <span>
                    {isEn
                      ? 'Embedded safely — starts only when clicked'
                      : 'لا يعمل الفيديو تلقائياً إلا عند الضغط'}
                  </span>
                  <a
                    href={`https://www.youtube.com/watch?v=${activeVideo.videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold bg-gradient-to-r from-[#00D2FF] via-[#815BFF] to-[#FF4FA3] bg-clip-text text-transparent whitespace-nowrap"
                  >
                    <span>{isEn ? 'Watch on YouTube' : 'فتح في يوتيوب'}</span>
                    <ExternalLink className="w-3 h-3 text-[#FF4FA3]" aria-hidden="true" />
                  </a>
                </div>
              </section>
            )}
          </div>

          {/* Sticky Fact-Check & Source Desk Sidebar */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
            <section
              aria-label="Fact Check Desk"
              className="rounded-xl border border-white/10 bg-[#101015] p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#FF4FA3]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-extrabold tracking-wider text-white uppercase" dir="ltr">
                    SOURCE VERIFICATION
                  </h2>
                </div>
                <VerificationBadge status={article.verification_status} lang={lang} />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-zinc-400">
                  {isEn ? 'Verification Rationale' : 'خلاصة التحقق والمصداقية'}
                </div>
                <RichTextLinks
                  text={verificationReason}
                  variant="gta6"
                  className="text-sm text-zinc-200 leading-relaxed"
                />
              </div>

              <dl className="divide-y divide-white/10 border-y border-white/10 text-xs tabular-nums">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="inline-flex items-center gap-1.5 text-zinc-400">
                    <Calendar className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                    <span>{isEn ? 'Published' : 'تاريخ النشر'}</span>
                  </dt>
                  <dd className="text-zinc-200 font-medium">
                    {formatLocalizedDate(article.published_at, lang)}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-400">{isEn ? 'Last Verified' : 'آخر تحقق'}</dt>
                  <dd className="text-zinc-200 font-medium">
                    {formatLocalizedDate(article.last_verified_at, lang)}
                  </dd>
                </div>
              </dl>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-zinc-400">
                  {isEn ? 'Reviewed Evidence' : 'الأدلة التي تم فحصها'}
                </div>

                {article.fact_check_evidence.length > 0 ? (
                  <ul className="divide-y divide-white/10">
                    {article.fact_check_evidence.map((ev, idx) => (
                      <li key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-white">{ev.sourceName}</div>
                            <div className="text-[11px] text-purple-300">{ev.sourceTier}</div>
                          </div>
                          <a
                            href={ev.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-md border border-white/10 text-zinc-300 hover:text-white hover:border-sky-400/50 transition-colors shrink-0"
                            title={isEn ? 'Open Source' : 'فتح المصدر'}
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{ev.claimChecked}</p>
                        <div className="text-xs font-medium text-emerald-300">{ev.verdict}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-zinc-400">
                    {isEn
                      ? 'Verified directly against official studio & gaming press disclosures.'
                      : 'تم اعتماد التصنيف وفق مراجعة المصادر الرسمية المسجلة.'}
                  </p>
                )}
              </div>
            </section>
          </aside>
        </div>

        {/* Related News Section */}
        {related.length > 0 && (
          <section className="pt-8 border-t border-white/10 space-y-6">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              {isEn ? 'Related Stories' : 'أخبار وتقارير ذات صلة'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
              {related.map((item) => (
                <ArticleCard key={item.id} article={item} lang={lang} onSelect={onSelectArticle} />
              ))}
            </div>
          </section>
        )}
      </article>
    </>
  );
}
