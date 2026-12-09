import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const COMMON = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/**
 * Renders the one or two live scenes into their own multisampled targets and
 * cuts between them. Two cuts:
 *  0 — a stepped edge, like a run of circuit traces, sweeping up the screen;
 *      the old scene lifts away, the new one rises and settles.
 *  1 — a round portal opening from the centre, for passing through the iris.
 * The edge carries a bright line, a band of row displacement and a colour
 * split that is strongest at the cut.
 */
const MIX_FRAG = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uMix;
uniform float uMode;
uniform float uAspect;
uniform float uTime;
uniform vec3 uEdge;
varying vec2 vUv;
${COMMON}

vec3 splitSample(sampler2D t, vec2 uv, vec2 dir, float amt) {
  vec3 c;
  c.r = texture2D(t, uv + dir * amt).r;
  c.g = texture2D(t, uv + dir * amt * 0.35).g;
  c.b = texture2D(t, uv - dir * amt * 0.6).b;
  return c;
}

void main() {
  vec2 uv = vUv;
  float t = uMix;
  if (t <= 0.0001) { gl_FragColor = vec4(texture2D(tA, uv).rgb, 1.0); return; }
  if (t >= 0.9999) { gl_FragColor = vec4(texture2D(tB, uv).rgb, 1.0); return; }

  vec2 uvA = uv;
  vec2 uvB = uv;
  float d;      // signed distance to the cut: negative shows scene B
  vec2 dir;
  float flash = 0.0;

  if (uMode < 0.5) {
    float x = uv.x * uAspect;
    float cell = floor(x * 7.0 + 0.5);
    float jag = (hash12(vec2(cell, 3.7)) - 0.5) * 0.11;
    float fine = (hash12(vec2(floor(x * 46.0), 1.3)) - 0.5) * 0.012;
    float e = mix(-0.32, 1.32, t);
    d = (uv.y + (uv.x - 0.5) * 0.2 + jag + fine) - e;
    uvA.y -= t * 0.24;
    uvB.y += (1.0 - t) * 0.26;
    uvB = 0.5 + (uvB - 0.5) / mix(1.18, 1.0, t);
    dir = normalize(vec2(0.18, 1.0));
  } else {
    vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
    float ti = t * t * (3.0 - 2.0 * t);
    float r = mix(0.0, 0.75 * length(vec2(uAspect, 1.0)), ti);
    float wob = (hash12(vec2(floor(atan(p.y, p.x) * 9.0 / 3.14159), 7.0)) - 0.5) * 0.018;
    d = length(p) - r + wob;
    uvA = 0.5 + (uv - 0.5) / (1.0 + ti * 0.9);
    uvB = 0.5 + (uv - 0.5) / mix(1.6, 1.0, ti);
    dir = normalize(uv - 0.5 + 1e-5);
    flash = sin(3.14159 * t);
  }

  float band = exp(-abs(d) * 16.0);
  float row = floor(uv.y * 70.0);
  float glitch = (hash12(vec2(row, floor(uTime * 30.0))) - 0.5) * 0.07 * band;
  uvA.x += glitch;
  uvB.x += glitch;
  float amt = 0.018 * band + 0.004 * sin(3.14159 * t);

  vec3 a = splitSample(tA, uvA, dir, amt);
  vec3 b = splitSample(tB, uvB, dir, amt);
  float m = smoothstep(-0.0015, 0.0015, d);
  vec3 col = mix(b, a, m);

  float line = exp(-abs(d) * 520.0) + exp(-abs(d) * 60.0) * 0.18;
  float life = sin(3.14159 * t);
  col += uEdge * line * life;
  // Hide the iris-to-verdict cut in a haze of the verdict scene's own fog (#aab1bc, linear), not a white flash.
  col = mix(col, vec3(0.40, 0.44, 0.50), flash * flash * 0.55 * (uMode > 0.5 ? 1.0 : 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SceneMixPass extends Pass {
  constructor(width, height, samples) {
    super();
    const opts = { type: THREE.HalfFloatType, samples, depthBuffer: true };
    this.rtA = new THREE.WebGLRenderTarget(width, height, opts);
    this.rtB = new THREE.WebGLRenderTarget(width, height, opts);
    this.uniforms = {
      tA: { value: this.rtA.texture },
      tB: { value: this.rtB.texture },
      uMix: { value: 0 },
      uMode: { value: 0 },
      uAspect: { value: width / height },
      uTime: { value: 0 },
      uEdge: { value: new THREE.Color(2.2, 3.4, 3.6) },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: MIX_FRAG, depthTest: false, depthWrite: false,
    }));
    this.a = null; // { scene, camera }
    this.b = null;
  }
  setSize(w, h) {
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.uniforms.uAspect.value = w / h;
  }
  render(renderer, writeBuffer) {
    const mix = this.uniforms.uMix.value;
    if (this.a && mix < 0.9999) {
      renderer.setRenderTarget(this.rtA);
      renderer.clear();
      renderer.render(this.a.scene, this.a.camera);
    }
    if (this.b && mix > 0.0001) {
      renderer.setRenderTarget(this.rtB);
      renderer.clear();
      renderer.render(this.b.scene, this.b.camera);
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.quad.dispose();
  }
}

/** Last pass, in display space: edge colour split that grows with scroll speed, vignette, grain, fade. */
const FINAL_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uCA;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform float uAspect;
uniform float uFade;
uniform vec3 uFadeColor;
uniform vec2 uRes;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
  float amt = uCA * r2;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + c * amt).r;
  col.g = texture2D(tDiffuse, uv + c * amt * 0.4).g;
  col.b = texture2D(tDiffuse, uv - c * amt * 0.5).b;
  float v = smoothstep(1.15, 0.2, length(c * vec2(uAspect * 0.75, 1.0)));
  col *= mix(1.0, v, uVignette);
  float n = hash12(uv * uRes + fract(uTime * 7.31) * 100.0) - 0.5;
  col += n * uGrain;
  col = mix(uFadeColor, col, uFade);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function finalPassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uCA: { value: 0.01 },
      uVignette: { value: 0.35 },
      uGrain: { value: 0.035 },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uFade: { value: 0 },
      uFadeColor: { value: new THREE.Color('#b4bac4') },
      uRes: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: VERT,
    fragmentShader: FINAL_FRAG,
    depthTest: false,
    depthWrite: false,
  });
}
