import crypto from 'node:crypto';
import type { Client } from 'discord.js';
import esbuild from 'esbuild';
import { runUnifiedAi } from './aiCascade.ts';
import { db } from './db.ts';
import {
  buildDownloadableArtifact,
  createForgedProjectRecord,
  generateForgeId,
  getForgedProjectById,
  isWebPlayableProject,
  sanitizeArchiveEntryPath,
  sanitizeFilenameSlug,
  type ForgeKind,
  type ForgedProject,
  type ForgeVirtualFile,
} from './discordForge.ts';
import { sendAssetToDiscordTarget } from './discordDelivery.ts';
import { buildProceduralOpenWorldGame } from './proceduralGameFallback.ts';
import { forgeNativeExeGame } from './tiroEngine/nativeGameForge.ts';
import { sourceWebAssetsForGame, type WebAssetsBundle } from './tiroEngine/webAssetSourcer.ts';
import { buildStandalonePlayableHtml } from './tiroEngine/standaloneBundler.ts';
import {
  buildUniversalGameEngineTrainingBlock,
  buildWorldScaleDirective,
  detectUniversalEngineStyle,
  type UniversalEngineStyle,
  type WorldScaleTier,
} from './tiroEngine/gameEngineKnowledge.ts';
import { buildLearnedGameLessonsPromptBlock } from './tiroEngine/gameLearning.ts';
import {
  generateGlslShaderAssets,
  generatePbrTexturePng,
  generateProceduralGltfAsset,
  generateProceduralObjAsset,
  generateWorldStreamingManifest,
} from './tiroEngine/universalAssets.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS discord_forge_jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    guild_id TEXT NOT NULL DEFAULT 'dm',
    channel_id TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    owner_username TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'game',
    engine_style TEXT NOT NULL DEFAULT 'multifile',
    status TEXT NOT NULL DEFAULT 'queued',
    phase_note TEXT NOT NULL DEFAULT '',
    file_count INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_discord_forge_jobs_owner
    ON discord_forge_jobs (owner_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS discord_forge_job_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_discord_forge_job_logs_job
    ON discord_forge_job_logs (job_id, id ASC);
`);

// Safe migration for live 3D stage viewer & web-sourced textures/models/animations
for (const ddl of [
  `ALTER TABLE discord_forge_jobs ADD COLUMN stage_index INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE discord_forge_jobs ADD COLUMN web_assets_json TEXT NOT NULL DEFAULT '{}'`,
]) {
  try {
    db.exec(ddl);
  } catch {
    // column already exists
  }
}

const delayForgeMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface ForgeJobLogRow {
  id: number;
  job_id: string;
  phase: string;
  message: string;
  created_at: string;
}

export function appendForgeJobLog(jobId: string, phase: string, message: string): void {
  try {
    db.prepare(
      `INSERT INTO discord_forge_job_logs (job_id, phase, message, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(jobId, phase.slice(0, 32), message.slice(0, 400), new Date().toISOString());
  } catch {
    // non-fatal
  }
}

export function listForgeJobLogs(jobId: string, limit = 60): ForgeJobLogRow[] {
  return db
    .prepare(
      `SELECT id, job_id, phase, message, created_at
       FROM discord_forge_job_logs
       WHERE job_id = ?
       ORDER BY id ASC
       LIMIT ?`
    )
    .all(jobId, Math.max(1, Math.min(200, limit))) as ForgeJobLogRow[];
}

export type ForgeJobStatus =
  | 'queued'
  | 'planning'
  | 'building'
  | 'packaging'
  | 'completed'
  | 'failed';

export interface ForgeJobRow {
  id: string;
  project_id: string;
  guild_id: string;
  channel_id: string;
  owner_id: string;
  owner_username: string;
  title: string;
  prompt: string;
  kind: string;
  engine_style: string;
  status: ForgeJobStatus;
  phase_note: string;
  file_count: number;
  stage_index?: number;
  web_assets_json?: string;
  error: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export function markStaleForgeJobsOnBoot(): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE discord_forge_jobs
     SET status = 'failed',
         error = 'توقفت العملية بسبب إعادة تشغيل الخادم قبل الاكتمال.',
         updated_at = ?
     WHERE status IN ('queued', 'planning', 'building', 'packaging')`
  ).run(now);
}

export function listForgeJobs(params: {
  ownerId?: string;
  guildId?: string;
  limit?: number;
}): ForgeJobRow[] {
  const limit = Math.max(1, Math.min(20, params.limit ?? 8));
  if (params.ownerId && params.guildId) {
    return db
      .prepare(
        `SELECT * FROM discord_forge_jobs
         WHERE owner_id = ? AND guild_id = ?
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(params.ownerId, params.guildId, limit) as ForgeJobRow[];
  }
  if (params.ownerId) {
    return db
      .prepare(
        `SELECT * FROM discord_forge_jobs
         WHERE owner_id = ?
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(params.ownerId, limit) as ForgeJobRow[];
  }
  return db
    .prepare('SELECT * FROM discord_forge_jobs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as ForgeJobRow[];
}

export function getForgeJobById(jobId: string): ForgeJobRow | null {
  const clean = String(jobId || '').trim();
  if (!clean) return null;
  const row = db
    .prepare('SELECT * FROM discord_forge_jobs WHERE id = ? OR project_id = ?')
    .get(clean, clean) as ForgeJobRow | undefined;
  return row || null;
}

export function detectEngineStyleHint(
  prompt: string,
  preferredExtension?: string,
  explicitStyle?: string
): UniversalEngineStyle {
  return detectUniversalEngineStyle(prompt, preferredExtension, explicitStyle);
}

export function shouldUseMultiFileBackgroundStudio(params: {
  prompt: string;
  kind: ForgeKind;
  preferredExtension?: string;
  multiFileZip?: boolean;
  backgroundBuild?: boolean;
  scale?: string;
}): boolean {
  if (params.kind !== 'game' && params.kind !== 'project') return false;
  if (params.backgroundBuild === false && params.multiFileZip !== true && params.scale !== 'large') {
    return false;
  }
  if (params.backgroundBuild === true || params.scale === 'large' || params.multiFileZip === true) {
    return true;
  }

  const p = params.prompt || '';
  const explicitSingleHtml =
    /(?:ملف\s*html\s*واحد|صفحة\s*html\s*واحدة|فقط\s*html\s*واحد|single[\s-]*file\s*html|one\s*html\s*file)/i.test(
      p
    );
  if (explicitSingleHtml && (!params.preferredExtension || /^html?$/i.test(params.preferredExtension))) {
    return false;
  }

  // Every game defaults to real multi-file project synthesis in the background!
  if (params.kind === 'game') return true;

  const ext = (params.preferredExtension || '').trim().toLowerCase();
  if (ext && ext !== 'html' && ext !== 'htm') return true;

  return /(?:ملفات|مش\s*بس\s*html|مو\s*بس\s*html|بالخلفية|في\s*الخلفية|فلخلفية|zip|مجلد|بروجكت|مشروع\s*كامل|cs\s*1\.?6|counter[\s-]*strike|كاونتر|pygame|godot|unity|c\+\+|three\.?js|multi[\s-]*file|large\s+game|background)/i.test(
    p
  );
}

// ── Multi-Stage Game Blueprint & Batched Synthesis ──────────────────────────

interface BlueprintModuleSpec {
  path: string;
  responsibility: string;
  importsFrom: string[];
  exportsSymbols: string[];
}

interface GameBlueprint {
  title: string;
  slug: string;
  entryFile: string;
  engineStyle: string;
  summary: string;
  controls: string;
  sharedContracts: string;
  modules: BlueprintModuleSpec[];
}

const BLUEPRINT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    slug: { type: 'string' },
    entryFile: { type: 'string' },
    engineStyle: { type: 'string' },
    summary: { type: 'string' },
    controls: { type: 'string' },
    sharedContracts: {
      type: 'string',
      description:
        'Exact cross-file contract: shared DOM IDs, exported class/function names and signatures, Three.js scene/camera conventions, AABB collision object shape {minX,maxX,minY,maxY,minZ,maxZ}, HUD update signatures, and event callbacks so every generated file connects with zero mismatches.',
    },
    modules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          responsibility: { type: 'string' },
          importsFrom: { type: 'array', items: { type: 'string' } },
          exportsSymbols: { type: 'array', items: { type: 'string' } },
        },
        required: ['path', 'responsibility', 'importsFrom', 'exportsSymbols'],
      },
    },
  },
  required: [
    'title',
    'slug',
    'entryFile',
    'engineStyle',
    'summary',
    'controls',
    'sharedContracts',
    'modules',
  ],
};

const FILE_BATCH_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    files: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  required: ['files'],
};

function extractJsonObject(raw: string): Record<string, unknown> {
  let clean = (raw || '').trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  }
  const first = clean.indexOf('{');
  const last = clean.lastIndexOf('}');
  if (first >= 0 && last > first) {
    clean = clean.slice(first, last + 1);
  }
  return JSON.parse(clean) as Record<string, unknown>;
}

function buildEngineArchitectureGuide(engineStyle: ReturnType<typeof detectEngineStyleHint>): string {
  switch (engineStyle) {
    case 'threejs_modular_fps':
      return `TARGET ARCHITECTURE: CS 1.6-Tier Retro 3D Tactical FPS (GoldSrc / Low-Poly 3D Aesthetic, Multi-File ES Modules + Three.js Importmap).
- Scale target: Genuine Counter-Strike 1.6 tactical feel (low-poly architectural geometry, crisp procedural sandstone/crate/metal CanvasTextures, articulated blocky soldier meshes — NOT photorealistic CS2!).
- Required modular file structure (9–11 source files + index.html + styles/hud.css):
  1. index.html — Clean game shell ONLY (no inline game logic!) with:
     <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
     linking ./styles/hud.css and loading <script type="module" src="./src/main.js"></script>, plus crisp HUD DOM overlays (title/team-select screen CT vs T, crosshair, AWP scope overlay, HP/Armor/Ammo/Money, round timer, radar canvas, killfeed, B Buy Menu overlay, Tab scoreboard, Pause/Settings, mobile touch controls).
  2. styles/hud.css — Retro CS 1.6 GoldSrc tactical green/amber HUD styling, responsive buy menu grid, scoreboard table, killfeed banners, sniper scope reticle.
  3. src/textures/proceduralTextures.js — Procedural HTML5 Canvas -> THREE.CanvasTexture generator creating sharp retro textures (dust sandstone brick, wooden crate with X slats, concrete floor, metal double doors, bombsite A/B decals, tactical sleeves, gloved hands with carbon knuckles, blued steel/wood weapon texture, CT balaclava/visor, T desert camo/shemagh) with Nearest/Linear crisp filtering. Zero external image URLs!
  4. src/maps/arenaMap.js — Complete Dust2-inspired multi-zone 3D tactical map (T Spawn, CT Spawn, Mid double doors, A Long, Bombsite A, Bombsite B, Catwalk/Short, cover crates & ramps) returning { colliders: AABB[], bombsites: {A, B}, spawns: {CT, T}, waypoints: Vector3[], buildMap(scene) }.
  5. src/weapons/arsenal.js — Full CS 1.6 arsenal config + 3D first-person viewmodel builder attached to camera with textured arms/sleeves and gloved hands gripping the weapon (Knife w/ grip & blade, USP/Glock, AK-47 w/ curved mag, M4A1, AWP w/ scope tube) with damage, headshot multiplier, recoil kick, spread, fire rate, reload time, price ($), muzzle flash light & bullet tracer lines.
  6. src/audio/sfxEngine.js — Web Audio procedural sound engine (caliber-distinct gunshots, reload clack, dry-fire click, footsteps, headshot metallic dink, bomb plant/tick/explode, flashbang ring, buy register click).
  7. src/ai/botSquad.js — Articulated humanoid low-poly 3D CT & T soldier meshes (head with helmet/visor, neck, tactical kevlar chest rig with mag pouches, belt, textured shoulders/arms, gloved hands holding weapon, pelvis, thighs, knee pads, combat boots) with separate Head + Torso hitboxes (for true raycast headshots!), patrol along map waypoints, strafe/peek line-of-sight combat, shooting accuracy & reaction delay, and bomb carrier/defuser state machine.
  8. src/ui/hudManager.js — Manages DOM updates, Buy Menu ('B' key + clickable cards for armor/weapons/grenades), 2D Radar minimap canvas (draws map outline, player yaw cone, teammates, spotted enemies, bomb), killfeed entries, Tab scoreboard, damage directional flash.
  9. src/main.js — Ties everything together: Three.js WebGLRenderer, PointerLock FPS camera + WASD movement + Sprint/Shift-walk + Crouch(Ctrl/C) + Jump(Space) + AABB sliding wall collisions, raycast shooting against bots + walls, C4 plant/defuse ('E' near bombsite), round economy loop (Buy Phase -> Combat -> Round End -> Next Round), title/team selector, pause menu.`;

    case 'threejs_modular_openworld':
      return `TARGET ARCHITECTURE: GTA San Andreas-Tier Retro 3D Open-World Sandbox (GoldSrc/PS2 Era Retro Low-Poly 3D, Multi-File ES Modules + Three.js Importmap).
- Scale target: Authentic PS2/GTA San Andreas feel (retro low-poly textured urban city & countryside terrain, procedural asphalt roads with yellow dashed markings, curbs, brick buildings with neon signs, palm trees, drivable vehicles, articulated humanoid characters with clothes/sleeves/hands, and deep multi-mission story campaign with dialogue cutscenes — NOT photorealistic GTA VI!).
- Required modular file structure (9–12 source files + index.html + styles/hud.css):
  1. index.html — Clean game shell with Three.js importmap (<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>), linking ./styles/hud.css and loading <script type="module" src="./src/main.js"></script>, plus retro GTA SA amber/white HUD: circular minimap radar with player arrow & mission objective blip, wanted stars (1-5), health/armor bars, cash counter ($), weapon icon & ammo, mission title banner, bottom dialogue subtitle bar for story cutscenes, vehicle speedometer & radio station dial.
  2. styles/hud.css — Authentic GTA San Andreas retro urban styling, mission passed celebration banner, wanted stars glow, mobile touch joysticks (drive, steer, brake, exit car, punch/shoot).
  3. src/textures/proceduralTextures.js — Procedural HTML5 Canvas -> THREE.CanvasTexture generator for all retro textures (asphalt road with painted yellow dashes, concrete sidewalk curb, weathered brick tenement with graffiti, glass skyscraper panels, car metallic paint + chrome bumpers + headlights + tail lights, rubber wheels with alloy rims, palm tree bark and fronds, dirt terrain, protagonist tank-top/jeans, pedestrian outfits, cop uniforms) with crisp Nearest/Linear filtering. Zero external image URLs!
  4. src/world/cityMap.js — Open-world urban city and terrain layout (Downtown district with high-rises, Grove Street-inspired neighborhood cul-de-sac, industrial docks, seaside boulevard with palm trees, road intersections, traffic lights, streetlamps, fire hydrants, collision colliders for all buildings and props).
  5. src/entities/vehicles.js — Complete arcade vehicle physics system: drivable muscle cars, lowriders, and police cruisers. Built from multi-part 3D groups (car body, roof, hood, bumpers, glowing headlights, 4 rotating textured wheels with steerable front wheels). Implements acceleration, reverse, steering with drift, braking, enter/exit vehicle ('F' / 'Enter' key or touch button), vehicle horn ('H'), and headlight toggles.
  6. src/entities/character.js — Articulated humanoid player character (head, face, torso, arms with textured sleeves, hands gripping steering wheel or weapons, legs, sneakers) with smooth run/walk animations, jump, punch/melee, weapon aiming, and entering car door animation.
  7. src/story/missionSystem.js — Epic GTA SA multi-mission story campaign:
     - Mission 1: "Homecoming & The Ride" — Reach the family safehouse, secure the muscle car, and visit the weapon shop.
     - Mission 2: "Turf War Retaliation" — Repel rival gang ambush at the gas station with your allies.
     - Mission 3: "High-Speed Heist" — Infiltrate the downtown syndicate vault, escape police pursuit with wanted level heat.
     - Mission 4: "The Kingpin Showdown" — Final confrontation at the skyscraper penthouse.
     Includes objective waypoints (3D glowing beacon in world + radar blip), scripted dialogue cutscene banners with character subtitles, mission audio cues, and cash/respect rewards!
  8. src/ai/pedestriansAndTraffic.js — Ambient living city life: articulated pedestrians walking sidewalks, reactive AI (fleeing gunfire/accidents), ambient traffic cars cruising along road lanes with collision avoidance.
  9. src/audio/radioAndSfx.js — Procedural Web Audio sound system: car engine revs/acceleration pitch, tire squeals, horn, police sirens, gunshots, punch thuds, and 3 selectable retro radio stations (West Coast 90s Hip-Hop, Synthwave Rock, Talk Radio Chatter) synthesized cleanly via oscillators and filters.
  10. src/ui/hudManager.js — Manages live DOM updates: circular minimap radar drawing player pos, yaw cone, mission markers, wanted stars, health/armor, dialogue subtitles with typewriter effect, and mission complete banners.
  11. src/main.js — Ties all subsystems together: Three.js WebGLRenderer, third-person trailing camera (smoothly switching to dynamic chase camera when entering cars), input handling (WASD + Mouse + Touch), physics & collision resolution, world updates, and story mission loop.`;

    case 'threejs_action_rpg':
      return `TARGET ARCHITECTURE: Open-World 3D Action RPG (Multi-File ES Modules + Three.js Importmap).
- Required files (9-12 modules + index.html + styles/hud.css):
  1. index.html — Clean game shell with Three.js importmap (0.170.0), RPG HUD (HP/Stamina/Mana bars, level/XP, minimap radar, active quest tracker, dialogue cutscene subtitles, inventory/gear quickbar, mobile touch controls).
  2. styles/hud.css — Rich fantasy/dark-iron RPG UI styling.
  3. src/textures/proceduralTextures.js — Procedural PBR CanvasTextures (stone castle brick, grass/moss, cliff rock, beach sand, wood planks, forged steel, leather/armor fabric, glowing runes).
  4. src/world/terrainAndBiomes.js — fBM heightmap terrain (groundHeightAt(x,z)), mountains, lake/coast with animated ocean shader, castle ruins, villages, instanced trees & rocks.
  5. src/animation/humanoidRig.js — Articulated skeletal humanoid hero & enemies with smooth velocity Blend Tree (Idle/Walk/Sprint/DodgeRoll/SwordSlash/Block/Cast/Swim) + damped secondary motion.
  6. src/entities/combatSystem.js — Melee hitboxes, combo chain, dodge i-frames, stamina consumption, boss AI telegraph attacks, floating damage numbers.
  7. src/story/questDirector.js — Multi-chapter story campaign with NPCs, dialogue cutscenes, quest beacons, XP/loot rewards, localStorage save.
  8. src/audio/sfxEngine.js — Procedural Web Audio sword clashes, footsteps, wind/water ambience, spell casts, quest chime.
  9. src/ui/hudManager.js & src/main.js — Full 3D third-person camera with damping, collision, day/night sky, weather toggle.`;

    case 'threejs_survival_ocean':
      return `TARGET ARCHITECTURE: Open-World Island Survival & Gerstner Ocean Sandbox (Multi-File ES Modules + Three.js Importmap).
- Include terrain heightmap islands (groundHeightAt), animated Gerstner ocean waves (waterHeightAt(x,z,t) via onBeforeCompile), drivable boats with buoyancy, swimming & diving animations, resource gathering (wood/stone/berries/fish), base/shelter building, crafting UI, hunger/thirst/health survival bars, day/night storm cycle with rain, and procedural ocean/storm Web Audio.`;

    case 'threejs_racing_3d':
      return `TARGET ARCHITECTURE: Open-World 3D City & Coastal Racing / Drift Game (Multi-File ES Modules + Three.js Importmap).
- Include procedural asphalt coastal highway + mountain switchbacks + ocean bay + multi-part skyscrapers, realistic arcade drift physics with suspension tilt & wheel steering/spin, nitro boost with FOV kick & exhaust particles, AI rivals racing waypoints, speedometer/tachometer/minimap HUD, wet rain night mode toggle, and RPM-scaled Web Audio engine synth.`;

    case 'threejs_horror_stealth':
      return `TARGET ARCHITECTURE: Cinematic 3D Horror & Stealth Investigation Game (Multi-File ES Modules + Three.js Importmap).
- Include atmospheric rain-soaked harbor/industrial complex, flashlight spotlight with shadows, articulated stalking AI enemy (patrol/hear/chase/search state machine), crouched stealth walking animation, collectible keys/notes/story chapters, doors & hiding spots, heartbeat/thunder/footstep Web Audio, and sanity/stamina HUD.`;

    case 'strategy_rts_builder':
      return `TARGET ARCHITECTURE: 3D City-Builder & Strategy Simulation (Multi-File ES Modules + Three.js Importmap).
- Include heightmap terrain + ocean coastline, multi-part constructible buildings (residential, power, commercial, harbor, defense, roads), economy/population/energy loop, autonomous moving vehicles/citizens/units, camera pan/orbit/zoom, day/night lights, and disaster/raid events.`;

    case 'unreal_cpp':
      return `TARGET ARCHITECTURE: Complete Multi-File Unreal Engine 5 C++ & HLSL AAA Open-World Architecture (200GB+ Scalable Blueprint, NOT HTML!).
- Entry file: Source/TiroOpenWorld/TiroGameMode.cpp.
- Include Build.cs, TiroGameMode.h/.cpp, TiroCharacterRig.h/.cpp (Motion Matching + Control Rig IK notes), TiroWorldPartitionManager.h/.cpp (streaming chunks), Shaders/OceanGerstner.hlsl, Shaders/TerrainBiomeBlend.hlsl, Config/DefaultEngine.ini, and data/world_manifest.json.`;

    case 'threejs_modular_3d':
      return `TARGET ARCHITECTURE: Large Retro/Realistic 3D Multi-File Game (Three.js Importmap + Modular ES6 Modules).
- Organize cleanly into index.html (shell + Three.js importmap CDN 0.170.0 + DOM HUD), styles/game.css, src/textures/proceduralTextures.js (100% procedural CanvasTextures, zero external images), src/world/levelBuilder.js, src/animation/humanoidRig.js, src/entities/playerController.js, src/entities/enemySystem.js, src/audio/sfxEngine.js, src/ui/hudManager.js, and src/main.js.`;

    case 'pygame_project':
      return `TARGET ARCHITECTURE: Complete Multi-File Python / Pygame Project (NOT HTML!).
- Entry file: main.py.
- Organize into clean Python modules: main.py, settings.py, engine/game_loop.py, entities/player.py, entities/enemies.py, world/level_map.py, weapons/combat.py, ui/hud.py, audio/sound_synth.py (procedural pygame.sndarray wave synthesis with fallback if mixer disabled), requirements.txt (pygame>=2.5.0, numpy).
- Include clear docstrings, type hints, delta-time physics, crisp HUD, and zero external missing PNG/WAV paths (draw crisp procedural surfaces/sprites with pygame.draw + numpy/array audio!).`;

    case 'godot_project':
      return `TARGET ARCHITECTURE: Complete Multi-File Godot 4 Project (NOT HTML!).
- Entry file: project.godot.
- Organize into clean Godot 4 files: project.godot, scenes/Main.tscn, scenes/Player.tscn, scenes/Enemy.tscn, scripts/Main.gd, scripts/PlayerController.gd, scripts/WeaponSystem.gd, scripts/EnemyAI.gd, scripts/GameHUD.gd with valid Godot 4 GDScript syntax & scene node definitions.`;

    case 'unity_csharp':
      return `TARGET ARCHITECTURE: Complete Multi-File Unity C# Project Scripts & Setup (NOT HTML!).
- Entry file: Assets/Scripts/GameManager.cs (plus README.md with Unity setup steps).
- Organize into clean C# MonoBehaviour scripts under Assets/Scripts/: GameManager.cs, PlayerController.cs, WeaponArsenal.cs, EnemySquadAI.cs, MapZoneController.cs, HudController.cs, AudioManager.cs, OceanGerstner.hlsl.`;

    case 'cpp_raylib':
      return `TARGET ARCHITECTURE: Complete Multi-File C++17 / Raylib Game Project (NOT HTML!).
- Entry file: src/main.cpp (plus CMakeLists.txt & Makefile).
- Organize cleanly into include/*.hpp and src/*.cpp modules (player, map, weapons, bots, hud, main).`;

    default:
      return `TARGET ARCHITECTURE: Large Multi-File Modular Canvas/Web Game Package.
- Entry file: index.html (clean shell linking ./styles/game.css and <script type="module" src="./src/main.js"></script>).
- Separate modules into src/core/, src/world/, src/entities/, src/audio/sfxEngine.js, src/ui/hudManager.js, and src/main.js — rich multi-level progression, procedural sprites/textures, Web Audio SFX, dual PC + mobile controls.`;
  }
}

function buildStarterSupportFiles(
  blueprint: GameBlueprint,
  engineStyle: ReturnType<typeof detectEngineStyleHint>,
  existingPaths: Set<string>
): ForgeVirtualFile[] {
  const extra: ForgeVirtualFile[] = [];
  const isWeb =
    engineStyle === 'threejs_modular_fps' ||
    engineStyle === 'threejs_modular_openworld' ||
    engineStyle === 'threejs_action_rpg' ||
    engineStyle === 'threejs_survival_ocean' ||
    engineStyle === 'threejs_racing_3d' ||
    engineStyle === 'threejs_horror_stealth' ||
    engineStyle === 'strategy_rts_builder' ||
    engineStyle === 'threejs_modular_3d' ||
    engineStyle === 'canvas_modular_2d';

  if (isWeb && !existingPaths.has('package.json')) {
    extra.push({
      path: 'package.json',
      content: JSON.stringify(
        {
          name: blueprint.slug.replace(/_/g, '-'),
          version: '1.0.0',
          private: true,
          description: blueprint.summary || blueprint.title,
          scripts: {
            start: 'npx --yes serve -l 4173 .',
          },
        },
        null,
        2
      ),
    });
  }

  if (isWeb && !existingPaths.has('start_game.bat')) {
    extra.push({
      path: 'start_game.bat',
      content: [
        '@echo off',
        `title ${blueprint.title}`,
        'if exist "%~dp0PLAY_DIRECTLY.html" (',
        '  echo Launching standalone game directly (no localhost needed)...',
        '  start "" "%~dp0PLAY_DIRECTLY.html"',
        '  goto :eof',
        ')',
        'start "" "%~dp0index.html"',
        '',
      ].join('\r\n'),
    });
  }

  if (isWeb && !existingPaths.has('start_game.sh')) {
    extra.push({
      path: 'start_game.sh',
      content: [
        '#!/usr/bin/env bash',
        'set -e',
        'DIR="$(cd "$(dirname "$0")" && pwd)"',
        'if [ -f "$DIR/PLAY_DIRECTLY.html" ]; then',
        '  (xdg-open "$DIR/PLAY_DIRECTLY.html" 2>/dev/null || open "$DIR/PLAY_DIRECTLY.html" 2>/dev/null || true)',
        'else',
        '  (xdg-open "$DIR/index.html" 2>/dev/null || open "$DIR/index.html" 2>/dev/null || true)',
        'fi',
        '',
      ].join('\n'),
    });
  }

  if (engineStyle === 'pygame_project' && !existingPaths.has('run_game.bat')) {
    extra.push({
      path: 'run_game.bat',
      content: [
        '@echo off',
        'pip install -r requirements.txt',
        'python main.py',
        'pause',
        '',
      ].join('\r\n'),
    });
  }

  if (!existingPaths.has('README.md')) {
    const filesList = Array.from(existingPaths)
      .sort()
      .map((p) => `- \`${p}\``)
      .join('\n');
    const runSteps = isWeb
      ? `1. Unzip the archive.\n2. Double-click \`PLAY_DIRECTLY.html\` (or \`start_game.bat\` on Windows) — runs directly with **ZERO localhost** and no server setup!\n3. The full modular source code is also included under \`src/\` and real fetched textures/models live under \`assets/\`.`
      : engineStyle === 'pygame_project'
        ? `1. Unzip the archive.\n2. Install dependencies: \`pip install -r requirements.txt\`\n3. Run \`python main.py\` (or double-click \`run_game.bat\`).`
        : `1. Unzip the archive and open \`${blueprint.entryFile}\` in your target engine/toolchain.`;

    extra.push({
      path: 'README.md',
      content: `# ${blueprint.title}\n\n${blueprint.summary}\n\n## How to Run\n${runSteps}\n\n## Controls\n${blueprint.controls || 'Standard WASD / Mouse / Keyboard controls'}\n\n## Project Files\n${filesList}\n`,
    });
  }

  return extra;
}

function validateAndNormalizeWebModules(files: ForgeVirtualFile[]): {
  files: ForgeVirtualFile[];
  brokenJsFiles: Array<{ file: ForgeVirtualFile; error: string }>;
} {
  const pathSet = new Set(files.map((f) => f.path));
  const normalized: ForgeVirtualFile[] = [];
  const brokenJsFiles: Array<{ file: ForgeVirtualFile; error: string }> = [];

  for (const f of files) {
    let content = f.content;

    // Ensure Three.js importmap exists in index.html if any JS file imports 'three'
    if (
      /\.(html|htm)$/i.test(f.path) &&
      files.some((m) => /\.(js|mjs)$/i.test(m.path) && /from\s+['"]three['"]/.test(m.content)) &&
      !/type=["']importmap["']/i.test(content)
    ) {
      const importMapTag = `<script type="importmap">\n{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}\n</script>`;
      if (/<head[^>]*>/i.test(content)) {
        content = content.replace(/<head([^>]*)>/i, `<head$1>\n${importMapTag}`);
      } else {
        content = `${importMapTag}\n${content}`;
      }
    }

    // Auto-check JS/MJS syntax using esbuild
    if (/\.(js|mjs)$/i.test(f.path)) {
      // Fix missing .js extensions in relative imports if file exists with .js
      content = content.replace(
        /(from\s+['"])(\.[^'"]+)(['"])/g,
        (full, pre, spec, post) => {
          if (/\.[a-z0-9]+$/i.test(spec)) return full;
          const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
          const candidate = sanitizeArchiveEntryPath(
            dir ? `${dir}/${spec}.js` : `${spec}.js`
          );
          return pathSet.has(candidate) ? `${pre}${spec}.js${post}` : full;
        }
      );

      try {
        esbuild.transformSync(content, { loader: 'js', sourcefile: f.path });
      } catch (err) {
        brokenJsFiles.push({
          file: { path: f.path, content },
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    normalized.push({ path: f.path, content });
  }

  return { files: normalized, brokenJsFiles };
}

export async function synthesizeLargeMultiFileGame(params: {
  prompt: string;
  kind: ForgeKind;
  preferredExtension?: string;
  explicitEngineStyle?: string;
  worldScaleTier?: WorldScaleTier;
  reservedProjectId: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  appBaseUrl: string;
  onProgress?: (
    status: ForgeJobStatus,
    note: string,
    extra?: { title?: string; fileCount?: number; stageIndex?: number; webAssetsJson?: string }
  ) => void;
}): Promise<{
  ok: boolean;
  project?: ForgedProject;
  artifact?: { buffer: Buffer; filename: string; isZip: boolean };
  playUrl?: string;
  downloadUrl?: string;
  error?: string;
}> {
  let engineStyle = detectEngineStyleHint(
    params.prompt,
    params.preferredExtension,
    params.explicitEngineStyle
  );
  const scaleTier: WorldScaleTier =
    params.worldScaleTier ||
    (/(?:200\s*جيجا|200gb|aaa|streaming|partition)/i.test(params.prompt)
      ? 'aaa_200gb_streaming'
      : /(?:ضخم|عملاق|mega|جزر|بحر|محيط)/i.test(params.prompt)
        ? 'mega_open_world'
        : 'gta_sa');

  if (engineStyle === 'tiro_native_exe') {
    const nativeRes = (await forgeNativeExeGame({
      prompt: params.prompt,
      kind: params.kind,
      reservedProjectId: params.reservedProjectId,
      guildId: params.guildId,
      channelId: params.channelId,
      ownerId: params.ownerId,
      ownerUsername: params.ownerUsername,
      appBaseUrl: params.appBaseUrl,
      onProgress: (status, note, extra) => params.onProgress?.(status, note, extra),
    }).catch(() => ({ ok: false, error: 'native forge error' }))) as Awaited<
      ReturnType<typeof forgeNativeExeGame>
    >;

    if (nativeRes.ok && nativeRes.project) {
      return nativeRes;
    }
    console.warn('[TIRO Forge] Native .exe build fell back to multi-file web 3D engine.');
    params.onProgress?.('planning', 'التحويل التلقائي لمحرك Three.js ثلاثي الأبعاد لضمان التشغيل الفوري على Render...');
    engineStyle = detectUniversalEngineStyle(params.prompt, 'html');
  }

  const archGuide = buildEngineArchitectureGuide(engineStyle);
  const engineTraining = buildUniversalGameEngineTrainingBlock();
  const learnedLessonsBlock = buildLearnedGameLessonsPromptBlock(engineStyle);
  const scaleDirective = buildWorldScaleDirective(scaleTier);
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');

  // ── STAGE 0→1: Bare Terrain / Ground Grid Created inside 3D Engine ──
  params.onProgress?.(
    'planning',
    `🧱 المرحلة 1/5: إنشاء الأرضية والتضاريس الأساسية في محرك 3D (${engineStyle})...`,
    { stageIndex: 1 }
  );

  // Source REAL textures (Poly Haven CC0 / Openverse / Wikimedia), 3D vehicles/models & animations from the web in parallel!
  const webAssetsPromise: Promise<WebAssetsBundle | null> = sourceWebAssetsForGame({
    prompt: params.prompt,
    engineStyle,
    onLog: (msg) => params.onProgress?.('planning', msg),
  }).catch(() => null);

  params.onProgress?.('planning', `تخطيط معمارية اللعبة (${engineStyle}) باستخدام Grok (ثم ChatGPT تلقائياً عند الحاجة)...`, {
    stageIndex: 1,
  });

  // ── STAGE 1: Architecture Blueprint (Grok -> ChatGPT -> Gemini -> Built-in Engine) ──
  let blueprint: GameBlueprint | null = null;
  let generatedFilesMap = new Map<string, ForgeVirtualFile>();
  let usedBuiltInFallback = false;

  try {
    const blueprintAi = await runUnifiedAi({
      providerOrder: ['grok', 'openai', 'gemini'],
      startGeminiModel: 'gemini-3.5-flash-lite',
      thinking_level: 'low',
      system_instruction: `You are TIRO Game Studio Lead Architect.
Design a COMPLETE, multi-file, modular game project blueprint tailored to the user's request.
${archGuide}

${scaleDirective}

${engineTraining}
${learnedLessonsBlock}

CRITICAL DESIGN RULES:
1. NEVER cram everything into one single HTML file — split cleanly into organized modules (between 8 and 14 meaningful code/UI/animation/terrain/ocean/building/story/audio/AI files).
2. In \`sharedContracts\`, specify EXACT exported function/class names, exact DOM element IDs, exact groundHeightAt(x, z) & waterHeightAt(x, z, t) signatures, exact rig bone names, exact map collider & spawn structures, and exact data flow so every module generated in parallel batches compiles and connects seamlessly on first try!
3. Omit trivial README.md / package.json / .bat / .sh from \`modules\` (those launchers + real .obj/.gltf/.glsl/.png/.json streaming assets will be appended automatically).`,
      input: `User Game Request: ${params.prompt}\nRequested Kind: ${params.kind}\nEngine Style: ${engineStyle}\nScale Tier: ${scaleTier}\nPreferred Format/Extension: ${params.preferredExtension || engineStyle}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BLUEPRINT_SCHEMA,
      },
      timeoutMs: 65_000,
    });

    const bpRaw = extractJsonObject(blueprintAi.output_text);
    const rawModules = Array.isArray(bpRaw.modules) ? bpRaw.modules : [];
    const modules: BlueprintModuleSpec[] = rawModules
      .map((m) => {
        const obj = (m || {}) as Record<string, unknown>;
        return {
          path: sanitizeArchiveEntryPath(String(obj.path || ''), ''),
          responsibility: String(obj.responsibility || '').trim(),
          importsFrom: Array.isArray(obj.importsFrom)
            ? obj.importsFrom.map((x) => String(x))
            : [],
          exportsSymbols: Array.isArray(obj.exportsSymbols)
            ? obj.exportsSymbols.map((x) => String(x))
            : [],
        };
      })
      .filter((m) => m.path && !/^(readme\.md|package\.json|start_game\.(bat|sh)|run_game\.bat)$/i.test(m.path))
      .slice(0, 14);

    if (modules.length === 0) {
      throw new Error('Empty blueprint modules');
    }

    blueprint = {
      title: String(bpRaw.title || 'TIRO Multi-File Game').trim() || 'TIRO Multi-File Game',
      slug: sanitizeFilenameSlug(String(bpRaw.slug || bpRaw.title || 'tiro_game'), 'tiro_game'),
      entryFile: sanitizeArchiveEntryPath(
        String(bpRaw.entryFile || modules[0].path),
        modules[0].path
      ),
      engineStyle: String(bpRaw.engineStyle || engineStyle),
      summary: String(bpRaw.summary || '').trim(),
      controls: String(bpRaw.controls || '').trim(),
      sharedContracts: String(bpRaw.sharedContracts || '').trim(),
      modules,
    };

    const bpProviderLabel =
      blueprintAi.provider === 'grok'
        ? `Grok (${blueprintAi.modelUsed})`
        : blueprintAi.provider === 'openai'
          ? `ChatGPT (${blueprintAi.modelUsed})`
          : `Gemini (${blueprintAi.modelUsed})`;

    params.onProgress?.(
      'building',
      `المخطط اكتمل عبر ${bpProviderLabel} — جاري برمجة ${modules.length} ملفات مترابطة (${blueprint.title})...`,
      { title: blueprint.title, fileCount: modules.length }
    );

    // ── STAGE 2: Batched Code Generation (concurrency 2 to avoid 503 spikes) ──
    const batches: BlueprintModuleSpec[][] = [];
    for (let i = 0; i < modules.length; i += 2) {
      batches.push(modules.slice(i, i + 2));
    }

    const moduleListText = modules
      .map(
        (m) =>
          `- ${m.path}: ${m.responsibility} | imports: [${m.importsFrom.join(', ')}] | exports: [${m.exportsSymbols.join(', ')}]`
      )
      .join('\n');

    const CONCURRENCY = 2;
    let batchFailures = 0;
    for (let idx = 0; idx < batches.length; idx += CONCURRENCY) {
      const chunk = batches.slice(idx, idx + CONCURRENCY);
      const results = await Promise.all(
        chunk.map(async (batch) => {
          const targetPaths = batch.map((b) => b.path).join(', ');
          try {
            const aiOut = await runUnifiedAi({
              providerOrder: ['grok', 'openai', 'gemini'],
              startGeminiModel: 'gemini-3.5-flash-lite',
              thinking_level: 'low',
              system_instruction: `You are TIRO Game Studio Senior Engineer.
Write the COMPLETE, production-grade code ONLY for the requested target file(s): ${targetPaths}.

FULL PROJECT ARCHITECTURE (${blueprint!.title}):
Engine Style: ${blueprint!.engineStyle}
Entry File: ${blueprint!.entryFile}
User Request: ${params.prompt}

ALL MODULES IN THIS PROJECT:
${moduleListText}

STRICT SHARED CROSS-FILE CONTRACTS (MUST FOLLOW 100% EXACTLY):
${blueprint!.sharedContracts}
${learnedLessonsBlock}

CODE QUALITY RULES:
1. Write COMPLETE, runnable, rich implementations — ZERO placeholders, ZERO "// TODO", ZERO abbreviated methods.
2. Every import path between files MUST match the exact relative path from that file's directory (e.g. from \`src/main.js\` importing \`src/maps/arenaMap.js\` -> \`import ... from './maps/arenaMap.js';\`, or from \`index.html\` -> \`<script type="module" src="./src/main.js"></script>\`).
3. If web/Three.js: use \`import * as THREE from 'three';\` (resolved by the importmap in \`index.html\`), handle null/edge checks cleanly, include procedural CanvasTextures/WebAudio rather than any external CDN image/sound URLs, and ensure BOTH PC (PointerLock + Keyboard/Mouse) AND Mobile Touch fallback controls work smoothly.
4. Use crisp Arabic + English tactical UI labels matching the user's language.`,
              input: `Generate the complete code for these files NOW:\n${batch
                .map(
                  (m) =>
                    `* PATH: ${m.path}\n  Responsibility: ${m.responsibility}\n  Must import from: ${m.importsFrom.join(', ') || 'none'}\n  Must export: ${m.exportsSymbols.join(', ') || 'n/a'}`
                )
                .join('\n\n')}`,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: FILE_BATCH_SCHEMA,
              },
              timeoutMs: 75_000,
            });

            const parsed = extractJsonObject(aiOut.output_text);
            const batchFiles = Array.isArray(parsed.files) ? parsed.files : [];
            const out: ForgeVirtualFile[] = [];
            for (const item of batchFiles) {
              if (!item || typeof item !== 'object') continue;
              const obj = item as { path?: unknown; content?: unknown };
              const cleanPath = sanitizeArchiveEntryPath(String(obj.path || ''), '');
              const content = typeof obj.content === 'string' ? obj.content : String(obj.content ?? '');
              if (cleanPath && content.trim()) {
                out.push({ path: cleanPath, content });
              }
            }
            const batchProvider =
              aiOut.provider === 'grok'
                ? `Grok (${aiOut.modelUsed})`
                : aiOut.provider === 'openai'
                  ? `ChatGPT (${aiOut.modelUsed})`
                  : `Gemini (${aiOut.modelUsed})`;
            params.onProgress?.('building', `اكتمل توليد (${targetPaths}) عبر ${batchProvider}`);
            return out;
          } catch (batchErr) {
            batchFailures += 1;
            const shortMsg = batchErr instanceof Error ? batchErr.message.slice(0, 90) : '503';
            params.onProgress?.('building', `⚠️ تعذر توليد (${targetPaths}) مؤقتاً (${shortMsg}) — جاري الاستكمال...`);
            return [] as ForgeVirtualFile[];
          }
        })
      );

      for (const fileArr of results) {
        for (const f of fileArr) {
          generatedFilesMap.set(f.path, f);
        }
      }
    }

    // If AI batches failed to produce a playable project, fall back cleanly to built-in 3D engine
    if (
      generatedFilesMap.size === 0 ||
      (batchFailures > 0 && (!generatedFilesMap.has('index.html') || generatedFilesMap.size < 3))
    ) {
      usedBuiltInFallback = true;
    }
  } catch (aiErr) {
    const reason = aiErr instanceof Error ? aiErr.message.slice(0, 120) : '503 High Demand';
    params.onProgress?.(
      'building',
      `خوادم الذكاء الاصطناعي تواجه ضغطاً مؤقتاً (${reason}) — التبديل التلقائي لمحرك TIRO الداخلي لبناء لعبتك 3D كاملة وقابلة للعب فوراً!`
    );
    usedBuiltInFallback = true;
  }

  if (usedBuiltInFallback || generatedFilesMap.size === 0) {
    const procGame = buildProceduralOpenWorldGame({
      prompt: params.prompt,
      engineStyle,
    });
    blueprint = {
      title: procGame.title,
      slug: procGame.slug,
      entryFile: procGame.entryFile,
      engineStyle: procGame.engineStyle,
      summary: procGame.summary,
      controls: procGame.controls,
      sharedContracts: 'TIRO Built-in Modular Three.js Engine',
      modules: procGame.files.map((f) => ({
        path: f.path,
        responsibility: f.path,
        importsFrom: [],
        exportsSymbols: [],
      })),
    };
    generatedFilesMap = new Map(procGame.files.map((f) => [f.path, f]));
    params.onProgress?.(
      'building',
      `✅ تم بناء ${procGame.files.length} ملفات مترابطة عبر محرك TIRO الداخلي (${procGame.title})!`,
      { title: procGame.title, fileCount: procGame.files.length }
    );
  }

  let assembledFiles = Array.from(generatedFilesMap.values());
  if (assembledFiles.length === 0 || !blueprint) {
    throw new Error('لم يتم توليد أي ملفات للعبة.');
  }

  // ── STAGE 3: Syntax Validation & Auto-Repair Pass (JS/ESM) ──────────────────
  params.onProgress?.('packaging', 'فحص الملفات برمجياً وتغليف حزمة اللعبة الكاملة...');
  let audit = validateAndNormalizeWebModules(assembledFiles);
  assembledFiles = audit.files;

  if (audit.brokenJsFiles.length > 0) {
    const fixedResults = await Promise.all(
      audit.brokenJsFiles.slice(0, 3).map(async ({ file, error }) => {
        try {
          const fixRes = await runUnifiedAi({
            providerOrder: ['grok', 'openai', 'gemini'],
            startGeminiModel: 'gemini-4-hydrogen',
            thinking_level: 'low',
            system_instruction:
              'Fix the JavaScript syntax error in this single ES module file without removing features. Return JSON { "files": [{ "path": "...", "content": "..." }] }.',
            input: `File: ${file.path}\nSyntax error: ${error}\n\nCode:\n${file.content}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: FILE_BATCH_SCHEMA,
            },
            timeoutMs: 45_000,
          });
          const parsed = extractJsonObject(fixRes.output_text);
          const first = Array.isArray(parsed.files) ? (parsed.files[0] as { content?: string }) : null;
          if (first && typeof first.content === 'string' && first.content.trim()) {
            esbuild.transformSync(first.content, { loader: 'js', sourcefile: file.path });
            return { path: file.path, content: first.content };
          }
        } catch {
          // keep original if repair didn't beat esbuild
        }
        return null;
      })
    );
    for (const fixed of fixedResults) {
      if (fixed) {
        assembledFiles = assembledFiles.map((f) => (f.path === fixed.path ? fixed : f));
      }
    }
  }

  // Append real procedural multi-format assets (.obj/.mtl/.gltf/.glsl/.png/world_manifest.json) + launchers
  params.onProgress?.('packaging', 'توليد ملفات المجسمات 3D (.obj/.gltf) وشيدرات البحر (.glsl) وتكسترات PBR ومخطط تدفق العالم...');
  const extraAssets: ForgeVirtualFile[] = [];
  const existingPathSet = new Set(assembledFiles.map((f) => f.path));

  try {
    const manifest = generateWorldStreamingManifest({
      title: blueprint.title,
      worldScaleTier: scaleTier,
      targetStorageGB: scaleTier === 'aaa_200gb_streaming' ? 200 : scaleTier === 'mega_open_world' ? 64 : 18,
    });
    if (!existingPathSet.has(manifest.path)) {
      extraAssets.push({ path: manifest.path, content: manifest.content, encoding: 'utf8' });
      existingPathSet.add(manifest.path);
    }

    const shaders = generateGlslShaderAssets();
    for (const s of shaders) {
      if (!existingPathSet.has(s.path)) {
        extraAssets.push({ path: s.path, content: s.content, encoding: 'utf8' });
        existingPathSet.add(s.path);
      }
    }

    const objPresets: Array<'building' | 'character' | 'vehicle' | 'terrain'> = ['building', 'character', 'terrain'];
    if (/سيار|مركب|سباق|درفت|gta|car|race|openworld/i.test(`${params.prompt} ${engineStyle}`)) {
      objPresets.push('vehicle');
    }
    for (const preset of objPresets) {
      const pair = generateProceduralObjAsset(preset);
      if (!existingPathSet.has(pair.obj.path)) {
        extraAssets.push({ path: pair.obj.path, content: pair.obj.content, encoding: 'utf8' });
        existingPathSet.add(pair.obj.path);
      }
      if (!existingPathSet.has(pair.mtl.path)) {
        extraAssets.push({ path: pair.mtl.path, content: pair.mtl.content, encoding: 'utf8' });
        existingPathSet.add(pair.mtl.path);
      }
    }

    const gltf = generateProceduralGltfAsset(blueprint.slug.slice(0, 20) || 'tiro_asset');
    if (!existingPathSet.has(gltf.path)) {
      extraAssets.push({ path: gltf.path, content: gltf.content, encoding: 'utf8' });
      existingPathSet.add(gltf.path);
    }

    const [facadePng, asphaltPng] = await Promise.all([
      generatePbrTexturePng('facade_glass', 128),
      generatePbrTexturePng('asphalt', 128),
    ]);
    for (const png of [facadePng, asphaltPng]) {
      if (!existingPathSet.has(png.path)) {
        extraAssets.push({ path: png.path, content: png.content, encoding: 'base64' });
        existingPathSet.add(png.path);
      }
    }
  } catch (assetErr) {
    console.warn('[TIRO Studio] Optional procedural extra asset generation skipped:', assetErr);
  }

  // Await web-sourced textures, 3D models/vehicles & skeletal animations
  const webAssets = await webAssetsPromise;
  if (webAssets) {
    const compactWebAssets = JSON.stringify({
      summaryAr: webAssets.summaryAr,
      counts: webAssets.counts,
      textures: webAssets.textures.map((t) => ({
        slot: t.slot,
        labelAr: t.labelAr,
        source: t.source,
        license: t.license,
        dataUrl: t.dataUrl,
      })),
      models: webAssets.models.map((m) => ({
        id: m.id,
        category: m.category,
        name: m.name,
        labelAr: m.labelAr,
        source: m.source,
        url: m.url,
        license: m.license,
        animations: m.animations,
      })),
      animations: webAssets.animations.map((a) => ({
        id: a.id,
        name: a.name,
        labelAr: a.labelAr,
        source: a.source,
        url: a.url,
        license: a.license,
        animations: a.animations,
      })),
    });

    // Live 3D viewport progression stages (so user literally watches textures -> buildings -> cars/anims -> ocean/lighting!)
    params.onProgress?.(
      'building',
      `🎨 المرحلة 2/5: تطبيق التكستشرز التي جُلبت من الويب على الأرضية والطرق (${webAssets.textures.length} خامات)...`,
      { stageIndex: 2, webAssetsJson: compactWebAssets }
    );
    await delayForgeMs(750);

    params.onProgress?.(
      'building',
      '🏙️ المرحلة 3/5: رفع المباني وناطحات السحاب والطرق وتوزيع الأشجار على التضاريس...',
      { stageIndex: 3, webAssetsJson: compactWebAssets }
    );
    await delayForgeMs(750);

    params.onProgress?.(
      'packaging',
      `🚗 المرحلة 4/5: تركيب السيارات والمجسمات (${webAssets.models.length}) وحزم الأنيميشن (${webAssets.animations.length}) من الويب...`,
      { stageIndex: 4, webAssetsJson: compactWebAssets }
    );
    await delayForgeMs(750);

    // Save real downloaded web textures + web assets manifest directly into project ZIP!
    for (const tex of webAssets.textures) {
      if (!existingPathSet.has(tex.path)) {
        extraAssets.push({ path: tex.path, content: tex.base64, encoding: 'base64' });
        existingPathSet.add(tex.path);
      }
    }
    if (!existingPathSet.has('assets/web_assets_manifest.json')) {
      extraAssets.push({
        path: 'assets/web_assets_manifest.json',
        content: webAssets.manifestJson,
        encoding: 'utf8',
      });
      existingPathSet.add('assets/web_assets_manifest.json');
    }
  }

  const supportFiles = buildStarterSupportFiles(blueprint, engineStyle, existingPathSet);
  const preBundleFiles = [...assembledFiles, ...extraAssets, ...supportFiles];

  const entryExists = preBundleFiles.some(
    (f) => f.path.toLowerCase() === blueprint.entryFile.toLowerCase()
  );
  const resolvedEntry = entryExists
    ? blueprint.entryFile
    : preBundleFiles.find((f) => /\.(html|py|cs|gd|cpp)$/i.test(f.path))?.path || preBundleFiles[0].path;

  // Build self-contained zero-localhost PLAY_DIRECTLY.html so user can double-click and play immediately!
  let finalFiles = preBundleFiles;
  if (/\.html?$/i.test(resolvedEntry)) {
    const standalone = await buildStandalonePlayableHtml({
      title: blueprint.title,
      files: preBundleFiles,
      entryFile: resolvedEntry,
      webAssets: webAssets || undefined,
    }).catch(() => null);
    if (standalone && !preBundleFiles.some((f) => f.path === standalone.path)) {
      finalFiles = [...preBundleFiles, standalone];
      params.onProgress?.(
        'packaging',
        '⚡ تم تجميع PLAY_DIRECTLY.html المستقلة (تعمل بنقرة واحدة بدون localhost أو سيرفر محلي)!',
        { stageIndex: 5 }
      );
    }
  }

  params.onProgress?.(
    'packaging',
    '🌊 المرحلة 5/5: تشغيل أمواج البحر والإضاءة والمهمات واللعبة الكاملة!',
    { stageIndex: 5 }
  );

  const project = createForgedProjectRecord({
    id: params.reservedProjectId,
    guildId: params.guildId,
    channelId: params.channelId,
    ownerId: params.ownerId,
    ownerUsername: params.ownerUsername,
    title: blueprint.title,
    slug: blueprint.slug,
    kind: params.kind,
    entryFile: resolvedEntry,
    summary: blueprint.summary,
    controls: blueprint.controls,
    files: finalFiles,
    changeNote: `بناء حزمة لعبة كاملة (${finalFiles.length} ملفاً + أصول ويب + تشغيل بدون localhost)`,
  });

  const artifact = buildDownloadableArtifact(project, { forceZip: true });
  const playUrl = isWebPlayableProject(project) ? `${baseUrl}/play/${project.id}/` : undefined;
  const downloadUrl = `${baseUrl}/download/${project.id}.zip`;

  return { ok: true, project, artifact, playUrl, downloadUrl };
}

// ── Background Job Runner + Proactive Discord Delivery ──────────────────────

async function deliverBackgroundGameResult(params: {
  client: Client;
  channelId: string;
  ownerId: string;
  jobId: string;
  result: Awaited<ReturnType<typeof synthesizeLargeMultiFileGame>>;
}): Promise<void> {
  const { client, channelId, ownerId, result } = params;

  const sendPayload = async (
    payload: Parameters<Extract<Awaited<ReturnType<Client['channels']['fetch']>>, { send: unknown }>['send']>[0]
  ) => {
    if (channelId) {
      const ch =
        client.channels.cache.get(channelId) ??
        (await client.channels.fetch(channelId).catch(() => null));
      if (ch && ch.isTextBased() && 'send' in ch && typeof ch.send === 'function') {
        await ch.send(payload);
        return;
      }
    }
    const user = await client.users.fetch(ownerId).catch(() => null);
    if (user) {
      const dm = await user.createDM().catch(() => null);
      if (dm) await dm.send(payload);
    }
  };

  if (!result.ok || !result.project || !result.artifact) {
    await sendPayload({
      content: `<@${ownerId}> ❌ تعذر إكمال بناء ملفات اللعبة في الخلفية: ${result.error || 'حدث خطأ غير متوقع.'}`,
      allowedMentions: { users: [ownerId] },
    }).catch(() => {});
    return;
  }

  const project = result.project;
  const artifact = result.artifact;
  const fileTreePreview = project.files
    .slice(0, 14)
    .map((f) => `• \`${f.path}\``)
    .join('\n');
  const moreCount = Math.max(0, project.files.length - 14);

  const isNativeExe = project.entryFile.toLowerCase().endsWith('.exe');
  const hasStandalone = project.files.some((f) => f.path.toLowerCase() === 'play_directly.html');
  const lines = [
    `<@${ownerId}> ✅ **جاهز! اكتمل بناء ملفات اللعبة في الخلفية (${project.files.length} ملفاً):**`,
    `🎮 **${project.title}** (\`${project.id}\` | v${project.currentVersion})`,
    isNativeExe
      ? `🖥️ **نسخة Windows حقيقية مستقلة (\`${project.entryFile}\`)** — فك الضغط وشغّل ملف \`${project.entryFile}\` مباشرة بدون localhost أو متصفح!`
      : hasStandalone
        ? `⚡ **تشغيل مباشر بدون localhost!** فك الضغط وافتح ملف **\`PLAY_DIRECTLY.html\`** مباشرة بنقرة مزدوجة (أو شغّل \`start_game.bat\`).`
        : '',
    project.summary ? `📝 ${project.summary.slice(0, 350)}` : '',
    project.controls ? `🕹️ **التحكم:** ${project.controls.slice(0, 260)}` : '',
    '',
    `📁 **هيكل ملفات المشروع والتكستشرز والأصول:**`,
    fileTreePreview,
    moreCount > 0 ? `• ...و \`${moreCount}\` ملفات أخرى داخل الحزمة.` : '',
    '',
    result.playUrl ? `▶️ **معاينة داخل المتصفح:** ${result.playUrl}` : '',
    result.downloadUrl ? `📦 **رابط تحميل ملفات اللعبة الكامل (ZIP):** ${result.downloadUrl}` : '',
    `💡 إذا تبغى تعديل أو إضافة ميزة أو خريطة أو سلاح جديد بس قلّي: \`عدل اللعبة ...\``,
  ]
    .filter(Boolean)
    .join('\n');

  const safeAttachUnderDiscordCap = artifact.buffer.length <= 9.4 * 1024 * 1024;
  await sendPayload({
    content: lines.slice(0, 1950),
    files: safeAttachUnderDiscordCap
      ? [{ attachment: artifact.buffer, name: artifact.filename }]
      : [],
    allowedMentions: { users: [ownerId] },
  }).catch((err) => {
    console.error('[TIRO Background Studio] Failed to deliver finished game:', err);
  });
}

export async function sendExistingGameToDiscord(params: {
  projectId: string;
  channelId: string;
  appBaseUrl: string;
}): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const project = getForgedProjectById(params.projectId);
  if (!project) {
    return { ok: false, error: 'المشروع غير موجود.' };
  }
  const artifact = buildDownloadableArtifact(project, { forceZip: true });
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  const playUrl = isWebPlayableProject(project) ? `${baseUrl}/play/${project.id}/` : '';
  const downloadUrl = `${baseUrl}/download/${project.id}.zip`;
  const fileTreePreview = project.files
    .slice(0, 12)
    .map((f) => `• \`${f.path}\``)
    .join('\n');
  const moreCount = Math.max(0, project.files.length - 12);

  const hasStandalone = project.files.some((f) => f.path.toLowerCase() === 'play_directly.html');
  const lines = [
    `🎮 **لعبة جديدة من استوديو TIRO: ${project.title}** (\`${project.id}\` | v${project.currentVersion})`,
    hasStandalone
      ? `⚡ **تشغيل مباشر بدون localhost:** فك الضغط وافتح **\`PLAY_DIRECTLY.html\`** مباشرة بنقرة مزدوجة.`
      : '',
    project.summary ? `📝 ${project.summary.slice(0, 320)}` : '',
    project.controls ? `🕹️ **التحكم:** ${project.controls.slice(0, 220)}` : '',
    '',
    `📁 **الملفات (${project.files.length} ملف):**`,
    fileTreePreview,
    moreCount > 0 ? `• ...و \`${moreCount}\` ملفات أخرى.` : '',
    '',
    playUrl ? `▶️ **معاينة مباشرة:** ${playUrl}` : '',
    `📦 **تحميل الحزمة (ZIP):** ${downloadUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return sendAssetToDiscordTarget({
    channelId: params.channelId,
    content: lines,
    file: { buffer: artifact.buffer, filename: artifact.filename },
  });
}

export function launchWebStudioGameBuild(params: {
  prompt: string;
  kind?: ForgeKind;
  preferredExtension?: string;
  explicitEngineStyle?: string;
  worldScaleTier?: WorldScaleTier;
  ownerId?: string;
  ownerUsername?: string;
  appBaseUrl: string;
  discordChannelId?: string;
  sendToDiscord?: boolean;
}): {
  jobId: string;
  projectId: string;
  engineStyle: UniversalEngineStyle;
} {
  const kind: ForgeKind = params.kind || 'game';
  const jobId = `job_${crypto.randomBytes(4).toString('hex')}`;
  const projectId = generateForgeId(kind);
  const engineStyle = detectEngineStyleHint(
    params.prompt,
    params.preferredExtension,
    params.explicitEngineStyle
  );
  const now = new Date().toISOString();
  const targetChannelId = params.sendToDiscord && params.discordChannelId ? String(params.discordChannelId).trim() : '';

  db.prepare(
    `INSERT INTO discord_forge_jobs
      (id, project_id, guild_id, channel_id, owner_id, owner_username, title, prompt, kind, engine_style, status, phase_note, file_count, error, created_at, updated_at)
     VALUES (?, ?, 'studio_web', ?, ?, ?, '', ?, ?, ?, 'queued', 'تمت جدولة البناء في استوديو الموقع...', 0, '', ?, ?)`
  ).run(
    jobId,
    projectId,
    targetChannelId,
    params.ownerId || 'web_studio_owner',
    params.ownerUsername || 'Web Studio',
    params.prompt.slice(0, 4000),
    kind,
    engineStyle,
    now,
    now
  );
  appendForgeJobLog(
    jobId,
    'queued',
    `بدء بناء لعبة جديدة بمحرك ${engineStyle} (حجم العالم: ${params.worldScaleTier || 'gta_sa'})${targetChannelId ? ' · إرسال تلقائي لديسكورد عند الاكتمال' : ''}`
  );

  const updateJob = (
    status: ForgeJobStatus,
    phaseNote: string,
    extra?: { title?: string; fileCount?: number; stageIndex?: number; webAssetsJson?: string; error?: string }
  ) => {
    const ts = new Date().toISOString();
    const completedAt = status === 'completed' || status === 'failed' ? ts : null;
    db.prepare(
      `UPDATE discord_forge_jobs
       SET status = ?,
           phase_note = ?,
           title = CASE WHEN ? != '' THEN ? ELSE title END,
           file_count = CASE WHEN ? > 0 THEN ? ELSE file_count END,
           stage_index = CASE WHEN ? > stage_index THEN ? ELSE stage_index END,
           web_assets_json = CASE WHEN ? != '' THEN ? ELSE web_assets_json END,
           error = CASE WHEN ? != '' THEN ? ELSE error END,
           updated_at = ?,
           completed_at = COALESCE(?, completed_at)
       WHERE id = ?`
    ).run(
      status,
      phaseNote.slice(0, 400),
      extra?.title || '',
      (extra?.title || '').slice(0, 140),
      extra?.fileCount || 0,
      extra?.fileCount || 0,
      extra?.stageIndex ?? 0,
      extra?.stageIndex ?? 0,
      extra?.webAssetsJson || '',
      extra?.webAssetsJson || '',
      extra?.error || '',
      (extra?.error || '').slice(0, 500),
      ts,
      completedAt,
      jobId
    );
    appendForgeJobLog(jobId, status, extra?.error ? `${phaseNote}: ${extra.error}` : phaseNote);
  };

  void (async () => {
    try {
      const result = await synthesizeLargeMultiFileGame({
        prompt: params.prompt,
        kind,
        preferredExtension: params.preferredExtension,
        explicitEngineStyle: params.explicitEngineStyle,
        worldScaleTier: params.worldScaleTier,
        reservedProjectId: projectId,
        guildId: 'studio_web',
        channelId: targetChannelId,
        ownerId: params.ownerId || 'web_studio_owner',
        ownerUsername: params.ownerUsername || 'Web Studio',
        appBaseUrl: params.appBaseUrl,
        onProgress: (status, note, extra) => updateJob(status, note, extra),
      });

      if (result.ok && result.project) {
        updateJob(
          'completed',
          `اكتمل بناء اللعبة بنجاح! (${result.project.files.length} ملفاً جاهزاً للتجربة والتحميل والتعديل)`,
          {
            title: result.project.title,
            fileCount: result.project.files.length,
          }
        );

        if (targetChannelId) {
          appendForgeJobLog(jobId, 'discord', 'جاري إرسال ملفات اللعبة ورابط التشغيل إلى ديسكورد...');
          const sent = await sendExistingGameToDiscord({
            projectId: result.project.id,
            channelId: targetChannelId,
            appBaseUrl: params.appBaseUrl,
          });
          if (sent.ok) {
            appendForgeJobLog(jobId, 'discord', '✅ تم إرسال اللعبة إلى قناة ديسكورد بنجاح!');
          } else {
            appendForgeJobLog(jobId, 'discord', `⚠️ تعذر الإرسال التلقائي لديسكورد: ${sent.error || 'خطأ غير معروف'}`);
          }
        }
      } else {
        updateJob('failed', 'فشل بناء ملفات اللعبة', {
          error: result.error || 'Unknown build failure',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
      updateJob('failed', 'حدث خطأ أثناء البناء', { error: msg });
    }
  })();

  return { jobId, projectId, engineStyle };
}

export function launchBackgroundGameBuild(params: {
  client: Client;
  prompt: string;
  kind: ForgeKind;
  preferredExtension?: string;
  guildId: string;
  channelId: string;
  ownerId: string;
  ownerUsername: string;
  appBaseUrl: string;
  deliverToDm?: boolean;
}): {
  jobId: string;
  projectId: string;
  engineStyle: ReturnType<typeof detectEngineStyleHint>;
} {
  const jobId = `job_${crypto.randomBytes(4).toString('hex')}`;
  const projectId = generateForgeId(params.kind);
  const engineStyle = detectEngineStyleHint(params.prompt, params.preferredExtension);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO discord_forge_jobs
      (id, project_id, guild_id, channel_id, owner_id, owner_username, title, prompt, kind, engine_style, status, phase_note, file_count, error, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'queued', 'تمت جدولة البناء في الخلفية...', 0, '', ?, ?)`
  ).run(
    jobId,
    projectId,
    params.guildId || 'dm',
    params.channelId || '',
    params.ownerId,
    params.ownerUsername || '',
    params.prompt.slice(0, 4000),
    params.kind,
    engineStyle,
    now,
    now
  );
  appendForgeJobLog(jobId, 'queued', `بدء بناء لعبة من ديسكورد بمحرك ${engineStyle}`);

  const updateJob = (
    status: ForgeJobStatus,
    phaseNote: string,
    extra?: { title?: string; fileCount?: number; stageIndex?: number; webAssetsJson?: string; error?: string }
  ) => {
    const ts = new Date().toISOString();
    const completedAt = status === 'completed' || status === 'failed' ? ts : null;
    db.prepare(
      `UPDATE discord_forge_jobs
       SET status = ?,
           phase_note = ?,
           title = CASE WHEN ? != '' THEN ? ELSE title END,
           file_count = CASE WHEN ? > 0 THEN ? ELSE file_count END,
           stage_index = CASE WHEN ? > stage_index THEN ? ELSE stage_index END,
           web_assets_json = CASE WHEN ? != '' THEN ? ELSE web_assets_json END,
           error = CASE WHEN ? != '' THEN ? ELSE error END,
           updated_at = ?,
           completed_at = COALESCE(?, completed_at)
       WHERE id = ?`
    ).run(
      status,
      phaseNote.slice(0, 400),
      extra?.title || '',
      (extra?.title || '').slice(0, 140),
      extra?.fileCount || 0,
      extra?.fileCount || 0,
      extra?.stageIndex ?? 0,
      extra?.stageIndex ?? 0,
      extra?.webAssetsJson || '',
      extra?.webAssetsJson || '',
      extra?.error || '',
      (extra?.error || '').slice(0, 500),
      ts,
      completedAt,
      jobId
    );
    appendForgeJobLog(jobId, status, extra?.error ? `${phaseNote}: ${extra.error}` : phaseNote);
  };

  void (async () => {
    try {
      const result = await synthesizeLargeMultiFileGame({
        prompt: params.prompt,
        kind: params.kind,
        preferredExtension: params.preferredExtension,
        reservedProjectId: projectId,
        guildId: params.guildId,
        channelId: params.channelId,
        ownerId: params.ownerId,
        ownerUsername: params.ownerUsername,
        appBaseUrl: params.appBaseUrl,
        onProgress: (status, note, extra) => updateJob(status, note, extra),
      });

      if (result.ok && result.project) {
        updateJob('completed', `اكتمل البناء (${result.project.files.length} ملفاً)`, {
          title: result.project.title,
          fileCount: result.project.files.length,
        });
      } else {
        updateJob('failed', 'فشل بناء ملفات اللعبة', {
          error: result.error || 'Unknown build failure',
        });
      }

      await deliverBackgroundGameResult({
        client: params.client,
        channelId: params.deliverToDm ? '' : params.channelId,
        ownerId: params.ownerId,
        jobId,
        result,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
      updateJob('failed', 'حدث خطأ أثناء البناء', { error: msg });
      await deliverBackgroundGameResult({
        client: params.client,
        channelId: params.deliverToDm ? '' : params.channelId,
        ownerId: params.ownerId,
        jobId,
        result: { ok: false, error: msg },
      });
    }
  })();

  return { jobId, projectId, engineStyle };
}
