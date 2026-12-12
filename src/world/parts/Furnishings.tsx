import { Html } from '@react-three/drei';
import { GAMES } from '../../lib/games';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { velvet, walnut } from '../textures';
import { chime } from '../../lib/audio';
import { store, useStore } from '../../lib/store';
import { AFTERGLOW } from '../../lib/afterglow';

/** Gathered velvet drape: a plane displaced into soft pleats. */
export function Curtain({ position, rotation = [0, 0, 0], width = 3, height = 7, color = '#6d1724', gather = 1, sheenColor = '#ff8a8a' }: { position: [number, number, number]; rotation?: [number, number, number]; width?: number; height?: number; color?: string; gather?: number; sheenColor?: string }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, height, 64, 8);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const t = (y + height / 2) / height; // 0 bottom → 1 top
      // pleats deepen towards the bottom, and the bottom is gathered toward one side (tie-back)
      p.setZ(i, Math.sin((x / width) * Math.PI * 14) * 0.09 * (0.6 + (1 - t) * 0.8));
      p.setX(i, x * (1 - gather * 0.35 * Math.sin(t * Math.PI) * 0.5));
    }
    g.computeVertexNormals();
    return g;
  }, [width, height, gather]);
  const tex = useMemo(() => {
    const t = velvet(color).clone();
    t.repeat.set(width / 1.5, 1);
    t.needsUpdate = true;
    return t;
  }, [color, width]);
  return (
    <mesh geometry={geo} position={position} rotation={rotation} castShadow>
      <meshPhysicalMaterial map={tex} color="#ffffff" roughness={0.85} sheen={1} sheenColor={sheenColor} sheenRoughness={0.4} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** An engraved brass plaque that floats near a doorway — the in-world navigation label. */
export function Plaque({ position, fr, en, onSelect, distanceFactor = 8 }: { position: [number, number, number]; fr: string; en: string; onSelect: () => void; distanceFactor?: number }) {
  // labels belong to the hub; hide them once a destination has the camera's attention
  const visible = useStore((s) => s.scene === 'entrance');
  if (!visible) return null;
  return (
    <Html position={position} center distanceFactor={distanceFactor} zIndexRange={[20, 0]}>
      <button
        onClick={onSelect}
        className="group block min-w-[220px] select-none border border-champagne/70 bg-[#1b0d12]/85 px-5 py-2.5 text-center shadow-[0_10px_30px_rgba(0,0,0,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:border-champagne hover:bg-[#3a0f19]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
        style={{ boxShadow: 'inset 0 0 0 3px rgba(17,21,34,.5), inset 0 0 0 4px rgba(201,166,107,.35)' }}
      >
        <span className="block font-display text-[15px] uppercase tracking-[0.18em] text-ivory">{fr}</span>
        <span className="mt-0.5 block font-serif text-[14px] italic text-champagne">{en}</span>
      </button>
    </Html>
  );
}


/** The Games plaque, the Register plaque's twin on the right of the vestibule. Tapping it (or the
 *  games table under it) opens the games upward, clear of the room buttons below. */
export const GAMES_TOGGLE = 'lw-games-toggle';
export function GamesPlaque({ position, onOpen, distanceFactor = 8 }: { position: [number, number, number]; onOpen: (path: string) => void; distanceFactor?: number }) {
  const visible = useStore((s) => s.scene === 'entrance');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = () => setOpen((o) => !o);
    window.addEventListener(GAMES_TOGGLE, t);
    return () => window.removeEventListener(GAMES_TOGGLE, t);
  }, []);
  if (!visible) return null;
  return (
    <Html position={position} center distanceFactor={distanceFactor} zIndexRange={[20, 0]}>
      <div className="relative">
        {open && (
          <div className="absolute bottom-full left-1/2 mb-1.5 grid w-[250px] -translate-x-1/2 gap-1 border border-champagne/70 bg-[#1b0d12]/90 p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.6)]">
            {GAMES.map((g) => (
              <button
                key={g.path}
                onClick={() => onOpen(g.path)}
                className="flex items-center justify-between gap-3 whitespace-nowrap border border-champagne/25 px-3 py-1.5 text-left transition-colors hover:border-champagne hover:bg-[#3a0f19]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
              >
                <span className="font-serif text-[14px] text-ivory">{g.title}</span>
                <span className="text-[10px] uppercase tracking-[0.14em] text-champagne/75">{g.note}</span>
              </button>
            ))}
          </div>
        )}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="group block min-w-[220px] select-none border border-champagne/70 bg-[#1b0d12]/85 px-5 py-2.5 text-center shadow-[0_10px_30px_rgba(0,0,0,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:border-champagne hover:bg-[#3a0f19]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          style={{ boxShadow: 'inset 0 0 0 3px rgba(17,21,34,.5), inset 0 0 0 4px rgba(201,166,107,.35)' }}
        >
          <span className="block font-display text-[15px] uppercase tracking-[0.18em] text-ivory">Games</span>
          <span className="mt-0.5 block font-serif text-[14px] italic text-champagne">{open ? 'Pick one to play' : AFTERGLOW ? 'Play once more' : 'Play before the big night'}</span>
        </button>
      </div>
    </Html>
  );
}

/** Panelled double door that swings ajar on hover, spilling warm light. */
export function GrandDoor({
  position,
  rotation = [0, 0, 0],
  width = 2.6,
  height = 4.6,
  label,
  onSelect,
  fanlight = true,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  width?: number;
  height?: number;
  label: string;
  onSelect: () => void;
  /** the glowing half-moon above the doors (off where lettering hangs above them) */
  fanlight?: boolean;
}) {
  const l = useRef<THREE.Group>(null!);
  const r = useRef<THREE.Group>(null!);
  const spill = useRef<THREE.PointLight>(null!);
  const glowMat = useRef<THREE.MeshBasicMaterial>(null!);
  const [hover, setHover] = useState(false);
  const wood = useMemo(() => walnut(), []);
  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.004, dt);
    const target = hover ? 0.32 : 0.02;
    l.current.rotation.y += (-target - l.current.rotation.y) * k;
    r.current.rotation.y += (target - r.current.rotation.y) * k;
    spill.current.intensity += ((hover ? 14 : 1.5) - spill.current.intensity) * k;
    glowMat.current.opacity += ((hover ? 1 : 0.35) - glowMat.current.opacity) * k;
  });
  // A walnut leaf with raised moulded panels, gilt beading and a brass pull on the meeting edge.
  const leaf = (side: 1 | -1) => {
    const lw = width / 2 - 0.02;
    const cx = (side * width) / 4;
    const panel = (y: number, h: number, w: number, x: number) => (
      <group position={[x, y, 0]}>
        {/* raised panel face */}
        <mesh position={[0, 0, 0.07]}>
          <boxGeometry args={[w, h, 0.05]} />
          <meshStandardMaterial map={wood} color="#5e3824" roughness={0.42} />
        </mesh>
        {/* gilt beading around the panel */}
        {[
          [0, h / 2, w, 0.025],
          [0, -h / 2, w, 0.025],
          [w / 2, 0, 0.025, h],
          [-w / 2, 0, 0.025, h],
        ].map(([bx, by, bw, bh], i) => (
          <mesh key={i} position={[bx, by, 0.1]}>
            <boxGeometry args={[bw, bh, 0.02]} />
            <meshStandardMaterial color="#d8b878" metalness={1} roughness={0.28} />
          </mesh>
        ))}
      </group>
    );
    const pw = lw - 0.45;
    return (
      <group>
        {/* solid leaf */}
        <mesh position={[cx, height / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[lw, height, 0.12]} />
          <meshStandardMaterial map={wood} color="#3e2316" roughness={0.45} />
        </mesh>
        {/* stiles and rails create a frame around the panels */}
        {[
          [cx, height * 0.27, pw * 0.92, height * 0.44],
          [cx, height * 0.7, pw * 0.92, height * 0.3],
        ].map(([x, y, w, h], i) => (
          <group key={i}>{panel(y, h, w, x)}</group>
        ))}
        {/* brass pull on the meeting edge */}
        <mesh position={[side * 0.08, height * 0.5, 0.18]}>
          <cylinderGeometry args={[0.035, 0.035, 0.42, 14]} />
          <meshStandardMaterial color="#d8b878" metalness={1} roughness={0.2} />
        </mesh>
        <mesh position={[side * 0.08, height * 0.5 + 0.2, 0.2]}>
          <sphereGeometry args={[0.05, 14, 12]} />
          <meshStandardMaterial color="#d8b878" metalness={1} roughness={0.2} />
        </mesh>
      </group>
    );
  };
  return (
    <group
      position={position}
      rotation={rotation}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
        store.set({ hoverLabel: label });
        chime(0.6);
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
        store.set({ hoverLabel: null });
      }}
      onClick={(e) => {
        e.stopPropagation();
        document.body.style.cursor = '';
        store.set({ hoverLabel: null });
        onSelect();
      }}
    >
      {/* warm room beyond */}
      <mesh position={[0, height / 2, -0.25]}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial ref={glowMat} color="#ffb766" toneMapped={false} transparent opacity={0.35} />
      </mesh>
      <pointLight ref={spill} position={[0, height * 0.45, 0.8]} color="#ffb060" intensity={1.5} distance={9} decay={1.8} />
      <group ref={l} position={[-width / 2, 0, 0]}>
        <group position={[width / 4, 0, 0]}>{leaf(-1)}</group>
      </group>
      <group ref={r} position={[width / 2, 0, 0]}>
        <group position={[-width / 4, 0, 0]}>{leaf(1)}</group>
      </group>
      {/* fanlight above the doors */}
      {fanlight && (
        <>
          <mesh position={[0, height + 0.85, 0.02]}>
            <sphereGeometry args={[width / 2 + 0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshBasicMaterial color="#ffd49a" toneMapped={false} transparent opacity={0.85} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, height + 0.85, 0.05]}>
            <torusGeometry args={[width / 2 + 0.05, 0.05, 8, 40, Math.PI]} />
            <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
          </mesh>
        </>
      )}
      {/* architrave & pediment */}
      <mesh position={[0, height + 0.25, 0.05]}>
        <boxGeometry args={[width + 0.8, 0.5, 0.3]} />
        <meshStandardMaterial color="#e7dcc8" roughness={0.5} />
      </mesh>
      <mesh position={[0, height + 0.62, 0.05]}>
        <boxGeometry args={[width + 1.1, 0.16, 0.42]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (width / 2 + 0.22), height / 2, 0.05]}>
          <boxGeometry args={[0.32, height, 0.3]} />
          <meshStandardMaterial color="#e7dcc8" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/** Vintage gramophone: walnut plinth, spinning shellac, brass tulip horn. */
export function Gramophone({ spin = 0.6, onDisc }: { spin?: number | React.MutableRefObject<number>; onDisc?: () => void }) {
  const disc = useRef<THREE.Group>(null!);
  const horn = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push(new THREE.Vector2(0.018 + Math.pow(t, 3.2) * 0.3, t * 0.55));
    }
    const g = new THREE.LatheGeometry(pts, 48);
    // tulip petals: ripple the bell's rim
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0.35) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const k = 1 + Math.cos(a * 8) * 0.06 * ((y - 0.35) / 0.2);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const grooves = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d')!;
    x.fillStyle = '#0c0c0e';
    x.fillRect(0, 0, 512, 512);
    for (let r = 70; r < 252; r += 1.6) {
      x.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.05})`;
      x.beginPath();
      x.arc(256, 256, r, 0, Math.PI * 2);
      x.stroke();
    }
    x.fillStyle = '#8b2332';
    x.beginPath();
    x.arc(256, 256, 66, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = '#e8cf9a';
    x.font = 'italic 26px "Playfair Display", serif';
    x.textAlign = 'center';
    x.fillText('The Final', 256, 248);
    x.fillText('Valse', 256, 278);
    x.fillStyle = '#111';
    x.beginPath();
    x.arc(256, 256, 5, 0, Math.PI * 2);
    x.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useFrame((_, dt) => {
    const v = typeof spin === 'number' ? spin : spin.current;
    disc.current.rotation.y -= v * dt * 3.5;
  });
  const brass = <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.22} />;
  return (
    <group>
      <mesh position={[0, 0.07, 0]} castShadow>
        <boxGeometry args={[0.46, 0.14, 0.46]} />
        <meshStandardMaterial map={walnut()} color="#7a4a30" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.142, 0]}>
        <boxGeometry args={[0.47, 0.01, 0.47]} />
        {brass}
      </mesh>
      <group ref={disc} position={[0, 0.155, 0]} onClick={onDisc}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.19, 64]} />
          <meshStandardMaterial map={grooves} roughness={0.25} metalness={0.4} />
        </mesh>
      </group>
      {/* tone arm */}
      <mesh position={[0.18, 0.2, -0.16]}>
        <cylinderGeometry args={[0.012, 0.012, 0.1, 10]} />
        {brass}
      </mesh>
      <mesh position={[0.12, 0.25, -0.08]} rotation={[0.6, 0.7, 0.5]}>
        <cylinderGeometry args={[0.012, 0.016, 0.22, 10]} />
        {brass}
      </mesh>
      {/* horn */}
      <group position={[0.18, 0.25, -0.16]} rotation={[0.2, 0, -0.6]}>
        <mesh geometry={horn}>
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.18} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}
