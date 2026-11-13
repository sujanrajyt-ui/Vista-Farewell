// Hidden in Paris: ten small things hidden around the street and the vestibule. A registered guest
// taps one to collect it; the server records it (so it carries across phones) and the leaderboard
// on /hidden ranks who found them all first. Each thing gives a faint glint now and then, so a
// patient eye can spot it. Built from simple shapes and the standard material, so no new shaders.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { api, friendly, guestToken } from '../../lib/api';
import { chime } from '../../lib/audio';
import { navRef, store, useStore, type Location } from '../../lib/store';

import { HIDDEN, type World } from '../../lib/hiddenData';
export { HIDDEN, HIDDEN_TOTAL } from '../../lib/hiddenData';

let loading = false;
/** The guest's finds, loaded once (and again after registering). */
function useFound(room: string) {
  const found = useStore((s) => s.hiddenFound);
  useEffect(() => {
    if (found || loading || !guestToken.get()) return;
    loading = true;
    api
      .hiddenMine()
      .then((s) => store.set({ hiddenFound: s.found }))
      .catch(() => store.set({ hiddenFound: [] }))
      .finally(() => (loading = false));
  }, [found, room]);
  return found;
}

export function HiddenItems() {
  const room = useStore((s) => s.scene);
  const overStreet = useStore((s) => s.overStreet);
  const found = useFound(room);
  const world: World | null = room === 'street' || (room === 'guestlist' && overStreet) ? 'street' : room === 'entrance' || room === 'guestlist' || room === 'whispers' ? 'hall' : null;
  if (!world) return null;
  return (
    <group>
      {HIDDEN.filter((h) => h.world === world).map((h) => (
        <Hidden key={h.key} item={h} found={!!found?.includes(h.key)} />
      ))}
    </group>
  );
}

function Hidden({ item, found }: { item: (typeof HIDDEN)[number]; found: boolean }) {
  const group = useRef<THREE.Group>(null);
  const glint = useRef<THREE.Sprite>(null);
  const [leaving, setLeaving] = useState(0); // 0 = resting, >0 = the collect animation's start time
  const phase = useMemo(() => Math.random() * 6, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (glint.current) {
      // a short twinkle every ~6 s, staggered per item
      const k = (t + phase) % 6;
      const a = k < 0.7 ? Math.sin((k / 0.7) * Math.PI) : 0;
      (glint.current.material as THREE.SpriteMaterial).opacity = a * 0.85;
      glint.current.scale.setScalar(0.18 + a * 0.22);
    }
    if (leaving && group.current) {
      // lift and shrink away (no material changes: those would recompile shaders mid-game)
      const p = Math.min(1, (performance.now() - leaving) / 650);
      const grow = p < 0.3 ? 1 + p : 1.3 * (1 - (p - 0.3) / 0.7);
      group.current.scale.setScalar(Math.max(0.0001, (item.scale ?? 1) * grow));
      group.current.position.y = item.pos[1] + p * 0.45;
      group.current.rotation.y = (item.rot?.[1] ?? 0) + p * 4;
    }
  });

  if (found && !leaving) return null;

  const collect = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    if (leaving) return;
    if (!guestToken.get()) {
      navRef.notify('Register to play Hidden in Paris: find all ten hidden things.');
      return;
    }
    chime(1.4);
    setLeaving(performance.now());
    const before = store.get().hiddenFound ?? [];
    store.set({ hiddenFound: before.includes(item.key) ? before : [...before, item.key] });
    api
      .hiddenFind(item.key)
      .then((s) => {
        store.set({ hiddenFound: s.found });
        navRef.notify(
          s.found.length >= s.total
            ? `You found the ${item.label}: all ${s.total} found! Check the Hidden in Paris leaderboard.`
            : `You found the ${item.label}! ${s.found.length} of ${s.total} · Hidden in Paris`,
        );
      })
      .catch((err) => {
        store.set({ hiddenFound: before });
        setLeaving(0);
        navRef.notify(friendly(err));
      });
  };

  return (
    <group ref={group} position={item.pos} rotation={item.rot ?? [0, 0, 0]} scale={item.scale ?? 1}>
      <Model kind={item.key} />
      {/* a generous invisible target, so a fingertip can hit something this small */}
      <mesh onClick={collect} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
        <sphereGeometry args={[0.26, 8, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <sprite ref={glint} position={[0, 0.08, 0]}>
        <spriteMaterial map={glintTexture()} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
      </sprite>
    </group>
  );
}

let glintTex: THREE.Texture | null = null;
function glintTexture() {
  if (glintTex) return glintTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,248,225,1)');
  r.addColorStop(0.25, 'rgba(255,225,160,.55)');
  r.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,250,235,.9)';
  g.fillRect(31, 2, 2, 60);
  g.fillRect(2, 31, 60, 2);
  glintTex = new THREE.CanvasTexture(c);
  return glintTex;
}

const M = ({ color, rough = 0.6, metal = 0, emissive }: { color: string; rough?: number; metal?: number; emissive?: string }) => (
  <meshStandardMaterial color={color} roughness={rough} metalness={metal} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.25 : 0} />
);

function Model({ kind }: { kind: string }) {
  switch (kind) {
    case 'cassette':
      return (
        <group>
          <mesh><boxGeometry args={[0.2, 0.128, 0.028]} /><M color="#1c1a20" rough={0.4} /></mesh>
          <mesh position={[0, 0.02, 0.0145]}><planeGeometry args={[0.16, 0.05]} /><M color="#e9c46a" emissive="#e9c46a" /></mesh>
          {[-0.045, 0.045].map((x) => (
            <mesh key={x} position={[x, -0.02, 0.0145]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.018, 0.018, 0.004, 16]} /><M color="#f3ebdd" /></mesh>
          ))}
        </group>
      );
    case 'croissant':
      return (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh><torusGeometry args={[0.065, 0.032, 12, 24, Math.PI * 1.25]} /><M color="#c8853a" rough={0.7} emissive="#7a4512" /></mesh>
        </group>
      );
    case 'rose':
      return (
        <group>
          <mesh position={[0, 0.16, 0]}><sphereGeometry args={[0.045, 14, 10]} /><M color="#b0102a" rough={0.5} emissive="#5a0010" /></mesh>
          <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.006, 0.006, 0.2, 6]} /><M color="#2f5a2a" /></mesh>
        </group>
      );
    case 'beret':
      return (
        <group>
          <mesh scale={[1, 0.32, 1]}><sphereGeometry args={[0.13, 20, 12]} /><M color="#1f2b48" rough={0.9} /></mesh>
          <mesh position={[0, 0.045, 0]}><cylinderGeometry args={[0.006, 0.006, 0.03, 6]} /><M color="#1f2b48" /></mesh>
        </group>
      );
    case 'plane':
      return (
        <group>
          <mesh rotation={[0, 0, -Math.PI / 2]} scale={[1, 1, 0.12]}><coneGeometry args={[0.1, 0.32, 3]} /><M color="#f6f1e6" rough={0.8} emissive="#9a8f7a" /></mesh>
        </group>
      );
    case 'chai':
      return (
        <group>
          <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.04, 0.032, 0.07, 18]} /><M color="#d9cfc0" rough={0.2} /></mesh>
          <mesh position={[0, 0.066, 0]}><cylinderGeometry args={[0.036, 0.036, 0.004, 18]} /><M color="#b8752e" emissive="#6a3a10" /></mesh>
          <mesh position={[0.047, 0.035, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.016, 0.004, 6, 14]} /><M color="#d9cfc0" /></mesh>
        </group>
      );
    case 'cap':
      return (
        <group>
          <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.09, 0.09, 0.07, 20]} /><M color="#15151b" /></mesh>
          <mesh position={[0, 0.075, 0]} rotation={[0, Math.PI / 4, 0]}><boxGeometry args={[0.26, 0.012, 0.26]} /><M color="#15151b" /></mesh>
          <mesh position={[0.12, 0.03, 0.02]}><sphereGeometry args={[0.014, 8, 6]} /><M color="#e2be7a" metal={0.6} rough={0.3} emissive="#7a5a20" /></mesh>
        </group>
      );
    case 'idcard':
      return (
        <group>
          <mesh><boxGeometry args={[0.12, 0.18, 0.004]} /><M color="#f3f0ea" rough={0.4} /></mesh>
          <mesh position={[0, 0.065, 0.0025]}><planeGeometry args={[0.12, 0.04]} /><M color="#1f4f8a" emissive="#1f4f8a" /></mesh>
          <mesh position={[0, 0.005, 0.0025]}><planeGeometry args={[0.05, 0.06]} /><M color="#9fb7d6" /></mesh>
        </group>
      );
    case 'mask':
      return (
        <group>
          {[-0.05, 0.05].map((x) => (
            <mesh key={x} position={[x, 0, 0]} scale={[1, 0.62, 0.35]}><sphereGeometry args={[0.065, 16, 10]} /><M color="#5b1d6b" rough={0.35} metal={0.3} emissive="#2a0a33" /></mesh>
          ))}
          <mesh position={[0, 0.05, 0]} rotation={[0, 0, 0.3]}><coneGeometry args={[0.012, 0.12, 6]} /><M color="#e2be7a" metal={0.6} rough={0.3} /></mesh>
        </group>
      );
    case 'camera':
      return (
        <group>
          <mesh><boxGeometry args={[0.16, 0.1, 0.07]} /><M color="#202024" rough={0.45} /></mesh>
          <mesh position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.03, 0.034, 0.04, 18]} /><M color="#3a3a42" metal={0.5} rough={0.3} /></mesh>
          <mesh position={[0.05, 0.058, 0]}><boxGeometry args={[0.03, 0.016, 0.03]} /><M color="#c0c0c6" metal={0.7} rough={0.3} /></mesh>
        </group>
      );
    default:
      return null;
  }
}

/** Rooms that can hold hidden things. */
export const HIDDEN_ROOMS: Location[] = ['street', 'entrance', 'guestlist', 'whispers'];
