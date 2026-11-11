// After `vite build`: write a .br and a .gz copy next to every compressible file in dist/, so the
// server can hand phones the small version without compressing on every request.
// JavaScript and 3D geometry shrink to a quarter or less; images (webp) are already compressed.
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const ROOT = 'dist';
const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.gltf', '.bin', '.txt', '.xml', '.webmanifest', '.wasm']);

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

let before = 0;
let after = 0;
let files = 0;
for await (const path of walk(ROOT)) {
  if (!COMPRESSIBLE.has(extname(path))) continue;
  const { size } = await stat(path);
  if (size < 1024) continue;
  const raw = await readFile(path);
  const br = brotliCompressSync(raw, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: size > 4 * 1024 * 1024 ? 9 : 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: size,
    },
  });
  const gz = gzipSync(raw, { level: 9 });
  // only worth keeping when it saves something real
  if (br.length < size * 0.92) await writeFile(`${path}.br`, br);
  if (gz.length < size * 0.92) await writeFile(`${path}.gz`, gz);
  before += size;
  after += Math.min(size, br.length);
  files++;
}
console.log(`precompress: ${files} files, ${(before / 1048576).toFixed(2)} MB -> ${(after / 1048576).toFixed(2)} MB with brotli`);
