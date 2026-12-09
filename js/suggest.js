// Page 4, Suggested Assemblies (Sabina, Dec 9 2026). Every suggestion works in the project's climate
// zone; the set covers her criteria (glazing, innovative, north/south walls, embodied carbon, U/R,
// cost, best compromise), one card per distinct assembly, tagged with every criterion it meets
// (suggest-engine.js suggestSet). Each card: enlarged assembly with a checkmark top right, the name,
// white tags, and a dropdown with the numbers colored by quartile among all assemblies that work in
// the zone: green (best 25%), yellow-orange, red (worst 25%). The Selected Assemblies window on the right starts blank each time the
// page opens; the checkmarks fill it. Its Customize Assembly button arms a mode in which clicking a
// selected assembly opens it for customizing; Browse Vocabulary opens the vocabulary window.
import { storageSet } from './common.js';
import { mountHead } from './sketch-head.js';
import { suggestSet, workingSet, TAGS } from './suggest-engine.js';
import { DS, DS_ERRORS } from './dataset.js';
import { buildMassing } from './massing-core.js';
import { getMassing, listMassings, loadMassingText, getCurrentMassingId } from './massings.js';
import { loadSite } from './site.js';
import { assemblySVG } from './axon.js';
import { loadAssemblies } from './assemblies.js';
import { getSelection, removeFromSelection, addToSelection, isSelected, onSelectionChange } from './selection.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SUGGEST_KEY = 'buildskin:suggestions';
const TAG_LABEL = Object.fromEntries(TAGS.map(t => [t.id, t.label]));

const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? 'm=' + encodeURIComponent(massingId) : '';
mountHead($('head'), { zone: true, massing: true, surfaces: massingId ? 'skin.html?' + mq : 'skin.html' });
if (massingId) $('continue').href = 'calculator.html?' + mq;

// Selected Assemblies is blank when the page opens (Sabina, Dec 9)
storageSet('buildskin:selection', []);

const site = loadSite(); // from the Climate Zone page
let lib = null; // library assemblies by id (dataset + Revit + mine), see assemblies.js
let cards = [];
let customizing = false;

// Page 5 windows: one named window each, so clicking again brings the same window forward
const openWindow = (url, name) => window.open(url, name, 'width=1360,height=900')?.focus();
const withM = url => url + (mq ? (url.includes('?') ? '&' : '?') + mq : '');
$('browse').addEventListener('click', () => openWindow(withM('build.html?view=vocab'), 'buildskin-vocab'));
$('customize').addEventListener('click', () => {
  customizing = !customizing;
  renderSelected();
});

init();

async function init() {
  lib = new Map((await loadAssemblies()).assemblies.map(a => [a.id, a]));
  const facings = await loadFacings();
  if (site) {
    const set = suggestSet(site, { facings });
    const ws = workingSet(site);
    if (ws) pools = { opaque: ws.opaque, glazed: ws.glazed };
    cards = set.cards.filter(c => lib.has(c.id));
    storageSet(SUGGEST_KEY, {
      at: new Date().toISOString(),
      site: { name: site.name, label: site.label },
      items: cards.map(c => ({ id: c.id, tags: c.tags })),
    });
  }
  renderCards();
  renderSelected();
  onSelectionChange(() => {
    lib = null;
    loadAssemblies().then(d => {
      lib = new Map(d.assemblies.map(a => [a.id, a]));
      renderCards();
      renderSelected();
    });
  });
}

// Compass letters of the massing's walls (east/west suggestions only when it has east or west walls)
async function loadFacings() {
  try {
    const info = (await getMassing(massingId)) ?? (await listMassings())[0];
    if (!info) return [];
    const m = buildMassing(await loadMassingText(info), info);
    const walls = m.surfaces.filter(x => x.kind === 'wall');
    const total = walls.reduce((s, w) => s + w.area, 0);
    const by = new Map();
    for (const w of walls) by.set(w.orientation, (by.get(w.orientation) ?? 0) + w.area);
    return [...by].filter(([, area]) => area >= 0.02 * total).map(([id]) => id);
  } catch {
    return [];
  }
}

// ---------- Numbers in the dropdown, colored across the cards shown ----------

// [label, value(a) for coloring (lower is better), text(a)]; thickness last (Sabina)
const ROWS = [
  ['U-value', a => a.whole_system_U_W_m2K, a => `U-${(a.whole_system_U_W_m2K / 5.678).toFixed(3)} · ${a.whole_system_U_W_m2K} W/m²K`],
  ['R-value', a => -a.R_US, a => `R-${a.R_US}`],
  ['Embodied carbon', a => a.gwp_A1_A3_kgCO2e_m2, a => `${a.gwp_A1_A3_kgCO2e_m2} kg CO₂e/m²`],
  ['Material cost', a => a.material_cost_USD_sf, a => `$${a.material_cost_USD_sf.toFixed(2)}/SF`],
  ['Labor cost', a => a.labor_cost_USD_sf, a => `$${a.labor_cost_USD_sf.toFixed(2)}/SF`],
  ['Total cost', a => a.material_cost_USD_sf + a.labor_cost_USD_sf, a => `$${(a.material_cost_USD_sf + a.labor_cost_USD_sf).toFixed(2)}/SF`],
  ['Thickness', a => a.thickness_mm, a => `${(Math.round(a.thickness_mm / 25.4 * 4) / 4)} in · ${a.thickness_mm} mm`],
];
// Colors by quartile (Sabina, Dec 9): each value is placed among ALL the assemblies of the same
// kind that work in the zone (walls with walls, glazing with glazing), not only the cards shown.
// Best 25% = green, worst 25% = red, the middle 50% = yellow-orange.
let pools = { opaque: [], glazed: [] };
function grade(pool, val, v) {
  if (pool.length < 2) return 'mid';
  const vals = pool.map(val);
  const better = vals.filter(x => x < v - 1e-9).length;
  const same = vals.filter(x => Math.abs(x - v) <= 1e-9).length;
  const p = (better + same / 2) / vals.length; // 0 = best, 1 = worst
  return p <= 0.25 ? 'good' : p >= 0.75 ? 'bad' : 'mid';
}

function infoHTML(c) {
  const a = c.a;
  const pool = a.visibility === 'opaque' ? pools.opaque : pools.glazed;
  const rows = ROWS.map(([label, val, text]) => {
    const g = grade(pool, val, val(a));
    return `<div><dt>${esc(label)}</dt><dd class="v-${g}">${esc(text(a))}</dd></div>`;
  }).join('');
  const layers = a.layers.map(l => l.material_id ?? (l.role === 'ventilated_cavity' ? 'ventilated cavity' : 'air space'))
    .map(id => DS.materials.find(m => m.id === id)?.name ?? id);
  const why = c.tags.filter(t => c.why[t]).map(t => `<li>${esc(c.why[t])}</li>`).join('') +
    (c.caution ? `<li class="sg-caution">${esc(c.caution)}</li>` : '');
  return `<dl class="sg-nums">${rows}</dl>
    ${why ? `<ul class="sg-why">${why}</ul>` : ''}
    ${c.nearest ? `<p class="sg-note">No ${a.visibility === 'opaque' ? 'wall' : 'glazing'} in the dataset reaches the zone ${esc(site.label)} target; this is one of the closest.</p>` : ''}
    <p class="sg-note">Layers, outside to inside: ${esc(layers.join(' · '))}</p>
    <p class="sg-note">Fire rating: ${esc(a.fire_rating)}${a.fire_test_standard ? ` (${esc(a.fire_test_standard.split(" or ")[0])})` : ''}. ${esc(a.id)}, synthetic dataset values.</p>`;
}

function renderCards() {
  if (!lib) return;
  if (!site) return;
  if (!cards.length) {
    const missing = !DS.assemblies.length || !DS.profiles.length;
    $('cards').innerHTML = missing
      ? `<p class="s-empty">The assembly dataset did not load, so there is nothing to suggest. ${DS_ERRORS.map(e => `${esc(e.path)}: ${esc(e.problem)}`).join(' · ') || 'data/Dataset/data/assemblies.json or climate_profiles.json is empty'}.</p>`
      : `<p class="s-empty">Nothing in the dataset works in zone ${esc(site.label)}.</p>`;
    return;
  }
  const open = new Set([...$('cards').querySelectorAll('details[open]')].map(d => d.dataset.id));
  $('cards').innerHTML = cards.map(c => {
    const a = lib.get(c.id);
    const on = isSelected(c.id);
    return `<article class="sg-card">
      <div class="win sg-draw${on ? ' on' : ''}">
        <button type="button" class="sg-check" data-check="${esc(c.id)}" aria-pressed="${on}" aria-label="${on ? 'Remove from' : 'Add to'} Selected Assemblies" title="${on ? 'Remove from' : 'Add to'} Selected Assemblies">${on ? '✓' : ''}</button>
        ${assemblySVG(a.layers, { w: 24, h: 34, gap: 7, title: a.name })}
      </div>
      <h2 class="sg-name">${esc(a.name)}</h2>
      <div class="sg-tags">${c.tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t])}</span>`).join('')}</div>
      <details class="sg-more" data-id="${esc(c.id)}"${open.has(c.id) ? ' open' : ''}>
        <summary>More info</summary>
        <div class="win sg-info">${infoHTML(c)}</div>
      </details>
    </article>`;
  }).join('');
  alignSelected();
  $('cards').querySelectorAll('[data-check]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.check;
    if (isSelected(id)) removeFromSelection(id);
    else addToSelection(id);
    renderCards();
    renderSelected();
  }));
}

// ---------- Selected Assemblies window ----------

// tags a selected assembly earned as a suggestion (none for ones added from the vocabulary or builder)
const tagsOf = id => cards.find(c => c.id === id)?.tags ?? [];

function renderSelected() {
  $('customize').setAttribute('aria-pressed', String(customizing));
  $('customize').classList.toggle('primary', customizing);
  $('selList').classList.toggle('picking', customizing);
  if (!lib) return;
  const ids = getSelection().filter(id => lib.has(id));
  $('selList').innerHTML = ids.map(id => {
    const a = lib.get(id);
    return `<li><button type="button" class="sg-sel-item" data-open="${esc(id)}"${customizing ? '' : ' tabindex="-1"'}>
      <span class="win sg-sel-thumb">${assemblySVG(a.layers, { w: 24, h: 34, gap: 6, title: a.name })}</span>
      <span class="sg-sel-txt">${esc(a.name)}${tagsOf(id).length ? `<span class="sg-tags">${tagsOf(id).map(t => `<span class="sg-tag">${esc(TAG_LABEL[t])}</span>`).join('')}</span>` : ''}</span>
    </button></li>`;
  }).join('');
  $('selList').querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    if (!customizing) return;
    const id = b.dataset.open;
    // assemblies built in the builder reopen there; library assemblies open their detail page,
    // where insulation and the finish can be customized
    const url = id.startsWith('user-') ? `build.html?view=custom&u=${encodeURIComponent(id)}` : `assembly.html?id=${encodeURIComponent(id)}`;
    openWindow(withM(url), id.startsWith('user-') ? 'buildskin-custom' : 'buildskin-detail');
    customizing = false;
    renderSelected();
  }));
}

// The Selected Assemblies frame lines up with the assembly windows: top with the first row,
// bottom with the second row; the buttons sit right below it. Sabina, Dec 9. With one row only, the first row is used.
function alignSelected() {
  const wins = [...$('cards').querySelectorAll('.sg-draw')].map(w => w.getBoundingClientRect());
  if (!wins.length) return;
  const tops = [...new Set(wins.map(r => Math.round(r.top)))].sort((a, b) => a - b);
  const row = tops[Math.min(1, tops.length - 1)];
  const inRow = [...$('cards').querySelectorAll('.sg-card')].filter(c => Math.round(c.querySelector('.sg-draw').getBoundingClientRect().top) === row);
  const winBottom = Math.max(...inRow.map(c => c.querySelector('.sg-draw').getBoundingClientRect().bottom));
  const root = document.documentElement.style;
  root.setProperty('--sg-win-h', (winBottom - wins[0].top) + 'px');
}
window.addEventListener('resize', alignSelected);
// opening a dropdown pushes the second row down
$('cards').addEventListener('toggle', alignSelected, true);
