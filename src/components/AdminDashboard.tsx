import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  Edit3,
  Globe,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CATEGORY_LABELS, formatLocalizedDate } from '../lib/formatters';
import { getArticleTitle } from '../lib/i18n';
import type {
  AiActivityLogItem,
  Article,
  ArticleCategory,
  BotCapabilityRequestItem,
  BotLearnedSkillItem,
  ContactMessageItem,
  DiscordChannelOption,
  DiscordStatus,
  Lang,
  SchedulerStatus,
  SiteStats,
  SourceItem,
  VerificationHistoryItem,
  VerificationStatus,
} from '../types';
import { VerificationBadge } from './VerificationBadge';

interface AdminDashboardProps {
  token: string | null;
  lang: Lang;
  onSetToken: (token: string | null) => void;
  onOpenArticle: (slug: string) => void;
  onDataChanged: () => void;
}

type AdminTab = 'news' | 'ai' | 'history' | 'sources' | 'bot-upgrades';

export function AdminDashboard({
  token,
  lang,
  onSetToken,
  onOpenArticle,
  onDataChanged,
}: AdminDashboardProps) {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('news');
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [articles, setArticles] = useState<Article[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [verificationHistory, setVerificationHistory] = useState<VerificationHistoryItem[]>([]);
  const [aiLogs, setAiLogs] = useState<AiActivityLogItem[]>([]);
  const [messages, setMessages] = useState<ContactMessageItem[]>([]);
  const [botUpgradeRequests, setBotUpgradeRequests] = useState<BotCapabilityRequestItem[]>([]);
  const [botLearnedSkills, setBotLearnedSkills] = useState<BotLearnedSkillItem[]>([]);
  const [scheduler, setScheduler] = useState<SchedulerStatus | null>(null);
  const [siteStats, setSiteStats] = useState<SiteStats | null>(null);
  const [discord, setDiscord] = useState<DiscordStatus | null>(null);
  const [discordChannelId, setDiscordChannelId] = useState('');
  const [discordSiteUrl, setDiscordSiteUrl] = useState('');
  const [discordChannels, setDiscordChannels] = useState<DiscordChannelOption[]>([]);
  const [loadingDiscordChannels, setLoadingDiscordChannels] = useState(false);
  const [savingDiscord, setSavingDiscord] = useState(false);
  const [testingDiscord, setTestingDiscord] = useState(false);

  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [newBotToken, setNewBotToken] = useState('');
  const [updatingBotToken, setUpdatingBotToken] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [focusTopic, setFocusTopic] = useState('');
  const [scanning, setScanning] = useState(false);
  const [reverifyingId, setReverifyingId] = useState<number | null>(null);

  // Manual Article Create / Edit State
  const [editingArticle, setEditingArticle] = useState<Partial<Article> | null>(null);
  const [isCreatingArticle, setIsCreatingArticle] = useState(false);

  // Add Source State
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newSourceTier, setNewSourceTier] = useState(2);

  const isEn = lang === 'en';

  const checkAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const res = await fetch('/api/admin/auth-status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = (await res.json()) as { needsSetup: boolean; authenticated: boolean };
      setNeedsSetup(data.needsSetup);
      if (token && !data.authenticated) {
        onSetToken(null);
      }
    } catch {
      // ignore transient network check error
    } finally {
      setAuthStatusLoading(false);
    }
  }, [token, onSetToken]);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoadingOverview(true);
    try {
      const [res, upgRes] = await Promise.all([
        fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/admin/bot-upgrades', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (res.status === 401 || res.status === 403) {
        onSetToken(null);
        return;
      }
      const data = (await res.json()) as {
        articles: Article[];
        sources: SourceItem[];
        verificationHistory: VerificationHistoryItem[];
        aiLogs: AiActivityLogItem[];
        messages: ContactMessageItem[];
        scheduler: SchedulerStatus;
        discord?: DiscordStatus;
        stats?: SiteStats;
      };
      if (upgRes.ok) {
        const upgData = (await upgRes.json()) as {
          requests?: BotCapabilityRequestItem[];
          learnedSkills?: BotLearnedSkillItem[];
        };
        setBotUpgradeRequests(upgData.requests || []);
        setBotLearnedSkills(upgData.learnedSkills || []);
      }
      setArticles(data.articles || []);
      setSources(data.sources || []);
      setVerificationHistory(data.verificationHistory || []);
      setAiLogs(data.aiLogs || []);
      setMessages(data.messages || []);
      setScheduler(data.scheduler || null);
      if (data.stats) setSiteStats(data.stats);
      if (data.discord) {
        setDiscord(data.discord);
        setDiscordChannelId(data.discord.channelId || '');
        setDiscordSiteUrl(data.discord.siteUrl || '');
      }
    } catch {
      setActionBanner({
        type: 'err',
        text: isEn ? 'Failed to load admin overview.' : 'تعذر تحميل بيانات لوحة الإدارة.',
      });
    } finally {
      setLoadingOverview(false);
    }
  }, [token, onSetToken, isEn]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    if (token) {
      void loadOverview();
    }
  }, [token, loadOverview]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 8) {
      setAuthError(
        isEn ? 'Password must be at least 8 characters.' : 'يجب أن لا تقل كلمة المرور عن 8 أحرف.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setAuthError(isEn ? 'Passwords do not match.' : 'كلمتا المرور غير متطابقتين.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(
          data.error || (isEn ? 'Failed to configure password.' : 'تعذر تهيئة كلمة مرور الإدارة.')
        );
      }
      setPassword('');
      setConfirmPassword('');
      setNeedsSetup(false);
      onSetToken(data.token);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : isEn ? 'Account setup failed.' : 'فشل إعداد الحساب.'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || (isEn ? 'Invalid credentials.' : 'بيانات الدخول غير صحيحة.'));
      }
      setPassword('');
      onSetToken(data.token);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : isEn ? 'Login failed.' : 'تعذر تسجيل الدخول.'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRunScan = async () => {
    if (!token || scanning) return;
    setScanning(true);
    setActionBanner(null);
    try {
      const res = await fetch('/api/admin/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ focusTopic }),
      });
      const data = (await res.json()) as {
        result?: { summary_ar: string };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          data.error || (isEn ? 'Failed to run AI discovery scan.' : 'تعذر تنفيذ دورة البحث الآلي.')
        );
      }
      setActionBanner({
        type: 'ok',
        text: data.result?.summary_ar || (isEn ? 'Scan completed.' : 'تم إكمال الفحص بنجاح.'),
      });
      setFocusTopic('');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Scan failed.' : 'حدث خطأ أثناء الفحص.',
      });
    } finally {
      setScanning(false);
    }
  };

  const handleReverifyArticle = async (id: number) => {
    if (!token) return;
    setReverifyingId(id);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/admin/articles/${id}/reverify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Re-verification failed.' : 'فشل إعادة التحقق.'));
      setActionBanner({
        type: 'ok',
        text: isEn
          ? 'Article re-verified via live web search and history updated.'
          : 'تمت إعادة فحص المقال عبر محرك البحث المباشر وتحديث سجل التحقق.',
      });
      await loadOverview();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to re-verify.' : 'تعذر إعادة التحقق.',
      });
    } finally {
      setReverifyingId(null);
    }
  };

  const handleSaveArticle = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !editingArticle) return;
    setActionBanner(null);

    const url = isCreatingArticle
      ? '/api/admin/articles'
      : `/api/admin/articles/${editingArticle.id}`;
    const method = isCreatingArticle ? 'POST' : 'PUT';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editingArticle),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to save article.' : 'تعذر حفظ المقال.'));
      setEditingArticle(null);
      setIsCreatingArticle(false);
      setActionBanner({
        type: 'ok',
        text: isCreatingArticle
          ? isEn
            ? 'New article published.'
            : 'تم نشر المقال الجديد.'
          : isEn
            ? 'Article updated successfully.'
            : 'تم تحديث المقال بنجاح.',
      });
      await loadOverview();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Save failed.' : 'تعذر الحفظ.',
      });
    }
  };

  const handleDeleteArticle = async (id: number) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/articles/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(isEn ? 'Failed to delete article.' : 'تعذر حذف المقال.');
      setActionBanner({
        type: 'ok',
        text: isEn ? 'Article deleted from database.' : 'تم حذف المقال من قاعدة البيانات.',
      });
      await loadOverview();
      onDataChanged();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Delete failed.' : 'فشل الحذف.',
      });
    }
  };

  const handleUpdateSettings = async (patch: {
    autoPublishEnabled?: boolean;
    intervalMinutes?: number;
    dailyAiLimit?: number;
  }) => {
    if (!token) return;
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        scheduler?: SchedulerStatus;
        stats?: SiteStats;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to update settings.' : 'تعذر تحديث الإعدادات.'));
      if (data.scheduler) setScheduler(data.scheduler);
      if (data.stats) setSiteStats(data.stats);
      setActionBanner({
        type: 'ok',
        text: isEn
          ? 'Server scheduler & daily limit settings updated.'
          : 'تم تحديث إعدادات الجدولة والحد اليومي بنجاح.',
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Settings update failed.' : 'فشل حفظ الإعدادات.',
      });
    }
  };

  const handleLoadDiscordChannels = async () => {
    if (!token) return;
    setLoadingDiscordChannels(true);
    setActionBanner(null);
    try {
      const res = await fetch('/api/admin/discord/channels', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        channels?: DiscordChannelOption[];
        discord?: DiscordStatus;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to fetch channels.' : 'تعذر جلب القنوات.'));
      setDiscordChannels(data.channels || []);
      if (data.discord) setDiscord(data.discord);
      if ((data.channels || []).length === 0) {
        setActionBanner({
          type: 'err',
          text: isEn
            ? 'No text channels found. Make sure the bot is invited to your server.'
            : 'لم يتم العثور على قنوات نصية. تأكد من دعوة البوت إلى خادم ديسكورد.',
        });
      }
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Error loading channels.' : 'تعذر جلب قنوات ديسكورد.',
      });
    } finally {
      setLoadingDiscordChannels(false);
    }
  };

  const handleSaveDiscord = async (overrideEnabled?: boolean) => {
    if (!token) return;
    setSavingDiscord(true);
    setActionBanner(null);
    try {
      const res = await fetch('/api/admin/discord/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          enabled: overrideEnabled ?? discord?.enabled ?? true,
          channelId: discordChannelId,
          siteUrl: discordSiteUrl,
        }),
      });
      const data = (await res.json()) as { discord?: DiscordStatus; error?: string };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to save Discord settings.' : 'تعذر حفظ إعدادات ديسكورد.'));
      if (data.discord) {
        setDiscord(data.discord);
        setDiscordChannelId(data.discord.channelId || '');
        setDiscordSiteUrl(data.discord.siteUrl || '');
      }
      setActionBanner({
        type: 'ok',
        text: isEn ? 'Discord bot settings saved.' : 'تم حفظ إعدادات بوت ديسكورد بنجاح.',
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to save.' : 'فشل الحفظ.',
      });
    } finally {
      setSavingDiscord(false);
    }
  };

  const handleTestDiscord = async () => {
    if (!token) return;
    setTestingDiscord(true);
    setActionBanner(null);
    try {
      const res = await fetch('/api/admin/discord/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { discord?: DiscordStatus; error?: string };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Test message failed.' : 'تعذر إرسال رسالة الاختبار.'));
      if (data.discord) setDiscord(data.discord);
      setActionBanner({
        type: 'ok',
        text: isEn ? 'Test announcement sent to Discord!' : 'تم إرسال رسالة الاختبار إلى قناة ديسكورد بنجاح!',
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Test failed.' : 'فشل الاختبار.',
      });
    } finally {
      setTestingDiscord(false);
    }
  };

  const handleAddSource = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await fetch('/api/admin/sources', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newSourceName,
          url: newSourceUrl,
          priority_tier: newSourceTier,
          source_type: newSourceTier === 1 ? 'official_site' : 'press',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to add source.' : 'تعذر إضافة المصدر.'));
      setNewSourceName('');
      setNewSourceUrl('');
      setActionBanner({
        type: 'ok',
        text: isEn ? 'Source added to monitoring list.' : 'تمت إضافة المصدر إلى قائمة المراقبة.',
      });
      await loadOverview();
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Error adding source.' : 'خطأ في إضافة المصدر.',
      });
    }
  };

  const handleToggleSource = async (src: SourceItem) => {
    if (!token) return;
    await fetch(`/api/admin/sources/${src.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled: !src.enabled }),
    });
    await loadOverview();
  };

  const handleDeleteSource = async (id: number) => {
    if (!token) return;
    await fetch(`/api/admin/sources/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadOverview();
  };

  const handleUpdateBotToken = async () => {
    if (!newBotToken.trim()) return;
    setUpdatingBotToken(true);
    try {
      const res = await fetch('/api/bot/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: newBotToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionBanner({ type: 'err', text: data.error || 'فشل تحديث التوكن' });
      } else {
        setActionBanner({
          type: 'ok',
          text: isEn ? 'Discord bot token updated & Tiro reconnected successfully!' : 'تم تحديث التوكن وإعادة تشغيل تيرو وربطه بنجاح!',
        });
        setNewBotToken('');
        await loadOverview();
      }
    } catch (e: any) {
      setActionBanner({ type: 'err', text: e?.message || 'Network error' });
    } finally {
      setUpdatingBotToken(false);
    }
  };

  if (authStatusLoading) {
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center text-slate-300 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-purple-400 mx-auto" />
        <p className="text-sm">{isEn ? 'Checking admin session...' : 'جاري التحقق من جلسة الإدارة...'}</p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-2xl border border-purple-500/30 bg-[#0E0E17] p-7 space-y-6 shadow-2xl shadow-purple-950/30">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300 mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-extrabold text-white">
              {needsSetup
                ? isEn
                  ? 'Initialize STAR VICE Admin Password'
                  : 'تفعيل حساب مدير STAR VICE'
                : isEn
                  ? 'Admin Console Sign In'
                  : 'تسجيل دخول لوحة الإدارة'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {needsSetup
                ? isEn
                  ? 'First-run setup: create a strong administrator password to protect editorial controls and sources.'
                  : 'أول تشغيل: أنشئ كلمة مرور قوية لحماية لوحة التحكم والمصادر والمقالات.'
                : isEn
                  ? 'Enter your administrator password to manage news, AI monitoring, and sources.'
                  : 'أدخل كلمة مرور المدير للوصول إلى إدارة الأخبار ومراقبة الذكاء الاصطناعي.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-4 py-2.5 text-xs sm:text-sm text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={needsSetup ? handleSetupSubmit : handleLoginSubmit} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {isEn ? 'Password' : 'كلمة المرور'}
              </span>
              <input
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                placeholder="••••••••••••"
                className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
              />
            </label>

            {needsSetup && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-300">
                  {isEn ? 'Confirm Password' : 'تأكيد كلمة المرور'}
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  dir="ltr"
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {authSubmitting
                ? isEn
                  ? 'Verifying...'
                  : 'جاري التحقق...'
                : needsSetup
                  ? isEn
                    ? 'Save Password & Enter'
                    : 'حفظ كلمة المرور والدخول'
                  : isEn
                    ? 'Sign In'
                    : 'دخول لوحة الإدارة'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredArticles = articles.filter((a) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      a.title_ar.toLowerCase().includes(q) ||
      a.summary_ar.toLowerCase().includes(q) ||
      (a.title_en || '').toLowerCase().includes(q) ||
      (a.summary_en || '').toLowerCase().includes(q);
    const matchesStatus =
      filterStatus === 'all' || a.verification_status === filterStatus || a.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const textAlign = isEn ? 'text-left' : 'text-right';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div className="space-y-1">
          <div className="font-display text-xs tracking-widest text-purple-400" dir="ltr">
            STAR VICE · ADMINISTRATION CONSOLE
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {isEn
              ? 'Editorial Command, AI Monitoring & Fact-Check Console'
              : 'مركز القيادة وإدارة الأخبار والذكاء الاصطناعي'}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loadingOverview}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:border-purple-400/50 text-xs sm:text-sm text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh' : 'تحديث البيانات'}</span>
          </button>

          <button
            type="button"
            onClick={() => onSetToken(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-500/35 bg-rose-950/25 hover:bg-rose-950/40 text-xs sm:text-sm text-rose-200 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{isEn ? 'Sign Out' : 'تسجيل الخروج'}</span>
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            actionBanner.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs underline cursor-pointer"
          >
            {isEn ? 'Dismiss' : 'إغلاق'}
          </button>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl border border-white/10 bg-[#0E0E17] w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('news')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'news' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>
            {isEn ? `News Management (${articles.length})` : `إدارة الأخبار (${articles.length})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'ai' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>{isEn ? 'AI Activity & Scheduler' : 'نشاط AI والجدولة'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'history' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          <History className="w-4 h-4" />
          <span>
            {isEn
              ? `Verification History (${verificationHistory.length})`
              : `سجل التحقق (${verificationHistory.length})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sources')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'sources' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>
            {isEn ? `Sources & Inbox (${sources.length})` : `المصادر والرسائل (${sources.length})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bot-upgrades')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'bot-upgrades' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Bot className="w-4 h-4" />
          <span>
            {isEn
              ? `Bot Upgrades (${botUpgradeRequests.length})`
              : `طلبات تطوير البوت (${botUpgradeRequests.length})`}
          </span>
        </button>
      </div>

      {/* TAB 1: NEWS MANAGEMENT */}
      {activeTab === 'news' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search
                  className={`w-4 h-4 text-slate-400 absolute ${
                    isEn ? 'left-3' : 'right-3'
                  } top-1/2 -translate-y-1/2`}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search titles or summaries...' : 'بحث في العناوين والملخصات...'}
                  className={`w-full rounded-lg border border-white/15 bg-[#0E0E17] ${
                    isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
                  } py-2 text-sm text-white focus:border-purple-500 focus:outline-none`}
                />
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0E0E17] px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none"
              >
                <option value="all">{isEn ? 'All Statuses' : 'كل الحالات'}</option>
                <option value="OFFICIAL">
                  {isEn ? 'OFFICIAL · Confirmed' : 'OFFICIAL · مؤكد رسمياً'}
                </option>
                <option value="UNCONFIRMED">
                  {isEn ? 'UNCONFIRMED · Pending' : 'UNCONFIRMED · غير مؤكد'}
                </option>
                <option value="FALSE_MISLEADING">
                  {isEn ? 'FALSE / MISLEADING' : 'FALSE / MISLEADING · مضلل'}
                </option>
                <option value="draft">{isEn ? 'Drafts' : 'مسودات (Draft)'}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsCreatingArticle(true);
                setEditingArticle({
                  title_ar: '',
                  summary_ar: '',
                  content_ar: '',
                  title_en: '',
                  summary_en: '',
                  content_en: '',
                  category: 'gta_vi',
                  verification_status: 'OFFICIAL',
                  verification_reason_ar: '',
                  ai_analysis_ar: '',
                  youtube_video_ar: '',
                  youtube_title_ar: '',
                  youtube_video_en: '',
                  youtube_title_en: '',
                  status: 'published',
                  is_featured: false,
                });
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Create Manual Article' : 'إنشاء مقال يدوي'}</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0E0E17]">
            <table className={`w-full ${textAlign} text-sm`}>
              <thead className="border-b border-white/10 text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Title' : 'العنوان'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Category' : 'التصنيف'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Verification' : 'حالة التحقق'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Status' : 'النشر'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Last Checked' : 'آخر فحص'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Actions' : 'إجراءات'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filteredArticles.map((art) => (
                  <tr key={art.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3.5 max-w-md">
                      <button
                        type="button"
                        onClick={() => onOpenArticle(art.slug)}
                        className={`font-semibold text-white hover:text-purple-300 ${textAlign} line-clamp-1 cursor-pointer`}
                      >
                        {getArticleTitle(art, lang)}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300 whitespace-nowrap">
                      {CATEGORY_LABELS[art.category]?.[lang]}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <VerificationBadge status={art.verification_status} lang={lang} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300 whitespace-nowrap">
                      {art.status === 'published'
                        ? isEn
                          ? 'Published'
                          : 'منشور'
                        : art.status === 'draft'
                          ? isEn
                            ? 'Draft'
                            : 'مسودة'
                          : isEn
                            ? 'Archived'
                            : 'مؤرشف'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {formatLocalizedDate(art.last_verified_at, lang)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCreatingArticle(false);
                            setEditingArticle({ ...art });
                          }}
                          className="p-1.5 rounded-md border border-white/10 text-slate-300 hover:text-white hover:border-purple-400/50 cursor-pointer"
                          title={isEn ? 'Edit Article' : 'تعديل المقال'}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReverifyArticle(art.id)}
                          disabled={reverifyingId === art.id}
                          className="p-1.5 rounded-md border border-white/10 text-purple-300 hover:text-white hover:border-purple-400/50 cursor-pointer disabled:opacity-50"
                          title={isEn ? 'Re-verify with AI' : 'إعادة التحقق بالذكاء الاصطناعي'}
                        >
                          {reverifyingId === art.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteArticle(art.id)}
                          className="p-1.5 rounded-md border border-white/10 text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                          title={isEn ? 'Delete Article' : 'حذف المقال'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: AI ACTIVITY & SCHEDULER CONTROLS */}
      {activeTab === 'ai' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Scheduler & Auto-Publishing Control Card */}
            <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0E0E17] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">
                  {isEn ? 'Autonomous Monitoring & Publishing' : 'إعدادات الرصد الآلي والنشر'}
                </h2>
                <span className="text-xs font-semibold text-emerald-400">
                  {scheduler?.active
                    ? isEn
                      ? 'Scheduler Running'
                      : 'المجدول الخادمي يعمل'
                    : isEn
                      ? 'Stopped'
                      : 'متوقف'}
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-300 tabular-nums border-y border-white/10 py-4">
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    {isEn ? 'Last Scan Run:' : 'آخر دورة رصد:'}
                  </span>
                  <span>{formatLocalizedDate(scheduler?.lastRunAt, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    {isEn ? 'Next Scheduled Scan:' : 'الدورة المجدولة القادمة:'}
                  </span>
                  <span>{formatLocalizedDate(scheduler?.nextRunAt, lang)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {isEn ? 'Auto-Publish Discovered News' : 'النشر التلقائي للأخبار المكتشفة'}
                  </div>
                  <div className="text-xs text-slate-400">
                    {isEn
                      ? 'When disabled, discoveries are saved as drafts for review'
                      : 'عند التعطيل تُحفظ الاكتشافات كمسودات للمراجعة اليدوية'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleUpdateSettings({
                      autoPublishEnabled: !(scheduler?.autoPublishEnabled ?? true),
                    })
                  }
                  className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    scheduler?.autoPublishEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {scheduler?.autoPublishEnabled
                    ? isEn
                      ? 'Enabled'
                      : 'مفعّل'
                    : isEn
                      ? 'Drafts Only'
                      : 'مسودة فقط'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <label htmlFor="scan-interval" className="text-sm font-semibold text-white">
                  {isEn ? 'Scan Interval (Minutes)' : 'فترة المسح الدوري (بالدقائق)'}
                </label>
                <select
                  id="scan-interval"
                  value={scheduler?.intervalMinutes ?? 5}
                  onChange={(e) =>
                    void handleUpdateSettings({ intervalMinutes: Number(e.target.value) })
                  }
                  className="rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white tabular-nums"
                >
                  <option value={5}>{isEn ? 'Every 5 min' : 'كل 5 دقائق'}</option>
                  <option value={15}>{isEn ? 'Every 15 min' : 'كل 15 دقيقة'}</option>
                  <option value={30}>{isEn ? 'Every 30 min' : 'كل 30 دقيقة'}</option>
                  <option value={60}>{isEn ? 'Every 60 min' : 'كل 60 دقيقة'}</option>
                  <option value={120}>{isEn ? 'Every 2 hours' : 'كل ساعتين'}</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <label htmlFor="daily-limit" className="text-sm font-semibold text-white">
                    {isEn ? 'Daily Auto-News Cap' : 'الحد اليومي للأخبار التلقائية'}
                  </label>
                  <div className="text-xs text-slate-400 tabular-nums">
                    {isEn
                      ? `Today: ${siteStats?.dailyAiUsed ?? 0} / ${siteStats?.dailyAiLimit ?? 5} (User & Discord Q&A bypass)`
                      : `اليوم: ${siteStats?.dailyAiUsed ?? 0} / ${siteStats?.dailyAiLimit ?? 5} (أسئلة الموقع وديسكورد مستثناة)`}
                  </div>
                </div>
                <select
                  id="daily-limit"
                  value={siteStats?.dailyAiLimit ?? 5}
                  onChange={(e) =>
                    void handleUpdateSettings({ dailyAiLimit: Number(e.target.value) })
                  }
                  className="rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white tabular-nums"
                >
                  <option value={3}>{isEn ? '3 / day' : '3 يومياً'}</option>
                  <option value={5}>{isEn ? '5 / day' : '5 يومياً'}</option>
                  <option value={8}>{isEn ? '8 / day' : '8 يومياً'}</option>
                  <option value={10}>{isEn ? '10 / day' : '10 يومياً'}</option>
                </select>
              </div>
            </div>

            {/* Manual Trigger Card */}
            <div className="lg:col-span-7 rounded-2xl border border-purple-500/30 bg-[#0E0E17] p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-white">
                  {isEn ? 'Run On-Demand Discovery & Verification' : 'تشغيل دورة اكتشاف وتحقق فورية'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400">
                  {isEn
                    ? 'Searches live web feeds, validates against official sources, attaches bilingual YouTube explanation videos, and publishes verified articles.'
                    : 'يستخدم الخادم البحث الحي في الويب ومطابقة المصادر الرسمية لتوليد تقارير ثنائية اللغة مع فيديوهات شرح يوتيوب دون تكرار.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Optional focus topic (e.g. GTA VI Trailer or Take-Two earnings)...'
                      : 'موضوع محدد اختياري (مثال: GTA VI Trailer أو Take-Two earnings)...'
                  }
                  className="flex-1 rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleRunScan()}
                  disabled={scanning}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  {scanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isEn ? 'Scanning...' : 'جاري البحث والتحقق...'}</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      <span>{isEn ? 'Run Scan Now' : 'تشغيل المسح الآلي الآن'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Discord Bot Auto-Post Card */}
          <div className="rounded-2xl border border-indigo-500/30 bg-[#0E0E17] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-white font-bold text-lg">
                  <MessageSquare className="w-5 h-5 text-indigo-400" />
                  <h2>{isEn ? 'Discord Auto-Posting Bot' : 'بوت النشر التلقائي في ديسكورد'}</h2>
                </div>
                <p className="text-xs sm:text-sm text-slate-400">
                  {isEn
                    ? 'Monitors Rockstar Newswire, @RockstarGames YouTube, and global gaming news. Operates 100% via natural language (@mention, reply, or DM) with zero slash commands — just talk to the bot to set rooms, manage roles/channels, build servers, or check news.'
                    : 'يراقب أخبار الألعاب العالمية وموقع روكستار الرسمي وقناة @RockstarGames على يوتيوب. يعمل البوت 100% بفهم الكلام الطبيعي (بالمنشن أو الرد أو الخاص) بدون أي أوامر (/) — اطلب منه مثلاً تحديد روم الأخبار أو إعطائك رتبة الإشعارات أو بناء سيرفر بالكلام مباشرة.'}
                </p>
                {discord?.connected && discord.username && (
                  <p className="text-xs text-emerald-300 font-mono" dir="ltr">
                    Connected: {discord.username} · Natural Language Mode (Zero / commands) · Role:{' '}
                    {discord.roleId ? `${discord.roleName || 'أخبار روكستار'} (${discord.roleId})` : 'Auto-created via mention'}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded-lg border ${
                    discord?.ready
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                  }`}
                >
                  {discord?.ready
                    ? isEn
                      ? 'Ready & Active'
                      : 'جاهز ومفعّل'
                    : !discord?.tokenConfigured
                      ? isEn
                        ? 'Needs DISCORD_BOT_TOKEN Secret'
                        : 'بانتظار DISCORD_BOT_TOKEN'
                      : !discord?.channelId
                        ? isEn
                          ? 'Select Channel'
                          : 'حدد القناة'
                        : isEn
                          ? 'Paused'
                          : 'متوقف مؤقتاً'}
                </span>

                <button
                  type="button"
                  onClick={() => void handleSaveDiscord(!(discord?.enabled ?? true))}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    discord?.enabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {discord?.enabled ? (isEn ? 'Enabled' : 'مفعّل') : isEn ? 'Disabled' : 'معطّل'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <span>{isEn ? 'Discord Bot Token & Connection' : 'توكن البوت وحالة اتصال تيرو (Discord Token)'}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        discord?.tokenConfigured
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {discord?.tokenConfigured ? (isEn ? 'Token Stored' : 'التوكن مسجل') : isEn ? 'Token Missing or Expired' : 'التوكن غير مسجل أو منتهي'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {isEn
                      ? 'If the token was reset or invalidated on Discord (Error 401: Unauthorized), paste the fresh token below to reconnect Tiro instantly.'
                      : 'إذا تم عمل Reset Token في ديسكورد أو ظهر خطأ 401: Unauthorized، الصق التوكن الجديد هنا وسيتم ربط تيرو فوراً بدون توقف.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                <input
                  type="password"
                  placeholder={isEn ? 'Paste fresh Discord Bot Token...' : 'الصق توكن ديسكورد الجديد هنا...'}
                  value={newBotToken}
                  onChange={(e) => setNewBotToken(e.target.value)}
                  className="w-full flex-1 rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => void handleUpdateBotToken()}
                  disabled={updatingBotToken || !newBotToken.trim()}
                  className="w-full sm:w-auto px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updatingBotToken ? 'animate-spin' : ''}`} />
                  <span>{updatingBotToken ? (isEn ? 'Connecting...' : 'جاري الربط...') : isEn ? 'Update & Connect Tiro' : 'تحديث وربط تيرو فوراً'}</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-400 bg-white/5 p-2.5 rounded-lg space-y-1">
                <div className="font-semibold text-slate-300">{isEn ? 'How to get a fresh token in 10 seconds:' : 'طريقة الحصول على التوكن الجديد في 10 ثوانٍ:'}</div>
                <div>
                  1. {isEn ? 'Open' : 'افتح'} <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer" className="text-indigo-400 underline">Discord Developer Portal</a>
                </div>
                <div>2. {isEn ? 'Select your app → click "Bot" in the left menu' : 'اختر تطبيقك ثم اضغط على قسم "Bot" من القائمة الجانبية'}</div>
                <div>3. {isEn ? 'Click "Reset Token" → copy the token' : 'اضغط على "Reset Token" ثم انسخ التوكن'}</div>
                <div>4. {isEn ? 'Paste it above or put it in Settings → Secrets as DISCORD_BOT_TOKEN' : 'الصقه في الحقل أعلاه أو ضعه في Secrets باسم DISCORD_BOT_TOKEN'}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="discord-channel-id" className="text-xs font-semibold text-slate-300">
                      {isEn ? 'Discord Channel ID' : 'معرّف قناة ديسكورد (Channel ID)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleLoadDiscordChannels()}
                      disabled={!discord?.tokenConfigured || loadingDiscordChannels}
                      className="inline-flex items-center gap-1.5 text-xs text-indigo-300 hover:text-indigo-200 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingDiscordChannels ? 'animate-spin' : ''}`} />
                      <span>{isEn ? 'Load Bot Channels' : 'جلب قنوات البوت'}</span>
                    </button>
                  </div>

                  {discordChannels.length > 0 && (
                    <select
                      value={discordChannelId}
                      onChange={(e) => setDiscordChannelId(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                    >
                      <option value="">{isEn ? '-- Choose a channel --' : '-- اختر قناة --'}</option>
                      {discordChannels.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.guildName} · #{ch.name} ({ch.id})
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    id="discord-channel-id"
                    type="text"
                    dir="ltr"
                    value={discordChannelId}
                    onChange={(e) => setDiscordChannelId(e.target.value)}
                    placeholder="1234567890123456789"
                    className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2 text-sm text-white font-mono focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-300">
                    {isEn ? 'Public Site URL (used for news links)' : 'رابط الموقع العام (لروابط الأخبار)'}
                  </span>
                  <input
                    type="url"
                    dir="ltr"
                    value={discordSiteUrl}
                    onChange={(e) => setDiscordSiteUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3.5 py-2 text-sm text-white font-mono focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveDiscord()}
                    disabled={savingDiscord}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    {savingDiscord
                      ? isEn
                        ? 'Saving...'
                        : 'جاري الحفظ...'
                      : isEn
                        ? 'Save Discord Settings'
                        : 'حفظ إعدادات ديسكورد'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleTestDiscord()}
                    disabled={testingDiscord || !discord?.tokenConfigured || !discord?.channelId}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-400/40 bg-indigo-950/30 hover:bg-indigo-900/40 disabled:opacity-50 text-indigo-200 text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {testingDiscord
                        ? isEn
                          ? 'Sending...'
                          : 'جاري الإرسال...'
                        : isEn
                          ? 'Send Test Message'
                          : 'إرسال رسالة اختبار'}
                    </span>
                  </button>

                  {discord && discord.sentCount > 0 && (
                    <span className="text-xs text-slate-400 tabular-nums">
                      {isEn
                        ? `${discord.sentCount} articles sent`
                        : `تم نشر ${discord.sentCount} خبر في ديسكورد`}
                    </span>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#07070B] p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  {isEn ? 'Message Format Preview' : 'معاينة شكل رسالة البوت'}
                </div>
                <pre
                  className="text-xs sm:text-sm text-slate-100 whitespace-pre-wrap font-sans leading-relaxed"
                  dir="rtl"
                >
                  {`╭───────────────────────╮\n# ✦ عنوان خبر روكستار الرسمي\n╰───────────────────────╯\n\n📌 لتفاصيل أكثر:\nاضغط على الرابط التالي لقراءة الخبر كاملاً والمصدر الرسمي:\n${discordSiteUrl || 'https://...'}/article/news-slug\n\n@${discord?.roleName || 'أخبار روكستار'}`}
                </pre>
              </div>
            </div>

            {/* Global Bot Profile Editor (Owner Only) */}
            <div className="rounded-2xl border border-purple-500/35 bg-[#0E0E17] p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <Bot className="w-5 h-5 text-purple-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {isEn ? 'Global Bot Profile & Identity' : 'تخصيص بروفايل البوت العام (الصورة، الاسم، والبايو)'}
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    {isEn
                      ? 'Exclusive to you (site admin/owner). Instantly updates the Discord bot global user profile across all servers.'
                      : 'متاحة لك وحدك (مالك الموقع/الإدارة). تُحدث اسم وصورة وبايو بوت ديسكورد رسمياً في جميع السيرفرات فوراً.'}
                  </p>
                </div>
              </div>

              <GlobalBotProfileEditor token={token} lang={lang} onNotify={(text) => setActionBanner({ type: 'ok', text })} />
            </div>
          </div>

          {/* Activity Logs Table */}
          <div className="rounded-xl border border-white/10 bg-[#0E0E17] overflow-x-auto">
            <table className={`w-full ${textAlign} text-sm`}>
              <thead className="border-b border-white/10 text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Job' : 'العملية'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Summary' : 'الملخص'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'New / Updated' : 'جديد / محدّث'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Duration' : 'المدة'}</th>
                  <th className="px-4 py-3.5 font-semibold">{isEn ? 'Timestamp' : 'التوقيت'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {aiLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 text-xs font-mono text-purple-300" dir="ltr">
                      {log.job_type}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={
                          log.status === 'completed' ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {log.status === 'completed'
                          ? isEn
                            ? 'Completed'
                            : 'مكتمل'
                          : isEn
                            ? 'Error'
                            : 'خطأ'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs sm:text-sm text-slate-200 max-w-md">
                      <div>{log.summary_ar}</div>
                      {log.error_message && (
                        <div className="text-xs text-rose-400 mt-1 font-mono" dir="ltr">
                          {log.error_message}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300 tabular-nums">
                      +{log.articles_discovered} / ↻{log.articles_updated}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 tabular-nums font-mono" dir="ltr">
                      {log.duration_ms}ms
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {formatLocalizedDate(log.created_at, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: VERIFICATION HISTORY */}
      {activeTab === 'history' && (
        <div className="rounded-xl border border-white/10 bg-[#0E0E17] overflow-x-auto">
          <table className={`w-full ${textAlign} text-sm`}>
            <thead className="border-b border-white/10 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Article' : 'المقال'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Status Change' : 'التغير في الحالة'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Reason' : 'السبب'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Verified By' : 'بواسطة'}</th>
                <th className="px-4 py-3.5 font-semibold">{isEn ? 'Date' : 'التاريخ'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {verificationHistory.map((vh) => (
                <tr key={vh.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3.5 text-sm font-medium text-white max-w-xs">
                    <span className="line-clamp-1">
                      {isEn
                        ? vh.article_title_en || vh.article_title || `#${vh.article_id}`
                        : vh.article_title || `#${vh.article_id}`}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-2 text-xs">
                      {vh.previous_status && (
                        <span className="text-slate-400 font-mono">{vh.previous_status} →</span>
                      )}
                      <VerificationBadge status={vh.new_status} lang={lang} />
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-300 max-w-md">{vh.reason_ar}</td>
                  <td className="px-4 py-3.5 text-xs text-purple-300 whitespace-nowrap">
                    {vh.verified_by === 'admin_manual'
                      ? isEn
                        ? 'Admin Edit'
                        : 'تحرير إداري'
                      : isEn
                        ? 'AI Autonomous'
                        : 'تحقق AI آلي'}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                    {formatLocalizedDate(vh.created_at, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: SOURCES & CONTACT INBOX */}
      {activeTab === 'sources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <form
              onSubmit={handleAddSource}
              className="rounded-xl border border-white/10 bg-[#0E0E17] p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-white">
                {isEn ? 'Add Monitored Source' : 'إضافة مصدر مراقبة جديد'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  placeholder={isEn ? 'Source name' : 'اسم المصدر'}
                  className="rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
                <input
                  type="url"
                  required
                  value={newSourceUrl}
                  onChange={(e) => setNewSourceUrl(e.target.value)}
                  placeholder="https://..."
                  dir="ltr"
                  className="rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
                />
                <select
                  value={newSourceTier}
                  onChange={(e) => setNewSourceTier(Number(e.target.value))}
                  className="rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                >
                  <option value={1}>
                    {isEn ? 'Tier 1 — Official Primary' : 'Tier 1 — رسمي أولي'}
                  </option>
                  <option value={2}>
                    {isEn ? 'Tier 2 — Verified Social' : 'Tier 2 — حساب موثق'}
                  </option>
                  <option value={3}>
                    {isEn ? 'Tier 3 — Gaming Press' : 'Tier 3 — صحافة ألعاب'}
                  </option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {isEn ? 'Add Source' : 'إضافة المصدر'}
              </button>
            </form>

            <div className="rounded-xl border border-white/10 bg-[#0E0E17] divide-y divide-white/10">
              {sources.map((src) => (
                <div key={src.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{src.name}</div>
                    <div className="text-xs text-slate-400 font-mono truncate" dir="ltr">
                      Tier {src.priority_tier} · {src.url}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleSource(src)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        src.enabled
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-white/5 text-slate-400 border border-white/10'
                      }`}
                    >
                      {src.enabled ? (isEn ? 'Enabled' : 'مفعّل') : isEn ? 'Disabled' : 'معطّل'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSource(src.id)}
                      className="p-1.5 rounded-md border border-white/10 text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                      title={isEn ? 'Delete Source' : 'حذف المصدر'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#0E0E17] p-5 space-y-4">
            <div className="flex items-center gap-2 text-white font-bold">
              <Mail className="w-4 h-4 text-purple-400" />
              <h2>
                {isEn ? `Contact Inbox (${messages.length})` : `رسائل نموذج التواصل (${messages.length})`}
              </h2>
            </div>

            {messages.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isEn ? 'No incoming messages yet.' : 'لا توجد رسائل واردة حتى الآن.'}
              </p>
            ) : (
              <div className="space-y-3">
                {messages.map((m) => (
                  <div key={m.id} className="rounded-lg border border-white/10 bg-white/[0.02] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white">{m.name}</span>
                      <span className="text-slate-400 tabular-nums">
                        {formatLocalizedDate(m.created_at, lang)}
                      </span>
                    </div>
                    <div className="text-xs text-purple-300 font-mono" dir="ltr">
                      {m.email}
                    </div>
                    <div className="text-xs font-semibold text-slate-200">{m.subject}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{m.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BOT SELF-IMPROVEMENT UPGRADE REQUESTS */}
      {activeTab === 'bot-upgrades' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#0E0E17] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-white font-bold">
                <Bot className="w-5 h-5 text-purple-400" />
                <h2>
                  {isEn
                    ? 'Missing Capabilities Reported by Bot'
                    : 'طلبات الميزات الناقصة المسجلة من البوت للتطوير الذاتي'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void loadOverview()}
                className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                {isEn ? 'Refresh' : 'تحديث'}
              </button>
            </div>

            {botUpgradeRequests.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                {isEn
                  ? 'No missing capability requests logged yet. When someone asks the Discord bot for a feature beyond its current code, it logs a technical spec here.'
                  : 'لا توجد طلبات مسجلة بعد. عندما تطلب من البوت ميزة جديدة غير موجودة في الكود، سيقوم تلقائياً بتسجيل مواصفاتها هنا لتحديث الكود.'}
              </p>
            ) : (
              <div className="space-y-3">
                {botUpgradeRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-white/10 bg-[#07070B] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{req.missing_capability}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                            req.status === 'resolved'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {req.status === 'resolved'
                            ? isEn
                              ? 'Resolved'
                              : 'مُنفّذ'
                            : isEn
                              ? 'Pending Upgrade'
                              : 'بانتظار التطوير'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        @{req.discord_username} · {formatLocalizedDate(req.created_at, lang)}
                      </span>
                    </div>

                    <div className="text-xs text-slate-300">
                      <strong className="text-slate-400">
                        {isEn ? 'User Request: ' : 'طلب المستخدم: '}
                      </strong>
                      {req.user_request}
                    </div>
                    <div className="text-xs text-sky-300/90 bg-sky-950/20 border border-sky-500/20 rounded p-2.5">
                      <strong className="text-sky-200">
                        {isEn ? 'Technical Spec: ' : 'المواصفة البرمجية المقترحة: '}
                      </strong>
                      {req.suggested_spec}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/admin/bot-upgrades/${req.id}`, {
                            method: 'PATCH',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({
                              status: req.status === 'resolved' ? 'pending' : 'resolved',
                            }),
                          });
                          await loadOverview();
                        }}
                        className="px-3 py-1 rounded border border-emerald-500/30 bg-emerald-600/15 text-emerald-300 text-xs font-semibold cursor-pointer"
                      >
                        {req.status === 'resolved'
                          ? isEn
                            ? 'Mark Pending'
                            : 'إعادة لقيد الانتظار'
                          : isEn
                            ? 'Mark Resolved'
                            : 'تحديد كمنفّذ'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/admin/bot-upgrades/${req.id}`, {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${token}` },
                          });
                          await loadOverview();
                        }}
                        className="px-3 py-1 rounded border border-rose-500/30 bg-rose-600/15 text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        {isEn ? 'Delete' : 'حذف'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#0E0E17] p-5 space-y-4">
            <h2 className="text-base font-bold text-white">
              {isEn
                ? `Bot Learned Rules (${botLearnedSkills.length})`
                : `القواعد المتعلّمة (${botLearnedSkills.length})`}
            </h2>
            {botLearnedSkills.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'No custom rules taught yet.'
                  : 'لم يتم تعليم البوت قواعد خاصة بعد.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {botLearnedSkills.map((sk) => (
                  <div key={sk.id} className="rounded-lg border border-white/10 bg-[#07070B] p-3 space-y-1">
                    <div className="text-xs font-bold text-purple-300">{sk.trigger_phrase}</div>
                    <p className="text-xs text-slate-300">{sk.instruction}</p>
                    <div className="text-[11px] text-slate-500">By {sk.created_by}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Article Modal */}
      {editingArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveArticle}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-purple-500/35 bg-[#0E0E17] p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-purple-400" />
                <span>
                  {isCreatingArticle
                    ? isEn
                      ? 'Create New Article'
                      : 'إنشاء مقال جديد'
                    : isEn
                      ? 'Edit Article, Translations & Videos'
                      : 'تعديل المقال والترجمة وفيديوهات الشرح'}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingArticle(null);
                  setIsCreatingArticle(false);
                }}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  {isEn ? 'Arabic Headline' : 'العنوان الرئيسي (بالعربية)'}
                </span>
                <input
                  type="text"
                  required
                  value={editingArticle.title_ar || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, title_ar: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  {isEn ? 'English Headline' : 'العنوان الرئيسي (بالإنجليزية)'}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={editingArticle.title_en || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, title_en: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">{isEn ? 'Category' : 'التصنيف'}</span>
                <select
                  value={editingArticle.category || 'gta_vi'}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({
                      ...prev,
                      category: e.target.value as ArticleCategory,
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                >
                  <option value="gaming_news">{isEn ? '🎮 Gaming News' : '🎮 أخبار الألعاب'}</option>
                  <option value="gta_vi">GTA VI</option>
                  <option value="gta_online">GTA Online</option>
                  <option value="red_dead">Red Dead Redemption</option>
                  <option value="rockstar_updates">{isEn ? 'Rockstar Updates' : 'تحديثات روكستار'}</option>
                  <option value="rumors_leaks">{isEn ? 'Rumors & Leaks' : 'شائعات وتسريبات'}</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  {isEn ? 'Verification Status' : 'حالة التحقق'}
                </span>
                <select
                  value={editingArticle.verification_status || 'UNCONFIRMED'}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({
                      ...prev,
                      verification_status: e.target.value as VerificationStatus,
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                >
                  <option value="OFFICIAL">OFFICIAL</option>
                  <option value="UNCONFIRMED">UNCONFIRMED</option>
                  <option value="FALSE_MISLEADING">FALSE / MISLEADING</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">{isEn ? 'Publish State' : 'حالة النشر'}</span>
                <select
                  value={editingArticle.status || 'published'}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({
                      ...prev,
                      status: e.target.value as 'published' | 'draft' | 'archived',
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                >
                  <option value="published">{isEn ? 'Published' : 'منشور'}</option>
                  <option value="draft">{isEn ? 'Draft' : 'مسودة'}</option>
                  <option value="archived">{isEn ? 'Archived' : 'مؤرشف'}</option>
                </select>
              </label>
            </div>

            {/* Bilingual YouTube Video Links/IDs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-purple-500/20 bg-white/[0.02] p-3">
              <label className="block space-y-1">
                <span className="text-xs text-purple-300">
                  {isEn ? 'Arabic YouTube Video URL or ID' : 'رابط أو معرف فيديو الشرح العربي (YouTube)'}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="https://youtube.com/watch?v=... or ID"
                  value={editingArticle.youtube_video_ar || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, youtube_video_ar: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-xs text-white font-mono"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-purple-300">
                  {isEn ? 'English YouTube Video URL or ID' : 'رابط أو معرف فيديو الشرح الإنجليزي (YouTube)'}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="https://youtube.com/watch?v=... or ID"
                  value={editingArticle.youtube_video_en || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, youtube_video_en: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-xs text-white font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">{isEn ? 'Arabic Summary' : 'الملخص (عربي)'}</span>
                <textarea
                  rows={2}
                  required
                  value={editingArticle.summary_ar || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, summary_ar: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">{isEn ? 'English Summary' : 'الملخص (إنجليزي)'}</span>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={editingArticle.summary_en || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, summary_en: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  {isEn ? 'Arabic Full Body' : 'نص المقال الكامل (عربي)'}
                </span>
                <textarea
                  rows={5}
                  required
                  value={editingArticle.content_ar || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, content_ar: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  {isEn ? 'English Full Body' : 'نص المقال الكامل (إنجليزي)'}
                </span>
                <textarea
                  rows={5}
                  dir="ltr"
                  value={editingArticle.content_en || ''}
                  onChange={(e) =>
                    setEditingArticle((prev) => ({ ...prev, content_en: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300">
                {isEn ? 'Verification Rationale (AI FACT CHECK)' : 'تفسير التحقق (AI FACT CHECK)'}
              </span>
              <textarea
                rows={2}
                required
                value={editingArticle.verification_reason_ar || ''}
                onChange={(e) =>
                  setEditingArticle((prev) => ({
                    ...prev,
                    verification_reason_ar: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300">
                {isEn ? 'AI Editorial Analysis' : 'تحليل الذكاء الاصطناعي'}
              </span>
              <textarea
                rows={2}
                value={editingArticle.ai_analysis_ar || ''}
                onChange={(e) =>
                  setEditingArticle((prev) => ({ ...prev, ai_analysis_ar: e.target.value }))
                }
                className="w-full rounded-lg border border-white/15 bg-[#07070B] px-3 py-2 text-sm text-white"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingArticle.is_featured)}
                onChange={(e) =>
                  setEditingArticle((prev) => ({ ...prev, is_featured: e.target.checked }))
                }
              />
              <span>
                {isEn ? 'Pin as featured story on homepage' : 'تثبيت كخبر رئيسي في الصفحة الأولى'}
              </span>
            </label>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setEditingArticle(null);
                  setIsCreatingArticle(false);
                }}
                className="px-4 py-2 rounded-lg border border-white/15 text-sm text-slate-300 cursor-pointer"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold cursor-pointer"
              >
                {isEn ? 'Save Changes' : 'حفظ التغييرات'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface GlobalBotProfileEditorProps {
  token: string | null;
  lang: Lang;
  onNotify: (text: string) => void;
}

export function GlobalBotProfileEditor({ token, lang, onNotify }: GlobalBotProfileEditorProps) {
  const isEn = lang === 'en';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [username, setUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [bio, setBio] = useState('');

  const loadProfile = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/discord/global-profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { profile?: { username: string; avatarUrl: string; bio: string } };
      if (data.profile) {
        setUsername(data.profile.username || '');
        setAvatarUrl(data.profile.avatarUrl || '');
        setBio(data.profile.bio || '');
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.append('username', username);
      form.append('bio', bio);
      if (avatarFile) {
        form.append('avatar', avatarFile);
      }

      const res = await fetch('/api/admin/discord/global-profile', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      });
      const data = (await res.json()) as { error?: string; profile?: { username: string; avatarUrl: string; bio: string } };
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث البروفايل.');
      if (data.profile) {
        setUsername(data.profile.username);
        setAvatarUrl(data.profile.avatarUrl);
        setBio(data.profile.bio);
        setAvatarFile(null);
      }
      onNotify(isEn ? 'Global bot profile updated successfully.' : 'تم تحديث بروفايل البوت العام بنجاح.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل تحديث البروفايل.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-6 text-center">
        <Loader2 className="w-5 h-5 animate-spin text-purple-400 mx-auto" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-zinc-400 mb-1">
            {isEn ? 'Bot Username' : 'اسم البوت العام'}
          </label>
          <input
            type="text"
            required
            maxLength={32}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tiro"
            className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-400 mb-1">
            {isEn ? 'Avatar Image File' : 'رفع صورة البروفايل (ملف صورة)'}
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
            className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-1.5 text-xs text-white file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-purple-600 file:text-white hover:file:bg-purple-500 cursor-pointer"
          />
          {avatarUrl && !avatarFile && (
            <div className="flex items-center gap-2 mt-2">
              <img src={avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full object-cover border border-white/20" />
              <span className="text-[11px] text-zinc-400">{isEn ? 'Current avatar' : 'الصورة الحالية'}</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-zinc-400 mb-1">
          {isEn ? 'Bot Bio / About Me' : 'نبذة البوت (Bio)'}
        </label>
        <input
          type="text"
          maxLength={190}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="STAR VICE AI Assistant"
          className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
        />
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{isEn ? 'Save Global Bot Profile' : 'حفظ بروفايل البوت العام'}</span>
        </button>
      </div>
    </form>
  );
}
