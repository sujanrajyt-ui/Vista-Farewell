// The evening's order: open the invitation -> reply (register) -> the hall -> the ballroom,
// which the organizers open when the evening begins. Every room inside the hall is behind
// registration. The gates only apply when a database is connected (otherwise nobody could
// register and everyone would be locked out). The server enforces the same rules (cast_vote
// refuses while the ballroom is sealed); these checks only keep the interface honest.
import { useSyncExternalStore } from 'react';
import { api, guestToken, live } from './api';
import { backendConfigured } from './supabase';
import type { Location } from './store';

const INSIDE: Location[] = ['entrance', 'whispers', 'ballroom', 'atelier', 'jukebox'];

export const needsRegistration = (l: Location) => backendConfigured && INSIDE.includes(l) && !guestToken.get();

let ballroomOpen = true;
const ls = new Set<() => void>();
async function refresh() {
  try {
    const s = await api.eventState();
    const next = s.ballroom_open !== false;
    if (next !== ballroomOpen) {
      ballroomOpen = next;
      ls.forEach((l) => l());
    }
  } catch {
    /* keep the last known state */
  }
}
let watching = false;
/** Load the organizers' switch once and keep it current (polled for guests, live for admins). */
export function watchGate() {
  if (watching || !backendConfigured) return;
  watching = true;
  void refresh();
  live('event_state', () => void refresh());
}
export const ballroomSealed = (l: Location) => l === 'ballroom' && backendConfigured && !ballroomOpen;
export function useBallroomOpen() {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => {
        ls.delete(l);
      };
    },
    () => ballroomOpen,
  );
}
