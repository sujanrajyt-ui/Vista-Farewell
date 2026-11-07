import { useSyncExternalStore } from 'react';

export type Location = 'street' | 'entrance' | 'guestlist' | 'whispers' | 'ballroom' | 'atelier' | 'jukebox';

export const LOCATION_PATHS: Record<Location, string> = {
  street: '/',
  entrance: '/entrance',
  guestlist: '/guest-list',
  whispers: '/whispering-walls',
  ballroom: '/grand-ballroom',
  atelier: '/atelier',
  jukebox: '/jukebox',
};

export const LOCATION_NAMES: Record<Location, { fr: string; en: string }> = {
  street: { fr: 'Rue de Minuit', en: 'The Street at Midnight' },
  entrance: { fr: 'Le Grand Vestibule', en: 'The Grand Entrance' },
  guestlist: { fr: 'La Liste des Invités', en: 'The Guest List' },
  whispers: { fr: 'Les Murs qui Murmurent', en: 'The Whispering Walls' },
  ballroom: { fr: 'La Grande Salle de Bal', en: 'The Grand Ballroom' },
  atelier: { fr: "L'Atelier des Souvenirs", en: 'The Memory Atelier' },
  jukebox: { fr: 'Le Salon de Musique', en: 'The Parisian Jukebox' },
};

export function locationFromPath(path: string): Location {
  const hit = (Object.keys(LOCATION_PATHS) as Location[]).find((k) => LOCATION_PATHS[k] === path);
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
}

const prefersReduced =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isSmall = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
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
  travelling: false,
  veil: 0,
  invitationOpen: false,
  introDone: false,
  sound: savedPrefs.sound ?? false,
  reducedMotion: savedPrefs.reducedMotion ?? !!prefersReduced,
  quality: savedPrefs.quality ?? (isSmall ? 'low' : 'high'),
  lite: savedPrefs.lite ?? (typeof window !== 'undefined' ? !webglAvailable() : false),
  hoverLabel: null,
  focus: null,
  panelOpen: false,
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
export const navRef: { go: (l: Location) => void } = { go: () => {} };
