import { Languages, Menu, MessageSquare, X } from 'lucide-react';
import { useState } from 'react';
import { NAV_LABELS } from '../lib/i18n';
import type { Lang, PageRoute } from '../types';

interface HeaderProps {
  currentRoute: PageRoute;
  lang: Lang;
  onToggleLang: () => void;
  onNavigate: (route: PageRoute) => void;
  onOpenAssistant: () => void;
}

const PRIMARY_NAV_ROUTES: Array<{ route: PageRoute; ar: string; en: string }> = [
  { route: 'home', ar: 'الرئيسية', en: 'News' },
  { route: 'gaming_news', ar: 'أخبار الألعاب', en: 'All Games' },
  { route: 'gta_vi', ar: 'GTA VI', en: 'GTA VI' },
  { route: 'gta_online', ar: 'GTA Online', en: 'GTA Online' },
  { route: 'red_dead', ar: 'Red Dead', en: 'Red Dead' },
];

const MOBILE_ALL_ROUTES: PageRoute[] = [
  'home',
  'gaming_news',
  'gta_vi',
  'gta_online',
  'red_dead',
  'rockstar_updates',
  'rumors_leaks',
  'latest',
  'about',
  'contact',
];

export function Header({
  currentRoute,
  lang,
  onToggleLang,
  onNavigate,
  onOpenAssistant,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (route: PageRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#08080A]/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line crisp GTA VI gradient wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-purple-500 rounded group"
          dir="ltr"
        >
          <span className="font-display text-2xl font-black tracking-tight bg-gradient-to-r from-[#FF4FA3] via-[#A855F7] to-[#FB923C] bg-clip-text text-transparent transition-opacity group-hover:opacity-90">
            STARVICE
          </span>
        </button>

        {/* Zone 2: Clean single-line editorial news sections */}
        <nav
          className="hidden md:flex items-center gap-6 text-sm font-medium h-full"
          aria-label={lang === 'en' ? 'Primary news sections' : 'أقسام الأخبار الرئيسية'}
        >
          {PRIMARY_NAV_ROUTES.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#FF4FA3] text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                {lang === 'en' ? item.en : item.ar}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language switch + Primary news ask CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            aria-label={lang === 'ar' ? 'Switch language to English' : 'تغيير اللغة إلى العربية'}
          >
            <Languages className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAssistant}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-gradient-to-r from-[#FF4FA3] via-[#A855F7] to-[#FB923C] hover:opacity-95 text-white text-xs sm:text-sm font-bold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{lang === 'en' ? 'Ask' : 'اسأل'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-md border border-white/10 text-zinc-200 hover:text-white cursor-pointer"
            aria-label={
              mobileOpen
                ? lang === 'en'
                  ? 'Close menu'
                  : 'إغلاق القائمة'
                : lang === 'en'
                  ? 'Open menu'
                  : 'فتح القائمة'
            }
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer (Pure News Navigation) */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#0D0D10] px-4 py-4">
          <div className="grid grid-cols-2 gap-1.5">
            {MOBILE_ALL_ROUTES.map((route) => {
              const active = currentRoute === route;
              return (
                <button
                  key={route}
                  type="button"
                  onClick={() => handleNav(route)}
                  className={`${
                    lang === 'en' ? 'text-left' : 'text-right'
                  } px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-purple-600/20 text-white'
                      : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {NAV_LABELS[route][lang]}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
