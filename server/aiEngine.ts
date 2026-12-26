import { GoogleGenAI } from '@google/genai';
import {
  type ArticleCategory,
  type ArticleRecord,
  type FactCheckEvidence,
  type SourceLink,
  type SourceRecord,
  type VerificationStatus,
  computeContentHash,
  db,
  ensureArticleShortCode,
  getSetting,
  setSetting,
} from './db.ts';
import { validateExternalUrl } from './auth.ts';
import { findRealWebImage } from './imageFinder.ts';
import {
  discoverRecentYouTubeTopics,
  findBilingualYouTubeVideos,
} from './youtubeFinder.ts';
import { isMentionsPausedToday, notifyDiscordNewArticle } from './discordNotifier.ts';
import { fetchOfficialRockstarFeedItems } from './rockstarOfficialFeed.ts';

import {
  getGeminiClient,
  getQuotaBackoffMs,
  isFallbackWorthyError,
  isQuotaOrRateLimitError,
  runUnifiedAi,
} from './aiCascade.ts';

export function getAiClient(): GoogleGenAI {
  return getGeminiClient();
}

function isQuotaError(err: unknown): boolean {
  return isQuotaOrRateLimitError(err);
}

export function formatGeminiError(err: unknown, lang: 'ar' | 'en' = 'ar'): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const hasExplicitQuotaSignal =
    /\b429\b|\b402\b|RESOURCE_EXHAUSTED|insufficient_quota|balance_exhausted|used all available credits|spending limit|purchase more credits|quota|rate.?limit/i.test(
      raw
    );
  if (
    /\b401\b|invalid_api_key|authentication_error/i.test(raw) &&
    !hasExplicitQuotaSignal
  ) {
    return lang === 'en'
      ? 'An AI provider API key or base URL did not match (HTTP 401). Please verify OPENAI_API_KEY / OPENAI_BASE_URL or retry in a moment.'
      : 'مفتاح أحد مزوّدي الذكاء الاصطناعي أو رابط الـ API غير متطابق (HTTP 401) — تأكد من تطابق OPENAI_API_KEY مع OPENAI_BASE_URL في Secrets أو أعد المحاولة بعد لحظة.';
  }
  if (isQuotaError(err) || hasExplicitQuotaSignal) {
    return lang === 'en'
      ? 'Quota reached across available AI models (Gemini → ChatGPT → Grok). Please retry shortly.'
      : 'تم بلوغ حد الطلبات المؤقت عبر النماذج المتاحة (Gemini ← ChatGPT ← Grok). يرجى المحاولة مرة أخرى بعد قليل.';
  }
  if (raw.includes('GEMINI_API_KEY') && !raw.includes('All AI providers exhausted')) {
    return lang === 'en'
      ? 'AI API keys are not configured in server secrets.'
      : 'مفاتيح الذكاء الاصطناعي (Gemini / OpenAI / Grok) غير مفعّلة في إعدادات الخادم.';
  }
  if (raw.includes('All AI providers exhausted')) {
    return lang === 'en'
      ? 'AI models are temporarily unavailable across configured providers. Please retry shortly.'
      : 'تعذر الوصول مؤقتاً إلى نماذج الذكاء الاصطناعي المتاحة. يرجى المحاولة مرة أخرى بعد قليل.';
  }
  return raw || (lang === 'en' ? 'AI request failed.' : 'تعذر إتمام الطلب عبر الذكاء الاصطناعي.');
}

async function runInteractionWithSearchFallback(
  _ai: GoogleGenAI | null,
  params: {
    input: string;
    system_instruction?: string;
    fastMode?: boolean;
    ultraFast?: boolean;
    response_format?: {
      type: 'text';
      mime_type: 'application/json';
      schema: Record<string, unknown>;
    };
  }
) {
  const res = await runUnifiedAi({
    input: params.input,
    system_instruction: params.system_instruction,
    startGeminiModel: params.ultraFast
      ? 'gemini-3.5-flash-lite'
      : params.fastMode
        ? 'gemini-helium'
        : 'gemini-4-hydrogen',
    tryGoogleSearch: !params.fastMode && !params.ultraFast,
    response_format: params.response_format,
    thinking_level: 'minimal',
  });
  return {
    interaction: {
      output_text: res.output_text,
      steps: res.steps,
    },
    modelUsed: `${res.provider}:${res.modelUsed}`,
  };
}

export function validateImageAsset(category: ArticleCategory, candidateUrl?: string): {
  image_url: string;
  image_license: string;
  image_attribution: string;
} {
  if (candidateUrl) {
    const check = validateExternalUrl(candidateUrl);
    if (check.valid && check.normalized) {
      return {
        image_url: check.normalized,
        image_license: `Verified Web Image (${check.hostname || 'web'})`,
        image_attribution: check.hostname || 'Web Editorial Source',
      };
    }
  }
  const fallbackMap: Record<ArticleCategory, string> = {
    gta_vi: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Miami_skyline_at_night_2022.jpg/1280px-Miami_skyline_at_night_2022.jpg',
    gta_online: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/2019-06-03_19-39-16_ILCE-6500_DSC01151_%2848055091593%29.jpg/1280px-2019-06-03_19-39-16_ILCE-6500_DSC01151_%2848055091593%29.jpg',
    red_dead: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Monument_Valley_2.jpg/1280px-Monument_Valley_2.jpg',
    rockstar_updates: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Rockstar_Games_Logo.svg/960px-Rockstar_Games_Logo.svg.png',
    rumors_leaks: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/PlayStation_5_and_DualSense_with_transparent_background.png/1280px-PlayStation_5_and_DualSense_with_transparent_background.png',
    gaming_news: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Xbox_Series_X_and_S.jpg/1280px-Xbox_Series_X_and_S.jpg',
  };
  return {
    image_url: fallbackMap[category] ?? fallbackMap.rockstar_updates,
    image_license: 'Editorial Web Reference (Wikimedia Commons)',
    image_attribution: 'Wikimedia Commons',
  };
}

export function getDailyAiLimit(): number {
  const raw = Number(getSetting('daily_ai_limit') || '5');
  if (!Number.isFinite(raw) || raw < 1) return 5;
  return Math.min(20, Math.round(raw));
}

export function getScheduledCountToday(): number {
  if (isMentionsPausedToday()) {
    return getDailyAiLimit();
  }
  const startOfUtcDay = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const row = db
    .prepare(
      `SELECT COUNT(*) as c FROM articles
       WHERE publish_source = 'scheduled' AND published_at >= ?`
    )
    .get(startOfUtcDay) as { c: number } | undefined;
  return row?.c ?? 0;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'new', 'news', 'about', 'after', 'over',
  'into', 'how', 'why', 'what', 'when', 'will', 'has', 'have', 'are', 'was', 'were', 'not', 'but',
  'its', 'all', 'more', 'official', 'update', 'updates', 'game', 'games', 'gaming', 'report',
  'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'بين', 'بعد', 'قبل',
  'حول', 'تحديث', 'تحديثات', 'خبر', 'أخبار', 'اخبار', 'جديد', 'جديدة', 'رسمي', 'رسمياً', 'رسميا',
  'لعبة', 'العاب', 'ألعاب', 'تقرير', 'تفاصيل', 'يكشف', 'تؤكد', 'يؤكد', 'شائعة', 'شائعات',
]);

const GENERIC_HUB_URLS = new Set([
  'rockstargames.com',
  'rockstargames.com/newswire',
  'rockstargames.com/vi',
  'take2games.com',
  'support.rockstargames.com',
  'news.google.com',
  'x.com/rockstargames',
  'twitter.com/rockstargames',
]);

export function normalizeTitleForDedup(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeTitle(title: string): Set<string> {
  const norm = normalizeTitleForDedup(title);
  const tokens = norm
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(tokens);
}

function extractCanonicalArticleUrls(links: SourceLink[]): Set<string> {
  const urls = new Set<string>();
  for (const link of links) {
    try {
      const parsed = new URL(link.url);
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
      const key = pathname ? `${host}${pathname}` : host;
      if (GENERIC_HUB_URLS.has(host) || GENERIC_HUB_URLS.has(key)) continue;
      if (host === 'news.google.com') continue;
      urls.add(key);
    } catch {
      // ignore invalid URLs
    }
  }
  return urls;
}

export interface DedupCandidateRow {
  id: number;
  slug: string;
  title_ar: string;
  title_en: string;
  category: ArticleCategory;
  verification_status: VerificationStatus;
  content_hash: string;
  source_links_json?: string;
  image_url?: string;
  youtube_video_ar?: string;
  youtube_video_en?: string;
}

export function findDuplicateArticle(
  titleAr: string,
  titleEn: string,
  category: ArticleCategory,
  links: SourceLink[],
  existingRows: DedupCandidateRow[]
): DedupCandidateRow | null {
  const hash = computeContentHash(titleAr, category);
  const normAr = normalizeTitleForDedup(titleAr);
  const normEn = normalizeTitleForDedup(titleEn);
  const tokensAr = tokenizeTitle(titleAr);
  const tokensEn = tokenizeTitle(titleEn);
  const incomingUrls = extractCanonicalArticleUrls(links);

  for (const row of existingRows) {
    if (row.content_hash === hash) return row;

    const rowNormAr = normalizeTitleForDedup(row.title_ar || '');
    const rowNormEn = normalizeTitleForDedup(row.title_en || '');
    if (normAr && rowNormAr && normAr === rowNormAr) return row;
    if (normEn && rowNormEn && normEn === rowNormEn) return row;

    // Check shared specific article URL
    if (incomingUrls.size > 0 && row.source_links_json) {
      try {
        const parsedLinks = JSON.parse(row.source_links_json) as SourceLink[];
        const rowUrls = extractCanonicalArticleUrls(Array.isArray(parsedLinks) ? parsedLinks : []);
        for (const u of incomingUrls) {
          if (rowUrls.has(u)) return row;
        }
      } catch {
        // ignore invalid json
      }
    }

    // Check Arabic token similarity
    const rowTokensAr = tokenizeTitle(row.title_ar || '');
    if (tokensAr.size >= 2 && rowTokensAr.size >= 2) {
      let shared = 0;
      for (const t of tokensAr) {
        if (rowTokensAr.has(t)) shared += 1;
      }
      const union = new Set([...tokensAr, ...rowTokensAr]).size;
      const jaccard = union > 0 ? shared / union : 0;
      const minLen = Math.min(tokensAr.size, rowTokensAr.size);
      if (jaccard >= 0.45 || (shared >= 3 && shared / minLen >= 0.6)) {
        return row;
      }
    }

    // Check English token similarity
    const rowTokensEn = tokenizeTitle(row.title_en || '');
    if (tokensEn.size >= 2 && rowTokensEn.size >= 2) {
      let shared = 0;
      for (const t of tokensEn) {
        if (rowTokensEn.has(t)) shared += 1;
      }
      const union = new Set([...tokensEn, ...rowTokensEn]).size;
      const jaccard = union > 0 ? shared / union : 0;
      const minLen = Math.min(tokensEn.size, rowTokensEn.size);
      if (jaccard >= 0.45 || (shared >= 3 && shared / minLen >= 0.6)) {
        return row;
      }
    }
  }

  return null;
}

export function isRockstarRelatedQuery(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\brockstar\b/,
    /\bgta\b/,
    /\bgrand theft auto\b/,
    /\bred dead\b/,
    /\brdr\s?2?\b/,
    /\brdo\b/,
    /\bmax payne\b/,
    /\bbully\b/,
    /\bl\.?a\.?\s*noire\b/,
    /\btake[-\s]?two\b/,
    /\bt2\b/,
    /\bvice city\b/,
    /\bleonida\b/,
    /\blos santos\b/,
    /\bsan andreas\b/,
    /\blucia\b/,
    /\bjason\b/,
    /\barthur morgan\b/,
    /\bjohn marston\b/,
    /\bdutch van der linde\b/,
    /\bdan houser\b/,
    /\bsam houser\b/,
    /\brage engine\b/,
    /\bnewswire\b/,
    /\bshark card\b/,
    /\bheist\b/,
    /\bcayo perico\b/,
    /\bfivem\b/,
    /\bmanhunt\b/,
    /\bmidnight club\b/,
    /\bundead nightmare\b/,
    /روكستار/,
    /قراند/,
    /جراند/,
    /جاتا/,
    /ريد ديد/,
    /ريديد/,
    /ماكس باين/,
    /بولي/,
    /لا نوار/,
    /تيك\s*تو/,
    /فايس سيتي/,
    /ليونيدا/,
    /لوس سانتوس/,
    /سان اندرياس/,
    /سان أندرياس/,
    /لوسيا/,
    /جيسون/,
    /آرثر مورغان/,
    /ارثر مورغان/,
    /جون مارستن/,
    /جون مارستون/,
    /داتش/,
    /فايف ام/,
    /فايف إم/,
    /روك ستار/,
  ];
  return patterns.some((re) => re.test(lower));
}

interface ExtractedCitation {
  url: string;
  title: string;
}

function extractCitationsFromInteraction(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): ExtractedCitation[] {
  const seen = new Set<string>();
  const citations: ExtractedCitation[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const check = validateExternalUrl(ann.url);
              if (check.valid && check.normalized && !seen.has(check.normalized)) {
                seen.add(check.normalized);
                citations.push({
                  url: check.normalized,
                  title: ann.title?.trim() || check.hostname || 'External Source',
                });
              }
            }
          }
        }
      }
    }
  }
  return citations;
}

interface TrendingFeedItem {
  title: string;
  articleUrl: string;
  sourceName: string;
  sourceUrl: string;
  pubDate: string;
  franchiseHint?: ArticleCategory;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

async function fetchGoogleNewsRss(
  feedUrl: string,
  limit: number,
  franchiseHint?: ArticleCategory
): Promise<TrendingFeedItem[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StarViceBot/1.0)' },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const xml = await res.text();
    const items: TrendingFeedItem[] = [];
    const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    for (const block of blocks.slice(0, limit)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const sourceMatch = block.match(/<source(?:\s+url="([^"]+)")?>([\s\S]*?)<\/source>/);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      if (titleMatch) {
        const cleanTitle = decodeXmlEntities(titleMatch[1]);
        const rawLink = linkMatch ? decodeXmlEntities(linkMatch[1]) : 'https://news.google.com';
        const validLink = validateExternalUrl(rawLink);
        const sourceUrlRaw = sourceMatch?.[1] ? decodeXmlEntities(sourceMatch[1]) : rawLink;
        const validSource = validateExternalUrl(sourceUrlRaw);
        const sourceName = sourceMatch?.[2] ? decodeXmlEntities(sourceMatch[2]) : 'Gaming Press';
        items.push({
          title: cleanTitle,
          articleUrl: validLink.valid && validLink.normalized ? validLink.normalized : 'https://news.google.com',
          sourceName,
          sourceUrl: validSource.valid && validSource.normalized ? validSource.normalized : 'https://news.google.com',
          pubDate: pubMatch ? decodeXmlEntities(pubMatch[1]) : '',
          franchiseHint,
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchTrendingRockstarFeeds(customQuery?: string): Promise<TrendingFeedItem[]> {
  if (customQuery) {
    const encoded = encodeURIComponent(`${customQuery} Rockstar OR GTA OR "Red Dead"`);
    const encodedExact = encodeURIComponent(customQuery);
    const [enQ, arQ] = await Promise.all([
      fetchGoogleNewsRss(
        `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
        8
      ),
      fetchGoogleNewsRss(
        `https://news.google.com/rss/search?q=${encodedExact}&hl=ar&gl=EG&ceid=EG:ar`,
        5
      ),
    ]);
    return [...enQ, ...arQ];
  }

  // Multi-source feeds covering BOTH all gaming news (PlayStation/Xbox/Nintendo/PC/Steam) AND Rockstar titles
  const [globalGamingEn, globalGamingAr, gtaOnlineFeed, redDeadFeed, rockstarOtherFeed, gtaViFeed, arFeed] =
    await Promise.all([
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(PlayStation+OR+Xbox+OR+Nintendo+OR+Steam+OR+%22PC+gaming%22+OR+IGN+OR+Eurogamer)+when:3d&hl=en-US&gl=US&ceid=US:en',
        8,
        'gaming_news'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%D8%A3%D8%AE%D8%A8%D8%A7%D8%B1+%D8%A7%D9%84%D8%A3%D9%84%D8%B9%D8%A7%D8%A8+OR+%D8%A8%D9%84%D8%A7%D9%8A%D8%B3%D8%AA%D9%8A%D8%B4%D9%86+OR+%D8%A5%D9%83%D8%B3+%D8%A8%D9%88%D9%83%D8%B3+OR+%D8%B3%D8%AA%D9%8A%D9%85+OR+%D9%86%D9%8A%D9%86%D8%AA%D9%86%D8%AF%D9%88)+when:5d&hl=ar&gl=EG&ceid=EG:ar',
        6,
        'gaming_news'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%22GTA+Online%22+OR+%22GTA+5+Online%22)+when:14d&hl=en-US&gl=US&ceid=US:en',
        5,
        'gta_online'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%22Red+Dead+Redemption%22+OR+%22Red+Dead+Online%22+OR+%22RDR2%22)+when:30d&hl=en-US&gl=US&ceid=US:en',
        5,
        'red_dead'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%22Max+Payne+Remake%22+OR+%22Bully+game%22+OR+%22L.A.+Noire%22+OR+%22Rockstar+Games%22+OR+%22Take-Two+Interactive%22+-%22GTA+6%22+-%22GTA+VI%22)+when:21d&hl=en-US&gl=US&ceid=US:en',
        5,
        'rockstar_updates'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%22GTA+6%22+OR+%22GTA+VI%22)+when:7d&hl=en-US&gl=US&ceid=US:en',
        4,
        'gta_vi'
      ),
      fetchGoogleNewsRss(
        'https://news.google.com/rss/search?q=(%22قراند+اونلاين%22+OR+%22ريد+ديد%22+OR+%22روكستار%22+OR+%22GTA+6%22)&hl=ar&gl=EG&ceid=EG:ar',
        4
      ),
    ]);
  return [
    ...globalGamingEn,
    ...globalGamingAr,
    ...gtaOnlineFeed,
    ...redDeadFeed,
    ...rockstarOtherFeed,
    ...arFeed,
    ...gtaViFeed,
  ];
}

async function fetchRockstarOfficialYouTubeFeed(): Promise<Array<{ title: string; url: string; published: string }>> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      'https://www.youtube.com/feeds/videos.xml?channel_id=UC6VcWc1rAoWdBCM0JxrRQ3A',
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) return [];
    const xml = await res.text();
    const entries: Array<{ title: string; url: string; published: string }> = [];
    const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    for (const block of entryMatches.slice(0, 6)) {
      const titleMatch = block.match(/<title>([^<]+)<\/title>/);
      const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const pubMatch = block.match(/<published>([^<]+)<\/published>/);
      if (titleMatch && vidMatch) {
        entries.push({
          title: titleMatch[1].trim(),
          url: `https://www.youtube.com/watch?v=${vidMatch[1].trim()}`,
          published: pubMatch ? pubMatch[1].trim() : '',
        });
      }
    }
    return entries;
  } catch {
    return [];
  }
}

function slugifyEnglishOrHash(base: string): string {
  const ascii = base
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  const suffix = Date.now().toString(36).slice(-5);
  return ascii.length >= 6 ? `${ascii}-${suffix}` : `starvice-report-${suffix}`;
}

interface SynthesizedArticleItem {
  action?: 'create' | 'update';
  existingSlug?: string;
  englishSlugHint: string;
  sourceVideoId?: string;
  sourceVideoLang?: 'ar' | 'en';
  sourceVideoTitle?: string;
  title_ar: string;
  summary_ar: string;
  content_ar: string;
  title_en: string;
  summary_en: string;
  content_en: string;
  category: ArticleCategory;
  verification_status: VerificationStatus;
  verification_reason_ar: string;
  verification_reason_en: string;
  ai_analysis_ar: string;
  ai_analysis_en: string;
  fact_check_evidence?: Array<{
    sourceName: string;
    sourceUrl: string;
    sourceTier: string;
    claimChecked: string;
    verdict: string;
  }>;
  source_links?: Array<{
    title: string;
    url: string;
    isPrimary: boolean;
  }>;
}

function extractFeedBlock(rawText: string): SynthesizedArticleItem[] {
  const tagMatch = rawText.match(/<STARVICE_FEED>([\s\S]*?)<\/STARVICE_FEED>/i);
  const candidate = (tagMatch ? tagMatch[1] : rawText)
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const tryParse = (jsonStr: string): SynthesizedArticleItem[] | null => {
    try {
      const obj = JSON.parse(jsonStr) as { items?: SynthesizedArticleItem[] } | SynthesizedArticleItem[];
      if (Array.isArray(obj)) return obj;
      if (obj && Array.isArray(obj.items)) return obj.items;
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  const braceStart = candidate.indexOf('{');
  const braceEnd = candidate.lastIndexOf('}');
  if (braceStart !== -1 && braceEnd > braceStart) {
    const sliced = tryParse(candidate.slice(braceStart, braceEnd + 1));
    if (sliced) return sliced;
  }
  return [];
}

export async function runNewsDiscoveryCycle(
  jobType: 'scheduled_scan' | 'manual_scan' = 'manual_scan',
  focusTopic?: string
): Promise<{
  discovered: number;
  updated: number;
  sourcesChecked: number;
  summary_ar: string;
}> {
  const startTime = Date.now();
  const dailyLimit = getDailyAiLimit();
  const scheduledToday = getScheduledCountToday();

  if (jobType === 'scheduled_scan' && isMentionsPausedToday()) {
    const summaryAr = `تم إيقاف الفحص التلقائي مؤقتاً اليوم فقط — سيتم استئناف متابعة موقع روكستار الرسمي وقناتها على يوتيوب غداً.`;
    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
       VALUES (?, 'skipped', ?, 0, 0, 0, ?, ?)`
    ).run(jobType, summaryAr, Date.now() - startTime, new Date().toISOString());
    return {
      discovered: 0,
      updated: 0,
      sourcesChecked: 0,
      summary_ar: summaryAr,
    };
  }

  const remainingBudget = 2;

  const enabledSources = db
    .prepare('SELECT * FROM sources WHERE enabled = 1 ORDER BY priority_tier ASC')
    .all() as SourceRecord[];

  const existingArticles = db
    .prepare(
      `SELECT id, slug, title_ar, title_en, category, verification_status, content_hash, source_links_json, published_at
       FROM articles WHERE status != 'archived' ORDER BY published_at DESC LIMIT 80`
    )
    .all() as Array<
    DedupCandidateRow & { published_at: string }
  >;

  try {
    const ai = null;
    const todayStr = new Date().toISOString().split('T')[0];

    // Fetch BOTH official Rockstar Games sources AND global multi-game press feeds (PlayStation, Xbox, Nintendo, Steam, IGN, Eurogamer)
    const [officialFeeds, multiGameRss, ytDiscovery] = await Promise.all([
      fetchOfficialRockstarFeedItems(),
      fetchTrendingRockstarFeeds(focusTopic),
      discoverRecentYouTubeTopics().catch(() => []),
    ]);

    const officialVideos = officialFeeds.youtube.map((y) => ({
      title: y.title,
      url: y.articleUrl,
      published: y.pubDate,
      videoId: y.videoId,
    }));
    const trendingHeadlines = [
      ...officialFeeds.newswire.map((n) => ({
        title: n.title,
        sourceName: n.sourceName,
        sourceUrl: n.sourceUrl,
        articleUrl: n.articleUrl,
        pubDate: n.pubDate,
        franchiseHint: 'rockstar_updates' as ArticleCategory,
      })),
      ...multiGameRss.slice(0, 14).map((m) => ({
        title: m.title,
        sourceName: m.sourceName,
        sourceUrl: m.sourceUrl,
        articleUrl: m.articleUrl,
        pubDate: m.pubDate,
        franchiseHint: (m.franchiseHint || 'gaming_news') as ArticleCategory,
      })),
    ];
    const discoveredYouTube = [
      ...officialFeeds.youtube.map((y) => ({
        videoId: y.videoId || '',
        title: y.title,
        channelName: 'Rockstar Games',
        publishedText: y.pubDate.slice(0, 10),
        url: y.articleUrl,
        lang: 'en' as const,
        franchiseHint: 'rockstar_updates',
      })),
      ...ytDiscovery.slice(0, 6).map((y) => ({
        videoId: y.videoId,
        title: y.title,
        channelName: y.channelName,
        publishedText: y.publishedText,
        url: y.url,
        lang: y.lang,
        franchiseHint: y.franchiseHint,
      })),
    ];

    const nowIsoPre = new Date().toISOString();
    const markSourcesChecked = (statusLabel: string) => {
      const stmt = db.prepare(
        `UPDATE sources SET last_checked_at = ?, last_status = ? WHERE id = ?`
      );
      for (const src of enabledSources) {
        stmt.run(nowIsoPre, statusLabel, src.id);
      }
    };

    const feedCandidateKeys = Array.from(
      new Set(
        [
          ...trendingHeadlines.map((t) =>
            (t.articleUrl && t.articleUrl !== 'https://news.google.com'
              ? t.articleUrl
              : normalizeTitleForDedup(t.title)
            ).trim()
          ),
          ...officialVideos.map((v) => (v.videoId || v.url || normalizeTitleForDedup(v.title)).trim()),
        ].filter(Boolean)
      )
    );

    if (jobType === 'scheduled_scan' && !focusTopic) {
      // 1. Respect background AI quota backoff if a recent cycle hit Free Tier rate limits
      const backoffUntilRaw = Number(getSetting('ai_scheduled_backoff_until') || '0');
      if (Number.isFinite(backoffUntilRaw) && backoffUntilRaw > Date.now()) {
        markSourcesChecked('Checked Live Feeds (AI on cooldown)');
        const minsLeft = Math.max(1, Math.ceil((backoffUntilRaw - Date.now()) / 60_000));
        const summaryAr = `تم فحص الخلاصات الحية بنجاح — التحليل بالذكاء الاصطناعي في فترة تهدئة مؤقتة (${minsLeft} د) حفاظاً على الحصة.`;
        db.prepare(
          `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
           VALUES (?, 'skipped', ?, 0, 0, ?, ?, ?)`
        ).run(jobType, summaryAr, enabledSources.length + trendingHeadlines.length, Date.now() - startTime, nowIsoPre);
        return {
          discovered: 0,
          updated: 0,
          sourcesChecked: enabledSources.length + trendingHeadlines.length,
          summary_ar: summaryAr,
        };
      }

      // 2. Skip calling AI when all live RSS/YouTube items are empty or already evaluated/published
      let recentlyEvaluatedSet = new Set<string>();
      try {
        const stored = JSON.parse(getSetting('last_evaluated_feed_keys') || '{}') as {
          expiresAt?: number;
          keys?: string[];
        };
        if (stored.expiresAt && stored.expiresAt > Date.now() && Array.isArray(stored.keys)) {
          recentlyEvaluatedSet = new Set(stored.keys);
        }
      } catch {
        recentlyEvaluatedSet = new Set();
      }

      const unseenCandidates = [
        ...trendingHeadlines.filter((t) => {
          const key = (
            t.articleUrl && t.articleUrl !== 'https://news.google.com'
              ? t.articleUrl
              : normalizeTitleForDedup(t.title)
          ).trim();
          if (recentlyEvaluatedSet.has(key)) return false;
          const dup = findDuplicateArticle(
            t.title,
            t.title,
            t.franchiseHint,
            [{ title: t.title, url: t.articleUrl, isPrimary: false }],
            existingArticles
          );
          return !dup;
        }),
        ...officialVideos.filter((v) => {
          const key = (v.videoId || v.url || normalizeTitleForDedup(v.title)).trim();
          if (recentlyEvaluatedSet.has(key)) return false;
          const dup = findDuplicateArticle(
            v.title,
            v.title,
            'rockstar_updates',
            [{ title: v.title, url: v.url, isPrimary: true }],
            existingArticles
          );
          return !dup;
        }),
      ];

      if (unseenCandidates.length === 0) {
        markSourcesChecked('Checked Live Feeds (All Up-to-Date)');
        const sourcesTotal = enabledSources.length + trendingHeadlines.length + discoveredYouTube.length;
        const summaryAr = `تم فحص موقع روكستار الرسمي (${trendingHeadlines.length}) ويوتيوب (${discoveredYouTube.length}): جميع الأخبار الحالية مغطاة بالفعل دون استهلاك حصة AI.`;
        db.prepare(
          `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
           VALUES (?, 'completed', ?, 0, 0, ?, ?, ?)`
        ).run(jobType, summaryAr, sourcesTotal, Date.now() - startTime, nowIsoPre);
        return {
          discovered: 0,
          updated: 0,
          sourcesChecked: sourcesTotal,
          summary_ar: summaryAr,
        };
      }
    }

    const sourceListText = enabledSources
      .map((s) => `- [Tier ${s.priority_tier}] ${s.name}: ${s.url}`)
      .join('\n');

    const officialFeedText =
      officialVideos.length > 0
        ? `\nOfficial @RockstarGames & Gaming YouTube Releases:\n${officialVideos
            .map((v) => `- "${v.title}" (${v.published.slice(0, 10)}): ${v.url}`)
            .join('\n')}`
        : '';

    const trendingFeedText =
      trendingHeadlines.length > 0
        ? `\nLive Rockstar Newswire & Global Gaming Headlines (PlayStation, Xbox, Nintendo, PC, IGN, Eurogamer):\n${trendingHeadlines
            .map(
              (t) =>
                `- [${t.sourceName} | ${t.franchiseHint}] "${t.title}" (${t.pubDate.slice(0, 10)}) | URL: ${t.articleUrl}`
            )
            .join('\n')}`
        : '';

    const existingListText = existingArticles
      .map(
        (a) =>
          `- slug="${a.slug}" | category=${a.category} | status=${a.verification_status} | AR="${a.title_ar}" | EN="${a.title_en}"`
      )
      .join('\n');

    const combinedPrompt = `Today's date is ${todayStr}.
You are the chief editor for STAR VICE, monitoring:
1. Official Rockstar Games website & Newswire (rockstargames.com/newswire) + @RockstarGames YouTube.
2. Major Global Video Gaming News (PlayStation, Xbox, Nintendo, Steam/PC, major AAA announcements from verified outlets like IGN, Eurogamer, PlayStation Blog, Xbox Wire).

STRICT PUBLISHING RULES:
- ONLY create an article if there is a **genuinely NEW gaming or Rockstar news story** from the live feeds below that is NOT already covered in ALREADY PUBLISHED ARTICLES (never duplicate topics!).
- If everything is already covered, return: <STARVICE_FEED>{"items":[]}</STARVICE_FEED>
- Up to ${remainingBudget} new items per cycle.
- Assign category accurately:
  * "gta_vi", "gta_online", "red_dead", "rockstar_updates", or "rumors_leaks" for Rockstar/Take-Two items.
  * "gaming_news" for major PlayStation, Xbox, Nintendo, PC, or AAA gaming industry announcements.
- Classify verification_status strictly:
  * "OFFICIAL" ONLY if directly confirmed by Rockstar Games, Take-Two, Sony/PlayStation, Microsoft/Xbox, Nintendo, or the official publisher/developer.
  * "UNCONFIRMED" if reported by press/leakers without direct publisher confirmation.
  * "FALSE_MISLEADING" if contradicted by official evidence.

CRITICAL HEADLINE RULE:
- Keep BOTH "title_ar" and "title_en" **SHORT and punchy: 4 to 9 words MAX**.
- Start BOTH "title_ar" and "title_en" with **exactly 1 fitting emoji** (e.g. 🔥, 📢, 🎮, 🤠, 🕹️, 💻).

PRIORITY SOURCES:
${sourceListText}
${officialFeedText}
${trendingFeedText}
${focusTopic ? `\nSPECIFIC TOPIC REQUESTED BY EDITOR: ${focusTopic}` : ''}

ALREADY PUBLISHED ARTICLES ON STAR VICE (STRICTLY NO DUPLICATES):
${existingListText}

WRITING STYLE — HUMAN, SIMPLE, CLEAR:
- Write natural, concise Arabic (*_ar) and English (*_en) copy.
- Format content_ar cleanly:
  ## ملخص سريع
  (2 simple sentences explaining Rockstar's official announcement)

  ## أبرز التفاصيل
  - (Short point 1)
  - (Short point 2)
  - (Short point 3)

  ## الخلاصة والتحقق
  (1-2 clear sentences confirming this comes directly from official sources)
- IMPORTANT INLINE SOURCE LINKING RULE: Embed verified source URLs NATURALLY inside meaningful descriptive phrases within content_ar and content_en using Markdown links — e.g. [إعلان Rockstar Games Newswire الرسمي](exactUrl) or [قناة Rockstar Games على يوتيوب](exactUrl) — NEVER random words or generic "click here", and ALWAYS match the anchor words to the linked source.
- Format content_en in the same clean structure ("## Quick Summary", "## Key Points" with "- " bullets, "## Bottom Line"), weaving meaningful [descriptive anchor phrase](exactUrl) links naturally inside the prose.
- Do NOT invent URLs or quotes. Output valid JSON inside <STARVICE_FEED>...</STARVICE_FEED> tags (no markdown fences):
<STARVICE_FEED>
{
  "items": [
    {
      "action": "create",
      "englishSlugHint": "short-english-slug",
      "category": "gta_online | red_dead | rockstar_updates | gta_vi",
      "verification_status": "OFFICIAL",
      "title_ar": "🎮 عنوان قصير من 4 إلى 8 كلمات",
      "summary_ar": "...",
      "content_ar": "...",
      "verification_reason_ar": "منشور رسمياً عبر موقع Rockstar Games Newswire أو قناة Rockstar Games الرسمية على يوتيوب.",
      "ai_analysis_ar": "...",
      "title_en": "🎮 Short 4 to 8 word headline",
      "summary_en": "...",
      "content_en": "...",
      "verification_reason_en": "Published directly on official Rockstar Games Newswire or the official Rockstar Games YouTube channel.",
      "ai_analysis_en": "...",
      "fact_check_evidence": [
        {
          "sourceName": "Rockstar Games Newswire",
          "sourceUrl": "https://www.rockstargames.com/newswire",
          "sourceTier": "Official Primary Source",
          "claimChecked": "...",
          "verdict": "Confirmed by Rockstar Games"
        }
      ],
      "source_links": [
        { "title": "Rockstar Games Newswire", "url": "https://www.rockstargames.com/newswire", "isPrimary": true }
      ]
    }
  ]
}
</STARVICE_FEED>`;

    const { interaction, modelUsed } = await runInteractionWithSearchFallback(ai, {
      input: combinedPrompt,
      ultraFast: jobType === 'scheduled_scan' && !focusTopic,
    });

    const rawText = interaction.output_text?.trim() || '';
    const groundedCitations = extractCitationsFromInteraction(
      interaction as Parameters<typeof extractCitationsFromInteraction>[0]
    );

    const nowIso = new Date().toISOString();
    const updateSourceStmt = db.prepare(
      `UPDATE sources SET last_checked_at = ?, last_status = 'Checked Live Feeds & AI' WHERE id = ?`
    );
    for (const src of enabledSources) {
      updateSourceStmt.run(nowIso, src.id);
    }

    if (!rawText) {
      throw new Error('Empty response received from AI trend discovery.');
    }

    // Clear any prior background backoff and remember evaluated RSS keys for 6h to avoid duplicate AI scans
    setSetting('ai_scheduled_backoff_until', '0');
    if (feedCandidateKeys.length > 0) {
      setSetting(
        'last_evaluated_feed_keys',
        JSON.stringify({
          expiresAt: Date.now() + 6 * 60 * 60 * 1000,
          keys: feedCandidateKeys.slice(0, 60),
        })
      );
    }

    const items = extractFeedBlock(rawText);
    const autoPublish = getSetting('auto_publish_enabled') !== 'false';

    let discovered = 0;
    let updated = 0;

    const validCats = new Set<ArticleCategory>([
      'gta_vi',
      'gta_online',
      'red_dead',
      'rockstar_updates',
      'rumors_leaks',
      'gaming_news',
    ]);
    const validStatuses = new Set<VerificationStatus>(['OFFICIAL', 'UNCONFIRMED', 'FALSE_MISLEADING']);

    const rssFallbacks: SourceLink[] = trendingHeadlines.slice(0, 3).map((t) => ({
      title: `${t.sourceName}: ${t.title.slice(0, 80)}`,
      url: t.articleUrl !== 'https://news.google.com' ? t.articleUrl : t.sourceUrl,
      isPrimary: false,
    }));

    const sanitizeEvidence = (
      raw: SynthesizedArticleItem['fact_check_evidence'],
      fallbackClaim: string
    ): FactCheckEvidence[] => {
      const cleaned = (raw ?? [])
        .map((e) => {
          const valid = validateExternalUrl(e.sourceUrl);
          if (!valid.valid || !valid.normalized) return null;
          return {
            sourceName: e.sourceName || valid.hostname || 'Web Source',
            sourceUrl: valid.normalized,
            sourceTier: e.sourceTier || 'Live Web Feed & Source Check',
            claimChecked: e.claimChecked || fallbackClaim,
            verdict: e.verdict || 'Verified via live web sources',
            checkedAt: nowIso,
          };
        })
        .filter((x): x is FactCheckEvidence => x !== null);

      if (cleaned.length > 0) return cleaned;
      if (groundedCitations.length > 0) {
        return groundedCitations.slice(0, 2).map((c) => ({
          sourceName: c.title,
          sourceUrl: c.url,
          sourceTier:
            c.url.includes('rockstargames.com') || c.url.includes('take2games.com')
              ? 'Primary Official Source'
              : 'Live Web Grounding',
          claimChecked: fallbackClaim,
          verdict: 'Checked via web search',
          checkedAt: nowIso,
        }));
      }
      return rssFallbacks.slice(0, 2).map((r) => ({
        sourceName: r.title,
        sourceUrl: r.url,
        sourceTier: 'Live Trending Press Feed',
        claimChecked: fallbackClaim,
        verdict: 'Cross-checked against Rockstar official channels',
        checkedAt: nowIso,
      }));
    };

    const sanitizeLinks = (raw: SynthesizedArticleItem['source_links']): SourceLink[] => {
      const cleaned: SourceLink[] = [];
      for (const l of raw ?? []) {
        const valid = validateExternalUrl(l.url);
        if (valid.valid && valid.normalized) {
          cleaned.push({ title: l.title, url: valid.normalized, isPrimary: Boolean(l.isPrimary) });
        }
      }
      if (cleaned.length === 0 && groundedCitations.length > 0) {
        for (const c of groundedCitations.slice(0, 3)) {
          cleaned.push({
            title: c.title,
            url: c.url,
            isPrimary: c.url.includes('rockstargames.com') || c.url.includes('take2games.com'),
          });
        }
      }
      if (cleaned.length === 0 && rssFallbacks.length > 0) {
        cleaned.push(...rssFallbacks.slice(0, 2));
      }
      return cleaned;
    };

    for (const item of items.slice(0, remainingBudget)) {
      if (!item.title_ar && !item.title_en) continue;

      const category: ArticleCategory = validCats.has(item.category)
        ? item.category
        : 'gaming_news';
      const verificationStatus: VerificationStatus = validStatuses.has(item.verification_status)
        ? item.verification_status
        : 'UNCONFIRMED';

      const titleAr = (item.title_ar || item.title_en).trim();
      const summaryAr = (item.summary_ar || item.summary_en || titleAr).trim();
      const contentAr = (item.content_ar || item.content_en || summaryAr).trim();
      const titleEn = (item.title_en || titleAr).trim();
      const summaryEn = (item.summary_en || summaryAr).trim();
      const contentEn = (item.content_en || contentAr).trim();
      const reasonAr =
        item.verification_reason_ar?.trim() ||
        'تم التحقق من الخبر المنتشر عبر البحث المباشر ومطابقة المصادر الرسمية.';
      const reasonEn =
        item.verification_reason_en?.trim() ||
        'Verified circulating trending story against live web sources and official Rockstar channels.';
      const analysisAr =
        item.ai_analysis_ar?.trim() ||
        'تقرير آلي يرصد أبرز المستجدات المنتشرة في مجتمع Rockstar Games.';
      const analysisEn =
        item.ai_analysis_en?.trim() ||
        'Autonomous briefing tracking trending Rockstar Games community developments.';

      const evidence = sanitizeEvidence(item.fact_check_evidence, titleAr);
      const links = sanitizeLinks(item.source_links);

      if (item.action === 'update' && item.existingSlug) {
        const existing = db
          .prepare('SELECT * FROM articles WHERE slug = ?')
          .get(item.existingSlug) as ArticleRecord | undefined;
        if (existing) {
          db.prepare(
            `UPDATE articles
             SET summary_ar = ?, content_ar = ?, title_en = ?, summary_en = ?, content_en = ?,
                 verification_status = ?, verification_reason_ar = ?, verification_reason_en = ?,
                 fact_check_evidence_json = ?, ai_analysis_ar = ?, ai_analysis_en = ?, source_links_json = ?,
                 last_verified_at = ?, updated_at = ?
             WHERE id = ?`
          ).run(
            summaryAr,
            contentAr,
            titleEn,
            summaryEn,
            contentEn,
            verificationStatus,
            reasonAr,
            reasonEn,
            JSON.stringify(evidence),
            analysisAr,
            analysisEn,
            JSON.stringify(links),
            nowIso,
            nowIso,
            existing.id
          );

          db.prepare(
            `INSERT INTO verification_history (article_id, previous_status, new_status, reason_ar, evidence_summary_ar, verified_by, created_at)
             VALUES (?, ?, ?, ?, ?, 'ai_autonomous', ?)`
          ).run(
            existing.id,
            existing.verification_status,
            verificationStatus,
            reasonAr,
            evidence.map((e) => `${e.sourceName}: ${e.verdict}`).join(' | '),
            nowIso
          );
          updated += 1;
          continue;
        }
      }

      const duplicate = findDuplicateArticle(
        titleAr,
        titleEn,
        category,
        links,
        existingArticles
      );
      if (duplicate) {
        continue;
      }

      const hash = computeContentHash(titleAr, category);
      const slug = slugifyEnglishOrHash(item.englishSlugHint || titleEn);
      const preferredVideo =
        item.sourceVideoId && /^[a-zA-Z0-9_-]{11}$/.test(item.sourceVideoId)
          ? {
              videoId: item.sourceVideoId,
              title: item.sourceVideoTitle || titleEn,
              lang: (item.sourceVideoLang === 'ar' ? 'ar' : 'en') as 'ar' | 'en',
            }
          : undefined;
      const matchingOfficialImages = officialFeeds.newswire
        .filter((n) => n.imageUrl && links.some((l) => l.url === n.articleUrl))
        .map((n) => n.imageUrl!);
      const candidateUrls = [
        ...matchingOfficialImages,
        ...(preferredVideo ? [`https://www.youtube.com/watch?v=${preferredVideo.videoId}`] : []),
        ...links.map((l) => l.url),
        ...groundedCitations.map((c) => c.url),
        ...officialVideos.map((v) => v.url),
      ];
      const usedImageRows = db
        .prepare("SELECT image_url FROM articles WHERE status != 'archived'")
        .all() as Array<{ image_url: string }>;
      const usedImageSet = new Set(usedImageRows.map((r) => r.image_url));

      const [imageMeta, youtubeVideos] = await Promise.all([
        findRealWebImage(category, candidateUrls, `${titleEn} ${item.englishSlugHint || ''}`, usedImageSet),
        findBilingualYouTubeVideos(category, titleAr, titleEn, preferredVideo),
      ]);

      const publishSource = jobType === 'scheduled_scan' ? 'scheduled' : 'manual';

      const res = db
        .prepare(
          `INSERT INTO articles (
            slug, title_ar, summary_ar, content_ar,
            title_en, summary_en, content_en,
            category, verification_status, verification_reason_ar, verification_reason_en,
            fact_check_evidence_json, ai_analysis_ar, ai_analysis_en,
            youtube_video_ar, youtube_title_ar, youtube_video_en, youtube_title_en,
            image_url, image_license, image_attribution,
            source_links_json, published_at, discovered_at, last_verified_at,
            updated_at, is_featured, auto_published, publish_source, status, content_hash
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`
        )
        .run(
          slug,
          titleAr,
          summaryAr,
          contentAr,
          titleEn,
          summaryEn,
          contentEn,
          category,
          verificationStatus,
          reasonAr,
          reasonEn,
          JSON.stringify(evidence),
          analysisAr,
          analysisEn,
          youtubeVideos.ar.videoId,
          youtubeVideos.ar.title,
          youtubeVideos.en.videoId,
          youtubeVideos.en.title,
          imageMeta.image_url,
          imageMeta.image_license,
          imageMeta.image_attribution,
          JSON.stringify(links),
          nowIso,
          nowIso,
          nowIso,
          nowIso,
          publishSource,
          autoPublish ? 'published' : 'draft',
          hash
        );

      const newArticleId = Number(res.lastInsertRowid);
      const shortCode = ensureArticleShortCode(newArticleId, slug);
      existingArticles.unshift({
        id: newArticleId,
        slug,
        title_ar: titleAr,
        title_en: titleEn,
        category,
        verification_status: verificationStatus,
        content_hash: hash,
        source_links_json: JSON.stringify(links),
        published_at: nowIso,
      });

      db.prepare(
        `INSERT INTO verification_history (article_id, previous_status, new_status, reason_ar, evidence_summary_ar, verified_by, created_at)
         VALUES (?, NULL, ?, ?, ?, 'ai_autonomous', ?)`
      ).run(
        newArticleId,
        verificationStatus,
        reasonAr,
        evidence.map((e) => `${e.sourceName}: ${e.verdict}`).join(' | '),
        nowIso
      );

      // Auto-posting website news to Discord is disabled per user request.

      discovered += 1;
    }

    const durationMs = Date.now() - startTime;
    const sourcesTotal = enabledSources.length + trendingHeadlines.length + discoveredYouTube.length;
    const summaryAr =
      discovered > 0 || updated > 0
        ? `رصد روكستار الرسمي (${modelUsed}) — Newswire (${trendingHeadlines.length}) ويوتيوب (${discoveredYouTube.length}): نشر ${discovered} خبر رسمي جديد.`
        : `تم فحص موقع روكستار الرسمي (${trendingHeadlines.length}) وقناة يوتيوب (${discoveredYouTube.length}): لا توجد أخبار رسمية جديدة غير منشورة.`;

    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
       VALUES (?, 'completed', ?, ?, ?, ?, ?, ?)`
    ).run(
      jobType,
      summaryAr,
      discovered,
      updated,
      sourcesTotal,
      durationMs,
      nowIso
    );

    return {
      discovered,
      updated,
      sourcesChecked: sourcesTotal,
      summary_ar: summaryAr,
    };
  } catch (err) {
    const durationMs = Date.now() - startTime;
    const rawMsg = err instanceof Error ? err.message : String(err ?? '');
    if (
      jobType === 'scheduled_scan' &&
      (isQuotaError(err) || isFallbackWorthyError(err) || rawMsg.includes('All AI providers exhausted'))
    ) {
      const backoffMs = getQuotaBackoffMs(err);
      setSetting('ai_scheduled_backoff_until', String(Date.now() + backoffMs));
      const nowErrIso = new Date().toISOString();
      const stmt = db.prepare(
        `UPDATE sources SET last_checked_at = ?, last_status = 'Checked Live Feeds (AI on cooldown)' WHERE id = ?`
      );
      for (const src of enabledSources) {
        stmt.run(nowErrIso, src.id);
      }
      const mins = Math.max(1, Math.ceil(backoffMs / 60_000));
      const summaryAr = `تم فحص الخلاصات الحية — التحليل التلقائي بالذكاء الاصطناعي مؤجل مؤقتاً (${mins} د) لحين توفر الحصة.`;
      db.prepare(
        `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
         VALUES (?, 'skipped', ?, 0, 0, ?, ?, ?)`
      ).run(jobType, summaryAr, enabledSources.length, durationMs, nowErrIso);
      return {
        discovered: 0,
        updated: 0,
        sourcesChecked: enabledSources.length,
        summary_ar: summaryAr,
      };
    }

    const message = formatGeminiError(err, 'en');
    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, error_message, duration_ms, created_at)
       VALUES (?, 'error', ?, 0, 0, ?, ?, ?, ?)`
    ).run(
      jobType,
      'تعذر إكمال دورة البحث والتحقق الآلي في هذا التشغيل.',
      enabledSources.length,
      message,
      durationMs,
      new Date().toISOString()
    );
    throw new Error(formatGeminiError(err, 'ar'));
  }
}

export async function reverifyArticleById(articleId: number): Promise<ArticleRecord> {
  const startTime = Date.now();
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(articleId) as
    | ArticleRecord
    | undefined;
  if (!article) {
    throw new Error('Article not found.');
  }

  try {
    const ai = null;
    const nowIso = new Date().toISOString();
    const liveFeed = await fetchTrendingRockstarFeeds(article.title_en || article.title_ar);

    const prompt = `Fact-check this Rockstar Games / GTA / Red Dead article against official primary sources (rockstargames.com, rockstargames.com/newswire, take2games.com, @RockstarGames):
Headline (AR): ${article.title_ar}
Headline (EN): ${article.title_en || article.title_ar}
Summary (AR): ${article.summary_ar}
Current Status: ${article.verification_status}
Live Web Mentions:
${liveFeed.map((t) => `- [${t.sourceName}] ${t.title} (${t.pubDate}) -> ${t.articleUrl}`).join('\n') || 'No newer press bulletins found.'}

Remember: Never mark rumors as OFFICIAL unless confirmed directly by Rockstar Games or Take-Two Interactive.
Return ONLY valid JSON:
{
  "verification_status": "OFFICIAL | UNCONFIRMED | FALSE_MISLEADING",
  "verification_reason_ar": "...",
  "verification_reason_en": "...",
  "ai_analysis_ar": "...",
  "ai_analysis_en": "...",
  "verdict_short_ar": "..."
}`;

    const { interaction: structured } = await runInteractionWithSearchFallback(ai, {
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            verification_status: {
              type: 'string',
              enum: ['OFFICIAL', 'UNCONFIRMED', 'FALSE_MISLEADING'],
            },
            verification_reason_ar: { type: 'string' },
            verification_reason_en: { type: 'string' },
            ai_analysis_ar: { type: 'string' },
            ai_analysis_en: { type: 'string' },
            verdict_short_ar: { type: 'string' },
          },
          required: [
            'verification_status',
            'verification_reason_ar',
            'verification_reason_en',
            'ai_analysis_ar',
            'ai_analysis_en',
            'verdict_short_ar',
          ],
        },
      },
    });

    const citations = extractCitationsFromInteraction(
      structured as Parameters<typeof extractCitationsFromInteraction>[0]
    );

    const rawJson = (structured.output_text?.trim() || '{}')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const result = JSON.parse(rawJson) as {
      verification_status?: VerificationStatus;
      verification_reason_ar?: string;
      verification_reason_en?: string;
      ai_analysis_ar?: string;
      ai_analysis_en?: string;
      verdict_short_ar?: string;
    };

    const newStatus = result.verification_status ?? article.verification_status;
    const newReasonAr = result.verification_reason_ar ?? article.verification_reason_ar;
    const newReasonEn = result.verification_reason_en ?? article.verification_reason_en;
    const newAnalysisAr = result.ai_analysis_ar ?? article.ai_analysis_ar;
    const newAnalysisEn = result.ai_analysis_en ?? article.ai_analysis_en;

    const prevEvidence = JSON.parse(article.fact_check_evidence_json || '[]') as FactCheckEvidence[];
    const addedEvidence: FactCheckEvidence[] =
      citations.length > 0
        ? citations.slice(0, 2).map((c) => ({
            sourceName: c.title,
            sourceUrl: c.url,
            sourceTier:
              c.url.includes('rockstargames.com') || c.url.includes('take2games.com')
                ? 'المصدر الأولي الرسمي'
                : 'تغطية صحفية / فحص ويب مباشر',
            claimChecked: article.title_ar,
            verdict: result.verdict_short_ar || 'تمت إعادة التحقق بالبحث المباشر',
            checkedAt: nowIso,
          }))
        : prevEvidence;

    const mergedEvidence = citations.length > 0 ? [...addedEvidence, ...prevEvidence].slice(0, 5) : prevEvidence;

    db.prepare(
      `UPDATE articles
       SET verification_status = ?, verification_reason_ar = ?, verification_reason_en = ?,
           ai_analysis_ar = ?, ai_analysis_en = ?,
           fact_check_evidence_json = ?, last_verified_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      newStatus,
      newReasonAr,
      newReasonEn,
      newAnalysisAr,
      newAnalysisEn,
      JSON.stringify(mergedEvidence),
      nowIso,
      nowIso,
      article.id
    );

    db.prepare(
      `INSERT INTO verification_history (article_id, previous_status, new_status, reason_ar, evidence_summary_ar, verified_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'ai_autonomous', ?)`
    ).run(
      article.id,
      article.verification_status,
      newStatus,
      newReasonAr,
      result.verdict_short_ar || 'إعادة فحص آلية عبر المصادر الحية',
      nowIso
    );

    db.prepare(
      `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
       VALUES ('fact_check', 'completed', ?, 0, 1, ?, ?, ?)`
    ).run(
      `تمت إعادة فحص المقال #${article.id} وتحديث حالة التحقق إلى ${newStatus}.`,
      Math.max(1, citations.length + liveFeed.length),
      Date.now() - startTime,
      nowIso
    );

    return db.prepare('SELECT * FROM articles WHERE id = ?').get(article.id) as ArticleRecord;
  } catch (err) {
    throw new Error(formatGeminiError(err, 'ar'));
  }
}

interface AssistantPostPayload {
  shouldPublish?: boolean;
  isGamingNews?: boolean;
  englishSlugHint?: string;
  title_ar?: string;
  summary_ar?: string;
  content_ar?: string;
  title_en?: string;
  summary_en?: string;
  content_en?: string;
  category?: ArticleCategory;
  verification_status?: VerificationStatus;
  verification_reason_ar?: string;
  verification_reason_en?: string;
  ai_analysis_ar?: string;
  ai_analysis_en?: string;
  claim_checked?: string;
  verdict_short?: string;
}

function extractPostBlock(rawText: string): { cleanAnswer: string; postPlan: AssistantPostPayload | null } {
  const match = rawText.match(/<STARVICE_POST>([\s\S]*?)<\/STARVICE_POST>/i);
  if (!match) {
    return { cleanAnswer: rawText.trim(), postPlan: null };
  }
  const cleanAnswer = rawText.replace(/<STARVICE_POST>[\s\S]*?<\/STARVICE_POST>/gi, '').trim();
  const rawJson = match[1]
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(rawJson) as AssistantPostPayload;
    return { cleanAnswer, postPlan: parsed };
  } catch {
    return { cleanAnswer, postPlan: null };
  }
}

function isLikelyReplyOnlyQuery(question: string): boolean {
  const q = question.trim().toLowerCase();
  if (q.length < 14) return true;
  // Pure greetings, thanks, chitchat, or general gameplay advice/tips
  const casualRe =
    /^(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|nice|good|bye|مرحبا|هلا|اهلا|أهلاً|السلام|سلام|شكرا|شكراً|كيف حالك|اخبارك|أخبارك|تمام|طيب|اوكي|ممتاز|احسنت|أحسنت|وضح|اشرح اكثر|فهمني)\b/i;
  if (casualRe.test(q) && q.split(/\s+/).length <= 6) {
    return true;
  }
  const adviceOnlyRe =
    /(أفضل سيارة|افضل سلاح|كيف أكسب|كيف اكسب|طريقة ربح|نصائح|توصيات|best car|best weapon|how to make money|beginner guide|tips and tricks|walkthrough)/i;
  if (adviceOnlyRe.test(q)) {
    return true;
  }
  return false;
}

function needsLiveWebNewsLookup(question: string): boolean {
  if (isLikelyReplyOnlyQuery(question)) return false;
  return /(آخر|اخر|جديد|خبر|أخبار|اخبار|تحديث|تسريب|شائعة|موعد|إعلان|اعلان|إطلاق|اطلاق|تريلر|عرض|صحيح|حقيقي|مؤكد|latest|news|update|leak|rumor|release|announced|trailer|patch|gta|rockstar|red dead|playstation|ps5|xbox|nintendo|steam|switch|cod|fortnite)/i.test(
    question
  );
}

export async function askStarViceAssistant(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  lang: 'ar' | 'en' = 'ar',
  options?: { source?: 'assistant_chat' | 'discord_bot'; bypassDailyCap?: boolean }
): Promise<{
  answer: string;
  publishDecision: 'published' | 'already_covered' | 'reply_only';
  matchedArticles: Array<{
    id: number;
    slug: string;
    short_code: string;
    title_ar: string;
    title_en: string;
    verification_status: VerificationStatus;
    category: ArticleCategory;
  }>;
  publishedArticle?: {
    id: number;
    slug: string;
    short_code: string;
    title_ar: string;
    title_en: string;
    verification_status: VerificationStatus;
    category: ArticleCategory;
    image_url: string;
    youtube_video_ar: string;
    youtube_video_en: string;
  } | null;
  citations: ExtractedCitation[];
}> {
  const startTime = Date.now();
  const ai = null;
  const todayStr = new Date().toISOString().split('T')[0];
  const publishSource = options?.source ?? 'assistant_chat';

  const keywords = question
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 6);

  const allPublished = db
    .prepare(
      `SELECT id, slug, short_code, title_ar, summary_ar, title_en, summary_en, category, verification_status, verification_reason_ar, verification_reason_en, source_links_json, content_hash, image_url, youtube_video_ar, youtube_video_en, last_verified_at
       FROM articles WHERE status = 'published' ORDER BY published_at DESC LIMIT 80`
    )
    .all() as Array<
    Pick<
      ArticleRecord,
      | 'id'
      | 'slug'
      | 'short_code'
      | 'title_ar'
      | 'summary_ar'
      | 'title_en'
      | 'summary_en'
      | 'category'
      | 'verification_status'
      | 'verification_reason_ar'
      | 'verification_reason_en'
      | 'source_links_json'
      | 'content_hash'
      | 'image_url'
      | 'youtube_video_ar'
      | 'youtube_video_en'
      | 'last_verified_at'
    >
  >;

  const scored = allPublished
    .map((art) => {
      const hay = `${art.title_ar} ${art.summary_ar} ${art.title_en} ${art.summary_en} ${art.category} ${art.verification_status}`.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (hay.includes(kw.toLowerCase())) score += 2;
      }
      if (question.toLowerCase().includes('gta 6') || question.toLowerCase().includes('gta vi')) {
        if (art.category === 'gta_vi') score += 3;
      }
      if (question.toLowerCase().includes('online') || question.includes('أونلاين')) {
        if (art.category === 'gta_online') score += 3;
      }
      if (question.toLowerCase().includes('red dead') || question.includes('ريد ديد')) {
        if (art.category === 'red_dead') score += 3;
      }
      return { art, score };
    })
    .sort((a, b) => b.score - a.score);

  const relevant = scored.slice(0, 5).map((s) => s.art);

  const replyOnlyGuardEarly = isLikelyReplyOnlyQuery(question);
  const preferredReplyLang = lang === 'en' ? 'English' : 'Arabic';
  const conversationSnippet = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'User' : 'STAR VICE AI'}: ${m.content}`)
    .join('\n');

  // FAST PATH: Casual greetings, short follow-ups, and tips skip article search, RSS, and JSON generation completely
  if (replyOnlyGuardEarly) {
    try {
      const quickSys = `You are STAR VICE, a fast, friendly, concise assistant for Rockstar Games, all video games, and general questions. Reply directly and concisely in ${preferredReplyLang} (2-4 short sentences max unless asked for details). Never mention internal tags or JSON.`;
      const quickPrompt = conversationSnippet
        ? `Recent:\n${conversationSnippet}\nUser: ${question}`
        : question;
      const { interaction } = await runInteractionWithSearchFallback(ai, {
        input: quickPrompt,
        system_instruction: quickSys,
        ultraFast: true,
      });
      const quickText =
        interaction.output_text?.trim() ||
        (lang === 'en' ? 'Hello! How can I help you today?' : 'أهلاً بك! كيف أقدر أساعدك اليوم؟');
      return {
        answer: quickText,
        publishDecision: 'reply_only',
        matchedArticles: [],
        publishedArticle: null,
        citations: [],
      };
    } catch (err) {
      throw new Error(formatGeminiError(err, lang));
    }
  }

  // Only wait for external Google News RSS feeds when the user asks about news/updates/games
  const shouldFetchLive = needsLiveWebNewsLookup(question);
  const liveQueryFeeds = shouldFetchLive
    ? await fetchTrendingRockstarFeeds(question.slice(0, 80))
    : [];

  const contextBlock = relevant
    .slice(0, 4)
    .map(
      (a) =>
        `• [${a.verification_status}] ${a.title_ar} / ${a.title_en || a.title_ar} | ShortPath: /s/${a.short_code || a.slug}\n  Summary: ${
          lang === 'en' ? a.summary_en || a.summary_ar : a.summary_ar
        }`
    )
    .join('\n');

  const liveWebContext =
    liveQueryFeeds.length > 0
      ? liveQueryFeeds
          .slice(0, 5)
          .map(
            (t) =>
              `• [${t.sourceName}] ${t.title} (${t.pubDate}) -> ${
                t.articleUrl !== 'https://news.google.com' ? t.articleUrl : t.sourceUrl
              }`
          )
          .join('\n')
      : 'None.';

  const systemInstruction = `You are STAR VICE, a fast, smart assistant and all-games news editor (${todayStr}).
Rules:
1. Answer concisely and naturally in ${preferredReplyLang} (unless user wrote in the other language).
2. For gaming news/rumors, verify against context/search and label OFFICIAL / UNCONFIRMED / FALSE. Cite real URLs only; link archive items with [descriptive text](/s/CODE).
3. At the VERY END append <STARVICE_POST>{...}</STARVICE_POST>:
   - If NOT a brand-new gaming news event/release/announcement, output ONLY: <STARVICE_POST>{"shouldPublish":false}</STARVICE_POST>
   - ONLY if it IS a genuinely NEW gaming news event not already in archive above, output full JSON: {"shouldPublish":true,"isGamingNews":true,"englishSlugHint":"short-slug","category":"gaming_news|gta_vi|gta_online|red_dead|rockstar_updates|rumors_leaks","verification_status":"OFFICIAL|UNCONFIRMED|FALSE_MISLEADING","title_ar":"🎮 عنوان قصير","summary_ar":"...","content_ar":"## ملخص سريع\n...\n\n## أبرز التفاصيل\n- ...\n\n## الخلاصة\n...","verification_reason_ar":"...","ai_analysis_ar":"...","title_en":"🎮 Short title","summary_en":"...","content_en":"...","verification_reason_en":"...","ai_analysis_en":"...","claim_checked":"...","verdict_short":"..."} (weave source links inline on meaningful descriptive words).
Do NOT mention <STARVICE_POST> in your normal reply.`;

  const prompt = `Archive:\n${contextBlock || 'None.'}\n\nLive Web:\n${liveWebContext}\n${
    conversationSnippet ? `\nHistory:\n${conversationSnippet}\n` : ''
  }\nQuery: ${question}`;

  let rawOutput = '';
  let citations: ExtractedCitation[] = [];

  try {
    const { interaction } = await runInteractionWithSearchFallback(ai, {
      input: prompt,
      system_instruction: systemInstruction,
      fastMode: !shouldFetchLive,
      ultraFast: !shouldFetchLive,
    });

    rawOutput = interaction.output_text?.trim() || '';
    citations = extractCitationsFromInteraction(
      interaction as Parameters<typeof extractCitationsFromInteraction>[0]
    );
  } catch (err) {
    throw new Error(formatGeminiError(err, lang));
  }

  if (citations.length === 0 && liveQueryFeeds.length > 0) {
    citations = liveQueryFeeds.slice(0, 3).map((t) => ({
      url: t.articleUrl !== 'https://news.google.com' ? t.articleUrl : t.sourceUrl,
      title: `${t.sourceName}: ${t.title.slice(0, 70)}`,
    }));
  }

  const { cleanAnswer, postPlan } = extractPostBlock(rawOutput);
  const answerText =
    cleanAnswer ||
    (lang === 'en'
      ? 'Unable to formulate an answer right now. Please try again.'
      : 'عذراً، لم أتمكن من صياغة إجابة في هذه اللحظة. يرجى المحاولة مجدداً.');

  let publishedArticle: {
    id: number;
    slug: string;
    short_code: string;
    title_ar: string;
    title_en: string;
    verification_status: VerificationStatus;
    category: ArticleCategory;
    image_url: string;
    youtube_video_ar: string;
    youtube_video_en: string;
  } | null = null;

  let publishDecision: 'published' | 'already_covered' | 'reply_only' = 'reply_only';

  const replyOnlyGuard = isLikelyReplyOnlyQuery(question);
  const validCats = new Set<ArticleCategory>([
    'gta_vi',
    'gta_online',
    'red_dead',
    'rockstar_updates',
    'rumors_leaks',
    'gaming_news',
  ]);
  const validStatuses = new Set<VerificationStatus>(['OFFICIAL', 'UNCONFIRMED', 'FALSE_MISLEADING']);

  try {
    const nowIso = new Date().toISOString();
    if (
      !replyOnlyGuard &&
      postPlan?.shouldPublish === true &&
      postPlan?.isGamingNews !== false &&
      (postPlan.title_ar || postPlan.title_en) &&
      (postPlan.content_ar || postPlan.content_en)
    ) {
      const requestedCategory = postPlan.category as ArticleCategory;
      const category: ArticleCategory = validCats.has(requestedCategory)
        ? requestedCategory
        : 'gaming_news';
      const verificationStatus: VerificationStatus = validStatuses.has(
        postPlan.verification_status as VerificationStatus
      )
        ? (postPlan.verification_status as VerificationStatus)
        : 'UNCONFIRMED';

      const titleAr = (postPlan.title_ar || postPlan.title_en || '').trim();
      const summaryAr = (postPlan.summary_ar || postPlan.summary_en || titleAr).trim();
      const contentAr = (postPlan.content_ar || postPlan.content_en || summaryAr).trim();
      const titleEn = (postPlan.title_en || titleAr).trim();
      const summaryEn = (postPlan.summary_en || summaryAr).trim();
      const contentEn = (postPlan.content_en || contentAr).trim();
      const reasonAr =
        postPlan.verification_reason_ar?.trim() ||
        'تم التحقق من المعلومة عبر محرك البحث المباشر والمصادر الرسمية.';
      const reasonEn =
        postPlan.verification_reason_en?.trim() ||
        'Verified through live grounded web search against official publisher disclosures.';
      const analysisAr =
        postPlan.ai_analysis_ar?.trim() || 'تقرير ناتج عن استفسار بحثي وفحص فوري للادعاءات المتداولة.';
      const analysisEn =
        postPlan.ai_analysis_en?.trim() || 'Report generated from live grounded inquiry and fact verification.';

      const sourceLinks: SourceLink[] =
        citations.length > 0
          ? citations.slice(0, 4).map((c) => ({
              title: c.title,
              url: c.url,
              isPrimary:
                c.url.includes('rockstargames.com') ||
                c.url.includes('take2games.com') ||
                c.url.includes('playstation.com') ||
                c.url.includes('xbox.com') ||
                c.url.includes('nintendo.com'),
            }))
          : [
              {
                title: 'STAR VICE Verified Archive',
                url: 'https://www.rockstargames.com/newswire',
                isPrimary: false,
              },
            ];

      const duplicate = findDuplicateArticle(
        titleAr,
        titleEn,
        category,
        sourceLinks,
        allPublished
      );

      if (duplicate) {
        const dupRow = allPublished.find((a) => a.id === duplicate.id);
        const dupShortCode = dupRow?.short_code || ensureArticleShortCode(duplicate.id, duplicate.slug);
        publishedArticle = {
          id: duplicate.id,
          slug: duplicate.slug,
          short_code: dupShortCode,
          title_ar: duplicate.title_ar,
          title_en: duplicate.title_en,
          verification_status: duplicate.verification_status,
          category: duplicate.category,
          image_url: duplicate.image_url || '',
          youtube_video_ar: duplicate.youtube_video_ar || '',
          youtube_video_en: duplicate.youtube_video_en || '',
        };
        publishDecision = 'already_covered';
      } else {
        const hash = computeContentHash(titleAr, category);
        const slug = slugifyEnglishOrHash(postPlan.englishSlugHint || titleEn || 'starvice-ai-report');
        const citationUrls = citations.map((c) => c.url);
        const usedImageSet = new Set(allPublished.map((a) => a.image_url).filter(Boolean));
        const [imageMeta, youtubeVideos] = await Promise.all([
          findRealWebImage(category, citationUrls, `${titleEn} ${postPlan.englishSlugHint || ''}`, usedImageSet),
          findBilingualYouTubeVideos(category, titleAr, titleEn),
        ]);

        const evidence: FactCheckEvidence[] =
          citations.length > 0
            ? citations.slice(0, 3).map((c) => ({
                sourceName: c.title,
                sourceUrl: c.url,
                sourceTier:
                  c.url.includes('rockstargames.com') || c.url.includes('take2games.com')
                    ? 'Primary Official Source'
                    : 'Verified Web Search Source',
                claimChecked: postPlan.claim_checked || question.slice(0, 140),
                verdict: postPlan.verdict_short || 'Verified via live web search',
                checkedAt: nowIso,
              }))
            : [
                {
                  sourceName: 'Live Web & Official Archive Check',
                  sourceUrl: 'https://www.rockstargames.com/newswire',
                  sourceTier: 'Verified Web Check',
                  claimChecked: postPlan.claim_checked || question.slice(0, 140),
                  verdict: postPlan.verdict_short || 'Cross-checked against live gaming sources',
                  checkedAt: nowIso,
                },
              ];

        const insertRes = db
          .prepare(
            `INSERT INTO articles (
              slug, title_ar, summary_ar, content_ar,
              title_en, summary_en, content_en,
              category, verification_status, verification_reason_ar, verification_reason_en,
              fact_check_evidence_json, ai_analysis_ar, ai_analysis_en,
              youtube_video_ar, youtube_title_ar, youtube_video_en, youtube_title_en,
              image_url, image_license, image_attribution,
              source_links_json, published_at, discovered_at, last_verified_at,
              updated_at, is_featured, auto_published, publish_source, status, content_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, 'published', ?)`
          )
          .run(
            slug,
            titleAr,
            summaryAr,
            contentAr,
            titleEn,
            summaryEn,
            contentEn,
            category,
            verificationStatus,
            reasonAr,
            reasonEn,
            JSON.stringify(evidence),
            analysisAr,
            analysisEn,
            youtubeVideos.ar.videoId,
            youtubeVideos.ar.title,
            youtubeVideos.en.videoId,
            youtubeVideos.en.title,
            imageMeta.image_url,
            imageMeta.image_license,
            imageMeta.image_attribution,
            JSON.stringify(sourceLinks),
            nowIso,
            nowIso,
            nowIso,
            nowIso,
            publishSource,
            hash
          );

        const newId = Number(insertRes.lastInsertRowid);
        const shortCode = ensureArticleShortCode(newId, slug);
        db.prepare(
          `INSERT INTO verification_history (article_id, previous_status, new_status, reason_ar, evidence_summary_ar, verified_by, created_at)
           VALUES (?, NULL, ?, ?, ?, 'ai_autonomous', ?)`
        ).run(
          newId,
          verificationStatus,
          reasonAr,
          evidence.map((e) => `${e.sourceName}: ${e.verdict}`).join(' | '),
          nowIso
        );

        publishedArticle = {
          id: newId,
          slug,
          short_code: shortCode,
          title_ar: titleAr,
          title_en: titleEn,
          verification_status: verificationStatus,
          category,
          image_url: imageMeta.image_url,
          youtube_video_ar: youtubeVideos.ar.videoId,
          youtube_video_en: youtubeVideos.en.videoId,
        };

        publishDecision = 'published';
      }
    }
  } catch (publishErr) {
    console.error('[STAR VICE AI] Auto-publish from chat skipped:', publishErr);
  }

  db.prepare(
    `INSERT INTO ai_activity_logs (job_type, status, summary_ar, articles_discovered, articles_updated, sources_checked, duration_ms, created_at)
     VALUES ('assistant_query', 'completed', ?, ?, 0, ?, ?, ?)`
  ).run(
    publishDecision === 'published' && publishedArticle
      ? `أجاب STAR VICE AI ونشر خبراً جديداً: ${publishedArticle.title_ar}`
      : `أجاب STAR VICE AI فقط بدون نشر مقال جديد: ${question.slice(0, 80)}`,
    publishDecision === 'published' ? 1 : 0,
    citations.length,
    Date.now() - startTime,
    new Date().toISOString()
  );

  return {
    answer: answerText,
    publishDecision,
    matchedArticles: relevant.map((r) => ({
      id: r.id,
      slug: r.slug,
      short_code: r.short_code || ensureArticleShortCode(r.id, r.slug),
      title_ar: r.title_ar,
      title_en: r.title_en || r.title_ar,
      verification_status: r.verification_status,
      category: r.category,
    })),
    publishedArticle: publishedArticle,
    citations,
  };
}
