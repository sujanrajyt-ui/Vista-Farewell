// Shared state for the Parisian Jukebox: the song queue, used by the 2D panel
// and (via spinTick) by the 3D gramophone, which spins up whenever it changes.
import { useSyncExternalStore } from 'react';
import { api, guestToken, live, type Song } from './api';

interface S {
  songs: Song[];
  loading: boolean;
  error: string | null;
  /** ids of songs this guest has voted for */
  voted: string[];
  /** bumped on every vote or request */
  spinTick: number;
}
let s: S = { songs: [], loading: false, error: null, voted: [], spinTick: 0 };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export const jukebox = {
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
    jukebox.set({ loading: true, error: null });
    try {
      const songs = await api.songs();
      jukebox.set({ songs, loading: false });
    } catch (e: any) {
      jukebox.set({ loading: false, error: e?.message ?? 'error' });
    }
  },
  async loadVoted() {
    if (!guestToken.get()) return;
    try {
      const pass = await api.myPass();
      jukebox.set({ voted: pass.voted_song_ids ?? [] });
    } catch {
      /* non-fatal: the server still rejects duplicate votes */
    }
  },
  /** Optimistic vote; rolls back on failure, marks voted on ALREADY_VOTED. Rethrows so the UI can show a message. */
  async vote(id: string) {
    const before = s;
    jukebox.set({
      voted: s.voted.includes(id) ? s.voted : [...s.voted, id],
      songs: s.songs.map((x) => (x.id === id ? { ...x, votes: x.votes + 1 } : x)),
      spinTick: s.spinTick + 1,
    });
    try {
      await api.voteSong(id);
    } catch (e: any) {
      const dup = String(e?.message ?? '').includes('ALREADY_VOTED');
      jukebox.set({ songs: before.songs, voted: dup && !before.voted.includes(id) ? [...before.voted, id] : before.voted });
      jukebox.load();
      throw e;
    }
    jukebox.load();
  },
  async request(title: string, artist: string, url: string, dedication: string) {
    await api.requestSong(title, artist, url, dedication);
    jukebox.set({ spinTick: s.spinTick + 1 });
    jukebox.load();
  },
  /** Live queue: any change refetches (debounced). */
  watch() {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = live('songs', () => {
      clearTimeout(t);
      t = setTimeout(() => jukebox.load(), 400);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  },
};

export function useJukebox<T>(sel: (s: S) => T): T {
  return useSyncExternalStore(jukebox.subscribe, () => sel(s));
}
