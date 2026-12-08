// Page 3, Skin viewer: floors, and preliminary wall assemblies (blue hatches) applied to floor surfaces.
// Glazing (window-to-wall ratio per preliminary assembly) is set on Apply & results.
import * as THREE from 'three';
import { mountNav, fmtInt } from './common.js';
import { buildMassing } from './massing-core.js';
import { Viewer, createMassingGroup, createFloorLines, baseMaterial } from './viewer.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { loadFloorSet, floorLineGroups } from './floors-data.js';
import { showFloors } from './floors.js';
import { HATCHES, loadSkin, saveSkin, newStyle, hatchSwatch, hatchMaterial, disposeGroup } from './skin-data.js';
import { buildPanels, createPanelGroup, disposePanels, expandWallKeys, mountPickModes, getPickMode, pickSet, describeSet, setOverlay } from './panels.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

mountNav($('nav'), 1);
const mainView = new Viewer($('viewMain'), { view: 'front' });
const miniView = new Viewer($('viewMini'), { view: 'back', silhouette: 1.5 });

let info = null;
let massing = null;
let skin = null;
let active = null; // style id being painted, or 0 = eraser
let floorLines = null;
let hover = null;
let scene = null;
let panels = [];
let panelGroup = null;
const plain = baseMaterial();

init();

async function init() {
  const param = new URLSearchParams(location.search).get('m');
  info = (await getMassing(param ?? getCurrentMassingId())) ?? (await listMassings())[0] ?? null;
  if (!info) return empty('No massing yet. Pick one on Project input.');
  setCurrentMassingId(info.id);
  const mq = '?m=' + encodeURIComponent(info.id);
  $('crumbName').textContent = info.name;
  $('back').href = 'massing.html' + mq;
  $('continue').href = 'suggest.html' + mq;
  try {
    massing = buildMassing(await loadMassingText(info), info);
  } catch (err) {
    showFloors(info, null);
    return empty(`Could not read ${info.name}: ${err.message}`);
  }
  skin = loadSkin(info.id);
  active = skin.styles[0]?.id ?? null;

  scene = new THREE.Scene();
  scene.add(createMassingGroup(massing));
  hover = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  hover.visible = false;
  scene.add(hover);
  mainView.setScene(scene, massing.viewBounds);
  miniView.setScene(scene, massing.viewBounds);
  mountPickModes($('pickModes'), () => setOverlay(hover, null));
  rebuildPanels();

  showFloors(info, massing, desc => {
    $('summary').textContent = `${info.name.toUpperCase()} · ${desc}`;
    redraw(true);
  });
  renderStyles();
  wire(mainView);
  wire(miniView);
  (function loop() {
    mainView.render();
    miniView.render();
    requestAnimationFrame(loop);
  })();
}

function empty(msg) {
  $('emptyMsg').textContent = msg;
  $('emptyMsg').hidden = false;
}

const styleOf = p => skin.styles.find(s => s.id === skin.surfaces[p.key]);
const areaOf = list => list.reduce((a, p) => a + p.area, 0);

function paint(p) {
  const st = styleOf(p);
  p.mesh.material = st ? hatchMaterial(st.hatch, mainView.renderer) : plain;
}

// One surface per wall per floor; rebuilt whenever the floors change
function rebuildPanels() {
  disposePanels(panelGroup);
  panels = buildPanels(massing, loadFloorSet(info.id));
  panelGroup = createPanelGroup(massing, panels);
  scene.add(panelGroup);
  const migrated = expandWallKeys(skin.surfaces, panels);
  if (JSON.stringify(migrated) !== JSON.stringify(skin.surfaces)) {
    skin.surfaces = migrated;
    save();
  }
  panels.forEach(paint);
  setOverlay(hover, null);
}

// Floor lines follow the floors
function redraw(floorsChanged = false) {
  if (!massing) return;
  const set = loadFloorSet(info.id);
  if (floorsChanged) {
    rebuildPanels();
    renderStyles();
  }
  if (floorLines) {
    scene.remove(floorLines);
    disposeGroup(floorLines);
  }
  floorLines = createFloorLines(floorLineGroups(set, massing));
  scene.add(floorLines);
  renderSummary();
}

function save() {
  saveSkin(info.id, skin);
}

// ---------- Styles panel ----------

function renderStyles() {
  const rows = skin.styles.map(st => {
    const area = areaOf(panels.filter(p => skin.surfaces[p.key] === st.id));
    const row = document.createElement('div');
    row.className = 'sk-style' + (st.id === active ? ' active' : '');
    row.innerHTML = `
      <button type="button" class="sk-sw" title="Apply ${esc(st.name)}"></button>
      <div class="sk-main">
        <input class="sk-name" value="${esc(st.name)}" aria-label="Name">
        <small>${area ? fmtInt(area) + ' SF of wall' : 'Not on any wall yet'}</small>
      </div>
      <select class="sk-hatch" aria-label="Hatch">${HATCHES.map(h => `<option value="${h.id}" ${h.id === st.hatch ? 'selected' : ''}>${h.label}</option>`).join('')}</select>
      <button type="button" class="link sk-del" title="Delete">Delete</button>`;
    row.querySelector('.sk-sw').append(hatchSwatch(st.hatch, 40));
    row.addEventListener('click', e => {
      if (e.target.closest('input, select, .sk-del')) return;
      active = st.id;
      renderStyles();
    });
    row.querySelector('.sk-name').addEventListener('change', e => {
      st.name = e.target.value.trim() || st.name;
      save();
      renderStyles();
    });
    row.querySelector('.sk-hatch').addEventListener('change', e => {
      st.hatch = e.target.value;
      save();
      panels.forEach(paint);
      renderStyles();
    });
    row.querySelector('.sk-del').addEventListener('click', () => {
      skin.styles = skin.styles.filter(s => s.id !== st.id);
      for (const k of Object.keys(skin.surfaces)) if (skin.surfaces[k] === st.id) delete skin.surfaces[k];
      if (active === st.id) active = skin.styles[0]?.id ?? 0;
      save();
      panels.forEach(paint);
      redraw();
      renderStyles();
    });
    return row;
  });
  $('styles').replaceChildren(...rows);
  $('eraser').classList.toggle('on', active === 0);
  const st = skin.styles.find(s => s.id === active);
  $('brush').innerHTML = '';
  if (st) $('brush').append(hatchSwatch(st.hatch, 18), document.createTextNode(' Applying: ' + st.name));
  else $('brush').textContent = active === 0 ? 'Eraser: click surfaces to clear them' : 'Add a preliminary assembly to start';
}

$('addStyle').addEventListener('click', () => {
  if (!skin) return;
  active = newStyle(skin).id;
  save();
  renderStyles();
});
$('eraser').addEventListener('click', () => {
  active = 0;
  renderStyles();
});
$('applyAll').addEventListener('click', () => {
  if (!massing || !active) return;
  panels.forEach(p => (skin.surfaces[p.key] = active));
  changed();
});
$('clearAll').addEventListener('click', () => {
  if (!massing) return;
  skin.surfaces = {};
  changed();
});

function changed() {
  save();
  panels.forEach(paint);
  redraw();
  renderStyles();
}

function renderSummary() {
  const total = massing.wallArea;
  const styled = areaOf(panels.filter(styleOf));
  $('status').textContent = `${info.name} · ${fmtInt(total)} SF facade · ${Math.round((styled / total) * 100) || 0}% with a preliminary assembly`;
}

// ---------- Viewer clicks ----------

// What a click takes depends on the SELECT mode: one wall on one floor, a wall on every floor,
// a whole floor, a whole elevation, or everything. Hover previews the set.
function wire(view) {
  let down = null;
  const panelAt = e => {
    if (!massing) return null;
    const roofs = massing.surfaces.filter(s => s.kind !== 'wall').map(s => s.mesh);
    return view.pick(e, [...panels.map(p => p.mesh), ...roofs])?.userData.panel ?? null;
  };
  view.canvas.addEventListener('pointerdown', e => (down = { x: e.clientX, y: e.clientY }));
  view.canvas.addEventListener('pointermove', e => {
    if (!massing || e.buttons) return;
    const p = panelAt(e);
    const set = p ? pickSet(panels, p, getPickMode()) : null;
    setOverlay(hover, set);
    $('pickInfo').textContent = p ? describeSet(set, p, getPickMode()) : '';
    view.canvas.style.cursor = p ? 'pointer' : '';
  });
  view.canvas.addEventListener('pointerleave', () => {
    setOverlay(hover, null);
    $('pickInfo').textContent = '';
  });
  view.canvas.addEventListener('pointerup', e => {
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const p = panelAt(e);
    if (!p) return;
    const set = pickSet(panels, p, getPickMode());
    // Clicking a set that already has the active style everywhere takes it off again
    const erase = e.altKey || active === 0 || (active && set.every(q => skin.surfaces[q.key] === active));
    for (const q of set) {
      if (erase) delete skin.surfaces[q.key];
      else if (active) skin.surfaces[q.key] = active;
    }
    changed();
  });
  view.canvas.addEventListener('dblclick', () => view.reset());
}
