// One entry per gesture, even when a drag crosses parts or a fill touches every LOD.
// Snapshot lazily, before the first write to each mesh, including unpainted meshes.
export function createPaintHistory(limit = 18, maxBytes = 32 * 1024 * 1024) {
  const history = [];
  let bytes = 0;
  let pending = null;

  function capture(mesh) {
    pending ??= { meshes: new Map(), materials: new Map(), bytes: 0 };
    if (pending.meshes.has(mesh)) return;
    const color = mesh.geometry.attributes.color?.clone();
    pending.meshes.set(mesh, { color, painted: mesh.userData.hasPaintedVertexColors });
    pending.bytes += color?.array.byteLength ?? 0;
    for (const mat of [mesh.material].flat()) {
      if (mat && !pending.materials.has(mat)) pending.materials.set(mat, mat.vertexColors);
    }
  }

  return {
    get canUndo() { return history.length > 0 && !pending; },
    beforePaint(mesh) {
      capture(mesh);
      if (mesh.parent?.userData.isAutoLodGroup) {
        for (const level of mesh.parent.levels) capture(level.object);
      }
    },
    commit() {
      if (!pending) return;
      history.push(pending);
      bytes += pending.bytes;
      pending = null;
      // Retain at least the last gesture for very large imports.
      while (history.length > 1 && (history.length > limit || bytes > maxBytes)) {
        bytes -= history.shift().bytes;
      }
    },
    undo() {
      if (pending || !history.length) return false;
      const entry = history.pop();
      bytes -= entry.bytes;
      for (const [mesh, { color, painted }] of entry.meshes) {
        if (color) {
          color.version = (mesh.geometry.attributes.color?.version ?? 0) + 1;
          mesh.geometry.setAttribute('color', color);
        } else mesh.geometry.deleteAttribute('color');
        if (painted === undefined) delete mesh.userData.hasPaintedVertexColors;
        else mesh.userData.hasPaintedVertexColors = painted;
      }
      for (const [mat, enabled] of entry.materials) {
        mat.vertexColors = enabled;
        mat.needsUpdate = true;
      }
      return true;
    },
    clear() {
      history.length = 0;
      pending = null;
      bytes = 0;
    },
  };
}
