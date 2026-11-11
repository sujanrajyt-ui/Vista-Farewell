// The ballroom doorway at the top of the vestibule stairs: an arched stone surround with a
// gilt bead and keystone, carved walnut leaves on brass hinges left a little ajar, a brass
// plaque in the tympanum, and a glimpse of the lit ballroom beyond. The leaves swing wide
// when a guest goes through (store.doorsOpen).
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { walnut, velvet, glow } from '../textures';
import { mats } from './Gallery';
import { useStore } from '../../lib/store';
import { Bulbs } from './Starlight';

function arch(w: number, h: number) {
  const s = new THREE.Shape();
  const r = w / 2;
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, h);
  s.absarc(0, h, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

/** Raised, bevelled panel with a gilt bead: carved joinery for the door leaves. */
function panelGeo(w: number, h: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.06, bevelSegments: 2 });
}
function beadGeo(w: number, h: number, t = 0.022) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - t, -h / 2 - t);
  s.lineTo(w / 2 + t, -h / 2 - t);
  s.lineTo(w / 2 + t, h / 2 + t);
  s.lineTo(-w / 2 - t, h / 2 + t);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2);
  hole.lineTo(-w / 2, h / 2);
  hole.lineTo(w / 2, h / 2);
  hole.lineTo(w / 2, -h / 2);
  hole.closePath();
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 });
}

/** The moodboard's entrance: a dark marquee board, PROM NIGHT glowing in cream, 2026 in gold. */
function marqueeTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 368;
  const x = c.getContext('2d')!;
  const draw = () => {
    const g = x.createLinearGradient(0, 0, 0, 368);
    g.addColorStop(0, '#2b1b12');
    g.addColorStop(1, '#160c08');
    x.fillStyle = g;
    x.fillRect(0, 0, 1024, 368);
    x.strokeStyle = '#d9b46a';
    x.lineWidth = 8;
    x.strokeRect(22, 22, 980, 324);
    x.lineWidth = 2;
    x.strokeRect(40, 40, 944, 288);
    x.textAlign = 'center';
    (x as any).letterSpacing = '10px';
    x.font = '800 138px "Playfair Display", Georgia, serif';
    const tg = x.createLinearGradient(0, 70, 0, 190);
    tg.addColorStop(0, '#fff6e2');
    tg.addColorStop(1, '#f1cf8f');
    x.shadowColor = 'rgba(255,198,118,.9)';
    x.shadowBlur = 28;
    x.fillStyle = tg;
    x.fillText('PROM NIGHT', 517, 178);
    x.shadowBlur = 0;
    x.strokeStyle = 'rgba(120,70,20,.55)';
    x.lineWidth = 2;
    x.strokeText('PROM NIGHT', 517, 178);
    // 2026 large enough to read from the foot of the stairs
    (x as any).letterSpacing = '26px';
    x.font = '800 112px "Playfair Display", Georgia, serif';
    x.shadowColor = 'rgba(255,190,100,.7)';
    x.shadowBlur = 16;
    x.fillStyle = '#ecc46c';
    x.fillText('2026', 525, 306);
    x.shadowBlur = 0;
    x.fillStyle = '#d9b46a';
    x.fillRect(150, 262, 200, 4);
    x.fillRect(674, 262, 200, 4);
    (x as any).letterSpacing = '0px';
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  // redraw once the display font has loaded, so the sign never keeps the fallback face
  document.fonts
    ?.load('800 146px "Playfair Display"')
    .then(() => {
      draw();
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}

const SIGN_W = 3.9;
const SIGN_H = 1.4;

/** Bulbs round the marquee board, in order, so the chase runs round the frame. */
function marqueeBulbs() {
  const pts: number[] = [];
  const w = SIGN_W / 2 + 0.06;
  const h = SIGN_H / 2 + 0.06;
  const corners: [number, number][] = [[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i];
    const [bx, by] = corners[i + 1];
    const n = Math.round(Math.hypot(bx - ax, by - ay) / 0.17);
    for (let k = 0; k < n; k++) pts.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 0);
  }
  return pts;
}

/** Herringbone parquet for the glimpse of the ballroom floor. */
function parquet() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#4a2a18';
  x.fillRect(0, 0, 256, 256);
  for (let i = -8; i < 16; i++)
    for (let j = 0; j < 16; j++) {
      x.save();
      x.translate(i * 32 + (j % 2) * 16, j * 16);
      x.rotate(j % 2 ? -Math.PI / 4 : Math.PI / 4);
      const l = 30 + ((i * 7 + j * 13) % 5) * 6;
      x.fillStyle = `rgb(${90 + l}, ${52 + l * 0.5}, ${28 + l * 0.2})`;
      x.fillRect(0, 0, 44, 10);
      x.restore();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 4);
  return t;
}

const OPEN_W = 4.6; // clear opening
const LEAF_H = 4.5; // height to the springing of the arch
const AJAR = 0.16; // radians: slightly open, a promise of what's inside

export function BallroomDoorway({ position, onSelect }: { position: [number, number, number]; onSelect: () => void }) {
  const m = mats();
  const open = useStore((s) => s.doorsOpen);
  const high = useStore((s) => s.quality) === 'high';
  const left = useRef<THREE.Group>(null!);
  const right = useRef<THREE.Group>(null!);
  const spill = useRef<THREE.PointLight>(null!);
  const hover = useRef(false);
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ map: walnut(), color: '#b06e40', roughness: 0.4 }), []);
  const woodDeep = useMemo(() => new THREE.MeshStandardMaterial({ map: walnut(), color: '#8a5230', roughness: 0.45 }), []);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e3d7c0', roughness: 0.7 }), []);
  const marquee = useMemo(() => marqueeTexture(), []);
  const marqueeLights = useMemo(() => marqueeBulbs(), []);
  const floor = useMemo(() => parquet(), []);
  const geo = useMemo(() => {
    const r = OPEN_W / 2;
    // stone archivolt: a band round the opening, and a gilt bead inside it
    const ring = (inner: number, width: number) => {
      const o = arch((inner + width) * 2, LEAF_H);
      o.holes.push(new THREE.Path(arch(inner * 2, LEAF_H).getPoints(32)));
      return new THREE.ExtrudeGeometry(o, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 32 });
    };
    const tympanum = new THREE.ShapeGeometry(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(-r, LEAF_H);
        s.lineTo(r, LEAF_H);
        s.absarc(0, LEAF_H, r, 0, Math.PI, false);
        return s;
      })(),
      32,
    );
    return {
      archivolt: ring(r + 0.05, 0.42),
      bead: ring(r, 0.07),
      tympanum,
      panelTall: panelGeo(1.6, 2.0),
      panelLow: panelGeo(1.6, 1.0),
      beadTall: beadGeo(1.6, 2.0),
      beadLow: beadGeo(1.6, 1.0),
      // a second, finer carved line inside each panel
      innerTall: beadGeo(1.2, 1.6, 0.012),
      innerLow: beadGeo(1.2, 0.62, 0.012),
      lightArc: new THREE.TorusGeometry(r + 0.21, 0.035, 8, 64, Math.PI),
    };
  }, []);

  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.12, dt); // slow, weighty swing
    const target = open ? 1.25 : hover.current ? AJAR + 0.1 : AJAR;
    left.current.rotation.y += (target - left.current.rotation.y) * k;
    right.current.rotation.y += (-target - right.current.rotation.y) * k;
    const lt = open ? 22 : 5;
    spill.current.intensity += (lt - spill.current.intensity) * k;
  });

  const leaf = (side: 1 | -1) => {
    const lw = OPEN_W / 2 - 0.01;
    const cx = (side * -lw) / 2; // leaf hangs from its hinge toward the centre
    return (
      <group>
        <mesh position={[cx, LEAF_H / 2, 0]} material={wood} castShadow>
          <boxGeometry args={[lw, LEAF_H, 0.12]} />
        </mesh>
        {[
          [LEAF_H * 0.66, geo.panelTall, geo.beadTall, geo.innerTall],
          [LEAF_H * 0.2, geo.panelLow, geo.beadLow, geo.innerLow],
        ].map(([y, p, b, inner], i) => (
          <group key={i} position={[cx, y as number, 0.06]}>
            <mesh geometry={p as THREE.BufferGeometry} material={woodDeep} />
            <mesh geometry={b as THREE.BufferGeometry} material={m.gilt} position={[0, 0, 0.01]} />
            <mesh geometry={inner as THREE.BufferGeometry} material={m.gilt} position={[0, 0, 0.055]} />
            {/* carved medallion */}
            <mesh position={[0, 0, 0.07]} material={m.gilt} scale={[1, 1, 0.4]}>
              <sphereGeometry args={[0.07, 14, 10]} />
            </mesh>
            <mesh position={[0, 0, 0.06]} material={m.gilt}>
              <torusGeometry args={[0.15, 0.012, 6, 28]} />
            </mesh>
          </group>
        ))}
        {/* brass hinges on the hinge edge */}
        {[0.5, 2.25, 4.0].map((y) => (
          <mesh key={y} position={[side * -0.02, y, 0.07]} material={m.brass}>
            <cylinderGeometry args={[0.035, 0.035, 0.26, 12]} />
          </mesh>
        ))}
        {/* tall brass pull with an escutcheon on the meeting edge */}
        <mesh position={[cx * 2 + side * 0.14, 2.2, 0.1]} material={m.giltDark}>
          <boxGeometry args={[0.1, 0.5, 0.02]} />
        </mesh>
        <mesh position={[cx * 2 + side * 0.14, 2.2, 0.17]} material={m.brass}>
          <cylinderGeometry args={[0.022, 0.022, 0.62, 12]} />
        </mesh>
        {[-1, 1].map((e) => (
          <mesh key={e} position={[cx * 2 + side * 0.14, 2.2 + e * 0.3, 0.13]} rotation={[Math.PI / 2, 0, 0]} material={m.brass}>
            <cylinderGeometry args={[0.016, 0.016, 0.08, 8]} />
          </mesh>
        ))}
      </group>
    );
  };

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        document.body.style.cursor = '';
        onSelect();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        hover.current = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        hover.current = false;
        document.body.style.cursor = '';
      }}
    >
      {/* surround */}
      <mesh geometry={geo.archivolt} material={stone} position={[0, 0, 0.02]} />
      <mesh geometry={geo.bead} material={m.gilt} position={[0, 0, 0.06]} />
      <mesh position={[0, LEAF_H + OPEN_W / 2 + 0.28, 0.2]} material={m.gilt}>
        <boxGeometry args={[0.42, 0.62, 0.22]} />
      </mesh>
      {/* the illuminated arch: a line of warm light set into the stone */}
      <mesh geometry={geo.lightArc} position={[0, LEAF_H, 0.16]}>
        <meshBasicMaterial color="#ffe6b8" toneMapped={false} />
      </mesh>
      {/* tympanum: dark walnut, with the PROM NIGHT 2026 marquee mounted in front of it */}
      <mesh geometry={geo.tympanum} material={woodDeep} position={[0, 0, -0.02]} />
      <group position={[0, LEAF_H + 0.98, 0.3]}>
        <mesh position={[0, 0, -0.05]} material={m.gilt}>
          <boxGeometry args={[SIGN_W + 0.32, SIGN_H + 0.32, 0.08]} />
        </mesh>
        <mesh>
          <planeGeometry args={[SIGN_W, SIGN_H]} />
          {/* lit from within: unshaded so it reads at any distance, like the real sign */}
          <meshBasicMaterial map={marquee} toneMapped={false} />
        </mesh>
        <group position={[0, 0, 0.03]}>
          <Bulbs points={marqueeLights} color="255,226,170" size={0.28} chase />
        </group>
      </group>
      <mesh position={[0, LEAF_H + 0.06, 0.02]} material={m.gilt}>
        <boxGeometry args={[OPEN_W, 0.12, 0.14]} />
      </mesh>
      {/* the leaves on their hinges */}
      <group ref={left} position={[-OPEN_W / 2, 0, 0]} rotation={[0, AJAR, 0]}>
        {leaf(-1)}
      </group>
      <group ref={right} position={[OPEN_W / 2, 0, 0]} rotation={[0, -AJAR, 0]}>
        {leaf(1)}
      </group>

      {/* ── the glimpse beyond: parquet, velvet, chandelier light ── */}
      <group position={[0, 0, -0.3]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -4]}>
          <planeGeometry args={[8, 8]} />
          <meshStandardMaterial map={floor} roughness={0.35} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 4, 3.5, -4]} rotation={[0, -s * (Math.PI / 2), 0]}>
            <planeGeometry args={[8, 7]} />
            <meshStandardMaterial color="#e6d6b8" roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, 3.5, -8]}>
          <planeGeometry args={[8, 7]} />
          <meshStandardMaterial map={velvet('#6d1724')} color="#a33a48" roughness={0.9} />
        </mesh>
        <mesh position={[0, 7, -4]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[8, 8]} />
          <meshStandardMaterial color="#d8c6a4" roughness={0.9} />
        </mesh>
        {/* far chandelier: a glow and a ring of candle lights */}
        <sprite position={[0, 5.4, -5]} scale={3.2}>
          <spriteMaterial map={glow('255,205,140')} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
        {Array.from({ length: 10 }, (_, i) => {
          const a = (i / 10) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * 0.9, 5.2, -5 + Math.sin(a) * 0.9]}>
              <sphereGeometry args={[0.04, 8, 6]} />
              <meshBasicMaterial color="#ffe2b0" toneMapped={false} />
            </mesh>
          );
        })}
        {high && <pointLight position={[0, 5, -4.5]} intensity={18} distance={10} decay={1.6} color="#ffc887" />}
      </group>
      {/* light spilling through the gap onto the landing and stairs */}
      <pointLight ref={spill} position={[0, 2.2, 1.0]} intensity={5} distance={10} decay={1.8} color="#ffbf7a" />
    </group>
  );
}

export const DOORWAY = { OPEN_W, LEAF_H, top: LEAF_H + OPEN_W / 2 + 0.6 };
