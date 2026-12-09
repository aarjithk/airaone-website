import * as THREE from 'three';
import { Track, applyCamera, rng, sstep, lerp, clamp } from '../util.js';

const BG = new THREE.Color('#05070a');

const LIGHT_FRAG = /* glsl */ `
uniform float uPower;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p);
  float core = exp(-r * r * 28.0) * 1.5 + exp(-r * 6.0) * 0.45;
  float rays = 0.85 + 0.15 * sin(atan(p.y, p.x) * 18.0 + uTime * 0.3);
  vec3 col = mix(vec3(0.6, 0.95, 1.05), vec3(0.95, 1.0, 1.02), smoothstep(0.25, 0.0, r)) * core * rays * uPower;
  gl_FragColor = vec4(col, 1.0);
}
`;
const SHAFT_FRAG = /* glsl */ `
uniform float uPower;
varying vec2 vUv;
void main() {
  float a = pow(1.0 - vUv.y, 2.0) * 0.1 * uPower;
  gl_FragColor = vec4(vec3(0.9, 1.1, 1.2) * a, 1.0);
}
`;
const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/**
 * Chapter 3 — the policy gate. An iris of metal blades sits in a dark wall,
 * light waiting behind it. Three rings of policy — context, posture and
 * governance — turn until they lock into line; then the blades open and the
 * camera passes through.
 */
export class IrisScene {
  constructor({ env, quality }) {
    this.tone = 'dark';
    const scene = (this.scene = new THREE.Scene());
    scene.background = BG.clone();
    scene.fog = new THREE.FogExp2(BG, 0.018);
    scene.environment = env;
    scene.environmentIntensity = 0.12;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
    const R = (this.R = 3);
    const rnd = rng(31);

    const key = new THREE.PointLight('#e8f7ff', 60, 40, 2);
    key.position.set(-4, 5, 9);
    const fill = new THREE.PointLight('#5fe6f2', 25, 30, 2);
    fill.position.set(6, -3, 6);
    scene.add(key, fill, new THREE.AmbientLight('#20262f', 0.6));

    // Light behind the gate
    this.lightMat = new THREE.ShaderMaterial({ uniforms: { uPower: { value: 1 }, uTime: { value: 0 } }, vertexShader: UV_VERT, fragmentShader: LIGHT_FRAG, fog: false });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), this.lightMat);
    back.position.z = -4;
    scene.add(back);

    // Wall with the housing
    const metal = new THREE.MeshPhysicalMaterial({ color: '#171b22', metalness: 0.9, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const wall = new THREE.Mesh(new THREE.RingGeometry(R * 1.0, R * 14, 160, 1), new THREE.MeshStandardMaterial({ color: '#0b0e13', metalness: 0.6, roughness: 0.55 }));
    wall.position.z = 0.5;
    scene.add(wall);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 1.02, 0.16, 24, 200), new THREE.MeshPhysicalMaterial({ color: '#c9d0d8', metalness: 1, roughness: 0.22, clearcoat: 1 }));
    rim.position.z = 0.54;
    scene.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(R * 1.2, 0.05, 12, 200), metal);
    rim2.position.z = 0.54;
    scene.add(rim2);

    // Iris blades
    const N = (this.N = 10);
    const S = R;
    const shape = new THREE.Shape();
    const x0 = -0.35 * S, x1 = 1.7 * S, H = 2.4 * S;
    shape.moveTo(x0, 0);
    shape.quadraticCurveTo((x0 + x1) / 2, -0.12 * S, x1, 0);
    shape.lineTo(x1, H);
    shape.lineTo(x0, H);
    shape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelSegments: 2, curveSegments: 24 });
    const bladeMat = new THREE.MeshPhysicalMaterial({
      color: '#1e232b', metalness: 0.85, roughness: 0.34, iridescence: 0.6, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 300, iridescenceThicknessMaximum: 700, clearcoat: 0.8,
    });
    // a glowing line along each blade's cutting edge, so the aperture reads as an iris
    const edgeCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x0, 0, 0), new THREE.Vector3((x0 + x1) / 2, -0.12 * S, 0), new THREE.Vector3(x1, 0, 0));
    const edgeGeo = new THREE.TubeGeometry(edgeCurve, 48, 0.014, 6, false);
    this.edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.95, 1.05), fog: false });
    this.blades = [];
    for (let i = 0; i < N; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.z = pivot.userData.base = (i / N) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.z = -0.3 + i * 0.045;
      const edge = new THREE.Mesh(edgeGeo, this.edgeMat);
      edge.position.z = 0.05;
      blade.add(edge);
      pivot.add(blade);
      scene.add(pivot);
      this.blades.push(blade);
    }

    // Tick ring on the wall
    const TICKS = 180;
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 1, 0.01), new THREE.MeshBasicMaterial({ color: '#ffffff' }), TICKS);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < TICKS; i++) {
      const a = (i / TICKS) * Math.PI * 2;
      const long = i % 10 === 0;
      const len = long ? 0.34 : 0.16;
      const r = R * 1.3 + len / 2;
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
      m.compose(p.set(Math.cos(a) * r, Math.sin(a) * r, 0.56), q, s.set(1, len, 1));
      ticks.setMatrixAt(i, m);
      ticks.setColorAt(i, new THREE.Color(long ? 0.9 : 0.35, long ? 0.95 : 0.4, long ? 1.0 : 0.45));
    }
    scene.add(ticks);

    // Policy rings: segmented dials that lock into line
    this.rings = [];
    const ringDefs = [
      { r: R * 1.55, z: 0.8, segs: 5, gap: 0.32, speed: 0.16, color: new THREE.Color(1.05, 1.15, 1.25) },
      { r: R * 1.78, z: 1.1, segs: 7, gap: 0.24, speed: -0.11, color: new THREE.Color(0.3, 1.05, 1.2) },
      { r: R * 2.02, z: 1.4, segs: 3, gap: 0.42, speed: 0.07, color: new THREE.Color(0.9, 1.0, 1.08) },
    ];
    for (const d of ringDefs) {
      const g = new THREE.Group();
      g.position.z = d.z;
      const mat = new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
      const arc = (Math.PI * 2) / d.segs;
      for (let k = 0; k < d.segs; k++) {
        const len = arc - d.gap * (k === 0 ? 1.6 : 1);
        const seg = new THREE.Mesh(new THREE.RingGeometry(d.r - 0.025, d.r + 0.025, 96, 1, k * arc + (k === 0 ? d.gap * 0.8 : d.gap / 2) + Math.PI / 2, len), mat);
        g.add(seg);
      }
      // key marker: a small block that lines up at the top when the ring locks
      const keyBlock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.04), mat);
      keyBlock.position.set(0, d.r, 0);
      g.add(keyBlock);
      scene.add(g);
      this.rings.push({ g, d, offset: rnd() * Math.PI * 2, mat, keyBlock, flash: 0 });
    }

    // Light shaft through the opening
    this.shaftMat = new THREE.ShaderMaterial({ uniforms: { uPower: { value: 0 } }, vertexShader: UV_VERT, fragmentShader: SHAFT_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 2.6, 16, 64, 1, true), this.shaftMat);
    this.shaft.rotation.x = Math.PI / 2;
    this.shaft.position.z = 8;
    scene.add(this.shaft);

    // Requests streaming in toward the gate
    const RQ = quality.mobile ? 70 : 140;
    this.reqs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.7), new THREE.MeshBasicMaterial({ color: '#ffffff' }), RQ);
    this.reqData = [];
    const teal = new THREE.Color(0.4, 1.4, 1.65), white = new THREE.Color(1.25, 1.35, 1.45), warm = new THREE.Color(1.9, 0.6, 0.3);
    for (let k = 0; k < RQ; k++) {
      const a = rnd() * Math.PI * 2, rr = 2 + rnd() * 9;
      this.reqData.push({ sx: Math.cos(a) * rr, sy: Math.sin(a) * rr, t: rnd(), speed: 0.12 + rnd() * 0.18 });
      this.reqs.setColorAt(k, rnd() < 0.1 ? warm : rnd() < 0.5 ? white : teal);
    }
    this.reqs.frustumCulled = false;
    scene.add(this.reqs);

    this.track = new Track([
      { t: 0.0, pos: [-3.2, -1.4, 27], target: [0, 0, 0], fov: 38, ox: 0.2, oy: 0.07, oyPortrait: 0.16 },
      { t: 0.45, pos: [1.2, 0.5, 18], target: [0, 0, 0], fov: 38, ox: 0.18, oy: 0.06, oyPortrait: 0.14 },
      { t: 0.8, pos: [0, 0, 7], target: [0, 0, 0], fov: 42, ox: 0.0 },
      { t: 1.0, pos: [0, 0, -1.2], target: [0, 0, -12], fov: 62, ox: 0 },
    ]);
    this._m = m; this._q = q; this._p = p; this._s = s;
    this.anchors = { ring0: new THREE.Vector3(), ring1: new THREE.Vector3(), ring2: new THREE.Vector3(), center: new THREE.Vector3(0, 0, 0) };
  }

  update(local, time, dt, pointer, view, still) {
    const t = still ? 3.0 : time;
    const open = sstep(0.58, 0.86, local);
    this.lightMat.uniforms.uTime.value = t;
    this.lightMat.uniforms.uPower.value = 0.3 + open * 0.3;
    this.edgeMat.color.setRGB(0.55, 0.95, 1.05).multiplyScalar(1 - open * 0.6);
    this.shaftMat.uniforms.uPower.value = open;

    // Aperture: inner edge distance from the centre
    const a = lerp(0.06, 1.12, open) * this.R;
    const twist = lerp(0.0, -0.32, open);
    for (const b of this.blades) {
      b.position.y = a;
      b.parent.rotation.z = b.parent.userData.base + twist;
    }

    // Rings spin freely, then each locks with its key at the top, one after another
    this.rings.forEach((rg, i) => {
      const li = sstep(0.16 + i * 0.08, 0.34 + i * 0.08, local);
      const goal = [22, 58, 94][i] * Math.PI / 180; // keys settle along the upper-left arc, clear of the text
      const free = rg.offset + t * rg.d.speed * 2.0;
      const wrapped = goal + Math.atan2(Math.sin(free - goal), Math.cos(free - goal));
      rg.g.rotation.z = lerp(wrapped, goal, li);
      const justLocked = li > 0.98 ? 1 : 0;
      rg.mat.opacity = 0.55 + 0.45 * justLocked;
      rg.keyBlock.scale.setScalar(1 + justLocked * 0.4);
    });

    // Requests fly in; they stop at closed blades and pass once the gate is open
    const { _m: m, _q: q, _p: p, _s: s } = this;
    for (let k = 0; k < this.reqData.length; k++) {
      const d = this.reqData[k];
      if (!still) d.t += d.speed * dt;
      if (d.t > 1) d.t -= 1;
      const z = lerp(26, -6, d.t);
      const conv = clamp((26 - z) / 26);
      let x = lerp(d.sx, 0, conv * conv), y = lerp(d.sy, 0, conv * conv);
      let sc = 1;
      if (z < 0.6 && open < 0.5) sc = 0; // held at the blades
      m.compose(p.set(x, y, z), q, s.set(sc, sc, sc));
      this.reqs.setMatrixAt(k, m);
    }
    this.reqs.instanceMatrix.needsUpdate = true;

    const cam = this.track.sample(local);
    applyCamera(this.camera, cam, pointer, 0.3 * (1 - open), view);

    for (let i = 0; i < 3; i++) {
      const rg = this.rings[i];
      rg.keyBlock.getWorldPosition(this.anchors['ring' + i]);
    }
    return { bloom: 0.4, exposure: 1.0 };
  }
}
