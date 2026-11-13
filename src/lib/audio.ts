// Tiny synthesized sound palette (no audio files, no licensing concerns).
import { store } from './store';

let ctx: AudioContext | null = null;

// sound effects and the rain go quiet with the page too (another tab, another app, screen off)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (store.get().sound) void ctx.resume();
  });
}
function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function env(g: GainNode, t: number, a: number, peak: number, d: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

/** Soft crystal chime — hovering a precious object */
export function chime(pitch = 1) {
  if (!store.get().sound) return;
  const c = ac();
  const t = c.currentTime;
  [1, 2.01, 3.98].forEach((m, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = 880 * pitch * m;
    env(g, t, 0.005, 0.05 / (i + 1), 1.2 / (i + 1));
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 1.4);
  });
}

/** Paper rustle — filtered noise burst */
export function rustle(dur = 0.35) {
  if (!store.get().sound) return;
  const c = ac();
  const t = c.currentTime;
  const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) * (Math.random() > 0.7 ? 1 : 0.3);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 3200;
  f.Q.value = 0.7;
  const g = c.createGain();
  g.gain.value = 0.18;
  s.connect(f).connect(g).connect(c.destination);
  s.start(t);
}

/** Wax seal crack — short low thump + click */
export function crack() {
  if (!store.get().sound) return;
  const c = ac();
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(180, t);
  o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
  env(g, t, 0.003, 0.25, 0.15);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.2);
  rustle(0.12);
}

/** Door / travel whoosh */
export function whoosh() {
  if (!store.get().sound) return;
  const c = ac();
  const t = c.currentTime;
  const buf = c.createBuffer(1, c.sampleRate * 1.2, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(200, t);
  f.frequency.exponentialRampToValueAtTime(1400, t + 0.5);
  f.frequency.exponentialRampToValueAtTime(150, t + 1.2);
  const g = c.createGain();
  env(g, t, 0.4, 0.12, 0.8);
  s.connect(f).connect(g).connect(c.destination);
  s.start(t);
}

let rainNode: { stop: () => void } | null = null;
/** Ambient rain bed while on the street */
/** When background music is playing it replaces the rain sound. */
export const ambience = { musicPresent: false };

export function rainAmbience(on: boolean) {
  if (!on || !store.get().sound || ambience.musicPresent) {
    rainNode?.stop();
    rainNode = null;
    return;
  }
  if (rainNode) return;
  const c = ac();
  const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
    d[i] = last * 6 + (Math.random() > 0.9995 ? (Math.random() - 0.5) * 0.6 : 0);
  }
  const s = c.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.09, c.currentTime + 2);
  s.connect(g).connect(c.destination);
  s.start();
  rainNode = {
    stop: () => {
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.8);
      s.stop(c.currentTime + 0.9);
    },
  };
}

/** A camera shutter: two tiny clicks a hair apart (only when sound is on). */
export function shutter() {
  if (!store.get().sound) return;
  const c = ac();
  const t = c.currentTime;
  [0, 0.06].forEach((dt, i) => {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.03), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / d.length, 3);
    const s = c.createBufferSource();
    s.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2400;
    const g = c.createGain();
    g.gain.value = i ? 0.05 : 0.08;
    s.connect(f).connect(g).connect(c.destination);
    s.start(t + dt);
  });
}
