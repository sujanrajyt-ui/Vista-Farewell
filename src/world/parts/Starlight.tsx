// Moodboard décor for the Grand Ballroom: a starlit stage (a curtain of fairy-light strings, gold stars on
// threads, a crescent moon, an Eiffel Tower drawn in bulbs) and black & ivory ceiling drapes woven with
// fairy lights. Every light here is painted (additive glow sprites, emissive gold), never a real lamp, so
// phones keep their fixed three-light budget and nothing needs a new shader per room.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow } from '../textures';
import { useStore } from '../../lib/store';
import { asset } from '../../lib/base';

type V3 = [number, number, number];

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const TIME = { value: 0 };

/** Fairy bulbs: one draw call per set, each bulb breathing on its own phase. */
export function Bulbs({ points, color = '255,214,160', size = 0.14, opacity = 1, chase = false }: { points: number[]; color?: string; size?: number; opacity?: number; chase?: boolean }) {
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const n = points.length / 3;
    const phase = new Float32Array(n);
    const r = rng(n * 31 + 7);
    // chase: neighbouring bulbs light one after another, like a theatre marquee
    for (let i = 0; i < n; i++) phase[i] = chase ? -i * 0.85 : r() * Math.PI * 2;
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.computeBoundingSphere();
    const m = new THREE.PointsMaterial({
      map: glow(color),
      size,
      sizeAttenuation: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = TIME;
      s.vertexShader =
        'attribute float aPhase;\nuniform float uTime;\n' +
        s.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * (0.72 + 0.28 * sin(uTime * 1.5 + aPhase));');
    };
    m.customProgramCacheKey = () => 'lw-twinkle';
    return { geo: g, mat: m };
  }, [points, color, size, opacity, chase]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  useFrame(({ clock }) => {
    TIME.value = clock.elapsedTime;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

/** Thin wires the bulbs hang on: a single faint line-segment set. */
function Wires({ segments, color = '#8a7352', opacity = 0.28 }: { segments: number[]; color?: string; opacity?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
    return g;
  }, [segments]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  );
}

/** Bulbs spaced evenly along polylines. */
function sampleLines(lines: V3[][], spacing: number, jitter = 0, seed = 1) {
  const r = rng(seed);
  const out: number[] = [];
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = new THREE.Vector3(...line[i]);
      const b = new THREE.Vector3(...line[i + 1]);
      const n = Math.max(1, Math.round(a.distanceTo(b) / spacing));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const p = a.clone().lerp(b, k / n);
        out.push(p.x + (r() - 0.5) * jitter, p.y + (r() - 0.5) * jitter, p.z + (r() - 0.5) * jitter);
      }
    }
  }
  return out;
}
function lineSegments(lines: V3[][]) {
  const out: number[] = [];
  for (const line of lines) for (let i = 0; i < line.length - 1; i++) out.push(...line[i], ...line[i + 1]);
  return out;
}

/* ───────────── the stage ───────────── */

/** A curtain of vertical fairy-light strings of uneven length, like the moodboard's stage backdrop. */
export function FairyCurtain({ x0, x1, top, z, minDrop, maxDrop }: { x0: number; x1: number; top: number; z: number; minDrop: number; maxDrop: number }) {
  const low = useStore((s) => s.quality) !== 'high';
  const { points, wires } = useMemo(() => {
    const r = rng(11);
    const strings = low ? 30 : 42;
    const spacing = low ? 0.3 : 0.22;
    const pts: number[] = [];
    const segs: number[] = [];
    for (let i = 0; i < strings; i++) {
      const x = x0 + ((x1 - x0) * i) / (strings - 1) + (r() - 0.5) * 0.08;
      const bottom = top - (minDrop + r() * (maxDrop - minDrop));
      const zz = z + (r() - 0.5) * 0.12;
      segs.push(x, top, zz, x, bottom, zz);
      for (let y = top - 0.12 - r() * spacing; y > bottom; y -= spacing * (0.85 + r() * 0.3)) pts.push(x, y, zz);
    }
    return { points: pts, wires: segs };
  }, [x0, x1, top, z, minDrop, maxDrop, low]);
  return (
    <group>
      <Wires segments={wires} color="#8a7452" opacity={0.35} />
      <Bulbs points={points} color="255,222,170" size={0.34} />
    </group>
  );
}

function starShape(points = 5, outer = 1, inner = 0.42) {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

/** Gold stars on threads, swaying a little, in one instanced draw call. */
export function HangingStars({ stars, top }: { stars: [number, number, number, number][]; top: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(starShape(), { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
    g.center();
    return g;
  }, []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#efcb80', metalness: 0.55, roughness: 0.3, emissive: '#6b4512', emissiveIntensity: 0.55 }),
    [],
  );
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  const threads = useMemo(() => stars.flatMap(([x, y, z, s]) => [x, y + s * 0.95, z, x, top, z]), [stars, top]);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    stars.forEach(([x, y, z, s], i) => {
      tmp.position.set(x, y, z);
      tmp.rotation.set(0, Math.sin(t * 0.45 + i * 1.7) * 0.45, Math.sin(t * 0.6 + i) * 0.04);
      tmp.scale.setScalar(s);
      tmp.updateMatrix();
      ref.current.setMatrixAt(i, tmp.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <Wires segments={threads} color="#c9b48a" opacity={0.45} />
      <instancedMesh ref={ref} args={[geo, mat, stars.length]} frustumCulled={false} />
    </group>
  );
}

/** A gilt crescent moon with a soft halo, opening to the right (☾). */
export function CrescentMoon({ position, radius = 1, tilt = 0.3 }: { position: V3; radius?: number; tilt?: number }) {
  const geo = useMemo(() => {
    const R = radius;
    const off = 0.45 * R;
    const xi = off / 2;
    const yi = Math.sqrt(R * R - xi * xi);
    const s = new THREE.Shape();
    const aOut0 = Math.atan2(yi, xi);
    const aIn0 = Math.atan2(yi, xi - off);
    s.moveTo(xi, yi);
    s.absarc(0, 0, R, aOut0, Math.PI * 2 - aOut0, false);
    s.absarc(off, 0, R, Math.PI * 2 - aIn0, aIn0, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 40 });
    g.center();
    return g;
  }, [radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group position={position} rotation={[0, 0, tilt]}>
      <sprite position={[0, 0, -0.15]} scale={[radius * 3.6, radius * 3.6, 1]}>
        <spriteMaterial map={glow('255,214,150')} transparent opacity={0.32} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <mesh geometry={geo}>
        <meshStandardMaterial color="#f1cf86" metalness={0.5} roughness={0.32} emissive="#7a5218" emissiveIntensity={0.7} />
      </mesh>
    </group>
  );
}

/** The Eiffel Tower drawn in fairy lights: outline, base arch, platforms and lattice. */
export function LightTower({ position, height = 5.6, base = 3.4 }: { position: V3; height?: number; base?: number }) {
  const low = useStore((s) => s.quality) !== 'high';
  const { points, wires } = useMemo(() => {
    const H = height;
    const hw = (y: number) => (base / 2) * Math.pow(Math.max(0, 1 - y / H), 1.9) + 0.06;
    const y1 = 0.2 * H;
    const y2 = 0.46 * H;
    const y3 = 0.78 * H;
    const lines: V3[][] = [];
    const leg = (s: number, from: number, to: number, k = 1) => Array.from({ length: 33 }, (_, i) => {
      const y = from + ((to - from) * i) / 32;
      return [s * hw(y) * k, y, 0] as V3;
    });
    lines.push(leg(-1, 0, H * 0.95), leg(1, 0, H * 0.95));
    lines.push(leg(-1, 0, y1, 0.5), leg(1, 0, y1, 0.5));
    lines.push(Array.from({ length: 25 }, (_, i) => {
      const t = (Math.PI * i) / 24;
      return [-Math.cos(t) * hw(0) * 0.5, Math.sin(t) * y1 * 0.82, 0] as V3;
    }));
    for (const y of [y1, y2, y3]) for (const d of [0, 0.1]) lines.push([[-hw(y) * 1.2, y + d, 0], [hw(y) * 1.2, y + d, 0]]);
    const zig = (a: number, b: number, n: number, flip: number) =>
      Array.from({ length: n + 1 }, (_, k) => {
        const y = a + ((b - a) * k) / n;
        return [(k % 2 ? 1 : -1) * flip * hw(y), y, 0] as V3;
      });
    for (const f of [1, -1]) lines.push(zig(y1, y2, 4, f), zig(y2, y3, 4, f), zig(y3, H * 0.94, 4, f));
    lines.push([[0, H * 0.92, 0], [0, H * 1.06, 0]]);
    return { points: sampleLines(lines, low ? 0.15 : 0.11, 0, 5), wires: lineSegments(lines) };
  }, [height, base, low]);
  return (
    <group position={position}>
      {/* a pink-violet wash behind it, as on the night */}
      <sprite position={[0, height * 0.45, -0.25]} scale={[height * 1.25, height * 1.45, 1]}>
        <spriteMaterial map={glow('225,120,205')} transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <Wires segments={wires} color="#ffd9ea" opacity={0.5} />
      <Bulbs points={points} color="255,214,232" size={0.3} />
    </group>
  );
}

/* ───────────── the ceiling ───────────── */

/** Black and ivory fabric swags fanning out from the great chandelier to the walls, fairy lights woven in. */
export function CeilingDrapes({ hub, x0, x1, z0, z1, endY }: { hub: V3; x0: number; x1: number; z0: number; z1: number; endY: number }) {
  const low = useStore((s) => s.quality) !== 'high';
  const { black, ivory, points } = useMemo(() => {
    const count = low ? 14 : 16;
    const segs = low ? 18 : 28;
    const across = 6;
    const blacks: THREE.BufferGeometry[] = [];
    const ivories: THREE.BufferGeometry[] = [];
    const lightLines: V3[][] = [];
    const [hx, hy, hz] = hub;
    for (let k = 0; k < count; k++) {
      const a = ((k + 0.5) / count) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const tx = dx > 0 ? (x1 - hx) / dx : (x0 - hx) / dx;
      const tz = dz > 0 ? (z1 - hz) / dz : (z0 - hz) / dz;
      const L = Math.min(tx, tz);
      const end = [hx + dx * L, endY, hz + dz * L];
      const sag = Math.min(0.075 * L, 1.7);
      const w0 = 0.3;
      const w1 = THREE.MathUtils.clamp(L * 0.09, 1.1, 2.4);
      const px = -dz;
      const pz = dx;
      const pos: number[] = [];
      const idx: number[] = [];
      const centre: V3[] = [];
      const edgeA: V3[] = [];
      const edgeB: V3[] = [];
      for (let i = 0; i <= segs; i++) {
        const s = i / segs;
        const cx = hx + (end[0] - hx) * s;
        const cy = hy + (end[1] - hy) * s - sag * 4 * s * (1 - s);
        const cz = hz + (end[2] - hz) * s;
        const w = w0 + (w1 - w0) * s;
        for (let j = 0; j <= across; j++) {
          const u = j / across - 0.5;
          // soft scalloped folds across the width, deepening toward the wall
          const fold = -Math.abs(Math.sin(u * Math.PI * 3)) * 0.14 * s - u * u * 0.35 * s;
          pos.push(cx + px * u * w, cy + fold, cz + pz * u * w);
        }
        centre.push([cx, cy - 0.06, cz]);
        if (i % 2 === 0) {
          edgeA.push([cx + px * 0.42 * w, cy - 0.18 * s, cz + pz * 0.42 * w]);
          edgeB.push([cx - px * 0.42 * w, cy - 0.18 * s, cz - pz * 0.42 * w]);
        }
      }
      for (let i = 0; i < segs; i++)
        for (let j = 0; j < across; j++) {
          const p = i * (across + 1) + j;
          const q = p + across + 1;
          idx.push(p, q, p + 1, p + 1, q, q + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      (k % 2 === 0 ? blacks : ivories).push(g);
      lightLines.push(centre, edgeA, edgeB);
    }
    const merge = (list: THREE.BufferGeometry[]) => {
      const m = mergeGeometries(list, false)!;
      list.forEach((g) => g.dispose());
      return m;
    };
    return { black: merge(blacks), ivory: merge(ivories), points: sampleLines(lightLines, low ? 0.5 : 0.36, 0.05, 9) };
  }, [hub, x0, x1, z0, z1, endY, low]);
  useEffect(() => () => {
    black.dispose();
    ivory.dispose();
  }, [black, ivory]);
  return (
    <group>
      <mesh geometry={black}>
        <meshStandardMaterial color="#1c1619" roughness={0.88} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={ivory}>
        <meshStandardMaterial color="#efe5d3" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* the gilt ring that gathers the swags at the chandelier */}
      <mesh position={hub} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.06, 10, 40]} />
        <meshStandardMaterial color="#d9b46a" metalness={0.7} roughness={0.3} />
      </mesh>
      <Bulbs points={points} color="255,220,165" size={0.26} />
    </group>
  );
}

/** The gold Eiffel Tower artwork on the stage backdrop (public/stage/eiffel-gold.jpg). The picture's
 *  navy ground is keyed out on a canvas (gold is red-heavy, navy blue-heavy), so the tower stands on
 *  the velvet like gilt cut-work. `position` is the foot of the tower; `height` the picture's height. */
export function GoldTower({ position, height = 6 }: { position: V3; height?: number }) {
  const [map, setMap] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    let made: THREE.Texture | null = null;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height);
      const px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const warm = px[i]! - px[i + 2]!;
        px[i + 3] = Math.max(0, Math.min(255, (warm - 22) * 3.4));
      }
      x.putImageData(d, 0, 0);
      made = new THREE.CanvasTexture(c);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = 8;
      setMap(made);
    };
    img.src = asset('stage/eiffel-gold.jpg');
    return () => {
      alive = false;
      made?.dispose();
    };
  }, []);
  if (!map) return null;
  const w = (height * 2) / 3;
  // the artwork has a small margin under the tower's feet
  return (
    <mesh position={[position[0], position[1] + height / 2 - height * 0.035, position[2]]}>
      <planeGeometry args={[w, height]} />
      <meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.4} transparent depthWrite={false} roughness={0.4} metalness={0.25} />
    </mesh>
  );
}
