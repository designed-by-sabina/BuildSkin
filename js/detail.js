// Customize Assembly (assembly.html), Sabina, Dec 9: the one page where an assembly is customized,
// opened from a Selected Assemblies basket (Suggested Assemblies, Vocabulary) or from Build Skin.
// Click any layer, on the drawing or in the list under it, and the menu on the right lists every
// material in the dataset that can take that layer's place, each tagged Low Embodied Carbon / Low
// Cost / Good Thermal (R) when it is among the 3 best options for that layer at its thickness.
// Picking one redraws the assembly; "Save as New Assembly" keeps the original and saves the edit to
// MY ASSEMBLIES and Selected Assemblies.
// Numbers: the dataset's own values; after a swap, U, R, embodied carbon and material cost change by
// the swapped layer's difference (its thickness / k, GWP and cost per kg × density × thickness).
import { mountHead } from './sketch-head.js';
import { loadAssemblies, fromDataset } from './assemblies.js';
import { assemblyAxon } from './axon.js';
import { DS, materialById } from './dataset.js';
import { worksIn } from './suggest-engine.js';
import { loadSite } from './site.js';
import { saveUserAssembly } from './catalog.js';
import { addToSelection } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const params = new URLSearchParams(location.search);
const m = params.get('m');
const mq = m ? '?m=' + encodeURIComponent(m) : '';
mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq });

const SF_PER_M2 = 10.7639;
const R_IP = 5.678;
const ROLE_LABEL = {
  finish: 'Exterior Finish', ventilated_cavity: 'Ventilated Cavity', insulation: 'Insulation', membrane: 'Water-Resistive Barrier',
  sheathing: 'Sheathing', structure: 'Structure', structure_insulation: 'Structure + Insulation', interior: 'Interior Finish',
  glazing: 'Glazing', sealed_glazing_cavity: 'Sealed Glazing Cavity',
};
const FRAMES = ['stud', 'steelstud']; // framing members, only inside stud layers
const ofRole = role => DS.materials.filter(x => x.roles.includes(role) && !FRAMES.includes(x.id));

let A = null; // the library assembly
let raw = null; // its dataset record (A.ds), or null for assemblies not in the dataset
let draft = null; // raw with the swaps applied
let sel = 0; // selected layer

init();

async function init() {
  const { assemblies } = await loadAssemblies();
  A = assemblies.find(a => a.id === params.get('id')) ?? assemblies[0];
  if (!A) return;
  raw = A.ds ?? null;
  draft = raw ? structuredClone(raw) : null;
  sel = Math.max(0, (raw?.layers ?? []).findIndex(l => optionsFor(l).length > 1));
  render();
  if (params.get('saved')) $('saveNote').textContent = 'Saved as a new assembly and added to Selected Assemblies.';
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
  const lib = raw ? draftLibrary() : A;
  renderDrawing(lib.layers);
  renderMenu();
  renderMaterial();
  renderSum();
  renderZones();
  renderTriad();
  $('reset').hidden = !changed();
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
  const vb = [box.x0 - pad, top - pad, colX + labelW - box.x0 + 2 * pad, box.y1 - top + 2 * pad];
  const notes = rows.map(r => {
    const l = layers[r.i];
    const sub = [l.function, l.thickness_in ? `${+l.thickness_in.toFixed(2)} in` : ''].filter(Boolean).join(' · ');
    return `<g class="ca-note-g${r.i === sel ? ' on' : ''}" data-layer="${r.i}">
      <path d="M${r.x.toFixed(2)},${r.y.toFixed(2)}H${colX.toFixed(2)}" class="ca-lead" vector-effect="non-scaling-stroke"/>
      <circle cx="${r.x.toFixed(2)}" cy="${r.y.toFixed(2)}" r="${(fs * 0.2).toFixed(2)}" class="ca-dot"/>
      <text x="${(colX + fs * 0.5).toFixed(2)}" y="${(r.y + fs * 0.35).toFixed(2)}" font-size="${fs.toFixed(2)}">${esc(l.name)}<tspan x="${(colX + fs * 0.5).toFixed(2)}" dy="${(fs * 1.1).toFixed(2)}" font-size="${(fs * 0.75).toFixed(2)}" class="ca-sub">${esc(sub)}</tspan></text>
    </g>`;
  }).join('');
  $('axon').innerHTML = `<svg class="axon ca-axon" viewBox="${vb.map(v => v.toFixed(2)).join(' ')}" role="img" aria-label="${esc(A.name)}">${body}${notes}</svg>`;
  // center the drawing with its labels in the window (Sabina, Dec 9): fit the view to what is drawn
  const svg = $('axon').querySelector('svg');
  const bb = svg.getBBox();
  svg.setAttribute('viewBox', [bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad].map(v => v.toFixed(2)).join(' '));
  $('axon').querySelectorAll('[data-layer]').forEach(g => {
    const i = +g.dataset.layer;
    g.classList.toggle('ca-on', i === sel);
    g.addEventListener('click', () => pick(i));
  });
}

function pick(i) {
  sel = i;
  render();
}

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
  rows.sort((p, q) => (q.x.id === cur) - (p.x.id === cur) || p.x.name.localeCompare(q.x.name));
  $('menu').innerHTML = `<h2 class="ca-menu-h">${esc(title)}</h2>
    <p class="ca-note">${(l.thickness_mm / 25.4).toFixed(2)} in · swap for:</p>
    <ul class="ca-opts">${rows.map(({ x }) => `<li><button type="button" class="ca-opt${x.id === cur ? ' on' : ''}" data-m="${esc(x.id)}" aria-pressed="${x.id === cur}">
      <span class="ca-opt-name">${esc(x.name)}${x.id === origin ? ' <small>(original)</small>' : ''}</span>
      <span class="sg-tags">${lowC.has(x.id) ? '<span class="sg-tag">Low Embodied Carbon</span>' : ''}${lowCost.has(x.id) ? '<span class="sg-tag">Low Cost</span>' : ''}${goodR.has(x.id) ? '<span class="sg-tag">Good Thermal (R)</span>' : ''}</span>
    </button></li>`).join('')}</ul>`;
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
  $('matData').innerHTML = `<h2 class="ca-box-h">${esc(x.name)}</h2>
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


$('reset').addEventListener('click', () => {
  draft = structuredClone(raw);
  render();
});

// ---------- Save as New Assembly (Sabina, Dec 9) ----------
// A new assembly in MY ASSEMBLIES with the swaps; added to Selected Assemblies next to the original,
// then this page opens on it. The original stays as it was.
$('saveNew').addEventListener('click', () => {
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
