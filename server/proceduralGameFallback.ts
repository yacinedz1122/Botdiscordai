/**
 * TIRO Built-In Multi-File 3D Universal Game Synthesizer.
 * Used automatically whenever external AI providers (Grok / ChatGPT / Gemini)
 * experience temporary 503 high-demand outages or missing API keys so that
 * game builds ALWAYS finish with a genuinely playable, rich, modular 3D game.
 */

export interface ProceduralGameFile {
  path: string;
  content: string;
}

export interface ProceduralGameBundle {
  title: string;
  slug: string;
  entryFile: string;
  engineStyle: string;
  summary: string;
  controls: string;
  files: ProceduralGameFile[];
}

function safeTitleFromPrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/اصنع(لي)?|لعبة|ابغى|اريد|مثل|شبه|ضخمة|كبيرة|قصة|عالم مفتوح|مع|في|من|على|الى|إلى/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3) {
    return cleaned.slice(0, 40).trim();
  }
  return 'TIRO Vice City 3D';
}

function slugify(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii.length >= 3 ? ascii.slice(0, 28) : 'tiro_openworld_3d';
}

function detectThemeFromPrompt(prompt: string): {
  mode: 'vice_neon' | 'desert_sa' | 'ocean_survival' | 'tactical_night' | 'fantasy_rpg';
  skyTop: string;
  skyHorizon: string;
  fogHex: string;
  accentHex: string;
  secondaryHex: string;
  labelAr: string;
} {
  const lower = prompt.toLowerCase();
  if (/vice|نيون|neon|مياه|سايبر|cyber|ليلي|ليل|سباق|درفت|racing|drift/.test(lower)) {
    return {
      mode: 'vice_neon',
      skyTop: '#0b0a28',
      skyHorizon: '#ff4fa3',
      fogHex: '0x2a1442',
      accentHex: '#ff2e93',
      secondaryHex: '#00f5ff',
      labelAr: 'مدينة نيون وساحل — طراز Vice City',
    };
  }
  if (/صحراء|جزيرة|بحر|بقاء|ocean|survival|island|سفينة/.test(lower)) {
    return {
      mode: 'ocean_survival',
      skyTop: '#0c3b5e',
      skyHorizon: '#ffbc70',
      fogHex: '0x2d6a88',
      accentHex: '#22d3ee',
      secondaryHex: '#fbbf24',
      labelAr: 'جزر ومحيط وبقاء 3D',
    };
  }
  if (/سيف|سحر|مملكة|تنين|rpg|fantasy|معركة|قتال/.test(lower)) {
    return {
      mode: 'fantasy_rpg',
      skyTop: '#16163a',
      skyHorizon: '#d97706',
      fogHex: '0x262040',
      accentHex: '#f59e0b',
      secondaryHex: '#a855f7',
      labelAr: 'أكشن RPG وعالم خيالي 3D',
    };
  }
  if (/رعب|زومبي|تصويب|حرب|fps|horror|zombie|stealth/.test(lower)) {
    return {
      mode: 'tactical_night',
      skyTop: '#070b14',
      skyHorizon: '#334155',
      fogHex: '0x0f172a',
      accentHex: '#ef4444',
      secondaryHex: '#38bdf8',
      labelAr: 'مدينة تكتيكية ليلية 3D',
    };
  }
  return {
    mode: 'desert_sa',
    skyTop: '#1f4e8c',
    skyHorizon: '#f4a261',
    fogHex: '0x6b7280',
    accentHex: '#f59e0b',
    secondaryHex: '#38bdf8',
    labelAr: 'عالم مفتوح وقصة — طراز San Andreas',
  };
}

export function buildProceduralOpenWorldGame(params: {
  prompt: string;
  engineStyle?: string;
}): ProceduralGameBundle {
  const title = safeTitleFromPrompt(params.prompt);
  const slug = slugify(title);
  const theme = detectThemeFromPrompt(params.prompt);
  const titleJson = JSON.stringify(title);
  const themeLabelJson = JSON.stringify(theme.labelAr);

  const indexHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>${title} — TIRO 3D Engine</title>
  <script type="importmap">
    {
      "imports": {
        "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"
      }
    }
  </script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #07090f; color: #f8fafc; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #game-canvas { display: block; width: 100%; height: 100%; }
    .hud-top { position: fixed; top: 12px; right: 12px; left: 12px; display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; z-index: 10; gap: 10px; }
    .hud-card { background: rgba(9,12,20,0.78); backdrop-filter: blur(8px); border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; padding: 10px 14px; font-size: 12px; line-height: 1.5; }
    .hud-title { font-size: 14px; font-weight: 800; color: ${theme.secondaryHex}; }
    .hud-mission { color: #fde047; font-weight: 700; margin-top: 2px; }
    .hud-bars { display: flex; gap: 12px; margin-top: 6px; font-variant-numeric: tabular-nums; }
    .bar-wrap { width: 110px; height: 7px; background: rgba(255,255,255,0.12); border-radius: 999px; overflow: hidden; margin-top: 3px; }
    .bar-fill-hp { height: 100%; width: 100%; background: linear-gradient(90deg, #10b981, #34d399); }
    .bar-fill-boost { height: 100%; width: 100%; background: linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex}); }
    .hud-bottom { position: fixed; bottom: 14px; right: 14px; left: 14px; display: flex; justify-content: space-between; align-items: flex-end; pointer-events: none; z-index: 10; }
    .controls-hint { background: rgba(9,12,20,0.72); border: 1px solid rgba(148,163,184,0.18); border-radius: 10px; padding: 8px 12px; font-size: 11px; color: #cbd5e1; }
    .touch-pad { display: none; pointer-events: auto; gap: 6px; flex-wrap: wrap; max-width: 220px; }
    @media (pointer: coarse), (max-width: 820px) { .touch-pad { display: flex; } .controls-hint { display: none; } }
    .tbtn { width: 46px; height: 46px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.25); background: rgba(15,23,42,0.75); color: #fff; font-weight: 800; font-size: 14px; }
    .tbtn:active { background: ${theme.accentHex}; }
    #overlay { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; background: radial-gradient(circle at center, rgba(15,23,42,0.65), rgba(5,7,14,0.92)); z-index: 30; text-align: center; padding: 24px; }
    #overlay h1 { font-size: clamp(26px, 5vw, 48px); font-weight: 900; color: ${theme.secondaryHex}; text-shadow: 0 0 24px ${theme.accentHex}; }
    #overlay p { max-width: 520px; color: #cbd5e1; font-size: 14px; line-height: 1.7; }
    #start-btn { cursor: pointer; border: none; border-radius: 12px; padding: 12px 32px; font-size: 15px; font-weight: 800; color: #fff; background: linear-gradient(90deg, ${theme.accentHex}, #6366f1); box-shadow: 0 0 28px rgba(99,102,241,0.45); }
    #banner { position: fixed; top: 88px; left: 50%; transform: translateX(-50%); background: rgba(9,12,20,0.88); border: 1px solid ${theme.accentHex}; border-radius: 10px; padding: 8px 18px; font-weight: 700; color: #fde047; z-index: 20; opacity: 0; transition: opacity 0.35s; pointer-events: none; }
    #minimap { border-radius: 50%; border: 2px solid ${theme.secondaryHex}; background: rgba(7,10,18,0.85); }
  </style>
</head>
<body>
  <canvas id="game-canvas"></canvas>

  <div class="hud-top">
    <div class="hud-card">
      <div class="hud-title" id="hud-title"></div>
      <div class="hud-mission" id="hud-mission">المهمة 1/5</div>
      <div class="hud-bars">
        <div>
          <span style="color:#94a3b8">الصحة</span>
          <div class="bar-wrap"><div class="bar-fill-hp" id="hp-bar"></div></div>
        </div>
        <div>
          <span style="color:#94a3b8">الطاقة</span>
          <div class="bar-wrap"><div class="bar-fill-boost" id="boost-bar"></div></div>
        </div>
      </div>
    </div>

    <div class="hud-card" style="text-align:center">
      <canvas id="minimap" width="96" height="96"></canvas>
      <div style="margin-top:4px;font-variant-numeric:tabular-nums">
        <span id="hud-mode">سير</span> · <span id="hud-speed">0</span> km/h · $<span id="hud-cash">0</span>
      </div>
    </div>
  </div>

  <div id="banner"></div>

  <div class="hud-bottom">
    <div class="controls-hint">
      <strong>WASD / الأسهم</strong> حركة وقيادة · <strong>Shift</strong> جري / نيترو · <strong>Space</strong> قفز · <strong>E</strong> ركوب / نزول السيارة · <strong>N</strong> ليل/نهار
    </div>
    <div class="touch-pad">
      <button class="tbtn" data-key="KeyW">▲</button>
      <button class="tbtn" data-key="KeyE">E</button>
      <button class="tbtn" data-key="Space">⤴</button>
      <button class="tbtn" data-key="KeyA">◀</button>
      <button class="tbtn" data-key="KeyS">▼</button>
      <button class="tbtn" data-key="KeyD">▶</button>
    </div>
  </div>

  <div id="overlay">
    <h1 id="ov-title"></h1>
    <p id="ov-sub"></p>
    <button id="start-btn">ابدأ اللعب الآن</button>
  </div>

  <script type="module" src="./src/main.js"></script>
</body>
</html>
`;

  const terrainAndOceanJs = `import * as THREE from 'three';

export const WORLD_RADIUS = 160;
export const WATER_LEVEL = -1.2;

export function groundHeightAt(x, z) {
  // Flat coastal city plateau near center, sloped beach toward +X, rolling hills toward -X/-Z
  const dist = Math.hypot(x, z);
  const cityMask = Math.max(0, Math.min(1, (dist - 58) / 48));
  const beachDrop = Math.max(0, (x - 52) * 0.14);
  const hills =
    (Math.sin(x * 0.035) * Math.cos(z * 0.03) * 6.5 +
      Math.sin((x + z) * 0.02) * 3.8 +
      Math.cos(z * 0.06) * 1.6) *
    cityMask;
  const h = hills - beachDrop;
  return Math.max(-7.5, h);
}

export function waterHeightAt(x, z, t) {
  return (
    WATER_LEVEL +
    Math.sin(x * 0.08 + t * 1.9) * 0.24 +
    Math.cos(z * 0.095 + t * 1.5) * 0.18 +
    Math.sin((x - z) * 0.045 + t * 2.3) * 0.12
  );
}

export function createTerrainAndOcean(scene) {
  // Procedural asphalt / sand / grass vertex-colored terrain
  const geo = new THREE.PlaneGeometry(360, 360, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    const isRoadX = Math.abs(z % 34) < 4.5 && x < 58 && Math.abs(x) < 95 && Math.abs(z) < 95;
    const isRoadZ = Math.abs(x % 34) < 4.5 && x < 58 && Math.abs(x) < 95 && Math.abs(z) < 95;
    if (y < WATER_LEVEL + 1.1 && x > 40) {
      tmpColor.setHex(0xe3c28d); // beach sand
    } else if (isRoadX || isRoadZ) {
      tmpColor.setHex(0x232732); // asphalt
    } else if (y > 4.2) {
      tmpColor.setHex(0x3a6b48); // hills grass
    } else {
      tmpColor.setHex(0x2e3545); // urban ground
    }
    colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Animated Gerstner-inspired ocean plane
  const oceanGeo = new THREE.PlaneGeometry(420, 420, 64, 64);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x082f49,
    emissiveIntensity: 0.35,
    roughness: 0.16,
    metalness: 0.65,
    transparent: true,
    opacity: 0.84,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = WATER_LEVEL;
  scene.add(ocean);

  return {
    terrain,
    ocean,
    update(t) {
      const oPos = oceanGeo.attributes.position;
      for (let i = 0; i < oPos.count; i++) {
        const ox = oPos.getX(i);
        const oz = oPos.getZ(i);
        oPos.setY(i, waterHeightAt(ox, oz, t) - WATER_LEVEL);
      }
      oPos.needsUpdate = true;
      oceanGeo.computeVertexNormals();
    },
  };
}
`;

  const cityAndPropsJs = `import * as THREE from 'three';
import { groundHeightAt, WATER_LEVEL } from './terrainAndOcean.js';

function createWindowTexture(accent) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 248; y += 20) {
    for (let x = 10; x < 118; x += 22) {
      const lit = Math.random() > 0.32;
      ctx.fillStyle = lit ? (Math.random() > 0.72 ? accent : '#fde68a') : '#1e293b';
      ctx.fillRect(x, y, 14, 12);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createCityAndProps(scene) {
  const colliders = [];
  const texA = createWindowTexture('${theme.accentHex}');
  const texB = createWindowTexture('${theme.secondaryHex}');
  const lamps = [];

  // City blocks with varied skyscrapers + neon trims
  const blockCoords = [-51, -17, 17];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const bx of blockCoords) {
    for (const bz of [-51, -17, 17, 51]) {
      const count = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < count; k++) {
        const w = 9 + rand() * 7;
        const d = 9 + rand() * 7;
        const h = 14 + rand() * 34;
        const px = bx + (rand() - 0.5) * 14;
        const pz = bz + (rand() - 0.5) * 14;
        const gy = groundHeightAt(px, pz);
        if (gy < WATER_LEVEL + 0.5) continue;

        const mat = new THREE.MeshStandardMaterial({
          map: (k + bx) % 2 === 0 ? texA : texB,
          roughness: 0.42,
          metalness: 0.35,
          emissive: new THREE.Color(k % 2 === 0 ? '${theme.accentHex}' : '${theme.secondaryHex}'),
          emissiveIntensity: 0.14,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(px, gy + h / 2, pz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        // Glowing rooftop neon strip
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35),
          new THREE.MeshBasicMaterial({ color: k % 2 === 0 ? '${theme.accentHex}' : '${theme.secondaryHex}' })
        );
        strip.position.set(px, gy + h + 0.15, pz);
        scene.add(strip);

        colliders.push({ x: px, z: pz, hw: w / 2 + 0.7, hd: d / 2 + 0.7 });
      }
    }
  }

  // Coastal palm trees along the beach boardwalk
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5335, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
  for (let z = -76; z <= 76; z += 16) {
    const px = 46 + (rand() - 0.5) * 6;
    const gy = groundHeightAt(px, z);
    if (gy < WATER_LEVEL + 0.2) continue;
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 8.5, 6), trunkMat);
    trunk.position.y = 4.25;
    palm.add(trunk);
    for (let j = 0; j < 6; j++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 3.8), leafMat);
      leaf.position.set(0, 8.4, 0);
      leaf.rotation.y = (j / 6) * Math.PI * 2;
      leaf.rotation.x = 0.42;
      leaf.translateZ(1.6);
      palm.add(leaf);
    }
    palm.position.set(px, gy, z);
    scene.add(palm);

    // Street lamp nearby
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.14, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7 })
    );
    pole.position.set(px - 5, groundHeightAt(px - 5, z) + 3, z);
    scene.add(pole);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 8, 8),
      new THREE.MeshBasicMaterial({ color: '${theme.secondaryHex}' })
    );
    bulb.position.set(px - 5, groundHeightAt(px - 5, z) + 6.1, z);
    scene.add(bulb);
    lamps.push(bulb);
  }

  // Pier / dock extending into the ocean
  const pier = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.8, 7),
    new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.85 })
  );
  pier.position.set(76, WATER_LEVEL + 1.3, 0);
  scene.add(pier);

  return { colliders, lamps };
}
`;

  const playerRigJs = `import * as THREE from 'three';

export function createPlayerRig(scene) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: '${theme.accentHex}', roughness: 0.45, metalness: 0.2 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.7 });

  const hips = new THREE.Group();
  hips.position.y = 1.0;
  root.add(hips);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.34), jacketMat);
  torso.position.y = 0.44;
  torso.castShadow = true;
  hips.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  head.position.y = 1.08;
  head.castShadow = true;
  hips.add(head);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.42, 0.72, 0);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), jacketMat);
  leftArm.position.y = -0.28;
  leftArmPivot.add(leftArm);
  hips.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.42, 0.72, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), jacketMat);
  rightArm.position.y = -0.28;
  rightArmPivot.add(rightArm);
  hips.add(rightArmPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, 0.05, 0);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.88, 0.24), bodyMat);
  leftLeg.position.y = -0.44;
  leftLegPivot.add(leftLeg);
  hips.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, 0.05, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.88, 0.24), bodyMat);
  rightLeg.position.y = -0.44;
  rightLegPivot.add(rightLeg);
  hips.add(rightLegPivot);

  scene.add(root);

  let animPhase = 0;
  return {
    root,
    animate(dt, speed, isSwimming, isGrounded) {
      if (isSwimming) {
        animPhase += dt * 5.2;
        hips.rotation.x = 1.15;
        hips.position.y = 0.65 + Math.sin(animPhase) * 0.08;
        leftArmPivot.rotation.x = -Math.sin(animPhase) * 1.1;
        rightArmPivot.rotation.x = Math.sin(animPhase) * 1.1;
        leftLegPivot.rotation.x = Math.sin(animPhase * 1.6) * 0.55;
        rightLegPivot.rotation.x = -Math.sin(animPhase * 1.6) * 0.55;
        return;
      }
      hips.rotation.x = THREE.MathUtils.lerp(hips.rotation.x, speed > 8 ? 0.14 : 0, dt * 8);
      if (!isGrounded) {
        leftLegPivot.rotation.x = -0.35;
        rightLegPivot.rotation.x = 0.28;
        leftArmPivot.rotation.x = -0.5;
        rightArmPivot.rotation.x = -0.5;
        return;
      }
      if (speed > 0.4) {
        animPhase += dt * (4 + speed * 0.72);
        const amp = Math.min(0.95, speed * 0.085);
        leftLegPivot.rotation.x = Math.sin(animPhase) * amp;
        rightLegPivot.rotation.x = -Math.sin(animPhase) * amp;
        leftArmPivot.rotation.x = -Math.sin(animPhase) * amp * 0.9;
        rightArmPivot.rotation.x = Math.sin(animPhase) * amp * 0.9;
        hips.position.y = 0.98 + Math.abs(Math.cos(animPhase)) * 0.09;
      } else {
        animPhase += dt * 2.2;
        hips.position.y = 0.98 + Math.sin(animPhase) * 0.03;
        leftLegPivot.rotation.x = THREE.MathUtils.lerp(leftLegPivot.rotation.x, 0, dt * 10);
        rightLegPivot.rotation.x = THREE.MathUtils.lerp(rightLegPivot.rotation.x, 0, dt * 10);
        leftArmPivot.rotation.x = Math.sin(animPhase) * 0.06;
        rightArmPivot.rotation.x = -Math.sin(animPhase) * 0.06;
      }
    },
  };
}
`;

  const vehiclesJs = `import * as THREE from 'three';

export function createSportsCar(scene, x = 8, z = 6) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '${theme.secondaryHex}',
    metalness: 0.78,
    roughness: 0.22,
  });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.85 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 4.9), bodyMat);
  chassis.position.y = 0.72;
  chassis.castShadow = true;
  root.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 2.3), cabinMat);
  cabin.position.set(0, 1.38, -0.2);
  root.add(cabin);

  // Neon underglow bar
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.08, 4.3),
    new THREE.MeshBasicMaterial({ color: '${theme.accentHex}' })
  );
  glow.position.y = 0.28;
  root.add(glow);

  // Headlights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (const sx of [-0.75, 0.75]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.12), hlMat);
    hl.position.set(sx, 0.78, 2.46);
    root.add(hl);
  }

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.34, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-1.18, 1.55], [1.18, 1.55], [-1.18, -1.55], [1.18, -1.55]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.44, wz);
    root.add(w);
    wheels.push(w);
  }

  root.position.set(x, 0, z);
  scene.add(root);

  return {
    root,
    wheels,
    speed: 0,
    heading: 0,
    spinWheels(dt) {
      for (const w of wheels) w.rotation.x += this.speed * dt * 0.9;
    },
  };
}
`;

  const missionsJs = `import * as THREE from 'three';
import { groundHeightAt } from './terrainAndOcean.js';

export const STORY_CHAPTERS = [
  { title: 'الفصل 1: الوصول إلى الساحل', x: 34, z: -12, reward: 500 },
  { title: 'الفصل 2: سباق الأضواء', x: -28, z: -38, reward: 900 },
  { title: 'الفصل 3: رصيف المحيط', x: 74, z: 0, reward: 1400 },
  { title: 'الفصل 4: مرتفعات المدينة', x: -58, z: 42, reward: 2200 },
  { title: 'الفصل 5: السيطرة الكاملة', x: 0, z: 0, reward: 5000 },
];

export function createMissionSystem(scene) {
  const beacon = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.28, 12, 32),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  ring.rotation.x = Math.PI / 2;
  beacon.add(ring);

  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 2.2, 26, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: '${theme.accentHex}', transparent: true, opacity: 0.28, side: THREE.DoubleSide })
  );
  pillar.position.y = 13;
  beacon.add(pillar);
  scene.add(beacon);

  let idx = 0;
  let cash = 0;

  function placeBeacon() {
    const ch = STORY_CHAPTERS[idx % STORY_CHAPTERS.length];
    beacon.position.set(ch.x, Math.max(0.2, groundHeightAt(ch.x, ch.z)) + 0.4, ch.z);
  }
  placeBeacon();

  return {
    getCurrent: () => STORY_CHAPTERS[idx % STORY_CHAPTERS.length],
    getIndex: () => idx,
    getCash: () => cash,
    update(dt, px, pz, onComplete) {
      ring.rotation.z += dt * 1.4;
      pillar.rotation.y += dt * 0.8;
      const ch = STORY_CHAPTERS[idx % STORY_CHAPTERS.length];
      if (Math.hypot(px - ch.x, pz - ch.z) < 5.5) {
        cash += ch.reward;
        idx += 1;
        placeBeacon();
        onComplete(ch, STORY_CHAPTERS[idx % STORY_CHAPTERS.length], cash, idx);
      }
    },
    getTargetPos: () => beacon.position,
  };
}
`;

  const audioJs = `let ctx = null;

function ensureCtx() {
  if (!ctx && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function playBeep(freq = 520, duration = 0.14, type = 'triangle', gainVal = 0.08) {
  const c = ensureCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime);
  g.gain.setValueAtTime(gainVal, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start();
  osc.stop(c.currentTime + duration);
}

export function playMissionFanfare() {
  playBeep(523, 0.14, 'triangle', 0.1);
  setTimeout(() => playBeep(659, 0.14, 'triangle', 0.1), 110);
  setTimeout(() => playBeep(784, 0.28, 'sine', 0.12), 220);
}
`;

  const mainJs = `import * as THREE from 'three';
import { createTerrainAndOcean, groundHeightAt, waterHeightAt, WATER_LEVEL } from './world/terrainAndOcean.js';
import { createCityAndProps } from './world/cityAndProps.js';
import { createPlayerRig } from './entities/playerRig.js';
import { createSportsCar } from './entities/vehicles.js';
import { createMissionSystem } from './systems/missions.js';
import { playBeep, playMissionFanfare } from './systems/audio.js';

const GAME_TITLE = ${titleJson};
const THEME_LABEL = ${themeLabelJson};

document.getElementById('hud-title').textContent = GAME_TITLE;
document.getElementById('ov-title').textContent = GAME_TITLE;
document.getElementById('ov-sub').textContent =
  THEME_LABEL + ' — عالم مفتوح كامل مع مدينة مضاءة، بحر بأمواج حية، سيارة قابلة للقيادة، أنيميشن واقعي للشخصية وقصة من 5 فصول.';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color('${theme.skyTop}');
scene.fog = new THREE.FogExp2(${theme.fogHex}, 0.0068);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 500);
const sunLight = new THREE.DirectionalLight(0xffeedd, 1.5);
sunLight.position.set(60, 90, 40);
sunLight.castShadow = true;
scene.add(sunLight);
const hemi = new THREE.HemisphereLight('${theme.skyHorizon}', 0x1e293b, 0.85);
scene.add(hemi);

const world = createTerrainAndOcean(scene);
const { colliders } = createCityAndProps(scene);
const player = createPlayerRig(scene);
const car = createSportsCar(scene, 8, 6);
const missions = createMissionSystem(scene);

player.root.position.set(0, groundHeightAt(0, 0), 0);
car.root.position.y = groundHeightAt(car.root.position.x, car.root.position.z);

let started = false;
let inCar = false;
let isNight = ${theme.mode === 'vice_neon' || theme.mode === 'tactical_night' ? 'true' : 'false'};
let yaw = 0;
let velY = 0;
let boost = 100;
let isGrounded = true;

const keys = new Set();
const bannerEl = document.getElementById('banner');
function showBanner(text) {
  bannerEl.textContent = text;
  bannerEl.style.opacity = '1';
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => { bannerEl.style.opacity = '0'; }, 3000);
}

function setDayNight(night) {
  isNight = night;
  scene.background = new THREE.Color(night ? '${theme.skyTop}' : '#3b82f6');
  sunLight.intensity = night ? 0.65 : 1.85;
  hemi.intensity = night ? 0.55 : 1.1;
}
setDayNight(isNight);

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyN') {
    setDayNight(!isNight);
    showBanner(isNight ? 'الوضع الليلي' : 'وضع النهار');
  }
  if (e.code === 'KeyE' && started) {
    if (inCar) {
      inCar = false;
      player.root.visible = true;
      player.root.position.set(car.root.position.x + 2.4, car.root.position.y + 0.2, car.root.position.z);
      playBeep(340, 0.08);
      showBanner('نزلت من السيارة');
    } else if (player.root.position.distanceTo(car.root.position) < 6.5) {
      inCar = true;
      player.root.visible = false;
      playBeep(480, 0.1);
      showBanner('ركبت السيارة — اضغط Shift للنيترو!');
    }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

document.querySelectorAll('.tbtn').forEach((btn) => {
  const code = btn.getAttribute('data-key');
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    keys.add(code);
    if (code === 'KeyE') {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    }
  });
  btn.addEventListener('pointerup', () => keys.delete(code));
  btn.addEventListener('pointercancel', () => keys.delete(code));
  btn.addEventListener('pointerleave', () => keys.delete(code));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

document.getElementById('start-btn').addEventListener('click', () => {
  started = true;
  document.getElementById('overlay').style.display = 'none';
  playMissionFanfare();
  showBanner('توجه إلى الشعاع الذهبي لإكمال: ' + missions.getCurrent().title);
});

function resolveCollision(pos) {
  for (const c of colliders) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    if (Math.abs(dx) < c.hw && Math.abs(dz) < c.hd) {
      if (c.hw - Math.abs(dx) < c.hd - Math.abs(dz)) {
        pos.x = c.x + Math.sign(dx || 1) * c.hw;
      } else {
        pos.z = c.z + Math.sign(dz || 1) * c.hd;
      }
    }
  }
  pos.x = Math.max(-145, Math.min(145, pos.x));
  pos.z = Math.max(-145, Math.min(145, pos.z));
}

const minimapCtx = document.getElementById('minimap').getContext('2d');
function drawMinimap(px, pz) {
  const ctx = minimapCtx;
  ctx.clearRect(0, 0, 96, 96);
  ctx.fillStyle = 'rgba(14,165,233,0.22)';
  ctx.fillRect(68, 0, 28, 96);
  const tPos = missions.getTargetPos();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(48 + tPos.x * 0.3, 48 + tPos.z * 0.3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(48 + car.root.position.x * 0.3, 48 + car.root.position.z * 0.3, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(48 + px * 0.3, 48 + pz * 0.3, 3.8, 0, Math.PI * 2);
  ctx.fill();
}

const clock = new THREE.Clock();
let elapsed = 0;

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  world.update(elapsed);

  let activePos = player.root.position;
  let speedKmh = 0;

  if (started) {
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const turn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

    if (inCar) {
      const accel = fwd * (sprint && boost > 5 ? 36 : 22);
      car.speed = THREE.MathUtils.lerp(car.speed, accel, dt * 2.2);
      if (sprint && Math.abs(fwd) > 0 && boost > 5) boost = Math.max(0, boost - dt * 24);
      else boost = Math.min(100, boost + dt * 12);
      if (Math.abs(car.speed) > 0.4) {
        car.heading += turn * dt * 2.4 * Math.sign(car.speed);
      }
      car.root.position.x += Math.sin(car.heading) * car.speed * dt;
      car.root.position.z += Math.cos(car.heading) * car.speed * dt;
      resolveCollision(car.root.position);
      const gy = Math.max(WATER_LEVEL + 0.1, groundHeightAt(car.root.position.x, car.root.position.z));
      car.root.position.y = gy;
      car.root.rotation.y = car.heading;
      car.spinWheels(dt);
      yaw = car.heading;
      activePos = car.root.position;
      speedKmh = Math.round(Math.abs(car.speed) * 4.2);
    } else {
      yaw += turn * dt * 2.6;
      const moveSpeed = fwd !== 0 ? (sprint && boost > 4 ? 14.5 : 8.5) : 0;
      if (sprint && fwd !== 0 && boost > 4) boost = Math.max(0, boost - dt * 18);
      else boost = Math.min(100, boost + dt * 14);
      player.root.position.x += Math.sin(yaw) * fwd * moveSpeed * dt;
      player.root.position.z += Math.cos(yaw) * fwd * moveSpeed * dt;
      resolveCollision(player.root.position);

      const gy = groundHeightAt(player.root.position.x, player.root.position.z);
      const wy = waterHeightAt(player.root.position.x, player.root.position.z, elapsed);
      const isSwimming = gy < wy - 0.6;
      if (isSwimming) {
        player.root.position.y = wy - 0.35;
        velY = 0;
        isGrounded = false;
      } else {
        if (keys.has('Space') && isGrounded) {
          velY = 9.5;
          isGrounded = false;
          playBeep(260, 0.08);
        }
        velY -= 24 * dt;
        player.root.position.y += velY * dt;
        if (player.root.position.y <= gy) {
          player.root.position.y = gy;
          velY = 0;
          isGrounded = true;
        }
      }
      player.root.rotation.y = yaw;
      player.animate(dt, Math.abs(fwd) * moveSpeed, isSwimming, isGrounded);
      activePos = player.root.position;
      speedKmh = Math.round(Math.abs(fwd) * moveSpeed * 2.1);
    }

    missions.update(dt, activePos.x, activePos.z, (done, next, cash) => {
      playMissionFanfare();
      showBanner('أنجزت: ' + done.title + ' (+$' + done.reward + ') — التالي: ' + next.title);
      document.getElementById('hud-cash').textContent = String(cash);
      document.getElementById('hud-mission').textContent = next.title;
    });

    document.getElementById('hud-mode').textContent = inCar ? 'قيادة' : 'سير';
    document.getElementById('hud-speed').textContent = String(speedKmh);
    document.getElementById('boost-bar').style.width = Math.round(boost) + '%';
    document.getElementById('hud-mission').textContent = missions.getCurrent().title;
    drawMinimap(activePos.x, activePos.z);
  }

  // Smooth third-person chase camera
  const camDist = inCar ? 13 : 9.5;
  const camHeight = inCar ? 5.6 : 4.8;
  const desiredCam = new THREE.Vector3(
    activePos.x - Math.sin(yaw) * camDist,
    activePos.y + camHeight,
    activePos.z - Math.cos(yaw) * camDist
  );
  camera.position.lerp(desiredCam, Math.min(1, dt * 6));
  camera.lookAt(activePos.x, activePos.y + 1.8, activePos.z);
  renderer.render(scene, camera);
}
tick();
`;

  const engineConfigJson = JSON.stringify(
    {
      title,
      engineStyle: params.engineStyle || 'threejs_modular_openworld',
      mode: theme.mode,
      worldStreaming: {
        supportedMaxGB: 200,
        chunkSizeMeters: 128,
        lodLevels: ['LOD0', 'LOD1', 'LOD2', 'HLOD'],
      },
      features: [
        'Procedural Terrain & Gerstner Ocean',
        'Articulated Player Rig (Walk/Run/Jump/Swim)',
        'Drivable Sports Car with Underglow & Boost',
        'Neon City Blocks & Coastal Palms',
        '5-Chapter Story Mission Beacons & Minimap',
        'Day/Night Toggle + WebAudio + Mobile Touch Controls',
      ],
    },
    null,
    2
  );

  return {
    title,
    slug,
    entryFile: 'index.html',
    engineStyle: params.engineStyle || 'threejs_modular_openworld',
    summary: `${theme.labelAr} — لعبة 3D متعددة الملفات قابلة للعب مباشرة مع مدينة واقعية، بحر بأمواج، سيارة قابلة للقيادة، أنيميشن للشخصية وقصة من 5 فصول.`,
    controls: 'WASD/Arrows للحركة والقيادة، Shift جري/نيترو، Space قفز، E ركوب/نزول السيارة، N ليل/نهار.',
    files: [
      { path: 'index.html', content: indexHtml },
      { path: 'src/main.js', content: mainJs },
      { path: 'src/world/terrainAndOcean.js', content: terrainAndOceanJs },
      { path: 'src/world/cityAndProps.js', content: cityAndPropsJs },
      { path: 'src/entities/playerRig.js', content: playerRigJs },
      { path: 'src/entities/vehicles.js', content: vehiclesJs },
      { path: 'src/systems/missions.js', content: missionsJs },
      { path: 'src/systems/audio.js', content: audioJs },
      { path: 'engine_config.json', content: engineConfigJson },
    ],
  };
}
