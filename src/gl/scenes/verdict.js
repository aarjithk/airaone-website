import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Track, applyCamera, rng, sstep, clamp } from '../util.js';

const BG = new THREE.Color('#a4acb7');

const BEAM_FRAG = /* glsl */ `
uniform float uPower;
varying vec2 vUv;
void main() {
  float a = smoothstep(1.0, 0.0, vUv.y) * uPower;
  gl_FragColor = vec4(vec3(1.4, 1.75, 1.85) * a * 0.55, 1.0);
}
`;
const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const LANES = [
  { id: 'allow', angle: Math.PI * 0.25, color: '#20c9d8', weight: 0.56 },
  { id: 'limit', angle: Math.PI * 0.75, color: '#7b8ea4', weight: 0.16 },
  { id: 'stepup', angle: Math.PI * 1.25, color: '#f0a430', weight: 0.16 },
  { id: 'deny', angle: Math.PI * 1.75, color: '#ff4a2b', weight: 0.12 },
];

/**
 * Chapter 4 — the decision. Requests drop through the light into a hub and
 * leave on one of four lanes: allow, limit, step up, deny. The camera starts
 * straight above and tilts down to the platform's edge.
 */
export class VerdictScene {
  constructor({ env, quality }) {
    this.tone = 'light';
    const scene = (this.scene = new THREE.Scene());
    scene.background = BG.clone();
    scene.fog = new THREE.FogExp2(BG, 0.014);
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
    const rnd = rng(41);

    const sun = new THREE.DirectionalLight('#ffffff', 1.7);
    sun.position.set(4, 12, 6);
    scene.add(sun, new THREE.HemisphereLight('#ffffff', '#8a939e', 0.8));

    const white = new THREE.MeshPhysicalMaterial({ color: '#b9c0c8', roughness: 0.6, metalness: 0.0, clearcoat: 0.3, clearcoatRoughness: 0.45 });
    const grey = new THREE.MeshPhysicalMaterial({ color: '#2f353d', roughness: 0.42, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 });

    // Platform: stepped discs
    const base = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.6, 0.5, 128), grey);
    base.position.y = -0.25;
    const step = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.8, 0.3, 128), white);
    step.position.y = -0.55;
    scene.add(base, step);

    // Hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.16, 96), white);
    hub.position.y = 0.08;
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 12, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.5, 1.7) }));
    hubRing.rotation.x = Math.PI / 2;
    hubRing.position.y = 0.17;
    const hubDot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.7, 1.9) }));
    hubDot.position.y = 0.18;
    scene.add(hub, hubRing, hubDot);

    // Light falling from the opening above
    this.beamMat = new THREE.ShaderMaterial({ uniforms: { uPower: { value: 1 } }, vertexShader: UV_VERT, fragmentShader: BEAM_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 30, 48, 1, true), this.beamMat);
    beam.position.y = 15;
    scene.add(beam);

    // Lanes and their gates
    this.lanes = LANES.map((L) => {
      const g = new THREE.Group();
      g.rotation.y = -L.angle;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.04, 0.42), new THREE.MeshStandardMaterial({ color: '#1a1e23', roughness: 0.6, metalness: 0.2 }));
      slot.position.set(3.75, 0.005, 0);
      const c = new THREE.Color(L.color);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.02, 0.07), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.1) }));
      strip.position.set(3.75, 0.035, 0);
      const gate = new THREE.Mesh(new RoundedBoxGeometry(0.9, 1.3, 1.3, 3, 0.12), white);
      gate.position.set(6.75, 0.65, 0);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.9), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.5) }));
      lamp.position.set(6.27, 0.65, 0);
      g.add(slot, strip, gate, lamp);
      if (L.id === 'deny') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.9), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.6) }));
        bar.position.set(4.6, 0.25, 0);
        g.add(bar);
      }
      scene.add(g);
      const anchor = new THREE.Vector3(Math.cos(L.angle) * 6.75, 1.45, Math.sin(L.angle) * 6.75);
      return { ...L, g, anchor, color3: c };
    });

    // Packets
    const PK = quality.mobile ? 30 : 48;
    this.packets = new THREE.InstancedMesh(new RoundedBoxGeometry(0.42, 0.16, 0.22, 2, 0.05), new THREE.MeshBasicMaterial({ color: '#ffffff' }), PK);
    this.pk = [];
    for (let k = 0; k < PK; k++) {
      const lane = this.pick(rnd);
      this.pk.push({ lane, t: rnd(), speed: 0.22 + rnd() * 0.12 });
      this.packets.setColorAt(k, this.lanes[lane].color3.clone().multiplyScalar(1.3));
    }
    this.rnd = rnd;
    this.packets.frustumCulled = false;
    scene.add(this.packets);

    this.track = new Track([
      { t: 0.0, pos: [0.01, 25, 0.02], target: [0, 0, 0], fov: 42, ox: 0.0, roll: 0 },
      { t: 0.45, pos: [0, 15, 15.5], target: [0, 0, 0], fov: 36, ox: 0.18, oy: 0.1, oyPortrait: 0.18 },
      { t: 1.0, pos: [-3.2, 11.5, 23.5], target: [0, 0.4, 0], fov: 34, ox: 0.2, oy: 0.1, oyPortrait: 0.18 },
    ]);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.anchors = Object.fromEntries(this.lanes.map((l) => [l.id, l.anchor]));
  }

  pick(r) {
    let x = r();
    for (let i = 0; i < LANES.length; i++) { x -= LANES[i].weight; if (x <= 0) return i; }
    return 0;
  }

  update(local, time, dt, pointer, view, still) {
    const { _m: m, _q: q, _p: p, _s: s } = this;
    for (let k = 0; k < this.pk.length; k++) {
      const d = this.pk[k];
      if (!still) d.t += d.speed * dt;
      if (d.t > 1) {
        d.t -= 1;
        d.lane = this.pick(this.rnd);
        this.packets.setColorAt(k, this.lanes[d.lane].color3.clone().multiplyScalar(1.3));
        this.packets.instanceColor.needsUpdate = true;
      }
      const L = this.lanes[d.lane];
      let y = 0.12, r = 0, sc = 1;
      if (d.t < 0.25) {
        // falling into the hub
        const f = d.t / 0.25;
        y = 9 * (1 - f) * (1 - f) + 0.12;
        r = 0;
        sc = 0.6 + 0.4 * f;
      } else {
        const f = (d.t - 0.25) / 0.75;
        r = 1.0 + f * 5.2;
        if (L.id === 'deny' && r > 4.5) { r = 4.5; sc = clamp(1 - (f - 0.67) * 5); }
        if (r > 6.1) sc = clamp((6.3 - r) / 0.2);
      }
      q.setFromAxisAngle(this._yAxis || (this._yAxis = new THREE.Vector3(0, 1, 0)), -L.angle);
      m.compose(p.set(Math.cos(L.angle) * r, y, Math.sin(L.angle) * r), q, s.set(sc, sc, sc));
      this.packets.setMatrixAt(k, m);
    }
    this.packets.instanceMatrix.needsUpdate = true;
    this.beamMat.uniforms.uPower.value = 0.3 - sstep(0.3, 0.9, local) * 0.2;

    const cam = this.track.sample(local);
    applyCamera(this.camera, cam, pointer, 0.3, view);
    return { bloom: 0.14, exposure: 1.0 };
  }
}
