// Page 4, Assemblies: up to three suggestions per wall orientation (north, south, … read from the
// massing, model north = -Z), or for the whole building, left to right, each with why it
// works and how it compares with the others; the custom builder and the full vocabulary are links
// that open in their own windows (page 5). Anything can be added to
// the project selection, which page 6 applies to the massing.
import { mountNav, storageGet, storageSet } from './common.js';
import { loadCatalog, caption, layersOf } from './catalog.js';
import { suggest, FACING_NAME } from './suggest-engine.js';
import { buildMassing } from './massing-core.js';
import { getMassing, listMassings, loadMassingText } from './massings.js';
import { loadSite, zoneName } from './site.js';
import { assemblySVG } from './axon.js';
import { loadFloorSet } from './floors-data.js';
import { getCurrentMassingId } from './massings.js';
import { loadAssemblies } from './assemblies.js';
import { getSelection, removeFromSelection, selectConfig, selectedIdFor, onSelectionChange } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SUGGEST_KEY = 'buildskin:suggestions';
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

mountNav($('nav'), 2);
const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? 'm=' + encodeURIComponent(massingId) : '';
if (massingId) {
  $('back').href = 'skin.html?' + mq;
  $('siteEdit').href = 'massing.html?' + mq + '#location';
  $('continue').href = 'calculator.html?' + mq;
}

let cat = null;
let picks = [];
// Wall area by compass orientation, from the massing: [{ id: 'N', area, count }], largest first
let facings = [];
let facing = storageGet('buildskin:facing', null); // null = whole building
const site = loadSite(); // set on Project input: { name, region, lat, lon, zone, moisture, label, ... }

// Page 5 windows: one named window each, so clicking again brings the same window forward
const openWindow = (view, extra = '') => {
  const w = window.open(`build.html?view=${view}${mq ? '&' + mq : ''}${extra}`, 'buildskin-' + view, 'width=1360,height=900');
  w?.focus();
};
$('openVocab').addEventListener('click', () => openWindow('vocab'));
$('openBuilder').addEventListener('click', () => openWindow('custom'));

init();

async function init() {
  cat = await loadCatalog();
  // Stories from the floors set on the Skin viewer
  const set = loadFloorSet(massingId);
  const counts = [set.all?.count, ...Object.values(set.volumes ?? {}).map(v => v?.count)].filter(Boolean);
  const stories = counts.length ? Math.max(...counts) : storageGet('buildskin:stories', null);
  if (stories) $('stories').value = stories;
  $('stories').title = counts.length ? `From the floors on the Skin viewer: ${Math.max(...counts)}` : 'Set the floors on the Skin viewer, or type it here';
  $('glazed').checked = !!storageGet('buildskin:includeGlazed', false);
  showSite();
  await loadFacings();
  if (site) run();
  await renderTray();
  onSelectionChange(() => {
    renderCards();
    renderTray();
  });
}

function showSite() {
  if (!site) return;
  $('czValue').textContent = site.label;
  $('czName').textContent = zoneName(site.zone, site.moisture);
  $('place').textContent = [site.name, site.region].filter(Boolean).join(', ');
}

// 'input' (debounced) rather than 'change': a change event fires on blur, which would re-render
// the cards under the pointer when the user clicks one right after typing
let storiesTimer = 0;
$('stories').addEventListener('input', () => {
  clearTimeout(storiesTimer);
  storiesTimer = setTimeout(() => {
    const v = Math.round(+$('stories').value);
    storageSet('buildskin:stories', v > 0 ? v : null);
    run();
  }, 350);
});
$('glazed').addEventListener('change', () => {
  storageSet('buildskin:includeGlazed', $('glazed').checked);
  run();
});

// ---------- Wall orientations ----------

const ORDER = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const fmtSF = a => Math.round(a).toLocaleString('en-US') + ' SF';

async function loadFacings() {
  try {
    const info = (await getMassing(massingId)) ?? (await listMassings())[0];
    if (!info) return;
    const m = buildMassing(await loadMassingText(info), info);
    const by = new Map();
    for (const w of m.surfaces.filter(x => x.kind === 'wall')) {
      const g = by.get(w.orientation) ?? { id: w.orientation, area: 0, count: 0 };
      g.area += w.area;
      g.count++;
      by.set(w.orientation, g);
    }
    // keep orientations with a real share of the facade (slivers would only add noise)
    const total = [...by.values()].reduce((a, g) => a + g.area, 0);
    facings = [...by.values()].filter(g => g.area >= 0.02 * total).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  } catch {
    facings = [];
  }
  if (facing && !facings.some(f => f.id === facing)) facing = null;
  // first visit: start on the first orientation rather than the whole building
  let chosen = true;
  try { chosen = localStorage.getItem('buildskin:facing') !== null; } catch { /* storage unavailable */ }
  if (facing === null && facings.length && !chosen) facing = facings[0].id;
  renderFacings();
}

function renderFacings() {
  const el = $('facings');
  if (!facings.length) { el.hidden = true; return; }
  el.hidden = false;
  const tab = (id, label, sub) => `<button type="button" role="tab" class="ax-face${facing === id ? ' on' : ''}" aria-selected="${facing === id}" data-face="${id ?? ''}">${label}<small>${sub}</small></button>`;
  const total = facings.reduce((a, g) => a + g.area, 0);
  el.innerHTML = `<span class="ax-k">WALLS FACING</span>` +
    facings.map(f => tab(f.id, capitalize(FACING_NAME[f.id]), fmtSF(f.area))).join('') +
    tab(null, 'Whole building', fmtSF(total));
  el.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => {
    facing = b.dataset.face || null;
    storageSet('buildskin:facing', facing);
    renderFacings();
    run();
  }));
}

// ---------- Suggestions (left) ----------

function run() {
  if (!cat || !site) return;
  const stories = +$('stories').value > 0 ? Math.round(+$('stories').value) : null;
  picks = suggest(cat, site, { stories, includeGlazed: $('glazed').checked, facing });
  storageSet(SUGGEST_KEY, {
    at: new Date().toISOString(),
    site: { name: site.name, label: site.label },
    stories,
    facing,
    items: picks.map(p => ({ config: p.config, reasons: p.reasons })),
  });
  renderCards();
}

// How each suggestion compares with the others shown. Only what the data supports:
// thickness and nominal R from the layers; embodied carbon ranked by material type (no EPD numbers
// in the catalog yet); travel from the nearest plant where the catalog lists plants; cost not in the data.
function compareRows(picks) {
  const n = picks.length;
  const facts = picks.map(p => {
    const layers = p.layers ?? layersOf(cat, p.config);
    const depth = layers.reduce((a, l) => a + (l.thickness_in ?? 0), 0);
    const far = Math.max(0, ...(p.notes?.distances ?? []).map(d => d.km));
    return {
      depth,
      depthSure: layers.every(l => l.thickness_in != null),
      r: p.notes?.r ?? null,
      rSure: !(p.notes?.unknownInsul?.length),
      carbon: p.parts?.carbon ?? null,
      travel: p.parts?.distance ?? null,
      far: far || null,
    };
  });
  const rank = (i, key, { low, high, mid = 'In between' }) => {
    const vals = facts.map(f => f[key]).filter(v => v != null);
    const v = facts[i][key];
    if (n < 2 || v == null || vals.length < 2) return null;
    const min = Math.min(...vals), max = Math.max(...vals);
    if (Math.abs(max - min) < 1e-6) return { text: 'Same as the others', best: false };
    if (Math.abs(v - min) < 1e-6) return { text: low.text, best: low.best };
    if (Math.abs(v - max) < 1e-6) return { text: high.text, best: high.best };
    return { text: mid, best: false };
  };
  const of = n === 3 ? 'of the three' : 'of the two';
  const others = (i, fmt, key) => picks.map((_, j) => j).filter(j => j !== i && facts[j][key] != null).map(j => fmt(facts[j][key])).join(', ');
  return picks.map((_, i) => {
    const f = facts[i];
    const rows = [];
    const inch = v => (Math.round(v * 4) / 4).toString().replace(/\.0+$/, '') + ' in';
    const tD = rank(i, 'depth', { low: { text: `Thinnest ${of}`, best: true }, high: { text: `Thickest ${of}`, best: false } });
    rows.push(['Thickness', `${f.depthSure ? '' : '≈ '}${inch(f.depth)}`, tD, n > 1 ? 'others ' + others(i, inch, 'depth') : '']);
    if (f.r != null) {
      // ranked only when every suggestion's insulation R is sourced; otherwise the numbers are not comparable
      const allSure = facts.every(x => x.rSure);
      const tR = allSure ? rank(i, 'r', { low: { text: `Least insulating ${of}`, best: false }, high: { text: `Most insulating ${of}`, best: true } }) : null;
      rows.push(['Thermal (R)', `R-${f.r.toFixed(1)}${f.rSure ? '' : '+'}`, tR, (n > 1 ? 'others ' + others(i, v => 'R-' + v.toFixed(1), 'r') : '') + (f.rSure ? (allSure ? '' : ' · not ranked: another suggestion has insulation without a sourced R') : ' · not ranked: some insulation R not sourced yet')]);
    }
    const tC = rank(i, 'carbon', { low: { text: `Likely highest ${of}`, best: false }, high: { text: `Likely lowest ${of}`, best: true } });
    rows.push(['Embodied carbon', tC ? '' : '—', tC, 'Ranked by material type (plant-based, mineral, metal, plastic). No EPD figures yet.']);
    const tT = rank(i, 'travel', { low: { text: `Travels farthest ${of}`, best: false }, high: { text: `Travels least ${of}`, best: true } });
    rows.push(['Material travel', f.far ? `Up to ${f.far.toLocaleString('en-US')} km` : '', tT, f.far ? 'to the nearest listed plant' : 'Plant locations not listed for these materials']);
    rows.push(['Cost', 'No data yet', null, 'Cost per SF is not in the catalog yet']);
    return rows;
  });
}

function cmpHTML(rows) {
  return `<dl class="ax-cmp">${rows.map(([label, value, tag, note]) => `<div title="${esc(note ?? '')}"><dt>${esc(label)}</dt><dd>${tag ? `<span class="${tag.best ? 'best' : ''}">${esc(tag.text)}</span>` : ''}${value ? `<small>${esc(value)}</small>` : tag ? '' : '<small>—</small>'}</dd></div>`).join('')}</dl>`;
}

function renderCards() {
  if (!cat || !site) return;
  const where = site.name ? `${site.name}, zone ${site.label}` : `zone ${site.label}`;
  if (!picks.length) {
    $('cards').innerHTML = `<p class="s-empty">Nothing in the catalog fits ${esc(where)} well enough to suggest. Explore the wall assembly vocabulary instead.</p>`;
    return;
  }
  const cmp = compareRows(picks);
  $('cards').innerHTML = picks.map((p, i) => {
    const type = cat.typeById.get(p.config.type);
    const r = p.reasons;
    const on = !!selectedIdFor(p.config);
    // lead with a reason the other suggestions don't share
    const lead = r.why.find(w => !picks.every(q => q.reasons.why.includes(w))) ?? r.why[0] ?? '';
    return `<article class="ax-card${on ? ' on' : ''}">
      <div class="ax-card-head"><span class="ax-k">${facing ? FACING_NAME[facing].toUpperCase() + ' WALLS · ' : ''}SUGGESTION ${i + 1}</span>${on ? '<span class="ax-badge">Selected</span>' : ''}</div>
      <h2 class="ax-name">${esc(type.name)}</h2>
      <div class="ax-draw">${assemblySVG(p.layers ?? layersOf(cat, p.config), { w: 24, h: 34, gap: 6, title: type.name })}</div>
      ${r.facing ? `<p class="ax-why ax-fwhy">${esc(r.facing)}</p>` : ''}
      <p class="ax-why">${esc(lead)}</p>
      ${cmpHTML(cmp[i])}
      <details class="ax-more">
        <summary>Layers and notes</summary>
        <p>${esc(capitalize(caption(cat, p.config)))}</p>
        ${r.why.length > 1 ? `<ul>${r.why.filter(w => w !== lead).map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        ${r.caution.length ? `<ul class="s-caution">${r.caution.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        <p class="s-ref">Assembly type after ${esc(r.ref)}</p>
      </details>
      <div class="ax-acts">
        <button type="button" class="btn ${on ? 'muted' : 'primary'}" data-add="${i}">${on ? '✓ Selected' : 'Add to selection'}</button>
        <button type="button" class="ax-link" data-custom="${i}">Customize ↗</button>
      </div>
    </article>`;
  }).join('');
  $('cards').querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const p = picks[+b.dataset.add];
    const id = selectedIdFor(p.config);
    if (id) removeFromSelection(id);
    else selectConfig(cat, p.config, cat.typeById.get(p.config.type).name);
    renderCards();
    renderTray();
  }));
  $('cards').querySelectorAll('[data-custom]').forEach(b => b.addEventListener('click', () => openWindow('custom', '&s=' + b.dataset.custom)));
}

// ---------- Selection tray ----------

async function renderTray() {
  const { assemblies } = await loadAssemblies();
  const byId = new Map(assemblies.map(a => [a.id, a]));
  const ids = getSelection().filter(id => byId.has(id));
  $('tray').innerHTML = ids.map(id => `<span class="ax-chip">${esc(byId.get(id).name)}<button type="button" data-rm="${esc(id)}" title="Remove from the selection" aria-label="Remove ${esc(byId.get(id).name)}">×</button></span>`).join('');
  $('tray').querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
    removeFromSelection(b.dataset.rm);
    renderTray();
    renderCards();
  }));
  $('summary').textContent = ids.length ? `${ids.length} SELECTED` : 'NOTHING SELECTED YET';
}
