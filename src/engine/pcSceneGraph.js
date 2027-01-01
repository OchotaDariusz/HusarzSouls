/**
 * PlayCanvas-backed Scene Graph, Lights, Camera, Instancing, Skinning, LOD & Animation Layer.
 * Every Object3D owns and syncs directly to a real PlayCanvas `pc.Entity`.
 */
import * as pc from 'playcanvas';
import { Vector3, Quaternion, Euler, Matrix4, Color, MathUtils } from './pcMath.js';
import { PlaneGeometry } from './pcGeometry.js';
import { LoopRepeat, SpriteMaterial } from './pcMaterials.js';

let _nextObjId = 1;
let _nextSyncId = 1;

// Shared scratch objects to avoid per-frame GC allocations in scene graph hot paths
const _sgVecA = new Vector3();
const _sgVecB = new Vector3();
const _sgVecC = new Vector3();
const _sgQuatA = new Quaternion();
const _sgMatA = new Matrix4();
const _sgUp = new Vector3(0, 1, 0);

export class Object3D {
  constructor() {
    this.isObject3D = true;
    this.id = _nextObjId++;
    this.uuid = MathUtils.generateUUID();
    this.name = '';
    this.parent = null;
    this.children = [];
    this.position = new Vector3(0, 0, 0);
    this.rotation = new Euler(0, 0, 0, 'XYZ');
    this.quaternion = new Quaternion(0, 0, 0, 1);
    this.scale = new Vector3(1, 1, 1);
    this.matrix = new Matrix4();
    this.matrixWorld = new Matrix4();
    this.matrixAutoUpdate = true;
    this.visible = true;
    this.castShadow = false;
    this.receiveShadow = false;
    this.frustumCulled = true;
    this.renderOrder = 0;
    this.userData = {};

    // Real PlayCanvas entity backed lazily on first sync
    this._pcEntity = null;
    this._syncingQuat = false;
    this._syncingEuler = false;

    this.rotation._onChange(() => {
      if (this._syncingEuler) return;
      this._syncingQuat = true;
      this.quaternion.setFromEuler(this.rotation, true);
      this._syncingQuat = false;
    });
    this.quaternion._onChange(() => {
      if (this._syncingQuat) return;
      this._syncingEuler = true;
      this.rotation.setFromQuaternion(this.quaternion, this.rotation.order, true);
      this._syncingEuler = false;
    });
  }

  add(...objects) {
    for (const obj of objects) {
      if (!obj || obj === this) continue;
      if (obj.parent) obj.parent.remove(obj);
      obj.parent = this;
      this.children.push(obj);
    }
    return this;
  }

  remove(...objects) {
    for (const obj of objects) {
      const idx = this.children.indexOf(obj);
      if (idx !== -1) {
        this.children.splice(idx, 1);
        obj.parent = null;
        if (obj._pcEntity && obj._pcEntity.parent) {
          obj._pcEntity.parent.removeChild(obj._pcEntity);
        }
      }
    }
    return this;
  }

  clear() {
    while (this.children.length > 0) this.remove(this.children[0]);
    return this;
  }

  attach(object) {
    this.updateMatrixWorld(true);
    object.updateMatrixWorld(true);
    const invParent = new Matrix4().copy(this.matrixWorld).invert();
    const localMat = invParent.multiply(object.matrixWorld);
    localMat.decompose(object.position, object.quaternion, object.scale);
    return this.add(object);
  }

  traverse(callback) {
    callback(this);
    const list = this.children.slice();
    for (const child of list) child.traverse(callback);
  }

  getObjectByName(name) {
    if (this.name === name) return this;
    for (const c of this.children) {
      const found = c.getObjectByName(name);
      if (found) return found;
    }
    return undefined;
  }

  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale);
  }

  updateMatrixWorld(force = false) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) {
      this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    } else {
      this.matrixWorld.copy(this.matrix);
    }
    for (const child of this.children) {
      child.updateMatrixWorld(force);
    }
  }

  updateWorldMatrix(updateParents = false, updateChildren = false) {
    if (updateParents && this.parent) {
      this.parent.updateWorldMatrix(true, false);
    }
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) {
      this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    } else {
      this.matrixWorld.copy(this.matrix);
    }
    if (updateChildren) {
      for (let i = 0; i < this.children.length; i++) {
        this.children[i].updateWorldMatrix(false, true);
      }
    }
  }

  getWorldPosition(target = new Vector3()) {
    this.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(this.matrixWorld);
  }

  getWorldQuaternion(target = new Quaternion()) {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(_sgVecA, target, _sgVecB);
    return target;
  }

  getWorldScale(target = new Vector3()) {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(_sgVecA, _sgQuatA, target);
    return target;
  }

  getWorldDirection(target = new Vector3()) {
    this.updateWorldMatrix(true, false);
    const e = this.matrixWorld.elements;
    return target.set(e[8], e[9], e[10]).normalize();
  }

  lookAt(x, y, z) {
    const target = x && x.isVector3 ? x : _sgVecC.set(x, y, z);
    this.updateMatrixWorld(true);
    _sgVecA.setFromMatrixPosition(this.matrixWorld);
    if (this.isCamera || this.isLight) {
      _sgMatA.lookAt(_sgVecA, target, _sgUp);
    } else {
      _sgMatA.lookAt(target, _sgVecA, _sgUp);
    }
    this.quaternion.setFromRotationMatrix(_sgMatA);
    if (this.parent) {
      this.parent.getWorldQuaternion(_sgQuatA);
      this.quaternion.premultiply(_sgQuatA.invert());
    }
  }

  clone(recursive = true) {
    const obj = new Object3D();
    obj.name = this.name;
    obj.position.copy(this.position);
    obj.quaternion.copy(this.quaternion);
    obj.scale.copy(this.scale);
    obj.visible = this.visible;
    obj.castShadow = this.castShadow;
    obj.receiveShadow = this.receiveShadow;
    obj.frustumCulled = this.frustumCulled;
    obj.renderOrder = this.renderOrder;
    obj.userData = { ...this.userData };
    if (recursive) {
      for (const c of this.children) obj.add(c.clone(true));
    }
    return obj;
  }

  ensurePlayCanvasEntity(app) {
    if (!this._pcEntity) {
      this._pcEntity = new pc.Entity(this.name || `obj_${this.id}`, app);
    }
    return this._pcEntity;
  }

  syncToPlayCanvas(app, parentEntity, inheritedVisible = true, cameraObj = null, shadowsEnabled = true, syncId = _nextSyncId++) {
    const entity = this.ensurePlayCanvasEntity(app);
    if (entity.parent !== parentEntity) {
      if (entity.parent) entity.parent.removeChild(entity);
      parentEntity.addChild(entity);
    }

    const active = inheritedVisible && this.visible;
    if (entity.enabled !== active) entity.enabled = active;
    if (!active) return;

    // PlayCanvas setters dirty the entire subtree even for unchanged transforms.
    // Compare the actual entity so camera-facing sprites and lights still reset.
    if (!entity.getLocalPosition().equals(this.position._pc)) entity.setLocalPosition(this.position._pc);
    if (!entity.getLocalRotation().equals(this.quaternion._pc)) entity.setLocalRotation(this.quaternion._pc);
    if (!entity.getLocalScale().equals(this.scale._pc)) entity.setLocalScale(this.scale._pc);

    if (this.isLOD && this.autoUpdate !== false && cameraObj) {
      this.update(cameraObj);
    }

    this._syncComponent(app, entity, cameraObj, shadowsEnabled, syncId);

    const children = this.children;
    for (let i = 0; i < children.length; i++) {
      children[i].syncToPlayCanvas(app, entity, active, cameraObj, shadowsEnabled, syncId);
    }
  }

  _syncComponent() {
    // Subclasses override
  }
}

export class Group extends Object3D {
  constructor() {
    super();
    this.isGroup = true;
  }
  clone(recursive = true) {
    const g = new Group();
    g.name = this.name;
    g.position.copy(this.position);
    g.quaternion.copy(this.quaternion);
    g.scale.copy(this.scale);
    g.visible = this.visible;
    g.userData = { ...this.userData };
    if (recursive) for (const c of this.children) g.add(c.clone(true));
    return g;
  }
}

export class Scene extends Object3D {
  constructor() {
    super();
    this.isScene = true;
    this.background = new Color(0x0b0a10);
    this.fog = null;
  }
}

export class FogExp2 {
  constructor(color, density = 0.00025) {
    this.isFogExp2 = true;
    this.color = color instanceof Color ? color.clone() : new Color(color ?? 0x0b0a10);
    this.density = density;
  }
}

export class Mesh extends Object3D {
  constructor(geometry = null, material = null) {
    super();
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
    this._pcMeshInstance = null;
    this._lastPcMesh = null;
    this._lastPcMat = null;
  }

  clone(recursive = true) {
    const m = new Mesh(this.geometry, this.material);
    m.name = this.name;
    m.position.copy(this.position);
    m.quaternion.copy(this.quaternion);
    m.scale.copy(this.scale);
    m.visible = this.visible;
    m.castShadow = this.castShadow;
    m.receiveShadow = this.receiveShadow;
    m.frustumCulled = this.frustumCulled;
    m.renderOrder = this.renderOrder;
    m.userData = { ...this.userData };
    if (recursive) for (const c of this.children) m.add(c.clone(true));
    return m;
  }

  _getPrimaryMaterial() {
    return Array.isArray(this.material) ? this.material[0] : this.material;
  }

  _syncComponent(app, entity, cameraObj, shadowsEnabled, syncId) {
    const device = app.graphicsDevice;
    const mat = this._getPrimaryMaterial();
    if (!this.geometry || !mat) {
      if (entity.render) entity.render.enabled = false;
      return;
    }

    const pcMesh = this.geometry.getPlayCanvasMesh(device, { dynamic: Boolean(this.userData?.dynamicGeometry) });
    if (!pcMesh) return;
    const pcMat = mat.toPlayCanvasMaterial(device, syncId);

    if (!this._pcMeshInstance || this._lastPcMesh !== pcMesh || this._lastPcMat !== pcMat) {
      if (this._pcMeshInstance) {
        this._pcMeshInstance.mesh = pcMesh;
        this._pcMeshInstance.material = pcMat;
      } else {
        this._pcMeshInstance = new pc.MeshInstance(pcMesh, pcMat);
      }
      this._lastPcMesh = pcMesh;
      this._lastPcMat = pcMat;
      if (!entity.render) {
        entity.addComponent('render', {
          meshInstances: [this._pcMeshInstance],
          castShadows: this.castShadow,
          receiveShadows: this.receiveShadow,
        });
      } else if (entity.render.meshInstances[0] !== this._pcMeshInstance) {
        // PlayCanvas destroys the old instances on assignment, even when reused.
        entity.render.meshInstances = [this._pcMeshInstance];
      }
    }

    const mi = this._pcMeshInstance;
    mi.cull = this.frustumCulled !== false;
    mi.renderStyle = mat.wireframe ? pc.RENDERSTYLE_WIREFRAME : pc.RENDERSTYLE_SOLID;
    mi.drawOrder = this.renderOrder || 0;
    mi.receiveShadows = this.receiveShadow;
    mi.castShadows = this.castShadow;
    if (entity.render) {
      entity.render.enabled = true;
      entity.render.castShadows = this.castShadow;
      entity.render.receiveShadows = this.receiveShadow;
    }
  }
}

export class SkinnedMesh extends Mesh {
  constructor(geometry = null, material = null) {
    super(geometry, material);
    this.isSkinnedMesh = true;
    this.skeleton = null;
    this.bindMatrix = new Matrix4();
    this.bindMatrixInverse = new Matrix4();
    this._skinnedPositions = null;
  }

  bind(skeleton, bindMatrix) {
    this.skeleton = skeleton;
    if (bindMatrix) this.bindMatrix.copy(bindMatrix);
    else {
      this.updateMatrixWorld(true);
      this.bindMatrix.copy(this.matrixWorld);
    }
    this.bindMatrixInverse.copy(this.bindMatrix).invert();
  }

  // Picking and vertex painting need the pose actually submitted to PlayCanvas.
  get renderedPositions() {
    return this._skinnedPositions?.length === this.geometry?.attributes.position?.array.length
      ? this._skinnedPositions : null;
  }

  getVertexPosition(index, target = new Vector3()) {
    const pos = this.geometry?.attributes?.position;
    if (!pos) return target.set(0, 0, 0);
    if (!this.skeleton?.bones?.length || !this.geometry.attributes.skinIndex || !this.geometry.attributes.skinWeight) {
      return target.fromBufferAttribute(pos, index);
    }
    const si = this.geometry.attributes.skinIndex;
    const sw = this.geometry.attributes.skinWeight;
    const base = new Vector3().fromBufferAttribute(pos, index).applyMatrix4(this.bindMatrix);
    const out = new Vector3(0, 0, 0);
    const tmp = new Vector3();
    const bones = this.skeleton.bones;
    const invs = this.skeleton.boneInverses;
    const skinMat = new Matrix4();

    for (let k = 0; k < 4; k++) {
      const w = sw.array[index * sw.itemSize + k];
      if (!w) continue;
      const bi = si.array[index * si.itemSize + k];
      const bone = bones[bi];
      const inv = invs[bi];
      if (!bone || !inv) continue;
      bone.updateMatrixWorld(true);
      skinMat.multiplyMatrices(bone.matrixWorld, inv);
      tmp.copy(base).applyMatrix4(skinMat);
      out.addScaledVector(tmp, w);
    }
    return target.copy(out).applyMatrix4(this.bindMatrixInverse);
  }

  _syncComponent(app, entity, cameraObj, shadowsEnabled, syncId) {
    const device = app.graphicsDevice;
    const mat = this._getPrimaryMaterial();
    if (!this.geometry || !mat) return;

    // CPU linear-blend skinning synced into the real PlayCanvas Mesh vertex buffer
    const pos = this.geometry.attributes?.position;
    const si = this.geometry.attributes?.skinIndex;
    const sw = this.geometry.attributes?.skinWeight;
    let deformed = null;

    if (pos && si && sw && this.skeleton?.bones?.length && pos.count <= 9000) {
      const bones = this.skeleton.bones;
      const invs = this.skeleton.boneInverses;
      if (!this._boneMats || this._boneMats.length !== bones.length) {
        this._boneMats = bones.map(() => new Matrix4());
        this._lastBoneSig = new Float32Array(bones.length * 12);
        this._invSelf = new Matrix4();
      }
      let poseChanged = !this._skinnedPositions;
      for (let bi = 0; bi < bones.length; bi++) {
        const b = bones[bi];
        const inv = invs[bi];
        if (!b || !inv) continue;
        this._boneMats[bi].multiplyMatrices(b.matrixWorld, inv);
        const me = this._boneMats[bi].elements;
        const o = bi * 12;
        for (let k = 0; k < 3; k++) {
          const i0 = k;
          const i1 = k + 4;
          const i2 = k + 8;
          const i3 = k + 12;
          const j = o + k * 4;
          if (
            Math.abs(me[i0] - this._lastBoneSig[j]) > 1e-4 ||
            Math.abs(me[i1] - this._lastBoneSig[j + 1]) > 1e-4 ||
            Math.abs(me[i2] - this._lastBoneSig[j + 2]) > 1e-4 ||
            Math.abs(me[i3] - this._lastBoneSig[j + 3]) > 1e-4
          ) {
            this._lastBoneSig[j] = me[i0];
            this._lastBoneSig[j + 1] = me[i1];
            this._lastBoneSig[j + 2] = me[i2];
            this._lastBoneSig[j + 3] = me[i3];
            poseChanged = true;
          }
        }
      }
      const boneMats = this._boneMats;
      const normals = this.geometry.attributes.normal;
      if (normals && this._skinnedNormals?.length !== normals.array.length) {
        this._skinnedNormals = new Float32Array(normals.array.length);
      }
      if (!this._skinnedPositions || this._skinnedPositions.length !== pos.array.length) {
        this._skinnedPositions = new Float32Array(pos.array.length);
        poseChanged = true;
      }
      deformed = this._skinnedPositions;
      if (poseChanged) {
        this._invSelf.copy(this.matrixWorld).invert();
        const bindMat = this.bindMatrix.elements;
        const invM = this._invSelf.elements;

      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        const bx = bindMat[0] * px + bindMat[4] * py + bindMat[8] * pz + bindMat[12];
        const by = bindMat[1] * px + bindMat[5] * py + bindMat[9] * pz + bindMat[13];
        const bz = bindMat[2] * px + bindMat[6] * py + bindMat[10] * pz + bindMat[14];
        let ox = 0, oy = 0, oz = 0, totalW = 0;
        let nx = 0, ny = 0, nz = 0;
        if (normals) {
          const x = normals.getX(i), y = normals.getY(i), z = normals.getZ(i);
          nx = bindMat[0] * x + bindMat[4] * y + bindMat[8] * z;
          ny = bindMat[1] * x + bindMat[5] * y + bindMat[9] * z;
          nz = bindMat[2] * x + bindMat[6] * y + bindMat[10] * z;
        }
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < 4; k++) {
          const w = sw.array[i * sw.itemSize + k];
          if (w <= 0.0001) continue;
          const bi = si.array[i * si.itemSize + k];
          const bm = boneMats[bi]?.elements;
          if (!bm) continue;
          ox += (bm[0] * bx + bm[4] * by + bm[8] * bz + bm[12]) * w;
          oy += (bm[1] * bx + bm[5] * by + bm[9] * bz + bm[13]) * w;
          oz += (bm[2] * bx + bm[6] * by + bm[10] * bz + bm[14]) * w;
          if (normals) {
            sx += (bm[0] * nx + bm[4] * ny + bm[8] * nz) * w;
            sy += (bm[1] * nx + bm[5] * ny + bm[9] * nz) * w;
            sz += (bm[2] * nx + bm[6] * ny + bm[10] * nz) * w;
          }
          totalW += w;
        }
        if (totalW > 0.0001) {
          ox /= totalW; oy /= totalW; oz /= totalW;
        } else {
          ox = bx; oy = by; oz = bz;
        }
        // Rotate normals back to mesh space so lighting follows moving limbs.
        if (normals) {
          const x = invM[0] * sx + invM[4] * sy + invM[8] * sz;
          const y = invM[1] * sx + invM[5] * sy + invM[9] * sz;
          const z = invM[2] * sx + invM[6] * sy + invM[10] * sz;
          const len = Math.sqrt(x * x + y * y + z * z);
          this._skinnedNormals[i * 3] = len ? x / len : normals.getX(i);
          this._skinnedNormals[i * 3 + 1] = len ? y / len : normals.getY(i);
          this._skinnedNormals[i * 3 + 2] = len ? z / len : normals.getZ(i);
        }
        deformed[i * 3] = invM[0] * ox + invM[4] * oy + invM[8] * oz + invM[12];
        deformed[i * 3 + 1] = invM[1] * ox + invM[5] * oy + invM[9] * oz + invM[13];
        deformed[i * 3 + 2] = invM[2] * ox + invM[6] * oy + invM[10] * oz + invM[14];
      }
      }
      this._skinPoseDirty = poseChanged;
    }

    const pcMesh = this.geometry.getPlayCanvasMesh(device, { dynamic: Boolean(deformed) });
    if (!pcMesh) return;
    if (deformed && (this._skinPoseDirty || this._lastPcMesh !== pcMesh)) {
      pcMesh.setPositions(deformed);
      if (this._skinnedNormals) pcMesh.setNormals(this._skinnedNormals);
      pcMesh.update(pc.PRIMITIVE_TRIANGLES, true);
      this._skinPoseDirty = false;
    }

    const pcMat = mat.toPlayCanvasMaterial(device, syncId);
    if (!this._pcMeshInstance || this._lastPcMesh !== pcMesh || this._lastPcMat !== pcMat) {
      if (this._pcMeshInstance) {
        this._pcMeshInstance.mesh = pcMesh;
        this._pcMeshInstance.material = pcMat;
      } else {
        this._pcMeshInstance = new pc.MeshInstance(pcMesh, pcMat);
      }
      this._lastPcMesh = pcMesh;
      this._lastPcMat = pcMat;
      if (!entity.render) {
        entity.addComponent('render', {
          meshInstances: [this._pcMeshInstance],
          castShadows: this.castShadow,
          receiveShadows: this.receiveShadow,
        });
      } else if (entity.render.meshInstances[0] !== this._pcMeshInstance) {
        // PlayCanvas destroys the old instances on assignment, even when reused.
        entity.render.meshInstances = [this._pcMeshInstance];
      }
    }
    this._pcMeshInstance.renderStyle = mat.wireframe ? pc.RENDERSTYLE_WIREFRAME : pc.RENDERSTYLE_SOLID;
    this._pcMeshInstance.cull = false;
    if (entity.render) {
      entity.render.enabled = true;
      entity.render.castShadows = this.castShadow;
      entity.render.receiveShadows = this.receiveShadow;
    }
  }
}

export class InstancedMesh extends Mesh {
  constructor(geometry, material, count = 0) {
    super(geometry, material);
    this.isInstancedMesh = true;
    this.count = count;
    this.instanceMatrix = {
      array: new Float32Array(Math.max(1, count) * 16),
      needsUpdate: true,
    };
    this._mergedPcMesh = null;
    this._lastSrcGeo = null;
  }

  dispose() {
    if (this._mergedPcMesh) {
      try {
        this._mergedPcMesh.vertexBuffer?.destroy();
        if (this._mergedPcMesh.indexBuffer) {
          for (const ib of this._mergedPcMesh.indexBuffer) ib?.destroy?.();
        }
      } catch { /* ignore */ }
      this._mergedPcMesh = null;
    }
    this._lastSrcGeo = null;
  }

  setMatrixAt(index, matrix) {
    if (index < 0 || index >= this.count) return;
    this.instanceMatrix.array.set(matrix.elements, index * 16);
    this.instanceMatrix.needsUpdate = true;
  }

  getMatrixAt(index, matrix) {
    matrix.fromArray(this.instanceMatrix.array, index * 16);
    return matrix;
  }

  _syncComponent(app, entity, cameraObj, shadowsEnabled, syncId) {
    const device = app.graphicsDevice;
    const mat = this._getPrimaryMaterial();
    if (!this.geometry || !mat || this.count <= 0) return;

    const pcMat = mat.toPlayCanvasMaterial(device, syncId);

    // Batch all instances into a single merged pc.Mesh (1 entity, 1 draw call!)
    if (!this._mergedPcMesh || this.instanceMatrix.needsUpdate || this._lastSrcGeo !== this.geometry) {
      if (this._mergedPcMesh) {
        try {
          this._mergedPcMesh.vertexBuffer?.destroy();
          if (this._mergedPcMesh.indexBuffer) {
            for (const ib of this._mergedPcMesh.indexBuffer) ib?.destroy?.();
          }
        } catch { /* ignore */ }
      }
      this._mergedPcMesh = this._buildMergedMesh(device);
      this._lastSrcGeo = this.geometry;
      this.instanceMatrix.needsUpdate = false;
      if (!this._mergedPcMesh) return;

      if (!this._pcMeshInstance) {
        this._pcMeshInstance = new pc.MeshInstance(this._mergedPcMesh, pcMat);
        entity.addComponent('render', {
          meshInstances: [this._pcMeshInstance],
          castShadows: this.castShadow,
          receiveShadows: this.receiveShadow,
        });
      } else {
        this._pcMeshInstance.mesh = this._mergedPcMesh;
        this._pcMeshInstance.material = pcMat;
      }
    } else if (this._pcMeshInstance && this._pcMeshInstance.material !== pcMat) {
      this._pcMeshInstance.material = pcMat;
    }

    if (this._pcMeshInstance) {
      this._pcMeshInstance.renderStyle = mat.wireframe ? pc.RENDERSTYLE_WIREFRAME : pc.RENDERSTYLE_SOLID;
      this._pcMeshInstance.castShadows = this.castShadow;
      this._pcMeshInstance.receiveShadows = this.receiveShadow;
      this._pcMeshInstance.cull = this.frustumCulled !== false;
    }
    if (entity.render) {
      entity.render.castShadows = this.castShadow;
      entity.render.receiveShadows = this.receiveShadow;
    }
  }

  _buildMergedMesh(device) {
    const pos = this.geometry?.attributes?.position;
    if (!pos || pos.count === 0 || this.count <= 0) return null;

    const nrm = this.geometry.attributes.normal;
    const uv = this.geometry.attributes.uv;
    const srcIdx = this.geometry.index;
    const vCount = pos.count;
    const iCount = srcIdx ? srcIdx.count : vCount;
    const totalVerts = vCount * this.count;
    const totalIndices = iCount * this.count;

    const mergedPos = new Float32Array(totalVerts * 3);
    const mergedNrm = nrm ? new Float32Array(totalVerts * 3) : null;
    const mergedUv = uv ? new Float32Array(totalVerts * 2) : null;
    const mergedIdx = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
    const mats = this.instanceMatrix.array;
    const pArr = pos.array;
    const nArr = nrm ? nrm.array : null;
    const uArr = uv ? uv.array : null;
    const sIdxArr = srcIdx ? srcIdx.array : null;

    for (let inst = 0; inst < this.count; inst++) {
      const mOff = inst * 16;
      const m0 = mats[mOff], m1 = mats[mOff + 1], m2 = mats[mOff + 2];
      const m4 = mats[mOff + 4], m5 = mats[mOff + 5], m6 = mats[mOff + 6];
      const m8 = mats[mOff + 8], m9 = mats[mOff + 9], m10 = mats[mOff + 10];
      const m12 = mats[mOff + 12], m13 = mats[mOff + 13], m14 = mats[mOff + 14];
      const vBase = inst * vCount;

      for (let v = 0; v < vCount; v++) {
        const s3 = v * 3;
        const d3 = (vBase + v) * 3;
        const px = pArr[s3], py = pArr[s3 + 1], pz = pArr[s3 + 2];
        mergedPos[d3] = m0 * px + m4 * py + m8 * pz + m12;
        mergedPos[d3 + 1] = m1 * px + m5 * py + m9 * pz + m13;
        mergedPos[d3 + 2] = m2 * px + m6 * py + m10 * pz + m14;

        if (mergedNrm && nArr) {
          const nx = nArr[s3], ny = nArr[s3 + 1], nz = nArr[s3 + 2];
          const tx = m0 * nx + m4 * ny + m8 * nz;
          const ty = m1 * nx + m5 * ny + m9 * nz;
          const tz = m2 * nx + m6 * ny + m10 * nz;
          const l = Math.hypot(tx, ty, tz) || 1;
          mergedNrm[d3] = tx / l;
          mergedNrm[d3 + 1] = ty / l;
          mergedNrm[d3 + 2] = tz / l;
        }
      }

      if (mergedUv && uArr) {
        mergedUv.set(uArr, vBase * 2);
      }

      const iBase = inst * iCount;
      if (sIdxArr) {
        for (let k = 0; k < iCount; k++) mergedIdx[iBase + k] = vBase + sIdxArr[k];
      } else {
        for (let k = 0; k < iCount; k++) mergedIdx[iBase + k] = vBase + k;
      }
    }

    const mesh = new pc.Mesh(device);
    mesh.setPositions(mergedPos);
    if (mergedNrm) mesh.setNormals(mergedNrm);
    if (mergedUv) mesh.setUvs(0, mergedUv);
    mesh.setIndices(mergedIdx);
    mesh.update(pc.PRIMITIVE_TRIANGLES, true);
    return mesh;
  }
}

export class Points extends Object3D {
  constructor(geometry = null, material = null) {
    super();
    this.isPoints = true;
    this.geometry = geometry;
    this.material = material;
    this._pcMeshInstance = null;
  }

  _syncComponent(app, entity) {
    if (!this.geometry || !this.material) return;
    const device = app.graphicsDevice;
    const pcMesh = this.geometry.getPlayCanvasMesh(device, {
      primitiveType: pc.PRIMITIVE_POINTS,
      dynamic: true,
    });
    if (!pcMesh) return;
    const pcMat = this.material.toPlayCanvasMaterial(device);

    if (!this._pcMeshInstance) {
      this._pcMeshInstance = new pc.MeshInstance(pcMesh, pcMat);
      entity.addComponent('render', {
        meshInstances: [this._pcMeshInstance],
        castShadows: false,
        receiveShadows: false,
      });
    } else {
      if (this._pcMeshInstance.mesh !== pcMesh) this._pcMeshInstance.mesh = pcMesh;
      if (this._pcMeshInstance.material !== pcMat) this._pcMeshInstance.material = pcMat;
    }
    this._pcMeshInstance.cull = false;
    this._pcMeshInstance.drawOrder = this.renderOrder || 10;
  }
}

const _sharedSpriteGeo = new PlaneGeometry(1, 1);

export class Sprite extends Object3D {
  constructor(material = new SpriteMaterial()) {
    super();
    this.isSprite = true;
    this.material = material;
    this.geometry = _sharedSpriteGeo;
    this._pcMeshInstance = null;
  }

  _syncComponent(app, entity, cameraObj) {
    if (!this.material) return;
    const device = app.graphicsDevice;
    const pcMesh = this.geometry.getPlayCanvasMesh(device);
    const pcMat = this.material.toPlayCanvasMaterial(device);
    if (!this._pcMeshInstance) {
      this._pcMeshInstance = new pc.MeshInstance(pcMesh, pcMat);
      entity.addComponent('render', {
        meshInstances: [this._pcMeshInstance],
        castShadows: false,
        receiveShadows: false,
      });
    } else {
      if (this._pcMeshInstance.material !== pcMat) this._pcMeshInstance.material = pcMat;
    }
    this._pcMeshInstance.cull = false;
    this._pcMeshInstance.drawOrder = this.renderOrder || 12;

    if (cameraObj?._pcEntity) {
      entity.setRotation(cameraObj._pcEntity.getRotation());
    }
  }
}

export class LineSegments extends Object3D {
  constructor(geometry = null, material = null) {
    super();
    this.isLineSegments = true;
    this.geometry = geometry;
    this.material = material;
    this._pcMeshInstance = null;
  }

  _syncComponent(app, entity) {
    if (!this.geometry || !this.material) return;
    const device = app.graphicsDevice;
    const pcMesh = this.geometry.getPlayCanvasMesh(device, {
      primitiveType: pc.PRIMITIVE_LINES,
      dynamic: Boolean(this.userData?.dynamicGeometry),
    });
    if (!pcMesh) return;
    const pcMat = this.material.toPlayCanvasMaterial(device);
    if (!this._pcMeshInstance) {
      this._pcMeshInstance = new pc.MeshInstance(pcMesh, pcMat);
      entity.addComponent('render', {
        meshInstances: [this._pcMeshInstance],
        castShadows: false,
        receiveShadows: false,
      });
    } else {
      if (this._pcMeshInstance.mesh !== pcMesh) this._pcMeshInstance.mesh = pcMesh;
      if (this._pcMeshInstance.material !== pcMat) this._pcMeshInstance.material = pcMat;
    }
    this._pcMeshInstance.cull = false;
  }
}

export class Bone extends Object3D {
  constructor() {
    super();
    this.isBone = true;
  }
}

export class Skeleton {
  constructor(bones = [], boneInverses = [], restPose = null) {
    this.isSkeleton = true;
    this.bones = bones;
    this.boneInverses = boneInverses.length ? boneInverses : [];
    // Store local transforms before animation. World-space inverses also contain
    // the armature transform and become ambiguous after grounding or scaling.
    this._restPose = restPose ?? this._capturePose();
    if (!boneInverses.length) this.calculateInverses();
  }
  _capturePose() {
    return this.bones.map(b => b && ({
      position: b.position.clone(),
      quaternion: b.quaternion.clone(),
      scale: b.scale.clone(),
    }));
  }
  pose() {
    this.bones.forEach((bone, index) => {
      const rest = this._restPose[index];
      if (!bone || !rest) return;
      bone.position.copy(rest.position);
      bone.quaternion.copy(rest.quaternion);
      bone.scale.copy(rest.scale);
    });
  }
  calculateInverses() {
    this.boneInverses = this.bones.map((b) => {
      b?.updateMatrixWorld?.(true);
      return b ? new Matrix4().copy(b.matrixWorld).invert() : new Matrix4();
    });
  }
  dispose() {}
}

export class LOD extends Object3D {
  constructor() {
    super();
    this.isLOD = true;
    this.levels = [];
    this.autoUpdate = true;
    this._currentLevel = 0;
  }

  addLevel(object, distance = 0, hysteresis = 0) {
    const absDist = Math.abs(distance);
    const entry = { object, distance: absDist, hysteresis };
    let idx = 0;
    while (idx < this.levels.length && absDist >= this.levels[idx].distance) idx++;
    this.levels.splice(idx, 0, entry);
    this.add(object);
    return this;
  }

  getCurrentLevel() {
    return this._currentLevel;
  }

  update(camera) {
    if (this.levels.length === 0 || !camera) return;
    _sgVecA.setFromMatrixPosition(camera.matrixWorld);
    _sgVecB.setFromMatrixPosition(this.matrixWorld);
    const distance = _sgVecA.distanceTo(_sgVecB);

    let level = 0;
    for (let i = 1; i < this.levels.length; i++) {
      let lvDist = this.levels[i].distance;
      if (i === this._currentLevel && this.levels[i].hysteresis > 0) {
        lvDist *= 1 - this.levels[i].hysteresis;
      }
      if (distance >= lvDist) level = i;
      else break;
    }
    this._currentLevel = level;
    for (let i = 0; i < this.levels.length; i++) {
      this.levels[i].object.visible = i === level;
    }
  }
}

export class Light extends Object3D {
  constructor(color = 0xffffff, intensity = 1.0) {
    super();
    this.isLight = true;
    this.color = color instanceof Color ? color.clone() : new Color(color);
    this.intensity = intensity;
    this.shadow = {
      mapSize: { width: 1024, height: 1024, set(w, h) { this.width = w; this.height = h; } },
      bias: -0.0005,
      normalBias: 0.02,
      camera: {
        near: 0.5,
        far: 80,
        left: -24,
        right: 24,
        top: 24,
        bottom: -24,
        updateProjectionMatrix() {},
      },
    };
  }
}

export class DirectionalLight extends Light {
  constructor(color = 0xffffff, intensity = 1.0) {
    super(color, intensity);
    this.isDirectionalLight = true;
    this.target = new Object3D();
  }

  _syncComponent(app, entity, cameraObj, shadowsEnabled = true) {
    const shadowHalfExtent = Math.max(
      Math.abs(this.shadow.camera.left || 0),
      Math.abs(this.shadow.camera.right || 0),
      Math.abs(this.shadow.camera.top || 0),
      Math.abs(this.shadow.camera.bottom || 0),
      12
    );
    const shadowDist = Math.max(30, shadowHalfExtent * 2.4);
    const wantShadow = Boolean(this.castShadow && shadowsEnabled);

    if (!entity.light) {
      entity.addComponent('light', {
        type: 'directional',
        color: this.color._pc,
        intensity: Math.max(0, this.intensity * 0.85),
        castShadows: wantShadow,
        shadowResolution: Math.min(2048, this.shadow.mapSize.width || 1024),
        shadowDistance: shadowDist,
        shadowBias: 0.08,
        normalOffsetBias: 0.06,
        shadowType: pc.SHADOW_PCF3_32F,
      });
    }
    const l = entity.light;
    const wantRes = Math.min(2048, this.shadow.mapSize.width || 1024);
    l.color.set(this.color.r, this.color.g, this.color.b);
    l.intensity = Math.max(0, this.intensity * 0.85);
    if (l.castShadows !== wantShadow) l.castShadows = wantShadow;
    if (l.shadowResolution !== wantRes) l.shadowResolution = wantRes;
    if (Math.abs(l.shadowDistance - shadowDist) > 0.05) l.shadowDistance = shadowDist;

    // Aim PlayCanvas directional light from entity position toward target
    _sgVecA.setFromMatrixPosition(this.target.matrixWorld);
    entity.lookAt(_sgVecA.x, _sgVecA.y, _sgVecA.z);
    void cameraObj;
  }
}

export class PointLight extends Light {
  constructor(color = 0xffffff, intensity = 1.0, distance = 12, decay = 2) {
    super(color, intensity);
    this.isPointLight = true;
    this.distance = distance;
    this.decay = decay;
  }

  _syncComponent(app, entity) {
    if (!entity.light) {
      entity.addComponent('light', {
        type: 'omni',
        color: this.color._pc,
        intensity: Math.max(0, this.intensity * 0.85),
        range: this.distance > 0 ? this.distance : 18,
        castShadows: false,
      });
    }
    const l = entity.light;
    l.color.set(this.color.r, this.color.g, this.color.b);
    l.intensity = Math.max(0, this.intensity * 0.85);
    l.range = this.distance > 0 ? this.distance : 18;
  }
}

export class HemisphereLight extends Light {
  constructor(skyColor = 0xffffff, groundColor = 0x444444, intensity = 1.0) {
    super(skyColor, intensity);
    this.isHemisphereLight = true;
    this.groundColor = groundColor instanceof Color ? groundColor.clone() : new Color(groundColor);
  }

  _syncComponent(app) {
    // Contribute to PlayCanvas scene ambient light (blended sky + warm ground bounce)
    const r = (this.color.r * 0.68 + this.groundColor.r * 0.32) * Math.min(1.8, this.intensity * 0.72);
    const g = (this.color.g * 0.68 + this.groundColor.g * 0.32) * Math.min(1.8, this.intensity * 0.72);
    const b = (this.color.b * 0.68 + this.groundColor.b * 0.32) * Math.min(1.8, this.intensity * 0.72);
    app.scene.ambientLight.set(r, g, b);
  }
}

export class AmbientLight extends Light {
  constructor(color = 0xffffff, intensity = 1.0) {
    super(color, intensity);
    this.isAmbientLight = true;
  }
  _syncComponent(app) {
    app.scene.ambientLight.set(
      this.color.r * this.intensity * 0.65,
      this.color.g * this.intensity * 0.65,
      this.color.b * this.intensity * 0.65
    );
  }
}

export class PerspectiveCamera extends Object3D {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 1000) {
    super();
    this.isCamera = true;
    this.isPerspectiveCamera = true;
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this.projectionMatrix = new Matrix4();
    this.matrixWorldInverse = new Matrix4();
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix() {
    const top = this.near * Math.tan(MathUtils.DEG2RAD * 0.5 * this.fov);
    const height = 2 * top;
    const width = this.aspect * height;
    const left = -0.5 * width;
    this.projectionMatrix.makePerspective(left, left + width, top, top - height, this.near, this.far);
  }

  updateMatrixWorld(force = false) {
    super.updateMatrixWorld(force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
}

// ---------------------------------------------------------------------------
// Animation System (Clips, Tracks, Mixer & SkeletonUtils.clone)
// ---------------------------------------------------------------------------

export class QuaternionKeyframeTrack {
  constructor(name, times, values) {
    this.name = name;
    this.times = times instanceof Float32Array ? times : new Float32Array(times);
    this.values = values instanceof Float32Array ? values : new Float32Array(values);
    this.valueSize = 4;
    this.type = 'quaternion';
  }
}

export class VectorKeyframeTrack {
  constructor(name, times, values) {
    this.name = name;
    this.times = times instanceof Float32Array ? times : new Float32Array(times);
    this.values = values instanceof Float32Array ? values : new Float32Array(values);
    this.valueSize = 3;
    this.type = 'vector';
  }
}

export class AnimationClip {
  clone() {
    return new AnimationClip(this.name, this.duration, this.tracks.map(
      track => new track.constructor(track.name, track.times.slice(), track.values.slice())
    ));
  }

  constructor(name = 'clip', duration = -1, tracks = []) {
    this.name = name;
    this.tracks = tracks;
    if (duration >= 0) {
      this.duration = duration;
    } else {
      let maxT = 0;
      for (const tr of tracks) {
        if (tr.times?.length) {
          const last = tr.times[tr.times.length - 1];
          if (last > maxT) maxT = last;
        }
      }
      this.duration = maxT;
    }
  }
}

class AnimationAction {
  constructor(mixer, clip) {
    this._mixer = mixer;
    this._clip = clip;
    this.time = 0;
    this.timeScale = 1;
    this.weight = 1;
    this.paused = false;
    this.enabled = false;
    this.loop = LoopRepeat;
  }
  play() {
    this.enabled = true;
    this.paused = false;
    this._mixer._activeActions.add(this);
    return this;
  }
  stop() {
    this.enabled = false;
    this.time = 0;
    this._mixer._activeActions.delete(this);
    return this;
  }
  reset() {
    this.time = 0;
    return this;
  }
  fadeIn() { return this; }
  fadeOut() { return this; }
  crossFadeTo(other) {
    this.stop();
    other?.play();
    return other;
  }
  setLoop(mode) { this.loop = mode; return this; }
  getClip() { return this._clip; }
}

export class AnimationMixer {
  constructor(root) {
    this._root = root;
    this._actions = new Map();
    this._activeActions = new Set();
    this._tmpQ0 = new Quaternion();
    this._tmpQ1 = new Quaternion();
  }

  clipAction(clip) {
    if (!clip) return null;
    let action = this._actions.get(clip);
    if (!action) {
      action = new AnimationAction(this, clip);
      this._actions.set(clip, action);
    }
    return action;
  }

  stopAllAction() {
    for (const a of this._activeActions) a.enabled = false;
    this._activeActions.clear();
  }

  update(dt) {
    if (!dt || !this._root) return;
    for (const action of this._activeActions) {
      if (!action.enabled || action.paused) continue;
      const clip = action._clip;
      const dur = Math.max(0.0001, clip.duration || 1);
      action.time += dt * action.timeScale;
      if (action.loop === LoopRepeat) {
        action.time = ((action.time % dur) + dur) % dur;
      } else {
        action.time = Math.min(dur, Math.max(0, action.time));
      }
      this._applyClip(clip, action.time);
    }
  }

  _applyClip(clip, t) {
    for (const tr of clip.tracks || []) {
      const dot = tr.name.lastIndexOf('.');
      if (dot <= 0) continue;
      const nodeName = tr.name.slice(0, dot);
      const prop = tr.name.slice(dot + 1);
      const node = this._root.getObjectByName(nodeName);
      if (!node || !tr.times?.length) continue;

      const times = tr.times;
      const values = tr.values;
      let i1 = 0;
      while (i1 < times.length && times[i1] < t) i1++;
      const i0 = Math.max(0, i1 - 1);
      i1 = Math.min(times.length - 1, i1);
      const span = Math.max(1e-6, times[i1] - times[i0]);
      const alpha = i0 === i1 ? 0 : MathUtils.clamp((t - times[i0]) / span, 0, 1);

      if (prop === 'quaternion' && tr.valueSize === 4) {
        this._tmpQ0.fromArray(values, i0 * 4);
        this._tmpQ1.fromArray(values, i1 * 4);
        node.quaternion.slerpQuaternions(this._tmpQ0, this._tmpQ1, alpha);
      } else if (prop === 'position' && tr.valueSize === 3) {
        node.position.set(
          MathUtils.lerp(values[i0 * 3], values[i1 * 3], alpha),
          MathUtils.lerp(values[i0 * 3 + 1], values[i1 * 3 + 1], alpha),
          MathUtils.lerp(values[i0 * 3 + 2], values[i1 * 3 + 2], alpha)
        );
      } else if (prop === 'scale' && tr.valueSize === 3) {
        node.scale.set(
          MathUtils.lerp(values[i0 * 3], values[i1 * 3], alpha),
          MathUtils.lerp(values[i0 * 3 + 1], values[i1 * 3 + 1], alpha),
          MathUtils.lerp(values[i0 * 3 + 2], values[i1 * 3 + 2], alpha)
        );
      }
    }
  }
}

export const SkeletonUtils = {
  clone(source, { cloneMaterials = false } = {}) {
    if (!source) return null;
    const sourceLookup = new Map();
    const cloneLookup = new Map();

    const cloneRecursive = (node) => {
      let c;
      if (node.isSkinnedMesh) {
        c = new SkinnedMesh(node.geometry, node.material);
        c.bindMatrix.copy(node.bindMatrix);
        c.bindMatrixInverse.copy(node.bindMatrixInverse);
      } else if (node.isBone) {
        c = new Bone();
      } else if (node.isLOD) {
        c = new LOD();
      } else if (node.isMesh) {
        c = new Mesh(node.geometry, node.material);
      } else if (node.isGroup) {
        c = new Group();
      } else {
        c = new Object3D();
      }
      if (cloneMaterials && c.isMesh && c.material) {
        c.material = Array.isArray(c.material) ? c.material.map(mat => mat.clone()) : c.material.clone();
      }
      c.name = node.name;
      c.position.copy(node.position);
      c.quaternion.copy(node.quaternion);
      c.scale.copy(node.scale);
      c.visible = node.visible;
      c.castShadow = node.castShadow;
      c.receiveShadow = node.receiveShadow;
      c.frustumCulled = node.frustumCulled;
      c.renderOrder = node.renderOrder;
      c.userData = { ...node.userData };

      sourceLookup.set(c, node);
      cloneLookup.set(node, c);

      if (node.isLOD) {
        for (const lv of node.levels || []) {
          if (lv?.object) {
            const lc = cloneRecursive(lv.object);
            c.addLevel(lc, lv.distance, lv.hysteresis || 0);
          }
        }
      } else {
        for (const ch of node.children || []) {
          c.add(cloneRecursive(ch));
        }
      }
      return c;
    };

    const clonedRoot = cloneRecursive(source);

    // Rebind cloned SkinnedMeshes to cloned bones
    clonedRoot.traverse((node) => {
      if (!node.isSkinnedMesh) return;
      const orig = sourceLookup.get(node);
      if (!orig?.skeleton?.bones) return;
      const newBones = orig.skeleton.bones.map((b) => cloneLookup.get(b) || b);
      const newInvs = orig.skeleton.boneInverses.map((m) => m.clone());
      node.bind(new Skeleton(newBones, newInvs, orig.skeleton._restPose), orig.bindMatrix);
    });

    return clonedRoot;
  },
};
