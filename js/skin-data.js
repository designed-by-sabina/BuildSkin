// The "skin" of a massing before any assembly is chosen (Skin viewer, page 3):
// - preliminary wall assemblies (Assembly 1, 2, …), each drawn with its own blue hatch and a window-to-wall ratio
// - which wall surface has which style
// - windows, generated from the ratio and lined up with the floors
// Saved per massing in the browser: { styles: [{ id, name, hatch, wwr }], surfaces: { ['wall:floor']: styleId } }
import * as THREE from 'three';
import { storageGet, storageSet } from './common.js';
import { PAPER, INK_CSS, INK_HEX, tint } from './palette.js';
import { lineMaterial, LineSegments2, LineSegmentsGeometry, baseMaterial } from './viewer.js';

export const skinKey = massingId => 'buildskin:skin:' + massingId;

// Glazing % per compass orientation (Apply & results), per massing: { N: 30, S: 40, … }
export const glazingKey = massingId => 'buildskin:glazing:' + massingId;
export const loadGlazing = massingId => storageGet(glazingKey(massingId), {}) ?? {};
export const saveGlazing = (massingId, g) => storageSet(glazingKey(massingId), g);

// Blueprint hatches (blue lines on white) in the order new preliminary assemblies get them.
// Saves from the pastel version (peach, taupe, …) and the first hatch version both load.
export const HATCHES = [
  { id: 'diag', label: 'Diagonal' },
  { id: 'horiz', label: 'Horizontal' },
  { id: 'cross', label: 'Crosshatch' },
  { id: 'vert', label: 'Vertical' },
  { id: 'dots', label: 'Dots' },
  { id: 'diag2', label: 'Reverse diagonal' },
  { id: 'grid', label: 'Grid' },
  { id: 'brick', label: 'Brick bond' },
];
const OLD_HATCH = { peach: 'diag', taupe: 'horiz', sage: 'cross', sky: 'vert', lavender: 'dots', butter: 'diag2', blush: 'grid', mint: 'brick' };
const hatchId = id => (HATCHES.find(h => h.id === (OLD_HATCH[id] ?? id)) ?? HATCHES[0]).id;

// One hatch tile, px square, blue lines on white. The pattern repeats seamlessly.
function drawHatch(ctx, id, px) {
  const u = px / 8; // line spacing unit
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, px, px);
  ctx.strokeStyle = ctx.fillStyle = INK_CSS;
  ctx.lineWidth = Math.max(1, px / 48);
  const seg = (x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  const diag = flip => { for (let k = -px; k <= px; k += px / 4) flip ? seg(k, 0, k + px, px) : seg(k, px, k + px, 0); };
  switch (id) {
    case 'diag': diag(false); break;
    case 'diag2': diag(true); break;
    case 'cross': diag(false); diag(true); break;
    case 'horiz': for (let y = u; y <= px; y += 2 * u) seg(0, y, px, y); break;
    case 'vert': for (let x = u; x <= px; x += 2 * u) seg(x, 0, x, px); break;
    case 'grid': for (let k = u; k <= px; k += 2 * u) { seg(0, k, px, k); seg(k, 0, k, px); } break;
    case 'dots':
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        ctx.beginPath();
        ctx.arc((x + 0.5 + (y % 2) * 0.5) * 2 * u, (y + 0.5) * 2 * u, u * 0.32, 0, Math.PI * 2);
        ctx.fill();
        if (y % 2 && x === 3) { ctx.beginPath(); ctx.arc(0, (y + 0.5) * 2 * u, u * 0.32, 0, Math.PI * 2); ctx.fill(); }
      }
      break;
    case 'brick':
      for (let r = 0; r < 4; r++) {
        const y = r * 2 * u;
        seg(0, y, px, y);
        for (let x = (r % 2) * 2 * u; x < px; x += 4 * u) seg(x, y, x, y + 2 * u);
      }
      break;
  }
}

export function newStyle(skin) {
  const n = skin.styles.reduce((m, s) => Math.max(m, s.id), 0) + 1;
  const used = new Set(skin.styles.map(s => s.hatch));
  const hatch = HATCHES.find(h => !used.has(h.id))?.id ?? HATCHES[(n - 1) % HATCHES.length].id;
  const st = { id: n, name: `Assembly ${n}`, hatch, wwr: 0 }; // no glazing until it is set on Apply & results
  skin.styles.push(st);
  return st;
}

export function loadSkin(massingId) {
  const raw = massingId ? storageGet(skinKey(massingId)) : null;
  const skin = { styles: raw?.styles ?? [], surfaces: raw?.surfaces ?? {} };
  for (const st of skin.styles) {
    st.hatch = OLD_HATCH[st.hatch] ?? st.hatch;
    st.name = st.name.replace(/^Style (\d+)$/, 'Assembly $1');
  }
  if (!skin.styles.length) {
    newStyle(skin);
    newStyle(skin);
  }
  return skin;
}

export const saveSkin = (massingId, skin) => storageSet(skinKey(massingId), skin);

// ---------- Fills ----------

// Hatch swatch for chips and legends
export function hatchSwatch(id, size = 44) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  const ctx = c.getContext('2d');
  const tile = document.createElement('canvas');
  tile.width = tile.height = 32;
  drawHatch(tile.getContext('2d'), hatchId(id), 32);
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, size * 2, size * 2);
  c.style.width = c.style.height = size + 'px';
  return c;
}

// Hatch on the massing: one tile = HATCH_FT feet (panel UVs are in feet, see panels.js)
const HATCH_FT = 8;
const hatchMats = new Map();
export function hatchMaterial(id, renderer) {
  const h = hatchId(id);
  if (!hatchMats.has(h)) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    drawHatch(c.getContext('2d'), h, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1 / HATCH_FT, 1 / HATCH_FT);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (renderer) tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const m = baseMaterial();
    m.map = tex;
    hatchMats.set(h, m);
  }
  return hatchMats.get(h);
}

// ---------- Windows ----------
// For each floor surface (panel, see panels.js) with a style whose ratio > 0: one row of windows on
// that floor, centered in bays about BAY_FT wide (the same bays on every floor of a wall, so windows
// stack), sized so window area ≈ ratio × wall area of that floor. Windows that would fall outside a
// non-rectangular wall (gables, setbacks) are dropped, so the drawn ratio can come out a little lower
// than the one asked for. Approximate by design: it is a diagram, not a layout.
const BAY_FT = 10;
const UP = new THREE.Vector3(0, 1, 0);

function inTriangles(tris, u, y) {
  return tris.some(([a, b, c]) => {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-9) return false;
    const l1 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const l2 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    return l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6;
  });
}

// Style of a panel: skin.surfaces is keyed "wall:floor"
export const styleIdOf = (skin, panel) => skin.surfaces[panel.key];

// -> { walls: [{ wall, rects: [{ u0, u1, y0, y1, area, panel, styleId }], tangent }], area }
export function windowLayout(panels, skin) {
  const byId = new Map(skin.styles.map(s => [s.id, s]));
  const byWall = new Map();
  for (const p of panels) {
    const st = byId.get(styleIdOf(skin, p));
    if (!(st?.wwr > 0)) continue;
    if (!byWall.has(p.wall)) byWall.set(p.wall, []);
    byWall.get(p.wall).push({ p, r: st.wwr / 100, styleId: st.id });
  }
  const out = [];
  let area = 0;
  for (const [wall, list] of byWall) {
    const t = new THREE.Vector3().crossVectors(UP, wall.normal).normalize();
    const pos = wall.geometry.attributes.position;
    const v = new THREE.Vector3();
    const tris = [];
    let u0 = Infinity, u1 = -Infinity, ylo = Infinity, yhi = -Infinity;
    for (let i = 0; i < pos.count; i += 3) {
      const tri = [];
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(pos, i + j);
        const u = v.dot(t);
        tri.push([u, v.y]);
        u0 = Math.min(u0, u); u1 = Math.max(u1, u);
        ylo = Math.min(ylo, v.y); yhi = Math.max(yhi, v.y);
      }
      tris.push(tri);
    }
    const W = u1 - u0;
    if (W < 3) continue;
    const nBays = Math.max(1, Math.round(W / BAY_FT));
    const bay = W / nBays;
    const rects = [];
    for (const { p, r, styleId } of list) {
      const b0 = Math.max(p.lo, ylo), b1 = Math.min(p.hi, yhi);
      const h = b1 - b0;
      if (h < 6) continue;
      // Window height: 55% of the floor, taller when the ratio asks for more glass than fits
      const hw = Math.min(h - 1, Math.max(0.55 * h, (r * h) / 0.9));
      const ww = Math.min(0.94 * bay, (r * h * bay) / hw);
      if (ww < 1.5) continue;
      const sill = b0 + Math.min(2.5, (h - hw) * 0.55);
      for (let k = 0; k < nBays; k++) {
        const c = u0 + bay * (k + 0.5);
        const rc = { u0: c - ww / 2, u1: c + ww / 2, y0: sill, y1: sill + hw, area: ww * hw, panel: p, styleId };
        const inset = 0.05;
        const ok = [[rc.u0 + inset, rc.y0 + inset], [rc.u1 - inset, rc.y0 + inset], [rc.u1 - inset, rc.y1 - inset], [rc.u0 + inset, rc.y1 - inset]]
          .every(([u, y]) => inTriangles(tris, u, y));
        if (ok) {
          rects.push(rc);
          area += rc.area;
        }
      }
    }
    if (rects.length) out.push({ wall, rects, tangent: t });
  }
  return { walls: out, area };
}

const glassMat = color => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const GLASS = glassMat(tint(0.18)); // pale blue glass on white
const GLASS_REAL = glassMat(tint(0.6));
const FRAME = lineMaterial(INK_HEX, 1);

// Window panes (light grey) with ink outlines, set just proud of the wall
export function createWindows(layout, { real = false } = {}) {
  const g = new THREE.Group();
  g.name = 'windows';
  const tri = [];
  const lines = [];
  for (const { wall, rects, tangent: t } of layout.walls) {
    const n = wall.normal;
    const d = n.dot(wall.centroid) + 0.06;
    const pt = (u, y) => {
      // point on the wall plane at (u along t, height y)
      const v = t.clone().multiplyScalar(u).add(new THREE.Vector3(0, y, 0));
      return v.addScaledVector(n, d - n.dot(v));
    };
    for (const r of rects) {
      const a = pt(r.u0, r.y0), b = pt(r.u1, r.y0), c = pt(r.u1, r.y1), e = pt(r.u0, r.y1);
      tri.push(a, b, c, a, c, e);
      for (const [p, q] of [[a, b], [b, c], [c, e], [e, a]]) lines.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
  }
  if (tri.length) {
    g.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(tri), real ? GLASS_REAL : GLASS));
    g.add(new LineSegments2(new LineSegmentsGeometry().setPositions(lines), FRAME));
  }
  return g;
}

export function disposeGroup(g) {
  g?.traverse(o => o.geometry?.dispose());
}
