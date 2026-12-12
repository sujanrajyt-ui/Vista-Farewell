// A Belle Époque crystal chandelier, built piece by piece:
// ceiling canopy → chain → baluster stem with knops → a crown of pendants →
// an upper tier of short arms → a lower tier of long S-scroll arms carrying candle cups →
// a gilt basin with a waterfall of crystal strands and a ball drop.
// Crystal is cut glass (faceted, flat-shaded, glossy, catching the hall's warm
// environment), never transmission, so it stays cheap on phones.
import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow } from '../textures';

const v2 = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y));

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ───────────── shared geometry & materials ───────────── */

let shared: ReturnType<typeof makeShared> | null = null;
function makeShared() {
  // a cut-glass teardrop prism: eight facets, pointed below (flat-shaded so every facet flashes)
  const prism = new THREE.LatheGeometry(
    v2([
      [0, 0.5],
      [0.12, 0.42],
      [0.2, 0.22],
      [0.22, 0],
      [0.16, -0.3],
      [0.06, -0.6],
      [0, -0.72],
    ]),
    8,
  );
  prism.translate(0, -0.5, 0); // hang from the top
  // an octagonal bead (a squashed, faceted gem)
  const bead = new THREE.IcosahedronGeometry(1, 0);
  bead.scale(1, 0.8, 1);
  // a chain link
  const link = new THREE.TorusGeometry(1, 0.28, 6, 12);
  link.scale(1, 1.6, 1);
  const crystal = new THREE.MeshStandardMaterial({
    color: '#fffaf2',
    metalness: 0.15,
    roughness: 0.03,
    transparent: true,
    opacity: 0.82,
    flatShading: true,
    envMapIntensity: 2.4,
    emissive: new THREE.Color('#ffd7a0'),
    emissiveIntensity: 0.28,
  });
  const brass = new THREE.MeshStandardMaterial({ color: '#e2bb72', metalness: 0.75, roughness: 0.3, envMapIntensity: 1.5, emissive: new THREE.Color('#5a3c14'), emissiveIntensity: 0.35 });
  const brassDark = new THREE.MeshStandardMaterial({ color: '#8c6a34', metalness: 0.85, roughness: 0.42 });
  const sleeve = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.5, emissive: new THREE.Color('#ffcf90'), emissiveIntensity: 0.18 });
  const bulb = new THREE.MeshBasicMaterial({ color: '#ffe4b8', toneMapped: false });
  return { prism, bead, link, crystal, brass, brassDark, sleeve, bulb };
}
const getShared = () => (shared ??= makeShared());

/** A catenary between two points, sampled into `n` positions. */
function swag(a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    out.push(p);
  }
  return out;
}

interface Tier {
  y: number; // hub height (relative to the body top)
  arms: number;
  reach: number;
  rise: number; // how far the candle cup ends above the hub
  twist: number;
}

export function CrystalChandelier({
  position,
  ceiling,
  drop = 1.2,
  scale = 1,
  lightIntensity = 40,
  tiers = 3,
}: {
  /** x and z of the fixture; y is ignored (it hangs from `ceiling`) */
  position: [number, number, number];
  ceiling: number;
  /** chain length from the canopy to the top of the body, in metres */
  drop?: number;
  scale?: number;
  lightIntensity?: number;
  tiers?: 2 | 3;
}) {
  const S = getShared();
  const beads = useRef<THREE.InstancedMesh>(null!);
  const prisms = useRef<THREE.InstancedMesh>(null!);
  const links = useRef<THREE.InstancedMesh>(null!);
  const sway = useRef<THREE.Group>(null!);
  const sparkles = useRef<THREE.Sprite[]>([]);

  const build = useMemo(() => {
    const r = rng(tiers * 7 + 3);
    const T: Tier[] =
      tiers === 3
        ? [
            { y: -0.72, arms: 6, reach: 0.62, rise: 0.36, twist: Math.PI / 6 },
            { y: -1.42, arms: 10, reach: 1.12, rise: 0.4, twist: 0 },
          ]
        : [{ y: -0.95, arms: 8, reach: 0.95, rise: 0.36, twist: 0 }];

    // ── brass: stem, knops, crown, basin and finial (lathe), arms (tubes), cups, sleeves
    const brassParts: THREE.BufferGeometry[] = [];
    const sleeveParts: THREE.BufferGeometry[] = [];
    const bulbParts: THREE.BufferGeometry[] = [];
    const stemBottom = T[T.length - 1].y - 0.12;
    const stem = new THREE.LatheGeometry(
      v2([
        [0, 0.02],
        [0.05, 0.02],
        [0.07, -0.05],
        [0.04, -0.12],
        [0.035, -0.3],
        [0.08, -0.36], // knop
        [0.035, -0.42],
        [0.03, T[0].y + 0.14],
        [0.09, T[0].y + 0.04], // upper hub
        [0.1, T[0].y - 0.04],
        [0.05, T[0].y - 0.1],
        [0.035, (T[0].y + stemBottom) / 2],
        [0.09, (T[0].y + stemBottom) / 2 - 0.05], // knop
        [0.035, (T[0].y + stemBottom) / 2 - 0.1],
        [0.04, stemBottom + 0.16],
        [0.13, stemBottom + 0.06], // lower hub
        [0.14, stemBottom - 0.02],
        [0.06, stemBottom - 0.06],
        [0, stemBottom - 0.06],
      ]),
      20,
    );
    brassParts.push(stem);
    // crown: a gilt ring above the upper tier tied to the stem by four scrolled rods
    const crownY = -0.24;
    const crownR = tiers === 3 ? 0.36 : 0.3;
    const crown = new THREE.TorusGeometry(crownR, 0.014, 6, 40);
    crown.rotateX(Math.PI / 2);
    crown.translate(0, crownY, 0);
    brassParts.push(crown);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.03 * Math.cos(a), -0.1, 0.03 * Math.sin(a)),
        new THREE.Vector3(crownR * 0.7 * Math.cos(a), -0.08, crownR * 0.7 * Math.sin(a)),
        new THREE.Vector3(crownR * Math.cos(a), crownY, crownR * Math.sin(a)),
      ]);
      brassParts.push(new THREE.TubeGeometry(c, 10, 0.009, 5, false));
    }
    // basin under the lower hub, with a pendant finial
    const basinTop = stemBottom - 0.04;
    const basin = new THREE.LatheGeometry(
      v2([
        [0, basinTop - 0.34],
        [0.06, basinTop - 0.32],
        [0.16, basinTop - 0.24],
        [0.3, basinTop - 0.1],
        [0.36, basinTop - 0.02],
        [0.38, basinTop],
        [0.34, basinTop + 0.01],
        [0.1, basinTop - 0.02],
        [0, basinTop - 0.02],
      ]),
      28,
    );
    brassParts.push(basin);
    const finial = new THREE.LatheGeometry(
      v2([
        [0, basinTop - 0.32],
        [0.05, basinTop - 0.36],
        [0.03, basinTop - 0.44],
        [0.045, basinTop - 0.5],
        [0, basinTop - 0.56],
      ]),
      12,
    );
    brassParts.push(finial);

    const cups: THREE.Vector3[] = [];
    const flames: THREE.Vector3[] = [];
    T.forEach((tier, ti) => {
      for (let i = 0; i < tier.arms; i++) {
        const a = (i / tier.arms) * Math.PI * 2 + tier.twist;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const P = (rad: number, y: number) => new THREE.Vector3(rad * ca, tier.y + y, rad * sa);
        // an S-scroll: out of the hub, dipping, sweeping out, then curling up into the candle cup
        const curve = new THREE.CatmullRomCurve3([
          P(0.08, 0),
          P(tier.reach * 0.38, -0.16),
          P(tier.reach * 0.78, -0.12),
          P(tier.reach * 0.98, 0.06),
          P(tier.reach, tier.rise - 0.04),
        ]);
        brassParts.push(new THREE.TubeGeometry(curve, 24, 0.024 * (ti === T.length - 1 ? 1.15 : 1), 7, false));
        // a small C-scroll under the arm for strength and ornament
        const scroll = new THREE.TorusGeometry(0.07, 0.008, 5, 14, Math.PI * 1.4);
        scroll.rotateY(-a);
        scroll.translate(tier.reach * 0.3 * ca, tier.y - 0.2, tier.reach * 0.3 * sa);
        brassParts.push(scroll);
        // bobèche (drip dish) and candle cup
        const top = P(tier.reach, tier.rise);
        const dish = new THREE.CylinderGeometry(0.085, 0.05, 0.025, 16);
        dish.translate(top.x, top.y, top.z);
        brassParts.push(dish);
        const cup = new THREE.CylinderGeometry(0.038, 0.03, 0.06, 12);
        cup.translate(top.x, top.y + 0.04, top.z);
        brassParts.push(cup);
        const sl = new THREE.CylinderGeometry(0.022, 0.022, 0.15, 10);
        sl.translate(top.x, top.y + 0.14, top.z);
        sleeveParts.push(sl);
        // candle-flame bulb: a small teardrop
        const b = new THREE.SphereGeometry(0.022, 10, 8);
        b.scale(1, 1.7, 1);
        b.translate(top.x, top.y + 0.25, top.z);
        bulbParts.push(b);
        cups.push(top);
        flames.push(new THREE.Vector3(top.x, top.y + 0.25, top.z));
      }
    });

    // ── crystal: beads (festoons, strands) and prisms (pendants, waterfall)
    const beadM: THREE.Matrix4[] = [];
    const prismM: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const addBead = (p: THREE.Vector3, s: number) => beadM.push(new THREE.Matrix4().compose(p, q.setFromEuler(new THREE.Euler(0, r() * 3, 0)), new THREE.Vector3(s * 1.45, s * 1.45, s * 1.45)));
    const addPrism = (p: THREE.Vector3, len: number) => prismM.push(new THREE.Matrix4().compose(p, q.setFromEuler(new THREE.Euler(0, r() * 3, 0)), new THREE.Vector3(len * 0.62, len * 1.3, len * 0.62)));
    // under every cup: a bead and a teardrop prism hanging from the dish
    cups.forEach((c) => {
      const d = new THREE.Vector3(c.x * 1.08, c.y - 0.02, c.z * 1.08);
      addBead(d.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.016);
      addPrism(d.clone().add(new THREE.Vector3(0, -0.05, 0)), 0.14 + r() * 0.06);
    });
    // festoons: bead garlands swagged from cup to cup on the lower tier
    const lower = T[T.length - 1];
    const lowerCups = cups.slice(cups.length - lower.arms);
    lowerCups.forEach((c, i) => {
      const n = lowerCups[(i + 1) % lowerCups.length];
      const pts = swag(new THREE.Vector3(c.x, c.y - 0.03, c.z), new THREE.Vector3(n.x, n.y - 0.03, n.z), 0.26, 16);
      pts.slice(1, -1).forEach((p, k) => addBead(p, k % 3 === 1 ? 0.017 : 0.011));
      // a drop at the low point of every swag
      addPrism(pts[8].clone().add(new THREE.Vector3(0, -0.012, 0)), 0.11 + r() * 0.04);
    });
    // swags from the crown down to the upper cups (or the lower ones on a two-tier fixture)
    const upperCups = cups.slice(0, T[0].arms);
    upperCups.forEach((c, i) => {
      const a = (i / upperCups.length) * Math.PI * 2 + T[0].twist;
      const from = new THREE.Vector3(crownR * Math.cos(a), crownY, crownR * Math.sin(a));
      const pts = swag(from, new THREE.Vector3(c.x, c.y - 0.03, c.z), 0.14, 10);
      pts.slice(1, -1).forEach((p, k) => addBead(p, k % 2 ? 0.012 : 0.009));
    });
    // crown pendants
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const p = new THREE.Vector3(crownR * Math.cos(a), crownY - 0.02, crownR * Math.sin(a));
      addBead(p.clone().add(new THREE.Vector3(0, -0.02, 0)), 0.011);
      addPrism(p.clone().add(new THREE.Vector3(0, -0.035, 0)), 0.09 + r() * 0.04);
    }
    // the waterfall: strands of beads from the basin rim, longest at the centre line
    const strands = tiers === 3 ? 18 : 12;
    for (let k = 0; k < strands; k++) {
      const a = (k / strands) * Math.PI * 2 + 0.1;
      const rim = new THREE.Vector3(0.36 * Math.cos(a), basinTop - 0.02, 0.36 * Math.sin(a));
      const n = 4 + Math.round(r() * 3);
      for (let j = 0; j < n; j++) addBead(rim.clone().add(new THREE.Vector3(-Math.cos(a) * j * 0.012, -0.04 - j * 0.045, -Math.sin(a) * j * 0.012)), j % 2 ? 0.014 : 0.01);
      addPrism(rim.clone().add(new THREE.Vector3(-Math.cos(a) * n * 0.012, -0.05 - n * 0.045, -Math.sin(a) * n * 0.012)), 0.16 + r() * 0.1);
    }
    // a second curtain of pendants hanging from the middle of every lower arm
    for (let k = 0; k < lower.arms; k++) {
      const a = (k / lower.arms) * Math.PI * 2;
      const p = new THREE.Vector3(lower.reach * 0.62 * Math.cos(a), lower.y - 0.2, lower.reach * 0.62 * Math.sin(a));
      for (let j = 0; j < 3; j++) addBead(p.clone().add(new THREE.Vector3(0, -j * 0.038, 0)), 0.012);
      addPrism(p.clone().add(new THREE.Vector3(0, -0.12, 0)), 0.15 + r() * 0.07);
    }
    // the ball drop under the finial
    addBead(new THREE.Vector3(0, basinTop - 0.6, 0), 0.03);
    addPrism(new THREE.Vector3(0, basinTop - 0.64, 0), 0.32);

    const toNonIndexed = (g: THREE.BufferGeometry) => {
      const n = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
      return n;
    };
    const brassGeo = mergeGeometries(brassParts.map(toNonIndexed))!;
    const sleeveGeo = mergeGeometries(sleeveParts.map(toNonIndexed))!;
    const bulbGeo = mergeGeometries(bulbParts.map(toNonIndexed))!;
    [...brassParts, ...sleeveParts, ...bulbParts].forEach((g) => g.dispose());
    // pick a dozen crystals to glint now and then
    const glints = Array.from({ length: 12 }, () => {
      const m = prismM[Math.floor(r() * prismM.length)];
      return { pos: new THREE.Vector3().setFromMatrixPosition(m), phase: r() * 20, speed: 0.6 + r() * 0.9 };
    });
    return { brassGeo, sleeveGeo, bulbGeo, beadM, prismM, flames, glints, bottom: basinTop - 0.96 };
  }, [tiers]);

  useLayoutEffect(() => {
    build.beadM.forEach((m, i) => beads.current.setMatrixAt(i, m));
    build.prismM.forEach((m, i) => prisms.current.setMatrixAt(i, m));
    beads.current.instanceMatrix.needsUpdate = true;
    prisms.current.instanceMatrix.needsUpdate = true;
    // the chain: alternating links from the canopy down to the body
    const n = Math.max(2, Math.round(drop / scale / 0.085));
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      o.position.set(0, (drop / scale) * (1 - (i + 0.5) / n) + 0.02, 0);
      o.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0);
      o.scale.setScalar(0.028);
      o.updateMatrix();
      links.current.setMatrixAt(i, o.matrix);
    }
    links.current.count = n;
    links.current.instanceMatrix.needsUpdate = true;
  }, [build, drop, scale]);

  useEffect(() => () => [build.brassGeo, build.sleeveGeo, build.bulbGeo].forEach((g) => g.dispose()), [build]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    sway.current.rotation.y = Math.sin(t * 0.13) * 0.02;
    // a few prisms catch the light as the fixture turns
    build.glints.forEach((g, i) => {
      const s = sparkles.current[i];
      if (!s) return;
      const k = Math.max(0, Math.sin(t * g.speed + g.phase)) ** 24;
      (s.material as THREE.SpriteMaterial).opacity = k * 0.9;
      s.scale.setScalar(0.05 + k * 0.1);
    });
  });

  const topY = ceiling;
  const bodyTop = topY - drop;
  return (
    <group position={[position[0], 0, position[2]]}>
      {/* canopy: a gilt dome tight to the ceiling */}
      <mesh position={[0, topY, 0]} material={S.brass} scale={scale}>
        <latheGeometry
          args={[
            v2([
              [0, -0.2],
              [0.06, -0.2],
              [0.1, -0.16],
              [0.24, -0.08],
              [0.3, -0.02],
              [0.3, 0],
              [0, 0],
            ]),
            28,
          ]}
        />
      </mesh>
      <group position={[0, bodyTop, 0]} scale={scale}>
        <instancedMesh ref={links} args={[S.link, S.brass, 64]} frustumCulled={false} />
        <group ref={sway}>
          <mesh geometry={build.brassGeo} material={S.brass} castShadow={false} />
          <mesh geometry={build.sleeveGeo} material={S.sleeve} />
          <mesh geometry={build.bulbGeo} material={S.bulb} />
          <instancedMesh ref={beads} args={[S.bead, S.crystal, build.beadM.length]} />
          <instancedMesh ref={prisms} args={[S.prism, S.crystal, build.prismM.length]} />
          {/* every candle glows, big enough to read from across the hall */}
          {build.flames.map((f, i) => (
            <sprite key={i} position={f} scale={0.42}>
              <spriteMaterial map={glow('255,206,140')} transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          ))}
          {/* and the whole fixture sits in a warm aura of its own light */}
          <sprite position={[0, build.bottom + 0.55, 0]} scale={3.6}>
            <spriteMaterial map={glow('255,210,150')} transparent opacity={0.22} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>
          {build.glints.map((g, i) => (
            <sprite
              key={`g${i}`}
              position={g.pos}
              scale={0.05}
              ref={(s) => {
                if (s) sparkles.current[i] = s;
              }}
            >
              <spriteMaterial map={glow('255,250,235')} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          ))}
        </group>
        {/* the fixture's light: one warm source inside the arms, falling off naturally */}
        <pointLight position={[0, build.bottom - 0.4, 0]} intensity={lightIntensity} distance={24} decay={1.7} color="#ffe6cc" />
      </group>
    </group>
  );
}
