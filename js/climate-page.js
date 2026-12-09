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

async function pick(p) {
  $('locResults').innerHTML = '';
  // the typed text in the search line becomes the full chosen location
  $('locInput').value = [...new Set([p.name, p.region, p.country].filter(Boolean))].join(', ');
  site = { name: p.name, region: p.region, country: p.country, lat: p.lat, lon: p.lon, zone: 4, moisture: 'A', pending: true };
  show();
  try {
    const z = await zoneFor(p);
    Object.assign(site, z, { moisture: z.moisture || 'A', override: false });
  } catch (err) {
    Object.assign(site, { method: null, error: err.message });
  }
  delete site.pending;
  site.label = `${site.zone}${site.zone >= 7 ? '' : site.moisture || ''}`;
  if (!site.error) saveSite(site);
  show();
}

function show() {
  $('place').textContent = ''; // the chosen location is shown in the search line
  $('czCol').hidden = !!site.pending;
  if (site.pending) return;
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
