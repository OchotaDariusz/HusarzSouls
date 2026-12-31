/**
 * PlayCanvas-backed Math, Transform, Curve & Raycasting Layer.
 * Uses official PlayCanvas Engine (`playcanvas`) primitives as the underlying math backend.
 */
import * as pc from 'playcanvas';

export const MathUtils = {
  DEG2RAD: pc.math.DEG_TO_RAD,
  RAD2DEG: pc.math.RAD_TO_DEG,
  clamp(value, min, max) {
    return pc.math.clamp(value, min, max);
  },
  lerp(x, y, t) {
    return pc.math.lerp(x, y, t);
  },
  smoothstep(x, min, max) {
    if (x <= min) return 0;
    if (x >= max) return 1;
    const t = (x - min) / (max - min);
    return t * t * (3 - 2 * t);
  },
  degToRad(deg) {
    return deg * pc.math.DEG_TO_RAD;
  },
  radToDeg(rad) {
    return rad * pc.math.RAD_TO_DEG;
  },
  randFloat(low, high) {
    return low + Math.random() * (high - low);
  },
  randFloatSpread(range) {
    return range * (0.5 - Math.random());
  },
  randInt(low, high) {
    return low + Math.floor(Math.random() * (high - low + 1));
  },
  damp(x, y, lambda, dt) {
    return pc.math.lerp(x, y, 1 - Math.exp(-lambda * dt));
  },
  mapLinear(x, a1, a2, b1, b2) {
    return b1 + ((x - a1) * (b2 - b1)) / (a2 - a1);
  },
  euclideanModulo(n, m) {
    return ((n % m) + m) % m;
  },
  generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  },
};

export class Vector2 {
  constructor(x = 0, y = 0) {
    this.isVector2 = true;
    this._pc = new pc.Vec2(x, y);
  }
  get x() { return this._pc.x; }
  set x(v) { this._pc.x = v; }
  get y() { return this._pc.y; }
  set y(v) { this._pc.y = v; }

  set(x, y) { this._pc.set(x, y); return this; }
  setScalar(s) { this._pc.set(s, s); return this; }
  copy(v) { this._pc.set(v.x, v.y); return this; }
  clone() { return new Vector2(this.x, this.y); }
  add(v) { this.x += v.x; this.y += v.y; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; return this; }
  length() { return Math.hypot(this.x, this.y); }
  lengthSq() { return this.x * this.x + this.y * this.y; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y); }
  normalize() {
    const l = this.length() || 1;
    this.x /= l;
    this.y /= l;
    return this;
  }
  lerp(v, t) {
    this.x += (v.x - this.x) * t;
    this.y += (v.y - this.y) * t;
    return this;
  }
  toArray(arr = [], offset = 0) {
    arr[offset] = this.x;
    arr[offset + 1] = this.y;
    return arr;
  }
  fromArray(arr, offset = 0) {
    this.x = arr[offset];
    this.y = arr[offset + 1];
    return this;
  }
  equals(v) { return this.x === v.x && this.y === v.y; }
}

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) {
    this.isVector3 = true;
    this._pc = new pc.Vec3(x, y, z);
  }
  get x() { return this._pc.x; }
  set x(v) { this._pc.x = v; }
  get y() { return this._pc.y; }
  set y(v) { this._pc.y = v; }
  get z() { return this._pc.z; }
  set z(v) { this._pc.z = v; }

  set(x, y, z) { this._pc.set(x, y, z); return this; }
  setX(x) { this._pc.x = x; return this; }
  setY(y) { this._pc.y = y; return this; }
  setZ(z) { this._pc.z = z; return this; }
  setScalar(s) { this._pc.set(s, s, s); return this; }
  copy(v) { this._pc.set(v.x, v.y, v.z); return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }

  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addScalar(s) { this.x += s; this.y += s; this.z += s; return this; }
  addVectors(a, b) { this.set(a.x + b.x, a.y + b.y, a.z + b.z); return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }

  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { this.set(a.x - b.x, a.y - b.y, a.z - b.z); return this; }

  multiply(v) { this.x *= v.x; this.y *= v.y; this.z *= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return s !== 0 ? this.multiplyScalar(1 / s) : this.set(0, 0, 0); }

  negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) { return this.crossVectors(this, v); }
  crossVectors(a, b) {
    const ax = a.x, ay = a.y, az = a.z;
    const bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by;
    this.y = az * bx - ax * bz;
    this.z = ax * by - ay * bx;
    return this;
  }

  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() {
    const len = this.length();
    if (len > 0) this.divideScalar(len);
    return this;
  }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  clampLength(min, max) {
    const len = this.length();
    return this.divideScalar(len || 1).multiplyScalar(pc.math.clamp(len, min, max));
  }

  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
  distanceToSquared(v) {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    const dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }

  lerp(v, alpha) {
    this.x += (v.x - this.x) * alpha;
    this.y += (v.y - this.y) * alpha;
    this.z += (v.z - this.z) * alpha;
    return this;
  }
  lerpVectors(v1, v2, alpha) {
    this.x = v1.x + (v2.x - v1.x) * alpha;
    this.y = v1.y + (v2.y - v1.y) * alpha;
    this.z = v1.z + (v2.z - v1.z) * alpha;
    return this;
  }

  min(v) {
    this.x = Math.min(this.x, v.x);
    this.y = Math.min(this.y, v.y);
    this.z = Math.min(this.z, v.z);
    return this;
  }
  max(v) {
    this.x = Math.max(this.x, v.x);
    this.y = Math.max(this.y, v.y);
    this.z = Math.max(this.z, v.z);
    return this;
  }

  angleTo(v) {
    const denom = Math.sqrt(this.lengthSq() * v.lengthSq());
    if (denom === 0) return Math.PI / 2;
    return Math.acos(pc.math.clamp(this.dot(v) / denom, -1, 1));
  }

  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }

  applyEuler(euler) {
    const q = new Quaternion().setFromEuler(euler);
    return this.applyQuaternion(q);
  }

  applyAxisAngle(axis, angle) {
    const q = new Quaternion().setFromAxisAngle(axis, angle);
    return this.applyQuaternion(q);
  }

  applyMatrix3(m) {
    const x = this.x, y = this.y, z = this.z;
    const e = m.elements;
    this.x = e[0] * x + e[3] * y + e[6] * z;
    this.y = e[1] * x + e[4] * y + e[7] * z;
    this.z = e[2] * x + e[5] * y + e[8] * z;
    return this;
  }

  applyMatrix4(m) {
    const x = this.x, y = this.y, z = this.z;
    const e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15] || 1);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }

  transformDirection(m) {
    const x = this.x, y = this.y, z = this.z;
    const e = m.elements;
    this.x = e[0] * x + e[4] * y + e[8] * z;
    this.y = e[1] * x + e[5] * y + e[9] * z;
    this.z = e[2] * x + e[6] * y + e[10] * z;
    return this.normalize();
  }

  setFromMatrixPosition(m) {
    const e = m.elements;
    this.x = e[12];
    this.y = e[13];
    this.z = e[14];
    return this;
  }

  setFromMatrixColumn(m, index) {
    return this.fromArray(m.elements, index * 4);
  }

  project(camera) {
    camera.updateMatrixWorld?.();
    if (!camera.matrixWorldInverse) {
      camera.matrixWorldInverse = new Matrix4();
    }
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    return this;
  }

  unproject(camera) {
    camera.updateMatrixWorld?.();
    const invProj = new Matrix4().copy(camera.projectionMatrix).invert();
    this.applyMatrix4(invProj).applyMatrix4(camera.matrixWorld);
    return this;
  }

  fromBufferAttribute(attr, index) {
    this.x = attr.getX(index);
    this.y = attr.getY(index);
    this.z = attr.getZ(index);
    return this;
  }

  toArray(arr = [], offset = 0) {
    arr[offset] = this.x;
    arr[offset + 1] = this.y;
    arr[offset + 2] = this.z;
    return arr;
  }

  fromArray(arr, offset = 0) {
    this.x = arr[offset];
    this.y = arr[offset + 1];
    this.z = arr[offset + 2];
    return this;
  }

  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
}

function srgbToLinearChannel(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgbChannel(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
}

export class Color {
  constructor(r, g, b) {
    this.isColor = true;
    this._pc = new pc.Color(1, 1, 1, 1);
    if (g === undefined && b === undefined) {
      if (r !== undefined) this.set(r);
    } else {
      this.setRGB(r ?? 1, g ?? 1, b ?? 1);
    }
  }
  get r() { return this._pc.r; }
  set r(v) { this._pc.r = v; }
  get g() { return this._pc.g; }
  set g(v) { this._pc.g = v; }
  get b() { return this._pc.b; }
  set b(v) { this._pc.b = v; }

  set(value) {
    if (value === undefined || value === null) return this;
    if (value.isColor) return this.copy(value);
    if (typeof value === 'number') return this.setHex(value);
    if (typeof value === 'string') return this.setStyle(value);
    return this;
  }

  setHex(hex) {
    hex = Math.floor(hex);
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    this._pc.set(r, g, b, 1);
    return this;
  }

  setRGB(r, g, b) {
    this._pc.set(r, g, b, 1);
    return this;
  }

  setStyle(style) {
    const s = String(style).trim();
    if (s.startsWith('#')) {
      let hex = s.slice(1);
      if (hex.length === 3) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      }
      const n = parseInt(hex.slice(0, 6), 16);
      if (Number.isFinite(n)) return this.setHex(n);
    }
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (rgbMatch) {
      return this.setRGB(
        Number(rgbMatch[1]) / 255,
        Number(rgbMatch[2]) / 255,
        Number(rgbMatch[3]) / 255
      );
    }
    const named = {
      white: 0xffffff,
      black: 0x000000,
      red: 0xff0000,
      green: 0x008000,
      blue: 0x0000ff,
      yellow: 0xffff00,
      cyan: 0x00ffff,
      magenta: 0xff00ff,
      gray: 0x808080,
      grey: 0x808080,
    };
    if (named[s.toLowerCase()] !== undefined) return this.setHex(named[s.toLowerCase()]);
    return this;
  }

  setHSL(h, s, l) {
    h = ((h % 1) + 1) % 1;
    s = pc.math.clamp(s, 0, 1);
    l = pc.math.clamp(l, 0, 1);
    if (s === 0) return this.setRGB(l, l, l);
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return this.setRGB(hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3));
  }

  getHex() {
    const r = Math.round(pc.math.clamp(this.r, 0, 1) * 255);
    const g = Math.round(pc.math.clamp(this.g, 0, 1) * 255);
    const b = Math.round(pc.math.clamp(this.b, 0, 1) * 255);
    return (r << 16) | (g << 8) | b;
  }

  getHexString() {
    return ('000000' + this.getHex().toString(16)).slice(-6);
  }

  getStyle() {
    const r = Math.round(pc.math.clamp(this.r, 0, 1) * 255);
    const g = Math.round(pc.math.clamp(this.g, 0, 1) * 255);
    const b = Math.round(pc.math.clamp(this.b, 0, 1) * 255);
    return `rgb(${r},${g},${b})`;
  }

  copy(c) { this._pc.set(c.r, c.g, c.b, 1); return this; }
  clone() { return new Color(this.r, this.g, this.b); }
  lerp(c, t) {
    this.r += (c.r - this.r) * t;
    this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t;
    return this;
  }
  lerpColors(c1, c2, t) {
    this.r = c1.r + (c2.r - c1.r) * t;
    this.g = c1.g + (c2.g - c1.g) * t;
    this.b = c1.b + (c2.b - c1.b) * t;
    return this;
  }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  multiply(c) { this.r *= c.r; this.g *= c.g; this.b *= c.b; return this; }
  convertSRGBToLinear() {
    this.r = srgbToLinearChannel(this.r);
    this.g = srgbToLinearChannel(this.g);
    this.b = srgbToLinearChannel(this.b);
    return this;
  }
  convertLinearToSRGB() {
    this.r = linearToSrgbChannel(this.r);
    this.g = linearToSrgbChannel(this.g);
    this.b = linearToSrgbChannel(this.b);
    return this;
  }
  equals(c) { return this.r === c.r && this.g === c.g && this.b === c.b; }
  toPlayCanvasColor() { return new pc.Color(this.r, this.g, this.b, 1); }
}

export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') {
    this.isEuler = true;
    this._x = x;
    this._y = y;
    this._z = z;
    this._order = order;
    this._onChangeCallback = null;
  }
  _onChange(cb) { this._onChangeCallback = cb; return this; }
  get x() { return this._x; }
  set x(v) { this._x = v; this._onChangeCallback?.(); }
  get y() { return this._y; }
  set y(v) { this._y = v; this._onChangeCallback?.(); }
  get z() { return this._z; }
  set z(v) { this._z = v; this._onChangeCallback?.(); }
  get order() { return this._order; }
  set order(v) { this._order = v; this._onChangeCallback?.(); }

  set(x, y, z, order = this._order) {
    this._x = x;
    this._y = y;
    this._z = z;
    this._order = order;
    this._onChangeCallback?.();
    return this;
  }
  copy(e) {
    return this.set(e.x, e.y, e.z, e.order || this._order);
  }
  clone() { return new Euler(this._x, this._y, this._z, this._order); }

  setFromQuaternion(q, order = this._order, update = true) {
    const m = new Matrix4().makeRotationFromQuaternion(q);
    return this.setFromRotationMatrix(m, order, update);
  }

  setFromRotationMatrix(m, order = this._order, update = true) {
    const te = m.elements;
    const m11 = te[0], m12 = te[4], m13 = te[8];
    const m21 = te[1], m22 = te[5], m23 = te[9];
    const m31 = te[2], m32 = te[6], m33 = te[10];
    const clamp = pc.math.clamp;

    if (order === 'XYZ') {
      this._y = Math.asin(clamp(m13, -1, 1));
      if (Math.abs(m13) < 0.9999999) {
        this._x = Math.atan2(-m23, m33);
        this._z = Math.atan2(-m12, m11);
      } else {
        this._x = Math.atan2(m32, m22);
        this._z = 0;
      }
    } else if (order === 'YXZ') {
      this._x = Math.asin(-clamp(m23, -1, 1));
      if (Math.abs(m23) < 0.9999999) {
        this._y = Math.atan2(m13, m33);
        this._z = Math.atan2(m21, m22);
      } else {
        this._y = Math.atan2(-m31, m11);
        this._z = 0;
      }
    } else if (order === 'ZXY') {
      this._x = Math.asin(clamp(m32, -1, 1));
      if (Math.abs(m32) < 0.9999999) {
        this._y = Math.atan2(-m31, m33);
        this._z = Math.atan2(-m12, m22);
      } else {
        this._y = 0;
        this._z = Math.atan2(m21, m11);
      }
    } else {
      this._y = Math.asin(clamp(m13, -1, 1));
      if (Math.abs(m13) < 0.9999999) {
        this._x = Math.atan2(-m23, m33);
        this._z = Math.atan2(-m12, m11);
      } else {
        this._x = Math.atan2(m32, m22);
        this._z = 0;
      }
    }
    this._order = order;
    if (update) this._onChangeCallback?.();
    return this;
  }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.isQuaternion = true;
    this._pc = new pc.Quat(x, y, z, w);
    this._onChangeCallback = null;
  }
  _onChange(cb) { this._onChangeCallback = cb; return this; }
  get x() { return this._pc.x; }
  set x(v) { this._pc.x = v; this._onChangeCallback?.(); }
  get y() { return this._pc.y; }
  set y(v) { this._pc.y = v; this._onChangeCallback?.(); }
  get z() { return this._pc.z; }
  set z(v) { this._pc.z = v; this._onChangeCallback?.(); }
  get w() { return this._pc.w; }
  set w(v) { this._pc.w = v; this._onChangeCallback?.(); }

  set(x, y, z, w) {
    this._pc.set(x, y, z, w);
    this._onChangeCallback?.();
    return this;
  }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
  identity() { return this.set(0, 0, 0, 1); }

  normalize() {
    this._pc.normalize();
    this._onChangeCallback?.();
    return this;
  }
  invert() {
    this._pc.invert();
    this._onChangeCallback?.();
    return this;
  }
  multiply(q) { return this.multiplyQuaternions(this, q); }
  premultiply(q) { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a, b) {
    const qax = a.x, qay = a.y, qaz = a.z, qaw = a.w;
    const qbx = b.x, qby = b.y, qbz = b.z, qbw = b.w;
    return this.set(
      qax * qbw + qaw * qbx + qay * qbz - qaz * qby,
      qay * qbw + qaw * qby + qaz * qbx - qax * qbz,
      qaz * qbw + qaw * qbz + qax * qby - qay * qbx,
      qaw * qbw - qax * qbx - qay * qby - qaz * qbz
    );
  }

  setFromEuler(euler, update = true) {
    const x = euler.x, y = euler.y, z = euler.z, order = euler.order || 'XYZ';
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    let qx = 0, qy = 0, qz = 0, qw = 1;
    switch (order) {
      case 'XYZ':
        qx = s1 * c2 * c3 + c1 * s2 * s3;
        qy = c1 * s2 * c3 - s1 * c2 * s3;
        qz = c1 * c2 * s3 + s1 * s2 * c3;
        qw = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'YXZ':
        qx = s1 * c2 * c3 + c1 * s2 * s3;
        qy = c1 * s2 * c3 - s1 * c2 * s3;
        qz = c1 * c2 * s3 - s1 * s2 * c3;
        qw = c1 * c2 * c3 + s1 * s2 * s3;
        break;
      case 'ZXY':
        qx = s1 * c2 * c3 - c1 * s2 * s3;
        qy = c1 * s2 * c3 + s1 * c2 * s3;
        qz = c1 * c2 * s3 + s1 * s2 * c3;
        qw = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'ZYX':
        qx = s1 * c2 * c3 - c1 * s2 * s3;
        qy = c1 * s2 * c3 + s1 * c2 * s3;
        qz = c1 * c2 * s3 - s1 * s2 * c3;
        qw = c1 * c2 * c3 + s1 * s2 * s3;
        break;
      case 'YZX':
        qx = s1 * c2 * c3 + c1 * s2 * s3;
        qy = c1 * s2 * c3 + s1 * c2 * s3;
        qz = c1 * c2 * s3 - s1 * s2 * c3;
        qw = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'XZY':
        qx = s1 * c2 * c3 - c1 * s2 * s3;
        qy = c1 * s2 * c3 - s1 * c2 * s3;
        qz = c1 * c2 * s3 + s1 * s2 * c3;
        qw = c1 * c2 * c3 + s1 * s2 * s3;
        break;
    }
    this._pc.set(qx, qy, qz, qw);
    if (update) this._onChangeCallback?.();
    return this;
  }

  setFromAxisAngle(axis, angle) {
    const half = angle / 2;
    const s = Math.sin(half);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(half));
  }

  setFromUnitVectors(vFrom, vTo) {
    let r = vFrom.dot(vTo) + 1;
    if (r < Number.EPSILON) {
      r = 0;
      if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
        this._pc.set(-vFrom.y, vFrom.x, 0, r);
      } else {
        this._pc.set(0, -vFrom.z, vFrom.y, r);
      }
    } else {
      this._pc.set(
        vFrom.y * vTo.z - vFrom.z * vTo.y,
        vFrom.z * vTo.x - vFrom.x * vTo.z,
        vFrom.x * vTo.y - vFrom.y * vTo.x,
        r
      );
    }
    return this.normalize();
  }

  setFromRotationMatrix(m) {
    const te = m.elements;
    const m11 = te[0], m12 = te[4], m13 = te[8];
    const m21 = te[1], m22 = te[5], m23 = te[9];
    const m31 = te[2], m32 = te[6], m33 = te[10];
    const trace = m11 + m22 + m33;
    let s;
    if (trace > 0) {
      s = 0.5 / Math.sqrt(trace + 1.0);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    } else if (m11 > m22 && m11 > m33) {
      s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    } else if (m22 > m33) {
      s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    } else {
      s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
      return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
    }
  }

  slerp(qb, t) {
    this._pc.slerp(this._pc, qb._pc || qb, t);
    this._onChangeCallback?.();
    return this;
  }

  slerpQuaternions(qa, qb, t) {
    this._pc.slerp(qa._pc || qa, qb._pc || qb, t);
    this._onChangeCallback?.();
    return this;
  }

  toArray(arr = [], offset = 0) {
    arr[offset] = this.x;
    arr[offset + 1] = this.y;
    arr[offset + 2] = this.z;
    arr[offset + 3] = this.w;
    return arr;
  }
  fromArray(arr, offset = 0) {
    return this.set(arr[offset], arr[offset + 1], arr[offset + 2], arr[offset + 3]);
  }
}

export class Matrix3 {
  constructor() {
    this.isMatrix3 = true;
    this.elements = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  }
  setFromMatrix4(m) {
    const me = m.elements;
    const e = this.elements;
    e[0] = me[0]; e[1] = me[1]; e[2] = me[2];
    e[3] = me[4]; e[4] = me[5]; e[5] = me[6];
    e[6] = me[8]; e[7] = me[9]; e[8] = me[10];
    return this;
  }
  invert() {
    const te = this.elements;
    const n11 = te[0], n21 = te[1], n31 = te[2];
    const n12 = te[3], n22 = te[4], n32 = te[5];
    const n13 = te[6], n23 = te[7], n33 = te[8];
    const t11 = n33 * n22 - n32 * n23;
    const t12 = n32 * n13 - n33 * n12;
    const t13 = n23 * n12 - n22 * n13;
    const det = n11 * t11 + n21 * t12 + n31 * t13;
    if (det === 0) {
      te.fill(0);
      return this;
    }
    const detInv = 1 / det;
    te[0] = t11 * detInv;
    te[1] = (n31 * n23 - n33 * n21) * detInv;
    te[2] = (n32 * n21 - n31 * n22) * detInv;
    te[3] = t12 * detInv;
    te[4] = (n33 * n11 - n31 * n13) * detInv;
    te[5] = (n31 * n12 - n32 * n11) * detInv;
    te[6] = t13 * detInv;
    te[7] = (n21 * n13 - n23 * n11) * detInv;
    te[8] = (n22 * n11 - n21 * n12) * detInv;
    return this;
  }
  transpose() {
    const m = this.elements;
    let tmp;
    tmp = m[1]; m[1] = m[3]; m[3] = tmp;
    tmp = m[2]; m[2] = m[6]; m[6] = tmp;
    tmp = m[5]; m[5] = m[7]; m[7] = tmp;
    return this;
  }
  getNormalMatrix(matrix4) {
    return this.setFromMatrix4(matrix4).invert().transpose();
  }
  clone() {
    const m = new Matrix3();
    m.elements.set(this.elements);
    return m;
  }
}

export class Matrix4 {
  constructor() {
    this.isMatrix4 = true;
    this._pc = new pc.Mat4();
    this.elements = this._pc.data;
  }
  identity() { this._pc.setIdentity(); return this; }
  copy(m) { this.elements.set(m.elements); return this; }
  clone() { const m = new Matrix4(); m.copy(this); return m; }
  fromArray(arr, offset = 0) {
    for (let i = 0; i < 16; i++) this.elements[i] = arr[offset + i];
    return this;
  }
  toArray(arr = [], offset = 0) {
    for (let i = 0; i < 16; i++) arr[offset + i] = this.elements[i];
    return arr;
  }
  compose(pos, q, scale) {
    const te = this.elements;
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = scale.x, sy = scale.y, sz = scale.z;

    te[0] = (1 - (yy + zz)) * sx;
    te[1] = (xy + wz) * sx;
    te[2] = (xz - wy) * sx;
    te[3] = 0;
    te[4] = (xy - wz) * sy;
    te[5] = (1 - (xx + zz)) * sy;
    te[6] = (yz + wx) * sy;
    te[7] = 0;
    te[8] = (xz + wy) * sz;
    te[9] = (yz - wx) * sz;
    te[10] = (1 - (xx + yy)) * sz;
    te[11] = 0;
    te[12] = pos.x;
    te[13] = pos.y;
    te[14] = pos.z;
    te[15] = 1;
    return this;
  }
  decompose(pos, q, scale) {
    const te = this.elements;
    let sx = Math.hypot(te[0], te[1], te[2]);
    const sy = Math.hypot(te[4], te[5], te[6]);
    const sz = Math.hypot(te[8], te[9], te[10]);
    if (this.determinant() < 0) sx = -sx;
    pos.set(te[12], te[13], te[14]);
    const rot = new Matrix4().copy(this);
    const invX = sx ? 1 / sx : 0;
    const invY = sy ? 1 / sy : 0;
    const invZ = sz ? 1 / sz : 0;
    rot.elements[0] *= invX; rot.elements[1] *= invX; rot.elements[2] *= invX;
    rot.elements[4] *= invY; rot.elements[5] *= invY; rot.elements[6] *= invY;
    rot.elements[8] *= invZ; rot.elements[9] *= invZ; rot.elements[10] *= invZ;
    q.setFromRotationMatrix(rot);
    scale.set(sx, sy, sz);
    return this;
  }
  determinant() {
    const te = this.elements;
    const n11 = te[0], n12 = te[4], n13 = te[8], n14 = te[12];
    const n21 = te[1], n22 = te[5], n23 = te[9], n24 = te[13];
    const n31 = te[2], n32 = te[6], n33 = te[10], n34 = te[14];
    const n41 = te[3], n42 = te[7], n43 = te[11], n44 = te[15];
    return (
      n41 * (n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34) +
      n42 * (n11 * n23 * n34 - n11 * n24 * n33 + n14 * n21 * n33 - n13 * n21 * n34 + n13 * n24 * n31 - n14 * n23 * n31) +
      n43 * (n11 * n24 * n32 - n11 * n22 * n34 - n14 * n21 * n32 + n12 * n21 * n34 + n14 * n22 * n31 - n12 * n24 * n31) +
      n44 * (-n13 * n22 * n31 - n11 * n23 * n32 + n11 * n22 * n33 + n13 * n21 * n32 - n12 * n21 * n33 + n12 * n23 * n31)
    );
  }
  multiply(m) { return this.multiplyMatrices(this, m); }
  premultiply(m) { return this.multiplyMatrices(m, this); }
  multiplyMatrices(a, b) {
    this._pc.mul2(a._pc || a, b._pc || b);
    return this;
  }
  invert() {
    this._pc.invert();
    return this;
  }
  makeTranslation(x, y, z) {
    this._pc.setTranslate(x, y, z);
    return this;
  }
  makeScale(x, y, z) {
    this._pc.setScale(x, y, z);
    return this;
  }
  makeRotationFromQuaternion(q) {
    return this.compose(new Vector3(0, 0, 0), q, new Vector3(1, 1, 1));
  }
  makeRotationX(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    this.identity();
    this.elements[5] = c; this.elements[9] = -s;
    this.elements[6] = s; this.elements[10] = c;
    return this;
  }
  makeRotationY(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    this.identity();
    this.elements[0] = c; this.elements[8] = s;
    this.elements[2] = -s; this.elements[10] = c;
    return this;
  }
  makeRotationZ(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    this.identity();
    this.elements[0] = c; this.elements[4] = -s;
    this.elements[1] = s; this.elements[5] = c;
    return this;
  }
  makePerspective(left, right, top, bottom, near, far) {
    const te = this.elements;
    const x = (2 * near) / (right - left);
    const y = (2 * near) / (top - bottom);
    const a = (right + left) / (right - left);
    const b = (top + bottom) / (top - bottom);
    const c = -(far + near) / (far - near);
    const d = (-2 * far * near) / (far - near);
    te[0] = x; te[4] = 0; te[8] = a; te[12] = 0;
    te[1] = 0; te[5] = y; te[9] = b; te[13] = 0;
    te[2] = 0; te[6] = 0; te[10] = c; te[14] = d;
    te[3] = 0; te[7] = 0; te[11] = -1; te[15] = 0;
    return this;
  }
  lookAt(eye, target, up) {
    const z = new Vector3().subVectors(eye, target);
    if (z.lengthSq() === 0) z.z = 1;
    z.normalize();
    const x = new Vector3().crossVectors(up, z);
    if (x.lengthSq() === 0) {
      if (Math.abs(up.z) === 1) z.x += 0.0001;
      else z.z += 0.0001;
      z.normalize();
      x.crossVectors(up, z);
    }
    x.normalize();
    const y = new Vector3().crossVectors(z, x);
    const te = this.elements;
    te[0] = x.x; te[4] = y.x; te[8] = z.x;
    te[1] = x.y; te[5] = y.y; te[9] = z.y;
    te[2] = x.z; te[6] = y.z; te[10] = z.z;
    return this;
  }
}

export class Box3 {
  constructor(
    min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity)
  ) {
    this.isBox3 = true;
    this.min = min;
    this.max = max;
  }
  makeEmpty() {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    return this;
  }
  isEmpty() {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }
  clone() { return new Box3(this.min.clone(), this.max.clone()); }
  copy(box) { this.min.copy(box.min); this.max.copy(box.max); return this; }
  expandByPoint(p) {
    this.min.min(p);
    this.max.max(p);
    return this;
  }
  union(box) {
    this.min.min(box.min);
    this.max.max(box.max);
    return this;
  }
  getCenter(target = new Vector3()) {
    return this.isEmpty()
      ? target.set(0, 0, 0)
      : target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }
  getSize(target = new Vector3()) {
    return this.isEmpty() ? target.set(0, 0, 0) : target.subVectors(this.max, this.min);
  }
  toPlayCanvasBoundingBox() {
    const center = this.getCenter(new Vector3());
    const half = this.getSize(new Vector3()).multiplyScalar(0.5);
    return new pc.BoundingBox(center._pc, half._pc);
  }
  setFromBufferAttribute(attr) {
    this.makeEmpty();
    const v = new Vector3();
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i);
      this.expandByPoint(v);
    }
    return this;
  }
  setFromObject(object) {
    this.makeEmpty();
    object.updateMatrixWorld?.(true);
    const v = new Vector3();
    object.traverse?.((node) => {
      if (node.isMesh && node.geometry?.attributes?.position) {
        const pos = node.geometry.attributes.position;
        const mw = node.matrixWorld;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mw);
          this.expandByPoint(v);
        }
      }
    });
    return this;
  }
}

export class CatmullRomCurve3 {
  constructor(points = [], closed = false, curveType = 'centripetal', tension = 0.5) {
    this.points = points;
    this.closed = closed;
    this.curveType = curveType;
    this.tension = tension;
  }
  getPoint(t, optionalTarget = new Vector3()) {
    const points = this.points;
    const l = points.length;
    if (l === 0) return optionalTarget.set(0, 0, 0);
    if (l === 1) return optionalTarget.copy(points[0]);

    const p = (l - (this.closed ? 0 : 1)) * pc.math.clamp(t, 0, 1);
    let intPoint = Math.floor(p);
    let weight = p - intPoint;
    if (this.closed) {
      intPoint = ((intPoint % l) + l) % l;
    } else if (weight === 0 && intPoint === l - 1) {
      intPoint = l - 2;
      weight = 1;
    }

    const p0 = this.closed || intPoint > 0
      ? points[(intPoint - 1 + l) % l]
      : new Vector3().subVectors(points[0], points[1]).add(points[0]);
    const p1 = points[intPoint % l];
    const p2 = points[(intPoint + 1) % l];
    const p3 = this.closed || intPoint + 2 < l
      ? points[(intPoint + 2) % l]
      : new Vector3().subVectors(points[l - 1], points[l - 2]).add(points[l - 1]);

    const t2 = weight * weight;
    const t3 = t2 * weight;
    const calc = (a, b, c, d) =>
      0.5 * (
        (2 * b) +
        (-a + c) * weight +
        (2 * a - 5 * b + 4 * c - d) * t2 +
        (-a + 3 * b - 3 * c + d) * t3
      );

    return optionalTarget.set(
      calc(p0.x, p1.x, p2.x, p3.x),
      calc(p0.y, p1.y, p2.y, p3.y),
      calc(p0.z, p1.z, p2.z, p3.z)
    );
  }
  getPoints(divisions = 5) {
    const out = [];
    for (let i = 0; i <= divisions; i++) out.push(this.getPoint(i / divisions));
    return out;
  }
  getTangent(t, optionalTarget = new Vector3()) {
    const delta = 0.0001;
    let t1 = t - delta;
    let t2 = t + delta;
    if (t1 < 0) t1 = 0;
    if (t2 > 1) t2 = 1;
    const pt1 = this.getPoint(t1);
    const pt2 = this.getPoint(t2);
    return optionalTarget.copy(pt2).sub(pt1).normalize();
  }
  getTangentAt(u, optionalTarget = new Vector3()) {
    return this.getTangent(u, optionalTarget);
  }
  getPointAt(u, optionalTarget = new Vector3()) {
    return this.getPoint(u, optionalTarget);
  }
}

export class Raycaster {
  constructor() {
    this.ray = {
      origin: new Vector3(),
      direction: new Vector3(0, 0, -1),
      _pcRay: new pc.Ray(),
    };
    this.near = 0;
    this.far = Infinity;
  }

  setFromCamera(coords, camera) {
    camera.updateMatrixWorld?.(true);
    this.ray.origin.setFromMatrixPosition(camera.matrixWorld);
    this.ray.direction
      .set(coords.x, coords.y, 0.5)
      .unproject(camera)
      .sub(this.ray.origin)
      .normalize();
    this.ray._pcRay.origin.copy(this.ray.origin._pc);
    this.ray._pcRay.direction.copy(this.ray.direction._pc);
  }

  intersectObjects(objects, recursive = true, target = []) {
    const hits = target;
    const visited = new Set();
    const visit = (obj) => {
      if (!obj || !obj.visible || visited.has(obj)) return;
      visited.add(obj);
      if (obj.isMesh && obj.geometry?.attributes?.position) {
        this._intersectMesh(obj, hits);
      }
      if (recursive && obj.children) {
        for (const child of obj.children) visit(child);
      }
    };
    for (const o of objects) visit(o);
    hits.sort((a, b) => a.distance - b.distance);
    return hits;
  }

  _intersectMesh(mesh, hits) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos || pos.count < 3) return;
    mesh.updateMatrixWorld?.(true);
    const invMat = new Matrix4().copy(mesh.matrixWorld).invert();
    const localOrig = this.ray.origin.clone().applyMatrix4(invMat);
    const localEnd = this.ray.origin.clone().add(this.ray.direction).applyMatrix4(invMat);
    const localDir = localEnd.sub(localOrig).normalize();

    const index = geo.index;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const v0 = new Vector3();
    const v1 = new Vector3();
    const v2 = new Vector3();
    const e1 = new Vector3();
    const e2 = new Vector3();
    const pvec = new Vector3();
    const tvec = new Vector3();
    const qvec = new Vector3();

    let bestDist = Infinity;
    let bestPoint = null;
    const rendered = mesh.renderedPositions;
    let bestFaceIndex = -1;
    let bestNormal = null;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (rendered) {
        v0.fromArray(rendered, i0 * 3);
        v1.fromArray(rendered, i1 * 3);
        v2.fromArray(rendered, i2 * 3);
      } else {
        v0.fromBufferAttribute(pos, i0);
        v1.fromBufferAttribute(pos, i1);
        v2.fromBufferAttribute(pos, i2);
      }

      e1.subVectors(v1, v0);
      e2.subVectors(v2, v0);
      pvec.crossVectors(localDir, e2);
      const det = e1.dot(pvec);
      if (Math.abs(det) < 1e-8) continue;
      const invDet = 1 / det;
      tvec.subVectors(localOrig, v0);
      const u = tvec.dot(pvec) * invDet;
      if (u < 0 || u > 1) continue;
      qvec.crossVectors(tvec, e1);
      const v = localDir.dot(qvec) * invDet;
      if (v < 0 || u + v > 1) continue;
      const distLocal = e2.dot(qvec) * invDet;
      if (distLocal <= 1e-6) continue;

      const worldPt = localOrig.clone().addScaledVector(localDir, distLocal).applyMatrix4(mesh.matrixWorld);
      const worldDist = worldPt.distanceTo(this.ray.origin);
      if (worldDist < this.near || worldDist > this.far || worldDist >= bestDist) continue;
      bestDist = worldDist;
      bestPoint = worldPt;
      bestFaceIndex = t;
      bestNormal = new Vector3().crossVectors(e1, e2).normalize();
    }

    if (bestPoint) {
      hits.push({
        distance: bestDist,
        point: bestPoint,
        object: mesh,
        faceIndex: bestFaceIndex,
        face: { normal: bestNormal },
      });
    }
  }
}
