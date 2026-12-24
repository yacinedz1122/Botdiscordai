export interface OfficialRockstarFeedItem {
  title: string;
  sourceName: string;
  sourceUrl: string;
  articleUrl: string;
  imageUrl?: string;
  pubDate: string;
  origin: 'rockstar_newswire' | 'rockstar_youtube';
  videoId?: string;
}

const ROCKSTAR_YOUTUBE_CHANNEL_ID = 'UC6VcWC1rAoWdBCM0JxrRQ3A';

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

export async function fetchRockstarGraphPosts(
  page = 1,
  limit = 25
): Promise<OfficialRockstarFeedItem[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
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
          'query NewswireList($page: Int, $limit: Int, $locale: String!) { posts(page: $page, limit: $limit, locale: $locale) { results { id title created url preview_images_parsed { newswire_block { d16x9 } } } } }',
        variables: { page, limit, locale: 'en_us' },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      data?: {
        posts?: {
          results?: Array<{
            id?: number;
            title?: string;
            created?: string;
            url?: string;
            preview_images_parsed?: { newswire_block?: { d16x9?: string } };
          }>;
        };
      };
    };

    const rows = data?.data?.posts?.results ?? [];
    const results: OfficialRockstarFeedItem[] = [];
    for (const p of rows) {
      if (!p.title || !p.url) continue;
      let isoDate = new Date().toISOString();
      if (p.created) {
        const cleanedDate = p.created.replace(/\u202f/g, ' ');
        const parsed = new Date(cleanedDate);
        if (!Number.isNaN(parsed.getTime())) isoDate = parsed.toISOString();
      }
      const articleUrl = p.url.startsWith('http')
        ? p.url
        : `https://www.rockstargames.com${p.url}`;
      const imageUrl = p.preview_images_parsed?.newswire_block?.d16x9?.trim() || undefined;
      results.push({
        title: p.title.trim(),
        sourceName: 'Rockstar Games Newswire',
        sourceUrl: 'https://www.rockstargames.com/newswire',
        articleUrl,
        imageUrl,
        pubDate: isoDate,
        origin: 'rockstar_newswire',
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchOfficialNewswireItems(maxItems = 20): Promise<OfficialRockstarFeedItem[]> {
  // Primary: Direct official Rockstar Games GraphQL API with exact 16:9 Newswire images & URLs
  const graphPosts = await fetchRockstarGraphPosts(1, maxItems);
  if (graphPosts.length > 0) {
    return graphPosts.slice(0, maxItems);
  }

  // Fallback: Google News RSS scoped strictly to rockstargames.com/newswire
  const queries = [
    'site:rockstargames.com/newswire+when:30d',
    'site:rockstargames.com/newswire+when:1y',
  ];
  const seen = new Set<string>();
  const results: OfficialRockstarFeedItem[] = [];

  for (const q of queries) {
    if (results.length >= maxItems) break;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; STARVICE/1.0)' },
        }
      );
      clearTimeout(timeout);
      if (!res.ok) continue;

      const xml = await res.text();
      const items = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];

      for (const block of items) {
        if (results.length >= maxItems) break;
        const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
        const rawDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '';
        const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '';

        const cleanTitle = decodeXmlEntities(rawTitle)
          .replace(/\s*-\s*Rockstar Games\s*$/i, '')
          .trim();
        if (!cleanTitle || cleanTitle.length < 10) continue;
        if (/^(newswire|rockstar games)$/i.test(cleanTitle)) continue;

        const key = cleanTitle.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        let isoDate = new Date().toISOString();
        if (rawDate) {
          const parsed = new Date(rawDate);
          if (!Number.isNaN(parsed.getTime())) isoDate = parsed.toISOString();
        }

        const articleUrl = decodeXmlEntities(rawLink) || 'https://www.rockstargames.com/newswire';
        results.push({
          title: cleanTitle,
          sourceName: 'Rockstar Games Newswire',
          sourceUrl: 'https://www.rockstargames.com/newswire',
          articleUrl,
          pubDate: isoDate,
          origin: 'rockstar_newswire',
        });
      }
    } catch {
      // Ignore transient network failure and proceed to next query
    }
  }

  return results;
}

export async function fetchOfficialRockstarYouTubeItems(
  maxItems = 12
): Promise<OfficialRockstarFeedItem[]> {
  // Attempt Atom RSS first
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${ROCKSTAR_YOUTUBE_CHANNEL_ID}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; STARVICE/1.0)' },
      }
    );
    clearTimeout(timeout);
    if (res.ok) {
      const xml = await res.text();
      const entries = xml.match(/<entry>([\s\S]*?)<\/entry>/g) ?? [];
      const items: OfficialRockstarFeedItem[] = [];
      for (const block of entries.slice(0, maxItems)) {
        const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
        const vid = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() ?? '';
        const pub = block.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() ?? '';
        if (title && vid) {
          items.push({
            title,
            sourceName: 'Rockstar Games Official YouTube',
            sourceUrl: 'https://www.youtube.com/@RockstarGames',
            articleUrl: `https://www.youtube.com/watch?v=${vid}`,
            pubDate: pub || new Date().toISOString(),
            origin: 'rockstar_youtube',
            videoId: vid,
          });
        }
      }
      if (items.length > 0) return items;
    }
  } catch {
    // Fallback to @RockstarGames/videos page + oembed verification
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://www.youtube.com/@RockstarGames/videos', {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const html = await res.text();
    const ids = [
      ...new Set([...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1])),
    ].slice(0, maxItems);

    const verified = await Promise.all(
      ids.map(async (id): Promise<OfficialRockstarFeedItem | null> => {
        try {
          const r = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`
          );
          if (!r.ok) return null;
          const d = (await r.json()) as { title?: string; author_name?: string };
          if (!d.title) return null;
          // Ensure it genuinely belongs to Rockstar Games official channel
          if (d.author_name && !/rockstar\s*games/i.test(d.author_name)) return null;
          return {
            title: d.title.trim(),
            sourceName: 'Rockstar Games Official YouTube',
            sourceUrl: 'https://www.youtube.com/@RockstarGames',
            articleUrl: `https://www.youtube.com/watch?v=${id}`,
            pubDate: new Date().toISOString(),
            origin: 'rockstar_youtube',
            videoId: id,
          };
        } catch {
          return null;
        }
      })
    );

    return verified.filter((x): x is OfficialRockstarFeedItem => x !== null);
  } catch {
    return [];
  }
}

export async function fetchOfficialRockstarFeedItems(): Promise<{
  newswire: OfficialRockstarFeedItem[];
  youtube: OfficialRockstarFeedItem[];
}> {
  const [newswire, youtube] = await Promise.all([
    fetchOfficialNewswireItems(20),
    fetchOfficialRockstarYouTubeItems(12),
  ]);
  return { newswire, youtube };
}
