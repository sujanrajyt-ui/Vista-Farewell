import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { damask, parchment, textTexture } from '../textures';
import { store, useStore } from '../../lib/store';
import { chime, crack, rustle } from '../../lib/audio';
import { rigTo } from '../rig';

const W = 0.3;
const Hh = 0.21;

export function useFontsReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(
      ['600 40px "Playfair Display"', 'italic 40px "Cormorant Garamond"', '40px "Pinyon Script"', '500 20px "DM Sans"', '40px Caveat'].map((f) =>
        document.fonts.load(f).catch(() => null),
      ),
    ).then(() => setReady(true));
  }, []);
  return ready;
}

/** Poured wax seal: colour map + height (bump) map drawn from the same design. */
function sealTextures() {
  const draw = (x: CanvasRenderingContext2D, height: boolean) => {
    const C = (col: string, hv: number) => (height ? `rgb(${hv},${hv},${hv})` : col);
    const g = x.createRadialGradient(108, 96, 6, 128, 128, 128);
    g.addColorStop(0, height ? '#d0d0d0' : '#b0303f');
    g.addColorStop(0.55, height ? '#a8a8a8' : '#86202f');
    g.addColorStop(1, height ? '#404040' : '#4a0b15');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = C('#7a1a28', 70);
    x.beginPath();
    x.arc(128, 128, 84, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = C('rgba(255,190,175,0.35)', 200);
    x.lineWidth = 5;
    x.beginPath();
    x.arc(128, 128, 86, 0, Math.PI * 2);
    x.stroke();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      x.save();
      x.translate(128 + Math.cos(a) * 72, 128 + Math.sin(a) * 72);
      x.rotate(a + Math.PI / 2);
      x.fillStyle = C('#9a2a3a', 170);
      x.beginPath();
      x.ellipse(0, 0, 3, 7, 0.5, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
    x.font = 'italic 600 112px "Playfair Display", Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    if (!height) {
      x.fillStyle = 'rgba(25,0,6,0.75)';
      x.fillText('W', 131, 137);
      x.fillStyle = 'rgba(255,205,190,0.5)';
      x.fillText('W', 125, 131);
    }
    x.fillStyle = C('#94242f', 235);
    x.fillText('W', 128, 134);
    for (let i = 0; i < 70; i++) {
      x.fillStyle = C(`rgba(255,200,190,${Math.random() * 0.15})`, Math.floor(150 + Math.random() * 60));
      x.beginPath();
      x.arc(Math.random() * 256, Math.random() * 256, Math.random() * 1.6, 0, Math.PI * 2);
      x.fill();
    }
  };
  const mk = (h: boolean) => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    draw(c.getContext('2d')!, h);
    const t = new THREE.CanvasTexture(c);
    if (!h) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(false), bump: mk(true) };
}

function frontPanelTexture() {
  const base = parchment(4, '#efe3cb').image as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 420;
  const x = c.getContext('2d')!;
  x.drawImage(base, 0, 0, 600, 420);
  // side folds — subtle diagonal creases meeting toward the centre
  x.strokeStyle = 'rgba(120,90,50,0.28)';
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(0, 420);
  x.lineTo(300, 200);
  x.lineTo(600, 420);
  x.stroke();
  const sh = x.createLinearGradient(0, 200, 0, 420);
  sh.addColorStop(0, 'rgba(90,60,30,0.10)');
  sh.addColorStop(1, 'rgba(90,60,30,0)');
  x.fillStyle = sh;
  x.beginPath();
  x.moveTo(0, 420);
  x.lineTo(300, 200);
  x.lineTo(600, 420);
  x.fill();
  // handwritten address in the corner
  x.font = '30px "Pinyon Script", cursive';
  x.fillStyle = 'rgba(60,30,25,0.75)';
  x.fillText('à la Promotion', 34, 372);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cardTexture() {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 760;
  const x = c.getContext('2d')!;
  x.drawImage(parchment(8, '#f6efe1').image as HTMLCanvasElement, 0, 0, 1080, 760);
  // gilt deckle border
  x.strokeStyle = '#b38a4a';
  x.lineWidth = 6;
  x.strokeRect(34, 34, 1012, 692);
  x.lineWidth = 1.5;
  x.strokeRect(50, 50, 980, 660);
  // corner flourishes
  const corner = (cx: number, cy: number, sx: number, sy: number) => {
    x.save();
    x.translate(cx, cy);
    x.scale(sx, sy);
    x.strokeStyle = '#b38a4a';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(0, 60);
    x.bezierCurveTo(0, 20, 20, 0, 60, 0);
    x.moveTo(12, 70);
    x.bezierCurveTo(14, 30, 30, 14, 70, 12);
    x.stroke();
    x.beginPath();
    x.arc(22, 22, 6, 0, Math.PI * 2);
    x.fillStyle = '#b38a4a';
    x.fill();
    x.restore();
  };
  corner(62, 62, 1, 1);
  corner(1018, 62, -1, 1);
  corner(62, 698, 1, -1);
  corner(1018, 698, -1, -1);
  const center = (t: string, font: string, color: string, y: number, ls = 0) => {
    x.font = font;
    x.fillStyle = color;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    (x as any).letterSpacing = `${ls}px`;
    x.fillText(t, 540, y);
  };
  center('Vous êtes cordialement invité·e', 'italic 40px "Cormorant Garamond", serif', '#6b4a3a', 150);
  center('THE LAST WALTZ', '600 108px "Playfair Display", serif', '#5e1420', 300, 10);
  x.strokeStyle = '#b38a4a';
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(330, 380);
  x.lineTo(500, 380);
  x.moveTo(580, 380);
  x.lineTo(750, 380);
  x.stroke();
  x.beginPath();
  x.arc(540, 380, 7, 0, Math.PI * 2);
  x.fillStyle = '#b38a4a';
  x.fill();
  center('Une Nuit à Paris', '86px "Pinyon Script", cursive', '#2a1d1a', 470);
  center('LE DERNIER BAL DE LA PROMOTION', '500 22px "DM Sans", sans-serif', '#8a6a48', 600, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Where the invitation stands, and how the camera frames the opened card. */
export const INVITE_POS: [number, number, number] = [0.5, 1.035, 6.25];
export const INVITE_SCALE = 1.25;
export function inviteFocus() {
  const narrow = window.innerWidth < window.innerHeight;
  const d = narrow ? 1.05 : 0.8;
  const cy = INVITE_POS[1] + 0.205 * INVITE_SCALE;
  const cz = INVITE_POS[2] - 0.03 * INVITE_SCALE;
  return {
    pos: [INVITE_POS[0], cy + 0.03, cz + d] as [number, number, number],
    target: [INVITE_POS[0], cy - (narrow ? 0.07 : 0.05), cz] as [number, number, number],
    fov: 40,
  };
}

export function Invitation3D({ position }: { position: [number, number, number] }) {
  const fontsReady = useFontsReady();
  const open = useStore((s) => s.invitationOpen);
  const root = useRef<THREE.Group>(null!);
  const tiltRef = useRef<THREE.Group>(null!);
  const flap = useRef<THREE.Group>(null!);
  const card = useRef<THREE.Group>(null!);
  const sealL = useRef<THREE.Mesh>(null!);
  const sealR = useRef<THREE.Mesh>(null!);
  const hover = useRef(false);
  const local = useRef(new THREE.Vector2());
  const played = useRef(false);

  const tex = useMemo(() => {
    if (!fontsReady) return null;
    return { front: frontPanelTexture(), card: cardTexture(), seal: sealTextures(), paper: parchment(2, '#ebdcc0'), liner: damask('#5a1420') };
  }, [fontsReady]);

  const sealMaterial = useMemo(
    () =>
      tex &&
      new THREE.MeshPhysicalMaterial({
        map: tex.seal.map,
        bumpMap: tex.seal.bump,
        bumpScale: 2.2,
        sheen: 0.4,
        sheenColor: new THREE.Color('#ff9a8a'),
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.15,
        emissive: new THREE.Color('#ff6a50'),
        emissiveIntensity: 0.08,
      }),
    [tex],
  );
  const sealMat = { current: sealMaterial };

  // the near panel bows very slightly, as stiff card stock does
  const bowed = useMemo(() => {
    const g = new THREE.PlaneGeometry(W, Hh, 16, 8);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (W / 2);
      const y = p.getY(i) / (Hh / 2);
      p.setZ(i, (1 - x * x) * 0.0016 + (1 - y * y) * 0.0008);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const shards = useRef<THREE.Group>(null!);

  const flapGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-W / 2, 0);
    s.lineTo(W / 2, 0);
    s.quadraticCurveTo(0.01, -0.11, 0, -0.122);
    s.quadraticCurveTo(-0.01, -0.11, -W / 2, 0);
    const g = new THREE.ShapeGeometry(s, 24);
    // planar UVs
    const p = g.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([(p.getX(i) + W / 2) / W, 1 + p.getY(i) / 0.21], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }, []);

  const sealGeos = useMemo(() => {
    const mk = (start: number) => {
      const g = new THREE.CylinderGeometry(0.03, 0.033, 0.007, 48, 1, false, start, Math.PI);
      // irregular poured-wax rim
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const a = Math.atan2(z, x);
        const r = Math.hypot(x, z);
        if (r > 0.024) {
          const k = 1 + Math.sin(a * 7) * 0.06 + Math.sin(a * 13 + 1) * 0.04;
          p.setX(i, x * k);
          p.setZ(i, z * k);
        }
      }
      g.computeVertexNormals();
      return g;
    };
    return [mk(0), mk(Math.PI)];
  }, []);

  // hover / idle motion
  useFrame(({ clock }, dt) => {
    if (!tiltRef.current) return;
    const t = clock.elapsedTime;
    const k = 1 - Math.pow(0.001, dt);
    const h = hover.current && !open ? 1 : 0;
    tiltRef.current.position.y += ((h ? 0.012 : Math.sin(t * 1.3) * 0.002) - tiltRef.current.position.y) * k;
    tiltRef.current.rotation.y += ((h ? local.current.x * 0.25 : Math.sin(t * 0.5) * 0.03) - tiltRef.current.rotation.y) * k;
    tiltRef.current.rotation.x += ((h ? -local.current.y * 0.18 : 0) - tiltRef.current.rotation.x) * k;
    if (sealMat.current) {
      const target = h ? 0.55 + Math.sin(t * 6) * 0.15 : 0.08;
      sealMat.current.emissiveIntensity += (target - sealMat.current.emissiveIntensity) * k;
    }
  });

  // the opening choreography
  useEffect(() => {
    if (!open || played.current || !flap.current) return;
    played.current = true;
    document.body.style.cursor = '';
    const fast = store.get().reducedMotion;
    const tl = gsap.timeline({ defaults: { ease: 'power3.inOut' } });
    if (fast) {
      sealL.current.visible = sealR.current.visible = false;
      flap.current.rotation.x = -Math.PI;
      card.current.position.set(0, 0.2, 0.05);
      card.current.rotation.x = 0.38;
      rigTo(inviteFocus(), 0.3);
      return;
    }
    tl.call(() => crack())
      .set(shards.current, { visible: true }, 0)
      .add(() => {
        shards.current.children.forEach((c) => {
          gsap.to(c.position, { x: c.position.x + (Math.random() - 0.5) * 0.12, y: -0.25 - Math.random() * 0.1, z: 0.04 + Math.random() * 0.06, duration: 0.8 + Math.random() * 0.4, ease: 'power2.in' });
          gsap.to(c.rotation, { x: Math.random() * 8, y: Math.random() * 8, duration: 1 });
        });
      }, 0)
      .set(shards.current, { visible: false }, 1.4)
      .to(sealL.current.position, { x: -0.06, y: -0.2, z: 0.05, duration: 0.9, ease: 'power2.in' }, 0)
      .to(sealL.current.rotation, { z: 1.4, x: 0.9, duration: 0.9, ease: 'power2.in' }, 0)
      .to(sealR.current.position, { x: 0.07, y: -0.22, z: 0.04, duration: 0.95, ease: 'power2.in' }, 0.04)
      .to(sealR.current.rotation, { z: -1.6, x: 1.1, duration: 0.95, ease: 'power2.in' }, 0.04)
      .set([sealL.current, sealR.current], { visible: false }, 1.0)
      .call(() => rustle(0.5), [], 0.35)
      .to(flap.current.rotation, { x: -Math.PI, duration: 1.1, ease: 'power2.inOut' }, 0.35)
      .call(() => {
        rigTo(inviteFocus(), 2.6, 'power2.inOut');
      }, [], 0.6)
      .call(() => rustle(0.7), [], 1.3)
      .to(card.current.position, { y: 0.2, duration: 1.4, ease: 'power2.out' }, 1.3)
      .to(card.current.position, { z: 0.05, duration: 0.9 }, 2.5)
      .to(card.current.rotation, { x: 0.38, duration: 0.9 }, 2.5)
      .call(() => chime(0.75), [], 2.7);
    return () => {
      tl.kill();
    };
  }, [open]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!root.current) return;
    const p = root.current.worldToLocal(e.point.clone());
    local.current.set(THREE.MathUtils.clamp(p.x / (W / 2), -1, 1), THREE.MathUtils.clamp(p.y / (Hh / 2), -1, 1));
  };

  if (!tex) return null;

  return (
    <group ref={root} position={position} rotation={[-0.38, 0, 0]} scale={INVITE_SCALE}>
      {/* brass easel */}
      <mesh position={[0, -0.095, -0.03]} rotation={[0.38, 0, 0]}>
        <boxGeometry args={[0.26, 0.012, 0.03]} />
        <meshStandardMaterial color="#b8914f" metalness={1} roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.03, -0.06]} rotation={[0.9, 0, 0]}>
        <cylinderGeometry args={[0.004, 0.004, 0.2, 8]} />
        <meshStandardMaterial color="#b8914f" metalness={1} roughness={0.3} />
      </mesh>

      <group
        ref={tiltRef}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (open) return;
          hover.current = true;
          document.body.style.cursor = 'pointer';
          store.set({ hoverLabel: 'Ouvrir l’invitation' });
          chime(1);
        }}
        onPointerOut={() => {
          hover.current = false;
          document.body.style.cursor = '';
          store.set({ hoverLabel: null });
        }}
        onPointerMove={onMove}
        onClick={(e) => {
          e.stopPropagation();
          if (!store.get().invitationOpen) store.set({ invitationOpen: true, hoverLabel: null });
        }}
      >
        {/* far panel (address side) */}
        <mesh position={[0, 0, -0.0045]} castShadow receiveShadow>
          <boxGeometry args={[W, Hh, 0.003]} />
          <meshPhysicalMaterial map={tex.paper} roughness={0.92} sheen={0.6} sheenColor="#fff4dc" sheenRoughness={0.8} />
        </mesh>
        {/* the invitation card */}
        <group ref={card}>
          <mesh>
            <planeGeometry args={[0.27, 0.19]} />
            <meshStandardMaterial map={tex.card} roughness={0.7} emissive="#ffffff" emissiveMap={tex.card} emissiveIntensity={0.12} />
          </mesh>
        </group>
        {/* near panel with folds */}
        <mesh position={[0, 0, 0.003]} castShadow receiveShadow geometry={bowed}>
          <meshPhysicalMaterial map={tex.front} roughness={0.9} sheen={0.6} sheenColor="#fff4dc" sheenRoughness={0.8} />
        </mesh>
        {/* paper edges: the envelope has real thickness */}
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[(sd * W) / 2, 0, -0.0005]}>
            <boxGeometry args={[0.0015, Hh, 0.0075]} />
            <meshStandardMaterial color="#d9c8a6" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, -Hh / 2, -0.0005]}>
          <boxGeometry args={[W, 0.0015, 0.0075]} />
          <meshStandardMaterial color="#d9c8a6" roughness={0.9} />
        </mesh>
        {/* flap, hinged on the far panel's top edge */}
        <group ref={flap} position={[0, Hh / 2, -0.003]}>
          <mesh geometry={flapGeo} position={[0, 0, 0.0075]} castShadow>
            <meshPhysicalMaterial map={tex.paper} roughness={0.9} sheen={0.6} sheenColor="#fff4dc" side={THREE.FrontSide} />
          </mesh>
          <mesh geometry={flapGeo} position={[0, 0, 0.0072]}>
            <meshStandardMaterial map={tex.liner} roughness={0.7} side={THREE.BackSide} />
          </mesh>
        </group>
        {/* wax crumbs released when the seal cracks */}
        <group ref={shards} position={[0, Hh / 2 - 0.118, 0.012]} visible={false}>
          {Array.from({ length: 7 }).map((_, i) => (
            <mesh key={i} position={[Math.cos(i) * 0.01, Math.sin(i * 2) * 0.01, 0]} rotation={[i, i * 2, i * 3]} material={sealMaterial ?? undefined}>
              <tetrahedronGeometry args={[0.004 + (i % 3) * 0.0015, 0]} />
            </mesh>
          ))}
        </group>
        {/* wax seal — two halves that crack apart */}
        <group position={[0, Hh / 2 - 0.118, 0.011]} rotation={[Math.PI / 2, 0, 0]}>
          {sealGeos.map((g, i) => (
            <mesh key={i} ref={i === 0 ? sealL : sealR} geometry={g} material={sealMaterial ?? undefined} castShadow>
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}
