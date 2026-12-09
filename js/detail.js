// Detail scale: one assembly, exploded, with the data tied to it and the parts that can be customized.
// Customizations are stored per assembly in the browser and are what-if / display only:
// they do not feed the calculator's compliance numbers.
import { mountNav, storageGet, storageSet, customKey } from './common.js';
import { loadAssemblies, layerR } from './assemblies.js';
import { assemblyAxon, layerKind } from './axon.js';
import { SECTIONS, NO_DATA, summarize } from './metrics.js';
import { tintCSS } from './palette.js';
import { saveUserAssembly } from './catalog.js';
import { addToSelection } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const params = new URLSearchParams(location.search);

mountNav($('nav'), 4);
if (params.get('m')) $('back').href = 'calculator.html?m=' + encodeURIComponent(params.get('m'));

let A = null; // the assembly
let library = [];
let custom = null;

init();

async function init() {
  const data = await loadAssemblies();
  library = data.assemblies;
  A = library.find(a => a.id === params.get('id')) ?? library[0];
  if (!A) return ($('aName').textContent = 'No assemblies in data/assemblies.json');
  custom = { ins: 'none', insT: 2, insR: '', opacity: 1, ...storageGet(customKey(A.id), {}) };
  document.title = `BuildSkin · ${A.name}`;
  $('aName').textContent = A.name;
  $('aSub').textContent = [A.description, `${A.depth_in} in`, A.source?.tool].filter(Boolean).join(' · ');
  new ResizeObserver(() => layoutCallouts()).observe($('axon'));
  render();
  if (params.get('saved')) $('saveNote').textContent = 'Saved as a new assembly and added to Selected Assemblies.';
}

function save() {
  storageSet(customKey(A.id), custom);
  render();
}

// ---------- Layers with customizations applied ----------

const isCladding = (l, i) => l.is_cladding || (i === 0 && !A.layers.some(x => x.is_cladding));

// Where insulation goes: continuous = just outboard of the sheathing (or behind the cladding);
// cavity = fills the stud layer.
function customLayers() {
  const layers = A.layers.map(l => ({ ...l }));
  if (custom.ins === 'continuous') {
    let at = layers.findIndex(l => /substrate/i.test(l.function ?? '') || layerKind(l) === 'sheathing');
    if (at < 0) at = Math.min(1, layers.length);
    layers.splice(at, 0, {
      name: 'Insulation, continuous (custom)',
      kind: 'insulation',
      thickness_in: Math.max(0.25, +custom.insT || 0),
      custom: true,
    });
  }
  if (custom.ins === 'cavity') {
    const stud = layers.find(l => layerKind(l) === 'stud');
    if (stud) stud.cavityFill = true;
  }
  return layers;
}

// The layer the insulation callout hangs off
function insulationAnchor(layers) {
  const i = layers.findIndex(l => l.custom);
  if (i >= 0) return i;
  const s = layers.findIndex(l => layerKind(l) === 'stud');
  if (s >= 0) return s;
  const st = layers.findIndex(l => l.structural);
  return st >= 0 ? st : Math.min(1, layers.length - 1);
}

// Nominal R added by the user's insulation (R/in × in). Not an effective value: no bridging.
function customR() {
  const r = +custom.insR;
  if (!(r > 0) || custom.ins === 'none') return null;
  if (custom.ins === 'cavity') {
    const stud = A.layers.find(l => layerKind(l) === 'stud');
    return stud ? r * stud.thickness_in : null;
  }
  return r * (+custom.insT || 0);
}

// ---------- Render ----------

function render() {
  const layers = customLayers();
  renderImpact();
  renderDrawing(layers);
  renderCustom();
  renderTriad();
}

function renderDrawing(layers) {
  const cladIdx = layers.findIndex(isCladding);
  const { body, anchors, box } = assemblyAxon(layers, { w: 24, h: 34, gap: 10, stroke: 1, opacity: { [cladIdx]: custom.opacity } });
  const pad = 6;
  const vb = [box.x0 - pad, box.y0 - pad, box.x1 - box.x0 + 2 * pad, box.y1 - box.y0 + 2 * pad];
  const insAt = insulationAnchor(layers);

  const wrap = $('axon');
  wrap.innerHTML = `
    <svg class="axon axon-main" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid meet">${body}</svg>
    <svg class="leaders" aria-hidden="true"></svg>
    ${layers.map((l, i) => callout(l, i, i === cladIdx, i === insAt)).join('')}`;
  wrap._layout = { vb, anchors };

  wrap.querySelectorAll('[data-in]').forEach(el => {
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      custom[el.dataset.in] = el.type === 'range' || el.type === 'number' ? +el.value : el.value;
      if (el.type === 'range') {
        // live: just change the drawing, no full re-render (keeps the slider focused)
        wrap.querySelector(`.axon-main [data-layer="${cladIdx}"]`)?.setAttribute('opacity', el.value);
        el.nextElementSibling.textContent = Math.round(el.value * 100) + '%';
        storageSet(customKey(A.id), custom);
        return;
      }
      save();
    });
  });
  wrap.querySelectorAll('.callout').forEach(c => {
    const i = c.dataset.layer;
    const g = () => wrap.querySelector(`.axon-main [data-layer="${i}"]`);
    c.addEventListener('mouseenter', () => g()?.classList.add('hot'));
    c.addEventListener('mouseleave', () => g()?.classList.remove('hot'));
  });
  requestAnimationFrame(layoutCallouts);
}

function callout(l, i, cladding, insulation) {
  const r = layerR(l);
  const meta = [
    l.thickness_in > 0 ? `${+l.thickness_in.toFixed(3)} in` : l.draw_in > 0 ? 'thickness not sourced' : 'membrane',
    l.function,
    r != null && !l.custom ? `R ${r.toFixed(2)}${/air/i.test(l.thermal_asset ?? '') || layerKind(l) === 'air' ? ' ⚠ still-air k' : ''}` : null,
  ].filter(Boolean).join(' · ');
  let extra = '';
  if (cladding) {
    extra += `<label class="ctl">Opacity
      <span class="range"><input type="range" min="0.15" max="1" step="0.05" value="${custom.opacity}" data-in="opacity" aria-label="Exterior layer opacity"><output>${Math.round(custom.opacity * 100)}%</output></span>
      <small>Display only · not yet linked to VT / SHGC</small></label>`;
  }
  if (insulation) {
    const hasStud = A.layers.some(x => layerKind(x) === 'stud');
    extra += `<label class="ctl">Insulation
      <select data-in="ins">
        <option value="none" ${custom.ins === 'none' ? 'selected' : ''}>None (as modeled)</option>
        <option value="continuous" ${custom.ins === 'continuous' ? 'selected' : ''}>Custom · continuous</option>
        ${hasStud ? `<option value="cavity" ${custom.ins === 'cavity' ? 'selected' : ''}>Custom · stud cavity</option>` : ''}
      </select></label>
      ${custom.ins !== 'none' ? `<div class="ctl-row">
        ${custom.ins === 'continuous' ? `<label>Thickness <input type="number" min="0.25" step="0.25" value="${esc(custom.insT)}" data-in="insT"> in</label>` : ''}
        <label>R / in <input type="number" min="0" step="0.1" value="${esc(custom.insR)}" placeholder="enter" data-in="insR"></label>
      </div>` : ''}`;
  }
  return `<div class="callout${l.custom ? ' is-custom' : ''}${extra ? ' has-ctl' : ''}" data-layer="${i}">
    <div class="c-name">${esc(l.name)}</div>
    <div class="c-meta">${esc(meta)}</div>${extra}</div>`;
}

// Place callouts in a column right of the drawing, in anchor order, without overlaps; draw leaders.
function layoutCallouts() {
  const wrap = $('axon');
  const L = wrap._layout;
  if (!L) return;
  const svg = wrap.querySelector('.axon-main');
  const leaders = wrap.querySelector('.leaders');
  const W = wrap.clientWidth;
  const narrow = W < 640;
  wrap.classList.toggle('stacked', narrow);
  const drawW = narrow ? W : W * 0.56;
  const [vx, vy, vw, vh] = L.vb;
  const drawH = Math.min(narrow ? W * 0.9 : 640, (drawW / vw) * vh);
  svg.style.width = drawW + 'px';
  svg.style.height = drawH + 'px';
  const s = Math.min(drawW / vw, drawH / vh);
  const ox = (drawW - vw * s) / 2, oy = (drawH - vh * s) / 2;
  const toPx = ([x, y]) => [ox + (x - vx) * s, oy + (y - vy) * s];

  const cards = [...wrap.querySelectorAll('.callout')];
  if (narrow) {
    // stacked under the drawing, no leaders
    leaders.innerHTML = '';
    wrap.style.height = '';
    cards.forEach(c => (c.style.cssText = ''));
    return;
  }
  const colX = drawW + 60;
  const items = L.anchors
    .map(a => ({ a, p: toPx(a.at), el: cards.find(c => +c.dataset.layer === a.index) }))
    .filter(x => x.el)
    .sort((m, n) => m.p[1] - n.p[1]);
  items.forEach(it => {
    it.el.style.left = colX + 'px';
    it.el.style.width = Math.max(180, W - colX) + 'px';
    it.h = it.el.offsetHeight;
  });
  const GAP = 10;
  let y = 0;
  for (const it of items) {
    it.top = Math.max(y, it.p[1] - it.h / 2);
    y = it.top + it.h + GAP;
  }
  // pull the stack up if it ran far below the drawing
  const over = y - GAP - Math.max(drawH, 0);
  if (over > 0) {
    let shift = Math.min(over, items[0]?.top ?? 0);
    items.forEach(it => (it.top -= shift));
  }
  const H = Math.max(drawH, ...items.map(it => it.top + it.h));
  wrap.style.height = H + 'px';
  leaders.setAttribute('viewBox', `0 0 ${W} ${H}`);
  leaders.setAttribute('width', W);
  leaders.setAttribute('height', H);
  // Orthogonal leaders: right from the layer, down/up at a staggered elbow, right into the callout.
  // Elbows step left as anchors go down, so no two leaders cross.
  const n = items.length;
  const step = Math.min(7, 40 / Math.max(1, n - 1));
  leaders.innerHTML = items
    .map((it, i) => {
      it.el.style.top = it.top + 'px';
      const ly = it.top + 14;
      const [ax, ay] = it.p.map(v => +v.toFixed(1));
      const ex = Math.max(ax + 6, drawW + 4 + (n - 1 - i) * step).toFixed(1);
      return `<path d="M${ax},${ay} H${ex} V${ly.toFixed(1)} H${colX}"/><circle cx="${ax}" cy="${ay}" r="2.2"/>`;
    })
    .join('');
}

// ---------- Environmental impact (left) ----------

// Rows that only mean something for a façade (area, zones, coverage), not for one assembly per SF
const FACADE_ONLY = new Set(['area', 'preserved', 'vegetated', 'poleFacing', 'zone1', 'zone2', 'bctr', 'hazard']);

function renderImpact() {
  const v = summarize([], { fallback: A });
  const cr = customR();
  const extra = {
    r: custom.ins !== 'none'
      ? `<div class="i-row i-custom"><span>+ Custom insulation<small>Nominal, user input · no bridging</small></span><span>${cr != null ? `+R-${cr.toFixed(1)}` : '<span class="todo">Enter R / in</span>'}</span></div>`
      : '',
  };
  const cell = (key, val) => {
    if (val == null || val === NO_DATA || val === 'Not modeled') return `<span class="todo">${esc(val ?? NO_DATA)}</span>`;
    return esc(val).replace(' ⚠', ' <b class="warn-mark" title="Unverified: not valid for compliance">⚠</b>');
  };
  $('impact').innerHTML = `
    <h2 class="i-head">Environmental impact</h2>
    ${SECTIONS.map(sec => `
      <section class="i-section">
        <h3 class="dt-title">${esc(sec.title)}</h3>
        ${sec.groups
          .map(g => ({ g, rows: g.rows.filter(([, key]) => !FACADE_ONLY.has(key)) }))
          .filter(x => x.rows.length)
          .map(({ g, rows }) => `
            <div class="i-group">
              <div class="label">${esc(g.cat)}</div>
              ${rows.map(([label, key, unit]) => `
                <div class="i-row"><span>${esc(label)}<small>${esc(unit)}</small></span><span>${cell(key, v[key])}</span></div>${extra[key] ?? ''}`).join('')}
            </div>`).join('')}
      </section>`).join('')}
    <p class="i-foot muted-note">Per SF of this assembly. Façade-wide rows (area, preservation, coverage, bird zones, BCTR) are on the calculator.</p>`;
}

// ---------- Customize (right) ----------

function renderCustom() {
  const n = (custom.ins !== 'none') + (custom.opacity < 1);
  $('custom').innerHTML = `
    <p class="muted-note">Use the callouts on the drawing: <b>Opacity</b> on the exterior layer, <b>Insulation</b> on the cavity. Changes are saved in this browser for this assembly and don't change calculator results yet.</p>
    <div class="custom-foot">
      <span>${n ? `${n} change${n > 1 ? 's' : ''}` : 'As modeled'}</span>
      ${n ? '<button class="link" id="resetCustom">Reset</button>' : ''}
    </div>
    <!-- Save the edited assembly as a new one (Sabina, Dec 9) -->
    <div class="save-new">
      <label class="f-field">Name<input type="text" id="newName" value="${esc(A.name + (n ? ' (edited)' : ' (copy)'))}" autocomplete="off"></label>
      <button type="button" class="btn primary" id="saveNew">Save as New Assembly</button>
      <p class="muted-note" id="saveNote"></p>
    </div>`;
  $('resetCustom')?.addEventListener('click', () => {
    custom = { ins: 'none', insT: 2, insR: '', opacity: 1 };
    save();
  });
  $('saveNew').addEventListener('click', saveAsNew);
}

// A new assembly in MY ASSEMBLIES with this page's edits built into its layers; it is added to
// Selected Assemblies (next to the original) and opens here. The original stays as it was.
function saveAsNew() {
  const name = $('newName').value.trim() || A.name;
  const id = 'user-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const layers = customLayers().map(({ custom: c, ...l }) => (c ? { ...l, r_custom: customR() } : l));
  const a = {
    ...A, id, name, category: 'custom', layers,
    total_thickness_in: layers.reduce((s, l) => s + (l.thickness_in ?? 0), 0),
    description: `Edited from ${A.name}`,
    edited_from: A.id,
  };
  saveUserAssembly(a);
  storageSet(customKey(id), { ins: 'none', insT: 2, insR: '', opacity: custom.opacity });
  addToSelection(id);
  location.href = `assembly.html?id=${encodeURIComponent(id)}${params.get('m') ? '&m=' + encodeURIComponent(params.get('m')) : ''}&saved=1`;
}

// ---------- Impact / cost / efficiency triad ----------
// Each node is coloured green → red by where this assembly sits in the library on that metric
// (lower carbon, lower cost, lower U = greener). Grey when there's no data.

const metrics = {
  impact: a => a.embodied_carbon?.gwp_a1a3_kgco2e_per_sf ?? null,
  cost: a => (a.cost?.material_per_sf != null || a.cost?.labor_per_sf != null ? (a.cost.material_per_sf ?? 0) + (a.cost.labor_per_sf ?? 0) : null),
  efficiency: a => (a.u_verified ? a.u_factor : null),
};

function score(key) {
  const v = metrics[key](A);
  if (v == null) return null;
  const vals = library.map(metrics[key]).filter(x => x != null);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return hi > lo ? (v - lo) / (hi - lo) : 0.5;
}

// Better = solid blueprint blue, worse = a pale tint of it
const scoreColor = t => tintCSS(1 - 0.8 * t);

function renderTriad() {
  const nodes = [
    { key: 'impact', label: 'Impact', x: 130, y: 22 },
    { key: 'cost', label: 'Cost', x: 40, y: 150 },
    { key: 'efficiency', label: 'Efficiency', x: 205, y: 150 },
  ];
  nodes.forEach(n => (n.t = score(n.key)));
  const box = n => {
    const w = n.label.length * 7.4 + 26;
    const fill = n.t == null ? 'url(#nodata)' : scoreColor(n.t);
    return `<g class="node${n.t == null ? ' none' : n.t > 0.5 ? ' pale' : ''}">
      <rect x="${n.x - w / 2}" y="${n.y - 15}" width="${w}" height="30" fill="${fill}"/>
      <text x="${n.x}" y="${n.y + 4.5}" text-anchor="middle">${n.label}</text>
      ${n.t == null ? `<text class="nd" x="${n.x}" y="${n.y + 30}" text-anchor="middle">no data</text>` : ''}
    </g>`;
  };
  const [a, b, c] = nodes;
  $('triad').innerHTML = `
    <svg class="triad" viewBox="0 0 260 190" role="img" aria-label="Impact, cost and efficiency, solid blue for better, pale for worse">
      <defs><pattern id="nodata" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="${tintCSS(0.25)}" stroke-width="1.5"/></pattern></defs>
      <path class="edge" d="M${a.x},${a.y + 15} L${b.x},${b.y - 15} M${a.x},${a.y + 15} L${c.x},${c.y - 15} M${b.x + 23},${b.y} L${c.x - 50},${c.y}"/>
      ${nodes.map(box).join('')}
    </svg>
    <div class="scale"><span>Better</span><i></i><span>Worse</span></div>
    <p class="muted-note">Ranked against the ${library.length} assembl${library.length === 1 ? 'y' : 'ies'} in the library. ${A.ds ? 'Cost and embodied carbon are synthetic values from the BuildSkin dataset (data/Dataset).' : 'Cost and embodied carbon are not in the data for this assembly.'} Efficiency needs a verified effective U.</p>`;
}

