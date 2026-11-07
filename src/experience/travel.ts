// Travel director: choreographs the camera push, the veil, the scene swap and
// the arrival dolly. One coherent beginning and end for every journey.
import gsap from 'gsap';
import { store, type Location } from '../lib/store';
import { ENTRANCE_PORTALS, POSES, rig, rigSet, rigTo } from '../world/rig';
import { gfx, sceneLoaders } from '../world/registry';
import { rainAmbience, whoosh } from '../lib/audio';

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

export async function travel(to: Location) {
  const s = store.get();
  if (busy || s.scene === to) return;
  busy = true;
  const from = s.scene;
  const reduced = s.reducedMotion || s.lite;
  whoosh();
  rainAmbience(to === 'street');
  try {
    if (sameRoom(from, to)) {
      store.set({ scene: to, focus: null });
      await rigTo(POSES[to].rest, reduced ? 0.3 : 1.8, 'power2.inOut');
      return;
    }
    const loading = sceneLoaders[to]();
    if (!reduced) {
      const portal = HALL.includes(from) ? ENTRANCE_PORTALS[to] : null;
      if (portal && to === 'ballroom') {
        // up the stairs while the doors swing open, then through them
        store.set({ doorsOpen: true });
        rigTo(portal, 2.6, 'power2.inOut');
        await new Promise((r) => setTimeout(r, 1700));
      } else if (portal) rigTo(portal, 1.3, 'power2.in');
      else {
        const d = [rig.target.x - rig.pos.x, rig.target.y - rig.pos.y, rig.target.z - rig.pos.z];
        const k = 3 / (Math.hypot(d[0], d[1], d[2]) || 1);
        const P = rig.pos;
        const T = rig.target;
        rigTo({ pos: [P.x + d[0] * k, P.y + d[1] * k, P.z + d[2] * k], target: [T.x + d[0] * k, T.y + d[1] * k, T.z + d[2] * k] }, 1.2, 'power2.in');
      }
      await veil(1, 1.0);
    } else await veil(1, 0.2);
    await loading;
    rigSet(reduced ? POSES[to].rest : POSES[to].arrival);
    store.set({ scene: to, focus: null });
    await new Promise((r) => setTimeout(r, reduced ? 50 : 180));
    await precompile();
    veil(0, reduced ? 0.25 : 1.1);
    if (!reduced) await rigTo(POSES[to].rest, 2.0, 'power3.out');
  } finally {
    busy = false;
  }
}

/** Compile the new room's shaders while the veil still hides it, so the reveal never stutters.
 * Uses KHR_parallel_shader_compile where available; capped so a slow GPU can't hold the veil forever. */
async function precompile() {
  const { gl, scene, camera } = gfx;
  if (!gl || !scene || !camera) return;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // let React mount the scene
  try {
    await Promise.race([gl.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 2500))]);
  } catch {
    /* older drivers: fall back to compile-on-first-draw */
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
  rigTo(POSES.street.rest, 7.5, 'power2.inOut').then(() => store.set({ introDone: true }));
}

export function skipIntro() {
  rigTo(POSES.street.rest, 0.6, 'power2.out');
  store.set({ introDone: true });
}
