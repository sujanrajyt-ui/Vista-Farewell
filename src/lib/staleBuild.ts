// A guest who opened the site before a new version was published still runs the old code, which
// asks for the old version's files (each room is its own file, loaded when you first walk in).
// If one of those is gone, the room could never load: a black screen behind the travel veil, or a
// loader that never lifts. Reloading picks up the current version. At most once every 30 s, so a
// real network outage can't trap anyone in a reload loop.
const KEY = 'lw:stale-reload-at';

export function isStaleChunkError(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Failed to fetch dynamically|ChunkLoadError/i.test(msg);
}

export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage blocked: still reload, the browser itself stops a tight loop */
  }
  window.location.reload();
  return true;
}

export function watchForStaleBuild() {
  // Vite reports any failed lazy file (and its styles) here before the import rejects
  window.addEventListener('vite:preloadError', () => {
    reloadForNewVersion();
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (isStaleChunkError(e.reason)) reloadForNewVersion();
  });
}
