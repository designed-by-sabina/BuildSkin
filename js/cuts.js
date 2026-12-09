// Subdivision lines drawn on the facade (Build Skin page, Sabina, Dec 9): a straight line across
// one wall panel, each end on the panel's outline, splits it into two pieces that can take
// different assemblies. Lines are kept in order with the project ({ key, a: [u, y], b: [u, y] },
// u along the wall, y up, feet) and replayed on load, so piece keys stay stable: the piece on one
// side of a line gets the key + '.a', the other + '.b'. Windows stay with the whole panel (parentKey).
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const MIN_AREA = 0.5; // SF; a line that leaves a sliver smaller than this does nothing

export const tangentOf = wall => new THREE.Vector3().crossVectors(UP, wall.normal).normalize();
export const toUY = (wall, v) => [v.dot(tangentOf(wall)), v.y];
// (u, y) back onto the wall plane, nudged off it by `lift` so lines draw over the surface
export function fromUY(p, [u, y], lift = 0) {
  const n = p.normal;
  const d = p.centroid.dot(n) + lift;
  return tangentOf(p.wall).multiplyScalar(u).addScaledVector(UP, y).addScaledVector(n, d);
}

function trisOf(p) {
  const pos = p.geometry.attributes.position;
  const out = [];
  for (let i = 0; i < pos.count; i += 3) out.push([0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, i + j)));
  return out;
}

function geometryOf(wall, tris) {
  const t = tangentOf(wall);
  const pos = new Float32Array(tris.length * 9);
  const uv = new Float32Array(tris.length * 6);
  tris.forEach((tri, i) => tri.forEach((v, j) => {
    pos.set([v.x, v.y, v.z], (i * 3 + j) * 3);
    uv.set([v.dot(t), v.y], (i * 3 + j) * 2);
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

const triArea = (a, b, c) => new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;

// Keep the part of a triangle on one side of the line (side(v) >= 0), as triangles
function clipSide(tri, side) {
  const out = [];
  for (let i = 0; i < tri.length; i++) {
    const a = tri[i], b = tri[(i + 1) % tri.length];
    const sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) out.push(a.clone().lerp(b, sa / (sa - sb)));
  }
  const tris = [];
  for (let k = 1; k + 1 < out.length; k++) tris.push([out[0], out[k], out[k + 1]]);
  return tris;
}

function piece(p, key, tris) {
  let area = 0;
  const centroid = new THREE.Vector3();
  for (const t of tris) {
    const a = triArea(...t);
    area += a;
    centroid.addScaledVector(t[0].clone().add(t[1]).add(t[2]).divideScalar(3), a);
  }
  return { ...p, key, parentKey: p.parentKey ?? p.key, area, centroid: area ? centroid.divideScalar(area) : p.centroid, geometry: geometryOf(p.wall, tris), mesh: undefined };
}

// Split one panel by the line through a and b. -> [pieceA, pieceB] or null (line misses or makes a sliver)
export function splitPanel(p, a, b) {
  const t = tangentOf(p.wall);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 0.5) return null;
  const side = s => v => s * ((v.dot(t) - a[0]) * dy - (v.y - a[1]) * dx);
  const tris = trisOf(p);
  const A = tris.flatMap(tri => clipSide(tri, side(1))).filter(x => triArea(...x) > 1e-6);
  const B = tris.flatMap(tri => clipSide(tri, side(-1))).filter(x => triArea(...x) > 1e-6);
  const pa = piece(p, p.key + '.a', A), pb = piece(p, p.key + '.b', B);
  if (pa.area < MIN_AREA || pb.area < MIN_AREA) return null;
  return [pa, pb];
}

// Replay the lines in order. Lines whose panel no longer exists (floors changed) are skipped.
export function applyCuts(panels, cuts = []) {
  let list = panels;
  for (const c of cuts) {
    const i = list.findIndex(p => p.key === c.key);
    if (i < 0) continue;
    const parts = splitPanel(list[i], c.a, c.b);
    if (parts) list = [...list.slice(0, i), ...parts, ...list.slice(i + 1)];
  }
  return list;
}

// Outline of a panel or piece in (u, y): the triangle edges used once
export function outlineOf(p) {
  const t = tangentOf(p.wall);
  const k = ([u, y]) => `${u.toFixed(3)},${y.toFixed(3)}`;
  const edges = new Map();
  for (const tri of trisOf(p)) {
    const q = tri.map(v => [v.dot(t), v.y]);
    for (let i = 0; i < 3; i++) {
      const a = q[i], b = q[(i + 1) % 3];
      const id = [k(a), k(b)].sort().join('|');
      edges.set(id, edges.has(id) ? null : [a, b]);
    }
  }
  return [...edges.values()].filter(Boolean);
}

// Nearest point on the outline to (u, y); a corner within `corner` feet wins
export function snapToOutline(segs, [u, y], corner = 1) {
  let best = null, bd = Infinity;
  for (const [a, b] of segs) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = dx * dx + dy * dy;
    const s = L ? Math.max(0, Math.min(1, ((u - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
    const q = [a[0] + s * dx, a[1] + s * dy];
    const d = Math.hypot(q[0] - u, q[1] - y);
    if (d < bd) { best = q; bd = d; }
  }
  let cd = corner;
  for (const [a, b] of segs) for (const c of [a, b]) {
    const d = Math.hypot(c[0] - u, c[1] - y);
    if (d < cd) { best = c; cd = d; }
  }
  return best;
}
