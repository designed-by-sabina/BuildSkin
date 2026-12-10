// Exploded wall assemblies in the style of the header icon (js/sketch-head.js): solid isometric
// boxes, one per layer, pulled apart along the wall's thickness. Top, near end and face show;
// back edges are hidden by drawing back to front with faces filled in the background colour.
//
// A stack is a list of layer keys, interior first, exterior last, e.g. ['gypsum', 'studs', 'straw', 'lap'].
// A key 'a/b' is one layer whose face is split in two bands (a above, b below), for claddings that
// have taken in a second material. Used by the cover merge animation (js/cover-merge.js) and,
// with HEADER_STACK, by the header icon on every step page.

const pt = ([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`;
const add = (...v) => v.reduce((p, q) => [p[0] + q[0], p[1] + q[1]]);
const mul = (v, k) => [v[0] * k, v[1] * k];
const A = [10, -5]; // along the wall, away from the viewer
const H = [0, 20]; // height
const T = [1, 0.5]; // through the wall, toward the viewer
const GAP = 5; // space between exploded layers
const F = 'class="bgf"';

// Seeded random so scattered textures are the same on every load
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Face textures ----------
// Each returns { l: polylines in face coordinates (u along the wall 0..1, v down 0..1),
// d: dots [u, v, r], thin: drawn at the fine line weight }.
const H_LINES = (n, from = 1, to = n - 1) => Array.from({ length: to - from + 1 }, (_, i) => [[0, (from + i) / n], [1, (from + i) / n]]);
const V_LINES = us => us.map(u => [[u, 0], [u, 1]]);
const STRAW = [[0.685, 0.051, 0.668, 0.088], [0.287, 0.069, 0.32, 0.101], [0.741, 0.197, 0.796, 0.193],
  [0.119, 0.164, 0.189, 0.212], [0.314, 0.216, 0.262, 0.283], [0.142, 0.4, 0.111, 0.409],
  [0.337, 0.511, 0.384, 0.553], [0.209, 0.596, 0.289, 0.648], [0.114, 0.705, 0.178, 0.76],
  [0.203, 0.891, 0.167, 0.917]];
function coursed(rows, cols) { // running bond: bed joints and staggered head joints
  const l = H_LINES(rows);
  for (let k = 0; k < rows; k++) {
    for (let u = (k % 2 ? 0.5 : 1) / cols; u < 0.999; u += 1 / cols) l.push([[u, k / rows], [u, (k + 1) / rows]]);
  }
  return l;
}
function scatter(seed, n, r) {
  const R = rng(seed);
  return Array.from({ length: n }, () => [0.08 + R() * 0.84, 0.05 + R() * 0.9, r]);
}
function strokes(seed, n, len) {
  const R = rng(seed);
  return Array.from({ length: n }, () => {
    const u = 0.1 + R() * 0.8, v = 0.06 + R() * 0.88, a = R() * Math.PI;
    return [[u, v], [u + Math.cos(a) * len, v + Math.sin(a) * len * 0.5]];
  });
}
const waveV = (u, amp, waves, phase = 0) => Array.from({ length: 25 }, (_, i) => [u + amp * Math.sin(phase + (i / 24) * waves * 2 * Math.PI), i / 24]);
const waveH = (v, amp, waves, phase = 0) => Array.from({ length: 21 }, (_, i) => [i / 20, v + amp * Math.sin(phase + (i / 20) * waves * 2 * Math.PI)]);

const TEX = {
  lap: { l: H_LINES(6) }, // as the header icon: five courses
  straw: { l: STRAW.map(([u1, v1, u2, v2]) => [[u1, v1], [u2, v2]]) },
  brick: { l: coursed(7, 3), thin: true },
  cmu: { l: coursed(3, 2), thin: true },
  concrete: { d: scatter(11, 14, 0.35), thin: true },
  stucco: { d: scatter(29, 22, 0.25), thin: true },
  stone: { l: [[[0, 0.3], [0.4, 0.33], [1, 0.29]], [[0, 0.64], [0.55, 0.6], [1, 0.66]], [[0.45, 0], [0.42, 0.31]], [[0.7, 0.3], [0.75, 0.62]], [[0.25, 0.32], [0.3, 0.63]], [[0.55, 0.62], [0.5, 1]], [[0.85, 0.65], [0.88, 1]]], thin: true },
  marble: { l: [[[0, 0.25], [0.3, 0.2], [0.55, 0.35], [1, 0.28]], [[0, 0.7], [0.35, 0.78], [0.6, 0.62], [1, 0.7]], [[0.7, 0], [0.62, 0.3], [0.72, 0.5]]], thin: true },
  precast: { l: [[[0.5, 0], [0.5, 1]], [[0, 0.5], [1, 0.5]]], thin: true },
  boards: { l: V_LINES([0.2, 0.4, 0.6, 0.8]), thin: true },
  shingle: { l: [...H_LINES(4), ...[0, 1, 2, 3].flatMap(k => [0.2, 0.45, 0.7, 0.9].map(u => [[(u + k * 0.13) % 1, k / 4], [(u + k * 0.13) % 1, (k + 1) / 4]]))], thin: true },
  plywood: { l: [waveH(0.3, 0.02, 1.5), waveH(0.62, 0.02, 1.5, 2)], thin: true },
  osb: { l: strokes(7, 12, 0.13), thin: true },
  seam: { l: V_LINES([0.24, 0.27, 0.49, 0.52, 0.74, 0.77]), thin: true },
  panel: { l: [...V_LINES([0.48, 0.52]), [[0, 0.48], [1, 0.48]], [[0, 0.52], [1, 0.52]]], thin: true },
  glass: { l: [[[0.25, 0.7], [0.6, 0.42]], [[0.4, 0.8], [0.72, 0.55]]], thin: true },
  curtain: { l: [[[0.5, 0], [0.5, 1]], [[0, 0.33], [1, 0.33]], [[0, 0.67], [1, 0.67]], [[0.1, 0.25], [0.35, 0.1]], [[0.6, 0.9], [0.85, 0.75]]], thin: true },
  glassblock: { l: [...V_LINES([1 / 3, 2 / 3]), ...H_LINES(4)], thin: true },
  tile: { l: [...V_LINES([0.25, 0.5, 0.75]), ...H_LINES(5)], thin: true },
  wood: { l: [waveV(0.3, 0.03, 1.2), waveV(0.62, 0.03, 1.4, 1.5)], thin: true },
  rigid: { l: [Array.from({ length: 9 }, (_, i) => [i % 2 ? 0.9 : 0.1, i / 8])], thin: true },
  batt: { l: [waveV(0.5, 0.38, 3.5)], thin: true },
  wrb: { l: [0.2, 0.4, 0.6, 0.8].flatMap(v => [0, 1, 2, 3, 4].map(k => [[k * 0.2 + 0.03, v], [k * 0.2 + 0.13, v]])), thin: true },
  gypsum: {},
};

// Layer thickness (through the wall) and kind. Studs are three boxes along the wall.
const LAYER = {
  gypsum: { t: 1.2 }, studs: { t: 3.4, studs: 0.1 }, mstuds: { t: 3, studs: 0.06 },
  straw: { t: 1.4 }, batt: { t: 1.8 }, rigid: { t: 1.6 }, wrb: { t: 0.4 },
  lap: { t: 1.6 }, brick: { t: 2.4 }, cmu: { t: 3 }, concrete: { t: 3 }, stone: { t: 2 }, marble: { t: 1.6 },
  precast: { t: 2.6 }, stucco: { t: 1 }, boards: { t: 1.4 }, shingle: { t: 1.4 }, plywood: { t: 0.8 }, osb: { t: 0.8 },
  seam: { t: 1.2 }, panel: { t: 1.2 }, glass: { t: 0.8 }, curtain: { t: 1.4 }, glassblock: { t: 2 }, tile: { t: 1 }, wood: { t: 2 },
};

const poly = (ps, cls = '') => `<path ${cls}d="M${ps.map(pt).join('L')}Z"/>`;
function prism(o, w, t, bb, extra = '') {
  const a = mul(A, w), th = mul(T, t);
  const pts = [o, add(o, a), add(o, a, th), add(o, th), add(o, th, H), add(o, H), add(o, a, th, H)];
  for (const p of pts) { bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); }
  return poly([o, add(o, a), add(o, a, th), add(o, th)], F + ' ') + // top
    poly([o, add(o, th), add(o, th, H), add(o, H)], F + ' ') + // near end
    poly([add(o, th), add(o, a, th), add(o, a, th, H), add(o, th, H)], F + ' ') + // face
    extra;
}

// Texture `key` drawn on the face whose top-near corner is f, over the band v0..v1
function texture(key, f, v0 = 0, v1 = 1) {
  const tx = TEX[key] ?? {};
  const on = (u, v) => add(f, mul(A, u), mul(H, v0 + v * (v1 - v0)));
  const w = tx.thin ? ' stroke-width="1"' : '';
  let s = (tx.l ?? []).map(line => `<path${w} d="M${line.map(([u, v]) => pt(on(u, v))).join('L')}"/>`).join('');
  s += (tx.d ?? []).map(([u, v, r]) => { const [x, y] = on(u, v); return `<circle class="inkf" cx="${+x.toFixed(2)}" cy="${+y.toFixed(2)}" r="${r}"/>`; }).join('');
  return s;
}

// Markup and drawing extents [x0, y0, x1, y1] of a stack
export function stackParts(stack, origin = [1, 6]) {
  let [x, y] = origin;
  const bb = [Infinity, Infinity, -Infinity, -Infinity];
  let s = '';
  stack.forEach((key, i) => {
    const [a, b] = key.split('/');
    const spec = LAYER[a] ?? { t: 1.4 };
    const t = Math.max(spec.t, b ? (LAYER[b]?.t ?? 0) : 0);
    const o = [x, y];
    if (spec.studs) {
      // farthest stud first so nearer ones cover it
      for (const k of [0.9, 0.45, 0]) s += prism(add(o, mul(A, k)), spec.studs, t, bb);
    } else {
      const f = add(o, mul(T, t));
      let tex = b ? texture(a, f, 0, 0.5) + texture(b, f, 0.5, 1) : texture(a, f);
      if (b) tex += `<path d="M${pt(add(f, mul(H, 0.5)))}L${pt(add(f, A, mul(H, 0.5)))}"/>`; // band joint
      s += prism(o, 1, t, bb, tex);
    }
    if (i < stack.length - 1) { x += (t + GAP) * T[0]; y += (t + GAP) * T[1]; }
  });
  return { svg: s, bbox: bb };
}

// The header icon: gypsum board, wood studs, straw insulation, lap siding (Sabina's sketch)
export const HEADER_STACK = ['gypsum', 'studs', 'straw', 'lap'];

// A stack centred in a square box; `box` 42 makes the four-layer header stack about as large in
// its square as the cover's line icons are in theirs (48 units)
export function stackSVG(stack, box = 42) {
  const { svg, bbox: [x0, y0, x1, y1] } = stackParts(stack);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return `<svg viewBox="${+(cx - box / 2).toFixed(2)} ${+(cy - box / 2).toFixed(2)} ${box} ${box}" aria-hidden="true">${svg}</svg>`;
}
