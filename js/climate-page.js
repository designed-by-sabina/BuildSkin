// Climate Zone page (after the cover): type the project location; the climate zone appears on the
// right once it is found, with a Continue button below it that goes on to the Massing page.
import { findPlaces, zoneFor, zoneName, zoneSource, saveSite } from './site.js';
import { mountHead } from './sketch-head.js';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

mountHead($('head'));
// The page always starts blank; the zone side appears once a location is typed and found.
// (A location found earlier stays saved for the later pages until a new one is found.)
let site = null;

$('locForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('locInput').value.trim();
  if (!q) return;
  $('locResults').innerHTML = '';
  $('place').textContent = '…';
  try {
    const found = await findPlaces(q);
    if (!found.length) return ($('place').textContent = `No place found for “${q}”.`);
    if (found.length === 1) return pick(found[0]);
    $('place').textContent = '';
    $('locResults').innerHTML = found.map((f, i) => `<button type="button" class="s-hit" data-i="${i}">${esc(f.name)} <small>${esc(f.region)}</small></button>`).join('');
    $('locResults').querySelectorAll('.s-hit').forEach(b => b.addEventListener('click', () => pick(found[+b.dataset.i])));
  } catch (err) {
    $('place').textContent = err.message;
  }
});

// The search starts alone in the middle (cl-start). Picking a location slides it left, the divider
// draws in, and the zone side opens: a spinner if the zone is still loading after the slide, then
// the zone rises in (cl-show), whether it arrived during the slide or after the spinner.
const main = $('clMain'), col = $('czCol');
const SLIDE_MS = 700; // .cl-start transition in style.css
let slideEnd = 0, spinTimer = 0, showTimer = 0, run = 0;

// centered: the search line (not its column) on the middle of the page
function centerSearch() {
  if (!main.classList.contains('cl-start')) return;
  const form = $('locForm').getBoundingClientRect();
  const colX = main.firstElementChild.getBoundingClientRect().left - (new DOMMatrix(getComputedStyle(main.firstElementChild).transform).m41);
  const formX = form.left - (main.firstElementChild.getBoundingClientRect().left - colX);
  main.style.setProperty('--cl-shift', `${innerWidth / 2 - (formX + form.width / 2)}px`);
}
centerSearch();
addEventListener('resize', centerSearch);

function openSide() {
  if (main.classList.contains('cl-start')) {
    main.classList.remove('cl-start');
    slideEnd = performance.now() + SLIDE_MS;
  }
  clearTimeout(showTimer);
  col.classList.remove('cl-show');
  // the spinner comes in as the slide ends, only if the zone isn't there by then
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => col.classList.add('cl-wait'), Math.max(0, slideEnd - performance.now() - 250));
}

function reveal() {
  const r = run;
  clearTimeout(spinTimer);
  const spinning = col.classList.contains('cl-wait');
  col.classList.remove('cl-wait');
  // not before the slide is nearly done; after the spinner, once it has faded
  const wait = Math.max(slideEnd - performance.now() - 250, spinning ? 220 : 0, 0);
  showTimer = setTimeout(() => { if (r === run) col.classList.add('cl-show'); }, wait);
}

async function pick(p) {
  const r = ++run;
  $('locResults').innerHTML = '';
  // the typed text in the search line becomes the full chosen location
  $('locInput').value = [...new Set([p.name, p.region, p.country].filter(Boolean))].join(', ');
  const s = { name: p.name, region: p.region, country: p.country, lat: p.lat, lon: p.lon, zone: 4, moisture: 'A', pending: true };
  site = s;
  $('place').textContent = '';
  openSide();
  try {
    const z = await zoneFor(p);
    Object.assign(s, z, { moisture: z.moisture || 'A', override: false });
  } catch (err) {
    Object.assign(s, { method: null, error: err.message });
  }
  if (r !== run) return; // another location was picked meanwhile
  delete site.pending;
  site.label = `${site.zone}${site.zone >= 7 ? '' : site.moisture || ''}`;
  if (!site.error) saveSite(site);
  show();
  reveal();
}

function show() {
  $('place').textContent = ''; // the chosen location is shown in the search line
  if (site.error) {
    $('czValue').textContent = '';
    $('czSource').textContent = site.error;
    $('czNext').hidden = true;
    return;
  }
  $('czNext').hidden = false;
  site.label = `${site.zone}${site.zone >= 7 ? '' : site.moisture || ''}`;
  $('czValue').textContent = `${site.label} ${zoneName(site.zone, site.moisture)}`;
  $('czSource').textContent = zoneSource(site);
}
