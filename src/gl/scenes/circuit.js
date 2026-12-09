import * as THREE from 'three';
import { Track, applyCamera, rng, sstep, lerp } from '../util.js';

const FOG = new THREE.Color('#05070b');

const BUILDING_VERT = /* glsl */ `
attribute vec4 aInfo;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec4 vInfo;
varying float vDepth;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vInfo = aInfo;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const BUILDING_FRAG = /* glsl */ `
uniform vec3 uFog;
uniform float uDensity;
uniform vec3 uGlowA;
uniform vec3 uGlowB;
uniform float uPower;
uniform float uTime;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec4 vInfo;
varying float vDepth;
void main() {
  float top = step(0.5, vN.y);
  float ex = 0.5 - abs(vLocal.x);
  float ez = 0.5 - abs(vLocal.z);
  float rim = top * (1.0 - smoothstep(0.0, 0.035, min(ex, ez)));
  float side = 1.0 - top;
  float floors = side * step(0.9, fract(vWorld.y * 2.4 + vInfo.w * 7.0)) * vInfo.x;
  float flicker = 0.75 + 0.25 * sin(uTime * (1.0 + vInfo.w * 3.0) + vInfo.w * 40.0);
  vec3 base = vec3(0.018, 0.022, 0.03) + top * vec3(0.018, 0.024, 0.03);
  float lit = 0.55 + 0.75 * max(dot(vN, normalize(vec3(-0.35, 0.8, 0.45))), 0.0);
  vec3 col = base * lit;
  col += vec3(0.05, 0.07, 0.09) * exp(-vWorld.y * 2.5) * side;
  vec3 glow = mix(uGlowA, uGlowB, vInfo.y);
  col += glow * (rim * (0.25 + vInfo.x * 1.6) + floors * 0.9 * flicker) * uPower;
  float fog = 1.0 - exp(-uDensity * uDensity * vDepth * vDepth);
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
}
`;

const GROUND_VERT = /* glsl */ `
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const GROUND_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 uFog;
uniform float uDensity;
uniform vec3 uGate;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec3 col = texture2D(map, vWorld.xz / 22.0).rgb * 1.1;
  // faint sheen down the avenue, the gate reflected in the floor
  float lane = exp(-abs(vWorld.x) * 0.35);
  col += uGate * lane * 0.035 * smoothstep(40.0, -220.0, vWorld.z);
  float fog = 1.0 - exp(-uDensity * uDensity * vDepth * vDepth);
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
}
`;

const TRACE_VERT = /* glsl */ `
attribute vec4 aLane;
varying float vCoord;
varying float vAcross;
varying vec4 vLane;
varying float vDepth;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vCoord = mix(wp.z, wp.x, aLane.x);
  vAcross = uv.x;
  vLane = aLane;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const TRACE_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uDensity;
uniform float uPower;
varying float vCoord;
varying float vAcross;
varying vec4 vLane;
varying float vDepth;
void main() {
  float across = exp(-pow((vAcross - 0.5) * 2.0, 2.0) * 9.0);
  float f = fract(-vCoord / 18.0 - uTime * vLane.z + vLane.y);
  float dash = pow(f, 22.0) * 4.0 + pow(f, 4.0) * 0.25;
  float base = 0.07;
  float fog = exp(-uDensity * uDensity * vDepth * vDepth);
  vec3 col = uColor * (base + dash) * across * vLane.w * fog * uPower;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Chapter 2 — inside the die. A dark city of logic: blocks for buildings,
 * glowing traces for streets, requests racing toward a gate on the horizon.
 * One request runs beside the camera and carries its context in the HUD.
 */
export class CircuitScene {
  constructor({ dieDark, dot, quality }) {
    this.tone = 'dark';
    const scene = (this.scene = new THREE.Scene());
    scene.background = FOG.clone();
    scene.fog = new THREE.FogExp2(FOG, 0.03);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    const R = rng(23);
    const density = 0.022;

    // Ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 600),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: dieDark.map }, uFog: { value: FOG }, uDensity: { value: density }, uGate: { value: new THREE.Color(0.6, 1.4, 1.6) } },
        vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -150;
    scene.add(ground);

    // City blocks
    const NX = quality.mobile ? 16 : 26;
    const NZ = quality.mobile ? 100 : 140;
    const cells = [];
    for (let i = -NX; i <= NX; i++) {
      if (Math.abs(i) <= 1 || i % 4 === 0) continue;
      for (let j = 0; j < NZ; j++) {
        if (j % 6 === 0) continue;
        if (R() < 0.18) continue;
        cells.push([i, j]);
      }
    }
    const bgeo = new THREE.BoxGeometry(1, 1, 1);
    bgeo.translate(0, 0.5, 0);
    const info = new Float32Array(cells.length * 4);
    const buildings = new THREE.InstancedMesh(bgeo, new THREE.ShaderMaterial({
      uniforms: {
        uFog: { value: FOG }, uDensity: { value: density }, uPower: { value: 1 }, uTime: { value: 0 },
        uGlowA: { value: new THREE.Color(0.25, 0.95, 1.1) }, uGlowB: { value: new THREE.Color(0.9, 0.95, 1.0) },
      },
      vertexShader: BUILDING_VERT, fragmentShader: BUILDING_FRAG,
    }), cells.length);
    this.buildingMat = buildings.material;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    cells.forEach(([i, j], k) => {
      const near = Math.abs(i) <= 3;
      let h = 0.15 + Math.pow(R(), 3) * 3.6;
      if (R() < 0.04) h = 4.5 + R() * 5;
      if (near) h *= 0.55;
      const w = 1.45 + R() * 0.4;
      const d = 1.45 + R() * 0.4;
      p.set(i * 2 + (R() - 0.5) * 0.2, 0, 12 - j * 2 + (R() - 0.5) * 0.2);
      s.set(w, h, d);
      m.compose(p, q, s);
      buildings.setMatrixAt(k, m);
      info[k * 4] = R() < 0.22 ? 0.4 + R() * 0.6 : R() * 0.12;
      info[k * 4 + 1] = R() < 0.7 ? 0 : 1;
      info[k * 4 + 2] = h;
      info[k * 4 + 3] = R();
    });
    buildings.geometry.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
    buildings.frustumCulled = false;
    scene.add(buildings);

    // Traces along the streets
    const lanes = [];
    const zStart = 14, zEnd = 12 - NZ * 2;
    for (let i = -NX; i <= NX; i++) {
      if (i % 4 !== 0) continue;
      if (i === 0) continue;
      lanes.push({ axis: 0, x: i * 2, z: (zStart + zEnd) / 2, len: zStart - zEnd, w: 0.16, power: 0.55 + R() * 0.45 });
    }
    for (const x of [-1.05, -0.35, 0.35, 1.05]) lanes.push({ axis: 0, x, z: (zStart + zEnd) / 2, len: zStart - zEnd, w: 0.14, power: 1.2 });
    for (let j = 0; j < NZ; j += 6) {
      lanes.push({ axis: 1, x: 0, z: 12 - j * 2, len: NX * 4 + 4, w: 0.12, power: 0.35 + R() * 0.4 });
    }
    const tgeo = new THREE.PlaneGeometry(1, 1);
    tgeo.rotateX(-Math.PI / 2);
    const laneAttr = new Float32Array(lanes.length * 4);
    const traces = new THREE.InstancedMesh(tgeo, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.3, 1.1, 1.25) }, uDensity: { value: density * 0.8 }, uPower: { value: 1 } },
      vertexShader: TRACE_VERT, fragmentShader: TRACE_FRAG,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }), lanes.length);
    this.traceMat = traces.material;
    lanes.forEach((L, k) => {
      if (L.axis === 0) { p.set(L.x, 0.012, L.z); s.set(L.w, 1, L.len); }
      else { p.set(L.x, 0.011, L.z); s.set(L.len, 1, L.w); }
      // uv.x runs across the lane for z-lanes; for x-lanes swap via rotation
      const rq = new THREE.Quaternion();
      if (L.axis === 1) { rq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); s.set(L.w, 1, L.len); }
      m.compose(p, rq, s);
      traces.setMatrixAt(k, m);
      laneAttr[k * 4] = L.axis;
      laneAttr[k * 4 + 1] = R();
      laneAttr[k * 4 + 2] = 0.12 + R() * 0.2;
      laneAttr[k * 4 + 3] = L.power;
    });
    traces.geometry.setAttribute('aLane', new THREE.InstancedBufferAttribute(laneAttr, 4));
    traces.frustumCulled = false;
    scene.add(traces);

    // Request packets
    const zLanes = lanes.filter((l) => l.axis === 0);
    const PK = quality.mobile ? 140 : 280;
    this.packets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.06, 0.8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), PK);
    this.packetData = [];
    const teal = new THREE.Color(0.45, 1.55, 1.8);
    const white = new THREE.Color(1.4, 1.5, 1.6);
    const warm = new THREE.Color(2.0, 0.65, 0.3);
    for (let k = 0; k < PK; k++) {
      const lane = zLanes[Math.floor(R() * zLanes.length)];
      const c = R() < 0.08 ? warm : R() < 0.5 ? white : teal;
      this.packets.setColorAt(k, c);
      this.packetData.push({ x: lane.x, z: zStart - R() * (zStart - zEnd), speed: 7 + R() * 12, span: zStart - zEnd });
    }
    this.packets.frustumCulled = false;
    scene.add(this.packets);
    this.zStart = zStart;

    // The request we follow
    this.hero = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.9, 2.0) }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(0.35, 1.1, 1.3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    halo.scale.set(1.6, 1.6, 1);
    this.hero.add(halo);
    scene.add(this.hero);

    // Signal sources: three towers with beams rising from them
    this.sources = [];
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.5, 1.8), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const [x, z, h] of [[-6.6, -58, 8], [8.6, -70, 10], [-9.4, -84, 7]]) {
      // The building shader reads instance data, so each tower is an instanced draw of one.
      const tgeo2 = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      tgeo2.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array([1, 1, h, R()]), 4));
      const inst = new THREE.InstancedMesh(tgeo2, this.buildingMat, 1);
      m.compose(p.set(x, 0, z), q, s.set(2.2, h, 2.2));
      inst.setMatrixAt(0, m);
      scene.add(inst);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 60, 8, 1, true), beamMat);
      beam.position.set(x, h + 30, z);
      scene.add(beam);
      this.sources.push(new THREE.Vector3(x, h + 0.3, z));
    }

    // The gate glowing on the horizon
    this.gate = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(10, 0.22, 16, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.9, 2.0), fog: false }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(0.4, 0.8, 1.05), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0.26 }));
    glow.scale.set(70, 70, 1);
    this.gate.add(ring, glow);
    this.gate.position.set(0, 9, zEnd - 30);
    scene.add(this.gate);

    this.track = new Track([
      { t: 0.0, pos: [0, 17, 17], target: [0, 0, -4], fov: 52, ox: 0.08 },
      { t: 0.22, pos: [0, 3.0, 4], target: [0, 1.1, -30], fov: 44, ox: 0.12, oyPortrait: 0.0 },
      { t: 0.55, pos: [1.6, 2.1, -24], target: [0.4, 1.7, -60], fov: 44, ox: 0.12 },
      { t: 0.82, pos: [0, 3.0, -50], target: [0, 5.5, -130], fov: 46, ox: 0.08 },
      { t: 1.0, pos: [0, 7.0, -78], target: [0, 9, -320], fov: 50, ox: 0 },
    ]);

    this._m = m; this._p = p; this._q = q; this._s = s;
    this.anchors = { request: new THREE.Vector3(), s0: this.sources[0], s1: this.sources[1], s2: this.sources[2] };
    this.time = 0;
  }

  update(local, time, dt, pointer, view, still) {
    const t = still ? 2.0 : time;
    this.traceMat.uniforms.uTime.value = t;
    this.buildingMat.uniforms.uTime.value = t;
    const power = 0.7 + sstep(0.0, 0.25, local) * 0.3;
    this.traceMat.uniforms.uPower.value = power;

    const { _m: m, _p: p, _q: q, _s: s } = this;
    s.set(1, 1, 1);
    for (let k = 0; k < this.packetData.length; k++) {
      const d = this.packetData[k];
      if (!still) {
        d.z -= d.speed * dt;
        if (d.z < this.zStart - d.span) d.z += d.span;
      }
      m.compose(p.set(d.x, 0.06, d.z), q, s);
      this.packets.setMatrixAt(k, m);
    }
    this.packets.instanceMatrix.needsUpdate = true;

    const cam = this.track.sample(local);
    applyCamera(this.camera, cam, pointer, 0.3, view);
    const camZ = cam.pos.z;
    this.hero.position.set(0.35, 0.07, camZ - 9 - Math.sin(t * 0.7) * 0.4);
    this.anchors.request.copy(this.hero.position).add(new THREE.Vector3(0, 0.1, 0));

    return { bloom: 0.5, exposure: 1.0 };
  }
}
