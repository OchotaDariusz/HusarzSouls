import { Scene } from '../src/engine/index.js';
import { buildCitadelArena } from '../src/scene/CitadelArenaBuilder.js';

// Use real geometry, materials and GLB decoding, without rasterization.
export function createHeadlessArena(t) {
  const ctx = {
    fillRect() {}, strokeRect() {}, beginPath() {}, lineTo() {}, moveTo() {}, stroke() {},
    fill() {}, arc() {}, quadraticCurveTo() {}, bezierCurveTo() {}, putImageData() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  return buildCitadelArena(new Scene());
}
