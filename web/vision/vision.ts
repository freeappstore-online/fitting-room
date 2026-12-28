// Picture recognition that runs on the phone itself: cutting clothes out of a photo, finding the points of a
// face, and finding a person's outline. The models are served with the app; no photo is ever sent anywhere.
import { FaceLandmarker, InteractiveSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';

const at = (p: string) => new URL(`${import.meta.env.BASE_URL}vision/${p}`, window.location.href).href;
const files = () => ({ wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') });

let cutter: Promise<InteractiveSegmenter> | undefined, faces: Promise<FaceLandmarker> | undefined, poses: Promise<PoseLandmarker> | undefined;
/** The library's own words mean nothing to a person, so they go to the console. */
const plain = (e: unknown) => { console.warn(e); return new Error('This browser could not start the photo tool. Check your connection, close other apps and try again.'); };
/** Runs a loader once, and lets it be tried again if it fails (for example with no connection). */
const once = <T>(get: () => Promise<T> | undefined, set: (p: Promise<T> | undefined) => void, make: () => Promise<T>): Promise<T> => {
  const old = get();
  if (old) return old;
  const p = make().catch((e: unknown) => { set(undefined); throw plain(e); });
  set(p);
  return p;
};
const getCutter = () => once(() => cutter, (p) => { cutter = p; }, () => InteractiveSegmenter.createFromOptions(files(), { baseOptions: { modelAssetPath: at('cut.tflite'), delegate: 'CPU' }, outputCategoryMask: false, outputConfidenceMasks: true }));
const getFaces = () => once(() => faces, (p) => { faces = p; }, () => FaceLandmarker.createFromOptions(files(), { baseOptions: { modelAssetPath: at('face.bin'), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 }));
const makePoses = (outline: boolean) => PoseLandmarker.createFromOptions(files(), { baseOptions: { modelAssetPath: at('pose.bin'), delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: outline });
// Drawing the outline needs 3D graphics; without them the points alone still work.
let outlines = true;
const getPoses = () => once(() => poses, (p) => { poses = p; }, async () => { if (outlines) try { return await makePoses(true); } catch (e) { console.warn(e); outlines = false; } return makePoses(false); });

export const warmCutter = () => getCutter().then(() => undefined);
export interface Mask { data: Float32Array; w: number; h: number }
/** The thing under a point of the picture (0..1 across and down). */
export async function cutAt(img: HTMLCanvasElement, x: number, y: number): Promise<Mask> {
  const c = await getCutter();
  let out: Mask | undefined;
  c.segment(img, { keypoint: { x, y } }, (r) => { const m = r.confidenceMasks?.[0]; if (m) out = { data: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height }; });
  if (!out) throw new Error('Nothing was found there.');
  return out;
}
export type Point = { x: number; y: number; z: number };
export async function findFaces(img: HTMLCanvasElement): Promise<Point[][]> {
  const f = await getFaces();
  try { return f.detect(img).faceLandmarks.map((l) => l.map(({ x, y, z }) => ({ x, y, z }))); } catch (e) { throw plain(e); }
}
export async function findPerson(img: HTMLCanvasElement): Promise<{ points: Point[]; mask?: Mask } | null> {
  const run = async () => {
    const p = await getPoses();
    let out: { points: Point[]; mask?: Mask } | null = null;
    p.detect(img, (r) => {
      const l = r.landmarks[0], m = r.segmentationMasks?.[0];
      if (l) out = { points: l.map(({ x, y, z }) => ({ x, y, z })), ...(m ? { mask: { data: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height } } : {}) };
    });
    return out;
  };
  try { return await run(); } catch (e) { if (!outlines) throw plain(e); console.warn(e); outlines = false; poses = undefined; return run().catch((x: unknown) => { throw plain(x); }); }
}
