import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Track, applyCamera, sstep, rng, easeOutExpo, clamp, lerp } from '../util.js';

const FOG = new THREE.Color('#aab1bc');

/**
 * Chapter 1 — the engine. A processor package floating over a circuit board in
 * cold fog. Its frosted lid is built from blocks that fly in and lock together
 * on load. Scrolling lifts the package apart into its layers, then dives the
 * camera down onto the die, which powers on.
 */
export class ChipScene {
  constructor({ env, die, board, dot, quality }) {
    this.tone = 'light';
    const scene = (this.scene = new THREE.Scene());
    scene.background = FOG.clone();
    scene.fog = new THREE.FogExp2(FOG, 0.03);
    scene.environment = env;
    scene.environmentIntensity = 0.85;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 300);

    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(5, 9, 6);
    const rim = new THREE.DirectionalLight('#cfefff', 1.6);
    rim.position.set(-7, 3, -6);
    scene.add(key, rim, new THREE.HemisphereLight('#eef3f8', '#59606b', 0.7));

    const chip = (this.chip = new THREE.Group());
    scene.add(chip);
    const R = rng(11);

    // Substrate
    this.substrate = new THREE.Mesh(
      new RoundedBoxGeometry(4.2, 0.16, 4.2, 3, 0.05),
      new THREE.MeshPhysicalMaterial({ color: '#2a2f37', roughness: 0.45, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 }),
    );
    chip.add(this.substrate);

    // Decoupling capacitors in a ring on the substrate
    const capGeo = new THREE.BoxGeometry(0.16, 0.07, 0.08);
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.5, metalness: 0.1 }), 64);
    const m = new THREE.Matrix4();
    let n = 0;
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < 16; i++) {
        if (R() < 0.3) continue;
        const a = -1.55 + (i / 15) * 3.1;
        const pos = [[a, 1.88], [1.88, a], [a, -1.88], [-1.88, a]][side];
        const rot = side % 2 ? Math.PI / 2 : 0;
        m.makeRotationY(rot).setPosition(pos[0], 0.115, pos[1]);
        caps.setMatrixAt(n++, m);
      }
    }
    caps.count = n;
    this.substrate.add(caps);

    // Ball grid underneath
    const balls = (this.balls = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.25, metalness: 1 }),
      400,
    ));
    n = 0;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      m.makeTranslation(-1.9 + i * 0.2, 0, -1.9 + j * 0.2);
      balls.setMatrixAt(n++, m);
    }
    chip.add(balls);

    // The die: iridescent silicon that glows when powered on
    this.dieMat = new THREE.MeshPhysicalMaterial({
      map: die.map,
      emissiveMap: die.glow,
      emissive: new THREE.Color('#a9ecff'),
      emissiveIntensity: 0,
      metalness: 0.75,
      roughness: 0.3,
      iridescence: 1,
      iridescenceIOR: 1.7,
      iridescenceThicknessMinimum: 220,
      iridescenceThicknessMaximum: 680,
      clearcoat: 1,
      clearcoatRoughness: 0.15,
    });
    this.die = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 2.1), this.dieMat);
    chip.add(this.die);

    // The lid: frosted glass blocks
    const N = (this.N = 6);
    const span = 3.4;
    const cell = span / N;
    this.lidGroup = new THREE.Group();
    chip.add(this.lidGroup);
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#f4f8fb',
      roughness: 0.16,
      metalness: 0,
      transmission: quality.transmission ? 1 : 0,
      thickness: 0.6,
      ior: 1.42,
      attenuationColor: new THREE.Color('#cfeef3'),
      attenuationDistance: 2.5,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
      specularIntensity: 1,
      transparent: !quality.transmission,
      opacity: quality.transmission ? 1 : 0.72,
    });
    this.tiles = new THREE.InstancedMesh(new RoundedBoxGeometry(cell - 0.025, 0.26, cell - 0.025, 3, 0.045), glass, N * N);
    this.tileData = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const home = new THREE.Vector3(-span / 2 + cell * (i + 0.5), 0, -span / 2 + cell * (j + 0.5));
      const ring = Math.max(Math.abs(i - (N - 1) / 2), Math.abs(j - (N - 1) / 2));
      this.tileData.push({
        home,
        from: new THREE.Vector3(home.x * 2.6 + (R() - 0.5) * 5, 4 + R() * 6, home.z * 2.6 + (R() - 0.5) * 5),
        spin: new THREE.Euler((R() - 0.5) * 4, (R() - 0.5) * 4, (R() - 0.5) * 4),
        delay: 0.08 + (N / 2 - ring) * 0.09 + R() * 0.18,
        lift: R(),
      });
    }
    this.lidGroup.add(this.tiles);

    // The board far below
    const boardMat = new THREE.MeshStandardMaterial({ map: board, roughness: 0.75, metalness: 0.25, color: '#ffffff' });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), boardMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -6.5;
    scene.add(floor);

    // Dust in the air
    const DUST = quality.mobile ? 260 : 520;
    const dpos = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dpos[i * 3] = (R() - 0.5) * 30;
      dpos[i * 3 + 1] = -5 + R() * 14;
      dpos[i * 3 + 2] = (R() - 0.5) * 30;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({
      size: 0.06, map: dot, transparent: true, opacity: 0.75, depthWrite: false, color: '#ffffff', sizeAttenuation: true,
    }));
    scene.add(this.dust);

    this.track = new Track([
      { t: 0.0, pos: [8.6, 6.3, 11.2], target: [0, 0.35, 0], fov: 28, ox: 0.25, oy: 0.03, oyPortrait: 0.2 },
      { t: 0.34, pos: [1.1, 3.7, 12.4], target: [0, 0.95, 0], fov: 30, ox: 0.04, oy: 0.12, oyPortrait: 0.2 },
      { t: 0.66, pos: [0.25, 7.2, 3.0], target: [0, 0.45, 0], fov: 36, ox: 0, oy: 0 },
      { t: 1.0, pos: [0.02, 1.05, 0.28], target: [0, 0.2, -0.25], fov: 52, ox: 0, oy: 0 },
    ]);

    this.intro = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._t = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this.anchors = {
      lid: new THREE.Vector3(),
      die: new THREE.Vector3(),
      substrate: new THREE.Vector3(),
      balls: new THREE.Vector3(),
    };
  }

  update(local, time, dt, pointer, view, still) {
    if (!still) this.intro = Math.min(1, this.intro + dt / 2.6);
    const intro = still ? 1 : this.intro;
    const explode = sstep(0.06, 0.4, local);
    const dive = sstep(0.62, 1.0, local);

    // Package pose
    const idle = still ? 0 : Math.sin(time * 0.35) * 0.1;
    this.chip.rotation.y = lerp(-0.62 + idle + pointer.x * 0.12, -0.25, explode) * (1 - dive);
    this.chip.rotation.x = (pointer.y * 0.05 + (still ? 0 : Math.sin(time * 0.5) * 0.015)) * (1 - explode);
    this.chip.position.y = (still ? 0 : Math.sin(time * 0.8) * 0.06) * (1 - explode);

    // Layers
    this.substrate.position.y = 0;
    this.die.position.y = 0.11 + explode * 0.7;
    this.balls.position.y = -0.13 - explode * 0.75;
    this.lidGroup.position.y = 0.3 + explode * 1.75 + dive * 3.2;
    this.dieMat.emissiveIntensity = dive * 1.5 + explode * 0.1;

    // Lid blocks: fly in on load, open into a grid with gaps when exploded
    const spread = 1 + explode * 0.16 + dive * 0.5;
    for (let k = 0; k < this.tileData.length; k++) {
      const d = this.tileData[k];
      const p = easeOutExpo(clamp((intro - d.delay) / 0.62));
      this._t.set(d.home.x * spread, d.lift * explode * 0.18, d.home.z * spread);
      this._v.copy(d.from).lerp(this._t, p);
      this._e.set(d.spin.x * (1 - p), d.spin.y * (1 - p), d.spin.z * (1 - p));
      this._q.setFromEuler(this._e);
      const s = 0.4 + 0.6 * p;
      this._s.set(s, s, s);
      this._m.compose(this._v, this._q, this._s);
      this.tiles.setMatrixAt(k, this._m);
    }
    this.tiles.instanceMatrix.needsUpdate = true;

    // Dust drift
    if (!still) {
      this.dust.rotation.y = time * 0.01;
      this.dust.position.y = Math.sin(time * 0.2) * 0.2;
    }

    const s = this.track.sample(local);
    applyCamera(this.camera, s, pointer, 0.35 * (1 - dive), view);

    // HUD anchors in world space
    this.chip.updateMatrixWorld();
    const L = 1.55;
    this.anchors.lid.set(-L, 0.13, L * 0.4).applyMatrix4(this.lidGroup.matrixWorld);
    this.anchors.die.set(1.0, 0.03, 0.6).applyMatrix4(this.die.matrixWorld);
    this.anchors.substrate.set(-2.0, 0.0, 1.2).applyMatrix4(this.substrate.matrixWorld);
    this.anchors.balls.set(1.6, 0, -1.6).applyMatrix4(this.balls.matrixWorld);

    return { bloom: 0.14 + dive * 0.32, exposure: 1.0 };
  }
}
