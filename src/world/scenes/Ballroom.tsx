import { MeshReflectorMaterial } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { Chandelier, Column, Halo, Petals } from '../parts/Atmosphere';
import { Curtain } from '../parts/Furnishings';
import { useFontsReady } from '../parts/Invitation3D';
import { marble, walnut } from '../textures';
import { useStore } from '../../lib/store';
import { useAwards } from '../../lib/awards';
import type { Nominee } from '../../lib/api';
import { chime } from '../../lib/audio';

const STAGE_Z = -16;
const STAGE_H = 1.2;

/** Herringbone parquet for the central dance floor. */
function parquet() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#4a2a18';
  x.fillRect(0, 0, 512, 512);
  for (let row = -2; row < 20; row++)
    for (let col = -2; col < 20; col++) {
      const px = col * 32;
      const py = row * 32 + (col % 2) * 16;
      const tone = 70 + Math.random() * 40;
      x.save();
      x.translate(px, py);
      x.rotate(col % 2 ? Math.PI / 4 : -Math.PI / 4);
      x.fillStyle = `rgb(${tone + 40},${tone},${tone * 0.55})`;
      x.fillRect(0, 0, 44, 14);
      x.strokeStyle = 'rgba(20,10,5,0.6)';
      x.strokeRect(0, 0, 44, 14);
      x.restore();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 5);
  return t;
}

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
          {tex ? <meshStandardMaterial map={tex} roughness={0.6} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.25} /> : <meshStandardMaterial color="#3a0e15" />}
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
        fragmentShader: `varying float vY; varying float vF; void main(){ gl_FragColor = vec4(1.0, 0.86, 0.62, pow(vY, 1.5) * pow(vF, 2.0) * 0.12); }`,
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
          <spotLight ref={(l) => l && (lights.current[i] = l)} position={origins[i]} target={t} angle={0.13} penumbra={0.5} intensity={140} distance={40} decay={1.4} color="#ffe2b0" />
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

export default function Ballroom() {
  const high = useStore((s) => s.quality) === 'high';
  const { polls, nominees, active, highlight, tokenTarget } = useAwards((s) => s);
  const poll = polls.find((p) => p.id === active);
  const onStage = nominees.filter((n) => n.poll_id === active).slice(0, 6);
  const xs = onStage.map((_, i) => (i - (onStage.length - 1) / 2) * 2.4);
  const winnerIdx = poll?.status === 'revealed' ? onStage.findIndex((n) => n.id === poll.winner_id) : -1;
  const tokenIdx = onStage.findIndex((n) => n.id === tokenTarget);
  const focusX = winnerIdx >= 0 ? xs[winnerIdx] : null;

  const floor = useMemo(() => {
    const t = marble('ivory', true).clone();
    t.repeat.set(9, 11);
    t.needsUpdate = true;
    return t;
  }, []);
  const dance = useMemo(parquet, []);
  const wallMarble = marble('rosso');
  const ivory = marble('ivory');

  return (
    <>
      <color attach="background" args={['#1c1014']} />
      <fog attach="fog" args={['#2a161c', 26, 80]} />
      <hemisphereLight args={['#ffd2a0', '#3a1418', 0.9]} />
      <ambientLight intensity={0.06} />

      {/* polished marble floor with a parquet dance floor inlaid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -2]} receiveShadow>
        <planeGeometry args={[34, 44]} />
        {high ? (
          <MeshReflectorMaterial map={floor} blur={[300, 100]} resolution={512} mixBlur={1} mixStrength={2.4} roughness={0.3} metalness={0.2} mirror={0.65} color="#ffffff" depthScale={0.2} />
        ) : (
          <meshStandardMaterial map={floor} roughness={0.2} />
        )}
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -1]}>
        <circleGeometry args={[6.5, 64]} />
        <meshStandardMaterial map={dance} roughness={0.35} metalness={0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, -1]}>
        <ringGeometry args={[6.5, 6.75, 96]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </mesh>

      {/* walls: rosso marble wainscot, ivory panels above */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 15, 2, -2]} rotation={[0, -s * Math.PI / 2, 0]}>
            <planeGeometry args={[44, 4]} />
            <meshStandardMaterial map={wallMarble} roughness={0.25} />
          </mesh>
          <mesh position={[s * 15, 9, -2]} rotation={[0, -s * Math.PI / 2, 0]}>
            <planeGeometry args={[44, 10]} />
            <meshStandardMaterial map={ivory} color="#d8cab2" roughness={0.6} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 7, -21]}>
        <planeGeometry args={[30, 14]} />
        <meshStandardMaterial color="#1a0a0d" roughness={0.9} />
      </mesh>
      <mesh position={[0, 14, -2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 44]} />
        <meshStandardMaterial color="#2a1812" roughness={0.9} />
      </mesh>

      {/* stage */}
      <mesh position={[0, STAGE_H / 2, STAGE_Z - 1]} receiveShadow castShadow>
        <boxGeometry args={[15, STAGE_H, 6]} />
        <meshStandardMaterial map={walnut()} color="#4a2a1a" roughness={0.4} />
      </mesh>
      <mesh position={[0, STAGE_H + 0.02, STAGE_Z - 1]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[15, 6]} />
        <meshStandardMaterial map={dance} roughness={0.3} />
      </mesh>
      <mesh position={[0, STAGE_H - 0.05, STAGE_Z + 2.02]}>
        <boxGeometry args={[15.2, 0.12, 0.08]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </mesh>
      {/* footlights */}
      {Array.from({ length: 13 }).map((_, i) => (
        <Halo key={i} position={[-6 + i, STAGE_H + 0.08, STAGE_Z + 1.9]} scale={0.7} opacity={0.6} />
      ))}
      {/* proscenium curtains */}
      <Curtain position={[0, 7.5, STAGE_Z - 3.8]} width={15} height={12} gather={0} />
      <Curtain position={[-6.2, 7.2, STAGE_Z - 3.2]} width={3.4} height={12} gather={1} />
      <Curtain position={[6.2, 7.2, STAGE_Z - 3.2]} width={3.4} height={12} gather={1} />
      <Curtain position={[0, 12.4, STAGE_Z - 3.0]} width={16} height={2.2} gather={0} />
      {onStage.map((n, i) => (
        <Portrait key={n.id} n={n} position={[xs[i], STAGE_H, STAGE_Z + 0.3]} highlight={highlight === n.id} winner={i === winnerIdx} />
      ))}

      {/* central award pedestal */}
      <group position={[-6.5, 0, -6]}>
        <mesh position={[0, 0.55, 0]} castShadow>
          <cylinderGeometry args={[0.5, 0.6, 1.1, 32]} />
          <meshStandardMaterial map={marble('nero')} roughness={0.15} />
        </mesh>
        <mesh position={[0, 1.12, 0]}>
          <cylinderGeometry args={[0.62, 0.62, 0.06, 32]} />
          <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
        </mesh>
        <group position={[0, 1.16, 0]} scale={1.4}>
          <Trophy />
        </group>
      </group>

      {/* colonnade */}
      {[10, 4, -2, -8].flatMap((z) => [-1, 1].map((s) => <Column key={`${s}${z}`} position={[s * 12.5, 0, z]} height={10} radius={0.5} marbleMap={ivory} />))}

      <Chandelier position={[0, 12.2, -4]} scale={2.1} lightIntensity={110} tiers={3} />
      <Chandelier position={[0, 12.4, 9]} scale={1.3} lightIntensity={35} tiers={2} />
      <Chandelier position={[0, 11.8, -11]} scale={1.3} lightIntensity={35} tiers={2} />

      {/* architectural detail: gilt cornices, wall panels with pilasters, coffered ceiling beams */}
      {[-1, 1].map((sd) => (
        <group key={`arch${sd}`}>
          {/* cornice where wall meets ceiling */}
          <mesh position={[sd * 14.7, 13.6, -2]} rotation={[0, -sd * (Math.PI / 2), 0]}>
            <boxGeometry args={[44, 0.6, 0.9]} />
            <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
          </mesh>
          <mesh position={[sd * 14.2, 12.9, -2]} rotation={[0, -sd * (Math.PI / 2), 0]}>
            <boxGeometry args={[44, 0.25, 1.5]} />
            <meshStandardMaterial color="#e6dccb" roughness={0.5} />
          </mesh>
          {/* framed panels with gilt mouldings between the columns */}
          {[-8, -2, 4, 10].map((z) => (
            <group key={z} position={[sd * 14.8, 7.2, z]} rotation={[0, -sd * (Math.PI / 2), 0]}>
              <mesh>
                <boxGeometry args={[0.1, 4.2, 3.6]} />
                <meshStandardMaterial color="#d8c8a6" roughness={0.6} />
              </mesh>
              {[
                [0, 2.0, 1.66, 0.14, 0.14],
                [0, -2.0, 1.66, 0.14, 0.14],
                [0, 0, 1.66, 0.14, 0.14],
              ].map(([x, y, z2], i) => (
                <mesh key={i} position={[0.07, y, z2]}>
                  <boxGeometry args={[0.04, 0.1, 0.1]} />
                  <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
                </mesh>
              ))}
              <mesh position={[0.06, 2.02, 0]}>
                <boxGeometry args={[0.05, 0.08, 3.6]} />
                <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
              </mesh>
              <mesh position={[0.06, -2.02, 0]}>
                <boxGeometry args={[0.05, 0.08, 3.6]} />
                <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.25} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* coffered ceiling: gilt beams across the room */}
      {[-14, -6, 2, 10].map((z) => (
        <mesh key={z} position={[0, 13.2, z]}>
          <boxGeometry args={[30, 0.35, 0.5]} />
          <meshStandardMaterial color="#2a1812" roughness={0.8} />
        </mesh>
      ))}
      {[-10, 0, 10].map((x) => (
        <mesh key={x} position={[x, 13.2, -2]}>
          <boxGeometry args={[0.5, 0.35, 44]} />
          <meshStandardMaterial color="#2a1812" roughness={0.8} />
        </mesh>
      ))}
      {/* gold border around the dance floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, -1]}>
        <ringGeometry args={[6.85, 7.0, 96]} />
        <meshStandardMaterial color="#e2c58e" metalness={1} roughness={0.25} />
      </mesh>
      <Spotlights focusX={focusX} />
      <GoldToken targetX={tokenIdx >= 0 ? xs[tokenIdx] : null} />
      <Petals count={winnerIdx >= 0 ? 120 : 30} area={[16, 10, 16]} center={[0, 1, -6]} color="#a3283a" />
    </>
  );
}

