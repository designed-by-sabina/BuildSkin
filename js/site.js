// Building location -> climate zone.
//
// Which zone applies: IBC (2021/2024) Section 1301.1.1 sends energy design to the IECC, and the
// IECC (Section C301.1) assigns zones by US county in Table C301.1 / Figure C301.1, based on
// ASHRAE 169. So in the US the zone is looked up by county, from the PNNL county file that
// matches the 2021 (and 2024) IECC map: data/climate-zones-us.json.
// Outside the US (or where a county has no zone), the zone is computed from weather data with the
// ASHRAE 169 / IECC Table C301.3 definitions (js/climate.js). That is a screening value.
//
// Addresses are found with OpenStreetMap Nominatim (free, no key, max one request a second;
// only on Find, never while typing). Open-Meteo place search is the fallback.
import { geocode as geocodeOpenMeteo, climateAt, ZONE_NAMES, MOISTURE_NAMES } from './climate.js';
import { storageGet, storageSet } from './common.js';

export const SITE_KEY = 'buildskin:site';
export const loadSite = () => storageGet(SITE_KEY, null);
export const saveSite = site => storageSet(SITE_KEY, site);
export { ZONE_NAMES, MOISTURE_NAMES };

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let lastCall = 0;
async function nominatim(path) {
  const wait = lastCall + 1100 - Date.now(); // usage policy: at most one request per second
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const res = await fetch(`${NOMINATIM}/${path}&format=jsonv2&addressdetails=1&accept-language=en`);
  if (!res.ok) throw new Error(`Location search failed (${res.status})`);
  return res.json();
}

const fromNominatim = r => {
  const a = r.address ?? {};
  const place = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.municipality ?? a.suburb ?? r.name;
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const iso = a['ISO3166-2-lvl4'] ?? '';
  return {
    name: street || r.name || place,
    region: [street ? place : null, a.state, a.country].filter(Boolean).join(', '),
    country: (a.country_code ?? '').toUpperCase(),
    state: a.state ?? null,
    stateCode: iso.startsWith('US-') ? iso.slice(3) : null,
    county: a.county ?? null,
    places: [a.city, a.town, a.village, a.municipality].filter(Boolean),
    lat: +r.lat,
    lon: +r.lon,
  };
};

// Address, place or postal code -> up to 5 candidates
export async function findPlaces(query) {
  const usZip = /^\d{5}(-\d{4})?$/.test(query.trim());
  try {
    const rows = await nominatim(`search?q=${encodeURIComponent(query)}&limit=5${usZip ? '&countrycodes=us' : ''}`);
    return rows.map(fromNominatim);
  } catch (err) {
    const rows = await geocodeOpenMeteo(query); // fallback: towns and postal codes only
    return rows.map(r => ({ ...r, state: null, stateCode: null, county: null, places: [r.name] }));
  }
}

// ---------- US county table ----------

let table = null;
async function usTable() {
  if (!table) {
    const res = await fetch('data/climate-zones-us.json');
    if (!res.ok) throw new Error('Could not load data/climate-zones-us.json');
    table = await res.json();
  }
  return table;
}

// "St. Louis County" / "Saint Louis" / "City of Norfolk" / "Doña Ana County" -> "stlouis" / "norfolk" / "donaana"
const norm = s => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/^city of /, '')
  .replace(/\b(county|parish|borough|city and borough|census area|municipality|city)\b/g, '')
  .replace(/^saint /, 'st ')
  .replace(/[^a-z]/g, '');

function lookupCounty(t, place) {
  const st = t.states[place.stateCode] ?? Object.values(t.states).find(s => norm(s.name) === norm(place.state));
  if (!st) return null;
  // County first; Virginia's independent cities (and a few others) come back as a city with no county
  const candidates = [place.county, ...(place.county ? [] : place.places)].filter(Boolean);
  for (const c of candidates) {
    for (const [label, names] of Object.entries(st.counties)) {
      if (names.some(n => norm(n) === norm(c))) return { st, label: label === 'null' ? null : label, county: c };
    }
  }
  return { st, label: st.default, county: place.county ?? candidates[0] ?? null, byDefault: true };
}

const split = label => ({ zone: +label[0], moisture: label.slice(1) });

// Place -> { zone, moisture, label, method, ... }
export async function zoneFor(place) {
  if (place.country === 'US') {
    // A city search often has no county: ask for the county at that point
    if (!place.county) {
      try {
        const r = await nominatim(`reverse?lat=${place.lat}&lon=${place.lon}&zoom=8`);
        place.county = r.address?.county ?? null;
        place.state = place.state ?? r.address?.state ?? null;
      } catch { /* keep going with the city name */ }
    }
    try {
      const t = await usTable();
      const hit = lookupCounty(t, place);
      if (hit?.label) {
        return {
          ...split(hit.label),
          label: hit.label,
          method: 'county',
          county: hit.county,
          state: hit.st.name,
          countyKnown: !hit.byDefault || !!place.county,
        };
      }
    } catch { /* fall through to the weather method */ }
  }
  const c = await climateAt(place.lat, place.lon);
  return { zone: c.zone, moisture: c.moisture, label: c.label, method: 'weather', climate: c };
}

export const zoneName = (zone, moisture) =>
  [ZONE_NAMES[zone], zone >= 7 ? '' : MOISTURE_NAMES[moisture]].filter(Boolean).join(', ').toLowerCase();

// One-line source for the result, shown under the zone
export function zoneSource(z) {
  if (!z) return '';
  if (z.method === 'county') {
    const where = [z.county, z.state].filter(Boolean).join(', ');
    const guess = z.countyKnown ? '' : ' County not found for this address, so this is the zone of most of the state: check the county.';
    return `${where}. IECC 2021/2024 Table C301.1 (zones by county, from ASHRAE 169), the energy code the IBC points to in Section 1301.1.1. County data: PNNL-33270.${guess}`;
  }
  if (z.method === 'weather') {
    const c = z.climate;
    return `Outside the IECC county table, so computed with the ASHRAE 169 / IECC Table C301.3 definitions from ${c.years[0]}–${c.years[1]} weather: HDD65 ${c.hdd65.toLocaleString('en-US')}, CDD50 ${c.cdd50.toLocaleString('en-US')}, ${c.precipCm} cm rain a year. A screening value: check the local code.`;
  }
  return 'Set by hand.';
}
