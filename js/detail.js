// Customize Assembly (assembly.html), Sabina, Dec 9: the one page where an assembly is customized,
// opened in the same window from the Selected Assemblies basket (Suggested Assemblies, Vocabulary)
// or from Build Skin (?id=… opens that assembly straight in the customize state).
// Two states on one horizontal track (see assembly.html):
//  1. pick: the focused assembly in a square window on the left, Customize under it once one is
//     focused; Selected Assemblies on the right with Browse Vocabulary and Build Skin under it.
//  2. customize: Selected Assemblies slides out to the right and the customize columns come in; the
//     square moves to the left edge and grows into its column, its viewBox widens and the layer
//     annotations fade in; the swap options and the chosen material get a column each (as tall as
//     the assembly's column), the rest of the results sit below and the page scrolls. Under the
//     square: Save and Reset, each opening a drawer (name + save, or confirm). Back is at the bottom
//     right, above the results row. Material Properties can be hidden.
// Click any layer, on the drawing or in the list under it, and the menu on the right lists every
// material in the dataset that can take that layer's place, each tagged Low Embodied Carbon / Low
// Cost / Good Thermal (R) when it is among the 3 best options for that layer at its thickness.
// Picking one redraws the assembly; "Save as New Assembly" keeps the original and saves the edit to
// MY ASSEMBLIES and Selected Assemblies.
// Numbers: the dataset's own values; after a swap, U, R, embodied carbon and material cost change by
// the swapped layer's difference (its thickness / k, GWP and cost per kg × density × thickness).
import { storageGet, storageSet } from './common.js';
import { mountHead } from './sketch-head.js';
import { loadAssemblies, fromDataset } from './assemblies.js';
import { assemblyAxon, assemblySVG } from './axon.js';
import { DS, materialById } from './dataset.js';
import { worksIn, TAGS } from './suggest-engine.js';
import { loadSite } from './site.js';
import { saveUserAssembly } from './catalog.js';
import { addToSelection, getSelection, onSelectionChange } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const params = new URLSearchParams(location.search);
const m = params.get('m');
const mq = m ? '?m=' + encodeURIComponent(m) : '';
mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq });
$('build').href = 'calculator.html' + mq;
$('vocab').href = 'build.html?view=vocab' + (m ? '&m=' + encodeURIComponent(m) : '');
// Back to Suggested Assemblies (header link) keeps the selection, as the Vocabulary page does
document.addEventListener('click', e => {
  if (e.target.closest('a[href^="suggest.html"]')) sessionStorage.setItem('buildskin:keepSelection', '1');
});

const SF_PER_M2 = 10.7639;
const R_IP = 5.678;
const ROLE_LABEL = {
  finish: 'Exterior Finish', ventilated_cavity: 'Ventilated Cavity', insulation: 'Insulation', membrane: 'Water-Resistive Barrier',
  sheathing: 'Sheathing', structure: 'Structure', structure_insulation: 'Structure + Insulation', interior: 'Interior Finish',
  glazing: 'Glazing', sealed_glazing_cavity: 'Sealed Glazing Cavity',
};
const FRAMES = ['stud', 'steelstud']; // framing members, only inside stud layers
const ofRole = role => DS.materials.filter(x => x.roles.includes(role) && !FRAMES.includes(x.id));

let all = new Map(); // every library assembly by id
let A = null; // the focused library assembly
let raw = null; // its dataset record (A.ds), or null for assemblies not in the dataset
let draft = null; // raw with the swaps applied
let sel = 0; // selected layer
let editing = false; // state 2

const PAN_MS = 700; // matches the .cz-track transition in style.css
const TAG_LABEL = Object.fromEntries(TAGS.map(t => [t.id, t.label]));
const suggestedTags = id => (storageGet('buildskin:suggestions', null)?.items ?? []).find(it => it.id === id)?.tags ?? [];

init();

async function init() {
  all = new Map((await loadAssemblies()).assemblies.map(a => [a.id, a]));
  const id = params.get('id');
  if (id && all.has(id)) {
    focus(id);
    setEditing(true, { animate: false });
  } else {
    renderList();
  }
  if (params.get('saved')) {
    $('saveNote').textContent = 'Saved as a new assembly and added to Selected Assemblies.';
    openDrawer('saveDrawer');
  }
  onSelectionChange(() => loadAssemblies().then(d => {
    all = new Map(d.assemblies.map(a => [a.id, a]));
    renderList();
  }));
}

// ---------- State 1: Selected Assemblies, pick one ----------

// the selection, plus the focused assembly when it came from elsewhere (Build Skin)
const listIds = () => {
  const ids = getSelection().filter(id => all.has(id));
  return A && !ids.includes(A.id) ? [A.id, ...ids] : ids;
};

function renderList() {
  const ids = listIds();
  $('selList').innerHTML = ids.length ? ids.map(id => {
    const a = all.get(id);
    const tags = suggestedTags(id);
    return `<li><button type="button" class="sg-sel-item${A?.id === id ? ' on' : ''}" data-focus="${esc(id)}" aria-pressed="${A?.id === id}">
      <span class="win sg-sel-thumb">${assemblySVG(a.layers, { w: 24, h: 34, gap: 6, title: a.name })}</span>
      <span class="sg-sel-txt">${esc(a.name)}${tags.length ? `<span class="sg-tags">${tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}</span>` : ''}</span>
    </button></li>`;
  }).join('') : `<li class="ca-note">No assemblies selected yet. Select some on <a href="suggest.html${mq}">Suggested Assemblies</a>.</li>`;
}
$('selList').addEventListener('click', e => {
  const b = e.target.closest('[data-focus]');
  if (b && !editing) focus(b.dataset.focus);
});

function focus(id) {
  if (A?.id === id) return;
  A = all.get(id);
  raw = A.ds ?? null;
  draft = raw ? structuredClone(raw) : null;
  sel = Math.max(0, (raw?.layers ?? []).findIndex(l => optionsFor(l).length > 1));
  menuLayer = -1;
  $('go').hidden = false;
  $('newName').value = '';
  $('saveNote').textContent = '';
  renderList();
  render();
}

// ---------- Switching states: pan the track, widen the drawing, fade the annotations in ----------

const cz = $('cz');
let settleTimer = 0;
function setEditing(on, { animate = true } = {}) {
  if (on && !A) return;
  editing = on;
  const svg = $('axon').querySelector('svg');
  if (!animate) {
    cz.classList.add('cz-instant');
    requestAnimationFrame(() => requestAnimationFrame(() => cz.classList.remove('cz-instant')));
  }
  const flip = animate && innerWidth > 900 ? flipStart() : null;
  cz.classList.toggle('editing', on);
  cz.classList.remove('settled');
  clearTimeout(settleTimer);
  if (on) settleTimer = setTimeout(() => cz.classList.add('settled'), animate ? PAN_MS + 900 : 0);
  if (svg && vb.body) {
    const [from, to] = on ? [vb.body, vb.full] : [vb.full, vb.body];
    if (animate) animateViewBox(svg, from, to, PAN_MS);
    else svg.setAttribute('viewBox', fmtVB(to));
  }
  $('go').hidden = on || !A;
  if (!on) openDrawer(null);
  flip?.();
  $('back').tabIndex = on ? 0 : -1;
  $('pick').inert = on;
  $('edit').inert = !on;
  $('below').inert = !on;
  document.body.classList.toggle('cz-scroll', on);
  if (!on) window.scrollTo({ top: 0, behavior: animate ? 'smooth' : 'auto' });
  const url = new URL(location.href);
  if (on) url.searchParams.set('id', A.id); else url.searchParams.delete('id');
  url.searchParams.delete('saved');
  history.replaceState(null, '', url);
}
$('go').addEventListener('click', () => setEditing(true));

// While picking, the square is centered vertically in its column; while customizing it sits at the
// top. Slide it between the two over the pan instead of jumping (FLIP on the vertical only).
function flipStart() {
  const fig = cz.querySelector('.cz-fig');
  const y0 = fig.getBoundingClientRect().top;
  // its own animation (not a CSS transition), so the width / margin transitions run alongside
  return () => {
    const dy = y0 - fig.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    fig.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: PAN_MS, easing: 'cubic-bezier(.65, 0, .35, 1)' });
  };
}
$('back').addEventListener('click', () => { if (editing) setEditing(false); }); // Back, under the customize columns

// Material Properties (the third column) hides and shows; the swap options keep their width and
// the assembly's column takes the room. Remembered between visits.
function setMatOff(off) {
  cz.classList.toggle('mat-off', off);
  $('matShow').hidden = !off;
  storageSet('buildskin:matOff', off);
}
setMatOff(!!storageGet('buildskin:matOff', false));
$('matShow').addEventListener('click', () => setMatOff(false));
$('matData').addEventListener('click', e => { if (e.target.closest('[data-mat-hide]')) setMatOff(true); });

// Sizes, measured because the page grows (and scrolls) while customizing; style.css uses them.
// Picking: the square is 90% of the height between the title bar and the bottom of the window
// (minus its caption and Customize), no wider than the space beside Selected Assemblies.
// Customizing: the swap options take 3/8 of the room beside that square and Material Properties 1/2
// (80% of the 5/8 it had, Sabina, Dec 9); the assembly's column gets the rest, and its square fills
// the column's width as far as the window's height allows. With Material Properties hidden the
// column takes that room too and the square grows with it (at least 30% where the column allows).
const CAP_H = 150; // room under the square while picking: the caption (it wraps) and Customize on its own row
const EDIT_CAP_H = 70; // while customizing: the caption beside Save / Reset
const FOOT_H = 22; // room left under the caption
const SIZE_VARS = ['--cz-dw-off', '--cz-dh-off', '--cz-h', '--cz-s', '--cz-pick', '--cz-gap', '--cz-opt', '--cz-col', '--cz-sq', '--cz-col-off', '--cz-sq-off'];
function sizeStage() {
  if (innerWidth <= 900) { SIZE_VARS.forEach(v => cz.style.removeProperty(v)); return; } // stacked, see style.css
  const view = $('view');
  const W = view.clientWidth;
  const h = Math.max(300, innerHeight - (view.getBoundingClientRect().top + scrollY) - FOOT_H);
  const gap = Math.min(48, Math.max(24, 0.03 * innerWidth)); // as clamp(24px, 3vw, 48px)
  const pick = Math.min(300, Math.max(240, 0.22 * W)); // as wide as the Vocabulary page's Selected Assemblies (240–300px)
  const s = Math.floor(Math.min(0.9 * (h - CAP_H), W - pick - gap));
  const R = W - s - 2 * gap;
  const opt = Math.floor(0.375 * R);
  const col = Math.floor(W - 2 * gap - 0.875 * R);
  const colOff = W - gap - opt;
  const fit = c => Math.floor(Math.max(s, Math.min(c, h - EDIT_CAP_H)));
  const sq = fit(col);
  // Material Properties hidden: always visibly larger (up to 30% more, the page scrolls if it must)
  const sqOff = Math.floor(Math.min(colOff, Math.max(fit(colOff), 1.3 * sq)));
  const px = { '--cz-h': h, '--cz-s': s, '--cz-pick': pick, '--cz-gap': gap, '--cz-opt': opt, '--cz-col': col, '--cz-sq': sq, '--cz-col-off': colOff, '--cz-sq-off': sqOff };
  for (const [k, v] of Object.entries(px)) cz.style.setProperty(k, v + 'px');
  dims = { colOff, sqOff };
  sizeOffBox();
}
// Material Properties hidden: the window takes the drawing's shape (with its labels), centered in
// the column (style.css) with OFF_SIDE of room on each side, as long as it stays within sqOff tall.
const INSET = 36; // .cz-draw .ca-axon inset, both sides
const OFF_SIDE = 190; // room left and right of the window
let dims = null;
const vb = { body: null, full: null }; // viewBoxes of the current drawing
function sizeOffBox() {
  if (!dims || !vb.full) { cz.style.removeProperty('--cz-dw-off'); cz.style.removeProperty('--cz-dh-off'); return; }
  const ar = vb.full[2] / vb.full[3];
  // 190px of room on each side (Sabina, Dec 9), never under 40% of the column
  let w = Math.max(dims.colOff - 2 * OFF_SIDE, 0.4 * dims.colOff);
  let h = (w - INSET) / ar + INSET;
  // no taller than sqOff: then narrower, and the room on the sides grows
  if (h > dims.sqOff) { h = dims.sqOff; w = (h - INSET) * ar + INSET; }
  cz.style.setProperty('--cz-dw-off', Math.floor(w) + 'px');
  cz.style.setProperty('--cz-dh-off', Math.floor(h) + 'px');
}
sizeStage();
addEventListener('resize', sizeStage);
// the view also narrows without a window resize when the page's scrollbar appears (customizing scrolls)
let lastW = 0;
new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w !== lastW) { lastW = w; sizeStage(); } }).observe($('view'));
// nothing animates as the page opens: the measured sizes above land without the pan transition
requestAnimationFrame(() => requestAnimationFrame(() => cz.classList.remove('cz-instant')));

const fmtVB = v => v.map(n => n.toFixed(2)).join(' ');
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2); // = cubic-bezier(.65,0,.35,1)
let vbRun = 0;
function animateViewBox(svg, from, to, ms) {
  const run = ++vbRun;
  const t0 = performance.now();
  const step = now => {
    if (run !== vbRun || !svg.isConnected) return;
    const k = easeInOut(Math.min(1, (now - t0) / ms));
    svg.setAttribute('viewBox', fmtVB(from.map((v, i) => v + (to[i] - v) * k)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- Swap options for a layer ----------

// The material that a swap replaces: the fill of a stud layer, else the layer's material
const swapSlot = l => (l.parallel ? l.parallel.find(p => !FRAMES.includes(p.material_id)) : l);
function optionsFor(l) {
  if (!l.material_id && !l.parallel) return []; // air spaces
  if (l.parallel) return ofRole('insulation');
  if (l.role === 'structure_insulation') return [...ofRole('insulation'), ...ofRole('structure')];
  return ofRole(l.role);
}
// Per m² of wall for this layer at its thickness: carbon (kg CO₂e), material cost ($), R (m²K/W)
function layerNumbers(l) {
  const t = l.thickness_mm / 1000;
  const parts = l.parallel ?? [{ material_id: l.material_id, fraction: 1 }];
  let carbon = 0, cost = 0, kMix = 0;
  for (const p of parts) {
    const x = materialById.get(p.material_id);
    if (!x) continue;
    carbon += p.fraction * x.gwp_A1_A3_kgCO2e_kg * x.density_kg_m3 * t;
    cost += p.fraction * x.material_cost_USD_kg * x.density_kg_m3 * t;
    kMix += p.fraction * x.k_W_mK;
  }
  return { carbon, cost, r: kMix > 0 ? t / kMix : 0 };
}
const withMaterial = (l, id) => {
  const c = structuredClone(l);
  if (c.parallel) swapSlot(c).material_id = id;
  else c.material_id = id;
  return c;
};

// ---------- Draft assembly and its numbers ----------

function draftLibrary() {
  const a = fromDataset(draft);
  // a new exterior material shows its own dataset finish, not a variant chosen for the original
  if (draft.finish_id !== raw.finish_id) a.layers.forEach(l => { if (l.assembly_id) l.assembly_id = null; });
  return a;
}
function totals() {
  let dR = 0, dC = 0, dCost = 0;
  raw.layers.forEach((l, i) => {
    const a = layerNumbers(l), b = layerNumbers(draft.layers[i]);
    dR += b.r - a.r; dC += b.carbon - a.carbon; dCost += b.cost - a.cost;
  });
  const R_SI = raw.R_SI + dR;
  return {
    R_SI: +R_SI.toFixed(3),
    R_US: +(R_SI * R_IP).toFixed(2),
    U: +(raw.whole_system_U_W_m2K * raw.R_SI / R_SI).toFixed(3),
    gwp: +(raw.gwp_A1_A3_kgCO2e_m2 + dC).toFixed(1),
    mat: +(raw.material_cost_USD_sf + dCost / SF_PER_M2).toFixed(2),
    labor: raw.labor_cost_USD_sf,
  };
}
const changed = () => raw && JSON.stringify(raw.layers) !== JSON.stringify(draft.layers);

// ---------- Render ----------

function render() {
  if (!A) return;
  const lib = raw ? draftLibrary() : A;
  renderDrawing(lib.layers);
  renderCaption();
  renderMenu();
  renderMaterial();
  renderSum();
  renderZones();
  renderTriad();
  $('resetBtn').disabled = !changed();
  if (!changed() && $('resetDrawer').classList.contains('open')) openDrawer(null);
}

// Annotated on the drawing (Sabina, Dec 9): a dot on each layer, a straight horizontal line, and
// the layer's name at the end, in a column to the right. The dot sits on the layer's top front
// corner at the right end, the highest point of that layer, so the line clears every layer in
// front of it. Click a layer or its name to pick it.
const W = 24, HT = 34, GAP = 9;
const iso = (x, y, z) => [(x - y) * Math.cos(Math.PI / 6), -((x + y) * 0.5 + z)];
function renderDrawing(layers) {
  const { body, box } = assemblyAxon(layers, { w: W, h: HT, gap: GAP, stroke: 1 });
  // same layer depths as axon.js
  let y = 0;
  const rows = layers.map((l, i) => {
    const t = l.thickness_in > 0 ? l.thickness_in : l.draw_in > 0 ? l.draw_in : 0.35;
    const [x, yy] = iso(W * 0.97, y, HT * 0.97);
    y += t + GAP;
    return { i, x, y: yy };
  });
  const H = box.y1 - box.y0;
  const minGap = Math.min(...rows.slice(1).map((r, k) => rows[k].y - r.y));
  const fs = Math.min(H * 0.04, minGap / 2.2); // label size, so two-line labels never touch
  const colX = box.x1 + H * 0.06; // where the lines end
  const labelW = H * 0.62;
  const pad = H * 0.04;
  const top = Math.min(box.y0, ...rows.map(r => r.y - fs));
  const view = [box.x0 - pad, top - pad, colX + labelW - box.x0 + 2 * pad, box.y1 - top + 2 * pad];
  const notes = rows.map(r => {
    const l = layers[r.i];
    const sub = [l.function, l.thickness_in ? `${+l.thickness_in.toFixed(2)} in` : ''].filter(Boolean).join(' · ');
    return `<g class="ca-note-g${r.i === sel ? ' on' : ''}" data-layer="${r.i}" style="--i:${r.i}">
      <path d="M${r.x.toFixed(2)},${r.y.toFixed(2)}H${colX.toFixed(2)}" class="ca-lead" vector-effect="non-scaling-stroke"/>
      <circle cx="${r.x.toFixed(2)}" cy="${r.y.toFixed(2)}" r="${(fs * 0.2).toFixed(2)}" class="ca-dot"/>
      <text x="${(colX + fs * 0.5).toFixed(2)}" y="${(r.y + fs * 0.35).toFixed(2)}" font-size="${fs.toFixed(2)}">${esc(l.name)}<tspan x="${(colX + fs * 0.5).toFixed(2)}" dy="${(fs * 1.1).toFixed(2)}" font-size="${(fs * 0.75).toFixed(2)}" class="ca-sub">${esc(sub)}</tspan></text>
    </g>`;
  }).join('');
  $('axon').innerHTML = `<svg class="axon ca-axon" viewBox="${fmtVB(view)}" role="img" aria-label="${esc(A.name)}"><g class="cz-body">${body}</g>${notes}</svg>`;
  // center what is drawn in the window (Sabina, Dec 9): the assembly alone when picking, the
  // assembly with its labels when customizing
  const svg = $('axon').querySelector('svg');
  const fit = bb => [bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad];
  vbRun++; // a redraw ends a running pan
  vb.body = fit(svg.querySelector('.cz-body').getBBox());
  vb.full = fit(svg.getBBox());
  if (innerWidth > 900) sizeOffBox();
  svg.setAttribute('viewBox', fmtVB(editing ? vb.full : vb.body));
  $('axon').querySelectorAll('[data-layer]').forEach(g => {
    const i = +g.dataset.layer;
    g.classList.toggle('ca-on', i === sel);
    g.addEventListener('click', () => pick(i));
  });
}

function pick(i) {
  if (!editing) return;
  sel = i;
  render();
}

// Under the drawing, as on Suggested Assemblies: name and tags
function renderCaption() {
  const tags = suggestedTags(A.id);
  $('cap').innerHTML = `<h2 class="sg-name">${esc(A.name)}</h2>
    ${tags.length ? `<div class="sg-tags">${tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}</div>` : ''}`;
}

let menuLayer = -1; // the layer the swap list shows

function renderMenu() {
  if (!raw) {
    $('menu').innerHTML = `<p class="ca-note">This assembly isn't in the BuildSkin dataset, so its layers have no swap options.</p>`;
    return;
  }
  const l = draft.layers[sel];
  const opts = optionsFor(l);
  const title = l.parallel ? 'Insulation, in the stud cavity' : ROLE_LABEL[l.role] ?? l.role;
  if (opts.length < 2) {
    $('menu').innerHTML = `<h2 class="ca-menu-h">${esc(title)}</h2>
      <p class="ca-note">${l.material_id || l.parallel ? 'The dataset has no other material for this layer.' : 'An air space: nothing to swap.'}</p>`;
    return;
  }
  // numbers for every option at this layer's thickness, then the 3 best of each
  const rows = opts.map(x => ({ x, n: layerNumbers(withMaterial(l, x.id)) }));
  const best3 = (f, dir = 1) => new Set([...rows].sort((p, q) => dir * (f(p) - f(q))).slice(0, 3).map(r => r.x.id));
  const lowC = best3(r => r.n.carbon), lowCost = best3(r => r.n.cost), goodR = best3(r => r.n.r, -1);
  const cur = swapSlot(l).material_id;
  const origin = swapSlot(raw.layers[sel]).material_id;
  rows.sort((p, q) => p.x.name.localeCompare(q.x.name)); // a fixed order: picking one doesn't move it
  // the same layer redrawn (after a swap) keeps the list where it was scrolled to
  const keep = menuLayer === sel ? $('menu').querySelector('.ca-opts')?.scrollTop ?? 0 : 0;
  menuLayer = sel;
  $('menu').innerHTML = `<h2 class="ca-menu-h">${esc(title)}</h2>
    <p class="ca-note">${(l.thickness_mm / 25.4).toFixed(2)} in · swap for:</p>
    <ul class="ca-opts">${rows.map(({ x }) => `<li><button type="button" class="ca-opt${x.id === cur ? ' on' : ''}" data-m="${esc(x.id)}" aria-pressed="${x.id === cur}">
      <span class="ca-opt-name">${esc(x.name)}${x.id === origin ? ' <small>(original)</small>' : ''}</span>
      <span class="sg-tags">${lowC.has(x.id) ? '<span class="sg-tag">Low Embodied Carbon</span>' : ''}${lowCost.has(x.id) ? '<span class="sg-tag">Low Cost</span>' : ''}${goodR.has(x.id) ? '<span class="sg-tag">Good Thermal (R)</span>' : ''}</span>
    </button></li>`).join('')}</ul>`;
  $('menu').querySelector('.ca-opts').scrollTop = keep;
  $('menu').querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => swap(b.dataset.m)));
}

function swap(id) {
  draft.layers[sel] = withMaterial(draft.layers[sel], id);
  if (draft.layers[sel].role === 'finish') {
    // the exterior finish follows the material (dataset finishes.json); keep the original's if it fits
    const f = raw.layers[sel].material_id === id ? raw.finish_id : DS.finishes.find(x => x.material_id === id)?.id;
    draft.finish_id = f ?? null;
  }
  render();
}

function renderSum() {
  if (!raw) { $('sum').innerHTML = ''; return; }
  const t = totals();
  const was = changed();
  $('sum').innerHTML = `
    <div><dt>U-value</dt><dd>${t.U} W/m²K</dd></div>
    <div><dt>R-value</dt><dd>R-${t.R_US}</dd></div>
    <div><dt>Embodied carbon</dt><dd>${t.gwp} kg CO₂e/m²</dd></div>
    <div><dt>Cost, material + labor</dt><dd>$${t.mat.toFixed(2)} + $${t.labor.toFixed(2)}/SF</dd></div>
    <div><dt>Thickness</dt><dd>${(draft.thickness_mm / 25.4).toFixed(2)} in</dd></div>
    <div><dt>Fire rating</dt><dd>${esc(draft.fire_rating ?? '—')}</dd></div>
    <p class="ca-note">${was ? 'Estimated: the dataset values changed by the swapped layers.' : 'Synthetic dataset values.'}</p>`;
}

// ---------- Data for the chosen material (under the list) ----------

function renderMaterial() {
  const l = raw ? draft.layers[sel] : null;
  const id = l ? swapSlot(l)?.material_id : null;
  const x = id ? materialById.get(id) : null;
  if (!x) { $('matData').hidden = true; return; }
  $('matData').hidden = false;
  const n = layerNumbers(l);
  const t = l.thickness_mm / 25.4;
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  $('matData').innerHTML = `<div class="cz-mat-head"><h2 class="ca-box-h">${esc(x.name)}</h2>
    <button type="button" class="cz-eye" data-mat-hide><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/></svg>Hide Material Properties</button></div>
    <h3 class="ca-sub-h">In this layer, ${t.toFixed(2)} in${l.parallel ? `, ${Math.round(swapSlot(l).fraction * 100)}% between studs` : ''}</h3>
    <dl class="ca-sum">
      ${row('R-value', `R-${(n.r * R_IP).toFixed(2)}`)}
      ${row('Embodied carbon', `${n.carbon.toFixed(1)} kg CO₂e/m²`)}
      ${row('Material cost', `$${(n.cost / SF_PER_M2).toFixed(2)}/SF`)}
    </dl>
    <h3 class="ca-sub-h">Material</h3>
    <dl class="ca-sum">
      ${row('Conductivity k', `${x.k_W_mK} W/m·K`)}
      ${row('R per inch', x.R_US_per_inch != null ? `R-${x.R_US_per_inch}` : '—')}
      ${row('Density', `${x.density_kg_m3} kg/m³`)}
      ${row('Specific heat', `${x.cp_J_kgK} J/kg·K`)}
      ${row('Embodied carbon', `${x.gwp_A1_A3_kgCO2e_kg} kg CO₂e/kg`)}
      ${row('Cost', `$${x.material_cost_USD_kg}/kg`)}
      ${row('Moisture sensitivity', esc(x.moisture_sensitivity ?? '—'))}
      ${row('Availability', esc(x.availability ?? '—'))}
      ${row('Fire', esc(x.fire_rating ?? '—'))}
    </dl>
    <p class="ca-note">${esc((x.data_quality ?? '').replace(/_/g, ' '))}, BuildSkin dataset.</p>`;
}

// ---------- Climate zones it works in (Sabina, Dec 9) ----------
// Every ASHRAE 169 zone in the dataset, filled white where the edited assembly passes the same check
// as Suggested Assemblies (U target, moisture); the project's zone is underlined.
function renderZones() {
  if (!raw) { $('zones').hidden = true; return; }
  const t = totals();
  const a = { ...draft, whole_system_U_W_m2K: t.U };
  const here = loadSite()?.label;
  const ok = DS.profiles.filter(p => worksIn(a, p));
  $('zones').hidden = false;
  $('zones').innerHTML = `<h2 class="ca-box-h">Works in Climate Zones</h2>
    <div class="ca-zones">${DS.profiles.map(p => `<span class="ca-zone${worksIn(a, p) ? ' ok' : ''}${p.id === here ? ' here' : ''}" title="Zone ${esc(p.id)}: U target ${p.opaque_U_target} W/m²K">${esc(p.id)}</span>`).join('')}</div>
    <p class="ca-note">${ok.length ? `${ok.length} of ${DS.profiles.length} zones` : 'No zone'}${here ? `; project zone ${esc(here)} ${ok.some(p => p.id === here) ? 'works' : 'does not work'}` : ''}. Zone U targets: dataset values modeled on IECC 2024, not verified; humid and marine zones exclude moisture-sensitive materials.</p>`;
}

// ---------- Impact / Cost / Efficiency triangle (under the drawing) ----------
// Each corner: where this assembly (with its swaps) sits among the dataset's assemblies of the same
// kind (walls or glazing). No background (Sabina, Dec 9): solid white = better, faint = worse.
function renderTriad() {
  if (!raw) { $('triad').hidden = true; return; }
  const t = totals();
  const pool = DS.assemblies.filter(a => (a.visibility === 'opaque') === (raw.visibility === 'opaque'));
  const rankOf = (vals, v) => {
    const lo = Math.min(...vals, v), hi = Math.max(...vals, v);
    return hi > lo ? (v - lo) / (hi - lo) : 0.5;
  };
  const nodes = [
    { label: 'Impact', x: 130, y: 22, t: rankOf(pool.map(a => a.gwp_A1_A3_kgCO2e_m2), t.gwp) },
    { label: 'Cost', x: 40, y: 150, t: rankOf(pool.map(a => a.material_cost_USD_sf + a.labor_cost_USD_sf), t.mat + t.labor) },
    { label: 'Efficiency', x: 205, y: 150, t: rankOf(pool.map(a => a.whole_system_U_W_m2K), t.U) },
  ];
  const box = n => {
    const w = n.label.length * 7.4 + 26;
    return `<g class="node${n.t > 0.5 ? ' pale' : ''}">
      <rect x="${n.x - w / 2}" y="${n.y - 15}" width="${w}" height="30" fill="#fff" fill-opacity="${(1 - 0.85 * n.t).toFixed(2)}"/>
      <text x="${n.x}" y="${n.y + 4.5}" text-anchor="middle">${n.label}</text>
    </g>`;
  };
  const [a, b, c] = nodes;
  $('triad').hidden = false;
  $('triad').innerHTML = `
    <h2 class="ca-box-h">Impact · Cost · Efficiency</h2>
    <svg class="triad" viewBox="0 0 260 175" role="img" aria-label="Impact, cost and efficiency: solid white better, faint worse">
      <path class="edge" d="M${a.x},${a.y + 15} L${b.x},${b.y - 15} M${a.x},${a.y + 15} L${c.x},${c.y - 15} M${b.x + 23},${b.y} L${c.x - 50},${c.y}"/>
      ${nodes.map(box).join('')}
    </svg>
    <div class="scale"><span>Better</span><i></i><span>Worse</span></div>
    <p class="ca-note">Embodied carbon, total cost and U, against the ${pool.length} ${raw.visibility === 'opaque' ? 'walls' : 'glazing assemblies'} in the dataset.</p>`;
}


// ---------- Save and Reset drawers under the assembly (Sabina, Dec 9) ----------
// Each icon button opens its drawer down the left column (one at a time); the row grows with it, and
// the swap list and the material column stretch to match.
function openDrawer(id) {
  for (const b of document.querySelectorAll('[data-drawer]')) {
    const on = b.dataset.drawer === id;
    b.setAttribute('aria-expanded', String(on));
    $(b.dataset.drawer).classList.toggle('open', on);
    $(b.dataset.drawer).inert = !on;
  }
}
openDrawer(null);
document.querySelectorAll('[data-drawer]').forEach(b => b.addEventListener('click', () => {
  const open = b.getAttribute('aria-expanded') === 'true';
  openDrawer(open ? null : b.dataset.drawer);
  if (!open && b.dataset.drawer === 'saveDrawer') $('newName').focus({ preventScroll: true });
}));
$('resetNo').addEventListener('click', () => openDrawer(null));
$('resetYes').addEventListener('click', () => {
  if (!raw) return;
  draft = structuredClone(raw);
  openDrawer(null);
  render();
});

// ---------- Save as New Assembly (Sabina, Dec 9) ----------
// A new assembly in MY ASSEMBLIES with the swaps; added to Selected Assemblies next to the original,
// then this page opens on it. The original stays as it was.
$('saveNew').addEventListener('click', () => {
  if (!A) return;
  const name = $('newName').value.trim();
  if (!name) { $('newName').focus(); $('saveNote').textContent = 'Give the assembly a name first.'; return; }
  const id = 'user-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let a;
  if (raw) {
    const t = totals();
    a = fromDataset({
      ...draft, id, name,
      R_SI: t.R_SI, R_US: t.R_US, whole_system_U_W_m2K: t.U, gwp_A1_A3_kgCO2e_m2: t.gwp, material_cost_USD_sf: t.mat,
      data_quality: changed() ? 'edited_from_synthetic' : raw.data_quality,
    });
    if (draft.finish_id !== raw.finish_id) a.layers.forEach(l => { if (l.assembly_id) l.assembly_id = id; });
  } else {
    a = { ...A, id, name };
  }
  Object.assign(a, { category: 'custom', edited_from: A.id, description: `Edited from ${A.name}` });
  saveUserAssembly(a);
  addToSelection(id);
  location.href = `assembly.html?id=${encodeURIComponent(id)}${m ? '&m=' + encodeURIComponent(m) : ''}&saved=1`;
});
