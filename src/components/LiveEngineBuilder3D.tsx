import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Globe, Layers, Play, Sparkles } from 'lucide-react';

export interface SourcedTextureMeta {
  slot: string;
  labelAr: string;
  source: string;
  license?: string;
  dataUrl: string;
}

export interface SourcedModelMeta {
  id: string;
  category?: string;
  name: string;
  labelAr: string;
  source: string;
  url: string;
  license?: string;
  animations?: string[];
}

export interface JobWebAssets {
  summaryAr?: string;
  textures?: SourcedTextureMeta[];
  models?: SourcedModelMeta[];
  animations?: SourcedModelMeta[];
}

interface LiveEngineBuilder3DProps {
  stageIndex: number;
  webAssetsJson?: string;
  title?: string;
  isBuilding?: boolean;
}

const STAGE_LABELS = [
  { id: 1, label: 'الأرضية' },
  { id: 2, label: 'التكستشر' },
  { id: 3, label: 'المباني' },
  { id: 4, label: 'سيارات/أنيميشن' },
  { id: 5, label: 'البحر والإضاءة' },
];

function heightAt(x: number, z: number): number {
  const hills =
    Math.sin(x * 0.065) * Math.cos(z * 0.06) * 2.8 +
    Math.sin(x * 0.14 + z * 0.11) * 0.7;
  const distRoad = Math.abs(z);
  const roadFlat = Math.max(0, Math.min(1, (distRoad - 4.5) / 5));
  const coastDrop = Math.max(0, (x - 14) * 0.25);
  return hills * roadFlat - coastDrop;
}

function loadTextureFromDataUrl(url: string | undefined, repeatX = 4, repeatY = 4): THREE.Texture | null {
  if (!url) return null;
  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function LiveEngineBuilder3D({
  stageIndex,
  webAssetsJson,
  title,
  isBuilding,
}: LiveEngineBuilder3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [overrideStage, setOverrideStage] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);

  const webAssets = useMemo<JobWebAssets>(() => {
    if (!webAssetsJson) return {};
    try {
      return JSON.parse(webAssetsJson) as JobWebAssets;
    } catch {
      return {};
    }
  }, [webAssetsJson]);

  const effectiveStage = overrideStage ?? (stageIndex > 0 ? stageIndex : isBuilding ? 1 : 5);

  const texMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of webAssets.textures || []) {
      map[t.slot] = t.dataUrl;
    }
    return map;
  }, [webAssets.textures]);

  // Clear manual scrubber override when live job advances
  useEffect(() => {
    if (isBuilding && overrideStage !== null) {
      setOverrideStage(null);
    }
  }, [stageIndex, isBuilding, overrideStage]);

  const startReplay = () => {
    if (replaying) return;
    setReplaying(true);
    setOverrideStage(1);
    let s = 1;
    const timer = window.setInterval(() => {
      s += 1;
      if (s > 5) {
        window.clearInterval(timer);
        setReplaying(false);
        setOverrideStage(null);
      } else {
        setOverrideStage(s);
      }
    }, 1350);
  };

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const w = host.clientWidth || 560;
    const h = host.clientHeight || 300;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(effectiveStage >= 5 ? '#0f172a' : '#090c13');
    if (effectiveStage >= 5) {
      scene.fog = new THREE.FogExp2('#162138', 0.012);
    }

    const camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 260);
    camera.position.set(28, 19, 34);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = effectiveStage >= 3;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = effectiveStage >= 5 ? 1.15 : 1.0;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 1.5, 0);
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 8;
    controls.maxDistance = 85;

    // Lights
    const hemi = new THREE.HemisphereLight(
      effectiveStage >= 5 ? 0x93c5fd : 0xcbd5e1,
      effectiveStage >= 5 ? 0x1e293b : 0x0f172a,
      effectiveStage >= 5 ? 1.1 : 0.85
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(effectiveStage >= 5 ? 0xffd6a5 : 0xffffff, effectiveStage >= 5 ? 2.2 : 1.3);
    sun.position.set(24, 34, 18);
    sun.castShadow = effectiveStage >= 3;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    // Base engineering grid
    const grid = new THREE.GridHelper(64, 32, 0x334155, 0x1e293b);
    grid.position.y = -0.05;
    scene.add(grid);

    // Loaded web textures
    const grassTex = loadTextureFromDataUrl(texMap.terrain_grass, 7, 7);
    const asphaltTex = loadTextureFromDataUrl(texMap.road_asphalt, 10, 1);
    const brickTex = loadTextureFromDataUrl(texMap.building_brick, 2, 2);
    const facadeTex = loadTextureFromDataUrl(texMap.building_facade, 2, 4);

    // ── STAGE 1+: Terrain Heightmap & Ground ─────────────────────────────
    const tGeo = new THREE.PlaneGeometry(58, 52, 42, 38);
    tGeo.rotateX(-Math.PI / 2);
    const pos = tGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, heightAt(vx, vz));
    }
    tGeo.computeVertexNormals();

    const terrainMat =
      effectiveStage >= 2
        ? new THREE.MeshStandardMaterial({
            map: grassTex || undefined,
            color: grassTex ? 0xffffff : 0x3f6212,
            roughness: 0.9,
            metalness: 0.04,
          })
        : new THREE.MeshStandardMaterial({
            color: 0x475569,
            wireframe: true,
          });
    const terrain = new THREE.Mesh(tGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // ── STAGE 2+: Textured Asphalt Highway Road ──────────────────────────
    if (effectiveStage >= 2) {
      const roadGeo = new THREE.PlaneGeometry(50, 7.6);
      roadGeo.rotateX(-Math.PI / 2);
      const roadMat = new THREE.MeshStandardMaterial({
        map: asphaltTex || undefined,
        color: asphaltTex ? 0xffffff : 0x1e293b,
        roughness: 0.78,
      });
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.position.set(-4, 0.08, 0);
      road.receiveShadow = true;
      scene.add(road);

      // Dashed yellow lane line
      for (let rx = -24; rx < 18; rx += 4.2) {
        const dash = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, 0.22).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        dash.position.set(rx, 0.11, 0);
        scene.add(dash);
      }
    }

    // ── STAGE 3+: Textured Buildings, Skyscrapers & Palms ────────────────
    if (effectiveStage >= 3) {
      const buildings: Array<[number, number, number, number, number, boolean]> = [
        [-18, -11, 6, 13, 6, true],
        [-9, -11, 5.5, 9, 5, false],
        [0, -11.5, 6.5, 16, 6, true],
        [-16, 11.5, 6, 8, 5.5, false],
        [-7, 12, 7, 11, 5.5, true],
        [3, 11.5, 5.5, 7, 5.5, false],
      ];
      buildings.forEach(([bx, bz, bw, bh, bd, isGlass], idx) => {
        const baseH = Math.max(0, heightAt(bx, bz));
        const mat = new THREE.MeshStandardMaterial({
          map: isGlass ? facadeTex || undefined : brickTex || undefined,
          color: isGlass ? (facadeTex ? 0xe0f2fe : 0x1e3a5f) : brickTex ? 0xffffff : 0x7c2d12,
          roughness: isGlass ? 0.25 : 0.85,
          metalness: isGlass ? 0.55 : 0.05,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
        mesh.position.set(bx, baseH + bh / 2 - 0.3, bz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        // Glowing rooftop beacon on skyscrapers when Stage 5
        if (effectiveStage >= 5 && isGlass) {
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 12, 12),
            new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0xf43f5e : 0x38bdf8 })
          );
          beacon.position.set(bx, baseH + bh + 0.1, bz);
          scene.add(beacon);
        }
      });

      // Simple coastal palm/tree accents
      const treeCoords: Array<[number, number]> = [
        [10, -7],
        [12, 7],
        [11, -13],
        [9, 13],
        [-22, 6],
        [-22, -6],
      ];
      treeCoords.forEach(([tx, tz]) => {
        const ty = heightAt(tx, tz);
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.24, 3.2, 6),
          new THREE.MeshStandardMaterial({ color: 0x713f12 })
        );
        trunk.position.set(tx, ty + 1.5, tz);
        scene.add(trunk);
        const crown = new THREE.Mesh(
          new THREE.ConeGeometry(1.5, 2.2, 7),
          new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 })
        );
        crown.position.set(tx, ty + 3.4, tz);
        scene.add(crown);
      });
    }

    // ── STAGE 4+: Fleet of Cars & Animated Rigged Characters ─────────────
    const cars: Array<{ group: THREE.Group; speed: number; dir: number; laneZ: number }> = [];
    const chars: Array<{ group: THREE.Group; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh; leftArm: THREE.Mesh; rightArm: THREE.Mesh; phase: number }> = [];

    if (effectiveStage >= 4) {
      const carColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xe2e8f0, 0xa855f7];
      carColors.forEach((col, idx) => {
        const car = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(2.9, 0.65, 1.45),
          new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.25 })
        );
        body.position.y = 0.55;
        body.castShadow = true;
        car.add(body);

        const cabin = new THREE.Mesh(
          new THREE.BoxGeometry(1.45, 0.52, 1.25),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.15 })
        );
        cabin.position.set(-0.1, 1.05, 0);
        car.add(cabin);

        // 4 wheels
        [
          [-0.9, 0.28, 0.72],
          [0.9, 0.28, 0.72],
          [-0.9, 0.28, -0.72],
          [0.9, 0.28, -0.72],
        ].forEach(([wx, wy, wz]) => {
          const wh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.28, 0.22, 12).rotateX(Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: 0x090b10 })
          );
          wh.position.set(wx, wy, wz);
          car.add(wh);
        });

        const dir = idx % 2 === 0 ? 1 : -1;
        const laneZ = dir === 1 ? 1.85 : -1.85;
        car.position.set(-20 + idx * 7, 0.12, laneZ);
        if (dir === -1) car.rotation.y = Math.PI;
        scene.add(car);
        cars.push({ group: car, speed: 5 + (idx % 3) * 1.9, dir, laneZ });
      });

      // Articulated animated humanoid characters along sidewalk
      const charPositions: Array<[number, number, number]> = [
        [-4, 5.2, 0x38bdf8],
        [4, -5.2, 0xf43f5e],
        [-12, 5.1, 0xfacc15],
      ];
      charPositions.forEach(([cx, cz, shirt], idx) => {
        const g = new THREE.Group();
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 12),
          new THREE.MeshStandardMaterial({ color: 0xf1c27d })
        );
        head.position.y = 1.72;
        g.add(head);

        const torso = new THREE.Mesh(
          new THREE.BoxGeometry(0.48, 0.62, 0.26),
          new THREE.MeshStandardMaterial({ color: shirt })
        );
        torso.position.y = 1.18;
        g.add(torso);

        const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
        const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.66, 0.2), legMat);
        leftLeg.position.set(-0.13, 0.48, 0);
        const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.66, 0.2), legMat);
        rightLeg.position.set(0.13, 0.48, 0);
        g.add(leftLeg, rightLeg);

        const armMat = new THREE.MeshStandardMaterial({ color: shirt });
        const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.56, 0.16), armMat);
        leftArm.position.set(-0.34, 1.14, 0);
        const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.56, 0.16), armMat);
        rightArm.position.set(0.34, 1.14, 0);
        g.add(leftArm, rightArm);

        g.position.set(cx, 0.12, cz);
        scene.add(g);
        chars.push({ group: g, leftLeg, rightLeg, leftArm, rightArm, phase: idx * 1.4 });
      });
    }

    // ── STAGE 5: Animated Ocean Waves & Mission Beacon ───────────────────
    let oceanGeo: THREE.PlaneGeometry | null = null;
    if (effectiveStage >= 5) {
      oceanGeo = new THREE.PlaneGeometry(34, 62, 24, 24);
      oceanGeo.rotateX(-Math.PI / 2);
      const oceanMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.12,
        metalness: 0.55,
        transparent: true,
        opacity: 0.86,
      });
      const ocean = new THREE.Mesh(oceanGeo, oceanMat);
      ocean.position.set(27, -1.1, 0);
      scene.add(ocean);

      // Glowing mission objective marker pillar
      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 8, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.4, side: THREE.DoubleSide })
      );
      marker.position.set(2, 4, 5.2);
      scene.add(marker);
    }

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const dt = Math.min(0.05, clock.getDelta() || 0.016);

      // Gentle camera orbit drift while building
      if (isBuilding || replaying) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.8;
      } else {
        controls.autoRotate = false;
      }

      // Move cars smoothly along highway
      for (const c of cars) {
        c.group.position.x += c.dir * c.speed * 0.025 * (dt > 0 ? 1 : 1);
        if (c.dir === 1 && c.group.position.x > 16) c.group.position.x = -24;
        if (c.dir === -1 && c.group.position.x < -24) c.group.position.x = 16;
      }

      // Animate character rigs (Walk/Run limb swing!)
      for (const ch of chars) {
        const s = Math.sin(t * 6.5 + ch.phase);
        ch.leftLeg.rotation.x = s * 0.55;
        ch.rightLeg.rotation.x = -s * 0.55;
        ch.leftArm.rotation.x = -s * 0.48;
        ch.rightArm.rotation.x = s * 0.48;
        ch.group.position.y = 0.12 + Math.abs(Math.cos(t * 6.5 + ch.phase)) * 0.06;
      }

      // Animate ocean waves in Stage 5
      if (oceanGeo) {
        const op = oceanGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < op.count; i++) {
          const ox = op.getX(i);
          const oz = op.getZ(i);
          op.setY(i, Math.sin(ox * 0.35 + t * 2.2) * 0.24 + Math.cos(oz * 0.3 + t * 1.7) * 0.18);
        }
        op.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!host) return;
      const nw = host.clientWidth || 560;
      const nh = host.clientHeight || 300;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
    };
  }, [effectiveStage, texMap, isBuilding, replaying]);

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#070a11] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-white">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>شاشة البناء المباشر 3D {title ? `— ${title}` : ''}</span>
        </div>
        <button
          onClick={startReplay}
          disabled={replaying}
          className="inline-flex h-6 items-center gap-1 rounded-md bg-amber-500/20 px-2 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
        >
          <Play className="h-2.5 w-2.5" />
          {replaying ? 'يعرض...' : 'إعادة عرض البناء'}
        </button>
      </div>

      {/* Live interactive 3D viewport */}
      <div className="relative h-56 w-full overflow-hidden rounded-lg border border-slate-800/90 bg-black sm:h-64">
        <div ref={mountRef} className="h-full w-full" />
        <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/70 px-2 py-1 text-[10px] font-bold text-amber-300 backdrop-blur">
          المرحلة {effectiveStage}/5 · {STAGE_LABELS[effectiveStage - 1]?.label || 'مكتمل'}
        </div>
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-0.5 text-[9px] text-slate-300">
          اسحب للتدوير · عجلة الفأرة للتقريب
        </div>
      </div>

      {/* Stage scrubber buttons */}
      <div className="flex flex-wrap gap-1">
        {STAGE_LABELS.map((st) => {
          const active = effectiveStage === st.id;
          const reached = (stageIndex || 5) >= st.id;
          return (
            <button
              key={st.id}
              onClick={() => {
                setReplaying(false);
                setOverrideStage(st.id);
              }}
              className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                active
                  ? 'border-indigo-500 bg-indigo-600/25 text-white'
                  : reached
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500/50'
                    : 'border-slate-800/60 bg-slate-950 text-slate-500'
              }`}
            >
              <Layers className="h-2.5 w-2.5" />
              {st.id}. {st.label}
            </button>
          );
        })}
      </div>

      {/* Sourced Web Assets Showcase (real textures + models + animations) */}
      {(webAssets.textures?.length || webAssets.models?.length || webAssets.animations?.length) ? (
        <div className="space-y-2 border-t border-slate-800/80 pt-2">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
              <Globe className="h-3 w-3" />
              أصول جُلبت من الويب
            </span>
            <span>{webAssets.summaryAr || ''}</span>
          </div>

          {webAssets.textures && webAssets.textures.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {webAssets.textures.map((tex) => (
                <div
                  key={tex.slot}
                  title={`${tex.labelAr} (${tex.source})`}
                  className="w-20 shrink-0 overflow-hidden rounded border border-slate-700/80 bg-[#0d111a]"
                >
                  <img src={tex.dataUrl} alt={tex.labelAr} className="h-12 w-full object-cover" />
                  <div className="truncate px-1 py-0.5 text-[8px] font-semibold text-slate-200">
                    {tex.labelAr.replace('تكستر ', '')}
                  </div>
                  <div className="truncate px-1 pb-0.5 text-[7px] text-slate-500">{tex.source}</div>
                </div>
              ))}
            </div>
          )}

          {((webAssets.models && webAssets.models.length > 0) || (webAssets.animations && webAssets.animations.length > 0)) && (
            <div className="flex flex-wrap gap-1">
              {[...(webAssets.models || []), ...(webAssets.animations || [])].slice(0, 6).map((m) => (
                <a
                  key={m.id}
                  href={m.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#0f1420] px-1.5 py-0.5 text-[9px] text-sky-300 hover:border-sky-500"
                >
                  <Box className="h-2.5 w-2.5" />
                  {m.labelAr.slice(0, 28)}
                </a>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
