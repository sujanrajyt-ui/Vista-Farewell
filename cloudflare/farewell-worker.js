// Cloudflare Worker for vistanmamit.in: serves /farewell/ from the farewell server and leaves
// every other path to the main vistanmamit.in site, untouched.
//
// Setup (Cloudflare dashboard → Workers & Pages → Create → Worker "farewell"):
//   1. paste this file, Deploy
//   2. Settings → Domains & Routes → Add → Route:  vistanmamit.in/farewell*   (zone vistanmamit.in)
//
// The route already limits it to /farewell…; the check below makes sure a mistyped route can
// never catch a main-site page (anything else goes straight on to the main site).

const ORIGIN = 'https://vistafarwell.in'; // the VPS; the app lives in its /farewell/ folder

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p !== '/farewell' && !p.startsWith('/farewell/')) return fetch(request); // main site, untouched
    if (p === '/farewell') return Response.redirect(`${url.origin}/farewell/${url.search}`, 301);

    const upstream = new Request(ORIGIN + p + url.search, request);
    upstream.headers.set('X-Forwarded-Host', url.host);
    const res = await fetch(upstream, { redirect: 'manual' });

    // keep any redirect on the public address, never the server's own
    const loc = res.headers.get('Location');
    if (loc && loc.startsWith(ORIGIN)) {
      const out = new Response(res.body, res);
      out.headers.set('Location', url.origin + loc.slice(ORIGIN.length));
      return out;
    }
    return res;
  },
};
