// Page 3, Skin viewer: floors, facade styles (hatches) painted on walls, and windows from a
// window-to-wall ratio per style, lined up with the floors. No assemblies yet.
import * as THREE from 'three';
import { mountNav, fmtInt } from './common.js';
import { buildMassing } from './massing-core.js';
import { Viewer, createMassingGroup, createFloorLines, baseMaterial } from './viewer.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { loadFloorSet, floorLineGroups } from './floors-data.js';
import { showFloors } from './floors.js';
import { HATCHES, loadSkin, saveSkin, newStyle, hatchSwatch, hatchMaterial, windowLayout, createWindows, disposeGroup } from './skin-data.js';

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
let windows = null;
let layout = { walls: [], area: 0 };
let hover = null;
let scene = null;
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
  massing.walls.forEach(paint);

  showFloors(info, massing, desc => {
    $('summary').textContent = `${info.name.toUpperCase()} · ${desc}`;
    redraw();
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

const styleOf = idx => skin.styles.find(s => s.id === skin.surfaces[idx]);

function paint(wall) {
  const st = styleOf(wall.index);
  wall.mesh.material = st ? hatchMaterial(st.hatch, mainView.renderer) : plain;
}

// Floor lines + windows follow the floors and the styles
function redraw() {
  if (!massing) return;
  const set = loadFloorSet(info.id);
  for (const g of [floorLines, windows]) {
    if (g) {
      scene.remove(g);
      disposeGroup(g);
    }
  }
  floorLines = createFloorLines(floorLineGroups(set, massing));
  layout = windowLayout(massing, set, skin);
  windows = createWindows(layout);
  windows.visible = $('showWin').checked;
  scene.add(floorLines, windows);
  renderSummary();
}

function save() {
  saveSkin(info.id, skin);
}

// ---------- Styles panel ----------

function renderStyles() {
  const rows = skin.styles.map(st => {
    const area = massing.walls.filter(w => skin.surfaces[w.index] === st.id).reduce((a, w) => a + w.area, 0);
    const row = document.createElement('div');
    row.className = 'sk-style' + (st.id === active ? ' active' : '');
    row.innerHTML = `
      <button type="button" class="sk-sw" title="Paint with ${esc(st.name)}"></button>
      <div class="sk-main">
        <input class="sk-name" value="${esc(st.name)}" aria-label="Style name">
        <small>${area ? fmtInt(area) + ' SF of wall' : 'Not on any wall yet'}</small>
      </div>
      <label class="f-field sk-wwr">WINDOWS
        <span class="f-unit"><input type="number" min="0" max="90" step="5" value="${st.wwr}" aria-label="Window to wall ratio"> %</span>
      </label>
      <select class="sk-hatch" aria-label="Hatch">${HATCHES.map(h => `<option value="${h.id}" ${h.id === st.hatch ? 'selected' : ''}>${h.label}</option>`).join('')}</select>
      <button type="button" class="link sk-del" title="Delete style">Delete</button>`;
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
    row.querySelector('.sk-wwr input').addEventListener('change', e => {
      st.wwr = Math.max(0, Math.min(90, Math.round(+e.target.value || 0)));
      save();
      redraw();
      renderStyles();
    });
    row.querySelector('.sk-hatch').addEventListener('change', e => {
      st.hatch = e.target.value;
      save();
      massing.walls.forEach(paint);
      renderStyles();
    });
    row.querySelector('.sk-del').addEventListener('click', () => {
      skin.styles = skin.styles.filter(s => s.id !== st.id);
      for (const k of Object.keys(skin.surfaces)) if (skin.surfaces[k] === st.id) delete skin.surfaces[k];
      if (active === st.id) active = skin.styles[0]?.id ?? 0;
      save();
      massing.walls.forEach(paint);
      redraw();
      renderStyles();
    });
    return row;
  });
  $('styles').replaceChildren(...rows);
  $('eraser').classList.toggle('on', active === 0);
  const st = skin.styles.find(s => s.id === active);
  $('brush').innerHTML = '';
  if (st) $('brush').append(hatchSwatch(st.hatch, 18), document.createTextNode(' Painting: ' + st.name));
  else $('brush').textContent = active === 0 ? 'Eraser: click walls to clear them' : 'Add a style to start';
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
  massing.walls.forEach(w => (skin.surfaces[w.index] = active));
  changed();
});
$('clearAll').addEventListener('click', () => {
  if (!massing) return;
  skin.surfaces = {};
  changed();
});
$('showWin').addEventListener('change', () => windows && (windows.visible = $('showWin').checked));

function changed() {
  save();
  massing.walls.forEach(paint);
  redraw();
  renderStyles();
}

function renderSummary() {
  const total = massing.wallArea;
  const styled = massing.walls.filter(w => styleOf(w.index)).reduce((a, w) => a + w.area, 0);
  const rows = skin.styles.map(st => {
    const walls = layout.walls.filter(l => skin.surfaces[l.wall.index] === st.id);
    const wa = massing.walls.filter(w => skin.surfaces[w.index] === st.id).reduce((a, w) => a + w.area, 0);
    const ga = walls.reduce((a, l) => a + l.rects.reduce((b, r) => b + (r.u1 - r.u0) * (r.y1 - r.y0), 0), 0);
    return wa ? `<div class="i-row"><span>${esc(st.name)}<small>asked ${st.wwr}%</small></span><span>${Math.round((ga / wa) * 100)}% drawn</span></div>` : '';
  }).join('');
  $('winSum').innerHTML = rows +
    `<div class="i-row"><span><b>Whole facade</b><small>${fmtInt(layout.area)} SF of windows</small></span><span><b>${total ? Math.round((layout.area / total) * 100) : 0}%</b></span></div>`;
  $('status').textContent = `${info.name} · ${fmtInt(total)} SF facade · ${Math.round((styled / total) * 100) || 0}% styled · window-to-wall ${total ? Math.round((layout.area / total) * 100) : 0}%`;
}

// ---------- Viewer clicks ----------

function wire(view) {
  let down = null;
  const wallAt = e => {
    const s = view.pick(e, massing?.surfaces.map(x => x.mesh) ?? [])?.userData.surface;
    return s?.kind === 'wall' ? s : null;
  };
  view.canvas.addEventListener('pointerdown', e => (down = { x: e.clientX, y: e.clientY }));
  view.canvas.addEventListener('pointermove', e => {
    if (!massing || e.buttons) return;
    const s = wallAt(e);
    hover.visible = !!s;
    if (s) hover.geometry = s.geometry;
    view.canvas.style.cursor = s ? 'pointer' : '';
  });
  view.canvas.addEventListener('pointerleave', () => (hover.visible = false));
  view.canvas.addEventListener('pointerup', e => {
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const s = wallAt(e);
    if (!s) return;
    if (e.altKey || active === 0) delete skin.surfaces[s.index];
    else if (active) skin.surfaces[s.index] = skin.surfaces[s.index] === active ? undefined : active;
    if (skin.surfaces[s.index] === undefined) delete skin.surfaces[s.index];
    changed();
  });
  view.canvas.addEventListener('dblclick', () => view.reset());
}
