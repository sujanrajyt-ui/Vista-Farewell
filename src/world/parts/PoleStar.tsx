// The pole star: one bright star in the sky over the Paris street with the guest's own first name
// beside it. Each guest sees only their own (read from their own pass), so no name is ever public.
// Tap it and it shimmers. Unregistered visitors see no star.
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { api, guestToken } from '../../lib/api';
import { navRef } from '../../lib/store';

const EYE = new THREE.Vector3(0, 1.5, 8);
const DEG = Math.PI / 180;
// just right of the FAREWELL letters, in sky checked clear from the guests' seat, and low enough
// (17.5° up) to be on screen without looking up, on computers and phones
const AZ = 4;
const EL = 17.5;
const DIST = 200;

/** First name and last initial, the same gentle form used everywhere names are shown. */
function shortName(full: string) {
  const parts = full.trim().replace(/\s+/g, ' ').split(' ');
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : first;
}

export function PoleStar() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!guestToken.get()) return;
    let alive = true;
    Promise.all([api.myPass(), document.fonts?.load('600 64px Caveat').catch(() => [])])
      .then(([p]) => alive && /[a-z]/i.test(p.full_name) && setName(shortName(p.full_name)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // the first time a guest sees the street, point them at their star
  useEffect(() => {
    if (!name) return;
    try {
      if (sessionStorage.getItem('lw:polestar-hint')) return;
      sessionStorage.setItem('lw:polestar-hint', '1');
    } catch {
      return;
    }
    const t = window.setTimeout(() => navRef.notify(`✨ See the bright star above the street? That one's yours, ${name}`), 7000);
    return () => clearTimeout(t);
  }, [name]);

  if (!name) return null;
  return <Star name={name} />;
}

function Star({ name }: { name: string }) {
  const glow = useRef<THREE.Sprite>(null);
  const label = useRef<THREE.Sprite>(null);
  const tapped = useRef(0);

  const pos = useMemo(() => {
    const a = AZ * DEG;
    const e = EL * DEG;
    return new THREE.Vector3(EYE.x + Math.sin(a) * Math.cos(e) * DIST, EYE.y + Math.sin(e) * DIST, EYE.z - Math.cos(a) * Math.cos(e) * DIST);
  }, []);
  const unit = Math.tan(1 * DEG) * DIST; // one degree, in world units at the star's distance

  const textures = useMemo(() => {
    // the star: a soft halo with four long rays and four short ones
    const s = document.createElement('canvas');
    s.width = s.height = 256;
    const g = s.getContext('2d')!;
    const halo = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    halo.addColorStop(0, 'rgba(255,250,235,1)');
    halo.addColorStop(0.12, 'rgba(255,236,190,.9)');
    halo.addColorStop(0.35, 'rgba(255,205,140,.25)');
    halo.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 256, 256);
    const ray = (angle: number, len: number, width: number) => {
      g.save();
      g.translate(128, 128);
      g.rotate(angle);
      const grad = g.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, 'rgba(255,248,230,.95)');
      grad.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, -width);
      g.lineTo(len, 0);
      g.lineTo(0, width);
      g.closePath();
      g.fill();
      g.restore();
    };
    for (let i = 0; i < 4; i++) ray((i * Math.PI) / 2, 127, 6);
    for (let i = 0; i < 4; i++) ray(Math.PI / 4 + (i * Math.PI) / 2, 70, 3.5);
    // a bright core
    g.fillStyle = 'rgba(255,255,250,1)';
    g.beginPath();
    g.arc(128, 128, 9, 0, Math.PI * 2);
    g.fill();
    const star = new THREE.CanvasTexture(s);
    star.colorSpace = THREE.SRGBColorSpace;

    // the name, handwritten in warm gold
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.font = '700 72px Caveat, "Comic Sans MS", cursive';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineWidth = 10;
    x.strokeStyle = 'rgba(30,14,40,.55)';
    x.strokeText(name, 256, 64);
    x.shadowColor = 'rgba(255,200,120,.9)';
    x.shadowBlur = 16;
    x.fillStyle = '#ffe2a0';
    x.fillText(name, 256, 64);
    const text = new THREE.CanvasTexture(c);
    text.colorSpace = THREE.SRGBColorSpace;
    return { star, text };
  }, [name]);
  useEffect(() => () => (textures.star.dispose(), textures.text.dispose()), [textures]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const since = (performance.now() - tapped.current) / 1400;
    const pop = since > 0 && since < 1 ? Math.sin(since * Math.PI) : 0;
    const breathe = 1 + 0.08 * Math.sin(t * 1.8) + 0.05 * Math.sin(t * 5.3);
    if (glow.current) {
      glow.current.scale.setScalar(unit * 5.5 * breathe * (1 + pop * 0.6));
      glow.current.material.rotation = Math.sin(t * 0.4) * 0.12;
    }
    if (label.current) (label.current.material as THREE.SpriteMaterial).opacity = 0.85 + 0.15 * Math.sin(t * 1.2) + pop * 0.3;
  });

  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    tapped.current = performance.now();
    navRef.notify(`✨ Your pole star, ${name}, shining over the ball on the 28th.`);
  };

  return (
    <group position={pos}>
      <sprite ref={glow} onClick={tap} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
        <spriteMaterial map={textures.star} transparent depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      <sprite ref={label} position={[0, -unit * 2.7, 0]} scale={[unit * 7, unit * 1.75, 1]} onClick={tap}>
        <spriteMaterial map={textures.text} transparent depthWrite={false} fog={false} toneMapped={false} />
      </sprite>
    </group>
  );
}
