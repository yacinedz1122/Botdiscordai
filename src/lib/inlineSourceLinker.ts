import type { FactCheckEvidence, Lang, SourceLink } from '../types';

export type InlineSegment =
  | { type: 'text'; text: string }
  | { type: 'link'; label: string; url: string };

export type ParsedContentBlock =
  | { type: 'heading'; text: string }
  | { type: 'list'; items: InlineSegment[][] }
  | { type: 'paragraph'; segments: InlineSegment[] };

const MD_LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

const KNOWN_SOURCE_CANDIDATES: Array<{ urlMatch: RegExp; phrases: string[] }> = [
  {
    urlMatch: /rockstargames\.com\/newswire/i,
    phrases: [
      'Rockstar Games Newswire',
      'موقع Rockstar Games الرسمي',
      'موقع روكستار الرسمي',
      'الموقع الرسمي لروكستار',
      'Rockstar Games',
      'روكستار جيمز',
      'روكستار',
      'الإعلان الرسمي',
      'official Rockstar',
    ],
  },
  {
    urlMatch: /rockstargames\.com/i,
    phrases: [
      'Rockstar Games Official',
      'Rockstar Games',
      'موقع روكستار الرسمي',
      'روكستار جيمز',
      'روكستار',
      'GTA VI',
      'Grand Theft Auto VI',
      'GTA Online',
      'Red Dead Redemption',
    ],
  },
  {
    urlMatch: /youtube\.com|youtu\.be/i,
    phrases: [
      'قناة Rockstar Games الرسمية على يوتيوب',
      'قناة @RockstarGames على يوتيوب',
      'قناة روكستار الرسمية',
      'قناة Rockstar Games الرسمية',
      'official Rockstar Games YouTube channel',
      'Rockstar Games YouTube',
      'YouTube',
      'يوتيوب',
      'العرض الرسمي',
      'فيديو',
    ],
  },
  {
    urlMatch: /take2games\.com/i,
    phrases: ['Take-Two Interactive', 'Take-Two', 'تيك-تو'],
  },
  {
    urlMatch: /playstation\.com/i,
    phrases: ['PlayStation Blog', 'PlayStation 5', 'PlayStation', 'بلايستيشن', 'PS5'],
  },
  {
    urlMatch: /xbox\.com/i,
    phrases: ['Xbox Wire', 'Xbox Series', 'Xbox Game Pass', 'Xbox', 'إكس بوكس'],
  },
  {
    urlMatch: /nintendo\.com/i,
    phrases: ['Nintendo Switch 2', 'Nintendo Switch', 'Nintendo', 'نينتندو'],
  },
  {
    urlMatch: /steampowered\.com|steamcommunity\.com/i,
    phrases: ['Steam', 'ستيم', 'الحاسب الشخصي', 'PC'],
  },
];

function extractDynamicCandidates(src: SourceLink): string[] {
  const candidates: string[] = [];
  for (const rule of KNOWN_SOURCE_CANDIDATES) {
    if (rule.urlMatch.test(src.url) || rule.urlMatch.test(src.title)) {
      candidates.push(...rule.phrases);
    }
  }

  // Extract domain brand name (e.g. ign, eurogamer, bloomberg)
  try {
    const hostname = new URL(src.url).hostname.replace(/^www\./i, '');
    const brand = hostname.split('.')[0];
    if (brand && brand.length >= 3 && !['youtube', 'rockstargames', 'youtu'].includes(brand.toLowerCase())) {
      candidates.push(brand);
    }
  } catch {
    // ignore invalid URL
  }

  // Extract meaningful multi-word or distinctive terms from source title
  const cleanedTitle = src.title
    .split(/—|\||–|-|:/)[0]
    ?.trim();
  if (cleanedTitle && cleanedTitle.length >= 4 && cleanedTitle.length <= 48) {
    candidates.unshift(cleanedTitle);
  }

  const stopWords = new Set([
    'news',
    'official',
    'article',
    'update',
    'game',
    'games',
    'rockstar',
    'coming',
    'available',
    'now',
    'with',
    'the',
    'and',
    'for',
    'from',
    'best',
    'version',
    'الأخبار',
    'الرسمي',
    'الرسمية',
    'تحديث',
    'لعبة',
    'جديد',
  ]);

  const titleTokens = src.title
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()));

  candidates.push(...titleTokens);

  // Deduplicate keeping order, preferring longer descriptive matches
  return Array.from(new Set(candidates)).sort((a, b) => b.length - a.length);
}

function cleanSourceDisplayLabel(src: SourceLink, lang: Lang): string {
  const title = src.title.trim();
  if (title) {
    const shortPart = title.split(/—|\|/)[0]?.trim() || title;
    if (shortPart.length >= 4 && shortPart.length <= 52) {
      return shortPart;
    }
    return `${shortPart.slice(0, 48).trim()}…`;
  }
  try {
    const host = new URL(src.url).hostname.replace(/^www\./i, '');
    return lang === 'en' ? `${host} official page` : `صفحة ${host} الرسمية`;
  } catch {
    return lang === 'en' ? 'Official Source' : 'المصدر الرسمي';
  }
}

function parseMarkdownLinksToSegments(raw: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let lastIdx = 0;
  MD_LINK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MD_LINK_RE.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', text: raw.slice(lastIdx, match.index) });
    }
    segments.push({ type: 'link', label: match[1].trim(), url: match[2].trim() });
    lastIdx = MD_LINK_RE.lastIndex;
  }

  if (lastIdx < raw.length) {
    segments.push({ type: 'text', text: raw.slice(lastIdx) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text: raw }];
}

function isBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[\p{L}\p{N}_]/u.test(ch);
}

function tryInjectLinkIntoSegments(
  segments: InlineSegment[],
  candidates: string[],
  url: string
): boolean {
  for (const phrase of candidates) {
    const lowerPhrase = phrase.toLowerCase();
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.type !== 'text') continue;

      const idx = seg.text.toLowerCase().indexOf(lowerPhrase);
      if (idx === -1) continue;

      const beforeChar = seg.text[idx - 1];
      const afterChar = seg.text[idx + phrase.length];
      if (!isBoundaryChar(beforeChar) || !isBoundaryChar(afterChar)) {
        continue;
      }

      const exactMatchedText = seg.text.slice(idx, idx + phrase.length);
      const replacement: InlineSegment[] = [];
      if (idx > 0) {
        replacement.push({ type: 'text', text: seg.text.slice(0, idx) });
      }
      replacement.push({ type: 'link', label: exactMatchedText, url });
      if (idx + phrase.length < seg.text.length) {
        replacement.push({ type: 'text', text: seg.text.slice(idx + phrase.length) });
      }

      segments.splice(i, 1, ...replacement);
      return true;
    }
  }
  return false;
}

export function buildArticleBlocksWithInlineSources(
  content: string,
  sourceLinks: SourceLink[],
  evidence: FactCheckEvidence[],
  lang: Lang
): ParsedContentBlock[] {
  const blocks: ParsedContentBlock[] = [];
  let pendingList: InlineSegment[][] = [];

  const flushList = () => {
    if (pendingList.length > 0) {
      blocks.push({ type: 'list', items: pendingList });
      pendingList = [];
    }
  };

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      flushList();
      blocks.push({ type: 'heading', text: line.replace(/^#{1,3}\s+/, '').trim() });
    } else if (/^[-•*]\s+/.test(line)) {
      const cleaned = line.replace(/^[-•*]\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1').trim();
      pendingList.push(parseMarkdownLinksToSegments(cleaned));
    } else {
      flushList();
      const cleaned = line.replace(/\*\*(.*?)\*\*/g, '$1');
      blocks.push({ type: 'paragraph', segments: parseMarkdownLinksToSegments(cleaned) });
    }
  }
  flushList();

  // Merge unique valid sources (primary source_links first, plus any extra fact_check_evidence URLs)
  const mergedSources: SourceLink[] = [];
  const seenUrls = new Set<string>();

  for (const s of sourceLinks) {
    if (s.url && /^https?:\/\//i.test(s.url) && !seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      mergedSources.push(s);
    }
  }
  for (const ev of evidence) {
    if (ev.sourceUrl && /^https?:\/\//i.test(ev.sourceUrl) && !seenUrls.has(ev.sourceUrl)) {
      seenUrls.add(ev.sourceUrl);
      mergedSources.push({ title: ev.sourceName, url: ev.sourceUrl, isPrimary: false });
    }
  }

  // Track URLs already embedded in the article text
  const linkedUrls = new Set<string>();
  for (const block of blocks) {
    if (block.type === 'paragraph') {
      for (const seg of block.segments) {
        if (seg.type === 'link') linkedUrls.add(seg.url);
      }
    } else if (block.type === 'list') {
      for (const item of block.items) {
        for (const seg of item) {
          if (seg.type === 'link') linkedUrls.add(seg.url);
        }
      }
    }
  }

  // Collect all mutable InlineSegment arrays (paragraphs first, then bullet items)
  const segmentContainers: InlineSegment[][] = [];
  for (const block of blocks) {
    if (block.type === 'paragraph') segmentContainers.push(block.segments);
  }
  for (const block of blocks) {
    if (block.type === 'list') {
      for (const item of block.items) segmentContainers.push(item);
    }
  }

  const unplacedSources: SourceLink[] = [];
  for (const src of mergedSources) {
    if (linkedUrls.has(src.url)) continue;

    const candidates = extractDynamicCandidates(src);
    let injected = false;
    for (const container of segmentContainers) {
      if (tryInjectLinkIntoSegments(container, candidates, src.url)) {
        injected = true;
        linkedUrls.add(src.url);
        break;
      }
    }
    if (!injected) {
      unplacedSources.push(src);
    }
  }

  // For any remaining unplaced source whose brand wasn't literally spelled in the text,
  // weave a natural contextual citation right inside the closing paragraph (no separate Sources box).
  if (unplacedSources.length > 0 && blocks.length > 0) {
    const paragraphs = blocks.filter(
      (b): b is Extract<ParsedContentBlock, { type: 'paragraph' }> => b.type === 'paragraph'
    );
    const targetParagraph = paragraphs[paragraphs.length - 1];
    const citationSegments: InlineSegment[] = [
      {
        type: 'text',
        text: lang === 'en' ? ' Read full details via ' : ' ويمكنك مراجعة التفاصيل عبر ',
      },
    ];
    unplacedSources.forEach((src, idx) => {
      if (idx > 0) {
        citationSegments.push({
          type: 'text',
          text: lang === 'en' ? ' and ' : ' وكذلك ',
        });
      }
      citationSegments.push({
        type: 'link',
        label: cleanSourceDisplayLabel(src, lang),
        url: src.url,
      });
    });
    citationSegments.push({ type: 'text', text: '.' });

    if (targetParagraph) {
      targetParagraph.segments.push(...citationSegments);
    } else {
      blocks.push({ type: 'paragraph', segments: citationSegments });
    }
  }

  return blocks;
}
