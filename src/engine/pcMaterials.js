/**
 * PlayCanvas-backed Textures, Loading Manager & PBR / Unlit / Custom Materials Layer.
 */
import * as pc from 'playcanvas';
import { Color, Vector2 } from './pcMath.js';

export const SRGBColorSpace = 'srgb';
export const NoColorSpace = '';
export const LinearSRGBColorSpace = 'srgb-linear';

export const RepeatWrapping = pc.ADDRESS_REPEAT;
export const ClampToEdgeWrapping = pc.ADDRESS_CLAMP_TO_EDGE;
export const MirroredRepeatWrapping = pc.ADDRESS_MIRRORED_REPEAT;

export const LinearFilter = pc.FILTER_LINEAR;
export const NearestFilter = pc.FILTER_NEAREST;
export const LinearMipmapLinearFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR;

export const DoubleSide = 2;
export const FrontSide = 0;
export const BackSide = 1;

export const NoBlending = 0;
export const NormalBlending = 1;
export const AdditiveBlending = 2;
export const MultiplyBlending = 4;

export const PCFShadowMap = 1;
export const PCFSoftShadowMap = 2;
export const ACESFilmicToneMapping = 4;
export const LinearToneMapping = 1;
export const NoToneMapping = 0;

export const LoopRepeat = 2201;
export const LoopOnce = 2200;

let _nextTexId = 1;
let _nextMatId = 1;

export class LoadingManager {
  constructor(onLoad, onProgress, onError) {
    this.onLoad = onLoad;
    this.onProgress = onProgress;
    this.onError = onError;
    this._itemsStart = 0;
    this._itemsEnd = 0;
    this._modifier = null;
  }
  setURLModifier(fn) {
    this._modifier = fn;
    return this;
  }
  resolveURL(url) {
    return this._modifier ? this._modifier(url) : url;
  }
  itemStart(url) {
    this._itemsStart++;
    this.onProgress?.(url, this._itemsEnd, this._itemsStart);
  }
  itemEnd(url) {
    this._itemsEnd++;
    this.onProgress?.(url, this._itemsEnd, this._itemsStart);
    if (this._itemsEnd >= this._itemsStart) {
      this.onLoad?.();
    }
  }
  itemError(url) {
    this.onError?.(url);
  }
}

export class Texture {
  constructor(
    image = null,
    mapping,
    wrapS = ClampToEdgeWrapping,
    wrapT = ClampToEdgeWrapping,
    magFilter = LinearFilter,
    minFilter = LinearMipmapLinearFilter
  ) {
    this.isTexture = true;
    this.id = _nextTexId++;
    this.image = image;
    this.source = { data: image };
    this.wrapS = wrapS;
    this.wrapT = wrapT;
    this.magFilter = magFilter;
    this.minFilter = minFilter;
    this.anisotropy = 1;
    this.flipY = true;
    this.colorSpace = NoColorSpace;
    this.repeat = new Vector2(1, 1);
    this.offset = new Vector2(0, 0);
    this.rotation = 0;
    this.userData = {};
    this.version = 1;
    this._pcTextures = new WeakMap();
    this._pcTexList = new Set();
    this._lastSig = '';
  }

  set needsUpdate(v) {
    if (v) this.version++;
  }

  clone() {
    const t = new Texture(this.image, undefined, this.wrapS, this.wrapT, this.magFilter, this.minFilter);
    t.colorSpace = this.colorSpace;
    t.anisotropy = this.anisotropy;
    t.flipY = this.flipY;
    t.repeat.copy(this.repeat);
    t.offset.copy(this.offset);
    t.rotation = this.rotation;
    t.userData = { ...this.userData };
    t.version = this.version;
    return t;
  }

  dispose() {
    for (const tex of this._pcTexList) {
      try { tex.destroy(); } catch { /* ignore */ }
    }
    this._pcTexList.clear();
    this._pcTextures = new WeakMap();
  }

  toPlayCanvasTexture(device) {
    if (!device || !this.image) return null;
    const isSrgb = this.colorSpace === SRGBColorSpace;
    const img = this.image;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return null;

    const wantsMipmaps = this.minFilter === LinearMipmapLinearFilter;
    const sig = `${w}x${h}|${isSrgb ? 1 : 0}|${this.wrapS}|${this.wrapT}|${this.magFilter}|${this.minFilter}|${this.flipY ? 1 : 0}`;
    let entry = this._pcTextures.get(device);

    if (!entry || entry.sig !== sig) {
      if (entry?.tex) {
        this._pcTexList.delete(entry.tex);
        try { entry.tex.destroy(); } catch { /* ignore */ }
      }
      const tex = new pc.Texture(device, {
        width: w,
        height: h,
        format: isSrgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8,
        mipmaps: wantsMipmaps,
        addressU: this.wrapS,
        addressV: this.wrapT,
        magFilter: this.magFilter,
        minFilter: this.minFilter,
        anisotropy: Math.min(device.maxAnisotropy || 4, Math.max(1, this.anisotropy || 1)),
        flipY: Boolean(this.flipY),
      });
      tex.setSource(img);
      entry = { tex, sig, version: this.version, image: img };
      this._pcTextures.set(device, entry);
      this._pcTexList.add(tex);
      return tex;
    }

    if (entry.version !== this.version || entry.image !== img) {
      entry.tex.setSource(img);
      entry.tex.addressU = this.wrapS;
      entry.tex.addressV = this.wrapT;
      entry.tex.magFilter = this.magFilter;
      entry.tex.minFilter = this.minFilter;
      entry.tex.anisotropy = Math.min(device.maxAnisotropy || 4, Math.max(1, this.anisotropy || 1));
      entry.tex.flipY = Boolean(this.flipY);
      entry.version = this.version;
      entry.image = img;
    }
    return entry.tex;
  }
}

export class CanvasTexture extends Texture {
  constructor(canvas, mapping, wrapS, wrapT, magFilter, minFilter) {
    super(canvas, mapping, wrapS, wrapT, magFilter, minFilter);
    this.isCanvasTexture = true;
    this.needsUpdate = true;
  }
}

export class DataTexture extends Texture {
  constructor(data, width, height, format) {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (canvas) {
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx && data) {
        const clamped = data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data);
        ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
      }
    }
    super(canvas);
    this.isDataTexture = true;
    this.data = data;
    this.width = width;
    this.height = height;
    this.format = format;
  }
}

export class TextureLoader {
  constructor(manager) {
    this.manager = manager || null;
  }
  load(url, onLoad, onProgress, onError) {
    const resolved = this.manager?.resolveURL ? this.manager.resolveURL(url) : url;
    const tex = new Texture(null);
    if (typeof Image === 'undefined') {
      onError?.(new Error('Image API unavailable in non-browser environment'));
      return tex;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    this.manager?.itemStart?.(resolved);
    img.onload = () => {
      tex.image = img;
      tex.source = { data: img };
      tex.needsUpdate = true;
      onLoad?.(tex);
      this.manager?.itemEnd?.(resolved);
    };
    img.onerror = (err) => {
      onError?.(err);
      this.manager?.itemError?.(resolved);
      this.manager?.itemEnd?.(resolved);
    };
    img.src = resolved;
    return tex;
  }
}

function mapBlendType(transparent, blending) {
  if (blending === AdditiveBlending) return pc.BLEND_ADDITIVEALPHA;
  if (blending === MultiplyBlending) return pc.BLEND_MULTIPLICATIVE;
  if (blending === NoBlending) return pc.BLEND_NONE;
  return transparent ? pc.BLEND_NORMAL : pc.BLEND_NONE;
}

function mapCullMode(side) {
  if (side === DoubleSide) return pc.CULLFACE_NONE;
  if (side === BackSide) return pc.CULLFACE_FRONT;
  return pc.CULLFACE_BACK;
}

function copyCommonMatProps(dst, src) {
  dst.name = src.name;
  dst.opacity = src.opacity;
  dst.transparent = src.transparent;
  dst.depthWrite = src.depthWrite;
  dst.depthTest = src.depthTest;
  dst.side = src.side;
  dst.blending = src.blending;
  dst.alphaTest = src.alphaTest;
  dst.vertexColors = src.vertexColors;
  dst.wireframe = src.wireframe;
  dst.polygonOffset = src.polygonOffset;
  dst.polygonOffsetFactor = src.polygonOffsetFactor;
  dst.polygonOffsetUnits = src.polygonOffsetUnits;
  dst.userData = { ...src.userData };
  dst.pcShaderHook = src.pcShaderHook;
  dst.pcShaderUpdate = src.pcShaderUpdate;
  dst.pcShaderKey = src.pcShaderKey;
}

export class Material {
  constructor(params = {}) {
    this.isMaterial = true;
    this.id = _nextMatId++;
    this.name = params.name || '';
    this.opacity = params.opacity ?? 1.0;
    this.transparent = Boolean(params.transparent);
    this.depthWrite = params.depthWrite ?? true;
    this.depthTest = params.depthTest ?? true;
    this.side = params.side ?? FrontSide;
    this.blending = params.blending ?? NormalBlending;
    this.alphaTest = params.alphaTest ?? 0;
    this.vertexColors = Boolean(params.vertexColors);
    this.wireframe = Boolean(params.wireframe);
    this.polygonOffset = Boolean(params.polygonOffset);
    this.polygonOffsetFactor = params.polygonOffsetFactor ?? 0;
    this.polygonOffsetUnits = params.polygonOffsetUnits ?? 0;
    this.fog = params.fog ?? true;
    this.userData = {};
    this.pcShaderHook = params.pcShaderHook || null;
    this.pcShaderUpdate = params.pcShaderUpdate || null;
    this.pcShaderKey = params.pcShaderKey || null;
    this.version = 1;
    this._pcMats = new WeakMap();
    this._pcMatList = new Set();
    this._pcAppliedHookKey = '';
  }

  set needsUpdate(v) {
    if (v) this.version++;
  }

  dispose() {
    for (const mat of this._pcMatList) {
      try { mat.destroy(); } catch { /* ignore */ }
    }
    this._pcMatList.clear();
    this._pcMats = new WeakMap();
  }

  clone() {
    const m = new Material();
    copyCommonMatProps(m, this);
    return m;
  }

  toPlayCanvasMaterial(device, syncId) {
    let pcMat = this._pcMats.get(device);
    if (!pcMat) {
      pcMat = new pc.StandardMaterial();
      this._pcMats.set(device, pcMat);
      this._pcMatList.add(pcMat);
    }
    // Hundreds of static meshes can share one material. Sync it once per
    // traversal, including warmup. Standalone calls still refresh immediately.
    if (syncId !== undefined && pcMat._husarSyncId === syncId && pcMat._lastMatVersion === this.version) {
      return pcMat;
    }
    this._syncPlayCanvasStandard(device, pcMat);
    pcMat._husarSyncId = syncId;
    return pcMat;
  }

  _syncPlayCanvasStandard(device, pcMat) {
    pcMat.blendType = mapBlendType(this.transparent, this.blending);
    pcMat.opacity = this.opacity;
    pcMat.depthWrite = this.depthWrite;
    pcMat.depthTest = this.depthTest;
    pcMat.cull = mapCullMode(this.side);
    pcMat.twoSidedLighting = this.side === DoubleSide;
    pcMat.alphaTest = this.alphaTest > 0 ? this.alphaTest : 0;
    pcMat.useFog = this.fog !== false;
    pcMat.depthBias = this.polygonOffset ? this.polygonOffsetFactor : 0;
    pcMat.slopeDepthBias = this.polygonOffset ? this.polygonOffsetUnits : 0;
    pcMat.diffuseVertexColor = Boolean(this.vertexColors);
    if (this.vertexColors) {
      pcMat.diffuseVertexColorChannel = 'rgb';
    }
  }
}

export class MeshStandardMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isMeshStandardMaterial = true;
    this.color = params.color instanceof Color ? params.color.clone() : new Color(params.color ?? 0xffffff);
    this.emissive = params.emissive instanceof Color ? params.emissive.clone() : new Color(params.emissive ?? 0x000000);
    this.emissiveIntensity = params.emissiveIntensity ?? 1.0;
    this.roughness = params.roughness ?? 0.7;
    this.metalness = params.metalness ?? 0.0;
    this.map = params.map || null;
    this.normalMap = params.normalMap || null;
    this.normalScale = params.normalScale instanceof Vector2 ? params.normalScale.clone() : new Vector2(1, 1);
    this.roughnessMap = params.roughnessMap || null;
    this.metalnessMap = params.metalnessMap || null;
    this.bumpMap = params.bumpMap || null;
    this.bumpScale = params.bumpScale ?? 0.05;
    this.emissiveMap = params.emissiveMap || null;
    this.aoMap = params.aoMap || null;
    this.aoMapIntensity = params.aoMapIntensity ?? 1.0;
    this.alphaMap = params.alphaMap || null;
    this.envMapIntensity = params.envMapIntensity ?? 1.0;
    this.flatShading = Boolean(params.flatShading);
    this.toneMapped = params.toneMapped ?? true;
  }

  clone() {
    const m = new MeshStandardMaterial();
    copyCommonMatProps(m, this);
    m.color.copy(this.color);
    m.emissive.copy(this.emissive);
    m.emissiveIntensity = this.emissiveIntensity;
    m.roughness = this.roughness;
    m.metalness = this.metalness;
    m.map = this.map;
    m.normalMap = this.normalMap;
    m.normalScale.copy(this.normalScale);
    m.roughnessMap = this.roughnessMap;
    m.metalnessMap = this.metalnessMap;
    m.bumpMap = this.bumpMap;
    m.bumpScale = this.bumpScale;
    m.emissiveMap = this.emissiveMap;
    m.aoMap = this.aoMap;
    m.aoMapIntensity = this.aoMapIntensity;
    m.alphaMap = this.alphaMap;
    m.envMapIntensity = this.envMapIntensity;
    m.flatShading = this.flatShading;
    m.toneMapped = this.toneMapped;
    return m;
  }

  _syncPlayCanvasStandard(device, pcMat) {
    super._syncPlayCanvasStandard(device, pcMat);
    let needsShaderDirty = false;

    pcMat.useLighting = true;
    pcMat.useMetalness = true;
    pcMat.useTonemap = this.toneMapped !== false;
    pcMat.diffuse.set(this.color.r, this.color.g, this.color.b);
    pcMat.emissive.set(this.emissive.r, this.emissive.g, this.emissive.b);
    pcMat.emissiveIntensity = this.emissiveIntensity;
    pcMat.metalness = this.metalnessMap ? 1.0 : this.metalness;

    const rMap = this.roughnessMap ? this.roughnessMap.toPlayCanvasTexture(device) : null;
    if (rMap) {
      if (pcMat.glossMap !== rMap) needsShaderDirty = true;
      pcMat.glossMap = rMap;
      pcMat.glossMapChannel = 'g';
      pcMat.glossInvert = true;
      pcMat.gloss = Math.max(0.0, Math.min(1.0, this.roughness));
    } else {
      if (pcMat.glossMap !== null) needsShaderDirty = true;
      pcMat.glossMap = null;
      pcMat.glossInvert = false;
      pcMat.gloss = Math.max(0.0, Math.min(1.0, 1.0 - this.roughness));
    }

    const dMap = this.map ? this.map.toPlayCanvasTexture(device) : null;
    if (pcMat.diffuseMap !== dMap) needsShaderDirty = true;
    pcMat.diffuseMap = dMap;
    if (this.map) {
      pcMat.diffuseMapTiling.set(this.map.repeat.x, this.map.repeat.y);
      pcMat.diffuseMapOffset.set(this.map.offset.x, this.map.offset.y);
      if (this.transparent && this.blending === NormalBlending && this.alphaTest === 0) {
        pcMat.opacityMap = dMap;
        pcMat.opacityMapChannel = 'a';
      } else if (this.alphaTest > 0) {
        pcMat.opacityMap = dMap;
        pcMat.opacityMapChannel = 'a';
      } else {
        pcMat.opacityMap = null;
      }
    } else {
      pcMat.opacityMap = null;
    }

    const nMap = this.normalMap ? this.normalMap.toPlayCanvasTexture(device) : null;
    if (pcMat.normalMap !== nMap) needsShaderDirty = true;
    pcMat.normalMap = nMap;
    pcMat.bumpiness = Math.max(0, Math.min(2, this.normalScale?.x ?? 1));
    if (this.normalMap) {
      pcMat.normalMapTiling.set(this.normalMap.repeat.x, this.normalMap.repeat.y);
      pcMat.normalMapOffset.set(this.normalMap.offset.x, this.normalMap.offset.y);
    }

    const hMap = !nMap && this.bumpMap ? this.bumpMap.toPlayCanvasTexture(device) : null;
    if (pcMat.heightMap !== hMap) needsShaderDirty = true;
    pcMat.heightMap = hMap;
    pcMat.heightMapFactor = Math.max(0, Math.min(1, Math.abs(this.bumpScale || 0.04) * 2.0));
    if (this.bumpMap && hMap) {
      pcMat.heightMapTiling.set(this.bumpMap.repeat.x, this.bumpMap.repeat.y);
    }

    const mMap = this.metalnessMap ? this.metalnessMap.toPlayCanvasTexture(device) : null;
    if (pcMat.metalnessMap !== mMap) needsShaderDirty = true;
    pcMat.metalnessMap = mMap;
    pcMat.metalnessMapChannel = 'b';

    const eMap = this.emissiveMap ? this.emissiveMap.toPlayCanvasTexture(device) : null;
    if (pcMat.emissiveMap !== eMap) needsShaderDirty = true;
    pcMat.emissiveMap = eMap;

    const aMap = this.aoMap ? this.aoMap.toPlayCanvasTexture(device) : null;
    if (pcMat.aoMap !== aMap) needsShaderDirty = true;
    pcMat.aoMap = aMap;

    // Native PlayCanvas GLSL shader chunk hook (replaces Three.js onBeforeCompile)
    const hookKey = typeof this.pcShaderKey === 'function' ? this.pcShaderKey() : (this.pcShaderKey || '');
    if (this.pcShaderHook) {
      if (pcMat._appliedPcHookKey !== hookKey || pcMat._appliedPcHookRef !== this.pcShaderHook) {
        const chunks = pcMat.getShaderChunks(pc.SHADERLANGUAGE_GLSL);
        chunks.clear();
        this.pcShaderHook(pcMat, chunks, device);
        pcMat._appliedPcHookKey = hookKey;
        pcMat._appliedPcHookRef = this.pcShaderHook;
        needsShaderDirty = true;
      }
      if (typeof this.pcShaderUpdate === 'function') {
        this.pcShaderUpdate(pcMat, device);
      }
    } else if (pcMat._appliedPcHookRef) {
      pcMat.getShaderChunks(pc.SHADERLANGUAGE_GLSL).clear();
      pcMat._appliedPcHookKey = '';
      pcMat._appliedPcHookRef = null;
      needsShaderDirty = true;
    }

    if (pcMat._lastVertColors !== Boolean(this.vertexColors)) {
      pcMat._lastVertColors = Boolean(this.vertexColors);
      needsShaderDirty = true;
    }

    if (pcMat._lastMatVersion !== this.version || needsShaderDirty) {
      pcMat._lastMatVersion = this.version;
      pcMat.update();
    }
  }
}

export class MeshBasicMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isMeshBasicMaterial = true;
    this.color = params.color instanceof Color ? params.color.clone() : new Color(params.color ?? 0xffffff);
    this.map = params.map || null;
    this.toneMapped = params.toneMapped ?? true;
  }

  clone() {
    const m = new MeshBasicMaterial();
    copyCommonMatProps(m, this);
    m.color.copy(this.color);
    m.map = this.map;
    m.toneMapped = this.toneMapped;
    return m;
  }

  _syncPlayCanvasStandard(device, pcMat) {
    // Animated telegraphs change opacity without replacing their material.
    let dirty = pcMat.opacity !== this.opacity;
    super._syncPlayCanvasStandard(device, pcMat);
    pcMat.useLighting = false;
    pcMat.useMetalness = false;
    pcMat.useTonemap = this.toneMapped !== false;
    pcMat.diffuse.set(0, 0, 0);
    pcMat.emissive.set(this.color.r, this.color.g, this.color.b);
    pcMat.emissiveIntensity = 1.0;

    const mapTex = this.map ? this.map.toPlayCanvasTexture(device) : null;
    if (pcMat.emissiveMap !== mapTex) dirty = true;
    pcMat.emissiveMap = mapTex;
    if (this.map && (this.transparent || this.alphaTest > 0)) {
      pcMat.opacityMap = mapTex;
      pcMat.opacityMapChannel = 'a';
    } else {
      pcMat.opacityMap = null;
    }
    if (pcMat._lastMatVersion !== this.version || dirty) {
      pcMat._lastMatVersion = this.version;
      pcMat.update();
    }
  }
}

export class SpriteMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isSpriteMaterial = true;
    this.color = params.color instanceof Color ? params.color.clone() : new Color(params.color ?? 0xffffff);
    this.map = params.map || null;
    this.rotation = params.rotation ?? 0;
  }

  _syncPlayCanvasStandard(device, pcMat) {
    super._syncPlayCanvasStandard(device, pcMat);
    pcMat.useLighting = false;
    pcMat.useMetalness = false;
    pcMat.cull = pc.CULLFACE_NONE;
    pcMat.diffuse.set(0, 0, 0);
    pcMat.emissive.set(this.color.r, this.color.g, this.color.b);
    pcMat.emissiveIntensity = 1.0;
    const tex = this.map ? this.map.toPlayCanvasTexture(device) : null;
    let dirty = false;
    if (pcMat.emissiveMap !== tex) dirty = true;
    pcMat.emissiveMap = tex;
    pcMat.opacityMap = tex;
    pcMat.opacityMapChannel = 'a';
    if (pcMat._lastMatVersion !== this.version || dirty) {
      pcMat._lastMatVersion = this.version;
      pcMat.update();
    }
  }
}

export class PointsMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isPointsMaterial = true;
    this.color = params.color instanceof Color ? params.color.clone() : new Color(params.color ?? 0xffffff);
    this.size = params.size ?? 0.1;
    this.map = params.map || null;
    this.sizeAttenuation = params.sizeAttenuation ?? true;
    this.depthWrite = params.depthWrite ?? false;
    this.transparent = params.transparent ?? true;
  }

  toPlayCanvasMaterial(device) {
    let pcMat = this._pcMats.get(device);
    if (!pcMat) {
      const hasMap = Boolean(this.map);
      const vs = `
        attribute vec3 vertex_position;
        uniform mat4 matrix_model;
        uniform mat4 matrix_viewProjection;
        uniform mat4 matrix_view;
        uniform float uPointSize;
        uniform float uScreenH;
        void main(void) {
          vec4 worldPos = matrix_model * vec4(vertex_position, 1.0);
          vec4 viewPos = matrix_view * worldPos;
          float dist = max(0.35, -viewPos.z);
          gl_PointSize = clamp((uPointSize * uScreenH * 0.85) / dist, 1.5, 96.0);
          gl_Position = matrix_viewProjection * worldPos;
        }
      `;
      const fs = hasMap
        ? `
          uniform sampler2D uMap;
          uniform vec3 uColor;
          uniform float uOpacity;
          void main(void) {
            vec4 texel = texture2D(uMap, gl_PointCoord);
            float a = texel.a * uOpacity;
            if (a < 0.01) discard;
            gl_FragColor = vec4(texel.rgb * uColor, a);
          }
        `
        : `
          uniform vec3 uColor;
          uniform float uOpacity;
          void main(void) {
            vec2 p = gl_PointCoord - vec2(0.5);
            float r = length(p) * 2.0;
            if (r > 1.0) discard;
            float soft = pow(max(0.0, 1.0 - r), 1.65);
            gl_FragColor = vec4(uColor * (1.25), soft * uOpacity);
          }
        `;
      pcMat = new pc.ShaderMaterial({
        uniqueName: `HusarPoints_${hasMap ? 'map' : 'dot'}_${this.id}`,
        attributes: {
          vertex_position: pc.SEMANTIC_POSITION,
        },
        vertexGLSL: vs,
        fragmentGLSL: fs,
      });
      this._pcMats.set(device, pcMat);
      this._pcMatList.add(pcMat);
      this._uColorBuf = new Float32Array(3);
    }

    pcMat.blendType = mapBlendType(this.transparent, this.blending);
    pcMat.depthWrite = this.depthWrite;
    pcMat.depthTest = this.depthTest;
    pcMat.cull = pc.CULLFACE_NONE;
    const cb = this._uColorBuf;
    cb[0] = this.color.r;
    cb[1] = this.color.g;
    cb[2] = this.color.b;
    pcMat.setParameter('uColor', cb);
    pcMat.setParameter('uOpacity', this.opacity);
    pcMat.setParameter('uPointSize', this.size);
    pcMat.setParameter('uScreenH', Math.max(240, device.height || 720));
    if (this.map) {
      const tex = this.map.toPlayCanvasTexture(device);
      if (tex) pcMat.setParameter('uMap', tex);
    }
    return pcMat;
  }
}

export class ShaderMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isShaderMaterial = true;
    this.uniforms = params.uniforms || {};
    this.vertexShader = params.vertexShader || '';
    this.fragmentShader = params.fragmentShader || '';
  }

  toPlayCanvasMaterial(device) {
    let pcMat = this._pcMats.get(device);
    if (!pcMat) {
      const vs = `
        attribute vec3 vertex_position;
        attribute vec2 vertex_texCoord1;
        uniform mat4 matrix_model;
        uniform mat4 matrix_viewProjection;
        varying float vT;
        varying float vSide;
        void main(void) {
          vT = vertex_texCoord1.x;
          vSide = vertex_texCoord1.y;
          gl_Position = matrix_viewProjection * matrix_model * vec4(vertex_position, 1.0);
        }
      `;
      const fs = `${this.fragmentShader}`;
      pcMat = new pc.ShaderMaterial({
        uniqueName: `HusarCustomShader_${this.id}`,
        attributes: {
          vertex_position: pc.SEMANTIC_POSITION,
          vertex_texCoord1: pc.SEMANTIC_TEXCOORD1,
        },
        vertexGLSL: vs,
        fragmentGLSL: fs,
      });
      this._pcMats.set(device, pcMat);
      this._pcMatList.add(pcMat);
      this._vecUniformCache = new Map();
    }

    pcMat.blendType = mapBlendType(this.transparent, this.blending);
    pcMat.depthWrite = this.depthWrite;
    pcMat.depthTest = this.depthTest;
    pcMat.cull = mapCullMode(this.side);

    for (const [key, entry] of Object.entries(this.uniforms)) {
      const val = entry?.value;
      if (val === undefined || val === null) continue;
      if (typeof val === 'number') {
        pcMat.setParameter(key, val);
      } else if (val.isVector2) {
        let buf = this._vecUniformCache.get(key);
        if (!buf || buf.length !== 2) { buf = new Float32Array(2); this._vecUniformCache.set(key, buf); }
        buf[0] = val.x; buf[1] = val.y;
        pcMat.setParameter(key, buf);
      } else if (val.isVector3) {
        let buf = this._vecUniformCache.get(key);
        if (!buf || buf.length !== 3) { buf = new Float32Array(3); this._vecUniformCache.set(key, buf); }
        buf[0] = val.x; buf[1] = val.y; buf[2] = val.z;
        pcMat.setParameter(key, buf);
      } else if (val.isColor) {
        let buf = this._vecUniformCache.get(key);
        if (!buf || buf.length !== 3) { buf = new Float32Array(3); this._vecUniformCache.set(key, buf); }
        buf[0] = val.r; buf[1] = val.g; buf[2] = val.b;
        pcMat.setParameter(key, buf);
      } else if (val.isTexture) {
        const t = val.toPlayCanvasTexture(device);
        if (t) pcMat.setParameter(key, t);
      }
    }
    return pcMat;
  }
}

export class LineBasicMaterial extends Material {
  constructor(params = {}) {
    super(params);
    this.isLineBasicMaterial = true;
    this.color = params.color instanceof Color ? params.color.clone() : new Color(params.color ?? 0xffffff);
  }

  _syncPlayCanvasStandard(device, pcMat) {
    super._syncPlayCanvasStandard(device, pcMat);
    pcMat.useLighting = false;
    pcMat.diffuse.set(0, 0, 0);
    pcMat.emissive.set(this.color.r, this.color.g, this.color.b);
    pcMat.emissiveIntensity = 1.0;
    pcMat.update();
  }
}
