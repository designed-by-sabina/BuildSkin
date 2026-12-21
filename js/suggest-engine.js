// Suggested Assemblies: BuildSkin rules for recommending exterior wall assemblies.
//
// 1. Climate fit comes first. Every suggestion must work in the project's climate zone:
//    - Its whole-system U-value meets the zone's schematic target (opaque or glazing target,
//      climate_profiles.json).
//    - It contains no moisture-sensitive materials (earth, adobe, straw, hempcrete, mycelium) in a
//      humid (A) or marine (C) zone (dataset rule, recommend.mjs).
//    - Existing-only (retrofit) and experimental assemblies are excluded.
//    In zone 8 no opaque wall in the dataset meets the target, so the closest walls are used and the
//    cards say so.
//
// 2. Variety. Each criterion has one winner, and each winning assembly appears on one card that
//    carries every tag it earns:
//    A. Glazing: the best glazed assembly for the side where glazing belongs in this climate.
//    B. Innovative: an assembly that uses bio-based or other innovative materials (see INNOVATIVE).
//       Added only if none of the suggested assemblies is classified as innovative.
//    C. Orientation: preferred walls for the north and south sides (and for east and west in hot
//       climates when the massing has east- or west-facing walls), following the orientation rules
//       below. A side is tagged only where the climate has guidance for it.
//    D. Lowest embodied carbon (A1–A3).
//    E. Best thermal performance (lowest U, highest R).
//    F. Lowest cost (material + labor).
//    G. Best balance: the lowest average of U, embodied carbon and total cost, each scaled from
//       0 (best) to 1 (worst) among the walls that work in the zone, with equal weights.
//    D–G compare opaque walls only.
//
// Orientation rules, added to the dataset score of recommend.mjs (which ranks a wall the same on
// every side), after Ching, Building Construction Illustrated (BCI), pp. 1.14–1.19:
//    - Cold (zones 5–8): glazing on the sun side for direct solar gain (BCI 1.16–1.17); the shade side
//      opaque, thick and well insulated; thermal mass and darker finishes where the sun reaches the
//      wall (BCI 1.16); small east and west exposures (BCI 1.15).
//    - Temperate (zones 3–4): main windows on the sun side, with overhangs (BCI 1.18–1.19); less
//      glazing on east and west, shaded with vertical fins or screens (BCI 1.18–1.19); the shade side
//      receives soft, diffuse daylight (BCI 1.19) and benefits from slightly more insulation.
//    - Hot (zones 0–2): glazing on the shade side for indirect light (BCI 1.19); limited glazing
//      overall, none on east and west, and screened glazing on the sun side (brise-soleil, BCI 1.18);
//      light-colored finishes on sunny walls to reduce solar heat gain (BCI 1.15).
//      Hot-arid (B): reduce both solar and conductive heat gain, so insulation also counts on sunny
//      walls (BCI 1.15). Hot-humid (A): minimize east and west exposures, so the east/west rules
//      weigh more (BCI 1.15).
//    East and west are treated alike, as in Ching (BCI 1.15, 1.18, 1.19).
//    The points are rules of thumb that shift the ranking for each side. The rules are written for
//    the northern hemisphere; south of the equator, north and south swap.
import { DS } from './dataset.js';

export const FACING_NAME = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
const MOISTURE_SENSITIVE = ['earth', 'adobe', 'straw', 'hempcrete', 'mycelium'];
const TIMBER_FRAME = ['stud', 'clt'];
const BCI = 'Ching, BCI';
const IECC_NOTE = 'not verified against the code';

// Climate profile for a site: exact label (4A, 7), else the same thermal zone, else the nearest
export function profileFor(site) {
  const P = DS.profiles;
  if (!site || !P.length) return null;
  const label = String(site.label ?? `${site.zone}${site.moisture ?? ''}`).toUpperCase();
  return P.find(p => p.id === label)
    ?? P.find(p => p.id === `${site.zone}${site.moisture ?? ''}`)
    ?? P.find(p => p.id === String(site.zone))
    ?? P.find(p => p.thermal_zone === site.zone)
    ?? [...P].sort((a, b) => Math.abs(a.thermal_zone - site.zone) - Math.abs(b.thermal_zone - site.zone))[0];
}

// Which side a wall is on: 'equator' (S, SE, SW in the north), 'pole' (N, NE, NW) or 'eastwest' (E, W)
export function sideOf(facing, site) {
  if (!facing) return null;
  const south = site?.lat != null && site.lat < 0;
  if (facing === 'E' || facing === 'W') return 'eastwest';
  const northish = ['N', 'NE', 'NW'].includes(facing);
  return northish !== south ? 'pole' : 'equator';
}
export const equatorFacing = (facing, site) => sideOf(facing ?? 'S', site) === 'equator';

export function climateClass(p) {
  if (p.thermal_zone <= 2) return p.moisture === 'B' ? 'hot-dry' : 'hot';
  if (p.thermal_zone <= 4) return 'temperate';
  return 'cold';
}
const CLASS_NAME = { cold: 'Cold climate', temperate: 'Temperate climate', hot: 'Hot climate', 'hot-dry': 'Hot, dry climate' };
const SIDE_NAME = { equator: 'sun side', pole: 'shade side', eastwest: 'east/west' };

// Glazing role per climate and side: prefer (clear glass gets a place), shaded (only screened or
// filtered glass gets a place), avoid (no glazing place), neutral (glass competes like anything else)
const GLAZING = {
  cold: { equator: 'prefer', pole: 'avoid', eastwest: 'avoid' },
  temperate: { equator: 'prefer', pole: 'neutral', eastwest: 'shaded' },
  hot: { equator: 'shaded', pole: 'prefer', eastwest: 'avoid' },
};
const glazingRole = (cls, side) => (side ? GLAZING[cls.startsWith('hot') ? 'hot' : cls][side] : null);

// What each tab is for, one line (shown once under the cards)
const STRATEGY = {
  cold: {
    equator: `Cold climate, sun side: put the glazing here to collect sun and heat (direct gain, double glazing at least), backed by thermal mass (${BCI}, pp. 1.16–1.17).`,
    pole: `Cold climate, shade side: keep it opaque, extra thick and insulated; no glazing here (${BCI}, p. 1.15).`,
    eastwest: `Cold climate, east/west: keep exposure and glazing small (${BCI}, p. 1.15); insulation comes first.`,
  },
  temperate: {
    equator: `Temperate climate, sun side: the main windows go here, with horizontal overhangs against summer sun (${BCI}, pp. 1.18–1.19).`,
    pole: `Temperate climate, shade side: soft, even daylight; glazing is fine here, the wall leans on insulation (${BCI}, p. 1.19).`,
    eastwest: `Temperate climate, east/west: less glazing, the low morning and afternoon sun is sharp; shade any glass with vertical fins or screens (${BCI}, pp. 1.18–1.19).`,
  },
  hot: {
    equator: `Hot climate, sun side: avoid excessive glazing; if any, behind screens or brise-soleil; light-colored walls (${BCI}, pp. 1.15, 1.18).`,
    pole: `Hot climate, shade side: the place for windows, indirect light without direct sun (${BCI}, p. 1.19).`,
    eastwest: `Hot climate, east/west: no glazing, low sun is hard to shade; light-colored walls reflect it (${BCI}, pp. 1.15, 1.19).`,
  },
};
export function strategyFor(site, facing) {
  const p = profileFor(site);
  const side = sideOf(facing, site);
  if (!p || !side) return null;
  const c = climateClass(p);
  const extra = c === 'hot-dry' && side !== 'pole' ? ` Dry climate: insulate to reduce conductive heat gain as well (${BCI}, p. 1.15).`
    : c === 'hot' && side === 'eastwest' ? ` Humid climate: keep east and west exposures to a minimum (${BCI}, p. 1.15).` : '';
  return STRATEGY[c.startsWith('hot') ? 'hot' : c][side] + extra;
}

// Orientation points for one assembly: { pts, why } (why = what moved it, plain words)
function orientation(a, p, cls, side) {
  if (!side) return { pts: 0, why: [] };
  const why = [];
  let pts = 0;
  const opaque = a.visibility === 'opaque';
  const u = a.whole_system_U_W_m2K;
  const hc = a.heat_capacity_kJ_m2K ?? 0;
  const screened = a.screen_solar_multiplier < 1 || a.visibility === 'filtered';
  // hot-humid: minimize east and west exposures (BCI 1.15); the east/west rules are weighted more heavily
  const ew = cls === 'hot' && side === 'eastwest' ? 1.25 : 1;
  if (!opaque) {
    const role = glazingRole(cls, side);
    if (role === 'prefer' && a.visibility !== 'filtered') { pts += 10; why.push(`Glazing belongs on this side (${side === 'pole' ? 'indirect light' : 'sun and heat'}).`); }
    if (role === 'avoid') { pts -= 20 * ew; why.push(ew > 1 ? 'Glazing is ranked down on this side; humid climates keep east and west exposures to a minimum.' : 'Glazing is ranked down on this side.'); }
    if (role === 'shaded') {
      if (screened) { pts += 8; why.push('Screened or filtered glass: shades the low or strong sun on this side.'); }
      else { pts -= 10; why.push('Unshaded glass is ranked down on this side; screened glass is preferred.'); }
    }
    return { pts, why };
  }
  const limit = p.opaque_U_target;
  const insul = Math.max(0, 1 - u / limit); // how far below the U target, 0..1
  const mass = side === 'equator';
  if (cls === 'cold' && side !== 'equator') {
    const k = side === 'pole' ? 1 : 0.5;
    const b = Math.min(15 * k, 40 * k * insul);
    if (b > 0.5) { pts += b; why.push(`Extra insulation counts on the ${SIDE_NAME[side]}: U ${u} W/m²K vs target ${limit}.`); }
  }
  if (cls === 'temperate' && side === 'pole') {
    const b = Math.min(8, 20 * insul);
    if (b > 0.5) { pts += b; why.push(`More insulation counts on the shade side: U ${u} W/m²K vs target ${limit}.`); }
  }
  if (mass && !cls.startsWith('hot')) {
    const cap = cls === 'cold' ? 10 : 6;
    const b = Math.min(cap, hc / (cls === 'cold' ? 50 : 80));
    if (b > 0.5) { pts += b; why.push(`Thermal mass where the sun reaches it: ${Math.round(hc)} kJ/m²K stores solar heat.`); }
  }
  // hot-arid: reduce conductive as well as solar heat gain (BCI 1.15); insulation is rewarded on sun-exposed sides
  if (cls === 'hot-dry' && side !== 'pole') {
    const b = Math.min(8, 20 * insul);
    if (b > 0.5) { pts += b; why.push(`Dry climate: insulation cuts conductive heat gain on sunny walls: U ${u} W/m²K vs target ${limit}.`); }
  }
  if (cls === 'cold' && side === 'equator' && a.solar_absorptance != null) {
    const b = 6 * Math.max(0, (a.solar_absorptance - 0.35) / 0.3);
    if (b > 0.5) { pts += b; why.push(`Darker finish absorbs more sun on the sun side (absorptance ${a.solar_absorptance}).`); }
  }
  if (cls.startsWith('hot') && side !== 'pole' && a.solar_absorptance != null) {
    const b = -8 * a.solar_absorptance * (side === 'eastwest' ? ew : 0.6);
    pts += b;
    why.push(`Light finishes are preferred on sunny walls here; this one absorbs ${Math.round(a.solar_absorptance * 100)}% of sunlight.`);
  }
  return { pts, why };
}

// Ranks assemblies for one façade orientation: dataset score (recommend.mjs) + orientation points.
// opts.only limits the ranking to a set of assembly ids, such as the walls that work in the zone.
export function rank(site, { facing = null, includeGlazed = false, retrofit = false, experimental = false, only = null } = {}) {
  const p = profileFor(site);
  if (!p) return { profile: null, ranked: [] };
  const side = sideOf(facing, site);
  const cls = climateClass(p);
  const equator = equatorFacing(facing, site);
  const target = equator ? p.equator_SHGC_target : p.pole_SHGC_target;
  const ranked = DS.assemblies
    .filter(a => (retrofit || !a.existing_only) && (experimental || a.availability !== 'experimental'))
    .filter(a => includeGlazed || a.visibility === 'opaque')
    .filter(a => !only || only.has(a.id))
    .map(a => {
      const opaque = a.visibility === 'opaque';
      const limit = opaque ? p.opaque_U_target : p.glazing_U_target;
      const solar = a.SHGC == null ? null : a.SHGC * a.screen_solar_multiplier;
      const moisture = (p.moisture === 'A' || p.moisture === 'C') && a.layers.some(l => MOISTURE_SENSITIVE.includes(l.material_id) || l.parallel?.some(q => MOISTURE_SENSITIVE.includes(q.material_id)));
      const thermalPenalty = Math.max(0, a.whole_system_U_W_m2K / limit - 1);
      const solarPenalty = opaque ? (p.thermal_zone < 3 ? a.solar_absorptance * 0.6 : 0) : Math.abs(solar - target) * 3;
      const score = 100 - 30 * thermalPenalty - 15 * solarPenalty - (moisture ? 15 : 0) - a.gwp_A1_A3_kgCO2e_m2 * 0.035 - a.material_cost_USD_sf * 0.12 - a.labor_cost_USD_sf * 0.12;
      const o = orientation(a, p, cls, side);
      return {
        a,
        score: Math.round(score * 10) / 10,
        adj: Math.round(o.pts * 10) / 10,
        total: Math.round((score + o.pts) * 10) / 10,
        orientWhy: o.why,
        parts: { thermalPenalty, solarPenalty, moisture, limit, solar, target, opaque },
        climate_fit: thermalPenalty > 0 ? 'below schematic thermal target' : moisture ? 'conditional moisture review' : 'meets schematic thermal target; other checks pending',
      };
    })
    .sort((x, y) => y.total - x.total);
  return { profile: p, ranked, equator, target, side, cls };
}

const SI_TO_IP_U = 1 / 5.678;
const fmtU = u => `U-${(u * SI_TO_IP_U).toFixed(3)} (${u} W/m²K)`;


// ---------- Suggested Assemblies ----------

// Tags in criteria order (A–G); each card lists its tags in this order
export const TAGS = [
  { id: 'glazing', label: 'Glazing' },
  { id: 'innovative', label: 'Innovative' },
  { id: 'north', label: 'Preferred for North-Facing Walls' },
  { id: 'south', label: 'Preferred for South-Facing Walls' },
  { id: 'eastwest', label: 'Preferred for East/West-Facing Walls' },
  { id: 'carbon', label: 'Lowest Embodied Carbon' },
  { id: 'thermal', label: 'Best U / R values' },
  { id: 'cost', label: 'Lowest Cost' },
  { id: 'balance', label: 'Well-Balanced Assembly' },
];
const TAG_ORDER = TAGS.map(t => t.id);

// Innovative assemblies: those that use bio-based, recycled, reclaimed, earthen, low-cement or
// mass-timber materials, or glazing that shades itself or generates power. The dataset has no
// flag for this, so BuildSkin defines the qualifying materials here (ids from materials.json).
const INNOVATIVE = {
  straw: 'straw bale (bio-based)', hemp: 'hemp fiber insulation (bio-based)', hempcrete: 'hempcrete (bio-based)',
  bamboo: 'engineered bamboo (bio-based)', cork: 'expanded cork (bio-based)', mycelium: 'mycelium (bio-based)',
  wool: 'sheep wool insulation (bio-based)', flax: 'flax fiber insulation (bio-based)', grass: 'grass fiber insulation (bio-based)',
  coir: 'coconut fiber insulation (bio-based)', denim: 'recycled denim insulation', textile: 'recycled textile insulation',
  pet: 'recycled PET insulation', rebrick: 'reclaimed brick', earth: 'rammed earth', adobe: 'adobe',
  lowconcrete: 'reduced-cement concrete', clt: 'cross-laminated timber (mass timber)', aerogel: 'aerogel insulation',
};
const INNOVATIVE_SCREEN = 'shading screen over the glazing'; // assemblies with screen_solar_multiplier < 1
const materialsOf = a => a.layers.flatMap(l => [l.material_id, ...(l.parallel ?? []).map(q => q.material_id)]).filter(Boolean);
export function innovationOf(a) {
  if (a.screen_solar_multiplier < 1) return INNOVATIVE_SCREEN;
  if (a.id === 'A109') return 'semi-transparent PV glass (generates power)';
  const m = materialsOf(a).find(id => INNOVATIVE[id]);
  return m ? INNOVATIVE[m] : null;
}

const totalCost = a => a.material_cost_USD_sf + a.labor_cost_USD_sf;
const usd = v => `$${v.toFixed(2)}`;

// Which compass letter is the pole / equator side at this site
const poleLetter = site => (site?.lat != null && site.lat < 0 ? 'S' : 'N');
const equatorLetter = site => (poleLetter(site) === 'N' ? 'S' : 'N');
const letterTag = { N: 'north', S: 'south' };

// Walls that work in the zone: { opaque: [...], glazed: [...], nearest: bool }
export function workingSet(site) {
  const p = profileFor(site);
  if (!p) return null;
  const humid = p.moisture === 'A' || p.moisture === 'C';
  const pool = DS.assemblies
    .filter(a => !a.existing_only && a.availability !== 'experimental')
    .filter(a => !(humid && materialsOf(a).some(id => MOISTURE_SENSITIVE.includes(id))));
  const meets = a => a.whole_system_U_W_m2K <= (a.visibility === 'opaque' ? p.opaque_U_target : p.glazing_U_target) + 1e-9;
  const nearestOf = list => {
    // nothing meets the target (zone 8): the walls within 15% of the best U the dataset has
    const best = Math.min(...list.map(a => a.whole_system_U_W_m2K));
    return list.filter(a => a.whole_system_U_W_m2K <= best * 1.15 + 1e-9);
  };
  const allOpaque = pool.filter(a => a.visibility === 'opaque');
  const allGlazed = pool.filter(a => a.visibility !== 'opaque');
  let opaque = allOpaque.filter(meets);
  let glazed = allGlazed.filter(meets);
  const nearest = { opaque: opaque.length < 3, glazed: !glazed.length };
  if (nearest.opaque) opaque = nearestOf(allOpaque);
  if (nearest.glazed && allGlazed.length) glazed = nearestOf(allGlazed);
  return { profile: p, opaque, glazed, nearest };
}

// The suggestion set. opts.facings: compass letters of the massing's walls (for the east/west rule).
// Returns { profile, cls, cards: [{ id, a, tags: [tagId], why: { tagId: text }, nearest }], count: { opaque, glazed } }
export function suggestSet(site, { facings = [] } = {}) {
  const ws = workingSet(site);
  if (!ws || !ws.opaque.length) return { profile: ws?.profile ?? null, cards: [] };
  const { profile: p, opaque, glazed, nearest } = ws;
  const cls = climateClass(p);
  const hot = cls.startsWith('hot');
  const zone = p.id;
  const ok = new Set([...opaque, ...glazed].map(a => a.id));
  const nOpaque = opaque.length;
  const among = `the ${nOpaque} walls that work in zone ${zone}`;

  // ranking for one side: dataset score + orientation points (rank above), working walls only
  const bestFor = (letter, kind) => rank(site, { facing: letter, includeGlazed: true, only: ok }).ranked
    .find(r => (kind === 'glazed' ? r.a.visibility !== 'opaque' : r.a.visibility === 'opaque'));

  const cards = new Map();
  const give = (a, tag, why) => {
    if (!a) return;
    let c = cards.get(a.id);
    if (!c) cards.set(a.id, (c = { id: a.id, a, tags: [], why: {} }));
    if (!c.tags.includes(tag)) c.tags.push(tag);
    if (why) c.why[tag] = why;
  };

  // A. Glazing, and C. the side it belongs on: equator side (cold, temperate), pole side (hot)
  const pole = poleLetter(site), eq = equatorLetter(site);
  const glassSide = hot ? pole : eq;
  const g = glazed.length ? bestFor(glassSide, 'glazed') : null;
  if (g) {
    const a = g.a;
    const target = hot ? p.pole_SHGC_target : p.equator_SHGC_target;
    const shgc = a.SHGC * a.screen_solar_multiplier;
    give(a, 'glazing', `Best glazing for the ${FACING_NAME[glassSide]} side in zone ${zone}: ${fmtU(a.whole_system_U_W_m2K)} vs target ${p.glazing_U_target} W/m²K; solar heat gain ${shgc.toFixed(2)}${a.screen_solar_multiplier < 1 ? ' with its screen' : ''} vs target ${target}. Targets: dataset schematic values modeled on IECC 2024 (${IECC_NOTE}), ASHRAE 169 climate zone ${zone}.`);
    give(a, letterTag[glassSide], hot
      ? `Hot climate: glazing goes on the ${FACING_NAME[glassSide]} side for indirect light without direct sun (${BCI}, p. 1.19).`
      : cls === 'cold'
        ? `Cold climate: glazing goes on the ${FACING_NAME[glassSide]} side to collect sun and heat (direct gain, ${BCI}, pp. 1.16–1.17).`
        : `Temperate climate: the main windows go on the ${FACING_NAME[glassSide]} side, with overhangs against summer sun (${BCI}, pp. 1.18–1.19).`);
    // Where glazing does harm in this climate (shown as a caution on the glazing card)
    const avoid = hot
      ? `Only on the ${FACING_NAME[pole]} side and kept limited: on the ${FACING_NAME[eq]}, east and west sides glazing brings solar heat gain; if any there, behind screens.`
      : cls === 'cold'
        ? `Not for the ${FACING_NAME[pole]} side, where glazing loses heat with no sun to gain; keep east and west glazing small.`
        : `Use less glazing on east and west walls, where the low sun is sharp, and shade it with vertical fins or screens.`;
    cards.get(a.id).caution = avoid;
  }
  // C. The other side, where the climate has a guideline for it: cold = pole side extra insulated;
  //    hot = equator side opaque, light-colored. Temperate has no rule for the pole side.
  if (cls === 'cold') {
    const r = bestFor(pole, 'opaque');
    give(r?.a, letterTag[pole], `Cold climate: keep the ${FACING_NAME[pole]} side opaque, extra thick and insulated, no glazing (${BCI}, p. 1.15). ${fmtU(r?.a.whole_system_U_W_m2K)}, R-${r?.a.R_US}.`);
  }
  if (hot) {
    const r = bestFor(eq, 'opaque');
    give(r?.a, letterTag[eq], `Hot climate: avoid glazing on the ${FACING_NAME[eq]} side; a light-colored opaque wall reflects the sun (${BCI}, pp. 1.15, 1.18). This finish absorbs ${Math.round(r?.a.solar_absorptance * 100)}% of sunlight.`);
    // East / West only in hot climates, and only if the massing has east or west walls
    if (facings.some(f => f === 'E' || f === 'W')) {
      const w = bestFor('W', 'opaque');
      give(w?.a, 'eastwest', `Hot climate with east or west walls: low morning and afternoon sun is hard to shade, so no glazing there and a light-colored wall (${BCI}, pp. 1.15, 1.19). Absorbs ${Math.round(w?.a.solar_absorptance * 100)}% of sunlight.`);
    }
  }

  // D, E, F: single-criterion winners among the opaque walls that work (ties: the cheaper one)
  const minBy = f => [...opaque].sort((x, y) => f(x) - f(y) || totalCost(x) - totalCost(y))[0];
  const dC = minBy(a => a.gwp_A1_A3_kgCO2e_m2);
  give(dC, 'carbon', `Lowest embodied carbon (A1–A3) of ${among}: ${dC.gwp_A1_A3_kgCO2e_m2} kg CO₂e/m².`);
  const dU = minBy(a => a.whole_system_U_W_m2K);
  give(dU, 'thermal', `Lowest U (highest R) of ${among}: ${fmtU(dU.whole_system_U_W_m2K)}, R-${dU.R_US}. Zone target U ${p.opaque_U_target} W/m²K: dataset schematic value modeled on IECC 2024 (${IECC_NOTE}).`);
  const dF = minBy(totalCost);
  give(dF, 'cost', `Lowest material + labor cost of ${among}: ${usd(dF.material_cost_USD_sf)} + ${usd(dF.labor_cost_USD_sf)} = ${usd(totalCost(dF))}/SF.`);

  // G. Best compromise: equal-weight average of U, carbon and total cost, each scaled 0 (best) – 1 (worst)
  const scale = f => {
    const v = opaque.map(f), lo = Math.min(...v), hi = Math.max(...v);
    return a => (hi - lo > 1e-9 ? (f(a) - lo) / (hi - lo) : 0);
  };
  const sU = scale(a => a.whole_system_U_W_m2K), sC = scale(a => a.gwp_A1_A3_kgCO2e_m2), sF = scale(totalCost);
  const balance = a => (sU(a) + sC(a) + sF(a)) / 3;
  const dG = minBy(balance);
  give(dG, 'balance', `Best balance of U, embodied carbon and total cost among ${among}: each scaled from 0 (best) to 1 (worst), equal weights; this one averages ${balance(dG).toFixed(2)}.`);

  // B. Innovative: tag every card that already qualifies. If none does, add the best-balanced
  //    qualifying wall that works in the zone, or else a qualifying glazed assembly, such as glazing
  //    behind a shading screen (BCI 1.18).
  const tagInnovative = c => give(c.a, 'innovative', `Innovative: ${innovationOf(c.a)}.`);
  for (const c of cards.values()) if (innovationOf(c.a)) tagInnovative(c);
  if (![...cards.values()].some(c => c.tags.includes('innovative'))) {
    const inn = opaque.filter(innovationOf).sort((x, y) => balance(x) - balance(y))[0]
      ?? glazed.filter(innovationOf)[0];
    if (inn) give(inn, 'innovative', `Innovative: ${innovationOf(inn)}.`);
  }
  // any glazed card is a glazing option
  for (const c of cards.values()) if (c.a.visibility !== 'opaque' && !c.tags.includes('glazing')) give(c.a, 'glazing', null);

  // Card order: walls first, led by the best-balanced one. Glazing goes last, since it helps on
  // one side and harms on others.
  const CARD_ORDER = ['balance', 'north', 'south', 'eastwest', 'thermal', 'carbon', 'cost', 'innovative', 'glazing'];
  const first = c => (c.a.visibility !== 'opaque' ? 100 : 0) + Math.min(...c.tags.map(t => CARD_ORDER.indexOf(t)));
  const list = [...cards.values()].map(c => ({
    ...c,
    tags: c.tags.sort((x, y) => TAG_ORDER.indexOf(x) - TAG_ORDER.indexOf(y)),
    nearest: c.a.visibility === 'opaque' ? nearest.opaque : nearest.glazed,
    moistureNote: null,
  })).sort((x, y) => first(x) - first(y));
  return { profile: p, cls, cards: list, count: { opaque: opaque.length, glazed: glazed.length }, nearest };
}

// ---------- Runners-up, for the Vocabulary page ----------
// The 2nd and 3rd place in each suggestion category, ranked the same way as the winners above:
// Map of assembly id -> [tagId]. Shown as grey secondary tags.
export function runnersUp(site) {
  const out = new Map();
  const ws = workingSet(site);
  if (!ws || !ws.opaque.length) return out;
  const { profile: p, opaque, glazed } = ws;
  const cls = climateClass(p);
  const hot = cls.startsWith('hot');
  const ok = new Set([...opaque, ...glazed].map(a => a.id));
  const give = (list, tag) => list.forEach(a => {
    if (!out.has(a.id)) out.set(a.id, []);
    if (!out.get(a.id).includes(tag)) out.get(a.id).push(tag);
  });
  const next2 = (list, f) => [...list].sort((x, y) => f(x) - f(y) || totalCost(x) - totalCost(y)).slice(1, 3);
  const ranked = (letter, kind) => rank(site, { facing: letter, includeGlazed: true, only: ok }).ranked
    .filter(r => (kind === 'glazed' ? r.a.visibility !== 'opaque' : r.a.visibility === 'opaque'))
    .map(r => r.a).slice(1, 3);
  const pole = poleLetter(site), eq = equatorLetter(site);
  if (glazed.length) give(ranked(hot ? pole : eq, 'glazed'), 'glazing');
  if (cls === 'cold') give(ranked(pole, 'opaque'), letterTag[pole]);
  if (hot) give(ranked(eq, 'opaque'), letterTag[eq]);
  give(next2(opaque, a => a.gwp_A1_A3_kgCO2e_m2), 'carbon');
  give(next2(opaque, a => a.whole_system_U_W_m2K), 'thermal');
  give(next2(opaque, totalCost), 'cost');
  const scale = f => {
    const v = opaque.map(f), lo = Math.min(...v), hi = Math.max(...v);
    return a => (hi - lo > 1e-9 ? (f(a) - lo) / (hi - lo) : 0);
  };
  const sU = scale(a => a.whole_system_U_W_m2K), sC = scale(a => a.gwp_A1_A3_kgCO2e_m2), sF = scale(totalCost);
  const balance = a => (sU(a) + sC(a) + sF(a)) / 3;
  give(next2(opaque, balance), 'balance');
  give(next2(opaque.filter(innovationOf), balance), 'innovative');
  for (const tags of out.values()) tags.sort((x, y) => TAG_ORDER.indexOf(x) - TAG_ORDER.indexOf(y));
  return out;
}

// Does a dataset assembly work in a climate profile? The same check as workingSet: not existing-only
// or experimental, no moisture-sensitive material in humid (A) or marine (C) zones, U at or under the
// zone's target. Used by Customize Assembly for the zones an edited assembly works in.
export function worksIn(a, p) {
  if (a.existing_only || a.availability === 'experimental') return false;
  if ((p.moisture === 'A' || p.moisture === 'C') && materialsOf(a).some(id => MOISTURE_SENSITIVE.includes(id))) return false;
  return a.whole_system_U_W_m2K <= (a.visibility === 'opaque' ? p.opaque_U_target : p.glazing_U_target) + 1e-9;
}
