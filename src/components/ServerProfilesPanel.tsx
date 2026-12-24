import {
  Bot,
  Check,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Lang, ManagedGuildItem, ManagedGuildSettings, PopularBotItem } from '../types';

interface ServerProfilesPanelProps {
  lang: Lang;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function ServerProfilesPanel({ lang, onNotify }: ServerProfilesPanelProps) {
  const isEn = lang === 'en';
  const [guilds, setGuilds] = useState<ManagedGuildItem[]>([]);
  const [popularBots, setPopularBots] = useState<PopularBotItem[]>([]);
  const [botInviteUrl, setBotInviteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [subTab, setSubTab] = useState<'profile' | 'protection' | 'bots'>('profile');

  // Form draft synced to selected guild
  const [draft, setDraft] = useState<ManagedGuildSettings | null>(null);
  const [saving, setSaving] = useState(false);

  // Custom Bot Client ID invite builder
  const [customBotId, setCustomBotId] = useState('');

  const loadGuilds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/account/guilds', { credentials: 'include' });
      if (!res.ok) throw new Error('تعذر جلب قائمة السيرفرات.');
      const data = (await res.json()) as {
        guilds?: ManagedGuildItem[];
        popularBots?: PopularBotItem[];
        botInviteUrl?: string;
      };
      const list = data.guilds || [];
      setGuilds(list);
      setPopularBots(data.popularBots || []);
      setBotInviteUrl(data.botInviteUrl || '');
      setSelectedGuildId((prev) => {
        if (prev && list.some((g) => g.guildId === prev)) return prev;
        const firstManageable = list.find((g) => g.canManage) || list[0];
        return firstManageable?.guildId || '';
      });
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'تعذر تحميل السيرفرات.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadGuilds();
  }, [loadGuilds]);

  const selectedGuild = guilds.find((g) => g.guildId === selectedGuildId) || null;

  useEffect(() => {
    if (selectedGuild) {
      setDraft({ ...selectedGuild.settings });
    } else {
      setDraft(null);
    }
  }, [selectedGuild]);

  const savePatch = async (patch: Partial<ManagedGuildSettings>, successMsg?: string) => {
    if (!selectedGuild) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/account/guilds/${selectedGuild.guildId}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { settings?: ManagedGuildSettings; error?: string };
      if (!res.ok || !data.settings) throw new Error(data.error || 'تعذر الحفظ.');
      setGuilds((prev) =>
        prev.map((g) =>
          g.guildId === selectedGuild.guildId ? { ...g, settings: data.settings! } : g
        )
      );
      setDraft({ ...data.settings });
      onNotify('ok', successMsg || (isEn ? 'Server settings saved.' : 'تم حفظ إعدادات السيرفر بنجاح.'));
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'فشل الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfileForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    await savePatch(
      {
        bot_nickname: draft.bot_nickname,
        server_profile_bio: draft.server_profile_bio,
        server_tone: draft.server_tone,
        server_instructions: draft.server_instructions,
        server_accent_color: draft.server_accent_color,
        welcome_enabled: draft.welcome_enabled,
        welcome_channel_id: draft.welcome_channel_id,
        welcome_message: draft.welcome_message,
        level_enabled: draft.level_enabled,
        level_mode: draft.level_mode,
      },
      isEn ? 'Server profile & systems updated.' : 'تم تحديث بروفايل السيرفر والترحيب والمستويات.'
    );
  };

  const handleSaveProtectionForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    await savePatch(
      {
        mod_enabled: draft.mod_enabled,
        mod_profanity_enabled: draft.mod_profanity_enabled,
        mod_anti_spam_enabled: draft.mod_anti_spam_enabled,
        mod_anti_links_enabled: draft.mod_anti_links_enabled,
        mod_mute_minutes: draft.mod_mute_minutes,
        mod_max_warnings: draft.mod_max_warnings,
        mod_custom_bad_words: draft.mod_custom_bad_words,
        mod_log_channel_id: draft.mod_log_channel_id,
        ticket_ai_admin_enabled: draft.ticket_ai_admin_enabled,
        message_log_channel_id: draft.message_log_channel_id,
      },
      isEn ? 'Protection & logging rules updated.' : 'تم حفظ قواعد الحماية، إداري التكتات، وسجلات الشات.'
    );
  };

  const handleToggleFullProtection = async (enableAll: boolean) => {
    if (!draft) return;
    const val = enableAll ? 1 : 0;
    await savePatch(
      {
        mod_enabled: val,
        mod_profanity_enabled: val,
        mod_anti_spam_enabled: val,
        mod_anti_links_enabled: val,
      },
      enableAll
        ? 'تم تفعيل وضع الحماية الكامل (كلام سيء + سبام + روابط + ميوت منظم).'
        : 'تم إيقاف وضع الحماية التلقائية في هذا السيرفر.'
    );
  };

  const buildBotInviteUrl = (clientId: string, permissions = '8') => {
    const cleanId = clientId.replace(/[^\d]/g, '');
    if (!cleanId) return '';
    const guildParam = selectedGuild ? `&guild_id=${encodeURIComponent(selectedGuild.guildId)}` : '';
    return `https://discord.com/oauth2/authorize?client_id=${cleanId}&permissions=${permissions}${guildParam}&scope=bot%20applications.commands`;
  };

  if (loading) {
    return (
      <div className="py-20 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-purple-400 mx-auto" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: User's Servers List */}
      <aside className="lg:col-span-4 rounded-xl border border-white/10 bg-[#111115] overflow-hidden">
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-bold text-white">
              {isEn ? 'Your Discord Servers' : 'سيرفراتك المشتركة'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadGuilds()}
            className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            title={isEn ? 'Refresh servers' : 'تحديث السيرفرات'}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-white/10 max-h-[540px] overflow-y-auto">
          {guilds.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isEn
                  ? 'No shared servers found yet. Add Tiro to one of your Discord servers first.'
                  : 'لم يتم العثور على سيرفر مشترك بعد — أضف بوت تيرو إلى سيرفرك ليظهر هنا فوراً.'}
              </p>
              {botInviteUrl && (
                <a
                  href={botInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold no-underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Add Tiro to Server' : 'إضافة تيرو إلى سيرفر'}</span>
                </a>
              )}
            </div>
          ) : (
            guilds.map((g) => {
              const active = g.guildId === selectedGuildId;
              return (
                <button
                  key={g.guildId}
                  type="button"
                  onClick={() => setSelectedGuildId(g.guildId)}
                  className={`w-full text-start p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    active ? 'bg-purple-600/15 border-s-2 border-purple-500' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  {g.iconUrl ? (
                    <img
                      src={g.iconUrl}
                      alt={g.name}
                      className="w-10 h-10 rounded-lg object-cover shrink-0 border border-white/10"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-[#1A1A22] border border-white/10 flex items-center justify-center text-xs font-bold text-purple-300 shrink-0">
                      {g.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{g.name}</div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums mt-0.5">
                      <span>{g.memberCount} عضو</span>
                      <span>·</span>
                      <span className={g.canManage ? 'text-emerald-400' : 'text-zinc-500'}>
                        {g.canManage ? (isEn ? 'Admin' : 'إدارة') : isEn ? 'Member' : 'عضو'}
                      </span>
                      {Boolean(g.settings.mod_enabled) && (
                        <>
                          <span>·</span>
                          <span className="text-sky-400">محمي</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {botInviteUrl && guilds.length > 0 && (
          <div className="p-3 border-t border-white/10 bg-[#0C0C0F]">
            <a
              href={botInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 hover:border-[#5865F2] text-xs font-semibold text-zinc-200 hover:text-white no-underline"
            >
              <Plus className="w-3.5 h-3.5 text-[#5865F2]" />
              <span>{isEn ? 'Add Tiro to Another Server' : 'إضافة تيرو لسيرفر آخر'}</span>
            </a>
          </div>
        )}
      </aside>

      {/* Right Workbench: Selected Server Controls */}
      <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#111115] p-6 space-y-6">
        {!selectedGuild || !draft ? (
          <div className="py-16 text-center text-xs text-zinc-400">
            {isEn
              ? 'Select a server on the left to customize Tiro profile, enable protection, or invite bots.'
              : 'اختر سيرفراً من القائمة لتخصيص بروفايل تيرو فيه، تفعيل الحماية، أو دعوة بوتات أخرى.'}
          </div>
        ) : (
          <>
            {/* Guild Header & Workbench Mode Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                {selectedGuild.iconUrl && (
                  <img
                    src={selectedGuild.iconUrl}
                    alt={selectedGuild.name}
                    className="w-10 h-10 rounded-lg object-cover border border-white/10"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white truncate">{selectedGuild.name}</h3>
                  <p className="text-[11px] text-zinc-400 tabular-nums">
                    {isEn ? 'Active Bot Name:' : 'الاسم الحالي للبوت:'}{' '}
                    <span className="text-zinc-200 font-semibold">{selectedGuild.botCurrentNickname}</span>
                    {' · '}
                    {selectedGuild.memberCount} {isEn ? 'members' : 'عضو'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'profile', icon: Sparkles, label: isEn ? 'Server Profile' : 'بروفايل السيرفر' },
                    { id: 'protection', icon: Shield, label: isEn ? 'Protection' : 'الحماية والفلترة' },
                    { id: 'bots', icon: Bot, label: isEn ? 'Invite Bots' : 'إضافة بوتات' },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = subTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSubTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-purple-600 text-white'
                          : 'bg-[#08080A] border border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!selectedGuild.canManage && subTab !== 'bots' && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
                {isEn
                  ? 'You have read-only member access here. Manage Server or Administrator permission is required to edit settings.'
                  : 'أنت عضو في هذا السيرفر فقط — لتعديل الإعدادات والحماية يجب أن تمتلك صلاحية Manage Server أو Administrator.'}
              </div>
            )}

            {/* SUBTAB 1: PER-SERVER PROFILE & SYSTEMS */}
            {subTab === 'profile' && (
              <form onSubmit={handleSaveProfileForm} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                      {isEn ? 'Tiro Nickname in This Server' : 'لقب تيرو داخل هذا السيرفر'}
                    </label>
                    <input
                      type="text"
                      disabled={!selectedGuild.canManage}
                      value={draft.bot_nickname}
                      onChange={(e) => setDraft({ ...draft, bot_nickname: e.target.value })}
                      placeholder={isEn ? 'e.g. حارس السيرفر' : 'مثلاً: حارس المجتمع / تيرو VIP'}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                      {isEn ? 'Server Speaking Tone' : 'أسلوب وطابع الكلام في هذا السيرفر'}
                    </label>
                    <input
                      type="text"
                      disabled={!selectedGuild.canManage}
                      value={draft.server_tone}
                      onChange={(e) => setDraft({ ...draft, server_tone: e.target.value })}
                      placeholder={isEn ? 'e.g. Official, Chill Gaming, Sarcastic' : 'مثلاً: قيمنق حماسي / رسمي / خفيف الظل'}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none disabled:opacity-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                    {isEn ? 'Server-Specific Identity / Bio' : 'هوية ووصف البروفايل الخاص بهذا السيرفر'}
                  </label>
                  <input
                    type="text"
                    disabled={!selectedGuild.canManage}
                    value={draft.server_profile_bio}
                    onChange={(e) => setDraft({ ...draft, server_profile_bio: e.target.value })}
                    placeholder={
                      isEn
                        ? 'e.g. Official assistant of Star Vice GTA VI community'
                        : 'مثلاً: المساعد الذكي الخاص بسيرفر كلان GTA والبطولات'
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                    {isEn ? 'Custom Server Instructions for Tiro' : 'تعليمات خاصة يلتزم بها تيرو داخل هذا السيرفر'}
                  </label>
                  <textarea
                    rows={2}
                    disabled={!selectedGuild.canManage}
                    value={draft.server_instructions}
                    onChange={(e) => setDraft({ ...draft, server_instructions: e.target.value })}
                    placeholder={
                      isEn
                        ? 'e.g. Always greet new clans warmly and prioritize Arabic concise answers.'
                        : 'مثلاً: وجّه الأعضاء لقناة القوانين #rules عند السؤال عن الرتب، وابقَ مختصراً جداً.'
                    }
                    className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none resize-none disabled:opacity-50"
                  />
                </div>

                {/* Server Welcome & Leveling Quick Controls */}
                <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        {isEn ? 'Welcome System' : 'الترحيب بالأعضاء الجدد'}
                      </span>
                      <button
                        type="button"
                        disabled={!selectedGuild.canManage}
                        onClick={() =>
                          setDraft({ ...draft, welcome_enabled: draft.welcome_enabled ? 0 : 1 })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          draft.welcome_enabled
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-white/5 text-zinc-400 border border-white/10'
                        }`}
                      >
                        {draft.welcome_enabled ? (isEn ? 'Active' : 'مفعّل') : isEn ? 'Off' : 'متوقف'}
                      </button>
                    </div>
                    <select
                      disabled={!selectedGuild.canManage}
                      value={draft.welcome_channel_id}
                      onChange={(e) => setDraft({ ...draft, welcome_channel_id: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white disabled:opacity-50"
                    >
                      <option value="">{isEn ? 'Select welcome channel...' : 'اختر روم الترحيب...'}</option>
                      {selectedGuild.textChannels.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        {isEn ? 'Leveling & XP System' : 'نظام المستويات (XP)'}
                      </span>
                      <button
                        type="button"
                        disabled={!selectedGuild.canManage}
                        onClick={() =>
                          setDraft({ ...draft, level_enabled: draft.level_enabled ? 0 : 1 })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          draft.level_enabled
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-white/5 text-zinc-400 border border-white/10'
                        }`}
                      >
                        {draft.level_enabled ? (isEn ? 'Active' : 'مفعّل') : isEn ? 'Off' : 'متوقف'}
                      </button>
                    </div>
                    <select
                      disabled={!selectedGuild.canManage}
                      value={draft.level_mode}
                      onChange={(e) =>
                        setDraft({ ...draft, level_mode: e.target.value === 'fixed' ? 'fixed' : 'dynamic' })
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white disabled:opacity-50"
                    >
                      <option value="dynamic">{isEn ? 'Dynamic (Adapts to server size)' : 'تفاعلي (يتكيّف مع حجم السيرفر)'}</option>
                      <option value="fixed">{isEn ? 'Fixed Curve' : 'ثابت (نقاط ثابتة)'}</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                    <span>{isEn ? 'Accent Color:' : 'لون البروفايل:'}</span>
                    <input
                      type="color"
                      disabled={!selectedGuild.canManage}
                      value={draft.server_accent_color || '#8B5CF6'}
                      onChange={(e) => setDraft({ ...draft, server_accent_color: e.target.value })}
                      className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                    />
                  </label>

                  {selectedGuild.canManage && (
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{isEn ? 'Save Server Profile' : 'حفظ بروفايل السيرفر'}</span>
                    </button>
                  )}
                </div>
              </form>
            )}

            {/* SUBTAB 2: AUTO-MODERATION & PROTECTION */}
            {subTab === 'protection' && (
              <form onSubmit={handleSaveProtectionForm} className="space-y-5">
                {/* Master Protection Switch Banner */}
                <div className="rounded-lg border border-white/10 bg-[#08080A] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {draft.mod_enabled ? (
                      <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-6 h-6 text-zinc-500 shrink-0" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-white">
                        {draft.mod_enabled
                          ? isEn
                            ? 'Protection Mode Active'
                            : 'وضع الحماية التلقائية مفعّل'
                          : isEn
                            ? 'Protection Mode Disabled'
                            : 'وضع الحماية متوقف'}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {isEn
                          ? 'Deletes violations automatically, warns, and issues organized timed mutes. You can also say "فعل وضع الحماية" or "انزع سبام" in chat.'
                          : 'يحذف المخالفات فوراً، ينذر المخالف ثم يعطيه ميوت مؤقت منظم. يمكنك أيضاً التحكم عبر الشات بقول "فعل وضع الحماية" أو "انزع سبام".'}
                      </div>
                    </div>
                  </div>

                  {selectedGuild.canManage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleFullProtection(true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {isEn ? 'Enable Full Protection' : 'تفعيل وضع الحماية الكامل'}
                      </button>
                      {Boolean(draft.mod_enabled) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleToggleFullProtection(false)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                        >
                          {isEn ? 'Disable All' : 'إيقاف الكل'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Individual Protection Modules */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        key: 'mod_profanity_enabled' as const,
                        title: isEn ? 'Profanity Filter' : 'منع الكلام السيء',
                        desc: isEn ? 'Deletes slurs & custom blocked words' : 'يحذف السب والألفاظ المسيئة تلقائياً',
                      },
                      {
                        key: 'mod_anti_spam_enabled' as const,
                        title: isEn ? 'Anti-Spam Guard' : 'مضاد السبام',
                        desc: isEn ? 'Blocks flooding, repeats & mass pings' : 'يمنع التكرار السريع والمنشن الجماعي',
                      },
                      {
                        key: 'mod_anti_links_enabled' as const,
                        title: isEn ? 'Anti-Links & Invites' : 'منع الروابط والدعوات',
                        desc: isEn ? 'Blocks unauthorized links & invites' : 'يمنع نشر روابط السيرفرات والروابط الخارجية',
                      },
                    ] as const
                  ).map((item) => {
                    const enabled = Boolean(draft[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={!selectedGuild.canManage}
                        onClick={() => {
                          const nextVal = enabled ? 0 : 1;
                          const updated = { ...draft, [item.key]: nextVal };
                          const anyOn =
                            Boolean(updated.mod_profanity_enabled) ||
                            Boolean(updated.mod_anti_spam_enabled) ||
                            Boolean(updated.mod_anti_links_enabled);
                          setDraft({ ...updated, mod_enabled: anyOn ? 1 : 0 });
                        }}
                        className={`text-start rounded-lg border p-3.5 transition-colors cursor-pointer disabled:opacity-60 ${
                          enabled
                            ? 'border-purple-500/60 bg-purple-600/10'
                            : 'border-white/10 bg-[#08080A] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-white">{item.title}</span>
                          <span
                            className={`w-5 h-5 rounded flex items-center justify-center ${
                              enabled ? 'bg-purple-600 text-white' : 'bg-white/10 text-zinc-500'
                            }`}
                          >
                            {enabled && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 leading-snug">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Thresholds & Log Channels */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      {isEn ? 'Warnings Before Mute' : 'التحذيرات قبل الميوت'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      disabled={!selectedGuild.canManage}
                      value={draft.mod_max_warnings}
                      onChange={(e) =>
                        setDraft({ ...draft, mod_max_warnings: Number(e.target.value) || 2 })
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      {isEn ? 'Mute Duration (Minutes)' : 'مدة الميوت التلقائي (دقائق)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      disabled={!selectedGuild.canManage}
                      value={draft.mod_mute_minutes}
                      onChange={(e) =>
                        setDraft({ ...draft, mod_mute_minutes: Number(e.target.value) || 10 })
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      {isEn ? 'Moderation Log Channel' : 'روم سجلات الحماية والميوت'}
                    </label>
                    <select
                      disabled={!selectedGuild.canManage}
                      value={draft.mod_log_channel_id}
                      onChange={(e) => setDraft({ ...draft, mod_log_channel_id: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                    >
                      <option value="">{isEn ? 'No log channel' : 'بدون روم سجل'}</option>
                      {selectedGuild.textChannels.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      {isEn ? 'Deleted/Edited Chat Log' : 'روم لوق المحذوفات والتعديلات'}
                    </label>
                    <select
                      disabled={!selectedGuild.canManage}
                      value={draft.message_log_channel_id || ''}
                      onChange={(e) => setDraft({ ...draft, message_log_channel_id: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white"
                    >
                      <option value="">{isEn ? 'Use moderation log' : 'استخدم روم اللوق الافتراضي'}</option>
                      {selectedGuild.textChannels.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* AI Ticket Admin Toggle Card */}
                <div className="rounded-lg border border-white/10 bg-[#08080A] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      {isEn ? 'AI Ticket Admin & Evidence Judge' : 'إداري التكتات الذكي وتحليل الأدلة'}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                      {isEn
                        ? 'Monitors tickets automatically, inspects screenshots & deleted chat logs, verifies claims, and applies proportional punishments.'
                        : 'يراقب التذاكر تلقائياً، يفحص الصور وسجلات المحذوفات، يتحقق من صحة البلاغ ويطبق العقوبة المناسبة.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedGuild.canManage}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        ticket_ai_admin_enabled: draft.ticket_ai_admin_enabled ? 0 : 1,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      draft.ticket_ai_admin_enabled
                        ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-white/5 text-zinc-400 border border-white/10'
                    }`}
                  >
                    {draft.ticket_ai_admin_enabled
                      ? isEn
                        ? 'Active'
                        : 'مفعّل'
                      : isEn
                        ? 'Off'
                        : 'متوقف'}
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    {isEn
                      ? 'Custom Blocked Words (comma separated)'
                      : 'كلمات إضافية ممنوعة في هذا السيرفر (افصل بينها بفاصلة)'}
                  </label>
                  <textarea
                    rows={2}
                    disabled={!selectedGuild.canManage}
                    value={draft.mod_custom_bad_words}
                    onChange={(e) => setDraft({ ...draft, mod_custom_bad_words: e.target.value })}
                    placeholder={isEn ? 'word1, word2, ...' : 'مثلاً: كلمة1، كلمة2، كلمة3'}
                    className="w-full rounded-lg border border-white/15 bg-[#08080A] px-3 py-2 text-xs text-white resize-none"
                  />
                </div>

                {selectedGuild.canManage && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
                      <span>{isEn ? 'Save Protection Rules' : 'حفظ إعدادات الحماية'}</span>
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* SUBTAB 3: INVITE OTHER DISCORD BOTS */}
            {subTab === 'bots' && (
              <div className="space-y-5">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {isEn
                    ? `Invite any popular Discord bot or paste a custom Application/Client ID directly into "${selectedGuild.name}".`
                    : `أضف أي بوت ديسكورد مشهور أو ضع معرّف أي بوت مخصص (Client ID) لإدخاله مباشرة إلى سيرفر "${selectedGuild.name}" (أو اطلب من تيرو في الشات: "دخل بوت برو بوت").`}
                </p>

                {/* Custom Client ID Invite Builder */}
                <div className="rounded-lg border border-white/10 bg-[#08080A] p-4 space-y-2.5">
                  <div className="text-xs font-bold text-white">
                    {isEn ? 'Add Any Custom Bot by Client ID' : 'إضافة أي بوت عبر معرّف التطبيق (Client ID)'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={customBotId}
                      onChange={(e) => setCustomBotId(e.target.value)}
                      placeholder="123456789012345678"
                      dir="ltr"
                      className="flex-1 min-w-[200px] rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-xs text-white font-mono focus:border-purple-500 focus:outline-none"
                    />
                    {buildBotInviteUrl(customBotId) ? (
                      <a
                        href={buildBotInviteUrl(customBotId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-bold no-underline"
                      >
                        <span>{isEn ? 'Invite Bot' : 'دعوة البوت للسيرفر'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="px-4 py-2 rounded-lg bg-white/5 text-zinc-500 text-xs font-semibold cursor-not-allowed"
                      >
                        {isEn ? 'Enter Client ID' : 'اكتب Client ID'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Popular Bots Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {popularBots.map((bot) => (
                    <div
                      key={bot.clientId}
                      className="rounded-lg border border-white/10 bg-[#08080A] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{bot.name}</div>
                        <div className="text-[11px] text-zinc-400 truncate">{bot.category}</div>
                      </div>
                      <a
                        href={buildBotInviteUrl(bot.clientId, bot.permissions)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-[#5865F2] border border-white/10 hover:border-[#5865F2] text-xs font-semibold text-white no-underline shrink-0 transition-colors"
                      >
                        <span>{isEn ? 'Add' : 'إضافة'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
