import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { rig } from './rig';
import { store, useStore, type Location } from '../lib/store';

import { gfx, sceneLoaders } from './registry';
import { preloadTower } from './parts/EiffelTower';
import { installAnimeStyle } from './anime';
import { loadBaked } from './parts/Baked';
import { stripBase } from '../lib/base';
import { HiddenItems } from './parts/HiddenItems';

// The tower is the first thing a guest should see: fetch it (and the street) the moment the engine loads.
installAnimeStyle(store.get().quality !== 'high');
preloadTower();
void loadBaked('street');
if (typeof window !== 'undefined' && (stripBase(window.location.pathname) === '/' || store.get().overStreet)) void sceneLoaders.street();
export { gfx, sceneLoaders };

const Lazy: Record<string, React.LazyExoticComponent<React.ComponentType>> = {};
function lazyScene(loc: Location) {
  const key = loc === 'guestlist' || loc === 'whispers' ? 'entrance' : loc;
  if (!Lazy[key]) Lazy[key] = lazy(sceneLoaders[loc]);
  return Lazy[key];
}

/** The visitor's own look-around (drag / pinch / wheel). Reset on room change and double-tap. */
export const userView = { yaw: 0, pitch: 0, zoom: 1 };
const userGoal = { yaw: 0, pitch: 0, zoom: 1 };
export function resetUserView() {
  userGoal.yaw = userGoal.pitch = 0;
  userGoal.zoom = 1;
}

function CameraRig() {
  const { camera, size } = useThree();
  const look = useRef(new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z));
  const p = useRef(new THREE.Vector2());
  const tilt = useRef(new THREE.Vector2());
  const yawS = useRef(0);
  const pitchS = useRef(0);
  const zoomS = useRef(1);

  useEffect(() => {
    const pts = new Map<number, { x: number; y: number }>();
    // A tap must never move the camera: if it did, the 3D object under the finger would slide
    // away before the finger lifts and the tap would be lost. Looking around starts past 8 px.
    const travel = new Map<number, number>();
    let pinchDist = 0;
    let lastTap = 0;
    const onCanvas = (e: Event) => (e.target as HTMLElement)?.tagName === 'CANVAS';
    const onDown = (e: PointerEvent) => {
      if (!onCanvas(e)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      travel.set(e.pointerId, 0);
      if (pts.size === 2) pinchDist = dist();
      const now = performance.now();
      if (pts.size === 1 && now - lastTap < 320) resetUserView();
      lastTap = now;
    };
    const dist = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y) || 1;
    };
    const onMove = (e: PointerEvent) => {
      if (pts.has(e.pointerId)) {
        const prev = pts.get(e.pointerId)!;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const moved = (travel.get(e.pointerId) ?? 0) + Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
        travel.set(e.pointerId, moved);
        if (pts.size === 1 && moved < 8) return;
        if (pts.size === 1) {
          // fingers move further per degree than a mouse, so touch is more sensitive
          const k = e.pointerType === 'touch' ? 0.009 : 0.005;
          userGoal.yaw = THREE.MathUtils.clamp(userGoal.yaw - (e.clientX - prev.x) * k, -1.1, 1.1);
          userGoal.pitch = THREE.MathUtils.clamp(userGoal.pitch - (e.clientY - prev.y) * k * 0.7, -0.45, 0.45);
        } else if (pts.size === 2) {
          const d = dist();
          userGoal.zoom = THREE.MathUtils.clamp(userGoal.zoom * (pinchDist / d), 0.55, 1.6);
          pinchDist = d;
        }
        return;
      }
      if (e.pointerType !== 'mouse') return;
      rig.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      rig.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      travel.delete(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      if (!onCanvas(e)) return;
      userGoal.zoom = THREE.MathUtils.clamp(userGoal.zoom * Math.exp(e.deltaY * 0.0012), 0.55, 1.6);
    };
    const onDouble = (e: MouseEvent) => onCanvas(e) && resetUserView();
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      tilt.current.set(THREE.MathUtils.clamp(e.gamma / 30, -1, 1), THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1));
      rig.pointer.x = tilt.current.x;
      rig.pointer.y = tilt.current.y;
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('dblclick', onDouble);
    window.addEventListener('deviceorientation', onTilt);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('dblclick', onDouble);
      window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);

  // A new room starts with the default composition.
  useEffect(() => {
    const off = store.subscribe(() => resetUserView());
    return () => {
      off();
    };
  }, []);

  useFrame((_, dt) => {
    const cam = camera as THREE.PerspectiveCamera;
    const k = 1 - Math.pow(0.0025, dt);
    const reduced = store.get().reducedMotion;
    const amt = reduced ? 0 : rig.parallax;
    p.current.lerp(rig.pointer as THREE.Vector2, 1 - Math.pow(0.02, dt));
    const narrow = size.width < size.height;

    // smooth the visitor's look-around towards its goal
    // follow the finger almost immediately (a touch of smoothing, no lag)
    const s = 1 - Math.pow(0.00002, dt);
    yawS.current += (userGoal.yaw - yawS.current) * s;
    pitchS.current += (userGoal.pitch - pitchS.current) * s;
    zoomS.current += (userGoal.zoom - zoomS.current) * s;
    userView.yaw = yawS.current;
    userView.pitch = pitchS.current;
    userView.zoom = zoomS.current;

    const goal = new THREE.Vector3(
      rig.pos.x + p.current.x * 0.32 * amt,
      rig.pos.y + p.current.y * 0.16 * amt,
      rig.pos.z,
    );
    cam.position.lerp(goal, k);

    // rotate the aim point around the camera by the visitor's yaw and pitch
    const aim = new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z).sub(cam.position);
    const len = aim.length();
    aim.applyAxisAngle(new THREE.Vector3(0, 1, 0), yawS.current);
    const right = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 1, 0)).normalize();
    aim.applyAxisAngle(right, pitchS.current).setLength(len);
    // the aim follows quickly so dragging feels direct, while scripted moves stay smooth
    look.current.lerp(cam.position.clone().add(aim), 1 - Math.pow(0.00001, dt));
    cam.lookAt(look.current);

    // Fit the room to the screen width on tall phones, then apply the visitor's zoom.
    const aspect = size.width / size.height;
    const base = rig.fov;
    // a middle ground: wide enough to see the room, close enough that things stay large (drag to look around)
    const fitted = narrow && rig.fit ? Math.min(84, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(26)) / aspect))) : base;
    const fov = THREE.MathUtils.clamp(Math.max(base, fitted) * zoomS.current, 25, 110);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/**
 * Phones compile shaders one by one and each contains its lighting code once per light, so this
 * is where the seconds go. On phones, every room is held to the same three point lights (the
 * strongest), with no spot lights. Identical light sets mean the street's compiled shaders are
 * reused in the hall and ballroom. Detail maps are dropped too: fewer shader variants.
 */
function PhoneBudget() {
  const { scene } = useThree();
  const roomScene = useStore((s) => s.scene);
  const seen = useRef(new WeakSet<THREE.Material>());
  const until = useRef(0);
  useEffect(() => {
    until.current = performance.now() + 9000; // rooms finish mounting within this window
  }, [roomScene]);
  useFrame(() => {
    if (performance.now() > until.current) return;
    const points: THREE.PointLight[] = [];
    scene.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isPointLight) points.push(l);
      if ((o as THREE.SpotLight).isSpotLight) o.visible = false;
      (o as THREE.DirectionalLight).castShadow &&= false;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && !Array.isArray(m) && m.isMeshStandardMaterial && !seen.current.has(m)) {
        seen.current.add(m);
        if (m.normalMap || m.roughnessMap || m.metalnessMap) {
          m.normalMap = m.roughnessMap = m.metalnessMap = null;
          m.needsUpdate = true;
        }
      }
    });
    points.sort((a, b) => b.intensity * b.distance - a.intensity * a.distance);
    points.forEach((l, i) => (l.visible = i < 3));
  }, -1);
  // three silent lights guarantee the count is always exactly three
  return (
    <>
      <pointLight intensity={0} distance={0.01} />
      <pointLight intensity={0} distance={0.01} />
      <pointLight intensity={0} distance={0.01} />
    </>
  );
}

function SceneSwitch() {
  const room = useStore((s) => s.scene);
  const overStreet = useStore((s) => s.overStreet);
  // Register over the street keeps the street in 3D
  const scene = room === 'guestlist' && overStreet ? 'street' : room;
  const Scene = lazyScene(scene);
  return (
    <Suspense fallback={null}>
      <Scene key={scene === 'guestlist' || scene === 'whispers' ? 'entrance' : scene} />
    </Suspense>
  );
}

export default function WorldCanvas() {
  const quality = useStore((s) => s.quality);
  const panelOpen = useStore((s) => s.panelOpen);
  const wallOpen = useStore((s) => s.wallOpen);
  // On phones, freeze the world while a form is open so typing stays instant.
  const small = typeof window !== 'undefined' && window.innerWidth < 640;
  // A struggling device only drops resolution. Turning shadows or lights off here (as it used to)
  // changed the light set, which recompiles every shader at once: three freezes in a row, a few
  // seconds after the street appeared. Resolution changes cost nothing to compile.
  const [degraded, setDegraded] = useState(false);
  const high = quality === 'high';
  const streetReady = useStore((s) => s.streetReady);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    // the first room is up (the street, or whichever room the visit began in) and has had a moment
    const t = window.setTimeout(() => setSettled(true), streetReady ? 4000 : 12000);
    return () => clearTimeout(t);
  }, [streetReady]);
  return (
    <Canvas
      className="!fixed inset-0"
      // the canvas owns its gestures: the browser must not steal swipes for scrolling or zoom
      style={{ touchAction: 'none' }}
      frameloop={(small && panelOpen) || wallOpen ? 'demand' : 'always'}
      // with real MSAA, 1.75x is as crisp as 2x was and a third cheaper to fill
      dpr={degraded ? [1, 1.25] : high ? [1.25, 1.75] : [1.5, 1.75]}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      shadows={high}
      camera={{ position: [0, 1.7, 8], fov: 42, near: 0.1, far: 900 }}
      onCreated={({ gl, scene, camera }) => {
        performance.mark('lw:canvas');
        gfx.gl = gl;
        gfx.scene = scene;
        gfx.camera = camera;
        // If the phone reclaims the GPU (backgrounded tab, memory pressure), let three.js restore it.
        gl.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault(), false);
        if (import.meta.env.DEV) (window as any).__lw = gfx;
        // Neutral keeps painted colour saturated. There is no post-processing stack: it bypassed
        // tone mapping (desktop and phones looked different) and glow comes from the halos instead.
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      {/* judged only once the first room has settled: compiling on arrival always looks slow */}
      {settled && <PerformanceMonitor onDecline={() => setDegraded(true)} flipflops={2} />}
      <AdaptiveDpr pixelated={false} />
      <CameraRig />
      {!high && <PhoneBudget />}
      <SceneSwitch />
      <HiddenItems />
    </Canvas>
  );
}
