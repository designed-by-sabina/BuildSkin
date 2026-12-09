// Cover grid tiles: material textures and wall assemblies, drawn as thin white linework on the
// blueprint blue (no labels, no frames beyond the swatch edge). Replaces the old line icons on the cover.
//
// Every tile is a 48-unit square. Textures are drawn in a 44-unit swatch (0..44) and clipped to it by
// a nested <svg>; the swatch edge is drawn at full line weight, the texture at a fine weight (.f).
// Assemblies are either wall sections (layers side by side, exterior → interior, each with its
// section hatch) or exploded axons (layers pulled apart, each face carrying its texture).
// Each tile keeps a role ('material' | 'assembly') for a later material → assembly animation.

const S = 44;
const f = n => +n.toFixed(2);

// Seeded random, so the textures are the same on every load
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
const seedOf = id => [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

// Path helpers
const M = (x, y) => `M${f(x)} ${f(y)}`;
const seg = (x1, y1, x2, y2) => `${M(x1, y1)}L${f(x2)} ${f(y2)}`;
const path = (d, cls = '') => (d ? `<path${cls ? ` class="${cls}"` : ''} d="${d}"/>` : '');
const dot = (x, y, r = 0.55) => `<circle class="ink" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const clip = (x, y, w, h, inner) => `<svg x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" viewBox="0 0 ${f(w)} ${f(h)}">${inner}</svg>`;
const rect = (x, y, w, h, cls = '') => `<rect${cls ? ` class="${cls}"` : ''} x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
// Hairline across a rectangle at 45°, spacing s (for section hatches)
function diag(x, y, w, h, s, dir = 1) {
  let d = '';
  for (let k = -h; k < w + h; k += s) {
    d += dir > 0 ? seg(x + k, y + h, x + k + h, y) : seg(x + k, y, x + k + h, y + h);
  }
  return clip(x, y, w, h, `<g transform="translate(${f(-x)} ${f(-y)})">${path(d)}</g>`);
}
// Wavy line from (x0,y) to (x1,y), amplitude a, wavelength l, phase p
function wave(x0, x1, y, a, l, p = 0) {
  let d = M(x0, y + a * Math.sin(p));
  for (let x = x0 + 1; x <= x1 + 0.01; x += 1) d += `L${f(x)} ${f(y + a * Math.sin(p + ((x - x0) / l) * 2 * Math.PI))}`;
  return d;
}
const waveV = (y0, y1, x, a, l, p = 0) => {
  let d = M(x + a * Math.sin(p), y0);
  for (let y = y0 + 1; y <= y1 + 0.01; y += 1) d += `L${f(x + a * Math.sin(p + ((y - y0) / l) * 2 * Math.PI))} ${f(y)}`;
  return d;
};
// Batt insulation loops between x0 and x1, from y0 to y1
function loops(x0, x1, y0, y1, n) {
  const step = (y1 - y0) / n;
  const mid = (x0 + x1) / 2;
  let d = M(mid, y0);
  for (let i = 0; i < n; i++) {
    const ya = y0 + i * step, yb = ya + step, side = i % 2 ? x0 : x1;
    d += `C${f(side)} ${f(ya)} ${f(side)} ${f(yb)} ${f(mid)} ${f(yb)}`;
  }
  return path(d);
}
// Concentric growth rings around (cx, cy), clipped to the block (x, y, w, h)
function rings(x, y, w, h, cx, cy, step, r0 = 1) {
  const reach = Math.hypot(Math.max(cx - x, x + w - cx), Math.max(cy - y, y + h - cy));
  let s = '';
  for (let r = r0; r < reach; r += step) s += `<circle cx="${f(cx - x)}" cy="${f(cy - y)}" r="${f(r)}"/>`;
  return clip(x, y, w, h, s);
}

// ---------- Textures (0..44 swatch) ----------

const TEX = {
  // Bricks
  brickRunning() {
    const h = S / 8, w = S / 4;
    let d = '';
    for (let r = 0; r < 8; r++) {
      const y = r * h;
      if (r) d += seg(0, y, S, y);
      for (let x = r % 2 ? w / 2 : 0; x <= S; x += w) d += seg(x, y, x, y + h);
    }
    return path(d);
  },
  brickFlemish() {
    const h = S / 8, sw = 8.8, hw = 4.4, unit = sw + hw;
    let d = '', dots = '';
    for (let r = 0; r < 8; r++) {
      const y = r * h;
      if (r) d += seg(0, y, S, y);
      for (let x = (r % 2 ? -(sw / 2 + hw / 2) : 0) - unit; x <= S; x += unit) {
        d += seg(x, y, x, y + h) + seg(x + sw, y, x + sw, y + h);
        dots += dot(x + sw + hw / 2, y + h / 2, 0.5); // header ends
      }
    }
    return path(d) + dots;
  },
  brickBasket() {
    const c = S / 4;
    let d = '';
    for (let i = 1; i < 4; i++) d += seg(i * c, 0, i * c, S) + seg(0, i * c, S, i * c);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = i * c, y = j * c;
      if ((i + j) % 2) d += seg(x, y + c / 3, x + c, y + c / 3) + seg(x, y + (2 * c) / 3, x + c, y + (2 * c) / 3);
      else d += seg(x + c / 3, y, x + c / 3, y + c) + seg(x + (2 * c) / 3, y, x + (2 * c) / 3, y + c);
    }
    return path(d);
  },
  cmu() {
    const h = S / 4, w = S / 2;
    let d = '';
    for (let r = 0; r < 4; r++) {
      const y = r * h;
      if (r) d += seg(0, y, S, y);
      for (let x = r % 2 ? w / 2 : 0; x <= S; x += w) d += seg(x, y, x, y + h);
    }
    return path(d);
  },
  // Concrete and stone
  boardConcrete(R) {
    let d = '', holes = '';
    const b = S / 10;
    for (let i = 1; i < 10; i++) d += seg(0, i * b, S, i * b);
    let g = '';
    for (let i = 0; i < 10; i++) g += wave(0, S, i * b + b * (0.35 + R() * 0.3), 0.35, 9 + R() * 8, R() * 6);
    for (const y of [b * 2, b * 5, b * 8]) for (const x of [7.3, 22, 36.7]) holes += `<circle cx="${x}" cy="${f(y)}" r="0.9"/>`;
    return path(d) + path(g, 'ff') + holes;
  },
  concrete(R) {
    let s = '';
    for (let i = 0; i < 70; i++) s += dot(R() * S, R() * S, 0.35 + R() * 0.35);
    for (let i = 0; i < 12; i++) {
      const x = 2 + R() * 40, y = 2 + R() * 40, r = 0.9 + R() * 0.8, a = R() * 6.28;
      s += `<polygon points="${[0, 1, 2].map(k => `${f(x + r * Math.cos(a + (k * 2 * Math.PI) / 3))},${f(y + r * Math.sin(a + (k * 2 * Math.PI) / 3))}`).join(' ')}"/>`;
    }
    return s;
  },
  ashlar(R) {
    const rows = [8, 5, 9, 6, 10, 6];
    let d = '', y = 0;
    for (const h of rows) {
      if (y) d += seg(0, y, S, y);
      let x = -R() * 10;
      while (x < S) {
        x += 8 + R() * 9;
        d += seg(x, y, x, y + h);
      }
      y += h;
    }
    return path(d);
  },
  stucco(R) {
    let s = '';
    for (let i = 0; i < 150; i++) s += dot(R() * S, R() * S, 0.3 + R() * 0.25);
    let d = '';
    for (let i = 0; i < 4; i++) {
      const x = R() * 34, y = 4 + R() * 36;
      d += `${M(x, y)}Q${f(x + 5)} ${f(y - 3)} ${f(x + 10)} ${f(y)}`;
    }
    return s + path(d, 'ff');
  },
  // Claddings
  lap() {
    const h = S / 8;
    let d = '', sh = '';
    for (let i = 1; i < 8; i++) {
      d += seg(0, i * h, S, i * h);
      sh += seg(0, i * h + 0.9, S, i * h + 0.9);
    }
    return path(d) + path(sh, 'ff');
  },
  boardBatten() {
    const w = S / 5;
    let d = '';
    for (let i = 1; i < 5; i++) d += seg(i * w - 1.1, 0, i * w - 1.1, S) + seg(i * w + 1.1, 0, i * w + 1.1, S);
    return path(d);
  },
  shingles(R) {
    const h = S / 7;
    let d = '';
    for (let r = 0; r < 7; r++) {
      const y = r * h;
      if (r) d += seg(0, y, S, y);
      let x = -R() * 4;
      while (x < S) {
        x += 3.5 + R() * 5;
        d += seg(x, y, x, y + h * (0.75 + R() * 0.25));
      }
    }
    return path(d);
  },
  woodGrain(R) {
    const w = S / 4;
    let d = '', g = '';
    for (let i = 1; i < 4; i++) d += seg(i * w, 0, i * w, S);
    for (let i = 0; i < 4; i++) {
      const knotY = 8 + R() * 28, knotX = i * w + w / 2 + (R() - 0.5) * 3, hasKnot = i % 2 === 0;
      for (let k = 1; k <= 3; k++) {
        const x = i * w + (k * w) / 4;
        let line = M(x, 0);
        for (let y = 1; y <= S; y++) {
          let off = 0.5 * Math.sin(y / 6 + i + k);
          if (hasKnot) off += (x < knotX ? -1 : 1) * 1.8 * Math.exp(-((y - knotY) ** 2) / 14) * (1 - Math.min(1, Math.abs(x - knotX) / 4));
          line += `L${f(x + off)} ${y}`;
        }
        g += line;
      }
      if (hasKnot) g += `${M(knotX - 1, knotY)}a1 1.6 0 1 0 2 0a1 1.6 0 1 0 -2 0`;
    }
    return path(d) + path(g, 'ff');
  },
  osb(R) {
    let s = '';
    for (let i = 0; i < 46; i++) {
      const w = 6 + R() * 5, h = 1.3 + R() * 1, x = R() * (S + 6) - 3, y = R() * (S + 4) - 2;
      s += `<rect class="bg" x="${f(x - w / 2)}" y="${f(y - h / 2)}" width="${f(w)}" height="${f(h)}" transform="rotate(${f(R() * 180)} ${f(x)} ${f(y)})"/>`;
    }
    return s;
  },
  seam() {
    const w = S / 4;
    let d = '', fine = '';
    for (let i = 1; i < 4; i++) d += seg(i * w - 0.6, 0, i * w - 0.6, S) + seg(i * w + 0.6, 0, i * w + 0.6, S);
    for (let i = 0; i < 4; i++) fine += seg(i * w + w / 2, 0, i * w + w / 2, S);
    return path(d) + path(fine, 'ff');
  },
  perforated() {
    let s = '';
    const p = 4.4;
    for (let r = 0; r <= 10; r++) for (let c = 0; c <= 10; c++) {
      const x = c * p + (r % 2 ? p / 2 : 0), y = r * p + p / 2;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="1"/>`;
    }
    return s;
  },
  fishscale() {
    const r = 4, step = 3.8;
    let d = '';
    for (let row = 0; row * step < S + r; row++) {
      const y = row * step;
      for (let cx = row % 2 ? 0 : r; cx < S + r; cx += 2 * r) d += `${M(cx - r, y)}A${r} ${r} 0 0 0 ${f(cx + r)} ${f(y)}`;
    }
    return path(d);
  },
  // Glass
  curtainwall() {
    const xs = [S / 3, (2 * S) / 3], ys = [11, 33];
    let d = '', glint = '';
    for (const x of xs) d += seg(x - 0.7, 0, x - 0.7, S) + seg(x + 0.7, 0, x + 0.7, S);
    for (const y of ys) d += seg(0, y - 0.7, S, y - 0.7) + seg(0, y + 0.7, S, y + 0.7);
    for (const [x, y] of [[4, 20], [19, 31], [33, 9], [5, 41]]) glint += seg(x, y, x + 6, y - 6) + seg(x + 2.5, y, x + 7, y - 4.5);
    return path(d) + path(glint, 'ff');
  },
  glassblock() {
    const c = S / 4;
    let d = '', inner = '';
    for (let i = 1; i < 4; i++) d += seg(i * c, 0, i * c, S) + seg(0, i * c, S, i * c);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      inner += `<rect x="${f(i * c + 2)}" y="${f(j * c + 2)}" width="${f(c - 4)}" height="${f(c - 4)}" rx="1.4"/>`;
      if ((i + j) % 3 === 0) inner += path(seg(i * c + 3.5, j * c + 6, i * c + 6, j * c + 3.5), 'ff');
    }
    return path(d) + inner;
  },
  baguettes() {
    let rails = '', rods = '';
    for (const y of [S / 3, (2 * S) / 3]) rails += seg(0, y - 0.8, S, y - 0.8) + seg(0, y + 0.8, S, y + 0.8);
    for (let x = 1.2; x < S; x += 5.5) rods += rect(x, -1, 3, S + 2, 'bg');
    return path(rails) + rods;
  },
  // Wood
  chevron() {
    const c = S / 5, s = 3.3;
    let d = '';
    for (let i = 1; i < 5; i++) d += seg(i * c, 0, i * c, S);
    for (let i = 0; i < 5; i++) for (let y = -c; y < S + c; y += s) {
      d += i % 2 ? seg(i * c, y, i * c + c, y + c) : seg(i * c, y + c, i * c + c, y);
    }
    return clip(0, 0, S, S, path(d));
  },
  endGrain(R) {
    const c = S / 3;
    let s = '', d = '';
    for (let i = 1; i < 3; i++) d += seg(i * c, 0, i * c, S) + seg(0, i * c, S, i * c);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = i * c, y = j * c;
      // pith somewhere around the block, often off its edge, as in sawn blocks
      const cx = x + c * (-0.3 + R() * 1.6), cy = y + c * (-0.3 + R() * 1.6);
      s += rings(x, y, c, c, cx, cy, 1.45 + R() * 0.4, 0.8);
      if (R() > 0.55) s += path(seg(x + c / 2, y + c / 2, cx, cy), 'ff');
    }
    return `<g class="ff">${s}</g>` + path(d);
  },
  clt(R) {
    const h = S / 5;
    let d = '', g = '', s = '';
    for (let i = 1; i < 5; i++) d += seg(0, i * h, S, i * h);
    for (let i = 0; i < 5; i++) {
      const y = i * h;
      if (i % 2 === 0) {
        for (let k = 1; k <= 3; k++) g += wave(0, S, y + (k * h) / 4, 0.4, 12 + R() * 8, R() * 6);
      } else {
        const w = S / 5;
        for (let k = 0; k < 5; k++) {
          d += seg(k * w, y, k * w, y + h);
          s += rings(k * w, y, w, h, k * w + w * (0.2 + R() * 0.6), y + h * (1.1 + R() * 0.6), 1.5, 1);
        }
      }
    }
    return path(d) + path(g, 'ff') + `<g class="ff">${s}</g>`;
  },
  // Insulation
  batt() {
    return loops(1, S - 1, 0, S, 5);
  },
  rigid() {
    return diag(0, 0, S, S, 4.4, 1) + diag(0, 0, S, S, 4.4, -1);
  },
  mineralWool(R) {
    let d = '';
    for (let y = 1.4; y < S; y += 2.2) {
      let x = -R() * 6;
      while (x < S) {
        const l = 5 + R() * 9;
        d += wave(x, x + l, y, 0.5 + R() * 0.4, 4 + R() * 3, R() * 6);
        x += l + 1 + R() * 2;
      }
    }
    return path(d, 'ff');
  },
};

// ---------- Section hatches for wall sections: a band (x, 0, w, S), vertical layers ----------

const SEC = {
  brick: (x, w) => diag(x, 0, w, S, 2.2),
  gap: () => '',
  rigid: (x, w) => diag(x, 0, w, S, 2.6, 1) + diag(x, 0, w, S, 2.6, -1),
  sheathing: () => '',
  batt: (x, w) => loops(x + 0.6, x + w - 0.6, 0, S, Math.round(S / (w * 0.75))),
  gypsum: (x, w, R) => Array.from({ length: Math.round(w * 6) }, () => dot(x + 0.4 + R() * (w - 0.8), R() * S, 0.3)).join(''),
  stucco: (x, w, R) => Array.from({ length: Math.round(w * 9) }, () => dot(x + 0.3 + R() * (w - 0.6), R() * S, 0.25)).join(''),
  concrete: (x, w, R) => {
    let s = '';
    for (let i = 0; i < w * 3; i++) s += dot(x + 0.6 + R() * (w - 1.2), R() * S, 0.3 + R() * 0.3);
    for (let i = 0; i < w / 1.6; i++) {
      const cx = x + 1.5 + R() * (w - 3), cy = 2 + R() * (S - 4), r = 0.8 + R() * 0.5, a = R() * 6.28;
      s += `<polygon points="${[0, 1, 2].map(k => `${f(cx + r * Math.cos(a + (k * 2 * Math.PI) / 3))},${f(cy + r * Math.sin(a + (k * 2 * Math.PI) / 3))}`).join(' ')}"/>`;
    }
    return s;
  },
  mineralWool: (x, w, R) => {
    let d = '';
    for (let k = x + 1.2; k < x + w - 0.5; k += 1.8) d += waveV(0, S, k, 0.45 + R() * 0.3, 3.5 + R() * 2, R() * 6);
    return clip(x, 0, w, S, `<g transform="translate(${f(-x)} 0)">${path(d, 'ff')}</g>`);
  },
  // cladding boards seen end-on: a stack of board ends with an X
  boards: (x, w) => {
    let d = '';
    const h = S / 6;
    for (let i = 0; i < 6; i++) {
      const y = i * h;
      if (i) d += seg(x, y, x + w, y);
      d += seg(x + 0.5, y + 0.6, x + w - 0.5, y + h - 0.6) + seg(x + w - 0.5, y + 0.6, x + 0.5, y + h - 0.6);
    }
    return path(d, 'ff') + path(Array.from({ length: 5 }, (_, i) => seg(x, (i + 1) * h, x + w, (i + 1) * h)).join(''));
  },
  // CLT: lamellas alternating long grain (lines) and board ends (rings)
  clt: (x, w, R) => {
    const n = 5, lw = w / n;
    let d = '', s = '';
    for (let i = 0; i < n; i++) {
      const lx = x + i * lw;
      if (i) d += seg(lx, 0, lx, S);
      if (i % 2 === 0) s += path(waveV(0, S, lx + lw / 2, 0.3, 14, R() * 6), 'ff');
      else for (let k = 0; k < 4; k++) {
        const by = (k * S) / 4;
        d += seg(lx, by, lx + lw, by);
        s += `<g class="ff">${rings(lx, by, lw, S / 4, lx + lw * (0.3 + R() * 0.4), by + (S / 4) * (1.15 + R() * 0.4), 1.4, 1)}</g>`;
      }
    }
    return path(d) + s;
  },
  // metal panel: a thin corrugated band
  metal: (x, w) => {
    let d = M(x + w / 2, 0);
    for (let k = 0; k * 2.2 < S; k++) d += `L${f(k % 2 ? x + 0.4 : x + w - 0.4)} ${f(k * 2.2 + 1.1)}`;
    return path(d);
  },
  cmu: (x, w) => {
    let s = diag(x, 0, w, S, 2.2);
    for (let y = 2; y < S; y += 11) s += rect(x + w * 0.22, y, w * 0.56, 7, 'bg');
    return s;
  },
};

function section(layers, R) {
  let s = '', d = '', x = 0;
  for (const [kind, w] of layers) {
    s += SEC[kind](x, w, R);
    x += w;
    if (x < S - 0.01) d += seg(x, 0, x, S);
  }
  return `<g class="ff">${s}</g>` + path(d);
}

// ---------- Exploded axons: layers pulled apart, each face carrying its texture ----------

const A = [22, -11]; // along the wall
const H = [0, 24]; // height
const D = [6, 3]; // explode step, toward the viewer
const T = [1.5, 0.75]; // layer thickness
const add = (...v) => v.reduce((p, q) => [p[0] + q[0], p[1] + q[1]]);
const poly = (ps, cls = 'bg e') => `<path class="${cls}" d="M${ps.map(p => `${f(p[0])} ${f(p[1])}`).join('L')}Z"/>`;

function axon(layers, R) {
  let s = '';
  layers.forEach((tex, i) => {
    const o = add([3, 13], [D[0] * i, D[1] * i]);
    const t = T;
    s += poly([o, add(o, A), add(o, A, t), add(o, t)]); // top
    s += poly([add(o, A), add(o, A, t), add(o, A, t, H), add(o, A, H)]); // end
    const fo = add(o, t);
    s += poly([fo, add(fo, A), add(fo, A, H), add(fo, H)]); // face
    // face texture: the 44-unit swatch mapped onto the face
    s += `<g transform="matrix(${f(A[0] / S)} ${f(A[1] / S)} ${f(H[0] / S)} ${f(H[1] / S)} ${f(fo[0])} ${f(fo[1])})"><g class="ff">${clip(0, 0, S, S, TEX[tex](R))}</g></g>`;
  });
  return s;
}

// ---------- The 31 tiles, row by row (the wordmark takes row 3, column 7) ----------

const M_ = (id, tex) => ({ id, role: 'material', draw: R => clip(2, 2, S, S, `<g class="f">${TEX[tex](R)}</g>`) + rect(2, 2, S, S) });
const SECT = (id, layers) => ({ id, role: 'assembly', draw: R => `<g transform="translate(2 2)">${clip(0, 0, S, S, `<g class="f">${section(layers, R)}</g>`)}</g>` + rect(2, 2, S, S) });
const AXON = (id, layers) => ({ id, role: 'assembly', draw: R => `<g class="f">${axon(layers, R)}</g>` });

export const COVER_TILES = [
  // row 1: masonry, concrete, stone
  M_('brick-running', 'brickRunning'), M_('cmu', 'cmu'), M_('brick-flemish', 'brickFlemish'), M_('board-formed-concrete', 'boardConcrete'),
  M_('concrete', 'concrete'), M_('stone-ashlar', 'ashlar'), M_('brick-basketweave', 'brickBasket'), M_('stucco', 'stucco'),
  // row 2: claddings
  M_('lap-siding', 'lap'), M_('board-and-batten', 'boardBatten'), M_('shingles', 'shingles'), M_('wood-grain', 'woodGrain'),
  M_('osb', 'osb'), M_('standing-seam', 'seam'), M_('perforated-metal', 'perforated'), M_('fish-scale-tile', 'fishscale'),
  // row 3: glass, terracotta, wood blocks, assemblies (wordmark in column 7)
  M_('curtain-wall', 'curtainwall'), M_('glass-block', 'glassblock'), M_('terracotta-baguettes', 'baguettes'), M_('chevron-parquet', 'chevron'),
  M_('end-grain-blocks', 'endGrain'),
  AXON('axon-brick-veneer', ['stucco', 'batt', 'osb', 'brickRunning']), // gypsum (stipple), batt, OSB sheathing, brick,
  null,
  SECT('section-brick-veneer', [['brick', 14], ['gap', 3], ['rigid', 7], ['sheathing', 1.5], ['batt', 15], ['gypsum', 3.5]]),
  // row 4: mass timber, insulation, assemblies
  M_('clt', 'clt'), M_('batt-insulation', 'batt'), M_('rigid-insulation', 'rigid'),
  SECT('section-clt-rainscreen', [['boards', 6], ['gap', 5], ['mineralWool', 11], ['clt', 22]]),
  AXON('axon-clt', ['clt', 'rigid', 'boardBatten', 'lap']),
  M_('mineral-wool', 'mineralWool'),
  SECT('section-eifs-concrete', [['stucco', 2], ['rigid', 12], ['concrete', 20], ['gap', 4], ['gypsum', 6]]),
  SECT('section-metal-panel', [['metal', 3], ['gap', 6], ['rigid', 8], ['sheathing', 2], ['batt', 21], ['gypsum', 4]]),
];

// Markup for one tile
export function coverTileSVG(tile) {
  return `<span class="cv-tile" data-icon="${tile.id}" data-role="${tile.role}"><svg viewBox="0 0 48 48" aria-hidden="true">${tile.draw(rng(seedOf(tile.id)))}</svg></span>`;
}
