// The site lives under a sub-path (vite.config.ts `base`, '/farewell/'), behind the main
// vistanmamit.in site. Everything that builds a URL by hand goes through these helpers so the
// farewell site never reaches outside its own folder.

/** '/farewell/' — always with a trailing slash. */
export const BASE = import.meta.env.BASE_URL;

/** URL of a file in public/ ('brand/vista.png' or '/brand/vista.png' → '/farewell/brand/vista.png'). */
export const asset = (path: string) => BASE + path.replace(/^\/+/, '');

/** An app path ('/entrance') as a real address ('/farewell/entrance'). */
export const withBase = (path: string) => BASE.replace(/\/$/, '') + (path.startsWith('/') ? path : `/${path}`);

/** A real address ('/farewell/entrance') as an app path ('/entrance'). */
export function stripBase(pathname: string): string {
  const root = BASE.replace(/\/$/, '');
  if (root && (pathname === root || pathname.startsWith(root + '/'))) return pathname.slice(root.length) || '/';
  return pathname;
}
