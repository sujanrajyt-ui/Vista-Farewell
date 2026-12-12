// Tiny synthesized sound palette (no audio files, no licensing concerns).
import { store } from './store';
import { asset } from './base';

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
export const ambience: { musicPresent: boolean; musicStartedAt: number | null } = {
  musicPresent: false,
  /** performance.now() when the background song first started playing (the fireworks' cue) */
  musicStartedAt: null,
};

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

// ─── Award show: drum roll, crash and applause (projector) ───────────────────
// These play whatever the guest sound toggle says: they are for the projector, where the operator
// clicks once to allow sound (browsers block audio until a click).

let noiseBuf: AudioBuffer | null = null;
function noise(c: AudioContext) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Call from a click on the projector so later sounds are allowed to play. */
export function unlockAudio() {
  ac();
}

/** True once the browser lets sound play (after a click). */
export function audioReady() {
  return !!ctx && ctx.state === 'running';
}

function burst(c: AudioContext, out: AudioNode, t: number, peak: number, decay: number, len = decay + 0.02) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  const g = c.createGain();
  g.gain.setValueAtTime(Math.max(peak, 0.0002), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  s.connect(g).connect(out);
  s.start(t, Math.random() * 1.5, len);
}

function thump(c: AudioContext, out: AudioNode, t: number, peak: number, from: number, to: number, decay: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.8);
  g.gain.setValueAtTime(Math.max(peak, 0.0002), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + decay + 0.05);
}

/**
 * A snare drum roll over a timpani rumble, building for `dur` seconds, then a cymbal crash with a
 * bass drum hit, then applause. Returns a stop function (fades everything out), for when the
 * operator steps back before the reveal.
 */
export function drumRoll(dur = 3): () => void {
  const c = ac();
  const t0 = c.currentTime + 0.06;
  const end = t0 + dur;

  const master = c.createGain();
  master.gain.value = 0.7;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 4;
  comp.attack.value = 0.002;
  // a hard limiter after it, so the crash never clips the speakers
  const limit = c.createDynamicsCompressor();
  limit.threshold.value = -4;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0;
  limit.release.value = 0.15;
  master.connect(comp).connect(limit).connect(c.destination);

  // snare: noise through a bright band, a short tone for the drum's body
  const snareHp = c.createBiquadFilter();
  snareHp.type = 'highpass';
  snareHp.frequency.value = 1100;
  const snareBand = c.createBiquadFilter();
  snareBand.type = 'peaking';
  snareBand.frequency.value = 3800;
  snareBand.gain.value = 5;
  snareHp.connect(snareBand).connect(master);
  let t = t0;
  let i = 0;
  while (t < end) {
    const p = (t - t0) / dur;
    const v = (0.05 + 0.42 * p * p) * (i % 2 ? 0.82 : 1);
    burst(c, snareHp, t, v, 0.085);
    thump(c, master, t, v * 0.22, 240, 170, 0.05);
    t += 0.05 - 0.016 * p + (Math.random() - 0.5) * 0.005;
    i++;
  }

  // timpani rumble underneath
  for (let tt = t0; tt < end; tt += 0.085) {
    const p = (tt - t0) / dur;
    thump(c, master, tt, 0.04 + 0.2 * p, 98, 74, 0.28);
  }

  // the crash: bass drum, a last snare accent, and a long cymbal wash
  thump(c, master, end, 0.7, 140, 42, 0.5);
  burst(c, snareHp, end, 0.4, 0.16);
  const cymHp = c.createBiquadFilter();
  cymHp.type = 'highpass';
  cymHp.frequency.value = 4200;
  const cymShimmer = c.createBiquadFilter();
  cymShimmer.type = 'peaking';
  cymShimmer.frequency.value = 8000;
  cymShimmer.gain.value = 6;
  cymHp.connect(cymShimmer).connect(master);
  burst(c, cymHp, end, 0.45, 3.2, 3.3);
  burst(c, cymHp, end + 0.01, 0.18, 1.4, 1.5);

  // applause: hundreds of tiny claps across a few hand "pitches", over a soft crowd wash
  const clapStart = end + 0.12;
  const clapDur = 5;
  const bands = [900, 1300, 1800, 2500].map((f) => {
    const b = c.createBiquadFilter();
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = 1.2;
    b.connect(master);
    return b;
  });
  const claps = 380;
  for (let k = 0; k < claps; k++) {
    const u = Math.pow(Math.random(), 1.6); // denser early, thinning out
    const ct = clapStart + u * clapDur;
    const swell = Math.min(1, (ct - clapStart) / 0.35) * (1 - u * 0.85);
    burst(c, bands[k % bands.length]!, ct, (0.32 + Math.random() * 0.3) * swell, 0.03, 0.04);
  }
  const washLp = c.createBiquadFilter();
  washLp.type = 'bandpass';
  washLp.frequency.value = 1500;
  washLp.Q.value = 0.5;
  washLp.connect(master);
  const wash = c.createBufferSource();
  wash.buffer = noise(c);
  wash.loop = true;
  const wg = c.createGain();
  wg.gain.setValueAtTime(0.0001, clapStart);
  wg.gain.exponentialRampToValueAtTime(0.22, clapStart + 0.4);
  wg.gain.exponentialRampToValueAtTime(0.0001, clapStart + clapDur);
  wash.connect(wg).connect(washLp);
  wash.start(clapStart);
  wash.stop(clapStart + clapDur + 0.1);

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const n = c.currentTime;
    master.gain.cancelScheduledValues(n);
    master.gain.setValueAtTime(master.gain.value, n);
    master.gain.linearRampToValueAtTime(0, n + 0.2);
    setTimeout(() => master.disconnect(), 400);
  };
}

// ─── The real recording: public/sounds/reveal.wav ────────────────────────────
// A pre-mixed 10 s clip: 3.2 s of a real drum roll faded up so it builds, a real cymbal crash at
// 3.26 s (the moment the winner's name appears), then real applause fading out. Sources, all via
// Wikimedia Commons: drum roll by the United States Air Force Band (public domain); crash by
// ZappaMidiPF and applause by DrTrumpet (both CC BY-SA 4.0). Trimmed and mixed for this site; the
// mix is shared under CC BY-SA 4.0. Credits are shown on the awards page.

let revealBuf: Promise<AudioBuffer | null> | null = null;

/** Start loading the reveal clip (call when the award show begins, so it is ready in time). */
export function preloadReveal() {
  if (!revealBuf) {
    revealBuf = fetch(asset('sounds/reveal.wav'))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ac().decodeAudioData(b))
      .catch(() => {
        revealBuf = null; // try again next time
        return null;
      });
  }
  return revealBuf;
}

/**
 * Play the winner reveal: the real drum roll, crash and applause. If the clip is still loading it
 * starts as soon as it is ready, skipping ahead so the crash still lands on time; if it cannot load,
 * the made-in-code drumRoll() plays instead. Returns a stop function (fades out).
 */
export function revealSound(roll = 3.2): () => void {
  const c = ac();
  const startedAt = c.currentTime;
  let stop: (() => void) | null = null;
  let cancelled = false;
  void preloadReveal().then((buf) => {
    if (cancelled) return;
    const late = c.currentTime - startedAt;
    if (!buf) {
      stop = drumRoll(Math.max(0.6, roll - late));
      return;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    src.connect(g).connect(c.destination);
    src.start(c.currentTime, Math.min(Math.max(0, late), buf.duration - 0.05));
    stop = () => {
      const n = c.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setValueAtTime(g.gain.value, n);
      g.gain.linearRampToValueAtTime(0, n + 0.2);
      src.stop(n + 0.25);
    };
  });
  return () => {
    cancelled = true;
    stop?.();
  };
}

// ─── Fireworks over the tower (street scene) ─────────────────────────────────
// Made in code like the other effects. Only when the visitor's sound is on and the browser has
// allowed audio (after a first tap): scheduling into a paused context would pile up and burst out later.

// the first tap anywhere opens the audio context, so the fireworks can be heard without other sounds first
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    () => {
      if (store.get().sound && (!ctx || ctx.state !== 'running')) ac();
    },
    { capture: true, passive: true },
  );
}

let fw: { dry: GainNode; wet: GainNode; out: GainNode } | null = null;
/** A shared bus with a generated echo (a long noisy impulse), so every boom rolls away over the city. */
function fwBus(c: AudioContext) {
  if (fw) return fw;
  const out = c.createGain();
  out.gain.value = 0.55;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 6;
  out.connect(comp).connect(c.destination);
  const len = Math.floor(c.sampleRate * 3.2);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const verb = c.createConvolver();
  verb.buffer = ir;
  const dry = c.createGain();
  const wet = c.createGain();
  wet.gain.value = 0.55;
  dry.connect(out);
  wet.connect(verb).connect(out);
  fw = { dry, wet, out };
  return fw;
}

function fwReady() {
  return store.get().sound && !!ctx && ctx.state === 'running' && !document.hidden;
}

/** A panned input into the fireworks bus (dry and echo). */
function fwInput(c: AudioContext, pan: number) {
  const bus = fwBus(c);
  const p = c.createStereoPanner();
  p.pan.value = pan;
  p.connect(bus.dry);
  p.connect(bus.wet);
  return p;
}

/** The rocket climbing: a rising whistle on some, a soft whoosh on the rest. */
export function fireworkLaunch(pan: number, rise: number, big: boolean) {
  if (!fwReady()) return;
  const c = ctx!;
  const t = c.currentTime;
  const out = fwInput(c, pan);
  if (Math.random() < 0.35 || big) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(700 + Math.random() * 200, t);
    o.frequency.exponentialRampToValueAtTime(2300 + Math.random() * 500, t + rise);
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 9;
    lg.gain.value = 25;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise);
    o.connect(g).connect(out);
    o.start(t);
    lfo.start(t);
    o.stop(t + rise + 0.05);
    lfo.stop(t + rise + 0.05);
  } else {
    const s = c.createBufferSource();
    s.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + rise);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random(), rise + 0.1);
  }
}

/**
 * The pop: a deep thump, a sharp crack and a rumble, arriving a beat after the flash (sound is
 * slower than light), rolling away in the echo. Willows and strobes crackle afterwards.
 * type: 0 peony, 1 chrysanthemum, 2 willow, 3 ring, 4 strobe.
 */
export function fireworkBoom(pan: number, type: number, big: boolean) {
  if (!fwReady()) return;
  const c = ctx!;
  const t = c.currentTime + 0.45 + Math.random() * 0.15;
  const out = fwInput(c, pan);
  const v = big ? 1 : 0.6;
  // thump
  const o = c.createOscillator();
  const og = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(95, t);
  o.frequency.exponentialRampToValueAtTime(30, t + 0.7);
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.75 * v, t + 0.008);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 1.2);
  // rumble: low noise
  const n = c.createBufferSource();
  n.buffer = noise(c);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 700;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.5 * v, t + 0.01);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  n.connect(lp).connect(ng).connect(out);
  n.start(t, Math.random(), 1);
  // crack: the bright edge of the bang
  const k = c.createBufferSource();
  k.buffer = noise(c);
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const kg = c.createGain();
  kg.gain.setValueAtTime(0.32 * v, t);
  kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  k.connect(hp).connect(kg).connect(out);
  k.start(t, Math.random(), 0.1);
  // crackle for willows and strobes: a shower of tiny snaps as the sparks fall
  if (type === 2 || type === 4) {
    const hp2 = c.createBiquadFilter();
    hp2.type = 'highpass';
    hp2.frequency.value = 2600;
    hp2.connect(out);
    const start = t + 0.6;
    const len = type === 2 ? 2.6 : 1.6;
    const count = type === 2 ? 140 : 90;
    for (let i = 0; i < count; i++) {
      const u = Math.pow(Math.random(), 1.3);
      const at = start + u * len;
      const s = c.createBufferSource();
      s.buffer = noise(c);
      const g = c.createGain();
      g.gain.setValueAtTime((0.05 + Math.random() * 0.06) * v * (1 - u * 0.7), at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
      s.connect(g).connect(hp2);
      s.start(at, Math.random(), 0.03);
    }
  }
}
