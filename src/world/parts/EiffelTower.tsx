import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../../lib/store';
import { Halo } from './Atmosphere';
import { asset } from '../../lib/base';
import { ambience, fireworkBoom, fireworkLaunch } from '../../lib/audio';

// The illuminated Eiffel Tower.
// Geometry follows the real profile: four splayed legs (exponential curve) that
// merge into a single shaft at the 2nd floor, three platforms, the decorative
// arches under the 1st floor, the campanile and antenna.
// The ironwork is not modelled member by member: every face is a ribbon whose
// fragment shader draws anti-aliased lattice (edge girders, rungs, X-bracing and
// a finer secondary lattice). Additive blending lets front and back faces
// overlap the way the real tower's lit lattice reads at night.

const H = 300;
// Half-widths measured from the real tower (base 125 m, 1st floor 65 m, 2nd 40 m, 3rd ~18 m),
// smoothly interpolated so the legs keep their famous concave sweep.
const PROFILE: [number, number][] = [
  [0, 62.5],
  [30, 46],
  [57, 33],
  [85, 25.5],
  [115, 20],
  [160, 15.5],
  [210, 12],
  [250, 10],
  [276, 9],
  [300, 5],
];
const halfW = (y: number) => {
  const i = Math.max(0, PROFILE.findIndex((p) => p[0] >= y) - 1);
  const [y0, w0] = PROFILE[i];
  const [y1, w1] = PROFILE[Math.min(i + 1, PROFILE.length - 1)];
  const t = y1 === y0 ? 0 : THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);
  // cosine ease between samples avoids kinks
  return THREE.MathUtils.lerp(w0, w1, (1 - Math.cos(t * Math.PI)) / 2);
};
/** inward depth of each leg's square section; legs fully merge at y = 115 */
const legSize = (y: number) => THREE.MathUtils.lerp(16, halfW(115), Math.pow(THREE.MathUtils.smoothstep(y, 0, 115), 1.5));

type Edge = (y: number) => THREE.Vector3;

/** A face strip between two edge curves; u runs across (0..1), v accumulates so lattice cells stay ~square. */
function ribbon(y0: number, y1: number, steps: number, a: Edge, b: Edge, cell = 1) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let v = 0;
  let prevY = y0;
  for (let i = 0; i <= steps; i++) {
    const y = y0 + ((y1 - y0) * i) / steps;
    const pa = a(y);
    const pb = b(y);
    const w = Math.max(pa.distanceTo(pb), 3.5);
    if (i > 0) v += (y - prevY) / (w * cell);
    prevY = y;
    pos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
    uv.push(0, v, 1, v);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function buildTower() {
  const parts: THREE.BufferGeometry[] = [];
  const corners: [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  // ── four legs, 0 → 115 m
  for (const [sx, sz] of corners) {
    const outer = (y: number) => halfW(y);
    const inner = (y: number) => halfW(y) - legSize(y);
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    parts.push(ribbon(0, 115, 46, (y) => P(sx * outer(y), y, sz * inner(y)), (y) => P(sx * outer(y), y, sz * outer(y)), 0.9)); // outer x face
    parts.push(ribbon(0, 115, 46, (y) => P(sx * inner(y), y, sz * outer(y)), (y) => P(sx * outer(y), y, sz * outer(y)), 0.9)); // outer z face
    parts.push(ribbon(0, 115, 46, (y) => P(sx * inner(y), y, sz * inner(y)), (y) => P(sx * inner(y), y, sz * outer(y)), 0.9)); // inner x face
    parts.push(ribbon(0, 115, 46, (y) => P(sx * inner(y), y, sz * inner(y)), (y) => P(sx * outer(y), y, sz * inner(y)), 0.9)); // inner z face
  }
  // ── single shaft, 115 → 276 m
  const top = 276;
  for (const [sx, sz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const a: Edge = (y) => (sx ? new THREE.Vector3(sx * halfW(y), y, -halfW(y)) : new THREE.Vector3(-halfW(y), y, sz * halfW(y)));
    const b: Edge = (y) => (sx ? new THREE.Vector3(sx * halfW(y), y, halfW(y)) : new THREE.Vector3(halfW(y), y, sz * halfW(y)));
    parts.push(ribbon(115, top, 60, a, b, 1.1));
  }
  // ── campanile above the top platform
  const cw = (y: number) => THREE.MathUtils.lerp(4.2, 1.6, (y - top) / 24);
  for (const [sx, sz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const a: Edge = (y) => (sx ? new THREE.Vector3(sx * cw(y), y, -cw(y)) : new THREE.Vector3(-cw(y), y, sz * cw(y)));
    const b: Edge = (y) => (sx ? new THREE.Vector3(sx * cw(y), y, cw(y)) : new THREE.Vector3(cw(y), y, sz * cw(y)));
    parts.push(ribbon(top, top + 24, 6, a, b, 0.7));
  }
  // ── decorative arches under the 1st floor, one per face
  for (let k = 0; k < 4; k++) {
    const rot = new THREE.Matrix4().makeRotationY((k * Math.PI) / 2);
    const curve = (t: number, lift: number) => {
      const yEnd = 22;
      const yTop = 50;
      const a = Math.PI * t;
      const y = yEnd + Math.sin(a) * (yTop - yEnd) + lift;
      const span = halfW(y) - legSize(y) * 0.55;
      return new THREE.Vector3(-Math.cos(a) * span, y, halfW(y) + 0.3).applyMatrix4(rot);
    };
    const g = ribbon(0, 1, 40, (t) => curve(t, 0), (t) => curve(t, 3.2), 0.03);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

const latticeVert = `
  varying vec2 vUv; varying float vY;
  void main(){ vUv = uv; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const latticeFrag = `
  uniform float uH; uniform float uIntensity;
  varying vec2 vUv; varying float vY;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ln(float d, float w){ float fw = fwidth(d) * 1.3; return 1.0 - smoothstep(w - fw, w + fw, abs(d)); }
  void main(){
    float u = vUv.x; float v = vUv.y;
    float fv = fract(v);
    vec2 cell = vec2(floor(u * 3.0), floor(v));
    // girders: outer edges strongest, rungs, then the X-bracing
    float edge = max(ln(u, 0.05), ln(u - 1.0, 0.05));
    float rung = ln(min(fv, 1.0 - fv), 0.024);
    float x1 = ln(fv - u, 0.022);
    float x2 = ln(fv - (1.0 - u), 0.022);
    // secondary lattice fades out when cells get too small on screen (no shimmer)
    float cellPx = 1.0 / max(fwidth(v), 1e-4);
    float fineFade = smoothstep(9.0, 30.0, cellPx);
    vec2 g2 = vec2(u * 3.0, v * 3.0);
    float f2 = fract(g2.y); float u2 = fract(g2.x);
    float fine = max(ln(f2 - u2, 0.045), ln(f2 - (1.0 - u2), 0.045)) * 0.45 * fineFade;
    float m = max(max(edge, rung * 0.8), max(max(x1, x2) * 0.7, fine));
    // uneven illumination: each panel catches the floodlights differently
    float lit = 0.72 + 0.28 * hash(cell);
    float h = clamp(vY / uH, 0.0, 1.0);
    // warm sodium gold, slightly deeper high up where the floodlights fade
    vec3 gold = mix(vec3(0.95, 0.58, 0.20), vec3(0.78, 0.40, 0.13), smoothstep(0.1, 0.95, h));
    vec3 col = gold * (m * lit * 0.85 + 0.035);
    // a few bright lamp points at girder junctions
    float node = ln(min(fv, 1.0 - fv), 0.05) * max(ln(u, 0.08), ln(u - 1.0, 0.08)) * step(0.6, hash(cell + 3.1));
    col += vec3(1.0, 0.85, 0.6) * node * 0.5;
    gl_FragColor = vec4(col * uIntensity, 1.0);
  }`;

function friezeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2a1608';
  x.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 16; i++) {
    const cx = i * 32 + 16;
    x.fillStyle = '#ffc070';
    x.beginPath();
    x.moveTo(cx - 12, 54);
    x.lineTo(cx - 12, 26);
    x.arc(cx, 26, 12, Math.PI, 0);
    x.lineTo(cx + 12, 54);
    x.closePath();
    x.fill();
    x.fillStyle = '#2a1608';
    x.beginPath();
    x.moveTo(cx - 8, 54);
    x.lineTo(cx - 8, 28);
    x.arc(cx, 28, 8, Math.PI, 0);
    x.lineTo(cx + 8, 54);
    x.fill();
  }
  x.fillStyle = '#ffd08a';
  x.fillRect(0, 0, 512, 5);
  x.fillRect(0, 59, 512, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function ProceduralTower() {
  const geo = useMemo(buildTower, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: latticeVert,
        fragmentShader: latticeFrag,
        uniforms: { uH: { value: H }, uIntensity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      }),
    [],
  );
  const frieze = useMemo(() => {
    const t = friezeTexture();
    t.repeat.set(4, 1);
    return t;
  }, []);

  const windows = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const x = c.getContext('2d')!;
    x.fillStyle = '#241307';
    x.fillRect(0, 0, 256, 32);
    for (let i = 0; i < 32; i++) {
      x.fillStyle = Math.random() > 0.25 ? '#ffd9a0' : '#5a3412';
      x.fillRect(i * 8 + 2, 9, 4, 14);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    return t;
  }, []);
  const glowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `varying vec2 vUv; void main(){
          vec2 p = (vUv - vec2(0.5, 0.42)) * vec2(2.6, 1.0);
          float d = length(p);
          float a = exp(-d * d * 7.0) * 0.16 + exp(-d * d * 30.0) * 0.08;
          gl_FragColor = vec4(1.0, 0.62, 0.28, a);
        }`,
      }),
    [],
  );

  const platforms = [
    { y: 57, w: halfW(57) * 2 + 3, h: 6, frieze: true },
    { y: 115, w: halfW(115) * 2 + 2, h: 4.5, frieze: false },
    { y: 276, w: halfW(276) * 2 + 3, h: 4, frieze: false },
  ];

  return (
    <group>
      {/* mist scattering the floodlights around the tower */}
      <mesh position={[0, 150, -40]} material={glowMat}>
        <planeGeometry args={[340, 420]} />
      </mesh>
      <mesh geometry={geo} material={mat} frustumCulled={false} />
      {platforms.map((p) => (
        <group key={p.y} position={[0, p.y, 0]}>
          <mesh>
            <boxGeometry args={[p.w, p.h, p.w]} />
            {p.frieze ? (
              <meshBasicMaterial map={frieze} color="#b97a3a" fog={false} />
            ) : (
              <meshBasicMaterial map={windows} color="#c08040" fog={false} />
            )}
          </mesh>
          <mesh position={[0, p.h / 2, 0]}>
            <boxGeometry args={[p.w + 0.8, 0.7, p.w + 0.8]} />
            <meshBasicMaterial color="#d99545" fog={false} />
          </mesh>
          <mesh position={[0, -p.h / 2, 0]}>
            <boxGeometry args={[p.w + 0.3, 0.45, p.w + 0.3]} />
            <meshBasicMaterial color="#a8642a" fog={false} />
          </mesh>
        </group>
      ))}
      {/* antenna + aviation light */}
      <mesh position={[0, 300 + 12, 0]}>
        <cylinderGeometry args={[0.35, 0.8, 24, 6]} />
        <meshBasicMaterial color="#c98a4a" fog={false} />
      </mesh>
      <mesh position={[0, 325, 0]}>
        <sphereGeometry args={[1.4, 8, 8]} />
        <meshBasicMaterial color="#ff4a3a" fog={false} />
      </mesh>
    </group>
  );
}

/** Loads a licensed glTF/GLB of the tower from /public/models/eiffel.glb if present.
 * The model is normalised to the tower's real height (300 units, base at y = 0), so
 * every camera pose and the street placement keep working. Falls back to the procedural tower. */
// Split glTF (+ .bin + texture files) rather than one .glb: hosts with a strict Content-Security-Policy
// (e.g. Embarko blocks blob: URLs) can't decode textures embedded in a .glb, which made the tower flat gold.
const GLB_URL = asset('models/eiffel/eiffel.gltf');
let glbPromise: Promise<THREE.Object3D | null> | null = null;
const towerMats = new Set<THREE.MeshStandardMaterial>();
/** The loaded model's base width against the real profile's (125 m), so the beacon sits at its summit. */
let glbFit = 0.92;

/** Fetches and normalises the tower once per page load (started early, shared by all mounts). */
function loadGlb(): Promise<THREE.Object3D | null> {
  if (glbPromise) return glbPromise;
  glbPromise = Promise.resolve()
    .then(async () => {
      // the model is meshopt-compressed (13 MB -> 3.6 MB); the decoder unpacks it on the GPU-friendly path
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(GLB_URL);
      const root = gltf.scene;
      const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      root.scale.setScalar(300 / size.y);
      root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(root);
      // how wide this model stands against the real profile
      glbFit = THREE.MathUtils.clamp(Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 125, 0.7, 1.1);
      root.position.set(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          // stop fog from swallowing the distant tower, and warm the lit export to gold
          std.fog = false;
          std.color.set('#f2c47c');
          if (std.emissive) {
            std.emissive.set('#ffb65e');
            std.emissiveIntensity = 1.6;
          }
          towerMats.add(std);
          std.needsUpdate = true;
        });
      });
      return root;
    })
    .catch(() => null);
  return glbPromise;
}

type GlbState = { status: 'loading' } | { status: 'ready'; obj: THREE.Object3D } | { status: 'failed' };

function useGlbTower(): GlbState {
  const [state, setState] = useState<GlbState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    loadGlb().then((obj) => {
      if (alive) setState(obj ? { status: 'ready', obj } : { status: 'failed' });
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** The lit tower with a warm golden glow. */
function GoldenTower({ obj }: { obj: THREE.Object3D }) {
  const pulse = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    pulse.current.scale.setScalar(1 + Math.sin(t * 0.9) * 0.015);
    // the illumination breathes, barely
    const glow = 1.6 + Math.sin(t * 0.7) * 0.08 + Math.sin(t * 1.9) * 0.03;
    towerMats.forEach((m) => (m.emissiveIntensity = glow));
  });
  return (
    <group>
      {/* `visible`: reused between visits, and a suspended room switch can leave it hidden */}
      <primitive object={obj} visible />
      <group ref={pulse}>
        {/* soft golden halo around the whole tower */}
        <Halo position={[0, 150, -30]} scale={460} color="255,180,90" opacity={0.3} />
        <Halo position={[0, 40, -30]} scale={260} color="255,170,80" opacity={0.24} />
        <Halo position={[0, 295, 0]} scale={70} color="255,210,140" opacity={0.55} />
      </group>
    </group>
  );
}

/** Fade every material under `root` toward `k` (0..1). Lattice shaders fade through their intensity uniform. */
function setFade(root: THREE.Object3D, k: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.material) return;
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
      const mat = m as THREE.Material & { uniforms?: Record<string, { value: number }> };
      if (mat.uniforms?.uIntensity) {
        mat.userData.base ??= mat.uniforms.uIntensity.value;
        mat.uniforms.uIntensity.value = mat.userData.base * k;
        return;
      }
      mat.userData.baseOpacity ??= mat.opacity;
      mat.userData.baseTransparent ??= mat.transparent;
      if (!mat.transparent) {
        mat.transparent = true;
        mat.needsUpdate = true;
      }
      mat.opacity = mat.userData.baseOpacity * k;
    });
  });
}
/** Back to fully opaque rendering once the fade is over (cheaper, correct sorting). */
function settle(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.material) return;
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mat) => {
      if (mat.userData.baseOpacity === undefined) return;
      mat.opacity = mat.userData.baseOpacity;
      if (mat.transparent !== mat.userData.baseTransparent) {
        mat.transparent = mat.userData.baseTransparent;
        mat.needsUpdate = true;
      }
    });
  });
}

/* ───────────── the show: beacon and fireworks ─────────────
 * What the real tower does on its best nights. Everything here is points and two cones drawn
 * additively by small shaders: no lights, nothing computed per frame on the CPU but one clock. */

// uFit: the screen's size against a laptop's (1 = laptop), so glows never outgrow a phone's sky
const SHOW_UNIFORMS = { uTime: { value: 0 }, uPx: { value: 1 }, uFit: { value: 1 } };

/** The lighthouse at the summit: two long beams sweeping the sky. */
function TowerBeacon() {
  const turn = useRef<THREE.Group>(null!);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: `varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        // brightest at the lamp, thinning along the beam
        fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(1.0, 0.9, 0.7, pow(vY, 5.0) * 0.16 + pow(vY, 40.0) * 0.5); }`,
      }),
    [],
  );
  useFrame(({ clock }) => {
    turn.current.rotation.y = clock.elapsedTime * 0.28;
  });
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <group ref={turn} position={[0, 292, 0]}>
      {[0, Math.PI].map((r) => (
        <group key={r} rotation={[0, r, 0.05]}>
          <mesh rotation={[0, 0, Math.PI / 2]} position={[330, 0, 0]} material={mat}>
            <coneGeometry args={[26, 660, 20, 1, true]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* Fireworks in the sky behind the tower, staged like a film's climax: big, dense, glowing shells
 * that fill the sky, several at once, in vivid colours.
 *
 * Each slot launches a rocket now and then (a rising streak), it pops (a white-hot flash, every
 * spark swelling for an instant) and opens into one of five shells: a round peony, a long-trailed
 * chrysanthemum, a drooping gold willow that glitters as it falls, a tilted ring, or a strobing
 * crackle shell. Many shells have an inner core of another colour, stars that change colour as they
 * fall, and a cloud of twinkling glitter dust. Smoke lingers, lit by its own burst. Every burst
 * washes the tower and the street in its colour, and (sound on) the rocket whistles up, the boom
 * arrives a beat after the flash, like real distance, with an echo, and crackle shells crackle.
 * Cued to the song: a calm prelude, then a cascade that builds to an opening volley across the whole
 * sky 6 s after the first note, and from then on every slot keeps cycling so the sky stays at full peak.
 *
 * The CPU picks each shell when its rocket is lit (where, which kind, which colours) and hands that
 * to the shader as per-slot uniforms; the flight itself is worked out in the vertex shader. So the
 * light and the sound always match what is on screen.
 * Point kinds: 0 = spark (with `tail` 0..1 back along its path), 1 = rocket streak, 2 = flash,
 * 3 = smoke, 4 = glitter dust. */

const RISE = 1.25; // seconds from launch to pop
/** How much the fireworks are lighting the street right now (k, 0..~1.6) and in what colour. The
 *  street's sky light reads this every frame, so walls and cobbles flicker with the bursts on every
 *  device, at no extra cost (no extra light). */
export const SKY_FLASH = { k: 0, colour: new THREE.Color(1, 0.8, 0.5) };
/** Bump `n` to ask the show for an extra shell or two right now (a guest tapped the tower). */
export const FIREWORK_REQUEST = { n: 0 };
// how long each shell kind stays in the sky after its pop (peony, chrysanthemum, willow, ring, strobe, sunburst)
const LIFE = [3.0, 3.0, 4.4, 2.6, 2.6, 2.4];
const MUSIC_CUE = 6; // the sky is full this many seconds after the song starts
// the same order as pal() in the shader
const PALETTE = [
  new THREE.Color(1.0, 0.72, 0.18), // 0 gold
  new THREE.Color(1.0, 0.9, 0.65), // 1 white gold
  new THREE.Color(1.0, 0.12, 0.18), // 2 red
  new THREE.Color(0.62, 0.22, 1.0), // 3 violet
  new THREE.Color(0.2, 0.45, 1.0), // 4 blue
  new THREE.Color(1.0, 0.45, 0.08), // 5 orange
  new THREE.Color(1.0, 0.15, 0.62), // 6 magenta
  new THREE.Color(0.15, 0.85, 1.0), // 7 cyan
  new THREE.Color(0.25, 1.0, 0.35), // 8 green
];
const COLOUR_WEIGHTS = [0.14, 0.06, 0.14, 0.12, 0.12, 0.1, 0.14, 0.08, 0.1];
const pickColour = () => {
  let r = Math.random();
  for (let i = 0; i < COLOUR_WEIGHTS.length; i++) if ((r -= COLOUR_WEIGHTS[i]!) < 0) return i;
  return 0;
};
// 0 peony, 1 chrysanthemum, 2 willow, 3 ring, 4 strobe, 5 gold sunburst (long straight streaks)
const pickType = (finale: boolean) => {
  const r = Math.random();
  if (finale) return r < 0.3 ? 2 : r < 0.55 ? 5 : r < 0.8 ? 1 : 0;
  return r < 0.26 ? 0 : r < 0.48 ? 1 : r < 0.6 ? 2 : r < 0.72 ? 3 : r < 0.84 ? 4 : 5;
};

function Fireworks({ slots, finale, sparks, tail, dust, flash, skyFlash }: { slots: number; finale: number; sparks: number; tail: number; dust: number; flash: boolean; skyFlash: boolean }) {
  const N = slots + finale;
  const geo = useMemo(() => {
    const rocket = 10;
    const per = sparks * tail + dust + rocket + 2;
    const n = N * per;
    const dir = new Float32Array(n * 3);
    const info = new Float32Array(n * 4); // slot, seed, kind, tail
    const v = new THREE.Vector3();
    let i = 0;
    for (let s = 0; s < N; s++) {
      for (let k = 0; k < sparks; k++) {
        v.randomDirection();
        const seed = Math.random();
        for (let t = 0; t < tail; t++, i++) {
          dir.set([v.x, v.y, v.z], i * 3);
          info.set([s, seed, 0, t / tail], i * 4);
        }
      }
      for (let k = 0; k < dust; k++, i++) {
        v.randomDirection().multiplyScalar(0.25 + 0.85 * Math.cbrt(Math.random()));
        dir.set([v.x, v.y, v.z], i * 3);
        info.set([s, Math.random(), 4, 0], i * 4);
      }
      for (let t = 0; t < rocket; t++, i++) info.set([s, Math.random(), 1, t / rocket], i * 4);
      info.set([s, 0.5, 2, 0], i++ * 4);
      info.set([s, 0.5, 3, 0], i++ * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('info', new THREE.BufferAttribute(info, 4));
    return g;
  }, [N, sparks, tail, dust]);

  // per slot: B = burst centre + launch time, P = type, colour A, colour B, radius,
  // Q = ring tilt, big, core colour, colour-change (0/1)
  const shells = useMemo(
    () => ({
      B: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, -1e5)),
      P: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 100)),
      Q: Array.from({ length: N }, () => new THREE.Vector4(0, 0, -1, 0)),
    }),
    [N],
  );

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: { uTime: SHOW_UNIFORMS.uTime, uPx: SHOW_UNIFORMS.uPx, uFit: SHOW_UNIFORMS.uFit, uB: { value: shells.B }, uP: { value: shells.P }, uQ: { value: shells.Q } },
        vertexShader: `
          #define N ${N}
          attribute vec3 dir; attribute vec4 info; uniform float uTime; uniform float uPx; uniform float uFit;
          uniform vec4 uB[N]; uniform vec4 uP[N]; uniform vec4 uQ[N];
          varying float vA; varying vec3 vCol; varying float vSoft;
          vec3 pal(float i){
            return i < 0.5 ? vec3(1.0, 0.72, 0.18) : i < 1.5 ? vec3(1.0, 0.9, 0.65) : i < 2.5 ? vec3(1.0, 0.12, 0.18)
                 : i < 3.5 ? vec3(0.62, 0.22, 1.0) : i < 4.5 ? vec3(0.2, 0.45, 1.0) : i < 5.5 ? vec3(1.0, 0.45, 0.08)
                 : i < 6.5 ? vec3(1.0, 0.15, 0.62) : i < 7.5 ? vec3(0.15, 0.85, 1.0) : vec3(0.25, 1.0, 0.35);
          }
          float h(float n){ return fract(sin(n) * 43758.5453); }
          void main(){
            int s = int(info.x + 0.5); float seed = info.y; float kind = info.z; float back = info.w;
            vec4 B = uB[s]; vec4 P = uP[s]; vec4 Q = uQ[s];
            vec3 c = B.xyz; float age = uTime - B.w; float t = age - ${RISE.toFixed(2)};
            float type = P.x; float R = P.w; float big = Q.y;
            float a = 0.0; float size = 0.0; vec3 p = c; vec3 col = vec3(1.0);
            vSoft = 0.0;
            bool willow = type > 1.5 && type < 2.5;
            if (kind < 0.5) {
              // short trails that streak outward, not long drips
              bool sun = type > 4.5;
              float spacing = type < 0.5 ? 0.16 : type < 1.5 ? 0.3 : willow ? 0.42 : type < 3.5 ? 0.14 : sun ? 0.34 : 0.09;
              float life = type < 1.5 ? 3.0 : willow ? 4.4 : sun ? 2.4 : 2.6;
              float speed = willow ? 1.7 : sun ? 3.6 : 2.8;
              // air drag: sparks sink at a gentle, steady pace instead of plunging
              float sink = willow ? 26.0 : sun ? 6.0 : 14.0;
              float ts = t - back * spacing;
              vec3 d = dir;
              if (type > 2.5 && type < 3.5) {
                // a ring: the sparks flattened onto a tilted plane
                d = normalize(vec3(dir.x, dir.y * 0.05, dir.z));
                float ct = cos(Q.x); float st = sin(Q.x);
                d = vec3(d.x, d.y * ct - d.z * st, d.y * st + d.z * ct);
              }
              // an inner core of another colour on many shells (the pistil)
              bool core = Q.z > -0.5 && seed < 0.32 && !(type > 2.5 && type < 3.5);
              float rr = core ? 0.45 : 0.72 + 0.28 * seed;
              float k = 1.0 - exp(-max(ts, 0.0) * speed);
              float tp = max(ts, 0.0);
              p = c + d * R * k * rr - vec3(0.0, sink * tp * tp / (1.0 + tp), 0.0);
              a = step(0.0, ts) * step(ts, life) * (1.0 - smoothstep(life * 0.4, life, ts));
              a *= 1.0 - back * 0.75;
              float flick = step(0.5, fract(sin(seed * 91.7 + floor(uTime * 18.0)) * 43758.5453));
              if (type > 3.5) a *= mix(0.2, 1.4, flick);                                   // strobe all the way
              else a *= mix(1.0, 0.4 + 0.6 * flick, smoothstep(life * 0.4, life * 0.75, ts)); // glitter as they fall
              vec3 body = (abs(P.z - P.y) > 0.5 && seed > 0.66) ? pal(P.z) : pal(P.y);
              if (core) body = pal(Q.z);
              if (Q.w > 0.5 && !core) body = mix(body, pal(P.z), smoothstep(0.9, 2.0, ts));     // stars that change colour
              if (willow) body = mix(pal(0.0), vec3(1.0, 0.55, 0.22), smoothstep(0.6, life, ts)); // gold to ember
              if (sun) body = mix(vec3(1.0, 0.95, 0.75), pal(P.y), 0.5 + 0.5 * seed);
              col = mix(vec3(1.0, 0.97, 0.88), body, smoothstep(0.0, 0.22, ts));                 // white hot, then colour
              float pop = step(0.0, ts) * exp(-max(ts, 0.0) * 7.0);                              // the instant of the pop
              size = (3.8 + 3.0 * seed) * (1.0 - back * 0.55) * (1.0 + 1.8 * pop) * (big > 0.5 ? 1.3 : 1.0);
              a *= 1.0 + 0.9 * pop;
              vSoft = 0.35 * smoothstep(0.4, 1.0, uFit); // a soft halo round every star, small on phones
            } else if (kind > 3.5) {
              // glitter dust: specks that hang in the burst and twinkle
              float ts = t - 0.25 - seed * 0.5;
              float life = 2.5 + seed * 2.5;
              float k = 1.0 - exp(-max(ts, 0.0) * 1.8);
              float tq = max(ts, 0.0);
              p = c + dir * R * 1.05 * k - vec3(0.0, 7.0 * tq * tq / (1.0 + tq), 0.0);
              float tw = step(0.62, h(seed * 133.1 + floor(uTime * 12.0 + seed * 7.0)));
              a = step(0.0, ts) * step(ts, life) * (1.0 - smoothstep(life * 0.5, life, ts)) * tw * 1.3;
              col = mix(h(seed * 5.7) > 0.5 ? pal(P.z) : pal(P.y), vec3(1.0, 0.95, 0.85), 0.15 + 0.35 * h(seed * 17.3));
              size = 1.8 + 1.6 * h(seed * 9.1);
            } else if (kind < 1.5) {
              // the rocket: a short golden streak climbing to the burst point, wobbling a little
              float r = clamp((age - back * 0.16) / ${RISE.toFixed(2)}, 0.0, 1.0);
              float e = 1.0 - (1.0 - r) * (1.0 - r);
              p = vec3(c.x + sin(e * 6.0 + c.x) * 2.5, mix(40.0, c.y, e), c.z);
              a = step(back * 0.16, age) * step(age, ${RISE.toFixed(2)}) * (1.0 - back) * 1.1;
              col = vec3(1.0, 0.82, 0.5);
              size = 3.0 * (1.0 - back * 0.7);
            } else if (kind < 2.5) {
              // the flash: a white-hot bloom that lights the sky for an instant
              a = step(0.0, t) * exp(-t * 9.0) * 0.55;
              col = mix(vec3(1.0, 0.9, 0.72), pal(P.y), 0.55);
              size = (big > 0.5 ? 190.0 : 140.0) * (0.7 + 0.3 * exp(-t * 6.0)) * uFit;
              vSoft = 1.0;
            } else {
              // the colour wash: a big soft cloud of the shell's own colour that floods the sky round
              // the burst and lingers, the way real smoke glows over a fireworks show
              a = step(0.0, t) * smoothstep(0.0, 0.18, t) * exp(-t * 0.85) * 0.2 * mix(0.45, 1.0, smoothstep(0.45, 1.0, uFit));
              p = c + vec3(t * 2.0, -t * 5.0, 0.0);
              col = mix(pal(P.y), pal(P.z), 0.35);
              size = (big > 0.5 ? 760.0 : 560.0) * (0.75 + 0.25 * min(t, 1.0)) * uFit;
              vSoft = 2.0;
            }
            // sparks: fine points on phones (half size there), barely changed on laptops
            if (vSoft < 0.99) size *= pow(uFit, mix(1.0, 0.5, smoothstep(0.55, 0.85, uFit)));
            vA = a; vCol = col;
            gl_PointSize = uPx * size * step(0.004, a);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `varying float vA; varying vec3 vCol; varying float vSoft;
          void main(){
            float d = length(gl_PointCoord - 0.5);
            // a crisp star: a solid disc with a white-hot centre, not a blurry dot
            float core = smoothstep(0.5, 0.36, d) + 0.7 * smoothstep(0.22, 0.0, d);
            float glow = exp(-d * d * 18.0);
            float halo = exp(-d * d * 7.0);
            float wash = exp(-d * d * 11.0) * smoothstep(0.5, 0.3, d);
            float shape = vSoft > 1.5 ? wash : vSoft > 0.99 ? glow : core + halo * vSoft;
            gl_FragColor = vec4(vCol, shape * vA);
          }`,
      }),
    [N, shells],
  );
  useEffect(() => () => (geo.dispose(), mat.dispose()), [geo, mat]);

  // ---- the director: launches, finales, the flash of light, the sound ----
  const points = useRef<THREE.Points>(null!);
  const light = useRef<THREE.PointLight>(null);
  const next = useRef<number[]>([]);
  const bursts = useRef<{ at: number; slot: number; done: boolean }[]>([]);
  // when each slot last launched, and the last tower-tap request served
  const lastLaunch = useRef<number[]>([]);
  const served = useRef(FIREWORK_REQUEST.n);
  const glow = useRef({ at: -100, big: false, colour: new THREE.Color() });
  const camera = useThree((s) => s.camera);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  // sound budget: the times of recent sounds, so at full peak there are at most a few a second
  const launchTimes = useRef<number[]>([]);
  const boomTimes = useRef<number[]>([]);
  const allow = (list: number[], now: number, max: number) => {
    while (list.length && now - list[0]! > 1) list.shift();
    if (list.length >= max) return false;
    list.push(now);
    return true;
  };

  const launch = (i: number, now: number) => {
    lastLaunch.current[i] = now;
    const isFinale = i >= slots;
    const j = i - slots;
    const B = shells.B[i]!;
    // the whole sky: from just over the tower up past the FAREWELL letters, across the gap between the roofs
    const x = isFinale ? -260 + (520 * (j + 0.5)) / finale + (Math.random() - 0.5) * 50 : (Math.random() * 2 - 1) * 235;
    // a third burst nearer, over the street in front of the tower: they fill the frame
    const near = Math.random() < (isFinale ? 0.5 : 0.35);
    const y = near ? 520 + Math.random() * 560 : isFinale ? 300 + Math.random() * 720 : 240 + Math.random() * 820;
    B.set(near ? x * 0.7 : x, y, near ? 160 + Math.random() * 320 : -130 - 100 * Math.random(), now);
    // high shells open wider, so they still bloom full up there
    const lift = 1 + 0.9 * Math.max(0, (y - 240) / 820);
    const type = pickType(isFinale);
    const colA = type === 2 || type === 5 ? (Math.random() < 0.7 ? 0 : 1) : pickColour();
    const colB = Math.random() < 0.55 ? pickColour() : colA;
    const big = isFinale || Math.random() < 0.25;
    shells.P[i]!.set(type, colA, colB, (115 + Math.random() * 85) * (big ? 1.35 : 1) * lift);
    // ring tilt, big, inner core colour (-1 = none), colour-changing stars
    shells.Q[i]!.set((Math.random() * 2 - 1) * 1.2, big ? 1 : 0, Math.random() < 0.55 ? pickColour() : -1, Math.random() < 0.4 ? 1 : 0);
    bursts.current.push({ at: now + RISE, slot: i, done: false });
    // at full peak, cap the whistles so it stays a show, not noise
    if (allow(launchTimes.current, now, big ? 3 : 2)) fireworkLaunch(pan(i), RISE, big);
  };
  // left/right in the stereo field: where the shell is on screen
  const pan = (i: number) => {
    const B = shells.B[i]!;
    tmp.set(B.x, B.y, B.z).applyMatrix4(points.current.matrixWorld).project(camera);
    return THREE.MathUtils.clamp(tmp.x, -1, 1) * 0.8;
  };

  // dev copy only: window.__fwFinale() fires the finale now (for checking the show)
  const clockNow = useRef(0);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __fwFinale?: () => void }).__fwFinale = () => {
      for (let j = 0; j < finale; j++) next.current[slots + j] = clockNow.current + 0.05 + j * 0.25;
    };
  }, [slots, finale]);

  // The show is cued to the song: a calm prelude until it starts, then a cascade that builds so the
  // opening volley fills the sky exactly MUSIC_CUE seconds after the first note.
  const mountedAt = useRef<number | null>(null);
  const cued = useRef(false);
  const opened = useRef(false);
  const prelude = Math.min(3, slots);
  /** Schedule the cascade and the opening volley so the volley pops at clock time T. */
  const openShow = (now: number, T: number) => {
    for (let i = 0; i < slots; i++) next.current[i] = Math.max(now + 0.05, T - RISE - (slots - 1 - i) * 0.32 - Math.random() * 0.25);
    for (let j = 0; j < finale; j++) next.current[slots + j] = Math.max(now + 0.05, T - RISE + j * 0.05);
    opened.current = true;
  };

  useFrame(({ clock }, dt) => {
    const now = clock.elapsedTime;
    clockNow.current = now;
    SKY_FLASH.k *= Math.exp(-Math.min(dt, 0.1) * 2.6);
    // a guest tapped the tower: up to two slots whose last shell has fully faded launch now
    if (served.current !== FIREWORK_REQUEST.n) {
      served.current = FIREWORK_REQUEST.n;
      let fired = 0;
      for (let i = 0; i < slots && fired < 2; i++) {
        const life = RISE + (LIFE[shells.P[i]!.x | 0] ?? 3) + 0.2;
        if (now - (lastLaunch.current[i] ?? -100) > life) {
          next.current[i] = now + 0.05 + fired * 0.35;
          fired++;
        }
      }
    }
    if (mountedAt.current === null) {
      mountedAt.current = now;
      // before the song: a calm prelude, a shell now and then
      next.current = Array.from({ length: N }, (_, i) => (i < prelude ? now + 0.8 + i * 1.6 : Infinity));
    }
    // the song starting is the cue
    const started = ambience.musicStartedAt;
    if (!cued.current && started !== null) {
      cued.current = true;
      const T = now + (started - performance.now()) / 1000 + MUSIC_CUE;
      if (T > now + RISE) openShow(now, T);
      else if (!opened.current) openShow(now, now + RISE + 2); // the song was already playing: open at once
    }
    // no song (sound off, or none set): open anyway after a short wait
    if (!opened.current && now - mountedAt.current > 9) openShow(now, now + RISE + 3);
    for (let i = 0; i < N; i++) {
      const due = next.current[i]!;
      if (now < due) continue;
      if (now - due > 3) {
        // the page was asleep: pick up the rhythm again instead of firing everything at once
        next.current[i] = now + Math.random() * 2;
        continue;
      }
      launch(i, now);
      // a slot goes again only once its shell has fully faded (relaunching sooner would wipe sparks
      // still in the sky). After the opening volley every slot, the volley ones too, keeps cycling
      // like this: the sky stays at the grand blast's full peak.
      const busy = RISE + LIFE[shells.P[i]!.x | 0]! + 0.15;
      next.current[i] = now + (opened.current ? busy + Math.random() * 0.9 : Math.max(busy, 4 + Math.random() * 4));
    }
    // pops: light and boom
    for (const b of bursts.current) {
      if (b.done || now < b.at) continue;
      b.done = true;
      const P = shells.P[b.slot]!;
      const big = shells.Q[b.slot]!.y > 0.5;
      glow.current.at = now;
      glow.current.big = big;
      glow.current.colour.copy(PALETTE[P.y | 0]!).lerp(PALETTE[1]!, 0.3);
      if (skyFlash) {
        SKY_FLASH.colour.lerp(PALETTE[P.y | 0]!, SKY_FLASH.k > 0.15 ? 0.55 : 1);
        SKY_FLASH.k = Math.min(1.6, SKY_FLASH.k + (big ? 0.75 : 0.45));
      }
      if (light.current) light.current.position.set(shells.B[b.slot]!.x, shells.B[b.slot]!.y, shells.B[b.slot]!.z);
      if (allow(boomTimes.current, now, big ? 4 : 3)) fireworkBoom(pan(b.slot), P.x | 0, big);
    }
    if (bursts.current.length > 48) bursts.current = bursts.current.filter((b) => !b.done);
    // the street lit by the last pop, fading fast
    if (light.current) {
      const since = now - glow.current.at;
      light.current.intensity = since < 2 ? (glow.current.big ? 5 : 3) * Math.exp(-since * 4.5) : 0;
      light.current.color.copy(glow.current.colour);
    }
  });

  return (
    <>
      <points ref={points} geometry={geo} material={mat} frustumCulled={false} />
      {flash && <pointLight ref={light} intensity={0} distance={0} decay={0} />}
    </>
  );
}

/** The whole show, in the tower's own 300-unit space. Phones get fewer points and no light flash. */
function TowerShow() {
  const low = useStore((s) => s.quality) !== 'high';
  const calm = useStore((s) => s.reducedMotion);
  const pixelRatio = useThree((s) => s.gl.getPixelRatio());
  const size = useThree((s) => s.size);
  useFrame(({ clock }) => {
    SHOW_UNIFORMS.uTime.value = clock.elapsedTime;
    SHOW_UNIFORMS.uPx.value = pixelRatio;
    SHOW_UNIFORMS.uFit.value = THREE.MathUtils.clamp(Math.min(size.width, size.height) / 820, 0.4, 1.25);
  });
  return (
    <group>
      <group scale={glbFit}>
        <TowerBeacon />
      </group>
      <Fireworks
        slots={low ? 9 : 12}
        finale={low ? 8 : 12}
        sparks={low ? 170 : 220}
        tail={low ? 4 : 6}
        dust={low ? 90 : 180}
        flash={!low && !calm}
        skyFlash={!calm}
      />
    </group>
  );
}

/**
 * The tower is in the scene from the very first WebGL frame: a light 3D lattice tower (built in
 * code, no download) stands in place, and the detailed model fades in over it the moment it has
 * loaded (its files are preloaded from index.html). Same position, same scale: no pop, no gap.
 */
export function EiffelTower({ sparkle = true }: { sparkle?: boolean }) {
  const glb = useGlbTower();
  const fallback = useRef<THREE.Group>(null);
  const t = useRef(0);
  const [handedOver, setHandedOver] = useState(false);
  const ready = glb.status === 'ready';
  useFrame((_, dt) => {
    if (!ready || handedOver) return;
    t.current = Math.min(1, t.current + dt / 1.2);
    const k = t.current * t.current * (3 - 2 * t.current);
    setFade(glb.obj, k);
    if (fallback.current) setFade(fallback.current, 1 - k);
    if (t.current >= 1) {
      settle(glb.obj);
      setHandedOver(true);
    }
  });
  return (
    <>
      {!handedOver && (
        <group ref={fallback}>
          <ProceduralTower />
        </group>
      )}
      {ready && <GoldenTower obj={glb.obj} />}
      {sparkle && <TowerShow />}
    </>
  );
}

/** Start fetching the model as soon as the 3D engine loads, before the street scene mounts. */
export function preloadTower() {
  return loadGlb();
}
