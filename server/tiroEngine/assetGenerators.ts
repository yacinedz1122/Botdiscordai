import sharp from 'sharp';

export interface GeneratedTextureAsset {
  name: string;
  pngBase64: string;
  tgaBase64: string;
  width: number;
  height: number;
}

export interface GeneratedAudioAsset {
  name: string;
  wavBase64: string;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function hash2d(x: number, y: number, seed = 1337): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return fallback;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function encodeTgaRgba(width: number, height: number, rgba: Uint8Array): Buffer {
  // Uncompressed 32-bit RGBA TGA (top-to-bottom origin bit 0x20 set)
  const header = Buffer.alloc(18);
  header[2] = 2; // uncompressed true-color
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = 32; // 32 bpp
  header[17] = 0x28; // top-left origin + 8 alpha bits

  const body = Buffer.allocUnsafe(width * height * 4);
  for (let i = 0; i < width * height * 4; i += 4) {
    body[i] = rgba[i + 2]; // B
    body[i + 1] = rgba[i + 1]; // G
    body[i + 2] = rgba[i]; // R
    body[i + 3] = rgba[i + 3]; // A
  }
  return Buffer.concat([header, body]);
}

async function encodeRgbaTexturePair(
  name: string,
  width: number,
  height: number,
  rgba: Uint8Array
): Promise<GeneratedTextureAsset> {
  const pngBuf = await sharp(Buffer.from(rgba), {
    raw: { width, height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const tgaBuf = encodeTgaRgba(width, height, rgba);
  return {
    name,
    pngBase64: pngBuf.toString('base64'),
    tgaBase64: tgaBuf.toString('base64'),
    width,
    height,
  };
}

function paintPixelTexture(
  kind: string,
  width: number,
  height: number,
  primaryHex?: string,
  accentHex?: string
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const [pr, pg, pb] = parseHexRgb(primaryHex, [196, 168, 122]);
  const [ar, ag, ab] = parseHexRgb(accentHex, [120, 88, 52]);

  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = (y * width + x) * 4;
    rgba[idx] = clampByte(r);
    rgba[idx + 1] = clampByte(g);
    rgba[idx + 2] = clampByte(b);
    rgba[idx + 3] = clampByte(a);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = (hash2d(x >> 1, y >> 1, kind.length * 97) - 0.5) * 26;
      const micro = (hash2d(x, y, 421) - 0.5) * 14;

      if (kind === 'wall' || kind === 'sandstone') {
        // CS 1.6 Dust sandstone courses + subtle trim stripe
        const row = Math.floor(y / 16);
        const offset = (row % 2) * 16;
        const seamY = y % 16 === 0;
        const seamX = (x + offset) % 32 === 0;
        const lowerTrim = y >= height - 12;
        if (seamY || seamX) {
          setPx(x, y, pr * 0.62 + micro, pg * 0.62 + micro, pb * 0.62 + micro);
        } else if (lowerTrim) {
          setPx(x, y, ar * 0.8 + n * 0.5, ag * 0.8 + n * 0.5, ab * 0.8 + n * 0.5);
        } else {
          setPx(x, y, pr + n + micro, pg + n + micro, pb + n + micro);
        }
      } else if (kind === 'crate') {
        // Wooden tactical crate with border frame and diagonal cross planks
        const border = x < 10 || x >= width - 10 || y < 10 || y >= height - 10;
        const diag1 = Math.abs(x - y) < 7;
        const diag2 = Math.abs(x + y - (width - 1)) < 7;
        const grain = Math.sin((y + hash2d(x >> 3, y, 9) * 3) * 0.45) * 10;
        if (border || diag1 || diag2) {
          setPx(x, y, ar * 1.08 + grain, ag * 1.05 + grain, ab * 1.02 + grain);
        } else {
          const plankSeam = y % 16 === 0;
          const mult = plankSeam ? 0.68 : 1.0;
          setPx(x, y, (pr * 0.92 + grain) * mult, (pg * 0.82 + grain) * mult, (pb * 0.68 + grain) * mult);
        }
      } else if (kind === 'floor' || kind === 'concrete') {
        const tileEdge = x % 32 === 0 || y % 32 === 0;
        const mult = tileEdge ? 0.78 : 1.0;
        setPx(x, y, (pr * 0.76 + n + micro) * mult, (pg * 0.74 + n + micro) * mult, (pb * 0.68 + n + micro) * mult);
      } else if (kind === 'door' || kind === 'metal') {
        const border = x < 6 || x >= width - 6 || y < 6 || y >= height - 6;
        const centerLine = Math.abs(x - width / 2) < 2;
        const hazard = y > height - 14 && ((x + y) >> 3) % 2 === 0;
        if (hazard) {
          setPx(x, y, 215, 165, 30);
        } else if (border || centerLine) {
          setPx(x, y, 52 + micro, 58 + micro, 66 + micro);
        } else {
          setPx(x, y, 86 + n * 0.7, 96 + n * 0.7, 108 + n * 0.7);
        }
      } else if (kind === 'bombsite_a' || kind === 'bombsite_b') {
        const isA = kind === 'bombsite_a';
        const nx = (x / width) * 2 - 1;
        const ny = (y / height) * 2 - 1;
        const ring = Math.abs(Math.hypot(nx, ny) - 0.76) < 0.08;
        let letter = false;
        if (isA) {
          const legL = Math.abs(nx + 0.35 * (ny + 0.5)) < 0.09 && ny > -0.55 && ny < 0.55;
          const legR = Math.abs(nx - 0.35 * (ny + 0.5)) < 0.09 && ny > -0.55 && ny < 0.55;
          const bar = Math.abs(ny - 0.1) < 0.09 && Math.abs(nx) < 0.25;
          letter = legL || legR || bar;
        } else {
          const spine = Math.abs(nx + 0.24) < 0.09 && Math.abs(ny) < 0.52;
          const topLoop = Math.abs(Math.hypot((nx + 0.1) * 1.1, ny + 0.24) - 0.24) < 0.09 && nx > -0.24;
          const botLoop = Math.abs(Math.hypot((nx + 0.1) * 1.1, ny - 0.24) - 0.24) < 0.09 && nx > -0.24;
          letter = spine || topLoop || botLoop;
        }
        if (ring || letter) {
          setPx(x, y, isA ? 215 : 230, isA ? 58 : 165, 38);
        } else {
          setPx(x, y, pr * 0.72 + micro, pg * 0.7 + micro, pb * 0.64 + micro);
        }
      } else if (kind === 'soldier_ct') {
        const head = y < height * 0.28;
        const goggles = y >= height * 0.13 && y <= height * 0.22 && x > width * 0.22 && x < width * 0.78;
        const balaclava = head && !goggles;
        const vest = y >= height * 0.28 && y <= height * 0.65;
        const pouches = vest && y >= height * 0.42 && y <= height * 0.58 && ((x >> 3) % 2 === 0);
        const belt = y > height * 0.65 && y <= height * 0.72;
        const kneepads = y >= height * 0.82 && y <= height * 0.88;
        const boots = y > height * 0.88;

        if (goggles) {
          setPx(x, y, 18, 24, 34); // dark ballistic tint
        } else if (balaclava) {
          setPx(x, y, 32 + micro, 40 + micro, 52 + micro); // tactical swat hood
        } else if (pouches) {
          setPx(x, y, 24 + micro, 34 + micro, 48 + micro); // ammo pouches
        } else if (vest) {
          setPx(x, y, 46 + n * 0.6, 68 + n * 0.6, 96 + n * 0.6); // navy kevlar
        } else if (belt || boots || kneepads) {
          setPx(x, y, 22 + micro, 26 + micro, 32 + micro); // black leather/pads
        } else {
          setPx(x, y, 52 + n * 0.5, 64 + n * 0.5, 82 + n * 0.5); // fatigues
        }
      } else if (kind === 'soldier_t') {
        const head = y < height * 0.28;
        const bandana = y >= height * 0.12 && y <= height * 0.22;
        const beardOrFace = head && !bandana;
        const harness = y >= height * 0.28 && y <= height * 0.65;
        const ammoStrap = harness && Math.abs(x - y) < 8;
        const belt = y > height * 0.65 && y <= height * 0.72;
        const boots = y > height * 0.88;

        if (bandana) {
          setPx(x, y, 178 + micro, 45, 36); // red/brown rebel shemagh
        } else if (beardOrFace) {
          setPx(x, y, 196 + micro, 148 + micro, 112 + micro); // skin tone
        } else if (ammoStrap) {
          setPx(x, y, 190, 155, 42); // brass ammo rounds
        } else if (harness) {
          setPx(x, y, 126 + n * 0.7, 108 + n * 0.7, 74 + n * 0.7); // desert camo
        } else if (belt || boots) {
          setPx(x, y, 42 + micro, 36 + micro, 28 + micro); // combat boots
        } else {
          setPx(x, y, 96 + n * 0.5, 88 + n * 0.5, 68 + n * 0.5); // olive/khaki
        }
      } else if (kind === 'hands') {
        // High-detail tactical combat gloves with knuckle armor and wrist strap
        const isGloveBase = y < height * 0.78;
        const knuckles = y >= height * 0.32 && y <= height * 0.44 && x > width * 0.18 && x < width * 0.82;
        const knucklePlate = knuckles && ((x >> 3) % 2 === 0);
        const palmGrip = y > height * 0.44 && y < height * 0.70;
        const wristStrap = y >= height * 0.70 && y <= height * 0.78;
        const fingersSkin = y >= height * 0.78; // finger cutouts / skin fingertips

        if (knucklePlate) {
          setPx(x, y, 28, 30, 36); // molded carbon armor plate
        } else if (knuckles) {
          setPx(x, y, 44 + micro, 46 + micro, 52 + micro);
        } else if (palmGrip) {
          const ribbed = (y % 6 < 2);
          setPx(x, y, ribbed ? 35 : 55 + micro, ribbed ? 38 : 58 + micro, ribbed ? 44 : 66 + micro);
        } else if (wristStrap) {
          setPx(x, y, 168 + micro, 82, 34); // accent utility strap
        } else if (isGloveBase) {
          setPx(x, y, 48 + n * 0.4, 52 + n * 0.4, 60 + n * 0.4);
        } else {
          // Warm realistic skin tone
          setPx(x, y, 208 + micro, 162 + micro, 128 + micro);
        }
      } else if (kind === 'sleeves') {
        // Tactical combat sleeve cloth with realistic folds and camo pattern
        const fold = Math.sin((y + hash2d(x >> 2, y, 77) * 4) * 0.35) * 16;
        const camoPatch = ((x ^ y) >> 4) % 3 === 0;
        if (camoPatch) {
          setPx(x, y, 58 + fold + micro, 72 + fold + micro, 54 + fold + micro);
        } else {
          setPx(x, y, 42 + fold + micro, 52 + fold + micro, 64 + fold + micro);
        }
      } else if (kind === 'weapon') {
        // Multi-textured weapon components: brushed steel, wooden stock/grip, and ejection port
        const isWoodStock = y > height * 0.65;
        const isReceiver = y >= height * 0.22 && y <= height * 0.65;
        const ejectionPort = isReceiver && y >= height * 0.32 && y <= height * 0.42 && x > width * 0.40 && x < width * 0.72;
        const picatinnyRail = isReceiver && y < height * 0.28 && (x % 6 < 3);

        if (ejectionPort) {
          setPx(x, y, 25, 27, 32); // deep chamber cutout
        } else if (picatinnyRail) {
          setPx(x, y, 75 + micro, 82 + micro, 92 + micro); // metallic rail slots
        } else if (isReceiver) {
          setPx(x, y, 48 + n * 0.5, 52 + n * 0.5, 58 + n * 0.5); // gunmetal blued steel
        } else if (isWoodStock) {
          const woodGrain = Math.sin(x * 0.25 + hash2d(x, y >> 2, 33) * 3) * 14;
          setPx(x, y, 128 + woodGrain, 78 + woodGrain * 0.8, 42 + woodGrain * 0.6); // walnut grain
        } else {
          setPx(x, y, 38 + micro, 42 + micro, 48 + micro); // barrel/iron sights
        }
      } else if (kind === 'asphalt') {
        // City roadway: dark asphalt with yellow dashed center divider line
        const isCenterYellow = Math.abs(x - width / 2) < 3 && ((y >> 4) % 2 === 0);
        const roadGrain = (hash2d(x, y, 719) - 0.5) * 18;
        if (isCenterYellow) {
          setPx(x, y, 220 + roadGrain * 0.5, 175 + roadGrain * 0.5, 32);
        } else {
          setPx(x, y, 42 + roadGrain, 45 + roadGrain, 48 + roadGrain);
        }
      } else if (kind === 'sidewalk') {
        // Pedestrian sidewalk with stone seams and curb edge
        const curbEdge = x < 6 || x >= width - 6;
        const seam = y % 32 === 0 || x % 32 === 0;
        const stoneNoise = (hash2d(x, y, 551) - 0.5) * 14;
        if (curbEdge) {
          setPx(x, y, 110 + stoneNoise, 112 + stoneNoise, 115 + stoneNoise);
        } else if (seam) {
          setPx(x, y, 80, 82, 85);
        } else {
          setPx(x, y, 145 + stoneNoise, 148 + stoneNoise, 152 + stoneNoise);
        }
      } else if (kind === 'building') {
        // Urban skyscraper / tenement facade with glass windows and brick piers
        const col = Math.floor(x / 16);
        const row = Math.floor(y / 24);
        const isWindow = (col % 2 === 1) && (y % 24 > 6 && y % 24 < 18);
        const windowFrame = isWindow && (x % 16 === 1 || x % 16 === 15 || y % 24 === 7 || y % 24 === 17);
        if (windowFrame) {
          setPx(x, y, 50, 52, 56);
        } else if (isWindow) {
          const glassGlow = ((row + col) % 3 === 0) ? 50 : 0;
          setPx(x, y, 55 + glassGlow, 80 + glassGlow, 110 + glassGlow);
        } else {
          // Weathered red/brown brick pier
          setPx(x, y, 135 + n * 0.8, 72 + n * 0.6, 52 + n * 0.5);
        }
      } else if (kind === 'car_body') {
        // Metallic automotive paint with reflection curve and door seam lines
        const sheen = Math.sin((y / height) * Math.PI) * 35;
        const doorSeam = x === 16 || x === width - 16 || y === height - 12;
        if (doorSeam) {
          setPx(x, y, 22, 24, 28);
        } else {
          setPx(x, y, pr * 0.85 + sheen + n * 0.3, pg * 0.85 + sheen + n * 0.3, pb * 0.85 + sheen + n * 0.3);
        }
      } else if (kind === 'wheel') {
        // Vehicle tire: dark rubber tread surrounding silver 5-spoke alloy rim
        const nx = (x / width) * 2 - 1;
        const ny = (y / height) * 2 - 1;
        const dist = Math.hypot(nx, ny);
        if (dist > 0.88) {
          setPx(x, y, 25, 26, 28); // outer tread
        } else if (dist > 0.55) {
          const treadRib = (Math.atan2(ny, nx) * 8) % 1 > 0.5;
          setPx(x, y, treadRib ? 32 : 22, treadRib ? 34 : 24, treadRib ? 36 : 26);
        } else if (dist > 0.48) {
          setPx(x, y, 160, 165, 172); // silver rim lip
        } else if (dist > 0.16) {
          const spokeAngle = (Math.atan2(ny, nx) + Math.PI) / (Math.PI * 2);
          const isSpoke = ((spokeAngle * 5) % 1) < 0.35;
          if (isSpoke) setPx(x, y, 195 + micro, 200 + micro, 208 + micro);
          else setPx(x, y, 35, 38, 42); // brake disc gap
        } else {
          setPx(x, y, 70, 74, 80); // center hub
        }
      } else if (kind === 'tree_palm') {
        // Palm tree bark segments with tropical green fronds
        const isBark = y > height * 0.35;
        if (isBark) {
          const ring = y % 8 < 2;
          setPx(x, y, ring ? 75 : 108 + n * 0.6, ring ? 55 : 82 + n * 0.5, ring ? 38 : 56 + n * 0.4);
        } else {
          const leafVein = Math.abs((x - width / 2) * 1.5 + (y - height * 0.15)) < 6;
          setPx(x, y, leafVein ? 45 : 32 + micro, leafVein ? 120 : 96 + micro, leafVein ? 38 : 28 + micro);
        }
      } else if (kind === 'police') {
        // Police patrol car markings: deep navy blue, white center door with gold star badge
        const isWhiteDoor = x > width * 0.20 && x < width * 0.80 && y > height * 0.25 && y < height * 0.75;
        const isBadge = isWhiteDoor && Math.hypot((x - width / 2) / 8, (y - height / 2) / 8) < 1.0;
        if (isBadge) {
          setPx(x, y, 220, 185, 45); // gold star badge
        } else if (isWhiteDoor) {
          setPx(x, y, 235, 238, 242); // white door panel
        } else {
          setPx(x, y, 18, 24, 48); // midnight police blue
        }
      } else if (kind === 'sky') {
        const t = y / height;
        const r = pr * (0.45 + 0.55 * t) + n * 0.25;
        const g = pg * (0.55 + 0.45 * t) + n * 0.25;
        const b = Math.min(255, pb * (0.8 + 0.3 * (1 - t)) + 45 + n * 0.25);
        setPx(x, y, r, g, b);
      } else {
        // Generic accented tile texture (sci-fi / grid / custom)
        const grid = x % 16 === 0 || y % 16 === 0;
        if (grid) setPx(x, y, ar, ag, ab);
        else setPx(x, y, pr + n, pg + n, pb + n);
      }
    }
  }

  return rgba;
}

export async function generateTexturePackAssets(params: {
  primaryHex?: string;
  accentHex?: string;
  skyHex?: string;
  theme?: 'open_world_city' | 'dust_fps' | 'scifi' | 'dark_dungeon' | 'outdoor' | 'arcade';
}): Promise<GeneratedTextureAsset[]> {
  const size = 128;
  const specs: Array<{ name: string; kind: string; primary?: string; accent?: string }> = [
    { name: 'wall', kind: params.theme === 'scifi' ? 'grid' : 'wall', primary: params.primaryHex || '#c8ad7f', accent: params.accentHex || '#84653d' },
    { name: 'crate', kind: 'crate', primary: '#b5844c', accent: '#754e27' },
    { name: 'floor', kind: 'floor', primary: params.primaryHex || '#b6a584', accent: params.accentHex || '#6e624d' },
    { name: 'door', kind: 'door', primary: '#56606a', accent: '#d8a520' },
    { name: 'bombsite_a', kind: 'bombsite_a', primary: '#b6a584', accent: '#dc3a26' },
    { name: 'bombsite_b', kind: 'bombsite_b', primary: '#b6a584', accent: '#e5a526' },
    { name: 'soldier_ct', kind: 'soldier_ct' },
    { name: 'soldier_t', kind: 'soldier_t' },
    { name: 'hands', kind: 'hands' },
    { name: 'sleeves', kind: 'sleeves' },
    { name: 'weapon', kind: 'weapon' },
    { name: 'asphalt', kind: 'asphalt' },
    { name: 'sidewalk', kind: 'sidewalk' },
    { name: 'building', kind: 'building' },
    { name: 'car_body', kind: 'car_body', primary: params.primaryHex || '#c43228', accent: params.accentHex || '#222222' },
    { name: 'wheel', kind: 'wheel' },
    { name: 'tree_palm', kind: 'tree_palm' },
    { name: 'police', kind: 'police' },
    { name: 'sky', kind: 'sky', primary: params.skyHex || '#82a9c9', accent: '#e6d3b3' },
  ];

  return Promise.all(
    specs.map(async (s) => {
      const pixels = paintPixelTexture(s.kind, size, size, s.primary, s.accent);
      return encodeRgbaTexturePair(s.name, size, size, pixels);
    })
  );
}

// ── Procedural RIFF/PCM WAV Sound Synthesizer ───────────────────────────────

function encodeWavMono16(samples: Float32Array, sampleRate = 22050): Buffer {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

function synthSoundSamples(kind: string, sr = 22050): Float32Array {
  let rng = (kind.length * 9187 + 13) | 0;
  const noise = () => {
    rng = (rng * 1664525 + 1013904223) | 0;
    return ((rng >>> 16) / 32768) - 1;
  };

  if (kind === 'shoot_rifle' || kind === 'shoot_pistol' || kind === 'shoot_sniper') {
    const dur = kind === 'shoot_sniper' ? 0.36 : kind === 'shoot_rifle' ? 0.16 : 0.13;
    const len = Math.floor(sr * dur);
    const out = new Float32Array(len);
    const baseFreq = kind === 'shoot_sniper' ? 160 : kind === 'shoot_rifle' ? 210 : 280;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * (kind === 'shoot_sniper' ? 11 : 22));
      const snap = Math.sin(2 * Math.PI * (baseFreq * Math.exp(-t * 14)) * t);
      out[i] = (noise() * 0.72 + snap * 0.55) * env * 0.85;
    }
    return out;
  }

  if (kind === 'reload') {
    const len = Math.floor(sr * 0.28);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const c1 = t < 0.06 ? Math.exp(-t * 45) * Math.sin(2 * Math.PI * 950 * t) : 0;
      const c2 = t > 0.14 ? Math.exp(-(t - 0.14) * 40) * Math.sin(2 * Math.PI * 1280 * t) : 0;
      out[i] = (c1 + c2) * 0.65;
    }
    return out;
  }

  if (kind === 'headshot') {
    const len = Math.floor(sr * 0.18);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 18);
      out[i] = (Math.sin(2 * Math.PI * 1850 * t) * 0.6 + noise() * 0.25) * env * 0.8;
    }
    return out;
  }

  if (kind === 'hit') {
    const len = Math.floor(sr * 0.09);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      out[i] = (noise() * 0.4 + Math.sin(2 * Math.PI * 240 * t) * 0.6) * Math.exp(-t * 35) * 0.7;
    }
    return out;
  }

  if (kind === 'explosion') {
    const len = Math.floor(sr * 0.75);
    const out = new Float32Array(len);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      lp = lp * 0.86 + noise() * 0.14;
      const boom = Math.sin(2 * Math.PI * (65 * Math.exp(-t * 3)) * t);
      out[i] = (lp * 1.4 + boom * 0.5) * Math.exp(-t * 3.8) * 0.9;
    }
    return out;
  }

  if (kind === 'buy' || kind === 'ui_click') {
    const len = Math.floor(sr * 0.11);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = t < 0.05 ? 880 : 1320;
      out[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 24) * 0.5;
    }
    return out;
  }

  if (kind === 'car_engine') {
    // V8 engine rumble with low frequency harmonics
    const len = Math.floor(sr * 0.45);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const base = Math.sin(2 * Math.PI * 62 * t);
      const sub = Math.sin(2 * Math.PI * 31 * t) * 0.7;
      const chug = Math.sin(2 * Math.PI * 124 * t) * 0.4;
      out[i] = (base + sub + chug + noise() * 0.22) * 0.65;
    }
    return out;
  }

  if (kind === 'car_horn') {
    // Twin-tone automotive horn (dual tuned chord 340Hz + 410Hz)
    const len = Math.floor(sr * 0.40);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t * 40) * Math.min(1, (0.40 - t) * 20);
      const h1 = Math.sin(2 * Math.PI * 345 * t);
      const h2 = Math.sin(2 * Math.PI * 415 * t);
      out[i] = (h1 * 0.5 + h2 * 0.5) * env * 0.75;
    }
    return out;
  }

  if (kind === 'tire_screech') {
    // High-pitched vehicle tire skid / drift sound
    const len = Math.floor(sr * 0.35);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.sin((t / 0.35) * Math.PI);
      const whine = Math.sin(2 * Math.PI * (1450 + Math.sin(t * 30) * 180) * t);
      out[i] = (whine * 0.55 + noise() * 0.45) * env * 0.65;
    }
    return out;
  }

  if (kind === 'siren') {
    // Police pursuit siren sweep
    const len = Math.floor(sr * 0.60);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const sweep = 700 + Math.sin(t * 12) * 280;
      out[i] = Math.sin(2 * Math.PI * sweep * t) * 0.55;
    }
    return out;
  }

  if (kind === 'mission_passed') {
    // GTA-style celebratory mission passed synth fanfare
    const len = Math.floor(sr * 0.85);
    const out = new Float32Array(len);
    const notes = [440, 554, 659, 880]; // A major arpeggio
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const nIdx = Math.min(notes.length - 1, Math.floor(t / 0.18));
      const freq = notes[nIdx];
      const env = Math.exp(-((t % 0.18) * 8));
      out[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.65;
    }
    return out;
  }

  // footstep / jump
  const len = Math.floor(sr * 0.08);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    out[i] = (noise() * 0.5 + Math.sin(2 * Math.PI * 115 * t) * 0.5) * Math.exp(-t * 42) * 0.55;
  }
  return out;
}

export function generateWavAudioPack(): GeneratedAudioAsset[] {
  const names = [
    'shoot_rifle',
    'shoot_pistol',
    'shoot_sniper',
    'reload',
    'hit',
    'headshot',
    'footstep',
    'explosion',
    'buy',
    'car_engine',
    'car_horn',
    'tire_screech',
    'siren',
    'mission_passed',
  ];
  return names.map((name) => ({
    name,
    wavBase64: encodeWavMono16(synthSoundSamples(name)).toString('base64'),
  }));
}
