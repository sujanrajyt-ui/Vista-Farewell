// Serves the built site (dist/) the fast way. Embarko runs this with `npm start` after the build.
//  - compressed copies made at build time (scripts/precompress.mjs): brotli, else gzip
//  - files with a content hash in their name (/assets/*) are cached by the browser for a year,
//    so a repeat visit downloads nothing but the page itself
//  - 3D models and other public files: served from cache at once and refreshed in the background
//  - the page itself is always checked, so a new deploy reaches everyone on their next visit
//  - any path without a file extension is the app (/entrance, /grand-ballroom, /pass ...)
// No dependencies: Node's own http and fs.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const ROOT = resolve('dist');
const PORT = Number(process.env.PORT) || 3000;
// The app is built for /farewell/ now and lives behind vistanmamit.in; this server (the embarko
// link) only forwards. Deploy it to Embarko only once vistanmamit.in/farewell/ is live.
const HANDOFF = true;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';
const SOFT = 'public, max-age=3600, stale-while-revalidate=604800';

async function fileAt(path) {
  try {
    const s = await stat(path);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

/** The best stored encoding this browser accepts. */
async function encoded(path, accept) {
  if (/\bbr\b/.test(accept)) {
    const s = await fileAt(`${path}.br`);
    if (s) return { path: `${path}.br`, size: s.size, encoding: 'br' };
  }
  if (/\bgzip\b/.test(accept)) {
    const s = await fileAt(`${path}.gz`);
    if (s) return { path: `${path}.gz`, size: s.size, encoding: 'gzip' };
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    let pathname;
    let probe = false;
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      pathname = decodeURIComponent(url.pathname);
      // test switch: ?lw-enc asks for the compressed copy whatever the request says
      probe = url.searchParams.has('lw-enc');
    } catch {
      res.writeHead(400).end();
      return;
    }
    // The site moved to vistanmamit.in/farewell/. This old address only serves the hand-off page,
    // which forwards every path there and carries the guest's pass along (public/moved.html).
    if (HANDOFF) {
      const page = join(ROOT, 'moved.html');
      const s = await fileAt(page);
      if (s) {
        res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Length': String(s.size), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
        if (req.method === 'HEAD') res.end();
        else createReadStream(page).pipe(res);
        return;
      }
    }
    // never outside dist/
    let file = normalize(join(ROOT, pathname));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(400).end();
      return;
    }
    let info = await fileAt(file);
    let cache = pathname.startsWith('/assets/') ? IMMUTABLE : SOFT;
    if (!info) {
      // a path with an extension that isn't there is a real 404; anything else is a page of the app
      if (extname(pathname)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('Not found');
        return;
      }
      file = join(ROOT, 'index.html');
      info = await fileAt(file);
      if (!info) {
        res.writeHead(503).end('The site is still building.');
        return;
      }
    }
    if (extname(file) === '.html') cache = REVALIDATE;

    const etag = `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const headers = {
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': cache,
      ETag: etag,
      Vary: 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return;
    }
    // Embarko's proxy removes the browser's Accept-Encoding before it reaches us, but passes a
    // compressed reply through untouched (checked: 143 KB on the wire for 684 KB, decoding to the
    // same bytes). Every browser in use reads brotli over https, so when the header is missing we
    // send it anyway. A header that does arrive is still respected.
    // The page itself is never sent compressed: the proxy rewrites HTML (it adds Embarko's badge),
    // and rewriting compressed bytes scrambles the page. It is small anyway.
    const accept = String(req.headers['accept-encoding'] ?? '').trim();
    const isPage = extname(file) === '.html';
    const pick = isPage ? null : await encoded(file, probe || !accept ? 'br, gzip' : accept);
    const body = pick?.path ?? file;
    if (pick) headers['Content-Encoding'] = pick.encoding;
    headers['Content-Length'] = String(pick?.size ?? info.size);
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(body);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500).end();
    else res.destroy();
  }
});

server.keepAliveTimeout = 65000;
server.listen(PORT, '0.0.0.0', () => console.log(`The Last Waltz on port ${PORT}`));
