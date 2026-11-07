import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { rig } from './rig';
import { store, useStore, type Location } from '../lib/store';

import { gfx, sceneLoaders } from './registry';
export { gfx, sceneLoaders };

const Lazy: Record<string, React.LazyExoticComponent<React.ComponentType>> = {};
function lazyScene(loc: Location) {
  const key = loc === 'guestlist' ? 'entrance' : loc;
  if (!Lazy[key]) Lazy[key] = lazy(sceneLoaders[loc]);
  return Lazy[key];
}

function CameraRig() {
  const { camera, size } = useThree();
  const look = useRef(new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z));
  const p = useRef(new THREE.Vector2());
  const tilt = useRef(new THREE.Vector2());

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      rig.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      rig.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      tilt.current.set(THREE.MathUtils.clamp(e.gamma / 30, -1, 1), THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1));
      rig.pointer.x = tilt.current.x;
      rig.pointer.y = tilt.current.y;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('deviceorientation', onTilt);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);

  useFrame((_, dt) => {
    const cam = camera as THREE.PerspectiveCamera;
    const k = 1 - Math.pow(0.0025, dt);
    const reduced = store.get().reducedMotion;
    const amt = reduced ? 0 : rig.parallax;
    p.current.lerp(rig.pointer as THREE.Vector2, 1 - Math.pow(0.02, dt));
    const narrow = size.width < size.height;
    const goal = new THREE.Vector3(
      rig.pos.x + p.current.x * 0.32 * amt,
      rig.pos.y + p.current.y * 0.16 * amt,
      rig.pos.z,
    );
    cam.position.lerp(goal, k);
    look.current.lerp(rig.target as THREE.Vector3, k);
    cam.lookAt(look.current);
    // Portrait screens get a wider lens so compositions survive on phones.
    const fov = narrow ? rig.fov * 1.35 : rig.fov;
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
      <Scene key={scene === 'guestlist' ? 'entrance' : scene} />
    </Suspense>
  );
}

export default function WorldCanvas() {
  const quality = useStore((s) => s.quality);
  const panelOpen = useStore((s) => s.panelOpen);
  // On phones, freeze the world while a form is open so typing stays instant.
  const small = typeof window !== 'undefined' && window.innerWidth < 640;
  const [degraded, setDegraded] = useState(false);
  const high = quality === 'high' && !degraded;
  return (
    <Canvas
      className="!fixed inset-0"
      frameloop={small && panelOpen ? 'demand' : 'always'}
      dpr={high ? [1.5, 2] : [1.25, 1.75]}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      shadows={high}
      camera={{ position: [0, 1.7, 8], fov: 42, near: 0.1, far: 900 }}
      onCreated={({ gl, scene, camera }) => {
        gfx.gl = gl;
        gfx.scene = scene;
        gfx.camera = camera;
        if (import.meta.env.DEV) (window as any).__lw = gfx;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <PerformanceMonitor onDecline={() => setDegraded(true)} flipflops={2} />
      <AdaptiveDpr pixelated={false} />
      <CameraRig />
      <SceneSwitch />
      {high && (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom mipmapBlur intensity={0.5} luminanceThreshold={0.8} luminanceSmoothing={0.25} radius={0.65} />
          <Vignette eskil={false} offset={0.28} darkness={0.62} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
