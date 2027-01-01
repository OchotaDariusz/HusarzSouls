import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pc, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Points,
} from '../src/engine/index.js';

function deviceFor(t) {
  const device = new pc.NullGraphicsDevice({ width: 64, height: 64 });
  t.after(() => device.destroy());
  return device;
}

test('scene sync skips unchanged transforms and refreshes shared material once per traversal', t => {
  const app = { graphicsDevice: deviceFor(t) };
  const parent = new pc.GraphNode();
  const root = new Group();
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial();
  const sync = t.mock.method(material, '_syncPlayCanvasStandard');
  const first = new Mesh(geometry, material);
  root.add(first, new Mesh(geometry, material));
  root.traverse(node => {
    node._pcEntity = new pc.GraphNode();
    node._pcEntity.addComponent = function(key, options) { this[key] = options; };
  });
  const position = t.mock.method(first._pcEntity, 'setLocalPosition');
  const scale = t.mock.method(first._pcEntity, 'setLocalScale');
  const rotation = t.mock.method(first._pcEntity, 'setLocalRotation');
  first.position.set(1, 2, 3);
  first.rotation.y = Math.PI;
  first.scale.setScalar(2);
  root.syncToPlayCanvas(app, parent);
  assert.equal(sync.mock.callCount(), 1);
  material.opacity = 0.4;
  root.syncToPlayCanvas(app, parent);
  assert.equal(sync.mock.callCount(), 2);
  assert.equal(first._pcMeshInstance.material.opacity, 0.4);
  for (const setter of [position, scale, rotation]) assert.equal(setter.mock.callCount(), 1);
  first.position.x++;
  root.syncToPlayCanvas(app, parent);
  assert.equal(position.mock.callCount(), 2);
  assert.equal(first._pcEntity.getLocalPosition().x, 2);
  assert.equal(scale.mock.callCount(), 1);
  assert.equal(rotation.mock.callCount(), 1);
  material.opacity = 0.75;
  assert.equal(material.toPlayCanvasMaterial(app.graphicsDevice).opacity, 0.75);
});

test('unchanged point clouds retain their shader cache across frames', t => {
  const app = { graphicsDevice: deviceFor(t) };
  const points = new Points(new BoxGeometry(), new MeshStandardMaterial());
  const entity = { addComponent() {} };
  points._syncComponent(app, entity);
  const clear = t.mock.method(points._pcMeshInstance, 'clearShaders');
  points._syncComponent(app, entity);
  assert.equal(clear.mock.callCount(), 0);
  points.material = new MeshStandardMaterial();
  points._syncComponent(app, entity);
  assert.ok(clear.mock.callCount() > 0);
});

test('geometry sync handles same-version replacements and isolated ribbon changes', t => {
  const device = deviceFor(t);
  const geo = new BoxGeometry();
  const { position } = geo.attributes;
  const side = new Float32BufferAttribute(new Float32Array(position.count), 1);
  geo.setAttribute('aT', side.clone());
  geo.setAttribute('aSide', side);
  const mesh = geo.getPlayCanvasMesh(device);
  const upload = t.mock.method(mesh, 'update');
  geo.getPlayCanvasMesh(device);
  assert.equal(upload.mock.callCount(), 0);
  const next = position.clone().setX(0, 3);
  geo.setAttribute('position', next);
  assert.equal(geo.getPlayCanvasMesh(device), mesh);
  const coords = [];
  mesh.getPositions(coords);
  assert.equal(coords[0], 3);
  side.setX(0, -1);
  side.needsUpdate = true;
  geo.getPlayCanvasMesh(device);
  const uv = [];
  mesh.getUvs(1, uv);
  assert.equal(uv[1], -1);
  assert.equal(upload.mock.callCount(), 2);
});

test('repeated color layout changes release retired buffers without destroying live ones', t => {
  const device = deviceFor(t);
  const geo = new BoxGeometry();
  const old = geo.getPlayCanvasMesh(device);
  const live = new pc.MeshInstance(old, new pc.StandardMaterial());
  geo.setAttribute('color', geo.attributes.position.clone());
  const painted = geo.getPlayCanvasMesh(device);
  assert.ok(old.vertexBuffer);
  live.mesh = painted;
  geo.deleteAttribute('color');
  geo.getPlayCanvasMesh(device);
  assert.equal(old.vertexBuffer, null);
  assert.ok(painted.vertexBuffer);
});

test('material clones retain dynamic shader updates on their own PlayCanvas material', t => {
  const device = deviceFor(t);
  let frame = 0;
  const source = new MeshStandardMaterial({
    pcShaderHook() {},
    pcShaderUpdate(material) { material.setParameter('uTime', frame); },
  });
  const original = source.toPlayCanvasMaterial(device);
  const clone = source.clone();
  frame++;
  const copy = clone.toPlayCanvasMaterial(device);
  assert.equal(original.getParameter('uTime').data, 0);
  assert.equal(copy.getParameter('uTime').data, 1);
});
