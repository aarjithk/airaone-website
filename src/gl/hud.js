import * as THREE from 'three';
import { LABELS, REQUEST_CARD } from '../timeline.js';
import { sstep, clamp } from './util.js';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_+-·';
const SVGNS = 'http://www.w3.org/2000/svg';

/** Decode text in place: characters settle left to right over `ms`. */
function scramble(el, text, ms = 650) {
  const start = performance.now();
  el._scr && cancelAnimationFrame(el._scr);
  const tick = (now) => {
    const f = clamp((now - start) / ms);
    const fixed = Math.floor(f * text.length);
    let out = text.slice(0, fixed);
    for (let i = fixed; i < text.length; i++) out += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    el.textContent = out;
    if (f < 1) el._scr = requestAnimationFrame(tick);
    else el.textContent = text;
  };
  el._scr = requestAnimationFrame(tick);
}

export class Hud {
  constructor(root, svg) {
    this.root = root;
    this.svg = svg;
    this.items = LABELS.map((L) => {
      const el = document.createElement('div');
      el.className = 'hud-label' + (L.card ? ' hud-card' : '') + (L.tone ? ` hud-label--${L.tone}` : '');
      if (L.card) {
        el.innerHTML = `<div class="hud-card__id"><i></i><span>${REQUEST_CARD.id}</span></div>` +
          REQUEST_CARD.rows.map(([k, v]) => `<div class="hud-card__row"><span>${k}</span><b data-v="${v}">${v}</b></div>`).join('') +
          `<div class="hud-card__row hud-card__row--verdict"><span>${REQUEST_CARD.verdict[0]}</span><b data-v="${REQUEST_CARD.verdict[1]}">${REQUEST_CARD.verdict[1]}</b></div>`;
      } else {
        el.innerHTML = `<b>${L.t}</b><span>${L.s}</span>`;
      }
      root.appendChild(el);
      const path = document.createElementNS(SVGNS, 'path');
      const dot = document.createElementNS(SVGNS, 'circle');
      dot.setAttribute('r', '3');
      const ring = document.createElementNS(SVGNS, 'circle');
      ring.setAttribute('r', '7');
      ring.setAttribute('class', 'hud-ring');
      svg.append(path, ring, dot);
      const rows = L.card ? [...el.querySelectorAll('.hud-card__row')] : [];
      return { L, el, path, dot, ring, rows, shown: false, rowShown: rows.map(() => false), w: 0, h: 0 };
    });
    this.v = new THREE.Vector3();
    this.toneSvg = '';
  }

  measure() {
    for (const it of this.items) {
      it.w = it.el.offsetWidth;
      it.h = it.el.offsetHeight;
    }
  }

  /**
   * @param p journey progress
   * @param live map of scene index -> { camera, anchors, weight }
   */
  update(p, live, view) {
    const { w, h, compact } = view;
    for (const it of this.items) {
      const L = it.L;
      const sc = live.get(L.scene);
      let a = sstep(L.in, L.in + 0.012, p) * (1 - sstep(L.out - 0.012, L.out, p));
      if (!sc || sc.weight < 0.5) a = 0;
      if (a > 0.001) {
        this.v.copy(sc.anchors[L.anchor]).project(sc.camera);
        if (this.v.z > 1 || Math.abs(this.v.x) > 0.97 || Math.abs(this.v.y) > 0.97) a = 0;
      }
      if (a <= 0.001) {
        if (it.visible !== false) {
          it.el.style.opacity = '0';
          it.el.style.visibility = 'hidden';
          it.path.style.opacity = it.dot.style.opacity = it.ring.style.opacity = '0';
          it.visible = false;
        }
        if (p < L.in - 0.02 || p > L.out + 0.02) { it.shown = false; it.rowShown.fill(false); }
        continue;
      }
      it.visible = true;
      const x = (this.v.x * 0.5 + 0.5) * w;
      const y = (-this.v.y * 0.5 + 0.5) * h;
      const k = compact ? 0.55 : 1;
      const dx = L.dx * k, dy = L.dy * k;
      const lx = x + dx, ly = y + dy;
      const left = dx < 0;
      const mx = compact ? 16 : 48;
      const bx = clamp(left ? lx - it.w : lx, mx, w - it.w - mx);
      const by = clamp(ly - (L.card ? it.h : it.h / 2), 84, h - it.h - 84);
      // the leader meets whichever side of the label faces its anchor
      const edge = x < bx + it.w / 2 ? bx : bx + it.w;
      it.el.style.visibility = 'visible';
      it.el.style.opacity = a.toFixed(3);
      it.el.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`;
      const ly2 = by + (L.card ? it.h : it.h / 2);
      const ex = x + (edge - x) * 0.35;
      it.path.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${ex.toFixed(1)} ${ly2.toFixed(1)}L${edge.toFixed(1)} ${ly2.toFixed(1)}`);
      const len = 400;
      it.path.style.strokeDasharray = `${len}`;
      it.path.style.strokeDashoffset = `${(1 - a) * len}`;
      it.path.style.opacity = a.toFixed(3);
      it.dot.setAttribute('cx', x.toFixed(1));
      it.dot.setAttribute('cy', y.toFixed(1));
      it.ring.setAttribute('cx', x.toFixed(1));
      it.ring.setAttribute('cy', y.toFixed(1));
      it.dot.style.opacity = it.ring.style.opacity = a.toFixed(3);

      if (!it.shown && a > 0.2) {
        it.shown = true;
        if (!L.card) {
          scramble(it.el.querySelector('b'), L.t, 520);
          scramble(it.el.querySelector('span'), L.s, 800);
        }
      }
      if (L.card) {
        it.rows.forEach((row, i) => {
          const on = p > L.in + 0.008 + i * 0.012;
          row.classList.toggle('is-on', on);
          if (on && !it.rowShown[i]) {
            it.rowShown[i] = true;
            const b = row.querySelector('b');
            scramble(b, b.dataset.v, 500);
          }
          if (!on) it.rowShown[i] = false;
        });
      }
    }
  }
}
