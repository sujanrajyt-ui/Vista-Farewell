// After the night: the site becomes a keepsake of 28 November 2026. The words turn to the past
// tense, the world is seen through warm, faded film, the awards show their winners and the pass
// becomes a souvenir. It switches on by itself once the evening is over.
// Dev only: ?afterglow forces it on, ?beforeglow shows the site as it was before the night.
const ENDED = Date.parse('2026-11-28T18:30:00+05:30');

const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const forced = import.meta.env.DEV && params ? (params.has('afterglow') ? true : params.has('beforeglow') ? false : null) : null;

export const AFTERGLOW: boolean = forced ?? Date.now() >= ENDED;

/** "9:42 AM" in Indian time, for the keepsake stamps. */
export const atTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase();
