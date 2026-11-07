// Procedural texture library — one coherent hand-authored material language.
// Everything is generated on canvas once and cached, so the world ships with
// zero image downloads and a consistent palette.
import * as THREE from 'three';


const cache = new Map<string, THREE.Texture>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function toTex(c: HTMLCanvasElement, opts: { repeat?: [number, number]; srgb?: boolean; aniso?: number } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(...opts.repeat);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? 8;
  t.needsUpdate = true;
  return t;
}

function memo<T extends THREE.Texture>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number, r: () => number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** Wet Parisian granite setts. Colour, roughness and a normal map from one layout. */
export function cobblestones() {
  return memo('cobbles', () => {
    const P = 1024; // full-resolution textures on every device
    const S = 1024; // logical drawing units
    const [c, x] = canvas(P, P);
    const [rc, rx] = canvas(P, P);
    const [hc, hx] = canvas(P, P);
    for (const ctx of [x, rx, hx]) ctx.scale(P / S, P / S);
    const r = rng(7);
    x.fillStyle = '#121317';
    x.fillRect(0, 0, S, S);
    rx.fillStyle = '#d0d0d0';
    rx.fillRect(0, 0, S, S);
    hx.fillStyle = '#000';
    hx.fillRect(0, 0, S, S);
    const rowH = 32;
    for (let row = 0; row < S / rowH; row++) {
      let px = -r() * 30;
      const y = row * rowH;
      while (px < S + 20) {
        const w = 30 + r() * 22;
        const inset = 2.5 + r() * 1.5;
        const rad = 7 + r() * 5;
        const draw = (ctx: CanvasRenderingContext2D, ox: number) => {
          ctx.beginPath();
          (ctx as any).roundRect(px + inset + ox, y + inset + (r() - 0.5) * 2, w - inset * 2, rowH - inset * 2, rad);
        };
        // colour: granite greys with occasional warm/blue stones
        const tone = 44 + r() * 34;
        const hue = r();
        const cr = tone + (hue > 0.8 ? 8 : 0);
        const cb = tone + (hue < 0.2 ? 8 : 2);
        for (const ox of [0, S, -S]) {
          draw(x, ox);
          x.fillStyle = `rgb(${cr},${tone},${cb})`;
          x.fill();
          // wet speckle inside the stone
          // height: domed stone via radial gradient
          draw(hx, ox);
          const hg = hx.createRadialGradient(px + w / 2 + ox, y + rowH / 2, 2, px + w / 2 + ox, y + rowH / 2, w * 0.6);
          hg.addColorStop(0, '#ffffff');
          hg.addColorStop(0.7, '#9a9a9a');
          hg.addColorStop(1, '#303030');
          hx.fillStyle = hg;
          hx.fill();
          draw(rx, ox);
          const rv = 60 + r() * 70; // polished tops are smoother than joints
          rx.fillStyle = `rgb(${rv},${rv},${rv})`;
          rx.fill();
        }
        px += w;
      }
    }
    // mineral speckle
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = `rgba(${r() > 0.5 ? 200 : 10},${r() > 0.5 ? 195 : 10},${r() > 0.5 ? 190 : 12},${r() * 0.18})`;
      x.fillRect(r() * S, r() * S, 1.5, 1.5);
    }
    // puddles: dark, mirror-smooth, flattened (water fills the joints)
    for (let i = 0; i < 7; i++) {
      const cx = r() * S;
      const cy = r() * S;
      const rad = 70 + r() * 150;
      const sx = 1 + r() * 1.2;
      for (const [ctx, col] of [
        [x, 'rgba(6,8,14,0.82)'],
        [rx, 'rgba(6,6,6,1)'],
        [hx, 'rgba(110,110,110,0.9)'],
      ] as const) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sx, 1);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, col);
        g.addColorStop(0.75, col);
        g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    grain(x, P, P, 10, r);
    // 1 tile = 3 m square on the 9 × 140 m street plane, so stones keep their proportions
    const map = toTex(c, { repeat: [3, 46.7] });
    const rough = toTex(rc, { repeat: [3, 46.7], srgb: false });
    const normal = toTex(normalFromHeight(hc, 1.6), { repeat: [3, 46.7], srgb: false });
    (map as any).userData = { rough, normal };
    return map;
  });
}
export const cobbleNormal = () => (cobblestones() as any).userData.normal as THREE.Texture;
export const cobbleRoughness = () => (cobblestones() as any).userData.rough as THREE.Texture;

/** Pale Lutetian limestone with ashlar joints for Haussmann facades. */
export function limestone() {
  return memo('limestone', () => {
    const S = 512;
    const [c, x] = canvas(S, S);
    const r = rng(11);
    x.fillStyle = '#8a8172';
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = `rgba(${r() > 0.5 ? 255 : 40},${r() > 0.5 ? 240 : 30},${200},${r() * 0.04})`;
      x.fillRect(r() * S, r() * S, r() * 40, r() * 8);
    }
    x.strokeStyle = 'rgba(40,34,28,0.45)';
    x.lineWidth = 2;
    const course = 64;
    for (let y = 0; y <= S; y += course) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(S, y);
      x.stroke();
      const off = (y / course) % 2 ? 64 : 0;
      for (let px = off; px <= S; px += 128) {
        x.beginPath();
        x.moveTo(px, y);
        x.lineTo(px, y + course);
        x.stroke();
      }
    }
    // rain streaks
    for (let i = 0; i < 90; i++) {
      const px = r() * S;
      const g = x.createLinearGradient(px, 0, px, S);
      g.addColorStop(0, 'rgba(20,18,22,0.0)');
      g.addColorStop(r(), 'rgba(20,18,22,0.18)');
      g.addColorStop(1, 'rgba(20,18,22,0)');
      x.fillStyle = g;
      x.fillRect(px, 0, 1 + r() * 3, S);
    }
    grain(x, S, S, 18, r);
    return toTex(c);
  });
}

/** Polished marble — veined. `tone` picks ivory or dark rosso. */
export function marble(tone: 'ivory' | 'rosso' | 'nero' = 'ivory', checker = false) {
  return memo(`marble-${tone}-${checker}`, () => {
    const S = 1024;
    const P = 1024;
    const [c, x] = canvas(P, P);
    x.scale(P / S, P / S);
    const r = rng(tone === 'ivory' ? 3 : tone === 'rosso' ? 5 : 9);
    const base = { ivory: '#e8dfcf', rosso: '#5a1d24', nero: '#17161a' }[tone];
    const vein = { ivory: 'rgba(120,100,80,', rosso: 'rgba(230,190,160,', nero: 'rgba(200,170,120,' }[tone];
    const drawVeins = (ox: number, oy: number, w: number, h: number) => {
      for (let v = 0; v < 26; v++) {
        let px = ox + r() * w;
        let py = oy + r() * h;
        x.strokeStyle = vein + (0.05 + r() * 0.2) + ')';
        x.lineWidth = 0.4 + r() * 2.2;
        x.beginPath();
        x.moveTo(px, py);
        for (let s = 0; s < 40; s++) {
          px += (r() - 0.35) * 26;
          py += (r() - 0.5) * 26;
          x.lineTo(px, py);
        }
        x.stroke();
      }
    };
    if (checker) {
      const n = 4;
      const t = S / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const dark = (i + j) % 2 === 1;
          x.fillStyle = dark ? '#1a1719' : base;
          x.fillRect(i * t, j * t, t, t);
          x.save();
          x.beginPath();
          x.rect(i * t, j * t, t, t);
          x.clip();
          drawVeins(i * t, j * t, t, t);
          x.restore();
        }
      x.strokeStyle = 'rgba(201,166,107,0.55)';
      x.lineWidth = 3;
      for (let i = 0; i <= n; i++) {
        x.beginPath();
        x.moveTo(i * t, 0);
        x.lineTo(i * t, S);
        x.stroke();
        x.beginPath();
        x.moveTo(0, i * t);
        x.lineTo(S, i * t);
        x.stroke();
      }
    } else {
      x.fillStyle = base;
      x.fillRect(0, 0, S, S);
      const cloud = x.createRadialGradient(S * 0.3, S * 0.4, 10, S * 0.5, S * 0.5, S * 0.8);
      cloud.addColorStop(0, 'rgba(255,255,255,0.08)');
      cloud.addColorStop(1, 'rgba(0,0,0,0.08)');
      x.fillStyle = cloud;
      x.fillRect(0, 0, S, S);
      drawVeins(0, 0, S, S);
    }
    grain(x, P, P, 8, r);
    return toTex(c);
  });
}

/** Burgundy damask wallpaper with gold fleur motif. */
export function damask(color = '#4a1219') {
  return memo(`damask-${color}`, () => {
    const S = 512;
    const [c, x] = canvas(S, S);
    const r = rng(21);
    x.fillStyle = color;
    x.fillRect(0, 0, S, S);
    const motif = (cx: number, cy: number, s: number) => {
      x.save();
      x.translate(cx, cy);
      x.scale(s, s);
      x.fillStyle = 'rgba(201,166,107,0.16)';
      x.strokeStyle = 'rgba(201,166,107,0.22)';
      x.lineWidth = 1.5;
      for (const sx of [-1, 1]) {
        x.save();
        x.scale(sx, 1);
        x.beginPath();
        x.moveTo(0, -60);
        x.bezierCurveTo(30, -50, 40, -20, 18, 0);
        x.bezierCurveTo(40, 20, 34, 50, 0, 64);
        x.bezierCurveTo(10, 30, 6, 10, 0, 0);
        x.fill();
        x.beginPath();
        x.arc(30, -30, 9, 0, Math.PI * 2);
        x.stroke();
        x.beginPath();
        x.moveTo(6, 64);
        x.quadraticCurveTo(40, 80, 50, 60);
        x.stroke();
        x.restore();
      }
      x.beginPath();
      x.ellipse(0, 0, 6, 14, 0, 0, Math.PI * 2);
      x.fill();
      x.restore();
    };
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        motif(i * 256 + 128, j * 256 + 128, 1.4);
        motif(i * 256, j * 256, 0.9);
      }
    // aged fading
    for (let i = 0; i < 30; i++) {
      const g = x.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, 120);
      g.addColorStop(0, 'rgba(0,0,0,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, S, S);
    }
    grain(x, S, S, 10, r);
    return toTex(c);
  });
}

/** Aged ivory paper. */
export function parchment(seed = 1, tint = '#efe4cf') {
  return memo(`parchment-${seed}-${tint}`, () => {
    const S = 512;
    const [c, x] = canvas(S, S);
    const r = rng(seed * 97);
    x.fillStyle = tint;
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      const g = x.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, 40 + r() * 160);
      g.addColorStop(0, `rgba(150,110,60,${r() * 0.06})`);
      g.addColorStop(1, 'rgba(150,110,60,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, S, S);
    }
    const edge = x.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.75);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(110,70,30,0.35)');
    x.fillStyle = edge;
    x.fillRect(0, 0, S, S);
    grain(x, S, S, 12, r);
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Dark French polished walnut. */
export function walnut() {
  return memo('walnut', () => {
    const S = 512;
    const [c, x] = canvas(S, S);
    const r = rng(33);
    x.fillStyle = '#2b1810';
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) {
      x.strokeStyle = `rgba(${90 + r() * 50},${50 + r() * 30},${25},${0.08 + r() * 0.15})`;
      x.lineWidth = 0.5 + r() * 2;
      const y = r() * S;
      x.beginPath();
      x.moveTo(0, y);
      for (let px = 0; px <= S; px += 16) x.lineTo(px, y + Math.sin(px * 0.02 + i) * 4 + (r() - 0.5) * 2);
      x.stroke();
    }
    grain(x, S, S, 10, r);
    return toTex(c);
  });
}

/** Velvet — vertical sheen bands simulate pleats when mapped on a flat curtain. */
export function velvet(color = '#6d1724') {
  return memo(`velvet-${color}`, () => {
    const W = 512;
    const H = 64;
    const [c, x] = canvas(W, H);
    const g = x.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      g.addColorStop(t, i % 2 ? 'rgba(0,0,0,0.55)' : 'rgba(255,190,190,0.0)');
    }
    x.fillStyle = color;
    x.fillRect(0, 0, W, H);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    return toTex(c);
  });
}

/** Soft radial glow sprite used for lamp halos and candle flames. */
export function glow(color = '255,200,130') {
  return memo(`glow-${color}`, () => {
    const S = 128;
    const [c, x] = canvas(S, S);
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, `rgba(${color},1)`);
    g.addColorStop(0.15, `rgba(${color},0.55)`);
    g.addColorStop(0.45, `rgba(${color},0.12)`);
    g.addColorStop(1, `rgba(${color},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Typeset text onto a transparent canvas texture using the page's web fonts. */
export function textTexture(
  lines: { text: string; font: string; color: string; y: number; letterSpacing?: number; align?: CanvasTextAlign }[],
  w = 1024,
  h = 512,
  bg?: string | HTMLCanvasElement | null,
) {
  const [c, x] = canvas(w, h);
  if (typeof bg === 'string') {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
  } else if (bg) {
    x.drawImage(bg, 0, 0, w, h);
  }
  for (const l of lines) {
    x.font = l.font;
    x.fillStyle = l.color;
    x.textAlign = l.align ?? 'center';
    x.textBaseline = 'middle';
    if (l.letterSpacing) (x as any).letterSpacing = `${l.letterSpacing}px`;
    else (x as any).letterSpacing = '0px';
    const px = l.align === 'left' ? 40 : l.align === 'right' ? w - 40 : w / 2;
    x.fillText(l.text, px, l.y);
  }
  const t = toTex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Café awning stripes. */
export function awning() {
  return memo('awning', () => {
    const [c, x] = canvas(256, 64);
    for (let i = 0; i < 16; i++) {
      x.fillStyle = i % 2 ? '#e9dcc4' : '#7a1c28';
      x.fillRect(i * 16, 0, 16, 64);
    }
    const t = toTex(c);
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Lit window interior: warm gradient, curtains, mullions. Several variants. */
export function windowGlow(variant: number) {
  return memo(`window-${variant}`, () => {
    const [c, x] = canvas(64, 128);
    const r = rng(variant * 13 + 1);
    const warm = [
      ['#ffcf8a', '#b8662a'],
      ['#ffe2b0', '#8a5530'],
      ['#f7b46a', '#6a2a1a'],
      ['#ffd9a0', '#a0603a'],
    ][variant % 4];
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, warm[0]);
    g.addColorStop(1, warm[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 128);
    // drawn curtains
    x.fillStyle = `rgba(90,20,30,${0.5 + r() * 0.4})`;
    x.fillRect(0, 0, 10 + r() * 10, 128);
    x.fillRect(64 - 10 - r() * 10, 0, 20, 128);
    // silhouette occasionally
    if (r() > 0.7) {
      x.fillStyle = 'rgba(40,15,10,0.55)';
      x.beginPath();
      x.ellipse(32 + (r() - 0.5) * 16, 60, 7, 8, 0, 0, Math.PI * 2);
      x.fill();
      x.fillRect(22 + (r() - 0.5) * 16, 68, 20, 60);
    }
    x.strokeStyle = '#1b1210';
    x.lineWidth = 3;
    x.strokeRect(1.5, 1.5, 61, 125);
    x.beginPath();
    x.moveTo(32, 0);
    x.lineTo(32, 128);
    x.moveTo(0, 44);
    x.lineTo(64, 44);
    x.moveTo(0, 86);
    x.lineTo(64, 86);
    x.stroke();
    const t = toTex(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Rusticated ground-floor stone (bossage): deep horizontal channels. */
export function rustication() {
  return memo('rustication', () => {
    const S = 512;
    const [c, x] = canvas(S, S);
    const r = rng(17);
    x.drawImage(limestone().image as HTMLCanvasElement, 0, 0, S, S);
    const course = S / 7;
    for (let i = 1; i < 7; i++) {
      const y = i * course;
      const g = x.createLinearGradient(0, y - 6, 0, y + 6);
      g.addColorStop(0, 'rgba(255,240,215,0.18)');
      g.addColorStop(0.45, 'rgba(15,10,8,0.85)');
      g.addColorStop(1, 'rgba(15,10,8,0)');
      x.fillStyle = g;
      x.fillRect(0, y - 6, S, 12);
    }
    grain(x, S, S, 8, r);
    return toTex(c);
  });
}

/** Standing-seam zinc roofing. */
export function zinc() {
  return memo('zinc', () => {
    const [c, x] = canvas(256, 256);
    const r = rng(41);
    x.fillStyle = '#6d7684';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 16) {
      x.fillStyle = 'rgba(255,255,255,0.18)';
      x.fillRect(i, 0, 2, 256);
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.fillRect(i + 2, 0, 2, 256);
    }
    for (let i = 0; i < 60; i++) {
      x.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},255,${r() * 0.04})`;
      x.fillRect(r() * 256, r() * 256, r() * 60, r() * 120);
    }
    const t = toTex(c);
    t.repeat.set(3, 1);
    return t;
  });
}

/** Normal map derived from a greyscale height canvas (Sobel). */
export function normalFromHeight(src: HTMLCanvasElement, strength = 2) {
  const w = src.width;
  const h = src.height;
  const sd = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [c, x] = canvas(w, h);
  const out = x.createImageData(w, h);
  const o = out.data;
  const H = (i: number, j: number) => sd[((((j + h) % h) * w + ((i + w) % w)) << 2)] / 255;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const dx = (H(i + 1, j) - H(i - 1, j)) * strength;
      const dy = (H(i, j + 1) - H(i, j - 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const k = (j * w + i) << 2;
      o[k] = (-dx * inv * 0.5 + 0.5) * 255;
      o[k + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      o[k + 2] = (inv * 0.5 + 0.5) * 255;
      o[k + 3] = 255;
    }
  x.putImageData(out, 0, 0);
  return c;
}
