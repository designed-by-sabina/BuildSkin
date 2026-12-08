// Page 5, opened in its own window from page 4: the full vocabulary (?view=vocab) or the custom
// builder (?view=custom). Pick an assembly (suggestions, types, mine, library) and customize it layer by layer.
// Each assembly type has its own slots (curtain walls and storefronts have fewer, masonry walls have
// no sheathing, etc.). Saved assemblies go to the browser library ("MY ASSEMBLIES"); nothing is
// applied to the massing here.
import { mountNav, storageGet, storageSet } from './common.js';
import {
  loadCatalog, defaultConfig, setSlot, layersOf, nominalR, depthOf, caption, thicknesses,
  listUserAssemblies, saveUserAssembly, deleteUserAssembly, toLibraryAssembly,
} from './catalog.js';
import { assemblySVG } from './axon.js';
import { loadAssemblies } from './assemblies.js';
import { iconFor } from './icons.js';
import { getCurrentMassingId } from './massings.js';
import { selectConfig, selectedIdFor, onSelectionChange } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtIn = t => (t == null ? '—' : `${+t.toFixed(3)}"`);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

mountNav($('nav'), 2);
const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? '?m=' + encodeURIComponent(massingId) : '';
$('back').href = 'suggest.html' + mq;
const view = params.get('view') === 'vocab' ? 'vocab' : 'custom';
$('viewName').textContent = view === 'vocab' ? 'Full vocabulary' : 'Custom assembly builder';
document.title = 'BuildSkin · ' + $('viewName').textContent;
// Opened as a window from page 4: going "back" just closes this window
if (window.opener) {
  $('back').textContent = '× Close window';
  $('back').addEventListener('click', e => {
    e.preventDefault();
    window.close();
  });
}

const state = {
  cat: null,
  library: [], // data/assemblies.json (not slot-based)
  src: view === 'vocab' ? 'types' : 'suggested',
  config: null,
  base: null, // config to reset to
  from: '', // where the current config came from
  userId: null, // set when editing a saved assembly
};

init();

async function init() {
  state.cat = await loadCatalog();
  state.library = (await loadAssemblies()).assemblies.filter(a => a.category !== 'custom');
  // suggestions from the dataset are library assemblies (id); older ones were slot configs (config)
  const sug = (storageGet('buildskin:suggestions', null)?.items ?? []).filter(it => it.config);
  if (params.has('s') && sug[+params.get('s')]) {
    state.src = 'suggested';
    load(sug[+params.get('s')].config, `Suggestion ${+params.get('s') + 1}`);
  } else if (params.has('u')) {
    const u = listUserAssemblies().find(a => a.id === params.get('u'));
    state.src = 'mine';
    if (u) load(u.built_from, 'My assembly', u);
  } else if (params.has('type') && state.cat.typeById.has(params.get('type'))) {
    state.src = 'types';
    load(defaultConfig(state.cat, params.get('type')), 'Assembly type');
  } else if (sug.length && view === 'custom') {
    state.src = 'suggested';
    load(sug[0].config, 'Suggestion 1');
  } else {
    load(defaultConfig(state.cat, state.cat.types[0].id), 'Assembly type');
  }
  renderTabs();
  renderPicker();
}

function load(config, from, user = null) {
  state.config = structuredClone(config);
  state.base = structuredClone(config);
  state.from = from;
  state.userId = user?.id ?? null;
  $('bTitle').value = user?.name ?? state.cat.typeById.get(config.type).name;
  $('saveNote').innerHTML = 'Add to the project selection to use it on Apply &amp; results. Saved assemblies also stay under MY ASSEMBLIES.';
  render();
}

function renderSelectBtn() {
  const on = !!selectedIdFor(state.config);
  $('btnSelect').textContent = on ? '✓ In the project selection' : 'Add to project selection';
  $('btnSelect').classList.toggle('primary', !on);
  $('btnSelect').classList.toggle('muted', on);
}
onSelectionChange(renderSelectBtn);

$('btnSelect').addEventListener('click', () => {
  if (selectedIdFor(state.config)) return;
  const name = $('bTitle').value.trim() || state.cat.typeById.get(state.config.type).name;
  const id = selectConfig(state.cat, state.config, name);
  state.userId = id;
  state.base = structuredClone(state.config);
  renderSelectBtn();
  $('saveNote').innerHTML = `Added “${esc(name)}” to the project selection (and to MY ASSEMBLIES). It shows on the Assemblies page and on Apply &amp; results.`;
  if (state.src === 'mine') renderPicker();
});

// ---------- Picker ----------

const SOURCES = [
  { id: 'suggested', label: 'SUGGESTED' },
  { id: 'types', label: 'ALL TYPES' },
  { id: 'mine', label: 'MY ASSEMBLIES' },
  { id: 'library', label: 'LIBRARY' },
];

function renderTabs() {
  $('srcTabs').replaceChildren(...SOURCES.map(s => {
    const b = document.createElement('button');
    b.className = 'tab' + (s.id === state.src ? ' active' : '');
    b.textContent = s.label;
    b.setAttribute('role', 'tab');
    b.onclick = () => { state.src = s.id; renderTabs(); renderPicker(); };
    return b;
  }));
}

function renderPicker() {
  const cat = state.cat;
  let items = [];
  if (state.src === 'suggested') {
    const sug = storageGet('buildskin:suggestions', null);
    const byId = new Map(state.library.map(a => [a.id, a]));
    items = (sug?.items ?? []).map((it, i) => {
      if (it.config) {
        return {
          key: 's' + i, title: cat.typeById.get(it.config.type).name, sub: `Suggestion ${i + 1}`,
          layers: layersOf(cat, it.config), act: () => load(it.config, `Suggestion ${i + 1}`),
        };
      }
      const a = byId.get(it.id);
      return a && {
        key: 's' + i, title: a.name, sub: `Suggestion ${i + 1} · dataset assembly · opens the detail page`,
        layers: a.layers, href: `assembly.html?id=${encodeURIComponent(a.id)}${massingId ? '&m=' + encodeURIComponent(massingId) : ''}`,
      };
    }).filter(Boolean);
    if (!items.length) return empty(`No suggestions yet. <a class="link" href="suggest.html${mq}">Set the building location</a> to get up to three.`);
  } else if (state.src === 'types') {
    let fam = null;
    items = cat.types.map(t => {
      const c = defaultConfig(cat, t.id);
      const head = t.family !== fam ? (fam = t.family) : null;
      return { key: 't' + t.id, title: t.name, sub: t.ref, head, layers: layersOf(cat, c), act: () => load(c, 'Assembly type') };
    });
  } else if (state.src === 'mine') {
    items = listUserAssemblies().map(a => ({
      key: 'u' + a.id, title: a.name, sub: cat.typeById.get(a.built_from?.type)?.name ?? '',
      layers: layersOf(cat, a.built_from), act: () => load(a.built_from, 'My assembly', a),
      del: () => { deleteUserAssembly(a.id); if (state.userId === a.id) state.userId = null; renderPicker(); },
    }));
    if (!items.length) return empty('Nothing saved yet. Customize an assembly and press SAVE TO MY ASSEMBLIES.');
  } else {
    items = state.library.map(a => ({
      key: 'l' + a.id, title: a.name, sub: (a.ds ? 'Dataset assembly' : 'Modeled assembly') + ' · opens the detail page',
      layers: a.layers, href: `assembly.html?id=${encodeURIComponent(a.id)}${massingId ? '&m=' + encodeURIComponent(massingId) : ''}`,
    }));
  }
  $('pickGrid').innerHTML = items.map((it, i) => `
    ${it.head ? `<div class="b-head label">${esc(it.head)}</div>` : ''}
    <${it.href ? `a href="${esc(it.href)}"` : 'button'} class="b-cell" data-i="${i}">
      <span class="b-thumb">${assemblySVG(it.layers, { w: 24, h: 34, gap: 5, title: it.title })}</span>
      <span class="b-cap"><b>${esc(it.title)}</b><small>${esc(it.sub)}</small></span>
    </${it.href ? 'a' : 'button'}>
    ${it.del ? `<button class="link b-del" data-del="${i}">Delete</button>` : ''}`).join('');
  $('pickGrid').querySelectorAll('button.b-cell').forEach(b => b.addEventListener('click', () => items[+b.dataset.i].act()));
  $('pickGrid').querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => items[+b.dataset.del].del()));
}

function empty(html) {
  $('pickGrid').innerHTML = `<p class="explore-empty">${html}</p>`;
}

// ---------- Current assembly ----------

function render() {
  const cat = state.cat;
  const type = cat.typeById.get(state.config.type);
  const layers = layersOf(cat, state.config);
  $('bKicker').textContent = `${state.from} · ${type.family}`;
  $('bName').textContent = type.name;
  $('bCap').textContent = cap(caption(cat, state.config));
  $('bAxon').innerHTML = assemblySVG(layers, { w: 24, h: 34, gap: 9, title: type.name });
  renderLayers(layers);
  renderSlots(type);
  renderSummary(layers, type);
  renderSelectBtn();
}

function renderLayers(layers) {
  $('bLayers').innerHTML = `<table class="b-table">
    <thead><tr><th>Layer, exterior → interior</th><th>Thickness</th><th>R, nominal</th></tr></thead>
    <tbody>${layers.map(l => {
      const rows = [`<tr><td>${iconFor(l.name, { plain: true })}${esc(l.name)}<small>${esc(l.label)}</small></td>
        <td>${l.thickness_in == null ? '<span class="todo" title="Not sourced: drawn with a placeholder depth">—</span>' : fmtIn(l.thickness_in)}</td>
        <td>${l.r != null ? `R-${l.r.toFixed(1)}<small>${esc(l.r_src)}</small>` : '<span class="na">—</span>'}</td></tr>`];
      if (l.cavityFill) rows.push(`<tr class="b-sub"><td>${iconFor(l.cavity.name, { plain: true })}${esc(l.cavity.name)}<small>${state.cat.byId.get(l.cavity.id)?.core ? 'Fills the block cores · in-wall R not computed' : 'Fills the stud cavity'}</small></td><td>${fmtIn(l.thickness_in)}</td>
        <td>${l.cavity_r != null ? `R-${l.cavity_r.toFixed(1)}<small>${esc(l.cavity_r_src)}</small>` : '<span class="todo">not sourced</span>'}</td></tr>`);
      return rows.join('');
    }).join('')}</tbody></table>`;
}

function renderSummary(layers, type) {
  const { r, unknownInsul } = nominalR(layers);
  const missingT = layers.filter(l => l.thickness_in == null).length;
  $('bSum').innerHTML = `
    <div class="i-row"><span>Depth<small>Sourced layers only</small></span><span>${fmtIn(depthOf(layers))}${missingT ? ' +' : ''}</span></div>
    <div class="i-row"><span>R, nominal<small>No thermal bridging or air films</small></span><span>${r > 0 ? 'R-' + r.toFixed(1) : '—'}</span></div>
    <div class="i-row"><span>Layers</span><span>${layers.length}</span></div>
    ${unknownInsul.length ? `<p class="todo-line">No sourced R-value yet: ${esc(unknownInsul.join(', '))}.</p>` : ''}
    ${missingT ? `<p class="todo-line">${missingT} layer thickness${missingT > 1 ? 'es are' : ' is'} not sourced yet (drawn with placeholder depth).</p>` : ''}
    <p class="muted-note b-ref">Assembly type after ${esc(type.ref)}. Embodied carbon and cost per layer are not in the catalog yet.</p>`;
}

function renderSlots(type) {
  const cat = state.cat;
  const groupOf = Object.fromEntries(cat.groups.flatMap(g => g.slots.map(s => [s, g.label])));
  let lastGroup = null;
  $('slots').innerHTML = type.slots.map(s => {
    const pick = state.config.slots[s.slot];
    const m = cat.byId.get(pick.id);
    const g = groupOf[s.slot];
    const head = g !== lastGroup ? `<h3 class="b-group label">${esc((lastGroup = g))}</h3>` : '';
    const label = s.label ?? cat.slots[s.slot].label;
    const groups = {};
    for (const id of s.options) (groups[cat.byId.get(id).group] ??= []).push(cat.byId.get(id));
    const options = Object.entries(groups).map(([gname, ms]) =>
      `<optgroup label="${esc(gname)}">${ms.map(x => `<option value="${x.id}" ${x.id === pick.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('');
    const dims = [];
    if (m.sizes) dims.push(sel('size', m.sizes.map(z => [z.label, z.label]), pick.size, 'Size'));
    if (m.gauges) dims.push(sel('gauge', m.gauges.map(x => [x, x]), pick.gauge, 'Gauge'));
    if (m.spacing_in) dims.push(sel('spacing', m.spacing_in.map(x => [x, `${x}" o.c.`]), pick.spacing, 'Spacing'));
    if (!m.sizes && !s.t) {
      const ts = thicknesses(m);
      if (ts.length > 1) dims.push(sel('t', ts.map(x => [x, fmtIn(x)]), pick.t, 'Thickness'));
      else if (ts.length === 1 && ts[0] > 0) dims.push(`<span class="b-fixed">${fmtIn(ts[0])}</span>`);
      else if (!ts.length && !m.fills) dims.push('<span class="b-fixed todo" title="No sourced thickness yet">thickness not sourced</span>');
    }
    if (s.t) dims.push(`<span class="b-fixed">${fmtIn(s.t)} min.</span>`);
    if (m.variants) dims.push(sel('variant', m.variants.options.map(x => [x, x]), pick.variant, m.variants.label));
    if (m.variants2) dims.push(sel('variant2', m.variants2.options.map(x => [x, x]), pick.variant2, m.variants2.label));
    if (s.in === 'structure') dims.push(`<span class="b-fixed">${m.core ? 'fills the block cores' : 'fills the stud depth'}</span>`);
    // a cavity fill only exists if the chosen structure has room for it (studs, or CMU cores)
    const st = type.slots.find(x => x.slot === 'structure');
    const stM = st ? cat.byId.get(state.config.slots.structure.id) : null;
    if (s.in === 'structure' && stM && !(m.core ? stM.kind === 'cmu' : stM.kind === 'stud')) {
      return `${head}<div class="b-slot off" data-slot="${s.slot}"><span class="b-slot-name">${esc(label)}</span>
        <p class="b-note">Not available with ${esc(stM.name.toLowerCase())}.</p></div>`;
    }
    const locked = s.options.length === 1;
    return `${head}<div class="b-slot${pick.on ? '' : ' off'}" data-slot="${s.slot}">
      <div class="b-slot-head">
        ${s.optional ? `<label class="f-check"><input type="checkbox" data-on ${pick.on ? 'checked' : ''}> ${esc(label)}</label>` : `<span class="b-slot-name">${esc(label)}</span>`}
      </div>
      ${pick.on ? `<select data-k="id" ${locked ? 'disabled' : ''} aria-label="${esc(label)}">${options}</select>
      ${dims.length ? `<div class="b-dims">${dims.join('')}</div>` : ''}
      ${noteFor(m)}` : ''}
    </div>`;
  }).join('');

  $('slots').querySelectorAll('.b-slot').forEach(el => {
    const slot = el.dataset.slot;
    el.querySelector('[data-on]')?.addEventListener('change', e => change(slot, { on: e.target.checked }));
    el.querySelectorAll('select[data-k]').forEach(x => x.addEventListener('change', () => {
      const k = x.dataset.k;
      const v = k === 't' || k === 'spacing' ? +x.value : x.value;
      change(slot, { [k]: v });
    }));
  });
}

function sel(k, opts, cur, aria) {
  return `<select data-k="${k}" aria-label="${aria}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}

function noteFor(m) {
  const bits = [];
  if (m.origin === 'biogenic') bits.push('plant-based');
  if (m.plants?.length) bits.push('made at ' + m.plants.map(p => p.name).join(', '));
  const tip = m.tip ? `<p class="b-note">${esc(m.tip)}</p>` : '';
  return (bits.length ? `<p class="b-note">${esc(cap(bits.join(' · ')))}</p>` : '') + tip;
}

function change(slot, patch) {
  state.config = setSlot(state.cat, state.config, slot, patch);
  render();
}

// ---------- Save / reset ----------

$('btnReset').addEventListener('click', () => {
  state.config = structuredClone(state.base);
  render();
});

$('btnSave').addEventListener('click', () => {
  const name = $('bTitle').value.trim() || state.cat.typeById.get(state.config.type).name;
  const a = toLibraryAssembly(state.cat, state.config, { id: state.userId ?? undefined, name });
  saveUserAssembly(a);
  state.userId = a.id;
  state.base = structuredClone(state.config);
  $('saveNote').innerHTML = `Saved “${esc(name)}”. Press ADD TO PROJECT SELECTION to apply it on Apply &amp; results, or <a class="link" href="assembly.html?id=${encodeURIComponent(a.id)}">see its detail page</a>.`;
  if (state.src === 'mine') renderPicker();
});
