import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { Candle, Halo } from '../parts/Atmosphere';
import { damask, parchment, walnut, marble } from '../textures';
import { useWhispers, whispers } from '../../lib/whispers';
import { WHISPER_CATEGORIES, type Whisper } from '../../lib/api';
import { store } from '../../lib/store';
import { chime, rustle } from '../../lib/audio';

const WALL_Z = -5;
const sealColor = (c: string) => WHISPER_CATEGORIES.find((k) => k.id === c)?.seal ?? '#8B2332';

/** Hundreds of letters, postcards and envelopes papering the wall — one draw call each. */
function LetterWall() {
  const paper = useRef<THREE.InstancedMesh>(null!);
  const seals = useRef<THREE.InstancedMesh>(null!);
  const clips = useRef<THREE.InstancedMesh>(null!);
  const N = 460;
  const data = useMemo(() => {
    let sd = 11;
    const r = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
    const items: { m: THREE.Matrix4; c: THREE.Color; seal: boolean; clip: boolean; p: THREE.Vector3; rot: number; s: THREE.Vector3 }[] = [];
    const tints = ['#efe3cb', '#e8d9bd', '#f3ebdd', '#e2cfae', '#d9c3a0', '#efe0c8', '#c9b48f'];
    for (let i = 0; i < N; i++) {
      // back wall, densest in the centre, spilling onto the side walls
      const side = r() < 0.18 ? (r() < 0.5 ? -1 : 1) : 0;
      let p: THREE.Vector3;
      let rotY = 0;
      if (side === 0) p = new THREE.Vector3((r() - 0.5) * 13, 0.5 + r() * 4.9, WALL_Z + 0.02 + r() * 0.05);
      else {
        p = new THREE.Vector3(side * 6.97, 0.7 + r() * 4.6, WALL_Z + 0.5 + r() * 5);
        rotY = -side * Math.PI / 2;
      }
      const postcard = r() < 0.3;
      const s = new THREE.Vector3(postcard ? 0.3 : 0.24 + r() * 0.08, postcard ? 0.2 : 0.16 + r() * 0.06, 1);
      const rot = (r() - 0.5) * 0.5;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, rot));
      items.push({ m: new THREE.Matrix4().compose(p, q, s), c: new THREE.Color(tints[Math.floor(r() * tints.length)]).multiplyScalar(0.75 + r() * 0.3), seal: !postcard && r() < 0.55, clip: r() < 0.25, p, rot, s });
    }
    return items;
  }, []);
  useLayoutEffect(() => {
    let si = 0;
    let ci = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    data.forEach((d, i) => {
      paper.current.setMatrixAt(i, d.m);
      paper.current.setColorAt(i, d.c);
      const onSide = Math.abs(d.p.x) > 6.9;
      if (d.seal && !onSide) {
        q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
        m.compose(new THREE.Vector3(d.p.x, d.p.y - d.s.y * 0.05, d.p.z + 0.012), q, new THREE.Vector3(1, 1, 1));
        seals.current.setMatrixAt(si++, m);
      }
      if (d.clip && !onSide) {
        q.setFromEuler(new THREE.Euler(0, 0, d.rot));
        m.compose(new THREE.Vector3(d.p.x - Math.sin(d.rot) * d.s.y * 0.5, d.p.y + Math.cos(d.rot) * d.s.y * 0.48, d.p.z + 0.015), q, new THREE.Vector3(1, 1, 1));
        clips.current.setMatrixAt(ci++, m);
      }
    });
    seals.current.count = si;
    clips.current.count = ci;
    [paper, seals, clips].forEach((r) => (r.current.instanceMatrix.needsUpdate = true));
    if (paper.current.instanceColor) paper.current.instanceColor.needsUpdate = true;
  }, [data]);
  const tex = useMemo(() => parchment(3, '#f1e6d0'), []);
  return (
    <group>
      <instancedMesh ref={paper} args={[undefined, undefined, N]} receiveShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={tex} roughness={0.9} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={seals} args={[undefined, undefined, N]}>
        <cylinderGeometry args={[0.018, 0.02, 0.006, 14]} />
        <meshPhysicalMaterial color="#7a1626" roughness={0.35} clearcoat={0.8} />
      </instancedMesh>
      <instancedMesh ref={clips} args={[undefined, undefined, N]}>
        <boxGeometry args={[0.012, 0.05, 0.006]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </instancedMesh>
    </group>
  );
}

/** Envelopes adrift in the candle-warm air. */
function FloatingLetters({ count = 26 }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const d = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        base: new THREE.Vector3((Math.random() - 0.5) * 10, 1.4 + Math.random() * 3.6, -3.8 + Math.random() * 6),
        ph: Math.random() * 10,
        sp: 0.2 + Math.random() * 0.25,
      })),
    [count],
  );
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const sc = useMemo(() => new THREE.Vector3(0.22, 0.15, 1), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    d.forEach((o, i) => {
      p.set(o.base.x + Math.sin(t * o.sp + o.ph) * 0.3, o.base.y + Math.sin(t * o.sp * 1.3 + o.ph) * 0.18, o.base.z + Math.cos(t * o.sp + o.ph) * 0.2);
      e.set(Math.sin(t * 0.4 + o.ph) * 0.4, t * o.sp * 0.6 + o.ph, Math.sin(t * 0.3 + o.ph) * 0.3);
      q.setFromEuler(e);
      m.compose(p, q, sc);
      ref.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial map={parchment(6, '#f3e8d2')} roughness={0.85} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/** A real, approved letter pinned to the front of the wall. Hover lifts it; click flies it to you. */
function PinnedLetter({ w, position, rot }: { w: Whisper; position: [number, number, number]; rot: number }) {
  const g = useRef<THREE.Group>(null!);
  const hover = useRef(false);
  const flying = useRef(false);
  const seal = sealColor(w.category);
  useFrame((_, dt) => {
    if (flying.current) return;
    const k = 1 - Math.pow(0.002, dt);
    const z = hover.current ? position[2] + 0.14 : position[2];
    g.current.position.z += (z - g.current.position.z) * k;
    g.current.rotation.z += ((hover.current ? 0 : rot) - g.current.rotation.z) * k;
  });
  const open = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    flying.current = true;
    rustle(0.4);
    const cam = e.camera.position;
    const dir = new THREE.Vector3().subVectors(cam, g.current.position).multiplyScalar(0.72);
    const fast = store.get().reducedMotion;
    gsap.to(g.current.position, {
      x: g.current.position.x + dir.x,
      y: g.current.position.y + dir.y,
      z: g.current.position.z + dir.z,
      duration: fast ? 0.01 : 0.65,
      ease: 'power2.inOut',
      onComplete: () => {
        whispers.set({ open: w.id });
        gsap.to(g.current.position, { x: position[0], y: position[1], z: position[2], duration: 0.01, delay: 0.3, onComplete: () => { flying.current = false; } });
      },
    });
    gsap.to(g.current.rotation, { z: 0, duration: 0.5 });
  };
  return (
    <group
      ref={g}
      position={position}
      rotation={[0, 0, rot]}
      scale={1.2}
      onPointerOver={(e) => {
        e.stopPropagation();
        hover.current = true;
        document.body.style.cursor = 'pointer';
        store.set({ hoverLabel: w.featured ? 'A featured whisper — read it' : 'Read this whisper' });
        chime(1.3);
      }}
      onPointerOut={() => {
        hover.current = false;
        document.body.style.cursor = '';
        store.set({ hoverLabel: null });
      }}
      onClick={open}
    >
      <mesh castShadow>
        <boxGeometry args={[0.42, 0.29, 0.004]} />
        <meshStandardMaterial map={parchment(9, w.featured ? '#fbf4e4' : '#f3e8d2')} roughness={0.8} emissive="#ffe8c0" emissiveIntensity={0.12} />
      </mesh>
      {/* flap crease */}
      <mesh position={[0, 0.06, 0.0035]} rotation={[0, 0, Math.PI]}>
        <circleGeometry args={[0.21, 3, Math.PI / 2 - Math.PI / 3 + Math.PI / 6]} />
        <meshStandardMaterial color="#d8c6a4" roughness={0.9} transparent opacity={0.6} />
      </mesh>
      <mesh position={[0, 0.0, 0.008]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.032, 0.035, 0.008, 24]} />
        <meshPhysicalMaterial color={seal} roughness={0.3} clearcoat={1} emissive={seal} emissiveIntensity={0.15} />
      </mesh>
      {w.featured && (
        <mesh position={[0.17, 0.12, 0.006]} rotation={[0, 0, 0.6]}>
          <boxGeometry args={[0.02, 0.07, 0.004]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
        </mesh>
      )}
      {w.voice_path && (
        <mesh position={[-0.16, -0.1, 0.006]}>
          <torusGeometry args={[0.018, 0.004, 6, 16]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
        </mesh>
      )}
    </group>
  );
}

function WritingDesk() {
  const wood = walnut();
  return (
    <group position={[-3.6, 0, 1.2]} rotation={[0, 0.55, 0]}>
      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.06, 0.8]} />
        <meshStandardMaterial map={wood} color="#6a3d26" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <boxGeometry args={[1.5, 0.08, 0.72]} />
        <meshStandardMaterial map={wood} color="#4a2a1a" roughness={0.4} />
      </mesh>
      {[
        [-0.72, -0.34],
        [0.72, -0.34],
        [-0.72, 0.34],
        [0.72, 0.34],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.35, z]}>
          <cylinderGeometry args={[0.03, 0.02, 0.7, 10]} />
          <meshStandardMaterial map={wood} color="#4a2a1a" roughness={0.4} />
        </mesh>
      ))}
      {/* paper, inkwell, quill */}
      <mesh position={[0.05, 0.795, 0.05]} rotation={[-Math.PI / 2, 0, 0.15]} receiveShadow>
        <planeGeometry args={[0.42, 0.56]} />
        <meshStandardMaterial map={parchment(12, '#f3ead8')} roughness={0.9} />
      </mesh>
      <mesh position={[0.45, 0.83, -0.18]}>
        <cylinderGeometry args={[0.05, 0.06, 0.07, 16]} />
        <meshPhysicalMaterial color="#0f1020" roughness={0.05} transmission={0.2} clearcoat={1} />
      </mesh>
      <mesh position={[0.4, 0.95, -0.15]} rotation={[0.3, 0, -0.5]}>
        <coneGeometry args={[0.025, 0.4, 6]} />
        <meshStandardMaterial color="#f3ebdd" roughness={0.8} />
      </mesh>
      <Candle position={[-0.6, 0.79, -0.22]} height={0.24} intensity={3} />
      <Candle position={[-0.48, 0.79, -0.28]} height={0.16} intensity={2} />
    </group>
  );
}

/** Warm key light aimed squarely at the wall of letters. */
function WallLight() {
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, 2.9, WALL_Z);
    o.updateMatrixWorld();
    return o;
  }, []);
  return (
    <>
      <primitive object={target} />
      <spotLight position={[0.5, 5.4, 2.5]} target={target} angle={0.62} penumbra={0.85} intensity={60} distance={16} decay={1.6} color="#ffc48a" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005} />
    </>
  );
}

export default function WhisperRoom() {
  const list = useWhispers((s) => s.list);
  // a curated, paginated selection is pinned up front — never hundreds of heavy meshes
  const pinned = useMemo(() => {
    const cols = 6;
    return list.slice(0, 18).map((w, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const jitter = ((i * 37) % 10) / 10 - 0.5;
      return { w, pos: [-2.9 + c * 1.16 + jitter * 0.12, 3.55 - r * 0.78 + jitter * 0.08, WALL_Z + 0.16] as [number, number, number], rot: jitter * 0.22 };
    });
  }, [list]);
  const wall = useMemo(() => {
    const t = damask('#4a1219').clone();
    t.repeat.set(7, 3);
    t.needsUpdate = true;
    return t;
  }, []);
  const floor = useMemo(() => {
    const t = walnut().clone();
    t.repeat.set(6, 6);
    t.needsUpdate = true;
    return t;
  }, []);

  return (
    <>
      <color attach="background" args={['#0b0507']} />
      <fog attach="fog" args={['#120608', 6, 22]} />
      <ambientLight intensity={0.12} color="#ffcaa0" />
      <hemisphereLight args={['#ffb07a', '#1a0508', 0.18]} />
      {/* soft key light washing the wall of letters */}
      <WallLight />
      <pointLight position={[0, 2.6, -2.6]} intensity={5} distance={7} color="#ff9a5a" />

      {/* room shell */}
      <mesh position={[0, 3, WALL_Z]} receiveShadow>
        <planeGeometry args={[14, 6]} />
        <meshStandardMaterial map={wall} roughness={0.85} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 7, 3, 0]} rotation={[0, -s * Math.PI / 2, 0]}>
          <planeGeometry args={[10, 6]} />
          <meshStandardMaterial map={wall} roughness={0.85} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 10]} />
        <meshStandardMaterial map={floor} color="#5a3420" roughness={0.45} />
      </mesh>
      <mesh position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14, 10]} />
        <meshStandardMaterial color="#1a0a0c" />
      </mesh>
      {/* gilt dado and picture rail */}
      {[0.45, 5.6].map((y) => (
        <mesh key={y} position={[0, y, WALL_Z + 0.03]}>
          <boxGeometry args={[14, 0.08, 0.06]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 0.22, WALL_Z + 0.05]}>
        <boxGeometry args={[14, 0.44, 0.1]} />
        <meshStandardMaterial map={walnut()} color="#3a2015" roughness={0.4} />
      </mesh>

      <LetterWall />
      {pinned.map((p) => (
        <PinnedLetter key={p.w.id} w={p.w} position={p.pos} rot={p.rot} />
      ))}
      <FloatingLetters />
      <WritingDesk />

      {/* candelabra glow along the wall */}
      {[-5.5, 5.5].map((x) => (
        <group key={x} position={[x, 0, WALL_Z + 0.8]}>
          <mesh position={[0, 0.6, 0]}>
            <cylinderGeometry args={[0.04, 0.12, 1.2, 12]} />
            <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.6, 1, 0.4]} />
            <meshStandardMaterial map={marble('nero')} roughness={0.25} />
          </mesh>
          <Candle position={[0, 1.2, 0]} height={0.3} intensity={6} />
          <Candle position={[0.12, 1.2, 0.05]} height={0.22} intensity={0} light={false} />
          <Candle position={[-0.12, 1.2, -0.04]} height={0.26} intensity={0} light={false} />
        </group>
      ))}
      <Halo position={[0, 3, WALL_Z + 0.2]} scale={9} opacity={0.07} />
    </>
  );
}
