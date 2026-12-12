// The red-carpet arrival on the Paris street: a burgundy velvet runner with a champagne-gold
// border laid down the middle of the cobbles, brass stanchions with velvet ropes, rose
// arrangements on gilt pedestals, two small stage lanterns and a few press positions whose
// cameras flash now and then (a shutter sound only if the guest turned sound on).
import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow } from '../textures';
import { mats, RoseArrangement } from './Gallery';
import { shutter } from '../../lib/audio';
import { useStore } from '../../lib/store';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Burgundy velvet: a brushed nap with soft sheen down the centre, and an embroidered
 * champagne border with a repeating lozenge. Tiles along the length. */
const carpets = new Map<string, THREE.CanvasTexture>();
/** Burgundy velvet, drawn once per use (key) and kept: a room built in the background or visited
 * again reuses the same texture, already on the GPU. Each key owns its own repeat. */
export function carpetTexture(key?: string) {
  const hit = key ? carpets.get(key) : undefined;
  if (hit) return hit;
  const t = drawCarpet();
  if (key) carpets.set(key, t);
  return t;
}

function drawCarpet() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const x = c.getContext('2d')!;
  const W = 512;
  const H = 1024;
  const base = x.createLinearGradient(0, 0, W, 0);
  base.addColorStop(0, '#54101d');
  base.addColorStop(0.5, '#7c1a2c');
  base.addColorStop(1, '#54101d');
  x.fillStyle = base;
  x.fillRect(0, 0, W, H);
  const r = rng(3);
  // brushed patches of nap, where the pile lies a different way
  for (let i = 0; i < 70; i++) {
    x.fillStyle = r() > 0.5 ? `rgba(150,40,62,${0.02 + r() * 0.04})` : `rgba(40,4,14,${0.02 + r() * 0.05})`;
    const px = r() * W;
    const py = r() * H;
    for (const off of [-H, 0, H]) {
      x.beginPath();
      x.ellipse(px, py + off, 30 + r() * 80, 60 + r() * 130, 0, 0, Math.PI * 2);
      x.fill();
    }
  }
  // the pile itself
  for (let i = 0; i < 16000; i++) {
    x.fillStyle = r() > 0.5 ? `rgba(176,64,84,${r() * 0.16})` : `rgba(24,2,8,${r() * 0.2})`;
    x.fillRect(r() * W, r() * H, 1, 2 + r() * 5);
  }
  // embroidered borders, mirrored left and right
  for (const side of [0, 1]) {
    x.save();
    if (side) {
      x.translate(W, 0);
      x.scale(-1, 1);
    }
    x.fillStyle = '#c9a25e';
    x.fillRect(0, 0, 30, H);
    x.fillStyle = '#e8cd92';
    x.fillRect(2, 0, 2, H);
    x.fillRect(26, 0, 2, H);
    x.fillStyle = '#3a0610';
    x.fillRect(30, 0, 6, H);
    x.fillStyle = '#e2c486';
    x.fillRect(36, 0, 3, H);
    for (let y = 0; y < H; y += 32) {
      x.fillStyle = '#8a6426';
      x.beginPath();
      x.moveTo(15, y + 4);
      x.lineTo(24, y + 16);
      x.lineTo(15, y + 28);
      x.lineTo(6, y + 16);
      x.closePath();
      x.fill();
      x.fillStyle = '#f0dcae';
      x.beginPath();
      x.arc(15, y + 16, 3, 0, Math.PI * 2);
      x.fill();
    }
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function RedCarpet({ from, to, head, x = 0, width = 2.2 }: { from: number; to: number; /** z of the invitation installation the roses frame */ head: number; x?: number; width?: number }) {
  const len = from - to;
  const m = mats();
  const sound = useStore((s) => s.sound);
  const geo = useMemo(() => {
    // a runner that lies on the stones: slight sag between them, a rolled edge, a few soft ripples
    const g = new THREE.PlaneGeometry(width, len, 24, Math.round(len * 6));
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const pz = p.getZ(i);
      const edge = Math.abs(px) / (width / 2);
      let y = 0.018 + Math.sin(pz * 3.1) * 0.003 + Math.sin(pz * 0.7 + px * 2) * 0.004;
      if (edge > 0.96) y -= (edge - 0.96) * 0.35; // edge turns down onto the road
      y += Math.max(0, Math.sin(pz * 0.45 + 1.3)) ** 12 * 0.025 * (1 - edge); // a loose fold now and then
      p.setY(i, y);
    }
    g.computeVertexNormals();
    return g;
  }, [width, len]);
  const tex = useMemo(() => {
    const t = carpetTexture();
    t.repeat.set(1, len / 2.2);
    return t;
  }, [len]);

  // stanchions every ~2.3 m along both sides, ropes swagged between them
  const posts = useMemo(() => {
    const out: THREE.Vector3[] = [];
    const n = Math.floor((len - 1.2) / 2.3);
    for (let k = 0; k <= n; k++) for (const s of [-1, 1]) {
      const z = from - 0.9 - k * 2.3;
      // the line starts beyond the invitation: nothing stands between the guest's eye and the table
      if (z < head - 1.4) out.push(new THREE.Vector3(x + s * (width / 2 + 0.38), 0, z));
    }
    return out;
  }, [x, width, from, len, head]);
  const postGeo = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.17, 0],
          [0.17, 0.025],
          [0.12, 0.05],
          [0.05, 0.08],
          [0.03, 0.12],
          [0.026, 0.86],
          [0.04, 0.88],
          [0.05, 0.92],
          [0.045, 0.98],
          [0.02, 1.02],
          [0, 1.03],
        ].map(([a, b]) => new THREE.Vector2(a, b)),
        20,
      ),
    [],
  );
  const postsRef = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    posts.forEach((p, i) => {
      o.position.copy(p);
      o.updateMatrix();
      postsRef.current.setMatrixAt(i, o.matrix);
    });
    postsRef.current.instanceMatrix.needsUpdate = true;
  }, [posts]);
  const ropes = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const side = posts.filter((p) => Math.sign(p.x - x) === s).sort((a, b) => b.z - a.z);
      for (let i = 0; i < side.length - 1; i++) {
        if (side[i].z - side[i + 1].z > 2.6) continue; // the opening by the invitation stays open
        const a = side[i].clone().setY(0.93);
        const b = side[i + 1].clone().setY(0.93);
        const mid = a.clone().lerp(b, 0.5).setY(0.66);
        const c = new THREE.QuadraticBezierCurve3(a, mid, b);
        parts.push(new THREE.TubeGeometry(c, 16, 0.024, 8, false));
      }
    }
    return parts.length ? mergeGeometries(parts) : null;
  }, [posts, x]);
  const velvetRope = useMemo(() => new THREE.MeshStandardMaterial({ color: '#6d1324', roughness: 0.75, emissive: new THREE.Color('#2a0408'), emissiveIntensity: 0.3 }), []);

  // press positions: a camera on a tripod each, flashing every few seconds
  const press = useMemo(
    () => [
      { pos: new THREE.Vector3(-4.95, 0.16, head - 7), face: 0.9 },
      { pos: new THREE.Vector3(4.95, 0.16, head - 10), face: -0.95 },
      { pos: new THREE.Vector3(-4.95, 0.16, head - 15), face: 0.75 },
      { pos: new THREE.Vector3(4.95, 0.16, head - 4.5), face: -0.7 },
    ],
    [head],
  );
  const flashes = useRef<{ sprite: THREE.Sprite | null; next: number; t: number }[]>(press.map((_, i) => ({ sprite: null, next: 2.5 + i * 1.7, t: -1 })));
  // one shared flash light jumps to whichever camera fires (cheaper than a light per camera)
  const flashLight = useRef<THREE.PointLight>(null!);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    let best = 0;
    flashes.current.forEach((f, i) => {
      if (now > f.next) {
        f.t = now;
        // a short burst, then a pause; never more than one every ~2.5 s across the street
        f.next = now + 4 + ((i * 7.3 + now * 13.1) % 6);
        if (sound) shutter();
      }
      const k = f.t < 0 ? 0 : Math.max(0, 1 - (now - f.t) / 0.12);
      if (k > best) {
        best = k;
        flashLight.current.position.copy(press[i].pos).add(new THREE.Vector3(0, 1.5, 0));
      }
      if (f.sprite) {
        (f.sprite.material as THREE.SpriteMaterial).opacity = k;
        f.sprite.scale.setScalar(0.4 + k * 0.6);
      }
    });
    flashLight.current.intensity = best * 14;
  });
  useEffect(() => () => ropes?.dispose(), [ropes]);

  return (
    <group>
      <mesh geometry={geo} position={[x, 0, (from + to) / 2]} receiveShadow>
        <meshStandardMaterial map={tex} roughness={0.85} color="#ffd8c4" />
      </mesh>
      <instancedMesh ref={postsRef} args={[postGeo, m.brass, posts.length]} castShadow />
      {ropes && <mesh geometry={ropes} material={velvetRope} />}

      {press.map((p, i) => (
        <group key={i} position={p.pos} rotation={[0, p.face, 0]}>
          {[0, 1, 2].map((k) => {
            const a = (k / 3) * Math.PI * 2;
            return (
              <mesh key={k} position={[Math.cos(a) * 0.18, 0.62, Math.sin(a) * 0.18]} rotation={[Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28]}>
                <cylinderGeometry args={[0.012, 0.012, 1.3, 6]} />
                <meshStandardMaterial color="#1b1b1e" metalness={0.6} roughness={0.4} />
              </mesh>
            );
          })}
          <mesh position={[0, 1.36, 0]}>
            <boxGeometry args={[0.16, 0.11, 0.09]} />
            <meshStandardMaterial color="#16161a" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.36, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.04, 0.045, 0.12, 14]} />
            <meshStandardMaterial color="#0e0e10" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.46, 0.03]}>
            <boxGeometry args={[0.07, 0.06, 0.05]} />
            <meshStandardMaterial color="#d8d8dc" emissive="#ffffff" emissiveIntensity={0.15} />
          </mesh>
          <sprite
            position={[0, 1.46, 0.1]}
            ref={(s) => {
              flashes.current[i].sprite = s;
            }}
          >
            <spriteMaterial map={glow('235,240,255')} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>

        </group>
      ))}

      <SweepingSpot x={x} z={(head + to) / 2} />
      <pointLight ref={flashLight} intensity={0} distance={7} color="#eef2ff" />

      {/* roses on gilt pedestals at the head of the carpet, and a pair further down */}
      <RoseArrangement position={[x - width / 2 - 0.65, 0, head - 2.6]} base="tall" radius={0.5} count={34} ivory={0.35} cascade={1} seed={61} />
      <RoseArrangement position={[x + width / 2 + 1.75, 0, head - 3.2]} base="tall" radius={0.5} count={34} ivory={0.5} cascade={-1} seed={62} />
      <RoseArrangement position={[x - width / 2 - 0.9, 0, to + 1.5]} base="tall" radius={0.45} count={26} ivory={0.4} cascade={1} seed={63} />
      <RoseArrangement position={[x + width / 2 + 0.9, 0, to + 1.5]} base="tall" radius={0.45} count={26} ivory={0.4} cascade={-1} seed={64} />
    </group>
  );
}

/** A soft, slow spotlight that drifts along the carpet like a follow spot looking for the next arrival. */
function SweepingSpot({ x, z }: { x: number; z: number }) {
  const light = useRef<THREE.SpotLight>(null!);
  const target = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    target.position.set(x + Math.sin(t * 0.21) * 0.5, 0, z + Math.sin(t * 0.13) * 5);
    target.updateMatrixWorld();
  });
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={light}
        position={[x + 2.5, 9, z + 6]}
        target={target}
        angle={0.34}
        penumbra={0.9}
        intensity={24}
        distance={28}
        decay={1.5}
        color="#ffd9a6"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-near={2}
        shadow-camera-far={30}
      />
    </>
  );
}
