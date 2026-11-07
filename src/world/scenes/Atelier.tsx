import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Candle, Halo } from '../parts/Atmosphere';
import { parchment, walnut, damask, marble } from '../textures';
import { atelier, useAtelier } from '../../lib/atelier';
import { store } from '../../lib/store';

const FRAMES = 12;

/** One framed photograph. Loads its texture lazily; clicking opens the lightbox in the 2D panel. */
function Frame({ url, id, position, rotY }: { url: string | null; id: string; position: [number, number, number]; rotY: number }) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    new THREE.TextureLoader().setCrossOrigin('anonymous').load(
      url,
      (t) => {
        if (!alive) return t.dispose();
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        setTex(t);
      },
      undefined,
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh
        castShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          store.set({ hoverLabel: 'Open this memory' });
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
          store.set({ hoverLabel: null });
        }}
        onClick={(e) => {
          e.stopPropagation();
          document.body.style.cursor = '';
          store.set({ hoverLabel: null });
          atelier.set({ open: id });
        }}
      >
        <boxGeometry args={[1.08, 1.08, 0.06]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0, 0.034]}>
        <planeGeometry args={[0.9, 0.9]} />
        {tex ? <meshStandardMaterial map={tex} roughness={0.7} /> : <meshStandardMaterial color="#e9dcc3" roughness={0.9} />}
      </mesh>
    </group>
  );
}

/** The Memory Atelier: a mansion room hung with photographs, a writing table and a album stand. */
export default function AtelierRoom() {
  const photos = useAtelier((s) => s.photos);
  const wall = useMemo(() => {
    const t = damask('#3a1218').clone();
    t.repeat.set(4, 2);
    t.needsUpdate = true;
    return t;
  }, []);
  const floor = useMemo(() => marble('nero', true).clone(), []);
  const shown = photos.slice(0, FRAMES);

  useEffect(() => {
    atelier.load();
  }, []);

  // Frames are spread along the two side walls and the back wall.
  const slots = useMemo(() => {
    const out: { p: [number, number, number]; r: number }[] = [];
    for (let i = 0; i < FRAMES; i++) {
      const side = i % 3;
      const k = Math.floor(i / 3);
      if (side === 0) out.push({ p: [-4.5 + k * 1.5, 2.3, -4.9], r: 0 });
      if (side === 1) out.push({ p: [-6.9, 2.3, -2 + k * 1.5], r: Math.PI / 2 });
      if (side === 2) out.push({ p: [6.9, 2.3, -2 + k * 1.5], r: -Math.PI / 2 });
    }
    return out;
  }, []);

  return (
    <>
      <color attach="background" args={['#0a0607']} />
      <fog attach="fog" args={['#140a0c', 8, 26]} />
      <ambientLight intensity={0.12} color="#ffcaa0" />
      <hemisphereLight args={['#ffb07a', '#1a0508', 0.2]} />

      {/* floor and walls */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 14]} />
        <meshStandardMaterial map={floor} color="#8a7a6a" roughness={0.35} />
      </mesh>
      <mesh position={[0, 3.5, -5]} receiveShadow>
        <planeGeometry args={[16, 7]} />
        <meshStandardMaterial map={wall} roughness={0.85} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 8, 3.5, -2]} rotation={[0, -s * (Math.PI / 2), 0]} receiveShadow>
          <planeGeometry args={[14, 7]} />
          <meshStandardMaterial map={wall} roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 7, -2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[16, 14]} />
        <meshStandardMaterial color="#1a0a0c" />
      </mesh>

      {/* picture rail and wainscot */}
      <mesh position={[0, 0.5, -4.95]}>
        <boxGeometry args={[16, 1, 0.1]} />
        <meshStandardMaterial map={walnut()} color="#3a2015" roughness={0.4} />
      </mesh>

      {/* the writing table and the album on it */}
      <group position={[0, 0, -1]}>
        <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.08, 1.1]} />
          <meshStandardMaterial map={walnut()} color="#6a3d26" roughness={0.3} />
        </mesh>
        {[-0.95, 0.95].map((x) =>
          [-0.45, 0.45].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.38, z]} castShadow>
              <boxGeometry args={[0.08, 0.76, 0.08]} />
              <meshStandardMaterial map={walnut()} color="#4a2a1a" roughness={0.4} />
            </mesh>
          )),
        )}
        {/* open album */}
        <group position={[0, 0.84, 0]} rotation={[0, 0.2, 0]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.45, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.85, 0.65]} />
              <meshStandardMaterial map={parchment(14, '#f1e6d0')} roughness={0.9} />
            </mesh>
          ))}
        </group>
        <Candle position={[0.9, 0.82, -0.3]} height={0.22} intensity={2.4} />
        <Candle position={[-0.9, 0.82, -0.3]} height={0.16} intensity={1.6} />
      </group>

      {/* framed memories */}
      {slots.map((s, i) => {
        const p = shown[i];
        return p ? <Frame key={p.id} id={p.id} url={p.thumb ?? p.url ?? null} position={s.p} rotY={s.r} /> : null;
      })}

      {/* warm wall sconces */}
      {[-6.8, 6.8].map((x) => (
        <Halo key={x} position={[x, 3.3, -2]} scale={2.4} opacity={0.6} />
      ))}
      <Halo position={[0, 4.4, -4.8]} scale={6} opacity={0.12} />
    </>
  );
}
