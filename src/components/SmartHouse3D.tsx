import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Lightbulb, Camera, Palette } from 'lucide-react';

export interface SmartHouseState {
  lights: {
    living: boolean;
    desk: boolean;
    bedroom: boolean;
    ceiling: boolean;
  };
  decor: {
    walls: string;
    sofa: string;
    rug: string;
    desk: string;
    ambiance: 'cozy' | 'cyber' | 'daylight' | 'night';
  };
  cameraTarget: 'overview' | 'desk' | 'sofa' | 'bed' | 'window' | 'lamp';
}

export interface SmartHouse3DHandle {
  controlLight: (room: 'living' | 'desk' | 'bedroom' | 'ceiling' | 'all', state: 'on' | 'off') => void;
  changeDecor: (item: 'walls' | 'sofa' | 'rug' | 'desk' | 'ambiance', colorOrStyle: string) => void;
  lookAt: (target: SmartHouseState['cameraTarget']) => void;
  captureSnapshot: () => string | null;
}

interface SmartHouse3DProps {
  houseState: SmartHouseState;
  onStateChange?: (next: SmartHouseState) => void;
  onVisionCapture?: (snapshotDataUrl: string, target: string) => void;
}

// Pre-allocated math helpers outside render loop (zero GC churn)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

const CAMERA_PRESETS: Record<SmartHouseState['cameraTarget'], { pos: [number, number, number]; look: [number, number, number] }> = {
  overview: { pos: [5.4, 4.3, 5.8], look: [0, 0.9, -0.3] },
  desk: { pos: [-1.1, 1.9, 1.4], look: [-2.1, 1.0, -1.65] },
  sofa: { pos: [0.8, 1.65, 2.2], look: [0.85, 0.55, -0.35] },
  bed: { pos: [1.1, 2.1, 0.6], look: [2.25, 0.75, -1.45] },
  window: { pos: [0.0, 1.85, 2.0], look: [-0.2, 1.65, -2.9] },
  lamp: { pos: [-1.4, 1.9, 1.9], look: [-2.4, 1.35, 0.6] },
};

const AMBIANCE_MAP: Record<
  SmartHouseState['decor']['ambiance'],
  { bg: number; fog: number; key: number; keyInt: number; hemiSky: number; hemiGnd: number; hemiInt: number; ceilingColor: number; windowGlow: number }
> = {
  cozy: {
    bg: 0x0f1117,
    fog: 0x0f1117,
    key: 0xffd2a1,
    keyInt: 1.5,
    hemiSky: 0x7b96c4,
    hemiGnd: 0x2d241c,
    hemiInt: 0.75,
    ceilingColor: 0xffe4bd,
    windowGlow: 0x2a3b61,
  },
  cyber: {
    bg: 0x090813,
    fog: 0x090813,
    key: 0x67e8f9,
    keyInt: 1.15,
    hemiSky: 0x7c3aed,
    hemiGnd: 0x111827,
    hemiInt: 0.85,
    ceilingColor: 0x818cf8,
    windowGlow: 0x3b1d6a,
  },
  daylight: {
    bg: 0x1f2836,
    fog: 0x1f2836,
    key: 0xfff8eb,
    keyInt: 2.35,
    hemiSky: 0xb7d5f6,
    hemiGnd: 0x4b4237,
    hemiInt: 1.1,
    ceilingColor: 0xffffff,
    windowGlow: 0x8ec5fc,
  },
  night: {
    bg: 0x07080d,
    fog: 0x07080d,
    key: 0x5c729e,
    keyInt: 0.45,
    hemiSky: 0x283655,
    hemiGnd: 0x111318,
    hemiInt: 0.35,
    ceilingColor: 0xffcf96,
    windowGlow: 0x111936,
  },
};

function createWoodFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3b2e26';
  ctx.fillRect(0, 0, 256, 256);

  const plankH = 32;
  for (let row = 0; row < 8; row++) {
    const shade = (row % 3) * 8 - 8;
    ctx.fillStyle = `rgb(${62 + shade}, ${47 + shade}, ${38 + shade})`;
    ctx.fillRect(0, row * plankH + 1, 256, plankH - 2);
    // Subtle grain streaks
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    ctx.fillRect(0, row * plankH + 8, 256, 1);
    ctx.fillRect(0, row * plankH + 20, 256, 1);
    // Vertical seam
    const seamX = ((row * 97) % 210) + 20;
    ctx.fillStyle = '#251c17';
    ctx.fillRect(seamX, row * plankH, 2, plankH);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

function createMonitorTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(10, 10, 56, 124);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(18, 24, 38, 6);
  ctx.fillStyle = '#475569';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(18, 40 + i * 12, 34, 4);
  }
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(76, 10, 170, 124);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(88, 24, 92, 6);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(88, 40, 140, 4);
  ctx.fillRect(88, 52, 118, 4);
  ctx.fillRect(88, 64, 130, 4);
  ctx.fillStyle = '#6366f1';
  ctx.fillRect(88, 88, 64, 24);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(160, 88, 64, 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

const SmartHouse3D = forwardRef<SmartHouse3DHandle, SmartHouse3DProps>(function SmartHouse3D(
  { houseState, onStateChange, onVisionCapture },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef<SmartHouseState>(houseState);
  stateRef.current = houseState;

  const sceneApiRef = useRef<{
    applyState: (st: SmartHouseState) => void;
    transitionTo: (target: SmartHouseState['cameraTarget']) => void;
    captureSnapshot: () => string | null;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly for rendering cost (never alter scene geometry)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 260);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1117);
    scene.fog = new THREE.Fog(0x0f1117, 10, 22);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 45);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    // Ultra-lightweight pixel ratio cap for 2GB RAM mobile browsers
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    // Procedural RoomEnvironment reflections (zero external HDR files)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.look);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 2.1;
    controls.maxDistance = 10.5;
    controls.update();

    // ── Procedural Textures ──
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createWoodFloorTexture(maxAniso);
    const screenTex = createMonitorTexture(maxAniso);

    // ── Shared Disposable Materials ──
    const wallMat = new THREE.MeshStandardMaterial({ color: stateRef.current.decor.walls, roughness: 0.88, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.55, metalness: 0.25 });
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.05 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: stateRef.current.decor.sofa, roughness: 0.9, metalness: 0.02 });
    const pillowMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.85, metalness: 0.02 });
    const rugMat = new THREE.MeshStandardMaterial({ color: stateRef.current.decor.rug, roughness: 0.96, metalness: 0.0 });
    const deskTopMat = new THREE.MeshStandardMaterial({ color: stateRef.current.decor.desk, roughness: 0.65, metalness: 0.08 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x20242d, roughness: 0.3, metalness: 0.85 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.18, metalness: 0.92 });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.25, metalness: 0.05 });
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveMap: screenTex,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0x2a3b61,
      emissive: 0x2a3b61,
      emissiveIntensity: 0.65,
      roughness: 0.12,
      metalness: 0.3,
    });
    const ceilingBulbMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe4bd, emissiveIntensity: 1.5, roughness: 0.2 });
    const deskBulbMat = new THREE.MeshStandardMaterial({ color: 0xffe8c2, emissive: 0x7dd3fc, emissiveIntensity: 1.4, roughness: 0.2 });
    const livingBulbMat = new THREE.MeshStandardMaterial({ color: 0xffdfae, emissive: 0xffb36b, emissiveIntensity: 1.4, roughness: 0.2 });
    const bedBulbMat = new THREE.MeshStandardMaterial({ color: 0xffd7a3, emissive: 0xfda4af, emissiveIntensity: 1.2, roughness: 0.2 });

    // ── Room Shell Group ──
    const floor = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.16, 5.8), floorMat);
    floor.position.set(0, -0.08, 0);
    floor.receiveShadow = true;
    scene.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.1, 0.18), wallMat);
    backWall.position.set(0, 1.55, -2.9);
    backWall.receiveShadow = true;
    scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.1, 5.8), wallMat);
    leftWall.position.set(-3.2, 1.55, 0);
    leftWall.receiveShadow = true;
    scene.add(leftWall);

    // Baseboards
    const backBase = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.12, 0.04), trimMat);
    backBase.position.set(0, 0.06, -2.79);
    scene.add(backBase);
    const leftBase = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 5.7), trimMat);
    leftBase.position.set(-3.09, 0.06, 0);
    scene.add(leftBase);

    // Panoramic Night Window (composite frame + mullions + glowing glass)
    const windowGroup = new THREE.Group();
    windowGroup.position.set(0.05, 1.75, -2.78);
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.08), trimMat);
    const winPane = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.32, 0.05), windowGlassMat);
    winPane.position.z = 0.02;
    const winMullionV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.35, 0.07), trimMat);
    winMullionV.position.z = 0.03;
    const winSill = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.07, 0.2), trimMat);
    winSill.position.set(0, -0.76, 0.06);
    windowGroup.add(winFrame, winPane, winMullionV, winSill);
    scene.add(windowGroup);

    // Ceiling Light Fixture (multi-part pendant)
    const ceilingGroup = new THREE.Group();
    ceilingGroup.position.set(0, 2.95, -0.2);
    const cMount = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.06, 16), metalMat);
    const cRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8), chromeMat);
    cRod.position.y = -0.18;
    const cShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 0.18, 20), trimMat);
    cShade.position.y = -0.36;
    const cBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), ceilingBulbMat);
    cBulb.position.y = -0.44;
    ceilingGroup.add(cMount, cRod, cShade, cBulb);
    scene.add(ceilingGroup);

    // ── Living Zone: Rug + Composite 7-part Sofa + Coffee Table ──
    const rug = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.025, 2.1), rugMat);
    rug.position.set(0.25, 0.014, 0.35);
    rug.receiveShadow = true;
    scene.add(rug);

    const sofa = new THREE.Group();
    sofa.position.set(0.25, 0, 0.75);
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 0.88), trimMat);
    sofaBase.position.y = 0.18;
    sofaBase.castShadow = true;
    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.18, 0.78), sofaMat);
    sofaSeat.position.set(0, 0.39, -0.02);
    sofaSeat.castShadow = true;
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.62, 0.2), sofaMat);
    sofaBack.position.set(0, 0.64, 0.34);
    sofaBack.castShadow = true;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.86), sofaMat);
    armL.position.set(-1.02, 0.44, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.86), sofaMat);
    armR.position.set(1.02, 0.44, 0);
    const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.12), pillowMat);
    pillow1.position.set(-0.68, 0.62, 0.16);
    pillow1.rotation.z = 0.12;
    const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.12), pillowMat);
    pillow2.position.set(0.68, 0.62, 0.16);
    pillow2.rotation.z = -0.14;
    sofa.add(sofaBase, sofaSeat, sofaBack, armL, armR, pillow1, pillow2);
    scene.add(sofa);

    const coffeeTable = new THREE.Group();
    coffeeTable.position.set(0.25, 0, -0.22);
    const ctTop = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.62), deskTopMat);
    ctTop.position.y = 0.36;
    ctTop.castShadow = true;
    coffeeTable.add(ctTop);
    for (const lx of [-0.48, 0.48]) {
      for (const lz of [-0.24, 0.24]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.35, 8), metalMat);
        leg.position.set(lx, 0.175, lz);
        coffeeTable.add(leg);
      }
    }
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12), ceramicMat);
    mug.position.set(-0.2, 0.435, 0.04);
    coffeeTable.add(mug);
    scene.add(coffeeTable);

    // ── Desk / AI OS Zone (composite 9-part setup) ──
    const desk = new THREE.Group();
    desk.position.set(-2.05, 0, -1.75);
    const dTop = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.85), deskTopMat);
    dTop.position.y = 0.78;
    dTop.castShadow = true;
    desk.add(dTop);
    for (const lx of [-0.82, 0.82]) {
      for (const lz of [-0.34, 0.34]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.76, 0.055), metalMat);
        leg.position.set(lx, 0.38, lz);
        desk.add(leg);
      }
    }
    // Dual Monitor + Stand
    const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.06), metalMat);
    monStand.position.set(0, 0.96, -0.22);
    const monFrame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.56, 0.04), trimMat);
    monFrame.position.set(0, 1.18, -0.2);
    const monScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.5), screenMat);
    monScreen.position.set(0, 1.18, -0.178);
    // Keyboard
    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.16), metalMat);
    keyboard.position.set(0, 0.825, 0.14);
    // Desk Lamp
    const dlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.03, 12), metalMat);
    dlBase.position.set(0.68, 0.83, -0.12);
    const dlStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 8), chromeMat);
    dlStem.position.set(0.68, 1.02, -0.12);
    const dlHead = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.13, 12), deskBulbMat);
    dlHead.position.set(0.62, 1.18, -0.12);
    dlHead.rotation.z = 0.5;
    desk.add(monStand, monFrame, monScreen, keyboard, dlBase, dlStem, dlHead);
    scene.add(desk);

    // Studio Chair
    const chair = new THREE.Group();
    chair.position.set(-2.05, 0, -0.82);
    const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.05, 12), metalMat);
    cBase.position.y = 0.05;
    const cPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), chromeMat);
    cPole.position.y = 0.26;
    const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.5), sofaMat);
    cSeat.position.y = 0.48;
    const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.58, 0.08), sofaMat);
    cBack.position.set(0, 0.8, 0.22);
    chair.add(cBase, cPole, cSeat, cBack);
    scene.add(chair);

    // ── Bedroom Zone (composite bed + nightstand + warm lamp) ──
    const bed = new THREE.Group();
    bed.position.set(2.15, 0, -1.5);
    const bFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.26, 2.2), deskTopMat);
    bFrame.position.y = 0.15;
    bFrame.castShadow = true;
    const bHead = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.96, 0.12), deskTopMat);
    bHead.position.set(0, 0.52, -1.06);
    const bMattress = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.22, 2.02), new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.92 }));
    bMattress.position.y = 0.38;
    const bBlanket = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.14, 1.25), pillowMat);
    bBlanket.position.set(0, 0.45, 0.34);
    const bPillow = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.4), ceramicMat);
    bPillow.position.set(0, 0.52, -0.72);
    bed.add(bFrame, bHead, bMattress, bBlanket, bPillow);
    scene.add(bed);

    const nightstand = new THREE.Group();
    nightstand.position.set(1.05, 0, -2.28);
    const nsBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.44), deskTopMat);
    nsBody.position.y = 0.23;
    const nsShade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.22, 12), bedBulbMat);
    nsShade.position.y = 0.62;
    nightstand.add(nsBody, nsShade);
    scene.add(nightstand);

    // ── Floor Standing Lamp (Living Light) ──
    const floorLamp = new THREE.Group();
    floorLamp.position.set(-2.55, 0, 0.8);
    const flBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 16), metalMat);
    flBase.position.y = 0.02;
    const flPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.65, 8), chromeMat);
    flPole.position.y = 0.85;
    const flShade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.36, 16), livingBulbMat);
    flShade.position.y = 1.72;
    floorLamp.add(flBase, flPole, flShade);
    scene.add(floorLamp);

    // ── Indoor Potted Plant ──
    const plant = new THREE.Group();
    plant.position.set(-2.6, 0, 2.05);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.36, 12), new THREE.MeshStandardMaterial({ color: 0x8c5230, roughness: 0.88 }));
    pot.position.y = 0.18;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6f4e, roughness: 0.78 });
    const leaf1 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 7), leafMat);
    leaf1.position.set(0, 0.66, 0);
    const leaf2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 7), leafMat);
    leaf2.position.set(0.14, 0.58, 0.08);
    leaf2.rotation.z = -0.35;
    const leaf3 = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.48, 7), leafMat);
    leaf3.position.set(-0.14, 0.56, -0.06);
    leaf3.rotation.z = 0.32;
    plant.add(pot, leaf1, leaf2, leaf3);
    scene.add(plant);

    // ── Balanced Lighting Rig (1 shadow caster max for 2GB RAM) ──
    const hemiLight = new THREE.HemisphereLight(0x7b96c4, 0x2d241c, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffd2a1, 1.5);
    keyLight.position.set(4.5, 6.2, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -5;
      keyLight.shadow.camera.right = 5;
      keyLight.shadow.camera.top = 5;
      keyLight.shadow.camera.bottom = -5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const ceilingLight = new THREE.PointLight(0xffe4bd, 4.5, 11, 2);
    ceilingLight.position.set(0, 2.42, -0.2);
    scene.add(ceilingLight);

    const livingLight = new THREE.PointLight(0xffb36b, 3.8, 7.5, 2);
    livingLight.position.set(-2.35, 1.65, 0.8);
    scene.add(livingLight);

    const deskLight = new THREE.PointLight(0x7dd3fc, 3.2, 5.5, 2);
    deskLight.position.set(-1.55, 1.25, -1.75);
    scene.add(deskLight);

    const bedroomLight = new THREE.PointLight(0xfda4af, 2.8, 5.5, 2);
    bedroomLight.position.set(1.05, 0.85, -2.15);
    scene.add(bedroomLight);

    // ── On-Demand Rendering Loop + Software-GL Fence Pacing ──
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let isTransitioning = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const delta = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        renderDirty = false;

        if (isTransitioning) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 5.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 5.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 5.5, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 5.5, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 5.5, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 5.5, delta);
          const dist = camera.position.distanceTo(_targetPos) + controls.target.distanceTo(_targetLook);
          if (dist < 0.04) {
            isTransitioning = false;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('start', () => {
      isTransitioning = false;
    });
    controls.addEventListener('change', requestRender);

    const applyState = (st: SmartHouseState) => {
      const amb = AMBIANCE_MAP[st.decor.ambiance] || AMBIANCE_MAP.cozy;
      (scene.background as THREE.Color).setHex(amb.bg);
      if (scene.fog instanceof THREE.Fog) scene.fog.color.setHex(amb.fog);
      keyLight.color.setHex(amb.key);
      keyLight.intensity = amb.keyInt;
      hemiLight.color.setHex(amb.hemiSky);
      hemiLight.groundColor.setHex(amb.hemiGnd);
      hemiLight.intensity = amb.hemiInt;
      windowGlassMat.color.setHex(amb.windowGlow);
      windowGlassMat.emissive.setHex(amb.windowGlow);

      ceilingLight.color.setHex(amb.ceilingColor);
      ceilingLight.intensity = st.lights.ceiling ? 4.5 : 0;
      ceilingBulbMat.emissiveIntensity = st.lights.ceiling ? 1.5 : 0.05;

      livingLight.intensity = st.lights.living ? 3.8 : 0;
      livingBulbMat.emissiveIntensity = st.lights.living ? 1.4 : 0.05;

      deskLight.intensity = st.lights.desk ? 3.2 : 0;
      deskBulbMat.emissiveIntensity = st.lights.desk ? 1.4 : 0.05;

      bedroomLight.intensity = st.lights.bedroom ? 2.8 : 0;
      bedBulbMat.emissiveIntensity = st.lights.bedroom ? 1.2 : 0.05;

      wallMat.color.set(st.decor.walls);
      sofaMat.color.set(st.decor.sofa);
      rugMat.color.set(st.decor.rug);
      deskTopMat.color.set(st.decor.desk);

      requestRender();
    };

    const transitionTo = (target: SmartHouseState['cameraTarget']) => {
      const preset = CAMERA_PRESETS[target] || CAMERA_PRESETS.overview;
      _targetPos.set(...preset.pos);
      _targetLook.set(...preset.look);
      isTransitioning = true;
      requestRender();
    };

    const captureSnapshot = (): string | null => {
      try {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/jpeg', 0.65);
      } catch {
        return null;
      }
    };

    sceneApiRef.current = { applyState, transitionTo, captureSnapshot };
    applyState(stateRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);

      // Thorough GPU/CPU memory disposal (critical for 2GB RAM devices)
      floorTex.dispose();
      screenTex.dispose();
      envTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
  }, []);

  // Push React state updates into Three.js scene without re-mounting WebGL
  useEffect(() => {
    sceneApiRef.current?.applyState(houseState);
  }, [houseState]);

  useImperativeHandle(ref, () => ({
    controlLight: (room, state) => {
      const on = state === 'on';
      const cur = stateRef.current;
      const next: SmartHouseState = {
        ...cur,
        lights:
          room === 'all'
            ? { living: on, desk: on, bedroom: on, ceiling: on }
            : { ...cur.lights, [room]: on },
      };
      onStateChange?.(next);
      sceneApiRef.current?.applyState(next);
    },
    changeDecor: (item, colorOrStyle) => {
      const cur = stateRef.current;
      const next: SmartHouseState = {
        ...cur,
        decor:
          item === 'ambiance'
            ? { ...cur.decor, ambiance: colorOrStyle as SmartHouseState['decor']['ambiance'] }
            : { ...cur.decor, [item]: colorOrStyle },
      };
      onStateChange?.(next);
      sceneApiRef.current?.applyState(next);
    },
    lookAt: (target) => {
      const cur = stateRef.current;
      const next: SmartHouseState = { ...cur, cameraTarget: target };
      onStateChange?.(next);
      sceneApiRef.current?.transitionTo(target);
    },
    captureSnapshot: () => sceneApiRef.current?.captureSnapshot() || null,
  }));

  const handleToggleLight = (room: keyof SmartHouseState['lights']) => {
    const next: SmartHouseState = {
      ...houseState,
      lights: { ...houseState.lights, [room]: !houseState.lights[room] },
    };
    onStateChange?.(next);
  };

  const handleAmbiance = (amb: SmartHouseState['decor']['ambiance']) => {
    const next: SmartHouseState = {
      ...houseState,
      decor: { ...houseState.decor, ambiance: amb },
    };
    onStateChange?.(next);
  };

  const handleLookAndInspect = (target: SmartHouseState['cameraTarget']) => {
    sceneApiRef.current?.transitionTo(target);
    const next: SmartHouseState = { ...houseState, cameraTarget: target };
    onStateChange?.(next);
    window.setTimeout(() => {
      const snap = sceneApiRef.current?.captureSnapshot();
      if (snap && onVisionCapture) {
        onVisionCapture(snap, target);
      }
    }, 650);
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-[#0f1117] border border-white/10">
      {/* Dedicated isolated container for WebGL canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0f1117] text-sm text-zinc-300">
          تم إيقاف WebGL مؤقتاً لحماية ذاكرة الجهاز — يرجى إعادة تحميل المشهد.
        </div>
      )}

      {/* Minimal top-left room label (static, zero pulsating dots) */}
      <div className="pointer-events-none absolute top-3 left-3 rounded-lg bg-[#141720]/90 px-3 py-1.5 text-xs text-zinc-200 border border-white/10">
        Smart Room · {houseState.decor.ambiance} · {houseState.cameraTarget}
      </div>

      {/* Collapsible Unified Bottom Control Dock (solid rgba, NO backdrop-filter over WebGL) */}
      <div className="absolute bottom-3 left-1/2 z-10 w-[94%] max-w-[700px] -translate-x-1/2">
        <div className="mb-1 flex justify-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="flex items-center gap-1 rounded-md bg-[#141720]/95 px-2.5 py-1 text-[11px] font-medium text-zinc-300 border border-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {dockOpen ? 'إخفاء التحكم' : 'إظهار التحكم'}
          </button>
        </div>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#141720]/95 p-2.5 border border-white/10">
            {/* Light zone toggles */}
            <div className="flex items-center gap-1">
              <Lightbulb className="h-3.5 w-3.5 text-amber-400 shrink-0 mx-1" />
              {(['ceiling', 'living', 'desk', 'bedroom'] as const).map((room) => (
                <button
                  key={room}
                  type="button"
                  onClick={() => handleToggleLight(room)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    houseState.lights[room]
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                      : 'bg-zinc-900 text-zinc-400 border border-white/5 hover:text-zinc-200'
                  }`}
                >
                  {room === 'ceiling' ? 'السقف' : room === 'living' ? 'الصالة' : room === 'desk' ? 'المكتب' : 'النوم'}
                </button>
              ))}
            </div>

            {/* Ambiance presets */}
            <div className="flex items-center gap-1">
              <Palette className="h-3.5 w-3.5 text-sky-400 shrink-0 mx-1" />
              {(['cozy', 'cyber', 'daylight', 'night'] as const).map((amb) => (
                <button
                  key={amb}
                  type="button"
                  onClick={() => handleAmbiance(amb)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    houseState.decor.ambiance === amb
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                      : 'bg-zinc-900 text-zinc-400 border border-white/5 hover:text-zinc-200'
                  }`}
                >
                  {amb}
                </button>
              ))}
            </div>

            {/* Look & Vision Snapshot */}
            <div className="flex items-center gap-1">
              <Camera className="h-3.5 w-3.5 text-emerald-400 shrink-0 mx-1" />
              {(['overview', 'desk', 'sofa', 'bed'] as const).map((tgt) => (
                <button
                  key={tgt}
                  type="button"
                  onClick={() => handleLookAndInspect(tgt)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    houseState.cameraTarget === tgt
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                      : 'bg-zinc-900 text-zinc-400 border border-white/5 hover:text-zinc-200'
                  }`}
                >
                  {tgt === 'overview' ? 'شامل' : tgt === 'desk' ? 'المكتب' : tgt === 'sofa' ? 'الكنب' : 'السرير'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

export default SmartHouse3D;
