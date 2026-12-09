// Loads data/assemblies.json and adds the flat fields the calculator works with.
// The JSON keeps full per-layer data; this only derives totals from it.

import { storageGet } from './common.js';
import { DS, materialById, finishById } from './dataset.js';

// Library = data/assemblies.json + assemblies the user built and saved on the Assemblies step
// (browser only, category "custom").
export async function loadAssemblies() {
  const data = await (await fetch('data/assemblies.json')).json();
  const user = storageGet('buildskin:userAssemblies', []);
  const ds = DS.assemblies.map(fromDataset);
  const categories = [...DS_CATEGORIES.filter(c => ds.some(a => a.category === c.id)), ...data.categories];
  if (user.length) categories.push({ id: 'custom', label: 'MY ASSEMBLIES' });
  return { categories, assemblies: [...ds, ...data.assemblies, ...user].map(normalize) };
}

// ---------- Dataset assemblies (data/Dataset/data/assemblies.json) in the library shape ----------
// SI in the dataset, IP here (the calculator works in BTU, ft², in). Every number is the dataset's
// own synthetic value; nothing is added. Layers keep material_id / finish_id so the drawing and
// the massing use the dataset's colors and textures.
const DS_CATEGORIES = [
  { id: 'ds-rainscreen', label: 'RAINSCREEN' },
  { id: 'ds-framed', label: 'FRAMED' },
  { id: 'ds-mass', label: 'MASS WALLS' },
  { id: 'ds-glazing', label: 'GLAZING & SCREENS' },
];
const IN_PER_MM = 1 / 25.4;
const K_IP = 0.5778; // W/(m·K) -> BTU/(h·ft·°F)
const R_IP = 5.678; // m²K/W -> h·ft²·°F/BTU
const SF_PER_M2 = 10.7639;
const KJ_M2K_PER_BTU_FT2F = 20.441;

const ROLE_LABEL = {
  finish: 'Exterior finish', ventilated_cavity: 'Ventilated cavity', insulation: 'Insulation', membrane: 'Water-resistive barrier',
  sheathing: 'Sheathing', structure: 'Structure', structure_insulation: 'Structure + insulation', interior: 'Interior finish',
  glazing: 'Glazing', sealed_glazing_cavity: 'Sealed glazing cavity',
};
function kindOf(role, id) {
  if (role === 'ventilated_cavity' || role === 'sealed_glazing_cavity') return 'air';
  if (role === 'insulation') return 'insulation';
  if (role === 'membrane') return 'membrane';
  if (role === 'sheathing') return 'sheathing';
  if (role === 'glazing' || ['glass', 'lowiron', 'pvglass'].includes(id)) return 'glass';
  if (['brick', 'rebrick', 'solidbrick', 'adobe'].includes(id)) return 'brick';
  if (['cmu', 'clayblock', 'aac'].includes(id)) return 'cmu';
  if (['concrete', 'lowconcrete'].includes(id)) return 'concrete';
  if (['timber', 'bamboo'].includes(id)) return 'vboard';
  if (id === 'clt') return 'sheathing';
  if (id === 'gypsum') return 'board';
  return 'plain';
}

export function fromDataset(a) {
  const first = a.layers.findIndex(l => l.role !== 'ventilated_cavity');
  const layers = a.layers.map((l, i) => {
    const t = l.thickness_mm * IN_PER_MM;
    const out = {
      name: l.material_id ? materialById.get(l.material_id)?.name ?? l.material_id : ROLE_LABEL[l.role] ?? l.role,
      function: ROLE_LABEL[l.role] ?? l.role,
      material_id: l.material_id,
      kind: kindOf(l.role, l.material_id),
      thickness_in: +t.toFixed(3),
      structural: l.role === 'structure' || l.role === 'structure_insulation',
      is_cladding: i === first,
    };
    if (i === first) Object.assign(out, { finish_id: a.finish_id, assembly_id: a.id });
    if (l.parallel) {
      // integrated layer: studs (or other framing) with insulation between, area-weighted k
      const frame = l.parallel.find(p => /stud/.test(p.material_id)) ?? l.parallel[0];
      const fill = l.parallel.find(p => p !== frame);
      const k = l.parallel.reduce((s, p) => s + p.fraction * (materialById.get(p.material_id)?.k_W_mK ?? NaN), 0);
      out.name = `${materialById.get(frame.material_id)?.name ?? frame.material_id} ${Math.round(frame.fraction * 100)}%, ${(materialById.get(fill?.material_id)?.name ?? '').toLowerCase()} ${Math.round((fill?.fraction ?? 0) * 100)}%`;
      out.material_id = fill?.material_id ?? frame.material_id;
      if (/stud/.test(frame.material_id)) {
        out.kind = 'stud';
        out.cavityFill = true;
        out.cavity = { id: fill?.material_id, name: materialById.get(fill?.material_id)?.name ?? '' };
      }
      if (Number.isFinite(k) && k > 0) { out.k = +(k * K_IP).toFixed(4); out.r_nominal = +((l.thickness_mm / 1000 / k) * R_IP).toFixed(2); }
    } else if (l.material_id) {
      const k = materialById.get(l.material_id)?.k_W_mK;
      if (k) { out.k = +(k * K_IP).toFixed(4); out.r_nominal = +((l.thickness_mm / 1000 / k) * R_IP).toFixed(2); }
    }
    return out;
  });
  const opaque = a.visibility === 'opaque';
  const fin = finishById.get(a.finish_id);
  const category = !opaque ? 'ds-glazing' : a.layers.some(l => l.parallel) ? 'ds-framed' : a.layers.some(l => l.role === 'ventilated_cavity') ? 'ds-rainscreen' : 'ds-mass';
  return {
    id: a.id,
    category,
    name: a.name,
    description: layers.map(l => l.name.toLowerCase()).join('; '),
    source: { tool: 'BuildSkin synthetic dataset (data/Dataset)', data_quality: a.data_quality, source_ids: a.source_ids },
    total_thickness_in: +(a.thickness_mm * IN_PER_MM).toFixed(2),
    reported: {
      r_value: a.R_US,
      heat_capacity: a.heat_capacity_kJ_m2K != null ? +(a.heat_capacity_kJ_m2K / KJ_M2K_PER_BTU_FT2F).toFixed(2) : null,
      verified: false,
      flags: [
        'Synthetic dataset value (data/Dataset): U = 1.12 / R with an assumed bridging allowance, not a tested whole-wall value.',
        `Fire rating: ${a.fire_rating}`,
      ],
    },
    effective: { u_value: null, r_value: null },
    layers,
    optical: {
      opaque,
      wwr: opaque ? 0 : 1,
      shgc: a.SHGC,
      vt: a.VLT,
      solar_reflectance: fin?.solar_reflectance ?? null,
    },
    bird: { threat_factor: a.bird_threat_factor },
    double_skin: false,
    cost: { material_per_sf: a.material_cost_USD_sf, labor_per_sf: a.labor_cost_USD_sf, currency: 'USD', synthetic: true },
    embodied_carbon: { gwp_a1a3_kgco2e_per_sf: a.gwp_A1_A3_kgCO2e_m2 != null ? +(a.gwp_A1_A3_kgCO2e_m2 / SF_PER_M2).toFixed(2) : null, synthetic: true },
    fire_rating: a.fire_rating,
    advantages: a.advantages,
    ds: a,
  };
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
