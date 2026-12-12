import { paintedClouds } from '../anime';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { glow } from '../textures';

/** GPU rain layer: streaks animated in the vertex shader. Streaks that pass
 * near a lamp catch its warm light; distance fades them into the fog. Use
 * several layers (near / mid / far) with different speeds and opacities. */
export function Rain({
  count = 2000,
  area = [30, 18, 40] as [number, number, number],
  center = [0, 0, -4] as [number, number, number],
  speed = 16,
  length = 0.5,
  opacity = 0.08,
  lamps = [] as [number, number, number][],
  wind = 0.05,
}) {
  const mat = useMemo(() => {
    const L = new Array(8).fill(0).map((_, i) => (lamps[i] ? new THREE.Vector3(...lamps[i]) : new THREE.Vector3(0, -999, 0)));
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uArea: { value: new THREE.Vector3(...area) },
        uCenter: { value: new THREE.Vector3(...center) },
        uLamps: { value: L },
        uSpeed: { value: speed },
        uLen: { value: length },
        uOpacity: { value: opacity },
        uWind: { value: wind },
      },
      vertexShader: `
        attribute float seed; attribute float tip;
        uniform float uTime; uniform vec3 uArea; uniform vec3 uCenter; uniform vec3 uLamps[8];
        uniform float uSpeed; uniform float uLen; uniform float uOpacity; uniform float uWind;
        varying float vA; varying vec3 vCol;
        void main(){
          vec3 p = position;
          float sp = uSpeed * (0.8 + seed * 0.4);
          p.y = mod(p.y - uTime * sp, uArea.y);
          p.x += (uArea.y - p.y) * uWind;
          p.y += tip * uLen * (0.7 + seed*0.6);
          p.x += tip * uLen * uWind * 1.5;
          vec3 world = p + uCenter;
          // light catch from nearby lamps
          float lit = 0.0;
          for (int i = 0; i < 8; i++) {
            vec3 d = world - uLamps[i];
            lit += 1.0 / (1.0 + dot(d, d) * 0.22);
          }
          lit = clamp(lit, 0.0, 2.5);
          vCol = mix(vec3(0.55,0.62,0.78), vec3(1.0,0.78,0.5), clamp(lit*0.6,0.0,1.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float fogF = exp(-pow(-mv.z * 0.045, 2.0));
          vA = uOpacity * (0.35 + seed*0.65) * (1.0 - tip*0.85) * (0.35 + lit*1.4) * fogF;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vA; varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, vA); }`,
    });
  }, []);
  const geo = useMemo(() => {
    const pos = new Float32Array(count * 6);
    const seed = new Float32Array(count * 2);
    const tip = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * area[0];
      const y = Math.random() * area[1];
      const z = (Math.random() - 0.5) * area[2];
      pos.set([x, y, z, x, y, z], i * 6);
      const s = Math.random();
      seed.set([s, s], i * 2);
      tip.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    return g;
  }, [count]);
  useFrame(({ clock }) => (mat.uniforms.uTime.value = clock.elapsedTime));
  return <lineSegments geometry={geo} material={mat} position={center} frustumCulled={false} />;
}

/** Rose petals drifting on the night air. Instanced, curved, two-tone. */
export function Petals({ count = 70, area = [16, 9, 20] as [number, number, number], center = [0, 0, 0] as [number, number, number], color = '#9b2335' }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.06, 0.075, 4, 4);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      p.setZ(i, x * x * 8 - y * y * 3);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const data = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        p: new THREE.Vector3((Math.random() - 0.5) * area[0], Math.random() * area[1], (Math.random() - 0.5) * area[2]),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        s: 0.6 + Math.random() * 0.8,
        v: 0.15 + Math.random() * 0.25,
        w: Math.random() * 6,
      })),
    [count],
  );
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    data.forEach((d, i) => {
      d.p.y -= d.v * dt;
      d.p.x += Math.sin(t * 0.6 + d.w) * 0.25 * dt + 0.12 * dt;
      d.p.z += Math.cos(t * 0.4 + d.w) * 0.15 * dt;
      if (d.p.y < 0.02) {
        d.p.y = area[1];
        d.p.x = (Math.random() - 0.5) * area[0];
      }
      if (d.p.x > area[0] / 2) d.p.x = -area[0] / 2;
      d.r.x += dt * (0.6 + d.w * 0.1);
      d.r.y += dt * 0.4;
      q.setFromEuler(d.r);
      sc.setScalar(d.s);
      m.compose(d.p, q, sc);
      ref.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, count]} position={center} frustumCulled={false}>
      <meshStandardMaterial color={color} roughness={0.55} side={THREE.DoubleSide} emissive="#3a0810" />
    </instancedMesh>
  );
}

/** Midnight sky dome with city glow on the horizon, sparse stars and a veiled moon. */
/** The night sky over Paris: near-black navy overhead falling through deep violet to a dim, warm
 * city glow on the horizon, twinkling stars, and two layers of dark night clouds drifting slowly.
 * Dark on purpose, so the fireworks and the lit tower shine against it. */
export function NightSky({ radius = 700 }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        uniforms: { uTime: { value: 0 }, uClouds: { value: paintedClouds() } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `
          varying vec3 vDir; uniform float uTime; uniform sampler2D uClouds;
          float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
          vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
          vec4 layer(float u, float h, float span, float y0){
            float v = clamp((h - y0) / span, 0.0, 1.0);
            return texture2D(uClouds, vec2(u, v));
          }
          void main(){
            float h = clamp(vDir.y, -0.1, 1.0);
            vec3 col = mix(lin(vec3(0.46,0.26,0.24)), lin(vec3(0.27,0.13,0.24)), smoothstep(0.0, 0.1, h));
            col = mix(col, lin(vec3(0.11,0.07,0.21)), smoothstep(0.08, 0.3, h));
            col = mix(col, lin(vec3(0.025,0.03,0.085)), smoothstep(0.26, 0.72, h));
            // stars, twinkling, wherever the sky has gone dark
            vec3 cell = floor(vDir*360.0);
            float s = step(0.9955, hash(cell)) * smoothstep(0.16,0.5,h);
            s *= 0.55 + 0.45 * sin(uTime * (1.5 + 3.0 * hash(cell + 7.1)) + hash(cell + 3.3) * 6.28);
            col += vec3(s) * 0.85;
            float u = atan(vDir.x, -vDir.z) / 6.28318 + 0.5;
            vec4 far = layer(u * 4.0 + uTime*0.0012, h, 0.42, -0.01);
            col = mix(col, far.rgb * vec3(0.2, 0.19, 0.27), far.a * 0.7);
            vec4 near = layer(u * 2.6 + 0.37 + uTime*0.0024, h, 0.3, -0.03);
            col = mix(col, near.rgb * vec3(0.24, 0.21, 0.3), near.a * 0.85);
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useFrame(({ clock }) => (mat.uniforms.uTime.value = clock.elapsedTime));
  return (
    <mesh material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[radius, 32, 16]} />
    </mesh>
  );
}

/** Additive halo sprite for any warm light source. */
export function Halo({ position, scale = 1, color = '255,196,120', opacity = 1 }: { position: [number, number, number]; scale?: number; color?: string; opacity?: number }) {
  return (
    <sprite position={position} scale={[scale, scale, scale]}>
      <spriteMaterial map={glow(color)} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={opacity} toneMapped={false} />
    </sprite>
  );
}

/** Candle with a flickering flame and a real (cheap) point light. */
export function Candle({ position, height = 0.18, light = true, intensity = 1.6 }: { position: [number, number, number]; height?: number; light?: boolean; intensity?: number }) {
  const flame = useRef<THREE.Group>(null!);
  const pl = useRef<THREE.PointLight>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    const f = 1 + Math.sin(t * 13) * 0.05 + Math.sin(t * 7.3) * 0.07 + Math.sin(t * 23.1) * 0.03;
    flame.current.scale.set(1, f, 1);
    flame.current.rotation.z = Math.sin(t * 2.1) * 0.06;
    if (pl.current) pl.current.intensity = intensity * f;
  });
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[0.022, 0.025, height, 12]} />
        <meshStandardMaterial color="#efe3c8" roughness={0.6} emissive="#5a3a18" emissiveIntensity={0.25} />
      </mesh>
      <group ref={flame} position={[0, height + 0.012, 0]}>
        <mesh position={[0, 0.022, 0]} scale={[0.6, 1.6, 0.6]}>
          <sphereGeometry args={[0.014, 10, 10]} />
          <meshBasicMaterial color="#ffd38a" toneMapped={false} />
        </mesh>
        <Halo position={[0, 0.03, 0]} scale={0.28} opacity={0.9} />
      </group>
      {light && <pointLight ref={pl} position={[0, height + 0.08, 0]} color="#ffb060" intensity={intensity} distance={4.5} decay={2} />}
    </group>
  );
}

/** A gilt chandelier: tiered rings, evenly spaced glass drops hanging from each ring,
 * short arms carrying the bulbs, and a central stem. All glass is one instanced mesh. */
export function Chandelier({ position, scale = 1, lightIntensity = 40, tiers = 3 }: { position: [number, number, number]; scale?: number; lightIntensity?: number; tiers?: number }) {
  const drops = useRef<THREE.InstancedMesh>(null!);
  const bulbs = useRef<THREE.InstancedMesh>(null!);
  const group = useRef<THREE.Group>(null!);
  const layout = useMemo(() => {
    const dropM: THREE.Matrix4[] = [];
    const bulbM: THREE.Matrix4[] = [];
    const rings: { r: number; y: number; n: number }[] = [];
    for (let t = 0; t < tiers; t++) {
      rings.push({ r: 1.5 - t * 0.5, y: -t * 0.75, n: 16 - t * 4 });
    }
    rings.forEach(({ r, y, n }) => {
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        // a bulb on a short arm, just above the ring
        bulbM.push(new THREE.Matrix4().makeTranslation(x * 1.04, y + 0.14, z * 1.04));
        // a glass drop hanging from the ring, pointing down
        const dropLen = 0.34;
        dropM.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(x, y - dropLen * 0.5 - 0.02, z),
            new THREE.Quaternion(),
            new THREE.Vector3(0.07, dropLen * 0.85, 0.07),
          ),
        );
        // a smaller drop between ring nodes for fullness
        const ang2 = ang + Math.PI / n;
        dropM.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(Math.cos(ang2) * r * 0.92, y - 0.2, Math.sin(ang2) * r * 0.92),
            new THREE.Quaternion(),
            new THREE.Vector3(0.05, 0.18, 0.05),
          ),
        );
      }
    });
    return { dropM, bulbM, rings };
  }, [tiers]);

  useLayoutEffect(() => {
    layout.dropM.forEach((m, i) => drops.current.setMatrixAt(i, m));
    layout.bulbM.forEach((m, i) => bulbs.current.setMatrixAt(i, m));
    drops.current.instanceMatrix.needsUpdate = true;
    bulbs.current.instanceMatrix.needsUpdate = true;
  }, [layout]);

  useFrame(({ clock }) => {
    group.current.rotation.y = Math.sin(clock.elapsedTime * 0.15) * 0.03;
  });

  const gilt = <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.28} emissive="#4a300e" emissiveIntensity={0.35} />;
  return (
    <group position={position} scale={scale} ref={group}>
      {/* gilt tiers */}
      {layout.rings.map((ring, t) => (
        <group key={t} position={[0, ring.y, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[ring.r, 0.03, 8, 72]} />
            {gilt}
          </mesh>
          {/* arms from the central stem to each ring */}
          {t > 0 && (
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.02, 0.02, 0.5, 6]} />
              {gilt}
            </mesh>
          )}
        </group>
      ))}
      {/* stem and finial */}
      <mesh position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 2.4, 10]} />
        {gilt}
      </mesh>
      <mesh position={[0, -0.85 - (tiers - 1) * 0.75, 0]}>
        <sphereGeometry args={[0.14, 20, 14]} />
        {gilt}
      </mesh>
      {/* glass drops and bulbs */}
      <instancedMesh ref={drops} args={[undefined, undefined, layout.dropM.length]}>
        <octahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial color="#fff0d8" roughness={0.05} transmission={0.5} thickness={0.25} ior={1.5} emissive="#ffc878" emissiveIntensity={0.22} />
      </instancedMesh>
      <instancedMesh ref={bulbs} args={[undefined, undefined, layout.bulbM.length]}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshBasicMaterial color="#ffe1a8" toneMapped={false} />
      </instancedMesh>
      <Halo position={[0, -0.4, 0]} scale={5.5} opacity={0.4} />
      <pointLight position={[0, -0.6, 0]} intensity={lightIntensity} distance={24} decay={1.6} color="#ffc27a" />
    </group>
  );
}

/** Fluted neo-classical column with gilded capital and base. */
export function Column({ position, height = 8, radius = 0.42, marbleMap }: { position: [number, number, number]; height?: number; radius?: number; marbleMap?: THREE.Texture }) {
  const shaft = useMemo(() => {
    const g = new THREE.CylinderGeometry(radius * 0.92, radius, height, 48, 1, false);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 - 0.035 * Math.pow(Math.abs(Math.cos(a * 12)), 0.6); // 24 flutes
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g;
  }, [height, radius]);
  return (
    <group position={position}>
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[radius * 2.6, 0.5, radius * 2.6]} />
        <meshStandardMaterial map={marbleMap} color="#e6dccb" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <torusGeometry args={[radius * 1.05, 0.08, 12, 40]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </mesh>
      <mesh geometry={shaft} position={[0, height / 2 + 0.5, 0]} castShadow receiveShadow>
        <meshStandardMaterial map={marbleMap} color="#efe6d6" roughness={0.25} />
      </mesh>
      {/* Corinthian-ish capital: flared gold drum + abacus */}
      <mesh position={[0, height + 0.75, 0]}>
        <cylinderGeometry args={[radius * 1.45, radius * 0.95, 0.55, 32]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.28} emissive="#3a2508" emissiveIntensity={0.3} />
      </mesh>
      <mesh position={[0, height + 1.1, 0]}>
        <boxGeometry args={[radius * 3.1, 0.18, radius * 3.1]} />
        <meshStandardMaterial map={marbleMap} color="#e6dccb" roughness={0.3} />
      </mesh>
    </group>
  );
}
