// Travel director: choreographs the camera push, the veil, the scene swap and
// the arrival dolly. One coherent beginning and end for every journey.
import gsap from 'gsap';
import * as THREE from 'three';
import { store, type Location } from '../lib/store';
import { ENTRANCE_PORTALS, POSES, rig, rigSet, rigTo } from '../world/rig';
import { sceneLoaders } from '../world/WorldCanvas';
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

const sameRoom = (a: Location, b: Location) => ['entrance', 'guestlist'].includes(a) && ['entrance', 'guestlist'].includes(b);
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
      const portal = from === 'entrance' || from === 'guestlist' ? ENTRANCE_PORTALS[to] : null;
      if (portal) rigTo(portal, 1.3, 'power2.in');
      else {
        const dir = new THREE.Vector3().subVectors(rig.target, rig.pos).normalize().multiplyScalar(3);
        const p = rig.pos.clone().add(dir);
        const t = rig.target.clone().add(dir);
        rigTo({ pos: [p.x, p.y, p.z], target: [t.x, t.y, t.z] }, 1.2, 'power2.in');
      }
      await veil(1, 1.0);
    } else await veil(1, 0.2);
    await loading;
    rigSet(reduced ? POSES[to].rest : POSES[to].arrival);
    store.set({ scene: to, focus: null });
    await new Promise((r) => setTimeout(r, reduced ? 50 : 180));
    veil(0, reduced ? 0.25 : 1.1);
    if (!reduced) await rigTo(POSES[to].rest, 2.0, 'power3.out');
  } finally {
    busy = false;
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
