import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Raycaster, SkinnedMesh, Vector3,
} from '../src/engine/index.js';
import { createPaintHistory } from '../src/assets/PaintHistory.js';
import { fillModelVertexColors, paintMeshAtWorldPoint } from '../src/assets/VertexPainterEngine.js';

function triangle(Type = Mesh) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3));
  return new Type(geo, new MeshBasicMaterial());
}

test('brush and picker use the rendered limb, not the bind pose', () => {
  const part = triangle(SkinnedMesh);
  part._skinnedPositions = new Float32Array([3,0,0, 4,0,0, 3,1,0]);
  const caster = new Raycaster();
  caster.ray.origin.set(3.1, 0.1, 1);
  caster.ray.direction.set(0, 0, -1);
  const [hit] = caster.intersectObjects([part]);
  assert.ok(hit);
  const result = paintMeshAtWorldPoint({ mesh: part, worldPoint: hit.point, radius: 0.25 });
  assert.equal(result.paintedVertices, 1);
  assert.ok(part.geometry.attributes.color.getY(0) < 1, "first stroke must use the chosen brush color");
  caster.ray.origin.x = 0.1;
  assert.equal(caster.intersectObjects([part]).length, 0);
});

test('one multi-part gesture restores previous colors, untouched materials and absence of colors', () => {
  const group = new Group();
  const a = triangle(), b = triangle();
  group.add(a);
  group.add(b);
  fillModelVertexColors(group, { scopeMesh: a, colorHex: '#ff0000' });
  const start = a.geometry.attributes.color.array.slice();
  const history = createPaintHistory();
  for (const mesh of [a, b, a]) {
    paintMeshAtWorldPoint({ mesh, worldPoint: new Vector3(), colorHex: '#00ff00',
      beforePaint: history.beforePaint });
  }
  history.commit();
  assert.ok(history.undo());
  assert.deepEqual(a.geometry.attributes.color.array, start);
  assert.equal(b.geometry.attributes.color, undefined);
  assert.equal(b.material.vertexColors, false);
  assert.equal(history.undo(), false);
  fillModelVertexColors(group, { beforePaint: history.beforePaint });
  history.commit();
  assert.equal(history.canUndo, true);
  assert.equal(history.undo(), true);
  assert.deepEqual(a.geometry.attributes.color.array, start);
  assert.equal(b.geometry.attributes.color, undefined);
});

test('brush respects non-uniform scale and misses create no changes or history entries', () => {
  const mesh = triangle();
  mesh.scale.set(10, 0.5, 1);
  const history = createPaintHistory();
  const brush = { mesh, radius: 0.8, beforePaint: history.beforePaint };
  assert.equal(paintMeshAtWorldPoint({ ...brush, worldPoint: new Vector3(3, 0, 0) }).paintedVertices, 0);
  history.commit();
  assert.equal(history.canUndo, false);
  assert.equal(mesh.geometry.attributes.color, undefined);
  assert.equal(paintMeshAtWorldPoint({ ...brush, worldPoint: new Vector3() }).paintedVertices, 2);
});

test('paint undo evicts old actions and drops references on model replacement', () => {
  const mesh = triangle();
  const history = createPaintHistory(2);
  for (const colorHex of ['#ff0000', '#00ff00', '#0000ff']) {
    fillModelVertexColors(mesh, { colorHex, beforePaint: history.beforePaint });
    history.commit();
  }
  assert.ok(history.undo());
  assert.ok(history.undo());
  assert.equal(history.undo(), false);
  assert.equal(mesh.geometry.attributes.color.getX(0), 1);
  fillModelVertexColors(mesh, { beforePaint: history.beforePaint });
  history.commit();
  history.clear();
  assert.equal(history.canUndo, false);
});
