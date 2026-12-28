import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';

// The recognition engine is served from the app itself, straight from its package.
const { resolve } = createRequire(import.meta.url);
mkdirSync('public/vision', { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(resolve(`@mediapipe/tasks-vision/${f}`), join('public/vision', f));

const base = pwaOptions();
export default defineConfig({
  worker: { format: 'es' },
  build: { target: 'es2022' },
  plugins: [react(), tailwindcss(), VitePWA(pwaOptions({
    workbox: {
      // The body and the recognition models are big: they are kept when first used, not on the first visit.
      // Change the cache name when any of these files change.
      globIgnores: ['vision/**', 'data/**', 'samples/**'],
      runtimeCaching: [
        ...(base.workbox?.runtimeCaching ?? []),
        { urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(vision|data|samples)\//.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'fitting-room-models-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 40 } } },
      ],
    },
  }))],
});
