// Builds the same app as a page for Claude: files by relative path, no service worker, no store shell.
import { copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, '../dist-claude');
export default defineConfig({
  root: here, base: './', publicDir: join(here, '../public'),
  resolve: { alias: [
    { find: '@freeappstore/sdk/ui', replacement: join(here, 'ui.ts') },
    { find: /^.*\/fas-capabilities\/pwa$/, replacement: join(here, 'pwa.ts') },
  ] },
  worker: { format: 'es' },
  build: { target: 'es2022', outDir: out, emptyOutDir: true },
  plugins: [react(), tailwindcss(), {
    // The model that tells clothes from skin is not in the repository: it is Google's selfie_multiclass_256x256 (Apache 2.0).
    name: 'parts', writeBundle() { const from = process.env.PARTS_MODEL; if (from) copyFileSync(from, join(out, 'vision/parts.bin')); else console.warn('PARTS_MODEL is not set: clothes can’t be taken off a person.'); },
  }],
});
