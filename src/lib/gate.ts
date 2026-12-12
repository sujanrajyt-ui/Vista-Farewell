// The evening's order: open the invitation -> reply (register) -> the hall -> the ballroom,
// which the organizers open when the evening begins. Every room inside the hall is behind
// registration. The gates only apply when a database is connected (otherwise nobody could
// register and everyone would be locked out). The server enforces the same rules (cast_vote
// refuses while the ballroom is sealed); these checks only keep the interface honest.
import { useSyncExternalStore } from 'react';
import { api, guestToken, live } from './api';
import { backendConfigured } from './supabase';
import { navRef, type Location } from './store';
import { YEARBOOK_URL } from '../config';
import { AFTERGLOW } from './afterglow';

const INSIDE: Location[] = ['entrance', 'whispers', 'ballroom', 'atelier', 'jukebox'];

// dev only: the ?bake tool and ?preview must reach every room
const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const BAKING = import.meta.env.DEV && !!params && (params.has('bake') || params.has('preview'));

// after the night every room is open to anyone: no registering, no signing in
export const needsRegistration = (l: Location) => !AFTERGLOW && !BAKING && backendConfigured && INSIDE.includes(l) && !guestToken.get();

let ballroomOpen = true;
// the yearbook stays shut until the organizers open it, so it starts locked until we hear otherwise
let yearbookOpen = !backendConfigured;
const ls = new Set<() => void>();
async function refresh() {
  try {
    const s = await api.eventState();
    const next = s.ballroom_open !== false;
    const nextBook = s.yearbook_open === true;
    if (next !== ballroomOpen || nextBook !== yearbookOpen) {
      ballroomOpen = next;
      yearbookOpen = nextBook;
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

export const YEARBOOK_SEALED = 'The yearbook is still sealed. The organizers will open it soon.';
/** Every yearbook link goes through here: it opens The Last Rewind, or says it is still sealed.
 * The yearbook site checks the same switch itself, so a saved link doesn't get round this. */
export async function openYearbook() {
  if (backendConfigured && !yearbookOpen) {
    // ask once more: the organizers may have opened it since the last check
    await refresh();
    if (!yearbookOpen) {
      navRef.notify(YEARBOOK_SEALED);
      return;
    }
  }
  window.location.href = YEARBOOK_URL;
}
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
