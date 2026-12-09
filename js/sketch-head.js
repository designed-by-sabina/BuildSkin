// Header of the step pages (Climate Zone, Massing, Facade Subdivision, Suggest, Build Skin, Export & Save), after Sabina's sketches:
// links back to the earlier steps on the left ("Climate Zone", "Massing"), and the
// "Build Skin" wordmark with a basic assembly icon on the right, which returns to the cover.

// A basic wall assembly, exploded in isometric like the axons: gypsum board, wood studs,
// straw insulation, and lap siding, each layer pulled apart. Solid boxes (Sabina's
// markup, Dec 9): top, front and left end show; back edges are hidden. Thin lines.
const pt = ([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`;
const add = (...v) => v.reduce((p, q) => [p[0] + q[0], p[1] + q[1]]);
const mul = (v, k) => [v[0] * k, v[1] * k];
const A = [10, -5]; // along the wall, away from the viewer
const H = [0, 20]; // height
const T = [1, 0.5]; // through the wall, toward the viewer
const poly = ps => `<path d="M${ps.map(pt).join('L')}Z"/>`;
function prism(o, w, t, extra = '') {
  const a = mul(A, w), th = mul(T, t);
  return poly([o, add(o, a), add(o, a, th), add(o, th)]) + // top
    poly([o, add(o, th), add(o, th, H), add(o, H)]) + // near end
    poly([add(o, th), add(o, a, th), add(o, a, th, H), add(o, th, H)]) + // face
    extra;
}
// straw: short strokes scattered over the face, placed where Sabina drew them (u along, v down)
const STRAW = [[0.685, 0.051, 0.668, 0.088], [0.287, 0.069, 0.32, 0.101], [0.741, 0.197, 0.796, 0.193],
  [0.119, 0.164, 0.189, 0.212], [0.314, 0.216, 0.262, 0.283], [0.142, 0.4, 0.111, 0.409],
  [0.337, 0.511, 0.384, 0.553], [0.209, 0.596, 0.289, 0.648], [0.114, 0.705, 0.178, 0.76],
  [0.203, 0.891, 0.167, 0.917]];
function layers() {
  let x = 1, y = 6;
  const at = () => [x, y];
  const next = gap => { x += gap * T[0]; y += gap * T[1]; };
  let s = prism(at(), 1, 1.2); // gypsum board
  next(1.2 + 5);
  // wood studs: three solid boxes along the wall, farthest drawn first
  for (const k of [0.9, 0.45, 0]) s += prism(add(at(), mul(A, k)), 0.1, 3.4);
  next(3.4 + 5);
  // straw insulation
  const f = add(at(), mul(T, 1.4));
  const on = (u, v) => add(f, mul(A, u), mul(H, v));
  const straw = STRAW.map(([u1, v1, u2, v2]) => `<path d="M${pt(on(u1, v1))}L${pt(on(u2, v2))}"/>`);
  s += prism(at(), 1, 1.4, straw.join(''));
  next(1.4 + 5);
  // lap siding: courses across the face
  const o = add(at(), mul(T, 1.6));
  const courses = [];
  for (let i = 1; i < 6; i++) {
    const p = add(o, mul(H, i / 6));
    courses.push(`<path d="M${pt(p)}L${pt(add(p, A))}"/>`);
  }
  s += prism(at(), 1, 1.6, courses.join(''));
  return s;
}
const ICON = `<svg class="sh-icon" viewBox="-0.5 -0.5 36 39.5" aria-hidden="true">${layers()}</svg>`;

// The context labels are only links back to those pages; they don't repeat the values
// surfaces / selected / build: true, or the link to use (e.g. with ?m=<massing>)
export function mountHead(el, { zone = false, massing = false, surfaces = false, selected = false, build = false } = {}) {
  const parts = [];
  if (zone) parts.push('<a href="climate.html">Climate Zone</a>');
  if (massing) parts.push('<a href="massing.html">Massing</a>');
  if (surfaces) parts.push(`<a href="${surfaces === true ? 'skin.html' : surfaces}">Facade Subdivision</a>`);
  if (selected) parts.push(`<a href="${selected === true ? 'suggest.html' : selected}">Selected Assemblies</a>`);
  if (build) parts.push(`<a href="${build === true ? 'calculator.html' : build}">Build Skin</a>`);
  el.innerHTML = `<div class="sh-ctx">${parts.join('')}</div><a class="sh-brand" href="index.html" title="Cover"><span>Build<br>Skin</span>${ICON}</a>`;
}
