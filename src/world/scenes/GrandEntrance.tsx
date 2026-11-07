import { MeshReflectorMaterial } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Chandelier, Column, Candle, Halo, Petals } from '../parts/Atmosphere';
import { Curtain, GrandDoor, Gramophone, Plaque } from '../parts/Furnishings';
import { marble, parchment, walnut } from '../textures';
import { navRef, useStore } from '../../lib/store';

/** Ivory boiserie — painted panelling with gilt mouldings, generated once. */
function boiserie() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#d9cdb7';
  x.fillRect(0, 0, 512, 512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, 'rgba(0,0,0,0.25)');
  g.addColorStop(0.5, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.2)');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  const panel = (px: number, py: number, w: number, h: number) => {
    x.strokeStyle = 'rgba(160,120,60,0.9)';
    x.lineWidth = 3;
    x.strokeRect(px, py, w, h);
    x.strokeStyle = 'rgba(255,240,210,0.5)';
    x.lineWidth = 1;
    x.strokeRect(px + 3, py + 3, w - 6, h - 6);
    // rounded inner corners
    x.strokeStyle = 'rgba(160,120,60,0.7)';
    x.lineWidth = 1.5;
    for (const [cx, cy] of [
      [px + 14, py + 14],
      [px + w - 14, py + 14],
      [px + 14, py + h - 14],
      [px + w - 14, py + h - 14],
    ])
      x.strokeRect(cx - 5, cy - 5, 10, 10);
  };
  panel(40, 40, 432, 280);
  panel(40, 360, 432, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Central grand staircase: solid marble steps (no gaps), a carpet runner, brass rods,
 * balusters that stand on each step and meet a rail computed from the same slope. */
function Staircase({ high }: { high: boolean }) {
  const steps = 16;
  const rise = 0.25;
  const run = 0.5;
  const width = 5.6;
  const zTop = -13; // the top step meets the landing here
  const zBottom = -5;
  const rail = useMemo(() => {
    const dz = zBottom - zTop; // positive run, 8 m
    const slope = (steps * rise) / dz;
    const yAt = (z: number) => (zBottom - z) * slope + 1.0; // height rises as z decreases
    return { slope, yAt };
  }, []);
  const marb = useMemo(() => marble('ivory'), []);
  const runner = useMemo(() => marble('nero'), []);
  const balusterX = width / 2 - 0.25;
  const railLen = Math.hypot(steps * run, steps * rise) + 0.2;
  const railAng = Math.atan2(steps * rise, steps * run);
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
            {/* carpet runner on the tread */}
            <mesh position={[0, h + 0.006, zc]}>
              <boxGeometry args={[1.5, 0.012, run * 0.98]} />
              <meshStandardMaterial map={runner} color="#6d1724" roughness={0.9} />
            </mesh>
            {/* brass stair rods at the back of each tread */}
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.9, h + 0.012, zc]} rotation={[0, 0, 0]}>
                <cylinderGeometry args={[0.008, 0.008, 1.0, 6]} />
                <meshStandardMaterial color="#d8b878" metalness={1} roughness={0.25} />
              </mesh>
            ))}
            {/* balusters on the outer edge of each tread, reaching the rail */}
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
      {/* solid stone side panels (stringers) so the staircase has closed sides */}
      {[-1, 1].map((sd) => {
        const run = zBottom - zTop; // 8 m of run
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(run, 0);
        shape.lineTo(run, steps * rise);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
        return (
          <mesh
            key={`str${sd}`}
            geometry={geo}
            position={[sd > 0 ? width / 2 : -width / 2 - 0.22, 0, zBottom]}
            rotation={[0, Math.PI / 2, 0]}
            castShadow={high}
            receiveShadow
          >
            <meshStandardMaterial map={marb} color="#e4d9c4" roughness={0.35} />
          </mesh>
        );
      })}
      {/* handrails follow the exact slope of the steps */}
      {[-1, 1].map((sd) => (
        <mesh
          key={`rail${sd}`}
          position={[sd * balusterX, rail.yAt((zBottom + zTop) / 2) + 0.0, (zBottom + zTop) / 2]}
          rotation={[railAng, 0, 0]}
        >
          <boxGeometry args={[0.13, 0.13, railLen]} />
          <meshStandardMaterial map={walnut()} color="#9a6a40" roughness={0.3} emissive="#2a1606" emissiveIntensity={0.3} />
        </mesh>
      ))}
      {/* landing */}
      <mesh position={[0, 2, -16.1]} receiveShadow>
        <boxGeometry args={[18, 4, 6.2]} />
        <meshStandardMaterial map={marb} color="#e9e0cf" roughness={0.3} />
      </mesh>
      <mesh position={[0, 4.01, -15.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3, 5.4]} />
        <meshStandardMaterial color="#6d1724" roughness={0.9} />
      </mesh>
      {/* newel posts with lamp globes */}
      {[-1, 1].map((sd) => (
        <group key={`n${sd}`} position={[sd * (width / 2 + 0.55), 0, zBottom + 0.5]}>
          <mesh position={[0, 0.7, 0]}>
            <boxGeometry args={[0.36, 1.4, 0.36]} />
            <meshStandardMaterial map={marb} color="#e7dcc8" roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.9, 0]}>
            <cylinderGeometry args={[0.05, 0.08, 1.0, 10]} />
            <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
          </mesh>
          <mesh position={[0, 2.5, 0]}>
            <sphereGeometry args={[0.18, 20, 16]} />
            <meshBasicMaterial color="#ffe0b0" toneMapped={false} />
          </mesh>
          <Halo position={[0, 2.5, 0]} scale={2.0} opacity={0.6} />
          <pointLight position={[0, 2.5, 0.4]} intensity={5} distance={8} color="#ffc27a" />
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
      {/* open guestbook */}
      <group position={[0, 1.2, 0.05]} rotation={[-0.35, 0, 0]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.17, 0.012, 0]} rotation={[0, 0, s * -0.06]}>
            <boxGeometry args={[0.33, 0.02, 0.46]} />
            <meshStandardMaterial map={pages} roughness={0.85} />
          </mesh>
        ))}
        <mesh position={[0, 0.0, 0]}>
          <boxGeometry args={[0.72, 0.012, 0.5]} />
          <meshStandardMaterial color="#5e1420" roughness={0.6} />
        </mesh>
        {/* quill */}
        <mesh position={[0.22, 0.05, 0.05]} rotation={[0.2, 0.5, 1.2]}>
          <coneGeometry args={[0.02, 0.36, 6]} />
          <meshStandardMaterial color="#f3ebdd" roughness={0.8} />
        </mesh>
      </group>
      <Candle position={[0.32, 1.17, -0.18]} height={0.16} intensity={2.2} />
    </group>
  );
}

export default function GrandEntrance() {
  const high = useStore((s) => s.quality) === 'high';
  const floor = useMemo(() => {
    const t = marble('ivory', true).clone();
    t.repeat.set(7, 9);
    t.needsUpdate = true;
    return t;
  }, []);
  const walls = useMemo(() => {
    const t = boiserie();
    t.repeat.set(6, 2);
    return t;
  }, []);
  const go = navRef.go;
  const columnMarble = marble('ivory');

  return (
    <>
      <color attach="background" args={['#0d0a0c']} />
      <fog attach="fog" args={['#120c0e', 18, 55]} />
      <hemisphereLight args={['#ffdcb0', '#2a1014', 0.35]} />
      <ambientLight intensity={0.08} />

      {/* polished checkerboard marble */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -4]} receiveShadow>
        <planeGeometry args={[28, 36]} />
        {high ? (
          <MeshReflectorMaterial map={floor} blur={[400, 120]} resolution={512} mixBlur={1} mixStrength={2.2} roughness={0.35} metalness={0.2} mirror={0.6} color="#ffffff" depthScale={0.2} />
        ) : (
          <meshStandardMaterial map={floor} roughness={0.2} metalness={0.1} />
        )}
      </mesh>
      {/* walls */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 12, 7, -4]} rotation={[0, -s * Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[36, 14]} />
          <meshStandardMaterial map={walls} roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, 7, -19.95]}>
        <planeGeometry args={[24, 14]} />
        <meshStandardMaterial map={walls} roughness={0.7} />
      </mesh>
      {/* coffered ceiling hint */}
      <mesh position={[0, 14, -4]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[24, 36]} />
        <meshStandardMaterial color="#2a1a14" roughness={0.9} />
      </mesh>
      {/* gilt cornice */}
      {[-1, 1].map((s) => (
        <mesh key={`c${s}`} position={[s * 11.85, 12.8, -4]}>
          <boxGeometry args={[0.35, 0.45, 36]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.35} />
        </mesh>
      ))}

      <Staircase high={high} />

      {/* the ballroom doors at the top of the stairs */}
      <GrandDoor position={[0, 4, -19.75]} width={4.4} height={6.4} label="The Grand Ballroom" onSelect={() => go('ballroom')} />
      <Curtain position={[-3.8, 8.0, -19.5]} width={2.4} height={8} gather={1} />
      <Curtain position={[3.8, 8.0, -19.5]} width={2.4} height={8} gather={1} />

      {/* Whispering Walls — left */}
      <GrandDoor position={[-11.9, 0, -4]} rotation={[0, Math.PI / 2, 0]} label="The Whispering Walls" onSelect={() => go('whispers')} />
      <Curtain position={[-11.6, 5.5, -6.3]} rotation={[0, Math.PI / 2, 0]} width={1.6} height={6} />
      <Curtain position={[-11.6, 5.5, -1.7]} rotation={[0, Math.PI / 2, 0]} width={1.6} height={6} />
      <Plaque position={[-11.2, 6.0, -4]} fr="The Whispering Walls" en="The Whispering Walls" onSelect={() => go('whispers')} distanceFactor={11} />

      {/* Memory Atelier — right */}
      <GrandDoor position={[11.9, 0, -4]} rotation={[0, -Math.PI / 2, 0]} label="The Memory Atelier" onSelect={() => go('atelier')} />
      <Curtain position={[11.6, 5.5, -6.3]} rotation={[0, -Math.PI / 2, 0]} width={1.6} height={6} />
      <Curtain position={[11.6, 5.5, -1.7]} rotation={[0, -Math.PI / 2, 0]} width={1.6} height={6} />
      <Plaque position={[11.2, 6.0, -4]} fr="The Memory Atelier" en="Memories & Yearbook" onSelect={() => go('atelier')} distanceFactor={11} />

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
      <Plaque position={[-4.6, 2.35, 1.6]} fr="The Guest List" en="Register · Your Pass" onSelect={() => go('guestlist')} distanceFactor={7} />

      {/* music console with gramophone */}
      <group position={[4.8, 0, 1.8]} rotation={[0, -0.55, 0]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[1.2, 0.9, 0.55]} />
          <meshStandardMaterial map={walnut()} color="#6a3d26" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.91, 0]}>
          <boxGeometry args={[1.26, 0.04, 0.6]} />
          <meshStandardMaterial map={columnMarble} color="#e7dcc8" roughness={0.2} />
        </mesh>
        <group
          position={[0, 0.93, 0]}
          scale={1.25}
          onClick={(e) => {
            e.stopPropagation();
            go('jukebox');
          }}
          onPointerOver={() => (document.body.style.cursor = 'pointer')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <Gramophone spin={0.4} />
        </group>
      </group>
      <Plaque position={[4.8, 2.45, 1.8]} fr="The Music Salon" en="The Jukebox · Requests" onSelect={() => go('jukebox')} distanceFactor={7} />

      {/* colonnade */}
      {[7, 1, -9].flatMap((z) => [-1, 1].map((s) => <Column key={`${s}${z}`} position={[s * 9.4, 0, z]} height={9.5} marbleMap={columnMarble} />))}
      {[-1, 1].map((s) => (
        <Column key={`l${s}`} position={[s * 7.4, 4, -16]} height={6.5} marbleMap={columnMarble} />
      ))}

      <Chandelier position={[0, 10.5, -3]} scale={1.1} lightIntensity={60} />
      <Chandelier position={[0, 10.5, 9]} scale={1.0} lightIntensity={25} tiers={2} />
      {/* wall sconces */}
      {[-1, 1].flatMap((s) =>
        [4, -12].map((z) => (
          <group key={`${s}${z}`} position={[s * 11.8, 5, z]}>
            <Halo position={[-s * 0.2, 0, 0]} scale={1.8} opacity={0.8} />
            <mesh position={[-s * 0.2, 0, 0]}>
              <sphereGeometry args={[0.09, 10, 10]} />
              <meshBasicMaterial color="#ffd9a0" toneMapped={false} />
            </mesh>
          </group>
        )),
      )}
      <Petals count={24} area={[10, 6, 10]} center={[0, 0.5, 2]} color="#a3283a" />
    </>
  );
}
