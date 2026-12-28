import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, CloudRain, Compass, Sun } from 'lucide-react';

export type CharacterAnimState = 'idle' | 'walk' | 'sprint' | 'swim' | 'combat' | 'drive' | 'wave';
export type LightingPreset = 'dawn' | 'noon' | 'sunset' | 'night';
export type CameraFocus = 'world' | 'character' | 'building' | 'ocean' | 'vehicle';

interface EngineViewport3DProps {
  className?: string;
}

const ANIM_OPTIONS: Array<{ id: CharacterAnimState; label: string }> = [
  { id: 'idle', label: 'وقوف' },
  { id: 'walk', label: 'مشي' },
  { id: 'sprint', label: 'جري' },
  { id: 'swim', label: 'سباحة' },
  { id: 'combat', label: 'قتال' },
  { id: 'drive', label: 'قيادة' },
  { id: 'wave', label: 'تحية' },
];

const LIGHT_OPTIONS: Array<{ id: LightingPreset; label: string }> = [
  { id: 'dawn', label: 'فجر' },
  { id: 'noon', label: 'نهار' },
  { id: 'sunset', label: 'غروب' },
  { id: 'night', label: 'ليل' },
];

const CAM_OPTIONS: Array<{ id: CameraFocus; label: string }> = [
  { id: 'world', label: 'العالم' },
  { id: 'character', label: 'الشخصية' },
  { id: 'building', label: 'المباني' },
  { id: 'ocean', label: 'البحر' },
  { id: 'vehicle', label: 'السيارة' },
];

// Deterministic multi-octave terrain heightmap with coastal slope into ocean at +X
function groundHeightAt(x: number, z: number): number {
  const hills =
    Math.sin(x * 0.055) * Math.cos(z * 0.05) * 3.8 +
    Math.sin(x * 0.14 + z * 0.11) * 1.15 +
    Math.cos(x * 0.03 - z * 0.04) * 2.2;
  // Smooth coastal plateau around city center (-16..+6, -18..+18)
  const distCity = Math.hypot(x + 8, z);
  const plateauMask = Math.max(0, Math.min(1, (16 - distCity) / 10));
  const mixed = hills * (1 - plateauMask * 0.85) + 1.8 * plateauMask;
  // Slope down east (+X) into the ocean
  const coastDrop = Math.max(0, (x - 8) * 0.28);
  const seaFloor = x > 14 ? Math.max(-5.5, mixed - coastDrop) : mixed - coastDrop;
  // Slight raised ridge on west (-X)
  const westRidge = x < -20 ? Math.min(9.5, (-20 - x) * 0.26) : 0;
  return seaFloor + westRidge;
}

function createFacadeCanvasTexture(
  kind: 'glass' | 'brick' | 'concrete' | 'asphalt',
  seed: number,
  nightLit: boolean
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  if (kind === 'asphalt') {
    ctx.fillStyle = '#252932';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i++) {
      const v = 28 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    ctx.fillStyle = '#d9b543';
    for (let y = 0; y < size; y += 36) {
      ctx.fillRect(size / 2 - 4, y + 6, 8, 20);
    }
    ctx.fillStyle = 'rgba(226,232,240,0.45)';
    ctx.fillRect(10, 0, 5, size);
    ctx.fillRect(size - 15, 0, 5, size);
  } else if (kind === 'glass') {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#1e3a5f');
    grad.addColorStop(1, '#0f1c2e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const cols = 6;
    const rows = 8;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = nightLit ? rand() > 0.35 : rand() > 0.72;
        ctx.fillStyle = lit
          ? rand() > 0.45
            ? 'rgba(255, 224, 150, 0.85)'
            : 'rgba(130, 210, 255, 0.7)'
          : 'rgba(15, 28, 46, 0.82)';
        ctx.fillRect(c * cw + 4, r * ch + 4, cw - 8, ch - 8);
        // subtle specular streak
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(c * cw + 4, r * ch + 4, (cw - 8) * 0.35, ch - 8);
      }
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(size, r * ch);
      ctx.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, size);
      ctx.stroke();
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#6c3e32';
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < 16; r++) {
      const y = r * 16;
      const offset = r % 2 === 0 ? 0 : 16;
      for (let c = -1; c < 9; c++) {
        const x = c * 32 + offset;
        const shade = Math.floor(rand() * 26 - 13);
        ctx.fillStyle = `rgb(${112 + shade}, ${62 + Math.floor(shade * 0.6)}, ${48 + Math.floor(shade * 0.5)})`;
        ctx.fillRect(x + 1, y + 1, 30, 14);
      }
    }
    // Windows embedded
    for (let wr = 0; wr < 4; wr++) {
      for (let wc = 0; wc < 4; wc++) {
        const wx = 18 + wc * 60;
        const wy = 18 + wr * 60;
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(wx - 3, wy - 3, 30, 38);
        const lit = nightLit ? rand() > 0.3 : rand() > 0.8;
        ctx.fillStyle = lit ? '#ffd993' : '#1b2838';
        ctx.fillRect(wx, wy, 24, 32);
        ctx.fillStyle = '#9ca3af';
        ctx.fillRect(wx - 4, wy + 31, 32, 4);
      }
    }
  } else {
    ctx.fillStyle = '#64707d';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2000; i++) {
      const v = 90 + Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
      ctx.fillRect(rand() * size, rand() * size, 3, 3);
    }
    for (let wr = 0; wr < 4; wr++) {
      for (let wc = 0; wc < 5; wc++) {
        const wx = 14 + wc * 48;
        const wy = 20 + wr * 58;
        const lit = nightLit ? rand() > 0.42 : rand() > 0.85;
        ctx.fillStyle = lit ? '#ffe6a8' : '#223142';
        ctx.fillRect(wx, wy, 28, 30);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, wy, 28, 30);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

interface HumanoidRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  elbowL: THREE.Group;
  shoulderR: THREE.Group;
  elbowR: THREE.Group;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  rifle: THREE.Group;
}

function buildHumanoidRig(): HumanoidRig {
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xcf9b78, roughness: 0.62, metalness: 0.02 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.72, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82, metalness: 0.02 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.08 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.88 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.85, emissive: 0x0c4a6e, emissiveIntensity: 0.6 });
  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.32, metalness: 0.82 });
  const gunWood = new THREE.MeshStandardMaterial({ color: 0x6d3f22, roughness: 0.65, metalness: 0.05 });

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0);
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.22), pantsMat);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  const spine = new THREE.Group();
  spine.position.set(0, 0.09, 0);
  pelvis.add(spine);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.22, 12), vestMat);
  abdomen.position.y = 0.11;
  abdomen.castShadow = true;
  spine.add(abdomen);

  const chest = new THREE.Group();
  chest.position.set(0, 0.22, 0);
  spine.add(chest);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.24), jacketMat);
  torso.position.y = 0.18;
  torso.castShadow = true;
  chest.add(torso);

  const armorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.27), vestMat);
  armorPlate.position.set(0, 0.19, 0.01);
  chest.add(armorPlate);

  const neck = new THREE.Group();
  neck.position.set(0, 0.36, 0);
  chest.add(neck);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 10), skinMat);
  neckMesh.position.y = 0.05;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.11, 0);
  neck.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), skinMat);
  skull.scale.set(0.92, 1.08, 0.96);
  skull.position.y = 0.14;
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hair.position.set(0, 0.17, -0.01);
  head.add(hair);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.055, 0.08), visorMat);
  visor.position.set(0, 0.16, 0.115);
  head.add(visor);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.275, 0.32, 0);
    chest.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 6, 10), jacketMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 6, 10), skinMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.065), vestMat);
    hand.position.y = -0.26;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Rifle attached to right hand socket (visible in combat state)
  const rifle = new THREE.Group();
  rifle.position.set(0, -0.26, 0.08);
  rifle.rotation.set(Math.PI * 0.45, 0, 0);
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.46), gunMetal);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 8), gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, 0.38);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.24), gunWood);
  stock.position.set(0, -0.01, -0.32);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.18, 0.075), gunMetal);
  mag.position.set(0, -0.1, 0.08);
  mag.rotation.x = 0.22;
  rifle.add(receiver, barrel, stock, mag);
  rifle.visible = false;
  armR.elbow.add(rifle);

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.07, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.28, 6, 10), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.28, 6, 10), pantsMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.24), shoeMat);
    shoe.position.set(0, -0.4, 0.05);
    shoe.castShadow = true;
    knee.add(shoe);

    return { hip, knee };
  };

  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    root,
    pelvis,
    spine,
    chest,
    neck,
    head,
    shoulderL: armL.shoulder,
    elbowL: armL.elbow,
    shoulderR: armR.shoulder,
    elbowR: armR.elbow,
    hipL: legL.hip,
    kneeL: legL.knee,
    hipR: legR.hip,
    kneeR: legR.knee,
    rifle,
  };
}

function updateHumanoidPose(rig: HumanoidRig, state: CharacterAnimState, t: number): void {
  rig.rifle.visible = state === 'combat';
  // Reset baseline rotations
  rig.root.rotation.set(0, 0, 0);
  rig.pelvis.position.y = 0.96;
  rig.pelvis.rotation.set(0, 0, 0);
  rig.spine.rotation.set(0, 0, 0);
  rig.chest.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.shoulderL.rotation.set(0, 0, 0.14);
  rig.shoulderR.rotation.set(0, 0, -0.14);
  rig.elbowL.rotation.set(-0.18, 0, 0);
  rig.elbowR.rotation.set(-0.18, 0, 0);
  rig.hipL.rotation.set(0, 0, 0);
  rig.hipR.rotation.set(0, 0, 0);
  rig.kneeL.rotation.set(0.06, 0, 0);
  rig.kneeR.rotation.set(0.06, 0, 0);

  if (state === 'idle') {
    const breath = Math.sin(t * 2.1);
    rig.chest.rotation.x = breath * 0.03;
    rig.pelvis.position.y = 0.96 + breath * 0.012;
    rig.shoulderL.rotation.z = 0.14 + breath * 0.03;
    rig.shoulderR.rotation.z = -0.14 - breath * 0.03;
    rig.head.rotation.y = Math.sin(t * 0.85) * 0.22;
  } else if (state === 'walk' || state === 'sprint') {
    const spd = state === 'sprint' ? 10.5 : 5.4;
    const amp = state === 'sprint' ? 0.92 : 0.56;
    const ph = t * spd;
    rig.hipL.rotation.x = Math.sin(ph) * amp;
    rig.hipR.rotation.x = -Math.sin(ph) * amp;
    rig.kneeL.rotation.x = Math.max(0.08, Math.sin(ph - 0.8) * amp * 1.15);
    rig.kneeR.rotation.x = Math.max(0.08, -Math.sin(ph - 0.8) * amp * 1.15);
    rig.shoulderL.rotation.x = -Math.sin(ph) * amp * 0.78;
    rig.shoulderR.rotation.x = Math.sin(ph) * amp * 0.78;
    rig.elbowL.rotation.x = state === 'sprint' ? -1.15 : -0.35 - Math.max(0, Math.sin(ph)) * 0.35;
    rig.elbowR.rotation.x = state === 'sprint' ? -1.15 : -0.35 - Math.max(0, -Math.sin(ph)) * 0.35;
    rig.pelvis.position.y = 0.94 + Math.abs(Math.sin(ph)) * (state === 'sprint' ? 0.085 : 0.045);
    rig.spine.rotation.x = state === 'sprint' ? 0.26 : 0.07;
    rig.chest.rotation.y = Math.sin(ph) * (state === 'sprint' ? 0.22 : 0.14);
  } else if (state === 'swim') {
    const ph = t * 4.2;
    rig.root.rotation.x = 1.25;
    rig.pelvis.position.y = 0.28 + Math.sin(ph * 0.5) * 0.09;
    rig.shoulderL.rotation.set(Math.sin(ph) * 1.25 - 0.4, 0, 0.35);
    rig.shoulderR.rotation.set(-Math.sin(ph) * 1.25 - 0.4, 0, -0.35);
    rig.elbowL.rotation.x = -0.35;
    rig.elbowR.rotation.x = -0.35;
    rig.hipL.rotation.x = Math.sin(ph * 2) * 0.42;
    rig.hipR.rotation.x = -Math.sin(ph * 2) * 0.42;
    rig.kneeL.rotation.x = 0.35;
    rig.kneeR.rotation.x = 0.35;
    rig.head.rotation.x = -0.78;
  } else if (state === 'combat') {
    const sway = Math.sin(t * 2.6);
    rig.pelvis.position.y = 0.9;
    rig.spine.rotation.set(0.14, -0.22, 0);
    rig.head.rotation.set(-0.08, 0.22, 0);
    rig.hipL.rotation.x = -0.24;
    rig.kneeL.rotation.x = 0.36;
    rig.hipR.rotation.x = 0.18;
    rig.kneeR.rotation.x = 0.24;
    rig.shoulderR.rotation.set(-1.35 + sway * 0.04, 0.16, -0.1);
    rig.elbowR.rotation.set(-0.35, 0, 0);
    rig.shoulderL.rotation.set(-1.28 + sway * 0.04, -0.45, 0.18);
    rig.elbowL.rotation.set(-0.62, 0, 0);
  } else if (state === 'drive') {
    const steer = Math.sin(t * 1.8) * 0.25;
    rig.pelvis.position.y = 0.62;
    rig.hipL.rotation.x = -1.35;
    rig.hipR.rotation.x = -1.35;
    rig.kneeL.rotation.x = 1.45;
    rig.kneeR.rotation.x = 1.45;
    rig.shoulderL.rotation.set(-1.05 + steer * 0.2, 0.25, 0.12);
    rig.shoulderR.rotation.set(-1.05 - steer * 0.2, -0.25, -0.12);
    rig.elbowL.rotation.x = -0.55;
    rig.elbowR.rotation.x = -0.55;
    rig.head.rotation.y = steer * 0.4;
  } else if (state === 'wave') {
    const w = Math.sin(t * 7.5);
    rig.shoulderR.rotation.set(-0.2, 0, -2.55 + w * 0.32);
    rig.elbowR.rotation.set(0, 0, -0.35 + w * 0.22);
    rig.head.rotation.z = Math.sin(t * 2.5) * 0.08;
    rig.chest.rotation.z = -0.05;
  }
}

export default function EngineViewport3D({ className = '' }: EngineViewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [animState, setAnimState] = useState<CharacterAnimState>('walk');
  const [lighting, setLighting] = useState<LightingPreset>('sunset');
  const [cameraFocus, setCameraFocus] = useState<CameraFocus>('world');
  const [rainOn, setRainOn] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);

  const stateRef = useRef<{
    animState: CharacterAnimState;
    lighting: LightingPreset;
    cameraFocus: CameraFocus;
    rainOn: boolean;
  }>({ animState, lighting, cameraFocus, rainOn });

  useEffect(() => {
    stateRef.current = { animState, lighting, cameraFocus, rainOn };
  }, [animState, lighting, cameraFocus, rainOn]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software GL cleanly before creating renderer
    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let isSoftwareGl = false;
    if (probeGl) {
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      const rStr = dbg ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      isSoftwareGl = /swiftshader|llvmpipe|software|mesa/i.test(rStr);
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0xd99b72, 0.009);
    scene.fog = fog;
    scene.background = new THREE.Color(0xc98863);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 800) / (container.clientHeight || 500),
      0.1,
      400
    );
    camera.position.set(22, 14, 24);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 4;
    controls.maxDistance = 85;
    controls.target.set(-4, 2.5, 0);
    controls.update();

    // Lights
    const hemiLight = new THREE.HemisphereLight(0xffe4c4, 0x334155, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffb577, 2.6);
    sunLight.position.set(34, 18, 22);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 120;
      sunLight.shadow.camera.left = -40;
      sunLight.shadow.camera.right = 40;
      sunLight.shadow.camera.top = 40;
      sunLight.shadow.camera.bottom = -40;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    // 1. Procedural Multi-Biome Heightmap Terrain
    const terrainSize = 96;
    const terrainSegs = isSoftwareGl ? 48 : 80;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const vy = groundHeightAt(vx, vz);
      posAttr.setY(i, vy);
      if (vy < -0.5) {
        tmpColor.setHex(0x28434a); // seabed
      } else if (vy < 0.8) {
        tmpColor.setHex(0xcab082); // wet/dry beach sand
      } else if (vy < 3.4) {
        tmpColor.setHex(0x4a6b43); // coastal grass
      } else if (vy < 6.8) {
        tmpColor.setHex(0x5b6156); // rocky slope
      } else {
        tmpColor.setHex(0x888f8a); // mountain peak
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // Coastal Asphalt Road Terrace
    const roadTex = createFacadeCanvasTexture('asphalt', 11, false);
    roadTex.repeat.set(1, 7);
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.28, 48),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.72, metalness: 0.06 })
    );
    road.position.set(1.5, groundHeightAt(1.5, 0) - 0.08, 0);
    road.receiveShadow = true;
    scene.add(road);

    // 2. Animated Gerstner Ocean Surface
    const oceanGeo = new THREE.PlaneGeometry(140, 140, isSoftwareGl ? 36 : 72, isSoftwareGl ? 36 : 72);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanUniforms = { uTime: { value: 0 } };
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0b5270,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.88,
    });
    oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = oceanUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           varying float vWaveH;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float w1 = sin(position.x * 0.24 + uTime * 1.65) * 0.22;
           float w2 = cos(position.z * 0.31 + uTime * 1.35) * 0.16;
           float w3 = sin((position.x * 0.45 - position.z * 0.38) + uTime * 2.15) * 0.08;
           transformed.y += (w1 + w2 + w3);
           vWaveH = w1 + w2 + w3;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vWaveH;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float foam = smoothstep(0.24, 0.44, vWaveH);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.94, 0.98), foam * 0.65);`
        );
    };
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(28, 0.0, 0);
    ocean.receiveShadow = true;
    scene.add(ocean);

    // 3. Multi-Part Realistic Buildings grounded flush on terrain
    const nightMaterials: THREE.MeshStandardMaterial[] = [];
    const dayTextures: THREE.CanvasTexture[] = [];
    const nightTextures: THREE.CanvasTexture[] = [];
    const addBuilding = (
      x: number,
      z: number,
      w: number,
      h: number,
      d: number,
      kind: 'glass' | 'brick' | 'concrete',
      seed: number
    ) => {
      const group = new THREE.Group();
      const baseY = groundHeightAt(x, z);
      group.position.set(x, baseY, z);

      const dTex = createFacadeCanvasTexture(kind, seed, false);
      const nTex = createFacadeCanvasTexture(kind, seed, true);
      dayTextures.push(dTex);
      nightTextures.push(nTex);

      const mat = new THREE.MeshStandardMaterial({
        map: dTex,
        roughness: kind === 'glass' ? 0.2 : 0.78,
        metalness: kind === 'glass' ? 0.65 : 0.08,
      });
      nightMaterials.push(mat);

      // Deep foundation plinth extending below ground so slopes never float
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.8, 3.2, d + 0.8),
        new THREE.MeshStandardMaterial({ color: 0x333a44, roughness: 0.9 })
      );
      plinth.position.y = -1.2;
      plinth.receiveShadow = true;
      group.add(plinth);

      // Main structure
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      body.position.y = h / 2 + 0.35;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Cornice parapet trim
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.45, 0.48, d + 0.45),
        new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.7 })
      );
      cornice.position.y = h + 0.55;
      group.add(cornice);

      // Ground awning
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, 0.16, 1.35),
        new THREE.MeshStandardMaterial({ color: kind === 'brick' ? 0x991b1b : 0x1e40af, roughness: 0.65 })
      );
      awning.position.set(0, 2.75, d / 2 + 0.55);
      awning.rotation.x = 0.16;
      group.add(awning);

      // Rooftop HVAC & Antenna beacon
      const hvac = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, 1.1, d * 0.28),
        new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.6, metalness: 0.4 })
      );
      hvac.position.set(-w * 0.18, h + 1.25, -d * 0.12);
      group.add(hvac);

      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.12, h > 13 ? 4.2 : 2.1, 8),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 })
      );
      mast.position.set(w * 0.24, h + (h > 13 ? 2.7 : 1.7), d * 0.16);
      group.add(mast);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xff3b30 })
      );
      beacon.position.set(w * 0.24, h + (h > 13 ? 4.85 : 2.8), d * 0.16);
      group.add(beacon);

      scene.add(group);
    };

    addBuilding(-9.5, -7.5, 7.2, 16.5, 6.8, 'glass', 1);
    addBuilding(-11.5, 3.8, 6.4, 9.8, 6.2, 'brick', 2);
    addBuilding(-8.2, 13.0, 7.0, 12.2, 5.8, 'concrete', 3);
    addBuilding(-18.5, -2.5, 6.2, 11.4, 6.0, 'glass', 4);

    // 4. Instanced Coastal Palm Trees (24 instances)
    const palmCoords: Array<[number, number, number]> = [
      [8.2, -14, 1.0], [7.8, -8, 1.1], [8.5, -2, 0.95], [7.4, 5, 1.08], [8.0, 11, 0.92], [8.6, 17, 1.15],
      [-2.8, -14, 1.05], [-3.2, -4, 0.92], [-3.0, 7, 1.02], [-3.4, 15, 0.98],
      [-15.5, 12, 1.12], [-17, -13, 1.04], [10.4, -10.5, 0.85], [10.2, 2.2, 0.9], [9.8, 8.6, 0.88],
      [6.2, -18, 1.05], [6.6, 19, 1.0], [-5.8, -17, 0.95], [-14.2, -16, 1.06], [-21, 7, 1.1],
      [-22, -9, 1.0], [11.0, -5, 0.82], [11.2, 13.5, 0.86], [-1, 18.5, 0.95],
    ];
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 4.4, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e5239, roughness: 0.92 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCoords.length);
    const crownGeo = new THREE.ConeGeometry(1.7, 1.65, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2e6f3a, roughness: 0.78 });
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, palmCoords.length);
    const dummy = new THREE.Object3D();
    palmCoords.forEach(([px, pz, sc], i) => {
      const py = groundHeightAt(px, pz);
      dummy.position.set(px, py + 2.0 * sc, pz);
      dummy.rotation.set(0.06, i * 1.1, 0.05);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px + 0.14 * sc, py + 4.35 * sc, pz + 0.1 * sc);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sc * 1.1, sc * 0.85, sc * 1.1);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    });
    trunkInst.castShadow = true;
    crownInst.castShadow = true;
    scene.add(trunkInst, crownInst);

    // 5. Multi-Part Cruiser Vehicle on Road
    const vehicle = new THREE.Group();
    const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.72 });
    const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.08, metalness: 0.92 });
    const carTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.56, 4.3), carBodyMat);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 2.05), carGlassMat);
    cabin.position.set(0, 1.12, -0.15);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 1.65), carBodyMat);
    roof.position.set(0, 1.4, -0.15);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.28), carTrimMat);
    spoiler.position.set(0, 1.08, -1.96);
    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
    headL.position.set(-0.62, 0.68, 2.16);
    const headR = headL.clone();
    headR.position.x = 0.62;
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.08), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    tailL.position.set(-0.6, 0.68, -2.16);
    const tailR = tailL.clone();
    tailR.position.x = 0.6;
    vehicle.add(chassis, cabin, roof, spoiler, headL, headR, tailL, tailR);

    const wheels: THREE.Mesh[] = [];
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.85 });
    [
      [-0.96, 0.36, 1.32],
      [0.96, 0.36, 1.32],
      [-0.96, 0.36, -1.32],
      [0.96, 0.36, -1.32],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, wy, wz);
      w.castShadow = true;
      vehicle.add(w);
      wheels.push(w);
    });
    const roadBaseY = groundHeightAt(1.5, 0) + 0.06;
    vehicle.position.set(1.5, roadBaseY, 6);
    scene.add(vehicle);

    // 6. Articulated Hierarchical Humanoid Character
    const heroRig = buildHumanoidRig();
    heroRig.root.position.set(5.4, groundHeightAt(5.4, 2.5), 2.5);
    scene.add(heroRig.root);

    // 7. Rain Weather System (Points)
    const rainCount = 900;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 65;
      rainPositions[i * 3 + 1] = Math.random() * 28;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 65;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.14, transparent: true, opacity: 0.65 })
    );
    rainPoints.visible = false;
    scene.add(rainPoints);

    // Lighting presets helper
    let appliedLight: LightingPreset | null = null;
    const applyLighting = (preset: LightingPreset) => {
      if (appliedLight === preset) return;
      appliedLight = preset;
      const isNight = preset === 'night';
      nightMaterials.forEach((m, idx) => {
        m.map = isNight ? nightTextures[idx] : dayTextures[idx];
        m.emissive = new THREE.Color(isNight ? 0x1a140c : 0x000000);
        m.emissiveMap = isNight ? nightTextures[idx] : null;
        m.emissiveIntensity = isNight ? 1.15 : 0;
        m.needsUpdate = true;
      });
      if (preset === 'dawn') {
        scene.background = new THREE.Color(0x9fb8d1);
        fog.color.setHex(0xb3c7db);
        sunLight.color.setHex(0xffd7b0);
        sunLight.intensity = 1.9;
        sunLight.position.set(36, 12, -20);
        hemiLight.intensity = 0.85;
      } else if (preset === 'noon') {
        scene.background = new THREE.Color(0x78b4e6);
        fog.color.setHex(0xa8d0f0);
        sunLight.color.setHex(0xfff5e4);
        sunLight.intensity = 2.8;
        sunLight.position.set(18, 42, 16);
        hemiLight.intensity = 1.1;
      } else if (preset === 'sunset') {
        scene.background = new THREE.Color(0xc98863);
        fog.color.setHex(0xd99b72);
        sunLight.color.setHex(0xffa463);
        sunLight.intensity = 2.55;
        sunLight.position.set(36, 14, 18);
        hemiLight.intensity = 0.78;
      } else {
        scene.background = new THREE.Color(0x0b1120);
        fog.color.setHex(0x0d1528);
        sunLight.color.setHex(0x7ba4d9);
        sunLight.intensity = 0.85;
        sunLight.position.set(-22, 28, 16);
        hemiLight.intensity = 0.35;
      }
    };

    // Camera preset lerping
    const desiredCamPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    let lastFocus: CameraFocus | null = null;
    let camLerpActive = false;

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Cancel camera auto-lerp when user drags
    const cancelLerp = () => {
      camLerpActive = false;
    };
    controls.addEventListener('start', cancelLerp);

    let disposed = false;
    let rafId = 0;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const st = stateRef.current;

      applyLighting(st.lighting);
      oceanUniforms.uTime.value = t;

      // Vehicle gentle coastal patrol
      const carZ = Math.sin(t * 0.28) * 15;
      const prevZ = vehicle.position.z;
      vehicle.position.z = carZ;
      vehicle.rotation.y = carZ >= prevZ ? 0 : Math.PI;
      wheels.forEach((w) => {
        w.rotation.x += Math.abs(carZ - prevZ) * 2.5;
      });

      // Humanoid placement (swim moves hero out into the ocean waves!)
      if (st.animState === 'swim') {
        heroRig.root.position.set(17.5 + Math.sin(t * 0.5) * 1.4, -0.35, 3 + Math.cos(t * 0.35) * 2.0);
        heroRig.root.rotation.y = t * 0.25;
      } else if (st.animState === 'drive') {
        heroRig.root.position.set(vehicle.position.x - 0.32, roadBaseY + 0.15, vehicle.position.z);
        heroRig.root.rotation.y = vehicle.rotation.y;
      } else {
        heroRig.root.position.set(5.4, groundHeightAt(5.4, 2.5), 2.5);
        heroRig.root.rotation.y = st.animState === 'wave' ? 0.5 : 0.2;
      }
      updateHumanoidPose(heroRig, st.animState, t);

      // Rain update
      rainPoints.visible = st.rainOn;
      if (st.rainOn) {
        const rp = rainGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let ry = rp.getY(i) - dt * 26;
          if (ry < 0) ry = 28;
          rp.setY(i, ry);
        }
        rp.needsUpdate = true;
      }

      // Camera focus transitions
      if (st.cameraFocus !== lastFocus) {
        lastFocus = st.cameraFocus;
        camLerpActive = true;
        if (st.cameraFocus === 'world') {
          desiredCamPos.set(24, 15, 26);
          desiredTarget.set(-3, 2.5, 0);
        } else if (st.cameraFocus === 'character') {
          desiredCamPos.set(heroRig.root.position.x + 3.2, heroRig.root.position.y + 2.1, heroRig.root.position.z + 3.8);
          desiredTarget.set(heroRig.root.position.x, heroRig.root.position.y + 1.15, heroRig.root.position.z);
        } else if (st.cameraFocus === 'building') {
          desiredCamPos.set(3.5, 11.5, 13.5);
          desiredTarget.set(-10, 7.5, -1.5);
        } else if (st.cameraFocus === 'ocean') {
          desiredCamPos.set(32, 6.5, 18);
          desiredTarget.set(16, 0.5, 0);
        } else if (st.cameraFocus === 'vehicle') {
          desiredCamPos.set(vehicle.position.x + 5.5, roadBaseY + 2.8, vehicle.position.z + 6.5);
          desiredTarget.set(vehicle.position.x, roadBaseY + 0.9, vehicle.position.z);
        }
      }
      if (camLerpActive) {
        camera.position.lerp(desiredCamPos, Math.min(1, dt * 4));
        controls.target.lerp(desiredTarget, Math.min(1, dt * 4.5));
        if (camera.position.distanceTo(desiredCamPos) < 0.25) camLerpActive = false;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        rafId = window.setTimeout(() => {
          if (!disposed) requestAnimationFrame(tick);
        }, 48);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.clearTimeout(rafId);
      cancelAnimationFrame(rafId);
      controls.removeEventListener('start', cancelLerp);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className={`relative h-full w-full overflow-hidden bg-[#090b10] ${className}`}>
      <div ref={containerRef} className="h-full w-full" />

      {/* Minimal title badge — solid dark surface, zero backdrop-blur over WebGL */}
      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0b0e15] px-3 py-1.5 text-xs text-slate-200">
        <Compass className="h-3.5 w-3.5 text-indigo-400" />
        <span className="font-semibold">معاينة المحرك 3D الحية</span>
        <span className="text-slate-600">·</span>
        <span className="text-slate-400">تضاريس · بحر · مباني · أنيميشن</span>
      </div>

      {/* Collapsible bottom control dock — keeps 3D viewport unobstructed */}
      <div className="absolute right-3 bottom-3 left-3 flex flex-col items-center gap-1.5">
        <button
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex h-7 items-center gap-1.5 rounded-t-lg rounded-b-lg border border-slate-700/80 bg-[#0b0e15] px-3 text-[11px] font-medium text-slate-300 transition-colors hover:border-indigo-500/60 hover:text-white"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'إخفاء أدوات المحرك' : 'أدوات المحرك والأنيميشن'}</span>
        </button>

        {dockOpen && (
          <div className="flex w-full max-w-4xl flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-slate-700/80 bg-[#0b0e15] px-3 py-2.5 text-xs">
            {/* Animation states */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="ml-1 text-[11px] font-semibold text-slate-400">الأنيميشن:</span>
              {ANIM_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setAnimState(opt.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    animState === opt.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="hidden h-4 w-px bg-slate-800 sm:block" />

            {/* Camera focus */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="ml-1 text-[11px] font-semibold text-slate-400">الكاميرا:</span>
              {CAM_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setCameraFocus(opt.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    cameraFocus === opt.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="hidden h-4 w-px bg-slate-800 sm:block" />

            {/* Lighting & Weather */}
            <div className="flex flex-wrap items-center gap-1">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              {LIGHT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setLighting(opt.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    lighting === opt.id
                      ? 'bg-slate-100 text-slate-900'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                onClick={() => setRainOn((v) => !v)}
                className={`mr-1 inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  rainOn
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <CloudRain className="h-3.5 w-3.5" />
                مطر
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
