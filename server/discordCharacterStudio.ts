import sharp, { type OverlayOptions } from 'sharp';
import { runUnifiedAi } from './aiCascade.ts';

export interface CharacterEntry {
  id: string;
  name: string;
  franchise: string;
  re: RegExp;
  visualAnchor: string;
  wikiHost?: string;
  wikiQuery: string;
  bingQuery: string;
}

export const CHARACTER_DATABASE: CharacterEntry[] = [
  {
    id: 'big_smoke',
    name: 'Big Smoke',
    franchise: 'GTA San Andreas',
    re: /بيق\s*سموك|بيج\s*سموك|بيك\s*سموك|بج\s*سموك|بق\s*سموك|بك\s*سموك|\bbig\s*smoke\b|melvin\s*harris/i,
    visualAnchor:
      'Big Smoke (Melvin Harris) from GTA San Andreas: heavy-set chubby overweight Black man with round face, wearing a short-sleeve green button-up collared shirt, black bowler hat, small dark rectangular sunglasses, thick goatee/mustache',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'BigSmoke-Artwork Big Smoke',
    bingQuery: 'Big Smoke GTA San Andreas official artwork portrait HD -meme -subtitle',
  },
  {
    id: 'cj',
    name: 'CJ',
    franchise: 'GTA San Andreas',
    re: /سي\s*جي|سي\s*جاي|سيجي|سجي|كارل\s*جونسون|\bcj\b|carl\s*johnson/i,
    visualAnchor:
      'CJ (Carl Johnson) from GTA San Andreas: athletic lean Black man wearing a classic white cotton tank top, faded blue jeans, short buzzcut hair, fierce focused expression',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'CJ-GTASA Carl Johnson',
    bingQuery: 'CJ Carl Johnson GTA San Andreas official artwork portrait HD -meme -subtitle',
  },
  {
    id: 'ryder',
    name: 'Ryder',
    franchise: 'GTA San Andreas',
    re: /رايدر|\bryder\b|lance\s*wilson/i,
    visualAnchor:
      'Ryder from GTA San Andreas: lean Black man wearing a dark green plaid shirt, black baseball cap, dark sunglasses, beard',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Ryder GTA San Andreas',
    bingQuery: 'Ryder GTA San Andreas character artwork HD',
  },
  {
    id: 'sweet',
    name: 'Sweet',
    franchise: 'GTA San Andreas',
    re: /سويت\s*جونسون|\bsweet\s*johnson\b|\bsweet\b.*gta/i,
    visualAnchor:
      'Sweet Johnson from GTA San Andreas: Black man wearing a bright green Grove Street baseball cap and green t-shirt',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Sweet Johnson GTA San Andreas',
    bingQuery: 'Sweet Johnson GTA San Andreas artwork HD',
  },
  {
    id: 'trevor',
    name: 'Trevor Philips',
    franchise: 'GTA V',
    re: /تريفور|\btrevor\b/i,
    visualAnchor: 'Trevor Philips from GTA V: scruffy chaotic middle-aged man with receding hair, dirty white t-shirt, neck tattoo',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Trevor Philips GTA V',
    bingQuery: 'Trevor Philips GTA 5 artwork HD',
  },
  {
    id: 'franklin',
    name: 'Franklin Clinton',
    franchise: 'GTA V',
    re: /فرانكلين|\bfranklin\b/i,
    visualAnchor: 'Franklin Clinton from GTA V: athletic Black man with short fade hair, neat beard, casual green hoodie or white shirt',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Franklin Clinton GTA V',
    bingQuery: 'Franklin Clinton GTA 5 artwork HD',
  },
  {
    id: 'michael',
    name: 'Michael De Santa',
    franchise: 'GTA V',
    re: /مايكل\s*دي\s*سانتا|\bmichael\b.*gta|مايكل.*قراند/i,
    visualAnchor: 'Michael De Santa from GTA V: middle-aged man in dark tailored suit and open-collar white shirt, sunglasses',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Michael De Santa GTA V',
    bingQuery: 'Michael De Santa GTA 5 artwork HD',
  },
  {
    id: 'tommy',
    name: 'Tommy Vercetti',
    franchise: 'GTA Vice City',
    re: /تومي\s*فيرسيتي|\btommy\s*vercetti\b/i,
    visualAnchor: 'Tommy Vercetti from GTA Vice City: Italian-American man in iconic teal Hawaiian palm-tree shirt and blue jeans',
    wikiHost: 'gta.fandom.com',
    wikiQuery: 'Tommy Vercetti',
    bingQuery: 'Tommy Vercetti Vice City artwork HD',
  },
  {
    id: 'goku',
    name: 'Goku',
    franchise: 'Dragon Ball',
    re: /غوكو|جوكو|\bgoku\b/i,
    visualAnchor: 'Son Goku from Dragon Ball: spiky black hair, muscular martial artist in bright orange and blue gi with golden/blue aura',
    wikiHost: 'dragonball.fandom.com',
    wikiQuery: 'Goku',
    bingQuery: 'Goku Dragon Ball epic artwork HD wallpaper',
  },
  {
    id: 'vegeta',
    name: 'Vegeta',
    franchise: 'Dragon Ball',
    re: /فيجيتا|فيغيتا|\bvegeta\b/i,
    visualAnchor: 'Vegeta from Dragon Ball: flame-shaped black hair, royal blue bodysuit with white Saiyan battle armor, intense fierce glare',
    wikiHost: 'dragonball.fandom.com',
    wikiQuery: 'Vegeta',
    bingQuery: 'Vegeta Dragon Ball epic artwork HD wallpaper',
  },
  {
    id: 'naruto',
    name: 'Naruto',
    franchise: 'Naruto',
    re: /ناروتو|\bnaruto\b/i,
    visualAnchor: 'Naruto Uzumaki: spiky blonde hair, bright orange and black ninja jumpsuit, Konoha metal headband, glowing blue chakra',
    wikiHost: 'naruto.fandom.com',
    wikiQuery: 'Naruto Uzumaki',
    bingQuery: 'Naruto Uzumaki epic artwork HD wallpaper',
  },
  {
    id: 'sasuke',
    name: 'Sasuke',
    franchise: 'Naruto',
    re: /ساسكي|\bsasuke\b/i,
    visualAnchor: 'Sasuke Uchiha: sharp dark navy hair, dark ninja outfit, purple rope belt, glowing red Sharingan eyes, electric blue Chidori lightning',
    wikiHost: 'naruto.fandom.com',
    wikiQuery: 'Sasuke Uchiha',
    bingQuery: 'Sasuke Uchiha epic artwork HD wallpaper',
  },
  {
    id: 'itachi',
    name: 'Itachi',
    franchise: 'Naruto',
    re: /إيتاتشي|ايتاتشي|\bitachi\b/i,
    visualAnchor: 'Itachi Uchiha: long dark hair, black Akatsuki cloak with red clouds, glowing crimson Sharingan eyes, crows',
    wikiHost: 'naruto.fandom.com',
    wikiQuery: 'Itachi Uchiha',
    bingQuery: 'Itachi Uchiha Akatsuki HD wallpaper',
  },
  {
    id: 'luffy',
    name: 'Luffy',
    franchise: 'One Piece',
    re: /لوفي|\bluffy\b/i,
    visualAnchor: 'Monkey D. Luffy from One Piece: iconic straw hat with red ribbon, red open vest, scar beneath left eye, fierce grin',
    wikiHost: 'onepiece.fandom.com',
    wikiQuery: 'Monkey D. Luffy',
    bingQuery: 'Monkey D Luffy One Piece epic HD wallpaper',
  },
  {
    id: 'zoro',
    name: 'Zoro',
    franchise: 'One Piece',
    re: /زورو|\bzoro\b/i,
    visualAnchor: 'Roronoa Zoro from One Piece: short green hair, dark green samurai robe, scar over left eye, wielding three katanas',
    wikiHost: 'onepiece.fandom.com',
    wikiQuery: 'Roronoa Zoro',
    bingQuery: 'Roronoa Zoro One Piece epic HD wallpaper',
  },
  {
    id: 'gojo',
    name: 'Gojo Satoru',
    franchise: 'Jujutsu Kaisen',
    re: /غوجو|جوجو|ساتورو|\bgojo\b/i,
    visualAnchor: 'Satoru Gojo from Jujutsu Kaisen: spiky white hair, glowing vivid cyan Six Eyes, sleek black high-collar sorcerer uniform',
    wikiHost: 'jujutsu-kaisen.fandom.com',
    wikiQuery: 'Satoru Gojo',
    bingQuery: 'Gojo Satoru Jujutsu Kaisen HD wallpaper',
  },
  {
    id: 'sukuna',
    name: 'Sukuna',
    franchise: 'Jujutsu Kaisen',
    re: /سوكونا|\bsukuna\b/i,
    visualAnchor: 'Ryomen Sukuna from Jujutsu Kaisen: spiky pink-red hair, bold black facial tattoos, sinister crimson eyes, dark cursed energy',
    wikiHost: 'jujutsu-kaisen.fandom.com',
    wikiQuery: 'Ryomen Sukuna',
    bingQuery: 'Sukuna Jujutsu Kaisen HD wallpaper',
  },
  {
    id: 'spiderman',
    name: 'Spider-Man',
    franchise: 'Marvel',
    re: /سبايدر\s*مان|سبايدرمان|\bspider[- ]?man\b/i,
    visualAnchor: 'Spider-Man: iconic red and blue webbed superhero suit, bold black spider emblem, crisp white eye lenses',
    wikiHost: 'marvel.fandom.com',
    wikiQuery: 'Spider-Man Peter Parker',
    bingQuery: 'Spider-Man cinematic artwork HD wallpaper',
  },
  {
    id: 'venom',
    name: 'Venom',
    franchise: 'Marvel',
    re: /فينوم|\bvenom\b/i,
    visualAnchor: 'Venom: towering glossy black symbiote monster, jagged white eyes, white spider emblem on chest, menacing fangs',
    wikiHost: 'marvel.fandom.com',
    wikiQuery: 'Venom symbiote',
    bingQuery: 'Venom Marvel cinematic artwork HD wallpaper',
  },
  {
    id: 'ironman',
    name: 'Iron Man',
    franchise: 'Marvel',
    re: /ايرون\s*مان|آيرون\s*مان|الرجل\s*الحديدي|\biron\s*man\b/i,
    visualAnchor: 'Iron Man: sleek metallic red and gold armored suit, glowing cyan arc reactor on chest and eyes',
    wikiHost: 'marvel.fandom.com',
    wikiQuery: 'Iron Man armor',
    bingQuery: 'Iron Man cinematic armor HD wallpaper',
  },
  {
    id: 'deadpool',
    name: 'Deadpool',
    franchise: 'Marvel',
    re: /ديدبول|\bdeadpool\b/i,
    visualAnchor: 'Deadpool: red and black tactical mercenary suit, expressive white mask eyes, twin katanas strapped to back',
    wikiHost: 'marvel.fandom.com',
    wikiQuery: 'Deadpool',
    bingQuery: 'Deadpool cinematic HD wallpaper',
  },
  {
    id: 'batman',
    name: 'Batman',
    franchise: 'DC',
    re: /باتمان|الرجل\s*الوطواط|\bbatman\b/i,
    visualAnchor: 'Batman: armored dark charcoal Batsuit, sharp pointed cowl, flowing black cape, moody rain-lit Gotham grit',
    wikiHost: 'dc.fandom.com',
    wikiQuery: 'Batman',
    bingQuery: 'Batman cinematic dark HD wallpaper',
  },
  {
    id: 'superman',
    name: 'Superman',
    franchise: 'DC',
    re: /سوبرمان|\bsuperman\b/i,
    visualAnchor: 'Superman: heroic royal blue suit with iconic red-and-yellow S-shield crest, flowing crimson cape',
    wikiHost: 'dc.fandom.com',
    wikiQuery: 'Superman',
    bingQuery: 'Superman cinematic HD wallpaper',
  },
  {
    id: 'joker',
    name: 'Joker',
    franchise: 'DC',
    re: /الجوكر|جوكر|\bjoker\b/i,
    visualAnchor: 'The Joker: vibrant green hair, chalk-white face with smeared crimson smile, sharp purple tailored suit',
    wikiHost: 'dc.fandom.com',
    wikiQuery: 'Joker',
    bingQuery: 'Joker DC cinematic HD wallpaper',
  },
  {
    id: 'kratos',
    name: 'Kratos',
    franchise: 'God of War',
    re: /كريتوس|\bkratos\b/i,
    visualAnchor: 'Kratos from God of War: ash-white skin with bold crimson tattoo across eye and torso, thick dark beard, armored warrior wielding Leviathan axe',
    wikiHost: 'godofwar.fandom.com',
    wikiQuery: 'Kratos',
    bingQuery: 'Kratos God of War Ragnarok HD wallpaper',
  },
  {
    id: 'john_wick',
    name: 'John Wick',
    franchise: 'John Wick',
    re: /جون\s*ويك|\bjohn\s*wick\b/i,
    visualAnchor: 'John Wick: Keanu Reeves look in sharp rain-soaked black tailored suit, dark shoulder-length hair, intense battle-worn expression',
    wikiQuery: 'John Wick',
    bingQuery: 'John Wick movie action HD wallpaper',
  },
  {
    id: 'ghost_cod',
    name: 'Ghost',
    franchise: 'Call of Duty',
    re: /غوست|جوست|شبح\s*كود|\bghost\b.*(?:cod|call\s*of\s*duty|كود)/i,
    visualAnchor: 'Simon Ghost Riley from Call of Duty: tactical dark military gear, iconic white skull balaclava mask, headset',
    wikiHost: 'callofduty.fandom.com',
    wikiQuery: 'Simon Ghost Riley',
    bingQuery: 'Ghost Call of Duty Modern Warfare HD wallpaper',
  },
  {
    id: 'ronaldo',
    name: 'Cristiano Ronaldo',
    franchise: 'Football',
    re: /رونالدو|كريستيانو|\bronaldo\b|\bcr7\b/i,
    visualAnchor: 'Cristiano Ronaldo: athletic Portuguese footballer with sharp fade hairstyle, intense determined expression, iconic jersey',
    wikiQuery: 'Cristiano Ronaldo',
    bingQuery: 'Cristiano Ronaldo dramatic HD wallpaper',
  },
  {
    id: 'messi',
    name: 'Lionel Messi',
    franchise: 'Football',
    re: /ميسي|ليونيل\s*ميسي|\bmessi\b/i,
    visualAnchor: 'Lionel Messi: bearded Argentine footballer with short dark hair, focused agile stance, iconic sky-blue-and-white stripes',
    wikiQuery: 'Lionel Messi',
    bingQuery: 'Lionel Messi dramatic HD wallpaper',
  },
  {
    id: 'neymar',
    name: 'Neymar',
    franchise: 'Football',
    re: /نيمار|\bneymar\b/i,
    visualAnchor: 'Neymar Jr: Brazilian footballer with styled hair, tattoos, dynamic dribbling expression',
    wikiQuery: 'Neymar',
    bingQuery: 'Neymar Jr dramatic HD wallpaper',
  },
  {
    id: 'mbappe',
    name: 'Kylian Mbappé',
    franchise: 'Football',
    re: /مبابي|\bmbapp[eé]\b/i,
    visualAnchor: 'Kylian Mbappé: athletic French footballer, short buzzcut hair, explosive sprinting pose',
    wikiQuery: 'Kylian Mbappe',
    bingQuery: 'Kylian Mbappe dramatic HD wallpaper',
  },
  {
    id: 'sonic',
    name: 'Sonic',
    franchise: 'Sonic the Hedgehog',
    re: /سونيك|\bsonic\b/i,
    visualAnchor: 'Sonic the Hedgehog: sleek electric blue anthropomorphic hedgehog, glowing green eyes, red speed shoes',
    wikiHost: 'sonic.fandom.com',
    wikiQuery: 'Sonic the Hedgehog',
    bingQuery: 'Sonic the Hedgehog cinematic HD wallpaper',
  },
  {
    id: 'shrek',
    name: 'Shrek',
    franchise: 'Shrek',
    re: /شريك|\bshrek\b/i,
    visualAnchor: 'Shrek: large friendly green ogre with trumpet ears, brown leather vest over cream tunic',
    wikiHost: 'shrek.fandom.com',
    wikiQuery: 'Shrek',
    bingQuery: 'Shrek movie character HD wallpaper',
  },
];

const WATERMARKED_HOSTS_RE =
  /(?:shutterstock|gettyimages|alamy|istockphoto|dreamstime|123rf|depositphotos|vecteezy|pollinations\.ai|stockcake|pngtree|freepik\.com\/premium|cleanpng|kisspng|hiclipart|pngegg|kindpng|clipart|gamemodding|gtainside|libertycity|gtaall)/i;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function detectCharactersInPrompt(prompt: string): CharacterEntry[] {
  const hits: Array<{ idx: number; char: CharacterEntry }> = [];
  for (const char of CHARACTER_DATABASE) {
    const m = prompt.match(char.re);
    if (m && typeof m.index === 'number') {
      hits.push({ idx: m.index, char });
    }
  }
  hits.sort((a, b) => a.idx - b.idx);
  return hits.map((h) => h.char);
}

export function getCharacterVisualAnchorPrompt(prompt: string): string {
  const chars = detectCharactersInPrompt(prompt);
  if (chars.length === 0) return '';
  return chars.map((c) => c.visualAnchor).join(' | ');
}

function isSafeRemoteImageUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/i.test(u.hostname)) return false;
    if (WATERMARKED_HOSTS_RE.test(raw)) return false;
    if (/\.(svg|gif|ico)(\?|$)/i.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchImageBufferValidated(url: string, minDim = 420): Promise<{ buffer: Buffer; width: number; height: number } | null> {
  if (!isSafeRemoteImageUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'image/webp,image/png,image/jpeg,*/*',
        Referer: 'https://www.bing.com/',
      },
      signal: AbortSignal.timeout(9500),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length < 10_000 || raw.length > 10 * 1024 * 1024) return null;
    const meta = await sharp(raw).metadata();
    if (!meta.width || !meta.height) return null;
    if (meta.width < minDim || meta.height < minDim * 0.65) return null;
    const png = await sharp(raw).rotate().png().toBuffer();
    return { buffer: png, width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

async function fetchBingHdImageUrls(query: string, limit = 12): Promise<string[]> {
  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2&safeSearch=Moderate`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(9500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const seen = new Set<string>();
    const urls: string[] = [];
    const re = /murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null && urls.length < limit) {
      const candidate = m[1].replace(/\\u002f/g, '/').replace(/&amp;/g, '&').trim();
      if (!candidate || seen.has(candidate) || !isSafeRemoteImageUrl(candidate)) continue;
      seen.add(candidate);
      urls.push(candidate);
    }
    return urls;
  } catch {
    return [];
  }
}

async function fetchFandomWikiImageUrls(wikiHost: string, query: string, limit = 6): Promise<string[]> {
  try {
    const url = `https://${wikiHost}/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsrsearch=${encodeURIComponent(
      query
    )}&prop=imageinfo&iiprop=url|size|mime&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<string, { title?: string; imageinfo?: Array<{ url?: string; width?: number; height?: number; mime?: string }> }>;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    return pages
      .filter((p) => {
        const title = (p.title || '').toLowerCase();
        const info = p.imageinfo?.[0];
        if (!info?.url || !info.mime?.startsWith('image/')) return false;
        if (/(logo|icon|map|radar|location|building|house|button|menu|hud|symbol)/i.test(title)) return false;
        return (info.width || 0) >= 480 && (info.height || 0) >= 420;
      })
      .sort((a, b) => (b.imageinfo?.[0]?.width || 0) - (a.imageinfo?.[0]?.width || 0))
      .map((p) => p.imageinfo![0].url!)
      .slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Inspects up to 4 candidate images in ONE single 2x2 grid Gemini Vision call.
 * Rejects wrong characters, blurry thumbnails, logos, and watermarks!
 */
async function pickBestCandidateViaVisionGrid(
  candidates: Array<{ buffer: Buffer; width: number; height: number }>,
  description: string
): Promise<number> {
  if (candidates.length === 0) return -1;
  if (candidates.length === 1) return 0;

  const shown = candidates.slice(0, 4);
  try {
    const cellW = 480;
    const cellH = 360;
    const tiles: OverlayOptions[] = [];

    for (let i = 0; i < shown.length; i++) {
      const tileBuf = await sharp(shown[i].buffer)
        .resize(cellW, cellH, { fit: 'cover', position: 'attention' })
        .png()
        .toBuffer();
      const labelSvg = Buffer.from(
        `<svg width="64" height="44" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="44" rx="8" fill="rgba(0,0,0,0.82)"/><text x="32" y="31" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" font-weight="900" fill="#38bdf8">${i + 1}</text></svg>`
      );
      const col = i % 2;
      const row = Math.floor(i / 2);
      tiles.push({ input: tileBuf, left: col * cellW, top: row * cellH });
      tiles.push({ input: labelSvg, left: col * cellW + 10, top: row * cellH + 10 });
    }

    const rows = shown.length > 2 ? 2 : 1;
    const gridBuf = await sharp({
      create: {
        width: cellW * 2,
        height: cellH * rows,
        channels: 4,
        background: { r: 15, g: 23, b: 42, alpha: 1 },
      },
    })
      .composite(tiles)
      .jpeg({ quality: 82 })
      .toBuffer();

    const ai = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'minimal',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bestIndex: { type: 'number' },
            confidence: { type: 'number' },
            reason: { type: 'string' },
          },
          required: ['bestIndex', 'confidence'],
        },
      },
      input: [
        { type: 'image', data: gridBuf.toString('base64'), mime_type: 'image/jpeg' },
        {
          type: 'text',
          text:
            `This grid shows ${shown.length} numbered candidate images (1 to ${shown.length}).\n` +
            `Pick the SINGLE best image showing: "${description}".\n` +
            `Strict priority:\n` +
            `1. Authentic, unmistakably accurate character appearance (exact face clearly visible from front/three-quarter view, outfit, hat/glasses/colors).\n` +
            `2. ZERO watermarks, ZERO subtitles/captions at the bottom, ZERO YouTube clickbait text/arrows, ZERO ugly UI overlays.\n` +
            `3. Highest visual sharpness, dramatic composition, cinematic lighting.\n` +
            `Return JSON: {"bestIndex": 1..${shown.length} (or 0 if NONE actually match), "confidence": 0..10}.`,
        },
      ],
    });

    const parsed = JSON.parse((ai.output_text || '{}').trim()) as { bestIndex?: number; confidence?: number };
    const idx = Math.round(Number(parsed.bestIndex || 0));
    const conf = Number(parsed.confidence || 0);
    if (idx === 0 || conf < 4.5) return -1;
    if (idx >= 1 && idx <= shown.length) return idx - 1;
  } catch {
    // fallback to highest resolution candidate
  }
  return 0;
}

async function fetchBestImagesForCharacter(
  char: CharacterEntry,
  wantCount = 1,
  extraQuery = ''
): Promise<Buffer[]> {
  const urls: string[] = [];
  if (char.wikiHost && !extraQuery) {
    const wikiUrls = await fetchFandomWikiImageUrls(char.wikiHost, char.wikiQuery || char.name, 6);
    urls.push(...wikiUrls);
  }
  const bingUrls = await fetchBingHdImageUrls(`${char.bingQuery} ${extraQuery}`.trim(), 10);
  for (const u of bingUrls) {
    if (!urls.includes(u)) urls.push(u);
  }

  const fetched = await Promise.all(urls.slice(0, 7).map((u) => fetchImageBufferValidated(u, 450)));
  const valid = fetched.filter((x): x is { buffer: Buffer; width: number; height: number } => Boolean(x));
  if (valid.length === 0) return [];

  const chosenIdx = await pickBestCandidateViaVisionGrid(
    valid.slice(0, 4),
    `SOLO front-facing portrait of ${char.name} (${char.visualAnchor}) — face clearly visible, NO subtitles, NO text, NO watermarks`
  );

  const ordered: Buffer[] = [];
  if (chosenIdx >= 0 && valid[chosenIdx]) {
    ordered.push(valid[chosenIdx].buffer);
  } else {
    ordered.push(valid[0].buffer);
  }
  for (let i = 0; i < valid.length && ordered.length < wantCount; i++) {
    if (i !== chosenIdx && (chosenIdx >= 0 || i !== 0)) {
      ordered.push(valid[i].buffer);
    }
  }
  return ordered;
}

/**
 * Composites two verified HD character images into an epic movie-poster showdown / duo frame
 * using sharp: smart attention cropping, complementary warm/cool rim grading, glowing diagonal
 * lightning/spark clash divider (for fights) OR seamless filmic blend (for duos).
 */
export async function composeEpicDualCharacterPoster(
  leftBuf: Buffer,
  rightBuf: Buffer,
  width: number,
  height: number,
  isFight: boolean
): Promise<Buffer> {
  const halfW = Math.ceil(width * 0.56);

  const leftPanel = await sharp(leftBuf)
    .resize(halfW, height, { fit: 'cover', position: 'attention' })
    .modulate({ saturation: 1.18, brightness: 1.02 })
    .linear(1.12, -8)
    .tint(isFight ? { r: 255, g: 226, b: 198 } : { r: 255, g: 244, b: 228 })
    .sharpen({ sigma: 0.9, m1: 0.7, m2: 1.8 })
    .png()
    .toBuffer();

  const rightPanel = await sharp(rightBuf)
    .resize(halfW, height, { fit: 'cover', position: 'attention' })
    .modulate({ saturation: 1.18, brightness: 1.02 })
    .linear(1.12, -8)
    .tint(isFight ? { r: 208, g: 230, b: 255 } : { r: 240, g: 246, b: 255 })
    .sharpen({ sigma: 0.9, m1: 0.7, m2: 1.8 })
    .png()
    .toBuffer();

  const topX = Math.round(width * (isFight ? 0.53 : 0.5));
  const botX = Math.round(width * (isFight ? 0.47 : 0.5));

  // Diagonal mask for the right half so both halves fuse with cinematic depth
  const rightMaskSvg = isFight
    ? `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="edge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="white" stop-opacity="0"/>
            <stop offset="100%" stop-color="white" stop-opacity="1"/>
          </linearGradient>
        </defs>
        <polygon points="${topX},0 ${width},0 ${width},${height} ${botX},${height}" fill="white"/>
      </svg>`
    : `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="blend" x1="0.38" y1="0" x2="0.62" y2="0">
            <stop offset="0%" stop-color="white" stop-opacity="0"/>
            <stop offset="50%" stop-color="white" stop-opacity="0.72"/>
            <stop offset="100%" stop-color="white" stop-opacity="1"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="${width}" height="${height}" fill="url(#blend)"/>
      </svg>`;

  // Two-step composite so Sharp preserves rightPanel BEFORE applying the dest-in diagonal/blend mask!
  const rightUnmasked = await sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: rightPanel, left: width - halfW, top: 0 }])
    .png()
    .toBuffer();

  const rightPlaced = await sharp(rightUnmasked)
    .ensureAlpha()
    .composite([{ input: Buffer.from(rightMaskSvg), blend: 'dest-in' }])
    .png()
    .toBuffer();

  // Energy clash sparks / lightning seam for fights OR subtle cinema vignette
  const midX = Math.round((topX + botX) / 2);
  const midY = Math.round(height / 2);
  const badgeR = Math.round(Math.min(width, height) * 0.088);
  const fxSvg = isFight
    ? `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="12" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <radialGradient id="flare" cx="${midX}" cy="${midY}" r="${Math.round(Math.min(width, height) * 0.34)}" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#fff7ed" stop-opacity="0.92"/>
            <stop offset="28%" stop-color="#fb923c" stop-opacity="0.45"/>
            <stop offset="68%" stop-color="#38bdf8" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="vig" cx="50%" cy="50%" r="72%">
            <stop offset="56%" stop-color="black" stop-opacity="0"/>
            <stop offset="100%" stop-color="black" stop-opacity="0.56"/>
          </radialGradient>
        </defs>
        <rect width="${width}" height="${height}" fill="url(#flare)"/>
        <line x1="${topX}" y1="0" x2="${botX}" y2="${height}" stroke="#38bdf8" stroke-width="10" stroke-opacity="0.55" filter="url(#glow)"/>
        <line x1="${topX}" y1="0" x2="${botX}" y2="${height}" stroke="#fde047" stroke-width="4" stroke-opacity="0.96"/>
        <circle cx="${midX}" cy="${midY}" r="${badgeR}" fill="#0f172a" fill-opacity="0.88" stroke="#fbbf24" stroke-width="4" filter="url(#glow)"/>
        <text x="${midX}" y="${midY + Math.round(badgeR * 0.36)}" text-anchor="middle" font-family="Impact, Arial Black, Arial, sans-serif" font-size="${Math.round(badgeR * 0.96)}" font-weight="900" fill="#fef08a" letter-spacing="2">VS</text>
        <rect width="${width}" height="${height}" fill="url(#vig)"/>
      </svg>`
    : `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="vig" cx="50%" cy="50%" r="75%">
            <stop offset="58%" stop-color="black" stop-opacity="0"/>
            <stop offset="100%" stop-color="black" stop-opacity="0.45"/>
          </radialGradient>
        </defs>
        <rect width="${width}" height="${height}" fill="url(#vig)"/>
      </svg>`;

  return sharp({
    create: { width, height, channels: 4, background: { r: 10, g: 14, b: 22, alpha: 1 } },
  })
    .composite([
      { input: leftPanel, left: 0, top: 0 },
      { input: rightPlaced, left: 0, top: 0 },
      { input: Buffer.from(fxSvg), left: 0, top: 0 },
    ])
    .sharpen({ sigma: 0.55, m1: 0.5, m2: 1.4 })
    .png()
    .toBuffer();
}

/**
 * Strips the bottom watermark strip (pollinations.ai logo at bottom-right) cleanly using Lanczos3 crop+restore.
 */
export async function stripBottomWatermark(buffer: Buffer): Promise<Buffer> {
  try {
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height || meta.height < 180) return buffer;
    const cropH = Math.round(meta.height * 0.925);
    return sharp(buffer)
      .extract({ left: 0, top: 0, width: meta.width, height: cropH })
      .resize(meta.width, meta.height, { fit: 'cover', position: 'north', kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();
  } catch {
    return buffer;
  }
}

/**
 * High-impact, 100% FREE, watermark-free image engine for iconic characters (e.g., Big Smoke & CJ).
 * Uses real official Fandom Wiki / Bing HD artwork verified by Gemini Vision grid selection,
 * plus movie-poster dual-character compositing for duo & VS fight requests!
 */
export async function tryCreateCharacterMasterwork(
  prompt: string,
  width: number,
  height: number,
  isFight: boolean
): Promise<{ ok: boolean; buffer?: Buffer; provider?: string }> {
  const chars = detectCharactersInPrompt(prompt);
  if (chars.length === 0) return { ok: false };

  try {
    // Case A: Dual / multi-character showdown or duo (e.g., Big Smoke & CJ!)
    if (chars.length >= 2) {
      const a = chars[0];
      const b = chars[1];

      // For duo (non-fight) shots, try finding an authentic combined HD scene first!
      if (!isFight) {
        const comboUrls = await fetchBingHdImageUrls(
          `${a.name} and ${b.name} ${a.franchise} HD wallpaper`,
          8
        );
        const fetched = await Promise.all(comboUrls.slice(0, 5).map((u) => fetchImageBufferValidated(u, 520)));
        const valid = fetched.filter((x): x is { buffer: Buffer; width: number; height: number } => Boolean(x));
        if (valid.length > 0) {
          const picked = await pickBestCandidateViaVisionGrid(
            valid.slice(0, 4),
            `BOTH ${a.name} AND ${b.name} together in one crisp scene (${a.visualAnchor} AND ${b.visualAnchor}), NO watermarks, NO text overlays`
          );
          if (picked >= 0 && valid[picked]) {
            const polished = await sharp(valid[picked].buffer)
              .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
              .modulate({ saturation: 1.08, brightness: 1.02 })
              .sharpen({ sigma: 0.75, m1: 0.6, m2: 1.6 })
              .png()
              .toBuffer();
            return { ok: true, buffer: polished, provider: `hd-character-scene (${a.name} + ${b.name})` };
          }
        }
      }

      // Otherwise fetch authentic HD shots of BOTH fighters in parallel & compose an epic poster!
      const [imgsA, imgsB] = await Promise.all([
        fetchBestImagesForCharacter(a, 1),
        fetchBestImagesForCharacter(b, 1),
      ]);
      if (imgsA[0] && imgsB[0]) {
        const poster = await composeEpicDualCharacterPoster(imgsA[0], imgsB[0], width, height, isFight);
        return {
          ok: true,
          buffer: poster,
          provider: isFight
            ? `hd-vs-poster (${a.name} vs ${b.name})`
            : `hd-duo-poster (${a.name} + ${b.name})`,
        };
      }
      return { ok: false };
    }

    // Case B: Single iconic character
    const single = chars[0];
    const imgs = await fetchBestImagesForCharacter(single, 1);
    if (imgs[0]) {
      const polished = await sharp(imgs[0])
        .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
        .modulate({ saturation: 1.1, brightness: 1.02 })
        .sharpen({ sigma: 0.8, m1: 0.7, m2: 1.7 })
        .png()
        .toBuffer();
      return { ok: true, buffer: polished, provider: `hd-character-art (${single.name})` };
    }
  } catch (err) {
    console.warn('[STAR VICE CharacterStudio] Error:', err instanceof Error ? err.message : err);
  }
  return { ok: false };
}

/**
 * Fetches 3-4 DISTINCT verified HD frames for character videos (e.g., Big Smoke vs CJ fight montage):
 * Wide combined scene -> Character A HD -> Character B HD -> Composited VS Clash Poster!
 */
export async function gatherCharacterVideoFrames(
  prompt: string,
  width: number,
  height: number,
  isFight: boolean
): Promise<Buffer[]> {
  const chars = detectCharactersInPrompt(prompt);
  if (chars.length === 0) return [];

  try {
    if (chars.length >= 2) {
      const a = chars[0];
      const b = chars[1];
      const [comboUrls, imgsA, imgsB] = await Promise.all([
        fetchBingHdImageUrls(`${a.name} ${isFight ? 'vs' : 'and'} ${b.name} ${a.franchise} HD`, 6),
        fetchBestImagesForCharacter(a, 1),
        fetchBestImagesForCharacter(b, 1),
      ]);

      const frames: Buffer[] = [];
      // Frame 1: Wide combined authentic scene if found
      const comboFetched = await Promise.all(comboUrls.slice(0, 4).map((u) => fetchImageBufferValidated(u, 520)));
      const validCombo = comboFetched.filter((x): x is { buffer: Buffer; width: number; height: number } => Boolean(x));
      if (validCombo.length > 0) {
        const bestIdx = await pickBestCandidateViaVisionGrid(
          validCombo.slice(0, 4),
          `${a.name} and ${b.name} from ${a.franchise}, dramatic wide shot, no watermark or clickbait text`
        );
        if (bestIdx >= 0 && validCombo[bestIdx]) {
          frames.push(
            await sharp(validCombo[bestIdx].buffer)
              .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
              .png()
              .toBuffer()
          );
        }
      }

      // Frame 2 & 3: Individual authentic HD fighter close-ups
      if (imgsA[0]) {
        frames.push(
          await sharp(imgsA[0])
            .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
            .png()
            .toBuffer()
        );
      }
      if (imgsB[0]) {
        frames.push(
          await sharp(imgsB[0])
            .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
            .png()
            .toBuffer()
        );
      }

      // Frame 4: Epic composited VS clash poster!
      if (imgsA[0] && imgsB[0]) {
        const clash = await composeEpicDualCharacterPoster(imgsA[0], imgsB[0], width, height, isFight);
        frames.push(clash);
      }
      return frames;
    }

    // Single character video: grab up to 3 distinct authentic HD images
    const single = chars[0];
    const imgs = await fetchBestImagesForCharacter(single, 3);
    const out: Buffer[] = [];
    for (const buf of imgs) {
      out.push(
        await sharp(buf)
          .resize(width, height, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
          .png()
          .toBuffer()
      );
    }
    return out;
  } catch {
    return [];
  }
}
