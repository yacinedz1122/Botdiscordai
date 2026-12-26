import ytSearch from 'yt-search';
import sharp from 'sharp';
import { runUnifiedAi } from './aiCascade.ts';

export interface WebImageResult {
  title: string;
  imageUrl: string;
  pageUrl?: string;
  source: 'Pinterest';
  verified: boolean;
}

export interface YouTubeVideoResult {
  title: string;
  url: string;
  duration?: string;
  author?: string;
  channelUrl?: string;
  thumbnail?: string;
}

export interface YouTubeChannelResult {
  name: string;
  url: string;
  subscribers?: string;
  thumbnail?: string;
}

function isPinterestImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (/localhost|127\.0\.0\.1|10\.|192\.168\./i.test(parsed.hostname)) return false;
    return /(?:^|\.)pinimg\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

interface RawPinCandidate {
  title: string;
  imageUrl: string;
  pageUrl?: string;
}

async function fetchBingPinterestCandidates(query: string): Promise<RawPinCandidate[]> {
  const results: RawPinCandidate[] = [];
  const seen = new Set<string>();
  const searchQueries = [`site:pinterest.com ${query}`, `site:pinimg.com ${query}`];

  for (const sq of searchQueries) {
    if (results.length >= 10) break;
    try {
      const url = `https://www.bing.com/images/search?q=${encodeURIComponent(sq)}&first=1&safeSearch=Moderate`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
        },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) continue;
      const html = await res.text();

      const blockRegex =
        /purl&quot;:&quot;(https?:\/\/[^&]*)&quot;[^}]*?murl&quot;:&quot;(https?:\/\/[^&]+)&quot;[^}]*?(?:t&quot;:&quot;([^&]*)&quot;)?/g;
      let match: RegExpExecArray | null;
      while ((match = blockRegex.exec(html)) !== null && results.length < 12) {
        const pageUrl = match[1]?.replace(/\\u002f/g, '/').trim();
        const imgUrl = match[2]?.replace(/\\u002f/g, '/').trim();
        if (!imgUrl || seen.has(imgUrl) || !isPinterestImageUrl(imgUrl)) continue;
        if (/\.(svg|gif)(\?|$)/i.test(imgUrl)) continue;
        seen.add(imgUrl);
        const rawTitle = match[3]
          ? match[3].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()
          : query;
        results.push({
          title: (rawTitle || query).slice(0, 120),
          imageUrl: imgUrl,
          pageUrl: pageUrl && /pinterest\./i.test(pageUrl) ? pageUrl : undefined,
        });
      }

      // Fallback regex if murl appeared before purl in Bing markup
      const altRegex = /murl&quot;:&quot;(https?:\/\/[^&]+)&quot;[^}]*?(?:t&quot;:&quot;([^&]*)&quot;)?/g;
      while ((match = altRegex.exec(html)) !== null && results.length < 12) {
        const imgUrl = match[1]?.replace(/\\u002f/g, '/').trim();
        if (!imgUrl || seen.has(imgUrl) || !isPinterestImageUrl(imgUrl)) continue;
        if (/\.(svg|gif)(\?|$)/i.test(imgUrl)) continue;
        seen.add(imgUrl);
        const rawTitle = match[2]
          ? match[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()
          : query;
        results.push({
          title: (rawTitle || query).slice(0, 120),
          imageUrl: imgUrl,
        });
      }
    } catch {
      // continue next query
    }
  }

  // Fallback: scrape Pinterest pin pages found on Bing Web if few direct pinimg URLs returned
  if (results.length < 4) {
    try {
      const webRes = await fetch(
        `https://www.bing.com/search?q=${encodeURIComponent(`site:pinterest.com/pin/ ${query}`)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (webRes.ok) {
        const webHtml = await webRes.text();
        const pinMatches = Array.from(
          new Set(webHtml.match(/https:\/\/(?:[a-z]+\.)?pinterest\.com\/pin\/[a-zA-Z0-9_-]+/g) || [])
        ).slice(0, 5);
        await Promise.all(
          pinMatches.map(async (pinUrl) => {
            try {
              const pRes = await fetch(pinUrl, {
                headers: {
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                },
                signal: AbortSignal.timeout(4500),
              });
              if (!pRes.ok) return;
              const pHtml = await pRes.text();
              const ogImg =
                pHtml.match(/property="og:image"[^>]*content="(https:\/\/[^"]+pinimg\.com[^"]+)"/i)?.[1] ||
                pHtml.match(/content="(https:\/\/[^"]+pinimg\.com[^"]+)"[^>]*property="og:image"/i)?.[1];
              const ogTitle =
                pHtml.match(/property="og:title"[^>]*content="([^"]+)"/i)?.[1] || query;
              if (ogImg && isPinterestImageUrl(ogImg) && !seen.has(ogImg)) {
                seen.add(ogImg);
                results.push({
                  title: ogTitle.slice(0, 120),
                  imageUrl: ogImg,
                  pageUrl: pinUrl,
                });
              }
            } catch {
              // ignore individual pin fetch failure
            }
          })
        );
      }
    } catch {
      // ignore
    }
  }

  return results;
}

async function verifyPinterestCandidatesWithVision(
  query: string,
  candidates: RawPinCandidate[],
  limit: number
): Promise<WebImageResult[]> {
  if (candidates.length === 0) return [];

  const downloaded = (
    await Promise.all(
      candidates.slice(0, 8).map(async (cand, originalIndex) => {
        try {
          const r = await fetch(cand.imageUrl, {
            headers: { Referer: 'https://www.pinterest.com/' },
            signal: AbortSignal.timeout(4500),
          });
          if (!r.ok) return null;
          const ct = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (!ct.startsWith('image/') || ct.includes('svg') || ct.includes('gif')) return null;
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length < 2500 || buf.length > 3.5 * 1024 * 1024) return null;
          return {
            originalIndex,
            cand,
            mimeType: ct,
            b64: buf.toString('base64'),
          };
        } catch {
          return null;
        }
      })
    )
  ).filter((item): item is NonNullable<typeof item> => item !== null);

  if (downloaded.length === 0) return [];

  try {
    const inputParts: Array<
      { type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string }
    > = [
      {
        type: 'text',
        text: `The user is searching Pinterest for images matching EXACTLY this query: "${query}".
Inspect the ${downloaded.length} numbered candidate images below (indexed 0 to ${downloaded.length - 1} in order).
Select ONLY the indices of images that clearly and accurately depict "${query}" in high quality (no unrelated scenes, wrong characters/cars/games, spam quotes, or broken crops).
Return STRICT JSON ONLY: {"matchedIndices":[0,2],"reason":"short reason"}`,
      },
    ];
    downloaded.forEach((d, idx) => {
      inputParts.push({ type: 'text', text: `Image #${idx} (title: ${d.cand.title})` });
      inputParts.push({ type: 'image', data: d.b64, mime_type: d.mimeType });
    });

    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      input: inputParts,
      thinking_level: 'minimal',
    });

    const rawOut = interaction.output_text?.trim() || '';
    const jsonMatch = rawOut.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { matchedIndices?: number[] };
      const validIndices = Array.isArray(parsed.matchedIndices)
        ? parsed.matchedIndices.filter((i) => Number.isInteger(i) && i >= 0 && i < downloaded.length)
        : [];
      if (validIndices.length > 0) {
        return validIndices.slice(0, limit).map((i) => ({
          title: downloaded[i].cand.title,
          imageUrl: downloaded[i].cand.imageUrl,
          pageUrl: downloaded[i].cand.pageUrl,
          source: 'Pinterest' as const,
          verified: true,
        }));
      }
      // Gemini explicitly confirmed NONE matched -> return empty so caller tries English query or rejects
      return [];
    }
  } catch {
    // If Gemini Vision verification temporarily errors/throttles, still return only live downloadable Pinterest candidates
  }

  return downloaded.slice(0, limit).map((d) => ({
    title: d.cand.title,
    imageUrl: d.cand.imageUrl,
    pageUrl: d.cand.pageUrl,
    source: 'Pinterest' as const,
    verified: false,
  }));
}

async function translateQueryForPinterest(query: string): Promise<string | null> {
  if (!/[\u0600-\u06FF]/.test(query)) return null;
  try {
    const res = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      system_instruction:
        'Convert the Arabic image search query into concise, natural English Pinterest search keywords (3 to 7 words only). Output only the English search keywords.',
      input: query,
      thinking_level: 'minimal',
    });
    const translated = res.output_text?.trim();
    return translated && translated.length >= 2 ? translated.slice(0, 80) : null;
  } catch {
    return null;
  }
}

export async function searchWebImages(query: string, limit = 3): Promise<WebImageResult[]> {
  const q = query.trim();
  if (!q) return [];

  const initialCandidates = await fetchBingPinterestCandidates(q);
  const verifiedInitial = await verifyPinterestCandidatesWithVision(q, initialCandidates, limit);
  if (verifiedInitial.length > 0) {
    return verifiedInitial;
  }

  // If Arabic query yielded 0 verified Pinterest matches, translate to English keywords and search Pinterest again
  const englishQuery = await translateQueryForPinterest(q);
  if (englishQuery) {
    const enCandidates = await fetchBingPinterestCandidates(englishQuery);
    const verifiedEn = await verifyPinterestCandidatesWithVision(q, enCandidates, limit);
    if (verifiedEn.length > 0) {
      return verifiedEn;
    }
  }

  return [];
}

function isSafePublicImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (/localhost|127\.0\.0\.1|10\.|192\.168\.|169\.254\./i.test(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function searchGeneralWebImages(
  query: string,
  options?: { animatedOnly?: boolean; limit?: number; transparentPreferred?: boolean }
): Promise<Array<{ title: string; imageUrl: string; pageUrl?: string }>> {
  const rawQ = query.trim();
  if (!rawQ) return [];

  let effectiveQ = rawQ;
  if (/[\u0600-\u06FF]/.test(rawQ)) {
    const translated = await translateQueryForPinterest(rawQ);
    if (translated) effectiveQ = translated;
  }

  const suffix = options?.animatedOnly
    ? ' gif transparent'
    : options?.transparentPreferred !== false
      ? ' png'
      : '';
  const finalQuery = `${effectiveQ}${suffix}`.trim();

  const candidates: Array<{ title: string; imageUrl: string; pageUrl?: string }> = [];
  const seen = new Set<string>();
  const limit = Math.max(1, Math.min(12, options?.limit || 6));

  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(finalQuery)}&first=1&safeSearch=Moderate`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const blockRegex =
      /purl&quot;:&quot;(https?:\/\/[^&]*)&quot;[^}]*?murl&quot;:&quot;(https?:\/\/[^&]+)&quot;[^}]*?(?:t&quot;:&quot;([^&]*)&quot;)?/g;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && candidates.length < limit * 2) {
      const pageUrl = match[1]?.replace(/\\u002f/g, '/').trim();
      const imgUrl = match[2]?.replace(/\\u002f/g, '/').trim();
      if (!imgUrl || seen.has(imgUrl) || !isSafePublicImageUrl(imgUrl)) continue;
      if (/\.svg(\?|$)/i.test(imgUrl)) continue;
      if (options?.animatedOnly && !/\.gif(\?|$)/i.test(imgUrl)) continue;
      seen.add(imgUrl);
      const rawTitle = match[3]
        ? match[3].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()
        : rawQ;
      candidates.push({
        title: (rawTitle || rawQ).slice(0, 120),
        imageUrl: imgUrl,
        pageUrl,
      });
    }
  } catch {
    return [];
  }

  return candidates.slice(0, limit);
}

export async function searchYouTubeVideos(query: string, limit = 4): Promise<YouTubeVideoResult[]> {
  try {
    const r = await ytSearch(query.trim());
    return (r.videos || []).slice(0, limit).map((v) => ({
      title: v.title,
      url: v.url,
      duration: (v as any).timestamp || undefined,
      author: v.author?.name,
      channelUrl: (v.author as any)?.url,
      thumbnail: (v as any).thumbnail,
    }));
  } catch {
    return [];
  }
}

export async function searchYouTubeChannels(query: string, limit = 4): Promise<YouTubeChannelResult[]> {
  try {
    const r = await ytSearch(query.trim());
    const channels = ((r as any).channels || []) as Array<{
      name?: string;
      url?: string;
      subCountLabel?: string;
      thumbnail?: string;
    }>;
    return channels.slice(0, limit).map((c) => ({
      name: c.name || query,
      url: c.url || '',
      subscribers: c.subCountLabel,
      thumbnail: c.thumbnail,
    })).filter((c) => Boolean(c.url));
  } catch {
    return [];
  }
}

function normArLight(s: string): string {
  return s
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

export async function isAddressingTiroDirectly(
  text: string,
  recentChannelContext?: string,
  customAlias?: string | null
): Promise<boolean> {
  const t = normArLight(text.trim());
  if (!t) return false;

  const cleanAlias = customAlias ? normArLight(customAlias.trim()) : '';
  const escAlias = cleanAlias
    ? cleanAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    : null;
  const activePattern = escAlias ? `(?:تيرو|تييرو|tiro|${escAlias}|ال${escAlias})` : `(?:تيرو|تييرو|tiro)`;

  // Fast positive heuristics: direct vocative or starting with "تيرو" / custom alias
  if (new RegExp(`^(?:يا\\s*)?${activePattern}(?:[\\s،,!.؟?:-]|$)`, 'iu').test(t)) return true;
  if (new RegExp(`(?:يا\\s*${activePattern}|(?:hey|hi|yo|ok|hello|هلا|اهلا|مرحبا|وينك|وين)\\s+${activePattern})`, 'iu').test(t)) return true;

  // Fast negative heuristics: obvious 3rd-person Arabic/English references about Tiro
  if (
    new RegExp(
      `(?:قلت\\s*ل[ـ]?\\s*${activePattern}|كلمت\\s*${activePattern}|شفت\\s*${activePattern}|${activePattern}\\s*(?:سوى|قال|راح|خرب|كويس|رهيب|حلو|ممتاز|غبي|بطيء|سريع|مو|مش|ما|يعرف|يقدر|هو)|عن\\s*${activePattern}|بخصوص\\s*${activePattern}|مع\\s*${activePattern}|من\\s*${activePattern}|like\\s+${activePattern}|about\\s+${activePattern})`,
      'iu'
    ).test(t)
  ) {
    return false;
  }

  // Context-aware LLM micro-check for ambiguous mentions (~350ms on gemini-3.5-flash-lite)
  try {
    const aliasDesc = customAlias ? `"${customAlias}" or "Tiro" (تيرو)` : `"Tiro" (تيرو)`;
    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-3.5-flash-lite',
      system_instruction: `You decide whether a Discord message is directly addressing/calling the bot known as ${aliasDesc}, OR merely talking ABOUT it to another human. Reply with EXACTLY one word: YES or NO.`,
      input: `${recentChannelContext ? `Recent chat:\n${recentChannelContext}\n\n` : ''}Message: ${t}`,
      thinking_level: 'minimal',
    });
    const out = interaction.output_text?.trim().toUpperCase() || '';
    return out.startsWith('YES');
  } catch {
    // On transient error, avoid interrupting humans unless vocative matched above
    return false;
  }
}

export async function runGoogleGroundedSearch(
  query: string,
  mode: 'general' | 'website' | 'spotify' | 'news' = 'general'
): Promise<{ ok: boolean; answer: string; links: Array<{ title: string; url: string }> }> {
  const formattedQuery =
    mode === 'spotify'
      ? `site:open.spotify.com ${query} (find real clickable open.spotify.com URLs)`
      : mode === 'website'
        ? `${query} official website links`
        : mode === 'news'
          ? `${query} latest news`
          : query;

  try {
    const interaction = await runUnifiedAi({
      startGeminiModel: 'gemini-helium',
      tryGoogleSearch: true,
      system_instruction:
        'Use Google Search to give a concise, accurate answer in Arabic (or English if query is English) with real clickable Markdown links [وصف واضح](https://...). Never fabricate URLs. If asked for Spotify, prioritize real https://open.spotify.com/... URLs.',
      input: formattedQuery,
      thinking_level: 'minimal',
    });

    const typed = (interaction.rawInteraction || { output_text: interaction.output_text }) as {
      output_text?: string;
      outputs?: Array<{
        type?: string;
        grounding_metadata?: {
          grounding_chunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    };

    const links: Array<{ title: string; url: string }> = [];
    const seen = new Set<string>();
    const answerText = typed.output_text?.trim() || '';

    // Extract inline markdown links from answer text
    const mdRegex = /\[([^\]]{1,80})\]\((https?:\/\/[^\s)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdRegex.exec(answerText)) !== null) {
      if (!seen.has(m[2])) {
        seen.add(m[2]);
        links.push({ title: m[1], url: m[2] });
      }
    }

    // Extract grounding chunks too
    for (const out of typed.outputs ?? []) {
      for (const ch of out.grounding_metadata?.grounding_chunks ?? []) {
        const uri = ch.web?.uri;
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          links.push({ title: ch.web?.title || uri, url: uri });
        }
      }
    }

    return {
      ok: Boolean(answerText || links.length > 0),
      answer: answerText || 'لم أجد نتائج مطابقة.',
      links: links.slice(0, 6),
    };
  } catch (err) {
    return {
      ok: false,
      answer: err instanceof Error ? err.message : 'تعذر البحث عبر الويب حالياً.',
      links: [],
    };
  }
}

export interface ImageIdentificationResult {
  ok: boolean;
  category?: string;
  identifiedName?: string;
  isPublicFigureOrKnown?: boolean;
  visualClues?: string;
  searchQueryUsed?: string;
  summaryAr: string;
  links: Array<{ title: string; url: string }>;
  error?: string;
}

export async function identifyImageViaWebSearch(params: {
  imageUrl?: string;
  base64?: string;
  mimeType?: string;
  question?: string;
}): Promise<ImageIdentificationResult> {
  let b64 = params.base64?.trim() || '';
  let mime = (params.mimeType || 'image/png').split(';')[0].trim().toLowerCase();

  if (!b64 && params.imageUrl) {
    try {
      const res = await fetch(params.imageUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        return {
          ok: false,
          summaryAr: `تعذر تحميل الصورة للبحث عنها (HTTP ${res.status}).`,
          links: [],
          error: `HTTP ${res.status}`,
        };
      }
      const rawBuf = Buffer.from(await res.arrayBuffer());
      if (rawBuf.length === 0 || rawBuf.length > 15 * 1024 * 1024) {
        return {
          ok: false,
          summaryAr: 'حجم الصورة غير مناسب للتحليل.',
          links: [],
          error: 'Invalid image size',
        };
      }
      const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (ct.startsWith('image/')) mime = ct;
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
        const pngBuf = await sharp(rawBuf, { animated: false }).png().toBuffer();
        b64 = pngBuf.toString('base64');
        mime = 'image/png';
      } else {
        b64 = rawBuf.toString('base64');
      }
    } catch (err) {
      return {
        ok: false,
        summaryAr: 'تعذر تحميل الصورة لفحصها.',
        links: [],
        error: err instanceof Error ? err.message : 'Download failed',
      };
    }
  }

  if (!b64) {
    return {
      ok: false,
      summaryAr: 'ما لقيت صورة مرفقة أو رابط صورة للبحث عنها في الويب.',
      links: [],
      error: 'Missing image',
    };
  }

  try {
    const visionRes = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      tryGoogleSearch: true,
      thinking_level: 'low',
      system_instruction: `You are an expert visual OSINT & reverse-image researcher.
Analyze the attached image carefully (face, hair, clothing, jersey/logo, watermark, text, scene, game/anime style, landmark, or product) and identify WHO or WHAT appears in it using your visual recognition and Google Search grounding.
- If the person is a public figure (streamer, YouTuber, footballer, actor, singer, esports player, politician, meme figure) or fictional character/game/landmark/product: identify their exact full name accurately!
- If the photo clearly shows an ordinary private person with no public fame, set "isPublicFigureOrKnown": false and NEVER invent or falsely claim they are a celebrity.
Return STRICT JSON ONLY:
{
  "category": "person" | "character" | "landmark" | "product" | "scene" | "meme" | "other",
  "identifiedName": "Exact Name / Title (or 'شخص غير مشهور / صورة خاصة' if private person)",
  "isPublicFigureOrKnown": true | false,
  "confidence": "high" | "medium" | "low",
  "visualClues": "Short description of distinctive visual clues seen in the image",
  "searchQuery": "Concise 3-7 word English Google Search query to verify facts & links (empty string if private person)",
  "initialAnswerAr": "Concise accurate explanation in Arabic"
}`,
      input: [
        { type: 'image', data: b64, mime_type: mime },
        {
          type: 'text',
          text: params.question?.trim() || 'من الشخص أو ما الشيء الموجود في هذه الصورة؟ ابحث وتأكد بدقة.',
        },
      ],
    });

    const rawText = (visionRes.output_text || '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    let parsed: {
      category?: string;
      identifiedName?: string;
      isPublicFigureOrKnown?: boolean;
      confidence?: string;
      visualClues?: string;
      searchQuery?: string;
      initialAnswerAr?: string;
    } = {};
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch {
        parsed = { initialAnswerAr: rawText };
      }
    } else {
      parsed = { initialAnswerAr: rawText };
    }

    const searchQ = (parsed.searchQuery || '').trim();
    let webLinks: Array<{ title: string; url: string }> = [];
    let webVerifiedAnswer = '';

    // Extract any grounding chunks directly attached to the Vision interaction first
    const typed = (visionRes.rawInteraction || {}) as {
      outputs?: Array<{
        grounding_metadata?: {
          grounding_chunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    };
    const seenUrls = new Set<string>();
    for (const out of typed.outputs ?? []) {
      for (const ch of out.grounding_metadata?.grounding_chunks ?? []) {
        const uri = ch.web?.uri;
        if (uri && !seenUrls.has(uri)) {
          seenUrls.add(uri);
          webLinks.push({ title: ch.web?.title || uri, url: uri });
        }
      }
    }

    // Run live Google Search verification query to confirm identity, bio/context, and authoritative links
    if (searchQ && parsed.isPublicFigureOrKnown !== false) {
      const grounded = await runGoogleGroundedSearch(searchQ, 'general').catch(() => null);
      if (grounded?.ok) {
        webVerifiedAnswer = grounded.answer;
        for (const l of grounded.links) {
          if (l.url && !seenUrls.has(l.url)) {
            seenUrls.add(l.url);
            webLinks.push(l);
          }
        }
      }
    }

    const summaryParts = [
      parsed.identifiedName ? `**التعرف:** ${parsed.identifiedName}` : '',
      parsed.initialAnswerAr || '',
      webVerifiedAnswer && webVerifiedAnswer !== parsed.initialAnswerAr ? `\n**تأكيد الويب:** ${webVerifiedAnswer}` : '',
    ].filter(Boolean);

    return {
      ok: true,
      category: parsed.category || 'other',
      identifiedName: parsed.identifiedName || undefined,
      isPublicFigureOrKnown: parsed.isPublicFigureOrKnown,
      visualClues: parsed.visualClues || undefined,
      searchQueryUsed: searchQ || undefined,
      summaryAr: summaryParts.join('\n').trim() || rawText || 'تم فحص الصورة.',
      links: webLinks.slice(0, 5),
    };
  } catch (err) {
    return {
      ok: false,
      summaryAr: err instanceof Error ? err.message : 'تعذر البحث عن الصورة عبر الويب حالياً.',
      links: [],
      error: err instanceof Error ? err.message : 'Identification error',
    };
  }
}

