// Header of the step pages (Climate Zone, Massing, Facade Subdivision, Suggest, Build Skin, Export & Save), after Sabina's sketches:
// links back to the earlier steps on the left ("Climate Zone", "Massing"), and the
// "Build Skin" wordmark with a basic assembly icon on the right, which returns to the cover.

// A basic wall assembly, exploded in isometric like the axons: gypsum board, studs,
// sheathing, and lap siding, each layer pulled apart. Thin lines, white faces.
const pt = ([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`;
const add = (...v) => v.reduce((p, q) => [p[0] + q[0], p[1] + q[1]]);
const mul = (v, k) => [v[0] * k, v[1] * k];
const A = [10, -5]; // along the wall
const H = [0, 20]; // height
const T = [1, 0.5]; // through the wall, toward the viewer
function prism(o, w, t, extra = '') {
  const a = mul(A, w), th = mul(T, t);
  const poly = ps => `<path d="M${ps.map(pt).join('L')}Z"/>`;
  return poly([o, add(o, a), add(o, a, th), add(o, th)]) + // top
    poly([add(o, a), add(o, a, th), add(o, a, th, H), add(o, a, H)]) + // end
    poly([add(o, th), add(o, a, th), add(o, a, th, H), add(o, th, H)]) + // face
    extra;
}
function layers() {
  let x = 1, y = 6;
  const at = () => [x, y];
  const next = gap => { x += gap * T[0]; y += gap * T[1]; };
  let s = prism(at(), 1, 1.2); // gypsum board
  next(1.2 + 5);
  // studs: three boxes along the wall
  for (const k of [0, 0.45, 0.9]) s += prism(add(at(), mul(A, k)), 0.1, 3.4);
  next(3.4 + 5);
  s += prism(at(), 1, 1.4); // sheathing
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
