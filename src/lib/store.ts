import { useSyncExternalStore } from 'react';

export type Location = 'street' | 'entrance' | 'guestlist' | 'whispers' | 'ballroom' | 'atelier' | 'jukebox';

export const LOCATION_PATHS: Record<Location, string> = {
  street: '/',
  entrance: '/entrance',
  guestlist: '/guest-list',
  whispers: '/whisper-wall',
  ballroom: '/grand-ballroom',
  atelier: '/atelier',
  jukebox: '/jukebox',
};

export const LOCATION_NAMES: Record<Location, { fr: string; en: string }> = {
  street: { fr: 'Farewell Street', en: 'Farewell Street' },
  entrance: { fr: 'The Grand Vestibule', en: 'The Grand Entrance' },
  guestlist: { fr: 'Register', en: 'Register' },
  whispers: { fr: 'The Whisper Wall', en: 'The Whisper Wall' },
  ballroom: { fr: 'The Grand Ballroom', en: 'The Grand Ballroom' },
  atelier: { fr: "The Memory Atelier", en: 'The Memory Atelier' },
  jukebox: { fr: 'The Music Salon', en: 'The Parisian Jukebox' },
};

export function locationFromPath(path: string): Location {
  const clean = path.replace(/\/+$/, '') || '/';
  const hit = (Object.keys(LOCATION_PATHS) as Location[]).find((k) => LOCATION_PATHS[k] === clean);
  // older links to the wall keep working
  if (!hit && ['/whispering-walls', '/whispers'].includes(clean)) return 'whispers';
  return hit ?? 'street';
}

export type Quality = 'high' | 'low';

interface State {
  /** Scene currently rendered in WebGL */
  scene: Location;
  /** True while the veil covers the screen during travel */
  travelling: boolean;
  veil: number;
  invitationOpen: boolean;
  introDone: boolean;
  sound: boolean;
  reducedMotion: boolean;
  quality: Quality;
  lite: boolean;
  hoverLabel: string | null;
  /** Free-form focus key used by scenes (e.g. selected letter id) */
  focus: string | null;
  /** a 2D task panel is open (forms etc.) — 3D can throttle on phones */
  panelOpen: boolean;
  /** The full-screen Whisper Wall covers the world: stop rendering 3D behind it */
  wallOpen: boolean;
  /** the ballroom doors swing open as a guest goes through */
  doorsOpen: boolean;
  /** the street has drawn its first frame (the tower loader can fade away) */
  streetReady: boolean;
  /** Register is shown over the street (a guest who hasn't registered never waits for the hall to load) */
  overStreet: boolean;
  /** Hidden in Paris: the keys this guest has found (null until loaded) */
  hiddenFound: string[] | null;
}

const prefersReduced =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isSmall = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
/** Phones, low-memory or low-core devices start on the light preset (users can still switch). */
const isWeak =
  typeof navigator !== 'undefined' &&
  (((navigator as any).deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4);
const savedPrefs = (() => {
  try {
    return JSON.parse(localStorage.getItem('lw:prefs') || '{}');
  } catch {
    return {};
  }
})();

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

let state: State = {
  scene: 'street',
  overStreet: false,
  hiddenFound: null,
  travelling: false,
  veil: 0,
  invitationOpen: false,
  introDone: false,
  // music on by default; a guest who turns it off stays off (saved in lw:prefs)
  sound: savedPrefs.sound ?? true,
  reducedMotion: savedPrefs.reducedMotion ?? !!prefersReduced,
  quality: savedPrefs.quality ?? (isSmall || isWeak ? 'low' : 'high'),
  lite: savedPrefs.lite ?? (typeof window !== 'undefined' ? !webglAvailable() : false),
  hoverLabel: null,
  focus: null,
  panelOpen: false,
  wallOpen: false,
  doorsOpen: false,
  streetReady: false,
};

const listeners = new Set<() => void>();

export const store = {
  get: () => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch };
    if ('sound' in patch || 'reducedMotion' in patch || 'quality' in patch || 'lite' in patch) {
      try {
        localStorage.setItem(
          'lw:prefs',
          JSON.stringify({ sound: state.sound, reducedMotion: state.reducedMotion, quality: state.quality, lite: state.lite }),
        );
      } catch {
        /* storage unavailable */
      }
    }
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(state));
}

/** Navigation handle registered by the Experience shell (usable from inside the Canvas). */
/** Set by the Experience: move between rooms, show a notice, or open a page such as /wordle (no reload). */
export const navRef: { go: (l: Location) => void; notify: (message: string) => void; open: (path: string) => void } = { go: () => {}, notify: () => {}, open: () => {} };
