import { validateExternalUrl } from './auth.ts';
import type { ArticleCategory } from './db.ts';

export interface ResolvedWebImage {
  image_url: string;
  image_license: string;
  image_attribution: string;
}

// Explicitly block Lucia / Jason / GTA VI character cover art / trailer thumbnails & immodest URLs
const BLOCKED_IMAGE_PATTERNS: RegExp[] = [
  /T95WGWkx7P0/i,
  /QdBZY2fkU-0/i,
  /VQRLujxTm3c/i,
  /rz1B4B2yBZY/i,
  /tJbzMqJGH4k/i,
  /LQ0VNzukA2k/i,
  /Rj2Jnbt-5p4/i,
  /Grand_Theft_Auto_VI\.png/i,
  /gta[-_]?6[-_]?(cover|key[-_]?art|lucia|jason|trailer|beach|bikini)/i,
  /\blucia\b/i,
  /\bjason[-_]?duval\b/i,
  /bikini|swimsuit|lingerie|underwear|beach[-_]?girl|sexy|nude|nsfw|cleavage/i,
  /favicon|apple-touch-icon|\/icons\/|[/._-]icon[._/-]|180x180|192x192|sprite/i,
];

export function isBlockedImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return BLOCKED_IMAGE_PATTERNS.some((re) => re.test(lower));
}

// Diverse, modest, topic-matched fallback web images (landscapes, consoles, skylines, logos, tech)
const CLEAN_CATEGORY_POOL: Record<
  ArticleCategory,
  Array<{ url: string; attribution: string; queryHint?: string }>
> = {
  gta_vi: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Miami_skyline_at_night_2022.jpg/1280px-Miami_skyline_at_night_2022.jpg', attribution: 'Miami Skyline at Night (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Downtown_Miami_from_Brickell_Key_2023.jpg/1280px-Downtown_Miami_from_Brickell_Key_2023.jpg', attribution: 'Downtown Miami View (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Ocean_Drive_Miami_Beach_night.jpg/1280px-Ocean_Drive_Miami_Beach_night.jpg', attribution: 'Miami Neon Boulevard (Wikimedia Commons)' },
  ],
  gta_online: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/2019-06-03_19-39-16_ILCE-6500_DSC01151_%2848055091593%29.jpg/1280px-2019-06-03_19-39-16_ILCE-6500_DSC01151_%2848055091593%29.jpg', attribution: 'Los Angeles Night Skyline (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/57/LA_Skyline_Mountains2.jpg/1280px-LA_Skyline_Mountains2.jpg', attribution: 'Los Angeles Panoramic View (Wikimedia Commons)' },
  ],
  red_dead: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Monument_Valley_2.jpg/1280px-Monument_Valley_2.jpg', attribution: 'American West Monument Valley (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Grand_Canyon_view_from_Pima_Point_2010.jpg/1280px-Grand_Canyon_view_from_Pima_Point_2010.jpg', attribution: 'Western Frontier Canyon (Wikimedia Commons)' },
  ],
  rockstar_updates: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Rockstar_Games_Logo.svg/960px-Rockstar_Games_Logo.svg.png', attribution: 'Rockstar Games Logo (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9f/Edinburgh_skyline_from_Calton_Hill.jpg/1280px-Edinburgh_skyline_from_Calton_Hill.jpg', attribution: 'Edinburgh Studio Cityscape (Wikimedia Commons)' },
  ],
  rumors_leaks: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Cyber_security_lock.jpg/1280px-Cyber_security_lock.jpg', attribution: 'Digital Security Concept (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Server_room_lights.jpg/1280px-Server_room_lights.jpg', attribution: 'Data Center Servers (Wikimedia Commons)' },
  ],
  gaming_news: [
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Xbox_Series_X_and_S.jpg/1280px-Xbox_Series_X_and_S.jpg', attribution: 'Xbox Series Consoles (Wikimedia Commons)' },
    { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/PlayStation_5_Digital_Edition.jpg/1280px-PlayStation_5_Digital_Edition.jpg', attribution: 'PlayStation 5 Console (Wikimedia Commons)' },
  ],
};

async function verifyImageUrlReachable(candidateUrl: string): Promise<boolean> {
  if (isBlockedImageUrl(candidateUrl)) return false;
  const check = validateExternalUrl(candidateUrl);
  if (!check.valid || !check.normalized) return false;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(check.normalized, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'StarViceNews/1.0 (https://starvice.news)',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) return false;
    await res.body?.cancel().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

async function extractOgImageFromPage(
  pageUrl: string,
  excludeUrls: Set<string>
): Promise<{ imageUrl: string; domain: string } | null> {
  const check = validateExternalUrl(pageUrl);
  if (!check.valid || !check.normalized || !check.hostname) return null;

  try {
    const parsed = new URL(check.normalized);
    // Avoid YouTube thumbnails for GTA VI character trailers
    if (parsed.hostname.includes('youtube.com') || parsed.hostname === 'youtu.be') {
      const videoId =
        parsed.searchParams.get('v') ||
        (parsed.hostname === 'youtu.be' ? parsed.pathname.slice(1).split('/')[0] : '');
      if (videoId && /^[a-zA-Z0-9_-]{8,15}$/.test(videoId)) {
        const ytThumb = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
        if (!isBlockedImageUrl(ytThumb) && !excludeUrls.has(ytThumb) && (await verifyImageUrlReachable(ytThumb))) {
          return { imageUrl: ytThumb, domain: 'youtube.com' };
        }
      }
      return null;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(check.normalized, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.includes('text/html')) return null;

    const html = (await res.text()).slice(0, 120_000);
    const patterns = [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
    ];

    for (const re of patterns) {
      const match = html.match(re);
      if (match && match[1]) {
        const resolved = new URL(match[1].trim(), check.normalized).toString();
        if (isBlockedImageUrl(resolved) || excludeUrls.has(resolved)) {
          continue;
        }
        if (await verifyImageUrlReachable(resolved)) {
          return { imageUrl: resolved, domain: check.hostname };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function searchWikimediaCommonsImage(
  query: string,
  excludeUrls: Set<string>
): Promise<{ imageUrl: string; title: string } | null> {
  try {
    const cleanQuery = query
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (!cleanQuery) return null;

    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      cleanQuery
    )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&format=json`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StarViceNews/1.0 (https://starvice.news; editorial@starvice.news)',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              width?: number;
              height?: number;
              mime?: string;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (!mime.includes('jpeg') && !mime.includes('png') && !mime.includes('webp')) continue;
      const w = info.width ?? 0;
      const h = info.height ?? 0;
      if (w < 600 || h < 300) continue;
      // Prefer landscape images for editorial cards
      if (h > w * 1.1) continue;

      const candidate = info.thumburl || info.url;
      if (!candidate) continue;
      const titleLower = (page.title || '').toLowerCase();
      if (isBlockedImageUrl(candidate) || isBlockedImageUrl(titleLower)) continue;
      if (excludeUrls.has(candidate)) continue;
      // Skip portraits / people photos when searching scenes/objects
      if (/(portrait|woman|girl|bikini|model|actress|swimsuit|cosplay)/i.test(titleLower)) continue;

      if (await verifyImageUrlReachable(candidate)) {
        return {
          imageUrl: candidate,
          title: (page.title || cleanQuery).replace(/^File:/i, '').replace(/\.[^.]+$/, ''),
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function buildTopicSearchTerms(category: ArticleCategory, topicHint: string): string[] {
  const lower = topicHint.toLowerCase();
  const terms: string[] = [];

  if (/playstation|ps5|ps4|sony/.test(lower)) terms.push('PlayStation 5 console');
  if (/xbox|microsoft/.test(lower)) terms.push('Xbox Series X console');
  if (/nintendo|switch/.test(lower)) terms.push('Nintendo Switch console');
  if (/steam|pc\b|windows|gpu|nvidia/.test(lower)) terms.push('gaming PC setup keyboard');
  if (/iran|tehran|ban/.test(lower)) terms.push('Tehran skyline night');
  if (/christmas|holiday|snow|winter/.test(lower)) terms.push('Los Angeles winter night street');
  if (/cyber|hack|leak|breach/.test(lower)) terms.push('cybersecurity data center server');
  if (/police|chop shop|heist|kortz/.test(lower)) terms.push('Los Angeles police car night');
  if (/mansion|safehouse|hills/.test(lower)) terms.push('modern luxury villa Los Angeles');
  if (/desert|red dead|rdr|frontier|bounty|western/.test(lower)) terms.push('Monument Valley desert sunset');
  if (/max payne|remedy|finland/.test(lower)) terms.push('New York City rainy night street');
  if (/miami|vice city|leonida|gta vi|gta 6/.test(lower)) terms.push('Miami skyline sunset aerial');
  if (/take-two|studio|dan houser|rockstar|rage/.test(lower)) terms.push('video game development studio monitors');
  if (/gta online|los santos|drug wars|mercenaries|sabotage/.test(lower)) terms.push('Los Angeles highway skyline night');

  const categoryDefault: Record<ArticleCategory, string> = {
    gta_vi: 'Miami skyline night',
    gta_online: 'Los Angeles downtown night',
    red_dead: 'Arizona desert canyon sunset',
    rockstar_updates: 'New York City skyline architecture',
    rumors_leaks: 'computer code monitor dark',
    gaming_news: 'video game controller desk',
  };

  terms.push(categoryDefault[category] ?? 'video game controller');
  return [...new Set(terms)];
}

async function fetchWikipediaTopicImage(
  category: ArticleCategory,
  topicHint: string,
  excludeUrls: Set<string>
): Promise<{ imageUrl: string; title: string } | null> {
  const lower = topicHint.toLowerCase();
  const candidates: string[] = [];

  if (/playstation\s*5|ps5/.test(lower)) candidates.push('PlayStation_5', 'PlayStation_Store');
  if (/playstation\s*4|ps4/.test(lower)) candidates.push('PlayStation_4');
  if (/playstation|sony/.test(lower)) candidates.push('PlayStation_Store', 'PlayStation');
  if (/xbox\s*elite|controller|ذراع/.test(lower)) candidates.push('Xbox_Wireless_Controller', 'Game_controller');
  if (/xbox|microsoft/.test(lower)) candidates.push('Xbox_Series_X_and_Series_S', 'Xbox');
  if (/nintendo\s*switch\s*2|nintendo|switch/.test(lower)) candidates.push('Nintendo_Switch', 'Nintendo');
  if (/steam|valve/.test(lower)) candidates.push('Steam_(service)', 'Steam_Deck');
  if (/nvidia|gpu|rtx|pc\b|حاسب/.test(lower)) candidates.push('Gaming_computer', 'Graphics_processing_unit');
  if (/red dead|rdr|frontier|desert|بونتي|ريد ديد/.test(lower)) candidates.push('Monument_Valley', 'Rocky_Mountains', 'Ghost_town');
  if (/max payne|نيويورك/.test(lower)) candidates.push('New_York_City', 'Remedy_Entertainment');
  if (/iran|إيران|tehran/.test(lower)) candidates.push('Tehran');
  if (/christmas|holiday|snow|ثلج/.test(lower)) candidates.push('Christmas_lights', 'Winter');
  if (/hack|leak|cyber|سايبر|تسريب/.test(lower)) candidates.push('Data_center', 'Server_(computing)', 'Computer_security');
  if (/police|heist|شرطة|سرقة/.test(lower)) candidates.push('Los_Angeles_Police_Department', 'Getty_Center');
  if (/miami|vice city|ليونيدا|gta vi|gta 6|فايس/.test(lower)) candidates.push('Miami', 'Miami_Beach,_Florida', 'Downtown_Miami', 'Florida_Keys');
  if (/gta online|los santos|لوس سانتوس|أونلاين/.test(lower)) candidates.push('Los_Angeles', 'Century_City,_Los_Angeles', 'Hollywood_Hills', 'Mojave_Desert');
  if (/award|goty|جائزة/.test(lower)) candidates.push('The_Game_Awards', 'Trophy');
  if (/rockstar|take-two|روكستار|تيك تو/.test(lower)) candidates.push('Rockstar_Games', 'Edinburgh', 'Take-Two_Interactive');

  const categoryPages: Record<ArticleCategory, string[]> = {
    gta_vi: ['Miami', 'Downtown_Miami', 'Miami_Beach,_Florida', 'Florida_Keys'],
    gta_online: ['Los_Angeles', 'Century_City,_Los_Angeles', 'Santa_Monica,_California'],
    red_dead: ['Monument_Valley', 'Grand_Canyon', 'Yellowstone_National_Park'],
    rockstar_updates: ['Rockstar_Games', 'Edinburgh', 'Take-Two_Interactive'],
    rumors_leaks: ['Data_center', 'Computer_security', 'Server_(computing)'],
    gaming_news: ['Game_controller', 'Gaming_computer', 'PlayStation_5', 'Xbox_Series_X_and_Series_S', 'Nintendo_Switch'],
  };

  const uniquePages = [...new Set([...candidates, ...(categoryPages[category] ?? [])])];

  for (const page of uniquePages) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page)}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'StarViceNews/1.0 (https://starvice.news)' },
      });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        title?: string;
        originalimage?: { source?: string };
        thumbnail?: { source?: string };
      };
      let url = data.originalimage?.source || data.thumbnail?.source;
      if (!url) continue;
      if (url.includes('/thumb/') && /\/\d+px-/.test(url)) {
        url = url.replace(/\/\d+px-/, '/960px-');
      }
      if (isBlockedImageUrl(url) || excludeUrls.has(url)) continue;
      if (await verifyImageUrlReachable(url)) {
        return { imageUrl: url, title: `${data.title || page} (Wikipedia)` };
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function findOfficialRockstarNewswireImage(
  topicHint: string,
  citationUrls: string[],
  excludeUrls: Set<string>
): Promise<ResolvedWebImage | null> {
  // Fast path: if a direct official akamaized press URL was already provided
  for (const raw of citationUrls) {
    if (
      /media-rockstargames-com\.akamaized\.net\/tina-uploads\/posts\//i.test(raw) &&
      !excludeUrls.has(raw) &&
      !isBlockedImageUrl(raw)
    ) {
      if (await verifyImageUrlReachable(raw)) {
        return {
          image_url: raw,
          image_license: 'Official Rockstar Games Newswire Press Media',
          image_attribution: 'Rockstar Games',
        };
      }
    }
  }

  // Query live official Rockstar GraphQL API to match exact post URL or title keywords
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://graph.rockstargames.com/?origin=https://www.rockstargames.com', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.rockstargames.com',
        Referer: 'https://www.rockstargames.com/',
        'User-Agent': 'Mozilla/5.0 (compatible; STARVICE/1.0)',
      },
      body: JSON.stringify({
        query:
          'query NewswireList($page: Int, $limit: Int, $locale: String!) { posts(page: $page, limit: $limit, locale: $locale) { results { title url preview_images_parsed { newswire_block { d16x9 } } } } }',
        variables: { page: 1, limit: 35, locale: 'en_us' },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      data?: {
        posts?: {
          results?: Array<{
            title?: string;
            url?: string;
            preview_images_parsed?: { newswire_block?: { d16x9?: string } };
          }>;
        };
      };
    };
    const posts = data?.data?.posts?.results ?? [];
    const hintTokens = new Set(
      topicHint
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !['the', 'and', 'for', 'now', 'new', 'out', 'with', 'gta', 'online', 'grand', 'theft', 'auto', 'rockstar', 'games'].includes(t))
    );

    let bestUrl = '';
    let bestScore = 0;

    for (const p of posts) {
      const img = p.preview_images_parsed?.newswire_block?.d16x9?.trim();
      if (!img || excludeUrls.has(img) || isBlockedImageUrl(img)) continue;

      const postUrlFull = p.url ? `https://www.rockstargames.com${p.url}`.toLowerCase() : '';
      // Exact article URL match wins immediately
      if (
        p.url &&
        citationUrls.some((c) => c.toLowerCase().includes(p.url!.toLowerCase()))
      ) {
        bestUrl = img;
        bestScore = 999;
        break;
      }

      const titleLower = `${p.title || ''} ${postUrlFull}`.toLowerCase();
      let score = 0;
      for (const tok of hintTokens) {
        if (titleLower.includes(tok)) score += 1;
      }
      if (score > bestScore && score >= 2) {
        bestScore = score;
        bestUrl = img;
      }
    }

    if (bestUrl && (await verifyImageUrlReachable(bestUrl))) {
      return {
        image_url: bestUrl,
        image_license: 'Official Rockstar Games Newswire Press Media',
        image_attribution: 'Rockstar Games',
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function findRealWebImage(
  category: ArticleCategory,
  citationUrls: string[],
  topicHint = '',
  excludeUrls: Set<string> = new Set()
): Promise<ResolvedWebImage> {
  // 0. Priority: Official Rockstar Games Newswire exact 16:9 image matching this exact story
  const officialImg = await findOfficialRockstarNewswireImage(topicHint, citationUrls, excludeUrls);
  if (officialImg) {
    return officialImg;
  }

  // 1. Try real og:image from non-YouTube news citation URLs first (skipping blocked & already-used URLs)
  for (const url of citationUrls.slice(0, 5)) {
    const extracted = await extractOgImageFromPage(url, excludeUrls);
    if (extracted) {
      return {
        image_url: extracted.imageUrl,
        image_license: `Verified Web Editorial Image (${extracted.domain})`,
        image_attribution: `Web Source: ${extracted.domain}`,
      };
    }
  }

  // 2. Fast, exact-topic modest photo from Wikipedia REST API (never Lucia/Jason, never duplicate)
  const wikiTopic = await fetchWikipediaTopicImage(category, topicHint, excludeUrls);
  if (wikiTopic) {
    return {
      image_url: wikiTopic.imageUrl,
      image_license: 'Wikimedia Commons Editorial Photo',
      image_attribution: wikiTopic.title,
    };
  }

  // 3. Search Wikimedia Commons specifically for the article's real topic (modest, unique photos)
  const queries = buildTopicSearchTerms(category, topicHint);
  for (const q of queries) {
    const wiki = await searchWikimediaCommonsImage(q, excludeUrls);
    if (wiki) {
      return {
        image_url: wiki.imageUrl,
        image_license: 'Wikimedia Commons Editorial Photo',
        image_attribution: wiki.title,
      };
    }
  }

  // 3. Unused curated clean category fallback
  const candidates = CLEAN_CATEGORY_POOL[category] ?? CLEAN_CATEGORY_POOL.gaming_news;
  for (const cand of candidates) {
    if (excludeUrls.has(cand.url)) continue;
    if (await verifyImageUrlReachable(cand.url)) {
      return {
        image_url: cand.url,
        image_license: 'Wikimedia Commons Editorial Photo',
        image_attribution: cand.attribution,
      };
    }
  }

  // 4. Last resort across all pools for a unique image
  for (const pool of Object.values(CLEAN_CATEGORY_POOL)) {
    for (const cand of pool) {
      if (!excludeUrls.has(cand.url) && (await verifyImageUrlReachable(cand.url))) {
        return {
          image_url: cand.url,
          image_license: 'Wikimedia Commons Editorial Photo',
          image_attribution: cand.attribution,
        };
      }
    }
  }

  return {
    image_url: CLEAN_CATEGORY_POOL.gaming_news[0].url,
    image_license: 'Wikimedia Commons Editorial Photo',
    image_attribution: CLEAN_CATEGORY_POOL.gaming_news[0].attribution,
  };
}
