// Run from the repository root with node tools/benchmark-scene.mjs.
// Measures CPU scene synchronization only. No textures, GPU submission or drawing.
import { pc, Material } from '../src/engine/index.js';
import { createHeadlessArena } from '../tests/headless-arena.js';

const device = new pc.NullGraphicsDevice({ width: 200, height: 200 });
const app = { graphicsDevice: device, scene: { ambientLight: new pc.Color() } };
const parent = new pc.GraphNode();
const cleanup = [];
const arena = createHeadlessArena({ after: callback => cleanup.push(callback) });
arena.openFullMap();

arena.root.traverse(node => {
  // Retain real PlayCanvas transforms and mesh instances without a browser app.
  node._pcEntity = new pc.GraphNode();
  node._pcEntity.addComponent = function (key, options) { this[key] = options; };
  for (const value of Object.values(node.material ?? {})) {
    if (value?.isTexture) value.toPlayCanvasTexture = () => null;
  }
});

function synchronize() {
  arena.root.updateMatrixWorld(true);
  arena.root.syncToPlayCanvas(app, parent);
  parent.syncHierarchy();
}

try {
  for (let i = 0; i < 30; i++) synchronize();
  const times = [];
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    synchronize();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);

  // Count calls on a separate traversal to avoid timing instrumentation overhead.
  const calls = { transforms: 0, materials: 0 };
  function track(prototype, method, counter) {
    const original = prototype[method];
    cleanup.push(() => { prototype[method] = original; });
    prototype[method] = function (...args) {
      calls[counter]++;
      return original.apply(this, args);
    };
  }
  for (const method of ['setLocalRotation', 'setLocalScale', 'setLocalPosition']) {
    track(pc.GraphNode.prototype, method, 'transforms');
  }
  track(Material.prototype, '_syncPlayCanvasStandard', 'materials');
  synchronize();
  console.log({ medianMs: (times[49] + times[50]) / 2, ...calls });
} finally {
  for (const release of cleanup.reverse()) release();
  device.destroy();
}
