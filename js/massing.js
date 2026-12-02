// Page 2, Project input: pick or drop a massing, and set the building location (which fixes the
// climate zone used by the later steps). Floors are set on the Skin viewer.
import { mountNav, fmtInt } from './common.js';
import { buildMassing } from './massing-core.js';
import { renderThumbnail } from './viewer.js';
import { listMassings, loadMassingText, saveUpload, updateMassingSettings, removeMassing, getCurrentMassingId, setCurrentMassingId, UNITS } from './massings.js';
import { findPlaces, zoneFor, zoneName, zoneSource, loadSite, saveSite, ZONE_NAMES } from './site.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let items = [];
const param = new URLSearchParams(location.search).get('m');
let selectedId = param ?? getCurrentMassingId();

mountNav($('nav'), 0);
refreshList();

async function refreshList() {
  items = await listMassings();
  if (!items.some(m => m.id === selectedId)) selectedId = items[0]?.id ?? null;
  if (selectedId) setCurrentMassingId(selectedId);
  const lib = items.filter(m => m.source !== 'upload');
  if (lib.length) $('libGrid').replaceChildren(...lib.map(card));
  else $('libGrid').innerHTML = '<p class="m-empty">Couldn’t load the library from <b>Sample Massing/manifest.json</b>. Run BuildSkin with <b>start.bat</b> (or <code>python -m http.server 8765</code> in the BuildSkin folder) and open http://localhost:8765.</p>';
  $('uploadGrid').replaceChildren(...items.filter(m => m.source === 'upload').map(card));
  updateFooter();
}

function card(m) {
  const el = document.createElement('div');
  el.className = 'm-card' + (m.id === selectedId ? ' selected' : '');
  el.dataset.id = m.id;
  el.tabIndex = 0;
  el.innerHTML = `
    <div class="m-thumb"><span class="m-loading">LOADING…</span></div>
    <div class="m-name"></div>
    <div class="m-stats"></div>
    <div class="m-opts">
      <label>UNITS <select data-k="units">${UNITS.map(u => `<option>${u}</option>`).join('')}</select></label>
      <label>UP <select data-k="up"><option value="y">Y</option><option value="z">Z</option></select></label>
      ${m.source === 'upload' ? '<button class="m-del">REMOVE</button>' : '<span class="m-src">LIBRARY</span>'}
    </div>`;
  el.querySelector('.m-name').textContent = m.name;
  el.querySelectorAll('select').forEach(sel => {
    sel.value = m[sel.dataset.k];
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', async () => {
      await updateMassingSettings(m, { [sel.dataset.k]: sel.value });
      preview(m, el);
    });
  });
  el.querySelector('.m-del')?.addEventListener('click', async e => {
    e.stopPropagation();
    await removeMassing(m);
    refreshList();
  });
  el.addEventListener('click', () => select(m.id));
  el.addEventListener('keydown', e => e.key === 'Enter' && select(m.id));
  preview(m, el);
  return el;
}

async function preview(m, el) {
  const thumb = el.querySelector('.m-thumb');
  const stats = el.querySelector('.m-stats');
  try {
    const massing = buildMassing(await loadMassingText(m), m);
    const h = massing.bounds.max.y;
    stats.textContent = `${fmtInt(massing.wallArea)} SF FACADE · ${massing.walls.length} SURFACES · ${fmtInt(h)} FT TALL`;
    const img = new Image();
    img.alt = m.name;
    img.src = renderThumbnail(massing);
    thumb.replaceChildren(img);
  } catch (err) {
    stats.textContent = 'COULD NOT READ OBJ — ' + err.message;
    thumb.replaceChildren();
  }
}

function select(id) {
  if (id === selectedId) return;
  selectedId = id;
  setCurrentMassingId(id);
  document.querySelectorAll('.m-card').forEach(el => el.classList.toggle('selected', el.dataset.id === id));
  updateFooter();
}

function updateFooter() {
  const m = items.find(x => x.id === selectedId);
  const parts = m ? [m.name.toUpperCase(), site?.label ? 'ZONE ' + site.label : 'NO LOCATION YET'] : ['NO MASSING SELECTED'];
  $('selName').textContent = parts.filter(Boolean).join(' · ');
  $('continue').classList.toggle('disabled', !m);
}

$('continue').addEventListener('click', () => {
  if (!selectedId) return;
  setCurrentMassingId(selectedId);
  location.href = 'skin.html?m=' + encodeURIComponent(selectedId);
});

// ---------- Upload ----------

const drop = $('drop');
const input = $('fileInput');
input.addEventListener('change', () => upload(input.files));
['dragenter', 'dragover'].forEach(t =>
  drop.addEventListener(t, e => {
    e.preventDefault();
    drop.classList.add('over');
  })
);
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('over')));
drop.addEventListener('drop', e => {
  e.preventDefault();
  upload(e.dataTransfer.files);
});

async function upload(files) {
  const objs = [...files].filter(f => /\.obj$/i.test(f.name));
  if (!objs.length) return;
  let last;
  for (const f of objs) last = await saveUpload(f);
  selectedId = last.id;
  input.value = '';
  refreshList();
}

// ---------- Building location -> climate zone ----------

let site = loadSite(); // { name, region, country, lat, lon, zone, moisture, label, method, county, state, climate, override }
$('zone').innerHTML = Object.entries(ZONE_NAMES).map(([z, n]) => `<option value="${z}">${z} · ${n.toLowerCase()}</option>`).join('');
if (site) {
  $('locInput').value = site.name ?? '';
  showSite();
}

$('locForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('locInput').value.trim();
  if (!q) return;
  $('locResults').innerHTML = '<p class="f-note">Searching…</p>';
  try {
    const found = await findPlaces(q);
    if (!found.length) return ($('locResults').innerHTML = `<p class="f-note warn">No place found for “${esc(q)}”. Try a street address with the city, or a ZIP code.</p>`);
    if (found.length === 1) return pick(found[0]);
    $('locResults').innerHTML = found.map((f, i) => `<button type="button" class="s-hit" data-i="${i}">${esc(f.name)} <small>${esc(f.region)}</small></button>`).join('');
    $('locResults').querySelectorAll('.s-hit').forEach(b => b.addEventListener('click', () => pick(found[+b.dataset.i])));
  } catch (err) {
    $('locResults').innerHTML = `<p class="f-note warn">${esc(err.message)}. Check the connection, or set the zone by hand.</p>`;
    $('cz').hidden = false;
    $('czOverride').hidden = false;
  }
});

async function pick(p) {
  $('locResults').innerHTML = '';
  $('locInput').value = p.name;
  site = { name: p.name, region: p.region, country: p.country, lat: p.lat, lon: p.lon, zone: site?.zone ?? 4, moisture: site?.moisture ?? 'A', pending: true };
  showSite();
  try {
    const z = await zoneFor(p);
    Object.assign(site, z, { moisture: z.moisture || 'A', override: false });
  } catch (err) {
    Object.assign(site, { method: null, error: err.message });
  }
  delete site.pending;
  saveSite(site);
  showSite();
}

function showSite() {
  $('cz').hidden = !site;
  $('locNote').hidden = !!site;
  if (!site) return;
  site.label = `${site.zone}${site.zone >= 7 ? '' : site.moisture || ''}`;
  $('place').innerHTML = site.lat != null
    ? `<b>${esc(site.name)}</b> ${esc(site.region ?? '')}<br><small>${site.lat.toFixed(4)}, ${site.lon.toFixed(4)}</small>`
    : '';
  $('czValue').textContent = site.pending ? '…' : site.label;
  $('czName').textContent = site.pending ? 'Looking up the climate zone…' : zoneName(site.zone, site.moisture);
  $('czSource').innerHTML = site.pending ? ''
    : site.error ? `<span class="todo">${esc(site.error)}.</span> Set the zone by hand.`
    : esc(zoneSource(site)) + (site.override && site.method ? ' <b>Changed by hand.</b>' : '');
  $('zone').value = site.zone;
  $('moist').value = site.moisture || 'A';
  $('moist').disabled = site.zone >= 7;
  if (site.error || site.override) $('czOverride').hidden = false;
  updateFooter();
}

$('czEdit').addEventListener('click', () => {
  $('czOverride').hidden = !$('czOverride').hidden;
});

for (const id of ['zone', 'moist']) {
  $(id).addEventListener('change', () => {
    site = site ?? { name: null, lat: null, lon: null, country: null };
    site.zone = +$('zone').value;
    site.moisture = $('moist').value;
    site.override = true;
    delete site.error;
    saveSite(site);
    showSite();
  });
}

// Coming back from another page with #location: scroll there once the page is laid out
if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView(), 300);
