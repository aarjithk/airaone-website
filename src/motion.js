/**
 * The page's motion layer: text that rises out of masked lines, panels that
 * glide up into place, rules that draw, diagrams that wipe on, and buttons
 * whose labels roll. Everything plays when it enters the screen and rewinds
 * when you scroll back above it, so the page feels alive in both directions.
 *
 * Reduced motion: nothing here runs, and every element keeps its final state.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { CustomEase } from 'gsap/CustomEase';

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);

// One curve for the whole page: a soft start, a quick middle and a long settle.
CustomEase.create('glide', 'M0,0 C0.35,0 0,1 1,1');
const EASE = 'glide';
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·/_';

/** Play on the way in, rewind when the element drops back below the screen. */
const onEnter = (el, start = 'top 86%') => ({ trigger: el, start, toggleActions: 'play none none reverse' });

/** Decode a label in place, letters settling left to right. */
function decode(el, text, ms = 700) {
  const t0 = performance.now();
  cancelAnimationFrame(el._decode);
  const tick = (now) => {
    const f = Math.min(1, (now - t0) / ms);
    const fixed = Math.floor(f * text.length);
    let out = text.slice(0, fixed);
    for (let i = fixed; i < text.length; i++) out += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    el.textContent = out;
    if (f < 1) el._decode = requestAnimationFrame(tick);
  };
  el._decode = requestAnimationFrame(tick);
}

/** Wrap a label so it can roll up on hover, a copy rising in from below. */
function rollLabel(el) {
  if (el.querySelector('.roll')) return;
  const text = el.textContent.trim();
  if (!text) return;
  el.innerHTML = `<span class="roll"><span class="roll__a">${text}</span><span class="roll__b" aria-hidden="true">${text}</span></span>`;
}

/* ------------------------------------------------------------------ */

function headings(scope) {
  scope.querySelectorAll('.section .headline, .section .display').forEach((el) => {
    SplitText.create(el, {
      type: 'lines,words', mask: 'lines', linesClass: 'm-line', autoSplit: true,
      onSplit: (self) => gsap.from(self.words, {
        yPercent: 118, rotate: 7, transformOrigin: '0% 100%',
        duration: 1.15, ease: EASE, stagger: 0.045,
        scrollTrigger: onEnter(el, 'top 88%'),
      }),
    });
  });
}

function ledes(scope) {
  scope.querySelectorAll('.section .lede').forEach((el) => {
    SplitText.create(el, {
      type: 'lines', mask: 'lines', linesClass: 'm-line', autoSplit: true,
      onSplit: (self) => gsap.from(self.lines, {
        yPercent: 105, duration: 1.0, ease: EASE, stagger: 0.07, delay: 0.18,
        scrollTrigger: onEnter(el, 'top 90%'),
      }),
    });
  });
}

function eyebrows(scope) {
  scope.querySelectorAll('.section .eyebrow, .footer .eyebrow').forEach((el) => {
    const dot = el.querySelector('i');
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!node) return;
    const text = node.textContent.trim();
    const span = document.createElement('span');
    span.textContent = text;
    node.replaceWith(span);
    gsap.set(span, { opacity: 0 });
    if (dot) gsap.set(dot, { scale: 0 });
    ScrollTrigger.create({
      ...onEnter(el, 'top 90%'),
      onEnter: () => {
        gsap.to(span, { opacity: 1, duration: 0.2 });
        decode(span, text, 650);
        if (dot) gsap.to(dot, { scale: 1, duration: 0.7, ease: EASE });
      },
      onLeaveBack: () => {
        cancelAnimationFrame(span._decode);
        span.textContent = text;
        gsap.to(span, { opacity: 0, duration: 0.2 });
        if (dot) gsap.to(dot, { scale: 0, duration: 0.3 });
      },
    });
  });
}

/** Big product panels: the shell glides up and settles, then its rows follow. */
function panels(scope) {
  const sets = [
    ['.flow', '.flow__step'],
    ['.app-frame', '.app-frame__bar, .log__cols, .log > li'],
    ['.form', '.field, .btn'],
  ];
  for (const [sel, rowsSel] of sets) {
    scope.querySelectorAll(sel).forEach((panel) => {
      const tl = gsap.timeline({ scrollTrigger: onEnter(panel, 'top 92%') });
      tl.from(panel, { y: 110, scale: 0.94, duration: 1.3, ease: EASE, transformOrigin: '50% 0%' })
        .from(panel, { opacity: 0, duration: 0.5, ease: 'power1.out' }, 0)
        .from(panel.querySelectorAll(rowsSel), { y: 26, opacity: 0, duration: 0.9, ease: EASE, stagger: 0.06 }, 0.3);
    });
  }
}

/** Card groups: each card rises in turn and its diagram wipes on from the left. */
function cards(scope) {
  scope.querySelectorAll('.tiles, .cases').forEach((group) => {
    const items = group.querySelectorAll('.tile, .case');
    const dias = group.querySelectorAll('.tile__dia, .case__dia');
    const hots = group.querySelectorAll('.hot, .hot-fill');
    const tl = gsap.timeline({ scrollTrigger: onEnter(group, 'top 88%') });
    tl.from(items, { y: 120, opacity: 0, scale: 0.95, duration: 1.25, ease: EASE, stagger: 0.1 })
      .fromTo(dias, { clipPath: 'inset(0% 100% 0% 0% round 14px)' }, { clipPath: 'inset(0% 0% 0% 0% round 14px)', duration: 1.1, ease: EASE, stagger: 0.1 }, 0.35)
      .from(hots, { scale: 0, transformOrigin: '50% 50%', duration: 0.7, ease: 'back.out(2.2)', stagger: 0.1 }, 0.9);
  });
}

/** Rows with rules: the rule draws across, then the row's text rises. */
function rows(scope) {
  scope.querySelectorAll('.checks, .points, .stats').forEach((list) => {
    const items = list.querySelectorAll(':scope > li, :scope > .stat');
    const tl = gsap.timeline({ scrollTrigger: onEnter(list, 'top 88%') });
    tl.from(list, { '--rule-top': 0, duration: 1.1, ease: EASE })
      .from(items, { '--rule': 0, duration: 1.1, ease: EASE, stagger: 0.08 }, 0.1)
      .from(items, { y: 22, opacity: 0, duration: 0.9, ease: EASE, stagger: 0.08 }, 0.2);
  });
}

/** The ecosystem map: sources slide in, the wires run to the core, then out. */
function ecosystem(scope) {
  const eco = scope.querySelector('.eco');
  if (!eco) return;
  const ins = eco.querySelectorAll('.eco__col--in .node');
  const outs = eco.querySelectorAll('.eco__col--out .node');
  const labels = eco.querySelectorAll('.eco__label');
  const tl = gsap.timeline({
    scrollTrigger: { ...onEnter(eco, 'top 80%'), onEnter: () => eco.classList.add('is-live'), onLeaveBack: () => eco.classList.remove('is-live') },
  });
  tl.from(labels, { opacity: 0, y: 10, duration: 0.6, ease: EASE, stagger: 0.1 })
    .from(ins, { x: -60, opacity: 0, duration: 1.0, ease: EASE, stagger: 0.09 }, 0)
    .fromTo(eco.querySelector('.eco__wires'), { clipPath: 'inset(-10% 100% -10% 0%)' }, { clipPath: 'inset(-10% 0% -10% 0%)', duration: 1.6, ease: 'power2.inOut' }, 0.25)
    .from(eco.querySelector('.core'), { scale: 0.5, opacity: 0, rotate: -8, duration: 1.1, ease: EASE }, 0.55)
    .from(outs, { x: 60, opacity: 0, duration: 1.0, ease: EASE, stagger: 0.09 }, 0.95);
}

/** 2M+: each character climbs out of its own slot. */
function stat(scope) {
  scope.querySelectorAll('.stat--big dd').forEach((el) => {
    SplitText.create(el, {
      type: 'chars', mask: 'chars', autoSplit: true,
      onSplit: (self) => gsap.from(self.chars, {
        yPercent: 110, duration: 1.4, ease: EASE, stagger: 0.1,
        scrollTrigger: onEnter(el, 'top 92%'),
      }),
    });
  });
}

/** Zero Trust: the dark band grows from a card to full bleed, and the line lights up word by word. */
function statement(scope) {
  const sec = scope.querySelector('.statement');
  if (!sec) return;
  gsap.fromTo(sec, { clipPath: 'inset(7% 4% 7% 4% round 36px)' }, {
    clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none',
    scrollTrigger: { trigger: sec, start: 'top bottom', end: 'top 15%', scrub: 0.6 },
  });
  gsap.fromTo(sec, { '--ring-turn': '-25deg' }, {
    '--ring-turn': '35deg', ease: 'none',
    scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
  });
  const line = sec.querySelector('.statement__line');
  SplitText.create(line, {
    type: 'lines,words', mask: 'lines', linesClass: 'm-line', autoSplit: true,
    onSplit: (self) => {
      line._extra?.forEach((t) => t.revert());
      line._extra = [
        // words brighten one by one as the line passes through the screen
        gsap.fromTo(self.words, { opacity: 0.22 }, {
          opacity: 1, ease: 'none', stagger: 0.12,
          scrollTrigger: { trigger: line, start: 'top 82%', end: 'bottom 58%', scrub: 0.5 },
        }),
        // and each line slides in from the right at its own pace
        gsap.fromTo(self.lines.map((l) => l.parentElement), { x: (i) => 90 + i * 70 }, {
          x: 0, ease: 'none',
          scrollTrigger: { trigger: line, start: 'top bottom', end: 'center 55%', scrub: 0.7 },
        }),
      ];
      return gsap.from(self.words, {
        yPercent: 118, rotate: 7, transformOrigin: '0% 100%', duration: 1.15, ease: EASE, stagger: 0.05,
        scrollTrigger: onEnter(line, 'top 85%'),
      });
    },
  });
}

/** Panels on the right drift a little against the scroll, so the page has depth. */
function drift(scope) {
  scope.querySelectorAll('.split__visual').forEach((el) => {
    gsap.fromTo(el, { y: 50 }, {
      y: -50, ease: 'none',
      scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: 0.8 },
    });
  });
}

/** Footer: the wordmark's letters rise out of the floor one after another. */
function footer() {
  const svg = document.querySelector('.footer__logo');
  const symbol = document.getElementById('logo');
  if (!svg || !symbol) return;
  svg.innerHTML = '';
  const letters = [...symbol.children].map((p) => {
    const c = p.cloneNode(true);
    svg.appendChild(c);
    return c;
  });
  gsap.from(letters, {
    y: 110, duration: 1.3, ease: EASE, stagger: 0.07,
    scrollTrigger: onEnter(svg, 'top 95%'),
  });
  const row = document.querySelector('.footer__row');
  if (row) gsap.from(row.children, { y: 24, opacity: 0, duration: 0.9, ease: EASE, stagger: 0.08, scrollTrigger: onEnter(row, 'top 98%') });
}

/** The hero enters once on load: words rise and tip upright, then the rest follows. */
function hero() {
  const beat = document.querySelector('.beat--hero');
  if (!beat) return;
  const h1 = beat.querySelector('h1');
  const eyebrow = beat.querySelector('.eyebrow');
  SplitText.create(h1, {
    type: 'lines,words', mask: 'lines', linesClass: 'm-line', autoSplit: true,
    onSplit: (self) => gsap.from(self.words, { yPercent: 125, rotate: 9, transformOrigin: '0% 100%', duration: 1.3, ease: EASE, stagger: 0.06, delay: 0.35 }),
  });
  const lede = beat.querySelector('.lede');
  SplitText.create(lede, {
    type: 'lines', mask: 'lines', linesClass: 'm-line', autoSplit: true,
    onSplit: (self) => gsap.from(self.lines, { yPercent: 105, duration: 1.1, ease: EASE, stagger: 0.07, delay: 0.75 }),
  });
  gsap.from(beat.querySelectorAll('.actions > *, .fact'), { y: 26, opacity: 0, duration: 1.0, ease: EASE, stagger: 0.08, delay: 0.95 });
  if (eyebrow) {
    const node = [...eyebrow.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (node) {
      const text = node.textContent.trim();
      const span = document.createElement('span');
      span.textContent = text;
      node.replaceWith(span);
      gsap.delayedCall(0.2, () => decode(span, text, 900));
    }
  }
}

/** Journey beats: when a chapter's words come on screen, they rise like the rest. */
const beatAnims = new Map();
export function beatEnter(el, on) {
  if (!document.documentElement.classList.contains('motion')) return;
  let a = beatAnims.get(el);
  if (!a) {
    const h = el.querySelector('.headline');
    const lede = el.querySelector('.lede');
    if (!h) return;
    const sh = SplitText.create(h, { type: 'words', mask: 'words', wordsClass: 'm-word' });
    a = gsap.timeline({ paused: true })
      .from(sh.words, { yPercent: 118, rotate: 4, transformOrigin: '0% 100%', duration: 1.0, ease: EASE, stagger: 0.04 })
      .from(lede || [], { y: 22, opacity: 0, duration: 0.9, ease: EASE }, 0.2);
    beatAnims.set(el, a);
  }
  if (on) a.timeScale(1).play();
  else a.timeScale(2.5).reverse();
}

export function initMotion({ lenis, reduced }) {
  if (reduced) return;
  if (import.meta.env.DEV) { window.__ST = ScrollTrigger; window.__gsap = gsap; }
  document.documentElement.classList.add('motion');
  // follow real time: a slow frame (shader compile, a busy CPU) must not hold the words back
  gsap.ticker.lagSmoothing(0);
  if (lenis) lenis.on('scroll', ScrollTrigger.update);

  document.querySelectorAll('.btn > span, .nav__links a, .footer__row nav a').forEach(rollLabel);

  hero();
  const main = document.querySelector('main');
  eyebrows(main);
  headings(main);
  ledes(main);
  panels(main);
  cards(main);
  rows(main);
  ecosystem(main);
  stat(main);
  statement(main);
  drift(main);
  footer();

  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}
