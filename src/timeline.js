/**
 * One progress value (0–1 across the pinned journey) drives everything:
 * which scene renders, where each camera is, which words show, which HUD
 * labels point at what. Scene windows overlap where a cut runs.
 */
export const SCENES = [
  { id: 'chip', start: 0.0, end: 0.33, tone: 'light' },
  { id: 'circuit', start: 0.27, end: 0.61, tone: 'dark' },
  { id: 'iris', start: 0.555, end: 0.84, tone: 'dark' },
  { id: 'verdict', start: 0.735, end: 1.0, tone: 'light' },
];

export const CUTS = [
  { from: 0, to: 1, start: 0.27, end: 0.33, mode: 0 },
  { from: 1, to: 2, start: 0.555, end: 0.61, mode: 0 },
  { from: 2, to: 3, start: 0.735, end: 0.835, mode: 1 },
];

/** Text beats: fully shown between in and out, fading over `fade` on each side. */
export const BEATS = {
  hero: { in: -1, out: 0.045 },
  engine: { in: 0.07, out: 0.185 },
  context: { in: 0.34, out: 0.445 },
  signals: { in: 0.46, out: 0.545 },
  policy: { in: 0.615, out: 0.72 },
  decision: { in: 0.865, out: 1.2 },
};
export const BEAT_FADE = 0.018;

/** The rail's chapters and where each begins. */
export const CHAPTERS = [
  { id: 'engine', at: 0.0 },
  { id: 'context', at: 0.3 },
  { id: 'policy', at: 0.57 },
  { id: 'decision', at: 0.79 },
];

/** Reduced motion: the journey rests on one still frame per beat. */
export const STILLS = [0.0, 0.135, 0.39, 0.5, 0.685, 0.93];

/**
 * HUD labels pinned to points in the scenes. dx/dy place the label relative
 * to its anchor in CSS pixels; the leader line bends once on its way there.
 */
export const LABELS = [
  { scene: 0, anchor: 'lid', in: 0.08, out: 0.165, dx: -150, dy: -36, t: 'Policy-first', s: 'Policies decide, not static roles' },
  { scene: 0, anchor: 'die', in: 0.09, out: 0.165, dx: 150, dy: -30, t: 'Real-time', s: 'Evaluated at the moment of access' },
  { scene: 0, anchor: 'substrate', in: 0.1, out: 0.165, dx: -150, dy: 26, t: 'Explainable', s: 'Every decision traceable to why' },
  { scene: 0, anchor: 'balls', in: 0.11, out: 0.165, dx: 150, dy: 40, t: 'Vendor-neutral', s: 'Fits your IdPs, apps and gateways' },

  { scene: 1, anchor: 'request', in: 0.345, out: 0.45, dx: 120, dy: -150, card: 'request' },
  { scene: 1, anchor: 's0', in: 0.462, out: 0.545, dx: 120, dy: -30, t: 'Identity providers', s: 'Context source' },
  { scene: 1, anchor: 's1', in: 0.472, out: 0.545, dx: 120, dy: -30, t: 'Risk and security signals', s: 'Entra identity risk' },
  { scene: 1, anchor: 's2', in: 0.482, out: 0.545, dx: 120, dy: -30, t: 'Data sources', s: 'Graded for freshness and trust' },

  { scene: 2, anchor: 'ring0', in: 0.62, out: 0.715, dx: -130, dy: -30, t: 'Context', s: 'Governed, not guessed' },
  { scene: 2, anchor: 'ring1', in: 0.632, out: 0.715, dx: -150, dy: -10, t: 'Posture and threat', s: 'Continuous, not once at login' },
  { scene: 2, anchor: 'ring2', in: 0.644, out: 0.715, dx: -150, dy: 10, t: 'Governance', s: 'Reviews, entitlements, separation of duties' },

  { scene: 3, anchor: 'allow', in: 0.875, out: 1.2, dx: 80, dy: -110, t: 'Allow', s: 'Access as requested', tone: 'allow' },
  { scene: 3, anchor: 'limit', in: 0.885, out: 1.2, dx: -70, dy: -60, t: 'Limit', s: 'A narrower scope', tone: 'limit' },
  { scene: 3, anchor: 'stepup', in: 0.895, out: 1.2, dx: -70, dy: -60, t: 'Step up', s: 'Verify, then continue', tone: 'stepup' },
  { scene: 3, anchor: 'deny', in: 0.905, out: 1.2, dx: 70, dy: -60, t: 'Deny', s: 'Blocked, reason logged', tone: 'deny' },
];

export const REQUEST_CARD = {
  id: 'Request 7f3a·e2',
  rows: [
    ['Identity', 'Finance analyst'],
    ['Device', 'Unmanaged laptop'],
    ['Risk', 'Elevated, from Entra'],
    ['Intent', 'Bulk export of payroll'],
  ],
  verdict: ['Decision', 'Step up'],
};
