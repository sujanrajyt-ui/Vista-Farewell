// The art style of the whole world, in one place: a painted, anime-background look.
// Instead of restyling hundreds of objects, this patches the single physical shader every
// surface goes through, so street, hall and ballroom are lit by the same hand:
//   - light falls in soft cel bands instead of a photographic gradient
//   - highlights are crisp, controlled shapes
//   - surfaces carry a world-space brush wash (stable: it doesn't swim with the camera)
//   - flat albedo patches, like gouache on a background painting
//   - shadows are coloured, never black
// Cost: a few shader instructions per pixel, no extra passes, no outlines.
import * as THREE from 'three';

let installed = false;

export function installAnimeStyle(lite: boolean) {
  if (installed) return;
  installed = true;
  const physical = THREE.ShaderLib.physical;

  // world position for the brush wash (includes instancing, so roses and chairs get it too)
  physical.vertexShader =
    'varying vec3 vLwWorld;\n' +
    physical.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
{
  vec4 lwP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    lwP = instanceMatrix * lwP;
  #endif
  vLwWorld = ( modelMatrix * lwP ).xyz;
}`,
    );

  const helpers = `
varying vec3 vLwWorld;
float lwHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float lwNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( lwHash( i ), lwHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( lwHash( i + vec2( 0.0, 1.0 ) ), lwHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
vec3 lwPaint( vec3 albedo ) {
  // long, slightly diagonal strokes that wrap across floors and walls alike
  vec2 q = vLwWorld.xz * vec2( 1.1, 0.38 ) + vLwWorld.y * vec2( 0.85, 1.5 );
  ${lite ? 'float n = lwNoise( q * 1.3 );' : 'float n = lwNoise( q * 1.2 ) * 0.62 + lwNoise( q * 3.9 + 7.0 ) * 0.38;'}
  // flat gouache patches: pull colour toward a few levels, without hard banding
  vec3 flat_ = floor( albedo * 11.0 + 0.5 ) / 11.0;
  vec3 c = mix( albedo, flat_, 0.34 );
  // the wash: warmer where the brush was loaded, cooler where it ran thin
  return c * mix( vec3( 0.9, 0.93, 1.0 ), vec3( 1.08, 1.03, 0.97 ), smoothstep( 0.22, 0.78, n ) );
}
`;

  physical.fragmentShader =
    helpers +
    physical.fragmentShader
      .replace(
        '#include <lights_physical_fragment>',
        `diffuseColor.rgb = lwPaint( diffuseColor.rgb );
#ifndef USE_ENVMAP
  // with nothing to reflect, a true metal renders black: paint it as coloured gilt instead
  metalnessFactor *= 0.3;
#endif
#include <lights_physical_fragment>`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // richer colour, and shadows that fall to violet instead of black
  float lwL = dot( outgoingLight, vec3( 0.299, 0.587, 0.114 ) );
  outgoingLight = max( mix( vec3( lwL ), outgoingLight, 1.12 ), vec3( 0.0 ) );
  outgoingLight += ( 1.0 - smoothstep( 0.0, 0.16, lwL ) ) * vec3( 0.012, 0.008, 0.013 );
}
#include <opaque_fragment>`,
      );

  // light in soft bands, highlights as clean shapes
  const pars = THREE.ShaderChunk.lights_physical_pars_fragment;
  const diffuseOld = 'vec3 irradiance = dotNL * directLight.color;';
  const specOld = 'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );';
  if (!pars.includes(diffuseOld) || !pars.includes(specOld)) {
    console.warn('[LastWaltz] anime shading: three.js shader changed, skipping cel lighting');
    return;
  }
  THREE.ShaderChunk.lights_physical_pars_fragment = pars
    .replace(
      diffuseOld,
      `float lwBand = smoothstep( 0.02, 0.18, dotNL ) * 0.55 + smoothstep( 0.42, 0.64, dotNL ) * 0.33;
	vec3 irradiance = lwBand * directLight.color;`,
    )
    .replace(
      specOld,
      `vec3 lwSpec = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	float lwSpecL = max( lwSpec.r, max( lwSpec.g, lwSpec.b ) );
	reflectedLight.directSpecular += irradiance * min( lwSpec * smoothstep( 0.3, 0.85, lwSpecL ), vec3( 2.2 ) );`,
    );
}

/* ───────────── the painted sky ───────────── */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One bank of cumulus, painted the way background artists do: a crisp silhouette, a lit
 * underside from the low sun, and a few darker volumes. Tiles around the horizon. */
function paintBank(x: CanvasRenderingContext2D, W: number, cx: number, base: number, width: number, height: number, r: () => number, palette: { top: string; mid: string; low: string; shade: string; rim: string }) {
  const puffs: [number, number, number][] = [];
  const n = Math.round(width / 26);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const env = Math.pow(Math.sin(t * Math.PI), 0.7) * (0.65 + r() * 0.35);
    const rad = (height * 0.28 + r() * height * 0.2) * (0.4 + env * 0.7);
    puffs.push([cx - width / 2 + t * width + (r() - 0.5) * 16, base - env * height * 0.62 - r() * height * 0.1, rad]);
  }
  for (const off of [-W, 0, W]) {
    x.save();
    x.translate(off, 0);
    x.beginPath();
    for (const [px, py, rad] of puffs) {
      x.moveTo(px + rad, py);
      x.arc(px, py, rad, 0, Math.PI * 2);
    }
    // a flat, slightly ragged base
    x.moveTo(cx - width / 2, base);
    x.ellipse(cx, base - height * 0.1, width * 0.54, height * 0.2, 0, 0, Math.PI * 2);
    const g = x.createLinearGradient(0, base - height, 0, base + height * 0.1);
    g.addColorStop(0, palette.top);
    g.addColorStop(0.55, palette.mid);
    g.addColorStop(1, palette.low);
    x.fillStyle = g;
    x.fill();
    x.clip();
    // shaded volumes, hard-edged like cel paint
    x.fillStyle = palette.shade;
    for (const [px, py, rad] of puffs) {
      if ((px * 7.3) % 3 < 1.5) {
        x.beginPath();
        x.arc(px + rad * 0.35, py + rad * 0.5, rad * 0.72, 0, Math.PI * 2);
        x.fill();
      }
    }
    // the sun catching the undersides
    x.fillStyle = palette.rim;
    for (const [px, py, rad] of puffs) {
      x.beginPath();
      x.ellipse(px - rad * 0.2, py + rad * 0.72, rad * 0.75, rad * 0.26, 0, 0, Math.PI * 2);
      x.fill();
    }
    x.restore();
  }
}

export function paintedClouds() {
  const W = 2048;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const r = rng(77);
  x.filter = 'blur(1.6px)'; // the soft edge of a loaded brush (browsers without it just stay crisp)
  const far = { top: 'rgba(176,160,226,.92)', mid: 'rgba(228,160,190,.95)', low: 'rgba(255,190,150,.98)', shade: 'rgba(120,104,186,.34)', rim: 'rgba(255,214,160,.55)' };
  const near = { top: 'rgba(214,196,240,1)', mid: 'rgba(250,184,190,1)', low: 'rgba(255,208,150,1)', shade: 'rgba(128,104,190,.4)', rim: 'rgba(255,236,190,.75)' };
  for (let i = 0; i < 11; i++) paintBank(x, W, r() * W, 300 + r() * 90, 260 + r() * 340, 80 + r() * 70, r, far);
  for (let i = 0; i < 7; i++) paintBank(x, W, r() * W, 410 + r() * 70, 340 + r() * 420, 130 + r() * 90, r, near);
  x.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = false; // no seam where the panorama wraps
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** The road, painted rather than tiled: loose dabs that only suggest cobbles, in slate, mauve
 * and warm taupe, so no grid repeats down the street. Tiles every 13.5 m along its length. */
export function paintedRoad() {
  const W = 1024;
  const H = 1536;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const r = rng(31);
  x.fillStyle = '#6a5f7c';
  x.fillRect(0, 0, W, H);
  // long washes running with the street, so tone drifts without forming shapes
  for (let i = 0; i < 70; i++) {
    x.fillStyle = ['rgba(92,80,122,.16)', 'rgba(132,112,132,.13)', 'rgba(70,64,110,.15)', 'rgba(150,122,120,.1)'][Math.floor(r() * 4)];
    const px = r() * W;
    const py = r() * H;
    const rx = 30 + r() * 90;
    const ry = 220 + r() * 420;
    for (const off of [-H, 0, H]) {
      x.beginPath();
      x.ellipse(px, py + off, rx, ry, (r() - 0.5) * 0.12, 0, Math.PI * 2);
      x.fill();
    }
  }
  // stones at their real size (about 20 cm), only just separated in tone: irregular dabs, never ovals
  const tones = ['#6f6584', '#675d7e', '#766a88', '#615877', '#7d6f84', '#6c6288', '#83747f'];
  const dab = (px: number, py: number, w: number, h: number) => {
    const n = 6;
    x.beginPath();
    for (let k = 0; k < n; k++) {
      const a2 = (k / n) * Math.PI * 2 + 0.3;
      const j = 0.82 + r() * 0.3;
      const vx = px + Math.cos(a2) * (w / 2) * j;
      const vy = py + Math.sin(a2) * (h / 2) * j;
      if (k) x.lineTo(vx, vy);
      else x.moveTo(vx, vy);
    }
    x.closePath();
    x.fill();
  };
  let y = 0;
  while (y < H) {
    const rowH = 17 + r() * 9;
    let px = -r() * 20;
    const drift = (r() - 0.5) * 6;
    while (px < W) {
      const w = 19 + r() * 22;
      if (r() > 0.08) {
        x.fillStyle = tones[Math.floor(r() * tones.length)];
        x.globalAlpha = 0.3 + r() * 0.42;
        const cy = y + rowH / 2 + drift + (r() - 0.5) * 4;
        dab(px + w / 2, cy, w - 2.5, rowH - 2.5);
        if (cy < 40) dab(px + w / 2, cy + H, w - 2.5, rowH - 2.5);
        if (cy > H - 40) dab(px + w / 2, cy - H, w - 2.5, rowH - 2.5);
      }
      px += w + 1 + r() * 2;
    }
    y += rowH;
  }
  // a little sky caught on the wet road, in thin strokes along its length
  for (let i = 0; i < 150; i++) {
    x.strokeStyle = r() > 0.5 ? '#a9a0c8' : '#c4a8a8';
    x.globalAlpha = 0.05 + r() * 0.09;
    x.lineWidth = 1 + r() * 2;
    const px = r() * W;
    const py = r() * H;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + (r() - 0.5) * 14, py + 40 + r() * 130);
    x.stroke();
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 140 / 13.5);
  t.anisotropy = 8;
  return t;
}

/** Gold lamplight on the wet road: broken, tapering strokes running toward the viewer from each
 * lamp, as a background painter would lay them in. One additive plane for the whole street. */
export function lampReflections(lamps: [number, number, number][], halfW: number, zNear: number, length: number) {
  const W = 512;
  const H = 2048;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const r = rng(53);
  const toX = (wx: number) => ((wx + halfW) / (halfW * 2)) * W;
  const toY = (wz: number) => ((zNear - wz) / length) * H;
  x.globalCompositeOperation = 'lighter';
  for (const [lx, , lz] of lamps) {
    const cx = toX(lx * 0.8);
    const y0 = toY(lz);
    const span = (7 / length) * H;
    for (let i = 0; i < 44; i++) {
      const t = r();
      const py = y0 - t * span;
      const spread = 7 + t * 26;
      const w = (16 + r() * 34) * (1 - t * 0.55);
      x.fillStyle = `rgba(255,${176 + r() * 46},${92 + r() * 50},${(0.5 + r() * 0.4) * (1 - t * 0.8)})`;
      x.beginPath();
      x.ellipse(cx + (r() - 0.5) * spread * 2, py, w, 1.5 + r() * 2.4, 0, 0, Math.PI * 2);
      x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
