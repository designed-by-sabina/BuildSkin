// Loads data/assemblies.json and adds the flat fields the calculator works with.
// The JSON keeps full per-layer data; this only derives totals from it.

import { storageGet } from './common.js';

// Library = data/assemblies.json + assemblies the user built and saved on the Assemblies step
// (browser only, category "custom").
export async function loadAssemblies() {
  const data = await (await fetch('data/assemblies.json')).json();
  const user = storageGet('buildskin:userAssemblies', []);
  const categories = [...data.categories];
  if (user.length) categories.push({ id: 'custom', label: 'MY ASSEMBLIES' });
  return { categories, assemblies: [...data.assemblies, ...user].map(normalize) };
}

// Display pattern for assemblies built on the Assemblies step (the JSON library has its own):
// picked from the cladding layer's name. Display only.
function patternFor(a) {
  const n = ((a.layers ?? []).find(l => l.is_cladding)?.name ?? a.layers?.[0]?.name ?? '').toLowerCase();
  const P = (type, w, h) => ({ type, w, h });
  if (/glass block/.test(n)) return P('grid', 0.667, 0.667);
  if (/channel/.test(n)) return P('ribbed', 1.5, 12);
  if (/igu|glass|glaz|curtain|storefront/.test(n)) return P('grid', 5, 12);
  if (/brick|stone/.test(n)) return P('brick', 0.6667, 0.4444);
  if (/cmu|block|concrete masonry/.test(n)) return P('brick', 1.333, 0.667);
  if (/siding|lap|board|shingle|wood/.test(n)) return P('boards', 0.6, 8);
  if (/stucco|eifs|render|lamina|plaster/.test(n)) return P('render', 8, 8);
  if (/uhpc/.test(n)) return P('panel', 5, 10);
  return P('panel', 4, 8);
}

function normalize(a) {
  const layers = a.layers ?? [];
  if (!a.pattern) a = { ...a, pattern: patternFor(a) };
  const eff = a.effective ?? {};
  const rep = a.reported ?? {};
  // Prefer a sourced effective U; fall back to the tool-reported one and mark it unverified
  const u = eff.u_value ?? (rep.r_value ? 1 / rep.r_value : null);
  const uVerified = eff.u_value != null || rep.verified === true;
  const r = eff.r_value ?? rep.r_value ?? null;
  return {
    ...a,
    cladding: layers.find(l => l.is_cladding)?.name ?? layers[0]?.name ?? '—',
    structure: layers.find(l => l.structural)?.name ?? '—',
    depth_in: a.total_thickness_in ?? layers.reduce((s, l) => s + (l.thickness_in ?? 0), 0),
    u_factor: u,
    u_verified: uVerified,
    r_label: r == null ? 'N/A' : `R-${r.toFixed(1)}${uVerified ? '' : ' ⚠'}`,
    heat_capacity: rep.heat_capacity ?? null,
    wwr: a.optical?.wwr ?? 0,
    shgc: a.optical?.shgc ?? null,
    vt: a.optical?.vt ?? null,
    double_skin: !!a.double_skin,
  };
}

// Per-layer R where k is known (conduction only, same basis as Revit)
export const layerR = l => (l.k && l.thickness_in ? l.thickness_in / 12 / l.k : null);
