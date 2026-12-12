import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SKY_FLASH } from './EiffelTower';

/**
 * Café string lights ("guinguette") strung straight across the street from facade to facade in even swags
 * along the near street (ending well before the tower, so the sky stays the fireworks'). Warm bulbs on a
 * dark wire, swaying a little in the evening air; they hold a steady warm glow through the bursts.
 *
 * One line for all the wire and one point cloud for all the bulbs (two draw calls), with the
 * sway computed on the CPU for a few hundred vertices: cheap on phones.
 */

const WIRE_SEGS = 28;

export function StringLights({
  x = 6.75,
  y = 6.3,
  from = 4,
  to = -26,
  step = 5,
  sag = 0.7,
  bulbsPerSpan = 11,
}: {
  x?: number;
  y?: number;
  from?: number;
  to?: number;
  step?: number;
  sag?: number;
  bulbsPerSpan?: number;
}) {
  const { size, viewport } = useThree();

  // tidy parallel swags straight across the street, evenly spaced, all at one height and one sag
  const spans = useMemo(() => {
    const out: { a: THREE.Vector3; b: THREE.Vector3; perp: THREE.Vector3; sag: number; seed: number }[] = [];
    let i = 0;
    for (let z = from; z >= to; z -= step, i++) {
      const a = new THREE.Vector3(-x, y, z);
      const b = new THREE.Vector3(x, y, z);
      // the breeze travels down the street: each swag a beat after the one before
      out.push({ a, b, perp: new THREE.Vector3(0, 0, 1), sag, seed: i * 0.6 });
    }
    return out;
  }, [x, y, from, to, step, sag]);

  const wire = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // line segments: each span is WIRE_SEGS pieces
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spans.length * WIRE_SEGS * 2 * 3), 3));
    return g;
  }, [spans]);

  const bulbs = useMemo(() => {
    const n = spans.length * bulbsPerSpan;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const seed = new Float32Array(n);
    const warm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      seed[i] = (i * 0.618034) % 1;
      // most bulbs amber, a few paler, like a real mixed string
      warm[i] = (i * 7) % 11 === 0 ? 1 : (i * 3) % 7 === 0 ? 0.55 : 0;
    }
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aWarm', new THREE.BufferAttribute(warm, 1));
    // the cloud moves every frame; keep it from being culled by a stale bounding sphere
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, y, (from + to) / 2), Math.abs(from - to));
    return g;
  }, [spans, bulbsPerSpan, y, from, to]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uScale: { value: 400 },
          uFlash: { value: 0 },
          uFlashCol: { value: new THREE.Color(1, 0.8, 0.5) },
        },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          attribute float aWarm;
          uniform float uTime;
          uniform float uScale;
          varying float vGlow;
          varying float vWarm;
          varying float vSmall;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float dist = -mv.z;
            // a faint, slow shimmer per bulb, never a blink
            float tw = 0.9 + 0.1 * sin(uTime * (1.3 + aSeed * 1.7) + aSeed * 40.0);
            // the evening haze: far bulbs dim into the plum fog (same density as the scene fog)
            float fogK = exp(-pow(dist * 0.0135, 2.0));
            float px = 0.95 * uScale / max(dist, 0.5);
            // too small to draw crisply: draw at 2.5 px and dim instead, so far bulbs don't sparkle
            vSmall = clamp(px / 2.5, 0.0, 1.0);
            gl_PointSize = clamp(px, 2.5, 90.0);
            vGlow = tw * fogK;
            vWarm = aWarm;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uFlash;
          uniform vec3 uFlashCol;
          varying float vGlow;
          varying float vWarm;
          varying float vSmall;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            if (r > 1.0) discard;
            // a bright glass bulb with a soft warm halo around it
            float core = smoothstep(0.2, 0.06, r);
            float halo = exp(-r * r * 9.0) * 0.42 + exp(-r * r * 2.6) * 0.1;
            vec3 amber = mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.86, 0.62), vWarm);
            // the burst overhead: bulbs keep their full glow, with a hint of its colour
            vec3 col = mix(amber, uFlashCol, min(0.3, uFlash * 0.25));
            float boost = 1.0;
            vec3 c = col * halo * boost + mix(vec3(1.0, 0.93, 0.8), col, 0.35) * core * 1.6;
            gl_FragColor = vec4(c * vGlow * mix(0.35, 1.0, vSmall), 1.0);
          }
        `,
      }),
    [],
  );

  const wireMat = useMemo(() => new THREE.LineBasicMaterial({ color: '#17110d', transparent: true, opacity: 0.85 }), []);

  useEffect(
    () => () => {
      wire.dispose();
      bulbs.dispose();
      mat.dispose();
      wireMat.dispose();
    },
    [wire, bulbs, mat, wireMat],
  );

  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    mat.uniforms.uTime.value = t;
    mat.uniforms.uScale.value = (size.height * viewport.dpr) / 2 / Math.tan(THREE.MathUtils.degToRad(21));
    mat.uniforms.uFlash.value = SKY_FLASH.k;
    (mat.uniforms.uFlashCol.value as THREE.Color).copy(SKY_FLASH.colour);

    const wp = wire.attributes.position as THREE.BufferAttribute;
    const bp = bulbs.attributes.position as THREE.BufferAttribute;
    const at = (s: (typeof spans)[number], u: number, out: THREE.Vector3) => {
      // a hanging wire (parabola), pushed sideways by a gentle, uneven breeze; the middle moves most
      const belly = 4 * u * (1 - u);
      const wind = Math.sin(t * 0.55 + s.seed) * 0.11 + Math.sin(t * 1.7 + s.seed * 2.1) * 0.035;
      out.lerpVectors(s.a, s.b, u);
      out.y -= s.sag * belly * (1 + Math.sin(t * 0.8 + s.seed) * 0.04);
      out.addScaledVector(s.perp, wind * belly);
      return out;
    };
    let w = 0;
    let k = 0;
    for (const s of spans) {
      for (let j = 0; j < WIRE_SEGS; j++) {
        at(s, j / WIRE_SEGS, tmp);
        wp.setXYZ(w++, tmp.x, tmp.y, tmp.z);
        at(s, (j + 1) / WIRE_SEGS, tmp);
        wp.setXYZ(w++, tmp.x, tmp.y, tmp.z);
      }
      for (let j = 0; j < bulbsPerSpan; j++) {
        at(s, (j + 0.5) / bulbsPerSpan, tmp);
        // each bulb hangs a hand's width below the wire
        bp.setXYZ(k++, tmp.x, tmp.y - 0.07, tmp.z);
      }
    }
    wp.needsUpdate = true;
    bp.needsUpdate = true;
  });

  return (
    <group>
      <lineSegments geometry={wire} material={wireMat} frustumCulled={false} />
      <points geometry={bulbs} material={mat} frustumCulled={false} renderOrder={2} />
    </group>
  );
}

