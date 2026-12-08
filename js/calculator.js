import * as THREE from 'three';
import { mountNav, storageGet, storageSet, download, fmtInt, EXISTING } from './common.js';
import { buildMassing } from './massing-core.js';
import { Viewer, createMassingGroup, createFloorLines, baseMaterial } from './viewer.js';
import { loadFloorSet, floorStacks, floorLineGroups } from './floors-data.js';
import { patternCanvas, drawSwatch } from './patterns.js';
import { finishSwatch, lookFor, repeatFt } from './finish.js';
import { loadTile, variantsFor, setVariant, chosenVariants, baseFinishFor, defaultLookFor } from './dataset.js';
import { assemblySVG } from './axon.js';
import { SECTIONS, ALL_ROWS, NO_DATA, summarize } from './metrics.js';
import { loadAssemblies } from './assemblies.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { loadSkin, saveSkin, skinKey, hatchMaterial, hatchSwatch, windowLayout, createWindows } from './skin-data.js';
import { PAPER_HEX, INK_HEX } from './palette.js';
import { getSelection, onSelectionChange } from './selection.js';
import { loadSite, saveSite } from './site.js';
import { floorsKey } from './floors-data.js';
import { listUserAssemblies, saveUserAssembly } from './catalog.js';
import { buildPanels, createPanelGroup, expandWallKeys, mountPickModes, getPickMode, pickSet, describeSet, setOverlay } from './panels.js';

// Page 6, Apply & results: the Skin viewer again, now with assemblies. The selected assemblies
// (page 4) are on the right; apply them to one wall on one floor, a whole floor, an elevation,
// everything (the SELECT modes, see panels.js), or to every surface of a facade style.
// Everything is kept in the browser as it changes, so the user can go back to earlier pages and return.

const PER_PAGE = 6;
const $ = id => document.getElementById(id);

const state = {
  categories: [],
  assemblies: [],
  byId: new Map(),
  category: null,
  page: 0,
  query: '', // search box
  mode: 'apply', // click mode in the viewer: 'apply' | 'existing'
  selected: null, // assembly chosen in the library
  massingInfo: null,
  massing: null,
  assignments: new Map(), // panel key 'wall:floor' -> assembly id
  panels: [], // walls cut at the floor levels
  picked: null, // panel last clicked in the viewer
  totals: null,
  stale: true,
};

// One tab per characteristics category
let tab = storageGet('buildskin:tab') ?? SECTIONS[0].id;
if (!SECTIONS.some(s => s.id === tab)) tab = SECTIONS[0].id;

// Metric rows and the area-weighted summary live in metrics.js (grouped like the characteristics tables).

mountNav($('nav'), 3);
let skin = null;
let windowsGroup = null;
const mainView = new Viewer($('viewMain'), { view: 'front' });
const miniView = new Viewer($('viewMini'), { view: 'back', silhouette: 1.5 });
buildTable($('bigTable'), ['Selected', 'Total']);
renderTabsBar();
init();

async function init() {
  const data = await loadAssemblies();
  state.categories = data.categories;
  state.assemblies = data.assemblies;
  state.category = data.categories[0]?.id ?? null;
  state.assemblies.forEach(a => state.byId.set(a.id, a));
  renderTabs();
  renderLibrary();
  renderSelected();
  renderMix();
  onSelectionChange(async () => {
    const data = await loadAssemblies();
    state.assemblies = data.assemblies;
    state.byId = new Map(data.assemblies.map(a => [a.id, a]));
    renderSelected();
    renderStyleApply();
  });
  wireViewer(mainView);
  wireViewer(miniView);
  wireActions();
  await loadCurrentMassing();
  refresh();
  (function loop() {
    mainView.render();
    miniView.render();
    requestAnimationFrame(loop);
  })();
}

// ---------- Library ----------

function renderTabs() {
  const el = $('tabs');
  el.replaceChildren(
    ...state.categories.map(c => {
      const b = document.createElement('button');
      b.className = 'tab' + (c.id === state.category ? ' active' : '');
      b.textContent = c.label;
      b.setAttribute('role', 'tab');
      b.onclick = () => {
        state.category = c.id;
        state.page = 0;
        renderTabs();
        renderLibrary();
      };
      return b;
    })
  );
}

// Search matches name, description, category and layer names; it looks across all categories.
function libraryItems() {
  const q = state.query.trim().toLowerCase();
  if (!q) return state.assemblies.filter(a => a.category === state.category);
  const words = q.split(/\s+/);
  return state.assemblies.filter(a => {
    const hay = [a.name, a.description, a.category, ...(a.layers ?? []).map(l => l.name)].join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  });
}

function renderLibrary() {
  const items = libraryItems();
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
  state.page = Math.min(state.page, pages - 1);
  const pager = $('pager');
  pager.max = pages - 1;
  pager.value = state.page;
  pager.disabled = pages === 1;
  document.querySelectorAll('#tabs .tab').forEach(t => t.classList.toggle('dim', !!state.query.trim()));

  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'explore-empty';
    p.textContent = `No assemblies match “${state.query.trim()}”.`;
    return $('libGrid').replaceChildren(p);
  }
  const cells = [];
  for (let i = 0; i < PER_PAGE; i++) {
    const a = items[state.page * PER_PAGE + i];
    const cell = document.createElement(a ? 'button' : 'div');
    cell.className = 'lib-cell' + (a ? '' : ' empty');
    if (a) {
      cell.classList.toggle('selected', state.selected?.id === a.id);
      cell.title = `${a.name}\nClick to select · double-click for detail`;
      cell.innerHTML = assemblySVG(a.layers ?? [], { title: a.name, stroke: 1.1 });
      const cap = document.createElement('span');
      cap.className = 'lib-cap';
      cap.textContent = a.name.replace(/^Basic Wall:\s*/i, '');
      cell.append(cap);
      cell.onclick = () => select(state.selected?.id === a.id ? null : a);
      cell.ondblclick = () => openDetail(a);
    }
    cells.push(cell);
  }
  $('libGrid').replaceChildren(...cells);
}

function select(a) {
  state.selected = a;
  if (a) setMode('apply');
  renderLibrary();
  renderSelected();
  renderMix();
  renderStyleApply();
  refresh();
}

// Selected assemblies (from page 4), on the right
function renderSelected() {
  const ids = getSelection().filter(id => state.byId.has(id));
  if (!ids.length) {
    $('selList').innerHTML = '<p class="explore-empty">No assemblies selected yet. Pick some on Assemblies, or use the full library below.</p>';
    return;
  }
  $('selList').replaceChildren(...ids.map(id => {
    const a = state.byId.get(id);
    const cell = document.createElement('button');
    cell.className = 'lib-cell sel-item' + (state.selected?.id === id ? ' selected' : '');
    cell.title = `${a.name}\nClick to select · double-click for detail`;
    cell.innerHTML = assemblySVG(a.layers ?? [], { title: a.name, stroke: 1.1 });
    const cap = document.createElement('span');
    cap.className = 'lib-cap';
    cap.textContent = a.name;
    cell.append(cap);
    cell.onclick = () => select(state.selected?.id === id ? null : a);
    cell.ondblclick = () => openDetail(a);
    return cell;
  }));
}

// One row per preliminary wall assembly from the Skin viewer, with a menu of the selected
// assemblies: picking one applies it to every surface of that preliminary assembly in one step.
function renderStyleApply() {
  if (!skin || !state.massing) return;
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sel = getSelection().filter(id => state.byId.has(id));
  const rows = skin.styles.map(st => {
    const walls = state.panels.filter(p => skin.surfaces[p.key] === st.id);
    if (!walls.length) return null;
    const used = [...new Set(walls.map(p => state.assignments.get(p.key) ?? ''))];
    const cur = used.length === 1 ? used[0] : 'mixed';
    const ids = [...new Set([...sel, ...used.filter(id => id && id !== EXISTING && state.byId.has(id))])];
    const row = document.createElement('div');
    row.className = 'st-row';
    row.append(hatchSwatch(st.hatch, 28));
    const t = document.createElement('span');
    t.innerHTML = `<b></b><small></small>`;
    t.querySelector('b').textContent = st.name;
    t.querySelector('small').textContent = `${walls.length} surface${walls.length > 1 ? 's' : ''} · ${fmtInt(walls.reduce((x, w) => x + w.area, 0))} SF`;
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', 'Assembly for ' + st.name);
    pick.innerHTML = (cur === 'mixed' ? '<option value="mixed" selected disabled>Mixed (set per surface)</option>' : '') +
      `<option value="">${cur === '' ? 'Choose an assembly…' : 'No assembly'}</option>` +
      ids.map(id => `<option value="${esc(id)}">${esc(state.byId.get(id).name)}</option>`).join('') +
      `<option value="${EXISTING}">Existing to remain</option>`;
    if (cur !== 'mixed') pick.value = cur;
    pick.onchange = () => {
      assign(walls, pick.value || null);
      refresh();
    };
    row.append(t, pick);
    return row;
  }).filter(Boolean);
  if (!rows.length) {
    $('styleApply').innerHTML = `<p class="explore-empty">No preliminary wall assemblies applied yet. <a class="link" href="skin.html?m=${encodeURIComponent(state.massingInfo.id)}">Set them on the Skin viewer</a> to apply an assembly to all of their surfaces at once.</p>`;
    return;
  }
  $('styleApply').replaceChildren(...rows);
}

function openDetail(a) {
  const m = state.massingInfo ? '&m=' + encodeURIComponent(state.massingInfo.id) : '';
  location.href = 'assembly.html?id=' + encodeURIComponent(a.id) + m;
}

// Flat facade swatch (the pattern the assembly paints on the massing)
function swatch(pattern) {
  const c = document.createElement('canvas');
  c.width = c.height = 120;
  drawSwatch(c, pattern);
  return c;
}

// "Selected material mix": every assembly applied on this massing, plus the selected one
// and the existing-to-remain marker if used. Click a square to pick it.
function renderMix() {
  const used = new Set(state.assignments.values());
  const ids = [...new Set([...(state.selected ? [state.selected.id] : []), ...used])].filter(id => state.byId.has(id));
  const squares = ids.map(id => {
    const a = state.byId.get(id);
    const b = document.createElement('button');
    b.className = 'mix-sq' + (state.mode === 'apply' && state.selected?.id === id ? ' selected' : '');
    b.title = a.name;
    const sw = finishSwatch(a, 60);
    sw.style.width = sw.style.height = '';
    b.append(sw);
    b.onclick = () => select(a);
    return b;
  });
  const ex = document.createElement('button');
  ex.className = 'mix-sq existing' + (state.mode === 'existing' ? ' selected' : '') + (used.has(EXISTING) ? '' : ' unused');
  ex.title = 'Existing facade to remain';
  ex.append(swatch({ type: 'existing', w: 6, h: 6 }));
  ex.onclick = () => setMode(state.mode === 'existing' ? 'apply' : 'existing');
  squares.push(ex);
  // keep the strip at four or more slots, like the sketch
  while (squares.length < 4) {
    const e = document.createElement('div');
    e.className = 'mix-sq empty';
    squares.push(e);
  }
  $('mix').replaceChildren(...squares);

  const d = $('mixDetail');
  if (state.mode === 'existing') {
    d.innerHTML = `<div class="mix-name">Existing facade to remain</div>
      <div class="mix-meta">Click walls to mark them; click again to unmark. Excluded from assembly totals.</div>`;
  } else if (state.selected) {
    const a = state.selected;
    const area = entriesWhere(s => state.assignments.get(s.key) === a.id).reduce((s, e) => s + e.area, 0);
    d.innerHTML = `<div class="mix-name"></div>
      <div class="mix-meta">${a.depth_in} in deep · ${a.r_label} · ${area ? fmtInt(area) + ' SF applied' : 'not applied yet'}</div>
      <label class="mix-fin"><span>Exterior finish</span><select aria-label="Exterior finish"></select></label>
      <a class="cta" href="#">Open detail →</a>`;
    d.querySelector('.mix-name').textContent = a.name;
    finishPicker(d.querySelector('.mix-fin select'), a);
    d.querySelector('.cta').onclick = e => {
      e.preventDefault();
      openDetail(a);
    };
  } else {
    d.innerHTML = '<div class="mix-meta">Pick an assembly below, then click walls on the model.</div>';
  }
}

// Exterior finish of the selected assembly: the dataset's default look, or a variant from the
// dataset's façade variant atlas (same material, linked to this assembly first). A visual choice:
// variants don't change the assembly's numbers (VARIANT_ATLAS.md).
function finishPicker(sel, a) {
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const base = baseFinishFor(a);
  const { linked, same } = variantsFor(a.id, base?.material_id);
  const opt = v => `<option value="${v.id}">${esc(v.name)} · ${v.module_width_mm}×${v.module_height_mm} mm</option>`;
  const chosen = chosenVariants()[a.id] ?? '';
  const def = defaultLookFor(a);
  sel.innerHTML = `<option value="">Dataset default${def ? ' · ' + esc(def.name) : ''}</option>` +
    (linked.length ? `<optgroup label="Variants for this assembly">${linked.map(opt).join('')}</optgroup>` : '') +
    (same.length ? `<optgroup label="Other ${esc(base?.material_id ?? '')} variants">${same.map(opt).join('')}</optgroup>` : '');
  sel.value = chosen;
  sel.disabled = !linked.length && !same.length;
  sel.onchange = () => {
    setVariant(a.id, sel.value || null);
    state.panels.forEach(paint);
    renderMix();
    renderSelected();
    renderLibrary();
  };
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.seg [data-mode]').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-checked', b.dataset.mode === mode);
  });
  $('viewMain').classList.toggle('mode-existing', mode === 'existing');
  renderMix();
  renderStyleApply();
}

$('pager').addEventListener('input', e => {
  state.page = +e.target.value;
  renderLibrary();
});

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
  const counts = floorStacks(floorSet, state.massing).map(st => st.cfg.count);
  $('floorKey').hidden = false;
  $('floorCount').textContent = counts.length > 1
    ? `${counts.join(' + ')} floors by volume`
    : `${counts[0]} ${counts[0] === 1 ? 'floor' : 'floors'}`;
  const mq = '?m=' + encodeURIComponent(info.id);
  $('floorEdit').href = 'skin.html' + mq;
  $('back').href = 'suggest.html' + mq;
  $('addMore').href = 'suggest.html' + mq;
  skin = loadSkin(info.id);
  state.panels = buildPanels(state.massing, floorSet);
  scene.add(createPanelGroup(state.massing, state.panels));
  skin.surfaces = expandWallKeys(skin.surfaces, state.panels);
  state.scene = scene;
  drawGlazing();
  state.hover = overlay(0.08);
  state.pickMark = overlay(0.2);
  scene.add(state.hover, state.pickMark);
  mainView.setScene(scene, state.massing.viewBounds);
  miniView.setScene(scene, state.massing.viewBounds);

  const saved = storageGet(projectKey());
  if (saved?.assignments) {
    // older saves are keyed by whole wall; those spread to every floor of the wall
    const keys = new Set(state.panels.map(p => p.key));
    for (const [k, id] of Object.entries(expandWallKeys(saved.assignments, state.panels))) {
      if ((id === EXISTING || state.byId.has(id)) && keys.has(k)) state.assignments.set(k, id);
    }
    calculate();
  }
  state.panels.forEach(paint);
  mountPickModes($('pickModes'), () => setOverlay(state.hover, null));
  renderStyleApply();
}

// ---------- Glazing (window-to-wall ratio per preliminary wall assembly) ----------

function drawGlazing() {
  if (windowsGroup) {
    state.scene.remove(windowsGroup);
    windowsGroup.traverse(o => o.geometry?.dispose());
  }
  const layout = windowLayout(state.panels, skin);
  windowsGroup = createWindows(layout, { real: true });
  windowsGroup.visible = $('showWin').checked;
  state.scene.add(windowsGroup);
  renderGlazing(layout);
}

function renderGlazing(layout) {
  const rects = layout.walls.flatMap(l => l.rects);
  const total = state.massing.wallArea;
  const rows = skin.styles.map(st => {
    const wa = state.panels.filter(p => skin.surfaces[p.key] === st.id).reduce((a, p) => a + p.area, 0);
    if (!wa) return null;
    const ga = rects.filter(r => r.styleId === st.id).reduce((a, r) => a + r.area, 0);
    const row = document.createElement('div');
    row.className = 'gl-row';
    row.append(hatchSwatch(st.hatch, 22));
    const name = document.createElement('span');
    name.innerHTML = '<b></b><small></small>';
    name.querySelector('b').textContent = st.name;
    name.querySelector('small').textContent = fmtInt(wa) + ' SF of wall';
    const field = document.createElement('label');
    field.className = 'f-unit';
    field.innerHTML = `<input type="number" min="0" max="90" step="5" aria-label="Glazing percent"> %`;
    const input = field.querySelector('input');
    input.value = st.wwr;
    input.onchange = () => {
      st.wwr = Math.max(0, Math.min(90, Math.round(+input.value || 0)));
      saveSkin(state.massingInfo.id, skin);
      drawGlazing();
    };
    const drawn = document.createElement('span');
    drawn.className = 'gl-drawn';
    drawn.textContent = Math.round((ga / wa) * 100) + '% drawn';
    row.append(name, field, drawn);
    return row;
  }).filter(Boolean);
  const sum = document.createElement('div');
  sum.className = 'i-row';
  sum.innerHTML = `<span><b>Whole facade</b><small>${fmtInt(layout.area)} SF of glazing</small></span><span><b>${total ? Math.round((layout.area / total) * 100) : 0}%</b></span>`;
  if (!rows.length) {
    $('glazing').innerHTML = `<p class="explore-empty">Glazing is set per preliminary wall assembly. <a class="link" href="skin.html?m=${encodeURIComponent(state.massingInfo.id)}">Apply them on the Skin viewer</a> first.</p>`;
    return;
  }
  $('glazing').replaceChildren(...rows, sum);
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

// The assembly's real finish (blue duotone) where one is applied; otherwise the preliminary assembly's hatch
function paint(s) {
  const id = state.assignments.get(s.key);
  if (id) return (s.mesh.material = materialFor(id === EXISTING ? EXISTING_LOOK : state.byId.get(id)));
  const st = skin?.styles.find(x => x.id === skin.surfaces[s.key]);
  s.mesh.material = st ? hatchMaterial(st.hatch, mainView.renderer) : defaultWall;
}

// A click takes the set the SELECT mode names (one wall on one floor … all surfaces); hover previews it
function wireViewer(view) {
  let down = null;
  const panelAt = e => {
    if (!state.massing) return null;
    const roofs = state.massing.surfaces.filter(s => s.kind !== 'wall').map(s => s.mesh);
    return view.pick(e, [...state.panels.map(p => p.mesh), ...roofs])?.userData.panel ?? null;
  };
  view.canvas.addEventListener('pointerdown', e => (down = { x: e.clientX, y: e.clientY }));
  view.canvas.addEventListener('pointermove', e => {
    if (!state.massing || e.buttons) return;
    const p = panelAt(e);
    const set = p ? pickSet(state.panels, p, e.shiftKey ? 'one' : getPickMode()) : null;
    setOverlay(state.hover, set);
    $('pickInfo').textContent = p ? describeSet(set, p, e.shiftKey ? 'one' : getPickMode()) : '';
    view.canvas.style.cursor = p ? 'pointer' : '';
  });
  view.canvas.addEventListener('pointerleave', () => {
    setOverlay(state.hover, null);
    $('pickInfo').textContent = '';
  });
  view.canvas.addEventListener('pointerup', e => {
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const p = panelAt(e);
    if (!p) return;
    const set = pickSet(state.panels, p, getPickMode());
    if (e.altKey) assign(set, null);
    else if (!e.shiftKey && state.mode === 'existing') assign(set, set.every(q => state.assignments.get(q.key) === EXISTING) ? null : EXISTING);
    else if (!e.shiftKey && state.selected) assign(set, state.selected.id);
    state.picked = p;
    mark(state.pickMark, p);
    refresh();
  });
  view.canvas.addEventListener('dblclick', () => view.reset());
}

function assign(surfaces, id) {
  for (const s of surfaces) {
    if (id) state.assignments.set(s.key, id);
    else state.assignments.delete(s.key);
    paint(s);
  }
  state.stale = true;
  renderMix();
  renderStyleApply();
  autosave();
}

// Kept in the browser on every change, so leaving the page and coming back loses nothing
function autosave() {
  if (!state.massingInfo) return;
  const prev = storageGet(projectKey()) ?? {};
  storageSet(projectKey(), { ...prev, ...projectData(), totals: state.stale ? prev.totals ?? null : state.totals });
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
  state.stale = false;
  document.querySelectorAll('.actions .muted').forEach(b => b.classList.remove('muted'));
}

function refresh() {
  const sel = state.selected;
  const selected = sel ? summarize(entriesWhere(s => state.assignments.get(s.key) === sel.id), { fallback: sel }) : {};
  const p = state.picked;
  fillTable($('bigTable'), [selected, state.totals ?? {}]);
  $('bigTable').classList.toggle('stale', state.stale && !!state.totals);

  const m = state.massing;
  if (!m) return ($('status').textContent = '');
  const done = entriesWhere(() => true).reduce((s, e) => s + e.area, 0);
  const ex = existingArea();
  const pct = v => (Math.round((v / m.wallArea) * 100) || 0) + '%';
  $('status').textContent =
    `${state.massingInfo.name} · ${fmtInt(m.wallArea)} SF facade · ${pct(done)} assigned` +
    (ex ? ` · ${pct(ex)} existing to remain` : '') +
    (p ? ` · wall ${p.wall.index} (${p.orientation}), floor ${p.floor}: ${state.byId.get(state.assignments.get(p.key))?.name ?? (state.assignments.get(p.key) === EXISTING ? 'existing to remain' : 'no assembly')}` : '');
}

function buildTable(el, headers) {
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const head = `<div class="dt-row dt-head"><span></span>${headers.map(h => `<span>${h}</span>`).join('')}</div>`;
  const body = SECTIONS.map(sec => `
    <section class="dt-section" data-section="${sec.id}" ${sec.id === tab ? '' : 'hidden'}>
      ${sec.groups.map(g => `
        <div class="dt-group">
          <div class="dt-cat">${esc(g.cat)}</div>
          ${g.rows.map(([label, key, unit]) => `
            <div class="dt-row"><span>${esc(label)}<small>${esc(unit)}</small></span><span data-k="${key}" data-c="0"></span><span data-k="${key}" data-c="1"></span></div>`).join('')}
        </div>`).join('')}
    </section>`).join('');
  el.innerHTML = head + body;
}


function renderTabsBar() {
  const bar = $('panelTabs');
  bar.replaceChildren(...SECTIONS.map(sec => {
    const b = document.createElement('button');
    b.textContent = sec.title;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', sec.id === tab);
    b.classList.toggle('active', sec.id === tab);
    b.onclick = () => {
      tab = sec.id;
      storageSet('buildskin:tab', tab);
      renderTabsBar();
      document.querySelectorAll('#bigTable .dt-section').forEach(el => (el.hidden = el.dataset.section !== tab));
    };
    return b;
  }));
}

function fillTable(el, cols) {
  el.querySelectorAll('[data-k]').forEach(span => {
    const v = cols[span.dataset.c][span.dataset.k] ?? '—';
    span.textContent = v;
    span.classList.toggle('nodata', v === NO_DATA || v === 'Not modeled');
  });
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
    totals: state.totals,
  };
}

// Whole project for the file: site, floors, facade styles, selection and the assemblies it uses
function projectFile() {
  const used = new Set([...getSelection(), ...state.assignments.values()]);
  return {
    ...projectData(),
    site: loadSite(),
    floors: storageGet(floorsKey(state.massingInfo.id)),
    skin: storageGet(skinKey(state.massingInfo.id)),
    selection: getSelection(),
    finishVariants: chosenVariants(),
    userAssemblies: listUserAssemblies().filter(a => used.has(a.id)),
  };
}

async function openProject(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return ($('saveNote').textContent = 'That file is not a BuildSkin project.');
  }
  if (data?.app !== 'buildskin' || !data.massing?.id) return ($('saveNote').textContent = 'That file is not a BuildSkin project.');
  const info = await getMassing(data.massing.id);
  if (!info) return ($('saveNote').textContent = `This project uses the massing “${data.massing.name}”, which is not in this browser. Drop its .obj on Project input first, then open the file again.`);
  const id = info.id;
  (data.userAssemblies ?? []).forEach(saveUserAssembly);
  if (data.site) saveSite(data.site);
  if (data.floors) storageSet(floorsKey(id), data.floors);
  if (data.skin) saveSkin(id, data.skin);
  if (data.selection) storageSet('buildskin:selection', data.selection);
  if (data.finishVariants) storageSet('buildskin:finishVariants', data.finishVariants);
  storageSet('facade:project:' + id, { ...data, massing: { ...data.massing, id } });
  location.href = 'calculator.html?m=' + encodeURIComponent(id);
}

function slug() {
  return (state.massingInfo?.name ?? 'project').replace(/[^\w-]+/g, '-').toLowerCase();
}

function wireActions() {
  $('btnCalc').onclick = () => {
    if (!state.massing) return;
    calculate();
    refresh();
  };
  $('btnSave').onclick = () => {
    if (!state.massing) return;
    if (state.stale) calculate();
    const data = projectFile();
    storageSet(projectKey(), projectData());
    download(`${slug()}-buildskin.json`, JSON.stringify(data, null, 2), 'application/json');
    $('saveNote').textContent = `Saved ${slug()}-buildskin.json. Open it here later to pick up where you left off.`;
    refresh();
  };
  $('btnExport').onclick = () => {
    if (!state.massing) return;
    if (state.stale) calculate();
    download(`${slug()}-buildskin-schedule.csv`, scheduleCsv(), 'text/csv');
    refresh();
  };
  $('btnOpen').onclick = () => $('openFile').click();
  $('openFile').onchange = e => e.target.files[0] && openProject(e.target.files[0]);
  $('btnImage').onclick = () => {
    if (!state.massing) return;
    mainView.render();
    const a = Object.assign(document.createElement('a'), { href: mainView.canvas.toDataURL('image/png'), download: `${slug()}-buildskin.png` });
    document.body.append(a);
    a.click();
    a.remove();
  };
  $('showWin').onchange = () => windowsGroup && (windowsGroup.visible = $('showWin').checked);
  $('applyAll').onclick = () => {
    if (state.massing && state.selected) assign(state.panels, state.selected.id);
    refresh();
  };
  $('clearAll').onclick = () => {
    if (state.massing) assign(state.panels, null);
    refresh();
  };
  document.querySelectorAll('.seg [data-mode]').forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
  $('search').addEventListener('input', e => {
    state.query = e.target.value;
    state.page = 0;
    renderLibrary();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.target === $('search')) return;
    state.selected = null;
    state.picked = null;
    mark(state.pickMark, null);
    setMode('apply');
    renderLibrary();
    refresh();
  });
}

function scheduleCsv() {
  const q = v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const rows = [['Wall', 'Floor', 'Orientation', 'Area (SF)', 'Assembly ID', 'Assembly', 'Cladding', 'Structure', 'Depth (in)', 'U-factor (BTU/h·SF·°F)', 'U verified', 'UA (BTU/h·°F)', 'R-value', 'Heat capacity (BTU/SF·°F)', 'SHGC', 'VT', 'WWR', 'Double skin']];
  for (const s of state.panels) {
    const id = state.assignments.get(s.key);
    const a = state.byId.get(id);
    if (id === EXISTING) {
      rows.push([s.wall.index, s.floor, s.orientation, s.area.toFixed(1), '', 'EXISTING TO REMAIN']);
      continue;
    }
    rows.push([s.wall.index, s.floor, s.orientation, s.area.toFixed(1), ...(a ? [a.id, a.name, a.cladding, a.structure, a.depth_in, a.u_factor?.toFixed(4) ?? '', a.u_verified ? 'yes' : 'NO', a.u_factor != null ? (a.u_factor * s.area).toFixed(1) : '', a.r_label, a.heat_capacity ?? '', a.shgc ?? '', a.vt ?? '', a.wwr, a.double_skin ? 'yes' : 'no'] : ['', 'UNASSIGNED'])]);
  }
  rows.push([], ['TOTAL', '', 'Category', 'Value', 'Unit / target'], ...ALL_ROWS.map(r => [r.label, '', r.cat, state.totals[r.key] ?? '', r.unit]));
  return rows.map(r => r.map(q).join(',')).join('\n');
}
