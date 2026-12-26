import type { ArticleCategory } from './db.ts';

export interface ResolvedYouTubeVideo {
  videoId: string;
  title: string;
  author: string;
}

// Block official music trailers, songs, OSTs, and GTA VI trailer IDs containing licensed music
export const BLOCKED_MUSIC_VIDEO_IDS = new Set([
  'QdBZY2fkU-0', // GTA VI Trailer 1 (music)
  'VQRLujxTm3c', // GTA VI Trailer 2 (music)
  'T95WGWkx7P0', // GTA VI Launch Trailer (music)
  'rz1B4B2yBZY', // GTA VI trailer (music)
  'Ybq_FGtSCN8', // GTA Online Drug Wars Trailer (music)
  'IIm_pxD8Csk', // GTA Online Mercenaries Trailer (music)
  't5Nwgd_T1-4', // RDR PS4/Switch Trailer (music)
  'Sp1wvWZ_2MQ', // Chop Shop Trailer (music)
  'ewAODca-3Bw', // Bottom Dollar Trailer (music)
  'mnvc6uC6xZE', // RDR PC Trailer (music)
  'T3ZaWDcPiIo', // Agents of Sabotage Trailer (music)
  'gtaEMHFOzkc', // Michael Return Trailer (music)
  'vK_IL6V17Js', // Kortz Center Trailer (music)
  'tJbzMqJGH4k', // GTA VI Extended Look (music)
  'gmA6MrX81z4', // RDR2 Official Trailer (music)
  'Rj2Jnbt-5p4', // GTA Online Trailer (music)
  'b-If5Nq0log', // Dead / trailer
]);

const MUSIC_TITLE_REJECT_RE =
  /(official trailer|launch trailer|reveal trailer|teaser trailer|trailer \d|music video|soundtrack|\bost\b|theme song|radio station|lyrics|remix|\bsong\b|amv|montage|beat|rap|tribute|تريلر|ترايلر|إعلان رسمي|اعلان رسمي|اغنية|أغنية|موسيقى|ساوندتراك|ريمكس|راب)/i;

export function isLikelyMusicOrTrailerTitle(title: string): boolean {
  return MUSIC_TITLE_REJECT_RE.test(title);
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const last = parts[parts.length - 1];
      if (last && /^[a-zA-Z0-9_-]{11}$/.test(last)) return last;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
  } catch {
    return null;
  }
  return null;
}

async function verifyYouTubeEmbeddable(
  videoId: string,
  allowAny = false
): Promise<{ title: string; author: string } | null> {
  if (!allowAny && BLOCKED_MUSIC_VIDEO_IDS.has(videoId)) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    const title = data.title || '';
    if (!title) return null;
    if (!allowAny && isLikelyMusicOrTrailerTitle(title)) return null;
    return {
      title,
      author: data.author_name || 'YouTube',
    };
  } catch {
    return null;
  }
}

async function searchYouTubeForLanguage(
  query: string,
  lang: 'ar' | 'en',
  allowAny = false
): Promise<ResolvedYouTubeVideo | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=${lang}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
        Cookie: 'SOCS=CAI',
        'Accept-Language': lang === 'ar' ? 'ar,en;q=0.8' : 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();
    const matches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1]);
    const uniqueIds = [...new Set(matches)].slice(0, 8);

    for (const id of uniqueIds) {
      if (!allowAny && BLOCKED_MUSIC_VIDEO_IDS.has(id)) continue;
      const meta = await verifyYouTubeEmbeddable(id, allowAny);
      if (meta) {
        return {
          videoId: id,
          title: meta.title,
          author: meta.author,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export interface DiscoveredYouTubeTopic {
  videoId: string;
  title: string;
  channelName: string;
  publishedText: string;
  url: string;
  franchiseHint: ArticleCategory;
  lang: 'ar' | 'en';
}

function isRecentYouTubeTime(publishedText: string): boolean {
  const lower = publishedText.toLowerCase().trim();
  if (!lower) return true;
  if (/\b\d+\s*y(ear)?s?\s*ago\b/i.test(lower)) return false;
  if (/سنة|سنوات|عام/.test(lower)) return false;
  const monthMatch = lower.match(/\b(\d+)\s*mo(nth)?s?\s*ago\b/i);
  if (monthMatch && Number(monthMatch[1]) > 2) return false;
  return true;
}

async function scrapeRecentYouTubeQuery(
  query: string,
  franchiseHint: ArticleCategory,
  lang: 'ar' | 'en',
  limit = 4
): Promise<DiscoveredYouTubeTopic[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=CAI%253D&hl=${lang}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
        Cookie: 'SOCS=CAI',
        'Accept-Language': lang === 'ar' ? 'ar,en;q=0.8' : 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];

    const data = JSON.parse(match[1]) as Record<string, unknown>;
    const found: DiscoveredYouTubeTopic[] = [];
    const seenIds = new Set<string>();

    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object' || found.length >= limit * 2) return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const rec = node as Record<string, unknown>;
      const vr = rec.videoRenderer as
        | {
            videoId?: string;
            title?: { runs?: Array<{ text?: string }> };
            ownerText?: { runs?: Array<{ text?: string }> };
            publishedTimeText?: { simpleText?: string };
          }
        | undefined;
      if (
        vr?.videoId &&
        /^[a-zA-Z0-9_-]{11}$/.test(vr.videoId) &&
        !seenIds.has(vr.videoId) &&
        !BLOCKED_MUSIC_VIDEO_IDS.has(vr.videoId)
      ) {
        const title = (vr.title?.runs ?? []).map((r) => r.text ?? '').join('').trim();
        const channelName = (vr.ownerText?.runs ?? []).map((r) => r.text ?? '').join('').trim() || 'YouTube';
        const publishedText = vr.publishedTimeText?.simpleText?.trim() || '';
        if (title && !isLikelyMusicOrTrailerTitle(title) && isRecentYouTubeTime(publishedText)) {
          seenIds.add(vr.videoId);
          found.push({
            videoId: vr.videoId,
            title,
            channelName,
            publishedText,
            url: `https://www.youtube.com/watch?v=${vr.videoId}`,
            franchiseHint,
            lang,
          });
        }
      }
      for (const k of Object.keys(rec)) {
        walk(rec[k]);
      }
    };

    walk(data);
    return found.slice(0, limit);
  } catch {
    return [];
  }
}

export async function discoverRecentYouTubeTopics(): Promise<DiscoveredYouTubeTopic[]> {
  const batches = await Promise.all([
    scrapeRecentYouTubeQuery('latest gaming news commentary PlayStation Xbox PC', 'gaming_news', 'en', 4),
    scrapeRecentYouTubeQuery('آخر أخبار الألعاب بدون موسيقى بلايستيشن إكس بوكس', 'gaming_news', 'ar', 3),
    scrapeRecentYouTubeQuery('GTA Online weekly update news commentary', 'gta_online', 'en', 2),
    scrapeRecentYouTubeQuery('Red Dead Redemption 2 news update commentary', 'red_dead', 'en', 2),
    scrapeRecentYouTubeQuery('Max Payne Remake news commentary Rockstar', 'rockstar_updates', 'en', 2),
    scrapeRecentYouTubeQuery('GTA 6 news update commentary', 'gta_vi', 'en', 2),
  ]);

  const combined: DiscoveredYouTubeTopic[] = [];
  const seen = new Set<string>();
  for (const list of batches) {
    for (const item of list) {
      if (!seen.has(item.videoId)) {
        seen.add(item.videoId);
        combined.push(item);
      }
    }
  }
  return combined;
}

export async function findBilingualYouTubeVideos(
  _category: ArticleCategory,
  topicAr: string,
  topicEn: string,
  preferredVideo?: { videoId: string; title: string; lang: 'ar' | 'en' }
): Promise<{
  ar: ResolvedYouTubeVideo;
  en: ResolvedYouTubeVideo;
}> {
  const stripEmoji = (s: string) =>
    s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ').replace(/\s+/g, ' ').trim();

  const arQuery = `${stripEmoji(topicAr)} شرح بدون موسيقى`.slice(0, 90);
  const enQuery = `${stripEmoji(topicEn)} no music news explained`.slice(0, 90);

  const safePreferred =
    preferredVideo &&
    !BLOCKED_MUSIC_VIDEO_IDS.has(preferredVideo.videoId) &&
    !isLikelyMusicOrTrailerTitle(preferredVideo.title)
      ? preferredVideo
      : undefined;

  const [arResult, enResult] = await Promise.all([
    safePreferred?.lang === 'ar'
      ? Promise.resolve({
          videoId: safePreferred.videoId,
          title: safePreferred.title,
          author: 'YouTube',
        })
      : searchYouTubeForLanguage(arQuery, 'ar'),
    safePreferred?.lang === 'en'
      ? Promise.resolve({
          videoId: safePreferred.videoId,
          title: safePreferred.title,
          author: 'YouTube',
        })
      : searchYouTubeForLanguage(enQuery, 'en'),
  ]);

  // Never force a music-heavy fallback video — return empty when no clean no-music commentary video exists
  const emptyVideo: ResolvedYouTubeVideo = { videoId: '', title: '', author: '' };

  return {
    ar: arResult ?? emptyVideo,
    en: enResult ?? emptyVideo,
  };
}

export async function searchPreciseYouTubeVideo(
  query: string,
  allowAny = true
): Promise<{ videoId: string; title: string; author: string; url: string } | null> {
  const res =
    (await searchYouTubeForLanguage(query, 'ar', allowAny)) ||
    (await searchYouTubeForLanguage(query, 'en', allowAny));
  if (!res) return null;
  return {
    videoId: res.videoId,
    title: res.title,
    author: res.author,
    url: `https://www.youtube.com/watch?v=${res.videoId}`,
  };
}

export async function searchMultipleYouTubeVideos(
  query: string,
  maxResults = 3,
  allowAny = true
): Promise<Array<{ videoId: string; title: string; author: string; url: string }>> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
        Cookie: 'SOCS=CAI',
        'Accept-Language': 'ar,en;q=0.8',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1]);
    const uniqueIds = [...new Set(matches)].slice(0, 10);

    const results: Array<{ videoId: string; title: string; author: string; url: string }> = [];
    for (const id of uniqueIds) {
      if (results.length >= maxResults) break;
      if (!allowAny && BLOCKED_MUSIC_VIDEO_IDS.has(id)) continue;
      const meta = await verifyYouTubeEmbeddable(id, allowAny);
      if (meta) {
        results.push({
          videoId: id,
          title: meta.title,
          author: meta.author,
          url: `https://www.youtube.com/watch?v=${id}`,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Finds comedy clips, memes, and viral trends on YouTube where a person's name was used.
 * Works for any name (e.g. وسيم, محمد, سعد, ياسين, أحمد, etc.)!
 */
export async function findNameMemeOrComedyVideo(name: string): Promise<{
  name: string;
  found: boolean;
  videoTitle?: string;
  videoUrl?: string;
  author?: string;
  searchUsed?: string;
}> {
  const cleanName = (name || '').trim();
  if (!cleanName) return { name: '', found: false };

  // Candidates for how people make memes / funny trends with names on YouTube
  const queries: string[] = [];
  if (/(?:وسيم|waseem)/i.test(cleanName)) {
    queries.push('ترند وسيم يفرح كثيرا', 'وسيم يفرح كثيرا', 'ترند وسيم');
  }
  queries.push(
    `ترند ${cleanName}`,
    `ميم ${cleanName}`,
    `${cleanName} مضحك`,
    `ضحك ${cleanName}`,
    `ترندات ${cleanName}`,
    `${cleanName} funny meme`
  );

  for (const q of queries) {
    const v = await searchPreciseYouTubeVideo(q, true);
    if (v && v.title) {
      return {
        name: cleanName,
        found: true,
        videoTitle: v.title,
        videoUrl: v.url,
        author: v.author,
        searchUsed: q,
      };
    }
  }

  return { name: cleanName, found: false };
}


