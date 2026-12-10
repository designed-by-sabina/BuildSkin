// Massing page: drop an .obj or .3dm, or pick one of the four library models. Choosing one goes
// straight on to the Facade Subdivision page. Units and up-axis come from the file (or the library
// manifest); there are no options to change them here.
import { buildMassing } from './massing-core.js';
import { renderThumbnail } from './viewer.js';
import { listMassings, loadMassingText, saveUpload, setCurrentMassingId } from './massings.js';
import { loadRhino, convert3dm } from './rhino-import.js';
import { mountHead } from './sketch-head.js';
import { ripple } from './motion.js';

const $ = id => document.getElementById(id);
const TILES = 4; // library models plus placeholders, for now
// Small title inside each square, in library order (the last two are placeholders for now)
const TITLES = ['Townhouse', 'Apartment Building', 'Office Tower', 'School'];

mountHead($('head'), { zone: true });
showLibrary();

async function showLibrary() {
  const lib = (await listMassings()).filter(m => m.source !== 'upload');
  const tiles = [];
  for (let i = 0; i < Math.max(TILES, lib.length); i++) {
    const m = lib[i];
    const el = document.createElement(m ? 'button' : 'div');
    el.className = 'sh-tile' + (m ? '' : ' empty');
    if (m) {
      el.type = 'button';
      el.title = m.name;
      el.setAttribute('aria-label', m.name);
      el.addEventListener('click', () => go(m.id));
      thumb(m, el);
    }
    const title = TITLES[i] ?? m?.name;
    if (title) {
      const t = document.createElement('span');
      t.className = 'sh-tile-name';
      t.textContent = title;
      el.append(t);
    }
    tiles.push(el);
  }
  $('libGrid').replaceChildren(...tiles);
  ripple($('libGrid'), { step: 40 }); // the squares ripple in
}

async function thumb(m, el) {
  try {
    const img = new Image();
    img.alt = '';
    img.src = renderThumbnail(buildMassing(await loadMassingText(m), m));
    el.prepend(img);
  } catch { /* leave the square empty */ }
}

function go(id) {
  setCurrentMassingId(id);
  location.href = 'skin.html?m=' + encodeURIComponent(id);
}

// ---------- Drop ----------

const drop = $('drop');
const input = $('fileInput');
input.addEventListener('change', () => upload(input.files[0]));
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => {
  e.preventDefault();
  drop.classList.add('over');
}));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('over')));
drop.addEventListener('drop', e => {
  e.preventDefault();
  upload(e.dataTransfer.files[0]);
});

async function upload(file) {
  input.value = '';
  if (!file) return;
  const name = file.name.replace(/\.(obj|3dm)$/i, '');
  try {
    let text, units = 'ft';
    if (/\.3dm$/i.test(file.name)) {
      $('dropMsg').textContent = 'Reading ' + file.name + '…';
      ({ text, units } = convert3dm(await loadRhino(), await file.arrayBuffer(), file.name));
    } else if (/\.obj$/i.test(file.name)) {
      text = await file.text();
    } else {
      throw new Error('Drop an .obj or .3dm file');
    }
    const rec = { id: null, name, units, up: 'y' };
    buildMassing(text, rec); // throws if the file is not a usable massing
    const saved = await saveUpload({ name, text, units });
    go(saved.id);
  } catch (err) {
    $('dropMsg').textContent = err.message;
  }
}
