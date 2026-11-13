import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Dev only: lets the browser save a baked scene (see src/world/bake.ts). */
const bakeEndpoint = (): Plugin => ({
  name: 'lw-bake',
  configureServer(server) {
    server.middlewares.use('/__bake/', (req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const name = (req.url ?? '').replace(/[^a-z]/g, '');
        mkdirSync('node_modules/.bake', { recursive: true });
        writeFileSync(`node_modules/.bake/${name}.glb`, Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({
  // served at vistanmamit.in/farewell/ (a Cloudflare Worker passes that folder on to the VPS)
  base: '/farewell/',
  plugins: [react(), bakeEndpoint()],
  server: { port: 5173, host: true },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    // the gzip-size report is only a printout (scripts/precompress.mjs makes the real copies), and
    // on this laptop it ran out of memory and failed a build
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei'],
          motion: ['gsap', 'framer-motion'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
