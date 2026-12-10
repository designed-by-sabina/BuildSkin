// Cover animation: as the mouse nears the "Build Skin" wordmark, the grid's materials slide into
// their neighbours and combine, step by step, into ever more complete wall assemblies, ending on
// the header icon (js/sketch-head.js) in the square right of the wordmark.
//
// - Every merge moves one element into an orthogonal neighbour (the wordmark square is a hole);
//   the two combine into a new element in the neighbour's square.
// - Many merges can run at once, but an element is only ever in one merge at a time.
// - Everything is a pure function of the mouse's distance to the wordmark: moving away plays it back.
//   Outside the outer circle nothing has merged; inside the inner circle everything has.
//
// Tuning: open cover.html#tune for sliders, the two circles, and a chart of which merges run at
// which distance. Copy the values it prints into MERGE_CONFIG below.

import { ICONS, iconSVG } from './icons.js';
import { stackSVG, HEADER_STACK } from './stack-icon.js';

export const MERGE_CONFIG = {
  // Radii around the wordmark's centre, in grid squares (one square = one icon's width)
  rInner: 0.8, // inside: everything has merged (the last merge ends exactly here)
  rOuter: 12, // outside: nothing has merged yet
  // How fast the animation plays against the mouse's approach. x = closeness (0 on the outer
  // circle, 1 on the inner one), y = relative speed. Linear between points. Low values far out
  // keep the first pair merging over most of the screen; the peak is where most happens.
  speed: [[0, 0.22], [0.35, 0.4], [0.62, 2.4], [0.88, 1.5], [1, 1.1]],
  // How much the merges overlap. x = position in the merge order (0 first, 1 last),
  // y = time from one merge's start to the next one's, in merge lengths: 1 = one after another,
  // 0.2 = about five running at once. Merges still wait for the elements they need.
  release: [[0, 1], [0.08, 0.9], [0.3, 0.18], [0.75, 0.22], [1, 0.5]],
  move: 0.72, // share of a merge spent sliding over to the neighbour
  fade: 0.5, // point in a merge where the pair starts turning into the new element
  // When the mouse jumps, the animation eases to the new position instead of snapping: seconds
  // to cover about two thirds of the way (0 = follow the mouse exactly). At rest it always
  // settles on the value for the mouse's distance.
  smoothing: 0.18,
};

// ---------- The merge tree ----------
// Grid squares, row by row (8 per row; 22 is the wordmark):
//   0 brick   1 bricks   2 cmu        3 concrete  4 stone    5 marble  6 precast  7 stucco
//   8 eifs    9 lap     10 boards    11 shingle  12 plywood 13 osb     14 seam    15 panel
//  16 glass  17 curtain 18 glassblock 19 tile    20 tiles   21 wood    [wordmark] 23 assembly
//  24 plank  25 veneer  26 metalstud 27 gypsum   28 rigid   29 batt    30 wrb     31 section
// [from, into, the new element as a stack of layers, interior → exterior]. Listed in the order
// they are started; merges into one square happen in the order listed.
// The left side merges first: each row walks right, all four at once, growing a layer or a band
// per step (row 3 turns up into row 2), so the merging sweeps left to right and the middle and
// right squares only join when the walks reach them. Near the end the bottom rows climb into the
// top ones and the result zigzags to the button (up, right, down, right, down), while the last
// right-hand squares pair up and join from above and below.
const MERGES = [
  [0, 1, ['brick']],
  [8, 9, ['lap']],
  [16, 17, ['curtain']],
  [24, 25, ['brick']], // the veneer square starts out complex; this merge simplifies it on purpose (the one exception)
  [1, 2, ['brick/cmu']],
  [9, 10, ['lap/boards']],
  [17, 18, ['curtain/glassblock']],
  [25, 26, ['mstuds', 'brick']],
  [2, 3, ['concrete', 'brick/cmu']],
  [10, 11, ['wrb', 'lap/shingle']],
  [18, 19, ['curtain/tile']],
  [26, 27, ['gypsum', 'mstuds', 'brick']],
  [3, 4, ['concrete', 'stone/brick']],
  [11, 12, ['plywood', 'wrb', 'lap/shingle']],
  [19, 20, ['wrb', 'tile/curtain']],
  [27, 28, ['gypsum', 'mstuds', 'rigid']],
  [4, 5, ['concrete', 'wrb', 'stone/marble']],
  [12, 13, ['osb', 'wrb', 'lap/shingle']],
  [28, 20, ['gypsum', 'mstuds', 'rigid', 'tile/curtain']],
  [5, 6, ['concrete', 'wrb', 'precast/stone']],
  [29, 21, ['studs', 'batt']],
  [20, 21, ['gypsum', 'studs', 'batt', 'tile/curtain']],
  [21, 13, ['gypsum', 'studs', 'batt', 'lap/shingle']],
  [13, 14, ['gypsum', 'studs', 'batt', 'seam/lap']],
  [7, 15, ['panel/stucco']],
  [30, 31, ['batt', 'wrb']],
  [6, 14, ['gypsum', 'studs', 'rigid', 'stone/lap']],
  [31, 23, ['gypsum', 'batt', 'wrb']],
  [14, 15, ['gypsum', 'studs', 'straw', 'panel/lap']],
  [15, 23, HEADER_STACK],
];

// Piecewise-linear lookup through [[x, y], ...] (x ascending)
function curve(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
    }
  }
  return points[points.length - 1][1];
}
const clamp01 = x => Math.min(1, Math.max(0, x));
const ease = x => x * x * (3 - 2 * x);

// Start and end of every merge, in merge lengths (each merge lasts 1). Deterministic.
export function schedule(cfg = MERGE_CONFIG) {
  const n = MERGES.length;
  const endOf = new Map(); // square -> end of the last merge into it so far
  const out = [];
  let release = 0;
  MERGES.forEach(([from, into], i) => {
    if (i) release += Math.max(0.02, curve(cfg.release, (i - 1) / (n - 1)));
    const start = Math.max(release, endOf.get(from) ?? 0, endOf.get(into) ?? 0);
    out.push({ start, end: start + 1 });
    endOf.set(into, start + 1);
  });
  const total = Math.max(...out.map(m => m.end));
  return { times: out, total };
}

// Closeness p (0 outer circle → 1 inner) to progress s (0 → 1): the integral of the speed curve
function progressTable(cfg) {
  const N = 400, cum = [0];
  for (let i = 1; i <= N; i++) {
    const a = curve(cfg.speed, (i - 1) / N), b = curve(cfg.speed, i / N);
    cum.push(cum[i - 1] + Math.max(0, (a + b) / 2) / N);
  }
  const tot = cum[N] || 1;
  return p => {
    const x = clamp01(p) * N, i = Math.floor(x);
    if (i >= N) return 1;
    return (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / tot;
  };
}

// ---------- Mounting on the cover ----------
export function mountMerge(grid, wordmark, cfgIn = MERGE_CONFIG) {
  let cfg = structuredClone(cfgIn);
  const cells = [...grid.children];
  // one node per square: its element as it starts, then after each merge into it
  const nodes = cells.map((li, k) => {
    const id = li.dataset.icon;
    if (!id) return null;
    const versions = [iconSVG(id, { title: false, plain: true })];
    const into = [], outIdx = MERGES.findIndex(([from]) => from === k);
    MERGES.forEach(([, to, stack], i) => {
      if (to === k) { into.push(i); versions.push(`<span class="ico plain">${stackSVG(stack)}</span>`); }
    });
    li.innerHTML = `<div class="mg-node">${versions.map(v => `<div class="mg-v">${v}</div>`).join('')}</div>`;
    li.setAttribute('aria-label', ICONS[id].label);
    const el = li.firstElementChild;
    return { k, li, el, vs: [...el.children], into, out: outIdx, last: '' };
  });

  let sched = schedule(cfg), toS = progressTable(cfg);
  let offsets = []; // per merge: [dx, dy] from the moving square to its neighbour
  const measure = () => {
    const r = cells.map(c => c.getBoundingClientRect());
    offsets = MERGES.map(([a, b]) => [r[b].left - r[a].left, r[b].top - r[a].top]);
  };

  // The state at time tau (in merge lengths): pure function, written to the DOM
  function render(tau) {
    for (const n of nodes) {
      if (!n) continue;
      // which version shows, and the crossfade of a merge into this square
      let ver = 0, fadeIn = 1;
      for (let j = 0; j < n.into.length; j++) {
        const { start } = sched.times[n.into[j]];
        const q = tau - start;
        if (q >= 1) { ver = j + 1; continue; }
        if (q > cfg.fade) { ver = j + 1; fadeIn = ease(clamp01((q - cfg.fade) / (1 - cfg.fade))); }
        break;
      }
      // moving out into the neighbour
      let tx = 0, ty = 0, op = 1, sc = 1, moving = false;
      if (n.out >= 0) {
        const q = tau - sched.times[n.out].start;
        if (q >= 1) op = 0;
        else if (q > 0) {
          moving = true;
          const m = ease(clamp01(q / cfg.move));
          [tx, ty] = offsets[n.out].map(v => v * m);
          const c = clamp01((q - cfg.fade) / (1 - cfg.fade));
          op = 1 - ease(c);
          sc = 1 - 0.1 * c;
        }
      }
      const key = `${ver}|${fadeIn.toFixed(3)}|${tx.toFixed(1)}|${ty.toFixed(1)}|${op.toFixed(3)}|${sc.toFixed(3)}`;
      if (key === n.last) continue;
      n.last = key;
      n.vs.forEach((v, i) => {
        const o = i === ver ? fadeIn : i === ver - 1 && fadeIn < 1 ? 1 - fadeIn : 0;
        v.style.opacity = o;
        v.style.visibility = o > 0 ? 'visible' : 'hidden';
        v.style.transform = i === ver && fadeIn < 1 ? `scale(${0.9 + 0.1 * fadeIn})` : '';
      });
      n.el.style.transform = moving ? `translate(${tx}px, ${ty}px) scale(${sc})` : '';
      n.el.style.opacity = op;
      n.el.style.visibility = op > 0 ? '' : 'hidden';
      n.li.classList.toggle('mg-moving', moving);
    }
  }

  // ---------- Input ----------
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const wide = matchMedia('(min-width: 761px)'); // the 8-column layout
  const enabled = () => fine.matches && wide.matches;
  let mouse = null, frame = 0, override = null, onUpdate = null, shown = 0, lastT = 0;
  const state = { d: Infinity, p: 0, s: 0, tau: 0 };
  function update(now = performance.now()) {
    frame = 0;
    let s = 0;
    if (override != null) s = override;
    else if (enabled() && mouse) {
      const b = wordmark.getBoundingClientRect(), unit = cells[0].getBoundingClientRect().width || 1;
      const d = Math.hypot(mouse[0] - (b.left + b.width / 2), mouse[1] - (b.top + b.height / 2)) / unit;
      const p = clamp01((cfg.rOuter - d) / (cfg.rOuter - cfg.rInner));
      Object.assign(state, { d, p });
      s = toS(p);
    }
    // ease toward the target, frame-rate independent; the scrub preview follows exactly
    const dt = Math.min(1 / 30, Math.max(0, (now - lastT) / 1000)); // no big step after an idle spell
    lastT = now;
    if (override == null && cfg.smoothing > 0 && Math.abs(s - shown) > 1e-4) {
      shown += (s - shown) * (1 - Math.exp(-dt / cfg.smoothing));
      request(); // keep going until it settles
    } else shown = s;
    s = shown;
    state.s = s;
    state.tau = s * sched.total;
    render(state.tau);
    onUpdate?.(state);
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(update); };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse = [e.clientX, e.clientY]; request(); } }, { passive: true });
  addEventListener('resize', () => { measure(); request(); });
  addEventListener('scroll', request, { passive: true });
  fine.addEventListener?.('change', request);
  wide.addEventListener?.('change', () => { measure(); request(); });
  measure();
  update();

  return {
    get config() { return cfg; },
    get schedule() { return sched; },
    state,
    merges: MERGES,
    progress: p => toS(p),
    setConfig(next) { cfg = structuredClone(next); sched = schedule(cfg); toS = progressTable(cfg); nodes.forEach(n => n && (n.last = '')); request(); },
    setOverride(s) { override = s; request(); },
    onUpdate(fn) { onUpdate = fn; request(); },
  };
}
