// The Gallery of a Thousand Goodbyes: the vestibule's dressing.
// Gilt frames (real batch photographs when the organizers have added them, Parisian
// artwork otherwise), arched mirrors, sconces, dimensional gold lettering, engraved
// inscriptions, rose arrangements and the Whisper Wall's notice board.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import boldJson from '../fonts/vestibule-bold.json';
import regularJson from '../fonts/vestibule-regular.json';
import { glow, velvet, walnut } from '../textures';
import { artworkTexture, artwork } from '../paintings';
import { Candle, Halo } from './Atmosphere';
import { WHISPER_CATEGORIES } from '../../lib/api';
import { store, useStore } from '../../lib/store';

/* ───────────── shared materials (one instance each, so MergeStatic can batch them) ───────────── */

let _mats: ReturnType<typeof makeMats> | null = null;
function makeMats() {
  return {
    gilt: new THREE.MeshStandardMaterial({ color: '#c79a52', metalness: 0.85, roughness: 0.34 }),
    giltDark: new THREE.MeshStandardMaterial({ color: '#8f6a33', metalness: 0.8, roughness: 0.45 }),
    brass: new THREE.MeshStandardMaterial({ color: '#d2ac6a', metalness: 0.9, roughness: 0.28 }),
    paint: new THREE.MeshStandardMaterial({ color: '#e0d4bc', roughness: 0.8 }),
    paintShadow: new THREE.MeshStandardMaterial({ color: '#cbbc9f', roughness: 0.8 }),
    letter: new THREE.MeshStandardMaterial({ color: '#c6964e', metalness: 0.62, roughness: 0.3, emissive: new THREE.Color('#6a3f12'), emissiveIntensity: 0 }),
    flame: new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false }),
    wax: new THREE.MeshStandardMaterial({ color: '#f4ecdc', roughness: 0.6, emissive: new THREE.Color('#ffb070'), emissiveIntensity: 0.12 }),
  };
}
export const mats = () => (_mats ??= makeMats());

/* ───────────── contact shadows ───────────── */

/** The soft dark where an object meets the floor (ambient occlusion, baked into one texture). */
const contactTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.7)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    t = new THREE.CanvasTexture(c);
    return t;
  };
})();
export function ContactShadow({ position, radius = 0.5, opacity = 0.8 }: { position: [number, number, number]; radius?: number; opacity?: number }) {
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} userData={{ noMerge: true }}>
      <planeGeometry args={[radius * 2, radius * 2]} />
      <meshBasicMaterial map={contactTex()} transparent opacity={opacity} depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

/* ───────────── arrival: lights come up one after another ───────────── */

/** 0 → 1 smoothly, `delay` seconds after the component first renders. */
function useRamp(delay: number, dur = 2.4) {
  const t0 = useRef<number | null>(null);
  const done = useRef(false);
  return (clock: THREE.Clock) => {
    if (done.current) return 1;
    if (t0.current === null) t0.current = clock.elapsedTime;
    const t = Math.min(1, Math.max(0, (clock.elapsedTime - t0.current - delay) / dur));
    if (t >= 1) done.current = true;
    return t * t * (3 - 2 * t);
  };
}

/** Warm light falling from a picture lamp: brightest at the top, gone by the bottom. */
const washTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    // the cone a picture light throws down a painting: brightest just under the lamp, fading down
    // and to the sides, and to nothing at every edge (the old gradient ran past the canvas and showed
    // as a pale rectangle around each frame)
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const x = c.getContext('2d')!;
    x.save();
    x.translate(128, 70);
    x.scale(1, 3.4);
    const g = x.createRadialGradient(0, 0, 4, 0, 0, 120);
    g.addColorStop(0, 'rgba(255,214,150,1)');
    g.addColorStop(0.4, 'rgba(255,198,124,0.45)');
    g.addColorStop(1, 'rgba(255,190,110,0)');
    x.fillStyle = g;
    x.fillRect(-128, -70 / 3.4, 256, 512 / 3.4);
    x.restore();
    // and the top fades in under the lamp instead of starting on a hard line
    x.globalCompositeOperation = 'destination-in';
    const top = x.createLinearGradient(0, 0, 0, 60);
    top.addColorStop(0, 'rgba(0,0,0,0)');
    top.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = top;
    x.fillRect(0, 0, 256, 512);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

export function Wash({ width, height, opacity = 0.32, delay = 0.6, position }: { width: number; height: number; opacity?: number; delay?: number; position: [number, number, number] }) {
  const m = useRef<THREE.MeshBasicMaterial>(null!);
  const ramp = useRamp(delay);
  useFrame(({ clock }) => {
    m.current.opacity = opacity * ramp(clock);
  });
  return (
    <mesh position={position} userData={{ noMerge: true }}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial ref={m} map={washTex()} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>
  );
}

/* ───────────── frames ───────────── */

/**
 * Gallery photos, loaded once per page and kept: decoded off the main thread, scaled to at most
 * 1600 px (plenty for a 3 m frame; the originals are camera-sized and froze the hall for most of a
 * second as they went up to the GPU), uploaded when the browser is idle, and reused on every visit
 * (and by the hall's background build). Anything that fails falls back to the painted artwork.
 */
const photos = new Map<string, Promise<{ tex: THREE.Texture; aspect: number } | null>>();
function loadPhoto(url: string, aniso: number, gl: THREE.WebGLRenderer) {
  let p = photos.get(url);
  if (!p) {
    p = (async () => {
      try {
        const blob = await (await fetch(url, { mode: 'cors' })).blob();
        const full = await createImageBitmap(blob);
        const k = Math.min(1, 1600 / Math.max(full.width, full.height));
        const bmp = await createImageBitmap(full, {
          imageOrientation: 'flipY',
          resizeWidth: Math.max(1, Math.round(full.width * k)),
          resizeHeight: Math.max(1, Math.round(full.height * k)),
          resizeQuality: 'high',
        });
        const aspect = full.width / full.height;
        full.close();
        const tex = new THREE.Texture(bmp);
        tex.flipY = false; // the bitmap is already flipped
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
        const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
        const upload = () => {
          try {
            gl.initTexture(tex);
          } catch {
            /* uploaded on first draw instead */
          }
        };
        if (idle) idle(upload, { timeout: 2000 });
        else upload();
        return { tex, aspect };
      } catch {
        // browsers without resizing bitmaps (older Safari): the plain loader, as before
        try {
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin('anonymous');
          const tex = await loader.loadAsync(url);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = aniso;
          const img = tex.image as HTMLImageElement;
          return { tex, aspect: img.width / img.height };
        } catch {
          photos.delete(url); // try again next visit
          return null;
        }
      }
    })();
    photos.set(url, p);
  }
  return p;
}

function frameGeometry(w: number, h: number, border: number, depth = 0.06) {
  const bevel = border * 0.42;
  const ow = w / 2 + border - bevel;
  const oh = h / 2 + border - bevel;
  const iw = w / 2 + bevel * 0.35;
  const ih = h / 2 + bevel * 0.35;
  const s = new THREE.Shape();
  s.moveTo(-ow, -oh);
  s.lineTo(ow, -oh);
  s.lineTo(ow, oh);
  s.lineTo(-ow, oh);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-iw, -ih);
  hole.lineTo(-iw, ih);
  hole.lineTo(iw, ih);
  hole.lineTo(iw, -ih);
  hole.closePath();
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel * 0.8, bevelSize: bevel, bevelSegments: 3, curveSegments: 1 });
}

export type FrameContent = { kind: 'art'; name: string } | { kind: 'photo'; url: string };

/** A gilt frame on the wall with its own picture lamp. Photos keep their real proportions. */
export function Frame({
  position,
  rotationY,
  maxW,
  maxH,
  content,
  delay = 0.8,
  velvetBack = false,
}: {
  position: [number, number, number];
  rotationY: number;
  maxW: number;
  maxH: number;
  content: FrameContent;
  delay?: number;
  velvetBack?: boolean;
}) {
  const [photo, setPhoto] = useState<{ tex: THREE.Texture; aspect: number } | null>(null);
  const url = content.kind === 'photo' ? content.url : null;
  // pictures hang on the side walls and are seen at a steep angle: the strongest texture
  // filtering the device has keeps them sharp there (most do 16x)
  const gl = useThree((s) => s.gl);
  const aniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void loadPhoto(url, aniso, gl).then((p) => alive && setPhoto(p));
    return () => {
      alive = false;
    };
  }, [url]);

  // artwork while a photo is loading or if it failed: never an empty frame
  const fallback = content.kind === 'art' ? content.name : 'nocturne';
  const art = useMemo(() => (photo ? null : { tex: artworkTexture(fallback, aniso), aspect: artwork(fallback).aspect }), [photo, fallback, aniso]);
  const pic = photo ?? art!;
  const w = Math.min(maxW, maxH * pic.aspect);
  const h = w / pic.aspect;
  const border = 0.1 + 0.035 * Math.max(w, h);
  const geo = useMemo(() => frameGeometry(w, h, border), [w, h, border]);
  const m = mats();

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {velvetBack && (
        <mesh position={[0, 0, -0.005]}>
          <planeGeometry args={[w + border * 2 + 0.7, h + border * 2 + 0.7]} />
          <meshStandardMaterial map={velvet('#5a1220')} color="#8a2a36" roughness={0.95} />
        </mesh>
      )}
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[w, h]} />
        {/* the picture itself skips the painted shading the rest of the room gets (it would
            posterise and tint it): shown as it is, evenly lit as if by its picture lamp */}
        <meshBasicMaterial map={pic.tex} color="#e6ddd2" />
      </mesh>
      <mesh geometry={geo} material={m.gilt} position={[0, 0, -0.01]} />
      {/* picture lamp */}
      <group position={[0, h / 2 + border + 0.12, 0.2]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={m.brass}>
          <cylinderGeometry args={[0.045, 0.045, Math.min(1.2, w * 0.55), 12]} />
        </mesh>
        <mesh position={[0, 0.05, -0.12]} rotation={[0.9, 0, 0]} material={m.brass}>
          <cylinderGeometry args={[0.014, 0.014, 0.3, 6]} />
        </mesh>
        <mesh position={[0, -0.04, 0.02]} rotation={[0, 0, Math.PI / 2]} material={m.flame}>
          <cylinderGeometry args={[0.012, 0.012, Math.min(1.1, w * 0.5), 6]} />
        </mesh>
      </group>
      <Wash position={[0, h * 0.06, 0.06]} width={w * 1.5} height={h * 1.35} delay={delay} opacity={photo ? 0.22 : 0.3} />
    </group>
  );
}

/* ───────────── mirrors ───────────── */

function archShape(w: number, h: number) {
  const s = new THREE.Shape();
  const r = w / 2;
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, h - r);
  s.absarc(0, h - r, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

/** Antique mirror glass: smoky, foxed at the edges, holding the room's candlelight. */
const mirrorTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 512);
    // a mirror holding the room: pale champagne light, painted
    g.addColorStop(0, '#b9c4d6');
    g.addColorStop(0.5, '#e6d9c6');
    g.addColorStop(1, '#c2a892');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 512);
    for (const [px, py, r, a] of [
      [80, 150, 70, 0.35],
      [190, 260, 50, 0.25],
      [120, 380, 90, 0.18],
    ]) {
      const b = x.createRadialGradient(px, py, 0, px, py, r);
      b.addColorStop(0, `rgba(255,200,130,${a})`);
      b.addColorStop(1, 'rgba(255,200,130,0)');
      x.fillStyle = b;
      x.fillRect(0, 0, 256, 512);
    }
    // a reflected window of light and the foxing at the edges
    x.fillStyle = 'rgba(255,235,200,0.08)';
    x.fillRect(40, 60, 70, 300);
    const e = x.createRadialGradient(128, 256, 120, 128, 256, 300);
    e.addColorStop(0, 'rgba(0,0,0,0)');
    e.addColorStop(1, 'rgba(30,20,10,0.6)');
    x.fillStyle = e;
    x.fillRect(0, 0, 256, 512);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

/** A shallow stone niche: shadowed at the top of the recess, lit softly from below. */
const nicheTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#8f7c62');
    g.addColorStop(0.45, '#c9b896');
    g.addColorStop(1, '#ddcfb2');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 256);
    const side = x.createLinearGradient(0, 0, 128, 0);
    side.addColorStop(0, 'rgba(60,40,20,.35)');
    side.addColorStop(0.2, 'rgba(60,40,20,0)');
    side.addColorStop(0.8, 'rgba(60,40,20,0)');
    side.addColorStop(1, 'rgba(60,40,20,.35)');
    x.fillStyle = side;
    x.fillRect(0, 0, 128, 256);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

export function Mirror({ position, rotationY = 0, width = 1.6, height = 3.6, niche = false }: { position: [number, number, number]; rotationY?: number; width?: number; height?: number; niche?: boolean }) {
  const m = mats();
  const { glass, frame } = useMemo(() => {
    const glass = new THREE.ShapeGeometry(archShape(width, height), 24);
    // UVs for the glass: map the shape's bounds to 0..1
    const p = glass.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = p.getX(i) / width + 0.5;
      uv[i * 2 + 1] = p.getY(i) / height;
    }
    glass.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const b = 0.16;
    const outer = archShape(width + b * 2, height + b * 2);
    const hole = new THREE.Path(archShape(width, height).getPoints(24).map((v) => new THREE.Vector2(v.x, v.y + b)));
    outer.holes.push(hole);
    const frame = new THREE.ExtrudeGeometry(outer, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 24 });
    frame.translate(0, -b, 0);
    return { glass, frame };
  }, [width, height]);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={glass} position={[0, 0, 0.02]}>
        {niche ? <meshStandardMaterial map={nicheTex()} roughness={0.85} /> : <meshStandardMaterial map={mirrorTex()} metalness={0.1} roughness={0.2} />}
      </mesh>
      <mesh geometry={frame} material={m.gilt} />
      {/* crest */}
      <mesh position={[0, height + 0.12, 0.08]} material={m.gilt} scale={[1, 1.25, 0.5]}>
        <sphereGeometry args={[0.13, 14, 10]} />
      </mesh>
    </group>
  );
}

/* ───────────── sconces ───────────── */

/** Opal glass: a frosted tulip shade that glows from inside without blowing out. */
let _opal: THREE.MeshStandardMaterial | null = null;
const opal = () =>
  (_opal ??= new THREE.MeshStandardMaterial({
    color: '#fff4e2',
    roughness: 0.55,
    transparent: true,
    opacity: 0.93,
    emissive: new THREE.Color('#ffc98a'),
    emissiveIntensity: 0.85,
    side: THREE.DoubleSide,
  }));
let _tulip: THREE.BufferGeometry | null = null;
/** A tulip shade, open at the top: the classic Belle Époque etched-glass form. */
const tulip = () =>
  (_tulip ??= new THREE.LatheGeometry(
    [
      [0.018, 0],
      [0.03, 0.01],
      [0.055, 0.05],
      [0.07, 0.1],
      [0.075, 0.15],
      [0.085, 0.18],
      [0.08, 0.19],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    18,
  ));
let _backplate: THREE.BufferGeometry | null = null;
/** Cast-bronze backplate: an elongated cartouche, flat against the wall. */
const backplate = () => {
  if (_backplate) return _backplate;
  const g = new THREE.LatheGeometry(
    [
      [0, -0.3],
      [0.03, -0.29],
      [0.05, -0.22],
      [0.09, -0.1],
      [0.1, 0],
      [0.09, 0.1],
      [0.05, 0.2],
      [0.03, 0.27],
      [0, 0.28],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    16,
    0,
    Math.PI,
  );
  g.rotateY(-Math.PI / 2);
  g.scale(1, 1, 0.45);
  _backplate = g;
  return g;
};

/** Warm pool of light thrown up and down the wall behind a sconce. */
const poolTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    // a soft oval of warm light on the wall: every gradient fades to nothing well inside the canvas,
    // so no edge of the square ever shows (they used to, as pink boxes behind the sconces)
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const x = c.getContext('2d')!;
    for (const [cy, r, a] of [
      [180, 110, 0.85],
      [300, 90, 0.4],
    ] as const) {
      x.save();
      x.translate(128, cy);
      x.scale(1, 1.55);
      const g = x.createRadialGradient(0, 0, 2, 0, 0, r);
      g.addColorStop(0, `rgba(255,205,140,${a})`);
      g.addColorStop(0.55, `rgba(255,196,128,${a * 0.35})`);
      g.addColorStop(1, 'rgba(255,190,120,0)');
      x.fillStyle = g;
      x.fillRect(-128, -cy / 1.55, 256, 512 / 1.55);
      x.restore();
    }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

/** Two-arm bronze wall sconce with opal tulip shades, fixed to a cast backplate. */
export function Sconce({ position, rotationY = 0, light = false, delay = 0.4 }: { position: [number, number, number]; rotationY?: number; light?: boolean; delay?: number }) {
  const m = mats();
  const l = useRef<THREE.PointLight>(null);
  const pool = useRef<THREE.MeshBasicMaterial>(null!);
  const ramp = useRamp(delay, 1.6);
  useFrame(({ clock }) => {
    const k = ramp(clock);
    if (l.current) l.current.intensity = 4 * k;
    pool.current.opacity = 0.3 * k;
  });
  const arms = useMemo(
    () =>
      [-1, 1].map((s) => {
        const c = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -0.06, 0.03),
          new THREE.Vector3(s * 0.08, -0.12, 0.12),
          new THREE.Vector3(s * 0.2, -0.06, 0.2),
          new THREE.Vector3(s * 0.26, 0.06, 0.2),
        ]);
        return new THREE.TubeGeometry(c, 16, 0.014, 6, false);
      }),
    [],
  );
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={backplate()} material={m.giltDark} />
      <mesh position={[0, 0.3, 0.02]} material={m.gilt}>
        <sphereGeometry args={[0.03, 10, 8]} />
      </mesh>
      {arms.map((g, i) => {
        const x = (i ? 1 : -1) * 0.26;
        return (
          <group key={i}>
            <mesh geometry={g} material={m.brass} />
            <mesh position={[x, 0.07, 0.2]} material={m.brass}>
              <cylinderGeometry args={[0.045, 0.03, 0.02, 14]} />
            </mesh>
            <mesh geometry={tulip()} material={opal()} position={[x, 0.075, 0.2]} />
            <Halo position={[x, 0.17, 0.2]} scale={0.3} opacity={0.4} />
          </group>
        );
      })}
      <mesh position={[0, 0.05, -0.02]} userData={{ noMerge: true }}>
        <planeGeometry args={[1.5, 2.4]} />
        <meshBasicMaterial ref={pool} map={poolTex()} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {light && <pointLight ref={l} position={[0, 0.15, 0.45]} intensity={0} distance={6} decay={2} color="#ffc98f" />}
    </group>
  );
}

/** A bronze candelabrum lamp for the newel posts: carved base, fluted shaft, opal tulips. */
export function NewelLamp({ position, light = true }: { position: [number, number, number]; light?: boolean }) {
  const m = mats();
  // phones keep the glow of the shades but not the extra real-time light
  const high = useStore((s) => s.quality) === 'high';
  light = light && high;
  const body = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.15, 0],
          [0.15, 0.03],
          [0.12, 0.06],
          [0.13, 0.09],
          [0.07, 0.14],
          [0.05, 0.2],
          [0.04, 0.3],
          [0.06, 0.34],
          [0.035, 0.38],
          [0.03, 0.72],
          [0.05, 0.76],
          [0.07, 0.8],
          [0.03, 0.84],
          [0.02, 0.96],
          [0, 0.98],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        20,
      ),
    [],
  );
  const arms = useMemo(
    () =>
      [0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const c = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.78, 0),
          new THREE.Vector3(Math.cos(a) * 0.12, 0.74, Math.sin(a) * 0.12),
          new THREE.Vector3(Math.cos(a) * 0.22, 0.8, Math.sin(a) * 0.22),
          new THREE.Vector3(Math.cos(a) * 0.24, 0.9, Math.sin(a) * 0.24),
        ]);
        return { geo: new THREE.TubeGeometry(c, 14, 0.014, 6, false), tip: new THREE.Vector3(Math.cos(a) * 0.24, 0.9, Math.sin(a) * 0.24) };
      }),
    [],
  );
  return (
    <group position={position}>
      <mesh geometry={body} material={m.giltDark} />
      {arms.map((a, i) => (
        <group key={i}>
          <mesh geometry={a.geo} material={m.brass} />
          <mesh geometry={tulip()} material={opal()} position={a.tip} />
        </group>
      ))}
      <mesh geometry={tulip()} material={opal()} position={[0, 0.98, 0]} scale={1.15} />
      <Halo position={[0, 1.08, 0]} scale={0.6} opacity={0.3} />
      {light && <pointLight position={[0, 1.05, 0.15]} intensity={3.6} distance={7} decay={2} color="#ffc98f" />}
    </group>
  );
}

/* ───────────── architecture helpers ───────────── */

/** A raised, moulded panel: the boiserie that gives a flat wall its depth. */
export function PanelMoulding({ position, rotationY, width, height }: { position: [number, number, number]; rotationY: number; width: number; height: number }) {
  const geo = useMemo(() => frameGeometry(width, height, 0.07, 0.025), [width, height]);
  return <mesh geometry={geo} material={mats().paint} position={position} rotation={[0, rotationY, 0]} />;
}

/** Fluted pilaster with a base and a gilt-banded capital, set against a wall. */
const fluteTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 8;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ece2cf';
    x.fillRect(0, 0, 128, 8);
    for (let i = 0; i < 7; i++) {
      const g = x.createLinearGradient(8 + i * 16, 0, 20 + i * 16, 0);
      g.addColorStop(0, 'rgba(90,70,45,0.32)');
      g.addColorStop(0.5, 'rgba(255,250,235,0.25)');
      g.addColorStop(1, 'rgba(90,70,45,0.12)');
      x.fillStyle = g;
      x.fillRect(8 + i * 16, 0, 12, 8);
    }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  };
})();
let _fluteMat: THREE.MeshStandardMaterial | null = null;
export function Pilaster({ position, rotationY, height, width = 0.8 }: { position: [number, number, number]; rotationY: number; height: number; width?: number }) {
  const m = mats();
  _fluteMat ??= new THREE.MeshStandardMaterial({ map: fluteTex(), roughness: 0.7 });
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.3, 0.1]} material={m.paintShadow}>
        <boxGeometry args={[width + 0.24, 0.6, 0.32]} />
      </mesh>
      <mesh position={[0, height / 2, 0.06]} material={_fluteMat}>
        <boxGeometry args={[width, height - 1.2, 0.2]} />
      </mesh>
      <mesh position={[0, height - 0.45, 0.1]} material={m.paint}>
        <boxGeometry args={[width + 0.2, 0.5, 0.3]} />
      </mesh>
      <mesh position={[0, height - 0.72, 0.13]} material={m.gilt}>
        <boxGeometry args={[width + 0.08, 0.06, 0.3]} />
      </mesh>
      <mesh position={[0, height - 0.12, 0.16]} material={m.paint}>
        <boxGeometry args={[width + 0.36, 0.24, 0.4]} />
      </mesh>
    </group>
  );
}

/* ───────────── engraved inscriptions ───────────── */

/** Letters cut into stone and filled with gold leaf, on a transparent texture. */
function inscriptionTexture(lines: string[], w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const size = Math.min(h / (lines.length * 1.45), 120);
  x.font = `italic 500 ${size}px "Cormorant Garamond", "Playfair Display", serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  lines.forEach((line, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * size * 1.3;
    // the cut: dark on the upper-left wall of each stroke, light on the lower-right
    x.fillStyle = 'rgba(40,25,10,0.55)';
    x.fillText(line, w / 2 - 2, y - 2);
    x.fillStyle = 'rgba(255,248,230,0.5)';
    x.fillText(line, w / 2 + 1.5, y + 1.5);
    const g = x.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    g.addColorStop(0, '#f2d79c');
    g.addColorStop(0.5, '#b8873e');
    g.addColorStop(1, '#e7c27f');
    x.fillStyle = g;
    x.fillText(line, w / 2, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function Inscription({ position, rotationY = 0, width, height, lines }: { position: [number, number, number]; rotationY?: number; width: number; height: number; lines: string[] }) {
  const tex = useMemo(() => inscriptionTexture(lines, 2048, Math.round((2048 * height) / width)), [lines.join('|'), width, height]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={position} rotation={[0, rotationY, 0]} userData={{ noMerge: true }}>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial map={tex} transparent metalness={0.4} roughness={0.4} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

/* ───────────── the farewell lettering ───────────── */

let fonts: { bold: Font; regular: Font } | null = null;
export const getFonts = () => (fonts ??= { bold: new FontLoader().parse(boldJson as any), regular: new FontLoader().parse(regularJson as any) });

/** One line of real extruded letters, tracked out like hand-set brass lettering. */
export function letterLine(font: Font, text: string, width: number, tracking: number, depth: number) {
  const low = store.get().quality !== 'high';
  const parts: THREE.BufferGeometry[] = [];
  const res = (font.data as any).resolution as number;
  let x = 0;
  for (const ch of text) {
    const glyph = (font.data as any).glyphs[ch];
    if (ch === ' ' || !glyph) {
      x += 0.36 + tracking;
      continue;
    }
    const g = new TextGeometry(ch, { font, size: 1, depth, curveSegments: low ? 2 : 4, bevelEnabled: !low, bevelThickness: depth * 0.3, bevelSize: 0.02, bevelSegments: 1 });
    g.translate(x, 0, 0);
    parts.push(g);
    x += glyph.ha / res + tracking;
  }
  const geo = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const s = width / (bb.max.x - bb.min.x);
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, 0);
  geo.scale(s, s, 1);
  geo.computeVertexNormals();
  return { geo, height: (bb.max.y - bb.min.y) * s };
}

/** HAPPY FAREWELL / THE LAST WALTZ / PROM IN PARIS / CLASS OF 2027, halo-lit from behind.
 * FAREWELL gets its own line so the letters stay large enough to read on a phone. */
export function FarewellLettering({ position, top }: { position: [number, number, number]; top: number }) {
  const m = mats();
  const layout = useMemo(() => {
    const f = getFonts();
    const spec: [Font, string, number, number, number, number][] = [
      // font, text, width (m), tracking (em), depth (m), gap below (m)
      [f.bold, 'HAPPY', 4.0, 0.42, 0.12, 0.2],
      [f.bold, 'FAREWELL', 8.8, 0.1, 0.18, 0.5],
      // 'Prom in Paris' is left to the marquee over the doors, right below
      [f.regular, 'THE LAST WALTZ', 7.0, 0.24, 0.1, 0.34],
      [f.bold, 'CLASS OF 2027', 3.0, 0.3, 0.06, 0],
    ];
    const lines = spec.map(([font, text, width, tracking, depth, gap]) => ({ ...letterLine(font, text, width, tracking, depth), width, gap }));
    let y = top;
    return lines.map((l) => {
      y -= l.height;
      const at = y;
      y -= l.gap;
      return { ...l, y: at };
    });
  }, [top]);
  useEffect(() => () => layout.forEach((l) => l.geo.dispose()), [layout]);

  const halo = useRef<THREE.MeshBasicMaterial[]>([]);
  const ramp = useRamp(1.1, 3.2);
  useFrame(({ clock }) => {
    const k = ramp(clock);
    m.letter.emissiveIntensity = 0.22 * k;
    halo.current.forEach((h, i) => h && (h.opacity = (i === 1 ? 0.2 : 0.14) * k));
  });

  const ruleY = (layout[1].y + layout[2].y + layout[2].height) / 2;
  const last = layout[layout.length - 1];
  return (
    <group position={position}>
      {layout.map((l, i) => (
        <group key={i}>
          <mesh geometry={l.geo} material={m.letter} position={[0, l.y, 0.12]} castShadow={false} />
          {/* the letters stand off the wall: their shadow falls down and to the right */}
          <mesh geometry={l.geo} position={[0.05, l.y - 0.07, 0.02]} scale={[1, 1, 0.02]}>
            <meshBasicMaterial color="#5a4238" transparent opacity={0.42} depthWrite={false} />
          </mesh>
          {/* backlight: a warm halo on the wall behind the letters */}
          <mesh position={[0, l.y + l.height / 2, 0.03]} userData={{ noMerge: true }}>
            <planeGeometry args={[l.width * 1.18, l.height * 2.6]} />
            <meshBasicMaterial
              ref={(r) => {
                if (r) halo.current[i] = r;
              }}
              map={glow('255,190,110')}
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
      {/* gilt rules with a lozenge between the two great lines */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 2.0, ruleY, 0.1]} material={m.gilt}>
          <boxGeometry args={[3.4, 0.035, 0.04]} />
        </mesh>
      ))}
      <mesh position={[0, ruleY, 0.1]} rotation={[0, 0, Math.PI / 4]} material={m.gilt}>
        <boxGeometry args={[0.16, 0.16, 0.05]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`c${s}`} position={[s * 2.15, last.y + last.height / 2, 0.1]} material={m.gilt}>
          <boxGeometry args={[0.9, 0.025, 0.03]} />
        </mesh>
      ))}
    </group>
  );
}

/* ───────────── roses ───────────── */

let _rose: THREE.BufferGeometry | null = null;

/** One cupped petal with a rolled lip, painted darker at the heart and paler at the edge. */
function petalGeometry(w: number, h: number, cup: number, roll: number) {
  const g = new THREE.PlaneGeometry(1, 1, 5, 4);
  const p = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2; // -1..1 across
    const v = p.getY(i) + 0.5; // 0..1 from base to lip
    const profile = Math.pow(Math.sin(Math.min(1, v * 1.12 + 0.08) * Math.PI * 0.62), 0.75);
    p.setXYZ(i, u * (w / 2) * profile, v * h, -cup * Math.sin(v * Math.PI * 0.85) * h * 0.34 - u * u * w * 0.2 + roll * v * v * v * h * 0.55);
    const shade = 0.56 + 0.56 * Math.pow(v, 1.4);
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** A rose head: a tight heart wrapped by four rings of petals opening outward (~850 triangles). */
function roseGeometry() {
  if (_rose) return _rose;
  const parts: THREE.BufferGeometry[] = [];
  const rings = [
    { n: 3, r: 0.012, tilt: 0.1, w: 0.058, h: 0.075, cup: 1.0, roll: 0 },
    { n: 5, r: 0.027, tilt: 0.34, w: 0.076, h: 0.08, cup: 0.8, roll: 0.15 },
    { n: 6, r: 0.042, tilt: 0.72, w: 0.094, h: 0.086, cup: 0.6, roll: 0.35 },
    { n: 7, r: 0.054, tilt: 1.14, w: 0.11, h: 0.09, cup: 0.42, roll: 0.55 },
  ];
  rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.n; i++) {
      const pg = petalGeometry(ring.w, ring.h, ring.cup, ring.roll);
      pg.rotateX(ring.tilt);
      pg.translate(0, -0.012 * ri, ring.r);
      pg.rotateY((i / ring.n) * Math.PI * 2 + ri * 0.7);
      parts.push(pg);
    }
  });
  _rose = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return _rose;
}

let _leaf: THREE.BufferGeometry | null = null;
/** A serrated-looking pointed leaf, creased along its midrib, paler toward the tip. */
const leafGeometry = () => {
  if (_leaf) return _leaf;
  const g = new THREE.PlaneGeometry(1, 1, 6, 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(p.count * 3);
  const L = 0.17;
  const W = 0.085;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5; // base to tip
    const u = p.getY(i) * 2; // -1..1 across
    const profile = Math.pow(Math.sin(t * Math.PI), 0.8) * (1 - t * 0.25);
    p.setXYZ(i, t * L, u * (W / 2) * profile, Math.abs(u) * W * 0.16 - (t - 0.4) * (t - 0.4) * 0.05);
    const shade = 0.72 + t * 0.42 + (Math.abs(u) < 0.2 ? 0.14 : 0);
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  _leaf = g;
  return g;
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const BURGUNDY = ['#8a1a2e', '#9e2238', '#b02a42', '#741428'];
const IVORY = ['#f6efe0', '#fff8ea', '#efe3c8'];
const BLUSH = ['#f4c9c9', '#efb4bd', '#f8d8d0'];

/** Deep burgundy and ivory roses with greenery: a dome that spills over one side. */
export function RoseArrangement({
  position,
  rotationY = 0,
  radius = 0.5,
  count: bloomBudget = 34,
  ivory = 0.38,
  blush = 0.22,
  cascade = 1,
  seed = 1,
  base = 'urn',
}: {
  position: [number, number, number];
  rotationY?: number;
  radius?: number;
  count?: number;
  ivory?: number;
  blush?: number;
  cascade?: number;
  seed?: number;
  base?: 'urn' | 'tall' | 'bowl';
}) {
  const roses = useRef<THREE.InstancedMesh>(null!);
  const leaves = useRef<THREE.InstancedMesh>(null!);
  // fewer, larger heads: each rose reads as a rose
  const count = Math.max(7, Math.round(bloomBudget * 0.55));
  const leafCount = Math.round(count * 1.5);
  const m = mats();
  const pedestalH = base === 'tall' ? 1.05 : 0;
  const urnTop = pedestalH + (base === 'bowl' ? 0.16 : 0.42);

  useEffect(() => {
    const r = rng(seed);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      // most blooms on the dome, the last few trailing down one side
      const trailing = i > count * 0.8;
      let dir: THREE.Vector3;
      if (trailing) {
        const t = (i - count * 0.8) / (count * 0.2);
        dir = new THREE.Vector3(cascade * (0.8 + t * 0.4), 0.2 - t * 1.1, (r() - 0.5) * 0.5);
      } else {
        const a = r() * Math.PI * 2;
        const el = Math.acos(1 - r() * 0.95);
        dir = new THREE.Vector3(Math.sin(el) * Math.cos(a), Math.cos(el) * 0.85, Math.sin(el) * Math.sin(a));
      }
      o.position.copy(dir).multiplyScalar(radius * (0.82 + r() * 0.18));
      o.position.y += urnTop + radius * 0.12;
      o.lookAt(o.position.clone().add(dir.clone().normalize()));
      o.rotateX(Math.PI / 2);
      o.rotateY(r() * Math.PI * 2);
      o.scale.setScalar((1.25 + r() * 0.5) * (radius / 0.5));
      o.updateMatrix();
      roses.current.setMatrixAt(i, o.matrix);
      const pick = r();
      const set = pick < ivory ? IVORY : pick < ivory + blush ? BLUSH : BURGUNDY;
      roses.current.setColorAt(i, col.set(set[Math.floor(r() * set.length)]));
    }
    roses.current.instanceMatrix.needsUpdate = true;
    if (roses.current.instanceColor) roses.current.instanceColor.needsUpdate = true;
    for (let i = 0; i < leafCount; i++) {
      const a = r() * Math.PI * 2;
      const el = Math.acos(1 - r() * 1.25);
      const dir = new THREE.Vector3(Math.sin(el) * Math.cos(a), Math.cos(el) * 0.8, Math.sin(el) * Math.sin(a));
      o.position.copy(dir).multiplyScalar(radius * (0.74 + r() * 0.14));
      o.position.y += urnTop + radius * 0.08;
      o.rotation.set((r() - 0.5) * 0.8, -a, (r() - 0.3) * 0.9);
      o.scale.setScalar((0.8 + r() * 0.6) * (radius / 0.5));
      o.updateMatrix();
      leaves.current.setMatrixAt(i, o.matrix);
      leaves.current.setColorAt(i, col.set(r() < 0.5 ? '#46633a' : '#5a7a48'));
    }
    leaves.current.instanceMatrix.needsUpdate = true;
    if (leaves.current.instanceColor) leaves.current.instanceColor.needsUpdate = true;
  }, [count, leafCount, radius, ivory, cascade, seed, urnTop]);

  const urn = useMemo(() => {
    const pts =
      base === 'bowl'
        ? [
            [0, 0],
            [0.12, 0],
            [0.13, 0.02],
            [0.09, 0.05],
            [0.2, 0.1],
            [0.3, 0.16],
            [0.29, 0.17],
          ]
        : [
            [0, 0],
            [0.15, 0],
            [0.16, 0.03],
            [0.07, 0.08],
            [0.065, 0.15],
            [0.12, 0.22],
            [0.22, 0.34],
            [0.26, 0.41],
            [0.24, 0.43],
          ];
    return new THREE.LatheGeometry(
      pts.map(([x, y]) => new THREE.Vector2(x, y)),
      24,
    );
  }, [base]);
  const pedestal = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.3, 0],
          [0.3, 0.06],
          [0.24, 0.1],
          [0.24, 0.14],
          [0.13, 0.2],
          [0.11, 0.3],
          [0.1, 0.85],
          [0.13, 0.9],
          [0.24, 0.96],
          [0.28, 1.0],
          [0.28, 1.05],
          [0, 1.05],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        28,
      ),
    [],
  );

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadow position={[0, 0.012, 0]} radius={base === 'tall' ? 0.55 : radius * 1.1} opacity={base === 'tall' ? 0.85 : 0.6} />
      {base === 'tall' && <mesh geometry={pedestal} material={m.gilt} castShadow />}
      <mesh geometry={urn} material={m.gilt} position={[0, pedestalH, 0]} />
      <instancedMesh ref={roses} args={[roseGeometry(), undefined, count]} castShadow>
        <meshStandardMaterial roughness={0.7} vertexColors side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={leaves} args={[leafGeometry(), undefined, leafCount]} castShadow>
        <meshStandardMaterial roughness={0.75} vertexColors side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}

/** Pillar candles of different heights on a brass tray; one of them really lights the room. */
export function CandleCluster({ position, light = true }: { position: [number, number, number]; light?: boolean }) {
  const m = mats();
  const set: [number, number, number][] = [
    [-0.12, 0.3, 0.05],
    [0.06, 0.22, -0.06],
    [0.16, 0.16, 0.08],
  ];
  return (
    <group position={position}>
      <mesh material={m.brass} position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.02, 24]} />
      </mesh>
      {set.map(([x, h, z], i) => (
        <group key={i}>
          <mesh position={[x, 0.02 + h / 2, z]} material={m.wax}>
            <cylinderGeometry args={[0.055, 0.055, h, 14]} />
          </mesh>
          <Candle position={[x, 0.02 + h, z]} height={0.001} light={light && i === 0} intensity={1.4} />
        </group>
      ))}
    </group>
  );
}

/* ───────────── the Whisper Wall: a board mounted on the landing wall ───────────── */

export interface BoardNote {
  id: string;
  body: string;
  to_name: string | null;
  category: string;
}

/** The pinned notes, typeset on canvas from real approved whispers (never invented). */
function boardTexture(notes: BoardNote[], W: number, H: number) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const v = x.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, '#6e1a2a');
  v.addColorStop(1, '#4f101c');
  x.fillStyle = v;
  x.fillRect(0, 0, W, H);
  const r = rng(29);
  for (let i = 0; i < 4000; i++) {
    x.fillStyle = r() > 0.5 ? `rgba(120,30,45,${r() * 0.25})` : `rgba(10,0,4,${r() * 0.3})`;
    x.fillRect(r() * W, r() * H, 1.5, 1.5);
  }
  const pins: { x: number; y: number }[] = [];
  const n = notes.length;
  if (!n) {
    x.save();
    x.translate(W / 2, H / 2);
    x.rotate(-0.03);
    x.shadowColor = 'rgba(0,0,0,.55)';
    x.shadowBlur = 18;
    x.shadowOffsetY = 8;
    x.fillStyle = '#f4ecdc';
    x.fillRect(-170, -100, 340, 200);
    x.shadowColor = 'transparent';
    x.fillStyle = '#3d2b1d';
    x.textAlign = 'center';
    x.font = '44px Caveat, cursive';
    x.fillText('Be the first', 0, -10);
    x.fillText('to leave a whisper.', 0, 40);
    x.restore();
    pins.push({ x: W / 2, y: H / 2 - 88 });
  } else {
    const cols = n <= 4 ? n : n <= 8 ? 4 : 5;
    const rows = Math.ceil(n / cols);
    const cw = W / cols;
    const ch = H / Math.max(rows, 2);
    notes.forEach((note, i) => {
      const cat = WHISPER_CATEGORIES.find((k) => k.id === note.category) ?? WHISPER_CATEGORIES[5];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const size = Math.min(cw, ch) * 0.82;
      const cx = col * cw + cw / 2 + (r() - 0.5) * cw * 0.12;
      const cy = (rows < 2 ? H / 2 - ch / 2 : 0) + row * ch + ch / 2 + (r() - 0.5) * ch * 0.1;
      x.save();
      x.translate(cx, cy);
      x.rotate((r() - 0.5) * 0.16);
      x.shadowColor = 'rgba(0,0,0,.55)';
      x.shadowBlur = 14;
      x.shadowOffsetX = 4;
      x.shadowOffsetY = 9;
      x.fillStyle = cat.paper;
      x.fillRect(-size / 2, -size / 2, size, size);
      x.shadowColor = 'transparent';
      x.fillStyle = 'rgba(0,0,0,.12)';
      x.beginPath();
      x.moveTo(size / 2, size / 2 - 22);
      x.lineTo(size / 2 - 22, size / 2);
      x.lineTo(size / 2, size / 2);
      x.fill();
      x.fillStyle = cat.ink;
      x.textAlign = 'left';
      let y = -size / 2 + 40;
      if (note.to_name) {
        x.font = `italic ${Math.round(size * 0.1)}px "Cormorant Garamond", serif`;
        x.fillText(`Dear ${note.to_name},`.slice(0, 22), -size / 2 + 14, y);
        y += size * 0.13;
      }
      const fs = Math.round(size * (note.body.length < 50 ? 0.15 : 0.12));
      x.font = `${fs}px Caveat, cursive`;
      // the real words, wrapped; the board shows only the opening lines
      const words = (note.body || '♪ a voice whisper').replace(/\s+/g, ' ').split(' ');
      let line = '';
      const maxW = size - 28;
      for (const w of words) {
        const t = line ? `${line} ${w}` : w;
        if (x.measureText(t).width > maxW && line) {
          x.fillText(line, -size / 2 + 14, y);
          y += fs * 1.05;
          line = w;
          if (y > size / 2 - fs) break;
        } else line = t;
      }
      if (y <= size / 2 - fs) x.fillText(line, -size / 2 + 14, y);
      x.restore();
      pins.push({ x: cx, y: cy - size / 2 + 12 });
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { tex: t, pins };
}

/** Brass heading cartouche: THE WHISPER WALL / Leave a little of yourself behind. */
function plateTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 220;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 220);
  g.addColorStop(0, '#e2c486');
  g.addColorStop(0.5, '#b88a45');
  g.addColorStop(1, '#d9b675');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 220);
  x.strokeStyle = 'rgba(70,40,10,.6)';
  x.lineWidth = 4;
  x.strokeRect(12, 12, 1000, 196);
  x.textAlign = 'center';
  x.fillStyle = '#3a220a';
  x.font = '600 74px "Playfair Display", serif';
  (x as any).letterSpacing = '14px';
  x.fillText('THE WHISPER WALL', 519, 104);
  (x as any).letterSpacing = '0px';
  x.font = 'italic 50px "Cormorant Garamond", serif';
  x.fillText('Leave a little of yourself behind.', 512, 176);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let _rosette: THREE.BufferGeometry | null = null;
/** Carved corner rosette for the frame. */
const rosette = () => {
  if (_rosette) return _rosette;
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.SphereGeometry(0.05, 12, 8);
  core.scale(1, 1, 0.5);
  parts.push(core);
  for (let k = 0; k < 8; k++) {
    const p = new THREE.SphereGeometry(0.035, 8, 6);
    p.scale(1.6, 0.8, 0.35);
    p.translate(0.07, 0, 0);
    p.rotateZ((k / 8) * Math.PI * 2);
    parts.push(p);
  }
  _rosette = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  return _rosette;
};

/** THE WHISPER WALL, mounted on the landing wall beside the stairs: a walnut frame with a
 * gilt slip and carved corners, burgundy velvet, the real notes pinned in brass, two picture lights. */
export function WhisperBoard({ position, notes, onOpen }: { position: [number, number, number]; notes: BoardNote[] | null; onOpen: () => void }) {
  const m = mats();
  const high = useStore((s) => s.quality) === 'high';
  const W = 3.0;
  const H = 2.2;
  const [hover, setHover] = useState(false);
  const face = useRef<THREE.MeshStandardMaterial>(null!);
  const board = useMemo(() => (notes === null ? null : boardTexture(notes.slice(0, 12), 1300, 953)), [notes]);
  useEffect(() => () => board?.tex.dispose(), [board]);
  const plate = useMemo(() => plateTexture(), []);
  const geo = useMemo(() => ({ walnut: frameGeometry(W, H, 0.17, 0.07), slip: frameGeometry(W, H, 0.035, 0.03) }), []);
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ map: walnut(), color: '#5a3320', roughness: 0.38 }), []);
  useFrame((_, dt) => {
    if (!face.current) return;
    const k = 1 - Math.pow(0.002, dt);
    face.current.emissiveIntensity += ((hover ? 0.22 : 0) - face.current.emissiveIntensity) * k;
  });
  const pinPos = (p: { x: number; y: number }) => [(p.x / 1300 - 0.5) * W, (0.5 - p.y / 953) * H, 0.035] as [number, number, number];
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, -0.2, 0);
    return o;
  }, []);
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      {board && (
        <mesh position={[0, 0, 0.02]}>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial ref={face} map={board.tex} roughness={0.85} emissive="#ffcf99" emissiveMap={board.tex} emissiveIntensity={0} />
        </mesh>
      )}
      <mesh geometry={geo.walnut} material={wood} />
      <mesh geometry={geo.slip} material={m.gilt} position={[0, 0, 0.03]} />
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sy], i) => (
        <mesh key={i} geometry={rosette()} material={m.gilt} position={[sx * (W / 2 + 0.085), sy * (H / 2 + 0.085), 0.13]} />
      ))}
      {board?.pins.map((p, i) => (
        <mesh key={i} position={pinPos(p)} material={m.brass}>
          <sphereGeometry args={[0.018, 10, 8]} />
        </mesh>
      ))}
      {/* heading cartouche on the top rail */}
      <mesh position={[0, H / 2 + 0.33, 0.06]}>
        <planeGeometry args={[1.8, 0.39]} />
        <meshStandardMaterial map={plate} metalness={0.55} roughness={0.35} />
      </mesh>
      <mesh position={[0, H / 2 + 0.33, 0.04]} material={m.giltDark}>
        <boxGeometry args={[1.9, 0.47, 0.03]} />
      </mesh>
      {/* two picture lights */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.85, H / 2 + 0.68, 0.22]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={m.brass}>
            <cylinderGeometry args={[0.04, 0.04, 0.6, 14]} />
          </mesh>
          <mesh position={[0, -0.04, 0.02]} rotation={[0, 0, Math.PI / 2]} material={m.flame}>
            <cylinderGeometry args={[0.01, 0.01, 0.54, 6]} />
          </mesh>
          <mesh position={[0, 0.02, -0.12]} rotation={[0.95, 0, 0]} material={m.brass}>
            <cylinderGeometry args={[0.012, 0.012, 0.28, 6]} />
          </mesh>
          <mesh position={[0, 0.1, -0.2]} material={m.gilt}>
            <cylinderGeometry args={[0.04, 0.04, 0.02, 12]} />
          </mesh>
        </group>
      ))}
      <Wash position={[0, 0.05, 0.08]} width={W * 1.25} height={H * 1.6} opacity={0.34} delay={1.0} />
      <primitive object={target} />
      {high && <spotLight position={[0, H / 2 + 0.9, 1.1]} angle={0.75} penumbra={0.8} intensity={hover ? 13 : 9} distance={4.5} decay={2} color="#ffd3a0" target={target} />}
    </group>
  );
}

function yearbookTexture() {
  const c = document.createElement('canvas');
  c.width = 1300;
  c.height = 953;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 953);
  g.addColorStop(0, '#f6eddc');
  g.addColorStop(1, '#e8dac0');
  x.fillStyle = g;
  x.fillRect(0, 0, 1300, 953);
  x.strokeStyle = '#b8924e';
  x.lineWidth = 5;
  x.strokeRect(46, 46, 1208, 861);
  x.lineWidth = 2;
  x.strokeRect(62, 62, 1176, 829);
  x.textAlign = 'center';
  x.fillStyle = '#6d1724';
  x.font = '600 128px "Playfair Display", Georgia, serif';
  (x as any).letterSpacing = '14px';
  x.fillText('THE YEARBOOK', 657, 370);
  (x as any).letterSpacing = '0px';
  x.fillStyle = '#b8924e';
  x.fillRect(500, 430, 300, 4);
  x.fillStyle = '#4a3324';
  x.font = 'italic 84px "Cormorant Garamond", Georgia, serif';
  x.fillText('We were young here.', 650, 560);
  x.font = '500 40px "DM Sans", sans-serif';
  (x as any).letterSpacing = '10px';
  x.fillStyle = '#8a6426';
  x.fillText('OPEN THE LAST REWIND', 655, 720);
  (x as any).letterSpacing = '0px';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The Yearbook, mounted opposite the Whisper Wall. Opens the batch's yearbook site. */
export function YearbookBoard({ position, onOpen }: { position: [number, number, number]; onOpen: () => void }) {
  const m = mats();
  const W = 3.0;
  const H = 2.2;
  const tex = useMemo(() => yearbookTexture(), []);
  const geo = useMemo(() => ({ walnut: frameGeometry(W, H, 0.17, 0.07), slip: frameGeometry(W, H, 0.035, 0.03) }), []);
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ map: walnut(), color: '#8a5230', roughness: 0.38 }), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={tex} roughness={0.8} />
      </mesh>
      <mesh geometry={geo.walnut} material={wood} />
      <mesh geometry={geo.slip} material={m.gilt} position={[0, 0, 0.03]} />
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sy], i) => (
        <mesh key={i} geometry={rosette()} material={m.gilt} position={[sx * (W / 2 + 0.085), sy * (H / 2 + 0.085), 0.13]} />
      ))}
      <Wash position={[0, 0.05, 0.08]} width={W * 1.25} height={H * 1.6} opacity={0.22} delay={1.0} />
    </group>
  );
}
