// Shared state for the Whispering Walls: the approved letters currently on the
// wall, used by both the 3D room (pinned envelopes) and the 2D panel (feed/reader).
import { useSyncExternalStore } from 'react';
import { api, live, type Whisper, type WhisperCategory } from './api';

interface S {
  list: Whisper[];
  loading: boolean;
  error: string | null;
  filter: WhisperCategory | null;
  /** name search on the board */
  search: string;
  /** id of the letter open in the reader */
  open: string | null;
}
let s: S = { list: [], loading: false, error: null, filter: null, search: '', open: null };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export const whispers = {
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
    whispers.set({ loading: true, error: null });
    try {
      const list = await api.whispers(s.filter, 400, 0, s.search);
      whispers.set({ list, loading: false });
    } catch (e: any) {
      whispers.set({ loading: false, error: e?.message ?? 'error' });
    }
  },
  /** Live feed: any moderation change refetches (RLS guarantees only approved rows arrive). */
  watch() {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = live('whispers', () => {
      clearTimeout(t);
      t = setTimeout(() => whispers.load(), 400);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  },
};

export function useWhispers<T>(sel: (s: S) => T): T {
  return useSyncExternalStore(whispers.subscribe, () => sel(s));
}
