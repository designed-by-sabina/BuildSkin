// The "skin" of a massing before any assembly is chosen (Skin viewer, page 3):
// - facade styles (Style 1, 2, …), each drawn with its own hatch and given a window-to-wall ratio
// - which wall surface has which style
// - windows, generated from the ratio and lined up with the floors
// Saved per massing in the browser: { styles: [{ id, name, hatch, wwr }], surfaces: { [index]: styleId } }
import * as THREE from 'three';
import { storageGet, storageSet } from './common.js';
import { lineMaterial, LineSegments2, LineSegmentsGeometry, baseMaterial } from './viewer.js';
import { floorStacks } from './floors-data.js';

export const skinKey = massingId => 'buildskin:skin:' + massingId;

// Hatches in the order new styles get them
export const HATCHES = [
  { id: 'diag', label: 'Diagonal' },
  { id: 'horiz', label: 'Horizontal' },
  { id: 'cross', label: 'Cross-hatch' },
  { id: 'vert', label: 'Vertical' },
  { id: 'dots', label: 'Dots' },
  { id: 'diag2', label: 'Back diagonal' },
  { id: 'grid', label: 'Grid' },
  { id: 'brick', label: 'Coursing' },
];

export function newStyle(skin) {
  const n = skin.styles.reduce((m, s) => Math.max(m, s.id), 0) + 1;
  const used = new Set(skin.styles.map(s => s.hatch));
  const hatch = HATCHES.find(h => !used.has(h.id))?.id ?? HATCHES[(n - 1) % HATCHES.length].id;
  const st = { id: n, name: `Style ${n}`, hatch, wwr: 30 };
  skin.styles.push(st);
  return st;
}

export function loadSkin(massingId) {
  const raw = massingId ? storageGet(skinKey(massingId)) : null;
  const skin = { styles: raw?.styles ?? [], surfaces: raw?.surfaces ?? {} };
  if (!skin.styles.length) {
    newStyle(skin);
    newStyle(skin);
  }
  return skin;
}

export const saveSkin = (massingId, skin) => storageSet(skinKey(massingId), skin);

// ---------- Hatch drawing ----------
// One tile = HATCH_FT × HATCH_FT feet of facade, dark lines on white.
export const HATCH_FT = 12;
const T = 128;
const tiles = new Map();

export function hatchCanvas(id) {
  if (tiles.has(id)) return tiles.get(id);
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, T, T);
  x.strokeStyle = '#1c1c1c';
  x.fillStyle = '#1c1c1c';
  x.lineWidth = 3;
  const seg = (a, b, c2, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c2, d); x.stroke(); };
  const q = T / 4;
  switch (id) {
    case 'diag': for (let i = -T; i <= T; i += q) seg(i, T, i + T, 0); break;
    case 'diag2': for (let i = -T; i <= T; i += q) seg(i, 0, i + T, T); break;
    case 'horiz': for (let y = q / 2; y < T; y += q) seg(0, y, T, y); break;
    case 'vert': for (let v = q / 2; v < T; v += q) seg(v, 0, v, T); break;
    case 'cross': x.lineWidth = 1.5; for (let i = -T; i <= T; i += q) { seg(i, T, i + T, 0); seg(i, 0, i + T, T); } break;
    case 'grid': x.lineWidth = 1.5; for (let v = q / 2; v < T; v += q) { seg(v, 0, v, T); seg(0, v, T, v); } break;
    case 'dots':
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
        x.beginPath();
        x.arc(q * k + (r % 2 ? q : q / 2) % q + q / 4, q * r + q / 2, 2.6, 0, 7);
        x.fill();
      }
      break;
    case 'brick': {
      x.lineWidth = 1.5;
      for (let r = 0; r < 4; r++) {
        const y = r * q;
        seg(0, y, T, y);
        for (let k = 0; k <= 2; k++) { const xx = (k * T) / 2 + (r % 2 ? T / 4 : 0); seg(xx % T, y, xx % T, y + q); }
      }
      break;
    }
  }
  tiles.set(id, c);
  return c;
}

// Flat swatch for chips and legends
export function hatchSwatch(id, size = 44) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  const ctx = c.getContext('2d');
  ctx.drawImage(hatchCanvas(id), 0, 0, size * 2, size * 2);
  c.style.width = c.style.height = size + 'px';
  return c;
}

const hatchMats = new Map();
export function hatchMaterial(id, renderer) {
  if (!hatchMats.has(id)) {
    const tex = new THREE.CanvasTexture(hatchCanvas(id));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1 / HATCH_FT, 1 / HATCH_FT); // surface UVs are in feet
    tex.colorSpace = THREE.SRGBColorSpace;
    if (renderer) tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const m = baseMaterial();
    m.map = tex;
    hatchMats.set(id, m);
  }
  return hatchMats.get(id);
}

// ---------- Windows ----------
// For each wall surface with a style whose ratio > 0: one row of windows per floor, centered in
// bays about BAY_FT wide, sized so window area ≈ ratio × wall area of that floor. Windows that would
// fall outside a non-rectangular wall (gables, setbacks) are dropped, so the drawn ratio can come out
// a little lower than the one asked for. Approximate by design: it is a diagram, not a layout.
const BAY_FT = 10;
const UP = new THREE.Vector3(0, 1, 0);

// Floor elevations (absolute ft) bounding each floor of the stack a wall belongs to
function floorBands(stacks, wall) {
  const st = stacks.find(s => s.volume == null || s.volume === wall.volume) ?? stacks[0];
  const levels = [st.base];
  let acc = st.base;
  const { cfg } = st;
  for (let n = 1; n < cfg.count; n++) {
    acc += cfg.custom?.[n] ?? (n === 1 ? cfg.first : n === 2 ? cfg.second : cfg.typical);
    levels.push(acc);
  }
  levels.push(st.base + st.height);
  return levels.slice(0, -1).map((lo, i) => [lo, levels[i + 1]]);
}

function inTriangles(tris, u, y) {
  return tris.some(([a, b, c]) => {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-9) return false;
    const l1 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const l2 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    return l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6;
  });
}

// -> [{ wall, rects: [{ u0, u1, y0, y1 }], tangent, offset }] and total window area
export function windowLayout(massing, floorSet, skin) {
  const stacks = floorStacks(floorSet, massing);
  const byId = new Map(skin.styles.map(s => [s.id, s]));
  const out = [];
  let area = 0;
  for (const wall of massing.walls) {
    const st = byId.get(skin.surfaces[wall.index]);
    const r = (st?.wwr ?? 0) / 100;
    if (!(r > 0)) continue;
    const t = new THREE.Vector3().crossVectors(UP, wall.normal).normalize();
    const pos = wall.geometry.attributes.position;
    const p = new THREE.Vector3();
    const tris = [];
    let u0 = Infinity, u1 = -Infinity, ylo = Infinity, yhi = -Infinity;
    for (let i = 0; i < pos.count; i += 3) {
      const tri = [];
      for (let j = 0; j < 3; j++) {
        p.fromBufferAttribute(pos, i + j);
        const u = p.dot(t);
        tri.push([u, p.y]);
        u0 = Math.min(u0, u); u1 = Math.max(u1, u);
        ylo = Math.min(ylo, p.y); yhi = Math.max(yhi, p.y);
      }
      tris.push(tri);
    }
    const W = u1 - u0;
    if (W < 3) continue;
    const nBays = Math.max(1, Math.round(W / BAY_FT));
    const bay = W / nBays;
    const rects = [];
    for (const [lo, hi] of floorBands(stacks, wall)) {
      const b0 = Math.max(lo, ylo), b1 = Math.min(hi, yhi);
      const h = b1 - b0;
      if (h < 6) continue;
      // Window height: 55% of the floor, taller when the ratio asks for more glass than fits
      let hw = Math.min(h - 1, Math.max(0.55 * h, (r * h) / 0.9));
      let ww = Math.min(0.94 * bay, (r * h * bay) / hw);
      if (ww < 1.5) continue;
      const sill = b0 + Math.min(2.5, (h - hw) * 0.55);
      for (let k = 0; k < nBays; k++) {
        const c = u0 + bay * (k + 0.5);
        const rc = { u0: c - ww / 2, u1: c + ww / 2, y0: sill, y1: sill + hw };
        const inset = 0.05;
        const ok = [[rc.u0 + inset, rc.y0 + inset], [rc.u1 - inset, rc.y0 + inset], [rc.u1 - inset, rc.y1 - inset], [rc.u0 + inset, rc.y1 - inset]]
          .every(([u, y]) => inTriangles(tris, u, y));
        if (ok) {
          rects.push(rc);
          area += ww * hw;
        }
      }
    }
    if (rects.length) out.push({ wall, rects, tangent: t, offset: wall.normal.dot(wall.centroid) });
  }
  return { walls: out, area };
}

const GLASS = new THREE.MeshBasicMaterial({ color: 0xd9d9d9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const FRAME = lineMaterial(0x1c1c1c, 1);

// Window panes (light grey) with ink outlines, set just proud of the wall
export function createWindows(layout) {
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
    g.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(tri), GLASS));
    g.add(new LineSegments2(new LineSegmentsGeometry().setPositions(lines), FRAME));
  }
  return g;
}

export function disposeGroup(g) {
  g?.traverse(o => o.geometry?.dispose());
}
