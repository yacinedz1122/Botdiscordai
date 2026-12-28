import sharp from 'sharp';

export interface SourcedWebTexture {
  id: string;
  slot: 'terrain_grass' | 'terrain_sand' | 'terrain_rock' | 'road_asphalt' | 'building_brick' | 'building_facade' | 'wood';
  labelAr: string;
  source: string;
  sourceUrl: string;
  license: string;
  path: string;
  base64: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface SourcedWebModel {
  id: string;
  category: 'vehicle' | 'character' | 'animation' | 'prop' | 'building';
  name: string;
  labelAr: string;
  format: 'glb' | 'gltf';
  source: string;
  url: string;
  license: string;
  path: string;
  embeddedBase64?: string;
  sizeBytes?: number;
  animations?: string[];
}

export interface WebAssetsBundle {
  textures: SourcedWebTexture[];
  models: SourcedWebModel[];
  animations: SourcedWebModel[];
  manifestJson: string;
  summaryAr: string;
  counts: {
    carsDetected: boolean;
    charactersDetected: boolean;
    oceanDetected: boolean;
    cityDetected: boolean;
    natureDetected: boolean;
  };
}

const UA = 'STAR-VICE-TIRO-GameEngine/1.0 (https://render.com)';

// Verified public CC0 / MIT open-source 3D GLB models & skeletal animations catalog
// (Used when Tiro detects vehicles, animated humanoids, combat, swimming, wildlife, etc.)
const OPEN_GLB_CATALOG: Array<{
  keywords: RegExp;
  category: SourcedWebModel['category'];
  name: string;
  labelAr: string;
  url: string;
  source: string;
  license: string;
  animations?: string[];
}> = [
  {
    keywords: /سيار|مركب|سباق|درفت|شاحن|مرور|gta|car|vehicle|race|drift|traffic|taxi|police/i,
    category: 'vehicle',
    name: 'ferrari_sport_car',
    labelAr: 'سيارة رياضية 3D واقعية (Three.js Open Catalog)',
    url: 'https://threejs.org/examples/models/gltf/ferrari.glb',
    source: 'Three.js Official Open Assets',
    license: 'MIT',
  },
  {
    keywords: /شخصي|لاعب|انيميشن|أنيميشن|مشي|جري|قتال|بطل|جندي|soldier|character|human|hero|npc|shooter|fps/i,
    category: 'character',
    name: 'tactical_soldier_rigged',
    labelAr: 'شخصية جندي ثلاثية الأبعاد بهيكل عظمي وأنيميشن',
    url: 'https://threejs.org/examples/models/gltf/Soldier.glb',
    source: 'Three.js Official Open Assets',
    license: 'MIT',
    animations: ['Idle', 'Walk', 'Run', 'TPose'],
  },
  {
    keywords: /انيميشن|أنيميشن|روبوت|قتال|رقص|قفز|مشي|جري|animation|rig|robot|emote|wave|jump|punch/i,
    category: 'animation',
    name: 'robot_expressive_anims',
    labelAr: 'حزمة أنيميشن كاملة (مشي/جري/قفز/قتال/تحية/رقص)',
    url: 'https://threejs.org/examples/models/gltf/RobotExpressive/RobotExpressive.glb',
    source: 'Three.js Official Open Assets',
    license: 'CC0',
    animations: ['Idle', 'Walking', 'Running', 'Dance', 'Death', 'Sitting', 'Standing', 'Jump', 'Yes', 'No', 'Wave', 'Punch', 'ThumbsUp'],
  },
  {
    keywords: /مشي|جري|عالم مفتوح|شخصي|npc|مشاة|pedestrian|mixamo|humanoid|open\s*world|gta|rpg/i,
    category: 'animation',
    name: 'xbot_humanoid_motion',
    labelAr: 'مجسم أنيميشن بشري (Idle/Walk/Run/Agree)',
    url: 'https://threejs.org/examples/models/gltf/Xbot.glb',
    source: 'Three.js / Mixamo Open Sample',
    license: 'MIT',
    animations: ['idle', 'walk', 'run', 'agree', 'headShake', 'sad_pose', 'sneak_pose'],
  },
  {
    keywords: /حيوان|حصان|مزرع|بقاء|غاب|عالم|horse|animal|survival|nature|mount/i,
    category: 'prop',
    name: 'horse_animated',
    labelAr: 'حصان ثلاثي الأبعاد بأنيميشن ركض',
    url: 'https://threejs.org/examples/models/gltf/Horse.glb',
    source: 'Three.js Official Open Assets',
    license: 'MIT',
    animations: ['horse_A_'],
  },
  {
    keywords: /طائر|بحر|سماء|شاطئ|جزر|bird|flamingo|ocean|island|coastal/i,
    category: 'prop',
    name: 'flamingo_flying',
    labelAr: 'طائر ساحلي بأنيميشن طيران',
    url: 'https://threejs.org/examples/models/gltf/Flamingo.glb',
    source: 'Three.js Official Open Assets',
    license: 'MIT',
    animations: ['flamingo_flyA_'],
  },
  {
    keywords: /مبنى|بناي|برج|مدين|خرائط|شوارع|building|city|house|home|room/i,
    category: 'building',
    name: 'damaged_helmet_pbr_ref',
    labelAr: 'مرجع PBR قياسي عالي الجودة (Khronos)',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb',
    source: 'Khronos Group glTF Sample Assets',
    license: 'CC BY 4.0',
  },
];

async function safeFetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function safeFetchBuffer(url: string, timeoutMs = 10_000, maxBytes = 4_500_000): Promise<Buffer | null> {
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const lenHeader = Number(resp.headers.get('content-length') || 0);
    if (lenHeader > maxBytes) return null;
    const arr = await resp.arrayBuffer();
    if (arr.byteLength < 256 || arr.byteLength > maxBytes) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

async function searchOpenverseTexture(query: string): Promise<{ url: string; source: string; license: string } | null> {
  const api = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6&mature=false`;
  const data = (await safeFetchJson(api, 7000)) as {
    results?: Array<{ url?: string; thumbnail?: string; license?: string; width?: number; height?: number }>;
  } | null;
  const results = Array.isArray(data?.results) ? data!.results! : [];
  for (const r of results) {
    const u = r.thumbnail || r.url || '';
    if (!/^https:\/\//i.test(u)) continue;
    if (/\.(svg|gif)(\?|$)/i.test(u)) continue;
    return { url: u, source: 'Openverse', license: r.license || 'CC' };
  }
  return null;
}

async function searchWikimediaTexture(query: string): Promise<{ url: string; source: string; license: string } | null> {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    `${query} texture`
  )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=512&format=json&origin=*`;
  const data = (await safeFetchJson(api, 7000)) as {
    query?: {
      pages?: Record<
        string,
        { imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string; width?: number; height?: number }> }
      >;
    };
  } | null;
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info || !/^image\/(jpeg|png|webp)$/i.test(info.mime || '')) continue;
    const u = info.thumburl || info.url || '';
    if (!/^https:\/\//i.test(u)) continue;
    return { url: u, source: 'Wikimedia Commons', license: 'CC / Public Domain' };
  }
  return null;
}

async function searchPolyHavenTexture(category: string): Promise<{ url: string; source: string; license: string; name: string } | null> {
  const listUrl = `https://api.polyhaven.com/assets?t=textures&categories=${encodeURIComponent(category)}`;
  const list = (await safeFetchJson(listUrl, 7500)) as Record<string, { name?: string }> | null;
  if (!list || typeof list !== 'object') return null;
  const keys = Object.keys(list);
  if (keys.length === 0) return null;
  const pickKey = keys[Math.floor(Math.random() * Math.min(8, keys.length))];
  const filesUrl = `https://api.polyhaven.com/files/${encodeURIComponent(pickKey)}`;
  const files = (await safeFetchJson(filesUrl, 7500)) as {
    Diffuse?: { '1k'?: { jpg?: { url?: string }; png?: { url?: string } } };
    col?: { '1k'?: { jpg?: { url?: string } } };
  } | null;
  const texUrl = files?.Diffuse?.['1k']?.jpg?.url || files?.Diffuse?.['1k']?.png?.url || files?.col?.['1k']?.jpg?.url || '';
  if (!/^https:\/\//i.test(texUrl)) return null;
  return {
    url: texUrl,
    source: 'Poly Haven CC0',
    license: 'CC0 Public Domain',
    name: list[pickKey]?.name || pickKey,
  };
}

async function searchPolyHavenModels(category: string, limit = 2): Promise<Array<{ name: string; url: string; license: string }>> {
  const listUrl = `https://api.polyhaven.com/assets?t=models&categories=${encodeURIComponent(category)}`;
  const list = (await safeFetchJson(listUrl, 7500)) as Record<string, { name?: string }> | null;
  if (!list || typeof list !== 'object') return [];
  const keys = Object.keys(list).slice(0, limit * 2);
  const out: Array<{ name: string; url: string; license: string }> = [];
  for (const key of keys) {
    if (out.length >= limit) break;
    const files = (await safeFetchJson(`https://api.polyhaven.com/files/${encodeURIComponent(key)}`, 7000)) as {
      gltf?: { '1k'?: { gltf?: { url?: string } } };
    } | null;
    const gltfUrl = files?.gltf?.['1k']?.gltf?.url || '';
    if (gltfUrl && /^https:\/\//i.test(gltfUrl)) {
      out.push({ name: list[key]?.name || key, url: gltfUrl, license: 'CC0 Public Domain' });
    }
  }
  return out;
}

async function fetchOneTexture(spec: {
  slot: SourcedWebTexture['slot'];
  labelAr: string;
  polyHavenCat: string;
  fallbackQuery: string;
  fallbackColor: { r: number; g: number; b: number };
}): Promise<SourcedWebTexture> {
  // 1) Try Poly Haven real seamless CC0 PBR texture first
  let candidate: { url: string; source: string; license: string } | null = await searchPolyHavenTexture(
    spec.polyHavenCat
  );
  // 2) Try Openverse
  if (!candidate) {
    candidate = await searchOpenverseTexture(`${spec.fallbackQuery} seamless texture`);
  }
  // 3) Try Wikimedia Commons
  if (!candidate) {
    candidate = await searchWikimediaTexture(spec.fallbackQuery);
  }

  let pngBuf: Buffer | null = null;
  let source = candidate?.source || 'TIRO Procedural Fallback';
  let sourceUrl = candidate?.url || '';
  let license = candidate?.license || 'CC0';

  if (candidate?.url) {
    const raw = await safeFetchBuffer(candidate.url, 9500, 5_000_000);
    if (raw) {
      try {
        // Resize cleanly to crisp tileable 256×256 JPEG/PNG for fast WebGL + compact standalone embedding
        pngBuf = await sharp(raw).resize(256, 256, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
      } catch {
        pngBuf = null;
      }
    }
  }

  if (!pngBuf) {
    source = 'TIRO Procedural Fallback';
    sourceUrl = '';
    const { r, g, b } = spec.fallbackColor;
    // Generate crisp subtle grain texture via Sharp so the slot always has a valid image
    const w = 128;
    const h = 128;
    const pixels = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      const n = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 26 - 13;
      pixels[i * 3] = Math.max(0, Math.min(255, Math.round(r + n)));
      pixels[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(g + n)));
      pixels[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(b + n)));
    }
    pngBuf = await sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 85 }).toBuffer();
  }

  const base64 = pngBuf.toString('base64');
  return {
    id: `tex_${spec.slot}`,
    slot: spec.slot,
    labelAr: spec.labelAr,
    source,
    sourceUrl,
    license,
    path: `assets/web_textures/${spec.slot}.jpg`,
    base64,
    dataUrl: `data:image/jpeg;base64,${base64}`,
    width: 256,
    height: 256,
  };
}

/**
 * Automatically analyzes the game prompt, searches the web for REAL textures (Poly Haven CC0,
 * Openverse, Wikimedia Commons), REAL 3D models & vehicles (Three.js Open Catalog / Poly Haven GLTF),
 * and REAL skeletal animations (Idle/Walk/Run/Jump/Combat/Wave/Swim), returning a ready-to-embed bundle!
 */
export async function sourceWebAssetsForGame(params: {
  prompt: string;
  engineStyle: string;
  onLog?: (msg: string) => void;
}): Promise<WebAssetsBundle> {
  const { prompt, engineStyle, onLog } = params;
  const combined = `${prompt} ${engineStyle}`;

  const carsDetected = /سيار|مركب|سباق|درفت|شاحن|مرور|gta|car|vehicle|race|drift|traffic|taxi|police|openworld/i.test(
    combined
  );
  const charactersDetected = /شخصي|لاعب|انيميشن|أنيميشن|مشي|جري|قتال|بطل|جندي|مشاة|npc|character|human|hero|fps|rpg|gta|openworld/i.test(
    combined
  );
  const oceanDetected = /بحر|محيط|شاطئ|جزير|ماء|سباح|ocean|sea|water|beach|island|swim/i.test(combined);
  const cityDetected = /مدين|مباني|ناطح|شارع|بناي|اسفلت|gta|city|building|street|road|urban|openworld/i.test(combined);
  const natureDetected = /غاب|جبل|تضاريس|شجر|بقاء|طبيع|terrain|forest|mountain|grass|rock|survival/i.test(combined);

  onLog?.('🌐 البحث في الويب (Poly Haven CC0 / Openverse / Wikimedia) عن تكستشرز واقعية للأرضية والطرق والمباني...');

  const textureSpecs: Array<{
    slot: SourcedWebTexture['slot'];
    labelAr: string;
    polyHavenCat: string;
    fallbackQuery: string;
    fallbackColor: { r: number; g: number; b: number };
  }> = [
    {
      slot: 'terrain_grass',
      labelAr: 'تكستر أرضية عشب وطبيعة',
      polyHavenCat: 'grass',
      fallbackQuery: 'grass ground',
      fallbackColor: { r: 72, g: 108, b: 56 },
    },
    {
      slot: 'road_asphalt',
      labelAr: 'تكستر طريق أسفلت',
      polyHavenCat: 'asphalt',
      fallbackQuery: 'dark asphalt road',
      fallbackColor: { r: 44, g: 48, b: 56 },
    },
    {
      slot: 'building_brick',
      labelAr: 'تكستر طوب وجدران مباني',
      polyHavenCat: 'brick',
      fallbackQuery: 'brick wall building',
      fallbackColor: { r: 122, g: 82, b: 68 },
    },
    {
      slot: 'building_facade',
      labelAr: 'تكستر واجهات ناطحات سحاب وزجاج',
      polyHavenCat: 'concrete',
      fallbackQuery: 'modern glass skyscraper facade',
      fallbackColor: { r: 52, g: 76, b: 106 },
    },
  ];

  if (oceanDetected || natureDetected || /صحراء|رمل|sand|beach|desert/i.test(combined)) {
    textureSpecs.push({
      slot: 'terrain_sand',
      labelAr: 'تكستر رمل وشاطئ',
      polyHavenCat: 'sand',
      fallbackQuery: 'beach sand ground',
      fallbackColor: { r: 194, g: 170, b: 124 },
    });
  }
  if (natureDetected || /جبل|صخر|cliff|rock|cave/i.test(combined)) {
    textureSpecs.push({
      slot: 'terrain_rock',
      labelAr: 'تكستر صخور وجبال',
      polyHavenCat: 'rock',
      fallbackQuery: 'cliff rock stone',
      fallbackColor: { r: 98, g: 96, b: 92 },
    });
  }

  const textures = await Promise.all(textureSpecs.map((spec) => fetchOneTexture(spec)));
  const webTexCount = textures.filter((t) => t.source !== 'TIRO Procedural Fallback').length;
  onLog?.(
    `✅ تم تجهيز ${textures.length} تكستشر (${webTexCount} منها مباشرة من الويب: ${Array.from(
      new Set(textures.map((t) => t.source))
    ).join(' · ')})`
  );

  // Search open-license 3D models & skeletal animations from the web
  onLog?.('🔎 البحث في الويب عن مجسمات 3D (سيارات/مباني/شخصيات) وملفات أنيميشن جاهزة...');

  const matchedCatalog = OPEN_GLB_CATALOG.filter((item) => item.keywords.test(combined));
  const selectedCatalog = matchedCatalog.length > 0 ? matchedCatalog.slice(0, 5) : OPEN_GLB_CATALOG.slice(0, 3);

  const models: SourcedWebModel[] = [];
  const animations: SourcedWebModel[] = [];

  for (const item of selectedCatalog) {
    const entry: SourcedWebModel = {
      id: `mdl_${item.name}`,
      category: item.category,
      name: item.name,
      labelAr: item.labelAr,
      format: 'glb',
      source: item.source,
      url: item.url,
      license: item.license,
      path: `assets/web_models/${item.name}.glb`,
      animations: item.animations,
    };
    if (item.category === 'animation') {
      animations.push(entry);
    } else {
      models.push(entry);
    }
  }

  // Also query Poly Haven CC0 3D models live for extra city/nature props
  try {
    const phCat = cityDetected ? 'furniture' : natureDetected ? 'nature' : 'props';
    const phModels = await searchPolyHavenModels(phCat, 2);
    for (const m of phModels) {
      models.push({
        id: `ph_${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        category: 'prop',
        name: m.name,
        labelAr: `مجسم بيئة CC0 من Poly Haven: ${m.name}`,
        format: 'gltf',
        source: 'Poly Haven CC0',
        url: m.url,
        license: m.license,
        path: `assets/web_models/${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.gltf`,
      });
    }
  } catch {
    // non-fatal
  }

  onLog?.(
    `📦 تم ربط ${models.length} مجسم 3D${carsDetected ? ' (بما فيها سيارات)' : ''} و ${animations.length} حزم أنيميشن من الويب!`
  );

  const manifest = {
    generatedAt: new Date().toISOString(),
    prompt: prompt.slice(0, 300),
    engineStyle,
    textures: textures.map((t) => ({
      slot: t.slot,
      labelAr: t.labelAr,
      path: t.path,
      source: t.source,
      license: t.license,
      sourceUrl: t.sourceUrl,
    })),
    models,
    animations,
  };

  return {
    textures,
    models,
    animations,
    manifestJson: JSON.stringify(manifest, null, 2),
    summaryAr: `تم جلب ${webTexCount}/${textures.length} تكستشر من الويب + ${models.length} مجسم 3D + ${animations.length} حزمة أنيميشن جاهزة`,
    counts: {
      carsDetected,
      charactersDetected,
      oceanDetected,
      cityDetected,
      natureDetected,
    },
  };
}
