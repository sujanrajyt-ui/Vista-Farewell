// Four little secrets for guests who tap around: the Eiffel Tower (sparkle and a firework), the street
// lamps (a flicker that ripples down the street), a cat on the Morris column (purrs, hearts), and the
// vestibule chandelier (a shimmer and a chime). Each is counted once per guest for the Paris Passport.
// No new lights are added (that would recompile every shader): the effects are sprites and the sky glow.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { api, guestToken } from '../../lib/api';
import { chime } from '../../lib/audio';
import { navRef } from '../../lib/store';
import { glow } from '../textures';
import { FIREWORK_REQUEST, SKY_FLASH } from './EiffelTower';

export type EggKey = 'tower' | 'lamp' | 'cat' | 'chandelier';

const asked = new Set<string>();
/** Tell the server a secret was found (once per guest and device), and say so quietly. */
export function findEgg(egg: EggKey) {
  const token = guestToken.get();
  if (!token || asked.has(egg)) return;
  asked.add(egg);
  const key = `lw:egg:${token.slice(0, 8)}:${egg}`;
  try {
    if (localStorage.getItem(key) === '1') return;
  } catch {
    /* storage blocked: ask the server anyway */
  }
  api
    .foundEgg(egg)
    .then((r) => {
      try {
        localStorage.setItem(key, '1');
      } catch {
        /* ignore */
      }
      if (r.new) navRef.notify(r.found >= r.total ? 'All four secrets found. See your Paris Passport!' : `A little secret! ${r.found} of ${r.total} found.`);
    })
    .catch(() => asked.delete(egg));
}

const pointer = { onPointerOver: () => (document.body.style.cursor = 'pointer'), onPointerOut: () => (document.body.style.cursor = '') };
const now = () => performance.now() / 1000;

let heartTex: THREE.CanvasTexture | null = null;
function heart() {
  if (!heartTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.font = '52px serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ff5a7a';
    x.fillText('♥', 32, 36);
    heartTex = new THREE.CanvasTexture(c);
    heartTex.colorSpace = THREE.SRGBColorSpace;
  }
  return heartTex;
}

/** The Eiffel Tower, far down the street: tap it for a golden wash over the street and a firework or two. */
export function TowerEgg({ position, radius = 18, height = 110 }: { position: [number, number, number]; radius?: number; height?: number }) {
  return (
    <mesh
      position={position}
     
      onClick={(e) => {
        e.stopPropagation();
        SKY_FLASH.colour.setRGB(1, 0.82, 0.5);
        SKY_FLASH.k = 1;
        FIREWORK_REQUEST.n++;
        chime(1.34);
        window.setTimeout(() => chime(1.68), 140);
        findEgg('tower');
      }}
      {...pointer}
    >
      <cylinderGeometry args={[radius, radius, height, 8]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>
  );
}

/** Tap a street lamp: it flares and flickers, and the flicker runs down the street lamp by lamp. */
export function LampEggs({ lamps, headY = 4.35 }: { lamps: [number, number, number][]; headY?: number }) {
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const starts = useRef<number[]>(lamps.map(() => -100));
  const map = useMemo(() => glow('255,196,120'), []);
  useFrame(() => {
    const t = now();
    sprites.current.forEach((s, i) => {
      if (!s) return;
      const k = t - starts.current[i]!;
      const m = s.material as THREE.SpriteMaterial;
      if (k < 0 || k > 1.7) {
        m.opacity = 0;
        return;
      }
      const fade = 1 - k / 1.7;
      // a stutter first, then a steady flare that dies away
      const on = k < 0.7 ? Math.sin(k * 52) > -0.25 : true;
      m.opacity = on ? 0.95 * fade : 0.08;
      s.scale.setScalar(on ? 6.5 + 3 * fade : 3);
    });
  });
  return (
    <>
      {lamps.map((p, i) => (
        <group key={i} position={[p[0], 0.16, p[2]]}>
          <mesh
            position={[0, 2.2, 0]}
           
            onClick={(e) => {
              e.stopPropagation();
              const t = now();
              lamps.forEach((_, j) => (starts.current[j] = t + Math.abs(i - j) * 0.16));
              chime(1.1);
              findEgg('lamp');
            }}
            {...pointer}
          >
            <cylinderGeometry args={[0.45, 0.45, 4.4, 8]} />
            <meshBasicMaterial colorWrite={false} depthWrite={false} />
          </mesh>
          <sprite ref={(s) => (sprites.current[i] = s)} position={[0, headY - 0.16, 0]}>
            <spriteMaterial map={map} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>
        </group>
      ))}
    </>
  );
}

/** A black cat sitting on the dome of the Morris column. Its eyes catch the light now and then; tap it to hear it purr (hearts). */
export function CatEgg({ position, facing = 0.3, scale = 1.7 }: { position: [number, number, number]; facing?: number; scale?: number }) {
  const tail = useRef<THREE.Group>(null!);
  const eyes = useRef<THREE.Group>(null!);
  const hearts = useRef<(THREE.Sprite | null)[]>([]);
  const purr = useRef(-100);
  const fur = useMemo(() => new THREE.MeshStandardMaterial({ color: '#0e0c14', roughness: 0.85 }), []);
  const eye = useMemo(() => new THREE.MeshBasicMaterial({ color: '#e8ff9a', toneMapped: false }), []);
  const tailGeo = useMemo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.07, -0.13), new THREE.Vector3(0, 0.05, -0.27), new THREE.Vector3(0, 0.16, -0.33), new THREE.Vector3(0, 0.3, -0.3)]),
        12,
        0.022,
        6,
        false,
      ),
    [],
  );
  useEffect(
    () => () => {
      fur.dispose();
      eye.dispose();
      tailGeo.dispose();
    },
    [fur, eye, tailGeo],
  );
  useFrame(() => {
    const t = now();
    const p = t - purr.current;
    const purring = p >= 0 && p < 2.4;
    // the tail sways slowly, faster while purring
    tail.current.rotation.z = Math.sin(t * (purring ? 7 : 1.4)) * (purring ? 0.5 : 0.22);
    // eye-glint: a bright blink every ~7 s, steady glow while purring
    const blink = (t % 7) > 6.7 ? 1 : 0;
    eyes.current.visible = purring || blink === 1 || (t % 7) < 6.0;
    eye.color.set(purring || blink ? '#fff6b0' : '#c8e87a');
    hearts.current.forEach((h, i) => {
      if (!h) return;
      const k = p - i * 0.35;
      const m = h.material as THREE.SpriteMaterial;
      if (k < 0 || k > 1.7) {
        m.opacity = 0;
        return;
      }
      h.position.set(Math.sin(k * 4 + i) * 0.06, 0.42 + k * 0.5, 0.04);
      h.scale.setScalar(0.16 + 0.05 * i);
      m.opacity = 1 - k / 1.7;
    });
  });
  return (
    <group position={position} rotation={[0, facing, 0]} scale={scale}>
      <mesh position={[0, 0.12, 0]} scale={[1, 0.95, 1.35]} material={fur}>
        <sphereGeometry args={[0.13, 14, 10]} />
      </mesh>
      <mesh position={[0, 0.27, 0.1]} material={fur}>
        <sphereGeometry args={[0.085, 14, 10]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.05, 0.35, 0.1]} rotation={[0, 0, -s * 0.25]} material={fur}>
          <coneGeometry args={[0.035, 0.075, 4]} />
        </mesh>
      ))}
      <group ref={tail} position={[0, 0, 0]}>
        <mesh geometry={tailGeo} material={fur} />
      </group>
      <group ref={eyes}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.034, 0.285, 0.172]} material={eye}>
            <sphereGeometry args={[0.014, 8, 6]} />
          </mesh>
        ))}
      </group>
      {[0, 1, 2].map((i) => (
        <sprite key={i} ref={(s) => (hearts.current[i] = s)}>
          <spriteMaterial map={heart()} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </sprite>
      ))}
      <mesh
        position={[0, 0.2, 0.02]}
       
        onClick={(e) => {
          e.stopPropagation();
          purr.current = now();
          chime(0.7);
          findEgg('cat');
        }}
        {...pointer}
      >
        <sphereGeometry args={[0.36, 8, 6]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** The vestibule chandelier: tap it and it throws a ring of sparkles and chimes. */
export function ChandelierEgg({ position, radius = 2.4 }: { position: [number, number, number]; radius?: number }) {
  const N = 30;
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const start = useRef(-100);
  const dirs = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2 + Math.random() * 0.3;
        const up = (Math.random() - 0.35) * 1.2;
        return new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize().multiplyScalar(1.4 + Math.random() * 2.2);
      }),
    [],
  );
  const map = useMemo(() => glow('255,236,190'), []);
  useFrame(() => {
    const k = now() - start.current;
    sprites.current.forEach((s, i) => {
      if (!s) return;
      const m = s.material as THREE.SpriteMaterial;
      if (k < 0 || k > 1.8) {
        m.opacity = 0;
        return;
      }
      const d = dirs[i]!;
      s.position.set(d.x * k, d.y * k - 1.1 * k * k * 0.5, d.z * k);
      m.opacity = (1 - k / 1.8) * (0.6 + 0.4 * Math.sin(k * 30 + i));
      s.scale.setScalar(0.5 * (1 - k / 2.4));
    });
  });
  return (
    <group position={position}>
      <mesh
       
        onClick={(e) => {
          e.stopPropagation();
          start.current = now();
          chime(1);
          window.setTimeout(() => chime(1.26), 130);
          window.setTimeout(() => chime(1.5), 260);
          findEgg('chandelier');
        }}
        {...pointer}
      >
        <sphereGeometry args={[radius, 10, 8]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      {Array.from({ length: N }, (_, i) => (
        <sprite key={i} ref={(s) => (sprites.current[i] = s)}>
          <spriteMaterial map={map} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
}
