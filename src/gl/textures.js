import * as THREE from 'three';
import { rng } from './util.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/**
 * A silicon die as seen under a microscope: a floor plan of functional blocks,
 * each filled with its own fine structure (memory arrays, cell rows, grids),
 * bond pads round the edge. Returns the colour map and a glow map where the
 * block borders and buses light up when the die powers on.
 */
export function dieTextures(size = 1024, palette = 'light') {
  const r = rng(palette === 'light' ? 7 : 19);
  const [c, g] = canvas(size);
  const [e, ge] = canvas(size);
  const P = palette === 'light'
    ? { bg: '#2b3039', block: ['#353b46', '#3b424e', '#30363f', '#414955'], line: '#59626f', fine: 'rgba(160,172,188,.22)', pad: '#9aa3ae', bus: '#4b535f' }
    : { bg: '#07090d', block: ['#0b0f15', '#0d1219', '#0a0d12', '#10151d'], line: '#1a212c', fine: 'rgba(90,110,130,.16)', pad: '#2a323d', bus: '#141a22' };
  g.fillStyle = P.bg;
  g.fillRect(0, 0, size, size);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, size, size);

  const m = size * 0.06; // pad ring margin
  // bond pads
  g.fillStyle = P.pad;
  const pads = 28;
  for (let i = 0; i < pads; i++) {
    const s = m * 0.35;
    const p = m + (i + 0.5) * ((size - 2 * m) / pads) - s / 2;
    g.fillRect(p, m * 0.3, s, s);
    g.fillRect(p, size - m * 0.3 - s, s, s);
    g.fillRect(m * 0.3, p, s, s);
    g.fillRect(size - m * 0.3 - s, p, s, s);
  }

  const blocks = [];
  function split(x, y, w, h, d) {
    const leaf = d > 4 || (d > 1 && r() < 0.22) || w < size * 0.06 || h < size * 0.06;
    if (leaf) {
      blocks.push([x, y, w, h]);
      return;
    }
    const gap = size * 0.006;
    if (w > h ? r() < 0.75 : r() < 0.25) {
      const s = w * (0.3 + r() * 0.4);
      split(x, y, s - gap, h, d + 1);
      split(x + s + gap, y, w - s - gap, h, d + 1);
    } else {
      const s = h * (0.3 + r() * 0.4);
      split(x, y, w, s - gap, d + 1);
      split(x, y + s + gap, w, h - s - gap, d + 1);
    }
  }
  split(m, m, size - 2 * m, size - 2 * m, 0);

  for (const [x, y, w, h] of blocks) {
    const kind = Math.floor(r() * 4);
    g.fillStyle = P.block[kind];
    g.fillRect(x, y, w, h);
    g.strokeStyle = P.fine;
    g.fillStyle = P.fine;
    g.lineWidth = 1;
    if (kind === 0) {
      // memory array: dense rows
      const step = 2 + Math.floor(r() * 2);
      g.beginPath();
      for (let yy = y + 3; yy < y + h - 2; yy += step) { g.moveTo(x + 3, yy + 0.5); g.lineTo(x + w - 3, yy + 0.5); }
      g.stroke();
    } else if (kind === 1) {
      // standard cells: many little rectangles in rows
      const rowH = 4 + Math.floor(r() * 3);
      for (let yy = y + 2; yy < y + h - rowH; yy += rowH + 1) {
        let xx = x + 2;
        while (xx < x + w - 4) {
          const cw = 2 + r() * 9;
          if (r() < 0.8) g.fillRect(xx, yy, Math.min(cw, x + w - 2 - xx), rowH);
          xx += cw + 1;
        }
      }
    } else if (kind === 2) {
      // cache grid
      const s = 5 + Math.floor(r() * 5);
      g.beginPath();
      for (let xx = x + 2; xx < x + w; xx += s) { g.moveTo(xx + 0.5, y + 2); g.lineTo(xx + 0.5, y + h - 2); }
      for (let yy = y + 2; yy < y + h; yy += s) { g.moveTo(x + 2, yy + 0.5); g.lineTo(x + w - 2, yy + 0.5); }
      g.stroke();
    } else {
      // analog / io block: a few large features
      for (let k = 0; k < 6; k++) {
        const fw = w * (0.1 + r() * 0.3), fh = h * (0.1 + r() * 0.3);
        g.fillRect(x + r() * (w - fw), y + r() * (h - fh), fw, fh);
      }
    }
    g.strokeStyle = P.line;
    g.lineWidth = 1.5;
    g.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    // glow: block outlines, and a few blocks fully lit
    ge.strokeStyle = 'rgba(255,255,255,.9)';
    ge.lineWidth = 1.5;
    ge.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    if (r() < 0.18) {
      ge.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.3})`;
      ge.fillRect(x + 3, y + 3, w - 6, h - 6);
    }
  }
  // global buses between blocks
  g.strokeStyle = P.bus;
  ge.strokeStyle = 'rgba(255,255,255,1)';
  for (let i = 0; i < 14; i++) {
    const horiz = r() < 0.5;
    const p = m + r() * (size - 2 * m);
    const a = m + r() * (size - 2 * m) * 0.5;
    const b = a + (size - 2 * m) * (0.2 + r() * 0.5);
    for (const [ctx, wdt] of [[g, 3], [ge, 2]]) {
      ctx.lineWidth = wdt;
      ctx.beginPath();
      if (horiz) { ctx.moveTo(a, p); ctx.lineTo(Math.min(b, size - m), p); }
      else { ctx.moveTo(p, a); ctx.lineTo(p, Math.min(b, size - m)); }
      ctx.stroke();
    }
  }
  return { map: tex(c), glow: tex(e) };
}

/**
 * A circuit-board surface: traces on a 45-degree grid ending in vias.
 * Light palette for the hero's board below the chip.
 */
export function boardTexture(size = 1024) {
  const r = rng(3);
  const [c, g] = canvas(size);
  g.fillStyle = '#8e96a1';
  g.fillRect(0, 0, size, size);
  // faint substrate weave
  g.fillStyle = 'rgba(255,255,255,.025)';
  for (let i = 0; i < 2400; i++) g.fillRect(r() * size, r() * size, 1 + r() * 2, 1);
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const step = size / 64;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 70; i++) {
    let x = Math.round((r() * size) / step) * step;
    let y = Math.round((r() * size) / step) * step;
    let d = Math.floor(r() * 4) * 2;
    const wdt = r() < 0.2 ? 5 : 2.5;
    const pts = [[x, y]];
    const segs = 2 + Math.floor(r() * 5);
    for (let s = 0; s < segs; s++) {
      const len = (2 + Math.floor(r() * 10)) * step;
      const [dx, dy] = dirs[d];
      x += dx * len; y += dy * len;
      pts.push([x, y]);
      d = (d + (r() < 0.5 ? 1 : 7)) % 8;
    }
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      g.strokeStyle = '#a7aeb8';
      g.lineWidth = wdt;
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)));
      g.stroke();
      for (const [px, py] of [pts[0], pts[pts.length - 1]]) {
        g.fillStyle = '#c6ccd4';
        g.beginPath(); g.arc(px + ox, py + oy, wdt * 1.8, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#7d858f';
        g.beginPath(); g.arc(px + ox, py + oy, wdt * 0.7, 0, Math.PI * 2); g.fill();
      }
    }
  }
  // component footprints
  for (let i = 0; i < 26; i++) {
    const w = step * (2 + Math.floor(r() * 6)), h = step * (1 + Math.floor(r() * 4));
    const x = r() * size, y = r() * size;
    g.strokeStyle = 'rgba(214,219,226,.5)';
    g.lineWidth = 1.5;
    g.strokeRect(x, y, w, h);
    g.fillStyle = '#b8bfc8';
    for (let p = x + step * 0.5; p < x + w; p += step * 0.6) {
      g.fillRect(p, y - step * 0.35, step * 0.3, step * 0.3);
      g.fillRect(p, y + h + step * 0.05, step * 0.3, step * 0.3);
    }
  }
  return tex(c, { repeat: 26 });
}

/** A soft round sprite for dust and glow particles. */
export function dotTexture(size = 64) {
  const [c, g] = canvas(size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  return t;
}
