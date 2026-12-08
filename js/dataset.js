// Sabina's BuildSkin synthetic dataset (data/Dataset/, README.md and VARIANT_ATLAS.md there).
// It is the source for:
//   - the colors and textures of exterior finishes (finishes.json + finishes/*.svg, and the
//     façade variant atlas facade_variants.json + variants/realistic/*.webp),
//   - layer colors (materials.json),
//   - the assembly library and the assembly suggestions (assemblies.json + climate_profiles.json).
// Values in it are synthetic (data_quality fields say so); the UI labels them that way.
// Loaded once, before any module that imports this one runs (top-level await).
import { storageGet, storageSet } from './common.js';

export const DS_BASE = 'data/Dataset/';
// Files that could not be loaded, so pages can say why they are empty: [{ path, problem }]
export const DS_ERRORS = [];
const get = async f => {
  const path = DS_BASE + 'data/' + f;
  try {
    const r = await fetch(path);
    if (!r.ok) {
      DS_ERRORS.push({ path, problem: `HTTP ${r.status}` });
      return [];
    }
    return await r.json();
  } catch (e) {
    DS_ERRORS.push({ path, problem: e?.message ?? 'could not be read' });
    return [];
  }
};
const [materials, finishes, assemblies, profiles, variants] = await Promise.all(
  ['materials.json', 'finishes.json', 'assemblies.json', 'climate_profiles.json', 'facade_variants.json'].map(get)
);
export const DS = { materials, finishes, assemblies, profiles, variants };
export const materialById = new Map(materials.map(m => [m.id, m]));
export const finishById = new Map(finishes.map(f => [f.id, f]));
export const dsAssemblyById = new Map(assemblies.map(a => [a.id, a]));
export const variantById = new Map(variants.map(v => [v.id, v]));

// ---------- Layer names (catalog, Revit) -> dataset material ----------
// For assemblies that do not come from the dataset (the layer catalog, the Revit wall), so they
// are drawn and colored with the dataset's materials too. First match wins.
const NAME_TO_MATERIAL = [
  [/reclaimed brick/, 'rebrick'],
  [/brick/, 'brick'],
  [/\bcmu\b|concrete masonry|concrete block/, 'cmu'],
  [/mineral wool|rock ?wool|stone wool/, 'mineral'],
  [/fiberglass|fibreglass|glass fiber|glass wool/, 'fiberglass'],
  [/foam ?glass|cellular glass/, 'foamglass'],
  [/glass block|channel glass|glass|glaz|igu|curtain|storefront|spandrel/, 'glass'],
  [/granite/, 'granite'],
  [/slate/, 'slate'],
  [/marble/, 'marble'],
  [/sandstone/, 'sandstone'],
  [/limestone|stone/, 'limestone'],
  [/terracotta|terra cotta/, 'terracotta'],
  [/fiber cement|fibre cement/, 'fiber cement'],
  [/uhpc|gfrc|precast/, 'gfrc'],
  [/aac|autoclaved/, 'aac'],
  [/hempcrete|hemp.?lime/, 'hempcrete'],
  [/concrete/, 'concrete'],
  [/eifs|stucco|render/, 'stucco'],
  [/lime plaster|plaster/, 'lime'],
  [/rammed earth|earth/, 'earth'],
  [/adobe/, 'adobe'],
  [/\bclt\b|cross.?laminated/, 'clt'],
  [/metal stud|steel stud|mtl\.? stud/, 'steelstud'],
  [/wood stud|stud/, 'stud'],
  [/aluminum|aluminium|\bacm\b/, 'aluminum'],
  [/zinc/, 'zinc'],
  [/copper/, 'copper'],
  [/steel|metal panel|metal/, 'steel'],
  [/bamboo/, 'bamboo'],
  [/gypsum|gwb|drywall/, 'gypsum'],
  [/osb|plywood|sheathing/, 'osb'],
  [/membrane|wrb|barrier|wrap|retarder|felt|building paper/, 'wrb'],
  [/polyiso|pir\b|spray foam|spf/, 'pir'],
  [/xps|extruded polystyrene/, 'xps'],
  [/eps|expanded polystyrene/, 'eps'],
  [/cellulose/, 'cellulose'],
  [/hemp/, 'hemp'],
  [/wood fiber|wood fibre/, 'woodfiber'],
  [/cork/, 'cork'],
  [/sheep|wool/, 'wool'],
  [/cotton|denim/, 'denim'],
  [/straw/, 'straw'],
  [/perlite/, 'perlite'],
  [/aerogel/, 'aerogel'],
  [/wood|cedar|timber|siding|shingle|board/, 'timber'],
];

export function materialFor(layer) {
  if (!layer) return null;
  if (layer.material_id && materialById.has(layer.material_id)) return materialById.get(layer.material_id);
  const n = `${layer.name ?? ''}`.toLowerCase();
  for (const [re, id] of NAME_TO_MATERIAL) if (re.test(n) && materialById.has(id)) return materialById.get(id);
  return null;
}

// ---------- Exterior finish look ----------
// A "look" is what the outermost layer looks like, the same on the massing (page 6) and on the
// exterior layer of the exploded axon:
//   { key, name, src, w_mm, h_mm, color, kind: 'variant' | 'finish', variantId?, finishId }
// src is a repeat tile at real size (w_mm × h_mm); realistic WebP when a variant is used,
// the flat finish SVG otherwise.

const VKEY = 'buildskin:finishVariants'; // { assemblyId: variantId }
export const chosenVariants = () => storageGet(VKEY, {});
export function setVariant(assemblyId, variantId) {
  const all = { ...chosenVariants() };
  if (variantId) all[assemblyId] = variantId;
  else delete all[assemblyId];
  storageSet(VKEY, all);
}

const rgb = hex => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const dist = (a, b) => {
  const [p, q] = [rgb(a), rgb(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

// Variants for an assembly: atlas variants linked to it (parent_assembly_ids), then variants of the
// same exposed material. A visual choice only: the atlas says variants never inherit performance.
export function variantsFor(assemblyId, materialId) {
  const linked = assemblyId ? variants.filter(v => v.parent_assembly_ids?.includes(assemblyId)) : [];
  const same = materialId ? variants.filter(v => v.exposed_surface_material_id === materialId && !linked.includes(v)) : [];
  return { linked, same };
}

// Default variant: the closest in color to the dataset finish, linked variants of the same
// material first, then any variant of the same material.
function defaultVariant(assemblyId, finish) {
  if (!finish) return null;
  const { linked, same } = variantsFor(assemblyId, finish.material_id);
  const pool = linked.filter(v => v.exposed_surface_material_id === finish.material_id);
  const from = pool.length ? pool : same;
  let best = null;
  for (const v of from) if (!best || dist(v.color, finish.color) < dist(best.color, finish.color)) best = v;
  return best;
}

const variantLook = (v, finishId) => ({
  key: 'v:' + v.id,
  name: v.name,
  src: DS_BASE + v.realistic_asset,
  w_mm: v.repeat_width_mm,
  h_mm: v.repeat_height_mm,
  color: v.color,
  kind: 'variant',
  variantId: v.id,
  finishId,
});
const finishLook = f => ({
  key: 'f:' + f.id,
  name: materialById.get(f.material_id)?.name ?? f.id,
  src: DS_BASE + f.svg,
  w_mm: f.repeat_width_mm,
  h_mm: f.repeat_height_mm,
  color: f.color,
  kind: 'finish',
  finishId: f.id,
});

// The dataset finish for a material (first finish record of that material)
const finishOfMaterial = id => finishes.find(f => f.material_id === id) ?? null;

// Look of the exterior layer of a layer list. Layers built from the dataset carry finish_id and
// assembly_id on their exterior layer; others are matched by name.
export function lookForLayers(layers, assemblyId = null, { ignoreChosen = false } = {}) {
  const ext = layers?.find(l => l.is_cladding) ?? layers?.[0];
  if (!ext) return null;
  const id = assemblyId ?? ext.assembly_id ?? null;
  const finish = (ext.finish_id && finishById.get(ext.finish_id)) || finishOfMaterial(materialFor(ext)?.id);
  const chosen = id && !ignoreChosen ? variantById.get(chosenVariants()[id]) : null;
  if (chosen) return variantLook(chosen, finish?.id ?? null);
  if (!finish) {
    // a material the dataset has but no finish tile for (e.g. plywood -> OSB): its color, untextured
    const m = materialFor(ext);
    return m ? { key: 'm:' + m.id, name: m.name, src: null, w_mm: 600, h_mm: 600, color: m.color, kind: 'material', finishId: null } : null;
  }
  const v = defaultVariant(id, finish);
  return v ? variantLook(v, finish.id) : finishLook(finish);
}

export const lookFor = a => (a ? lookForLayers(a.layers ?? [], a.id) : null);
export const defaultLookFor = a => (a ? lookForLayers(a.layers ?? [], a.id, { ignoreChosen: true }) : null);

// The plain dataset finish (no variant) for an assembly, for "reset to the dataset finish"
export function baseFinishFor(a) {
  const ext = a?.layers?.find(l => l.is_cladding) ?? a?.layers?.[0];
  return (ext?.finish_id && finishById.get(ext.finish_id)) || finishOfMaterial(materialFor(ext)?.id) || null;
}

// ---------- Tiles ----------
// Repeat tile as a canvas (async; cached). Max 512 px on the long side, real aspect ratio.
const tiles = new Map();
export function loadTile(look) {
  if (!look?.src) return Promise.resolve(null);
  if (!tiles.has(look.src)) {
    tiles.set(look.src, new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const k = 512 / Math.max(look.w_mm, look.h_mm);
        const c = document.createElement('canvas');
        c.width = Math.max(8, Math.round(look.w_mm * k));
        c.height = Math.max(8, Math.round(look.h_mm * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = look.src;
    }));
  }
  return tiles.get(look.src);
}
