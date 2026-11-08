import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { limestone, rustication, windowGlow, zinc } from '../textures';
import { MergeStatic } from './MergeStatic';

// Wrought-iron railing painted once on canvas with curls.
let railTex: THREE.Texture | null = null;
function railing() {
  if (railTex) return railTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.strokeStyle = '#000';
  x.lineWidth = 4;
  x.strokeRect(2, 3, 252, 58);
  x.lineWidth = 2.2;
  for (let i = 0; i < 256; i += 16) {
    x.beginPath();
    x.moveTo(i + 8, 4);
    x.lineTo(i + 8, 60);
    x.stroke();
    x.beginPath();
    x.arc(i + 8, 22, 6, 0, Math.PI * 1.5);
    x.stroke();
    x.beginPath();
    x.arc(i + 8, 42, 6, Math.PI, Math.PI * 2.5);
    x.stroke();
  }
  railTex = new THREE.CanvasTexture(c);
  railTex.wrapS = THREE.RepeatWrapping;
  railTex.anisotropy = 8;
  return railTex;
}

/** Moulded window surround (architrave) as one geometry, so it can be instanced. */
let surroundGeo: THREE.BufferGeometry | null = null;
function windowSurround() {
  if (surroundGeo) return surroundGeo;
  const parts: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  // unit window is 1 wide × 1 tall (scaled per instance); frame proportions relative
  add(0.14, 1.08, 0.08, -0.57, 0, 0.04); // jambs
  add(0.14, 1.08, 0.08, 0.57, 0, 0.04);
  add(1.32, 0.09, 0.12, 0, 0.56, 0.06); // lintel
  add(1.5, 0.05, 0.18, 0, 0.62, 0.08); // cornice cap
  add(0.16, 0.12, 0.14, 0, 0.53, 0.09); // keystone
  add(1.3, 0.06, 0.16, 0, -0.55, 0.08); // sill
  add(0.08, 0.1, 0.12, -0.45, -0.62, 0.06); // sill brackets
  add(0.08, 0.1, 0.12, 0.45, -0.62, 0.06);
  surroundGeo = mergeGeometries(parts);
  return surroundGeo;
}

export interface BuildingProps {
  position: [number, number, number];
  /** +1: facade faces +X (left side of street) ; -1: faces -X (right side) */
  facing: 1 | -1;
  width: number;
  floors?: number;
  seed?: number;
  litRatio?: number;
  shop?: boolean;
  /** stone tint: cream, honey, grey… */
  tint?: string;
}

const FLOOR_H = 3.25;
const RECESS = 0.32;

/** A Haussmann-style apartment block with real depth: piers and spandrels stand
 * proud of recessed glazing, moulded surrounds, a continuous iron balcony on the
 * 2nd and 5th floors, French-window guards, rusticated base and a zinc mansard. */
export function Haussmann({ position, facing, width, floors = 5, seed = 1, litRatio = 0.32, shop = true, tint = '#b3a790', merge = true }: BuildingProps & { merge?: boolean }) {
  const depth = 10;
  const base = 4.2; // rusticated ground floor + entresol
  const H = base + (floors - 1) * FLOOR_H + 0.6;
  const cols = Math.max(2, Math.round(width / 2.7));
  const bay = width / cols;
  const winW = bay * 0.48;

  const stone = useMemo(() => {
    const t = limestone().clone();
    t.repeat.set(width / 5, H / 5);
    t.needsUpdate = true;
    return t;
  }, [width, H]);
  const rust = useMemo(() => {
    const t = rustication().clone();
    t.repeat.set(width / 4, 1);
    t.needsUpdate = true;
    return t;
  }, [width]);
  const rail = useMemo(() => {
    const t = railing().clone();
    t.repeat.set(width / 2.2, 1);
    t.needsUpdate = true;
    return t;
  }, [width]);
  const guardTex = useMemo(() => {
    const t = railing().clone();
    t.repeat.set(1.2, 1);
    t.needsUpdate = true;
    return t;
  }, []);

  const rand = useMemo(() => {
    let s = seed * 9301 + 49297;
    return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  }, [seed]);

  // window layout (upper floors)
  const windows = useMemo(() => {
    const out: { x: number; y: number; h: number; lit: boolean; floor: number }[] = [];
    for (let f = 1; f < floors; f++) {
      const floorY = base + (f - 1) * FLOOR_H;
      const h = f === 1 ? 2.35 : f === floors - 1 ? 1.8 : 2.1; // piano nobile is tallest
      for (let c = 0; c < cols; c++) {
        out.push({ x: -width / 2 + (c + 0.5) * bay, y: floorY + 0.45 + h / 2, h, lit: rand() < litRatio, floor: f });
      }
    }
    return out;
  }, [floors, cols, bay, width, rand, litRatio]);

  const litRef = useRef<THREE.InstancedMesh>(null!);
  const darkRef = useRef<THREE.InstancedMesh>(null!);
  const surRef = useRef<THREE.InstancedMesh>(null!);
  const guardRef = useRef<THREE.InstancedMesh>(null!);
  const lit = windows.filter((w) => w.lit);
  const dark = windows.filter((w) => !w.lit);
  const guards = windows.filter((w) => w.floor !== 1 && w.floor !== 4);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    lit.forEach((w, i) => litRef.current?.setMatrixAt(i, m.compose(new THREE.Vector3(w.x, w.y, -RECESS + 0.02), q, new THREE.Vector3(winW, w.h, 1))));
    dark.forEach((w, i) => darkRef.current?.setMatrixAt(i, m.compose(new THREE.Vector3(w.x, w.y, -RECESS + 0.02), q, new THREE.Vector3(winW, w.h, 1))));
    windows.forEach((w, i) => surRef.current?.setMatrixAt(i, m.compose(new THREE.Vector3(w.x, w.y, 0), q, new THREE.Vector3(winW, w.h, 1))));
    guards.forEach((w, i) => guardRef.current?.setMatrixAt(i, m.compose(new THREE.Vector3(w.x, w.y - w.h / 2 + 0.45, 0.02), q, new THREE.Vector3(winW * 1.05, 0.8, 1))));
    [litRef, darkRef, surRef, guardRef].forEach((r) => r.current && (r.current.instanceMatrix.needsUpdate = true));
  }, [lit, dark, windows, guards, winW]);

  // piers between bays and spandrel bands between floors stand proud of the glass
  const piers = useMemo(() => Array.from({ length: cols + 1 }, (_, i) => -width / 2 + i * bay), [cols, bay, width]);
  const bands = useMemo(() => {
    // compute bands as the gaps between window rows
    const rows = Array.from(new Set(windows.map((w) => w.floor))).map((f) => windows.find((w) => w.floor === f)!);
    const res: { y0: number; y1: number }[] = [{ y0: base - 0.05, y1: rows[0].y - rows[0].h / 2 }];
    for (let i = 0; i < rows.length - 1; i++) res.push({ y0: rows[i].y + rows[i].h / 2, y1: rows[i + 1].y - rows[i + 1].h / 2 });
    const last = rows[rows.length - 1];
    res.push({ y0: last.y + last.h / 2, y1: H });
    return res;
  }, [windows, cols, H]);

  const roofShape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0.2, 0);
    s.lineTo(-depth + 0.2, 0);
    s.lineTo(-depth + 1.8, 3.4);
    s.lineTo(-1.0, 3.6);
    s.lineTo(-0.2, 0.4);
    s.closePath();
    return s;
  }, []);

  const rotY = facing === 1 ? Math.PI / 2 : -Math.PI / 2;
  const stoneMat = <meshStandardMaterial map={stone} color={tint} roughness={0.9} />;
  const roofTex = zinc();

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <MergeStatic enabled={merge}>
      {/* body, set back by the recess depth */}
      <mesh position={[0, H / 2, -RECESS - depth / 2]} receiveShadow>
        <boxGeometry args={[width, H, depth]} />
        {stoneMat}
      </mesh>
      {/* piers */}
      {piers.map((x, i) => (
        <mesh key={`p${i}`} position={[x, (base + H) / 2, -RECESS / 2]}>
          <boxGeometry args={[bay - winW, H - base, RECESS]} />
          {stoneMat}
        </mesh>
      ))}
      {/* spandrels */}
      {bands.map((b, i) => (
        <mesh key={`b${i}`} position={[0, (b.y0 + b.y1) / 2, -RECESS / 2]}>
          <boxGeometry args={[width, Math.max(0.05, b.y1 - b.y0), RECESS]} />
          {stoneMat}
        </mesh>
      ))}
      {/* rusticated base (bossage) */}
      <mesh position={[0, base / 2, 0.02]}>
        <boxGeometry args={[width, base, 0.1]} />
        <meshStandardMaterial map={rust} color={tint} roughness={0.85} />
      </mesh>
      {/* ground-floor openings: shopfronts or carriage door */}
      {shop &&
        Array.from({ length: cols }).map((_, c) => {
          const x = -width / 2 + (c + 0.5) * bay;
          const glow = (c + seed) % 3 !== 0;
          return (
            <group key={`s${c}`} position={[x, 0, 0.08]}>
              <mesh position={[0, 1.55, 0]}>
                <planeGeometry args={[bay * 0.78, 2.7]} />
                {glow ? <meshBasicMaterial map={windowGlow(seed + c + 10)} color="#c98a52" /> : <meshStandardMaterial color="#0d1015" roughness={0.1} metalness={0.8} />}
              </mesh>
              <mesh position={[0, 3.05, 0.02]}>
                <boxGeometry args={[bay * 0.86, 0.38, 0.08]} />
                <meshStandardMaterial color="#141820" roughness={0.4} metalness={0.5} />
              </mesh>
            </group>
          );
        })}
      {!shop && (
        <mesh position={[0, 1.8, 0.08]}>
          <planeGeometry args={[2.4, 3.6]} />
          <meshStandardMaterial color="#1d2a24" roughness={0.5} metalness={0.3} />
        </mesh>
      )}
      {/* string course + crowning cornice with a modillion shadow line */}
      <mesh position={[0, base, 0.12]} castShadow>
        <boxGeometry args={[width + 0.1, 0.24, 0.36]} />
        <meshStandardMaterial color={tint} map={stone} roughness={0.85} />
      </mesh>
      <mesh position={[0, H - 0.2, 0.18]} castShadow>
        <boxGeometry args={[width + 0.2, 0.42, 0.55]} />
        <meshStandardMaterial color={tint} map={stone} roughness={0.85} />
      </mesh>
      <mesh position={[0, H - 0.48, 0.1]}>
        <boxGeometry args={[width, 0.14, 0.36]} />
        <meshStandardMaterial color="#3a332b" roughness={1} />
      </mesh>
      {/* window glazing */}
      {dark.length > 0 && (
        <instancedMesh ref={darkRef} args={[undefined, undefined, dark.length]}>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial color="#0a0d14" roughness={0.08} metalness={0.9} />
        </instancedMesh>
      )}
      {lit.length > 0 && (
        <instancedMesh ref={litRef} args={[undefined, undefined, lit.length]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={windowGlow(seed)} color="#e0a066" />
        </instancedMesh>
      )}
      <instancedMesh ref={surRef} args={[windowSurround(), undefined, windows.length]} castShadow>
        <meshStandardMaterial map={stone} color={tint} roughness={0.8} />
      </instancedMesh>
      {guards.length > 0 && (
        <instancedMesh ref={guardRef} args={[undefined, undefined, guards.length]}>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial map={guardTex} transparent alphaTest={0.5} color="#08080a" metalness={0.7} roughness={0.4} side={THREE.DoubleSide} />
        </instancedMesh>
      )}
      {/* continuous iron balconies on 2nd and 5th floors */}
      {[1, 4]
        .filter((f) => f < floors)
        .map((f) => {
          const y = base + (f - 1) * FLOOR_H + 0.42;
          return (
            <group key={f} position={[0, y, 0]}>
              <mesh position={[0, -0.06, 0.42]} castShadow receiveShadow>
                <boxGeometry args={[width - 0.2, 0.16, 0.86]} />
                <meshStandardMaterial map={stone} color={tint} roughness={0.85} />
              </mesh>
              {Array.from({ length: cols * 2 }).map((_, k) => (
                <mesh key={k} position={[-width / 2 + (k + 0.5) * (width / (cols * 2)), -0.24, 0.3]}>
                  <boxGeometry args={[0.12, 0.26, 0.5]} />
                  <meshStandardMaterial map={stone} color={tint} roughness={0.9} />
                </mesh>
              ))}
              <mesh position={[0, 0.5, 0.84]}>
                <planeGeometry args={[width - 0.2, 0.95]} />
                <meshStandardMaterial map={rail} transparent alphaTest={0.5} color="#08080a" side={THREE.DoubleSide} metalness={0.7} roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.98, 0.84]}>
                <boxGeometry args={[width - 0.2, 0.05, 0.06]} />
                <meshStandardMaterial color="#0b0b0d" metalness={0.8} roughness={0.35} />
              </mesh>
            </group>
          );
        })}
      {/* zinc mansard */}
      <mesh position={[width / 2, H, -RECESS]} rotation={[0, -Math.PI / 2, 0]}>
        <extrudeGeometry args={[roofShape, { depth: width, bevelEnabled: false }]} />
        <meshStandardMaterial map={roofTex} color="#7d8796" roughness={0.42} metalness={0.6} />
      </mesh>
      {/* dormers with lit or dark lights */}
      {Array.from({ length: cols }).map((_, c) => {
        const litD = (c * 7 + seed * 3) % 5 === 0;
        return (
          <group key={c} position={[-width / 2 + (c + 0.5) * bay, H + 1.25, -RECESS - 0.75]}>
            <mesh>
              <boxGeometry args={[1.0, 1.55, 0.9]} />
              <meshStandardMaterial map={stone} color={tint} roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.95, -0.05]} rotation={[0, 0, Math.PI / 4]}>
              <boxGeometry args={[0.78, 0.78, 0.95]} />
              <meshStandardMaterial map={roofTex} color="#6d7684" roughness={0.45} metalness={0.6} />
            </mesh>
            <mesh position={[0, -0.05, 0.46]}>
              <planeGeometry args={[0.55, 1.0]} />
              {litD ? <meshBasicMaterial map={windowGlow(seed + c)} color="#d69a5e" /> : <meshStandardMaterial color="#0b0e14" roughness={0.1} metalness={0.9} />}
            </mesh>
          </group>
        );
      })}
      {/* chimney stacks with terracotta pots */}
      {[-0.32, 0.18].map((k, i) => (
        <group key={i} position={[width * k, H + 3.9, -depth / 2 - RECESS]}>
          <mesh>
            <boxGeometry args={[1.5, 1.8, 0.7]} />
            <meshStandardMaterial color="#8a6a58" roughness={0.95} />
          </mesh>
          {[-0.45, -0.15, 0.15, 0.45].map((x) => (
            <mesh key={x} position={[x, 1.1, 0]}>
              <cylinderGeometry args={[0.09, 0.11, 0.4, 8]} />
              <meshStandardMaterial color="#9c4f34" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
      </MergeStatic>
    </group>
  );
}
