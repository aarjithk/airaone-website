import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SceneMixPass, finalPassMaterial } from './post.js';
import { dieTextures, boardTexture, dotTexture } from './textures.js';
import { ChipScene } from './scenes/chip.js';
import { CircuitScene } from './scenes/circuit.js';
import { IrisScene } from './scenes/iris.js';
import { VerdictScene } from './scenes/verdict.js';
import { Hud } from './hud.js';
import { SCENES, CUTS } from '../timeline.js';
import { remap, smoother, lerp, clamp } from './util.js';

/** Display-space colour for the final pass (no linear conversion). */
function displayColor(hex) {
  const c = new THREE.Color();
  const n = parseInt(hex.slice(1), 16);
  c.r = ((n >> 16) & 255) / 255; c.g = ((n >> 8) & 255) / 255; c.b = (n & 255) / 255;
  return c;
}

export async function createExperience({ canvas, hudRoot, hudSvg, reduced }) {
  const mobile = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  const quality = { mobile, transmission: !mobile, samples: mobile ? 2 : 4, dprMax: mobile ? 1.5 : 1.75 };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let dpr = Math.min(window.devicePixelRatio || 1, quality.dprMax);
  renderer.setPixelRatio(dpr);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const die = dieTextures(mobile ? 768 : 1024, 'light');
  const dieDark = dieTextures(mobile ? 512 : 1024, 'dark');
  const shared = { env, die, dieDark, board: boardTexture(mobile ? 768 : 1024), dot: dotTexture(), quality };
  const scenes = [new ChipScene(shared), new CircuitScene(shared), new IrisScene(shared), new VerdictScene(shared)];

  const view = { w: 1, h: 1, portrait: false, compact: false };
  const mixPass = new SceneMixPass(1, 1, quality.samples);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(mixPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finalMat = finalPassMaterial();
  finalMat.uniforms.uFadeColor.value = displayColor('#aab1bc');
  const finalPass = new ShaderPass(finalMat);
  composer.addPass(finalPass);

  const hud = new Hud(hudRoot, hudSvg);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    view.w = w; view.h = h;
    view.portrait = h > w * 1.05;
    view.compact = w < 768;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    mixPass.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
    for (const s of scenes) { s.camera.aspect = w / h; s.camera.updateProjectionMatrix(); }
    finalMat.uniforms.uAspect.value = w / h;
    finalMat.uniforms.uRes.value.set(w * dpr, h * dpr);
    hud.measure();
    document.fonts?.ready.then(() => hud.measure());
  }
  resize();

  // Warm every shader up front so the first cut does not stall.
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    s.update(0.5, 0, 0, { x: 0, y: 0 }, view, true);
    if (renderer.compileAsync) await renderer.compileAsync(s.scene, s.camera);
    else renderer.compile(s.scene, s.camera);
  }

  let time = 0;
  let frames = 0, acc = 0, lastAdapt = 0;
  const live = new Map();

  function pick(p) {
    for (const c of CUTS) {
      if (p >= c.start && p <= c.end) {
        const m = smoother(remap(p, c.start, c.end));
        return { a: c.from, b: c.to, mix: m, mode: c.mode };
      }
    }
    let idx = 0;
    for (let i = 0; i < SCENES.length; i++) if (p >= SCENES[i].start) idx = i;
    // between cuts the latest scene whose window has opened owns the frame
    for (const c of CUTS) if (p > c.end && c.to > idx) idx = c.to;
    return { a: idx, b: null, mix: 0, mode: 0 };
  }

  return {
    renderer,
    view,
    resize,
    /**
     * Draw one frame.
     * @returns {{tone:string, cut:number}}
     */
    frame(p, dt, velocity, pointer, still) {
      if (!still) time += dt;
      const sel = pick(p);
      const A = scenes[sel.a];
      const local = (i) => remap(p, SCENES[i].start, SCENES[i].end);
      const ra = A.update(local(sel.a), time, dt, pointer, view, still);
      let rb = null;
      mixPass.a = A;
      mixPass.b = null;
      if (sel.b !== null) {
        const B = scenes[sel.b];
        rb = B.update(local(sel.b), time, dt, pointer, view, still);
        mixPass.b = B;
      }
      mixPass.uniforms.uMix.value = sel.mix;
      mixPass.uniforms.uMode.value = sel.mode;
      mixPass.uniforms.uTime.value = time;
      bloom.strength = rb ? lerp(ra.bloom, rb.bloom, sel.mix) : ra.bloom;

      const speed = Math.min(Math.abs(velocity), 60);
      finalMat.uniforms.uCA.value = 0.012 + speed * 0.0016;
      finalMat.uniforms.uTime.value = time;
      finalMat.uniforms.uFade.value = 1;
      const toneScene = sel.b !== null && sel.mix > 0.5 ? sel.b : sel.a;
      finalMat.uniforms.uVignette.value = SCENES[toneScene].tone === 'dark' ? 0.55 : 0.22;
      finalMat.uniforms.uGrain.value = SCENES[toneScene].tone === 'dark' ? 0.045 : 0.03;

      composer.render(dt);

      live.clear();
      live.set(sel.a, { camera: A.camera, anchors: A.anchors, weight: 1 - sel.mix });
      if (sel.b !== null) live.set(sel.b, { camera: scenes[sel.b].camera, anchors: scenes[sel.b].anchors, weight: sel.mix });
      hud.update(p, live, view);

      // Adapt resolution to keep the frame rate up.
      if (!still && dt > 0) {
        frames++; acc += dt;
        if (frames >= 45) {
          const avg = acc / frames;
          frames = 0; acc = 0;
          const now = performance.now();
          if (now - lastAdapt > 2500) {
            if (avg > 1 / 40 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); lastAdapt = now; resize(); }
            else if (avg < 1 / 75 && dpr < Math.min(window.devicePixelRatio || 1, quality.dprMax)) { dpr = Math.min(quality.dprMax, dpr + 0.25); lastAdapt = now; resize(); }
          }
        }
      }
      return { tone: SCENES[toneScene].tone, scene: toneScene };
    },
    get dpr() { return dpr; },
  };
}
