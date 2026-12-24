import { ArrowLeft, ArrowRight, Languages } from 'lucide-react';
import { motion } from 'motion/react';
import { formatShortDate } from '../lib/formatters';
import type { Lang, SiteStats } from '../types';

interface ClassicWelcomeGateProps {
  lang: Lang;
  stats: SiteStats | null;
  onToggleLang: () => void;
  onEnter: (route?: 'home' | 'latest') => void;
}

export function ClassicWelcomeGate({
  lang,
  stats,
  onToggleLang,
  onEnter,
}: ClassicWelcomeGateProps) {
  const isEn = lang === 'en';
  const EnterArrow = isEn ? ArrowRight : ArrowLeft;
  const checkedRumors = (stats?.unconfirmedCount ?? 0) + (stats?.falseCount ?? 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#08070C] text-slate-100">
      {/* Classic Top Hairline Bar */}
      <div className="border-b border-white/15">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-3 font-serif tracking-wide">
            <span className="text-slate-200 font-bold" dir="ltr">
              STAR VICE
            </span>
            <span aria-hidden="true">·</span>
            <span>{isEn ? 'EST. 2022 ARCHIVE' : 'أرشيف منذ سبتمبر 2022'}</span>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/15 hover:border-purple-400/60 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
            <span>{isEn ? 'عربي' : 'EN'}</span>
          </button>
        </div>
      </div>

      {/* Centered Classic Broadsheet Masthead */}
      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="w-full max-w-4xl border border-white/15 bg-[#0D0B14] px-8 py-12 sm:px-14 sm:py-16 space-y-10"
        >
          {/* Double Classic Editorial Rule */}
          <div className="text-center space-y-5">
            <div className="border-y border-white/15 py-2 text-[11px] tracking-[0.28em] uppercase text-purple-300 font-display" dir="ltr">
              THE FUTURE OF ROCKSTAR NEWS
            </div>

            <div className="space-y-3">
              <h1
                className="font-serif text-5xl sm:text-7xl font-bold tracking-wider text-white"
                dir="ltr"
              >
                STAR <span className="text-purple-400">VICE</span>
              </h1>
              <p className="font-serif text-lg sm:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed">
                {isEn
                  ? 'A calm, independent gaming magazine covering PlayStation, Xbox, PC, Nintendo, and Rockstar Games — verified from trusted sources with an archive going back to September 2022.'
                  : 'مجلة ألعاب مستقلة وبسيطة تغطي أخبار PlayStation وXbox وPC وNintendo وألعاب Rockstar Games — بتحقق واضح من المصادر الرسمية وأرشيف يمتد من 2022 حتى اليوم.'}
              </p>
            </div>
          </div>

          {/* Real Live Site Stats Ledger */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-white/15 divide-y sm:divide-y-0 divide-x-0 sm:divide-x divide-white/15" dir={isEn ? 'ltr' : 'rtl'}>
            <div className="py-6 px-4 text-center space-y-1.5">
              <div className="font-serif text-3xl sm:text-4xl font-bold text-white tabular-nums">
                {stats ? stats.totalArticles.toLocaleString('en-US') : '—'}
              </div>
              <div className="text-xs text-slate-400 tracking-wide">
                {isEn ? 'Published Reports' : 'عدد الأخبار المنشورة'}
              </div>
            </div>

            <div className="py-6 px-4 text-center space-y-1.5">
              <div className="font-serif text-3xl sm:text-4xl font-bold text-purple-300 tabular-nums">
                {stats ? stats.totalVisits.toLocaleString('en-US') : '—'}
              </div>
              <div className="text-xs text-slate-400 tracking-wide">
                {isEn ? 'Site Visitors' : 'عدد زوار الموقع'}
              </div>
            </div>

            <div className="py-6 px-4 text-center space-y-1.5">
              <div className="font-serif text-3xl sm:text-4xl font-bold text-emerald-400 tabular-nums">
                {stats ? stats.officialCount.toLocaleString('en-US') : '—'}
              </div>
              <div className="text-xs text-slate-400 tracking-wide">
                {isEn ? 'Confirmed Official' : 'أخبار رسمية مؤكدة'}
              </div>
            </div>

            <div className="py-6 px-4 text-center space-y-1.5">
              <div className="font-serif text-3xl sm:text-4xl font-bold text-amber-400 tabular-nums">
                {stats ? checkedRumors.toLocaleString('en-US') : '—'}
              </div>
              <div className="text-xs text-slate-400 tracking-wide">
                {isEn ? 'Fact-Checked Claims' : 'شائعات مفحوصة'}
              </div>
            </div>
          </div>

          {/* Primary Classic Entry Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <button
              type="button"
              onClick={() => onEnter('home')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-9 py-3.5 bg-purple-700 hover:bg-purple-600 text-white text-sm font-bold tracking-wide transition-colors cursor-pointer"
            >
              <span>{isEn ? 'Enter STAR VICE' : 'الدخول إلى الموقع'}</span>
              <EnterArrow className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onEnter('latest')}
              className="w-full sm:w-auto px-7 py-3.5 border border-white/20 hover:border-purple-400/60 text-slate-200 hover:text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {isEn ? '2022–2026 Timeline' : 'الخط الزمني (2022 – اليوم)'}
            </button>
          </div>

          {/* Quiet Classic Edition Footer */}
          <div className="text-center text-xs text-slate-500 pt-2 space-y-1">
            {stats?.latestPublishedAt && (
              <p>
                {isEn ? 'Latest dispatch:' : 'آخر تحديث منشور:'}{' '}
                <span className="text-slate-300 tabular-nums">
                  {formatShortDate(stats.latestPublishedAt, lang)}
                </span>
              </p>
            )}
            <p>
              {isEn
                ? 'Independent Rockstar news archive · Live verification & Discord updates'
                : 'أرشيف إخباري مستقل لروكستار · تحقق حي من المصادر وتحديثات ديسكورد تلقائية'}
            </p>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
