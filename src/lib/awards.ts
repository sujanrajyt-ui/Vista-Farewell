// Shared awards state used by the 3D ballroom (portraits on stage, gold token)
// and the 2D voting panel.
import { useSyncExternalStore } from 'react';
import { api, live, type Nominee, type Poll } from './api';

interface S {
  polls: Poll[];
  nominees: Nominee[];
  tallies: Record<string, number>;
  /** poll whose nominees are shown on the stage */
  active: string | null;
  /** nominee currently highlighted (hover/selection in the panel) */
  highlight: string | null;
  voted: string[];
  loading: boolean;
  error: string | null;
  /** increments each time a ballot is cast; the scene animates a gold token */
  tokenTick: number;
  tokenTarget: string | null;
}
let s: S = { polls: [], nominees: [], tallies: {}, active: null, highlight: null, voted: [], loading: false, error: null, tokenTick: 0, tokenTarget: null };
const ls = new Set<() => void>();

export const awards = {
  get: () => s,
  set(p: Partial<S>) {
    s = { ...s, ...p };
    ls.forEach((l) => l());
  },
  subscribe(l: () => void) {
    ls.add(l);
    return () => {
      ls.delete(l);
    };
  },
  async load() {
    awards.set({ loading: true, error: null });
    try {
      const { polls, nominees } = await api.polls();
      const visible = polls.filter((p) => p.status !== 'draft');
      let tallies: Record<string, number> = {};
      try {
        (await api.tallies()).forEach((t) => (tallies[t.nominee_id] = t.votes));
      } catch {
        tallies = {};
      }
      const active = s.active && visible.some((p) => p.id === s.active) ? s.active : (visible.find((p) => p.status === 'open') ?? visible[0])?.id ?? null;
      awards.set({ polls: visible, nominees, tallies, active, loading: false });
    } catch (e: any) {
      awards.set({ loading: false, error: e?.message ?? 'error' });
    }
  },
  async loadVoted() {
    try {
      const p = await api.myPass();
      awards.set({ voted: p.voted_poll_ids ?? [] });
    } catch {
      /* not registered */
    }
  },
  watch() {
    let t: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      clearTimeout(t);
      t = setTimeout(() => awards.load(), 300);
    };
    const offs = [live('polls', reload), live('nominees', reload), live('tallies', reload)];
    return () => {
      clearTimeout(t);
      offs.forEach((o) => o());
    };
  },
};

export function useAwards<T>(sel: (s: S) => T): T {
  return useSyncExternalStore(awards.subscribe, () => sel(s));
}
