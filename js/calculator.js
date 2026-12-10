import * as THREE from 'three';
import { mountHead } from './sketch-head.js';
import { storageGet, storageSet, fmtInt, EXISTING } from './common.js';
import { buildMassing } from './massing-core.js';
import { Viewer, createMassingGroup, createFloorLines, baseMaterial } from './viewer.js';
import { loadFloorSet, floorStacks, floorLineGroups } from './floors-data.js';
import { patternCanvas } from './patterns.js';
import { lookFor, repeatFt } from './finish.js';
import { loadTile, variantsFor, setVariant, chosenVariants, baseFinishFor } from './dataset.js';
import { assemblySVG } from './axon.js';
import { summarize } from './metrics.js';
import { TAGS, profileFor, climateClass } from './suggest-engine.js';
import { loadSite } from './site.js';
import { loadAssemblies } from './assemblies.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { loadGlazing, saveGlazing, windowLayout, createWindows } from './skin-data.js';
import { PAPER_HEX, INK_HEX } from './palette.js';
import { getSelection, onSelectionChange } from './selection.js';
import { applyCuts, splitPanel, outlineOf, snapToOutline, toUY, fromUY } from './cuts.js';
import { buildPanels, createPanelGroup, expandWallKeys, getPickMode, setPickMode, pickSet, describeSet, setOverlay } from './panels.js';
import { flash, ripple, reduced, morphButtons } from './motion.js';

// Build Skin (Apply) page, Sabina's Dec 9 layout: the massing preview on the left, where assemblies
// are applied to one wall on one floor, a whole floor, an elevation, or everything (the SELECT
// modes, see panels.js); the Exterior Wall Assemblies window on the right lists the assemblies
// selected on the Suggested Assemblies page, each with a large image, its name, its suggestion tags
// and its row of the Facade Assembly Summary table (Export page), live as it is applied. Click an
// assembly to pick it, then click walls. Fenestration % is set the same way, below it.
// Everything is kept in the browser as it changes, so the user can go back to earlier pages and return.

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TAG_LABEL = Object.fromEntries(TAGS.map(t => [t.id, t.label]));
// tags each assembly earned on the Suggested Assemblies page (suggest.js keeps them here)
const suggestedTags = id => storageGet('buildskin:suggestions')?.items?.find(i => i.id === id)?.tags ?? [];

const state = {
  assemblies: [],
  byId: new Map(),
  mode: 'apply', // click mode in the viewer: 'apply' | 'existing' | 'glazing' | 'cut'
  basePanels: [], // walls cut at the floor levels
  cuts: [], // subdivision lines, in order (cuts.js)
  glazePick: 'one', // what a click takes when setting fenestration %
  existPick: 'one', // … when marking walls existing to remain
  clearPick: 'wall', // … when clearing
  selected: null, // assembly picked in the Exterior Wall Assemblies window
  massingInfo: null,
  massing: null,
  assignments: new Map(), // panel key 'wall:floor' -> assembly id
  panels: [], // walls cut at the floor levels
  picked: null, // panel last clicked in the viewer
  totals: null,
};

// Same header as the step pages: Climate Zone _ Massing _ Facade Subdivision _ Selected Assemblies _ … BuildSkin + icon
// (re-mounted with the massing in the links once it is known)
const mountStepHead = (mq = '') => mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq });
mountStepHead();
let glazing = new Map(); // fenestration % per wall panel: 'wall:floor' -> 30
let windowsGroup = null;
const mainView = new Viewer($('viewMain'), { view: 'front' });
// Rear View / Front View: one button in the preview's corner turns the camera round
let rear = false;
$('viewFlip').addEventListener('click', () => {
  rear = !rear;
  mainView.setView(rear ? 'back' : 'front');
  $('viewFlip').textContent = rear ? 'Front View' : 'Rear View';
  $('viewFlip').setAttribute('aria-pressed', String(rear));
});
init();

async function init() {
  const data = await loadAssemblies();
  state.assemblies = data.assemblies;
  state.assemblies.forEach(a => state.byId.set(a.id, a));
  // the first selected assembly is ready to apply
  state.selected = state.byId.get(getSelection().find(id => state.byId.has(id))) ?? null;
  renderSelected();
  onSelectionChange(async () => {
    const data = await loadAssemblies();
    state.assemblies = data.assemblies;
    state.byId = new Map(data.assemblies.map(a => [a.id, a]));
    renderSelected();
  });
  wireViewer(mainView);
  wireActions();
  await loadCurrentMassing();
  refresh();
  ripple($('selList'), { step: 70 }); // the assemblies ripple in once the page has drawn them for good
  (function loop() {
    mainView.render();
    requestAnimationFrame(loop);
  })();
}

// ---------- Exterior Wall Assemblies window ----------

function select(a) {
  state.selected = a;
  if (a) setMode('apply');
  highlight();
}

// the picked assembly gets the white frame (in place, so a double-click still lands on it)
function highlight() {
  $('selList').querySelectorAll('[data-asm]').forEach(b => {
    const on = state.mode === 'apply' && state.selected?.id === b.dataset.asm;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}

// One entry per selected assembly: the large image, then the name, its tags and its table
function renderSelected() {
  const ids = getSelection().filter(id => state.byId.has(id));
  if (!ids.length) {
    $('selList').innerHTML = '<li class="bk-empty">No assemblies selected yet. Pick them on <a class="link" href="suggest.html">Selected Assemblies</a>.</li>';
    return;
  }
  const areas = new Map();
  for (const e of entriesWhere(() => true)) areas.set(e.a.id, (areas.get(e.a.id) ?? 0) + e.area);
  const counts = new Map();
  for (const e of entriesWhere(() => true)) counts.set(e.a.id, (counts.get(e.a.id) ?? 0) + 1);
  // SF on each facade direction (the panel's compass orientation), per assembly
  const sides = new Map();
  for (const e of entriesWhere(() => true)) {
    const m = sides.get(e.a.id) ?? new Map();
    m.set(e.surface.orientation, (m.get(e.surface.orientation) ?? 0) + e.area);
    sides.set(e.a.id, m);
  }
  $('selList').innerHTML = ids.map(id => {
    const a = state.byId.get(id);
    const on = state.mode === 'apply' && state.selected?.id === id;
    const tags = suggestedTags(id);
    const fin = finishOptions(a);
    // Customize Exterior Finish sits under the assembly's square (Sabina, Dec 9)
    return `<li class="bk-item">
      <div class="bk-fig">
        <button type="button" class="win bk-draw${on ? ' on' : ''}" data-asm="${esc(id)}" aria-pressed="${on}" title="${esc(a.name)}&#10;Click, then click walls on the massing · double-click for detail">${assemblySVG(a.layers ?? [], { w: 24, h: 34, gap: 7, title: a.name })}</button>
        ${fin.length ? finishButton(a, fin) : ''}
      </div>
      <div class="bk-txt">
        <h3 class="sg-name">${esc(a.name)}</h3>
        ${tags.length ? `<div class="sg-tags">${tags.map(t => `<span class="sg-tag">${esc(TAG_LABEL[t] ?? t)}</span>`).join('')}</div>` : ''}
        ${rowTable(a, areas.get(id) ?? 0, counts.get(id) ?? 0, sides.get(id))}
      </div>
    </li>`;
  }).join('');
  $('selList').querySelectorAll('[data-asm]').forEach(b => {
    const a = state.byId.get(b.dataset.asm);
    b.onclick = () => select(a);
    b.ondblclick = () => openDetail(a);
  });
  wireFinish();
  fitList(ids.length, ids.some(id => finishOptions(state.byId.get(id)).length));
}

// The squares share one size (Sabina, Dec 9): 1 or 2 assemblies get the full size; from 3 on they
// shrink gently (with the square root of the count, never under MIN_IMG) and the list scrolls when
// they no longer fit, instead of shrinking to fit every one in the frame. From four on, the tables tighten.
const MAX_IMG = 270, MIN_IMG = 160;
let finRow = false; // some assembly has Customize Exterior Finish under its square
function fitList(n, fin = finRow) {
  finRow = fin;
  const list = $('selList');
  const gap = n >= 4 ? 18 : 28;
  const h = list.parentElement.clientHeight;
  const under = fin ? 57 : 0; // the button under each square (up to three lines) and its 5px top margin
  const fitAll = (h - gap * (n - 1)) / Math.max(1, n) - under; // every one in the frame
  const gentle = MAX_IMG * Math.sqrt(2 / Math.max(2, n));
  list.classList.toggle('dense', n >= 4);
  list.style.setProperty('--bk-gap', gap + 'px');
  list.style.setProperty('--bk-img', Math.round(Math.min(MAX_IMG, Math.max(MIN_IMG, fitAll, gentle))) + 'px');
}
window.addEventListener('resize', () => fitList(getSelection().filter(id => state.byId.has(id)).length));

// ---------- Customize Exterior Finish (Sabina, Dec 9) ----------
// Only where the dataset's facade variant atlas has other colors or patterns of the assembly's
// exterior material: variants linked to this assembly first, then the rest of that material.
// A visual choice: variants don't change the assembly's numbers (VARIANT_ATLAS.md).
function finishOptions(a) {
  const base = baseFinishFor(a);
  const { linked, same } = variantsFor(a.id, base?.material_id);
  return [...linked, ...same];
}

// Lighter or darker finishes that may help in this climate (Sabina, Dec 9): only where the dataset
// gives a solar absorptance for the variant (so far its brick variants; RGB alone does not tell
// reflectance). Hot zones (0–2): at least 0.10 less absorptance than the dataset finish, less
// cooling load. Cold zones (5–8): at least 0.10 more, more solar gain on sunny walls. Temperate: none.
const SITE = loadSite();
const CLIMATE = (() => {
  const p = profileFor(SITE);
  return p ? climateClass(p) : null;
})();
function helps(v, a) {
  const def = baseFinishFor(a)?.solar_absorptance;
  const x = v.solar_absorptance;
  if (x == null || def == null || !CLIMATE) return false;
  if (CLIMATE.startsWith('hot')) return x <= def - 0.1;
  if (CLIMATE === 'cold') return x >= def + 0.1;
  return false;
}
function helpNote(a) {
  const def = baseFinishFor(a)?.solar_absorptance;
  const zone = esc(SITE?.label ?? '');
  return CLIMATE === 'cold'
    ? `Darker finish: absorbs more sun, more solar gain on sunny walls in zone ${zone} (default absorbs ${Math.round(def * 100)}%).`
    : `Lighter finish: reflects more sun, less cooling load in zone ${zone} (default absorbs ${Math.round(def * 100)}%).`;
}

let finOpen = null; // assembly whose finish picker is open
function finishButton(a, list) {
  const chosen = chosenVariants()[a.id] ?? '';
  const better = list.some(v => helps(v, a));
  const sw = v => `<button type="button" class="bk-sw${v.id === chosen ? ' on' : ''}${helps(v, a) ? ' better' : ''}" data-v="${esc(v.id)}" style="--c:${esc(v.color)}" title="${esc(v.name)} · ${v.module_width_mm}×${v.module_height_mm} mm${v.solar_absorptance != null ? ` · absorbs ${Math.round(v.solar_absorptance * 100)}% of sunlight` : ''}"></button>`;
  return `<span class="bk-fin">
    <button type="button" class="bk-fin-btn${better ? ' better' : ''}" data-fin="${esc(a.id)}" aria-expanded="${finOpen === a.id}"${better ? ` title="${esc(helpNote(a))}"` : ''}>Customize Exterior Finish${better ? ' / Improve Performance' : ''}</button>
    ${finOpen === a.id ? `<span class="win bk-fin-pop" data-for="${esc(a.id)}">
      ${better ? `<span class="bk-fin-help"><i class="bk-dot"></i>${helpNote(a)}</span>` : ''}
      <button type="button" class="bk-fin-def${chosen ? '' : ' on'}" data-v="">Dataset default</button>
      <span class="bk-sws">${list.map(sw).join('')}</span>
      <span class="bk-fin-name">${esc(list.find(v => v.id === chosen)?.name ?? '')}</span>
    </span>` : ''}
  </span>`;
}

function wireFinish() {
  $('selList').querySelectorAll('[data-fin]').forEach(b => (b.onclick = e => {
    e.stopPropagation();
    finOpen = finOpen === b.dataset.fin ? null : b.dataset.fin;
    renderSelected();
  }));
  $('selList').querySelectorAll('.bk-fin-pop').forEach(pop => {
    const id = pop.dataset.for;
    pop.onclick = e => e.stopPropagation();
    pop.querySelectorAll('[data-v]').forEach(v => {
      v.onmouseenter = () => (pop.querySelector('.bk-fin-name').textContent = v.title.split(' · ').filter((t, i) => i !== 1).join(' · '));
      v.onclick = () => {
        setVariant(id, v.dataset.v || null);
        state.panels.forEach(paint);
        renderSelected();
      };
    });
  });
}
document.addEventListener('click', () => {
  if (finOpen) {
    finOpen = null;
    renderSelected();
  }
});

// Two rows (Sabina, Dec 9): the assembly itself, per SF, and the surfaces it is applied to on this
// massing, in total (area and share of the facade, embodied carbon A1–A3, material & labor cost).
// Same columns as the Facade Assembly Summary table on the Export page.
const FACADE_NAME = { N: 'North', NE: 'Northeast', E: 'East', SE: 'Southeast', S: 'South', SW: 'Southwest', W: 'West', NW: 'Northwest' };
const FACADE_ORDER = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function rowTable(a, area, count, sides = new Map()) {
  const total = state.massing?.wallArea ?? 0;
  const num = (v, d = 0) => (v == null ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const gwp = a.embodied_carbon?.gwp_a1a3_kgco2e_per_sf ?? null;
  const mat = a.cost?.material_per_sf ?? null, lab = a.cost?.labor_per_sf ?? null;
  const cost = mat != null && lab != null ? mat + lab : null;
  const u = a.u_factor ?? null;
  const thermal = u == null ? '—' : `U-${u.toFixed(3)} <span class="bk-r">R-${(1 / u).toFixed(1)}${a.u_verified ? '' : ' ⚠'}</span>`;
  const applied = count ? `Applied<small>${count} ${count === 1 ? 'surface' : 'surfaces'}</small>` : 'Applied<small>not yet</small>';
  return `<div class="xp-table-wrap bk-table"><table class="xp-table">
    <thead><tr><th scope="col"></th><th scope="col">Area</th><th scope="col">Carbon A1–A3</th><th scope="col">U · R, IP</th><th scope="col">Material + labor</th></tr></thead>
    <tbody>
      <tr><th scope="row">Assembly</th><td>per SF</td><td>${gwp != null ? `${num(gwp, 2)} kg CO₂e/SF` : '—'}</td><td>${thermal}</td><td>${cost != null ? `$${num(cost, 2)}/SF` : '—'}</td></tr>
      <tr><th scope="row">${applied}</th>
        <td>${num(area)} SF${total ? `<small>${((area / total) * 100).toFixed(1)}% of facade</small>` : ''}${FACADE_ORDER.filter(k => sides.has(k)).map(k => `<small class="bk-side">${FACADE_NAME[k]} ${num(sides.get(k))} SF</small>`).join('')}</td>
        <td>${gwp != null ? `${num(gwp * area)} kg CO₂e` : '—'}</td>
        <td>${area ? thermal : '—'}</td>
        <td>${cost != null ? `$${num(cost * area)}` : '—'}</td></tr>
    </tbody>
  </table></div>`;
}

function openDetail(a) {
  const m = state.massingInfo ? '&m=' + encodeURIComponent(state.massingInfo.id) : '';
  location.href = 'assembly.html?id=' + encodeURIComponent(a.id) + m;
}

function setMode(mode) {
  state.mode = mode;
  renderExistModes();
  $('drawCut').classList.toggle('active', mode === 'cut');
  $('drawCut').setAttribute('aria-pressed', mode === 'cut');
  if (mode !== 'cut') {
    $('pickInfo').textContent = '';
    cutStart = null;
    cutMark.visible = cutPreview.visible = false;
  }
  renderApplyModes();
  renderGlazeModes();
  renderClearModes();
  $('viewMain').classList.toggle('mode-existing', mode === 'existing');
  highlight();
}

// ---------- Massing / 3D ----------

async function loadCurrentMassing() {
  const param = new URLSearchParams(location.search).get('m');
  let info = await getMassing(param ?? getCurrentMassingId());
  info ??= (await listMassings())[0];
  if (!info) return showEmpty('No massing loaded — upload one on 02 MASSING.');
  setCurrentMassingId(info.id);
  try {
    state.massing = buildMassing(await loadMassingText(info), info);
  } catch (err) {
    return showEmpty(`Could not read ${info.name}: ${err.message}`);
  }
  state.massingInfo = info;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER_HEX);
  scene.add(createMassingGroup(state.massing));
  const floorSet = loadFloorSet(info.id);
  scene.add(createFloorLines(floorLineGroups(floorSet, state.massing)));
  const mq = '?m=' + encodeURIComponent(info.id);
  mountStepHead(mq);
  $('toExport').href = 'export.html' + mq;
  const saved = storageGet(projectKey());
  state.basePanels = buildPanels(state.massing, floorSet);
  state.cuts = Array.isArray(saved?.cuts) ? saved.cuts : [];
  glazing = readGlazing(loadGlazing(info.id));
  state.scene = scene;
  rebuildPanels();
  $('undoCut').disabled = !state.cuts.length;
  drawGlazing();
  scene.add(cutMark, cutPreview);
  cutMark.visible = cutPreview.visible = false;
  state.hover = overlay(0.08);
  state.pickMark = overlay(0.2);
  scene.add(state.hover, state.pickMark);
  mainView.setScene(scene, state.massing.viewBounds);

  if (saved?.assignments) {
    // older saves are keyed by whole wall; those spread to every floor of the wall
    const keys = new Set(state.panels.map(p => p.key));
    for (const [k, id] of Object.entries(expandWallKeys(saved.assignments, state.panels))) {
      if ((id === EXISTING || state.byId.has(id)) && keys.has(k)) state.assignments.set(k, id);
    }
  }
  calculate();
  state.panels.forEach(paint);
  renderApplyModes();
  renderExistModes();
  renderGlazeModes();
  renderClearModes();
}

// ---------- Fenestration Percentage (Sabina, Dec 9) ----------
// One field: type a percentage, pick All New Walls / Entire Floor / Entire Surface / Individual
// Wall, then click the massing; those walls get that window-to-wall ratio. Kept per wall panel
// ('wall:floor' keys) under the same storage key as before; older saves (one % per compass
// orientation) spread to every panel facing that way.
const ORIENT_IDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function readGlazing(saved) {
  if (saved?.v === 2) return new Map(Object.entries(saved.panels ?? {}));
  const out = new Map();
  for (const p of state.basePanels) if (ORIENT_IDS.includes(p.orientation) && saved?.[p.orientation] > 0) out.set(p.key, saved[p.orientation]);
  return out;
}
const writeGlazing = () => saveGlazing(state.massingInfo.id, { v: 2, panels: Object.fromEntries(glazing) });

// windowLayout() takes "styles" with a ratio and the style of each surface: one style per % used
function glazingSkin() {
  const pcts = [...new Set(glazing.values())];
  return {
    styles: pcts.map(v => ({ id: 'g' + v, wwr: v })),
    surfaces: Object.fromEntries([...glazing].map(([k, v]) => [k, 'g' + v])),
  };
}

function drawGlazing() {
  if (windowsGroup) {
    state.scene.remove(windowsGroup);
    windowsGroup.traverse(o => o.geometry?.dispose());
  }
  const layout = windowLayout(state.basePanels, glazingSkin()); // windows by whole panel, not by subdivided piece
  windowsGroup = createWindows(layout, { real: true });
  state.scene.add(windowsGroup);
  state.glazedArea = layout.area;
}

function glaze(surfaces) {
  const v = Math.max(0, Math.min(90, Math.round(+$('glazePct').value || 0)));
  for (const s of surfaces) {
    const k = s.parentKey ?? s.key;
    if (v) glazing.set(k, v);
    else glazing.delete(k);
  }
  writeGlazing();
  drawGlazing();
}

// Mark Existing Walls to Remain: the same four choices (Sabina, Dec 9); a click marks the set, a
// click on a set already marked unmarks it. All New Walls is left out here.
function renderExistModes() {
  if (state.existPick === 'all') state.existPick = 'one';
  morphButtons($('existModes'), APPLY_MODES.filter(m => m.id !== 'all').map(m => { // no All New Walls here (Sabina, Dec 9)
    const on = state.mode === 'existing' && m.id === state.existPick;
    return `<button type="button" role="radio" data-em="${m.id}" aria-checked="${on}" class="${on ? 'active' : ''}">${m.label}</button>`;
  }).join(''));
  $('existModes').querySelectorAll('[data-em]').forEach(b => (b.onclick = () => {
    const again = state.mode === 'existing' && state.existPick === b.dataset.em;
    state.existPick = b.dataset.em;
    setOverlay(state.hover, null);
    setMode(again ? 'apply' : 'existing'); // clicking the active one again turns marking off
  }));
}

// Clear (Sabina, Dec 9): Clear All empties every surface at once; Entire Surface / Individual Wall
// arm a mode in which a click empties that wall on every floor / that one surface. Clearing takes
// off the assembly, the existing-to-remain mark and the fenestration %; subdivision lines stay
// (Undo Line takes those away).
const CLEAR_MODES = [
  { id: 'all', label: 'Clear All' },
  { id: 'wall', label: 'Entire Surface' },
  { id: 'one', label: 'Individual Wall' },
];
function clearSurfaces(set) {
  assign(set, null);
  for (const s of set) glazing.delete(s.parentKey ?? s.key);
  writeGlazing();
  drawGlazing();
}
function renderClearModes() {
  morphButtons($('clearModes'), CLEAR_MODES.map(m => {
    const on = state.mode === 'clear' && m.id === state.clearPick;
    return `<button type="button" role="radio" data-cm="${m.id}" aria-checked="${on}" class="${on ? 'active' : ''}">${m.label}</button>`;
  }).join(''));
  $('clearModes').querySelectorAll('[data-cm]').forEach(b => (b.onclick = () => {
    if (b.dataset.cm === 'all') {
      if (state.massing) clearSurfaces(state.panels);
      setMode('apply');
      return refresh();
    }
    const again = state.mode === 'clear' && state.clearPick === b.dataset.cm;
    state.clearPick = b.dataset.cm;
    setOverlay(state.hover, null);
    setMode(again ? 'apply' : 'clear');
  }));
}

function renderGlazeModes() {
  const cur = state.glazePick;
  morphButtons($('glazeModes'), APPLY_MODES.map(m => {
    const on = state.mode === 'glazing' && m.id === cur;
    return `<button type="button" role="radio" data-gm="${m.id}" aria-checked="${on}" class="${on ? 'active' : ''}">${m.label}</button>`;
  }).join(''));
  $('glazeModes').querySelectorAll('[data-gm]').forEach(b => (b.onclick = () => {
    state.glazePick = b.dataset.gm;
    setOverlay(state.hover, null);
    setMode('glazing');
  }));
}

function showEmpty(msg) {
  $('emptyMsg').textContent = msg;
  $('emptyMsg').hidden = false;
}

function overlay(opacity) {
  const m = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: INK_HEX, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  m.visible = false;
  return m;
}

function mark(mesh, surface) {
  mesh.visible = !!surface;
  if (surface) mesh.geometry = surface.geometry;
}

const materials = new Map();
const defaultWall = baseMaterial();
const EXISTING_LOOK = { id: EXISTING, pattern: { type: 'existing', w: 6, h: 6 } };

function texture(canvas, w, h) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / w, 1 / h);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = mainView.renderer.capabilities.getMaxAnisotropy();
  return tex;
}

// The real exterior finish from the dataset (finish.js / dataset.js), in its own colors; shows the
// finish color until the texture tile has loaded. "Existing to remain" keeps its diagram pattern.
function materialFor(a) {
  const look = a.id === EXISTING ? null : lookFor(a);
  const key = a.id + '|' + (look?.key ?? '');
  if (!materials.has(key)) {
    const m = baseMaterial();
    if (a.id === EXISTING) {
      m.color.set(0xffffff);
      m.map = texture(patternCanvas(a.pattern.type), a.pattern.w, a.pattern.h);
    } else {
      m.color.set(look?.color ?? '#d9d9d6');
      const { w, h } = repeatFt(look);
      loadTile(look).then(tile => {
        if (!tile) return;
        m.map = texture(tile, w, h);
        m.color.set(0xffffff);
        m.needsUpdate = true;
      });
    }
    materials.set(key, m);
  }
  return materials.get(key);
}

// The assembly's real finish where one is applied; otherwise the plain wall
function paint(s) {
  const id = state.assignments.get(s.key);
  s.mesh.material = id ? materialFor(id === EXISTING ? EXISTING_LOOK : state.byId.get(id)) : defaultWall;
}

// ---------- Surface-by-Surface Breakdown (Sabina, Dec 9) ----------
// A dropdown under the menus: one line per surface (a wall on one floor, or a piece of it after a
// subdivision line) with whether it is existing to remain, its fenestration % and its assembly.
// Click a line (or a wall on the preview) to select it: its values turn into controls, and changes
// show on the preview at once.
let surfSel = null; // key of the selected surface

function surfaceLabel(p) {
  const part = p.key.includes('.') ? ` · part ${p.key.split('.').slice(1).join('').toUpperCase()}` : '';
  return `Wall ${p.wall.index + 1} · floor ${p.floor}${part}`; // walls counted from 1
}

function renderSurfaces() {
  const body = $('surfaceRows');
  if (!body || !state.panels.length) return;
  const sel = getSelection().filter(id => state.byId.has(id));
  const rows = [...state.panels].sort((a, b) => a.wall.index - b.wall.index || a.floor - b.floor || a.key.localeCompare(b.key));
  body.innerHTML = rows.map(p => {
    const id = state.assignments.get(p.key);
    const existing = id === EXISTING;
    const a = existing ? null : state.byId.get(id);
    const g = glazing.get(p.parentKey ?? p.key) ?? 0;
    const on = surfSel === p.key;
    const name = `<th scope="row">${esc(surfaceLabel(p))}<small>${FACADE_NAME[p.orientation] ?? p.orientation} · ${fmtInt(p.area)} SF</small></th>`;
    if (!on) {
      return `<tr data-surf="${esc(p.key)}">${name}<td>${existing ? 'Yes' : '—'}</td><td>${g ? g + '%' : '—'}</td><td>${a ? esc(a.name) : '—'}</td></tr>`;
    }
    const ids = [...new Set([...sel, ...(a ? [a.id] : [])])];
    return `<tr data-surf="${esc(p.key)}" class="on">${name}
      <td><label class="bk-check"><input type="checkbox" data-f="existing"${existing ? ' checked' : ''}> Yes</label></td>
      <td><label class="bk-pct"><input type="number" data-f="glazing" min="0" max="90" step="5" value="${g || ''}" placeholder="type"> %</label></td>
      <td><select data-f="assembly"${existing ? ' disabled' : ''}><option value="">—</option>${ids.map(x => `<option value="${esc(x)}"${a?.id === x ? ' selected' : ''}>${esc(state.byId.get(x).name)}</option>`).join('')}</select></td>
    </tr>`;
  }).join('');
  body.querySelectorAll('tr[data-surf]').forEach(tr => {
    const p = state.panels.find(q => q.key === tr.dataset.surf);
    tr.onclick = e => {
      if (e.target.closest('input, select, label')) return;
      selectSurface(surfSel === p.key ? null : p);
    };
    tr.querySelectorAll('[data-f]').forEach(c => (c.onchange = () => {
      if (c.dataset.f === 'existing') assign([p], c.checked ? EXISTING : null);
      if (c.dataset.f === 'assembly') assign([p], c.value || null);
      if (c.dataset.f === 'glazing') {
        const v = Math.max(0, Math.min(90, Math.round(+c.value || 0)));
        const k = p.parentKey ?? p.key;
        if (v) glazing.set(k, v);
        else glazing.delete(k);
        writeGlazing();
        drawGlazing();
      }
      refresh();
    }));
  });
}

function selectSurface(p) {
  surfSel = p?.key ?? null;
  state.picked = p;
  mark(state.pickMark, p);
  renderSurfaces();
  if (p) {
    const tr = $('surfaceRows').querySelector('tr.on');
    tr?.scrollIntoView({ block: 'nearest' });
    flash(tr);
    pulseMark(); // picked in the table: the wall pulses on the preview
  }
}

// The picked wall's dark overlay swells and settles once, so the eye finds it on the preview
let pulseRun = 0;
function pulseMark() {
  const mat = state.pickMark?.material;
  if (!mat || reduced()) return;
  const base = 0.2, peak = 0.6, ms = 800;
  const run = ++pulseRun;
  const t0 = performance.now();
  const step = now => {
    if (run !== pulseRun) return;
    const t = Math.min(1, (now - t0) / ms);
    mat.opacity = base + (peak - base) * Math.sin(Math.PI * t) ** 2;
    if (t < 1) requestAnimationFrame(step);
    else mat.opacity = base;
  };
  requestAnimationFrame(step);
}

// ---------- Subdivide Surface (Sabina, Dec 9) ----------
// Draw Line: click a point on a wall's outline, then a second point on the same wall's outline;
// the line splits that wall into two surfaces (cuts.js). Both ends snap to the outline (corners
// first); the panel keeps its assembly on both sides. Undo Line takes the last line away.
let cutStart = null; // { p, uy } while drawing
const cutMark = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: INK_HEX, size: 9, sizeAttenuation: false, depthTest: false }));
const cutPreview = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: INK_HEX, depthTest: false }));
cutMark.renderOrder = cutPreview.renderOrder = 10;
let cutLines = null;

function rebuildPanels() {
  if (state.panelGroup) {
    state.panelGroup.traverse(o => o !== state.panelGroup && o.geometry?.dispose());
    state.scene.remove(state.panelGroup);
  }
  state.panels = applyCuts(state.basePanels, state.cuts);
  state.panelGroup = createPanelGroup(state.massing, state.panels);
  state.scene.add(state.panelGroup);
  state.panels.forEach(paint);
  drawCutLines();
}

// The lines drawn so far, just off the wall so they show over the finish
function drawCutLines() {
  if (cutLines) {
    cutLines.geometry.dispose();
    state.scene.remove(cutLines);
  }
  const pts = [];
  for (const c of state.cuts) {
    const p = state.basePanels.find(q => q.key === c.key.split('.')[0]);
    if (p) pts.push(fromUY(p, c.a, 0.05), fromUY(p, c.b, 0.05));
  }
  cutLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: INK_HEX }));
  state.scene.add(cutLines);
}

function cutHover(p, point) {
  if (!p || !point) {
    cutMark.visible = false;
    cutPreview.visible = !!cutStart;
    return null;
  }
  const target = cutStart && cutStart.p !== p ? null : p; // the second point stays on the same surface
  const uy = target ? snapToOutline(outlineOf(target), toUY(p.wall, point)) : null;
  cutMark.visible = !!uy;
  if (uy) cutMark.geometry.setFromPoints([fromUY(p, uy, 0.06)]);
  if (cutStart) {
    cutPreview.visible = true;
    cutPreview.geometry.setFromPoints([fromUY(cutStart.p, cutStart.uy, 0.06), uy ? fromUY(p, uy, 0.06) : point]);
  }
  return uy;
}

function cutClick(p, point) {
  const uy = cutHover(p, point);
  if (!uy) return;
  if (!cutStart) {
    cutStart = { p, uy };
    $('pickInfo').textContent = 'Now click a second point on the same surface outline';
    return;
  }
  const a = cutStart.uy;
  cutStart = null;
  cutPreview.visible = false;
  const parts = splitPanel(p, a, uy);
  if (!parts) return ($('pickInfo').textContent = 'That line does not cross the surface; pick points on two different edges');
  state.cuts.push({ key: p.key, a, b: uy });
  $('pickInfo').textContent = 'Surface subdivided. Click an outline to start another line';
  // both new surfaces keep the assembly and the existing-to-remain mark of the one they came from
  const id = state.assignments.get(p.key);
  state.assignments.delete(p.key);
  if (id) parts.forEach(q => state.assignments.set(q.key, id));
  afterCuts();
}

function undoCut() {
  const c = state.cuts.pop();
  if (!c) return;
  // the two surfaces join again; the first one's assembly stays
  const id = state.assignments.get(c.key + '.a') ?? state.assignments.get(c.key + '.b');
  for (const k of [...state.assignments.keys()]) if (k.startsWith(c.key + '.')) state.assignments.delete(k);
  if (id) state.assignments.set(c.key, id);
  afterCuts();
}

function afterCuts() {
  rebuildPanels();
  setOverlay(state.hover, null);
  calculate();
  autosave();
  $('undoCut').disabled = !state.cuts.length;
  refresh();
}

// Apply Assembly to (Sabina, Dec 9), in her order and words. "All New Walls" skips walls marked
// existing to remain; "Entire Surface" is the clicked wall on every floor.
const APPLY_MODES = [
  { id: 'all', label: 'All New Walls' },
  { id: 'floor', label: 'Entire Floor' },
  { id: 'wall', label: 'Entire Surface' },
  { id: 'one', label: 'Individual Wall' },
];
const clickMode = () => (state.mode === 'glazing' ? state.glazePick : state.mode === 'existing' ? state.existPick : state.mode === 'clear' ? state.clearPick : getPickMode());
const clickSet = (p, mode) => {
  const set = pickSet(state.panels, p, mode);
  return mode === 'all' && state.mode !== 'existing' && state.mode !== 'clear' ? set.filter(q => state.assignments.get(q.key) !== EXISTING) : set;
};
function renderApplyModes() {
  if (!APPLY_MODES.some(m => m.id === getPickMode())) setPickMode('one');
  const cur = getPickMode();
  morphButtons($('applyModes'), APPLY_MODES.map(m => {
    const on = state.mode === 'apply' && m.id === cur;
    return `<button type="button" role="radio" data-am="${m.id}" aria-checked="${on}" class="${on ? 'active' : ''}">${m.label}</button>`;
  }).join(''));
  $('applyModes').querySelectorAll('[data-am]').forEach(b => (b.onclick = () => {
    setPickMode(b.dataset.am);
    setOverlay(state.hover, null);
    setMode('apply');
  }));
}

// A click takes the set the SELECT mode names (one wall on one floor … all surfaces); hover previews it
function wireViewer(view) {
  let down = null;
  const panelAt = e => {
    if (!state.massing) return null;
    const roofs = state.massing.surfaces.filter(s => s.kind !== 'wall').map(s => s.mesh);
    return view.pick(e, [...state.panels.map(p => p.mesh), ...roofs])?.userData.panel ?? null;
  };
  // the wall surface and the point on it under the pointer
  const hitAt = e => {
    const p = panelAt(e);
    const hit = p && view.raycaster.intersectObject(p.mesh, false)[0];
    return { p, point: hit?.point ?? null };
  };
  view.canvas.addEventListener('pointerdown', e => (down = { x: e.clientX, y: e.clientY }));
  view.canvas.addEventListener('pointermove', e => {
    if (!state.massing || e.buttons) return;
    if (state.mode === 'cut') {
      const { p, point } = hitAt(e);
      cutHover(p, point);
      view.canvas.style.cursor = p ? 'crosshair' : '';
      return;
    }
    const p = panelAt(e);
    const set = p ? clickSet(p, e.shiftKey ? 'one' : clickMode()) : null;
    setOverlay(state.hover, set);
    view.canvas.style.cursor = p ? 'pointer' : '';
  });
  view.canvas.addEventListener('pointerleave', () => {
    setOverlay(state.hover, null);
  });
  view.canvas.addEventListener('pointerup', e => {
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    if (state.mode === 'cut') {
      const { p, point } = hitAt(e);
      return cutClick(p, point);
    }
    const p = panelAt(e);
    if (!p) return;
    const set = clickSet(p, clickMode());
    if (!e.shiftKey && state.mode === 'glazing') glaze(set); // 0 or empty removes the windows
    else if (!e.shiftKey && state.mode === 'clear') clearSurfaces(set);
    else if (e.altKey) assign(set, null);
    else if (!e.shiftKey && state.mode === 'existing') assign(set, set.every(q => state.assignments.get(q.key) === EXISTING) ? null : EXISTING);
    else if (!e.shiftKey && state.selected) assign(set, state.selected.id);
    state.picked = p;
    surfSel = p.key; // the clicked wall is selected in the Surface-by-Surface Breakdown too
    mark(state.pickMark, p);
    refresh();
    // no scrolling to the row: the breakdown has no scroll of its own now, so that would move the page off the preview
    flash($('surfaceRows').querySelector('tr.on')); // picked on the preview: its row in the breakdown wipes in
  });
  view.canvas.addEventListener('dblclick', () => view.reset());
}

function assign(surfaces, id) {
  for (const s of surfaces) {
    if (id) state.assignments.set(s.key, id);
    else state.assignments.delete(s.key);
    paint(s);
  }
  calculate(); // totals follow every change (the Export page reads them)
  autosave();
}

// Kept in the browser on every change, so leaving the page and coming back loses nothing
function autosave() {
  if (!state.massingInfo) return;
  const prev = storageGet(projectKey()) ?? {};
  storageSet(projectKey(), { ...prev, ...projectData() });
}

// ---------- Calculations ----------

function entriesWhere(pred) {
  if (!state.massing) return [];
  return state.panels
    .filter(s => state.byId.has(state.assignments.get(s.key)) && pred(s))
    .map(s => ({ surface: s, area: s.area, a: state.byId.get(state.assignments.get(s.key)) }));
}

function existingArea() {
  return state.panels.filter(s => state.assignments.get(s.key) === EXISTING).reduce((t, s) => t + s.area, 0);
}

function calculate() {
  state.totals = summarize(entriesWhere(() => true), {
    facadeArea: state.massing?.wallArea ?? 0,
    walls: state.panels,
    existingArea: existingArea(),
  });
}

function refresh() {
  const p = state.picked;
  renderSelected();
  renderSurfaces();

  const m = state.massing;
  if (!m) return ($('status').textContent = '');
  const done = entriesWhere(() => true).reduce((s, e) => s + e.area, 0);
  const ex = existingArea();
  const pct = v => (Math.round((v / m.wallArea) * 100) || 0) + '%';
  $('status').textContent =
    `${state.massingInfo.name} · ${fmtInt(m.wallArea)} SF facade · ${pct(done)} assigned` +
    (ex ? ` · ${pct(ex)} existing to remain` : '') +
    (state.glazedArea ? ` · ${pct(state.glazedArea)} glazed` : '') +
    (p ? ` · wall ${p.wall.index} (${p.orientation}), floor ${p.floor}: ${state.byId.get(state.assignments.get(p.key))?.name ?? (state.assignments.get(p.key) === EXISTING ? 'existing to remain' : 'no assembly')}` : '');
}

// ---------- Actions ----------

// 'facade:' prefix predates the BuildSkin rename; kept so saved projects still load
function projectKey() {
  return 'facade:project:' + state.massingInfo?.id;
}

function projectData() {
  return {
    app: 'buildskin',
    version: 3, // assignments keyed 'wall:floor' (version 2: whole wall)
    savedAt: new Date().toISOString(),
    massing: { id: state.massingInfo.id, name: state.massingInfo.name, units: state.massingInfo.units, up: state.massingInfo.up },
    assignments: Object.fromEntries(state.assignments),
    cuts: state.cuts, // subdivision lines (cuts.js); keys like '3:1.a' come from them
    totals: state.totals,
  };
}


function wireActions() {
  $('drawCut').onclick = () => {
    setOverlay(state.hover, null);
    setMode(state.mode === 'cut' ? 'apply' : 'cut');
    $('pickInfo').textContent = state.mode === 'cut' ? 'Click a point on a surface outline to start the line' : '';
  };
  $('undoCut').onclick = undoCut;
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (state.mode === 'cut' && cutStart) {
      cutStart = null;
      cutPreview.visible = false;
      return;
    }
    state.selected = null;
    state.picked = null;
    surfSel = null;
    mark(state.pickMark, null);
    setMode('apply');
    refresh();
  });
}
