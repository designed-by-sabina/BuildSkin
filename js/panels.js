// Floor surfaces ("panels"): every wall of the massing cut at the floor levels set on Facade Subdivision,
// so a facade style or an assembly can go on one floor of one wall. Keys are "wall:floor" (floor
// numbered from 1 within its stack). Older saves keyed by the whole wall ("12") are expanded to every
// floor of that wall when they load.
//
// Click modes pick a set of panels from the one clicked: one wall on this floor, that wall on every
// floor, every wall on this floor, the whole elevation (same compass orientation), or everything.
import * as THREE from 'three';
import { storageGet, storageSet } from './common.js';
import { floorStacks, floorHeightAt } from './floors-data.js';
import { baseMaterial, MASK_LAYER } from './viewer.js';

const UP = new THREE.Vector3(0, 1, 0);
const MIN_AREA = 0.5; // SF; slivers smaller than this are dropped

// [{ floor, lo, hi }] of the stack the wall belongs to. The bottom and top bands are open-ended
// so the whole wall is covered even where it dips below the base or rises past the top.
export function wallBands(stacks, wall) {
  const st = stacks.find(s => s.volume == null || s.volume === wall.volume) ?? stacks[0];
  const { cfg } = st;
  const levels = [st.base];
  let acc = st.base;
  const count = Math.max(1, cfg.count); // floors not set yet: the wall is one band
  for (let n = 1; n < count; n++) {
    acc += floorHeightAt(cfg, n);
    levels.push(acc);
  }
  levels.push(st.base + st.height);
  return levels.slice(0, -1).map((lo, i) => ({ floor: i + 1, lo, hi: levels[i + 1], clipLo: i ? lo : -Infinity, clipHi: i === count - 1 ? Infinity : levels[i + 1] }));
}

// Polygon clipped to y >= lo and y <= hi (Sutherland–Hodgman, two planes)
function clipY(poly, lo, hi) {
  const cut = (pts, inside, edgeY) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(a.clone().lerp(b, (edgeY - a.y) / (b.y - a.y)));
    }
    return out;
  };
  let p = poly;
  if (lo > -Infinity) p = cut(p, v => v.y >= lo, lo);
  if (p.length && hi < Infinity) p = cut(p, v => v.y <= hi, hi);
  return p;
}

function panelGeometry(wall, tris) {
  const t = new THREE.Vector3().crossVectors(UP, wall.normal).normalize();
  const pos = new Float32Array(tris.length * 9);
  const uv = new Float32Array(tris.length * 6);
  tris.forEach((tri, i) => tri.forEach((p, j) => {
    pos.set([p.x, p.y, p.z], (i * 3 + j) * 3);
    uv.set([p.dot(t), p.y], (i * 3 + j) * 2);
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

const triArea = (a, b, c) => new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;

// -> [{ key, wall, floor, lo, hi, area, centroid, normal, orientation, volume, kind, geometry }]
export function buildPanels(massing, floorSet) {
  const stacks = floorStacks(floorSet, massing);
  const panels = [];
  for (const wall of massing.walls) {
    const pos = wall.geometry.attributes.position;
    const src = [];
    for (let i = 0; i < pos.count; i += 3) src.push([0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, i + j)));
    const bands = wallBands(stacks, wall);
    for (const b of bands) {
      const tris = [];
      let area = 0;
      const centroid = new THREE.Vector3();
      for (const tri of src) {
        const poly = clipY(tri, b.clipLo, b.clipHi);
        for (let k = 1; k + 1 < poly.length; k++) {
          const t = [poly[0], poly[k], poly[k + 1]];
          const a = triArea(...t);
          if (a < 1e-6) continue;
          tris.push(t);
          area += a;
          centroid.addScaledVector(t[0].clone().add(t[1]).add(t[2]).divideScalar(3), a);
        }
      }
      if (area < MIN_AREA) continue;
      panels.push({
        key: `${wall.index}:${b.floor}`,
        wall,
        floor: b.floor,
        floors: bands.length,
        lo: b.lo,
        hi: b.hi,
        area,
        centroid: centroid.divideScalar(area),
        normal: wall.normal,
        orientation: wall.orientation,
        volume: wall.volume,
        kind: 'wall',
        geometry: panelGeometry(wall, tris),
      });
    }
  }
  return panels;
}

// Meshes for the panels, in place of the whole-wall meshes (which are hidden but kept)
export function createPanelGroup(massing, panels) {
  const g = new THREE.Group();
  g.name = 'panels';
  const mat = baseMaterial();
  for (const p of panels) {
    p.mesh = new THREE.Mesh(p.geometry, mat);
    p.mesh.userData.panel = p;
    p.mesh.layers.enable(MASK_LAYER);
    g.add(p.mesh);
  }
  massing.walls.forEach(w => (w.mesh.visible = false));
  return g;
}

export function disposePanels(group) {
  group?.traverse(o => o.geometry?.dispose());
  group?.removeFromParent();
}

// A map keyed by panel (skin styles, assembly assignments) with old whole-wall keys expanded
export function expandWallKeys(obj, panels) {
  const out = {};
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (v == null) continue;
    if (k.includes(':')) out[k] = v;
    else for (const p of panels) if (String(p.wall.index) === k && out[p.key] === undefined) out[p.key] = v;
  }
  return out;
}

// ---------- Click modes ----------

export const PICK_MODES = [
  { id: 'one', label: 'One wall', hint: 'the wall you click, on that floor' },
  { id: 'wall', label: 'Wall, all floors', hint: 'the wall you click, every floor' },
  { id: 'floor', label: 'This floor', hint: 'every wall on the floor you click' },
  { id: 'elev', label: 'Whole elevation', hint: 'every wall facing the same way' },
  { id: 'all', label: 'All surfaces', hint: 'every wall of the massing' },
];
const MODE_KEY = 'buildskin:pickMode';
export const getPickMode = () => (PICK_MODES.some(m => m.id === storageGet(MODE_KEY)) ? storageGet(MODE_KEY) : 'one');
export const setPickMode = id => storageSet(MODE_KEY, id);

const ORIENT_NAME = { N: 'North', NE: 'Northeast', E: 'East', SE: 'Southeast', S: 'South', SW: 'Southwest', W: 'West', NW: 'Northwest' };

export function pickSet(panels, p, mode) {
  switch (mode) {
    case 'wall': return panels.filter(q => q.wall === p.wall);
    case 'floor': return panels.filter(q => q.floor === p.floor);
    case 'elev': return panels.filter(q => q.orientation === p.orientation);
    case 'all': return panels;
    default: return [p];
  }
}

export function describeSet(set, p, mode) {
  const area = Math.round(set.reduce((a, q) => a + q.area, 0)).toLocaleString('en-US');
  const n = set.length;
  const what = {
    one: `Wall ${p.wall.index} (${p.orientation}), floor ${p.floor}`,
    wall: `Wall ${p.wall.index} (${p.orientation}), all ${p.floors} floors`,
    floor: `Floor ${p.floor}, ${n} wall${n === 1 ? '' : 's'}`,
    elev: `${ORIENT_NAME[p.orientation] ?? p.orientation} elevation, ${n} surface${n === 1 ? '' : 's'}`,
    all: `All ${n} surfaces`,
  }[mode];
  return `${what} · ${area} SF`;
}

// Segmented control for the click mode. onChange(modeId)
export function mountPickModes(el, onChange) {
  const draw = () => {
    const cur = getPickMode();
    el.innerHTML = `<span class="pm-label">SELECT</span><div class="seg" role="radiogroup" aria-label="What a click selects">${PICK_MODES.map(m =>
      `<button type="button" role="radio" data-pick="${m.id}" aria-checked="${m.id === cur}" class="${m.id === cur ? 'active' : ''}" title="Click selects ${m.hint}">${m.label}</button>`).join('')}</div>`;
    el.querySelectorAll('[data-pick]').forEach(b => (b.onclick = () => {
      setPickMode(b.dataset.pick);
      draw();
      onChange?.(b.dataset.pick);
    }));
  };
  draw();
}

// One overlay mesh showing a whole set (hover preview)
export function setOverlay(mesh, set) {
  mesh.geometry.dispose();
  mesh.visible = !!set?.length;
  if (!mesh.visible) return (mesh.geometry = new THREE.BufferGeometry());
  const n = set.reduce((a, p) => a + p.geometry.attributes.position.array.length, 0);
  const arr = new Float32Array(n);
  let o = 0;
  for (const p of set) {
    arr.set(p.geometry.attributes.position.array, o);
    o += p.geometry.attributes.position.array.length;
  }
  mesh.geometry = new THREE.BufferGeometry();
  mesh.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
}
