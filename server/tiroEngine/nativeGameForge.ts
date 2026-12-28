import { runUnifiedAi } from '../aiCascade.ts';
import {
  buildDownloadableArtifact,
  createForgedProjectRecord,
  sanitizeFilenameSlug,
  type ForgeKind,
  type ForgedProject,
  type ForgeVirtualFile,
} from '../discordForge.ts';
import { generateTexturePackAssets, generateWavAudioPack } from './assetGenerators.ts';
import { buildTiroEngineHeaderCpp, buildTiroMainCpp } from './engineCoreCpp.ts';
import { compileWin32OpenGlExe } from './win32Compiler.ts';

interface NativeGameDesignPlan {
  title: string;
  slug: string;
  summary: string;
  controls: string;
  theme: 'open_world_city' | 'dust_fps' | 'scifi' | 'dark_dungeon' | 'outdoor' | 'arcade';
  primaryHex: string;
  accentHex: string;
  skyHex: string;
  fogHex: string;
  startCash: number;
  enemyCount: number;
  allyCount: number;
  playerSpawn: [number, number, number];
  bombSiteA: [number, number, number];
  bombSiteB: [number, number, number];
  waypoints: Array<[number, number, number]>;
  blocks: Array<{
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    tex: string;
    solid: boolean;
    hex?: string;
  }>;
  weapons: Array<{
    name: string;
    price: number;
    damage: number;
    headMult: number;
    fireDelay: number;
    magSize: number;
    reserveMax: number;
    spread: number;
    range: number;
    isSniper: boolean;
    isMelee: boolean;
    hex: string;
  }>;
}

const NATIVE_GAME_PLAN_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    slug: { type: 'string' },
    summary: { type: 'string' },
    controls: { type: 'string' },
    theme: { type: 'string', enum: ['open_world_city', 'dust_fps', 'scifi', 'dark_dungeon', 'outdoor', 'arcade'] },
    primaryHex: { type: 'string' },
    accentHex: { type: 'string' },
    skyHex: { type: 'string' },
    fogHex: { type: 'string' },
    startCash: { type: 'number' },
    enemyCount: { type: 'number' },
    allyCount: { type: 'number' },
    playerSpawn: { type: 'array', items: { type: 'number' } },
    bombSiteA: { type: 'array', items: { type: 'number' } },
    bombSiteB: { type: 'array', items: { type: 'number' } },
    waypoints: {
      type: 'array',
      items: { type: 'array', items: { type: 'number' } },
    },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
          w: { type: 'number' },
          h: { type: 'number' },
          d: { type: 'number' },
          tex: {
            type: 'string',
            enum: [
              'wall',
              'crate',
              'floor',
              'door',
              'bombsite_a',
              'bombsite_b',
              'asphalt',
              'sidewalk',
              'building',
              'tree_palm',
              'car_body',
              'wheel',
              'police',
            ],
          },
          solid: { type: 'boolean' },
          hex: { type: 'string' },
        },
        required: ['x', 'y', 'z', 'w', 'h', 'd', 'tex', 'solid'],
      },
    },
    weapons: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          price: { type: 'number' },
          damage: { type: 'number' },
          headMult: { type: 'number' },
          fireDelay: { type: 'number' },
          magSize: { type: 'number' },
          reserveMax: { type: 'number' },
          spread: { type: 'number' },
          range: { type: 'number' },
          isSniper: { type: 'boolean' },
          isMelee: { type: 'boolean' },
          hex: { type: 'string' },
        },
        required: ['name', 'price', 'damage', 'headMult', 'fireDelay', 'magSize', 'reserveMax', 'spread', 'range', 'isSniper', 'isMelee'],
      },
    },
  },
  required: ['title', 'slug', 'summary', 'controls', 'theme', 'blocks', 'weapons', 'waypoints'],
};

function parseHexToRgbTriple(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return fallback;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function defaultDust16Plan(titleOverride?: string): NativeGameDesignPlan {
  return {
    title: titleOverride || 'TIRO Tactical Ops 1.6',
    slug: 'tiro_tactical_ops_16',
    summary: 'لعبة تصويب تكتيكية ثلاثية الأبعاد مستقلة تعمل بملف exe وتكتشرز ومؤثرات صوتية حقيقية بدون localhost.',
    controls: 'WASD: الحركة | Mouse: التصويب والإطلاق | Right Click: سكوب القناص | B: قائمة الشراء | 1-5: تغيير السلاح | R: تعبئة | E: زرع القنبلة | Tab: النقاط | ESC: إيقاف مؤقت',
    theme: 'dust_fps',
    primaryHex: '#c8ad7f',
    accentHex: '#84653d',
    skyHex: '#82a9c9',
    fogHex: '#cbb896',
    startCash: 800,
    enemyCount: 5,
    allyCount: 2,
    playerSpawn: [0, 1.75, 36],
    bombSiteA: [26, 0.2, -26],
    bombSiteB: [-26, 0.2, -24],
    waypoints: [
      [0, 1, -34],
      [-22, 1, -24],
      [24, 1, -24],
      [0, 1, 0],
      [-18, 1, 8],
      [18, 1, 8],
      [0, 1, 24],
    ],
    blocks: [
      // Perimeter walls (-48..48)
      { x: 0, y: 4, z: -48, w: 96, h: 8, d: 2, tex: 'wall', solid: true },
      { x: 0, y: 4, z: 48, w: 96, h: 8, d: 2, tex: 'wall', solid: true },
      { x: -48, y: 4, z: 0, w: 2, h: 8, d: 96, tex: 'wall', solid: true },
      { x: 48, y: 4, z: 0, w: 2, h: 8, d: 96, tex: 'wall', solid: true },
      // Mid double doors + corridor walls
      { x: -11, y: 3.5, z: -2, w: 12, h: 7, d: 2.5, tex: 'wall', solid: true },
      { x: 11, y: 3.5, z: -2, w: 12, h: 7, d: 2.5, tex: 'wall', solid: true },
      { x: -3.2, y: 2.6, z: -2, w: 2.6, h: 5.2, d: 0.6, tex: 'door', solid: true },
      { x: 3.2, y: 2.6, z: -2, w: 2.6, h: 5.2, d: 0.6, tex: 'door', solid: true },
      // A-Long lane & Bombsite A crates
      { x: 20, y: 3, z: -18, w: 2, h: 6, d: 24, tex: 'wall', solid: true },
      { x: 30, y: 1.5, z: -29, w: 3, h: 3, d: 3, tex: 'crate', solid: true },
      { x: 24, y: 1.2, z: -21, w: 2.4, h: 2.4, d: 2.4, tex: 'crate', solid: true },
      { x: 24, y: 3.4, z: -21, w: 2.2, h: 2.0, d: 2.2, tex: 'crate', solid: true },
      { x: 33, y: 1.4, z: -16, w: 2.8, h: 2.8, d: 2.8, tex: 'crate', solid: true },
      // B-Site tunnels & cover crates
      { x: -20, y: 3, z: -16, w: 2, h: 6, d: 22, tex: 'wall', solid: true },
      { x: -31, y: 1.5, z: -28, w: 3, h: 3, d: 3, tex: 'crate', solid: true },
      { x: -23, y: 1.2, z: -20, w: 2.4, h: 2.4, d: 2.4, tex: 'crate', solid: true },
      { x: -34, y: 1.6, z: -12, w: 3, h: 3.2, d: 2.5, tex: 'crate', solid: true },
      // Mid & Spawn cover crates
      { x: -6, y: 1.1, z: 14, w: 2.5, h: 2.2, d: 2.5, tex: 'crate', solid: true },
      { x: 7, y: 1.3, z: 18, w: 2.8, h: 2.6, d: 2.8, tex: 'crate', solid: true },
      { x: 0, y: 1.0, z: 27, w: 4, h: 2.0, d: 2, tex: 'crate', solid: true },
      { x: -12, y: 1.2, z: -32, w: 3.2, h: 2.4, d: 2.2, tex: 'crate', solid: true },
      { x: 12, y: 1.2, z: -32, w: 3.2, h: 2.4, d: 2.2, tex: 'crate', solid: true },
    ],
    weapons: [
      { name: 'Knife', price: 0, damage: 55, headMult: 1.6, fireDelay: 0.42, magSize: 1, reserveMax: 0, spread: 0.0, range: 3.2, isSniper: false, isMelee: true, hex: '#9ea5b0' },
      { name: 'USP-S', price: 0, damage: 28, headMult: 3.2, fireDelay: 0.20, magSize: 12, reserveMax: 48, spread: 0.011, range: 120, isSniper: false, isMelee: false, hex: '#3b424d' },
      { name: 'AK-47', price: 2700, damage: 36, headMult: 3.8, fireDelay: 0.10, magSize: 30, reserveMax: 90, spread: 0.018, range: 150, isSniper: false, isMelee: false, hex: '#7a4b28' },
      { name: 'M4A1', price: 3100, damage: 32, headMult: 3.5, fireDelay: 0.09, magSize: 30, reserveMax: 90, spread: 0.012, range: 150, isSniper: false, isMelee: false, hex: '#2e343d' },
      { name: 'AWP', price: 4750, damage: 115, headMult: 2.5, fireDelay: 1.15, magSize: 10, reserveMax: 30, spread: 0.002, range: 240, isSniper: true, isMelee: false, hex: '#2b5532' },
    ],
  };
}

function defaultOpenWorldGtaPlan(titleOverride?: string): NativeGameDesignPlan {
  return {
    title: titleOverride || 'Grand City: San Andreas 3D',
    slug: 'grand_city_san_andreas',
    summary: 'لعبة عالم مفتوح ثلاثية الأبعاد بأسلوب GTA San Andreas الكلاسيكي: قيادة سيارات، تضاريس وشوارع، قصة ومهمات عملاقة، وأسلحة ومطاردات.',
    controls: 'WASD: الحركة والقيادة | F/E: ركوب/نزول السيارة | H: بوق السيارة | Space: فرملة يد / قفز | Mouse: تصويب وإطلاق | 1-5: تبديل الأسلحة | Tab: الإحصائيات',
    theme: 'open_world_city',
    primaryHex: '#1e2229',
    accentHex: '#d4af37',
    skyHex: '#7eb6d9',
    fogHex: '#b2c8d8',
    startCash: 1500,
    enemyCount: 6,
    allyCount: 3,
    playerSpawn: [0, 1.75, 28],
    bombSiteA: [26, 0.2, -26],
    bombSiteB: [-24, 0.2, 14],
    waypoints: [
      [0, 1, 24],
      [18, 1, 14],
      [24, 1, -12],
      [0, 1, -26],
      [-22, 1, -18],
      [-18, 1, 12],
    ],
    blocks: [
      // Main 4-Lane City Avenue & Intersections (Asphalt Roads)
      { x: 0, y: 0.01, z: 0, w: 14, h: 0.02, d: 96, tex: 'asphalt', solid: false },
      { x: 0, y: 0.01, z: 0, w: 96, h: 0.02, d: 14, tex: 'asphalt', solid: false },
      // Pedestrian Sidewalks with Curbs
      { x: -9, y: 0.12, z: 0, w: 4, h: 0.24, d: 96, tex: 'sidewalk', solid: false },
      { x: 9, y: 0.12, z: 0, w: 4, h: 0.24, d: 96, tex: 'sidewalk', solid: false },
      { x: 0, y: 0.12, z: -9, w: 96, h: 0.24, d: 4, tex: 'sidewalk', solid: false },
      { x: 0, y: 0.12, z: 9, w: 96, h: 0.24, d: 4, tex: 'sidewalk', solid: false },
      // City Buildings & Tenements (Downtown & Ghetto)
      { x: 26, y: 12, z: 26, w: 22, h: 24, d: 22, tex: 'building', solid: true },
      { x: -26, y: 9, z: 26, w: 22, h: 18, d: 22, tex: 'building', solid: true },
      { x: -26, y: 14, z: -26, w: 22, h: 28, d: 22, tex: 'building', solid: true },
      { x: 26, y: 8, z: -26, w: 22, h: 16, d: 22, tex: 'building', solid: true },
      // Safehouse & Garage
      { x: -16, y: 3.5, z: 18, w: 10, h: 7, d: 8, tex: 'wall', solid: true },
      { x: -16, y: 2.2, z: 13.8, w: 4.5, h: 4.4, d: 0.5, tex: 'door', solid: true },
      // West Coast Boulevard Palm Trees
      { x: -10, y: 4, z: 20, w: 1.0, h: 8, d: 1.0, tex: 'tree_palm', solid: true },
      { x: -10, y: 4, z: -20, w: 1.0, h: 8, d: 1.0, tex: 'tree_palm', solid: true },
      { x: 10, y: 4, z: 20, w: 1.0, h: 8, d: 1.0, tex: 'tree_palm', solid: true },
      { x: 10, y: 4, z: -20, w: 1.0, h: 8, d: 1.0, tex: 'tree_palm', solid: true },
      // Perimeter boundaries
      { x: 0, y: 5, z: -50, w: 100, h: 10, d: 2, tex: 'wall', solid: true },
      { x: 0, y: 5, z: 50, w: 100, h: 10, d: 2, tex: 'wall', solid: true },
      { x: -50, y: 5, z: 0, w: 2, h: 10, d: 100, tex: 'wall', solid: true },
      { x: 50, y: 5, z: 0, w: 2, h: 10, d: 100, tex: 'wall', solid: true },
    ],
    weapons: [
      { name: 'Baseball Bat', price: 0, damage: 45, headMult: 1.8, fireDelay: 0.45, magSize: 1, reserveMax: 0, spread: 0.0, range: 3.2, isSniper: false, isMelee: true, hex: '#c49558' },
      { name: 'Pistol 9mm', price: 300, damage: 32, headMult: 2.8, fireDelay: 0.18, magSize: 15, reserveMax: 60, spread: 0.012, range: 120, isSniper: false, isMelee: false, hex: '#2b2d30' },
      { name: 'Micro SMG', price: 1200, damage: 24, headMult: 2.5, fireDelay: 0.08, magSize: 30, reserveMax: 120, spread: 0.022, range: 110, isSniper: false, isMelee: false, hex: '#3a3f45' },
      { name: 'AK-47', price: 2500, damage: 38, headMult: 3.5, fireDelay: 0.11, magSize: 30, reserveMax: 90, spread: 0.016, range: 160, isSniper: false, isMelee: false, hex: '#7a4522' },
      { name: 'Sniper Rifle', price: 4200, damage: 120, headMult: 2.6, fireDelay: 1.2, magSize: 10, reserveMax: 30, spread: 0.002, range: 250, isSniper: true, isMelee: false, hex: '#243026' },
    ],
  };
}

function buildCustomGameRulesHpp(plan: NativeGameDesignPlan): string {
  const [skyR, skyG, skyB] = parseHexToRgbTriple(plan.skyHex, [0.52, 0.68, 0.84]);
  const [fogR, fogG, fogB] = parseHexToRgbTriple(plan.fogHex, [0.78, 0.71, 0.58]);
  const safeTitle = plan.title.replace(/["\\\r\n]/g, ' ');
  const spawn = plan.playerSpawn?.length === 3 ? plan.playerSpawn : [0, 1.75, 36];
  const siteA = plan.bombSiteA?.length === 3 ? plan.bombSiteA : [26, 0.2, -26];
  const siteB = plan.bombSiteB?.length === 3 ? plan.bombSiteB : [-26, 0.2, -24];

  const weaponLines = plan.weapons.slice(0, 5).map((w) => {
    const [wr, wg, wb] = parseHexToRgbTriple(w.hex, [0.3, 0.32, 0.36]);
    const wName = w.name.replace(/["\\\r\n]/g, ' ');
    return `    weapons.push_back({"${wName}", ${Math.round(w.price)}, ${Number(w.damage).toFixed(1)}f, ${Number(w.headMult).toFixed(1)}f, ${Number(w.fireDelay).toFixed(3)}f, ${Math.max(1, Math.round(w.magSize))}, ${Math.max(0, Math.round(w.reserveMax))}, ${Number(w.spread).toFixed(4)}f, ${Number(w.range).toFixed(1)}f, ${w.isSniper ? 'true' : 'false'}, ${w.isMelee ? 'true' : 'false'}, ${wr.toFixed(2)}f, ${wg.toFixed(2)}f, ${wb.toFixed(2)}f});`;
  });

  return `#pragma once
#include "tiro_engine.hpp"

namespace tiro_custom {

inline void configureEngine(
    tiro::EngineConfig& cfg,
    std::vector<tiro::WeaponDef>& weapons,
    std::vector<tiro::WorldBlock>& /*world*/,
    std::vector<tiro::Vec3>& /*waypoints*/
) {
    cfg.title = "${safeTitle}";
    cfg.skyR = ${skyR.toFixed(3)}f;
    cfg.skyG = ${skyG.toFixed(3)}f;
    cfg.skyB = ${skyB.toFixed(3)}f;
    cfg.fogR = ${fogR.toFixed(3)}f;
    cfg.fogG = ${fogG.toFixed(3)}f;
    cfg.fogB = ${fogB.toFixed(3)}f;
    cfg.playerSpawn = {${spawn[0].toFixed(2)}f, ${spawn[1].toFixed(2)}f, ${spawn[2].toFixed(2)}f};
    cfg.bombSiteA = {${siteA[0].toFixed(2)}f, ${siteA[1].toFixed(2)}f, ${siteA[2].toFixed(2)}f};
    cfg.bombSiteB = {${siteB[0].toFixed(2)}f, ${siteB[1].toFixed(2)}f, ${siteB[2].toFixed(2)}f};
    cfg.startCash = ${Math.max(0, Math.round(plan.startCash || 800))};
    cfg.enemyCount = ${Math.max(1, Math.min(12, Math.round(plan.enemyCount || 5)))};
    cfg.allyCount = ${Math.max(0, Math.min(6, Math.round(plan.allyCount ?? 2)))};

    weapons.clear();
${weaponLines.join('\n')}
}

inline void onTick(float /*dt*/, float /*hp*/, int /*cash*/, int /*kills*/) {
    // Custom per-game runtime rules hook
}

} // namespace tiro_custom
`;
}

function buildWorldCfgText(plan: NativeGameDesignPlan): string {
  const spawn = plan.playerSpawn?.length === 3 ? plan.playerSpawn : [0, 1.75, 36];
  const siteA = plan.bombSiteA?.length === 3 ? plan.bombSiteA : [26, 0.2, -26];
  const siteB = plan.bombSiteB?.length === 3 ? plan.bombSiteB : [-26, 0.2, -24];

  const lines: string[] = [
    `# TIRO-Forge Engine World Map Configuration (${plan.title})`,
    `SPAWN ${spawn[0]} ${spawn[1]} ${spawn[2]}`,
    `SITE_A ${siteA[0]} ${siteA[1]} ${siteA[2]}`,
    `SITE_B ${siteB[0]} ${siteB[1]} ${siteB[2]}`,
    '',
  ];
  for (const wp of plan.waypoints) {
    if (wp.length >= 3) lines.push(`WAYPOINT ${wp[0]} ${wp[1]} ${wp[2]}`);
  }
  lines.push('');
  for (const b of plan.blocks) {
    lines.push(
      `BLOCK ${b.x} ${b.y} ${b.z} ${b.w} ${b.h} ${b.d} ${b.tex || 'wall'} ${b.solid ? 1 : 0} ${b.hex || '#ffffff'}`
    );
  }
  return lines.join('\n') + '\n';
}

export async function forgeNativeExeGame(params: {
  prompt: string;
  kind: ForgeKind;
  reservedProjectId: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  appBaseUrl: string;
  onProgress?: (
    status: 'planning' | 'building' | 'packaging',
    note: string,
    extra?: { title?: string; fileCount?: number }
  ) => void;
}): Promise<{
  ok: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  exeBuffer?: Buffer;
  exeFilename?: string;
  downloadUrl?: string;
  error?: string;
}> {
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  params.onProgress?.('planning', 'تصميم خريطة اللعبة والأسلحة والتكتشرز على محرك TIRO...');

  const isOpenWorld = /(?:عالم\s*مفتوح|open[\s-]*world|gta|san\s*andreas|جراند|قراند|سيارات|قيادة|تضاريس|شوارع|مدينة|مدن|قصة)/i.test(params.prompt);
  let plan: NativeGameDesignPlan = isOpenWorld ? defaultOpenWorldGtaPlan() : defaultDust16Plan();
  try {
    const aiRes = await runUnifiedAi({
      startGeminiModel: 'gemini-4-hydrogen',
      thinking_level: 'medium',
      system_instruction: `You are TIRO Native Game Engine Architect.
Design a complete 3D game specification for TIRO-Forge Win32 OpenGL Engine (runs directly via native .exe + PNG/TGA textures + WAV sounds — ZERO localhost, ZERO browser!).

DESIGN RULES:
1. If the request is for an open world or GTA-style game, set theme: 'open_world_city', use open-world textures ('asphalt' for roads, 'sidewalk' for pedestrian paths, 'building' for tenements/skyscrapers, 'tree_palm' for palm trees, 'door' for garage/safehouse, 'car_body' for cars), layout roads & sidewalks with buildings and safehouse, and provide street weapons (Baseball Bat, Pistol 9mm, Micro SMG, AK-47, Sniper).
2. If tactical shooter / arena, build a rich arena (X: -48..48, Z: -48..48) with walls, crates, mid corridors, doors, Bombsites A & B.
3. Provide 5 balanced weapons in \`weapons\` (slot 1 melee/knife/bat, slot 2 pistol/9mm, slots 3-5 rifles/SMGs/sniper with \`isSniper: true\`).
4. Choose cohesive hex colors matching the requested theme (e.g. GTA city asphalt/gold, CS 1.6 sandstone desert, night ops dark blue, sci-fi metallic).
5. Write \`title\`, \`summary\`, and \`controls\` cleanly (matching user's language for summary/controls, ASCII-friendly \`title\` and \`slug\` for Windows .exe naming).`,
      input: `Build a real standalone .exe game matching this request:\n${params.prompt}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: NATIVE_GAME_PLAN_SCHEMA,
      },
      timeoutMs: 75_000,
    });

    let raw = (aiRes.output_text || '').trim();
    const f = raw.indexOf('{');
    const l = raw.lastIndexOf('}');
    if (f >= 0 && l > f) raw = raw.slice(f, l + 1);
    const parsed = JSON.parse(raw) as Partial<NativeGameDesignPlan>;
    if (Array.isArray(parsed.blocks) && parsed.blocks.length >= 8 && Array.isArray(parsed.weapons) && parsed.weapons.length >= 3) {
      const defaultPlan = isOpenWorld
        ? defaultOpenWorldGtaPlan(typeof parsed.title === 'string' ? parsed.title : undefined)
        : defaultDust16Plan(typeof parsed.title === 'string' ? parsed.title : undefined);
      plan = {
        ...defaultPlan,
        ...parsed,
        slug: sanitizeFilenameSlug(String(parsed.slug || parsed.title || 'tiro_game'), 'tiro_game'),
        playerSpawn: Array.isArray(parsed.playerSpawn) && parsed.playerSpawn.length === 3 ? (parsed.playerSpawn as [number, number, number]) : defaultPlan.playerSpawn,
        bombSiteA: Array.isArray(parsed.bombSiteA) && parsed.bombSiteA.length === 3 ? (parsed.bombSiteA as [number, number, number]) : defaultPlan.bombSiteA,
        bombSiteB: Array.isArray(parsed.bombSiteB) && parsed.bombSiteB.length === 3 ? (parsed.bombSiteB as [number, number, number]) : defaultPlan.bombSiteB,
        waypoints: Array.isArray(parsed.waypoints) && parsed.waypoints.length >= 3 ? parsed.waypoints : defaultPlan.waypoints,
      };
    }
  } catch {
    // Fallback cleanly to built-in plan if model fails
  }

  params.onProgress?.(
    'building',
    `توليد التكتشرز (PNG/TGA) والأصوات (WAV) وترجمة محرك C++ إلى ${plan.slug}.exe...`,
    { title: plan.title }
  );

  const [textures, audioPack] = await Promise.all([
    generateTexturePackAssets({
      primaryHex: plan.primaryHex,
      accentHex: plan.accentHex,
      skyHex: plan.skyHex,
      theme: plan.theme,
    }),
    Promise.resolve(generateWavAudioPack()),
  ]);

  const engineHeader = buildTiroEngineHeaderCpp();
  const rulesHeader = buildCustomGameRulesHpp(plan);
  const mainCpp = buildTiroMainCpp();
  const worldCfg = buildWorldCfgText(plan);

  const exeFilename = `${plan.slug}.exe`;
  const compileResult = await compileWin32OpenGlExe({
    sourceFiles: [
      { path: 'src/tiro_engine.hpp', content: engineHeader },
      { path: 'src/game_rules.hpp', content: rulesHeader },
      { path: 'src/main.cpp', content: mainCpp },
    ],
    entryCppPath: 'src/main.cpp',
    exeFilename,
  });

  if (!compileResult.ok || !compileResult.exeBuffer) {
    return {
      ok: false,
      error: `فشل بناء ملف التشغيل ${exeFilename}: ${compileResult.compilerError || 'Compile failure'}`,
    };
  }

  params.onProgress?.('packaging', 'تغليف ملفات اللعبة والتكتشرز والأصوات مع ملف exe...');

  const readmeText = `# ${plan.title} (TIRO-Forge Native Windows Edition)

${plan.summary}

## تشغيل اللعبة الحقيقية (بدون localhost أو متصفح!)
1. فك الضغط عن مجلد اللعبة الكامل.
2. افتح ملف \`${exeFilename}\` مباشرة بنقرتين (Double-Click).
3. تأكد من بقاء مجلدات \`assets/\` و \`data/\` بجانب ملف \`${exeFilename}\` حتى تعمل التكتشرز والأصوات والخرائط.

## التحكم (Controls)
${plan.controls}

## محتويات المشروع
- \`${exeFilename}\`: محرك اللعبة المترجم لنظام Windows 64-bit (OpenGL32 + Win32 + WinMM)
- \`assets/textures/*.png\` و \`*.tga\`: ملفات التكتشرز (الجدران، الصناديق، الأرضيات، الأبواب، الشخصيات، الأسلحة)
- \`assets/audio/*.wav\`: ملفات المؤثرات الصوتية الحقيقية
- \`data/world.cfg\`: ملف إحداثيات الخريطة والصناديق ونقاط القنبلة والـ Waypoints
- \`src/\`: الكود المصدري الكامل لمحرك C++ لإعادة التعديل والترجمة
`;

  const projectFiles: ForgeVirtualFile[] = [
    {
      path: exeFilename,
      content: compileResult.exeBuffer.toString('base64'),
      encoding: 'base64',
    },
    { path: 'data/world.cfg', content: worldCfg, encoding: 'utf8' },
    { path: 'src/tiro_engine.hpp', content: engineHeader, encoding: 'utf8' },
    { path: 'src/game_rules.hpp', content: rulesHeader, encoding: 'utf8' },
    { path: 'src/main.cpp', content: mainCpp, encoding: 'utf8' },
    { path: 'README.md', content: readmeText, encoding: 'utf8' },
  ];

  for (const t of textures) {
    projectFiles.push(
      { path: `assets/textures/${t.name}.png`, content: t.pngBase64, encoding: 'base64' },
      { path: `assets/textures/${t.name}.tga`, content: t.tgaBase64, encoding: 'base64' }
    );
  }
  for (const a of audioPack) {
    projectFiles.push({
      path: `assets/audio/${a.name}.wav`,
      content: a.wavBase64,
      encoding: 'base64',
    });
  }

  const project = createForgedProjectRecord({
    id: params.reservedProjectId,
    guildId: params.guildId,
    channelId: params.channelId,
    ownerId: params.ownerId,
    ownerUsername: params.ownerUsername,
    title: plan.title,
    slug: plan.slug,
    kind: params.kind,
    entryFile: exeFilename,
    summary: plan.summary,
    controls: plan.controls,
    files: projectFiles,
    changeNote: `بناء لعبة ويندوز حقيقية (${exeFilename}) + تكتشرز وأصوات على محرك TIRO`,
  });

  const artifact = buildDownloadableArtifact(project, { forceZip: true });
  const downloadUrl = `${baseUrl}/download/${project.id}.zip`;

  return {
    ok: true,
    project,
    artifact,
    exeBuffer: compileResult.exeBuffer,
    exeFilename,
    downloadUrl,
  };
}
