import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// A relative base lets the same build work at a site root (Cloudflare Pages)
// or under a sub-path (GitHub Pages).
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    target: 'safari16',
    sourcemap: true,
    // three.js alone is about 600 kB, the models and sounds the rest; it is cached once for offline play.
    chunkSizeWarningLimit: 1200,
  },
  worker: {
    format: 'es',
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in src/ui/offline.ts
      includeAssets: ['icons/*.png', 'icons/icon.svg'],
      manifest: {
        name: "Engineer's Conquest",
        short_name: 'Conquest',
        description: 'An original offline real-time strategy game for iPad.',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#1c1f1a',
        theme_color: '#1c1f1a',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache every built file so the whole game works in Airplane Mode.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,json,webmanifest,glb,ktx2,ogg,mp3,m4a,woff2}'],
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    // GitHub's computers can be several times slower than usual. Speed is checked in tests/speed, by its own numbers.
    testTimeout: 60_000,
    environment: 'node',
    // Whole matches are played in some tests; a slow build computer needs more than the usual 5 seconds.
    testTimeout: 30_000,
  },
});
