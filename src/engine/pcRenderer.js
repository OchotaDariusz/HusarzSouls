/**
 * PlayCanvas-backed WebGLRenderer & GPU Post-Processing Pipeline (Bloom, Chromatic, Parry Impact).
 * Wraps a genuine `pc.Application` instance with explicit frame rendering.
 */
import * as pc from 'playcanvas';
import {
  ACESFilmicToneMapping,
  LinearToneMapping,
  NoToneMapping,
  PCFSoftShadowMap,
} from './pcMaterials.js';
import { Vector2 } from './pcMath.js';

const QUAD_VERTEX_GLSL = /* glsl */ `
  attribute vec2 aPosition;
  varying vec2 vUv0;
  void main(void) {
    gl_Position = vec4(aPosition, 0.0, 1.0);
    vUv0 = (aPosition.xy + 1.0) * 0.5;
  }
`;

function createPostShader(device, name, fragmentBody) {
  return pc.ShaderUtils.createShader(device, {
    uniqueName: name,
    attributes: {
      aPosition: pc.SEMANTIC_POSITION,
    },
    vertexGLSL: QUAD_VERTEX_GLSL,
    fragmentGLSL: fragmentBody,
  });
}

class UnrealBloomPostEffect extends pc.PostEffect {
  constructor(device, strength = 0.38, radius = 0.42, threshold = 0.92) {
    super(device);
    this.strength = strength;
    this.radius = radius;
    this.threshold = threshold;
    this.enabled = true;

    this._rtA = null;
    this._rtB = null;
    this._rtW = 0;
    this._rtH = 0;

    this._brightShader = createPostShader(
      device,
      'HusarBloomBright',
      /* glsl */ `
      uniform sampler2D uColorBuffer;
      uniform float uThreshold;
      varying vec2 vUv0;
      void main(void) {
        vec3 col = texture2D(uColorBuffer, vUv0).rgb;
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float soft = smoothstep(uThreshold * 0.72, uThreshold * 1.15, lum);
        gl_FragColor = vec4(col * soft, 1.0);
      }`
    );

    this._blurShader = createPostShader(
      device,
      'HusarBloomBlur',
      /* glsl */ `
      uniform sampler2D uColorBuffer;
      uniform vec2 uDirection;
      varying vec2 vUv0;
      void main(void) {
        vec3 sum = texture2D(uColorBuffer, vUv0).rgb * 0.227027;
        sum += texture2D(uColorBuffer, clamp(vUv0 + uDirection * 1.3846, 0.0, 1.0)).rgb * 0.316216;
        sum += texture2D(uColorBuffer, clamp(vUv0 - uDirection * 1.3846, 0.0, 1.0)).rgb * 0.316216;
        sum += texture2D(uColorBuffer, clamp(vUv0 + uDirection * 3.2308, 0.0, 1.0)).rgb * 0.070270;
        sum += texture2D(uColorBuffer, clamp(vUv0 - uDirection * 3.2308, 0.0, 1.0)).rgb * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }`
    );

    this._compositeShader = createPostShader(
      device,
      'HusarBloomComposite',
      /* glsl */ `
      uniform sampler2D uColorBuffer;
      uniform sampler2D uBloomBuffer;
      uniform float uStrength;
      varying vec2 vUv0;
      void main(void) {
        vec4 base = texture2D(uColorBuffer, vUv0);
        vec3 bloom = texture2D(uBloomBuffer, vUv0).rgb;
        gl_FragColor = vec4(base.rgb + bloom * uStrength, base.a);
      }`
    );

    this._passThroughShader = createPostShader(
      device,
      'HusarBloomPassThrough',
      /* glsl */ `
      uniform sampler2D uColorBuffer;
      varying vec2 vUv0;
      void main(void) {
        gl_FragColor = texture2D(uColorBuffer, vUv0);
      }`
    );
  }

  _ensureTargets(w, h) {
    const rw = Math.max(64, Math.floor(w * 0.5));
    const rh = Math.max(64, Math.floor(h * 0.5));
    if (this._rtA && this._rtW === rw && this._rtH === rh) return;
    this._destroyTargets();
    const mk = (name) => {
      const tex = new pc.Texture(this.device, {
        width: rw,
        height: rh,
        format: pc.PIXELFORMAT_RGBA8,
        mipmaps: false,
        minFilter: pc.FILTER_LINEAR,
        magFilter: pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      });
      return new pc.RenderTarget({ name, colorBuffer: tex, depth: false });
    };
    this._rtA = mk('HusarBloomA');
    this._rtB = mk('HusarBloomB');
    this._rtW = rw;
    this._rtH = rh;
  }

  _destroyTargets() {
    if (this._rtA) { this._rtA.colorBuffer?.destroy(); this._rtA.destroy(); this._rtA = null; }
    if (this._rtB) { this._rtB.colorBuffer?.destroy(); this._rtB.destroy(); this._rtB = null; }
  }

  destroy() {
    this._destroyTargets();
    this._brightShader?.destroy?.();
    this._blurShader?.destroy?.();
    this._compositeShader?.destroy?.();
    this._passThroughShader?.destroy?.();
  }

  render(inputTarget, outputTarget, rect) {
    const scope = this.device.scope;
    if (!this.enabled || this.strength <= 0.005) {
      scope.resolve('uColorBuffer').setValue(inputTarget.colorBuffer);
      this.drawQuad(outputTarget, this._passThroughShader, rect);
      return;
    }

    const w = inputTarget?.width || this.device.width;
    const h = inputTarget?.height || this.device.height;
    this._ensureTargets(w, h);

    // 1. Bright extract
    scope.resolve('uColorBuffer').setValue(inputTarget.colorBuffer);
    scope.resolve('uThreshold').setValue(this.threshold);
    this.drawQuad(this._rtA, this._brightShader);

    // 2. Separable Gaussian blur (2 passes)
    const spread = Math.max(0.5, this.radius * 3.0);
    scope.resolve('uColorBuffer').setValue(this._rtA.colorBuffer);
    scope.resolve('uDirection').setValue([spread / this._rtW, 0]);
    this.drawQuad(this._rtB, this._blurShader);

    scope.resolve('uColorBuffer').setValue(this._rtB.colorBuffer);
    scope.resolve('uDirection').setValue([0, spread / this._rtH]);
    this.drawQuad(this._rtA, this._blurShader);

    // 3. Additive composite back onto output target
    scope.resolve('uColorBuffer').setValue(inputTarget.colorBuffer);
    scope.resolve('uBloomBuffer').setValue(this._rtA.colorBuffer);
    scope.resolve('uStrength').setValue(this.strength);
    this.drawQuad(outputTarget, this._compositeShader, rect);
  }
}

class CustomShaderPostEffect extends pc.PostEffect {
  constructor(device, shaderDef, id) {
    super(device);
    this.enabled = true;
    this.uniforms = {};
    for (const [k, v] of Object.entries(shaderDef.uniforms || {})) {
      this.uniforms[k] = {
        value: v?.value?.clone ? v.value.clone() : v?.value,
      };
    }

    const rawFrag = (shaderDef.fragmentShader || '')
      .replace(/uniform\s+sampler2D\s+tDiffuse\s*;/g, 'uniform sampler2D uColorBuffer;')
      .replace(/texture2D\s*\(\s*tDiffuse\s*,/g, 'texture2D(uColorBuffer,')
      .replace(/varying\s+vec2\s+vUv\s*;/g, 'varying vec2 vUv0;')
      .replace(/\bvUv\b/g, 'vUv0');

    this._shader = createPostShader(
      device,
      `HusarPost_${id}`,
      `${rawFrag}`
    );
    this._passThrough = createPostShader(
      device,
      `HusarPassThrough_${id}`,
      /* glsl */ `
      uniform sampler2D uColorBuffer;
      varying vec2 vUv0;
      void main(void) {
        gl_FragColor = texture2D(uColorBuffer, vUv0);
      }`
    );
  }

  render(inputTarget, outputTarget, rect) {
    const scope = this.device.scope;
    scope.resolve('uColorBuffer').setValue(inputTarget.colorBuffer);

    const intensity = this.uniforms.uIntensity?.value;
    if (!this.enabled || (typeof intensity === 'number' && intensity <= 0.001)) {
      this.drawQuad(outputTarget, this._passThrough, rect);
      return;
    }

    for (const [k, entry] of Object.entries(this.uniforms)) {
      if (k === 'tDiffuse') continue;
      const val = entry?.value;
      if (val === undefined || val === null) continue;
      if (typeof val === 'number') scope.resolve(k).setValue(val);
      else if (val.isVector2) scope.resolve(k).setValue([val.x, val.y]);
      else if (val.isVector3) scope.resolve(k).setValue([val.x, val.y, val.z]);
      else if (val.isColor) scope.resolve(k).setValue([val.r, val.g, val.b]);
    }
    this.drawQuad(outputTarget, this._shader, rect);
  }

  destroy() {
    this._shader?.destroy?.();
    this._passThrough?.destroy?.();
  }
}

export class WebGLRenderer {
  constructor(options = {}) {
    const canvas = options.canvas || document.createElement('canvas');
    this.domElement = canvas;
    this._pixelRatio = 1;
    this._width = canvas.width || window.innerWidth || 800;
    this._height = canvas.height || window.innerHeight || 600;
    this.toneMapping = ACESFilmicToneMapping;
    this.toneMappingExposure = 1.0;

    this.shadowMap = {
      enabled: true,
      type: PCFSoftShadowMap,
    };

    const app = new pc.Application(canvas, {
      graphicsDeviceOptions: {
        antialias: options.antialias !== false,
        powerPreference: options.powerPreference || 'high-performance',
        alpha: Boolean(options.alpha),
        preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer),
      },
    });
    this._app = app;
    this._device = app.graphicsDevice;

    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_FIXED, this._width, this._height);
    app.autoRender = false;
    app.start();

    app.scene.exposure = this.toneMappingExposure;

    // Dedicated root entity for the synced scene graph
    this._sceneRoot = new pc.Entity('HusarSceneRoot', app);
    app.root.addChild(this._sceneRoot);

    // Dedicated PlayCanvas camera entity
    this._clearColor = new pc.Color(0.04, 0.04, 0.06, 1);
    this._camEntity = new pc.Entity('HusarMainCamera', app);
    this._camEntity.addComponent('camera', {
      clearColor: this._clearColor,
      fov: 56,
      nearClip: 0.1,
      farClip: 260,
      toneMapping: pc.TONEMAP_ACES,
      gammaCorrection: pc.GAMMA_SRGB,
    });
    app.root.addChild(this._camEntity);

    // Expose PlayCanvas app handle for inspection/debugging
    canvas.__pcApp = app;
    if (typeof window !== 'undefined' && !window.__PLAYCANVAS_APP__) {
      window.__PLAYCANVAS_APP__ = app;
    }

    this.capabilities = {
      getMaxAnisotropy: () => this._device?.maxAnisotropy || 4,
    };
  }

  getPlayCanvasApp() {
    return this._app;
  }

  setPixelRatio(ratio) {
    this._pixelRatio = Math.max(1, Math.min(2, Number(ratio) || 1));
    this._applySize();
  }

  getPixelRatio() {
    return this._pixelRatio;
  }

  setSize(width, height, updateStyle = true) {
    this._width = Math.max(1, Math.floor(width));
    this._height = Math.max(1, Math.floor(height));
    if (updateStyle) {
      this.domElement.style.width = `${this._width}px`;
      this.domElement.style.height = `${this._height}px`;
    }
    this._applySize();
  }

  _applySize() {
    const rw = Math.max(1, Math.floor(this._width * this._pixelRatio));
    const rh = Math.max(1, Math.floor(this._height * this._pixelRatio));
    this._app.setCanvasResolution(pc.RESOLUTION_FIXED, rw, rh);
    this._device.setResolution(rw, rh);
  }

  _syncSceneAndCamera(scene, camera) {
    const app = this._app;
    if (!scene || !camera) return;

    // Tone mapping & exposure (PlayCanvas 2.x stores toneMapping/gammaCorrection on CameraComponent)
    let pcToneMap = pc.TONEMAP_ACES;
    if (this.toneMapping === LinearToneMapping || this.toneMapping === NoToneMapping) {
      pcToneMap = pc.TONEMAP_LINEAR;
    }
    app.scene.exposure = this.toneMappingExposure;

    // Background clear color (reused Color instance — zero alloc)
    if (scene.background?.isColor) {
      this._clearColor.set(scene.background.r, scene.background.g, scene.background.b, 1);
      this._camEntity.camera.clearColor = this._clearColor;
    }

    // Fog (PlayCanvas 2.x exposes read-only FogParams object on scene.fog)
    if (scene.fog?.isFogExp2) {
      app.scene.fog.type = pc.FOG_EXP2;
      app.scene.fog.color.set(scene.fog.color.r, scene.fog.color.g, scene.fog.color.b);
      app.scene.fog.density = scene.fog.density;
    } else {
      app.scene.fog.type = pc.FOG_NONE;
    }

    // Update world matrices on camera & scene once
    camera.updateMatrixWorld?.(true);
    scene.updateMatrixWorld?.(true);

    // Sync camera entity
    const camComp = this._camEntity.camera;
    camComp.fov = camera.fov || 56;
    camComp.nearClip = Math.max(0.01, camera.near || 0.1);
    camComp.farClip = Math.max(camComp.nearClip + 1, camera.far || 260);
    camComp.toneMapping = pcToneMap;
    camComp.gammaCorrection = pc.GAMMA_SRGB;
    this._camEntity.setPosition(camera.position.x, camera.position.y, camera.position.z);
    this._camEntity.setRotation(camera.quaternion._pc);

    // Single combined traversal: syncs LODs, entities, transforms, meshes, and shadow flags
    scene.syncToPlayCanvas(app, this._sceneRoot, true, camera, this.shadowMap.enabled);
  }

  compile(scene, camera) {
    this._syncSceneAndCamera(scene, camera);
    try {
      this._app.render();
    } catch (err) {
      console.warn('[PlayCanvas] Warmup compile warning:', err?.message || err);
    }
  }

  render(scene, camera) {
    this._syncSceneAndCamera(scene, camera);
    this._app.render();
  }

  dispose() {
    try {
      const queue = this._camEntity?.camera?.postEffects;
      if (queue?.effects) {
        for (const fx of queue.effects) fx?.destroy?.();
      }
      if (typeof window !== 'undefined' && window.__PLAYCANVAS_APP__ === this._app) {
        window.__PLAYCANVAS_APP__ = null;
      }
      this._app.destroy();
    } catch {
      // ignore teardown errors
    }
  }
}

export class RenderPass {
  constructor(scene, camera) {
    this.isRenderPass = true;
    this.scene = scene;
    this.camera = camera;
    this.enabled = true;
  }
}

export class UnrealBloomPass {
  constructor(resolution, strength = 0.38, radius = 0.42, threshold = 0.92) {
    this.isUnrealBloomPass = true;
    this.resolution = resolution || new Vector2(1280, 720);
    this.strength = strength;
    this.radius = radius;
    this.threshold = threshold;
    this.enabled = true;
    this._effect = null;
  }
  _attach(device, queue) {
    if (!this._effect) {
      this._effect = new UnrealBloomPostEffect(device, this.strength, this.radius, this.threshold);
      queue.addEffect(this._effect);
    }
  }
  _sync() {
    if (!this._effect) return;
    this._effect.enabled = this.enabled;
    this._effect.strength = this.strength;
    this._effect.radius = this.radius;
    this._effect.threshold = this.threshold;
  }
}

let _shaderPassCounter = 1;
export class ShaderPass {
  constructor(shaderDef) {
    this.isShaderPass = true;
    this.shaderDef = shaderDef;
    this.enabled = true;
    this.uniforms = {};
    for (const [k, v] of Object.entries(shaderDef.uniforms || {})) {
      this.uniforms[k] = {
        value: v?.value?.clone ? v.value.clone() : v?.value,
      };
    }
    this._effect = null;
    this._id = _shaderPassCounter++;
  }
  _attach(device, queue) {
    if (!this._effect) {
      this._effect = new CustomShaderPostEffect(device, this.shaderDef, this._id);
      this._effect.uniforms = this.uniforms;
      queue.addEffect(this._effect);
    }
  }
  _sync() {
    if (!this._effect) return;
    this._effect.enabled = this.enabled;
    this._effect.uniforms = this.uniforms;
  }
}

export class OutputPass {
  constructor() {
    this.isOutputPass = true;
    this.enabled = true;
  }
}

export class EffectComposer {
  constructor(renderer) {
    this.renderer = renderer;
    this.passes = [];
    this._attached = false;
  }
  addPass(pass) {
    this.passes.push(pass);
    const queue = this.renderer._camEntity?.camera?.postEffects;
    if (queue && typeof pass._attach === 'function') {
      pass._attach(this.renderer._device, queue);
    }
  }
  setSize(width, height) {
    this.renderer.setSize(width, height, false);
  }
  setPixelRatio(ratio) {
    this.renderer.setPixelRatio(ratio);
  }
  render() {
    let scene = null;
    let camera = null;
    for (const pass of this.passes) {
      if (pass.isRenderPass) {
        scene = pass.scene;
        camera = pass.camera;
      } else if (typeof pass._sync === 'function') {
        pass._sync();
      }
    }
    if (scene && camera) {
      this.renderer.render(scene, camera);
    }
  }
}
