import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

// The model that tells clothes from skin (Google's selfie_multiclass_256x256, Apache 2.0) is too big for the repository.
// It is fetched once while building and served from the app itself, so that nobody's phone has to reach Google for it.
const PARTS = 'public/vision/parts.bin', SUM = 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0', right = (b: Uint8Array) => createHash('sha256').update(b).digest('hex') === SUM;
if (!existsSync(PARTS) || !right(readFileSync(PARTS))) {
  const r = await fetch('https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite'), b = new Uint8Array(await r.arrayBuffer());
  if (!r.ok || !right(b)) throw new Error('The model that tells clothes from skin could not be fetched, or is not the one this app was tested with.');
  writeFileSync(PARTS, b);
}

const base = pwaOptions();
export default defineConfig({
  worker: { format: 'es' },
  build: { target: 'es2022' },
  plugins: [react(), tailwindcss(), VitePWA(pwaOptions({
    workbox: {
      // Takes in pictures and links shared to the app from another one.
      importScripts: ['/share.js'],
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
