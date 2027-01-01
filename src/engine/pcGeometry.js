/**
 * PlayCanvas-backed Geometry & Procedural Primitives Layer.
 * Compiles BufferGeometry lazily to real `pc.Mesh` with `pc.VertexBuffer` / `pc.IndexBuffer`.
 */
import * as pc from 'playcanvas';
import { Box3, Vector3, Vector2 } from './pcMath.js';

let _nextGeoId = 1;

export class BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    this.isBufferAttribute = true;
    this.array = array;
    this.itemSize = itemSize;
    this.count = array ? Math.floor(array.length / itemSize) : 0;
    this.normalized = normalized;
    this.version = 0;
  }
  set needsUpdate(v) {
    if (v) this.version++;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  getW(i) { return this.array[i * this.itemSize + 3]; }
  setX(i, x) { this.array[i * this.itemSize] = x; return this; }
  setY(i, y) { this.array[i * this.itemSize + 1] = y; return this; }
  setZ(i, z) { this.array[i * this.itemSize + 2] = z; return this; }
  setW(i, w) { this.array[i * this.itemSize + 3] = w; return this; }
  setXY(i, x, y) {
    const o = i * this.itemSize;
    this.array[o] = x; this.array[o + 1] = y;
    return this;
  }
  setXYZ(i, x, y, z) {
    const o = i * this.itemSize;
    this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z;
    return this;
  }
  setXYZW(i, x, y, z, w) {
    const o = i * this.itemSize;
    this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z; this.array[o + 3] = w;
    return this;
  }
  clone() {
    const Ctor = this.array.constructor;
    return new BufferAttribute(new Ctor(this.array), this.itemSize, this.normalized);
  }
}

export class Float32BufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    const typed = array instanceof Float32Array ? array : new Float32Array(array);
    super(typed, itemSize, normalized);
  }
}

export class Uint16BufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    const typed = array instanceof Uint16Array ? array : new Uint16Array(array);
    super(typed, itemSize, normalized);
  }
}

export class Uint32BufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    const typed = array instanceof Uint32Array ? array : new Uint32Array(array);
    super(typed, itemSize, normalized);
  }
}

export class BufferGeometry {
  constructor() {
    this.isBufferGeometry = true;
    this.id = _nextGeoId++;
    this.attributes = {};
    this.morphAttributes = {};
    this.index = null;
    this.groups = [];
    this.boundingBox = null;
    this.boundingSphere = null;
    this.userData = {};
    this.drawMode = pc.PRIMITIVE_TRIANGLES;

    // Cache of compiled PlayCanvas meshes keyed by GraphicsDevice
    this._pcMeshes = new WeakMap();
    this._pcMeshList = new Set();
    this._version = 1;
    this._lastAttrVersions = {};
    this._lastIndexVersion = -1;
  }

  getAttribute(name) { return this.attributes[name]; }
  setAttribute(name, attr) {
    this.attributes[name] = attr;
    this._version++;
    return this;
  }
  deleteAttribute(name) {
    delete this.attributes[name];
    this._version++;
    return this;
  }

  setIndex(index) {
    if (Array.isArray(index)) {
      const maxIdx = index.reduce((m, v) => (v > m ? v : m), 0);
      this.index = maxIdx > 65535
        ? new Uint32BufferAttribute(index, 1)
        : new Uint16BufferAttribute(index, 1);
    } else {
      this.index = index;
    }
    this._version++;
    return this;
  }

  computeBoundingBox() {
    if (!this.boundingBox) this.boundingBox = new Box3();
    const pos = this.attributes.position;
    if (pos) this.boundingBox.setFromBufferAttribute(pos);
    else this.boundingBox.makeEmpty();
    return this.boundingBox;
  }

  computeBoundingSphere() {
    this.computeBoundingBox();
    const center = this.boundingBox.getCenter(new Vector3());
    const pos = this.attributes.position;
    let maxR2 = 0;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - center.x;
        const dy = pos.getY(i) - center.y;
        const dz = pos.getZ(i) - center.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxR2) maxR2 = d2;
      }
    }
    this.boundingSphere = { center, radius: Math.sqrt(maxR2) };
    return this.boundingSphere;
  }

  computeVertexNormals() {
    const pos = this.attributes.position;
    if (!pos) return this;
    const normals = new Float32Array(pos.count * 3);
    const pA = new Vector3(), pB = new Vector3(), pC = new Vector3();
    const ab = new Vector3(), cb = new Vector3();

    const addTri = (a, b, c) => {
      pA.fromBufferAttribute(pos, a);
      pB.fromBufferAttribute(pos, b);
      pC.fromBufferAttribute(pos, c);
      cb.subVectors(pC, pB);
      ab.subVectors(pA, pB);
      cb.cross(ab);
      normals[a * 3] += cb.x; normals[a * 3 + 1] += cb.y; normals[a * 3 + 2] += cb.z;
      normals[b * 3] += cb.x; normals[b * 3 + 1] += cb.y; normals[b * 3 + 2] += cb.z;
      normals[c * 3] += cb.x; normals[c * 3 + 1] += cb.y; normals[c * 3 + 2] += cb.z;
    };

    if (this.index) {
      for (let i = 0; i < this.index.count; i += 3) {
        addTri(this.index.getX(i), this.index.getX(i + 1), this.index.getX(i + 2));
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        addTri(i, i + 1, i + 2);
      }
    }

    for (let i = 0; i < pos.count; i++) {
      const x = normals[i * 3], y = normals[i * 3 + 1], z = normals[i * 3 + 2];
      const len = Math.hypot(x, y, z);
      if (len > 1e-8) {
        normals[i * 3] = x / len;
        normals[i * 3 + 1] = y / len;
        normals[i * 3 + 2] = z / len;
      } else {
        normals[i * 3 + 1] = 1;
      }
    }
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    return this;
  }

  translate(x, y, z) {
    const pos = this.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        pos.setXYZ(i, pos.getX(i) + x, pos.getY(i) + y, pos.getZ(i) + z);
      }
      pos.needsUpdate = true;
    }
    this._version++;
    return this;
  }

  scale(x, y, z) {
    const pos = this.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        pos.setXYZ(i, pos.getX(i) * x, pos.getY(i) * y, pos.getZ(i) * z);
      }
      pos.needsUpdate = true;
    }
    if (this.attributes.normal) {
      const nrm = this.attributes.normal;
      for (let i = 0; i < nrm.count; i++) {
        const nx = nrm.getX(i) / (x || 1);
        const ny = nrm.getY(i) / (y || 1);
        const nz = nrm.getZ(i) / (z || 1);
        const l = Math.hypot(nx, ny, nz) || 1;
        nrm.setXYZ(i, nx / l, ny / l, nz / l);
      }
      nrm.needsUpdate = true;
    }
    this._version++;
    return this;
  }

  rotateX(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const rot = (attr) => {
      if (!attr) return;
      for (let i = 0; i < attr.count; i++) {
        const y = attr.getY(i), z = attr.getZ(i);
        attr.setYZ ? attr.setYZ(i, y * c - z * s, y * s + z * c) : attr.setXYZ(i, attr.getX(i), y * c - z * s, y * s + z * c);
      }
      attr.needsUpdate = true;
    };
    rot(this.attributes.position);
    rot(this.attributes.normal);
    this._version++;
    return this;
  }

  rotateY(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const rot = (attr) => {
      if (!attr) return;
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i), z = attr.getZ(i);
        attr.setXYZ(i, x * c + z * s, attr.getY(i), -x * s + z * c);
      }
      attr.needsUpdate = true;
    };
    rot(this.attributes.position);
    rot(this.attributes.normal);
    this._version++;
    return this;
  }

  rotateZ(angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const rot = (attr) => {
      if (!attr) return;
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i), y = attr.getY(i);
        attr.setXYZ(i, x * c - y * s, x * s + y * c, attr.getZ(i));
      }
      attr.needsUpdate = true;
    };
    rot(this.attributes.position);
    rot(this.attributes.normal);
    this._version++;
    return this;
  }

  applyMatrix4(m) {
    const pos = this.attributes.position;
    if (pos) {
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      pos.needsUpdate = true;
    }
    const nrm = this.attributes.normal;
    if (nrm) {
      const v = new Vector3();
      for (let i = 0; i < nrm.count; i++) {
        v.fromBufferAttribute(nrm, i).transformDirection(m);
        nrm.setXYZ(i, v.x, v.y, v.z);
      }
      nrm.needsUpdate = true;
    }
    this._version++;
    return this;
  }

  center() {
    this.computeBoundingBox();
    const c = this.boundingBox.getCenter(new Vector3()).negate();
    return this.translate(c.x, c.y, c.z);
  }

  toNonIndexed() {
    if (!this.index) return this.clone();
    const out = new BufferGeometry();
    const idx = this.index;
    for (const [name, attr] of Object.entries(this.attributes)) {
      const Ctor = attr.array.constructor;
      const dst = new Ctor(idx.count * attr.itemSize);
      for (let i = 0; i < idx.count; i++) {
        const si = idx.getX(i) * attr.itemSize;
        const di = i * attr.itemSize;
        for (let k = 0; k < attr.itemSize; k++) dst[di + k] = attr.array[si + k];
      }
      out.setAttribute(name, new BufferAttribute(dst, attr.itemSize, attr.normalized));
    }
    return out;
  }

  clone() {
    const g = new BufferGeometry();
    for (const [k, v] of Object.entries(this.attributes)) {
      g.setAttribute(k, v.clone());
    }
    if (this.index) g.setIndex(this.index.clone());
    g.drawMode = this.drawMode;
    g.userData = { ...this.userData };
    return g;
  }

  dispose() {
    for (const mesh of this._pcMeshList) {
      try {
        mesh.vertexBuffer?.destroy();
        if (mesh.indexBuffer) {
          for (const ib of mesh.indexBuffer) ib?.destroy?.();
        }
      } catch {
        // ignore double-dispose errors
      }
    }
    this._pcMeshList.clear();
    this._pcMeshes = new WeakMap();
  }

  /**
   * Builds or incrementally updates a real PlayCanvas `pc.Mesh` on `device`.
   */
  getPlayCanvasMesh(device, opts = {}) {
    const posAttr = this.attributes.position;
    if (!posAttr || posAttr.count === 0) return null;

    const primitiveType = opts.primitiveType ?? this.drawMode ?? pc.PRIMITIVE_TRIANGLES;
    let entry = this._pcMeshes.get(device);

    const colAttr = this.attributes.color;
    const uvAttr = this.attributes.uv;
    const nrmAttr = this.attributes.normal;
    const indexAttr = this.index;
    const customAT = this.attributes.aT;
    const customASide = this.attributes.aSide;

    // Compare the layout directly. A shared mesh may be requested hundreds of
    // times per frame. Attribute replacements can start at the same version.
    if (entry && entry.count === posAttr.count && entry.primitiveType === primitiveType &&
        entry.normal === Boolean(nrmAttr) && entry.uv === Boolean(uvAttr) &&
        entry.colorSize === (colAttr?.itemSize ?? 0) && entry.indices === (indexAttr?.count ?? 0) &&
        entry.ribbon === Boolean(customAT) && entry.side === Boolean(customASide)) {
      const mesh = entry.mesh;
      const dirtyPos = entry.posAttr !== posAttr || entry.posVer !== posAttr.version;
      const dirtyNrm = nrmAttr && (entry.nrmAttr !== nrmAttr || entry.nrmVer !== nrmAttr.version);
      const dirtyUv = uvAttr && (entry.uvAttr !== uvAttr || entry.uvVer !== uvAttr.version);
      const dirtyCol = colAttr && (entry.colAttr !== colAttr || entry.colVer !== colAttr.version);
      const dirtyIdx = indexAttr && (entry.indexAttr !== indexAttr || entry.idxVer !== indexAttr.version);
      const dirtyRibbon = customAT && (entry.customAT !== customAT || entry.aTVer !== customAT.version ||
        entry.customASide !== customASide || entry.sideVer !== customASide?.version);

      if (!dirtyPos && !dirtyNrm && !dirtyUv && !dirtyCol && !dirtyIdx && !dirtyRibbon) {
        return mesh;
      }

      if (dirtyPos && !opts.overridePositions) {
        mesh.setPositions(posAttr.array);
        entry.posAttr = posAttr;
        entry.posVer = posAttr.version;
      }
      if (dirtyNrm) {
        mesh.setNormals(nrmAttr.array);
        entry.nrmAttr = nrmAttr;
        entry.nrmVer = nrmAttr.version;
      }
      if (dirtyUv) {
        mesh.setUvs(0, uvAttr.array);
        entry.uvAttr = uvAttr;
        entry.uvVer = uvAttr.version;
      }
      if (dirtyCol) {
        mesh.setColors32(_toColors32(colAttr, posAttr.count));
        entry.colAttr = colAttr;
        entry.colVer = colAttr.version;
      }
      if (dirtyIdx) {
        mesh.setIndices(indexAttr.array);
        entry.indexAttr = indexAttr;
        entry.idxVer = indexAttr.version;
      }
      if (dirtyRibbon) {
        mesh.setUvs(1, _packRibbonUv1(customAT, customASide, posAttr.count));
        entry.customAT = customAT;
        entry.aTVer = customAT.version;
        entry.customASide = customASide;
        entry.sideVer = customASide?.version;
      }
      mesh.update(primitiveType, true);
      return mesh;
    }

    // Adding and undoing paint changes the vertex layout. Only reclaim old
    // layouts after all instances have switched away from their buffers.
    for (const old of this._pcMeshList) {
      if (old.device === device && old.refCount === 0) {
        old.destroy();
        this._pcMeshList.delete(old);
      }
    }

    // Build fresh PlayCanvas Mesh
    const positions = opts.overridePositions || posAttr.array;
    const mesh = new pc.Mesh(device);
    mesh.setPositions(positions);

    if (nrmAttr && nrmAttr.count === posAttr.count) {
      mesh.setNormals(nrmAttr.array);
    } else if (primitiveType === pc.PRIMITIVE_TRIANGLES && posAttr.count >= 3) {
      mesh.setNormals(pc.calculateNormals(positions, indexAttr ? indexAttr.array : undefined));
    }

    if (uvAttr && uvAttr.count === posAttr.count) {
      mesh.setUvs(0, uvAttr.array);
    }

    if (colAttr && colAttr.count === posAttr.count) {
      mesh.setColors32(_toColors32(colAttr, posAttr.count));
    }

    // Pack custom ribbon attributes (`aT`, `aSide`) into TEXCOORD1 for PlayCanvas shaders
    if (customAT && customAT.count === posAttr.count) {
      mesh.setUvs(1, _packRibbonUv1(customAT, customASide, posAttr.count));
    }

    if (indexAttr && indexAttr.count > 0 && primitiveType === pc.PRIMITIVE_TRIANGLES) {
      mesh.setIndices(indexAttr.array);
    } else if (primitiveType === pc.PRIMITIVE_LINES && indexAttr && indexAttr.count > 0) {
      mesh.setIndices(indexAttr.array);
    }

    mesh.update(primitiveType, true);

    entry = {
      mesh,
      count: posAttr.count,
      primitiveType,
      normal: Boolean(nrmAttr),
      uv: Boolean(uvAttr),
      colorSize: colAttr?.itemSize ?? 0,
      indices: indexAttr?.count ?? 0,
      ribbon: Boolean(customAT),
      side: Boolean(customASide),
      posAttr, nrmAttr, uvAttr, colAttr, indexAttr, customAT, customASide,
      sideVer: customASide?.version,
      posVer: posAttr.version,
      nrmVer: nrmAttr ? nrmAttr.version : -1,
      uvVer: uvAttr ? uvAttr.version : -1,
      colVer: colAttr ? colAttr.version : -1,
      idxVer: indexAttr ? indexAttr.version : -1,
      aTVer: customAT ? customAT.version : -1,
    };
    this._pcMeshes.set(device, entry);
    this._pcMeshList.add(mesh);
    return mesh;
  }
}

function _toColors32(colAttr, count) {
  const out = new Uint8Array(count * 4);
  const scale = colAttr.normalized && !(colAttr.array instanceof Float32Array) ? 1 : 255;
  for (let i = 0; i < count; i++) {
    const r = colAttr.getX(i) * scale;
    const g = colAttr.getY(i) * scale;
    const b = colAttr.getZ(i) * scale;
    const a = colAttr.itemSize >= 4 ? colAttr.getW(i) * scale : 255;
    out[i * 4] = Math.max(0, Math.min(255, Math.round(r)));
    out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
    out[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(a)));
  }
  return out;
}

function _packRibbonUv1(aT, aSide, count) {
  const uv1 = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uv1[i * 2] = aT ? aT.getX(i) : 0;
    uv1[i * 2 + 1] = aSide ? aSide.getX(i) : 0;
  }
  return uv1;
}

// ---------------------------------------------------------------------------
// Procedural Geometry Builders (right-handed Y-up, CCW winding)
// ---------------------------------------------------------------------------

export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1, ws = 1, hs = 1, ds = 1) {
    super();
    const indices = [];
    const vertices = [];
    const normals = [];
    const uvs = [];
    let numberOfVertices = 0;

    const buildPlane = (u, v, w, udir, vdir, widthP, heightP, depthP, gridX, gridY) => {
      const segW = widthP / gridX;
      const segH = heightP / gridY;
      const widthHalf = widthP / 2;
      const heightHalf = heightP / 2;
      const depthHalf = depthP / 2;
      const gridX1 = gridX + 1;
      const gridY1 = gridY + 1;
      let vertexCounter = 0;
      const vec = { x: 0, y: 0, z: 0 };

      for (let iy = 0; iy < gridY1; iy++) {
        const y = iy * segH - heightHalf;
        for (let ix = 0; ix < gridX1; ix++) {
          const x = ix * segW - widthHalf;
          vec[u] = x * udir;
          vec[v] = y * vdir;
          vec[w] = depthHalf;
          vertices.push(vec.x, vec.y, vec.z);
          vec[u] = 0; vec[v] = 0; vec[w] = depthP > 0 ? 1 : -1;
          normals.push(vec.x, vec.y, vec.z);
          uvs.push(ix / gridX, 1 - iy / gridY);
          vertexCounter++;
        }
      }
      for (let iy = 0; iy < gridY; iy++) {
        for (let ix = 0; ix < gridX; ix++) {
          const a = numberOfVertices + ix + gridX1 * iy;
          const b = numberOfVertices + ix + gridX1 * (iy + 1);
          const c = numberOfVertices + (ix + 1) + gridX1 * (iy + 1);
          const d = numberOfVertices + (ix + 1) + gridX1 * iy;
          indices.push(a, b, d, b, c, d);
        }
      }
      numberOfVertices += vertexCounter;
    };

    buildPlane('z', 'y', 'x', -1, -1, depth, height, width, ds, hs);
    buildPlane('z', 'y', 'x', 1, -1, depth, height, -width, ds, hs);
    buildPlane('x', 'z', 'y', 1, 1, width, depth, height, ws, ds);
    buildPlane('x', 'z', 'y', 1, -1, width, depth, -height, ws, ds);
    buildPlane('x', 'y', 'z', 1, -1, width, height, depth, ws, hs);
    buildPlane('x', 'y', 'z', -1, -1, width, height, -depth, ws, hs);

    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super();
    const wHalf = width / 2;
    const hHalf = height / 2;
    const gx = Math.max(1, Math.floor(widthSegments));
    const gy = Math.max(1, Math.floor(heightSegments));
    const gx1 = gx + 1;
    const gy1 = gy + 1;
    const segW = width / gx;
    const segH = height / gy;

    const vertices = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let iy = 0; iy < gy1; iy++) {
      const y = iy * segH - hHalf;
      for (let ix = 0; ix < gx1; ix++) {
        const x = ix * segW - wHalf;
        vertices.push(x, -y, 0);
        normals.push(0, 0, 1);
        uvs.push(ix / gx, 1 - iy / gy);
      }
    }
    for (let iy = 0; iy < gy; iy++) {
      for (let ix = 0; ix < gx; ix++) {
        const a = ix + gx1 * iy;
        const b = ix + gx1 * (iy + 1);
        const c = ix + 1 + gx1 * (iy + 1);
        const d = ix + 1 + gx1 * iy;
        indices.push(a, b, d, b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class CircleGeometry extends BufferGeometry {
  constructor(radius = 1, segments = 32, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    segments = Math.max(3, Math.floor(segments));
    const vertices = [0, 0, 0];
    const normals = [0, 0, 1];
    const uvs = [0.5, 0.5];
    const indices = [];
    for (let s = 0; s <= segments; s++) {
      const theta = thetaStart + (s / segments) * thetaLength;
      const x = radius * Math.cos(theta);
      const y = radius * Math.sin(theta);
      vertices.push(x, y, 0);
      normals.push(0, 0, 1);
      uvs.push((x / radius + 1) / 2, (y / radius + 1) / 2);
    }
    for (let i = 1; i <= segments; i++) {
      indices.push(i, i + 1, 0);
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class RingGeometry extends BufferGeometry {
  constructor(innerRadius = 0.5, outerRadius = 1, thetaSegments = 32, phiSegments = 1, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    thetaSegments = Math.max(3, Math.floor(thetaSegments));
    phiSegments = Math.max(1, Math.floor(phiSegments));
    const vertices = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    let radius = innerRadius;
    const radiusStep = (outerRadius - innerRadius) / phiSegments;
    for (let j = 0; j <= phiSegments; j++) {
      for (let i = 0; i <= thetaSegments; i++) {
        const segment = thetaStart + (i / thetaSegments) * thetaLength;
        const x = radius * Math.cos(segment);
        const y = radius * Math.sin(segment);
        vertices.push(x, y, 0);
        normals.push(0, 0, 1);
        const d = outerRadius || 1;
        uvs.push((x / d + 1) / 2, (y / d + 1) / 2);
      }
      radius += radiusStep;
    }
    for (let j = 0; j < phiSegments; j++) {
      const thetaSegmentLevel = j * (thetaSegments + 1);
      for (let i = 0; i < thetaSegments; i++) {
        const s = i + thetaSegmentLevel;
        const a = s;
        const b = s + thetaSegments + 1;
        const c = s + thetaSegments + 2;
        const d = s + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class CylinderGeometry extends BufferGeometry {
  constructor(
    radiusTop = 1,
    radiusBottom = 1,
    height = 1,
    radialSegments = 32,
    heightSegments = 1,
    openEnded = false,
    thetaStart = 0,
    thetaLength = Math.PI * 2
  ) {
    super();
    radialSegments = Math.max(3, Math.floor(radialSegments));
    heightSegments = Math.max(1, Math.floor(heightSegments));
    const indices = [];
    const vertices = [];
    const normals = [];
    const uvs = [];
    let index = 0;
    const halfHeight = height / 2;

    // Torso
    const indexArray = [];
    const slope = (radiusBottom - radiusTop) / (height || 1);
    for (let y = 0; y <= heightSegments; y++) {
      const row = [];
      const v = y / heightSegments;
      const radius = v * (radiusBottom - radiusTop) + radiusTop;
      for (let x = 0; x <= radialSegments; x++) {
        const u = x / radialSegments;
        const theta = u * thetaLength + thetaStart;
        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);
        vertices.push(radius * sinTheta, -v * height + halfHeight, radius * cosTheta);
        const nl = Math.hypot(sinTheta, slope, cosTheta) || 1;
        normals.push(sinTheta / nl, slope / nl, cosTheta / nl);
        uvs.push(u, 1 - v);
        row.push(index++);
      }
      indexArray.push(row);
    }
    for (let x = 0; x < radialSegments; x++) {
      for (let y = 0; y < heightSegments; y++) {
        const a = indexArray[y][x];
        const b = indexArray[y + 1][x];
        const c = indexArray[y + 1][x + 1];
        const d = indexArray[y][x + 1];
        indices.push(a, b, d, b, c, d);
      }
    }

    const generateCap = (top) => {
      const centerStart = index;
      const radius = top ? radiusTop : radiusBottom;
      if (radius <= 0) return;
      const sign = top ? 1 : -1;
      for (let x = 1; x <= radialSegments; x++) {
        vertices.push(0, halfHeight * sign, 0);
        normals.push(0, sign, 0);
        uvs.push(0.5, 0.5);
        index++;
      }
      const capStart = index;
      for (let x = 0; x <= radialSegments; x++) {
        const u = x / radialSegments;
        const theta = u * thetaLength + thetaStart;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        vertices.push(radius * sinT, halfHeight * sign, radius * cosT);
        normals.push(0, sign, 0);
        uvs.push(cosT * 0.5 + 0.5, sinT * 0.5 * sign + 0.5);
        index++;
      }
      for (let x = 0; x < radialSegments; x++) {
        const c = centerStart + x;
        const i = capStart + x;
        if (top) indices.push(i, i + 1, c);
        else indices.push(i + 1, i, c);
      }
    };

    if (!openEnded) {
      if (radiusTop > 0) generateCap(true);
      if (radiusBottom > 0) generateCap(false);
    }

    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class ConeGeometry extends CylinderGeometry {
  constructor(radius = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
    super(0, radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength);
  }
}

export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, widthSegments = 32, heightSegments = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
    super();
    widthSegments = Math.max(3, Math.floor(widthSegments));
    heightSegments = Math.max(2, Math.floor(heightSegments));
    const thetaEnd = Math.min(thetaStart + thetaLength, Math.PI);
    const vertices = [];
    const normals = [];
    const uvs = [];
    const grid = [];
    let index = 0;

    for (let iy = 0; iy <= heightSegments; iy++) {
      const row = [];
      const v = iy / heightSegments;
      for (let ix = 0; ix <= widthSegments; ix++) {
        const u = ix / widthSegments;
        const phi = phiStart + u * phiLength;
        const theta = thetaStart + v * thetaLength;
        const x = -radius * Math.cos(phi) * Math.sin(theta);
        const y = radius * Math.cos(theta);
        const z = radius * Math.sin(phi) * Math.sin(theta);
        vertices.push(x, y, z);
        const len = Math.hypot(x, y, z) || 1;
        normals.push(x / len, y / len, z / len);
        uvs.push(u, 1 - v);
        row.push(index++);
      }
      grid.push(row);
    }

    const indices = [];
    for (let iy = 0; iy < heightSegments; iy++) {
      for (let ix = 0; ix < widthSegments; ix++) {
        const a = grid[iy][ix + 1];
        const b = grid[iy][ix];
        const c = grid[iy + 1][ix];
        const d = grid[iy + 1][ix + 1];
        if (iy !== 0 || thetaStart > 0) indices.push(a, b, d);
        if (iy !== heightSegments - 1 || thetaEnd < Math.PI) indices.push(b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 48, arc = Math.PI * 2) {
    super();
    const indices = [];
    const vertices = [];
    const normals = [];
    const uvs = [];
    for (let j = 0; j <= radialSegments; j++) {
      for (let i = 0; i <= tubularSegments; i++) {
        const u = (i / tubularSegments) * arc;
        const v = (j / radialSegments) * Math.PI * 2;
        const x = (radius + tube * Math.cos(v)) * Math.cos(u);
        const y = (radius + tube * Math.cos(v)) * Math.sin(u);
        const z = tube * Math.sin(v);
        vertices.push(x, y, z);
        const cx = radius * Math.cos(u);
        const cy = radius * Math.sin(u);
        const nx = x - cx, ny = y - cy, nz = z;
        const nl = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / nl, ny / nl, nz / nl);
        uvs.push(i / tubularSegments, j / radialSegments);
      }
    }
    for (let j = 1; j <= radialSegments; j++) {
      for (let i = 1; i <= tubularSegments; i++) {
        const a = (tubularSegments + 1) * j + i - 1;
        const b = (tubularSegments + 1) * (j - 1) + i - 1;
        const c = (tubularSegments + 1) * (j - 1) + i;
        const d = (tubularSegments + 1) * j + i;
        indices.push(a, b, d, b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

function buildPolyhedron(baseVerts, baseIndices, radius = 1) {
  const geo = new BufferGeometry();
  const positions = [];
  const uvs = [];
  for (let i = 0; i < baseIndices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const vi = baseIndices[i + k] * 3;
      const x = baseVerts[vi], y = baseVerts[vi + 1], z = baseVerts[vi + 2];
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len, ny = y / len, nz = z / len;
      positions.push(nx * radius, ny * radius, nz * radius);
      uvs.push(Math.atan2(nx, nz) / (Math.PI * 2) + 0.5, ny * 0.5 + 0.5);
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export class OctahedronGeometry extends BufferGeometry {
  constructor(radius = 1) {
    super();
    const v = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
    const idx = [
      0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2,
      1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2,
    ];
    const g = buildPolyhedron(v, idx, radius);
    this.attributes = g.attributes;
    this.computeVertexNormals();
  }
}

export class DodecahedronGeometry extends BufferGeometry {
  constructor(radius = 1) {
    super();
    const t = (1 + Math.sqrt(5)) / 2;
    const r = 1 / t;
    const v = [
      -1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1,
      1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1,
      0, -r, -t, 0, -r, t, 0, r, -t, 0, r, t,
      -r, -t, 0, -r, t, 0, r, -t, 0, r, t, 0,
      -t, 0, -r, t, 0, -r, -t, 0, r, t, 0, r,
    ];
    const faces = [
      3, 11, 7, 3, 7, 15, 3, 15, 13,
      7, 19, 17, 7, 17, 6, 7, 6, 15,
      17, 4, 8, 17, 8, 10, 17, 10, 6,
      8, 0, 16, 8, 16, 2, 8, 2, 10,
      0, 12, 1, 0, 1, 18, 0, 18, 16,
      6, 10, 2, 6, 2, 13, 6, 13, 15,
      2, 16, 18, 2, 18, 3, 2, 3, 13,
      18, 1, 9, 18, 9, 11, 18, 11, 3,
      4, 14, 12, 4, 12, 0, 4, 0, 8,
      11, 9, 5, 11, 5, 19, 11, 19, 7,
      19, 5, 14, 19, 14, 4, 19, 4, 17,
      1, 12, 14, 1, 14, 5, 1, 5, 9,
    ];
    const g = buildPolyhedron(v, faces, radius);
    this.attributes = g.attributes;
    this.computeVertexNormals();
  }
}

export class TubeGeometry extends BufferGeometry {
  constructor(curve, tubularSegments = 32, radius = 0.2, radialSegments = 8, closed = false) {
    super();
    const vertices = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const pts = [];
    for (let i = 0; i <= tubularSegments; i++) {
      pts.push(curve.getPoint(i / tubularSegments));
    }

    const tangent = new Vector3();
    const normal = new Vector3();
    const binormal = new Vector3();
    const up = new Vector3(0, 1, 0);

    for (let i = 0; i <= tubularSegments; i++) {
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(tubularSegments, i + 1)];
      tangent.subVectors(pNext, pPrev).normalize();
      if (Math.abs(tangent.dot(up)) > 0.95) normal.set(1, 0, 0);
      else normal.crossVectors(tangent, up).normalize();
      binormal.crossVectors(tangent, normal).normalize();
      normal.crossVectors(binormal, tangent).normalize();

      const p = pts[i];
      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const sin = Math.sin(v), cos = -Math.cos(v);
        const nx = cos * normal.x + sin * binormal.x;
        const ny = cos * normal.y + sin * binormal.y;
        const nz = cos * normal.z + sin * binormal.z;
        vertices.push(p.x + radius * nx, p.y + radius * ny, p.z + radius * nz);
        normals.push(nx, ny, nz);
        uvs.push(i / tubularSegments, j / radialSegments);
      }
    }

    const stride = radialSegments + 1;
    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + j + 1;
        const d = i * stride + j + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }
}

// ---------------------------------------------------------------------------
// PlayCanvas-native Geometry Utilities (replacing Three.js addons)
// ---------------------------------------------------------------------------

export const BufferGeometryUtils = {
  mergeVertices(geometry, tolerance = 1e-4) {
    const pos = geometry.attributes.position;
    if (!pos) return geometry.clone();
    const invTol = 1 / Math.max(1e-7, tolerance);
    const map = new Map();
    const remap = new Uint32Array(pos.count);
    const newVerts = [];
    const attrNames = Object.keys(geometry.attributes);
    const accum = {};
    for (const k of attrNames) accum[k] = [];

    for (let i = 0; i < pos.count; i++) {
      const kx = Math.round(pos.getX(i) * invTol);
      const ky = Math.round(pos.getY(i) * invTol);
      const kz = Math.round(pos.getZ(i) * invTol);
      const key = `${kx},${ky},${kz}`;
      let ni = map.get(key);
      if (ni === undefined) {
        ni = newVerts.length;
        map.set(key, ni);
        newVerts.push(i);
        for (const k of attrNames) {
          const a = geometry.attributes[k];
          for (let c = 0; c < a.itemSize; c++) accum[k].push(a.array[i * a.itemSize + c]);
        }
      }
      remap[i] = ni;
    }

    const out = new BufferGeometry();
    for (const k of attrNames) {
      const a = geometry.attributes[k];
      out.setAttribute(k, new Float32BufferAttribute(accum[k], a.itemSize));
    }
    const idx = geometry.index;
    const triIndices = [];
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const a = remap[idx ? idx.getX(i) : i];
      const b = remap[idx ? idx.getX(i + 1) : i + 1];
      const c = remap[idx ? idx.getX(i + 2) : i + 2];
      if (a !== b && b !== c && a !== c) triIndices.push(a, b, c);
    }
    out.setIndex(triIndices);
    if (!out.attributes.normal) out.computeVertexNormals();
    return out;
  },
};

export class SimplifyModifier {
  modify(geometry, removeCount) {
    const pos = geometry.attributes.position;
    if (!pos || removeCount <= 0) return geometry.clone();
    const targetVerts = Math.max(8, pos.count - removeCount);
    const ratio = targetVerts / Math.max(1, pos.count);
    const bb = geometry.computeBoundingBox();
    const size = bb.getSize(new Vector3());
    const span = Math.max(1e-4, size.x, size.y, size.z);
    const gridRes = Math.max(3, Math.min(40, Math.round(Math.cbrt(targetVerts * 1.4))));
    const cell = span / gridRes;

    const map = new Map();
    const remap = new Uint32Array(pos.count);
    const clusters = [];
    const uv = geometry.attributes.uv;
    const col = geometry.attributes.color;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const key = `${Math.floor((x - bb.min.x) / cell)},${Math.floor((y - bb.min.y) / cell)},${Math.floor((z - bb.min.z) / cell)}`;
      let c = map.get(key);
      if (!c) {
        c = {
          idx: clusters.length, n: 0, x: 0, y: 0, z: 0,
          u: 0, v: 0, r: 0, g: 0, b: 0,
        };
        map.set(key, c);
        clusters.push(c);
      }
      c.x += x; c.y += y; c.z += z; c.n++;
      if (uv) { c.u += uv.getX(i); c.v += uv.getY(i); }
      if (col) { c.r += col.getX(i); c.g += col.getY(i); c.b += col.getZ(i); }
      remap[i] = c.idx;
    }

    const outPos = new Float32Array(clusters.length * 3);
    const outUv = uv ? new Float32Array(clusters.length * 2) : null;
    const outCol = col ? new Float32Array(clusters.length * 3) : null;
    for (const c of clusters) {
      outPos[c.idx * 3] = c.x / c.n;
      outPos[c.idx * 3 + 1] = c.y / c.n;
      outPos[c.idx * 3 + 2] = c.z / c.n;
      if (outUv) { outUv[c.idx * 2] = c.u / c.n; outUv[c.idx * 2 + 1] = c.v / c.n; }
      if (outCol) { outCol[c.idx * 3] = c.r / c.n; outCol[c.idx * 3 + 1] = c.g / c.n; outCol[c.idx * 3 + 2] = c.b / c.n; }
    }

    const srcIdx = geometry.index;
    const triCount = srcIdx ? Math.floor(srcIdx.count / 3) : Math.floor(pos.count / 3);
    const outIdx = [];
    for (let t = 0; t < triCount; t++) {
      const a = remap[srcIdx ? srcIdx.getX(t * 3) : t * 3];
      const b = remap[srcIdx ? srcIdx.getX(t * 3 + 1) : t * 3 + 1];
      const c = remap[srcIdx ? srcIdx.getX(t * 3 + 2) : t * 3 + 2];
      if (a !== b && b !== c && a !== c) outIdx.push(a, b, c);
    }

    if (outIdx.length < 12 || ratio > 0.96) return geometry.clone();
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(outPos, 3));
    if (outUv) out.setAttribute('uv', new Float32BufferAttribute(outUv, 2));
    if (outCol) out.setAttribute('color', new Float32BufferAttribute(outCol, 3));
    out.setIndex(outIdx);
    out.computeVertexNormals();
    return out;
  }
}

export { Vector2 };
