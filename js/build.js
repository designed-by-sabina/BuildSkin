// Exterior Wall Assembly Vocabulary (build.html), opened in its own window from Suggested Assemblies
// (Browse Vocabulary). Sabina, Dec 9: one page only; an assembly is customized on its detail page
// (assembly.html), reached from the Selected Assemblies basket's Customize Assembly button.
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

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const params = new URLSearchParams(location.search);
const massingId = params.get('m') ?? getCurrentMassingId();
const mq = massingId ? '?m=' + encodeURIComponent(massingId) : '';
// Same header as the other step pages (Sabina, Dec 9)
mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq });
$('continue').href = 'calculator.html' + mq;

let library = []; // dataset + Revit + saved assemblies (assemblies.js), not the custom category
let all = new Map(); // every library assembly by id, for the basket
let customizing = false;

init();

async function init() {
  const data = await loadAssemblies();
  all = new Map(data.assemblies.map(a => [a.id, a]));
  library = data.assemblies.filter(a => a.category !== 'custom');
  renderVocab();
  renderSelected();
  onSelectionChange(() => loadAssemblies().then(d => {
    all = new Map(d.assemblies.map(a => [a.id, a]));
    library = d.assemblies.filter(a => a.category !== 'custom');
    renderVocab();
    renderSelected();
  }));
}

// ---------- Vocabulary (?view=vocab) ----------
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

function renderFilters() {
  const ds = library.map(a => dsAssemblyById.get(a.id)).filter(Boolean);
  const any = FACETS.some(f => filters[f.id].size);
  const zl = loadSite()?.label ?? '';
  $('vcFilters').innerHTML = `<h2 class="vc-f-h">Filter${any ? ' <button type="button" class="link vc-clear" id="vcClear">Clear</button>' : ''}</h2>
    <div class="vc-scope" role="radiogroup" aria-label="Climate zone">
      <button type="button" role="radio" data-zone="1" aria-checked="${zoneOnly}">Zone ${esc(zl)} Only</button>
      <button type="button" role="radio" data-zone="0" aria-checked="${!zoneOnly}">Show All</button>
    </div>` + FACETS.map(f => {
    const vals = [...new Set(ds.flatMap(f.of))].sort((x, y) => x.localeCompare(y));
    if (!vals.length) return '';
    const n = filters[f.id].size;
    return `<details class="vc-f" data-f="${f.id}"${openFacets.has(f.id) || n ? ' open' : ''}>
      <summary>${esc(f.label)}${n ? ` (${n})` : ''}</summary>
      ${vals.map(v => `<label class="vc-opt"><input type="checkbox" value="${esc(v)}"${filters[f.id].has(v) ? ' checked' : ''}> ${esc(v)}</label>`).join('')}
    </details>`;
  }).join('');
  $('vcFilters').querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) openFacets.add(d.dataset.f); else openFacets.delete(d.dataset.f);
  }));
  $('vcFilters').querySelectorAll('input').forEach(i => i.addEventListener('change', () => {
    const set = filters[i.closest('details').dataset.f];
    if (i.checked) set.add(i.value); else set.delete(i.value);
    renderFilters();
    renderVocab();
  }));
  $('vcFilters').querySelectorAll('[data-zone]').forEach(b => b.addEventListener('click', () => {
    zoneOnly = b.dataset.zone === '1';
    renderFilters();
    renderVocab();
  }));
  $('vcClear')?.addEventListener('click', () => {
    for (const s of Object.values(filters)) s.clear();
    renderFilters();
    renderVocab();
  });
}

function renderVocab() {
  const site = loadSite();
  if (site?.zone == null) {
    $('vcZone').innerHTML = '<a href="climate.html">Set the Climate Zone</a>';
    $('vcCards').innerHTML = '';
    return;
  }
  $('vcZone').textContent = `Climate Zone ${site.label} ${zoneName(site.zone, site.moisture)}`;
  if (!$('vcFilters').childElementCount) renderFilters();
  const ws = workingSet(site);
  const lib = new Map(library.map(a => [a.id, a]));
  const order = new Map(rank(site, { includeGlazed: true }).ranked.map((r, i) => [r.a.id, i]));
  const byRank = list => list.filter(a => lib.has(a.id)).sort((x, y) => (order.get(x.id) ?? 1e9) - (order.get(y.id) ?? 1e9));
  const tags = new Map((storageGet('buildskin:suggestions', null)?.items ?? []).map(it => [it.id, it.tags ?? []]));
  const second = runnersUp(site);
  const card = d => {
    const a = lib.get(d.id);
    const on = isSelected(a.id);
    const main = tags.get(a.id) ?? [];
    const grey = (second.get(a.id) ?? []).filter(t => !main.includes(t));
    return `<article class="sg-card">
      <div class="win sg-draw${on ? ' on' : ''}">
        <button type="button" class="sg-check" data-id="${esc(a.id)}" aria-pressed="${on}" title="${on ? 'Remove from' : 'Add to'} Selected Assemblies">${on ? '✓' : ''}</button>
        ${assemblySVG(a.layers, { w: 24, h: 34, gap: 7, title: a.name })}
      </div>
      <h2 class="sg-name">${esc(a.name)}</h2>
      <div class="sg-tags">${main.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}${grey.map(t => `<span class="sg-tag vc-tag2" title="2nd or 3rd place">${esc(TAG2_LABEL[t] ?? t)}</span>`).join('')}</div>
    </article>`;
  };
  const working = [...byRank(ws?.opaque ?? []), ...byRank(ws?.glazed ?? [])];
  const works = new Set(working.map(a => a.id));
  const others = library.filter(a => !works.has(a.id))
    .sort((x, y) => (order.get(x.id) ?? 1e9) - (order.get(y.id) ?? 1e9));
  const shown = working.filter(passes), shownOthers = zoneOnly ? [] : others.filter(passes);
  $('vcCards').innerHTML = (shown.length ? shown.map(card).join('')
    : `<p class="s-empty">${works.size ? 'Nothing here matches the filter.' : `Nothing in the dataset works in zone ${esc(site.label)}.`}</p>`)
    + (shownOthers.length ? `<h2 class="vc-sec">Assemblies for Other Climate Zones</h2>${shownOthers.map(card).join('')}` : '');
  $('vcCards').querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id;
    if (isSelected(id)) removeFromSelection(id);
    else addToSelection(id);
    renderVocab();
    renderSelected();
  }));
  alignSelected();
}

// ---------- Selected Assemblies basket (same as on Suggested Assemblies) ----------

const suggestedTags = id => (storageGet('buildskin:suggestions', null)?.items ?? []).find(it => it.id === id)?.tags ?? [];

function renderSelected() {
  $('customize').setAttribute('aria-pressed', String(customizing));
  $('customize').classList.toggle('primary', customizing);
  $('selList').classList.toggle('picking', customizing);
  const ids = getSelection().filter(id => all.has(id));
  $('selList').innerHTML = ids.map(id => {
    const a = all.get(id);
    const tags = suggestedTags(id);
    return `<li><button type="button" class="sg-sel-item" data-open="${esc(id)}"${customizing ? '' : ' tabindex="-1"'}>
      <span class="win sg-sel-thumb">${assemblySVG(a.layers, { w: 24, h: 34, gap: 6, title: a.name })}</span>
      <span class="sg-sel-txt">${esc(a.name)}${tags.length ? `<span class="sg-tags">${tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}</span>` : ''}</span>
    </button></li>`;
  }).join('');
  $('selList').querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    if (!customizing) return;
    // the assembly's detail page is where it is customized (Sabina, Dec 9: one customize page)
    const id = b.dataset.open;
    window.open(`assembly.html?id=${encodeURIComponent(id)}${massingId ? '&m=' + encodeURIComponent(massingId) : ''}`, 'buildskin-detail', 'width=1360,height=900')?.focus();
    customizing = false;
    renderSelected();
  }));
}
$('customize').addEventListener('click', () => {
  customizing = !customizing;
  renderSelected();
});

// Like Suggested Assemblies: the basket's top lines up with the first row of assembly windows and
// its bottom with the second row's windows.
function alignSelected() {
  const wins = [...$('vcCards').querySelectorAll('.sg-draw')].map(w => w.getBoundingClientRect());
  if (!wins.length) return;
  const tops = [...new Set(wins.map(r => Math.round(r.top)))].sort((a, b) => a - b);
  const row = tops[Math.min(1, tops.length - 1)];
  const bottom = Math.max(...wins.filter(r => Math.round(r.top) === row).map(r => r.bottom));
  document.documentElement.style.setProperty('--sg-win-h', (bottom - wins[0].top) + 'px');
  const side = $('vcSide');
  side.style.marginTop = '0px';
  side.style.marginTop = Math.max(0, wins[0].top - side.getBoundingClientRect().top) + 'px';
}
window.addEventListener('resize', alignSelected);
