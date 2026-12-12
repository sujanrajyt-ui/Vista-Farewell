// Shared surfaces for the mansion's rooms (vestibule and ballroom): cream limestone,
// coffered ceilings and a warm reflection environment, so every room reads as one house.
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { store } from '../lib/store';

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function tex(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** Cream limestone in fine ashlar courses: 512 px = 3.2 m of wall. */
export function creamStone() {
  const [c, x] = canvas(512, 512);
  const r = rng(12);
  x.fillStyle = '#cdbfa3';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${r() > 0.5 ? '255,248,230' : '150,130,100'},${r() * 0.05})`;
    x.beginPath();
    x.ellipse(r() * 512, r() * 512, 10 + r() * 50, 4 + r() * 18, r() * 3, 0, Math.PI * 2);
    x.fill();
  }
  x.strokeStyle = 'rgba(120,100,75,0.22)';
  x.lineWidth = 1.2;
  const course = 102.4; // 0.64 m
  for (let y = 0; y < 512; y += course) {
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(512, y);
    x.stroke();
    const off = Math.round(y / course) % 2 ? 128 : 0;
    for (let px = off; px < 512; px += 256) {
      x.beginPath();
      x.moveTo(px, y);
      x.lineTo(px, y + course);
      x.stroke();
    }
  }
  const img = x.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 7;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** Salon walls for the evening rooms: deep plum silk in quiet tone-on-tone stripes, so the ivory
 * joinery, gilt frames and lamplight stand out against it. 512 px = 3.2 m of wall. */
export function salonWall(base = '#43323f') {
  const [c, x] = canvas(512, 512);
  const r = rng(31);
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  // tone-on-tone stripes, 0.4 m apart
  for (let px = 0; px < 512; px += 64) {
    x.fillStyle = 'rgba(255,232,220,0.035)';
    x.fillRect(px, 0, 32, 512);
  }
  // the faintest weave, so the colour isn't dead flat up close
  const img = x.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 5;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** Coffered ceiling: 512 px = one 4 m coffer with a gilt rosette. */
export function coffers(repeat: [number, number]) {
  const [c, x] = canvas(512, 512);
  x.fillStyle = '#f1e8d8';
  x.fillRect(0, 0, 512, 512);
  const inset = 64;
  const g = x.createLinearGradient(inset, inset, 512 - inset, 512 - inset);
  g.addColorStop(0, '#dccfb8');
  g.addColorStop(1, '#e8decb');
  x.fillStyle = g;
  x.fillRect(inset, inset, 512 - inset * 2, 512 - inset * 2);
  x.strokeStyle = 'rgba(80,60,35,0.45)';
  x.lineWidth = 6;
  x.strokeRect(inset, inset, 512 - inset * 2, 512 - inset * 2);
  x.strokeStyle = '#b8924e';
  x.lineWidth = 4;
  x.strokeRect(inset + 22, inset + 22, 512 - (inset + 22) * 2, 512 - (inset + 22) * 2);
  x.fillStyle = '#b8924e';
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    x.beginPath();
    x.ellipse(256 + Math.cos(a) * 26, 256 + Math.sin(a) * 26, 22, 9, a, 0, Math.PI * 2);
    x.fill();
  }
  x.beginPath();
  x.arc(256, 256, 14, 0, Math.PI * 2);
  x.fill();
  return tex(c, repeat);
}

/* ───────────── a warm environment so gilt reads as gold, not grey ───────────── */

// Built once and shared by every room. It used to be rebuilt per room (seconds on a phone), so
// phones skipped it and their gold read grey — the whole vestibule looked flat and broken. One
// generation behind the loader now covers the street, the hall, the ballroom and the wall.
let warmEnvTex: THREE.Texture | null = null;

export function useWarmEnvironment(intensity = 0.3) {
  const { gl, scene } = useThree();
  useEffect(() => {
    // phones still skip it if the guest picked the light preset themselves
    if (store.get().quality !== 'high') return;
    if (!warmEnvTex) {
      const env = new THREE.Scene();
      env.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: '#2a1a12', side: THREE.BackSide })));
      const lamp = (pos: [number, number, number], size: [number, number], color: string, k: number) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
        m.position.set(...pos);
        m.lookAt(0, 0, 0);
        env.add(m);
      };
      lamp([0, 4.9, 0], [3.5, 3.5], '#ffd9a0', 4); // the chandelier
      lamp([4.9, 1, 0], [2, 5], '#ffdcbc', 1.2);
      lamp([-4.9, 1.5, 1], [2, 5], '#ffe4c8', 1.0);
      lamp([0, 1, -4.9], [7, 2.5], '#ffe0b0', 1.1);
      lamp([0, -4.9, 0], [8, 8], '#6a4a38', 0.6); // light off the cream floor
      const pm = new THREE.PMREMGenerator(gl);
      const rt = pm.fromScene(env, 0.03);
      pm.dispose();
      warmEnvTex = rt.texture; // the render target stays alive on purpose: it owns this texture
      env.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    scene.environment = warmEnvTex;
    (scene as any).environmentIntensity = intensity;
    return () => {
      if (scene.environment === warmEnvTex) scene.environment = null;
      (scene as any).environmentIntensity = 1;
    };
  }, [gl, scene, intensity]);
}

