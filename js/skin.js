// Facade Subdivision page: the massing, and its floors (one count for the massing, or per volume).
// Walls are cut into one surface per floor from these floors (js/panels.js) for the later pages.
import * as THREE from 'three';
import { fmtInt } from './common.js';
import { buildMassing } from './massing-core.js';
import { Viewer, createMassingGroup, createFloorLines } from './viewer.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { loadFloorSet, floorLineGroups } from './floors-data.js';
import { showFloors } from './floors.js';
import { disposeGroup } from './skin-data.js';
import { mountHead } from './sketch-head.js';

const $ = id => document.getElementById(id);

const view = new Viewer($('viewMain'), { view: 'front' });
let info = null;
let massing = null;
let scene = null;
let floorLines = null;

init();

async function init() {
  const param = new URLSearchParams(location.search).get('m');
  info = (await getMassing(param ?? getCurrentMassingId())) ?? (await listMassings())[0] ?? null;
  if (info) setCurrentMassingId(info.id);
  mountHead($('head'), { zone: true, massing: true });
  if (!info) {
    showFloors(null, null);
    return empty('No massing yet.');
  }
  $('continue').href = 'suggest.html?m=' + encodeURIComponent(info.id);
  try {
    massing = buildMassing(await loadMassingText(info), info);
  } catch (err) {
    showFloors(info, null);
    return empty(`Could not read ${info.name}: ${err.message}`);
  }
  scene = new THREE.Scene();
  scene.add(createMassingGroup(massing));
  view.setScene(scene, massing.viewBounds);
  $('perVol').disabled = massing.volumes.length < 2;
  showFloors(info, massing, desc => drawFloors(desc));
  view.canvas.addEventListener('dblclick', () => view.reset());
  (function loop() {
    view.render();
    requestAnimationFrame(loop);
  })();
}

function empty(msg) {
  $('emptyMsg').textContent = msg;
  $('emptyMsg').hidden = false;
}

// Floor lines follow the floors
function drawFloors(desc) {
  if (!massing) return;
  if (floorLines) {
    scene.remove(floorLines);
    disposeGroup(floorLines);
  }
  floorLines = createFloorLines(floorLineGroups(loadFloorSet(info.id), massing));
  scene.add(floorLines);
  $('status').textContent = `${info.name} · ${fmtInt(massing.wallArea)} SF facade · ${desc}`;
}
