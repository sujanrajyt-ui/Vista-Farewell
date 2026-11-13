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
            std.emissiveIntensity = 0.95;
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
    const glow = 0.95 + Math.sin(t * 0.7) * 0.05 + Math.sin(t * 1.9) * 0.02;
    towerMats.forEach((m) => (m.emissiveIntensity = glow));
  });
  return (
    <group>
      {/* `visible`: reused between visits, and a suspended room switch can leave it hidden */}
      <primitive object={obj} visible />
      <group ref={pulse}>
        {/* soft golden halo around the whole tower */}
        <Halo position={[0, 150, -30]} scale={460} color="255,180,90" opacity={0.2} />
        <Halo position={[0, 40, -30]} scale={260} color="255,170,80" opacity={0.16} />
        <Halo position={[0, 295, 0]} scale={70} color="255,210,140" opacity={0.35} />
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

const SHOW_UNIFORMS = { uTime: { value: 0 }, uPx: { value: 1 } };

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

/** Fireworks in the sky behind the tower. Each slot sends up a rocket every dozen seconds: a
 * rising streak, a flash, then a shell of sparks that fly out fast, hang, and fall glittering,
 * each spark trailing a tail. Gold, champagne or rose, some shells in two colours.
 * The whole flight is worked out in the vertex shader from one clock.
 * kind: 0 = spark (with `tail` 0..1 back along its path), 1 = rocket streak, 2 = the flash. */
function Fireworks({ slots, sparks, tail }: { slots: number; sparks: number; tail: number }) {
  const geo = useMemo(() => {
    const rocket = 10;
    const per = sparks * tail + rocket + 1;
    const n = slots * per;
    const dir = new Float32Array(n * 3);
    const info = new Float32Array(n * 4); // slot, seed, kind, tail
    const v = new THREE.Vector3();
    let i = 0;
    for (let s = 0; s < slots; s++) {
      for (let k = 0; k < sparks; k++) {
        v.randomDirection();
        const seed = Math.random();
        for (let t = 0; t < tail; t++, i++) {
          dir.set([v.x, v.y, v.z], i * 3);
          info.set([s, seed, 0, t / tail], i * 4);
        }
      }
      for (let t = 0; t < rocket; t++, i++) info.set([s, Math.random(), 1, t / rocket], i * 4);
      info.set([s, 0.5, 2, 0], i++ * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('info', new THREE.BufferAttribute(info, 4));
    return g;
  }, [slots, sparks, tail]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: { uTime: SHOW_UNIFORMS.uTime, uPx: SHOW_UNIFORMS.uPx },
        vertexShader: `
          attribute vec3 dir; attribute vec4 info; uniform float uTime; uniform float uPx;
          varying float vA; varying vec3 vCol; varying float vSoft;
          float h(float n){ return fract(sin(n) * 43758.5453); }
          vec3 tint(float x){ return x < 0.4 ? vec3(1.0, 0.76, 0.36) : x < 0.7 ? vec3(1.0, 0.93, 0.8) : vec3(1.0, 0.4, 0.5); }
          void main(){
            float slot = info.x; float seed = info.y; float kind = info.z; float back = info.w;
            float period = 9.0 + slot * 2.3;               // the slots drift out of step
            float tt = uTime + slot * 4.1 + 6.0;
            float cyc = floor(tt / period);
            float age = tt - cyc * period;                 // seconds since this rocket was lit
            float id = cyc * 7.13 + slot * 31.7;
            // where it bursts: in the gap of sky the street leaves round the tower
            vec3 c = vec3(mix(-135.0, 135.0, h(id)), mix(215.0, 400.0, h(id + 1.3)), -120.0 - 90.0 * h(id + 2.1));
            float rise = 1.25;
            float life = 3.4;
            float a = 0.0; float size = 0.0; vec3 p = c; vec3 col = vec3(1.0);
            vSoft = 0.0;
            if (kind < 0.5) {
              // a spark, sampled a little back in time for each step of its tail
              float t = age - rise - back * 0.28;
              float R = mix(70.0, 125.0, h(id + 3.7));
              float k = 1.0 - exp(-max(t, 0.0) * 2.5);     // fast out, then hanging
              p = c + dir * R * k * (0.7 + 0.3 * seed) - vec3(0.0, 9.5 * t * t, 0.0);
              a = step(0.0, t) * step(t, life) * (1.0 - smoothstep(life * 0.45, life, t));
              a *= (1.0 - back * 0.85);
              // late in the fall the sparks crackle
              a *= mix(1.0, 0.45 + 0.55 * step(0.5, fract(sin(seed * 91.7 + floor(uTime * 16.0)) * 43758.5453)), smoothstep(1.2, 2.4, t));
              vec3 main = tint(h(id + 5.5));
              vec3 other = tint(h(id + 8.9));
              vec3 body = (h(id + 6.6) > 0.6 && seed > 0.5) ? other : main;
              col = mix(vec3(1.0, 0.97, 0.9), body, smoothstep(0.0, 0.5, t));   // white hot, then its colour
              size = (2.6 + 2.0 * seed) * (1.0 - back * 0.6);
            } else if (kind < 1.5) {
              // the rocket: a short golden streak climbing to the burst point
              float t = clamp((age - back * 0.16) / rise, 0.0, 1.0);
              float e = 1.0 - (1.0 - t) * (1.0 - t);
              p = vec3(c.x + sin(e * 6.0 + id) * 2.5, mix(40.0, c.y, e), c.z);
              a = step(back * 0.16, age) * step(age, rise) * (1.0 - back) * 0.9;
              col = vec3(1.0, 0.82, 0.5);
              size = 2.4 * (1.0 - back * 0.7);
            } else {
              // the flash that lights the smoke for an instant
              float t = age - rise;
              a = step(0.0, t) * exp(-t * 7.0) * 0.55;
              col = mix(vec3(1.0, 0.95, 0.85), tint(h(id + 5.5)), 0.4);
              size = 70.0;
              vSoft = 1.0;
            }
            vA = a; vCol = col;
            gl_PointSize = uPx * size * step(0.004, a);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `varying float vA; varying vec3 vCol; varying float vSoft;
          void main(){
            float d = length(gl_PointCoord - 0.5);
            float core = smoothstep(0.5, 0.05, d);
            float glow = exp(-d * d * 18.0);
            gl_FragColor = vec4(vCol, mix(core, glow, vSoft) * vA);
          }`,
      }),
    [],
  );
  useEffect(() => () => (geo.dispose(), mat.dispose()), [geo, mat]);
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

/** The whole show, in the tower's own 300-unit space. Phones get fewer points, the same show. */
function TowerShow() {
  const low = useStore((s) => s.quality) !== 'high';
  const pixelRatio = useThree((s) => s.gl.getPixelRatio());
  useFrame(({ clock }) => {
    SHOW_UNIFORMS.uTime.value = clock.elapsedTime;
    SHOW_UNIFORMS.uPx.value = pixelRatio;
  });
  return (
    <group>
      <group scale={glbFit}>
        <TowerBeacon />
      </group>
      <Fireworks slots={low ? 4 : 6} sparks={low ? 56 : 90} tail={low ? 4 : 6} />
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
