// What the finished facade looks like on Apply & results: a color texture of the exterior finish
// (brick, stone, stucco, metal, wood, glass …) read from the assembly's cladding layer, drawn at its
// real module size so it scales with the massing. Display only, never used in any calculation.
// Drawn in typical stock colors, then recolored as a blue/white blueprint duotone (palette.js).
import { duotone } from './palette.js';
const S = 256;
const cache = new Map();

// [test on the cladding name, kind, tile width ft, tile height ft]
const RULES = [
  [/glass block/, 'glassblock', 1.333, 1.333],
  [/channel glass/, 'channel', 3, 8],
  [/insulating glass|igu|glaz|curtain|storefront|spandrel|\bglass\b/, 'glass', 5, 12],
  [/cmu|concrete masonry/, 'cmu', 2.667, 1.333],
  [/brick/, 'brick', 1.333, 1.333],
  [/stone/, 'stone', 4, 4],
  [/eifs/, 'eifs', 8, 8],
  [/stucco|render|plaster/, 'stucco', 8, 8],
  [/uhpc|precast/, 'uhpc', 5, 10],
  [/concrete/, 'concrete', 8, 4],
  [/fiber cement|fibre cement/, 'fibercement', 4, 2.333],
  [/vinyl/, 'vinyl', 4, 2.333],
  [/shingle/, 'shingle', 2, 1],
  [/plywood/, 'plywood', 8, 8],
  [/wood|cedar|timber|board/, 'wood', 3, 8],
  [/copper/, 'copper', 2, 10],
  [/zinc/, 'zinc', 2, 10],
  [/acm|aluminum composite|aluminum plate/, 'acm', 4, 8],
  [/steel|metal panel/, 'steel', 3, 8],
];

export function finishOf(a) {
  const n = String(a?.cladding ?? '').toLowerCase();
  for (const [re, kind, w, h] of RULES) if (re.test(n)) return { kind, w, h };
  return { kind: 'panel', w: 4, h: 8 };
}

// Seeded random so a texture looks the same every time
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

function grain(ctx, r, amount, n = 2600) {
  for (let i = 0; i < n; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${amount * r()})`;
    ctx.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
  }
}

function units(ctx, r, { cols, rows, base, joint, jw, offset = 0.5, vary = 0.12 }) {
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, S, S);
  const uw = S / cols, uh = S / rows;
  for (let y = 0; y < rows; y++) {
    const off = (y % 2) * offset * uw;
    for (let x = -1; x <= cols; x++) {
      ctx.fillStyle = shade(base, 1 - vary + 2 * vary * r());
      const x0 = x * uw + off;
      // draw each unit twice when it crosses the tile edge, so the tile repeats seamlessly
      for (const dx of [0, S, -S]) ctx.fillRect(x0 + jw / 2 + dx, y * uh + jw / 2, uw - jw, uh - jw);
    }
  }
}

function boards(ctx, r, { base, horizontal, n, line, vary = 0.08, shadow = 0 }) {
  const b = S / n;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = shade(base, 1 - vary + 2 * vary * r());
    if (horizontal) ctx.fillRect(0, i * b, S, b);
    else ctx.fillRect(i * b, 0, b, S);
    if (shadow) {
      ctx.fillStyle = `rgba(0,0,0,${shadow})`;
      if (horizontal) ctx.fillRect(0, (i + 1) * b - 4, S, 4);
      else ctx.fillRect((i + 1) * b - 3, 0, 3, S);
    }
  }
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    if (horizontal) { ctx.moveTo(0, i * b); ctx.lineTo(S, i * b); } else { ctx.moveTo(i * b, 0); ctx.lineTo(i * b, S); }
    ctx.stroke();
  }
}

function seams(ctx, color, w = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w * 2; // half of it falls outside the tile; the neighbour draws the rest
  ctx.strokeRect(0, 0, S, S);
}

function draw(ctx, kind) {
  const r = rng([...kind].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  switch (kind) {
    case 'brick': // 2 modular bricks × 6 courses
      units(ctx, r, { cols: 2, rows: 6, base: '#9a4b33', joint: '#cfc5b6', jw: 6, vary: 0.14 });
      grain(ctx, r, 0.12);
      break;
    case 'cmu':
      units(ctx, r, { cols: 2, rows: 2, base: '#a9a59d', joint: '#8f8a82', jw: 5, vary: 0.05 });
      grain(ctx, r, 0.18, 5000);
      break;
    case 'stone': {
      ctx.fillStyle = '#9d9483';
      ctx.fillRect(0, 0, S, S);
      const rows = [0, 70, 120, 196, S];
      for (let i = 0; i < rows.length - 1; i++) {
        let x = -r() * 60;
        while (x < S) {
          const w = 50 + r() * 90;
          ctx.fillStyle = shade('#c2b59c', 0.85 + 0.25 * r());
          ctx.fillRect(x + 3, rows[i] + 3, w - 6, rows[i + 1] - rows[i] - 6);
          if (x + w > S) ctx.fillRect(x - S + 3, rows[i] + 3, w - 6, rows[i + 1] - rows[i] - 6);
          x += w;
        }
      }
      grain(ctx, r, 0.15, 4000);
      break;
    }
    case 'stucco':
    case 'eifs':
      ctx.fillStyle = kind === 'eifs' ? '#e6dccb' : '#e9e3d6';
      ctx.fillRect(0, 0, S, S);
      grain(ctx, r, 0.1, 9000);
      break;
    case 'uhpc':
      ctx.fillStyle = '#cbc7bf';
      ctx.fillRect(0, 0, S, S);
      grain(ctx, r, 0.12, 7000);
      seams(ctx, '#7b776f', 1.5);
      break;
    case 'concrete':
      ctx.fillStyle = '#bcb8b0';
      ctx.fillRect(0, 0, S, S);
      grain(ctx, r, 0.14, 7000);
      ctx.fillStyle = '#8c887f';
      for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        ctx.beginPath();
        ctx.arc(x * S, y * S, 4, 0, 7);
        ctx.fill();
      }
      seams(ctx, '#8c887f', 1);
      break;
    case 'fibercement':
      boards(ctx, r, { base: '#8f9ea6', horizontal: true, n: 4, line: '#5f6c73', vary: 0.02, shadow: 0.18 });
      break;
    case 'vinyl':
      boards(ctx, r, { base: '#e4e1d6', horizontal: true, n: 4, line: '#b9b5a8', vary: 0.01, shadow: 0.1 });
      break;
    case 'wood':
      boards(ctx, r, { base: '#a86f45', horizontal: false, n: 6, line: '#6d4227', vary: 0.12 });
      grain(ctx, r, 0.08);
      break;
    case 'shingle':
      units(ctx, r, { cols: 4, rows: 2, base: '#a5714b', joint: '#5e3b22', jw: 4, offset: 0.37, vary: 0.16 });
      grain(ctx, r, 0.1);
      break;
    case 'plywood':
      ctx.fillStyle = '#c9a874';
      ctx.fillRect(0, 0, S, S);
      grain(ctx, r, 0.1);
      seams(ctx, '#8a6b3f', 1.5);
      break;
    case 'copper':
      boards(ctx, r, { base: '#b06d40', horizontal: false, n: 1, line: '#6e3f20', vary: 0.04, shadow: 0.15 });
      grain(ctx, r, 0.12);
      break;
    case 'zinc':
      boards(ctx, r, { base: '#8c9398', horizontal: false, n: 1, line: '#5a6064', vary: 0.02, shadow: 0.15 });
      grain(ctx, r, 0.06);
      break;
    case 'acm':
      ctx.fillStyle = '#b9bec2';
      ctx.fillRect(0, 0, S, S);
      seams(ctx, '#6f7579', 2);
      break;
    case 'steel':
      boards(ctx, r, { base: '#6e757a', horizontal: false, n: 6, line: '#4c5256', vary: 0.0, shadow: 0.22 });
      break;
    case 'glass': {
      const g = ctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#7f9aaa');
      g.addColorStop(0.55, '#5d7888');
      g.addColorStop(1, '#4b6574');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.beginPath();
      ctx.moveTo(30, S); ctx.lineTo(150, 40); ctx.lineTo(190, 40); ctx.lineTo(70, S);
      ctx.fill();
      seams(ctx, '#c4c8cb', 3); // aluminum mullions
      break;
    }
    case 'channel':
      boards(ctx, r, { base: '#cfdcd5', horizontal: false, n: 6, line: '#9fb0a8', vary: 0.03, shadow: 0.08 });
      break;
    case 'glassblock':
      units(ctx, r, { cols: 2, rows: 2, base: '#bfd3d6', joint: '#d9d7d0', jw: 10, offset: 0, vary: 0.04 });
      break;
    default:
      ctx.fillStyle = '#c3c3bf';
      ctx.fillRect(0, 0, S, S);
      seams(ctx, '#7a7a76', 1.5);
  }
}

export function finishCanvas(kind) {
  if (!cache.has(kind)) {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    draw(c.getContext('2d'), kind);
    duotone(c);
    cache.set(kind, c);
  }
  return cache.get(kind);
}

// Flat swatch canvas for an assembly (chips, legends)
export function finishSwatch(a, size = 60) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  const ctx = c.getContext('2d');
  const f = finishOf(a);
  // show about 4 ft of facade, keeping the module's proportions
  const px = (size * 2) / 4;
  const pat = ctx.createPattern(finishCanvas(f.kind), 'repeat');
  pat.setTransform(new DOMMatrix().scale((f.w * px) / S, (f.h * px) / S));
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size * 2, size * 2);
  c.style.width = c.style.height = size + 'px';
  return c;
}
