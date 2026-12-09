import Lenis from 'lenis';
import { initMotion, beatEnter } from './motion.js';
import { BEATS, BEAT_FADE, CHAPTERS, STILLS, SCENES } from './timeline.js';

const root = document.documentElement;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = reducedMQ.matches;
let paused = reduced;

/* ---------------- smooth scroll ---------------- */
const lenis = reduced ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.2, anchors: false });

const journey = document.querySelector('.journey');
const stage = document.getElementById('stage');
const frameEl = stage.querySelector('.stage__frame');
const nav = document.getElementById('nav');

function journeyProgress() {
  const r = journey.getBoundingClientRect();
  const span = r.height - innerHeight;
  return span > 0 ? clamp(-r.top / span) : 0;
}
function scrollToProgress(p) {
  const top = journey.offsetTop + p * (journey.offsetHeight - innerHeight);
  if (lenis) lenis.scrollTo(top, { duration: 1.4 });
  else window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href');
  const el = id === '#top' ? journey : document.querySelector(id);
  if (!el) return;
  e.preventDefault();
  closeMenu();
  if (lenis) lenis.scrollTo(el, { duration: 1.4 });
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  if (id !== '#top') history.replaceState(null, '', id);
  if (el.matches('section')) el.setAttribute('tabindex', '-1'), el.focus({ preventScroll: true });
});

/* ---------------- beats, rail, tone ---------------- */
const phone = matchMedia('(max-width: 767px)').matches;
const beats = [...document.querySelectorAll('[data-beat]')].map((el) => ({ el, ...BEATS[el.dataset.beat], last: -1 }));
const railItems = [...document.querySelectorAll('.rail li')];
const railFill = document.getElementById('rail-fill');
const scrollcue = stage.querySelector('.scrollcue');

// Keyboard users: focusing a control in a beat brings that beat into view.
for (const b of beats) {
  b.el.addEventListener('focusin', () => {
    const p = b.in < 0 ? 0 : (b.in + b.out) / 2;
    if (Math.abs(journeyProgress() - p) > 0.02) scrollToProgress(p);
  });
}

function updateBeats(p) {
  for (const b of beats) {
    const a = (b.in < 0 ? 1 : sstep(b.in, b.in + BEAT_FADE, p)) * (1 - sstep(b.out - BEAT_FADE, b.out, p));
    if (Math.abs(a - b.last) < 0.002) continue;
    b.last = a;
    const mid = b.in < 0 ? -1 : (b.in + b.out) / 2;
    const dir = p < mid ? 1 : -1;
    const y = (1 - a) * 26 * dir;
    b.el.style.opacity = a.toFixed(3);
    b.el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    b.el.classList.toggle('is-on', a > 0.5);
    // words rise as a chapter comes on screen, and sink back when it leaves
    if (b.in >= 0) {
      if (a > 0.04 && !b.vis) { b.vis = true; beatEnter(b.el, true); }
      else if (a < 0.01 && b.vis) { b.vis = false; beatEnter(b.el, false); }
    }
  }
}
// On phones the beats sit at the top, not centred.
if (phone) for (const b of beats) b.el.dataset.phone = '1';

let lastChapter = -1;
function updateRail(p) {
  let idx = 0;
  CHAPTERS.forEach((c, i) => { if (p >= c.at) idx = i; });
  if (idx !== lastChapter) {
    railItems.forEach((li, i) => li.classList.toggle('is-active', i === idx));
    lastChapter = idx;
  }
  railFill.style.setProperty('--p', p.toFixed(4));
  scrollcue.style.opacity = (1 - sstep(0.0, 0.025, p)) * 0.75;
}

let tone = 'light';
function setTone(t) {
  if (t !== tone) { tone = t; root.dataset.tone = t; }
}
const darkSections = [...document.querySelectorAll('.section--dark, .footer')];
function toneBelowNav() {
  const y = nav.getBoundingClientRect().bottom - 28;
  for (const s of darkSections) {
    const r = s.getBoundingClientRect();
    if (r.top <= y && r.bottom >= y) return 'dark';
  }
  return 'light';
}

/* ---------------- motion toggle ---------------- */
const motionBtn = document.getElementById('motion-toggle');
function setPaused(v) {
  paused = v;
  motionBtn.setAttribute('aria-pressed', String(v));
  motionBtn.querySelector('.motion-toggle__text').textContent = v ? 'Play motion' : 'Pause motion';
}
setPaused(paused);
motionBtn.addEventListener('click', () => setPaused(!paused));

/* ---------------- pointer ---------------- */
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  pointer.tx = (e.clientX / innerWidth) * 2 - 1;
  pointer.ty = -((e.clientY / innerHeight) * 2 - 1);
}, { passive: true });

/* ---------------- WebGL ---------------- */
let exp = null;
async function startGL() {
  try {
    const { createExperience } = await import('./gl/experience.js');
    exp = await createExperience({
      canvas: document.getElementById('gl'),
      hudRoot: document.getElementById('hud'),
      hudSvg: document.getElementById('hud-lines'),
      reduced,
    });
    addEventListener('resize', () => exp && exp.resize());
    requestAnimationFrame(() => stage.classList.add('is-live'));
    window.__airaone = exp;
  } catch (err) {
    console.warn('AiraOne: WebGL scene unavailable, showing the still version.', err);
    root.classList.add('no-gl');
  }
}
if (document.readyState === 'complete') startGL();
else addEventListener('load', startGL, { once: true });

/* ---------------- frame loop ---------------- */
let pShown = journeyProgress();
let pStill = reduced ? nearestStill(pShown) : pShown;
let lastY = scrollY;
let vel = 0;
let last = performance.now();
let swapTimer = 0;

function nearestStill(p) {
  let best = STILLS[0];
  for (const s of STILLS) if (Math.abs(s - p) < Math.abs(best - p)) best = s;
  return best;
}

function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  if (lenis) lenis.raf(now);

  const raw = journeyProgress();
  let p;
  if (reduced) {
    const target = nearestStill(raw);
    if (target !== pStill && !swapTimer) {
      stage.classList.add('is-swap');
      swapTimer = setTimeout(() => { pStill = target; stage.classList.remove('is-swap'); swapTimer = 0; }, 260);
    }
    p = pStill;
  } else {
    pShown += (raw - pShown) * (1 - Math.exp(-14 * dt));
    if (Math.abs(raw - pShown) < 0.00005) pShown = raw;
    p = pShown;
  }

  const y = scrollY;
  const v = (y - lastY) / dt / 100;
  lastY = y;
  vel += (v - vel) * (1 - Math.exp(-8 * dt));

  pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-3 * dt));
  pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-3 * dt));

  updateBeats(reduced ? pStill : p);
  updateRail(raw);

  // The stage shrinks into a framed card as the journey ends.
  const e = sstep(0.972, 1.0, raw);
  frameEl.style.setProperty('--fi', `${(e * 3.5).toFixed(3)}svh`);
  frameEl.style.setProperty('--fx', `${(e * 2.6).toFixed(3)}vw`);
  frameEl.style.setProperty('--fr', `${(e * 28).toFixed(2)}px`);

  const r = journey.getBoundingClientRect();
  const journeyOnScreen = r.bottom > 0 && r.top < innerHeight;
  if (journeyOnScreen && r.bottom > innerHeight * 0.5) {
    let t = SCENES[0].tone;
    if (exp && !document.hidden) {
      const out = exp.frame(p, dt, paused ? 0 : vel, paused ? { x: 0, y: 0 } : pointer, paused);
      t = out.tone;
    } else {
      for (const s of SCENES) if (p >= s.start + 0.03) t = s.tone;
    }
    setTone(t);
  } else {
    if (exp && journeyOnScreen && !document.hidden) exp.frame(p, dt, 0, pointer, paused);
    setTone(toneBelowNav());
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ---------------- menu ---------------- */
const menuBtn = nav.querySelector('.nav__menu');
const menu = document.getElementById('menu');
function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-label', 'Open menu');
  root.classList.remove('menu-open');
  lenis && lenis.start();
}
menuBtn.addEventListener('click', () => {
  if (!menu.hidden) return closeMenu();
  menu.hidden = false;
  menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn.setAttribute('aria-label', 'Close menu');
  root.classList.add('menu-open');
  lenis && lenis.stop();
  menu.querySelector('a').focus();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

/* ---------------- decision log ---------------- */
const ROWS = [
  ['Finance analyst', 'payroll / export', 'Step up', 'Unmanaged device, risk rose since sign-in'],
  ['Sales rep', 'crm / accounts', 'Allow', 'Role and region match policy'],
  ['Support agent (AI)', 'tickets / customer PII', 'Limit', 'Agent scope: masked fields only'],
  ['Contractor', 'ot / line-3 controller', 'Deny', 'Outside the approved shift window'],
  ['HR partner', 'benefits / records', 'Allow', 'Entitlement reviewed this quarter'],
  ['Developer', 'prod / customer database', 'Step up', 'Privileged action from a new location'],
  ['Billing service', 'billing-api / write', 'Allow', 'Workload identity, low risk'],
  ['Former employee', 'finance / shared drive', 'Deny', 'Access revoked at offboarding'],
  ['Finance agent (AI)', 'erp / invoices', 'Limit', 'Read only, no approvals'],
  ['Partner user', 'portal / orders', 'Allow', 'Partner policy, managed device'],
];
const slug = (d) => d.toLowerCase().replace(/\s+/g, '');
const logList = document.getElementById('log-rows');
const logPause = document.getElementById('log-pause');
let logIdx = 0;
let filter = 'all';
let logPaused = reduced;
let logVisible = false;
function addRow(animate) {
  const [who, res, dec, why] = ROWS[logIdx++ % ROWS.length];
  const li = document.createElement('li');
  li.className = 'log__row' + (animate ? ' is-new' : '');
  li.dataset.decision = dec;
  li.innerHTML = `<span class="log__who">${who}</span><span class="log__res">${res}</span><span><em class="chip chip--${slug(dec)}">${dec}</em></span><span class="log__why">${why}</span>`;
  logList.prepend(li);
  while (logList.children.length > 9) logList.lastElementChild.remove();
  applyFilter();
}
function applyFilter() {
  let shown = 0;
  for (const li of logList.children) {
    const ok = (filter === 'all' || li.dataset.decision === filter) && shown < 7;
    li.hidden = !ok;
    if (ok) shown++;
  }
}
for (let i = 0; i < 7; i++) addRow(false);
document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
  filter = b.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  applyFilter();
}));
function setLogPaused(v) {
  logPaused = v;
  logPause.setAttribute('aria-pressed', String(v));
  logPause.textContent = v ? 'Play' : 'Pause';
  logPause.setAttribute('aria-label', v ? 'Play the live log' : 'Pause the live log');
}
setLogPaused(logPaused);
logPause.addEventListener('click', () => setLogPaused(!logPaused));
new IntersectionObserver(([en]) => { logVisible = en.isIntersecting; }).observe(logList);
setInterval(() => { if (logVisible && !logPaused && !document.hidden) addRow(true); }, 3200);

/* ---------------- form ---------------- */
const form = document.getElementById('demo-form');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  let ok = true;
  for (const [id, err] of [['f-name', 'e-name'], ['f-email', 'e-email'], ['f-company', 'e-company']]) {
    const input = document.getElementById(id);
    const bad = !input.value.trim() || (input.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.value.trim()));
    input.setAttribute('aria-invalid', String(bad));
    input.setAttribute('aria-describedby', err);
    document.getElementById(err).hidden = !bad;
    if (bad && ok) { input.focus(); ok = false; }
  }
  if (!ok) return;
  const d = new FormData(form);
  const body = `Name: ${d.get('name')}\nWork email: ${d.get('email')}\nCompany: ${d.get('company')}\nIdentities to govern: ${d.get('scale')}`;
  location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent('AiraOne demo request')}&body=${encodeURIComponent(body)}`;
  document.getElementById('form-sent').hidden = false;
});

document.getElementById('year').textContent = new Date().getFullYear();

/* ---------------- motion layer ---------------- */
initMotion({ lenis, reduced });
