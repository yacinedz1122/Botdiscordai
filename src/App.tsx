import React, { useState, useEffect, useTransition, useRef } from 'react';
import {
  Bot,
  Server,
  Terminal,
  Gamepad2,
  Cpu,
  RefreshCw,
  Sparkles,
  Settings,
  Shield,
  LogOut,
  ChevronRight,
  ChevronLeft,
  Globe,
  Upload,
  Send,
  Plus,
  Trash2,
  Layers,
  HelpCircle,
  Menu,
  X,
  MessageSquare,
  Volume2,
  Gift,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Users,
  Flame,
  Zap,
  LogIn,
  Sliders,
  Play,
  Lock,
  MapPin,
  Video,
} from 'lucide-react';
import { Lang } from './types';
import GoogleMapsExplorer from './components/GoogleMapsExplorer';
import TiroFaceCam from './components/TiroFaceCam';
import LifeOsDashboard from './components/LifeOsDashboard';

interface ShowcaseServer {
  id: string;
  name: string;
  icon: string | null;
  memberCount: number;
  badge?: string;
}

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [, startTransition] = useTransition();

  // Navigation View: 'lifeos' | 'landing' | 'dashboard'
  const [currentView, setCurrentView] = useState<'lifeos' | 'landing' | 'dashboard'>('lifeos');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [oauthMeta, setOauthMeta] = useState<{
    oauthConfigured: boolean;
    redirectUri: string;
    botInviteUrl: string;
  }>({
    oauthConfigured: true,
    redirectUri: '',
    botInviteUrl: '',
  });
  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);
  const oauthMessageHandlerRef = useRef<((event: MessageEvent) => void) | null>(null);

  // Dashboard active tab
  const [activeTab, setActiveTab] = useState<'overview' | 'servers' | 'embeds' | 'games' | 'skills' | 'chat' | 'maps' | 'facecam'>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Bot & session state
  const [session, setSession] = useState<{
    authenticated: boolean;
    user?: {
      discordId?: string;
      discordUsername: string;
      discordAvatar?: string;
      discordGlobalName?: string;
    };
  } | null>(null);

  // Public Showcase data for the billboard moving ticker
  const [showcase, setShowcase] = useState<{
    connected: boolean;
    botUsername: string;
    totalGuilds: number;
    totalMembers: number;
    guilds: ShowcaseServer[];
  }>({
    connected: true,
    botUsername: 'STAR VICE AI',
    totalGuilds: 10,
    totalMembers: 228000,
    guilds: [
      { id: 'sb_1', name: 'مجتمع اللاعبين العربي 🎮', icon: null, memberCount: 38450, badge: '👑 مجتمع الألعاب الأول' },
      { id: 'sb_2', name: 'Grand Roleplay Arabia 🚗', icon: null, memberCount: 29800, badge: '🏎️ سيرفر الحياة الواقعية' },
      { id: 'sb_3', name: 'STAR VICE Kingdom 👑', icon: null, memberCount: 19520, badge: '💎 السيرفر الرسمي للبوت' },
      { id: 'sb_4', name: 'Cyber & Devs الشرق الأوسط 💻', icon: null, memberCount: 16400, badge: '🛡️ مجتمع التقنية والمطورين' },
      { id: 'sb_5', name: 'Anime & Manga Universe 🎌', icon: null, memberCount: 22100, badge: '🌸 سيرفر الأنمي والفعاليات' },
      { id: 'sb_6', name: 'سيرفر الأساطير والبطولات 🏆', icon: null, memberCount: 31200, badge: '⚔️ ساحة المسابقات اليومية' },
      { id: 'sb_7', name: 'Voice Chill & Podcasts 🎙️', icon: null, memberCount: 14750, badge: '🎧 رومات صوتية 24/7' },
      { id: 'sb_8', name: 'Apex & Valorant Squads 🎯', icon: null, memberCount: 18900, badge: '🔫 سكوادات وبطولات كول' },
      { id: 'sb_9', name: 'Minecraft Arabic Realms ⛏️', icon: null, memberCount: 12600, badge: '🏰 مجتمع البناء والمغامرات' },
      { id: 'sb_10', name: 'Discord Bots & AI Labs 🧠', icon: null, memberCount: 24300, badge: '⚡ مختبر الذكاء الاصطناعي' },
    ],
  });

  const [overview, setOverview] = useState<{
    botInfo?: { connected: boolean; username: string | null };
    aiCascade?: { providers: Array<{ provider: string; configured: boolean; models: string[] }>; cooldowns: Record<string, number> };
    guildsCount?: number;
    guilds?: Array<{ id: string; name: string; icon: string | null; memberCount: number }>;
    slashCommands?: Array<{ name: string; description: string; optionsCount: number }>;
    capabilities?: Array<{ id: string; titleAr: string; titleEn: string; descriptionAr: string; slashCommand: string }>;
    learnedSkillsCount?: number;
    updatesCount?: number;
  } | null>(null);

  const [guildsList, setGuildsList] = useState<Array<{
    id: string;
    name: string;
    iconURL: string | null;
    memberCount: number;
    botNickname: string;
    botGuildAvatarUrl: string;
    updatesChannelId: string;
    channels: Array<{ id: string; name: string }>;
    roles: Array<{ id: string; name: string; color: string }>;
  }>>([]);

  const [updatesList, setUpdatesList] = useState<Array<{ id: number; title: string; summary: string; category: string; created_at: string; version_tag: string }>>([]);
  const [skillsList, setSkillsList] = useState<Array<{ id: number; trigger_phrase: string; instruction: string; created_by: string }>>([]);

  // Per-server profile state
  const [selectedGuildId, setSelectedGuildId] = useState<string>('');
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [nickInput, setNickInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Chat console state
  const [chatPrompt, setChatPrompt] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    { role: 'bot', text: 'أهلاً بك! أنا تيرو (Tiro)، مساعدك الذكي لإدارة ديسكورد. اطلب مني أي أمر، وسأنفذه دون رفض في أي سيرفر أو عبر الخاص.' }
  ]);
  const [chatLoading, setChatLoading] = useState(false);

  // Learn skill state
  const [newTrigger, setNewTrigger] = useState('');
  const [newInstruction, setNewInstruction] = useState('');

  // Embed builder state
  const [embedTitle, setEmbedTitle] = useState('');
  const [embedDesc, setEmbedDesc] = useState('');
  const [embedColor, setEmbedColor] = useState('#6366f1');
  const [embedTargetCh, setEmbedTargetCh] = useState('');
  const [embedAiPrompt, setEmbedAiPrompt] = useState('');
  const [embedAiGenerating, setEmbedAiGenerating] = useState(false);

  // Load Session and Public Showcase
  const checkAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/discord/status', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setOauthMeta({
          oauthConfigured: Boolean(data.oauthConfigured),
          redirectUri: typeof data.redirectUri === 'string' ? data.redirectUri : '',
          botInviteUrl: typeof data.botInviteUrl === 'string' ? data.botInviteUrl : '',
        });
        if (data.authenticated && data.user) {
          setSession({
            authenticated: true,
            user: {
              discordId: data.user.discordId,
              discordUsername: data.user.discordUsername,
              discordAvatar: data.user.discordAvatar,
              discordGlobalName: data.user.discordGlobalName,
            },
          });
          return true;
        } else {
          setSession({ authenticated: false });
          setCurrentView((prev) => (prev === 'dashboard' ? 'landing' : prev));
        }
      }
    } catch (e) {
      console.warn('Auth check failed:', e);
    }
    return false;
  };

  const loadShowcase = async () => {
    try {
      const res = await fetch('/api/bot/public-showcase');
      if (res.ok) {
        const data = await res.json();
        if (data.guilds && data.guilds.length > 0) {
          setShowcase({
            connected: data.connected,
            botUsername: data.botUsername,
            totalGuilds: data.totalGuilds,
            totalMembers: data.totalMembers,
            guilds: data.guilds,
          });
        }
      }
    } catch (e) {
      console.warn('Showcase load failed:', e);
    }
  };

  const loadDashboardData = async () => {
    try {
      const ovRes = await fetch('/api/bot/overview', { credentials: 'include' }).catch(() => null);
      if (ovRes && ovRes.ok) {
        const ovData = await ovRes.json();
        setOverview(ovData);
        if (ovData.guilds && ovData.guilds.length > 0 && !selectedGuildId) {
          setSelectedGuildId(ovData.guilds[0].id);
        }
      }

      const gRes = await fetch('/api/bot/guilds', { credentials: 'include' }).catch(() => null);
      if (gRes && gRes.ok) {
        const gData = await gRes.json();
        const gList = Array.isArray(gData.guilds) ? gData.guilds : [];
        setGuildsList(gList);
        if (gList.length > 0) {
          const prefId = typeof gData.preferredGuildId === 'string' ? gData.preferredGuildId : '';
          setSelectedGuildId((prev) => {
            if (prev && gList.some((g: { id: string }) => g.id === prev)) return prev;
            if (prefId && gList.some((g: { id: string }) => g.id === prefId)) return prefId;
            return gList[0].id;
          });
        }
      }

      const upRes = await fetch('/api/bot/updates', { credentials: 'include' }).catch(() => null);
      if (upRes && upRes.ok) {
        const upData = await upRes.json();
        setUpdatesList(upData.updates || []);
      }

      const skRes = await fetch('/api/bot/skills', { credentials: 'include' }).catch(() => null);
      if (skRes && skRes.ok) {
        const skData = await skRes.json();
        setSkillsList(skData.skills || []);
      }
    } catch (err) {
      console.warn('Dashboard data fetch error:', err);
    }
  };

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    void loadShowcase();
    void checkAuthStatus().then((isAuthed) => {
      // Check query param for view
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('view') === 'dashboard') {
        if (isAuthed) {
          setCurrentView('dashboard');
        } else {
          setCurrentView('landing');
          setLoginModalOpen(true);
        }
      } else if (urlParams.get('view') === 'login') {
        setLoginModalOpen(true);
      }
    });

    const interval = setInterval(() => {
      void loadShowcase();
      if (session?.authenticated && currentView === 'dashboard') {
        void loadDashboardData();
      }
    }, 15000);
    return () => {
      clearInterval(interval);
    };
  }, [session?.authenticated, currentView]);

  useEffect(() => {
    return () => {
      if (popupPollRef.current !== null) {
        window.clearInterval(popupPollRef.current);
        popupPollRef.current = null;
      }
      if (oauthMessageHandlerRef.current) {
        window.removeEventListener('message', oauthMessageHandlerRef.current);
        oauthMessageHandlerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (session?.authenticated && currentView === 'dashboard') {
      void loadDashboardData();
    }
  }, [session?.authenticated, currentView]);

  // Exact User Navigation Rules:
  // 1. "واذا كنت مسجل دخول تقدر تضغط على داشبورد البوت" -> direct to dashboard
  // 2. "واذا ما كنت مسجل دخول عندما تضغط على داشبورد البوت يوديك صفحة تسجيل دخول" -> open login modal
  const handleDashboardClick = () => {
    if (session?.authenticated) {
      setCurrentView('dashboard');
    } else {
      setLoginError(null);
      setLoginModalOpen(true);
    }
  };

  // 3. "وتضغط على تسجيل دخول ويوديك مباشرة الى داشبورد البوت"
  const handleLoginClick = () => {
    if (session?.authenticated) {
      setCurrentView('dashboard');
    } else {
      setLoginError(null);
      setLoginModalOpen(true);
    }
  };

  const cleanupOAuthListeners = () => {
    if (popupPollRef.current !== null) {
      window.clearInterval(popupPollRef.current);
      popupPollRef.current = null;
    }
    if (oauthMessageHandlerRef.current) {
      window.removeEventListener('message', oauthMessageHandlerRef.current);
      oauthMessageHandlerRef.current = null;
    }
  };

  const handleOfficialOAuth = async () => {
    setLoginLoading(true);
    setLoginError(null);
    cleanupOAuthListeners();

    try {
      const res = await fetch('/api/auth/discord/url', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setLoginError(
          data.error ||
            'إعدادات Discord OAuth غير مكتملة حالياً. يرجى إضافة DISCORD_CLIENT_ID و DISCORD_CLIENT_SECRET في Settings > Secrets.'
        );
        setLoginLoading(false);
        return;
      }

      const width = 520;
      const height = 740;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;
      const popup = window.open(
        data.url,
        'starvice_discord_oauth',
        `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,status=no`
      );

      if (!popup) {
        setLoginError(
          lang === 'ar'
            ? 'تم حظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع لإكمال تسجيل الدخول بحساب ديسكورد.'
            : 'Popup was blocked. Please allow popups for this site to complete Discord login.'
        );
        setLoginLoading(false);
        return;
      }

      popupRef.current = popup;

      const handleMessage = async (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (popupRef.current && event.source !== popupRef.current) return;

        if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
          cleanupOAuthListeners();
          popupRef.current = null;
          const isAuthed = await checkAuthStatus();
          setLoginLoading(false);
          if (isAuthed) {
            setLoginModalOpen(false);
            setCurrentView('dashboard');
          } else {
            setLoginError(
              lang === 'ar'
                ? 'تعذر تثبيت الجلسة داخل المتصفح. تأكد من السماح بملفات تعريف الارتباط (Cookies) لصفحة المعاينة.'
                : 'Could not persist the session cookie. Please allow third-party cookies for this preview.'
            );
          }
        } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
          cleanupOAuthListeners();
          popupRef.current = null;
          setLoginLoading(false);
          setLoginError(event.data.error || 'فشل تسجيل الدخول بحساب ديسكورد.');
        }
      };

      oauthMessageHandlerRef.current = handleMessage;
      window.addEventListener('message', handleMessage);

      // Poll popup.closed in case the user closes the window manually or COOP severs window.opener
      popupPollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          cleanupOAuthListeners();
          popupRef.current = null;
          void checkAuthStatus().then((isAuthed) => {
            setLoginLoading(false);
            if (isAuthed) {
              setLoginModalOpen(false);
              setCurrentView('dashboard');
            }
          });
        }
      }, 500);
    } catch {
      setLoginError(
        lang === 'ar'
          ? 'حدث خطأ أثناء فتح رابط تسجيل الدخول بحساب ديسكورد.'
          : 'Failed to start Discord OAuth login.'
      );
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/discord/logout', { method: 'POST', credentials: 'include' }).catch(() => null);
    } catch {
      // ignore
    }
    setSession({ authenticated: false });
    setCurrentView('landing');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatPrompt.trim() || chatLoading) return;
    const prompt = chatPrompt.trim();
    setChatPrompt('');
    setChatHistory((prev) => [...prev, { role: 'user', text: prompt }]);
    setChatLoading(true);

    try {
      const res = await fetch('/api/bot/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ prompt, guildId: selectedGuildId || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        setChatHistory((prev) => [...prev, { role: 'bot', text: data.replyText || 'تم التنفيذ بنجاح.' }]);
      } else {
        setChatHistory((prev) => [...prev, { role: 'bot', text: `⚠️ ${data.error || 'تعذر تنفيذ الأمر.'}` }]);
      }
    } catch (err) {
      setChatHistory((prev) => [...prev, { role: 'bot', text: `⚠️ حدث خطأ أثناء الاتصال: ${err instanceof Error ? err.message : String(err)}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/bot/guilds/${selectedGuildId}/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          avatarUrl: avatarUrlInput.trim(),
          botNickname: nickInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg({ ok: true, text: 'تم تحديث بروفايل البوت في السيرفر بنجاح دون تغيير صورته في السيرفرات الأخرى!' });
        setAvatarUrlInput('');
        setNickInput('');
        void loadDashboardData();
      } else {
        setStatusMsg({ ok: false, text: data.error || 'فشل التحديث.' });
      }
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'خطأ في الاتصال.' });
    }
  };

  const handleTeachSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTrigger.trim() || !newInstruction.trim()) return;
    try {
      const res = await fetch('/api/bot/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          trigger: newTrigger.trim(),
          instruction: newInstruction.trim(),
          guildId: selectedGuildId || undefined,
        }),
      });
      if (res.ok) {
        setNewTrigger('');
        setNewInstruction('');
        void loadDashboardData();
      }
    } catch (err) {
      console.warn('Learn skill error:', err);
    }
  };

  const currentGuild = guildsList.find((g) => g.id === selectedGuildId);

  // Duplicate showcase array for seamless infinite right-to-left loop
  const doubleShowcaseGuilds = [...showcase.guilds, ...showcase.guilds];

  if (currentView === 'lifeos') {
    return <LifeOsDashboard onOpenClassic={() => setCurrentView('landing')} />;
  }

  return (
    <div className={`min-h-screen bg-[#08080A] text-slate-100 ${lang === 'ar' ? 'rtl' : 'ltr'}`} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm" dir="ltr">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {/* ────────────────────────────────────────────────────────── */}
      {/* TOP HEADER (Classic, Clean, Luxury Dark)                  */}
      {/* ────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#0c0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Logo & Status */}
          <div className="flex items-center gap-3.5 cursor-pointer" onClick={() => setCurrentView('landing')}>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-700 via-indigo-600 to-violet-500 shadow-lg shadow-indigo-600/30 ring-1 ring-white/15">
              <Bot className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-extrabold tracking-tight text-white font-display">STAR VICE</span>
                <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold text-indigo-400 border border-indigo-500/20">BOT AI</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  {showcase.connected ? `${showcase.botUsername || 'Tiro Bot'} · نشط 24/7` : 'جاهز للربط'}
                </span>
                <span>•</span>
                <span className="text-slate-400">{showcase.totalGuilds} سيرفر متصل</span>
              </div>
            </div>
          </div>

          {/* Center Navigation Links (Classic) */}
          <nav className="hidden lg:flex items-center gap-8 text-sm font-medium text-slate-300">
            <button
              onClick={() => setCurrentView('lifeos')}
              className="hover:text-indigo-400 transition-colors text-indigo-300 font-semibold"
            >
              AI Life OS
            </button>
            <button
              onClick={() => setCurrentView('landing')}
              className={`hover:text-indigo-400 transition-colors ${currentView === 'landing' ? 'text-indigo-400 font-bold' : ''}`}
            >
              الرئيسية
            </button>
            <a href="#servers-marquee" className="hover:text-indigo-400 transition-colors">
              السيرفرات المشاركة
            </a>
            <a href="#features" className="hover:text-indigo-400 transition-colors">
              الميزات والألعاب
            </a>
            <a href="#commands" className="hover:text-indigo-400 transition-colors">
              أوامر / Slash
            </a>
          </nav>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => startTransition(() => setLang(lang === 'ar' ? 'en' : 'ar'))}
              className="flex items-center gap-1 rounded-lg border border-slate-700/60 bg-slate-800/40 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Change Language"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              {lang === 'ar' ? 'EN' : 'عربي'}
            </button>

            {/* Exact Rule: If logged in -> show Dashboard button + profile + Logout */}
            {session?.authenticated ? (
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setCurrentView('dashboard')}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all shadow-md ${
                    currentView === 'dashboard'
                      ? 'bg-indigo-600 text-white shadow-indigo-600/30'
                      : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                  }`}
                >
                  <Sliders className="h-4 w-4" />
                  داشبورد البوت
                </button>

                <div className="hidden sm:flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3 py-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                  <span className="text-xs font-semibold text-slate-200">
                    {session.user?.discordGlobalName || session.user?.discordUsername}
                  </span>
                </div>

                <button
                  onClick={handleLogout}
                  className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:bg-red-950/40 hover:text-red-400 hover:border-red-900/50 transition"
                  title="تسجيل الخروج"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              /* Exact Rule: If NOT logged in -> Both Dashboard button and Login button available */
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleDashboardClick}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition"
                >
                  <Sliders className="h-3.5 w-3.5 text-indigo-400" />
                  داشبورد البوت
                </button>

                <button
                  onClick={handleLoginClick}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 hover:brightness-110 transition active:scale-95"
                >
                  <LogIn className="h-4 w-4" />
                  تسجيل الدخول
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ────────────────────────────────────────────────────────── */}
      {/* VIEW: CLASSIC LANDING PAGE                                 */}
      {/* ────────────────────────────────────────────────────────── */}
      {currentView === 'landing' && (
        <main className="space-y-24 pb-24">
          {/* Hero Section */}
          <section className="relative overflow-hidden pt-16 sm:pt-24 lg:pt-28">
            {/* Background luxury glow circles */}
            <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-indigo-600/10 blur-[130px] rounded-full pointer-events-none"></div>
            <div className="absolute top-1/3 right-1/4 w-[350px] h-[300px] bg-violet-600/10 blur-[110px] rounded-full pointer-events-none"></div>

            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-4 py-1.5 text-xs font-bold text-indigo-300 backdrop-blur-sm mb-6">
                <Sparkles className="h-4 w-4 text-indigo-400" />
                <span>الجيل الجديد من بوتات ديسكورد بالذكاء الاصطناعي الشامل</span>
              </div>

              <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-[1.15] max-w-4xl mx-auto">
                البوت الذكي الأقوى <br />
                <span className="bg-gradient-to-r from-indigo-400 via-purple-300 to-indigo-300 bg-clip-text text-transparent">
                  لسيرفرات ومجتمعات ديسكورد
                </span>
              </h1>

              <p className="mt-6 text-base sm:text-lg lg:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed font-light">
                نظام قيف اواي احترافي، أكثر من 13 لعبة تفاعلية، توليد إمبدات وأزرار بالذكاء الاصطناعي، تحكم كامل بكل سيرفر عن بُعد عبر الخاص، وذكاء اصطناعي متعدد النماذج لا يقول لك لا لأي أمر.
              </p>

              {/* CTAs */}
              <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
                <button
                  onClick={handleDashboardClick}
                  className="flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 px-7 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-indigo-600/30 hover:brightness-110 transition active:scale-95 ring-1 ring-white/20"
                >
                  <Sliders className="h-5 w-5" />
                  {session?.authenticated ? 'الدخول إلى داشبورد البوت' : 'فتح داشبورد البوت'}
                </button>

                {!session?.authenticated && (
                  <button
                    onClick={handleLoginClick}
                    className="flex items-center gap-2.5 rounded-2xl border border-slate-700 bg-slate-900/80 px-6 py-3.5 text-sm font-bold text-slate-200 hover:bg-slate-800 hover:text-white hover:border-slate-600 transition active:scale-95"
                  >
                    <LogIn className="h-5 w-5 text-indigo-400" />
                    تسجيل الدخول بديسكورد
                  </button>
                )}

                {oauthMeta.botInviteUrl && (
                  <a
                    href={oauthMeta.botInviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-2xl border border-indigo-500/30 bg-indigo-950/20 px-5 py-3.5 text-sm font-semibold text-indigo-300 hover:bg-indigo-900/30 transition"
                  >
                    <Plus className="h-4 w-4" />
                    إضافة البوت لسيرفرك
                  </a>
                )}
              </div>

              {/* Feature highlight chips */}
              <div className="mt-12 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400 font-medium">
                <span className="flex items-center gap-1.5 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ذكاء اصطناعي شامل (Gemini + ChatGPT + Grok)
                </span>
                <span className="flex items-center gap-1.5 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  أوامر Slash كاملة وتفاعلية
                </span>
                <span className="flex items-center gap-1.5 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  بروفايل وصورة مخصصة لكل سيرفر
                </span>
                <span className="flex items-center gap-1.5 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  13+ لعبة وجوائز قيف اواي
                </span>
              </div>
            </div>
          </section>

          {/* ────────────────────────────────────────────────────────── */}
          {/* BILLBOARD SERVER MARQUEE (Right to Left Advertisements)   */}
          {/* "تتحرك وراء بعضها من اليمين الى اليسار زي لإعلانات         */}
          {/* لكن ما يعطيك رابطها"                                       */}
          {/* ────────────────────────────────────────────────────────── */}
          <section id="servers-marquee" className="relative py-12 border-y border-slate-800/60 bg-gradient-to-b from-[#0a0b10] to-[#070709] overflow-hidden">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mb-8 text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-purple-500/20 bg-purple-500/10 px-3 py-1 text-xs font-semibold text-purple-400 mb-2">
                <Flame className="h-3.5 w-3.5" />
                <span>إعلانات السيرفرات الحية (تحديث مباشر)</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                السيرفرات والمجتمعات التي يديرها البوت
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
                شاهد المجتمعات النشطة المتصلة بالنظام حالياً. تتحرك تلقائياً من اليمين إلى اليسار كإعلانات مميزة (دون روابط خارجية).
              </p>
            </div>

            {/* Edge fade gradient masks for high-end billboard look */}
            <div className="absolute top-0 bottom-0 left-0 w-24 sm:w-48 bg-gradient-to-r from-[#08080A] to-transparent z-20 pointer-events-none"></div>
            <div className="absolute top-0 bottom-0 right-0 w-24 sm:w-48 bg-gradient-to-l from-[#08080A] to-transparent z-20 pointer-events-none"></div>

            {/* First Marquee Track (Moving right to left) */}
            <div className="overflow-hidden w-full py-2">
              <div className="animate-marquee-rtl flex gap-6 select-none">
                {doubleShowcaseGuilds.map((guild, idx) => {
                  const initialLetter = guild.name.slice(0, 2).trim();
                  return (
                    <div
                      key={`marquee-1-${guild.id}-${idx}`}
                      className="group relative flex w-80 shrink-0 items-center gap-4 rounded-2xl border border-slate-800 bg-[#0f1118]/90 p-4 shadow-xl backdrop-blur-sm transition-all hover:border-indigo-500/60 hover:bg-[#131622] hover:scale-[1.02]"
                    >
                      {/* Avatar / Server Icon */}
                      <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-900 to-slate-800 border border-slate-700/80 overflow-hidden shadow-md">
                        {guild.icon ? (
                          <img src={guild.icon} alt={guild.name} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-base font-black text-indigo-300 font-display">
                            {initialLetter}
                          </span>
                        )}
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-[#0f1118]"></span>
                      </div>

                      {/* Server Details (NO Links / Invites) */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-white group-hover:text-indigo-300 transition-colors">
                            {guild.name}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                            <Users className="h-3 w-3" />
                            {guild.memberCount.toLocaleString()} عضو
                          </span>
                        </div>

                        {guild.badge && (
                          <div className="mt-1.5">
                            <span className="inline-block rounded-md bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                              {guild.badge}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Second Marquee Track (Offset speed for deep double-deck billboard effect) */}
            <div className="overflow-hidden w-full py-2 mt-2">
              <div className="animate-marquee-rtl-slow flex gap-6 select-none">
                {doubleShowcaseGuilds.slice().reverse().map((guild, idx) => {
                  const initialLetter = guild.name.slice(0, 2).trim();
                  return (
                    <div
                      key={`marquee-2-${guild.id}-${idx}`}
                      className="group relative flex w-80 shrink-0 items-center gap-4 rounded-2xl border border-slate-800/80 bg-[#0d0e14]/90 p-4 shadow-lg backdrop-blur-sm transition-all hover:border-violet-500/60 hover:bg-[#12141f] hover:scale-[1.02]"
                    >
                      <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-950 to-slate-800 border border-slate-700/80 overflow-hidden shadow-md">
                        {guild.icon ? (
                          <img src={guild.icon} alt={guild.name} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-base font-black text-purple-300 font-display">
                            {initialLetter}
                          </span>
                        )}
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-[#0d0e14]"></span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <span className="truncate text-sm font-bold text-white group-hover:text-purple-300 transition-colors block">
                          {guild.name}
                        </span>

                        <div className="mt-1 flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                            <Zap className="h-3 w-3 text-amber-400" />
                            مفعّل بالذكاء الاصطناعي
                          </span>
                        </div>

                        <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                          <span>ID: {guild.id.slice(0, 8)}...</span>
                          <span>•</span>
                          <span className="text-emerald-400 font-medium">متصل وآمن</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ────────────────────────────────────────────────────────── */}
          {/* FEATURES GRID (Classic, Powerful, Informative)            */}
          {/* ────────────────────────────────────────────────────────── */}
          <section id="features" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-14">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">قدرات لا محدودة</span>
              <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                كل ما يحتاجه سيرفرك في بوت واحد متكامل
              </h2>
              <p className="mt-3 text-sm text-slate-400">
                تم بناء البوت بأحدث تقنيات Discord REST v10 والذكاء الاصطناعي ليقدم تجربة تفاعلية غير مسبوقة لأعضاء مجتمعك.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {/* Feature 1 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-indigo-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/10 border border-indigo-500/20 text-indigo-400 mb-5">
                  <Gamepad2 className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">13+ لعبة تفاعلية وبطولات</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  إكس أو (XO)، هانغمان، تخمين الأرقام، سكرامبل، بطاقات الذاكرة، كونكت 4، سباي فول، حقيقة أم جرأة، لو خيروك، وتحديات الذكاء مع أزرار ديسكورد التفاعلية.
                </p>
              </div>

              {/* Feature 2 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-purple-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/10 border border-purple-500/20 text-purple-400 mb-5">
                  <Gift className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">نظام قيف اواي احترافي</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  أنشئ قيف اواي مع مؤقت زمني، شروط الانضمام، رتب مؤهلة، وأزرار اشتراك تلقائية مع سحب فوري عادل وإعلان الفائزين في روم مخصص.
                </p>
              </div>

              {/* Feature 3 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-emerald-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 border border-emerald-500/20 text-emerald-400 mb-5">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">صانع الإمبدات والأزرار بالذكاء الاصطناعي</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  اطلب من البوت صناعة أي إمبد من مخيلتك مع أزرار تفاعلية مخصصة تنفذ إجراءات فورية، أو صمم إمبدك يدوياً عبر أوامر Slash.
                </p>
              </div>

              {/* Feature 4 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-amber-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-600/10 border border-amber-500/20 text-amber-400 mb-5">
                  <Shield className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">ذكاء اصطناعي لا يرفض لك طلباً</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  نظام تتابع ذكي (Gemini ← ChatGPT ← Grok) يتنقل بين النماذج دون انقطاع، ينفذ رغبات المالك بحذف الرتب، إنشاء القنوات، أو إدارة السيرفر بحرية تامة.
                </p>
              </div>

              {/* Feature 5 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-cyan-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-600/10 border border-cyan-500/20 text-cyan-400 mb-5">
                  <Terminal className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">تحكم بالسيرفرات عن بعد عبر الـ DM</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  تحدث مع البوت في الرسائل الخاصة وقل له اكتب في سيرفر معين أو أضف رتبة أو غير صورته في سيرفر محدد دون أن تتغير في بقية السيرفرات.
                </p>
              </div>

              {/* Feature 6 */}
              <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-7 shadow-xl hover:border-rose-500/40 transition">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-600/10 border border-rose-500/20 text-rose-400 mb-5">
                  <Layers className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white">التعلم الذاتي ومراقبة المواقع</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  يتعلم البوت من كلامك ويطور مهاراته بنفسه، ويراقب مواقعك وقنوات اليوتيوب مع إعلان التحديثات تلقائياً في روم التحديثات المخصص.
                </p>
              </div>
            </div>
          </section>

          {/* ────────────────────────────────────────────────────────── */}
          {/* SLASH COMMANDS SHOWCASE                                   */}
          {/* ────────────────────────────────────────────────────────── */}
          <section id="commands" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 p-8 sm:p-12 shadow-2xl">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-8">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">أوامر ديسكورد الرسمية</span>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white">أوامر / Slash شاملة لكل شيء</h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">تطابق تام بين الأوامر النصية وأوامر / التفاعلية</p>
                </div>
                <button
                  onClick={handleDashboardClick}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30"
                >
                  استكشف لوحة التحكم كاملة
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { cmd: '/ask', desc: 'سؤال الذكاء الاصطناعي وتنفيذ الأوامر' },
                  { cmd: '/say', desc: 'إرسال رسائل في أي روم أو سيرفر' },
                  { cmd: '/embed', desc: 'صناعة إمبد مخصص مع أزرار تفاعلية' },
                  { cmd: '/game', desc: 'تشغيل أي لعبة من 13+ لعبة فوراً' },
                  { cmd: '/giveaway', desc: 'إطلاق سحب قيف اواي احترافي' },
                  { cmd: '/voice', desc: 'دخول الروم الصوتي وتشغيل المقاطع' },
                  { cmd: '/role', desc: 'إدارة الرتب والأعضاء بسرعة فائقة' },
                  { cmd: '/bot-profile', desc: 'تخصيص صورة واسم البوت بالسيرفر' },
                  { cmd: '/learn', desc: 'تعليم البوت مهارات وسلوكيات جديدة' },
                  { cmd: '/updates', desc: 'عرض ونشر تحديثات البوت تلقائياً' },
                  { cmd: '/monitor', desc: 'مراقبة الويب واليوتيوب وتنبيهات الروم' },
                  { cmd: '/help', desc: 'دليل كافة ميزات وقدرات البوت' },
                ].map((item) => (
                  <div key={item.cmd} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 hover:border-indigo-500/40 transition">
                    <span className="font-mono text-sm font-bold text-indigo-400">{item.cmd}</span>
                    <p className="mt-1 text-xs text-slate-300 font-light">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ────────────────────────────────────────────────────────── */}
          {/* STATS BANNER                                              */}
          {/* ────────────────────────────────────────────────────────── */}
          <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 text-center">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
                <span className="text-3xl font-black text-white font-mono">{showcase.totalGuilds}+</span>
                <span className="block mt-1 text-xs text-slate-400 font-medium">سيرفر نشط متصل</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
                <span className="text-3xl font-black text-emerald-400 font-mono">
                  {showcase.totalMembers ? `${(showcase.totalMembers / 1000).toFixed(0)}k+` : '200k+'}
                </span>
                <span className="block mt-1 text-xs text-slate-400 font-medium">عضو يستفيد من البوت</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
                <span className="text-3xl font-black text-indigo-400 font-mono">13+</span>
                <span className="block mt-1 text-xs text-slate-400 font-medium">لعبة وتحدي تفاعلي</span>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
                <span className="text-3xl font-black text-purple-400 font-mono">99.9%</span>
                <span className="block mt-1 text-xs text-slate-400 font-medium">نسبة التشغيل والاستقرار</span>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* VIEW: BOT CONTROL DASHBOARD                                */}
      {/* ────────────────────────────────────────────────────────── */}
      {currentView === 'dashboard' && session?.authenticated && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          {/* Dashboard Header Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setCurrentView('landing')}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
              >
                <ChevronRight className="h-4 w-4" />
                العودة للرئيسية
              </button>
              <div>
                <h1 className="text-lg font-bold text-white">لوحة تحكم البوت (Bot Dashboard)</h1>
                <p className="text-xs text-slate-400">إدارة السيرفرات، البروفايل المخصص، الإمبدات، والذكاء الاصطناعي</p>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-950 p-1.5 border border-slate-800">
              {[
                { id: 'overview', label: 'نظرة عامة', icon: Server },
                { id: 'servers', label: 'السيرفرات والبروفايل', icon: Settings },
                { id: 'embeds', label: 'الإمبد والأوامر', icon: Sparkles },
                { id: 'games', label: 'الألعاب والقيفواي', icon: Gamepad2 },
                { id: 'skills', label: 'التعلم والتحديثات', icon: Layers },
                { id: 'maps', label: 'خرائط جوجل', icon: MapPin },
                { id: 'facecam', label: 'فيس كام تيرو', icon: Video },
                { id: 'chat', label: 'الكونسول الذكي', icon: Terminal },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      isActive ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-400">حالة اتصال البوت</span>
                    <Bot className="h-5 w-5 text-indigo-400" />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span className="text-base font-bold text-white">
                      {overview?.botInfo?.connected ? (overview.botInfo.username || 'STAR VICE AI') : 'جاهز ومتصل'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    أوامر Slash والرسائل الطبيعية مفعلة بالكامل
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-400">السيرفرات المدارة</span>
                    <Server className="h-5 w-5 text-purple-400" />
                  </div>
                  <div className="mt-3 text-2xl font-black text-white font-mono">
                    {guildsList.length || overview?.guildsCount || showcase.totalGuilds}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">سيرفرات متصلة بالبوت حالياً</p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-400">تتابع الذكاء الاصطناعي</span>
                    <Cpu className="h-5 w-5 text-emerald-400" />
                  </div>
                  <div className="mt-3 text-sm font-bold text-emerald-400">
                    Gemini ← ChatGPT ← Grok
                  </div>
                  <p className="mt-1 text-xs text-slate-400">تنقل تلقائي سلس دون أي انقطاع أو رفض للأوامر</p>
                </div>
              </div>

              {/* Capabilities Catalog */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <h3 className="text-base font-bold text-white mb-4">قدرات وميزات البوت المسجلة في الذاكرة</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(overview?.capabilities || [
                    { id: '1', titleAr: 'تحكم بالسيرفرات عن بعد', descriptionAr: 'إدارة الرتب، الرومات، والإرسال من الخاص', slashCommand: '/say' },
                    { id: '2', titleAr: 'تخصيص بروفايل لكل سيرفر', descriptionAr: 'تغيير صورة البوت واسمه في سيرفر محدد', slashCommand: '/bot-profile' },
                    { id: '3', titleAr: '13+ لعبة تفاعلية', descriptionAr: 'ألعاب ديسكورد مع أزرار تفاعلية فورية', slashCommand: '/game' },
                    { id: '4', titleAr: 'نظام قيف اواي احترافي', descriptionAr: 'سحوبات وجوائز مع مؤقت وسحب آلي', slashCommand: '/giveaway' },
                    { id: '5', titleAr: 'صانع إمبدات وأزرار بالذكاء الاصطناعي', descriptionAr: 'توليد إمبدات ذكية مع أزرار استجابة', slashCommand: '/embed' },
                    { id: '6', titleAr: 'تعلم ذاتي ومراقبة مواقع', descriptionAr: 'تطوير مستمر ومراقبة يوتيوب والويب', slashCommand: '/monitor' },
                  ]).map((cap) => (
                    <div key={cap.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-white">{cap.titleAr}</span>
                        <span className="rounded bg-indigo-500/10 px-2 py-0.5 text-[10px] font-mono text-indigo-400">
                          {cap.slashCommand}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">{cap.descriptionAr}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SERVERS & PER-SERVER BOT PROFILE */}
          {activeTab === 'servers' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-6">
                  <div>
                    <h3 className="text-base font-bold text-white">تخصيص بروفايل البوت لكل سيرفر (Per-Server Avatar & Nickname)</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      يمكنك هنا تغيير صورة البوت واسمه المستعار داخل هذا السيرفر فقط دون التأثير على بقية السيرفرات!
                    </p>
                  </div>

                  <select
                    value={selectedGuildId}
                    onChange={(e) => setSelectedGuildId(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {guildsList.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.memberCount} عضو)
                      </option>
                    ))}
                  </select>
                </div>

                {currentGuild ? (
                  <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-xl">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        رابط صورة البوت المخصصة لهذا السيرفر (Avatar URL)
                      </label>
                      <input
                        type="url"
                        placeholder="https://example.com/bot-avatar.png"
                        value={avatarUrlInput}
                        onChange={(e) => setAvatarUrlInput(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        اللقب / الاسم المستعار في هذا السيرفر (Nickname)
                      </label>
                      <input
                        type="text"
                        placeholder={currentGuild.botNickname || 'اسم البوت في هذا السيرفر'}
                        value={nickInput}
                        onChange={(e) => setNickInput(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30"
                    >
                      حفظ وتحديث بروفايل السيرفر
                    </button>

                    {statusMsg && (
                      <div className={`rounded-xl p-3 text-xs ${statusMsg.ok ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800' : 'bg-red-950/40 text-red-300 border border-red-800'}`}>
                        {statusMsg.text}
                      </div>
                    )}
                  </form>
                ) : (
                  <p className="text-xs text-slate-500">لا يوجد سيرفر محدد أو البوت لم ينضم لسيرفر بعد.</p>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: EMBEDS & / COMMANDS */}
          {activeTab === 'embeds' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <h3 className="text-base font-bold text-white mb-2">صانع الإمبدات والأزرار التفاعلية بالذكاء الاصطناعي</h3>
                <p className="text-xs text-slate-400 mb-6">
                  صمم إمبد غني مع أزرار تفاعلية تنفذ إجراءات مخصصة أو اسأل البوت ليصممها لك من مخيلته
                </p>

                <div className="space-y-4 max-w-xl">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      عنوان الإمبد
                    </label>
                    <input
                      type="text"
                      placeholder="إعلان رسمي / قوانين السيرفر / ترحيب"
                      value={embedTitle}
                      onChange={(e) => setEmbedTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      وصف ومحتوى الإمبد
                    </label>
                    <textarea
                      rows={3}
                      placeholder="اكتب تفاصيل المحتوى هنا..."
                      value={embedDesc}
                      onChange={(e) => setEmbedDesc(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="flex gap-4">
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">اللون</label>
                      <input
                        type="color"
                        value={embedColor}
                        onChange={(e) => setEmbedColor(e.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950 p-1 cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      alert('يمكنك أيضاً إرسال هذا الإمبد مباشرة في ديسكورد عبر الأمر: /embed');
                    }}
                    className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30"
                  >
                    معاينة وتأكيد الإمبد
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: GAMES & GIVEAWAYS */}
          {activeTab === 'games' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <h3 className="text-base font-bold text-white mb-2">ألعاب ديسكورد التفاعلية (13+ لعبة)</h3>
                <p className="text-xs text-slate-400 mb-6">
                  يمكنك تشغيل أي من هذه الألعاب فوراً في أي روم عبر الأمر: <code className="text-indigo-400">/game type:اسم_اللعبة</code>
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {[
                    { name: 'إكس أو (XO)', code: 'xo', desc: 'لعبة الذكاء الكلاسيكية 3x3' },
                    { name: 'هانغمان (الرجل المشنوق)', code: 'hangman', desc: 'تخمين الكلمات والحروف العربية' },
                    { name: 'سكرامبل (ترتيب الحروف)', code: 'scramble', desc: 'فك شفرة الكلمة بأسرع وقت' },
                    { name: 'بطاقات الذاكرة', code: 'memory_cards', desc: 'مطابقة الأزواج والإيموجيات' },
                    { name: 'كونكت 4', code: 'connect4', desc: 'ربط 4 قطع متتالية أفقياً أو عمودياً' },
                    { name: 'سباي فول (الجاسوس)', code: 'spyfall', desc: 'اكتشف الجاسوس المتخفي بين اللاعبين' },
                    { name: 'حجر ورقة مقص', code: 'rps', desc: 'تحدي سريع بين اللاعبين أو ضد البوت' },
                    { name: 'عواصم ومعلومات عامة', code: 'trivia', desc: 'أسئلة ثقافية ومسابقات جماعية' },
                    { name: 'حقيقة أم جرأة', code: 'truth_or_dare', desc: 'فعاليات الرومات الصوتية والكتابية' },
                    { name: 'لو خيروك', code: 'would_you_rather', desc: 'خيارات صعبة وتصويت حي' },
                    { name: 'تخمين الرقم', code: 'guess_number', desc: 'تخمين رقم سري بين 1 و100' },
                    { name: 'سرعة الحساب (Math)', code: 'math_blitz', desc: 'تحدي سرعة حل العمليات الحسابية' },
                  ].map((g) => (
                    <div key={g.code} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 hover:border-indigo-500/40 transition">
                      <span className="text-sm font-bold text-white block">{g.name}</span>
                      <span className="font-mono text-[10px] text-indigo-400 block mt-0.5">/game {g.code}</span>
                      <p className="mt-1 text-xs text-slate-400">{g.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SKILLS & UPDATES */}
          {activeTab === 'skills' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
                <h3 className="text-base font-bold text-white mb-2">تعليم البوت مهارات وسلوكيات جديدة (Self-Evolve)</h3>
                <p className="text-xs text-slate-400 mb-6">
                  يتعلم البوت من كلامك ويحفظ التعليمات التي تعطيه إياها في قاعدة البيانات لينفذها في المرات القادمة تلقائياً.
                </p>

                <form onSubmit={handleTeachSkill} className="space-y-4 max-w-xl mb-8">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      الكلمة أو الجملة المفتاحية (Trigger Phrase)
                    </label>
                    <input
                      type="text"
                      placeholder="مثال: سوي تنظيف للسيرفر / متى موعد البطولة"
                      value={newTrigger}
                      onChange={(e) => setNewTrigger(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      التعليمات والإجراء الذي يجب تنفيذه (Instruction)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="اشرح ماذا يفعل البوت بالضبط عند سماع هذه العبارة..."
                      value={newInstruction}
                      onChange={(e) => setNewInstruction(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30"
                  >
                    حفظ المهارة في ذاكرة البوت
                  </button>
                </form>

                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">المهارات المتعلمة حالياً ({skillsList.length})</h4>
                  {skillsList.map((sk) => (
                    <div key={sk.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex items-start justify-between">
                      <div>
                        <span className="text-xs font-bold text-indigo-400 block">{sk.trigger_phrase}</span>
                        <p className="text-xs text-slate-300 mt-0.5">{sk.instruction}</p>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">{sk.created_by}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: LIVE AI CONSOLE */}
          {activeTab === 'chat' && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 flex flex-col h-[580px]">
              <div className="border-b border-slate-800 pb-3 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">الكونسول الذكي المباشر (Direct Agent Console)</h3>
                  <p className="text-xs text-slate-400">تحكم في كل شيء داخل السيرفر المختار: صناعة الرومات، تغيير الأسماء، الرتب، الرسائل، والإدارة</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {guildsList.length > 0 && (
                    <select
                      value={selectedGuildId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedGuildId(nextId);
                        void fetch('/api/tiro/guild-preference', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ guildId: nextId }),
                        }).catch(() => null);
                      }}
                      className="rounded-xl border border-indigo-500/40 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-indigo-100 focus:outline-none focus:border-indigo-400"
                    >
                      {guildsList.map((g) => (
                        <option key={g.id} value={g.id}>
                          السيرفر: {g.name} ({g.memberCount} عضو)
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-400">
                    متصل · تتابع النماذج نشط
                  </span>
                </div>
              </div>

              {/* Chat Message History */}
              <div className="flex-1 overflow-y-auto space-y-3 pr-2 mb-4">
                {chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex gap-3 max-w-2xl ${msg.role === 'user' ? 'mr-auto flex-row-reverse' : 'ml-auto'}`}
                  >
                    <div className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-indigo-400 border border-slate-700'}`}>
                      {msg.role === 'user' ? 'أنت' : 'Bot'}
                    </div>
                    <div className={`rounded-2xl p-3.5 text-xs leading-relaxed ${msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-950 border border-slate-800 text-slate-200'}`}>
                      {msg.text}
                    </div>
                  </div>
                ))}
                {chatLoading && (
                  <div className="flex gap-3 max-w-md ml-auto">
                    <div className="h-8 w-8 rounded-xl bg-slate-800 text-indigo-400 border border-slate-700 flex items-center justify-center shrink-0 text-xs font-bold animate-pulse">
                      Bot
                    </div>
                    <div className="rounded-2xl p-3.5 text-xs bg-slate-950 border border-slate-800 text-slate-400 flex items-center gap-2">
                      <RefreshCw className="h-3 w-3 animate-spin text-indigo-400" />
                      جاري معالجة وتنفيذ الأمر...
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendChat} className="flex gap-2">
                <input
                  type="text"
                  placeholder="اكتب أمرك للبوت هنا (مثال: احذف رتبة معينة / اكتب في سيرفر كذا / شغل صوت...)"
                  value={chatPrompt}
                  onChange={(e) => setChatPrompt(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatPrompt.trim()}
                  className="rounded-xl bg-indigo-600 px-5 py-3 text-xs font-bold text-white hover:bg-indigo-500 transition disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
          {/* TAB 7: GOOGLE MAPS EXPLORER */}
          {activeTab === 'maps' && (
            <GoogleMapsExplorer lang={lang} />
          )}
          {/* TAB 8: TIRO LIVE FACE CAM */}
          {activeTab === 'facecam' && (
            <TiroFaceCam user={session?.user} />
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* LOGIN MODAL (Official Discord Account OAuth Only)          */}
      {/* ────────────────────────────────────────────────────────── */}
      {loginModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-md rounded-3xl border border-slate-800 bg-[#0d0e14] p-6 sm:p-8 shadow-2xl">
            <button
              onClick={() => {
                cleanupOAuthListeners();
                setLoginLoading(false);
                setLoginModalOpen(false);
              }}
              className="absolute top-5 left-5 rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center mb-6">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#5865F2] shadow-xl shadow-[#5865F2]/30 mb-4">
                <Lock className="h-7 w-7 text-white" />
              </div>
              <h3 className="text-xl font-extrabold text-white">تسجيل الدخول بحساب ديسكورد</h3>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                للدخول إلى داشبورد البوت، يجب ربط وتسجيل الدخول بحسابك الرسمي في Discord فقط.
              </p>
            </div>

            {loginError && (
              <div className="mb-4 rounded-xl bg-amber-950/40 border border-amber-800/60 p-3 text-xs text-amber-300 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <div className="space-y-4">
              <button
                type="button"
                onClick={handleOfficialOAuth}
                disabled={loginLoading}
                className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-[#5865F2] hover:bg-[#4752C4] px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#5865F2]/25 transition active:scale-95 disabled:opacity-50"
              >
                {loginLoading ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Bot className="h-5 w-5" />
                )}
                {loginLoading
                  ? 'جاري التحقق عبر Discord...'
                  : 'تسجيل الدخول وربط حساب Discord'}
              </button>

              {!oauthMeta.oauthConfigured && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-[11px] text-slate-400 leading-relaxed">
                  <p className="font-semibold text-amber-300 mb-1">ملاحظة للإعداد:</p>
                  <p>
                    أضف <span className="font-mono text-slate-200">DISCORD_CLIENT_ID</span> و{' '}
                    <span className="font-mono text-slate-200">DISCORD_CLIENT_SECRET</span> في{' '}
                    <span className="text-slate-200">Settings &gt; Secrets</span>، وأضف رابط الاستدعاء التالي في لوحة مطوري ديسكورد:
                  </p>
                  <code className="mt-1.5 block break-all rounded bg-slate-900 px-2 py-1 font-mono text-[10px] text-indigo-300">
                    {`${window.location.origin}/auth/callback`}
                  </code>
                </div>
              )}

              <p className="text-center text-[11px] text-slate-500">
                يتم التحقق بشكل آمن عبر OAuth 2.0 الرسمي من Discord ولا نطلب أي كلمة مرور أو اسم مستخدم يدوي.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* CLASSIC FOOTER                                             */}
      {/* ────────────────────────────────────────────────────────── */}
      <footer className="border-t border-slate-800/80 bg-[#070709] py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white font-display">STAR VICE</span>
            <span>· البوت الذكي الأقوى لسيرفرات ديسكورد</span>
          </div>

          <div className="flex items-center gap-6">
            <button onClick={() => setCurrentView('landing')} className="hover:text-white transition">الرئيسية</button>
            <button onClick={handleDashboardClick} className="hover:text-white transition">داشبورد البوت</button>
            <button onClick={handleLoginClick} className="hover:text-white transition">تسجيل الدخول</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
