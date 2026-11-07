// Shared state for Fragments of Forever: approved photographs, used by both the
// 3D gallery (frames) and the 2D panel (grid + lightbox). The 3D scene reads
// `photos` and sets `open` (a photo id) when a frame is clicked.
import { useSyncExternalStore } from 'react';
import { api, live, type MemoryCategory, type Photo } from './api';

interface S {
  photos: Photo[];
  loading: boolean;
  error: string | null;
  filter: MemoryCategory | null;
  /** id of the photo open in the lightbox */
  open: string | null;
  view: 'gallery' | 'yearbook';
}
let s: S = { photos: [], loading: false, error: null, filter: null, open: null, view: 'gallery' };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export const atelier = {
  get: () => s,
  set(p: Partial<S>) {
    s = { ...s, ...p };
    emit();
  },
  subscribe(l: () => void) {
    ls.add(l);
    return () => {
      ls.delete(l);
    };
  },
  async load() {
    atelier.set({ loading: true, error: null });
    try {
      const photos = await api.photos();
      atelier.set({ photos, loading: false });
    } catch (e: any) {
      atelier.set({ loading: false, error: e?.message ?? 'error' });
    }
  },
  /** Live feed: any moderation change refetches (RLS guarantees only approved rows arrive). */
  watch() {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = live('photos', () => {
      clearTimeout(t);
      t = setTimeout(() => atelier.load(), 600);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  },
};

export function useAtelier<T>(sel: (s: S) => T): T {
  return useSyncExternalStore(atelier.subscribe, () => sel(s));
}
