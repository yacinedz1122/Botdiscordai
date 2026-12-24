import { CheckCircle2, ExternalLink, Mail, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Lang, SourceItem } from '../types';

interface AboutViewProps {
  sources: SourceItem[];
  lang: Lang;
  onNavigateContact: () => void;
}

export function AboutView({ sources, lang, onNavigateContact }: AboutViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <header className="space-y-4">
        <div className="font-display text-xs tracking-widest text-purple-400 uppercase" dir="ltr">
          ABOUT STAR VICE · THE FUTURE OF ROCKSTAR NEWS
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white text-balance">
          {lang === 'en'
            ? 'AI-Powered News & Fact-Check Intelligence for Rockstar Games'
            : 'منظومة الصحافة الذكية المتخصصة في عالم Rockstar Games'}
        </h1>
        <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl">
          {lang === 'en'
            ? 'STAR VICE pairs disciplined editorial journalism with automated live web verification to deliver accurate, source-backed coverage of Grand Theft Auto VI, GTA Online, Red Dead Redemption, and official Rockstar announcements.'
            : 'تجمع منصة STAR VICE بين التحرير الإخباري العربي الرصين ومحرك البحث والتحقق الآلي عبر الذكاء الاصطناعي، لتقديم تغطية دقيقة ومفحوصة لأخبار Grand Theft Auto VI وGTA Online وRed Dead Redemption وإعلانات Rockstar Games الرسمية.'}
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl border border-white/10 bg-[#0E0E17] p-6 space-y-3">
          <div className="text-sm font-bold text-purple-300">
            {lang === 'en' ? '01. Autonomous Server Monitoring' : '01. الرصد المستمر على الخادم'}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {lang === 'en'
              ? 'Server-side background jobs monitor official channels and industry developments continuously even when no visitors are online.'
              : 'تعمل مهام المراقبة المجدولة على الخادم باستمرار لفحص المصادر الأولية والتغطيات الجديدة دون انقطاع حتى عند إغلاق الزوار للمتصفح.'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0E0E17] p-6 space-y-3">
          <div className="text-sm font-bold text-purple-300">
            {lang === 'en' ? '02. Strict Source Verification' : '02. التحقق الصارم من المصادر'}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {lang === 'en'
              ? 'Stories receive the OFFICIAL label only when confirmed directly by Rockstar Games, Rockstar Newswire, verified accounts, or Take-Two Interactive.'
              : 'لا تُمنح صفة OFFICIAL لأي خبر إلا عند تأكيده مباشرة من موقع Rockstar Games أو Rockstar Newswire أو الحسابات الموثقة أو بيانات Take-Two Interactive.'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0E0E17] p-6 space-y-3">
          <div className="text-sm font-bold text-purple-300">
            {lang === 'en' ? '03. Transparent AI Fact Check' : '03. شفافية قسم AI FACT CHECK'}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {lang === 'en'
              ? 'Every report includes an AI FACT CHECK dossier showing exact citations, bilingual video breakdowns, and the latest verification timestamp.'
              : 'يُرفق كل مقال بجدول أدلة واضح يشرح سبب تصنيف الخبر مع روابط المصادر الأصلية وفيديو شرح باللغة المختارة وتاريخ آخر عملية تحقق.'}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#0E0E17] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-purple-400" />
            <h2 className="text-xl font-bold text-white">
              {lang === 'en'
                ? 'Priority Primary & Monitored Sources'
                : 'المصادر ذات الأولوية المعتمدة في الفحص'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onNavigateContact}
            className="text-xs sm:text-sm text-purple-300 hover:text-purple-200 cursor-pointer"
          >
            {lang === 'en' ? 'Submit a Tip or Source →' : 'إرسال ملاحظة أو مصدر ←'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sources.map((src) => (
            <a
              key={src.id}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 p-4 rounded-xl border border-white/10 hover:border-purple-500/40 bg-white/[0.02] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{src.name}</div>
                <div className="text-xs text-slate-400 font-mono truncate" dir="ltr">
                  Tier {src.priority_tier} · {src.domain}
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-purple-300 shrink-0" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ContactView({ lang }: { lang: Lang }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const data = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok) {
        throw new Error(
          data.error || (lang === 'en' ? 'Failed to send message.' : 'تعذر إرسال الرسالة.')
        );
      }
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'An error occurred while sending.'
            : 'حدث خطأ أثناء الإرسال.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <header className="space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-purple-400">
          <Mail className="w-4 h-4" />
          <span className="font-display tracking-wider" dir="ltr">
            CONTACT EDITORIAL DESK
          </span>
        </div>
        <h1 className="text-3xl font-extrabold text-white">
          {lang === 'en' ? 'Contact STAR VICE Editorial Desk' : 'تواصل مع هيئة تحرير STAR VICE'}
        </h1>
        <p className="text-sm sm:text-base text-slate-300">
          {lang === 'en'
            ? 'Submit editorial corrections, official source recommendations, or press inquiries.'
            : 'لإرسال التصحيحات التحريرية، أو الإبلاغ عن مصدر رسمي جديد، أو الاستفسارات الصحفية والتقنية.'}
        </p>
      </header>

      {submitted ? (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-8 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <h2 className="text-xl font-bold text-white">
            {lang === 'en' ? 'Message Received Successfully' : 'تم استلام رسالتك بنجاح'}
          </h2>
          <p className="text-sm text-slate-300">
            {lang === 'en'
              ? 'Thank you for contacting STAR VICE. Our editorial team will review it in the admin inbox.'
              : 'شكراً لتواصلك مع STAR VICE. ستصل رسالتك مباشرة إلى لوحة الإدارة للمراجعة.'}
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="px-5 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold cursor-pointer"
          >
            {lang === 'en' ? 'Send Another Message' : 'إرسال رسالة أخرى'}
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/10 bg-[#0E0E17] p-6 sm:p-8 space-y-5"
        >
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {lang === 'en' ? 'Full Name' : 'الاسم الكامل'}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Alex Mercer' : 'مثال: أحمد المنصور'}
                className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {lang === 'en' ? 'Email Address' : 'البريد الإلكتروني'}
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
                className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-300">
              {lang === 'en' ? 'Subject' : 'موضوع الرسالة'}
            </span>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={
                lang === 'en'
                  ? 'Article correction / Source suggestion / Press inquiry'
                  : 'تصحيح خبر / اقتراح مصدر / استفسار عام'
              }
              className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-300">
              {lang === 'en' ? 'Message Details' : 'تفاصيل الرسالة'}
            </span>
            <textarea
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={lang === 'en' ? 'Write your message here...' : 'اكتب رسالتك هنا...'}
              className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-6 py-3 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting
              ? lang === 'en'
                ? 'Sending...'
                : 'جاري الإرسال...'
              : lang === 'en'
                ? 'Send Message'
                : 'إرسال الرسالة'}
          </button>
        </form>
      )}
    </div>
  );
}
