import { MeshReflectorMaterial } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Haussmann } from '../parts/Haussmann';
import { MergeStatic } from '../parts/MergeStatic';
import { EiffelTower } from '../parts/EiffelTower';
import { RedCarpet } from '../parts/RedCarpet';
import { useWarmEnvironment } from '../hall';
import { ContactShadow } from '../parts/Gallery';
import { store } from '../../lib/store';
import { Candle, Halo, NightSky, Petals, Rain } from '../parts/Atmosphere';
import { INVITE_POS, Invitation3D, useFontsReady } from '../parts/Invitation3D';
import { awning, cobbleNormal, cobbleRoughness, cobblestones, glow, limestone, marble, textTexture } from '../textures';
import { useStore } from '../../lib/store';

// ─── Lamp layout (shared by geometry, lights, rain lighting, light cones) ─────
const LAMP_H = 4.35;
const LAMPS: [number, number, number][] = [
  [-4.95, LAMP_H, 6],
  [4.95, LAMP_H, 0.5],
  [-4.95, LAMP_H, -5],
  [4.95, LAMP_H, -10.5],
  [-4.95, LAMP_H, -16],
  [4.95, LAMP_H, -21.5],
  [-4.95, LAMP_H, -27],
  [4.95, LAMP_H, -32.5],
  [-4.95, LAMP_H, -38],
  [4.95, LAMP_H, -43.5],
];

/** Parisian candelabra street lamp ("réverbère"). */
function StreetLamp({ position, light }: { position: [number, number, number]; light?: boolean }) {
  const iron = <meshStandardMaterial color="#121418" metalness={0.75} roughness={0.38} />;
  return (
    <group position={[position[0], 0.16, position[2]]}>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.15, 0.22, 0.6, 12]} />
        {iron}
      </mesh>
      <mesh position={[0, 0.66, 0]}>
        <torusGeometry args={[0.14, 0.03, 8, 20]} />
        {iron}
      </mesh>
      <mesh position={[0, 2.2, 0]}>
        <cylinderGeometry args={[0.05, 0.085, 3.4, 12]} />
        {iron}
      </mesh>
      <mesh position={[0, 3.95, 0]}>
        <cylinderGeometry args={[0.13, 0.05, 0.18, 12]} />
        {iron}
      </mesh>
      <group position={[0, LAMP_H - 0.16, 0]}>
        <mesh>
          <cylinderGeometry args={[0.2, 0.12, 0.48, 6, 1, true]} />
          <meshBasicMaterial color="#ffcf92" side={THREE.DoubleSide} />
        </mesh>
        {/* six glazing bars */}
        {Array.from({ length: 6 }).map((_, i) => (
          <mesh key={i} position={[Math.cos((i / 6) * Math.PI * 2) * 0.165, 0, Math.sin((i / 6) * Math.PI * 2) * 0.165]} rotation={[0, 0, 0]}>
            <boxGeometry args={[0.015, 0.5, 0.015]} />
            {iron}
          </mesh>
        ))}
        <mesh position={[0, 0.32, 0]}>
          <coneGeometry args={[0.28, 0.2, 6]} />
          {iron}
        </mesh>
        <mesh position={[0, 0.47, 0]}>
          <sphereGeometry args={[0.045, 8, 8]} />
          {iron}
        </mesh>
        <Halo position={[0, 0, 0]} scale={1.9} opacity={0.6} />
        <Halo position={[0, 0, 0]} scale={5.5} opacity={0.12} />
      </group>
      {light && <pointLight position={[0, LAMP_H - 0.3, 0]} color="#ffa078" intensity={28} distance={17} decay={1.6} />}
    </group>
  );
}

/** Soft volumetric cone under a lamp: brighter at the lantern, dissolving with height and at grazing angles. */
function LightCone({ position, height = LAMP_H - 0.2, radius = 2.3, opacity = 0.06 }: { position: [number, number, number]; height?: number; radius?: number; opacity?: number }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uOpacity: { value: opacity } },
        vertexShader: `varying float vY; varying float vF; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.0);
          vec3 n = normalize(normalMatrix*normal); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform float uOpacity; varying float vY; varying float vF;
          void main(){ float a = pow(vY, 1.6) * pow(vF, 1.5) * uOpacity; gl_FragColor = vec4(1.0, 0.72, 0.42, a); }`,
      }),
    [opacity],
  );
  return (
    <mesh position={[position[0], height / 2 + 0.1, position[2]]} material={mat} renderOrder={2}>
      <cylinderGeometry args={[0.12, radius, height, 32, 1, true]} />
    </mesh>
  );
}

/** Rain rings on puddles: expanding, fading circles drawn procedurally. */
function PuddleRipples({ spots }: { spots: { p: [number, number]; r: number }[] }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `
          uniform float uTime; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
          void main(){
            vec2 uv = vUv * 2.0 - 1.0;
            float edge = smoothstep(1.0, 0.7, length(uv));
            float a = 0.0;
            for (int i = 0; i < 7; i++) {
              float fi = float(i);
              float period = 1.3 + h(vec2(fi, 3.0)) * 1.2;
              float t = uTime / period + h(vec2(fi, 9.0));
              float cyc = floor(t);
              float k = fract(t);
              vec2 c = vec2(h(vec2(fi, cyc)), h(vec2(cyc, fi + 7.0))) * 1.4 - 0.7;
              float d = length(uv - c);
              float rad = k * 0.32;
              a += smoothstep(0.018, 0.0, abs(d - rad)) * (1.0 - k) * (1.0 - k);
            }
            gl_FragColor = vec4(1.0, 0.82, 0.6, a * edge * 0.35);
          }`,
      }),
    [],
  );
  useFrame(({ clock }) => (mat.uniforms.uTime.value = clock.elapsedTime));
  return (
    <>
      {spots.map((s, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[s.p[0], 0.012, s.p[1]]} material={mat} renderOrder={3}>
          <planeGeometry args={[s.r * 2, s.r * 1.3]} />
        </mesh>
      ))}
    </>
  );
}

/** Thin veils of haze at intervals down the street — aerial perspective and lamp glow. */
function HazeCards() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `
          uniform float uTime; varying vec2 vUv;
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5); float b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5);
            float c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5); float d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5);
            return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
          void main(){
            float m = n(vUv*vec2(4.0,2.0) + vec2(uTime*0.02, 0.0)) * 0.6 + n(vUv*vec2(9.0,4.0) - vec2(uTime*0.03,0.0)) * 0.4;
            float ground = smoothstep(0.75, 0.0, vUv.y);   // mist hugs the ground
            float sides = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
            gl_FragColor = vec4(0.42, 0.40, 0.46, m * ground * sides * 0.16);
          }`,
      }),
    [],
  );
  useFrame(({ clock }) => (mat.uniforms.uTime.value = clock.elapsedTime));
  return (
    <>
      {[-8, -20, -34, -52].map((z) => (
        <mesh key={z} position={[0, 3, z]} material={mat}>
          <planeGeometry args={[16, 7]} />
        </mesh>
      ))}
    </>
  );
}


/** Green Morris column with posters announcing the ball. */
function MorrisColumn({ position }: { position: [number, number, number] }) {
  const fonts = useFontsReady();
  const poster = useMemo(() => {
    if (!fonts) return null;
    const t = textTexture(
      [
        { text: 'THE LAST BALL', font: '600 64px "Playfair Display"', color: '#f3ebdd', y: 120, letterSpacing: 6 },
        { text: 'The Last Waltz', font: '96px "Pinyon Script"', color: '#e4c48a', y: 240 },
        { text: 'OUR FAREWELL · PARIS', font: '500 30px "DM Sans"', color: '#f3ebdd', y: 360, letterSpacing: 10 },
        { text: 'GRAND BALLROOM · FAREWELL STREET', font: 'italic 34px "Cormorant Garamond"', color: '#d9c9b0', y: 430 },
      ],
      1024,
      512,
      '#5e1420',
    );
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    return t;
  }, [fonts]);
  const green = <meshStandardMaterial color="#1c3428" roughness={0.45} metalness={0.4} />;
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.72, 0.78, 0.4, 32]} />
        {green}
      </mesh>
      <mesh position={[0, 2.0, 0]}>
        <cylinderGeometry args={[0.62, 0.62, 3.2, 40, 1, true]} />
        {poster ? <meshStandardMaterial map={poster} roughness={0.6} /> : <meshStandardMaterial color="#5e1420" />}
      </mesh>
      <mesh position={[0, 3.72, 0]}>
        <cylinderGeometry args={[0.8, 0.66, 0.26, 32]} />
        {green}
      </mesh>
      <mesh position={[0, 3.95, 0]}>
        <cylinderGeometry args={[0.66, 0.8, 0.2, 32]} />
        {green}
      </mesh>
      <mesh position={[0, 4.05, 0]}>
        <sphereGeometry args={[0.66, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {green}
      </mesh>
      <mesh position={[0, 4.85, 0]}>
        <coneGeometry args={[0.1, 0.5, 12]} />
        <meshStandardMaterial color="#c9a66b" metalness={1} roughness={0.3} />
      </mesh>
    </group>
  );
}

function BistroSet({ position }: { position: [number, number, number] }) {
  const iron = <meshStandardMaterial color="#1a1a1d" metalness={0.8} roughness={0.4} />;
  return (
    <group position={position}>
      <mesh position={[0, 0.74, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.025, 24]} />
        <meshStandardMaterial map={marble('ivory')} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.37, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.74, 8]} />
        {iron}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.55, 0, 0]} rotation={[0, s * Math.PI * 0.5, 0]}>
          <mesh position={[0, 0.45, 0]}>
            <boxGeometry args={[0.4, 0.03, 0.4]} />
            <meshStandardMaterial color="#6b2a1e" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.75, -0.19]}>
            <boxGeometry args={[0.4, 0.55, 0.03]} />
            <meshStandardMaterial color="#6b2a1e" roughness={0.6} />
          </mesh>
          {[-0.17, 0.17].map((x) =>
            [-0.17, 0.17].map((z) => (
              <mesh key={`${x}${z}`} position={[x, 0.22, z]}>
                <cylinderGeometry args={[0.012, 0.012, 0.45, 6]} />
                {iron}
              </mesh>
            )),
          )}
        </group>
      ))}
      <Candle position={[0.05, 0.75, 0]} height={0.08} light={false} />
    </group>
  );
}

function Cafe() {
  const fonts = useFontsReady();
  const sign = useMemo(
    () =>
      fonts
        ? textTexture(
            [
              { text: 'Farewell Café', font: '120px "Pinyon Script"', color: '#e9c98e', y: 130 },
              { text: 'ALWAYS · UNTIL TONIGHT', font: '500 26px "DM Sans"', color: '#c9a66b', y: 230, letterSpacing: 8 },
            ],
            1024,
            280,
            '#121216',
          )
        : null,
    [fonts],
  );
  const stripes = useMemo(() => {
    const t = awning().clone();
    t.repeat.set(5, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  return (
    <group>
      {/* café interior glow behind the glazing (recessed) */}
      <mesh position={[6.96, 1.6, -6.5]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[7.4, 2.6]} />
        <meshBasicMaterial color="#e8995a" />
      </mesh>
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={i} position={[6.86, 1.6, -2.8 - i * 0.925]}>
          <boxGeometry args={[0.07, 2.7, 0.07]} />
          <meshStandardMaterial color="#1b0f0c" roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[6.86, 0.3, -6.5]}>
        <boxGeometry args={[0.16, 0.6, 7.6]} />
        <meshStandardMaterial color="#3a0e15" roughness={0.45} />
      </mesh>
      {sign && (
        <mesh position={[6.84, 3.12, -6.5]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[6.4, 0.95]} />
          <meshStandardMaterial map={sign} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.55} />
        </mesh>
      )}
      <group position={[6.9, 3.85, -6.5]} rotation={[0, 0, 0.42]}>
        <mesh position={[-0.85, 0, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} castShadow>
          <planeGeometry args={[8, 1.7]} />
          <meshStandardMaterial map={stripes} roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[-1.7, -0.16, 0]} rotation={[0, -Math.PI / 2, -0.42]}>
          <planeGeometry args={[8, 0.32]} />
          <meshStandardMaterial map={stripes} roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <pointLight position={[5.7, 2.0, -6.5]} color="#ff9e50" intensity={16} distance={9} decay={1.8} />
      <BistroSet position={[5.6, 0.16, -4.2]} />
      <BistroSet position={[5.6, 0.16, -8.4]} />
    </group>
  );
}

/** Seine embankment + distant skyline beyond the end of the street (kept clear of the tower's sight line). */
function DistantCity() {
  const { boxes, lights } = useMemo(() => {
    const boxes: { p: [number, number, number]; s: [number, number, number] }[] = [];
    const pts: number[] = [];
    let s = 3;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 70; i++) {
      const x = (r() - 0.5) * 560;
      const z = -140 - r() * 170;
      const w = 18 + r() * 30;
      const towerX = -16 * (z / -430);
      if (Math.abs(x - towerX) < w / 2 + 30) continue;
      const h = 10 + r() * 16;
      boxes.push({ p: [x, h / 2, z], s: [w, h, 14] });
      for (let k = 0; k < 16; k++) pts.push(x + (r() - 0.5) * w * 0.95, 2 + r() * (h - 3), z + 7.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return { boxes, lights: g };
  }, []);
  const baseLamps = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const r = 34 + (i % 3) * 9;
      pts.push(-16 + Math.cos(a) * r, 1.2, -430 + Math.sin(a) * r * 0.8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <group>
      {boxes.map((b, i) => (
        <mesh key={i} position={b.p}>
          <boxGeometry args={b.s} />
          <meshStandardMaterial color="#141722" roughness={1} />
        </mesh>
      ))}
      <points geometry={lights}>
        <pointsMaterial color="#ffbf73" size={0.7} sizeAttenuation transparent opacity={0.8} />
      </points>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.5, -110]}>
        <planeGeometry args={[900, 70]} />
        <meshStandardMaterial color="#05070c" roughness={0.05} metalness={0.9} />
      </mesh>
      {/* the far bank: solid ground all the way to the tower (fades into the haze), so the tower
          never floats over empty sky when the camera flies in high */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -430]}>
        <planeGeometry args={[1600, 580]} />
        <meshStandardMaterial color="#17111b" roughness={1} />
      </mesh>
      {/* Champ de Mars: a warm glow and lamps around the tower's feet */}
      <sprite position={[-16, 4, -426]} scale={[110, 22, 1]}>
        <spriteMaterial map={glow('255,180,110')} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.4} fog={false} />
      </sprite>
      <points geometry={baseLamps}>
        <pointsMaterial color="#ffc887" size={1.6} sizeAttenuation transparent opacity={0.9} fog={false} />
      </points>
      {/* stone parapet along the Seine with its own lamps */}
      <mesh position={[0, 0.5, -74]}>
        <boxGeometry args={[400, 1.0, 1.0]} />
        <meshStandardMaterial map={limestone()} color="#6f6658" roughness={0.9} />
      </mesh>
      {[-42, -30, -18, -6, 6, 18, 30, 42].map((x) => (
        <Halo key={x} position={[x, 3.4, -74]} scale={2.6} opacity={0.55} />
      ))}
    </group>
  );
}

/** Black marble bistro table that holds the invitation, a rose and a candle. */
function InvitationTable({ position }: { position: [number, number, number] }) {
  const iron = <meshStandardMaterial color="#17181c" metalness={0.85} roughness={0.35} />;
  return (
    <group position={position}>
      <mesh position={[0, 0.885, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.35, 0.03, 64]} />
        <meshPhysicalMaterial map={marble('nero')} roughness={0.18} clearcoat={1} clearcoatRoughness={0.08} />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.045, 0.86, 16]} />
        {iron}
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI * 2) / 3) * 0.16, 0.05, Math.sin((i * Math.PI * 2) / 3) * 0.16]} rotation={[0, -(i * Math.PI * 2) / 3, 0.35]}>
          <boxGeometry args={[0.36, 0.025, 0.025]} />
          {iron}
        </mesh>
      ))}
      {/* a single rose, laid across the marble */}
      <group position={[-0.2, 0.912, 0.12]} rotation={[0, 0.5, Math.PI / 2]}>
        <mesh position={[0, -0.13, 0]} castShadow>
          <cylinderGeometry args={[0.0035, 0.0045, 0.27, 6]} />
          <meshStandardMaterial color="#1f3a1c" roughness={0.7} />
        </mesh>
        {[0.05, -0.04].map((y, i) => (
          <mesh key={i} position={[0.015 * (i ? -1 : 1), y - 0.08, 0]} rotation={[0, 0, i ? 0.8 : -0.8]} scale={[1, 0.4, 0.15]}>
            <sphereGeometry args={[0.018, 8, 6]} />
            <meshStandardMaterial color="#244a22" roughness={0.6} />
          </mesh>
        ))}
        {Array.from({ length: 11 }).map((_, i) => (
          <mesh key={i} position={[0, 0.018, 0]} rotation={[0.25 + (i % 4) * 0.22, (i * Math.PI * 2) / 5.3, 0]} castShadow>
            <sphereGeometry args={[0.024 - (i % 4) * 0.004, 12, 8, 0, Math.PI]} />
            <meshPhysicalMaterial color="#6e0c1c" roughness={0.45} sheen={1} sheenColor="#ff5a6e" side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
      <Candle position={[0.24, 0.9, -0.13]} height={0.13} intensity={0.7} />
    </group>
  );
}

/** One warm key light from the nearest lamp casts the only dynamic shadows: the envelope's. */
function KeyLight({ enabled }: { enabled: boolean }) {
  const ref = useRef<THREE.SpotLight>(null!);
  const target = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    target.position.set(INVITE_POS[0], 0.9, INVITE_POS[2]);
    target.updateMatrixWorld();
    if (ref.current) ref.current.target = target;
  }, [target]);
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={ref}
        position={[-1.6, 3.6, 7.6]}
        angle={0.32}
        penumbra={0.9}
        intensity={14}
        distance={9}
        decay={1.6}
        color="#ffbf80"
        castShadow={enabled}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-near={1}
        shadow-camera-far={8}
      />
    </>
  );
}

/** "FAREWELL" written in gold across the night sky, as part of the world: it sits beyond the end of
 * the street, right of the tower, so buildings and the card cover it naturally and it is only seen
 * where the sky is. A slow breathing glow keeps it alive. */
function SkyFarewell() {
  const fonts = useFontsReady();
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const tex = useMemo(() => {
    if (!fonts) return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 1600;
    const x = c.getContext('2d')!;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '600 168px "Playfair Display", Georgia, serif';
    'FAREWELL'.split('').forEach((ch, i) => {
      const y = 100 + i * 200;
      const g = x.createLinearGradient(0, y - 80, 0, y + 80);
      g.addColorStop(0, '#fff3d4');
      g.addColorStop(0.5, '#e9c68a');
      g.addColorStop(1, '#b9873c');
      x.shadowColor = 'rgba(255, 190, 110, 0.85)';
      x.shadowBlur = 36;
      x.fillStyle = g;
      x.fillText(ch, 128, y);
      x.shadowBlur = 0;
      x.fillText(ch, 128, y);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [fonts]);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.opacity = 0.88 + Math.sin(clock.elapsedTime * 0.8) * 0.08;
  });
  if (!tex) return null;
  return (
    <mesh position={[10, 31, -120]} renderOrder={1}>
      <planeGeometry args={[5, 31]} />
      <meshBasicMaterial ref={mat} map={tex} transparent depthWrite={false} fog={false} toneMapped={false} />
    </mesh>
  );
}

export default function ParisStreet() {
  // brass, gilt and marble need something warm to reflect, or they read as flat grey
  useWarmEnvironment(0.22);
  // tell the shell the street is on screen, so the gold tower loader hands over to it
  // Like a film's first cut: nothing is shown half-built. The loader hands over once the street's
  // shaders are compiled and two frames are drawn, so the first visible frame is already the street
  // with its tower (the 3D lattice tower until the detailed model fades in). Capped at 4 s.
  const three = useThree();
  useEffect(() => {
    let alive = true;
    const reveal = () => alive && requestAnimationFrame(() => requestAnimationFrame(() => alive && store.set({ streetReady: true })));
    const compile = (async () => {
      await new Promise((r) => requestAnimationFrame(r));
      try {
        await three.gl.compileAsync(three.scene, three.camera);
      } catch {
        /* drivers without parallel compile: the first draw compiles instead */
      }
    })();
    Promise.race([compile, new Promise((r) => setTimeout(r, 4000))]).then(reveal);
    return () => {
      alive = false;
    };
  }, []);
  const high = useStore((s) => s.quality) === 'high';
  const cob = useMemo(() => cobblestones(), []);
  const rough = useMemo(() => cobbleRoughness(), []);
  const normal = useMemo(() => cobbleNormal(), []);
  const pavers = useMemo(() => {
    const t = limestone().clone();
    t.repeat.set(1, 30);
    t.needsUpdate = true;
    return t;
  }, []);

  const left = [
    { z: 23.5, w: 14, tint: '#aea088' },
    { z: 10.5, w: 12, tint: '#b8ab92' },
    { z: -2.2, w: 13, tint: '#a99c86' },
    { z: -15.4, w: 11, tint: '#c2b399' },
    { z: -32, w: 13, tint: '#ad9f88' },
    { z: -46, w: 13, tint: '#b6a88f' },
  ];
  const right = [
    { z: 22.5, w: 14, tint: '#b4a68e' },
    { z: 9.5, w: 11.5, tint: '#ae9f87' },
    { z: -6.5, w: 13, tint: '#bcae95' },
    { z: -19.5, w: 12, tint: '#a5998a' },
    { z: -32, w: 12, tint: '#b9aa90' },
    { z: -45, w: 13, tint: '#aa9d85' },
  ];

  return (
    <>
      <color attach="background" args={['#1a1428']} />
      <fogExp2 attach="fog" args={['#2e2238', 0.02]} />
      <NightSky />
      {/* cool midnight fill vs. warm practicals */}
      <hemisphereLight args={['#9a7aa8', '#4a2a24', 1.25]} />
      <directionalLight position={[60, 80, -120]} color="#c8b0e8" intensity={0.55} />
      <KeyLight enabled={high} />

      {/* wet cobbled carriageway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -45]} receiveShadow>
        <planeGeometry args={[9, 140]} />
        {high ? (
          <MeshReflectorMaterial
            map={cob}
            roughnessMap={rough}
            normalMap={normal}
            normalScale={new THREE.Vector2(0.35, 0.35)}
            blur={[420, 160]}
            resolution={512}
            mixBlur={1}
            mixStrength={2.2}
            mixContrast={1}
            roughness={0.7}
            depthScale={0.6}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.2}
            metalness={0.2}
            mirror={0.55}
            color="#b0aaa2"
          />
        ) : (
          <meshStandardMaterial map={cob} roughnessMap={rough} normalMap={normal} roughness={0.5} metalness={0.4} color="#b0aaa2" />
        )}
      </mesh>
      <PuddleRipples
        spots={[
          { p: [-1.6, 4.4], r: 0.9 },
          { p: [1.9, 2.0], r: 0.7 },
          { p: [-0.6, -1.5], r: 1.1 },
          { p: [2.4, -6], r: 0.9 },
          { p: [-2.6, -9], r: 1.0 },
        ]}
      />
      {/* sidewalks & granite kerbs */}
      <MergeStatic>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 5.75, 0.08, -45]} receiveShadow>
            <boxGeometry args={[2.5, 0.16, 140]} />
            <meshStandardMaterial map={pavers} color="#5a5650" roughness={0.38} metalness={0.2} />
          </mesh>
          <mesh position={[s * 4.53, 0.085, -45]}>
            <boxGeometry args={[0.12, 0.17, 140]} />
            <meshStandardMaterial color="#7a766e" roughness={0.5} />
          </mesh>
        </group>
      ))}
      </MergeStatic>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, -95]}>
        <planeGeometry args={[220, 50]} />
        <meshStandardMaterial map={cob} color="#5d5a56" roughness={0.3} metalness={0.45} />
      </mesh>

      {left.map((b, i) => (
        <Haussmann key={`l${i}`} position={[-7, 0, b.z]} facing={1} width={b.w} seed={i + 1} floors={i === 2 ? 7 : 6} tint={b.tint} />
      ))}
      {right.map((b, i) => (
        <Haussmann key={`r${i}`} position={[7, 0, b.z]} facing={-1} width={b.w} seed={i + 7} floors={i === 3 ? 7 : 6} shop={i !== 1} litRatio={i === 1 ? 0.45 : 0.3} tint={b.tint} />
      ))}
      {/* glow from the side street */}
      <Halo position={[-13, 2.8, -24]} scale={7} opacity={0.3} />

      <Cafe />
      <MorrisColumn position={[-5.6, 0.16, -10.5]} />

      <MergeStatic>
        {LAMPS.map((p, i) => (
          <StreetLamp key={i} position={p} light={i < (high ? 4 : 1)} />
        ))}
      </MergeStatic>
      {high && LAMPS.slice(0, 6).map((p, i) => <LightCone key={i} position={p} opacity={i < 2 ? 0.035 : 0.05} />)}

      <MergeStatic>
        <DistantCity />
      </MergeStatic>
      <group position={[-16, -3, -430]} scale={0.36} rotation={[0, 0.42, 0]}>
        <EiffelTower sparkle />
      </group>

      {/* the red-carpet arrival: from the invitation down the middle of the street toward the tower */}
      <SkyFarewell />
      <RedCarpet from={13} to={-24} head={INVITE_POS[2]} x={-0.95} />
      <ContactShadow position={[INVITE_POS[0], 0.03, INVITE_POS[2]]} radius={0.6} opacity={0.85} />
      <InvitationTable position={[INVITE_POS[0], 0, INVITE_POS[2]]} />
      <Invitation3D position={INVITE_POS} />

      {/* three rain layers: far (fine, dense, faint), mid, near (sparse, long, fast) */}
      {/* prom night, not a storm: the last of an evening shower, caught in the lamplight */}
      <Rain count={high ? 520 : 260} area={[18, 16, 40]} center={[0, 0, -22]} speed={12} length={0.3} opacity={0.032} lamps={LAMPS} />
      <Petals count={high ? 14 : 8} area={[10, 6, 14]} center={[0, 0.3, 1]} />

    </>
  );
}
