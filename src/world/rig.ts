// The camera is a "cinematic observer". Scenes and the travel director move a
// shared goal (pos/target) with GSAP; CameraRig eases the real camera towards it
// and layers subtle pointer / device-tilt parallax on top.
import gsap from 'gsap';
import type { Location } from '../lib/store';
import { store } from '../lib/store';

type V = [number, number, number];
export interface Pose {
  pos: V;
  target: V;
  fov?: number;
  /** false: keep this exact lens on phones (no widening to fit the screen width) */
  fit?: boolean;
}

// Plain {x,y,z} objects (not THREE.Vector3) so the 2D shell never pulls in three.js.
type Vec3 = { x: number; y: number; z: number };
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const rig = {
  pos: v3(0, 1.7, 8),
  target: v3(0, 1.6, -20),
  fov: 42,
  /** 0..1 — how much pointer parallax is applied */
  parallax: 1,
  /** widen the lens on tall phones so rooms fit the width (per pose) */
  fit: true,
  /** pointer in -1..1 */
  pointer: { x: 0, y: 0 },
};

export const POSES: Record<Location, { rest: Pose; arrival: Pose; intro?: Pose }> = {
  street: {
    get intro(): Pose {
      // phones: start inside the street, so the wider portrait view never sees past the buildings
      return typeof window !== 'undefined' && window.innerWidth < window.innerHeight
        ? { pos: [0.4, 5.2, 18], target: [-1, 4.5, -60], fov: 40 }
        : { pos: [1.4, 6.8, 36], target: [-2, 5.5, -60], fov: 38 };
    },
    // A low, seated eye-line: the street feels grand, the wet stones catch every lamp,
    // and the envelope sits in the lower-right third, opposite the title.
    get rest(): Pose {
      return typeof window !== 'undefined' && window.innerWidth < window.innerHeight
        ? { pos: [0.5, 1.5, 8.75], target: [0.15, 2.1, -30], fov: 44 }
        : { pos: [-0.1, 1.4, 8.35], target: [-0.7, 2.55, -30], fov: 42 };
    },
    arrival: { pos: [0, 2.4, 12], target: [0, 2, -30], fov: 42 },
  },
  entrance: {
    // phones: closer and higher, so the gold FAREWELL lettering reads, the landing gallery
    // walls show on both sides and the notice board sits at the right edge.
    get rest(): Pose {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < h) return { pos: [0, 3.0, 8], target: [0, 7.6, -20], fov: 76, fit: false };
      return { pos: [0, 2.7, 13.5], target: [0, 7.2, -8], fov: 50 };
    },
    arrival: { pos: [0, 2.2, 16], target: [0, 4.4, -8], fov: 54 },
  },
  guestlist: {
    rest: { pos: [-3.2, 2.1, 5.2], target: [-4.6, 1.15, 1.6], fov: 40 },
    arrival: { pos: [-1.5, 2.6, 9], target: [-4.6, 1.2, 1.6], fov: 44 },
  },
  whispers: {
    // the Whisper Wall opens from the notice board by the stairs, in the same hall
    rest: { pos: [4.3, 2.0, -9.0], target: [4.95, 1.85, -13], fov: 52, fit: false },
    arrival: { pos: [3.6, 2.4, -6.0], target: [4.95, 1.85, -13], fov: 54, fit: false },
  },
  ballroom: {
    get rest(): Pose {
      const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const h = typeof window !== 'undefined' ? window.innerHeight : 900;
      // phone upright: the whole stage, the great chandelier and the dance floor; voting folds away below
      if (w < h) return { pos: [0, 3.2, 12.5], target: [0, 5.4, -16], fov: 66, fit: false };
      // desktop: the stage sits left of the voting panel
      return { pos: [1.4, 4.2, 14], target: [2.4, 5.0, -14], fov: 52 };
    },
    arrival: { pos: [0, 3.0, 22], target: [0, 3.0, -14], fov: 52 },
  },
  atelier: {
    rest: { pos: [0, 1.75, 6.2], target: [0, 1.8, -4], fov: 46 },
    arrival: { pos: [0, 1.9, 9.5], target: [0, 1.8, -4], fov: 52 },
  },
  jukebox: {
    rest: { pos: [0.4, 1.55, 3.4], target: [0, 1.05, 0], fov: 40 },
    arrival: { pos: [0.8, 2.1, 6.5], target: [0, 1.05, 0], fov: 46 },
  },
};

/** Where the camera pushes toward when leaving the entrance for a destination. */
export const ENTRANCE_PORTALS: Partial<Record<Location, Pose>> = {
  ballroom: { pos: [0, 6.1, -17.8], target: [0, 6.0, -27], fov: 50 },
  whispers: { pos: [4.3, 2.0, -9.0], target: [4.95, 1.85, -13], fov: 52 },
  atelier: { pos: [9.2, 2.2, -4], target: [13, 2.2, -4], fov: 46 },
  guestlist: { pos: [-3.2, 2.1, 5.2], target: [-4.6, 1.15, 1.6], fov: 40 },
  jukebox: { pos: [3.9, 1.7, 4.4], target: [4.8, 1.1, 1.8], fov: 40 },
};

export function rigSet(p: Pose) {
  gsap.killTweensOf(rig.pos);
  gsap.killTweensOf(rig.target);
  Object.assign(rig.pos, v3(...p.pos));
  Object.assign(rig.target, v3(...p.target));
  if (p.fov) rig.fov = p.fov;
  rig.fit = p.fit ?? true;
}

export function rigTo(p: Pose, duration = 2, ease = 'power2.inOut'): Promise<void> {
  const d = store.get().reducedMotion ? Math.min(duration, 0.35) : duration;
  rig.fit = p.fit ?? true;
  return new Promise((resolve) => {
    // A newer move (or rigSet) overwrites this one. It must still resolve, or whoever awaits it
    // (the travel director) waits forever and every navigation button stops working.
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    window.setTimeout(finish, d * 1000 + 400); // belt and braces
    gsap.to(rig.pos, { x: p.pos[0], y: p.pos[1], z: p.pos[2], duration: d, ease, overwrite: true });
    gsap.to(rig.target, {
      x: p.target[0],
      y: p.target[1],
      z: p.target[2],
      duration: d,
      ease,
      overwrite: true,
      onComplete: finish,
      onInterrupt: finish,
    });
    if (p.fov) gsap.to(rig, { fov: p.fov, duration: d, ease, overwrite: 'auto' });
  });
}
