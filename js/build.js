// Exterior Wall Assembly Vocabulary (build.html), opened in the same window from Suggested Assemblies
// (Browse Vocabulary). Sabina, Dec 9: one page only. Customize Assembly opens assembly.html in the
// same window, where the assembly to customize is picked.
// The basket is the same one as on Suggested Assemblies and shares its selection (selection.js),
// so assemblies already selected there stay selected here.
import { storageGet } from './common.js';
import { mountHead } from './sketch-head.js';
import { loadSite, zoneName } from './site.js';
import { workingSet, rank, TAGS, runnersUp } from './suggest-engine.js';
import { dsAssemblyById, materialById, finishById } from './dataset.js';
import { assemblySVG } from './axon.js';
import { loadAssemblies } from './assemblies.js';
import { getCurrentMassingId } from './massings.js';
import { getSelection, onSelectionChange, removeFromSelection, addToSelection, isSelected } from './selection.js';
import { infoHTML } from './assembly-info.js';
import { ripple, rise, liveList } from './motion.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const el = {
  filters: $('vcFilters'),
  zone: $('vcZone'),
  cards: $('vcCards'),
  selList: $('selList'),
  customize: $('customize'),
  continue: $('continue'),
};

const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? '?m=' + encodeURIComponent(massingId) : '';
// Same header as the other step pages (Sabina, Dec 9)
mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq });
el.continue.href = 'calculator.html' + mq;
el.customize.href = 'assembly.html' + mq;

// ---------- State ----------
let library = []; // dataset + Revit + saved assemblies (assemblies.js), not the custom category
let all = new Map(); // every library assembly by id, for the basket
const openInfo = new Set(); // ids of cards whose More info dropdown is open, kept across re-renders

// ---------- Vocabulary ----------
// Sabina, Dec 9: first the project's climate zone, then every assembly that works there (the same
// zone check as Suggested Assemblies: meets the zone's U target, no moisture-sensitive materials in
// humid zones), walls first and glazing last, best ranked first; then "Assemblies for Other Climate
// Zones", all the rest. Each one: a white window with the checkbox that adds it to (or removes it
// from) Selected Assemblies, its name, the tags it earned on Suggested Assemblies (white) and grey
// tags for 2nd and 3rd place in a category. A filter menu on the left, and the
// Selected Assemblies basket on the right.
const TAG_LABEL = Object.fromEntries(TAGS.map(t => [t.id, t.label]));
// grey tags (2nd and 3rd place) say low / good, not lowest / best (Sabina, Dec 9)
const TAG2_LABEL = {
  ...TAG_LABEL,
  north: 'Good for North-Facing Walls', south: 'Good for South-Facing Walls', eastwest: 'Good for East/West-Facing Walls',
  carbon: 'Low Embodied Carbon', thermal: 'Good U / R values', cost: 'Low Cost',
};
const matName = id => materialById.get(id)?.name ?? id;
const roleMats = (d, roles) => [...new Set(d.layers.flatMap(l => (roles.includes(l.role) ? [l.material_id, ...(l.parallel ?? []).map(q => q.material_id)] : [])).filter(Boolean).map(matName))];
// Filter groups: name -> materials of an assembly (dataset assemblies only)
const FACETS = [
  { id: 'finish', label: 'Exterior Finish', of: d => [matName(finishById.get(d.finish_id)?.material_id ?? d.layers.find(l => l.role === 'finish')?.material_id)].filter(Boolean) },
  { id: 'insulation', label: 'Insulation', of: d => roleMats(d, ['insulation', 'structure_insulation']) },
  { id: 'structure', label: 'Structural Material', of: d => roleMats(d, ['structure', 'structure_insulation']) },
  { id: 'glazing', label: 'Glazing', of: d => roleMats(d, ['glazing']) },
];
const filters = Object.fromEntries(FACETS.map(f => [f.id, new Set()]));
const openFacets = new Set();
let zoneOnly = false; // top of the filter menu: this climate zone only, or show all (Sabina, Dec 9)
const passes = a => FACETS.every(f => {
  if (!filters[f.id].size) return true;
  const d = dsAssemblyById.get(a.id);
  return !!d && f.of(d).some(v => filters[f.id].has(v));
});
const byRankOrder = order => (x, y) => (order.get(x.id) ?? 1e9) - (order.get(y.id) ?? 1e9);

function renderFilters() {
  const ds = library.map(a => dsAssemblyById.get(a.id)).filter(Boolean);
  const any = FACETS.some(f => filters[f.id].size);
  const zl = loadSite()?.label ?? '';
  const hadClear = !!el.filters.querySelector('.vc-clear');
  el.filters.innerHTML = `<h2 class="vc-f-h">Filter${any ? ' <button type="button" class="link vc-clear" data-clear>Clear</button>' : ''}</h2>
    <div class="vc-scope" role="radiogroup" aria-label="Climate zone">
      <button type="button" role="radio" data-zone="1" aria-checked="${zoneOnly}">Zone ${esc(zl)} Only</button>
      <button type="button" role="radio" data-zone="0" aria-checked="${!zoneOnly}">Show All</button>
    </div>` + FACETS.map(f => {
    const vals = [...new Set(ds.flatMap(f.of))].sort((x, y) => x.localeCompare(y));
    if (!vals.length) return '';
    const n = filters[f.id].size;
    return `<details class="vc-f" data-facet="${f.id}"${openFacets.has(f.id) || n ? ' open' : ''}>
      <summary>${esc(f.label)}${n ? ` (${n})` : ''}</summary>
      ${vals.map(v => `<label class="vc-opt"><input type="checkbox" value="${esc(v)}"${filters[f.id].has(v) ? ' checked' : ''}> ${esc(v)}</label>`).join('')}
    </details>`;
  }).join('');
  if (any && !hadClear) rise(el.filters.querySelector('.vc-clear')); // Clear fades in when a filter turns on
}

function cardHTML(a, { tags, second }) {
  const on = isSelected(a.id);
  const main = tags.get(a.id) ?? [];
  const grey = (second.get(a.id) ?? []).filter(t => !main.includes(t));
  const action = `${on ? 'Remove from' : 'Add to'} Selected Assemblies`;
  return `<article class="sg-card">
      <div class="win sg-draw${on ? ' on' : ''}">
        <button type="button" class="sg-check" data-check="${esc(a.id)}" aria-pressed="${on}" aria-label="${action}" title="${action}">${on ? '✓' : ''}</button>
        ${assemblySVG(a.layers, { w: 24, h: 34, gap: 7, title: a.name })}
      </div>
      <h2 class="sg-name">${esc(a.name)}</h2>
      <div class="sg-tags">${main.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}${grey.map(t => `<span class="sg-tag vc-tag2" title="2nd or 3rd place">${esc(TAG2_LABEL[t] ?? t)}</span>`).join('')}</div>
      <details class="sg-more" data-info="${esc(a.id)}"${openInfo.has(a.id) ? ' open' : ''}>
        <summary>More info</summary>
        <div class="win sg-info">${infoHTML(a)}</div>
      </details>
    </article>`;
}

// animate: the cards ripple in (first view and filter changes; not when a checkbox redraws them)
function renderVocab({ animate = false } = {}) {
  const site = loadSite();
  if (site?.zone == null) {
    el.zone.innerHTML = '<a href="climate.html">Set the Climate Zone</a>';
    el.cards.innerHTML = '';
    return;
  }
  const zoneText = `Climate Zone ${site.label} ${zoneName(site.zone, site.moisture)}`;
  if (el.zone.textContent && el.zone.textContent !== zoneText) rise(el.zone); // the heading fades to its new zone
  el.zone.textContent = zoneText;
  if (!el.filters.childElementCount) renderFilters();

  const lib = new Map(library.map(a => [a.id, a]));
  const order = new Map(rank(site, { includeGlazed: true }).ranked.map((r, i) => [r.a.id, i]));
  const sorted = byRankOrder(order);
  const inLibrary = list => list.filter(a => lib.has(a.id)).map(a => lib.get(a.id)).sort(sorted);
  const ctx = {
    tags: new Map((storageGet('buildskin:suggestions', null)?.items ?? []).map(it => [it.id, it.tags ?? []])),
    second: runnersUp(site),
  };

  const ws = workingSet(site);
  const working = [...inLibrary(ws?.opaque ?? []), ...inLibrary(ws?.glazed ?? [])];
  const works = new Set(working.map(a => a.id));
  const others = library.filter(a => !works.has(a.id)).sort(sorted);
  const shown = working.filter(passes);
  const shownOthers = zoneOnly ? [] : others.filter(passes);
  const card = a => cardHTML(a, ctx);

  el.cards.innerHTML = (shown.length ? shown.map(card).join('')
    : `<p class="s-empty">${works.size ? 'Nothing here matches the filter.' : `Nothing in the dataset works in zone ${esc(site.label)}.`}</p>`)
    + (shownOthers.length ? `<h2 class="vc-sec">Assemblies for Other Climate Zones</h2>${shownOthers.map(card).join('')}` : '');
  if (animate) ripple(el.cards);
}

// ---------- Selected Assemblies basket (same as on Suggested Assemblies) ----------

const setSelList = liveList(el.selList); // added assemblies slide in, removed ones fade out
function renderSelected() {
  const tagsById = new Map((storageGet('buildskin:suggestions', null)?.items ?? []).map(it => [it.id, it.tags ?? []]));
  setSelList(getSelection().filter(id => all.has(id)).map(id => {
    const a = all.get(id);
    const tags = tagsById.get(id) ?? [];
    return `<li data-key="${esc(id)}"><div class="sg-sel-item">
      <span class="win sg-sel-thumb">${assemblySVG(a.layers, { w: 24, h: 34, gap: 6, title: a.name })}</span>
      <span class="sg-sel-txt">${esc(a.name)}${tags.length ? `<span class="sg-tags">${tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}</span>` : ''}</span>
    </div></li>`;
  }).join(''));
}

function renderAll(opts) {
  renderVocab(opts);
  renderSelected();
}

// ---------- Events (delegated: bound once, survive re-renders) ----------

el.cards.addEventListener('click', e => {
  // a click anywhere on the assembly's window adds or removes it, not just on the check (Sabina, Dec 9)
  const check = e.target.closest('.sg-draw')?.querySelector('.sg-check[data-check]');
  if (!check) return;
  const id = check.dataset.check;
  if (isSelected(id)) removeFromSelection(id);
  else addToSelection(id);
  renderAll();
});
// `toggle` does not bubble, so listen in the capture phase
el.cards.addEventListener('toggle', e => {
  const id = e.target.dataset?.info;
  if (id == null) return;
  if (e.target.open) openInfo.add(id); else openInfo.delete(id);
}, true);

el.filters.addEventListener('toggle', e => {
  const facet = e.target.dataset?.facet;
  if (facet == null) return;
  if (e.target.open) openFacets.add(facet); else openFacets.delete(facet);
}, true);
el.filters.addEventListener('change', e => {
  const input = e.target.closest('input[type="checkbox"]');
  const facet = input?.closest('[data-facet]')?.dataset.facet;
  if (!facet) return;
  if (input.checked) filters[facet].add(input.value); else filters[facet].delete(input.value);
  renderFilters();
  renderVocab({ animate: true });
});
el.filters.addEventListener('click', e => {
  const zone = e.target.closest('[data-zone]');
  if (zone) {
    zoneOnly = zone.dataset.zone === '1';
  } else if (e.target.closest('[data-clear]')) {
    for (const s of Object.values(filters)) s.clear();
  } else {
    return;
  }
  renderFilters();
  renderVocab({ animate: true });
});

// Back to Suggested Assemblies (header link): keep the selection made here, as with the back button
document.addEventListener('click', e => {
  if (e.target.closest('a[href^="suggest.html"]')) sessionStorage.setItem('buildskin:keepSelection', '1');
});

// ---------- Init ----------

async function loadLibrary() {
  const data = await loadAssemblies();
  all = new Map(data.assemblies.map(a => [a.id, a]));
  library = data.assemblies.filter(a => a.category !== 'custom');
}

init();

async function init() {
  await loadLibrary();
  renderAll({ animate: true });
  // another window (e.g. Suggested Assemblies) changed the selection or saved assemblies
  onSelectionChange(() => loadLibrary().then(renderAll));
}
