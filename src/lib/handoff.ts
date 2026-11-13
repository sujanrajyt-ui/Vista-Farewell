import { guestToken } from './api';

/**
 * Old addresses forward guests here as /farewell/<room>#lw-pass=<key> (see public/moved.html).
 * Store that pass key unless this browser already has one, then drop it from the address bar
 * so it is never bookmarked, shared or shown.
 */
export function adoptHandedPass() {
  try {
    const m = window.location.hash.match(/(?:^#|&)lw-pass=([0-9a-f]{64})(?:&|$)/);
    if (!m) return;
    if (!guestToken.get()) guestToken.set(m[1]);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    /* storage blocked: the guest can still use "Get my pass back" */
  }
}
