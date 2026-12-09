// The project as a whole, rebuilt from what the earlier pages keep in the browser: site, massing,
// floors, glazing, selection and the assemblies applied to each wall panel (Build Skin page).
// Used by the Export & Save page (export.html) for the downloads, and by the Build Skin page for
// its autosave. Nothing here needs the 3D view.
import { storageGet, storageSet, EXISTING } from './common.js';
import { buildMassing } from './massing-core.js';
import { loadFloorSet, floorStacks, floorsKey } from './floors-data.js';
import { loadAssemblies } from './assemblies.js';
import { getMassing, getCurrentMassingId, setCurrentMassingId, listMassings, loadMassingText } from './massings.js';
import { glazingKey, saveGlazing } from './skin-data.js';
import { loadSite, saveSite, zoneName } from './site.js';
import { getSelection } from './selection.js';
import { chosenVariants } from './dataset.js';
import { listUserAssemblies, saveUserAssembly } from './catalog.js';
import { buildPanels, expandWallKeys } from './panels.js';
import { applyCuts } from './cuts.js';
import { ALL_ROWS, summarize } from './metrics.js';

export const projectKey = massingId => 'facade:project:' + massingId;

// -> { info, massing, panels, byId, assignments: Map, totals, floorSet } or { error }
export async function loadProject(massingId = null) {
  let info = await getMassing(massingId ?? getCurrentMassingId());
  info ??= (await listMassings())[0];
  if (!info) return { error: 'No massing yet. Pick or drop one on the Massing page first.' };
  setCurrentMassingId(info.id);
  let massing;
  try {
    massing = buildMassing(await loadMassingText(info), info);
  } catch (err) {
    return { error: `Could not read ${info.name}: ${err.message}` };
  }
  const { assemblies } = await loadAssemblies();
  const byId = new Map(assemblies.map(a => [a.id, a]));
  const floorSet = loadFloorSet(info.id);
  const saved = storageGet(projectKey(info.id));
  const cuts = Array.isArray(saved?.cuts) ? saved.cuts : []; // subdivision lines from the Build Skin page
  const panels = applyCuts(buildPanels(massing, floorSet), cuts);
  const assignments = new Map();
  if (saved?.assignments) {
    const keys = new Set(panels.map(p => p.key));
    for (const [k, id] of Object.entries(expandWallKeys(saved.assignments, panels))) {
      if ((id === EXISTING || byId.has(id)) && keys.has(k)) assignments.set(k, id);
    }
  }
  const p = { info, massing, panels, byId, assignments, floorSet, cuts };
  p.totals = totalsOf(p);
  return p;
}

// Panels with an assembly: [{ surface, area, a }]
export const entriesOf = (p, pred = () => true) =>
  p.panels.filter(s => p.byId.has(p.assignments.get(s.key)) && pred(s)).map(s => ({ surface: s, area: s.area, a: p.byId.get(p.assignments.get(s.key)) }));

export const existingAreaOf = p => p.panels.filter(s => p.assignments.get(s.key) === EXISTING).reduce((t, s) => t + s.area, 0);

export const totalsOf = p => summarize(entriesOf(p), { facadeArea: p.massing.wallArea, walls: p.panels, existingArea: existingAreaOf(p) });

// What the Build Skin page keeps in the browser as it goes
export function projectData({ info, assignments, totals, cuts = [] }) {
  return {
    app: 'buildskin',
    version: 3, // assignments keyed 'wall:floor' (version 2: whole wall)
    savedAt: new Date().toISOString(),
    massing: { id: info.id, name: info.name, units: info.units, up: info.up },
    assignments: Object.fromEntries(assignments),
    cuts,
    totals,
  };
}

// Whole project for the file: site, floors, glazing, selection and the assemblies it uses
export function projectFile(p) {
  const used = new Set([...getSelection(), ...p.assignments.values()]);
  return {
    ...projectData(p),
    site: loadSite(),
    floors: storageGet(floorsKey(p.info.id)),
    glazing: storageGet(glazingKey(p.info.id)),
    selection: getSelection(),
    finishVariants: chosenVariants(),
    userAssemblies: listUserAssemblies().filter(a => used.has(a.id)),
  };
}

// Open a saved project file: puts everything back in the browser. -> { id } or { error }
export async function openProjectFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return { error: 'That file is not a BuildSkin project.' };
  }
  if (data?.app !== 'buildskin' || !data.massing?.id) return { error: 'That file is not a BuildSkin project.' };
  const info = await getMassing(data.massing.id);
  if (!info) return { error: `This project uses the massing “${data.massing.name}”, which is not in this browser. Drop its .obj or .3dm on the Massing page first, then open the file again.` };
  const id = info.id;
  (data.userAssemblies ?? []).forEach(saveUserAssembly);
  if (data.site) saveSite(data.site);
  if (data.floors) storageSet(floorsKey(id), data.floors);
  if (data.glazing) saveGlazing(id, data.glazing);
  if (data.selection) storageSet('buildskin:selection', data.selection);
  if (data.finishVariants) storageSet('buildskin:finishVariants', data.finishVariants);
  storageSet(projectKey(id), { ...data, massing: { ...data.massing, id } });
  setCurrentMassingId(id);
  return { id };
}

export const slugOf = info => (info?.name ?? 'project').replace(/[^\w-]+/g, '-').toLowerCase();

// ---------- CSV ----------

const q = v => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
const csv = rows => rows.map(r => r.map(q).join(',')).join('\n');

// Every wall panel (wall × floor) with its assembly and results
export function surfaceScheduleCsv(p) {
  const rows = [['Wall', 'Floor', 'Orientation', 'Area (SF)', 'Assembly ID', 'Assembly', 'Cladding', 'Structure', 'Depth (in)', 'U-factor (BTU/h·SF·°F)', 'U verified', 'UA (BTU/h·°F)', 'R-value', 'Heat capacity (BTU/SF·°F)', 'SHGC', 'VT', 'WWR', 'Double skin']];
  for (const s of p.panels) {
    const id = p.assignments.get(s.key);
    const a = p.byId.get(id);
    if (id === EXISTING) {
      rows.push([s.wall.index, s.floor, s.orientation, s.area.toFixed(1), '', 'EXISTING TO REMAIN']);
      continue;
    }
    rows.push([s.wall.index, s.floor, s.orientation, s.area.toFixed(1), ...(a ? [a.id, a.name, a.cladding, a.structure, a.depth_in, a.u_factor?.toFixed(4) ?? '', a.u_verified ? 'yes' : 'NO', a.u_factor != null ? (a.u_factor * s.area).toFixed(1) : '', a.r_label, a.heat_capacity ?? '', a.shgc ?? '', a.vt ?? '', a.wwr, a.double_skin ? 'yes' : 'no'] : ['', 'UNASSIGNED'])]);
  }
  rows.push([], ['TOTAL', '', 'Category', 'Value', 'Unit / target'], ...ALL_ROWS.map(r => [r.label, '', r.cat, p.totals[r.key] ?? '', r.unit]));
  return csv(rows);
}

// One row per assembly used on the building: performance, carbon, cost, area and its layers
export function assemblyScheduleCsv(p) {
  const area = new Map();
  for (const e of entriesOf(p)) area.set(e.a.id, (area.get(e.a.id) ?? 0) + e.area);
  const rows = [['Assembly ID', 'Assembly', 'Cladding', 'Structure', 'Depth (in)', 'U-factor (BTU/h·SF·°F)', 'U verified', 'R-value', 'Heat capacity (BTU/SF·°F)', 'SHGC', 'VT', 'WWR', 'Double skin',
    'Embodied carbon A1–A3 (kgCO2e/SF)', 'Material cost (USD/SF)', 'Labor cost (USD/SF)', 'Applied area (SF)', 'Share of facade', 'Layers, exterior → interior']];
  for (const [id, sf] of [...area].sort((x, y) => y[1] - x[1])) {
    const a = p.byId.get(id);
    const layers = (a.layers ?? []).map(l => `${l.name}${l.thickness_in ? ` (${+l.thickness_in.toFixed(2)} in)` : ''}`).join(' | ');
    rows.push([a.id, a.name, a.cladding, a.structure, a.depth_in != null ? +(+a.depth_in).toFixed(2) : '', a.u_factor?.toFixed(4) ?? '', a.u_verified ? 'yes' : 'NO', a.r_label, a.heat_capacity ?? '', a.shgc ?? '', a.vt ?? '', a.wwr, a.double_skin ? 'yes' : 'no',
      a.embodied_carbon?.gwp_a1a3_kgco2e_per_sf ?? '', a.cost?.material_per_sf ?? '', a.cost?.labor_per_sf ?? '', sf.toFixed(1), p.massing.wallArea ? ((sf / p.massing.wallArea) * 100).toFixed(1) + '%' : '', layers]);
  }
  const ex = existingAreaOf(p);
  if (ex) rows.push(['', 'EXISTING TO REMAIN', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ex.toFixed(1), ((ex / p.massing.wallArea) * 100).toFixed(1) + '%', '']);
  return csv(rows);
}

// Area covered by each assembly used, largest first: [[assembly, SF]]
export function coverage(p) {
  const area = new Map();
  for (const e of entriesOf(p)) area.set(e.a.id, (area.get(e.a.id) ?? 0) + e.area);
  return [...area].sort((x, y) => y[1] - x[1]).map(([id, sf]) => [p.byId.get(id), sf]);
}

// Walls grouped North / South / East / West (by the nearest of the four, from each panel's normal;
// model north = -Z): wall area, its share of the facade, and the assemblies on those walls
const CARDINALS = [['N', 'North'], ['E', 'East'], ['S', 'South'], ['W', 'West']];
const cardinalOf = n => CARDINALS[Math.round((((Math.atan2(n.x, -n.z) * 180) / Math.PI + 360) % 360) / 90) % 4][0];

export function byCardinal(p) {
  const total = p.massing.wallArea;
  const sf = v => `${Math.round(v).toLocaleString('en-US')} SF`;
  const share = (v, of) => (of ? `${((v / of) * 100).toFixed(1)}%` : '');
  const groups = new Map(CARDINALS.map(([k]) => [k, { area: 0, parts: new Map() }]));
  for (const s of p.panels) {
    const g = groups.get(cardinalOf(s.normal));
    g.area += s.area;
    const id = p.assignments.get(s.key);
    const name = id === EXISTING ? 'Existing to remain' : p.byId.get(id)?.name ?? 'No assembly';
    g.parts.set(name, (g.parts.get(name) ?? 0) + s.area);
  }
  const order = ['N', 'S', 'E', 'W'];
  return order.map(k => {
    const g = groups.get(k);
    const label = `${CARDINALS.find(c => c[0] === k)[1]} Walls`;
    if (!g.area) return [label, '—'];
    const parts = [...g.parts].sort((a, b) => b[1] - a[1]).map(([name, a]) => `${name} ${share(a, g.area)}`);
    return [label, [`${sf(g.area)} · ${share(g.area, total)} of the facade`, ...parts].join('\n')]; // one assembly per line
  });
}

// Facade Assembly Summary table: for each assembly applied, its area, embodied carbon (A1–A3),
// thermal (U and R = 1/U, IP) and material + labor cost, per SF and in total; plus the whole
// facade (area-weighted U) when more than one assembly is used. Missing data stays null.
export function assemblyTable(p) {
  const total = p.massing.wallArea;
  const sum = (list, f) => (list.every(r => f(r) != null) ? list.reduce((s, r) => s + f(r), 0) : null);
  const rows = coverage(p).map(([a, area]) => {
    const gwp = a.embodied_carbon?.gwp_a1a3_kgco2e_per_sf ?? null;
    const mat = a.cost?.material_per_sf ?? null, lab = a.cost?.labor_per_sf ?? null;
    const cost = mat != null && lab != null ? mat + lab : null;
    return {
      name: a.name, area, share: total ? area / total : null,
      gwpSF: gwp, gwp: gwp != null ? gwp * area : null,
      u: a.u_factor ?? null, uVerified: !!a.u_verified,
      matSF: mat, labSF: lab, costSF: cost, cost: cost != null ? cost * area : null,
    };
  });
  let all = null;
  if (rows.length > 1) {
    const area = rows.reduce((s, r) => s + r.area, 0);
    const withU = rows.filter(r => r.u != null);
    const uA = withU.reduce((s, r) => s + r.area, 0);
    const gwp = sum(rows, r => r.gwp), cost = sum(rows, r => r.cost), mat = sum(rows, r => (r.matSF == null ? null : r.matSF * r.area)), lab = sum(rows, r => (r.labSF == null ? null : r.labSF * r.area));
    all = {
      name: area >= total - 0.5 ? 'Full facade' : 'All applied assemblies', area, share: total ? area / total : null,
      gwpSF: gwp != null ? gwp / area : null, gwp,
      u: uA ? withU.reduce((s, r) => s + r.u * r.area, 0) / uA : null, uVerified: withU.length === rows.length && rows.every(r => r.uVerified),
      matSF: mat != null ? mat / area : null, labSF: lab != null ? lab / area : null, costSF: cost != null ? cost / area : null, cost,
    };
  }
  return { rows, all };
}

// Building facts: location, climate, floors, assemblies applied and existing to remain
export function buildingSummary(p) {
  const site = loadSite();
  const stacks = floorStacks(p.floorSet, p.massing);
  const assigned = entriesOf(p).reduce((t, e) => t + e.area, 0);
  const ex = existingAreaOf(p);
  const pct = v => (p.massing.wallArea ? ((v / p.massing.wallArea) * 100).toFixed(1) + '%' : '');
  // Number of floors, floor-to-floor heights and total height (one set per volume when set per volume)
  const floors = stacks.flatMap((st, i) => {
    const v = stacks.length > 1 ? ` · volume ${i + 1}` : '';
    const c = st.cfg;
    const heights = [c.first ? `first ${c.first} ft` : '', c.second ? `second ${c.second} ft` : '', `typical ${c.typical || '—'} ft`].filter(Boolean).join(' · ');
    return [
      [`Number of floors${v}`, String(c.count)],
      [`Floor-to-floor Heights${v}`, heights],
      [`Total Building Height${v}`, `${+st.height.toFixed(1)} ft`],
    ];
  });
  return [
    ['Project', p.info.name],
    ['Location', site ? [site.name, site.region, site.country].filter(Boolean).join(', ') : '—'],
    ['Climate zone', site?.label ? `${site.label} ${zoneName(site.zone, site.moisture)}` : '—'],
    ...floors,
    // facade area and embodied carbon totals are in the assembly table (assemblyTable), not repeated here
    ['Assemblies applied', `${pct(assigned)} of the facade · ${new Set(entriesOf(p).map(e => e.a.id)).size} assemblies`],
    // per-assembly coverage, carbon, thermal and cost: the table under this list (assemblyTable)
    ['Existing to remain', ex ? `${pct(ex)} · ${Math.round(ex).toLocaleString('en-US')} SF` : '—'],
  ];
}

// Project Summary + Facade Assembly Summary (with its table), as on the Export page
export function summaryCsv(p) {
  const rows = buildingSummary(p);
  const cut = rows.findIndex(([k]) => k === 'Assemblies applied'); // Facade Assembly Summary starts here
  const r2 = (v, d) => (v == null ? '' : +v.toFixed(d));
  const { rows: table, all } = assemblyTable(p);
  const line = r => [r.name, r2(r.area, 1), r.share != null ? (r.share * 100).toFixed(1) + '%' : '', r2(r.gwpSF, 2), r2(r.gwp, 0),
    r2(r.u, 4), r.u ? r2(1 / r.u, 2) : '', r.u == null ? '' : r.uVerified ? 'yes' : 'NO', r2(r.matSF, 2), r2(r.labSF, 2), r2(r.costSF, 2), r2(r.cost, 0)];
  return csv([
    ['PROJECT SUMMARY'], ...rows.slice(0, cut).map(([k, v]) => [k, v]),
    [], ['FACADE ASSEMBLY SUMMARY'], ...rows.slice(cut).map(([k, v]) => [k, v.replace(/\n/g, '; ')]),
    [], ['Assembly', 'Area (SF)', 'Share of facade', 'Embodied carbon A1–A3 (kgCO2e/SF)', 'Embodied carbon A1–A3 (kgCO2e)',
      'U-factor (BTU/h·SF·°F)', 'R-value', 'U verified', 'Material cost (USD/SF)', 'Labor cost (USD/SF)', 'Material + labor (USD/SF)', 'Material + labor (USD)'],
    ...table.map(line), ...(all ? [line({ ...all, name: `${all.name} (U area-weighted)` })] : []),
  ]);
}
