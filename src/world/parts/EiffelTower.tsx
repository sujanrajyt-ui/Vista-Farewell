import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Halo } from './Atmosphere';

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

function ProceduralTower({ sparkle = true }: { sparkle?: boolean }) {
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

  const sparkGeo = useMemo(() => {
    const n = 1600;
    const pos = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const y = Math.pow(Math.random(), 1.3) * 276;
      const hw = halfW(y);
      const side = Math.floor(Math.random() * 4);
      const t = Math.random() * 2 - 1;
      const p = [
        [t * hw, hw],
        [t * hw, -hw],
        [hw, t * hw],
        [-hw, t * hw],
      ][side];
      pos.set([p[0], y, p[1]], i * 3);
      phase[i] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    return g;
  }, []);

  const sparkMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: { uTime: { value: 0 }, uOn: { value: 0 } },
        vertexShader: `
          attribute float phase; uniform float uTime; uniform float uOn; varying float vA;
          void main(){
            float tw = step(0.9, fract(sin(phase*12.9898 + floor(uTime*8.0 + phase))*43758.5453));
            vA = tw * uOn;
            vec4 mv = modelViewMatrix * vec4(position,1.0);
            gl_PointSize = max(1.5, 900.0 / -mv.z) * (0.6 + tw);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(1.0,0.97,0.92, smoothstep(0.5,0.0,d)*vA); }`,
      }),
    [],
  );

  const beam = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: `varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(1.0,0.86,0.62, pow(vY, 10.0) * 0.07); }`,
      }),
    [],
  );
  const beamRef = useMemo(() => new THREE.Group(), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    beamRef.rotation.y = t * 0.3;
    sparkMat.uniforms.uTime.value = t;
    const cyc = t % 45;
    sparkMat.uniforms.uOn.value = sparkle ? (cyc < 12 ? Math.min(1, cyc, 12 - cyc) : 0) : 0;
  });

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
      {/* rotating beacon */}
      <primitive object={beamRef} position={[0, 296, 0]}>
        {[0, Math.PI].map((r) => (
          <group key={r} rotation={[0, r, -0.02]}>
            <mesh rotation={[0, 0, Math.PI / 2]} position={[260, 0, 0]} material={beam}>
              <coneGeometry args={[18, 520, 24, 1, true]} />
            </mesh>
          </group>
        ))}
      </primitive>
      <points geometry={sparkGeo} material={sparkMat} frustumCulled={false} />
    </group>
  );
}

/** Loads a licensed glTF/GLB of the tower from /public/models/eiffel.glb if present.
 * The model is normalised to the tower's real height (300 units, base at y = 0), so
 * every camera pose and the street placement keep working. Falls back to the procedural tower. */
// Split glTF (+ .bin + texture files) rather than one .glb: hosts with a strict Content-Security-Policy
// (e.g. Embarko blocks blob: URLs) can't decode textures embedded in a .glb, which made the tower flat gold.
const GLB_URL = '/models/eiffel/eiffel.gltf';
let glbPromise: Promise<THREE.Object3D | null> | null = null;
const towerMats = new Set<THREE.MeshStandardMaterial>();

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
      <primitive object={obj} />
      <group ref={pulse}>
        {/* soft golden halo around the whole tower */}
        <Halo position={[0, 150, -30]} scale={420} color="255,180,90" opacity={0.16} />
        <Halo position={[0, 40, -30]} scale={240} color="255,170,80" opacity={0.12} />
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
          <ProceduralTower sparkle={sparkle} />
        </group>
      )}
      {ready && <GoldenTower obj={glb.obj} />}
    </>
  );
}

/** Start fetching the model as soon as the 3D engine loads, before the street scene mounts. */
export function preloadTower() {
  return loadGlb();
}
