import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const remap = (v, a, b) => clamp((v - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const sstep = (a, b, v) => smooth(remap(v, a, b));
export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const damp = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));

/** Deterministic random, so every visit builds the same city and the same chip. */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A camera track: keyframes at progress stops. Positions and targets ride
 * centripetal Catmull-Rom curves through every key; each segment is eased, so
 * the camera settles at a key and leaves it smoothly.
 */
export class Track {
  constructor(keys) {
    this.keys = keys;
    this.pos = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(...k.pos)), false, 'centripetal');
    this.tgt = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(...k.target)), false, 'centripetal');
    this._p = new THREE.Vector3();
    this._t = new THREE.Vector3();
  }
  sample(t, ease = smoother) {
    const k = this.keys;
    t = clamp(t);
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1].t) i++;
    const local = ease(remap(t, k[i].t, k[i + 1].t));
    const u = (i + local) / (k.length - 1);
    this.pos.getPoint(u, this._p);
    this.tgt.getPoint(u, this._t);
    const a = k[i], b = k[i + 1];
    return {
      pos: this._p,
      target: this._t,
      fov: lerp(a.fov ?? 35, b.fov ?? 35, local),
      ox: lerp(a.ox ?? 0, b.ox ?? 0, local),
      oy: lerp(a.oy ?? 0, b.oy ?? 0, local),
      roll: lerp(a.roll ?? 0, b.roll ?? 0, local),
    };
  }
}

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
/** Place a camera from a track sample, with pointer sway and a framing offset (fractions of the view). */
export function applyCamera(camera, s, pointer, sway = 0.25, view) {
  camera.position.copy(s.pos);
  camera.lookAt(s.target);
  if (sway) {
    camera.getWorldDirection(_up);
    _right.crossVectors(_up, camera.up).normalize();
    _up.crossVectors(_right, _up).normalize();
    const d = camera.position.distanceTo(s.target);
    camera.position.addScaledVector(_right, pointer.x * sway * d * 0.06);
    camera.position.addScaledVector(_up, pointer.y * sway * d * 0.04);
    camera.lookAt(s.target);
  }
  if (s.roll) camera.rotateZ(s.roll);
  if (camera.fov !== s.fov) {
    camera.fov = s.fov;
  }
  // Framing: shift the projection so the subject sits off-centre without turning the camera.
  const w = view.w, h = view.h;
  const ox = view.portrait ? 0 : s.ox;
  const oy = view.portrait ? (s.oyPortrait ?? s.oy) : s.oy;
  if (ox || oy) camera.setViewOffset(w, h, -ox * w, oy * h, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
