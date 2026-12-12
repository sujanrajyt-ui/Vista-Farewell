// The photobooth's looks. One small WebGL program draws the live camera with the chosen look, and the
// same pixels become the photo, so what the guests see is exactly what they get. Mirrored like a
// selfie, cropped to 4:3. Also: the strip maker (three photos, the gold logo, the date).
import { asset } from './base';

export type Look =
  | 'classic' | 'vintage' | 'reel' | 'noir' | 'rose'
  | 'kodachrome' | 'polaroid' | 'super8' | 'silent' | 'daguerreo' | 'cyanotype' | 'seventies';
export const LOOKS: { key: Look; name: string; note: string }[] = [
  { key: 'classic', name: 'Classic', note: 'Warm colour' },
  { key: 'vintage', name: 'Vintage', note: 'Sepia, faded' },
  { key: 'reel', name: 'Old Reel', note: 'Film, grain, flicker' },
  { key: 'kodachrome', name: 'Kodachrome', note: 'Rich 60s colour film' },
  { key: 'polaroid', name: 'Polaroid', note: 'Soft instant photo' },
  { key: 'super8', name: 'Super 8', note: 'Home movie, light leak' },
  { key: 'silent', name: 'Silent Film', note: '1920s, iris and flicker' },
  { key: 'daguerreo', name: 'Daguerreotype', note: '1850s silver plate' },
  { key: 'cyanotype', name: 'Cyanotype', note: 'Prussian blue print' },
  { key: 'seventies', name: 'Seventies', note: 'Faded orange & teal' },
  { key: 'noir', name: 'Noir', note: 'Deep black & white' },
  { key: 'rose', name: 'Paris Rose', note: 'Soft pink film' },
];
const LOOK_ID: Record<Look, number> = {
  classic: 0, vintage: 1, reel: 2, noir: 3, rose: 4,
  kodachrome: 5, polaroid: 6, super8: 7, silent: 8, daguerreo: 9, cyanotype: 10, seventies: 11,
};
/** Looks printed on dark film stock (sprocket holes), and looks whose strip logo goes silver. */
export const FILM_LOOKS: Look[] = ['reel', 'super8', 'silent'];
const SILVER_LOOKS: Look[] = ['reel', 'noir', 'super8', 'silent', 'daguerreo', 'cyanotype'];

const VERT = `attribute vec2 p; varying vec2 vUv; void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform int uLook;
uniform float uTime;
uniform vec2 uCrop0;
uniform vec2 uCrop1;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = vec2(1.0 - vUv.x, vUv.y);                 // mirrored, like a selfie
  if (uLook == 7 || uLook == 8) {                      // a projector's gate weave
    uv += vec2(sin(uTime * 9.0) * 0.0018, sin(uTime * 13.0 + 1.0) * 0.0025);
  }
  vec3 c = texture2D(uTex, mix(uCrop0, uCrop1, uv)).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec2 q = vUv - 0.5;
  float vig = clamp(1.0 - dot(q, q) * 1.5, 0.0, 1.0);
  float g = hash(vUv * vec2(1024.0, 768.0) + fract(uTime) * 91.0) - 0.5;
  if (uLook == 0) {            // classic: warm, a touch of contrast
    c = (c - 0.5) * 1.08 + 0.5;
    c *= vec3(1.05, 1.0, 0.94);
    c *= mix(1.0, vig, 0.45);
    c += g * 0.02;
  } else if (uLook == 1) {     // vintage: sepia, faded blacks, warm, vignette
    vec3 s = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
    c = mix(c, s, 0.85);
    c = c * 0.84 + 0.09;
    c *= vec3(1.05, 0.98, 0.86);
    c *= mix(1.0, vig, 0.85);
    c += g * 0.06;
  } else if (uLook == 2) {     // old reel: hard black & white, flicker, scratches, dust, grain
    float f = floor(uTime * 12.0);
    float flick = 0.93 + 0.05 * sin(uTime * 23.0) + 0.05 * hash(vec2(f, 1.0));
    float v = ((l - 0.5) * 1.35 + 0.5) * flick;
    float sx = hash(vec2(floor(uTime * 8.0), 3.0));
    float scr = smoothstep(0.003, 0.0, abs(vUv.x - sx)) * step(0.45, hash(vec2(floor(uTime * 8.0), 7.0)));
    float sx2 = hash(vec2(floor(uTime * 5.0), 11.0));
    scr += 0.6 * smoothstep(0.0018, 0.0, abs(vUv.x - sx2));
    float d = step(0.9982, hash(floor(vUv * vec2(320.0, 240.0)) + f));
    v = v + scr * 0.35 - d * 0.7;
    v *= vig * vig * 0.35 + 0.65 * vig;
    v += g * 0.15;
    c = vec3(v) * vec3(1.0, 0.97, 0.92);
  } else if (uLook == 3) {     // noir: deep black & white
    float v = (l - 0.5) * 1.5 + 0.5;
    v *= mix(1.0, vig, 0.9);
    v += g * 0.05;
    c = vec3(v);
  } else if (uLook == 4) {     // paris rose: soft pink film, lifted blacks
    c = mix(c, vec3(l), 0.25);
    c = c * 0.86 + vec3(0.11, 0.05, 0.08);
    c *= vec3(1.06, 0.95, 1.0);
    c *= mix(1.0, vig, 0.6);
    c += g * 0.03;
  } else if (uLook == 5) {     // kodachrome: rich, saturated, deep blacks, warm skin
    c = mix(vec3(l), c, 1.35);
    c = (c - 0.5) * 1.18 + 0.5;
    c = pow(max(c, 0.0), vec3(1.05, 1.0, 1.1));
    c *= vec3(1.06, 1.0, 0.92);
    c *= mix(1.0, vig, 0.5);
    c += g * 0.035;
  } else if (uLook == 6) {     // polaroid: soft, low contrast, green-cast shadows, creamy highlights
    c = (c - 0.5) * 0.82 + 0.5;
    c = c * 0.88 + vec3(0.07, 0.09, 0.06);
    c += (1.0 - l) * vec3(-0.02, 0.025, 0.0);
    c *= vec3(1.04, 1.01, 0.9);
    c *= mix(1.0, vig, 0.55);
    c += g * 0.03;
  } else if (uLook == 7) {     // super 8: warm home movie, heavy grain, an orange light leak, flicker
    c = mix(vec3(l), c, 1.15) * vec3(1.1, 0.98, 0.78);
    c = c * 0.9 + vec3(0.06, 0.035, 0.0);
    float leak = smoothstep(0.42, 0.0, vUv.x) * (0.5 + 0.5 * sin(uTime * 0.8)) * 0.45;
    c += leak * vec3(1.0, 0.45, 0.12);
    c *= 0.94 + 0.06 * hash(vec2(floor(uTime * 18.0), 2.0));
    float r = length(q * vec2(1.0, 1.25));
    c *= smoothstep(0.78, 0.38, r);
    c += g * 0.12;
  } else if (uLook == 8) {     // silent film: 1920s, warm grey, iris, flicker, scratches, overexposed
    float f = floor(uTime * 16.0);
    float v = ((l - 0.5) * 1.25 + 0.58) * (0.9 + 0.1 * hash(vec2(f, 5.0)));
    float sx = hash(vec2(floor(uTime * 6.0), 13.0));
    v += 0.3 * smoothstep(0.0025, 0.0, abs(vUv.x - sx)) * step(0.5, hash(vec2(floor(uTime * 6.0), 17.0)));
    v -= 0.7 * step(0.9985, hash(floor(vUv * vec2(320.0, 240.0)) + f));
    float iris = smoothstep(0.72, 0.42, length(q * vec2(1.25, 1.0)));
    v *= iris;
    v += g * 0.14;
    c = vec3(v) * vec3(1.02, 0.95, 0.84);
  } else if (uLook == 9) {     // daguerreotype: 1850s silver plate, soft, brown-grey, deep oval vignette
    float v = (l - 0.5) * 0.85 + 0.52;
    c = vec3(v) * vec3(0.98, 0.9, 0.78) + vec3(0.03, 0.03, 0.04);
    float plate = smoothstep(0.66, 0.3, length(q * vec2(1.0, 1.3)));
    c *= mix(0.35, 1.0, plate);
    c += vec3(0.05, 0.05, 0.06) * (1.0 - plate) * hash(vUv * 40.0);
    c += g * 0.05;
  } else if (uLook == 10) {    // cyanotype: Prussian blue sun print
    float v = clamp((l - 0.5) * 1.3 + 0.55, 0.0, 1.0);
    c = mix(vec3(0.03, 0.15, 0.36), vec3(0.88, 0.93, 0.97), v);
    c *= mix(1.0, vig, 0.55);
    c += g * 0.04;
  } else {                     // seventies: faded film, orange highlights, teal shadows
    c = (c - 0.5) * 0.9 + 0.5;
    c = mix(c, c * vec3(1.12, 0.98, 0.78), smoothstep(0.35, 0.9, l));
    c = mix(c, c * vec3(0.85, 1.02, 1.08), smoothstep(0.55, 0.1, l));
    c = c * 0.86 + vec3(0.08, 0.06, 0.04);
    c *= mix(1.0, vig, 0.6);
    c += g * 0.05;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Draws the live camera through the chosen look onto its own canvas (4:3). */
export class BoothFx {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture;
  private u: Record<string, WebGLUniformLocation | null>;

  constructor(width = 1200, height = 900) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const gl = this.canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('NO_WEBGL');
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.prog = prog;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.u = Object.fromEntries(['uTex', 'uLook', 'uTime', 'uCrop0', 'uCrop1'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  }

  /** One frame of the camera, through `look`. Returns false until the camera has a picture. */
  draw(video: HTMLVideoElement, look: Look, time: number) {
    const gl = this.gl;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    // cover-crop the camera to the canvas's 4:3
    const target = this.canvas.width / this.canvas.height;
    const src = vw / vh;
    let x0 = 0, x1 = 1, y0 = 0, y1 = 1;
    if (src > target) {
      const k = target / src;
      x0 = (1 - k) / 2;
      x1 = 1 - x0;
    } else {
      const k = src / target;
      y0 = (1 - k) / 2;
      y1 = 1 - y0;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform1i(this.u.uTex, 0);
    gl.uniform1i(this.u.uLook, LOOK_ID[look]);
    gl.uniform1f(this.u.uTime, time);
    gl.uniform2f(this.u.uCrop0, x0, y0);
    gl.uniform2f(this.u.uCrop1, x1, y1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** A still of what is on the canvas now. */
  snapshot() {
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    c.getContext('2d')!.drawImage(this.canvas, 0, 0);
    return c;
  }

  dispose() {
    const ext = this.gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }
}

let logo: Promise<HTMLImageElement> | null = null;
function loadLogo() {
  logo ??= new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = asset('email/last-waltz.png');
  });
  return logo;
}

/** Three photos into one strip: the gold logo on top, the frames, the date at the foot. Old Reel is a film strip. */
export async function makeStrip(frames: HTMLCanvasElement[], look: Look): Promise<Blob> {
  const W = 600;
  const FW = 520;
  const FH = Math.round((FW * 3) / 4);
  const HEAD = 250;
  const GAP = 20;
  const FOOT = 130;
  const H = HEAD + frames.length * FH + (frames.length - 1) * GAP + FOOT;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const film = FILM_LOOKS.includes(look);
  const noir = SILVER_LOOKS.includes(look);
  const instant = look === 'polaroid';
  try {
    await document.fonts.load('600 28px Cinzel');
  } catch {
    /* a serif stands in */
  }
  // ground
  if (film) {
    x.fillStyle = '#0c0a09';
    x.fillRect(0, 0, W, H);
    // sprocket holes down both edges
    x.fillStyle = 'rgba(238,232,220,0.88)';
    for (let y = 14; y < H - 20; y += 36)
      for (const sx of [12, W - 30]) {
        x.beginPath();
        x.roundRect(sx, y, 18, 22, 4);
        x.fill();
      }
  } else if (instant) {
    // instant film: a cream card
    x.fillStyle = '#f4efe4';
    x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(160,140,110,0.35)';
    x.lineWidth = 2;
    x.strokeRect(10, 10, W - 20, H - 20);
  } else {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, look === 'rose' ? '#4a1a33' : '#3b1029');
    g.addColorStop(1, look === 'rose' ? '#2e0f22' : '#22091a');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(217,184,120,0.8)';
    x.lineWidth = 2;
    x.strokeRect(10, 10, W - 20, H - 20);
    x.strokeStyle = 'rgba(217,184,120,0.35)';
    x.strokeRect(16, 16, W - 32, H - 32);
  }
  // the gold logo (silvered on film and noir)
  try {
    const img = await loadLogo();
    const lw = 300;
    const lh = (img.height / img.width) * lw;
    if (noir) x.filter = 'grayscale(1) brightness(1.35)';
    x.drawImage(img, (W - lw) / 2, (HEAD - lh) / 2 + 6, lw, lh);
    x.filter = 'none';
  } catch {
    x.fillStyle = noir ? '#efe8da' : '#e2c27f';
    x.font = '600 40px Cinzel, Georgia, serif';
    x.textAlign = 'center';
    x.fillText('THE LAST WALTZ', W / 2, HEAD / 2 + 14);
  }
  // the frames
  frames.forEach((f, i) => {
    const fx = (W - FW) / 2;
    const fy = HEAD + i * (FH + GAP);
    x.drawImage(f, fx, fy, FW, FH);
    if (film) {
      x.fillStyle = '#d98a3a';
      x.font = '12px monospace';
      x.textAlign = 'left';
      x.fillText(`${i + 1}A  ▸  LW 2026`, fx + 4, fy + FH + 14);
    } else if (instant) {
      x.strokeStyle = 'rgba(120,100,70,0.35)';
      x.lineWidth = 1;
      x.strokeRect(fx - 0.5, fy - 0.5, FW + 1, FH + 1);
    } else {
      x.strokeStyle = 'rgba(217,184,120,0.9)';
      x.lineWidth = 3;
      x.strokeRect(fx - 1.5, fy - 1.5, FW + 3, FH + 3);
    }
  });
  // the foot
  const fy = HEAD + frames.length * FH + (frames.length - 1) * GAP;
  x.textAlign = 'center';
  x.fillStyle = noir ? '#efe8da' : instant ? '#5a2338' : '#e2c27f';
  x.font = '600 24px Cinzel, Georgia, serif';
  x.fillText('PROM IN PARIS', W / 2, fy + 58);
  x.font = '500 15px Cinzel, Georgia, serif';
  x.fillStyle = noir ? 'rgba(239,232,218,0.75)' : instant ? 'rgba(90,35,56,0.7)' : 'rgba(226,194,127,0.8)';
  x.fillText('28 · NOVEMBER · 2026  ·  VISTA · NMAMIT', W / 2, fy + 90);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('strip'))), 'image/jpeg', 0.88));
}

/** A blob as base64 (no data: prefix), for the email. */
export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}
