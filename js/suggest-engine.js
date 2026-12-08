// Suggests up to three assemblies for a site. Runs in the browser on the layer catalog:
// it builds candidate configurations of every assembly type, scores them, and keeps the best
// configuration of the best types. Nothing here touches the model; the user decides.
//
// Scoring (weights below):
//   thermal  - nominal R against what the climate zone asks for; thermal mass in hot zones;
//              continuous insulation outboard of steel studs from zone 3 up
//   carbon   - what the main layers are made of: plant-based (stores carbon) over mineral over
//              glass, petrochemical foams and metals. Replaced by EPD values once they're in the catalog.
//   distance - how far the main layers travel: known plants by distance, widely made materials
//              favored, specialty/imported materials penalized
//   fit      - moisture regime (rainscreen gap in humid/marine climates, mass and stucco in dry ones)
//              and building height (combustible framing excluded above 4 stories)
//   facing   - with opts.facing (N, NE, E, … the compass orientation of a group of walls): how much sun
//              the wall gets shifts the balance. Shaded (north in the northern hemisphere) walls lean
//              harder on insulation and suit glazing (even daylight); sunny walls reward thermal mass;
//              east and west walls take low-angle sun that is hard to shade, so glazing there is ranked down.
// These are ranking rules of thumb, not compliance checks. The reasons shown to the user say
// what drove each pick in plain terms.
import { layersOf, nominalR, defaultConfig } from './catalog.js';
import { distanceKm, ZONE_NAMES, MOISTURE_NAMES } from './climate.js';

const W = { thermal: 0.35, carbon: 0.3, distance: 0.2, fit: 0.15 };
const MAX = 3;
const MIN_SCORE = 0.3;
const MAX_STORIES_COMBUSTIBLE = 4; // screening only; check IBC Ch. 5 allowable stories for the construction type

// How much each zone's ranking leans on insulation, and the R it treats as "enough" (rule of thumb)
const ZONE_WEIGHT = [0.15, 0.2, 0.3, 0.45, 0.6, 0.75, 0.85, 1, 1];
const rEnough = zone => 8 + 4 * zone;
// Rigid insulation thickness tried for each zone
const ciThicknesses = zone => (zone <= 2 ? [1] : zone <= 4 ? [1.5, 2] : zone <= 6 ? [2, 3] : [3, 4]);

const ORIGIN = { biogenic: 1, mineral: 0.35, glass: 0.2, petrochemical: 0, metal: 0 };
// Share of direct sun a wall facing this way gets over a year, northern hemisphere (rule of thumb).
// LOW_SUN: how much of it comes in low (morning/afternoon), which overhangs can't stop.
const SUN = { S: 1, SE: 0.8, SW: 0.85, E: 0.55, W: 0.65, NE: 0.2, NW: 0.25, N: 0 };
const LOW_SUN = { E: 1, W: 1, NE: 0.5, NW: 0.6, SE: 0.5, SW: 0.6, S: 0, N: 0 };
const MIRROR = { N: 'S', NE: 'SE', E: 'E', SE: 'NE', S: 'N', SW: 'NW', W: 'W', NW: 'SW' };
// Exposure of a facing for a site (south of the equator the sunny side is north)
export function exposure(facing, site) {
  if (!facing || SUN[facing] == null) return null;
  const f = site?.lat != null && site.lat < 0 ? MIRROR[facing] : facing;
  return { facing, sun: SUN[f], low: LOW_SUN[f] };
}
export const FACING_NAME = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };

const ROLE = { finish: 1, ci: 1, cavity: 1, structure: 1.2, sheathing: 0.5, gap: 0.1, wrb: 0.1, interior: 0.3 };

export function suggest(cat, site, opts = {}) {
  const stories = opts.stories ?? null;
  const results = [];
  for (const type of cat.types) {
    if (type.family === 'Glazed' && !opts.includeGlazed) continue;
    const combustible = type.slots.some(s => s.slot === 'structure' && s.options.some(id => cat.byId.get(id)?.combustible));
    if (combustible && stories != null && stories > MAX_STORIES_COMBUSTIBLE) continue;
    let best = null;
    for (const config of candidates(cat, type, site)) {
      const s = scoreConfig(cat, config, site, opts);
      if (!best || s.total > best.total) best = s;
    }
    if (best) results.push(best);
  }
  results.sort((a, b) => b.total - a.total);
  // Keep the picks varied: one per family (framed, masonry, concrete, glazed) first, then allow
  // a second from a family if fewer than three qualify. When glazed systems are asked for, the
  // best glazed one gets a place,
  const ok = results.filter(r => r.total >= MIN_SCORE);
  const famOf = r => cat.typeById.get(r.config.type).family;
  const picked = [];
  // (not on east or west walls, where low sun makes glazing a poor fit: it competes like any other type)
  const glazed = opts.includeGlazed ? ok.find(r => famOf(r) === 'Glazed' && r.notes.glazedFacing !== 'low') : null;
  if (glazed) picked.push(glazed);
  for (const cap of [1, 2]) {
    for (const r of ok) {
      if (picked.length >= MAX) break;
      if (picked.includes(r)) continue;
      if (picked.filter(p => famOf(p) === famOf(r)).length >= cap) continue;
      picked.push(r);
    }
  }
  picked.sort((a, b) => b.total - a.total);
  return picked.map(r => ({ ...r, reasons: reasons(cat, r, site, stories, opts) }));
}

// Every combination worth trying for a type, sized for the zone
function* candidates(cat, type, site) {
  const base = defaultConfig(cat, type.id);
  const z = site.zone;
  // structure size by zone (deeper studs leave room for more cavity insulation)
  const st = base.slots.structure;
  if (st) {
    const m = cat.byId.get(st.id);
    if (m.id === 'wood-stud') st.size = z >= 4 ? '2x6' : '2x4';
    if (m.id === 'metal-stud') st.size = '6"';
    if (m.id === 'sip') st.size = z >= 5 ? '6 1/2"' : '4 1/2"';
  }
  const axes = type.slots.map(s => {
    const opts = [];
    const ids = s.options;
    if (s.slot === 'ci') {
      if (s.optional) opts.push({ on: false });
      for (const id of ids) {
        const ts = cat.byId.get(id).thickness_in ?? [];
        for (const t of ciThicknesses(z)) {
          const tt = ts.includes(t) ? t : ts.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), ts[0]);
          opts.push({ on: true, id, t: tt });
        }
      }
    } else if (s.slot === 'finish' || s.slot === 'cavity' || s.slot === 'structure') {
      if (s.optional) opts.push({ on: false });
      for (const id of ids) opts.push({ on: true, id });
    } else if (s.optional) {
      opts.push({ on: false }, { on: true });
    } else {
      opts.push({});
    }
    return { slot: s.slot, opts };
  });
  // cartesian product
  const idx = axes.map(() => 0);
  while (true) {
    const config = { type: type.id, slots: structuredClone(base.slots) };
    axes.forEach((a, i) => {
      const o = a.opts[idx[i]];
      const cur = config.slots[a.slot];
      Object.assign(cur, o);
      if (o.id && o.id !== base.slots[a.slot].id) {
        const m = cat.byId.get(o.id);
        if (o.t == null) cur.t = (m.thickness_in ?? [])[0] ?? null;
        cur.size = m.sizes ? (m.sizes.find(x => x.label === cur.size) ?? m.sizes[Math.min(2, m.sizes.length - 1)]).label : null;
        cur.gauge = m.gauges ? m.gauges[0] : null;
        cur.spacing = m.spacing_in ? m.spacing_in[0] : null;
        cur.variant = m.variants ? m.variants.options[0] : null;
        cur.variant2 = m.variants2 ? m.variants2.options[0] : null;
      }
    });
    yield config;
    let k = axes.length - 1;
    while (k >= 0 && ++idx[k] >= axes[k].opts.length) idx[k--] = 0;
    if (k < 0) return;
  }
}

function scoreConfig(cat, config, site, opts) {
  const layers = layersOf(cat, config);
  const type = cat.typeById.get(config.type);
  const z = site.zone;
  const { r, unknownInsul } = nominalR(layers);
  const notes = { r, unknownInsul, distances: [], mass: false, steelNoCi: false };

  // thermal
  const hasInsul = layers.some(l => l.kind === 'insulation' || l.cavityFill || l.kind === 'sip');
  let rFrac = Math.min(1, r / rEnough(z));
  if (unknownInsul.length) rFrac = Math.max(rFrac, 0.3); // unsourced R: credit the presence of insulation, no more
  const ex = exposure(opts.facing, site);
  // shaded walls in heating climates lean harder on insulation; sunny ones a little less
  let zw = ZONE_WEIGHT[z];
  if (ex && z >= 4) zw = Math.min(1, Math.max(0, zw + (ex.sun < 0.3 ? 0.2 : ex.sun > 0.7 ? -0.1 : 0)));
  let thermal = zw * rFrac + (1 - zw) * (hasInsul ? 0.6 : 0.3);
  const mass = layers.some(l => cat.byId.get(l.id)?.mass);
  if (mass && (z <= 2 || site.moisture === 'B')) { thermal += 0.15; notes.mass = true; }
  // mass on a sunny wall stores the day's gain and gives it back later (time lag)
  if (mass && ex && ex.sun >= 0.55 && z <= 5) { thermal += z <= 4 || site.moisture === 'B' ? 0.3 : 0.15; notes.massSun = true; }
  // a shaded wall gains nothing from mass in a heating climate
  if (mass && ex && ex.sun < 0.3 && z >= 4) thermal -= 0.1;
  const steel = layers.some(l => l.id === 'metal-stud');
  const ci = layers.some(l => l.slot === 'ci');
  if (steel && !ci && z >= 3) { thermal -= 0.25; notes.steelNoCi = true; }
  if (type.family === 'Glazed') thermal -= 0.1 * ZONE_WEIGHT[z];

  // carbon (by material origin until EPD values are in the catalog)
  let cs = 0, cw = 0;
  for (const l of layers) {
    const w = ROLE[l.slot] ?? 0.3;
    const o = l.origin;
    if (o != null && ORIGIN[o] != null) { cs += w * ORIGIN[o]; cw += w; }
    if (l.cavityFill) {
      const cm = cat.byId.get(l.cavity.id);
      cs += ROLE.cavity * (ORIGIN[cm.origin] ?? 0.3);
      cw += ROLE.cavity;
    }
  }
  const carbon = cw ? cs / cw : 0.3;

  // distance
  const naSite = ['US', 'CA'].includes(site.country);
  let ds = 0, dw = 0;
  const consider = (m, w) => {
    if (!m) return;
    let v = 0.5;
    if (m.sourcing === 'plants' && m.plants?.length && site.lat != null) {
      const near = m.plants.map(p => ({ p, d: distanceKm(site, p) })).sort((a, b) => a.d - b.d)[0];
      v = near.d < 500 ? 1 : near.d < 1500 ? 0.65 : near.d < 3000 ? 0.35 : 0.1;
      notes.distances.push({ name: m.name, plant: near.p.name, km: Math.round(near.d) });
    } else if (m.sourcing === 'regional') v = naSite ? 0.75 : 0.5;
    else if (m.sourcing === 'specialty') v = 0.25;
    ds += w * v; dw += w;
  };
  for (const l of layers) {
    consider(cat.byId.get(l.id), ROLE[l.slot] ?? 0.3);
    if (l.cavityFill) consider(cat.byId.get(l.cavity.id), ROLE.cavity);
  }
  const distance = dw ? ds / dw : 0.5;

  // fit
  let fit = 0.5;
  // combustible exterior finishes on taller buildings (screening only: check IBC 1405 / NFPA 285)
  const combustibleFinish = layers.some(l => l.slot === 'finish' && cat.byId.get(l.id)?.combustible);
  if (combustibleFinish && opts.stories != null && opts.stories > MAX_STORIES_COMBUSTIBLE) fit -= 1;
  notes.combustibleFinish = combustibleFinish;
  const gap = layers.some(l => l.slot === 'gap');
  if ((site.moisture === 'A' || site.moisture === 'C') && gap) fit += 0.25;
  if ((site.moisture === 'A' || site.moisture === 'C') && !gap && type.family !== 'Glazed') fit -= 0.1;
  if (site.moisture === 'B' && (mass || layers.some(l => /^stucco/.test(l.id)))) fit += 0.25;
  if (opts.includeGlazed && type.family === 'Glazed') fit += 0.2;
  if (ex && type.family === 'Glazed') {
    if (ex.sun < 0.3) { fit += 0.5; notes.glazedFacing = 'shade'; } // even daylight, little glare or overheating
    else if (ex.low >= 0.9) { fit -= z <= 3 ? 0.8 : 0.6; notes.glazedFacing = 'low'; } // low sun, hard to shade
    else if (ex.sun > 0.7) { fit += 0.2; notes.glazedFacing = 'sun'; } // shade with overhangs
  }

  const total = W.thermal * thermal + W.carbon * carbon + W.distance * distance + W.fit * fit;
  return { config, layers, total, parts: { thermal, carbon, distance, fit }, notes };
}

// Plain-language reasons for a pick (no scoring jargon)
function reasons(cat, r, site, stories, opts = {}) {
  const out = [];
  const caution = [];
  const ex = exposure(opts.facing, site);
  const face = ex ? `${FACING_NAME[ex.facing]}-facing walls` : '';
  const { layers, notes, config } = r;
  const type = cat.typeById.get(config.type);
  const zoneText = `climate zone ${site.label} (${[ZONE_NAMES[site.zone], MOISTURE_NAMES[site.moisture]].filter(Boolean).join(', ')})`;
  const ci = layers.find(l => l.slot === 'ci');
  const stud = layers.find(l => l.cavityFill);
  // ci listed after the structure in the type sits on the inside face (mass walls with exposed masonry)
  const ciInside = ci && type.slots.findIndex(s => s.slot === 'ci') > type.slots.findIndex(s => s.slot === 'structure');
  if (ci) out.push(`${ci.thickness_in}" of ${short(ci.name)} ${ciInside ? 'on the inside face of the masonry' : 'outside the structure'} for ${zoneText}.`);
  else if (site.zone <= 2) out.push(`Little insulation is needed in ${zoneText}, so the wall stays simple.`);
  if (notes.r > 0) out.push(`Nominal R-${notes.r.toFixed(1)} from the layers with sourced values (no thermal bridging counted).`);
  const facingWhy = [];
  if (ex) {
    const out = facingWhy;
    const isGlazed = type.family === 'Glazed';
    if (ex.sun < 0.3) out.push(isGlazed
      ? `${cap(face)} get almost no direct sun, so glazing here gives even daylight without glare or overheating.`
      : `${cap(face)} get almost no direct sun${site.zone >= 4 ? ', so this pick leans on insulation' : ''}.`);
    else if (notes.massSun) out.push(`On ${face}, the masonry or concrete soaks up the day's sun and releases it hours later.`);
    else if (ex.low >= 0.9 && !isGlazed) out.push(`${cap(face)} take low ${ex.facing.includes('W') ? 'afternoon' : 'morning'} sun; an opaque, insulated wall keeps that heat out.`);
    else if (ex.sun > 0.7) out.push(`${cap(face)} get the most sun${site.zone >= 4 ? ', which offsets some winter heat loss' : ''}.`);
    if (notes.glazedFacing === 'low') caution.push(`Glazing on ${face} takes low sun that overhangs can't block: plan vertical fins or exterior shades.`);
    if (notes.glazedFacing === 'sun') caution.push(`Glazing on ${face}: horizontal overhangs block the high summer sun.`);
  }
  if (notes.mass) out.push(site.zone <= 2 ? 'Heavy masonry or concrete adds thermal mass, which helps in hot climates.' : 'Heavy masonry or concrete evens out the large day-night swings of a dry climate.');
  const bio = [
    ...layers.filter(l => l.origin === 'biogenic').map(l => cat.byId.get(l.id).name),
    ...(stud && cat.byId.get(stud.cavity.id).origin === 'biogenic' ? [stud.cavity.name] : []),
  ].map(short);
  if (bio.length) out.push(`Plant-based ${list(bio)} store${bio.length === 1 ? 's' : ''} carbon instead of adding it.`);
  for (const d of notes.distances) out.push(`${cap(short(d.name))} is made at ${d.plant}, about ${d.km.toLocaleString('en-US')} km away in a straight line.`);
  const regional = layers.filter(l => cat.byId.get(l.id)?.sourcing === 'regional' && ['finish', 'structure'].includes(l.slot));
  const regionalNames = [...new Set(regional.map(l => short(cat.byId.get(l.id).name).replace(/, inner wythe$/i, '')))];
  if (regional.length && ['US', 'CA'].includes(site.country)) out.push(`${cap(list(regionalNames))} ${regionalNames.length > 1 ? 'are' : 'is'} made in many regions, so shipping distances stay short.`);
  if (layers.some(l => l.slot === 'gap' && l.kind === 'air') && (site.moisture === 'A' || site.moisture === 'C')) out.push('A drained air gap behind the finish suits a wet climate.');
  if (site.moisture === 'B' && layers.some(l => /^stucco/.test(l.id))) out.push('Stucco performs well where it rarely rains.');
  if (config.type === 'eifs' && layers.some(l => l.id === 'drainage-mat')) out.push('The drainage mat lets water that gets behind the foam drain out at flashings.');
  if (config.type === 'eifs' && !layers.some(l => l.id === 'drainage-mat')) caution.push('EIFS without a drainage mat has no way to drain water that gets past the finish (BCI 7.38).');
  if (ciInside && site.zone >= 5) caution.push('With the insulation on the inside, the masonry stays cold in winter: check freeze-thaw durability and condensation at the inside face.');
  if (notes.unknownInsul.length) caution.push(`No sourced R-value yet for ${notes.unknownInsul.join(', ').toLowerCase()}, so the thermal ranking only counts that it is there.`);
  if (notes.combustibleFinish) caution.push('Combustible exterior finish: check IBC 1405 limits (and NFPA 285 where required) for the building height.');
  const combustible = layers.some(l => l.slot === 'structure' && cat.byId.get(l.id)?.combustible);
  if (combustible && stories == null) caution.push('Combustible framing: check allowable stories for the construction type (IBC Ch. 5) once floors are set.');
  if (layers.some(l => l.thickness_in == null)) caution.push('Some layer thicknesses are not sourced yet; the drawing uses placeholder depths.');
  return { why: out, caution, ref: type.ref, facing: facingWhy[0] ?? null };
}

// "Rigid, expanded cork board" -> "expanded cork board"; keeps acronyms (CMU, XPS) as they are
const short = n => {
  const s = n.replace(/^(Rigid|Batt|Spray foam|Insulation), /i, '').replace(/ \(.*\)$/, '').split(',')[0];
  return /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
};
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
