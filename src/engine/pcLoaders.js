/**
 * PlayCanvas-layer Asset Loaders, GLB 2.0 Exporter, OrbitControls & Viewport Helpers.
 */
import { Vector3, Quaternion, Matrix4, Color, Box3, MathUtils } from './pcMath.js';
import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute } from './pcGeometry.js';
import {
  Texture,
  MeshStandardMaterial,
  LineBasicMaterial,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
  NoColorSpace,
} from './pcMaterials.js';
import {
  Group,
  Mesh,
  SkinnedMesh,
  Bone,
  Skeleton,
  LineSegments,
  AnimationClip,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
} from './pcSceneGraph.js';

// ---------------------------------------------------------------------------
// OrbitControls (smooth damping, orbit, pan, zoom, touch support)
// ---------------------------------------------------------------------------
export class OrbitControls {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.enabled = true;
    this.enableDamping = true;
    this.dampingFactor = 0.08;
    this.minDistance = 0.3;
    this.maxDistance = 500;
    this.maxPolarAngle = Math.PI * 0.495;
    this.minPolarAngle = 0.05;
    this.target = new Vector3(0, 0.9, 0);

    this._spherical = { radius: 4, theta: 0.6, phi: 1.15 };
    this._targetGoal = this.target.clone();
    this._goalSpherical = { ...this._spherical };
    this._mode = null; // 'orbit' | 'pan'
    this._lastX = 0;
    this._lastY = 0;
    this.syncFromCamera();

    this._onPointerDown = (e) => {
      if (!this.enabled) return;
      if (e.button === 2 || e.shiftKey) this._mode = 'pan';
      else if (e.button === 0) this._mode = 'orbit';
      else return;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      domElement.setPointerCapture?.(e.pointerId);
    };

    this._onPointerMove = (e) => {
      if (!this.enabled || !this._mode) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;

      if (this._mode === 'orbit') {
        this._goalSpherical.theta -= dx * 0.0075;
        this._goalSpherical.phi = MathUtils.clamp(
          this._goalSpherical.phi - dy * 0.0075,
          this.minPolarAngle,
          this.maxPolarAngle
        );
      } else if (this._mode === 'pan') {
        const panScale = this._goalSpherical.radius * 0.0016;
        const forward = new Vector3().subVectors(this._targetGoal, this.camera.position).normalize();
        const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
        const up = new Vector3().crossVectors(right, forward).normalize();
        this._targetGoal.addScaledVector(right, -dx * panScale);
        this._targetGoal.addScaledVector(up, dy * panScale);
      }
    };

    this._onPointerUp = (e) => {
      this._mode = null;
      domElement.releasePointerCapture?.(e.pointerId);
    };

    this._onWheel = (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.1 : 0.91;
      this._goalSpherical.radius = MathUtils.clamp(
        this._goalSpherical.radius * factor,
        this.minDistance,
        this.maxDistance
      );
    };

    this._onContextMenu = (e) => e.preventDefault();

    domElement.addEventListener('pointerdown', this._onPointerDown);
    domElement.addEventListener('pointermove', this._onPointerMove);
    domElement.addEventListener('pointerup', this._onPointerUp);
    domElement.addEventListener('pointercancel', this._onPointerUp);
    domElement.addEventListener('wheel', this._onWheel, { passive: false });
    domElement.addEventListener('contextmenu', this._onContextMenu);
  }

  syncFromCamera() {
    const off = new Vector3().subVectors(this.camera.position, this.target);
    const r = Math.max(this.minDistance, off.length());
    const phi = MathUtils.clamp(Math.acos(MathUtils.clamp(off.y / r, -1, 1)), this.minPolarAngle, this.maxPolarAngle);
    const theta = Math.atan2(off.x, off.z);
    this._spherical = { radius: r, theta, phi };
    this._goalSpherical = { radius: r, theta, phi };
    this._targetGoal.copy(this.target);
  }

  update() {
    const damp = this.enableDamping ? this.dampingFactor : 1.0;
    this._goalSpherical.radius = MathUtils.clamp(this._goalSpherical.radius, this.minDistance, this.maxDistance);
    this._spherical.radius += (this._goalSpherical.radius - this._spherical.radius) * damp;
    this._spherical.theta += (this._goalSpherical.theta - this._spherical.theta) * damp;
    this._spherical.phi += (this._goalSpherical.phi - this._spherical.phi) * damp;
    this.target.lerp(this._targetGoal, damp);

    const sinPhi = Math.sin(this._spherical.phi);
    const x = this.target.x + this._spherical.radius * sinPhi * Math.sin(this._spherical.theta);
    const y = this.target.y + this._spherical.radius * Math.cos(this._spherical.phi);
    const z = this.target.z + this._spherical.radius * sinPhi * Math.cos(this._spherical.theta);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.target.x, this.target.y, this.target.z);
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    this.domElement.removeEventListener('pointermove', this._onPointerMove);
    this.domElement.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('pointercancel', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
  }
}

// ---------------------------------------------------------------------------
// Viewport Helpers (Grid, Bounding Box, Skeleton Lines)
// ---------------------------------------------------------------------------
export class GridHelper extends LineSegments {
  constructor(size = 10, divisions = 10, colorCenterLine = 0x444444, colorGrid = 0x888888) {
    const half = size / 2;
    const step = size / divisions;
    const positions = [];
    for (let i = 0; i <= divisions; i++) {
      const p = -half + i * step;
      positions.push(-half, 0, p, half, 0, p);
      positions.push(p, 0, -half, p, 0, half);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    super(geo, new LineBasicMaterial({ color: colorCenterLine }));
    this.isGridHelper = true;
    this.name = 'GridHelper';
    void colorGrid;
  }
}

export class BoxHelper extends LineSegments {
  constructor(object, color = 0xffd27a) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(24 * 3), 3));
    super(geo, new LineBasicMaterial({ color }));
    this.isBoxHelper = true;
    this._target = object;
    this.userData.dynamicGeometry = true;
    this.update();
  }

  update() {
    if (!this._target) return;
    const box = new Box3().setFromObject(this._target);
    if (box.isEmpty()) return;
    const { min, max } = box;
    const pts = [
      min.x, min.y, min.z, max.x, min.y, min.z,
      max.x, min.y, min.z, max.x, min.y, max.z,
      max.x, min.y, max.z, min.x, min.y, max.z,
      min.x, min.y, max.z, min.x, min.y, min.z,
      min.x, max.y, min.z, max.x, max.y, min.z,
      max.x, max.y, min.z, max.x, max.y, max.z,
      max.x, max.y, max.z, min.x, max.y, max.z,
      min.x, max.y, max.z, min.x, max.y, min.z,
      min.x, min.y, min.z, min.x, max.y, min.z,
      max.x, min.y, min.z, max.x, max.y, min.z,
      max.x, min.y, max.z, max.x, max.y, max.z,
      min.x, min.y, max.z, min.x, max.y, max.z,
    ];
    this.geometry.attributes.position.array.set(pts);
    this.geometry.attributes.position.needsUpdate = true;
  }
}

export class SkeletonHelper extends LineSegments {
  constructor(root) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(6), 3));
    super(geo, new LineBasicMaterial({ color: 0x4ef0ff, depthTest: false }));
    this.isSkeletonHelper = true;
    this._root = root;
    this.userData.dynamicGeometry = true;
    this.update();
  }

  update() {
    if (!this._root) return;
    this._root.updateMatrixWorld?.(true);
    const bones = [];
    this._root.traverse?.((o) => { if (o.isBone) bones.push(o); });
    const pts = [];
    const pA = new Vector3(), pB = new Vector3();
    for (const b of bones) {
      if (b.parent && b.parent.isBone) {
        pA.setFromMatrixPosition(b.parent.matrixWorld);
        pB.setFromMatrixPosition(b.matrixWorld);
        pts.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
      }
    }
    if (pts.length === 0) pts.push(0, 0, 0, 0, 0, 0);
    const position = this.geometry.attributes.position;
    if (position.array.length === pts.length) position.array.set(pts);
    else this.geometry.setAttribute('position', new Float32BufferAttribute(pts, 3));
    this.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// GLB 2.0 / GLTF 2.0 Loader
// ---------------------------------------------------------------------------
const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(json, buffers, idx) {
  if (idx === undefined || idx === null) return null;
  const acc = json.accessors?.[idx];
  if (!acc) return null;
  const bv = json.bufferViews?.[acc.bufferView];
  if (!bv) return null;
  const buf = buffers[bv.buffer || 0];
  if (!buf) return null;
  const compSize = COMP_BYTES[acc.componentType] || 4;
  const numComp = TYPE_COUNT[acc.type] || 1;
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || numComp * compSize;
  const end = (acc.byteOffset || 0) + (acc.count - 1) * stride + numComp * compSize;
  if (!Number.isSafeInteger(acc.count) || acc.count < 1 || stride < numComp * compSize ||
      end > bv.byteLength || (bv.byteOffset || 0) + end > buf.byteLength) {
    throw new Error(`Invalid or truncated glTF data for accessor ${idx}.`);
  }
  const view = new DataView(buf, byteOffset);

  const Ctor =
    acc.componentType === 5126 ? Float32Array
      : acc.componentType === 5125 ? Uint32Array
        : acc.componentType === 5123 ? Uint16Array
          : acc.componentType === 5121 ? Uint8Array
            : Int16Array;
  const out = new Ctor(acc.count * numComp);

  for (let i = 0; i < acc.count; i++) {
    const base = i * stride;
    for (let c = 0; c < numComp; c++) {
      const off = base + c * compSize;
      if (acc.componentType === 5126) out[i * numComp + c] = view.getFloat32(off, true);
      else if (acc.componentType === 5125) out[i * numComp + c] = view.getUint32(off, true);
      else if (acc.componentType === 5123) out[i * numComp + c] = view.getUint16(off, true);
      else if (acc.componentType === 5121) out[i * numComp + c] = view.getUint8(off);
      else if (acc.componentType === 5122) out[i * numComp + c] = view.getInt16(off, true);
      else if (acc.componentType === 5120) out[i * numComp + c] = view.getInt8(off);
    }
  }
  if (acc.normalized && acc.componentType !== 5126) {
    const signed = acc.componentType === 5120 || acc.componentType === 5122;
    const max = 2 ** (compSize * 8 - (signed ? 1 : 0)) - 1;
    return { array: Float32Array.from(out, n => Math.max(-1, n / max)), count: acc.count, itemSize: numComp };
  }
  return { array: out, count: acc.count, itemSize: numComp };
}

async function decodeImageFromGltf(json, buffers, imageIdx, resolveUri) {
  const imgDef = json.images?.[imageIdx];
  if (!imgDef || typeof Image === 'undefined') return null;
  let src = null;
  let revoke = false;
  if (imgDef.bufferView !== undefined) {
    const bv = json.bufferViews[imgDef.bufferView];
    const buf = buffers[bv.buffer || 0];
    const slice = new Uint8Array(buf, bv.byteOffset || 0, bv.byteLength);
    const blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
    src = URL.createObjectURL(blob);
    revoke = true;
  } else if (imgDef.uri) {
    src = resolveUri(imgDef.uri);
  }
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (revoke) URL.revokeObjectURL(src); resolve(img); };
    img.onerror = () => { if (revoke) URL.revokeObjectURL(src); resolve(null); };
    img.src = src;
  });
}

export class GLTFLoader {
  constructor(manager) {
    this.manager = manager || null;
  }

  load(url, onLoad, onProgress, onError) {
    this.manager?.itemStart?.(url);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch model: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((ab) => {
        const baseUrl = !url.startsWith('blob:') && url.includes('/') ? url.slice(0, url.lastIndexOf('/') + 1) : '';
        return this._parseBuffer(ab, baseUrl);
      })
      .then((gltf) => {
        onLoad?.(gltf);
        this.manager?.itemEnd?.(url);
      })
      .catch((err) => {
        onError?.(err);
        this.manager?.itemError?.(url);
        this.manager?.itemEnd?.(url);
      });
  }

  async _parseBuffer(arrayBuffer, baseUrl = '') {
    const dv = new DataView(arrayBuffer);
    let json = null;
    const buffers = [];

    if (dv.byteLength >= 12 && dv.getUint32(0, true) === 0x46546c67) {
      // Binary GLB v2
      let offset = 12;
      while (offset + 8 <= dv.byteLength) {
        const chunkLen = dv.getUint32(offset, true);
        const chunkType = dv.getUint32(offset + 4, true);
        offset += 8;
        if (chunkType === 0x4e4f534a) {
          const text = new TextDecoder().decode(new Uint8Array(arrayBuffer, offset, chunkLen));
          json = JSON.parse(text);
        } else if (chunkType === 0x004e4942) {
          buffers.push(arrayBuffer.slice(offset, offset + chunkLen));
        }
        offset += chunkLen;
      }
    } else {
      // Plain JSON .gltf
      const text = new TextDecoder().decode(new Uint8Array(arrayBuffer));
      json = JSON.parse(text);
    }

    if (!json) throw new Error('Invalid GLB/GLTF file.');
    const compression = json.extensionsRequired?.find(name =>
      ['EXT_meshopt_compression', 'KHR_draco_mesh_compression'].includes(name));
    if (compression) throw new Error(`Unsupported ${compression}. Export an uncompressed GLB.`);
    const resolveUri = (uri) => {
      const path = /^(?:[a-z]+:|\/)/i.test(uri) ? uri : baseUrl + uri;
      return this.manager?.resolveURL(path) ?? path;
    };
    for (const [index, buffer] of (json.buffers || []).entries()) {
      if (buffer.uri) {
        const response = await fetch(resolveUri(buffer.uri));
        if (!response.ok) throw new Error(`Failed to load glTF buffer ${index} (HTTP ${response.status}).`);
        buffers[index] = await response.arrayBuffer();
      }
      if (!buffers[index] || buffers[index].byteLength < buffer.byteLength) {
        throw new Error(`Missing or truncated glTF buffer ${index}. Include the matching .bin file.`);
      }
    }

    // Decode textures
    const textures = [];
    for (let i = 0; i < (json.textures || []).length; i++) {
      const td = json.textures[i];
      const img = await decodeImageFromGltf(json, buffers, td.source, resolveUri);
      const tex = new Texture(img);
      tex.wrapS = RepeatWrapping;
      tex.wrapT = RepeatWrapping;
      tex.flipY = false;
      textures.push(tex);
    }

    // Build materials
    const materials = (json.materials || []).map((md) => {
      const pbr = md.pbrMetallicRoughness || {};
      const bc = pbr.baseColorFactor || [1, 1, 1, 1];
      const mat = new MeshStandardMaterial({
        name: md.name || '',
        color: new Color(bc[0], bc[1], bc[2]),
        roughness: pbr.roughnessFactor ?? 0.85,
        metalness: pbr.metallicFactor ?? 0.0,
        opacity: bc[3] ?? 1.0,
        transparent: md.alphaMode === 'BLEND' || (bc[3] ?? 1) < 0.99,
        alphaTest: md.alphaMode === 'MASK' ? (md.alphaCutoff ?? 0.5) : 0,
        side: md.doubleSided ? DoubleSide : 0,
      });
      if (pbr.baseColorTexture && textures[pbr.baseColorTexture.index]) {
        const t = textures[pbr.baseColorTexture.index].clone();
        t.colorSpace = SRGBColorSpace;
        mat.map = t;
      }
      if (md.normalTexture && textures[md.normalTexture.index]) {
        const t = textures[md.normalTexture.index].clone();
        t.colorSpace = NoColorSpace;
        mat.normalMap = t;
      }
      if (pbr.metallicRoughnessTexture && textures[pbr.metallicRoughnessTexture.index]) {
        const t = textures[pbr.metallicRoughnessTexture.index].clone();
        t.colorSpace = NoColorSpace;
        mat.roughnessMap = t;
        mat.metalnessMap = t;
      }
      if (md.emissiveTexture && textures[md.emissiveTexture.index]) {
        const t = textures[md.emissiveTexture.index].clone();
        t.colorSpace = SRGBColorSpace;
        mat.emissiveMap = t;
      }
      if (md.emissiveFactor) {
        mat.emissive.setRGB(md.emissiveFactor[0], md.emissiveFactor[1], md.emissiveFactor[2]);
      }
      return mat;
    });

    // Identify joint node indices
    const jointSet = new Set();
    for (const sk of json.skins || []) {
      for (const j of sk.joints || []) jointSet.add(j);
    }

    // Build nodes
    const nodes = (json.nodes || []).map((nd, idx) => {
      const obj = jointSet.has(idx) ? new Bone() : new Group();
      obj.name = nd.name || `node_${idx}`;
      if (nd.matrix) {
        const m = new Matrix4().fromArray(nd.matrix);
        m.decompose(obj.position, obj.quaternion, obj.scale);
      } else {
        if (nd.translation) obj.position.set(nd.translation[0], nd.translation[1], nd.translation[2]);
        if (nd.rotation) obj.quaternion.set(nd.rotation[0], nd.rotation[1], nd.rotation[2], nd.rotation[3]);
        if (nd.scale) obj.scale.set(nd.scale[0], nd.scale[1], nd.scale[2]);
      }
      return obj;
    });

    // Wire hierarchy
    for (let i = 0; i < (json.nodes || []).length; i++) {
      const nd = json.nodes[i];
      for (const ci of nd.children || []) {
        if (nodes[ci]) nodes[i].add(nodes[ci]);
      }
    }

    // Attach meshes
    const skinBindings = [];
    for (let i = 0; i < (json.nodes || []).length; i++) {
      const nd = json.nodes[i];
      if (nd.mesh === undefined) continue;
      const mDef = json.meshes?.[nd.mesh];
      if (!mDef) continue;
      for (let pi = 0; pi < (mDef.primitives || []).length; pi++) {
        const prim = mDef.primitives[pi];
        const geo = new BufferGeometry();
        const pos = readAccessor(json, buffers, prim.attributes?.POSITION);
        if (!pos) continue;
        geo.setAttribute('position', new Float32BufferAttribute(pos.array, 3));
        const nrm = readAccessor(json, buffers, prim.attributes?.NORMAL);
        if (nrm) geo.setAttribute('normal', new Float32BufferAttribute(nrm.array, 3));
        const uv = readAccessor(json, buffers, prim.attributes?.TEXCOORD_0);
        if (uv) geo.setAttribute('uv', new Float32BufferAttribute(uv.array, 2));
        const col = readAccessor(json, buffers, prim.attributes?.COLOR_0);
        if (col) {
          const carr = new Float32Array(col.count * 3);
          for (let c = 0; c < col.count; c++) {
            carr[c * 3] = col.array[c * col.itemSize];
            carr[c * 3 + 1] = col.array[c * col.itemSize + 1];
            carr[c * 3 + 2] = col.array[c * col.itemSize + 2];
          }
          geo.setAttribute('color', new Float32BufferAttribute(carr, 3));
        }
        const j0 = readAccessor(json, buffers, prim.attributes?.JOINTS_0);
        if (j0) geo.setAttribute('skinIndex', new Uint16BufferAttribute(j0.array, 4));
        const w0 = readAccessor(json, buffers, prim.attributes?.WEIGHTS_0);
        if (w0) geo.setAttribute('skinWeight', new Float32BufferAttribute(w0.array, 4));
        if (prim.indices !== undefined) {
          const idxAcc = readAccessor(json, buffers, prim.indices);
          if (idxAcc) {
            geo.setIndex(
              idxAcc.array instanceof Uint32Array
                ? new Uint32BufferAttribute(idxAcc.array, 1)
                : new Uint16BufferAttribute(idxAcc.array, 1)
            );
          }
        }
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mat = materials[prim.material] || new MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.72 });
        if (col) mat.vertexColors = true;
        const mesh = nd.skin !== undefined && j0 && w0
          ? new SkinnedMesh(geo, mat)
          : new Mesh(geo, mat);
        mesh.name = `${mDef.name || `mesh_${nd.mesh}`}${pi > 0 ? `_${pi}` : ''}`;
        nodes[i].add(mesh);
        if (mesh.isSkinnedMesh) skinBindings.push({ mesh, skinIdx: nd.skin });
      }
    }

    const rootScene = new Group();
    const sceneDef = json.scenes?.[json.scene || 0];
    for (const ni of sceneDef?.nodes || []) {
      if (nodes[ni]) rootScene.add(nodes[ni]);
    }
    rootScene.updateMatrixWorld(true);

    // Bind skeletons
    for (const { mesh, skinIdx } of skinBindings) {
      const sd = json.skins?.[skinIdx];
      if (!sd) continue;
      const bones = (sd.joints || []).map((ji) => nodes[ji]).filter(Boolean);
      const ibmAcc = sd.inverseBindMatrices !== undefined ? readAccessor(json, buffers, sd.inverseBindMatrices) : null;
      const invs = bones.map((b, bi) => {
        if (ibmAcc && (bi + 1) * 16 <= ibmAcc.array.length) {
          return new Matrix4().fromArray(ibmAcc.array, bi * 16);
        }
        return new Matrix4().copy(b.matrixWorld).invert();
      });
      mesh.bind(new Skeleton(bones, invs));
    }

    // Parse animations
    const animations = (json.animations || []).map((ad, ai) => {
      const tracks = [];
      for (const ch of ad.channels || []) {
        const samp = ad.samplers?.[ch.sampler];
        const targetNode = nodes[ch.target?.node];
        if (!samp || !targetNode) continue;
        const times = readAccessor(json, buffers, samp.input);
        const vals = readAccessor(json, buffers, samp.output);
        if (!times || !vals) continue;
        const path = ch.target.path;
        if (path === 'rotation') {
          tracks.push(new QuaternionKeyframeTrack(`${targetNode.name}.quaternion`, times.array, vals.array));
        } else if (path === 'translation') {
          tracks.push(new VectorKeyframeTrack(`${targetNode.name}.position`, times.array, vals.array));
        } else if (path === 'scale') {
          tracks.push(new VectorKeyframeTrack(`${targetNode.name}.scale`, times.array, vals.array));
        }
      }
      return new AnimationClip(ad.name || `anim_${ai}`, -1, tracks);
    });

    return { scene: rootScene, scenes: [rootScene], animations };
  }
}

// ---------------------------------------------------------------------------
// Wavefront OBJ + MTL Loaders
// ---------------------------------------------------------------------------
export class MTLLoader {
  constructor(manager) { this.manager = manager || null; }
  load(url, onLoad, onProgress, onError) {
    fetch(url)
      .then((r) => r.text())
      .then((text) => {
        const mats = {};
        let cur = null;
        for (const line of text.split(/\r?\n/)) {
          const t = line.trim();
          if (!t || t.startsWith('#')) continue;
          const parts = t.split(/\s+/);
          if (parts[0] === 'newmtl') {
            cur = parts.slice(1).join(' ');
            mats[cur] = new MeshStandardMaterial({ name: cur, roughness: 0.78 });
          } else if (cur && parts[0] === 'Kd' && parts.length >= 4) {
            mats[cur].color.setRGB(Number(parts[1]), Number(parts[2]), Number(parts[3]));
          }
        }
        onLoad?.({
          preload() {},
          materials: mats,
        });
      })
      .catch((err) => onError?.(err));
  }
}

export class OBJLoader {
  constructor(manager) {
    this.manager = manager || null;
    this._materials = null;
  }
  setMaterials(mtl) {
    this._materials = mtl?.materials || null;
    return this;
  }
  load(url, onLoad, onProgress, onError) {
    fetch(url)
      .then((r) => r.text())
      .then((text) => onLoad?.(this.parse(text)))
      .catch((err) => onError?.(err));
  }
  parse(text) {
    const group = new Group();
    const v = [];
    const vt = [];
    const vn = [];
    let pos = [];
    let uv = [];
    let nrm = [];
    let curName = 'obj_mesh';
    let curMatName = '';

    const flush = () => {
      if (pos.length < 9) { pos = []; uv = []; nrm = []; return; }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      if (uv.length === (pos.length / 3) * 2) geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      if (nrm.length === pos.length) geo.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
      else geo.computeVertexNormals();
      const mat = this._materials?.[curMatName] || new MeshStandardMaterial({ color: 0xc2c2c2, roughness: 0.75 });
      const mesh = new Mesh(geo, mat);
      mesh.name = curName;
      group.add(mesh);
      pos = []; uv = []; nrm = [];
    };

    const pushVert = (token) => {
      const [viStr, tiStr, niStr] = token.split('/');
      const resolve = (s, arrLen) => {
        const i = parseInt(s, 10);
        if (!Number.isFinite(i)) return -1;
        return i < 0 ? arrLen + i : i - 1;
      };
      const vi = resolve(viStr, v.length / 3);
      if (vi < 0 || vi >= v.length / 3) throw new Error(`Invalid OBJ vertex index: ${viStr}`);
      pos.push(v[vi * 3], v[vi * 3 + 1], v[vi * 3 + 2]);
      const ti = tiStr ? resolve(tiStr, vt.length / 2) : -1;
      if (ti >= 0) uv.push(vt[ti * 2] || 0, vt[ti * 2 + 1] || 0);
      const ni = niStr ? resolve(niStr, vn.length / 3) : -1;
      if (ni >= 0) nrm.push(vn[ni * 3] || 0, vn[ni * 3 + 1] || 0, vn[ni * 3 + 2] || 0);
    };

    for (const line of text.split(/\r?\n/)) {
      const t = line.split('#', 1)[0].trim();
      if (!t || t.startsWith('#')) continue;
      const p = t.split(/\s+/);
      if (p[0] === 'v') v.push(Number(p[1]), Number(p[2]), Number(p[3]));
      else if (p[0] === 'vt') vt.push(Number(p[1]), Number(p[2]));
      else if (p[0] === 'vn') vn.push(Number(p[1]), Number(p[2]), Number(p[3]));
      else if (p[0] === 'o' || p[0] === 'g') { flush(); curName = p.slice(1).join('_') || 'obj_mesh'; }
      else if (p[0] === 'usemtl') { flush(); curMatName = p.slice(1).join(' '); }
      else if (p[0] === 'f' && p.length >= 4) {
        for (let i = 2; i < p.length - 1; i++) {
          pushVert(p[1]);
          pushVert(p[i]);
          pushVert(p[i + 1]);
        }
      }
    }
    flush();
    return group;
  }
}

export class FBXLoader {
  constructor(manager) { this.manager = manager || null; }
  load(url, onLoad, onProgress, onError) {
    onError?.(new Error('FBX binary import requires GLB/GLTF/OBJ format in PlayCanvas mode.'));
  }
}

// ---------------------------------------------------------------------------
// Binary GLB 2.0 Exporter (supports geometry, vertex colors, PBR materials & PNG textures)
// ---------------------------------------------------------------------------
export class GLTFExporter {
  parse(root, onDone, onError, options = {}) {
    Promise.resolve()
      .then(() => this._exportGlb(root, options))
      .then((buf) => onDone?.(buf))
      .catch((err) => onError?.(err));
  }

  async _textureToPngBytes(tex) {
    const img = tex?.image;
    if (!img || typeof document === 'undefined') return null;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  }

  async _exportGlb(root) {
    const chunks = [];
    let byteCursor = 0;
    const bufferViews = [];
    const accessors = [];
    const images = [];
    const textures = [];
    const materials = [];
    const meshes = [];
    const nodes = [];
    const texCache = new Map();
    const matCache = new Map();

    const appendBytes = (u8, target) => {
      const pad = (4 - (u8.byteLength % 4)) % 4;
      const padded = new Uint8Array(u8.byteLength + pad);
      padded.set(u8);
      const bvIdx = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: byteCursor,
        byteLength: u8.byteLength,
        ...(target ? { target } : {}),
      });
      chunks.push(padded);
      byteCursor += padded.byteLength;
      return bvIdx;
    };

    const getTextureIndex = async (tex) => {
      if (!tex?.image) return null;
      if (texCache.has(tex)) return texCache.get(tex);
      const png = await this._textureToPngBytes(tex);
      if (!png) return null;
      const bvIdx = appendBytes(png);
      const imgIdx = images.length;
      images.push({ bufferView: bvIdx, mimeType: 'image/png' });
      const texIdx = textures.length;
      textures.push({ source: imgIdx });
      texCache.set(tex, texIdx);
      return texIdx;
    };

    const getMaterialIndex = async (mat) => {
      if (!mat) return undefined;
      if (matCache.has(mat)) return matCache.get(mat);
      const pbr = {
        baseColorFactor: [
          mat.color?.r ?? 1,
          mat.color?.g ?? 1,
          mat.color?.b ?? 1,
          mat.opacity ?? 1,
        ],
        metallicFactor: mat.metalness ?? 0,
        roughnessFactor: mat.roughness ?? 0.8,
      };
      const baseTex = await getTextureIndex(mat.map);
      if (baseTex !== null) pbr.baseColorTexture = { index: baseTex };
      const out = {
        name: mat.name || `mat_${materials.length}`,
        pbrMetallicRoughness: pbr,
        doubleSided: mat.side === DoubleSide,
      };
      const nrmTex = await getTextureIndex(mat.normalMap);
      if (nrmTex !== null) out.normalTexture = { index: nrmTex };
      const emiTex = await getTextureIndex(mat.emissiveMap);
      if (emiTex !== null) out.emissiveTexture = { index: emiTex };
      if (mat.emissive && (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0)) {
        out.emissiveFactor = [mat.emissive.r, mat.emissive.g, mat.emissive.b];
      }
      if (mat.transparent) out.alphaMode = 'BLEND';
      const idx = materials.length;
      materials.push(out);
      matCache.set(mat, idx);
      return idx;
    };

    const visit = async (obj) => {
      const nodeDef = { name: obj.name || `node_${nodes.length}` };
      nodeDef.translation = [obj.position.x, obj.position.y, obj.position.z];
      nodeDef.rotation = [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w];
      nodeDef.scale = [obj.scale.x, obj.scale.y, obj.scale.z];
      const nodeIdx = nodes.length;
      nodes.push(nodeDef);

      if (obj.isMesh && obj.geometry?.attributes?.position) {
        const geo = obj.geometry;
        const pos = geo.attributes.position;
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (x < min[0]) min[0] = x; if (y < min[1]) min[1] = y; if (z < min[2]) min[2] = z;
          if (x > max[0]) max[0] = x; if (y > max[1]) max[1] = y; if (z > max[2]) max[2] = z;
        }
        const posBv = appendBytes(new Uint8Array(pos.array.buffer, pos.array.byteOffset, pos.array.byteLength), 34962);
        const posAcc = accessors.length;
        accessors.push({ bufferView: posBv, componentType: 5126, count: pos.count, type: 'VEC3', min, max });
        const attrs = { POSITION: posAcc };

        if (geo.attributes.normal) {
          const n = geo.attributes.normal;
          const bv = appendBytes(new Uint8Array(n.array.buffer, n.array.byteOffset, n.array.byteLength), 34962);
          attrs.NORMAL = accessors.length;
          accessors.push({ bufferView: bv, componentType: 5126, count: n.count, type: 'VEC3' });
        }
        if (geo.attributes.uv) {
          const u = geo.attributes.uv;
          const bv = appendBytes(new Uint8Array(u.array.buffer, u.array.byteOffset, u.array.byteLength), 34962);
          attrs.TEXCOORD_0 = accessors.length;
          accessors.push({ bufferView: bv, componentType: 5126, count: u.count, type: 'VEC2' });
        }
        if (geo.attributes.color) {
          const c = geo.attributes.color;
          const bv = appendBytes(new Uint8Array(c.array.buffer, c.array.byteOffset, c.array.byteLength), 34962);
          attrs.COLOR_0 = accessors.length;
          accessors.push({ bufferView: bv, componentType: 5126, count: c.count, type: c.itemSize === 4 ? 'VEC4' : 'VEC3' });
        }

        const prim = { attributes: attrs };
        if (geo.index) {
          const idxArr = geo.index.array;
          const isU32 = idxArr instanceof Uint32Array;
          const bv = appendBytes(new Uint8Array(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength), 34963);
          prim.indices = accessors.length;
          accessors.push({ bufferView: bv, componentType: isU32 ? 5125 : 5123, count: geo.index.count, type: 'SCALAR' });
        }
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const mi = await getMaterialIndex(mat);
        if (mi !== undefined) prim.material = mi;
        const meshIdx = meshes.length;
        meshes.push({ name: obj.name || `mesh_${meshIdx}`, primitives: [prim] });
        nodeDef.mesh = meshIdx;
      }

      if (obj.children?.length) {
        nodeDef.children = [];
        for (const ch of obj.children) nodeDef.children.push(await visit(ch));
      }
      return nodeIdx;
    };

    const rootIdx = await visit(root);
    const gltf = {
      asset: { version: '2.0', generator: 'Husar Souls PlayCanvas Engine Exporter' },
      scene: 0,
      scenes: [{ nodes: [rootIdx] }],
      nodes,
      meshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: byteCursor }],
      ...(images.length ? { images, textures } : {}),
    };

    const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const jsonLen = jsonBytes.byteLength + jsonPad;
    const totalLen = 12 + 8 + jsonLen + 8 + byteCursor;
    const out = new ArrayBuffer(totalLen);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);

    // Header
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);
    // JSON chunk
    dv.setUint32(12, jsonLen, true);
    dv.setUint32(16, 0x4e4f534a, true);
    u8.set(jsonBytes, 20);
    for (let i = 0; i < jsonPad; i++) u8[20 + jsonBytes.byteLength + i] = 0x20;
    // BIN chunk
    const binHeader = 20 + jsonLen;
    dv.setUint32(binHeader, byteCursor, true);
    dv.setUint32(binHeader + 4, 0x004e4942, true);
    let pos = binHeader + 8;
    for (const c of chunks) {
      u8.set(c, pos);
      pos += c.byteLength;
    }
    return out;
  }
}
