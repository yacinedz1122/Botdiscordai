import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CATEGORY_LABELS } from '../lib/formatters';
import type { ArticleCategory, Lang, VerificationStatus } from '../types';
import { RichTextLinks } from './RichTextLinks';
import { VerificationBadge } from './VerificationBadge';

interface MatchedArticle {
  id: number;
  slug: string;
  short_code?: string;
  title_ar: string;
  title_en?: string;
  verification_status: VerificationStatus;
  category: ArticleCategory;
}

interface PublishedArticleNotice {
  id: number;
  slug: string;
  short_code?: string;
  title_ar: string;
  title_en?: string;
  verification_status: VerificationStatus;
  category: ArticleCategory;
  image_url: string;
  youtube_video_ar?: string;
  youtube_video_en?: string;
}

interface Citation {
  url: string;
  title: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  publishDecision?: 'published' | 'already_covered' | 'reply_only';
  matchedArticles?: MatchedArticle[];
  publishedArticle?: PublishedArticleNotice | null;
  citations?: Citation[];
}

interface AiAssistantModalProps {
  open: boolean;
  lang: Lang;
  initialPrompt?: string;
  autoSubmitInitial?: boolean;
  onClose: () => void;
  onSelectArticle: (slug: string) => void;
  onArticlePublished: () => void;
}

const SUGGESTED_QUESTIONS: Record<Lang, string[]> = {
  ar: [
    'ما هي آخر الأخبار الرسمية المؤكدة عن GTA VI؟',
    'هل توجد نسخة بيتا متاحة لـ GTA VI على الحاسب الشخصي؟',
    'ما آخر تحديثات GTA Online الرسمية؟',
    'هل هناك إعلان رسمي عن Red Dead Redemption 3؟',
  ],
  en: [
    'What are the latest confirmed official updates on GTA VI?',
    'Is there a real GTA VI early PC beta download available?',
    'What is new in the latest official GTA Online update?',
    'Has Rockstar officially announced Red Dead Redemption 3?',
  ],
};

export function AiAssistantModal({
  open,
  lang,
  initialPrompt,
  autoSubmitInitial = false,
  onClose,
  onSelectArticle,
  onArticlePublished,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const OpenArrow = lang === 'en' ? ArrowRight : ArrowLeft;

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setError(null);
    const nextHistory = [...messages, { role: 'user' as const, content: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          lang,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json()) as {
        answer?: string;
        publishDecision?: 'published' | 'already_covered' | 'reply_only';
        matchedArticles?: MatchedArticle[];
        publishedArticle?: PublishedArticleNotice | null;
        citations?: Citation[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (lang === 'en'
              ? 'Unable to complete web verification right now.'
              : 'تعذر إتمام البحث والتحقق في هذه اللحظة.')
        );
      }

      if (data.publishDecision === 'published' && data.publishedArticle) {
        onArticlePublished();
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer || '',
          publishDecision: data.publishDecision,
          matchedArticles: data.matchedArticles || [],
          publishedArticle: data.publishedArticle || null,
          citations: data.citations || [],
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'An error occurred while searching.'
            : 'حدث خطأ أثناء البحث.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialPrompt) {
      if (autoSubmitInitial) {
        void sendQuestion(initialPrompt);
      } else {
        setInput(initialPrompt);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPrompt, autoSubmitInitial]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="STAR VICE AI"
    >
      <div className="w-full max-w-3xl h-[86vh] max-h-[780px] flex flex-col rounded-2xl border border-purple-500/35 bg-[#0D0A17] shadow-2xl shadow-purple-950/60 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#130E22] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-400/40 flex items-center justify-center text-purple-300">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {lang === 'en'
                  ? 'STAR VICE AI — News Verification & Research'
                  : 'باحث الأخبار والتحقق — STAR VICE AI'}
              </h2>
              <p className="text-xs text-slate-400">
                {lang === 'en'
                  ? 'Smart editor: replies directly to general questions, and publishes only genuinely new verified news or rumors'
                  : 'محرر ذكي: يرد عليك مباشرة في الأسئلة العامة، وينشر خبراً فقط عند وجود معلومة أو شائعة جديدة تستحق النشر'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
            aria-label={lang === 'en' ? 'Close' : 'إغلاق'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.length === 0 ? (
            <div className="py-8 space-y-6">
              <div className="text-center space-y-2 max-w-md mx-auto">
                <Search className="w-9 h-9 text-purple-400 mx-auto" />
                <h3 className="text-lg font-bold text-white">
                  {lang === 'en'
                    ? 'Search & Fact-Check Any Rockstar Topic'
                    : 'ابحث وتحقق من أي معلومة حول Rockstar'}
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {lang === 'en'
                    ? 'Every question triggers live web verification against Rockstar Games and Take-Two channels, clarifies whether claims are official or false, and publishes a bilingual post with YouTube breakdown videos.'
                    : 'عند طرح أي سؤال، يقوم المحرك بالبحث الحي في المصادر الرسمية والويب، ويشرح لك إن كانت المعلومة مؤكدة أم كاذبة، كما يضيف مقالاً مفحوصاً ثنائي اللغة مع فيديو شرح مباشرة.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_QUESTIONS[lang].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendQuestion(q)}
                    className={`${
                      lang === 'en' ? 'text-left' : 'text-right'
                    } p-3.5 rounded-xl border border-purple-500/20 hover:border-purple-400/50 bg-[#140F24] hover:bg-purple-600/15 text-xs sm:text-sm text-slate-200 transition-colors cursor-pointer`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col gap-3 ${
                  msg.role === 'user' ? 'items-start' : 'items-stretch'
                }`}
              >
                <div
                  className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-purple-600/30 border border-purple-500/45 text-white max-w-[85%] whitespace-pre-line'
                      : 'bg-[#140F24] border border-white/10 text-slate-200'
                  }`}
                >
                  {msg.role === 'user' ? (
                    msg.content
                  ) : (
                    <RichTextLinks
                      text={msg.content}
                      onNavigateInternal={(path) => {
                        onClose();
                        if (path.startsWith('/article/')) {
                          onSelectArticle(decodeURIComponent(path.slice('/article/'.length)));
                        } else {
                          window.location.href = path;
                        }
                      }}
                    />
                  )}
                </div>

                {/* Smart Decision Notice */}
                {msg.role === 'assistant' && msg.publishDecision === 'reply_only' && (
                  <div className="text-[11px] text-slate-400 px-1">
                    {lang === 'en'
                      ? 'Direct reply only — no new article was published.'
                      : 'إجابة مباشرة فقط — لم يتم نشر خبر جديد لأن السؤال عام أو محادثة.'}
                  </div>
                )}

                {msg.role === 'assistant' && msg.publishDecision === 'already_covered' && (
                  <div className="text-[11px] text-purple-300 px-1">
                    {lang === 'en'
                      ? 'Already covered in the archive — no duplicate post published.'
                      : 'هذا الموضوع موجود مسبقاً في الموقع — لم يُنشر مقال مكرر.'}
                  </div>
                )}

                {/* Newly Auto-Published Post Notification */}
                {msg.role === 'assistant' && msg.publishedArticle && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {lang === 'en'
                            ? 'New story verified and published automatically'
                            : 'خبر جديد: تم التحقق ونشره تلقائياً على الموقع'}
                        </span>
                      </div>
                      <VerificationBadge status={msg.publishedArticle.verification_status} lang={lang} />
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-white line-clamp-2">
                          {lang === 'en'
                            ? msg.publishedArticle.title_en || msg.publishedArticle.title_ar
                            : msg.publishedArticle.title_ar}
                        </div>
                        {msg.publishedArticle.short_code && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectArticle(msg.publishedArticle!.slug);
                            }}
                            className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer font-mono"
                            dir="ltr"
                          >
                            {`/s/${msg.publishedArticle.short_code}`}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectArticle(msg.publishedArticle!.slug);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-400/50 text-sky-300 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{lang === 'en' ? 'Read Full Story & Analysis' : 'اضغط لقراءة الخبر والتحليل الكامل'}</span>
                        <OpenArrow className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {msg.role === 'assistant' &&
                  msg.matchedArticles &&
                  msg.matchedArticles.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-400">
                        {lang === 'en' ? 'Related Archive Reports' : 'مقالات ذات صلة في الأرشيف'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.matchedArticles.slice(0, 4).map((art) => (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectArticle(art.slug);
                            }}
                            className={`${
                              lang === 'en' ? 'text-left' : 'text-right'
                            } p-3 rounded-lg border border-white/10 hover:border-purple-500/45 bg-white/[0.02] transition-colors space-y-1.5 cursor-pointer`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-purple-300">
                              <span>{CATEGORY_LABELS[art.category]?.[lang]}</span>
                              <VerificationBadge status={art.verification_status} lang={lang} />
                            </div>
                            <div className="text-xs font-semibold text-white line-clamp-2">
                              {lang === 'en' ? art.title_en || art.title_ar : art.title_ar}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-400">
                      {lang === 'en' ? 'Original Web Sources' : 'المصادر الأصلية من الويب'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {msg.citations.slice(0, 5).map((c, cIdx) => (
                        <a
                          key={cIdx}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:border-purple-400/50 bg-white/[0.03] text-xs text-purple-200 transition-colors"
                        >
                          <span className="truncate max-w-[200px]">{c.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex items-center gap-2.5 text-sm text-purple-300 py-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {lang === 'en'
                  ? 'Searching the web, checking official sources, and preparing post & videos...'
                  : 'جاري البحث في الويب، التحقق من المصادر، وتجهيز المنشور والفيديو...'}
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-white/10 bg-[#100C1B] flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Ask anything — replies directly or publishes if it is a new story...'
                : 'اكتب سؤالك — يرد عليك مباشرة أو ينشر خبراً إذا كانت معلومة جديدة...'
            }
            className="flex-1 rounded-xl border border-white/15 bg-[#07060D] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{lang === 'en' ? 'Send' : 'إرسال'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
