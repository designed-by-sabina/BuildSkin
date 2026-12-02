// Building location -> climate zone.
// Geocoding and 10 years of daily weather (2014-2023, ERA5 reanalysis) come from Open-Meteo
// (free, no key; called from the browser). The zone is computed with the ASHRAE 169 / IECC C301.3
// definitions below. It is a screening value: verify against IECC Figure C301.1 (US counties)
// or the ASHRAE 169 station table, and override it on the page if they differ.

const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const YEARS = [2014, 2023];

export async function geocode(query) {
  const url = `${GEO}?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Location search failed (${res.status})`);
  const data = await res.json();
  return (data.results ?? []).map(r => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    country: r.country_code,
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export async function climateAt(lat, lon) {
  const url = `${ARCHIVE}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&start_date=${YEARS[0]}-01-01&end_date=${YEARS[1]}-12-31&daily=temperature_2m_mean,precipitation_sum&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather data request failed (${res.status})`);
  const d = (await res.json()).daily;
  return zoneFromDaily(d.time, d.temperature_2m_mean, d.precipitation_sum, lat);
}

// time: ['YYYY-MM-DD'], temp: °C daily mean, precip: mm daily
export function zoneFromDaily(time, temp, precip, lat = 40) {
  const nYears = YEARS[1] - YEARS[0] + 1;
  let hdd65 = 0, cdd50 = 0, pSum = 0, tSum = 0, n = 0;
  const mT = Array(12).fill(0), mN = Array(12).fill(0), mP = Array(12).fill(0);
  for (let i = 0; i < time.length; i++) {
    const c = temp[i];
    if (c == null) continue;
    const f = c * 9 / 5 + 32;
    hdd65 += Math.max(0, 65 - f);
    cdd50 += Math.max(0, f - 50);
    tSum += c; n++;
    const m = +time[i].slice(5, 7) - 1;
    mT[m] += c; mN[m]++;
    mP[m] += precip[i] ?? 0;
    pSum += precip[i] ?? 0;
  }
  hdd65 /= nYears; cdd50 /= nYears;
  const T = tSum / n; // mean annual temperature, °C
  const Pcm = pSum / nYears / 10; // annual precipitation, cm
  const monthT = mT.map((s, i) => s / mN[i]);
  const monthP = mP.map(p => p / nYears / 10); // cm per month

  // Thermal zone (ASHRAE 169, IP units)
  let zone;
  if (cdd50 > 10800) zone = 0;
  else if (cdd50 > 9000) zone = 1;
  else if (cdd50 > 6300) zone = 2;
  else if (hdd65 <= 5400) zone = (cdd50 > 4500 || hdd65 <= 3600) ? 3 : 4;
  else if (hdd65 <= 7200) zone = 5;
  else if (hdd65 <= 9000) zone = 6;
  else if (hdd65 <= 12600) zone = 7;
  else zone = 8;

  // Seasons for the dry test and marine test: summer = Apr-Sep in the northern hemisphere
  const north = lat >= 0;
  const summer = north ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winter = [...Array(12).keys()].filter(m => !summer.includes(m));
  const pSummer = summer.reduce((s, m) => s + monthP[m], 0);
  const pWinter = winter.reduce((s, m) => s + monthP[m], 0);

  // Marine (C): coldest month -3..18 °C, warmest month < 22 °C, >= 4 months above 10 °C,
  // and a dry summer (wettest winter month >= 3x driest summer month)
  const marine =
    Math.min(...monthT) > -3 && Math.min(...monthT) < 18 &&
    Math.max(...monthT) < 22 &&
    monthT.filter(t => t > 10).length >= 4 &&
    Math.max(...winter.map(m => monthP[m])) >= 3 * Math.min(...summer.map(m => monthP[m]));

  // Dry (B): P < 2.0 (T + 7), adjusted when 70% of the rain falls in one half of the year
  let limit = 2.0 * (T + 7);
  if (pWinter >= 0.7 * Pcm) limit = 2.0 * T;
  else if (pSummer >= 0.7 * Pcm) limit = 2.0 * (T + 14);
  const dry = !marine && Pcm < limit;

  const moisture = marine && zone >= 3 && zone <= 5 ? 'C' : dry ? 'B' : 'A';
  return {
    zone,
    moisture: zone >= 7 ? '' : moisture,
    label: `${zone}${zone >= 7 ? '' : moisture}`,
    hdd65: Math.round(hdd65),
    cdd50: Math.round(cdd50),
    meanC: +T.toFixed(1),
    precipCm: Math.round(Pcm),
    years: YEARS,
  };
}

export const ZONE_NAMES = {
  0: 'Extremely hot', 1: 'Very hot', 2: 'Hot', 3: 'Warm', 4: 'Mixed', 5: 'Cool', 6: 'Cold', 7: 'Very cold', 8: 'Subarctic',
};
export const MOISTURE_NAMES = { A: 'humid', B: 'dry', C: 'marine', '': '' };

// Great-circle distance, km
export function distanceKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
