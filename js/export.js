// Export & Save page (after Build Skin): building facts, assembly downloads, save the
// ongoing project as a file, or open a saved one. Everything comes from what the earlier pages
// keep in the browser (see project.js).
import { download } from './common.js';
import { mountHead } from './sketch-head.js';
import { renderAxons } from './diagram.js';
import { ripple, rise } from './motion.js';
import { loadProject, assemblyTable, summaryCsv, buildingSummary, assemblyScheduleCsv, surfaceScheduleCsv, projectFile, openProjectFile, slugOf, entriesOf } from './project.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const params = new URLSearchParams(location.search);
const head = (mq = '') =>
  mountHead($('head'), { zone: true, massing: true, surfaces: 'skin.html' + mq, selected: 'suggest.html' + mq, build: 'calculator.html' + mq });
head();

let project = null;

init();

async function init() {
  project = await loadProject(params.get('m'));
  if (project.error) {
    $('msg').textContent = project.error;
    return;
  }
  head('?m=' + encodeURIComponent(project.info.id));
  const used = entriesOf(project).length;
  $('msg').textContent = used ? '' : 'No assemblies applied yet. Apply them on the Build Skin page; the project can still be saved.';
  // Building facts, then (under "Facade Assembly Summary") everything from "Assemblies applied" on
  const rows = buildingSummary(project);
  const cut = rows.findIndex(([k]) => k === 'Assemblies applied'); // Facade Assembly Summary starts here
  const dl = list => list.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  // Two columns paired row by row (left[i] beside right[i]), so lines stay level even when one wraps
  const pairs = (left, right) => Array.from({ length: Math.max(left.length, right.length) }, (_, i) =>
    `<dl class="xp-facts">${left[i] ? dl([left[i]]) : ''}</dl><dl class="xp-facts">${right[i] ? dl([right[i]]) : ''}</dl>`).join('');
  // Project Summary in two columns: the site and facade on the left, the floors and height on the right
  const building = cut < 0 ? rows : rows.slice(0, cut);
  const isFloors = ([k]) => /^(Number of floors|Floor-to-floor Heights|Total Building Height)/.test(k);
  $('facts').innerHTML = pairs(building.filter(r => !isFloors(r)), building.filter(isFloors));
  // Facade Assembly Summary: the list, with the assembly table after "Assemblies applied"
  // "Assemblies applied" with "Existing to remain" beside it, then the table, then the rest
  const after = rows.findIndex(([k]) => k === 'Assemblies applied') + 1;
  const isExisting = ([k]) => k === 'Existing to remain';
  $('assemblyFacts').innerHTML = cut < 0 ? '' :
    `<div class="xp-pairs">${pairs(rows.slice(cut, after), rows.filter(isExisting))}</div>` +
    assemblyTableHTML(assemblyTable(project)) +
    `<dl class="xp-facts xp-after">${dl(rows.slice(after).filter(r => !isExisting(r)))}</dl>`;
  $('assemblyHead').hidden = cut < 0;
  // the facts replace "Loading the project…" row by row; the assembly summary rises in after them
  ripple($('facts'), { step: 50 });
  if (cut >= 0) {
    $('assemblyHead').style.setProperty('--mo-i', 3);
    $('assemblyFacts').style.setProperty('--mo-i', 4);
    rise($('assemblyHead'));
    rise($('assemblyFacts'));
  }
  $('saveProject').disabled = false;
  $('dlSummary').disabled = false;
  $('dlDiagram').disabled = false; // the massing alone still makes a diagram
  for (const id of ['dlAssemblies', 'dlSurfaces']) $(id).disabled = !used;
}

// ---------- Facade Assembly Summary table: per SF on the first line, total under it ----------
const num = (v, d = 0) => (v == null ? null : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const two = (a, b) => (a == null && b == null ? '—' : `${a ?? '—'}${b ? `<small>${b}</small>` : ''}`);
function assemblyTableHTML({ rows, all }) {
  if (!rows.length) return '';
  const tr = (r, total = false) => `<tr${total ? ' class="xp-total"' : ''}>
    <th scope="row">${esc(r.name)}</th>
    <td>${two(`${num(r.area)} SF`, r.share != null ? `${(r.share * 100).toFixed(1)}% of facade` : '')}</td>
    <td>${two(r.gwpSF != null ? `${num(r.gwpSF, 2)} kg CO₂e/SF` : null, r.gwp != null ? `${num(r.gwp)} kg CO₂e total` : null)}</td>
    <td>${r.u == null ? '—' : two(`U-${r.u.toFixed(3)} · R-${(1 / r.u).toFixed(2)}${r.uVerified ? '' : ' ⚠'}`, total ? 'area-weighted' : '')}</td>
    <td>${two(r.costSF != null ? `$${num(r.costSF, 2)}/SF` : null, r.cost != null ? `$${num(r.cost)} total` : null)}</td>
  </tr>`;
  return `<div class="xp-table-wrap"><table class="xp-table">
    <thead><tr><th scope="col">Assembly</th><th scope="col">Area</th><th scope="col">Embodied carbon <span>A1–A3</span></th><th scope="col">Thermal <span>U · R, IP</span></th><th scope="col">Material &amp; labor cost</th></tr></thead>
    <tbody>${rows.map(r => tr(r)).join('')}</tbody>${all ? `<tfoot>${tr(all, true)}</tfoot>` : ''}
  </table></div>`;
}

const slug = () => slugOf(project?.info);
// After a download the button shows a check for a moment (css/style.css, .xp-dl.mo-done)
const done = b => {
  b.classList.remove('mo-done');
  void b.offsetWidth; // restart the glow on a second click
  b.classList.add('mo-done');
  clearTimeout(b._done);
  b._done = setTimeout(() => b.classList.remove('mo-done'), 1800);
};
const saved = what => ($('note').textContent = `Downloaded ${what}.`);
document.querySelectorAll('.xp-dl').forEach(b => b.addEventListener('click', () => {
  if (b.id !== 'openProject' && b.id !== 'dlDiagram') done(b); // the diagram ticks once its files are out
}));

$('dlSummary').onclick = () => {
  download(`${slug()}-buildskin-summary.csv`, summaryCsv(project), 'text/csv');
  saved(`${slug()}-buildskin-summary.csv`);
};

$('dlAssemblies').onclick = () => {
  download(`${slug()}-buildskin-assemblies.csv`, assemblyScheduleCsv(project), 'text/csv');
  saved(`${slug()}-buildskin-assemblies.csv`);
};
$('dlSurfaces').onclick = () => {
  download(`${slug()}-buildskin-schedule.csv`, surfaceScheduleCsv(project), 'text/csv');
  saved(`${slug()}-buildskin-schedule.csv`);
};
// Four PNGs, one per corner; rendered off-screen once the finish textures have loaded
$('dlDiagram').onclick = async () => {
  const b = $('dlDiagram');
  b.disabled = true;
  $('note').textContent = 'Drawing the BuildSkin diagram…';
  try {
    const views = await renderAxons(project);
    for (const v of views) {
      const a = Object.assign(document.createElement('a'), { href: v.url, download: `${slug()}-buildskin-axon-${v.id.toLowerCase()}.png` });
      document.body.append(a);
      a.click();
      a.remove();
      await new Promise(r => setTimeout(r, 250)); // some browsers drop downloads fired together
    }
    done(b);
    saved(`4 axon views (${views.map(v => v.id).join(', ')}) as ${slug()}-buildskin-axon-*.png`);
  } catch (err) {
    $('note').textContent = `Could not draw the diagram: ${err.message}`;
  }
  b.disabled = false;
};
$('saveProject').onclick = () => {
  download(`${slug()}-buildskin.json`, JSON.stringify(projectFile(project), null, 2), 'application/json');
  $('note').textContent = `Saved ${slug()}-buildskin.json. Open it here later to pick up where you left off.`;
};
$('openProject').onclick = () => $('openFile').click();
$('openFile').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const r = await openProjectFile(file);
  if (r.error) return ($('note').textContent = r.error);
  location.href = 'calculator.html?m=' + encodeURIComponent(r.id);
};
