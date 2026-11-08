import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { rig } from './rig';
import { store, useStore, type Location } from '../lib/store';

import { gfx, sceneLoaders } from './registry';
import { preloadTower } from './parts/EiffelTower';

// The tower is the first thing a guest should see: fetch it (and the street) the moment the engine loads.
preloadTower();
if (typeof window !== 'undefined' && window.location.pathname === '/') void sceneLoaders.street();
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

function SceneSwitch() {
  const scene = useStore((s) => s.scene);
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
  const [degraded, setDegraded] = useState(false);
  const [postOK, setPostOK] = useState(false);
  const high = quality === 'high' && !degraded;
  return (
    <Canvas
      className="!fixed inset-0"
      // the canvas owns its gestures: the browser must not steal swipes for scrolling or zoom
      style={{ touchAction: 'none' }}
      frameloop={(small && panelOpen) || wallOpen ? 'demand' : 'always'}
      // with real MSAA, 1.75x is as crisp as 2x was and a third cheaper to fill
      dpr={high ? [1.25, 1.75] : [1, 1.25]}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      shadows={high}
      camera={{ position: [0, 1.7, 8], fov: 42, near: 0.1, far: 900 }}
      onCreated={({ gl, scene, camera }) => {
        gfx.gl = gl;
        gfx.scene = scene;
        gfx.camera = camera;
        // Post-processing renders into half-float targets. GPUs that can't (some older phones)
        // returned a blown-out white frame, so they get the plain, tone-mapped render instead.
        const g = gl.getContext();
        const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
        setPostOK(isGL2 && !!(g.getExtension('EXT_color_buffer_half_float') || g.getExtension('EXT_color_buffer_float')));
        // If the phone reclaims the GPU (backgrounded tab, memory pressure), let three.js restore it.
        gl.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault(), false);
        if (import.meta.env.DEV) (window as any).__lw = gfx;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.3;
      }}
    >
      <PerformanceMonitor onDecline={() => setDegraded(true)} flipflops={2} />
      <AdaptiveDpr pixelated={false} />
      <CameraRig />
      <SceneSwitch />
      {high && postOK && (
        // MSAA inside the composer (multisampling 0 had switched antialiasing off entirely: jagged lattice and ropes)
        <EffectComposer multisampling={4} enableNormalPass={false}>
          {/* only true highlights bloom (lamps, flames, the tower's lights), not every lit wall */}
          <Bloom mipmapBlur intensity={0.5} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.68} />
          <Vignette eskil={false} offset={0.28} darkness={0.62} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
