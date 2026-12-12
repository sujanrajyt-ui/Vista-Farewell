// Travel director: choreographs the camera push, the veil, the scene swap and
// the arrival dolly. One coherent beginning and end for every journey.
import gsap from 'gsap';
import type { Material, Mesh, Object3D, Texture } from 'three';

// GSAP normally slows its clock when frames are long; on a busy phone that left the black
// travel veil up for many seconds. Real time, always: the veil lifts on schedule.
gsap.ticker.lagSmoothing(0);
import { store, type Location } from '../lib/store';
import { ENTRANCE_PORTALS, POSES, rig, rigSet, rigTo } from '../world/rig';
import { gfx, prewarmed, sceneLoaders } from '../world/registry';
import { compileScene } from '../world/compile';
import { rainAmbience, whoosh } from '../lib/audio';
import { isStaleChunkError, reloadForNewVersion } from '../lib/staleBuild';

let veilEl: HTMLDivElement | null = null;
export function registerVeil(el: HTMLDivElement | null) {
  veilEl = el;
}

function veil(to: number, duration: number) {
  return new Promise<void>((res) => {
    if (!veilEl) return res();
    gsap.to(veilEl, { opacity: to, duration, ease: to ? 'power2.in' : 'power2.out', onComplete: res, overwrite: true });
  });
}

const HALL: Location[] = ['entrance', 'guestlist', 'whispers'];
const sameRoom = (a: Location, b: Location) => HALL.includes(a) && HALL.includes(b);
let busy = false;
let queued: Location | null = null;

export async function travel(to: Location) {
  const s = store.get();
  if (s.scene === to && !busy) return;
  if (busy) {
    // a guest tapped somewhere else mid-journey: go there as soon as this one lands
    queued = to;
    return;
  }
  busy = true;
  // whatever happens on a slow phone, the veil lifts and navigation unlocks
  const watchdog = window.setTimeout(() => {
    busy = false;
    veilEl && gsap.to(veilEl, { opacity: 0, duration: 0.4, overwrite: true });
  }, 12000);
  // Register shown over the street counts as being on the street
  const from: Location = s.overStreet ? 'street' : s.scene;
  // phones get a quick cut between rooms; the slow choreography alone cost 5-7 s per move
  const reduced = s.reducedMotion || s.lite || s.quality !== 'high';
  whoosh();
  rainAmbience(to === 'street');
  // readable in any browser's performance tools: where a room change spends its time
  const mark = (m: string) => performance.mark('lw:travel-' + m, { detail: { from, to } });
  mark('start');
  try {
    // an unregistered guest: Register opens over the street at once, no trip to the hall
    if (from === 'street' && to === 'guestlist') {
      store.set({ scene: 'guestlist', overStreet: true, focus: null });
      return;
    }
    if (s.overStreet && to === 'street') {
      store.set({ scene: 'street', overStreet: false, focus: null });
      return;
    }
    if (sameRoom(from, to)) {
      store.set({ scene: to, focus: null });
      await rigTo(POSES[to].rest, reduced ? 0.3 : 1.8, 'power2.inOut');
      return;
    }
    // the room's code and its pre-built model arrive together, behind the veil
    const bakedName = ({ entrance: 'vestibule', guestlist: 'vestibule', whispers: 'vestibule', ballroom: 'ballroom', street: 'street' } as Partial<Record<Location, string>>)[to];
    const loading = Promise.all([sceneLoaders[to](), s.lite || !bakedName ? null : import('../world/parts/Baked').then((m) => m.loadBaked(bakedName))]);
    if (!reduced) {
      const portal = HALL.includes(from) ? ENTRANCE_PORTALS[to] : null;
      // a short push toward the next room as the veil falls: the room was built in the background
      // (see Prewarm), so there is nothing to wait for
      if (portal && to === 'ballroom') {
        // the doors swing open as we rise toward them, then through
        store.set({ doorsOpen: true });
        rigTo(portal, 1.1, 'power2.in');
        await new Promise((r) => setTimeout(r, 300));
      } else if (portal) rigTo(portal, 0.8, 'power2.in');
      else {
        const d = [rig.target.x - rig.pos.x, rig.target.y - rig.pos.y, rig.target.z - rig.pos.z];
        const k = 3 / (Math.hypot(d[0], d[1], d[2]) || 1);
        const P = rig.pos;
        const T = rig.target;
        rigTo({ pos: [P.x + d[0] * k, P.y + d[1] * k, P.z + d[2] * k], target: [T.x + d[0] * k, T.y + d[1] * k, T.z + d[2] * k] }, 0.8, 'power2.in');
      }
      await veil(1, 0.3);
    } else await veil(1, 0.15);
    mark('veiled');
    const [, model] = await loading;
    mark('loaded');
    rigSet(reduced ? POSES[to].rest : POSES[to].arrival);
    // Drawing a room for the first time compiles every shader on the spot, which froze phones for
    // ~5 s. So the canvas stops drawing, the room mounts, its shaders compile in parallel off the
    // main thread and its textures go up to the GPU, and only then does drawing resume.
    store.set({ holdFrames: true });
    store.set({ scene: to, focus: null, overStreet: false });
    try {
      await prepareRoom(model, prewarmed.has(to === 'ballroom' ? 'ballroom' : HALL.includes(to) ? 'entrance' : to));
    } finally {
      store.set({ holdFrames: false });
    }
    mark('prepared');
    await frames(2);
    mark('shown');
    veil(0, reduced ? 0.2 : 0.45);
    if (!reduced) await rigTo(POSES[to].rest, 1.6, 'power3.out');
  } catch (e) {
    // the room could not load: never leave the guest behind a black veil
    console.error('[LastWaltz] travel', e);
    store.set({ holdFrames: false });
    veil(0, 0.3);
    if (isStaleChunkError(e)) reloadForNewVersion();
  } finally {
    clearTimeout(watchdog);
    busy = false;
    const next = queued;
    queued = null;
    if (next && next !== store.get().scene) void travel(next);
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
async function frames(n: number) {
  for (let i = 0; i < n; i++) await frame();
}

/**
 * Gets the new room ready while the canvas is not drawing (holdFrames): React mounts it, its
 * pre-built model attaches, its textures are uploaded, and its shaders compile in parallel
 * (KHR_parallel_shader_compile) instead of one by one on the first visible frame. Capped, so a
 * slow GPU never holds the veil for long; anything left compiles on the first draw as before.
 */
async function prepareRoom(model: Object3D | null, warmed = false) {
  const giveUp = performance.now() + 2500;
  await frames(2);
  performance.mark('lw:prep-mounted');
  while (model && !model.parent && performance.now() < giveUp) await frame();
  await frame();
  performance.mark('lw:prep-attached');
  const { gl, scene, camera } = gfx;
  if (!gl || !scene || !camera) return;
  // hold the room to its light budget before building anything (see LightBudget)
  gfx.budget?.(scene);
  const seen = new Set<Texture>();
  scene.traverse((o) => {
    const mat = (o as Mesh).material as Material | Material[] | undefined;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat])
      for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture && !seen.has(v as Texture)) seen.add(v as Texture);
  });
  seen.forEach((tex) => {
    try {
      gl.initTexture(tex);
    } catch {
      /* uploaded on first draw instead */
    }
  });
  performance.mark('lw:prep-uploaded');
  // built in the background already: checking every material again only costs time
  if (warmed) return;
  try {
    await compileScene(gl, scene, camera, 3000);
  } catch {
    /* older drivers: compile on first draw */
  }
}

/** Opening dolly down the rainy street. Skippable. */
export function playIntro() {
  const s = store.get();
  if (s.reducedMotion) {
    rigSet(POSES.street.rest);
    store.set({ introDone: true });
    return;
  }
  rigSet(POSES.street.intro!);
  rigTo(POSES.street.rest, store.get().quality === 'high' ? 4.5 : 1.8, 'power2.inOut').then(() => store.set({ introDone: true }));
}

export function skipIntro() {
  rigTo(POSES.street.rest, 0.6, 'power2.out');
  store.set({ introDone: true });
}
