// Page 4, Suggested Assemblies (Sabina, Dec 9 2026). Every suggestion works in the project's climate
// zone; the set covers her criteria (glazing, innovative, north/south walls, embodied carbon, U/R,
// cost, best compromise), one card per distinct assembly, tagged with every criterion it meets
// (suggest-engine.js suggestSet). Each card: enlarged assembly with a checkmark top right, the name,
// white tags, and a dropdown with the numbers colored by quartile among all assemblies that work in
// the zone: green (best 25%), yellow-orange, red (worst 25%). The Selected Assemblies window on the right starts blank each time the
// page opens; the checkmarks fill it. Its Customize Assembly button opens Customize Assembly
// (assembly.html) in this window, where the assembly to customize is picked; Browse Vocabulary
// opens the vocabulary page.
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
import { ripple, liveList } from './motion.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SUGGEST_KEY = 'buildskin:suggestions';
const TAG_LABEL = Object.fromEntries(TAGS.map(t => [t.id, t.label]));

const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? 'm=' + encodeURIComponent(massingId) : '';
mountHead($('head'), { zone: true, massing: true, surfaces: massingId ? 'skin.html?' + mq : 'skin.html' });
if (massingId) $('continue').href = 'calculator.html?' + mq;
if (massingId) $('customize').href = 'assembly.html?' + mq;

// Selected Assemblies is blank when the page opens (Sabina, Dec 9), except when coming back from
// the Vocabulary page (same window: back button or its header link), which shares the selection
const backNav = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
if (!backNav && !sessionStorage.getItem('buildskin:keepSelection')) storageSet('buildskin:selection', []);
sessionStorage.removeItem('buildskin:keepSelection');

const site = loadSite(); // from the Climate Zone page
let lib = null; // library assemblies by id (dataset + Revit + mine), see assemblies.js
let cards = [];
let rippled = false; // the cards ripple in once, not on every redraw

const withM = url => url + (mq ? (url.includes('?') ? '&' : '?') + mq : '');
// Vocabulary opens in this window (Sabina, Dec 9), not a separate one
$('browse').addEventListener('click', () => { location.href = withM('build.html?view=vocab'); });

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
  if (!rippled) { rippled = true; ripple($('cards')); }
  // a click anywhere on the assembly's window adds or removes it, not just on the check (Sabina, Dec 9)
  $('cards').querySelectorAll('.sg-draw').forEach(d => d.addEventListener('click', () => {
    const id = d.querySelector('[data-check]').dataset.check;
    if (isSelected(id)) removeFromSelection(id);
    else addToSelection(id);
    renderCards();
    renderSelected();
  }));
}

// ---------- Selected Assemblies window ----------

// tags a selected assembly earned as a suggestion (none for ones added from the vocabulary or builder)
const tagsOf = id => cards.find(c => c.id === id)?.tags ?? [];

const setSelList = liveList($('selList')); // added assemblies slide in, removed ones fade out
function renderSelected() {
  if (!lib) return;
  const ids = getSelection().filter(id => lib.has(id));
  setSelList(ids.map(id => {
    const a = lib.get(id);
    return `<li data-key="${esc(id)}"><div class="sg-sel-item">
      <span class="win sg-sel-thumb">${assemblySVG(a.layers, { w: 24, h: 34, gap: 6, title: a.name })}</span>
      <span class="sg-sel-txt">${esc(a.name)}${tagsOf(id).length ? `<span class="sg-tags">${tagsOf(id).map(t => `<span class="sg-tag">${esc(TAG_LABEL[t])}</span>`).join('')}</span>` : ''}</span>
    </div></li>`;
  }).join(''));
}

