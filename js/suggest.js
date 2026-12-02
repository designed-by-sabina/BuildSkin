// Page 4, Assemblies: up to three suggestions for the building on the left; the full vocabulary and
// the custom builder on the right (each opens in its own window, page 5). Anything can be added to
// the project selection, which page 6 applies to the massing.
import { mountNav, storageGet, storageSet } from './common.js';
import { loadCatalog, caption, layersOf, defaultConfig, listUserAssemblies } from './catalog.js';
import { suggest } from './suggest-engine.js';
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
  $('storiesNote').textContent = counts.length ? `From the floors on the Skin viewer: ${Math.max(...counts)}.` : 'Set the floors on the Skin viewer, or type it here.';
  $('glazed').checked = !!storageGet('buildskin:includeGlazed', false);
  showSite();
  if (site) run();
  renderVocab();
  renderMine();
  await renderTray();
  onSelectionChange(() => {
    renderCards();
    renderMine();
    renderTray();
  });
}

function showSite() {
  if (!site) return;
  $('czValue').textContent = site.label;
  $('czName').textContent = zoneName(site.zone, site.moisture);
  $('place').innerHTML = site.name ? `<b>${esc(site.name)}</b> ${esc(site.region ?? '')}` : '';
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

// ---------- Suggestions (left) ----------

function run() {
  if (!cat || !site) return;
  const stories = +$('stories').value > 0 ? Math.round(+$('stories').value) : null;
  picks = suggest(cat, site, { stories, includeGlazed: $('glazed').checked });
  storageSet(SUGGEST_KEY, {
    at: new Date().toISOString(),
    site: { name: site.name, label: site.label },
    stories,
    items: picks.map(p => ({ config: p.config, reasons: p.reasons })),
  });
  renderCards();
}

function renderCards() {
  if (!cat || !site) return;
  const where = site.name ? `${site.name}, zone ${site.label}` : `zone ${site.label}`;
  if (!picks.length) {
    $('cards').innerHTML = `<p class="s-empty">Nothing in the catalog fits ${esc(where)} well enough to suggest. Open the full vocabulary on the right.</p>`;
    return;
  }
  $('cards').innerHTML = picks.map((p, i) => {
    const type = cat.typeById.get(p.config.type);
    const r = p.reasons;
    const on = !!selectedIdFor(p.config);
    return `<article class="s-card">
      <div class="s-draw">${assemblySVG(p.layers ?? layersOf(cat, p.config), { w: 24, h: 34, gap: 6, title: type.name })}</div>
      <div class="s-text">
        <div class="label">Suggestion ${i + 1}</div>
        <h3 class="s-name">${esc(type.name)}</h3>
        <p class="s-cap">${esc(capitalize(caption(cat, p.config)))}</p>
        <ul class="s-why">${r.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
        ${r.caution.length ? `<ul class="s-caution">${r.caution.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        <p class="s-ref">Assembly type after ${esc(r.ref)}</p>
        <div class="s-acts">
          <button type="button" class="btn ${on ? 'muted' : 'primary'}" data-add="${i}">${on ? '✓ Selected' : 'Add to selection'}</button>
          <button type="button" class="link" data-custom="${i}">Customize in the builder ↗</button>
        </div>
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

// ---------- Vocabulary + builder previews (right) ----------

function renderVocab() {
  $('vocab').innerHTML = cat.types.map(t => `
    <button type="button" class="a-type" data-type="${esc(t.id)}" title="${esc(t.name)}">
      <span class="a-thumb">${assemblySVG(layersOf(cat, defaultConfig(cat, t.id)), { w: 24, h: 34, gap: 5, title: t.name })}</span>
      <span class="a-tname">${esc(t.name)}</span>
    </button>`).join('');
  $('vocab').querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => openWindow('vocab', '&type=' + encodeURIComponent(b.dataset.type))));
}

function renderMine() {
  const mine = listUserAssemblies().slice(-4).reverse();
  $('mine').innerHTML = mine.length
    ? `<div class="label a-sub">Recently saved</div>` + mine.map(a => `
      <button type="button" class="a-type" data-u="${esc(a.id)}">
        <span class="a-thumb">${assemblySVG(layersOf(cat, a.built_from), { w: 24, h: 34, gap: 5, title: a.name })}</span>
        <span class="a-tname">${esc(a.name)}</span>
      </button>`).join('')
    : '<p class="s-empty a-none">Nothing built yet.</p>';
  $('mine').querySelectorAll('[data-u]').forEach(b => b.addEventListener('click', () => openWindow('custom', '&u=' + encodeURIComponent(b.dataset.u))));
}

// ---------- Selection tray ----------

async function renderTray() {
  const { assemblies } = await loadAssemblies();
  const byId = new Map(assemblies.map(a => [a.id, a]));
  const ids = getSelection().filter(id => byId.has(id));
  $('tray').innerHTML = ids.length
    ? ids.map(id => {
      const a = byId.get(id);
      return `<div class="a-chip">
        <span class="a-thumb">${assemblySVG(a.layers ?? [], { w: 24, h: 34, gap: 5, title: a.name })}</span>
        <span class="a-tname">${esc(a.name)}<small>${esc(a.r_label)}</small></span>
        <button type="button" class="link" data-rm="${esc(id)}">Remove</button>
      </div>`;
    }).join('')
    : '<p class="s-empty">Nothing selected yet. Add a suggestion, or add assemblies from the vocabulary or the builder.</p>';
  $('tray').querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
    removeFromSelection(b.dataset.rm);
    renderTray();
    renderCards();
  }));
  $('summary').textContent = ids.length ? `${ids.length} ASSEMBL${ids.length === 1 ? 'Y' : 'IES'} SELECTED` : 'NOTHING SELECTED YET';
}
