import { Canvas, createPortal, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { rig } from './rig';
import { store, useStore, type Location } from '../lib/store';

import { gfx, prewarmed, sceneLoaders } from './registry';
import { preloadTower } from './parts/EiffelTower';
import { installAnimeStyle } from './anime';
import { isBasicIntegrated } from '../lib/gpu';
import { PrewarmCopy, loadBaked } from './parts/Baked';
import { stripBase } from '../lib/base';
import { HiddenItems } from './parts/HiddenItems';
import { compileSome, waitReady } from './compile';

// The tower is the first thing a guest should see: fetch it (and the street) the moment the engine loads.
installAnimeStyle(store.get().quality !== 'high');
preloadTower();
// The hall's walls, stairs and ceiling come next (small files), so walking in, or opening a hall link
// directly, never shows the furniture standing in the dark while the architecture is still on its way.
if (['entrance', 'guestlist', 'whispers'].includes(store.get().scene)) void loadBaked('vestibule').then(() => loadBaked('street'));
else void loadBaked('street').then(() => loadBaked('vestibule'));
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

// reused every frame by CameraRig (a render loop must not allocate)
const UP = new THREE.Vector3(0, 1, 0);
const scratch = {
  goal: new THREE.Vector3(),
  aim: new THREE.Vector3(),
  right: new THREE.Vector3(),
  lookGoal: new THREE.Vector3(),
};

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

    // scratch vectors reused every frame: allocating here (six objects a frame) meant the
    // garbage collector's pauses showed up as random hitches, worst on low-end phones
    const goal = scratch.goal.set(
      rig.pos.x + p.current.x * 0.32 * amt,
      rig.pos.y + p.current.y * 0.16 * amt,
      rig.pos.z,
    );
    cam.position.lerp(goal, k);

    // rotate the aim point around the camera by the visitor's yaw and pitch
    const aim = scratch.aim.set(rig.target.x, rig.target.y, rig.target.z).sub(cam.position);
    const len = aim.length();
    aim.applyAxisAngle(UP, yawS.current);
    const right = scratch.right.crossVectors(aim, UP).normalize();
    aim.applyAxisAngle(right, pitchS.current).setLength(len);
    // the aim follows quickly so dragging feels direct, while scripted moves stay smooth
    look.current.lerp(scratch.lookGoal.copy(cam.position).add(aim), 1 - Math.pow(0.00001, dt));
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
 * Every shader carries its lighting code once per light, so the number of lights is what makes a
 * room slow to build (a laptop needed seconds for the hall's 13) and slow to draw. Each room is held
 * to a fixed set: the strongest few point lights (3 on phones, 4 on desktops), the rest left to their
 * glows. Phones also drop spot lights, directional shadows and detail maps: fewer shader variants.
 * Applied before every shader build (arrival, background build) as well as while drawing, so what is
 * built is exactly what is drawn. Silent lights keep the count fixed when a room has fewer.
 */
export function applyLightBudget(scene: THREE.Object3D, maxPoints: number, phone: boolean, seen?: WeakSet<THREE.Material>) {
  const points: THREE.PointLight[] = [];
  scene.traverse((o) => {
    const l = o as THREE.PointLight;
    if (l.isPointLight) points.push(l);
    if (!phone) return;
    if ((o as THREE.SpotLight).isSpotLight) o.visible = false;
    (o as THREE.DirectionalLight).castShadow &&= false;
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && !Array.isArray(m) && m.isMeshStandardMaterial && !seen?.has(m)) {
      seen?.add(m);
      if (m.normalMap || m.roughnessMap || m.metalnessMap) {
        m.normalMap = m.roughnessMap = m.metalnessMap = null;
        m.needsUpdate = true;
      }
    }
  });
  // the ranking uses each light's full strength, not where its fade-in has got to, so the chosen
  // set does not change (and nothing rebuilds) while lamps come up
  const strength = (l: THREE.PointLight) => (l.userData.full ?? (l.userData.full = Math.max(l.intensity, 0.0001))) * (l.distance || 30);
  points.sort((a, b) => strength(b) - strength(a));
  points.forEach((l, i) => (l.visible = i < maxPoints));
}

function LightBudget({ points, phone }: { points: number; phone: boolean }) {
  const { scene } = useThree();
  const roomScene = useStore((s) => s.scene);
  const seen = useRef(new WeakSet<THREE.Material>());
  const until = useRef(0);
  const passes = useRef(0);
  useEffect(() => {
    until.current = performance.now() + 9000; // rooms finish mounting within this window
    passes.current = 0;
  }, [roomScene]);
  useEffect(() => {
    gfx.budget = (s) => applyLightBudget(s, points, phone, seen.current);
    return () => {
      gfx.budget = undefined;
    };
  }, [points, phone]);
  useFrame(() => {
    if (performance.now() > until.current) return;
    // the material hook above already catches new lights the moment they are built, so this
    // sweep is only a backstop for anything that arrives oddly: walking the whole scene graph
    // sixty times a second for nine seconds cost real frame time on phones. Every sixth frame
    // still catches late arrivals faster than a guest can notice.
    if (passes.current++ % 6 !== 0) return;
    applyLightBudget(scene, points, phone, seen.current);
  }, -1);
  return (
    <>
      {Array.from({ length: points }, (_, i) => (
        <pointLight key={i} intensity={0} distance={0.01} userData={{ full: 0 }} />
      ))}
    </>
  );
}

/**
 * Builds the next room's shaders in the background while the guest is still in this one: the hall
 * while they are on the street, the ballroom while they are in the hall. The room is mounted for a
 * moment into a scene that is never drawn, with its own lights, so every program it needs is
 * compiled exactly as it will be on arrival; then the copy is removed without disposing its
 * materials, so the programs stay. Walking in then has nothing left to compile.
 * Desktop only: phones hold every room to the same three lights, so they reuse the street's shaders.
 */
function Prewarm() {
  const room = useStore((s) => s.scene);
  const streetReady = useStore((s) => s.streetReady);
  const [target, setTarget] = useState<Location | null>(null);
  const done = useRef(new Set<Location>());
  useEffect(() => {
    // the guest moved on: stop any build in progress (what it finished is kept)
    setTarget(null);
    const next: Location | null = room === 'street' ? 'entrance' : room === 'entrance' || room === 'guestlist' || room === 'whispers' ? 'ballroom' : null;
    if (!next || done.current.has(next) || (room === 'street' && !streetReady)) return;
    // on the street, once the opening volley has gone up; the build itself is gentle (small batches)
    const t = window.setTimeout(
      () => {
        const go = () => setTarget(next);
        const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
        if (idle) idle(go, { timeout: 3000 });
        else go();
      },
      room === 'street' ? 8000 : 2500,
    );
    return () => clearTimeout(t);
  }, [room, streetReady]);
  const portal = useMemo(() => new THREE.Scene(), []);
  if (!target) return null;
  const Room = lazyScene(target);
  return createPortal(
    <Suspense fallback={null}>
      <PrewarmCopy.Provider value>
        <Room />
      </PrewarmCopy.Provider>
      <PrewarmCompile
        scene={portal}
        onDone={() => {
          done.current.add(target);
          prewarmed.add(target === 'ballroom' ? 'ballroom' : 'entrance');
          setTarget(null);
        }}
      />
    </Suspense>,
    portal,
  );
}

function PrewarmCompile({ scene, onDone }: { scene: THREE.Scene; onDone: () => void }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let alive = true;
    const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      // two frames for the room's effects to attach its pieces and its pre-built model
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!alive) return;
      // the same light set the room will have on arrival, so the same shaders
      gfx.budget?.(scene);
      // keep whatever gets built, even if the guest walks in halfway: removing this copy must never
      // dispose its materials (that would throw their compiled programs away)
      const objects: THREE.Object3D[] = [];
      const seenMat = new Set<THREE.Material>();
      const fresh: THREE.Object3D[] = [];
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        objects.push(o);
        let isNew = false;
        for (const x of Array.isArray(m) ? m : [m]) {
          x.dispose = () => {};
          if (!seenMat.has(x)) {
            seenMat.add(x);
            isNew = true;
          }
        }
        if (isNew) fresh.push(o);
      });
      const t0 = performance.now();
      // A few materials at a time, each batch finished before the next: building everything at once
      // starved the GPU and froze the street for seconds on a laptop. This way it keeps drawing.
      for (let i = 0; i < fresh.length && alive; i += 3) {
        try {
          await waitReady(gl, compileSome(gl, fresh.slice(i, i + 3), camera, scene), 3000);
        } catch {
          /* left for arrival */
        }
        await rest(40);
      }
      if (!alive) return;
      performance.mark('lw:prewarm', { detail: { ms: Math.round(performance.now() - t0), materials: fresh.length, programs: gl.info.programs?.length ?? 0 } });
      // then the geometry and textures, in small slices: each slice of the hidden room is drawn once
      // into a 1x1 image, which puts it on the GPU (the pre-built model is the same object on arrival)
      const target = new THREE.WebGLRenderTarget(1, 1);
      const shown = objects.map((o) => o.visible);
      for (let i = 0; i < objects.length && alive; i += 40) {
        const slice = new Set(objects.slice(i, i + 40));
        objects.forEach((o) => (o.visible = slice.has(o)));
        const culled = [...slice].filter((o) => o.frustumCulled);
        culled.forEach((o) => (o.frustumCulled = false));
        const before = gl.getRenderTarget();
        try {
          gl.setRenderTarget(target);
          gl.render(scene, camera);
        } catch {
          /* uploaded on arrival instead */
        } finally {
          gl.setRenderTarget(before);
          culled.forEach((o) => (o.frustumCulled = true));
          objects.forEach((o, k) => (o.visible = shown[k]!));
        }
        await rest(60);
      }
      target.dispose();
      performance.mark('lw:prewarm-drawn');
      if (alive) onDone();
    })();
    return () => {
      alive = false;
    };
  }, []);
  return null;
}

/**
 * Nothing that casts a shadow moves, so shadows are drawn when a room appears (and a few times
 * after, as late pieces arrive) instead of every frame: each shadow pass redrew every object.
 */
function StillShadows() {
  const gl = useThree((s) => s.gl);
  const room = useStore((s) => s.scene);
  const streetReady = useStore((s) => s.streetReady);
  const holdFrames = useStore((s) => s.holdFrames);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    const ts = [300, 1200, 3000, 6000].map((ms) => window.setTimeout(() => (gl.shadowMap.needsUpdate = true), ms));
    return () => ts.forEach(clearTimeout);
  }, [gl, room, streetReady, holdFrames]);
  return null;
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

/** Pixels are what a laptop's graphics chip pays for: the street costs about the same per pixel
 *  wherever you look, so the canvas resolution follows a pixel budget instead of the screen. Each
 *  step down is for a device the performance monitor caught struggling. (The old fallback, a dpr
 *  range of 0.8 to 1, could never go below 1: no screen reports less, so a slow laptop at 1080p
 *  stayed at two million pixels.) */
const PIXEL_BUDGET = [1.6e6, 1.1e6, 0.72e6];
function budgetDpr(level: number, high: boolean) {
  if (typeof window === 'undefined') return 1;
  const device = window.devicePixelRatio || 1;
  // Phones were capped at 1.25–1.5x, but their screens are 2.5–3.5x: the canvas was stretched
  // across two to three times its own resolution, and the whole world looked blurry. A phone at
  // 2x still draws fewer pixels than a laptop's budget (390x844 at 2x is 1.2M against the
  // desktop's 1.6M), so phones get a ladder of their own — 2 / 1.5 / 1 — with the pixel-budget
  // fit holding it back and the performance monitor stepping down as devices prove weak.
  const phone = Math.min(window.innerWidth, window.innerHeight) < 640;
  const cap = level === 0 ? (phone ? 2 : high ? 1.25 : 1.5) : level === 1 ? (phone ? 1.5 : 1) : 1;
  const want = Math.min(device, cap);
  const fit = Math.sqrt(PIXEL_BUDGET[level] / Math.max(1, window.innerWidth * window.innerHeight));
  return Math.round(Math.max(0.6, Math.min(want, fit)) * 100) / 100;
}

export default function WorldCanvas() {
  const quality = useStore((s) => s.quality);
  const panelOpen = useStore((s) => s.panelOpen);
  const wallOpen = useStore((s) => s.wallOpen);
  const holdFrames = useStore((s) => s.holdFrames);
  const bootHold = useStore((s) => s.bootHold);
  const sceneNow = useStore((s) => s.scene);
  // the visit began in another room: there is no street loader to wait for
  useEffect(() => {
    if (bootHold && sceneNow !== 'street') store.set({ bootHold: false });
  }, [bootHold, sceneNow]);
  // On phones, freeze the world while a form is open so typing stays instant.
  const small = typeof window !== 'undefined' && window.innerWidth < 640;
  // A struggling device only drops resolution. Turning shadows or lights off here (as it used to)
  // changed the light set, which recompiles every shader at once: three freezes in a row, a few
  // seconds after the street appeared. Resolution changes cost nothing to compile.
  // Intel's built-in graphics start one step down (see gpu.ts); everyone else at full budget
  const [level, setLevel] = useState(() => (isBasicIntegrated() ? 1 : 0));
  const high = quality === 'high';
  const [dpr, setDpr] = useState(() => budgetDpr(level, high));
  useEffect(() => {
    const update = () => setDpr(budgetDpr(level, high));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [level, high]);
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
      frameloop={holdFrames || bootHold ? 'never' : (small && panelOpen) || wallOpen ? 'demand' : 'always'}
      // with real MSAA, 1.75x is as crisp as 2x was and a third cheaper to fill
      // pixels are what a laptop's graphics chip pays for: 1.25x at most on big screens (it was 1.75x,
      // twice the pixels, and the street ran at 11 fps on an ordinary laptop)
      dpr={dpr}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      shadows={high}
      camera={{ position: [0, 1.7, 8], fov: 42, near: 0.1, far: 900 }}
      onCreated={({ gl, scene, camera }) => {
        performance.mark('lw:canvas');
        // First visit to the street: draw nothing while the loader covers it, so its shaders compile
        // in parallel instead of one by one on the first frames (that froze phones for seconds).
        // The street lifts this once it is ready; capped so nothing can hold it for long.
        if (store.get().scene === 'street' && !store.get().streetReady) {
          store.set({ bootHold: true });
          window.setTimeout(() => store.get().bootHold && store.set({ bootHold: false }), 9000);
        }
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
      {settled && (
        <PerformanceMonitor
          onDecline={() => setLevel((l) => Math.min(PIXEL_BUDGET.length - 1, l + 1))}
          onFallback={() => setLevel(PIXEL_BUDGET.length - 1)}
          // step down as soon as the world falls under 50 fps (the default waited for 40)
          bounds={(refresh) => (refresh > 100 ? [60, 100] : [50, 60])}
          flipflops={3}
        />
      )}
      <AdaptiveDpr pixelated={false} />
      <CameraRig />
      <LightBudget points={high ? 4 : 3} phone={!high} />
      <StillShadows />
      <SceneSwitch />
      {high && <Prewarm />}
      <HiddenItems />
    </Canvas>
  );
}
