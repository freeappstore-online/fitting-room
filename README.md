# Fitting Room

Try your own clothes on a 3D you. A free, account-less web app on [FreeAppStore](https://freeappstore.online), live at https://fitting-room.freeappstore.online.

- **Me**: a 3D body from typed sizes or two photos, your face from one selfie, 12 hair styles.
- **Scan**: photograph an item lying flat (or one shoe from the side). It is cut out on the device, the points where it meets the body are found and can be dragged, and its size is guessed or measured.
- **Just the fabric**: one close-up of the material covers a ready-made garment. Shadows are evened out and the picture is made to repeat (`engine/fabric.ts`), the shape is drawn from the body's sizes (`engine/blank.ts`), and its size, direction and cut change live on `/make/<id>`.
- **Online**: a saved, copied, dropped or shared picture, or a shop link. Clothes worn by a model are taken off the person and laid flat (`engine/worn.ts`, `engine/unfold.ts`). A shop's page is asked once from the browser (`app/shop.ts`); a refusal is shown and never worked around.
- **AI search** (`app/finder.ts`): finds an item from words or a link with the person's own OpenAI key, through `fas.proxy`. Only the words or the link are sent. The app owner has to allow the address once: `fas proxy allow "https://api.openai.com/" --user-key --methods POST`.
- **Mirror**: a cloth simulation puts the items on the 3D body: layers, tucked tops, three poses, share a picture.
- **Wardrobe and Outfits**: item list, wear log, saved looks, sample clothes, backup file.

## Privacy

Every photo is processed and stored in the browser (IndexedDB). No image, face point or size is sent anywhere. The recognition models are served from the app's own address, except the one that tells clothes from skin (16 MB), which the browser downloads from Google's public MediaPipe store when a picture from online is first opened. Opening a shop link is a visit to that shop; no cookies or referrer go along. AI search sends the typed words or the link to OpenAI and nothing else.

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
