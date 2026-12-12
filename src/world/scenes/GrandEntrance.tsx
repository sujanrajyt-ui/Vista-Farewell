// THE GRAND VESTIBULE: the Gallery of a Thousand Goodbyes.
// A cream-limestone hôtel particulier hall dressed for one night: gilt lettering on the
// farewell wall above the ballroom doors, gallery walls of framed photographs and
// Parisian artwork, mirrors, sconces, roses, and the Whisper Wall's notice board by
// the stairs. Every number and photograph shown here comes from the database.
import { MeshReflectorMaterial } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Candle, Halo, Petals } from '../parts/Atmosphere';
import { CrystalChandelier } from '../parts/CrystalChandelier';
import { BallroomDoorway, DOORWAY } from '../parts/BallroomDoorway';
import { Curtain, GAMES_TOGGLE, GamesPlaque, GrandDoor, Plaque } from '../parts/Furnishings';
import { CandleCluster, FarewellLettering, Frame, Inscription, Mirror, NewelLamp, PanelMoulding, Pilaster, RoseArrangement, Sconce, WhisperBoard, YearbookBoard, mats, type BoardNote, type FrameContent } from '../parts/Gallery';
import { MergeStatic } from '../parts/MergeStatic';
import { PaperStarStrings, RibbonSwags } from '../parts/Moodboard';
import { Baked } from '../parts/Baked';
import { useFontsReady } from '../parts/Invitation3D';
import { marble, parchment, textTexture, walnut } from '../textures';
import { navRef, store, useStore } from '../../lib/store';
import { carpetTexture } from '../parts/RedCarpet';
import { ChandelierEgg } from '../parts/EasterEggs';
import { api } from '../../lib/api';
import { openYearbook } from '../../lib/gate';
import { canvas, coffers, rng, salonWall, tex, useWarmEnvironment } from '../hall';
import { AFTERGLOW } from '../../lib/afterglow';

const hallTex: { floor?: THREE.Texture; stone?: THREE.Texture; ceiling?: THREE.Texture } = {};
const HW = 6.8; // half width of the hall
const ZF = 17; // front wall
const ZB = -19.95; // farewell wall
const CEIL = 17;
const LANDING = -13; // front edge of the landing (4 m up)

/* ───────────── surfaces ───────────── */

/** Cream marble floor with cabochon inlays, a rosso border, a central allée to the stairs
 * and a compass-rose medallion. The canvas spans the whole floor (13.6 m × 30 m). */
function vestibuleFloor() {
  const W = 1024;
  const L = 30;
  const scale = W / (HW * 2); // px per metre
  const H = Math.round(L * scale);
  const [c, x] = canvas(W, H);
  const r = rng(4);
  // marble field: tile the veined ivory marble
  const ivory = (marble('ivory') as THREE.CanvasTexture).image as HTMLCanvasElement;
  for (let y = 0; y < H; y += 300) for (let px = 0; px < W; px += 300) x.drawImage(ivory, px, y, 300, 300);
  x.fillStyle = 'rgba(248,238,216,0.42)';
  x.fillRect(0, 0, W, H);
  // big slabs set on the diagonal with small dark cabochons where they meet
  const tile = 1.15 * scale;
  x.strokeStyle = 'rgba(110,90,65,0.35)';
  x.lineWidth = 1.2;
  x.save();
  x.translate(W / 2, 0);
  x.rotate(Math.PI / 4);
  for (let i = -60; i < 60; i++) {
    x.beginPath();
    x.moveTo(i * tile, -3000);
    x.lineTo(i * tile, 3000);
    x.stroke();
    x.beginPath();
    x.moveTo(-3000, i * tile);
    x.lineTo(3000, i * tile);
    x.stroke();
  }
  for (let i = -60; i < 60; i++)
    for (let j = -60; j < 60; j++) {
      const cx = i * tile;
      const cy = j * tile;
      x.fillStyle = '#c9a66b';
      x.fillRect(cx - 4, cy - 4, 8, 8);
    }
  x.restore();
  // the allée: a cream band with rosso and brass lines, leading the eye to the stairs
  const allee = 3.4 * scale;
  const ax = W / 2 - allee / 2;
  x.fillStyle = 'rgba(236,226,206,0.92)';
  x.fillRect(ax, 0, allee, H);
  for (let y = 0; y < H; y += 0.85 * scale) {
    x.strokeStyle = 'rgba(120,95,70,0.25)';
    x.beginPath();
    x.moveTo(ax, y);
    x.lineTo(ax + allee, y);
    x.stroke();
  }
  for (const [off, col, w] of [
    [0, '#c9a66b', 5],
    [12, '#e2c88f', 2],
  ] as const) {
    x.fillStyle = col;
    x.fillRect(ax - off - w, 0, w, H);
    x.fillRect(ax + allee + off, 0, w, H);
  }
  // perimeter border in rosso with a brass fillet
  const b = 0.42 * scale;
  x.fillStyle = '#e2d3b8';
  x.fillRect(0, 0, b, H);
  x.fillRect(W - b, 0, b, H);
  x.fillStyle = '#c9a66b';
  x.fillRect(b, 0, 3, H);
  x.fillRect(W - b - 3, 0, 3, H);
  // compass-rose medallion (world z = 1.5 → canvas y from the far end at z = -13)
  const my = (1.5 - -13) * scale;
  const mx = W / 2;
  const R = 1.55 * scale;
  x.fillStyle = '#d9c09a';
  x.beginPath();
  x.arc(mx, my, R, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#efe5d2';
  x.beginPath();
  x.arc(mx, my, R - 12, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = '#c9a66b';
  x.lineWidth = 3;
  x.beginPath();
  x.arc(mx, my, R - 18, 0, Math.PI * 2);
  x.stroke();
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const long = k % 2 === 0;
    const len = long ? R - 22 : (R - 22) * 0.62;
    x.fillStyle = k % 4 === 0 ? '#b08850' : long ? '#c9a66b' : '#ead9bb';
    x.beginPath();
    x.moveTo(mx + Math.cos(a) * len, my + Math.sin(a) * len);
    x.lineTo(mx + Math.cos(a + 0.2) * 22, my + Math.sin(a + 0.2) * 22);
    x.lineTo(mx, my);
    x.lineTo(mx + Math.cos(a - 0.2) * 22, my + Math.sin(a - 0.2) * 22);
    x.fill();
  }
  x.fillStyle = '#c9a66b';
  x.beginPath();
  x.arc(mx, my, 14, 0, Math.PI * 2);
  x.fill();
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/* ───────────── the staircase (unchanged geometry, now inside a narrower hall) ───────────── */

function Staircase({ high }: { high: boolean }) {
  const steps = 16;
  const rise = 0.25;
  const run = 0.5;
  const width = 5.6;
  const zTop = LANDING;
  const zBottom = -5;
  const rail = useMemo(() => {
    const dz = zBottom - zTop;
    const slope = (steps * rise) / dz;
    const yAt = (z: number) => (zBottom - z) * slope + 1.0;
    return { slope, yAt };
  }, []);
  const marb = useMemo(() => marble('ivory'), []);
  const runner = useMemo(() => {
    const t = carpetTexture('hall-stairs');
    t.repeat.set(1, 0.22);
    return t;
  }, []);
  const landingRunner = useMemo(() => {
    const t = carpetTexture('hall-landing');
    t.repeat.set(1, 3);
    return t;
  }, []);
  const balusterX = width / 2 - 0.25;
  const railLen = Math.hypot(steps * run, steps * rise) + 0.2;
  const railAng = Math.atan2(steps * rise, steps * run);
  const stringer = useMemo(() => {
    const shape = new THREE.Shape();
    const len = zBottom - zTop;
    shape.moveTo(0, 0);
    shape.lineTo(len, 0);
    shape.lineTo(len, steps * rise);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
  }, []);
  return (
    <group>
      {Array.from({ length: steps }).map((_, i) => {
        const h = (i + 1) * rise;
        const zc = zBottom - (i + 0.5) * run;
        return (
          <group key={i}>
            <mesh position={[0, h / 2, zc]} receiveShadow castShadow={high}>
              <boxGeometry args={[width, h, run]} />
              <meshStandardMaterial map={marb} color="#efe6d6" roughness={0.3} />
            </mesh>
            <mesh position={[0, h + 0.006, zc]}>
              <boxGeometry args={[3.0, 0.012, run * 1.0]} />
              <meshStandardMaterial map={runner} color="#ffd8c4" roughness={0.85} />
            </mesh>
            {/* the runner carries on down the riser */}
            <mesh position={[0, h - rise / 2 + 0.006, zc + run / 2 + 0.004]}>
              <planeGeometry args={[3.0, rise]} />
              <meshStandardMaterial map={runner} color="#d8a898" roughness={0.9} />
            </mesh>
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 1.56, h + 0.014, zc - run * 0.44]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.01, 0.01, 0.12, 6]} />
                <meshStandardMaterial color="#d8b878" metalness={1} roughness={0.25} />
              </mesh>
            ))}
            {[-1, 1].map((sd) => {
              const top = rail.yAt(zc);
              const len = top - h;
              return (
                <mesh key={`b${sd}`} position={[sd * balusterX, h + len / 2, zc]} castShadow={high}>
                  <cylinderGeometry args={[0.035, 0.05, len, 8]} />
                  <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
                </mesh>
              );
            })}
          </group>
        );
      })}
      {[-1, 1].map((sd) => (
        <mesh key={`str${sd}`} geometry={stringer} position={[sd > 0 ? width / 2 : -width / 2 - 0.22, 0, zBottom]} rotation={[0, Math.PI / 2, 0]} castShadow={high} receiveShadow>
          <meshStandardMaterial map={marb} color="#e4d9c4" roughness={0.35} />
        </mesh>
      ))}
      {[-1, 1].map((sd) => (
        <mesh key={`rail${sd}`} position={[sd * balusterX, rail.yAt((zBottom + zTop) / 2), (zBottom + zTop) / 2]} rotation={[railAng, 0, 0]}>
          <boxGeometry args={[0.13, 0.13, railLen]} />
          <meshStandardMaterial map={walnut()} color="#9a6a40" roughness={0.3} emissive="#2a1606" emissiveIntensity={0.3} />
        </mesh>
      ))}
      {/* landing: a stone platform the full width of the hall */}
      <mesh position={[0, 2, (LANDING + ZB) / 2]} receiveShadow>
        <boxGeometry args={[HW * 2, 4, LANDING - ZB]} />
        <meshStandardMaterial map={marb} color="#e9e0cf" roughness={0.3} />
      </mesh>
      <mesh position={[0, 4.01, (LANDING + ZB) / 2 + 0.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.0, LANDING - ZB - 0.8]} />
        <meshStandardMaterial map={landingRunner} color="#ffd8c4" roughness={0.85} />
      </mesh>
      {/* newel posts with lamp globes */}
      {[-1, 1].map((sd) => (
        <group key={`n${sd}`} position={[sd * (width / 2 + 0.55), 0, zBottom + 0.5]}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[0.36, 1.4, 0.36]} />
            <meshStandardMaterial map={marb} color="#e7dcc8" roughness={0.3} />
          </mesh>
          {/* moulded cap on the post, then the bronze candelabrum */}
          <mesh position={[0, 1.43, 0]}>
            <boxGeometry args={[0.44, 0.06, 0.44]} />
            <meshStandardMaterial map={marb} color="#e2d6c0" roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Stone balustrade along the landing's edge, either side of the stairs. */
function LandingBalustrade() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const marb = useMemo(() => marble('ivory'), []);
  const xs = useMemo(() => {
    const out: number[] = [];
    for (let x = 3.35; x <= HW - 0.25; x += 0.3) out.push(x, -x);
    return out;
  }, []);
  const geo = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.07, 0],
          [0.07, 0.06],
          [0.05, 0.1],
          [0.09, 0.3],
          [0.05, 0.5],
          [0.045, 0.62],
          [0.07, 0.66],
          [0.07, 0.72],
          [0, 0.72],
        ].map(([a, b]) => new THREE.Vector2(a, b)),
        12,
      ),
    [],
  );
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    xs.forEach((x, i) => {
      o.position.set(x, 4.12, LANDING - 0.2);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [xs]);
  return (
    <group>
      <instancedMesh ref={ref} args={[geo, undefined, xs.length]}>
        <meshStandardMaterial map={marb} color="#efe6d6" roughness={0.35} />
      </instancedMesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * (3.2 + (HW - 3.2) / 2), 4.06, LANDING - 0.2]}>
            <boxGeometry args={[HW - 3.2, 0.12, 0.26]} />
            <meshStandardMaterial map={marb} color="#e2d7c2" roughness={0.35} />
          </mesh>
          <mesh position={[s * (3.2 + (HW - 3.2) / 2), 4.9, LANDING - 0.2]}>
            <boxGeometry args={[HW - 3.2, 0.12, 0.3]} />
            <meshStandardMaterial map={marb} color="#e2d7c2" roughness={0.35} />
          </mesh>
          {/* end pedestal by the stair head */}
          <mesh position={[s * 3.1, 4.5, LANDING - 0.2]}>
            <boxGeometry args={[0.34, 1.0, 0.34]} />
            <meshStandardMaterial map={marb} color="#e7dcc8" roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function GuestLectern() {
  const pages = useMemo(() => parchment(5, '#f1e6d0'), []);
  return (
    <group position={[-4.6, 0, 1.6]} rotation={[0, 0.5, 0]}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.55, 1.1, 0.42]} />
        <meshStandardMaterial map={walnut()} color="#6a3d26" roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.15, 0.03]} rotation={[-0.35, 0, 0]}>
        <boxGeometry args={[0.8, 0.05, 0.6]} />
        <meshStandardMaterial map={walnut()} color="#5a3220" roughness={0.3} />
      </mesh>
      <group position={[0, 1.2, 0.05]} rotation={[-0.35, 0, 0]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.17, 0.012, 0]} rotation={[0, 0, s * -0.06]}>
            <boxGeometry args={[0.33, 0.02, 0.46]} />
            <meshStandardMaterial map={pages} roughness={0.85} />
          </mesh>
        ))}
        <mesh>
          <boxGeometry args={[0.72, 0.012, 0.5]} />
          <meshStandardMaterial color="#5e1420" roughness={0.6} />
        </mesh>
        <mesh position={[0.22, 0.05, 0.05]} rotation={[0.2, 0.5, 1.2]}>
          <coneGeometry args={[0.02, 0.36, 6]} />
          <meshStandardMaterial color="#f3ebdd" roughness={0.8} />
        </mesh>
      </group>
      <Candle position={[0.32, 1.17, -0.18]} height={0.16} intensity={2.2} />
    </group>
  );
}

/** The souvenir table: the guest lectern's twin on the right, with a chessboard, dice, a little Eiffel
 *  Tower and a snow globe. Tapping it opens the three games (see GamesPlaque).
 *  No candle here on purpose: one more light would recompile every material on phones. */
function GamesTable({ onTap }: { onTap: () => void }) {
  const board = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? '#5e1420' : '#efe2c8';
      g.fillRect(x * 32, y * 32, 32, 32);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <group
      position={[4.6, 0, 1.6]}
      rotation={[0, -0.5, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.55, 1.1, 0.42]} />
        <meshStandardMaterial map={walnut()} color="#6a3d26" roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.125, 0]}>
        <boxGeometry args={[0.8, 0.05, 0.6]} />
        <meshStandardMaterial map={walnut()} color="#5a3220" roughness={0.3} />
      </mesh>
      <mesh position={[-0.06, 1.155, 0.02]} rotation={[-Math.PI / 2, 0, 0.12]}>
        <planeGeometry args={[0.42, 0.42]} />
        <meshStandardMaterial map={board} roughness={0.5} />
      </mesh>
      {[
        [0.27, 0.2, 0.4],
        [0.33, 0.08, 1.1],
      ].map(([x, z, r], i) => (
        <mesh key={i} position={[x, 1.185, z]} rotation={[0, r, 0]}>
          <boxGeometry args={[0.06, 0.06, 0.06]} />
          <meshStandardMaterial color="#f3ebdd" roughness={0.4} />
        </mesh>
      ))}
      {/* souvenirs: a little gilded Eiffel Tower and a Paris snow globe */}
      <group position={[0.25, 1.15, -0.17]}>
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[0.1, 0.04, 0.1]} />
          <meshStandardMaterial color="#2a1a14" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.17, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.055, 0.28, 4]} />
          <meshStandardMaterial color="#d8b25c" metalness={0.8} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.33, 0]}>
          <cylinderGeometry args={[0.004, 0.006, 0.06, 6]} />
          <meshStandardMaterial color="#d8b25c" metalness={0.8} roughness={0.28} />
        </mesh>
      </group>
      <group position={[-0.28, 1.15, -0.2]}>
        <mesh position={[0, 0.025, 0]}>
          <cylinderGeometry args={[0.06, 0.07, 0.05, 20]} />
          <meshStandardMaterial map={walnut()} color="#5a3220" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.06, 0]}>
          <cylinderGeometry args={[0.035, 0.05, 0.03, 12]} />
          <meshStandardMaterial color="#efe2c8" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.115, 0]}>
          <sphereGeometry args={[0.07, 20, 14]} />
          <meshStandardMaterial color="#cfe0f0" transparent opacity={0.28} roughness={0.05} metalness={0.1} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

/** Walnut console with a marble top, against the right wall under the mirror. */
function Console({ position }: { position: [number, number, number] }) {
  const m = mats();
  const marb = useMemo(() => marble('rosso'), []);
  return (
    <group position={position} rotation={[0, -Math.PI / 2, 0]}>
      <mesh position={[0, 0.92, 0]}>
        <boxGeometry args={[1.9, 0.06, 0.5]} />
        <meshStandardMaterial map={marb} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.8, 0.02]} material={m.gilt}>
        <boxGeometry args={[1.8, 0.18, 0.44]} />
      </mesh>
      {[-0.8, 0.8].map((x) => (
        <mesh key={x} position={[x, 0.4, 0.12]} rotation={[0.12, 0, 0]} material={m.gilt}>
          <cylinderGeometry args={[0.03, 0.05, 0.8, 8]} />
        </mesh>
      ))}
    </group>
  );
}

/** The red carpet carried in from the street: a velvet runner from the front door to the foot of
 *  the stairs, where the stair runner takes over up to the Prom Night doors, with brass
 *  stanchions and velvet ropes along both sides. */
function HallRunner() {
  const m = mats();
  const from = ZF - 0.6;
  const to = -5; // the stairs' first step
  const width = 3.0; // the same as the stair runner
  const len = from - to;
  const tex = useMemo(() => {
    const t = carpetTexture('hall-runner');
    t.repeat.set(1, len / 2.2);
    return t;
  }, [len]);
  // posts every 2.4 m along both sides, the last a step short of the stairs
  const posts = useMemo(() => {
    const out: THREE.Vector3[] = [];
    for (let z = 11.6; z >= -3.4; z -= 2.5) for (const s of [-1, 1]) out.push(new THREE.Vector3(s * (width / 2 + 0.42), 0, z));
    return out;
  }, []);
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
      const side = posts.filter((p) => Math.sign(p.x) === s).sort((a, b) => b.z - a.z);
      for (let i = 0; i < side.length - 1; i++) {
        const a = side[i].clone().setY(0.93);
        const b = side[i + 1].clone().setY(0.93);
        const mid = a.clone().lerp(b, 0.5).setY(0.64);
        parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, 0.024, 8, false));
      }
    }
    return mergeGeometries(parts);
  }, [posts]);
  const velvetRope = useMemo(() => new THREE.MeshStandardMaterial({ color: '#6d1324', roughness: 0.75, emissive: new THREE.Color('#2a0408'), emissiveIntensity: 0.3 }), []);
  useEffect(() => () => {
    ropes.dispose();
    postGeo.dispose();
    velvetRope.dispose();
  }, [ropes, postGeo, velvetRope]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, (from + to) / 2]} receiveShadow>
        <planeGeometry args={[width, len]} />
        <meshStandardMaterial map={tex} color="#ffd8c4" roughness={0.85} />
      </mesh>
      <instancedMesh ref={postsRef} args={[postGeo, m.brass, posts.length]} />
      <mesh geometry={ropes} material={velvetRope} />
    </group>
  );
}

/** A Parisian post box on the landing by the ballroom doors, midnight-blue enamel with brass trim and a letter
 *  waiting in the slot: tap it to write to yourself (the Time Capsule). No light of its own. */
function PostBox({ position, onTap }: { position: [number, number, number]; onTap: () => void }) {
  const m = mats();
  const enamel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#15265a', roughness: 0.32, metalness: 0.35 }), []);
  const iron = useMemo(() => new THREE.MeshStandardMaterial({ color: '#191b26', roughness: 0.45, metalness: 0.6 }), []);
  const label = useMemo(
    () =>
      textTexture(
        [
          { text: 'LA POSTE', font: '600 120px Cinzel, Georgia, serif', color: '#e2c27f', y: 150, letterSpacing: 14 },
          { text: 'Time Capsule', font: 'italic 92px "Cormorant Garamond", Georgia, serif', color: '#f3ebdd', y: 300 },
          { text: 'LETTRES POUR 2027', font: '500 46px Cinzel, Georgia, serif', color: '#c9a66b', y: 420, letterSpacing: 10 },
        ],
        1024,
        512,
        '#15265a',
      ),
    [],
  );
  const envelope = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(({ clock }) => {
    // the waiting letter glows softly, inviting a tap
    envelope.current.emissiveIntensity = 0.18 + 0.16 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 2.2));
  });
  useEffect(() => () => {
    enamel.dispose();
    iron.dispose();
    label.dispose();
  }, [enamel, iron, label]);
  return (
    <group
      position={position}
      rotation={[0, -Math.PI / 2, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      {/* cast-iron pedestal */}
      <mesh position={[0, 0.03, 0]} material={iron}>
        <cylinderGeometry args={[0.17, 0.19, 0.06, 24]} />
      </mesh>
      <mesh position={[0, 0.45, 0]} material={iron}>
        <cylinderGeometry args={[0.06, 0.08, 0.8, 16]} />
      </mesh>
      {/* the box, with a rounded top */}
      <mesh position={[0, 1.16, 0]} material={enamel} castShadow>
        <boxGeometry args={[0.5, 0.62, 0.36]} />
      </mesh>
      <mesh position={[0, 1.47, 0]} rotation={[Math.PI / 2, 0, 0]} material={enamel}>
        <cylinderGeometry args={[0.25, 0.25, 0.36, 28, 1, false, Math.PI / 2, Math.PI]} />
      </mesh>
      {/* brass bands, top and bottom, and a finial */}
      {[0.86, 1.47].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={m.brass}>
          <boxGeometry args={[0.53, 0.03, 0.39]} />
        </mesh>
      ))}
      <mesh position={[0, 1.75, 0]} material={m.brass}>
        <sphereGeometry args={[0.035, 14, 10]} />
      </mesh>
      {/* the enamel plate */}
      <mesh position={[0, 1.08, 0.182]}>
        <planeGeometry args={[0.4, 0.2]} />
        <meshStandardMaterial map={label} roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.08, 0.181]} material={m.brass}>
        <planeGeometry args={[0.43, 0.23]} />
      </mesh>
      {/* the slot, its brass lip, and a sealed letter half posted */}
      <mesh position={[0, 1.33, 0.183]} material={m.brass}>
        <boxGeometry args={[0.3, 0.07, 0.01]} />
      </mesh>
      <mesh position={[0, 1.33, 0.189]}>
        <planeGeometry args={[0.24, 0.022]} />
        <meshBasicMaterial color="#05060a" />
      </mesh>
      <group position={[0.02, 1.36, 0.2]} rotation={[-0.25, 0, -0.06]}>
        <mesh>
          <boxGeometry args={[0.2, 0.11, 0.005]} />
          <meshStandardMaterial ref={envelope} color="#f3ebdd" roughness={0.7} emissive="#ffe2a8" emissiveIntensity={0.25} />
        </mesh>
        <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.006, 16]} />
          <meshStandardMaterial color="#7c1a2c" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

/* ───────────── the hall ───────────── */

function KeyLight({ position, target }: { position: [number, number, number]; target: [number, number, number] }) {
  const t = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(...target);
    return o;
  }, [target]);
  return (
    <>
      <primitive object={t} />
      <spotLight
        position={position}
        target={t}
        angle={0.95}
        penumbra={1}
        intensity={30}
        distance={40}
        decay={1.3}
        color="#ffd6a0"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
        shadow-camera-near={1}
        shadow-camera-far={40}
      />
    </>
  );
}


/* ───────────── baked light and shade (what igloo.inc does with lightmaps) ─────────────
 * Real-time lights can't afford corner shadows and bounce light on a phone, so they are
 * painted in: soft occlusion where walls meet floor and ceiling, a darker wall base,
 * and warm pools under the chandelier and on the stairs. A handful of transparent planes. */

const gradTex = (() => {
  const cache = new Map<string, THREE.Texture>();
  // kind: 'edge' fades from full at v=0 to clear at v=1; 'pool' is a soft ellipse
  return (kind: 'edge' | 'pool') => {
    const hit = cache.get(kind);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const x = c.getContext('2d')!;
    if (kind === 'edge') {
      const g = x.createLinearGradient(0, 256, 0, 0);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
    } else {
      c.width = 256;
      const g = x.createRadialGradient(128, 128, 4, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.4)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
    }
    x.fillRect(0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    cache.set(kind, t);
    return t;
  };
})();

/** A shading strip: dark (or warm, additive) at its base edge, fading out across its height. */
function Shade({ position, rotation, size, opacity, color = '#150a12', additive = false, kind = 'edge' }: { position: [number, number, number]; rotation: [number, number, number]; size: [number, number]; opacity: number; color?: string; additive?: boolean; kind?: 'edge' | 'pool' }) {
  return (
    <mesh position={position} rotation={rotation} renderOrder={2} userData={{ noMerge: true }}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        map={gradTex(kind)}
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending}
        toneMapped={!additive}
        fog={false}
      />
    </mesh>
  );
}

function BakedLight() {
  const len = ZF - ZB;
  const zc = (ZF + ZB) / 2;
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* occlusion where the walls meet the floor, on the floor and up the wall */}
          <Shade position={[s * (HW - 0.45), 0.012, (ZF + LANDING) / 2]} rotation={[-Math.PI / 2, 0, (s * Math.PI) / 2]} size={[ZF - LANDING, 0.9]} opacity={0.55} />
          <Shade position={[s * (HW - 0.03), 1.4, zc]} rotation={[0, (-s * Math.PI) / 2, 0]} size={[len, 2.8]} opacity={0.5} />
          {/* the cornice throws the top of the walls into shadow */}
          <Shade position={[s * (HW - 0.03), CEIL - 2.4, zc]} rotation={[0, (-s * Math.PI) / 2, Math.PI]} size={[len, 3.6]} opacity={0.45} />
        </group>
      ))}
      {/* the farewell wall: dark at its foot on the landing and under the cornice */}
      <Shade position={[0, 5.0, ZB + 0.04]} rotation={[0, 0, 0]} size={[HW * 2, 2.0]} opacity={0.35} />
      <Shade position={[0, CEIL - 2.2, ZB + 0.04]} rotation={[0, 0, Math.PI]} size={[HW * 2, 3.0]} opacity={0.4} />
      {/* under the landing's lip, where the stair meets the floor */}
      <Shade position={[0, 0.012, LANDING + 0.9]} rotation={[-Math.PI / 2, 0, Math.PI]} size={[HW * 2, 1.8]} opacity={0.45} />
      {/* warm pools: the chandelier on the floor, the doorway's glow on the landing and stairs */}
      <Shade kind="pool" additive color="#ffd9b0" position={[0, 0.02, -3]} rotation={[-Math.PI / 2, 0, 0]} size={[9, 11]} opacity={0.22} />
      <Shade kind="pool" additive color="#ffc68a" position={[0, 4.03, ZB + 2.2]} rotation={[-Math.PI / 2, 0, 0]} size={[5.5, 5]} opacity={0.22} />
      <Shade kind="pool" additive color="#ffc68a" position={[0, 2.6, -9.2]} rotation={[-Math.PI / 2 + 0.46, 0, 0]} size={[4.5, 7]} opacity={0.12} />
    </group>
  );
}

interface GalleryPhoto {
  url: string;
}

// Frame slots in the order guests see them: landing first, then along the stairs, then near the door.
const SLOTS: { pos: [number, number, number]; side: -1 | 1; maxW: number; maxH: number; art: string; velvet?: boolean }[] = [
  { pos: [-HW + 0.06, 8.7, -16.4], side: -1, maxW: 2.9, maxH: 3.4, art: 'nocturne', velvet: true },
  { pos: [HW - 0.06, 8.7, -16.4], side: 1, maxW: 2.9, maxH: 3.4, art: 'programme', velvet: true },
  { pos: [-HW + 0.06, 6.1, -8.8], side: -1, maxW: 3.4, maxH: 3.0, art: 'bridge' },
  { pos: [HW - 0.06, 6.1, -8.8], side: 1, maxW: 3.4, maxH: 3.0, art: 'rooftops' },
  { pos: [-HW + 0.06, 5.0, 4.15], side: -1, maxW: 2.9, maxH: 3.4, art: 'rosesBurgundy' },
  { pos: [HW - 0.06, 5.0, 4.15], side: 1, maxW: 3.4, maxH: 3.0, art: 'plan' },
  { pos: [-HW + 0.06, 5.1, -0.85], side: -1, maxW: 1.5, maxH: 1.9, art: 'waltzScore' },
  { pos: [-HW + 0.06, 5.1, -3.0], side: -1, maxW: 1.5, maxH: 1.9, art: 'rosesIvory' },
  { pos: [-HW + 0.06, 10.4, -8.8], side: -1, maxW: 2.4, maxH: 1.7, art: 'rooftops' },
  { pos: [HW - 0.06, 10.4, -8.8], side: 1, maxW: 2.4, maxH: 1.7, art: 'bridge' },
  { pos: [-HW + 0.06, 12.7, -16.4], side: -1, maxW: 2.2, maxH: 1.7, art: 'plan' },
  { pos: [HW - 0.06, 12.7, -16.4], side: 1, maxW: 1.4, maxH: 1.8, art: 'rosesBurgundy' },
];

// Paper star strings hanging from the ceiling near the side walls: x, z, top, bottom, turn.
const PAPER_STRINGS: [number, number, number, number, number][] = [-1, 1].flatMap((s) =>
  [
    // four a side: enough to read as garlands without crowding the paintings
    [5.3, 9.6, 6.4],
    [4.6, 6.6, 5.6],
    [5.4, 2.6, 6.3],
    [4.7, 0.2, 5.6],
  ].map(([x, z, bottom], i) => [s * x, z + (s > 0 ? 0.5 : 0), CEIL - 0.4, bottom + (s > 0 ? (i % 2 ? -0.3 : 0.3) : 0), i * 0.7] as [number, number, number, number, number]),
);

// Bays between pilasters on each side wall (z from → to, floor height).
const BAYS: { z0: number; z1: number; floor: number }[] = [
  { z0: 13, z1: 7.5, floor: 0 },
  { z0: 7.5, z1: 0.8, floor: 0 },
  { z0: 0.8, z1: -4.6, floor: 0 },
  { z0: -4.6, z1: LANDING, floor: 0 },
  { z0: LANDING, z1: ZB, floor: 4 },
];

export default function GrandEntrance() {
  const high = useStore((s) => s.quality) === 'high';
  // web fonts only style a few canvas textures; never hold the room back for them
  const fontsLoaded = useFontsReady();
  const [fontWait, setFontWait] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setFontWait(false), 900);
    return () => clearTimeout(t);
  }, []);
  const fontsReady = fontsLoaded || !fontWait;
  const [boardNotes, setBoardNotes] = useState<BoardNote[] | null>(null);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const go = navRef.go;
  useWarmEnvironment();
  // back in the hall: the doors settle to ajar again
  useEffect(() => {
    store.set({ doorsOpen: false });
  }, []);

  useEffect(() => {
    let alive = true;
    // the newest approved whispers, pinned to the board as they were written
    api
      .whispers(null, 12, 0)
      .then((list) => alive && setBoardNotes(list.map((w) => ({ id: w.id, body: w.body, to_name: w.to_name, category: w.category }))))
      .catch(() => alive && setBoardNotes([]));
    // real batch photographs for the frames: featured first, then the newest
    api
      .photos()
      .then((list) => {
        if (!alive) return;
        const sorted = [...list].sort((a, b) => Number(b.featured) - Number(a.featured) || b.created_at.localeCompare(a.created_at));
        // the full image on every device: a 420 px thumbnail stretched over a 3 m frame looked blurred
        setPhotos(sorted.slice(0, SLOTS.length).map((p) => ({ url: p.url ?? p.thumb })));
      })
      .catch(() => alive && setPhotos([]));
    return () => {
      alive = false;
    };
  }, [high]);

  // painted once and kept, so the background build (see Prewarm) and later visits reuse them
  const floor = useMemo(() => (hallTex.floor ??= vestibuleFloor()), []);
  const stone = useMemo(() => (hallTex.stone ??= salonWall()), []);
  const ceiling = useMemo(() => (hallTex.ceiling ??= coffers([(HW * 2) / 4, (ZF - ZB) / 4])), []);
  const wallMats = useMemo(() => {
    const side = stone.clone();
    side.wrapS = side.wrapT = THREE.RepeatWrapping;
    side.repeat.set((ZF - ZB) / 3.2, CEIL / 3.2);
    side.needsUpdate = true;
    const end = stone.clone();
    end.wrapS = end.wrapT = THREE.RepeatWrapping;
    end.repeat.set((HW * 2) / 3.2, CEIL / 3.2);
    end.needsUpdate = true;
    const holed = stone.clone();
    holed.wrapS = holed.wrapT = THREE.RepeatWrapping;
    holed.repeat.set(1 / 3.2, 1 / 3.2); // ShapeGeometry UVs are in metres
    holed.needsUpdate = true;
    return {
      endHoled: new THREE.MeshStandardMaterial({ map: holed, roughness: 0.82 }),
      side: new THREE.MeshStandardMaterial({ map: side, roughness: 0.82 }),
      end: new THREE.MeshStandardMaterial({ map: end, roughness: 0.82 }),
    };
  }, [stone]);
  const endWallGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-HW, 0);
    s.lineTo(HW, 0);
    s.lineTo(HW, CEIL);
    s.lineTo(-HW, CEIL);
    s.closePath();
    const r = DOORWAY.OPEN_W / 2 + 0.06;
    const hole = new THREE.Path();
    hole.moveTo(-r, 4);
    hole.lineTo(-r, 4 + DOORWAY.LEAF_H);
    hole.absarc(0, 4 + DOORWAY.LEAF_H, r, Math.PI, 0, true);
    hole.lineTo(r, 4);
    hole.closePath();
    s.holes.push(hole);
    return new THREE.ShapeGeometry(s, 32);
  }, []);
  const skirting = useMemo(() => new THREE.MeshStandardMaterial({ map: marble('rosso'), roughness: 0.3 }), []);
  const m = mats();

  const frameContent = (i: number): FrameContent => (photos[i] ? { kind: 'photo', url: photos[i].url } : { kind: 'art', name: SLOTS[i].art });

  return (
    <>
      <color attach="background" args={['#140c12']} />
      <fog attach="fog" args={['#1d1118', 26, 120]} />
      {/* evening, like the street outside: a low warm fill from the lamps above and a dusky
          plum from below, so the chandelier, sconces and gilt carry the room */}
      <hemisphereLight args={['#ffe1bd', '#3a2433', 0.62]} />
      <directionalLight position={[-5, 16, 7]} intensity={0.42} color="#ffd9ae" />
      <ambientLight intensity={0.03} />
      <BakedLight />

      {/* ── floor ── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (ZF + LANDING) / 2]} receiveShadow>
        <planeGeometry args={[HW * 2, ZF - LANDING]} />
        {high ? (
          <MeshReflectorMaterial map={floor} blur={[150, 50]} resolution={256} mixBlur={1} mixStrength={1.4} roughness={0.42} metalness={0.1} mirror={0.45} color="#ffffff" depthScale={0.15} />
        ) : (
          <meshStandardMaterial map={floor} roughness={0.22} metalness={0.05} />
        )}
      </mesh>

      {/* ── static architecture, pre-built into a compressed 3D file ── */}
      <Baked name="vestibule">
      <MergeStatic>
        {/* walls */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * HW, CEIL / 2, (ZF + ZB) / 2]} rotation={[0, -s * (Math.PI / 2), 0]} material={wallMats.side} receiveShadow>
            <planeGeometry args={[ZF - ZB, CEIL]} />
          </mesh>
        ))}
        {/* the farewell wall, with the arched opening to the ballroom cut through it */}
        <mesh position={[0, 0, ZB]} material={wallMats.endHoled} geometry={endWallGeo} />
        <mesh position={[0, CEIL / 2, ZF]} rotation={[0, Math.PI, 0]} material={wallMats.end}>
          <planeGeometry args={[HW * 2, CEIL]} />
        </mesh>
        {/* ceiling */}
        <mesh position={[0, CEIL, (ZF + ZB) / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[HW * 2, ZF - ZB]} />
          <meshStandardMaterial map={ceiling} roughness={0.85} />
        </mesh>
        {/* skirting and chair rail along both side walls, and on the landing */}
        {[-1, 1].map((s) => (
          <group key={`sk${s}`}>
            <mesh position={[s * (HW - 0.04), 0.16, (ZF + LANDING) / 2]} material={skirting}>
              <boxGeometry args={[0.08, 0.32, ZF - LANDING]} />
            </mesh>
            <mesh position={[s * (HW - 0.04), 4.16, (LANDING + ZB) / 2]} material={skirting}>
              <boxGeometry args={[0.08, 0.32, LANDING - ZB]} />
            </mesh>
            <mesh position={[s * (HW - 0.04), 1.05, (ZF + LANDING) / 2]} material={m.paint}>
              <boxGeometry args={[0.08, 0.08, ZF - LANDING]} />
            </mesh>
          </group>
        ))}
        {/* cornice: three projecting courses and a gilt bead, all the way round */}
        {[-1, 1].map((s) => (
          <group key={`co${s}`}>
            <mesh position={[s * (HW - 0.12), CEIL - 0.85, (ZF + ZB) / 2]} material={m.paint}>
              <boxGeometry args={[0.24, 0.3, ZF - ZB]} />
            </mesh>
            <mesh position={[s * (HW - 0.12), CEIL - 0.68, (ZF + ZB) / 2]} material={m.gilt}>
              <boxGeometry args={[0.28, 0.05, ZF - ZB]} />
            </mesh>
            <mesh position={[s * (HW - 0.25), CEIL - 0.32, (ZF + ZB) / 2]} material={m.paint}>
              <boxGeometry args={[0.5, 0.64, ZF - ZB]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, CEIL - 0.85, ZB + 0.12]} material={m.paint}>
          <boxGeometry args={[HW * 2, 0.3, 0.24]} />
        </mesh>
        <mesh position={[0, CEIL - 0.68, ZB + 0.14]} material={m.gilt}>
          <boxGeometry args={[HW * 2, 0.05, 0.28]} />
        </mesh>
        <mesh position={[0, CEIL - 0.32, ZB + 0.25]} material={m.paint}>
          <boxGeometry args={[HW * 2, 0.64, 0.5]} />
        </mesh>
        {/* ceiling beams over the coffers */}
        {[-2.3, 2.3].map((x) => (
          <mesh key={`bx${x}`} position={[x, CEIL - 0.2, (ZF + ZB) / 2]} material={m.paint}>
            <boxGeometry args={[0.36, 0.4, ZF - ZB]} />
          </mesh>
        ))}
        {[13, 9, 5, 1, -7, -11, -15].map((z) => (
          <mesh key={`bz${z}`} position={[0, CEIL - 0.2, z]} material={m.paint}>
            <boxGeometry args={[HW * 2, 0.4, 0.36]} />
          </mesh>
        ))}
        {/* pilasters dividing the gallery bays */}
        {[-1, 1].flatMap((s) =>
          [13, 7.5, 0.8, -4.6, LANDING].map((z) => <Pilaster key={`p${s}${z}`} position={[s * (HW - 0.01), 0, z]} rotationY={-s * (Math.PI / 2)} height={CEIL - 0.95} />),
        )}
        {/* moulded panels in every bay */}
        {[-1, 1].flatMap((s) =>
          BAYS.map((b, i) => {
            const len = Math.abs(b.z0 - b.z1) - 1.3;
            const zc = (b.z0 + b.z1) / 2;
            const lowerH = b.floor ? 8.6 : 7.4;
            return (
              <group key={`bay${s}${i}`}>
                <PanelMoulding position={[s * (HW - 0.02), b.floor + 1.5 + lowerH / 2, zc]} rotationY={-s * (Math.PI / 2)} width={len} height={lowerH} />
                {!b.floor && <PanelMoulding position={[s * (HW - 0.02), (9.5 + CEIL - 1.4) / 2, zc]} rotationY={-s * (Math.PI / 2)} width={len} height={CEIL - 1.4 - 9.5} />}
              </group>
            );
          }),
        )}
        {/* the farewell wall: door surround with pilasters and an entablature */}
        {[-1, 1].map((s) => (
          <Pilaster key={`dp${s}`} position={[s * 3.3, 4, ZB + 0.01]} rotationY={0} height={6.4} width={0.6} />
        ))}
        {/* a moulded panel on the landing's face left of the stairs (the Whisper Wall hangs on the right) */}
        <PanelMoulding position={[-(3.1 + (HW - 3.1) / 2), 2.0, LANDING + 0.01]} rotationY={0} width={HW - 3.1 - 0.6} height={2.9} />
      </MergeStatic>

      <MergeStatic>
        <Staircase high={high} />
      </MergeStatic>
      <LandingBalustrade />
      </Baked>
      {[-1, 1].map((sd) => (
        <NewelLamp key={sd} position={[sd * 3.35, 1.46, -4.5]} />
      ))}

      {/* ── the farewell wall ── */}
      <BallroomDoorway position={[0, 4, ZB]} onSelect={() => go('ballroom')} />
      <Curtain position={[-4.0, 7.25, ZB + 0.35]} width={1.2} height={6.5} gather={1} />
      <Curtain position={[4.0, 7.25, ZB + 0.35]} width={1.2} height={6.5} gather={1} />
      {<FarewellLettering position={[0, 0, ZB]} top={CEIL - 1.14} />}
      <pointLight position={[0, CEIL - 3.4, ZB + 3.2]} intensity={14} distance={9} color="#ffeeda" />
      {/* niches with roses either side of the doors (the doors stay the one focal point) */}
      {[-1, 1].map((s) => (
        <group key={`ni${s}`}>
          <Mirror position={[s * 5.55, 5.0, ZB + 0.06]} width={1.5} height={4.2} niche />
          <mesh position={[s * 5.55, 6.3, ZB + 0.22]} material={m.gilt}>
            <boxGeometry args={[1.2, 0.06, 0.34]} />
          </mesh>
          <RoseArrangement position={[s * 5.55, 6.33, ZB + 0.25]} base="urn" radius={0.36} count={24} ivory={s < 0 ? 0.3 : 0.5} cascade={-s} seed={11 + s} />
        </group>
      ))}
      {[-1, 1].map((s) => (
        <Sconce key={`ms${s}`} position={[s * 5.55, 10.4, ZB + 0.06]} light={high} delay={0.5} />
      ))}

      {/* ── the gallery walls ── */}
      {SLOTS.map((slot, i) => (
          <Frame
            key={i}
            position={slot.pos}
            rotationY={-slot.side * (Math.PI / 2)}
            maxW={slot.maxW}
            maxH={slot.maxH}
            content={frameContent(i)}
            delay={0.7 + i * 0.25}
            velvetBack={slot.velvet}
          />
        ))}
      <MergeStatic>
      {/* sconces on the pilasters; only a few carry real light */}
      {[-1, 1].flatMap((s) =>
        [0.8, -4.6, LANDING].map((z, i) => <Sconce key={`sc${s}${z}`} position={[s * (HW - 0.32), z === LANDING ? 10.6 : 5.6, z]} rotationY={-s * (Math.PI / 2)} light={high && i === 2} delay={0.3 + i * 0.3} />),
      )}
      {/* sconces climbing with the staircase, either side of the stair paintings */}
      {high && [-1, 1].flatMap((s) =>
        [
          [-6.3, 4.9],
          [-11.3, 6.2],
        ].map(([z, y], i) => <Sconce key={`ss${s}${z}`} position={[s * (HW - 0.06), y, z]} rotationY={-s * (Math.PI / 2)} light={high && i === 0} delay={0.6 + i * 0.3} />),
      )}
      </MergeStatic>
      {/* the right wall's console and mirror, opposite the two small paintings */}
      <Console position={[HW - 0.3, 0, -1.9]} />
      <Mirror position={[HW - 0.05, 1.3, -1.9]} rotationY={-Math.PI / 2} width={1.4} height={3.2} />
      <RoseArrangement position={[HW - 0.35, 0.95, -1.4]} base="bowl" radius={0.32} count={20} ivory={0.5} cascade={-1} seed={7} />
      <CandleCluster position={[HW - 0.32, 0.95, -2.55]} light={high} />
      {/* on the landing beside the Prom Night doors: the post box for the Time Capsule */}
      <group position={[4.75, 4, -14.1]} scale={1.3}>
        <PostBox key={fontsReady ? 'fonts' : 'plain'} position={[0, 0, 0]} onTap={() => navRef.open('/time-capsule')} />
      </group>
      <Plaque position={[4.75, 7.75, -14.1]} fr="La Poste" en={AFTERGLOW ? 'Time Capsule · sealed till 2027' : 'Time Capsule · write to future you'} onSelect={() => navRef.open('/time-capsule')} distanceFactor={13} />

      {/* the red carpet, carried in from the street to the stairs */}
      <HallRunner />

      {/* engraved inscriptions */}
      {fontsReady && (
        <>
          <Inscription position={[HW - 0.05, 12.9, -1.9]} rotationY={-Math.PI / 2} width={4.0} height={1.3} lines={['A thousand memories.', 'One last dance.']} />
          <Inscription position={[-HW + 0.05, 12.9, -8.8]} rotationY={Math.PI / 2} width={6.4} height={0.9} lines={['Some chapters never really end.']} />
          <Inscription position={[HW - 0.05, 12.9, -8.8]} rotationY={-Math.PI / 2} width={6.4} height={0.9} lines={['Tonight, we meet for one last time.']} />
        </>
      )}

      {/* ── flowers: one grand arrangement at the foot of the stairs, a pair by the doors ── */}
      <RoseArrangement position={[-4.5, 0, -3.4]} base="tall" radius={0.62} count={46} ivory={0.3} blush={0.3} cascade={1} seed={3} />
      <RoseArrangement position={[4.5, 0, -3.4]} base="tall" radius={0.62} count={46} ivory={0.34} blush={0.3} cascade={-1} seed={5} />
      {[-1, 1].map((s) => (
        <RoseArrangement key={`up${s}`} position={[s * 3.1, 5.0, LANDING - 0.2]} base="urn" radius={0.4} count={30} ivory={0.32} blush={0.34} cascade={-s} seed={21 + s} />
      ))}

      {/* ── THE WHISPER WALL: mounted on the landing wall right of the stairs, at eye height ── */}
      {/* ── THE YEARBOOK: facing the Whisper Wall across the stairs ── */}
      {fontsReady && <YearbookBoard position={[-(3.1 + (HW - 3.1) / 2), 1.85, LANDING + 0.02]} onOpen={() => void openYearbook()} />}
      {fontsReady && <WhisperBoard position={[3.1 + (HW - 3.1) / 2, 1.85, LANDING + 0.02]} notes={boardNotes} onOpen={() => go('whispers')} />}

      {/* guestbook lectern */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          go('guestlist');
        }}
        onPointerOver={() => (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <GuestLectern />
      </group>
      {/* after the night the guestbook lectern opens the yearbook: there is nothing left to sign */}
      {AFTERGLOW ? (
        <Plaque position={[-4.6, 2.35, 1.6]} fr="Yearbook" en="The Last Rewind" onSelect={() => void openYearbook()} distanceFactor={7} />
      ) : (
        <Plaque position={[-4.6, 2.35, 1.6]} fr="Register" en="Get your invitation pass" onSelect={() => go('guestlist')} distanceFactor={7} />
      )}
      {/* its twin on the right: the games to play before the night */}
      <GamesTable onTap={() => window.dispatchEvent(new Event(GAMES_TOGGLE))} />
      <GamesPlaque position={[4.6, 2.35, 1.6]} onOpen={(path) => navRef.open(path)} distanceFactor={7} />

      {/* one extraordinary chandelier, hung from a ceiling rose */}
      <mesh position={[0, CEIL - 0.05, -7]} material={m.paint}>
        <cylinderGeometry args={[0.9, 1.1, 0.1, 40]} />
      </mesh>
      <CrystalChandelier position={[0, 0, -7]} ceiling={CEIL - 0.1} drop={1.1} scale={1.35} lightIntensity={30} />
      {/* a little secret: tap the chandelier */}
      <ChandelierEgg position={[0, 13.6, -7]} />
      {/* the chandelier's light as a soft key: stairs, newels, roses and the lectern cast shadows */}
      {high && <KeyLight position={[0, CEIL - 1.5, 3]} target={[0, 0, -7]} />}
      <Petals count={10} area={[8, 5, 8]} center={[0, 0.5, 2]} color="#7f1526" />

      {/* ── the moodboard: book-page paper stars hanging either side, red and black ribbon swags with silver stars ── */}
      <PaperStarStrings strings={PAPER_STRINGS} />
      {[-1, 1].map((s) => (
        <RibbonSwags key={`sw${s}`} x={s * (HW - 0.16)} zs={[13, 7.5, 0.8, -4.6]} y={9.25} drop={0.85} inward={-s * 0.22} />
      ))}
    </>
  );
}
