// The vestibule's artwork: Parisian scenes painted on canvas once at load.
// They hang only where no real batch photograph has been added yet. None of them
// depicts a person, so nothing here can pass for a fake memory.
import * as THREE from 'three';
import { store } from '../lib/store';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Paintings are drawn in a 512-wide design space and rendered 1.5x larger on capable devices, so
// they stay sharp up close; slow phones keep the original size to save memory.
const SCALE = () => (store.get().quality === 'high' ? 1.5 : 1);

function canvas(w: number, h: number) {
  const s = SCALE();
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const x = c.getContext('2d')!;
  x.scale(s, s);
  return [c, x] as const;
}

/** Oil-paint finish: brush-direction streaks, a warm varnish and a soft vignette. */
function varnish(x: CanvasRenderingContext2D, w: number, h: number, r: () => number, strength = 1) {
  x.save();
  x.globalCompositeOperation = 'overlay';
  for (let i = 0; i < 900 * strength; i++) {
    const px = r() * w;
    const py = r() * h;
    const len = 6 + r() * 26;
    const a = (r() - 0.5) * 0.9;
    x.strokeStyle = r() > 0.5 ? `rgba(255,235,200,${0.05 + r() * 0.07})` : `rgba(20,10,5,${0.05 + r() * 0.08})`;
    x.lineWidth = 1 + r() * 3;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
    x.stroke();
  }
  x.restore();
  // aged varnish
  x.fillStyle = 'rgba(120,80,20,0.10)';
  x.fillRect(0, 0, w, h);
  const v = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(20,10,0,0.55)');
  x.fillStyle = v;
  x.fillRect(0, 0, w, h);
}

function sky(x: CanvasRenderingContext2D, w: number, h: number, stops: [number, string][]) {
  const g = x.createLinearGradient(0, 0, 0, h);
  stops.forEach(([t, c]) => g.addColorStop(t, c));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
}

/** The tower at blue hour over the Seine, its lattice picked out in gold light. */
function nocturne() {
  const [c, x] = canvas(512, 660);
  const r = rng(21);
  sky(x, 512, 660, [
    [0, '#0f1630'],
    [0.45, '#3a2a55'],
    [0.66, '#b0607a'],
    [0.74, '#e7a37a'],
  ]);
  for (let i = 0; i < 70; i++) {
    x.fillStyle = `rgba(255,240,220,${r() * 0.6})`;
    x.fillRect(r() * 512, r() * 260, 1.2, 1.2);
  }
  // far bank
  x.fillStyle = '#1d1426';
  x.beginPath();
  x.moveTo(0, 480);
  for (let px = 0; px <= 512; px += 16) x.lineTo(px, 470 - r() * 22);
  x.lineTo(512, 500);
  x.lineTo(0, 500);
  x.fill();
  // the tower: four legs, two platforms, a spire
  const cx = 256;
  const base = 478;
  const top = 70;
  const half = (y: number) => {
    const t = (base - y) / (base - top);
    return 120 * Math.pow(1 - t, 2.2) + 4;
  };
  x.fillStyle = '#211527';
  x.beginPath();
  x.moveTo(cx - half(base), base);
  for (let y = base; y >= top; y -= 4) x.lineTo(cx - half(y), y);
  for (let y = top; y <= base; y += 4) x.lineTo(cx + half(y), y);
  x.closePath();
  x.fill();
  // arch between the legs
  x.fillStyle = '#d58e6c';
  x.beginPath();
  x.ellipse(cx, base, 64, 54, 0, Math.PI, 0);
  x.fill();
  // golden light along the edges and the lattice
  x.strokeStyle = 'rgba(255,196,110,0.9)';
  x.lineWidth = 1.4;
  for (const s of [-1, 1]) {
    x.beginPath();
    for (let y = base; y >= top; y -= 4) x.lineTo(cx + s * half(y), y);
    x.stroke();
  }
  x.strokeStyle = 'rgba(255,190,100,0.35)';
  x.lineWidth = 0.8;
  for (let y = base - 10; y > top + 20; y -= 14) {
    const hw = half(y);
    x.beginPath();
    x.moveTo(cx - hw, y);
    x.lineTo(cx + half(y - 14), y - 14);
    x.moveTo(cx + hw, y);
    x.lineTo(cx - half(y - 14), y - 14);
    x.stroke();
  }
  for (const py of [390, 300, 190]) {
    x.fillStyle = 'rgba(255,205,120,0.95)';
    x.fillRect(cx - half(py) - 6, py - 3, half(py) * 2 + 12, 5);
  }
  const beacon = x.createRadialGradient(cx, top, 0, cx, top, 40);
  beacon.addColorStop(0, 'rgba(255,230,170,0.9)');
  beacon.addColorStop(1, 'rgba(255,230,170,0)');
  x.fillStyle = beacon;
  x.fillRect(cx - 40, top - 40, 80, 80);
  // the Seine with broken reflections
  const water = x.createLinearGradient(0, 500, 0, 660);
  water.addColorStop(0, '#3b2a4a');
  water.addColorStop(1, '#120c1c');
  x.fillStyle = water;
  x.fillRect(0, 500, 512, 160);
  for (let i = 0; i < 160; i++) {
    const py = 505 + r() * 150;
    const wdt = 6 + r() * 40 * (1 - (py - 500) / 200);
    const near = Math.abs(r() - 0.5) * 2;
    x.fillStyle = `rgba(255,${180 + r() * 50},${110 + r() * 40},${0.25 + r() * 0.4})`;
    x.fillRect(cx + (near - 0.5) * 120 - wdt / 2, py, wdt, 1.6);
  }
  varnish(x, 512, 660, r);
  return c;
}

/** A bridge of lamps and gilded pillars at dusk. */
function bridge() {
  const [c, x] = canvas(660, 500);
  const r = rng(33);
  sky(x, 660, 500, [
    [0, '#2b2347'],
    [0.4, '#7a4a6a'],
    [0.62, '#e89a6a'],
    [0.7, '#f6c58a'],
  ]);
  // clouds
  for (let i = 0; i < 18; i++) {
    x.fillStyle = `rgba(255,${190 + r() * 40},${170 + r() * 30},${0.08 + r() * 0.1})`;
    x.beginPath();
    x.ellipse(r() * 660, 60 + r() * 170, 60 + r() * 90, 8 + r() * 12, 0, 0, Math.PI * 2);
    x.fill();
  }
  // far city
  x.fillStyle = '#4a3046';
  for (let px = 0; px < 660; px += 22) x.fillRect(px, 300 - r() * 40, 20, 60);
  // a dome on the skyline
  x.beginPath();
  x.ellipse(470, 262, 34, 30, 0, Math.PI, 0);
  x.fill();
  x.fillRect(436, 262, 68, 40);
  x.fillStyle = 'rgba(255,200,120,.8)';
  x.fillRect(468, 222, 4, 12);
  // bridge deck and one great flat arch
  x.fillStyle = '#2c1d2c';
  x.fillRect(0, 330, 660, 26);
  x.beginPath();
  x.moveTo(60, 356);
  x.quadraticCurveTo(330, 300, 600, 356);
  x.lineTo(600, 372);
  x.quadraticCurveTo(330, 318, 60, 372);
  x.fill();
  // pillars with gilded figures
  for (const px of [44, 616]) {
    x.fillStyle = '#2c1d2c';
    x.fillRect(px - 14, 240, 28, 130);
    x.fillStyle = '#e2b25e';
    x.beginPath();
    x.moveTo(px, 214);
    x.lineTo(px - 12, 240);
    x.lineTo(px + 12, 240);
    x.fill();
    x.fillStyle = 'rgba(255,214,140,.9)';
    x.beginPath();
    x.arc(px, 210, 6, 0, Math.PI * 2);
    x.fill();
  }
  // lamps
  for (let px = 90; px < 600; px += 60) {
    x.fillStyle = '#241722';
    x.fillRect(px - 1.5, 300, 3, 32);
    const g = x.createRadialGradient(px, 298, 0, px, 298, 22);
    g.addColorStop(0, 'rgba(255,230,170,1)');
    g.addColorStop(0.3, 'rgba(255,200,120,.5)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    x.fillStyle = g;
    x.fillRect(px - 22, 276, 44, 44);
  }
  // water
  const water = x.createLinearGradient(0, 356, 0, 500);
  water.addColorStop(0, '#5a3a52');
  water.addColorStop(1, '#1a1020');
  x.fillStyle = water;
  x.fillRect(0, 372, 660, 128);
  for (let i = 0; i < 220; i++) {
    const px = r() * 660;
    const py = 376 + r() * 120;
    x.fillStyle = `rgba(255,${190 + r() * 40},${120 + r() * 40},${0.12 + r() * 0.3})`;
    x.fillRect(px, py, 4 + r() * 22, 1.4);
  }
  varnish(x, 660, 500, r);
  return c;
}

/** A still life: roses in a silver vase on a stone ledge, Dutch-style darkness. */
function roses(palette: 'burgundy' | 'ivory', seed: number) {
  const [c, x] = canvas(520, 660);
  const r = rng(seed);
  const bg = x.createRadialGradient(260, 260, 40, 260, 330, 420);
  bg.addColorStop(0, palette === 'burgundy' ? '#4a3524' : '#3d3a2c');
  bg.addColorStop(1, '#0d0906');
  x.fillStyle = bg;
  x.fillRect(0, 0, 520, 660);
  // ledge
  x.fillStyle = '#3a2c1f';
  x.fillRect(0, 540, 520, 120);
  x.fillStyle = 'rgba(255,220,170,.12)';
  x.fillRect(0, 540, 520, 6);
  // vase
  const vg = x.createLinearGradient(200, 0, 320, 0);
  vg.addColorStop(0, '#2a2622');
  vg.addColorStop(0.35, '#b9ad98');
  vg.addColorStop(0.55, '#e8dfcc');
  vg.addColorStop(1, '#3a332b');
  x.fillStyle = vg;
  x.beginPath();
  x.moveTo(222, 380);
  x.bezierCurveTo(170, 450, 200, 530, 230, 545);
  x.lineTo(290, 545);
  x.bezierCurveTo(320, 530, 350, 450, 298, 380);
  x.closePath();
  x.fill();
  // leaves
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = 70 + r() * 110;
    const px = 260 + Math.cos(a) * d;
    const py = 290 + Math.sin(a) * d * 0.75;
    x.fillStyle = `rgba(${40 + r() * 30},${70 + r() * 40},${40 + r() * 20},${0.75})`;
    x.beginPath();
    x.ellipse(px, py, 22 + r() * 18, 8 + r() * 6, a + 0.6, 0, Math.PI * 2);
    x.fill();
  }
  // blooms: layered swirls, light from the upper left
  const cols = palette === 'burgundy' ? ['#5e0c1c', '#7d1426', '#9b2335', '#c9485a'] : ['#cbbfa4', '#e6dcc4', '#f5efe0', '#fffaf0'];
  const blooms = Array.from({ length: 13 }, () => {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 120;
    return { px: 260 + Math.cos(a) * d, py: 280 + Math.sin(a) * d * 0.7, s: 26 + r() * 18 };
  }).sort((a, b) => a.py - b.py);
  for (const b of blooms) {
    for (let k = 0; k < 4; k++) {
      x.fillStyle = cols[k];
      x.beginPath();
      x.ellipse(b.px - k * 2, b.py - k * 2, b.s * (1 - k * 0.2), b.s * (0.86 - k * 0.18), r(), 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = palette === 'burgundy' ? 'rgba(40,0,8,.55)' : 'rgba(120,100,70,.45)';
    x.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      x.beginPath();
      x.arc(b.px - 4, b.py - 4, b.s * (0.25 + k * 0.18), r() * 3, r() * 3 + 2.4);
      x.stroke();
    }
  }
  // a fallen petal
  x.fillStyle = cols[2];
  x.beginPath();
  x.ellipse(380, 560, 14, 7, 0.4, 0, Math.PI * 2);
  x.fill();
  varnish(x, 520, 660, r, 0.8);
  return c;
}

/** Zinc roofs, chimney pots and lit mansard windows under a full moon. */
function rooftops() {
  const [c, x] = canvas(660, 500);
  const r = rng(47);
  sky(x, 660, 500, [
    [0, '#0c1226'],
    [0.7, '#2c3458'],
    [1, '#4a4a6a'],
  ]);
  const m = x.createRadialGradient(500, 110, 10, 500, 110, 120);
  m.addColorStop(0, 'rgba(255,248,225,1)');
  m.addColorStop(0.28, 'rgba(255,240,205,.9)');
  m.addColorStop(0.32, 'rgba(255,240,205,.25)');
  m.addColorStop(1, 'rgba(255,240,205,0)');
  x.fillStyle = m;
  x.fillRect(380, 0, 240, 240);
  for (let i = 0; i < 50; i++) {
    x.fillStyle = `rgba(255,240,220,${r() * 0.5})`;
    x.fillRect(r() * 660, r() * 220, 1.2, 1.2);
  }
  for (let row = 0; row < 3; row++) {
    const yb = 250 + row * 80;
    const tone = 40 + row * 12;
    for (let px = -40; px < 700; ) {
      const w = 90 + r() * 120;
      const roofH = 40 + r() * 20;
      x.fillStyle = `rgb(${tone + 20},${tone + 24},${tone + 40})`;
      x.beginPath();
      x.moveTo(px, yb);
      x.lineTo(px + 18, yb - roofH);
      x.lineTo(px + w - 18, yb - roofH);
      x.lineTo(px + w, yb);
      x.fill();
      x.fillStyle = `rgb(${tone + 50},${tone + 40},${tone + 34})`;
      x.fillRect(px, yb, w, 120);
      // chimneys
      for (let k = 0; k < 2; k++) {
        const cx = px + 24 + r() * (w - 48);
        x.fillStyle = `rgb(${tone + 60},${tone + 40},${tone + 30})`;
        x.fillRect(cx, yb - roofH - 26, 16, 26);
        for (let p = 0; p < 3; p++) {
          x.fillStyle = '#7a4a34';
          x.fillRect(cx + 1 + p * 5, yb - roofH - 32, 3.4, 7);
        }
      }
      // dormers, some lit
      for (let k = px + 26; k < px + w - 30; k += 34) {
        const lit = r() < 0.38;
        x.fillStyle = lit ? `rgba(255,${190 + r() * 40},${110 + r() * 30},.95)` : 'rgba(20,24,40,.9)';
        x.fillRect(k, yb - roofH * 0.6, 12, 16);
      }
      px += w + 4;
    }
  }
  varnish(x, 660, 500, r);
  return c;
}

/** An engraved city plan: the Seine, the islands and the boulevards in sepia. */
function plan() {
  const [c, x] = canvas(660, 500);
  const r = rng(58);
  x.fillStyle = '#e7d8b6';
  x.fillRect(0, 0, 660, 500);
  for (let i = 0; i < 3000; i++) {
    x.fillStyle = `rgba(120,90,50,${r() * 0.07})`;
    x.fillRect(r() * 660, r() * 500, 2, 2);
  }
  x.strokeStyle = 'rgba(90,60,30,.55)';
  x.lineWidth = 0.7;
  // street grid bent around the river
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI;
    const px = r() * 660;
    const py = r() * 500;
    x.beginPath();
    x.moveTo(px - Math.cos(a) * 200, py - Math.sin(a) * 200);
    x.lineTo(px + Math.cos(a) * 200, py + Math.sin(a) * 200);
    x.stroke();
  }
  // boulevards radiating from a star
  x.lineWidth = 2.2;
  x.strokeStyle = 'rgba(90,55,25,.7)';
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    x.beginPath();
    x.moveTo(160, 150);
    x.lineTo(160 + Math.cos(a) * 260, 150 + Math.sin(a) * 260);
    x.stroke();
  }
  x.fillStyle = '#e7d8b6';
  x.beginPath();
  x.arc(160, 150, 16, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  // the river
  x.strokeStyle = 'rgba(70,90,110,.85)';
  x.lineWidth = 22;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(-10, 320);
  x.bezierCurveTo(160, 260, 260, 420, 400, 330);
  x.bezierCurveTo(500, 260, 580, 300, 680, 250);
  x.stroke();
  x.strokeStyle = 'rgba(200,215,220,.5)';
  x.lineWidth = 14;
  x.stroke();
  // islands
  x.fillStyle = '#d9c79f';
  x.strokeStyle = 'rgba(90,60,30,.7)';
  x.lineWidth = 1.2;
  for (const [px, py, w] of [
    [430, 318, 34],
    [480, 296, 22],
  ]) {
    x.beginPath();
    x.ellipse(px, py, w, 6, -0.5, 0, Math.PI * 2);
    x.fill();
    x.stroke();
  }
  // compass rose and cartouche
  x.save();
  x.translate(570, 420);
  x.fillStyle = 'rgba(110,60,25,.85)';
  for (let k = 0; k < 8; k++) {
    x.rotate(Math.PI / 4);
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(5, 10);
    x.lineTo(0, k % 2 ? 26 : 44);
    x.lineTo(-5, 10);
    x.fill();
  }
  x.restore();
  x.strokeStyle = 'rgba(90,55,25,.8)';
  x.lineWidth = 3;
  x.strokeRect(14, 14, 632, 472);
  x.lineWidth = 1;
  x.strokeRect(22, 22, 616, 456);
  x.fillStyle = 'rgba(70,40,15,.85)';
  x.font = 'italic 30px "Cormorant Garamond", serif';
  x.textAlign = 'center';
  x.fillText('Plan de Paris', 330, 60);
  return c;
}

/** Sheet music of a waltz in three-four time, on aged paper. */
function waltzScore() {
  const [c, x] = canvas(520, 660);
  const r = rng(64);
  x.fillStyle = '#efe3c6';
  x.fillRect(0, 0, 520, 660);
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(130,95,50,${r() * 0.07})`;
    x.fillRect(r() * 520, r() * 660, 2, 2);
  }
  x.fillStyle = 'rgba(50,30,20,.9)';
  x.textAlign = 'center';
  x.font = 'italic 44px "Pinyon Script", "Cormorant Garamond", serif';
  x.fillText('La Dernière Valse', 260, 80);
  x.font = 'italic 17px "Cormorant Garamond", serif';
  x.fillText('Tempo di valse', 110, 128);
  x.strokeStyle = 'rgba(50,30,20,.75)';
  x.lineWidth = 1;
  for (let s = 0; s < 7; s++) {
    const y0 = 150 + s * 68;
    for (let l = 0; l < 5; l++) {
      x.beginPath();
      x.moveTo(40, y0 + l * 8);
      x.lineTo(480, y0 + l * 8);
      x.stroke();
    }
    // bar lines
    for (let b = 1; b < 5; b++) {
      x.beginPath();
      x.moveTo(40 + b * 110, y0);
      x.lineTo(40 + b * 110, y0 + 32);
      x.stroke();
    }
    // a waltz: a low note then two chords, bar after bar
    for (let b = 0; b < 4; b++) {
      for (let n = 0; n < 3; n++) {
        const nx = 66 + b * 110 + n * 30;
        const ny = y0 + 32 - Math.floor(r() * 9) * 4;
        x.fillStyle = 'rgba(40,25,15,.92)';
        x.beginPath();
        x.ellipse(nx, ny, 5, 3.6, -0.4, 0, Math.PI * 2);
        x.fill();
        x.beginPath();
        x.moveTo(nx + 4.5, ny);
        x.lineTo(nx + 4.5, ny - 26);
        x.stroke();
      }
    }
  }
  // a pressed rose petal tucked into the page
  x.fillStyle = 'rgba(125,20,38,.75)';
  x.beginPath();
  x.ellipse(410, 600, 22, 12, -0.6, 0, Math.PI * 2);
  x.fill();
  return c;
}

/** A gilt-and-burgundy art deco programme card for the evening itself. */
function programme() {
  const [c, x] = canvas(520, 660);
  const r = rng(71);
  x.fillStyle = '#4a0f1a';
  x.fillRect(0, 0, 520, 660);
  // sunburst
  x.save();
  x.translate(260, 520);
  for (let k = 0; k < 36; k++) {
    x.rotate(Math.PI / 36);
    x.fillStyle = k % 2 ? 'rgba(201,166,107,.16)' : 'rgba(201,166,107,.05)';
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(-700, -18);
    x.lineTo(-700, 18);
    x.fill();
  }
  x.restore();
  x.strokeStyle = '#c9a66b';
  x.lineWidth = 3;
  x.strokeRect(20, 20, 480, 620);
  x.lineWidth = 1;
  x.strokeRect(30, 30, 460, 600);
  // a stepped deco arch
  x.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    x.beginPath();
    x.arc(260, 300, 120 - k * 16, Math.PI, 0);
    x.stroke();
  }
  x.fillStyle = '#e2c38a';
  x.textAlign = 'center';
  x.font = '600 46px "Playfair Display", serif';
  (x as any).letterSpacing = '8px';
  x.fillText('THE LAST', 264, 395);
  x.fillText('WALTZ', 264, 450);
  (x as any).letterSpacing = '0px';
  x.font = 'italic 30px "Cormorant Garamond", serif';
  x.fillText('Prom in Paris', 260, 500);
  x.font = '500 15px "DM Sans", sans-serif';
  (x as any).letterSpacing = '6px';
  x.fillText('CLASS OF 2027', 263, 590);
  (x as any).letterSpacing = '0px';
  // the tower in gold line inside the arch
  x.strokeStyle = '#e2c38a';
  x.lineWidth = 1.6;
  x.beginPath();
  x.moveTo(220, 300);
  x.quadraticCurveTo(252, 250, 258, 200);
  x.lineTo(262, 200);
  x.quadraticCurveTo(268, 250, 300, 300);
  x.moveTo(236, 270);
  x.lineTo(284, 270);
  x.moveTo(246, 240);
  x.lineTo(274, 240);
  x.stroke();
  for (let i = 0; i < 500; i++) {
    x.fillStyle = `rgba(0,0,0,${r() * 0.08})`;
    x.fillRect(r() * 520, r() * 660, 2, 2);
  }
  return c;
}

export type Artwork = { canvas: HTMLCanvasElement; aspect: number };

const cache = new Map<string, Artwork>();
const makers: Record<string, () => HTMLCanvasElement> = {
  nocturne,
  bridge,
  rosesBurgundy: () => roses('burgundy', 81),
  rooftops,
  plan,
  waltzScore,
  programme,
  rosesIvory: () => roses('ivory', 93),
};
export const ARTWORKS = Object.keys(makers);

export function artwork(name: string): Artwork {
  if (!cache.has(name)) {
    const c = makers[name]();
    cache.set(name, { canvas: c, aspect: c.width / c.height });
  }
  return cache.get(name)!;
}

export function artworkTexture(name: string, anisotropy = 8) {
  const a = artwork(name);
  const t = new THREE.CanvasTexture(a.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}
