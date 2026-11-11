// The rest of the moodboard: book-page paper star garlands, red and black ribbon swags with silver stars,
// and a photobooth corner with masquerade props.
// Like the starlit stage, every light is painted (glow sprites, emissive), never a real lamp.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { velvet } from '../textures';
import { useStore } from '../../lib/store';
import { Bulbs } from './Starlight';
import { CandleCluster, mats } from './Gallery';

type V3 = [number, number, number];
const noRay = () => null;

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function starShape(outer = 1, inner = 0.42) {
  const s = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

/** Disposes geometries/materials made in a memo when the component goes away. */
function useDispose(...things: ({ dispose(): void } | null | undefined)[]) {
  useEffect(() => () => things.forEach((t) => t?.dispose()), things); // eslint-disable-line react-hooks/exhaustive-deps
}

/* ───────────── paper stars and ribbon swags ───────────── */

/** Cream book-page paper with faint lines of type. */
function bookPage() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#efe5cf';
  x.fillRect(0, 0, 256, 256);
  const r = rng(3);
  x.fillStyle = 'rgba(70,55,40,.55)';
  for (let y = 10; y < 250; y += 9)
    for (let px = 8; px < 248; ) {
      const w = 6 + r() * 26;
      x.fillRect(px, y, w, 2.2);
      px += w + 4;
    }
  const g = x.createRadialGradient(128, 128, 60, 128, 128, 180);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(120,85,40,.25)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Strings of book-page paper stars hanging against the walls. strings: x, z, top, bottom, rotationY. */
export function PaperStarStrings({ strings }: { strings: [number, number, number, number, number][] }) {
  const { geo, mat, matrices, threads } = useMemo(() => {
    const g = new THREE.ShapeGeometry(starShape(1, 0.45));
    // map the shape's -1..1 coordinates onto the page texture
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + 0.5, uv.getY(i) * 0.5 + 0.5);
    // lit a little from within, so the pages read as ivory paper under the evening light, not grey card
    const page = bookPage();
    const m = new THREE.MeshStandardMaterial({ map: page, emissive: '#ffffff', emissiveMap: page, emissiveIntensity: 0.38, roughness: 0.9, side: THREE.DoubleSide });
    const r = rng(29);
    const mats4: THREE.Matrix4[] = [];
    const segs: number[] = [];
    const o = new THREE.Object3D();
    for (const [x, z, top, bottom, ry] of strings) {
      segs.push(x, top, z, x, bottom, z);
      // stars cover only the lowest few metres; above that it's just the thread up to the ceiling
      for (let y = Math.min(top - 0.3, bottom + 3.4); y > bottom; y -= 0.42 + r() * 0.2) {
        o.position.set(x, y, z);
        o.rotation.set(0, ry + (r() - 0.5) * 0.5, (r() - 0.5) * 0.6);
        o.scale.setScalar(0.13 + r() * 0.09);
        o.updateMatrix();
        mats4.push(o.matrix.clone());
      }
    }
    return { geo: g, mat: m, matrices: mats4, threads: segs };
  }, [strings]);
  const threadGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(threads, 3));
    return g;
  }, [threads]);
  useDispose(geo, mat, mat.map, threadGeo);
  return (
    <group>
      <lineSegments geometry={threadGeo} raycast={noRay}>
        <lineBasicMaterial color="#8a7a62" transparent opacity={0.5} />
      </lineSegments>
      <instancedMesh
        args={[geo, mat, matrices.length]}
        raycast={noRay}
        ref={(m) => {
          if (!m) return;
          matrices.forEach((mx, i) => m.setMatrixAt(i, mx));
          m.instanceMatrix.needsUpdate = true;
        }}
      />
    </group>
  );
}

/** Red and black ribbon swags between the pilasters along a wall, a silver star at each low point. */
export function RibbonSwags({ x, zs, y, drop, inward }: { x: number; zs: number[]; y: number; drop: number; inward: number }) {
  const { red, black, stars } = useMemo(() => {
    const reds: THREE.BufferGeometry[] = [];
    const blacks: THREE.BufferGeometry[] = [];
    const starAt: V3[] = [];
    for (let i = 0; i < zs.length - 1; i++) {
      const za = zs[i];
      const zb = zs[i + 1];
      for (const [list, d, twist] of [
        [reds, drop, 0.06],
        [blacks, drop * 0.78, -0.06],
      ] as [THREE.BufferGeometry[], number, number][]) {
        const pts = Array.from({ length: 17 }, (_, k) => {
          const t = k / 16;
          const s = 4 * t * (1 - t);
          return new THREE.Vector3(x + inward * s + twist * Math.sin(t * Math.PI * 4), y - d * s, za + (zb - za) * t);
        });
        list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.055, 6, false));
      }
      starAt.push([x + inward, y - drop - 0.32, (za + zb) / 2]);
    }
    const merge = (l: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(l, false)!;
      l.forEach((h) => h.dispose());
      return g;
    };
    return { red: merge(reds), black: merge(blacks), stars: starAt };
  }, [x, zs, y, drop, inward]);
  const starGeo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(starShape(), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    g.center();
    return g;
  }, []);
  useDispose(red, black, starGeo);
  return (
    <group>
      <mesh geometry={red} raycast={noRay}>
        <meshStandardMaterial color="#9e1a2b" roughness={0.5} />
      </mesh>
      <mesh geometry={black} raycast={noRay}>
        <meshStandardMaterial color="#17131a" roughness={0.45} />
      </mesh>
      <instancedMesh
        args={[starGeo, undefined, stars.length]}
        raycast={noRay}
        ref={(m) => {
          if (!m) return;
          const o = new THREE.Object3D();
          stars.forEach((p, i) => {
            o.position.set(...p);
            o.rotation.set(0, Math.sign(x) * (Math.PI / 2), 0);
            o.scale.setScalar(0.26);
            o.updateMatrix();
            m.setMatrixAt(i, o.matrix);
          });
          m.instanceMatrix.needsUpdate = true;
        }}
      >
        <meshStandardMaterial color="#e6e8ee" metalness={0.85} roughness={0.25} emissive="#3a3d48" emissiveIntensity={0.5} />
      </instancedMesh>
    </group>
  );
}

/* ───────────── photobooth and masquerade ───────────── */

/** Gold sequins: rows of round discs, each catching the light a little differently. */
function sequins() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#5a3d14';
  x.fillRect(0, 0, 256, 256);
  const r = rng(41);
  for (let row = 0; row < 22; row++)
    for (let col = 0; col < 22; col++) {
      const cx = col * 12 + (row % 2) * 6;
      const cy = row * 12;
      const b = 0.55 + r() * 0.45;
      const g = x.createRadialGradient(cx - 2, cy - 2, 0.5, cx, cy, 6.4);
      g.addColorStop(0, `rgba(255,${Math.round(236 * b)},${Math.round(170 * b)},1)`);
      g.addColorStop(0.6, `rgba(${Math.round(214 * b)},${Math.round(160 * b)},${Math.round(70 * b)},1)`);
      g.addColorStop(1, 'rgba(90,60,20,1)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, 6, 0, Math.PI * 2);
      x.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/** The moodboard's chalkboard easel sign. */
function chalkboard(draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 680;
  const x = c.getContext('2d')!;
  const paint = () => {
    x.fillStyle = '#1e2120';
    x.fillRect(0, 0, 512, 680);
    // chalk dust
    const r = rng(8);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = `rgba(230,230,225,${0.02 + r() * 0.05})`;
      x.fillRect(r() * 512, r() * 680, 2 + r() * 10, 1 + r() * 3);
    }
    x.fillStyle = '#efece4';
    x.strokeStyle = '#efece4';
    x.textAlign = 'center';
    draw(x);
  };
  paint();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  document.fonts
    ?.load('italic 60px "Cormorant Garamond"')
    .then(() => document.fonts.load('600 60px "Playfair Display"'))
    .then(() => {
      paint();
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}

function masqueradeSign(x: CanvasRenderingContext2D) {
  x.font = 'italic 54px "Cormorant Garamond", Georgia, serif';
  x.fillText('The', 256, 170);
  (x as any).letterSpacing = '3px';
  x.font = '600 52px "Playfair Display", Georgia, serif';
  x.fillText('MASQUERADE', 256, 255);
  (x as any).letterSpacing = '0px';
  x.font = 'italic 92px "Cormorant Garamond", Georgia, serif';
  x.fillText('Ball', 256, 345);
  x.lineWidth = 2.5;
  x.beginPath();
  x.moveTo(110, 395);
  x.bezierCurveTo(180, 375, 220, 415, 256, 395);
  x.bezierCurveTo(292, 375, 332, 415, 402, 395);
  x.stroke();
  x.beginPath();
  x.arc(256, 395, 7, 0, Math.PI * 2);
  x.stroke();
  (x as any).letterSpacing = '5px';
  x.font = '500 30px "Playfair Display", Georgia, serif';
  x.fillText('PROM NIGHT · 2026', 256, 470);
  (x as any).letterSpacing = '0px';
  x.font = 'italic 38px "Cormorant Garamond", Georgia, serif';
  x.fillText('strike a pose', 256, 545);
}

function maskGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.02);
  s.bezierCurveTo(-0.12, -0.1, -0.36, -0.08, -0.46, 0.04);
  s.bezierCurveTo(-0.52, 0.14, -0.5, 0.24, -0.4, 0.26);
  s.bezierCurveTo(-0.28, 0.2, -0.12, 0.2, 0, 0.13);
  s.bezierCurveTo(0.12, 0.2, 0.28, 0.2, 0.4, 0.26);
  s.bezierCurveTo(0.5, 0.24, 0.52, 0.14, 0.46, 0.04);
  s.bezierCurveTo(0.36, -0.08, 0.12, -0.1, 0, -0.02);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Path();
    eye.absellipse(sx * 0.21, 0.09, 0.1, 0.055, 0, Math.PI * 2, false, sx * -0.25);
    s.holes.push(eye);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 18 });
  // wrap it round a face
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getX(i) * p.getX(i) * 0.55);
  g.computeVertexNormals();
  return g;
}

/** A masquerade mask with a spray of feathers. */
function Mask({ position, rotation = [0, 0, 0], color, trim, feather, metal = 0.55 }: { position: V3; rotation?: V3; color: string; trim: string; feather: string; metal?: number }) {
  const geo = useMemo(maskGeometry, []);
  useDispose(geo);
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={geo} raycast={noRay}>
        <meshStandardMaterial color={color} metalness={metal} roughness={0.3} emissive={trim} emissiveIntensity={metal > 0.3 ? 0.15 : 0} />
      </mesh>
      {[-0.5, -0.1, 0.25].map((a, i) => (
        <mesh key={i} position={[0.36 + i * 0.03, 0.34 + i * 0.02, -0.02]} rotation={[0, 0, a - 0.2]} scale={[0.045, 0.3 - i * 0.04, 0.012]} raycast={noRay}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color={feather} roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0.4, 0.2, 0.01]} raycast={noRay}>
        <sphereGeometry args={[0.035, 10, 8]} />
        <meshStandardMaterial color={trim} metalness={0.8} roughness={0.25} />
      </mesh>
    </group>
  );
}

/** A brass stanchion. */
function Stanchion({ position }: { position: V3 }) {
  const m = mats();
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]} material={m.brass} raycast={noRay}>
        <cylinderGeometry args={[0.16, 0.18, 0.04, 20]} />
      </mesh>
      <mesh position={[0, 0.5, 0]} material={m.brass} raycast={noRay}>
        <cylinderGeometry args={[0.03, 0.035, 0.96, 12]} />
      </mesh>
      <mesh position={[0, 1.0, 0]} material={m.gilt} raycast={noRay}>
        <sphereGeometry args={[0.06, 14, 10]} />
      </mesh>
    </group>
  );
}

function rope(a: V3, b: V3, sag = 0.22) {
  const pts = Array.from({ length: 13 }, (_, k) => {
    const t = k / 12;
    return new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.028, 6, false);
}

/** The photobooth corner: gold sequin wall, red carpet, brass posts with red ropes, candles, masks,
 * the Masquerade Ball easel sign and pampas grass. Faces +z in its own space. */
export function Photobooth({ position, rotationY = 0 }: { position: V3; rotationY?: number }) {
  const m = mats();
  const low = useStore((s) => s.quality) !== 'high';
  const sequinTex = useMemo(sequins, []);
  const sign = useMemo(() => chalkboard(masqueradeSign), []);
  const carpet = useMemo(() => {
    const t = velvet('#7a1424').clone();
    t.repeat.set(1, 2);
    t.needsUpdate = true;
    return t;
  }, []);
  const ropes = useMemo(() => {
    const posts: V3[] = [[-0.95, 0.92, 1.2], [-0.95, 0.92, 2.9], [0.95, 0.92, 1.2], [0.95, 0.92, 2.9]];
    const g = mergeGeometries([rope(posts[0], posts[1]), rope(posts[2], posts[3])], false)!;
    return { g, posts };
  }, []);
  const sparkles = useMemo(() => {
    const r = rng(77);
    const out: number[] = [];
    for (let i = 0; i < (low ? 26 : 44); i++) out.push((r() - 0.5) * 3.2, 0.35 + r() * 2.7, 0.03);
    return out;
  }, [low]);
  useDispose(sequinTex, sign, carpet, ropes.g);
  const plumes = [-0.5, -0.32, -0.15, 0, 0.16, 0.34, 0.5];
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* the sequin wall on a slim frame */}
      <mesh position={[0, 1.75, 0]} raycast={noRay}>
        <planeGeometry args={[3.4, 3.1]} />
        <meshStandardMaterial map={sequinTex} metalness={0.8} roughness={0.32} emissive="#ffffff" emissiveMap={sequinTex} emissiveIntensity={0.22} />
      </mesh>
      {[-1.76, 1.76].map((x) => (
        <mesh key={x} position={[x, 1.65, -0.02]} material={m.giltDark} raycast={noRay}>
          <boxGeometry args={[0.1, 3.3, 0.1]} />
        </mesh>
      ))}
      <mesh position={[0, 3.32, -0.02]} material={m.giltDark} raycast={noRay}>
        <boxGeometry args={[3.62, 0.12, 0.1]} />
      </mesh>
      <group position={[0, 0, 0.02]}>
        <Bulbs points={sparkles} color="255,236,190" size={0.12} />
      </group>
      {/* red carpet with brass posts and velvet ropes */}
      <mesh position={[0, 0.012, 1.75]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRay}>
        <planeGeometry args={[1.5, 3.4]} />
        <meshStandardMaterial map={carpet} color="#ffffff" roughness={0.9} />
      </mesh>
      {ropes.posts.map((p, i) => (
        <Stanchion key={i} position={[p[0], 0, p[2]]} />
      ))}
      <mesh geometry={ropes.g} raycast={noRay}>
        <meshStandardMaterial color="#8a1526" roughness={0.6} />
      </mesh>
      {/* candles at the wall's feet */}
      <CandleCluster position={[-1.45, 0, 0.45]} light={false} />
      <CandleCluster position={[1.45, 0, 0.45]} light={false} />
      {/* masks hung on the sequin wall */}
      <Mask position={[-0.95, 2.3, 0.08]} rotation={[0, 0, 0.18]} color="#d6b064" trim="#f2d79a" feather="#1a1416" />
      <Mask position={[0.9, 1.95, 0.08]} rotation={[0, 0, -0.14]} color="#151116" trim="#d9b46a" feather="#f1ebe0" metal={0.1} />
      {/* the Masquerade Ball easel, a white mask resting on its ledge */}
      <group position={[2.25, 0, 0.55]} rotation={[0, -0.45, 0]}>
        {[-0.38, 0.38].map((x) => (
          <mesh key={x} position={[x, 0.85, 0.08]} rotation={[0.12, 0, x > 0 ? -0.05 : 0.05]} material={m.paint} raycast={noRay}>
            <boxGeometry args={[0.05, 1.75, 0.05]} />
          </mesh>
        ))}
        <mesh position={[0, 0.8, -0.32]} rotation={[-0.32, 0, 0]} material={m.paint} raycast={noRay}>
          <boxGeometry args={[0.05, 1.7, 0.05]} />
        </mesh>
        <mesh position={[0, 0.62, 0.17]} material={m.paint} raycast={noRay}>
          <boxGeometry args={[0.92, 0.05, 0.12]} />
        </mesh>
        <mesh position={[0, 1.12, 0.12]} rotation={[-0.12, 0, 0]} raycast={noRay}>
          <boxGeometry args={[0.9, 1.18, 0.03]} />
          <meshStandardMaterial color="#6b4a2e" roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.12, 0.14]} rotation={[-0.12, 0, 0]} raycast={noRay}>
          <planeGeometry args={[0.8, 1.06]} />
          <meshStandardMaterial map={sign} roughness={0.95} />
        </mesh>
        <Mask position={[0.22, 0.68, 0.24]} rotation={[-1.2, 0, 0.1]} color="#f2efe8" trim="#c9ccd4" feather="#d9b46a" metal={0.15} />
      </group>
      {/* pampas grass in a white vase */}
      <group position={[-2.35, 0, 0.7]}>
        <mesh position={[0, 0.32, 0]} raycast={noRay}>
          <cylinderGeometry args={[0.14, 0.2, 0.64, 20]} />
          <meshStandardMaterial color="#efe9df" roughness={0.4} />
        </mesh>
        {plumes.map((a, i) => (
          <group key={i} position={[0, 0.62, 0]} rotation={[Math.sin(i * 2.1) * 0.12, 0, a * 0.7]}>
            <mesh position={[0, 0.45, 0]} raycast={noRay}>
              <cylinderGeometry args={[0.008, 0.01, 0.9, 5]} />
              <meshStandardMaterial color="#b9a483" roughness={0.8} />
            </mesh>
            <mesh position={[0, 1.05, 0]} scale={[0.07, 0.36, 0.07]} raycast={noRay}>
              <sphereGeometry args={[1, 10, 10]} />
              <meshStandardMaterial color="#e8dcc6" roughness={0.95} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
