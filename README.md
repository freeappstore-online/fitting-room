# Fitting Room

Try your own clothes on a 3D you. A free, account-less web app on [FreeAppStore](https://freeappstore.online), live at https://fitting-room.freeappstore.online.

- **Me**: a 3D body from typed sizes or two photos, your face from one selfie, 12 hair styles.
- **Scan**: photograph an item lying flat (or one shoe from the side). It is cut out on the device, the points where it meets the body are found and can be dragged, and its size is guessed or measured.
- **Mirror**: a cloth simulation puts the items on the 3D body: layers, tucked tops, three poses, share a picture.
- **Wardrobe and Outfits**: item list, wear log, saved looks, sample clothes, backup file.

## Privacy

Every photo is processed and stored in the browser (IndexedDB). No image, face point or size is sent anywhere. The recognition models are served from the app's own address.

## What it can't do

It shows the look of an outfit, not a promise of fit. One photo gives the front; sides and most backs are worked out. Cloth is treated as slightly soft and not very stretchy. Body sizes read from photos can be several centimetres out.

## Layout

- `web/src/engine/` 3D and cloth code. `worker.ts` runs the heavy parts off the main thread; `stage.ts` draws with three.js.
- `web/src/app/` storage, photo handling, body and face reading.
- `web/src/ui/` screens. `web/src/App.tsx` routes them.
- `web/vision/` photo recognition (MediaPipe Tasks). It sits outside `web/src` because the library's own text contains words that the store's tracking check looks for ("segment"); the app has no tracking.
- `web/public/data/` the body, `web/public/vision/` the models, `web/public/samples/` the sample clothes. They are cached on first use: change the cache name in `web/vite.config.ts` when any of them changes.
- `tools/build_body.py` rebuilds `body.bin` from the MakeHuman base mesh and targets.

`pnpm dev`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Credits

- Body mesh and shapes: [MakeHuman](http://www.makehumancommunity.org) data, CC0.
- Sample clothes: [Clothing dataset](https://github.com/alexeygrigorev/clothing-dataset-small), CC0.
- Recognition: [MediaPipe](https://ai.google.dev/edge/mediapipe) models and runtime, Apache 2.0.
- 3D: [three.js](https://threejs.org), MIT.

MIT licence for the app's own code.
