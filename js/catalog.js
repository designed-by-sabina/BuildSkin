// Layer catalog and assembly types (data/catalog.json), and the assemblies built from them.
// A "config" is one assembly built from a type:
//   { type: typeId, slots: { [slot]: { on, id, t, size, gauge, spacing } } }
// layersOf(config) turns it into a layer list (exterior -> interior) in the same shape as
// data/assemblies.json, so the axon drawing, detail page and calculator can use it.
import { storageGet, storageSet } from './common.js';

let cache = null;

export async function loadCatalog() {
  if (cache) return cache;
  const data = await (await fetch('data/catalog.json')).json();
  const byId = new Map(data.materials.map(m => [m.id, m]));
  const types = data.types.map(t => ({
    ...t,
    slots: t.slots.map(s => ({ ...s, options: expand(s.options, data) })),
  }));
  cache = { ...data, byId, types, typeById: new Map(types.map(t => [t.id, t])) };
  return cache;
}

// "@rigid" -> the ids in data.rigid, etc.
function expand(options, data) {
  return options.flatMap(o => (o.startsWith('@') ? data[o.slice(1)] ?? [] : [o]));
}

// Thickness choices for a material (in), or [] when none is sourced
export const thicknesses = m => (Array.isArray(m?.thickness_in) ? m.thickness_in : []);

// Default config for a type
export function defaultConfig(cat, typeId) {
  const type = cat.typeById.get(typeId);
  const slots = {};
  for (const s of type.slots) {
    const id = s.default ?? s.options[0];
    const m = cat.byId.get(id);
    const sizes = m.sizes ?? [];
    slots[s.slot] = {
      on: s.optional ? !!s.on : true,
      id,
      t: s.t ?? defaultT(m),
      size: sizes.find(z => z.label === s.size)?.label ?? sizes[0]?.label ?? null,
      gauge: m.gauges ? m.gauges[0] : null,
      spacing: m.spacing_in ? m.spacing_in[0] : null,
      variant: m.variants ? m.variants.options[0] : null,
      variant2: m.variants2 ? m.variants2.options[0] : null,
    };
  }
  return { type: typeId, slots };
}

function defaultT(m) {
  const ts = thicknesses(m);
  if (!ts.length) return null;
  if (m.slot === 'ci') return ts.includes(2) ? 2 : ts[0];
  return ts[0];
}

// Keep a config valid after a material change in one slot
export function setSlot(cat, config, slot, patch) {
  const cur = config.slots[slot];
  const next = { ...cur, ...patch };
  if (patch.id && patch.id !== cur.id) {
    const m = cat.byId.get(patch.id);
    const ts = thicknesses(m);
    if (!ts.includes(next.t)) next.t = ts.length ? (ts.includes(cur.t) ? cur.t : defaultT(m)) : null;
    const sizes = m.sizes ?? [];
    if (!sizes.some(z => z.label === next.size)) next.size = sizes[0]?.label ?? null;
    next.gauge = m.gauges ? (m.gauges.includes(next.gauge) ? next.gauge : m.gauges[0]) : null;
    next.spacing = m.spacing_in ? (m.spacing_in.includes(next.spacing) ? next.spacing : m.spacing_in[0]) : null;
    next.variant = m.variants ? (m.variants.options.includes(next.variant) ? next.variant : m.variants.options[0]) : null;
    next.variant2 = m.variants2 ? (m.variants2.options.includes(next.variant2) ? next.variant2 : m.variants2.options[0]) : null;
  }
  return { ...config, slots: { ...config.slots, [slot]: next } };
}

// Batts and spray go between studs; loose core fill goes in CMU cores
export const fitsStructure = (fill, structureLayer) => (fill.core ? structureLayer.kind === 'cmu' : structureLayer.kind === 'stud');

const sizeOf = (m, label) => (m.sizes ?? []).find(z => z.label === label) ?? null;

// Layer list for a config. Each layer: { name, slot, kind, thickness_in, draw_in?, r, r_src, ... }
// r is nominal (R/in x thickness, no thermal bridging) and null when not sourced.
export function layersOf(cat, config) {
  const type = cat.typeById.get(config.type);
  const out = [];
  let structure = null;
  for (const s of type.slots) {
    const pick = config.slots[s.slot];
    if (!pick?.on) continue;
    const m = cat.byId.get(pick.id);
    if (s.in === 'structure') {
      // cavity fill: goes between the studs, or into CMU cores
      if (structure && fitsStructure(m, structure)) {
        structure.cavityFill = true;
        structure.cavity = { id: m.id, name: m.name };
        const rpi = m.r_per_in ?? null;
        // core fill: R/in x block width would overstate it (webs), so no nominal R
        // a filled block no longer has its hollow-block R
        if (m.core && structure.r != null) { structure.r = null; structure.r_src = null; }
        structure.cavity_r = rpi != null && structure.thickness_in && !m.core ? rpi * structure.thickness_in : null;
        structure.cavity_r_src = m._r_src ?? null;
        structure.name = m.core
          ? `${structure.name}, ${m.name.replace(/^Loose fill, /i, '').toLowerCase()}`
          : `${structure.name}, ${m.name.toLowerCase()} between`;
      }
      continue;
    }
    const size = sizeOf(m, pick.size);
    const t = size ? size.t : pick.t ?? (thicknesses(m).length === 1 ? thicknesses(m)[0] : null);
    const layer = {
      id: m.id,
      slot: s.slot,
      name: m.name + (size ? ` ${size.label}` : '') + (pick.gauge ? `, ${pick.gauge}` : '') + (pick.spacing ? ` @ ${pick.spacing}" o.c.` : '') + (pick.variant && m.variants ? `, ${pick.variant}` : '') + (pick.variant2 && m.variants2 ? `, ${pick.variant2}` : ''),
      label: s.label ?? cat.slots[s.slot]?.label,
      kind: m.kind,
      thickness_in: t,
      draw_in: t == null ? m.draw_in ?? 0.5 : undefined,
      r: null,
      r_src: null,
      origin: m.origin ?? null,
      structural: s.slot === 'structure',
      is_cladding: s.slot === 'finish',
      ref: type.ref,
    };
    if (m.r != null) { layer.r = m.r; layer.r_src = m._r_src; }
    else if (m.r_per_in != null && t) { layer.r = m.r_per_in * t; layer.r_src = m._r_src; }
    else if (m.r_by_size && size && m.r_by_size[size.label] != null) { layer.r = m.r_by_size[size.label]; layer.r_src = m._r_src; }
    else if (m.core_r_per_in != null && t && m.skin_in != null) { layer.r = m.core_r_per_in * (t - 2 * m.skin_in); layer.r_src = m._core_src; }
    out.push(layer);
    if (s.slot === 'structure' && (m.kind === 'stud' || m.kind === 'cmu')) structure = layer;
  }
  return out;
}

// Nominal clear-field R: sum of layers with a sourced R. Not an effective value.
export function nominalR(layers) {
  let r = 0, known = 0, unknownInsul = [];
  for (const l of layers) {
    if (l.r != null) { r += l.r; known++; }
    if (l.cavityFill) {
      if (l.cavity_r != null) r += l.cavity_r;
      else unknownInsul.push(l.cavity.name);
    }
    if (l.kind === 'insulation' && l.r == null) unknownInsul.push(l.name);
  }
  return { r, known, unknownInsul };
}

export const depthOf = layers => layers.reduce((s, l) => s + (l.thickness_in ?? 0), 0);
export const hasEstimatedDepth = layers => layers.some(l => l.thickness_in == null);

// Short one-line layer description, like the book captions
export function caption(cat, config) {
  return layersOf(cat, config)
    .map(l => (/^[A-Z]{2}/.test(l.name) ? l.name : l.name.charAt(0).toLowerCase() + l.name.slice(1)))
    .join('; ');
}

// ---------- User assemblies (saved from the Assemblies step) ----------

const USER_KEY = 'buildskin:userAssemblies';
export const listUserAssemblies = () => storageGet(USER_KEY, []);
export function saveUserAssembly(a) {
  const all = listUserAssemblies().filter(x => x.id !== a.id);
  all.push(a);
  storageSet(USER_KEY, all);
}
export function deleteUserAssembly(id) {
  storageSet(USER_KEY, listUserAssemblies().filter(x => x.id !== id));
}

// A config as a library assembly (data/assemblies.json shape)
export function toLibraryAssembly(cat, config, { id, name } = {}) {
  const type = cat.typeById.get(config.type);
  const layers = layersOf(cat, config);
  const { r, unknownInsul } = nominalR(layers);
  const vision = layers.some(l => cat.byId.get(l.id)?.vision);
  return {
    id: id ?? 'user-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    category: 'custom',
    name: name || type.name,
    description: caption(cat, config),
    source: { tool: 'BuildSkin Assemblies step', type: type.id, ref: type.ref, built: new Date().toISOString().slice(0, 10) },
    built_from: config,
    total_thickness_in: depthOf(layers),
    reported: {
      r_value: r > 0 ? r : null,
      verified: false,
      flags: [
        'Nominal R: sum of sourced layer R-values (R/in x thickness). No thermal bridging, air films or framing factor.',
        ...(unknownInsul.length ? [`No sourced R for: ${unknownInsul.join(', ')}.`] : []),
        ...(hasEstimatedDepth(layers) ? ['Some layer thicknesses are not sourced yet; the drawing uses placeholder depths.'] : []),
      ],
    },
    effective: { u_value: null, r_value: null },
    layers: layers.map(l => ({
      name: l.name,
      function: l.label,
      kind: l.kind,
      thickness_in: l.thickness_in ?? 0,
      draw_in: l.draw_in,
      r_nominal: l.r,
      structural: l.structural,
      is_cladding: l.is_cladding,
      cavityFill: l.cavityFill || undefined,
    })),
    optical: { opaque: !vision, wwr: vision ? 1 : 0, shgc: null, vt: null },
    double_skin: false,
    cost: { labor_per_sf: null, material_per_sf: null, currency: 'USD' },
    embodied_carbon: { gwp_a1a3_kgco2e_per_sf: null, epd: null, TODO: 'Per-layer EPD values not in the catalog yet.' },
  };
}
