import { MeshReflectorMaterial } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { Candle, Column, Halo, Petals } from '../parts/Atmosphere';
import { ContactShadow, Frame, Mirror, PanelMoulding, RoseArrangement, Sconce, getFonts, letterLine, mats } from '../parts/Gallery';
import { MergeStatic } from '../parts/MergeStatic';
import { Baked } from '../parts/Baked';
import { coffers, rng, salonWall, tex, useWarmEnvironment } from '../hall';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CrystalChandelier } from '../parts/CrystalChandelier';
import { Curtain } from '../parts/Furnishings';
import { CeilingDrapes, CrescentMoon, FairyCurtain, HangingStars, LightTower } from '../parts/Starlight';
import { Photobooth } from '../parts/Moodboard';
import { useFontsReady } from '../parts/Invitation3D';
import { glow, marble, walnut } from '../textures';
import { useStore } from '../../lib/store';
import { useAwards } from '../../lib/awards';
import type { Nominee } from '../../lib/api';
import { chime } from '../../lib/audio';

const STAGE_Z = -16;
const STAGE_H = 1.2;
// gold stars on threads over the stage: x, y, z, size (kept clear of THE LAST WALTZ sign)
const STAGE_STARS: [number, number, number, number][] = [
  // a few stars at each side, over the red curtains: the middle belongs to the name and the tower
  [-6.9, STAGE_H + 5.6, STAGE_Z - 2.8, 0.42],
  [-5.6, STAGE_H + 3.9, STAGE_Z - 2.9, 0.3],
  [6.6, STAGE_H + 8.2, STAGE_Z - 3.0, 0.55],
  [6.2, STAGE_H + 5.5, STAGE_Z - 2.7, 0.42],
  [5.4, STAGE_H + 3.7, STAGE_Z - 2.9, 0.3],
];

/** A gilt-framed portrait on an easel. Shows the nominee photo when available, otherwise an engraved monogram. */
function Portrait({ n, position, highlight, winner }: { n: Nominee; position: [number, number, number]; highlight: boolean; winner: boolean }) {
  const fonts = useFontsReady();
  const frame = useRef<THREE.Group>(null!);
  const tex = useMemo(() => {
    if (!fonts) return null;
    const c = document.createElement('canvas');
    c.width = 384;
    c.height = 512;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#5e1420');
    g.addColorStop(1, '#2a0a10');
    x.fillStyle = g;
    x.fillRect(0, 0, 384, 512);
    const initials = n.name
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
    x.fillStyle = 'rgba(201,166,107,0.9)';
    x.font = 'italic 600 150px "Playfair Display"';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(initials, 192, 220);
    x.font = '500 30px "Cormorant Garamond"';
    x.fillStyle = '#f3ebdd';
    x.fillText(n.name.length > 20 ? n.name.slice(0, 19) + '…' : n.name, 192, 410);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (n.photo_url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const s = Math.max(384 / img.width, 400 / img.height);
        x.drawImage(img, 192 - (img.width * s) / 2, 0, img.width * s, img.height * s);
        x.fillStyle = 'rgba(20,6,10,0.75)';
        x.fillRect(0, 380, 384, 132);
        x.fillStyle = '#f3ebdd';
        x.fillText(n.name.length > 20 ? n.name.slice(0, 19) + '…' : n.name, 192, 440);
        t.needsUpdate = true;
      };
      img.src = n.photo_url;
    }
    return t;
  }, [fonts, n.name, n.photo_url]);
  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.003, dt);
    const s = highlight || winner ? 1.08 : 1;
    frame.current.scale.lerp(new THREE.Vector3(s, s, s), k);
  });
  return (
    <group position={position} scale={1.45}>
      {/* easel */}
      {[-0.35, 0.35].map((x) => (
        <mesh key={x} position={[x, 0.9, -0.15]} rotation={[0.12, 0, x > 0 ? -0.08 : 0.08]}>
          <boxGeometry args={[0.05, 1.9, 0.05]} />
          <meshStandardMaterial map={walnut()} color="#5a3220" />
        </mesh>
      ))}
      <group ref={frame} position={[0, 1.85, 0]} rotation={[-0.08, 0, 0]}>
        <mesh>
          <boxGeometry args={[1.18, 1.52, 0.08]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.28} emissive="#5a3a10" emissiveIntensity={winner ? 0.9 : highlight ? 0.5 : 0.15} />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[0.96, 1.28]} />
          {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshStandardMaterial color="#3a0e15" />}
        </mesh>
      </group>
    </group>
  );
}

/** Golden trophy on the award pedestal. */
function Trophy() {
  const cup = useMemo(() => {
    const pts = [
      [0.0, 0],
      [0.32, 0],
      [0.32, 0.06],
      [0.1, 0.12],
      [0.06, 0.4],
      [0.08, 0.5],
      [0.28, 0.62],
      [0.36, 0.9],
      [0.34, 1.1],
      [0.32, 1.12],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, 48);
  }, []);
  const ref = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => (ref.current.rotation.y = clock.elapsedTime * 0.25));
  return (
    <group ref={ref}>
      <mesh geometry={cup} castShadow>
        <meshStandardMaterial color="#d9b66e" metalness={1} roughness={0.15} side={THREE.DoubleSide} emissive="#3a2508" emissiveIntensity={0.3} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.38, 0.86, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.14, 0.025, 8, 24, Math.PI]} />
          <meshStandardMaterial color="#d9b66e" metalness={1} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/** Two theatrical spotlights that sweep the floor and settle on the stage during a reveal. */
function Spotlights({ focusX }: { focusX: number | null }) {
  const targets = useMemo(() => [new THREE.Object3D(), new THREE.Object3D()], []);
  const cones = useRef<THREE.Mesh[]>([]);
  const lights = useRef<THREE.SpotLight[]>([]);
  const origins: [number, number, number][] = [
    [-9, 12, 4],
    [9, 12, 4],
  ];
  const coneMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: `varying float vY; varying float vF; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.0); vec3 n = normalize(normalMatrix*normal); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `varying float vY; varying float vF; void main(){ gl_FragColor = vec4(1.0, 0.86, 0.62, pow(vY, 1.5) * pow(vF, 2.0) * 0.035); }`,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    targets.forEach((tg, i) => {
      const goal =
        focusX !== null
          ? new THREE.Vector3(focusX, STAGE_H + 1.6, STAGE_Z + 0.6)
          : new THREE.Vector3(Math.sin(t * 0.35 + i * 2.2) * 7, 0, -4 + Math.cos(t * 0.27 + i) * 6);
      tg.position.lerp(goal, 0.03);
      tg.updateMatrixWorld();
      const o = new THREE.Vector3(...origins[i]);
      const c = cones.current[i];
      if (c) {
        const dir = tg.position.clone().sub(o);
        const len = dir.length();
        c.position.copy(o).add(dir.clone().multiplyScalar(0.5));
        c.scale.set(1, len, 1);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
      }
    });
  });
  return (
    <>
      {targets.map((t, i) => (
        <group key={i}>
          <primitive object={t} />
          <spotLight
            ref={(l) => l && (lights.current[i] = l)}
            position={origins[i]}
            target={t}
            angle={0.13}
            penumbra={0.5}
            intensity={30}
            distance={40}
            decay={1.4}
            color="#ffe2b0"
            castShadow={i === 0}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0005}
            shadow-normalBias={0.04}
          />
          <mesh ref={(m) => m && (cones.current[i] = m)} material={coneMat}>
            <cylinderGeometry args={[0.05, 1.6, 1, 24, 1, true]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** The ballot token that flies from the guest to the chosen portrait. */
function GoldToken({ targetX }: { targetX: number | null }) {
  const tick = useAwards((s) => s.tokenTick);
  const ref = useRef<THREE.Mesh>(null!);
  const { camera } = useThree();
  useEffect(() => {
    if (!tick || targetX === null || !ref.current) return;
    const m = ref.current;
    const start = camera.position.clone().add(new THREE.Vector3(0, -0.6, -1.5).applyQuaternion(camera.quaternion));
    m.position.copy(start);
    m.visible = true;
    const end = new THREE.Vector3(targetX, STAGE_H + 1.0, STAGE_Z + 0.9);
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 3, 0));
    const p = { t: 0 };
    chime(1.6);
    gsap.to(p, {
      t: 1,
      duration: 1.5,
      ease: 'power2.inOut',
      onUpdate: () => {
        const a = start.clone().lerp(mid, p.t);
        const b = mid.clone().lerp(end, p.t);
        m.position.copy(a.lerp(b, p.t));
        m.rotation.y += 0.3;
      },
      onComplete: () => {
        chime(0.8);
        gsap.to(m.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.4, onComplete: () => {
          m.visible = false;
          m.scale.set(1, 1, 1);
        } });
      },
    });
  }, [tick]);
  return (
    <mesh ref={ref} visible={false} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.16, 0.16, 0.03, 32]} />
      <meshStandardMaterial color="#e8c47a" metalness={1} roughness={0.15} emissive="#8a5a10" emissiveIntensity={0.8} />
    </mesh>
  );
}

/* ───────────── the room ───────────── */

const HALF = 15; // half width
const FRONT = 20;
const BACK = -21;
const CEIL = 14;
const DRAPE_HUB: [number, number, number] = [0, CEIL - 0.4, -7]; // the great chandelier's canopy

/** Dark walnut herringbone with a cream marble border and brass fillets: 1024 px = 4 m. */
function herringbone() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d')!;
  x.fillStyle = '#3a2112';
  x.fillRect(0, 0, 1024, 1024);
  const r = rng(7);
  const L = 128;
  const W = 32;
  for (let row = -4; row < 40; row++)
    for (let col = -4; col < 40; col++) {
      for (const flip of [0, 1]) {
        const px = col * W * 2 + flip * W;
        const py = row * W * 2 - col * W * 2 + flip * W;
        x.save();
        x.translate(px, py);
        x.rotate(flip ? -Math.PI / 4 : Math.PI / 4);
        // boards close in tone: a floor, not a basket weave
        const tone = 0.93 + r() * 0.13;
        const base = [80, 49, 33].map((v) => Math.round(v * tone));
        const g = x.createLinearGradient(0, 0, L, 0);
        g.addColorStop(0, `rgb(${base[0] + 3},${base[1] + 2},${base[2]})`);
        g.addColorStop(0.5, `rgb(${base[0]},${base[1]},${base[2]})`);
        g.addColorStop(1, `rgb(${base[0] - 4},${base[1] - 2},${base[2] - 2})`);
        x.fillStyle = g;
        x.fillRect(0, 0, L, W);
        // grain
        x.strokeStyle = `rgba(30,15,6,${0.08 + r() * 0.07})`;
        x.lineWidth = 1;
        for (let k = 0; k < 4; k++) {
          const yy = 4 + r() * (W - 8);
          x.beginPath();
          x.moveTo(0, yy);
          x.bezierCurveTo(L * 0.3, yy + (r() - 0.5) * 6, L * 0.7, yy + (r() - 0.5) * 6, L, yy);
          x.stroke();
        }
        x.strokeStyle = 'rgba(15,8,3,0.18)';
        x.strokeRect(0, 0, L, W);
        x.restore();
      }
    }
  const t = tex(c, [(HALF * 2) / 4, (FRONT - BACK) / 4]);
  return t;
}

/** Ballroom chair: a gilt Chiavari frame (one geometry) and an ivory cushion. */
function chairGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  for (const sx of [-0.19, 0.19])
    for (const sz of [-0.19, 0.19]) {
      const g = new THREE.CylinderGeometry(0.016, 0.014, sz < 0 ? 0.95 : 0.46, 6);
      g.translate(sx, sz < 0 ? 0.475 : 0.23, sz);
      parts.push(g);
    }
  box(0.42, 0.03, 0.03, 0, 0.46, 0.2);
  box(0.42, 0.03, 0.03, 0, 0.46, -0.2);
  for (const y of [0.62, 0.74, 0.86, 0.94]) box(0.4, 0.02, 0.02, 0, y, -0.2);
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  const cushion = new THREE.BoxGeometry(0.42, 0.06, 0.42);
  cushion.translate(0, 0.5, 0);
  return { frame: merged, cushion };
}

/** A round table with a floor-length ivory cloth (lathe), set for six. */
let _cloth: THREE.BufferGeometry | null = null;
const clothGeo = () =>
  (_cloth ??= new THREE.LatheGeometry(
    [
      [0, 0.78],
      [0.92, 0.78],
      [0.97, 0.76],
      [1.0, 0.68],
      [1.04, 0.3],
      [1.1, 0.02],
      [1.12, 0],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    40,
  ));

const TABLES: [number, number][] = [
  [-10.2, 6],
  [-10.6, 0],
  [-10.2, -6],
  [10.2, 6],
  [10.6, 0],
  [10.2, -6],
  [-6.2, 10.5],
  [6.2, 10.5],
];

function Tables({ high }: { high: boolean }) {
  const frames = useRef<THREE.InstancedMesh>(null!);
  const cushions = useRef<THREE.InstancedMesh>(null!);
  const chair = useMemo(chairGeometry, []);
  const m = mats();
  const n = TABLES.length * 6;
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    let i = 0;
    TABLES.forEach(([tx, tz]) => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        o.position.set(tx + Math.cos(a) * 1.45, 0, tz + Math.sin(a) * 1.45);
        o.rotation.set(0, -a - Math.PI / 2, 0);
        o.updateMatrix();
        frames.current.setMatrixAt(i, o.matrix);
        cushions.current.setMatrixAt(i, o.matrix);
        i++;
      }
    });
    frames.current.instanceMatrix.needsUpdate = true;
    cushions.current.instanceMatrix.needsUpdate = true;
  }, []);
  const cloth = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f1e8d6', roughness: 0.85, side: THREE.DoubleSide }), []);
  return (
    <group>
      <instancedMesh ref={frames} args={[chair.frame, m.gilt, n]} />
      <instancedMesh ref={cushions} args={[chair.cushion, undefined, n]}>
        <meshStandardMaterial color="#efe3cc" roughness={0.8} />
      </instancedMesh>
      {TABLES.map(([tx, tz], i) => (
        <group key={i} position={[tx, 0, tz]}>
          <ContactShadow position={[0, 0.012, 0]} radius={1.6} opacity={0.75} />
          <mesh geometry={clothGeo()} material={cloth} receiveShadow castShadow />
          <RoseArrangement position={[0, 0.78, 0]} base="bowl" radius={0.2} count={12} ivory={i % 2 ? 0.55 : 0.3} cascade={i % 2 ? 1 : -1} seed={20 + i} />
          {[-1, 1].map((s) => (
            <Candle key={s} position={[s * 0.32, 0.79, s * 0.18]} height={0.2} light={high && i < 2 && s > 0} intensity={1.2} />
          ))}
        </group>
      ))}
    </group>
  );
}

/** Theatre lantern on a ceiling yoke, aimed at the stage. */
function StageLantern({ position, aim }: { position: [number, number, number]; aim: [number, number, number] }) {
  const g = useRef<THREE.Group>(null!);
  const m = mats();
  useLayoutEffect(() => {
    g.current.lookAt(...aim);
  }, [aim]);
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} material={m.giltDark}>
        <cylinderGeometry args={[0.03, 0.03, 1.0, 8]} />
      </mesh>
      <group ref={g}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.26, 0.7, 18]} />
          <meshStandardMaterial color="#1c1612" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.36]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.02, 18]} />
          <meshBasicMaterial color="#ffe6bf" toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.1]} rotation={[0, 0, Math.PI / 2]} material={m.brass}>
          <torusGeometry args={[0.28, 0.02, 6, 20, Math.PI]} />
        </mesh>
      </group>
    </group>
  );
}

/** THE LAST WALTZ in gilt letters over the stage, halo-lit from behind, with PROM IN PARIS beneath. */
function StageSign({ position }: { position: [number, number, number] }) {
  const m = mats();
  const lines = useMemo(() => {
    const f = getFonts();
    return [letterLine(f.bold, 'THE LAST WALTZ', 9.0, 0.12, 0.18), letterLine(f.regular, 'PROM IN PARIS', 4.6, 0.3, 0.08)];
  }, []);
  useEffect(() => () => lines.forEach((l) => l.geo.dispose()), [lines]);
  return (
    <group position={position}>
      <mesh geometry={lines[0].geo} material={m.letter} position={[0, 0, 0.1]} />
      <mesh geometry={lines[1].geo} material={m.letter} position={[0, -0.75, 0.1]} />
      <mesh position={[0, 0.25, 0]}>
        <planeGeometry args={[11, 2.6]} />
        <meshBasicMaterial map={glow('255,190,110')} transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 3.4, -0.32, 0.08]} material={m.gilt}>
          <boxGeometry args={[2.4, 0.03, 0.04]} />
        </mesh>
      ))}
      <pointLight position={[0, 0.4, 2.5]} intensity={10} distance={7} color="#ffd29a" />
    </group>
  );
}

export default function Ballroom() {
  const high = useStore((s) => s.quality) === 'high';
  const { polls, nominees, active, highlight, tokenTarget } = useAwards((s) => s);
  const poll = polls.find((p) => p.id === active);
  const onStage = nominees.filter((n) => n.poll_id === active).slice(0, 6);
  const xs = onStage.map((_, i) => (i - (onStage.length - 1) / 2) * 2.4);
  const winnerIdx = poll?.status === 'revealed' ? onStage.findIndex((n) => n.id === poll.winner_id) : -1;
  const tokenIdx = onStage.findIndex((n) => n.id === tokenTarget);
  const focusX = winnerIdx >= 0 ? xs[winnerIdx] : null;
  useWarmEnvironment(0.32);

  const floor = useMemo(herringbone, []);
  const stone = useMemo(() => {
    const t = salonWall().clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set((FRONT - BACK) / 3.2, CEIL / 3.2);
    t.needsUpdate = true;
    return t;
  }, []);
  const endStone = useMemo(() => {
    const t = salonWall().clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set((HALF * 2) / 3.2, CEIL / 3.2);
    t.needsUpdate = true;
    return t;
  }, []);
  const ceiling = useMemo(() => coffers([(HALF * 2) / 4, (FRONT - BACK) / 4]), []);
  const ivory = marble('ivory');
  const border = useMemo(() => new THREE.MeshStandardMaterial({ map: marble('ivory'), color: '#efe6d4', roughness: 0.25 }), []);
  const m = mats();
  const proscenium = useMemo(() => {
    const W = 16;
    const H = 10.4;
    const b = 0.9;
    const s = new THREE.Shape();
    s.moveTo(-W / 2 - b, 0);
    s.lineTo(W / 2 + b, 0);
    s.lineTo(W / 2 + b, H + b);
    s.lineTo(-W / 2 - b, H + b);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-W / 2, 0);
    hole.lineTo(-W / 2, H - 1.2);
    hole.quadraticCurveTo(-W / 2, H, -W / 2 + 1.2, H);
    hole.lineTo(W / 2 - 1.2, H);
    hole.quadraticCurveTo(W / 2, H, W / 2, H - 1.2);
    hole.lineTo(W / 2, 0);
    hole.closePath();
    s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3, curveSegments: 16 });
  }, []);

  return (
    <>
      <color attach="background" args={['#140c12']} />
      <fog attach="fog" args={['#1d1118', 26, 120]} />
      {/* evening, as in the hall: a low warm fill and a dusky plum from below, so the chandeliers
          and the stage carry the room */}
      <hemisphereLight args={['#ffe1bd', '#3a2433', 0.62]} />
      <directionalLight position={[6, 14, 12]} intensity={0.42} color="#ffd9ae" />
      <ambientLight intensity={0.05} />

      {/* walnut herringbone parquet, reflections kept soft */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (FRONT + BACK) / 2]} receiveShadow>
        <planeGeometry args={[HALF * 2, FRONT - BACK]} />
        {high ? (
          <MeshReflectorMaterial map={floor} blur={[400, 140]} resolution={512} mixBlur={1} mixStrength={0.9} roughness={0.55} metalness={0.05} mirror={0.28} color="#ffffff" depthScale={0.1} />
        ) : (
          <meshStandardMaterial map={floor} roughness={0.4} />
        )}
      </mesh>
      {/* cream marble border round the room, brass fillets inside it */}
      {[-1, 1].map((s) => (
        <group key={`b${s}`}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[s * (HALF - 0.6), 0.005, (FRONT + BACK) / 2]} material={border}>
            <planeGeometry args={[1.2, FRONT - BACK]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[s * (HALF - 1.25), 0.008, (FRONT + BACK) / 2]} material={m.brass}>
            <planeGeometry args={[0.05, FRONT - BACK]} />
          </mesh>
        </group>
      ))}
      {/* the dance floor: a brass-inlaid compass in the parquet, kept clear */}
      {[6.4, 6.55].map((r, i) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01 + i * 0.001, -1]} material={m.brass}>
          <ringGeometry args={[r, r + 0.05, 128]} />
        </mesh>
      ))}
      {Array.from({ length: 8 }, (_, k) => (
        <mesh key={k} rotation={[-Math.PI / 2, 0, (k / 8) * Math.PI]} position={[0, 0.011, -1]} material={m.brass}>
          <planeGeometry args={[0.04, 12.8]} />
        </mesh>
      ))}

      {/* walls, ceiling and colonnade: pre-built into a compressed 3D file */}
      <Baked name="ballroom">
      <MergeStatic>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * HALF, CEIL / 2, (FRONT + BACK) / 2]} rotation={[0, -s * (Math.PI / 2), 0]}>
            <planeGeometry args={[FRONT - BACK, CEIL]} />
            <meshStandardMaterial map={stone} roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, CEIL / 2, BACK]}>
          <planeGeometry args={[HALF * 2, CEIL]} />
          <meshStandardMaterial map={endStone} roughness={0.8} />
        </mesh>
        <mesh position={[0, CEIL / 2, FRONT]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[HALF * 2, CEIL]} />
          <meshStandardMaterial map={endStone} roughness={0.8} />
        </mesh>
        <mesh position={[0, CEIL, (FRONT + BACK) / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[HALF * 2, FRONT - BACK]} />
          <meshStandardMaterial map={ceiling} roughness={0.85} />
        </mesh>
        {/* cornice and dado all round */}
        {[-1, 1].map((s) => (
          <group key={`c${s}`}>
            <mesh position={[s * (HALF - 0.2), CEIL - 0.5, (FRONT + BACK) / 2]} material={m.paint}>
              <boxGeometry args={[0.4, 0.5, FRONT - BACK]} />
            </mesh>
            <mesh position={[s * (HALF - 0.42), CEIL - 0.78, (FRONT + BACK) / 2]} material={m.gilt}>
              <boxGeometry args={[0.06, 0.06, FRONT - BACK]} />
            </mesh>
            <mesh position={[s * (HALF - 0.04), 1.0, (FRONT + BACK) / 2]} material={m.paint}>
              <boxGeometry args={[0.08, 0.08, FRONT - BACK]} />
            </mesh>
            {/* panels between the columns */}
            {[13, 7, 1, -5, -11].map((z) => (
              <PanelMoulding key={z} position={[s * (HALF - 0.02), 6.4, z]} rotationY={-s * (Math.PI / 2)} width={4.2} height={8.6} />
            ))}
          </group>
        ))}
        {[-15, -7, 1, 9, 17].map((z) => (
          <mesh key={`bm${z}`} position={[0, CEIL - 0.2, z]} material={m.paint}>
            <boxGeometry args={[HALF * 2, 0.4, 0.4]} />
          </mesh>
        ))}
      </MergeStatic>

      {/* colonnade along both walls */}
      {[16, 10, 4, -2, -8, -14].flatMap((z) => [-1, 1].map((s) => <Column key={`${s}${z}`} position={[s * (HALF - 1.1), 0, z]} height={CEIL - 1.0} radius={0.48} marbleMap={ivory} />))}
      </Baked>

      {/* between the columns: tall mirrors and velvet drapes, alternating; sconces on the columns' wall */}
      {[-1, 1].flatMap((s) =>
        [13, 7, 1, -5, -11].map((z, i) =>
          i % 2 === 0 ? (
            <Mirror key={`m${s}${z}`} position={[s * (HALF - 0.06), 1.6, z]} rotationY={-s * (Math.PI / 2)} width={2.4} height={7.2} />
          ) : (
            <group key={`d${s}${z}`}>
              <Curtain position={[s * (HALF - 0.4), 6.2, z - 1.1]} rotation={[0, -s * (Math.PI / 2), 0]} width={1.4} height={10} gather={1} />
              <Curtain position={[s * (HALF - 0.4), 6.2, z + 1.1]} rotation={[0, -s * (Math.PI / 2), 0]} width={1.4} height={10} gather={1} />
              <Frame position={[s * (HALF - 0.06), 5.2, z]} rotationY={-s * (Math.PI / 2)} maxW={1.6} maxH={2.2} content={{ kind: 'art', name: s < 0 ? 'nocturne' : 'rooftops' }} delay={0.4 + i * 0.2} />
            </group>
          ),
        ),
      )}
      <MergeStatic>
      {[-1, 1].flatMap((s) => [16, 10, 4, -2, -8, -14].map((z, i) => <Sconce key={`s${s}${z}`} position={[s * (HALF - 0.08), 7.4, z]} rotationY={-s * (Math.PI / 2)} light={high && i % 2 === 1} delay={0.2 + i * 0.15} />))}
      </MergeStatic>

      {/* ── the stage ── */}
      <group>
        <mesh position={[0, STAGE_H / 2, STAGE_Z - 1]} receiveShadow castShadow>
          <boxGeometry args={[16, STAGE_H, 6.4]} />
          <meshStandardMaterial map={walnut()} color="#3e2214" roughness={0.42} />
        </mesh>
        <mesh position={[0, STAGE_H + 0.012, STAGE_Z - 1]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[16, 6.4]} />
          <meshStandardMaterial map={floor} roughness={0.35} />
        </mesh>
        {/* gilt nosing and fascia panels */}
        <mesh position={[0, STAGE_H - 0.04, STAGE_Z + 2.24]} material={m.gilt}>
          <boxGeometry args={[16.2, 0.1, 0.1]} />
        </mesh>
        {[-6, -2, 2, 6].map((x) => (
          <PanelMoulding key={x} position={[x, STAGE_H / 2, STAGE_Z + 2.21]} rotationY={0} width={3.2} height={0.6} />
        ))}
        {/* three steps up the centre */}
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, (i + 1) * (STAGE_H / 3) - STAGE_H / 6, STAGE_Z + 2.2 + (2 - i) * 0.4 + 0.2]}>
            <boxGeometry args={[3.2, STAGE_H / 3, 0.4]} />
            <meshStandardMaterial map={walnut()} color="#3e2214" roughness={0.42} />
          </mesh>
        ))}
        <mesh position={[0, 0.62, STAGE_Z + 3.2]} rotation={[-Math.atan2(STAGE_H, 1.2), 0, 0]}>
          <planeGeometry args={[1.4, 1.65]} />
          <meshStandardMaterial color="#6d1724" roughness={0.9} />
        </mesh>
      </group>
      {/* gilt proscenium, velvet house curtains and valance */}
      <mesh geometry={proscenium} material={m.gilt} position={[0, STAGE_H, STAGE_Z - 3.2]} />
      {/* moodboard stage: a black backdrop under a curtain of fairy lights, stars, moon and a tower of light */}
      <Curtain position={[0, 6.6, STAGE_Z - 4.0]} width={16} height={10.8} gather={0} color="#08070b" sheenColor="#2a2633" />
      {/* the fairy lights start below the lettering, so the name sits on clean black */}
      <FairyCurtain x0={-7.4} x1={7.4} top={STAGE_H + 5.9} z={STAGE_Z - 3.85} minDrop={1.6} maxDrop={5.0} />
      <LightTower position={[0, STAGE_H, STAGE_Z - 3.55]} height={5.6} base={3.4} />
      <CrescentMoon position={[-6.5, STAGE_H + 8.3, STAGE_Z - 3.0]} radius={0.85} tilt={0.35} />
      <HangingStars
        top={STAGE_H + 9.6}
        stars={STAGE_STARS}
      />
      <Curtain position={[-6.6, 6.4, STAGE_Z - 3.4]} width={3.2} height={10.4} gather={1} />
      <Curtain position={[6.6, 6.4, STAGE_Z - 3.4]} width={3.2} height={10.4} gather={1} />
      <Curtain position={[0, STAGE_H + 9.6, STAGE_Z - 3.3]} width={16.4} height={1.6} gather={0} />
      <StageSign position={[0, STAGE_H + 7.0, STAGE_Z - 3.7]} />
      {/* lectern for the announcements */}
      <group position={[-5.6, STAGE_H, STAGE_Z + 1.2]} rotation={[0, 0.35, 0]}>
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[0.7, 1.1, 0.5]} />
          <meshStandardMaterial map={walnut()} color="#4a2818" roughness={0.38} />
        </mesh>
        <PanelMoulding position={[0, 0.55, 0.26]} rotationY={0} width={0.5} height={0.8} />
        <mesh position={[0, 1.15, 0.05]} rotation={[-0.35, 0, 0]} material={m.gilt}>
          <boxGeometry args={[0.8, 0.05, 0.6]} />
        </mesh>
        <mesh position={[0, 1.42, 0.1]} rotation={[-0.4, 0, 0]} material={m.giltDark}>
          <cylinderGeometry args={[0.008, 0.008, 0.5, 6]} />
        </mesh>
        <mesh position={[0, 1.66, 0.2]} material={m.giltDark}>
          <sphereGeometry args={[0.035, 10, 8]} />
        </mesh>
      </group>
      {/* flowers at the stage corners */}
      <RoseArrangement position={[-7.4, 0, STAGE_Z + 2.9]} base="tall" radius={0.62} count={44} ivory={0.35} cascade={1} seed={41} />
      <RoseArrangement position={[7.4, 0, STAGE_Z + 2.9]} base="tall" radius={0.62} count={44} ivory={0.45} cascade={-1} seed={42} />
      {/* the photobooth corner, stage right, turned toward the dance floor */}
      <Photobooth position={[11.2, 0, -11.4]} rotationY={-0.95} />
      {/* footlights: small brass hoods with a soft glow */}
      {Array.from({ length: 9 }).map((_, i) => (
        <group key={i} position={[-6.4 + i * 1.6, STAGE_H + 0.06, STAGE_Z + 2.0]}>
          <mesh material={m.brass} rotation={[0.5, 0, 0]}>
            <cylinderGeometry args={[0.06, 0.09, 0.1, 12, 1, true]} />
          </mesh>
          <Halo position={[0, 0.08, 0.05]} scale={0.5} opacity={0.45} />
        </group>
      ))}
      {onStage.map((n, i) => (
        <Portrait key={n.id} n={n} position={[xs[i], STAGE_H, STAGE_Z + 0.3]} highlight={highlight === n.id} winner={i === winnerIdx} />
      ))}
      {/* the trophy on its plinth, stage left */}
      <group position={[5.6, STAGE_H, STAGE_Z + 1.2]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.36, 0.42, 1.0, 32]} />
          <meshStandardMaterial map={marble('nero')} roughness={0.15} />
        </mesh>
        <mesh position={[0, 1.02, 0]} material={m.gilt}>
          <cylinderGeometry args={[0.44, 0.44, 0.05, 32]} />
        </mesh>
        <group position={[0, 1.05, 0]} scale={1.2}>
          <Trophy />
        </group>
      </group>

      {/* theatre lanterns on the ceiling, aimed at the stage */}
      <StageLantern position={[-9, CEIL - 1.0, 4]} aim={[0, STAGE_H + 1.6, STAGE_Z]} />
      <StageLantern position={[9, CEIL - 1.0, 4]} aim={[0, STAGE_H + 1.6, STAGE_Z]} />

      {/* moodboard ceiling: black and ivory swags fanning out from the great chandelier, fairy lights woven in */}
      <CeilingDrapes hub={DRAPE_HUB} x0={-(HALF - 0.8)} x1={HALF - 0.8} z0={BACK + 0.6} z1={FRONT - 0.6} endY={CEIL - 0.9} />

      {/* crystal chandeliers: the great one over the dance floor, two smaller over the tables */}
      <CrystalChandelier position={[0, 0, -7]} ceiling={CEIL - 0.05} drop={1.3} scale={1.65} lightIntensity={85} tiers={3} />
      <CrystalChandelier position={[-9, 0, 2]} ceiling={CEIL - 0.05} drop={1.0} scale={1.05} lightIntensity={22} tiers={2} />
      <CrystalChandelier position={[9, 0, 2]} ceiling={CEIL - 0.05} drop={1.0} scale={1.05} lightIntensity={22} tiers={2} />

      <Tables high={high} />
      <Spotlights focusX={focusX} />
      <GoldToken targetX={tokenIdx >= 0 ? xs[tokenIdx] : null} />
      <Petals count={winnerIdx >= 0 ? 120 : 18} area={[16, 10, 16]} center={[0, 1, -6]} color="#a3283a" />
    </>
  );
}
