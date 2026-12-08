// Suggests up to three assemblies for a site and a wall orientation, in two layers:
//
// 1. Dataset score: Sabina's dataset (data/Dataset/recommend.mjs), ported as is.
//    score = 100 − 30 × thermal penalty − 15 × solar penalty − 15 if moisture-sensitive in a humid
//            or marine climate − 0.035 × GWP (kg CO2e/m²) − 0.12 × material $/SF − 0.12 × labor $/SF
//    thermal penalty = max(0, U / climate target − 1), opaque or glazing target from climate_profiles
//    solar penalty   = opaque: 0.6 × solar absorptance in zones 0–2, else 0;
//                      glazing: |SHGC × screen multiplier − SHGC target| × 3, with the equator-facing
//                      target for walls facing the equator, the pole-facing target otherwise
//    existing-only (retrofit) and experimental assemblies are left out.
//    Climate targets in the dataset are heuristic, not IECC or ASHRAE limits.
//
// 2. Orientation rules (Sabina, Dec 8 2026), added on top because the dataset ranks opaque walls
//    the same on every side. Her rules, with the strategies of Ching, Building Construction
//    Illustrated (BCI), pp. 1.14–1.19 (pages she shared), cited where used:
//    - Cold (zones 5–8): glazing on the equator side for sun and heat (direct gain, BCI 1.16–1.17);
//      the pole side extra thick and insulated, no glazing; thermal mass and darker finishes where
//      the sun reaches it (BCI 1.16); east/west kept small (BCI 1.15).
//    - Temperate (zones 3–4): windows on the equator side, with overhangs (BCI 1.18–1.19); less glazing
//      east and west where the sun is low and sharp, and shaded with vertical fins or screens if any
//      (BCI 1.18–1.19); pole side neutral (soft, diffuse daylight, BCI 1.19), a little more insulation.
//    - Hot (zones 0–2): glazing on the pole side for indirect light (BCI 1.19); avoid excessive glazing,
//      none east and west, screened if on the equator side (brise-soleil, BCI 1.18); light-colored
//      finishes on sunny walls (reduce solar heat gain, BCI 1.15); thermal mass on sunny walls in dry
//      climates (hot-arid: reduce conductive heat gain, BCI 1.15).
//    The points are rules of thumb that shift the ranking; each card says what moved it.
//    Northern hemisphere as written; south of the equator north and south swap.
//    "Whole building" uses the dataset rule only (dataset default orientation: south).
import { DS } from './dataset.js';

export const FACING_NAME = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
const MOISTURE_SENSITIVE = ['earth', 'adobe', 'straw', 'hempcrete', 'mycelium'];
const TIMBER_FRAME = ['stud', 'clt'];
const MAX = 3;
const BCI = 'Ching, Building Construction Illustrated';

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
  return STRATEGY[c.startsWith('hot') ? 'hot' : c][side];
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
  if (!opaque) {
    const role = glazingRole(cls, side);
    if (role === 'prefer' && a.visibility !== 'filtered') { pts += 10; why.push(`Glazing belongs on this side (${side === 'pole' ? 'indirect light' : 'sun and heat'}).`); }
    if (role === 'avoid') { pts -= 20; why.push('Glazing is ranked down on this side.'); }
    if (role === 'shaded') {
      if (screened) { pts += 8; why.push('Screened or filtered glass: shades the low or strong sun on this side.'); }
      else { pts -= 10; why.push('Unshaded glass is ranked down on this side; screened glass is preferred.'); }
    }
    return { pts, why };
  }
  const limit = p.opaque_U_target;
  const insul = Math.max(0, 1 - u / limit); // how far below the U target, 0..1
  const mass = side === 'equator' || (cls === 'hot-dry' && side !== 'pole');
  if (cls === 'cold' && side !== 'equator') {
    const k = side === 'pole' ? 1 : 0.5;
    const b = Math.min(15 * k, 40 * k * insul);
    if (b > 0.5) { pts += b; why.push(`Extra insulation counts on the ${SIDE_NAME[side]}: U ${u} W/m²K vs target ${limit}.`); }
  }
  if (cls === 'temperate' && side === 'pole') {
    const b = Math.min(8, 20 * insul);
    if (b > 0.5) { pts += b; why.push(`More insulation counts on the shade side: U ${u} W/m²K vs target ${limit}.`); }
  }
  if (mass && cls !== 'hot') {
    const cap = cls === 'cold' ? 10 : 6;
    const b = Math.min(cap, hc / (cls === 'cold' ? 50 : 80));
    if (b > 0.5) { pts += b; why.push(`Thermal mass where the sun reaches it: ${Math.round(hc)} kJ/m²K stores ${cls === 'hot-dry' ? 'and delays heat' : 'solar heat'}.`); }
  }
  if (cls === 'cold' && side === 'equator' && a.solar_absorptance != null) {
    const b = 6 * Math.max(0, (a.solar_absorptance - 0.35) / 0.3);
    if (b > 0.5) { pts += b; why.push(`Darker finish absorbs more sun on the sun side (absorptance ${a.solar_absorptance}).`); }
  }
  if (cls.startsWith('hot') && side !== 'pole' && a.solar_absorptance != null) {
    const b = -8 * a.solar_absorptance * (side === 'eastwest' ? 1 : 0.6);
    pts += b;
    why.push(`Light finishes are preferred on sunny walls here; this one absorbs ${Math.round(a.solar_absorptance * 100)}% of sunlight.`);
  }
  return { pts, why };
}

// Dataset ranking of every assembly (recommend.mjs, same formula and filters) + orientation points
export function rank(site, { facing = null, includeGlazed = false, retrofit = false, experimental = false } = {}) {
  const p = profileFor(site);
  if (!p) return { profile: null, ranked: [] };
  const side = sideOf(facing, site);
  const cls = climateClass(p);
  const equator = equatorFacing(facing, site);
  const target = equator ? p.equator_SHGC_target : p.pole_SHGC_target;
  const ranked = DS.assemblies
    .filter(a => (retrofit || !a.existing_only) && (experimental || a.availability !== 'experimental'))
    .filter(a => includeGlazed || a.visibility === 'opaque')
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

// Up to three picks, each with plain-language reasons. Dataset selection rule (best opaque, best clear,
// best filtered/translucent, then other finishes), with the glazing places set by the orientation
// rules on a wall tab: prefer = clear glass gets a place, shaded = only screened/filtered glass,
// avoid = none, neutral = glass competes like anything else.
export function suggest(site, opts = {}) {
  const { profile, ranked, equator, side, cls } = rank(site, opts);
  if (!profile) return [];
  const role = side ? glazingRole(cls, side) : 'prefer'; // whole building: dataset rule
  const chosen = [];
  const add = r => { if (r && !chosen.includes(r)) chosen.push(r); };
  if (opts.includeGlazed) {
    add(ranked.find(r => r.a.visibility === 'opaque'));
    if (role === 'prefer') add(ranked.find(r => r.a.visibility === 'clear'));
    // filtered/translucent glass gets its own place where glass should be shaded, and with the dataset
    // rule (whole building); where glass should let the sun or the north light in, it competes
    if (role === 'shaded' || !side) add(ranked.find(r => r.a.visibility === 'filtered' || r.a.visibility === 'translucent'));
  }
  // hot climates: avoid excessive glazing, at most one glazed suggestion per wall side
  const oneGlass = side && cls.startsWith('hot');
  const allowed = r => r.a.visibility === 'opaque' || !opts.includeGlazed || (
    (role === 'prefer' || role === 'neutral' || (role === 'shaded' && r.a.visibility !== 'clear')) &&
    !(oneGlass && chosen.some(x => x.a.visibility !== 'opaque')));
  for (const r of ranked) { if (chosen.length >= MAX) break; if (allowed(r) && !chosen.some(x => x.a.finish_id === r.a.finish_id && x.a.visibility === r.a.visibility)) add(r); }
  for (const r of ranked) { if (chosen.length >= MAX) break; if (allowed(r)) add(r); }
  const picks = chosen.slice(0, MAX).sort((x, y) => y.total - x.total);
  return picks.map(r => ({ ...r, id: r.a.id, reasons: reasons(r, profile, site, opts, equator, side) }));
}

const SI_TO_IP_U = 1 / 5.678;
const fmtU = u => `U-${(u * SI_TO_IP_U).toFixed(3)} (${u} W/m²K)`;

function reasons(r, p, site, opts, equator, side) {
  const { a, parts } = r;
  const why = [];
  const caution = [];
  if (parts.thermalPenalty > 0) caution.push(`Above the dataset's schematic U target for zone ${p.id}: ${fmtU(a.whole_system_U_W_m2K)} vs ${parts.limit} W/m²K.`);
  else why.push(`Meets the dataset's schematic thermal target for zone ${p.id}: ${fmtU(a.whole_system_U_W_m2K)}, target ${parts.limit} W/m²K.`);
  // the card's orientation line: what the orientation rules did for this one
  let facing = null;
  if (side && r.orientWhy.length) facing = r.orientWhy.join(' ');
  if (!parts.opaque) {
    const where = opts.facing ? `${FACING_NAME[opts.facing]} walls` : 'the whole building (dataset default: south)';
    why.push(`For ${where} the dataset aims at SHGC ${parts.target}; this one gives ${parts.solar.toFixed(2)}${a.screen_solar_multiplier !== 1 ? ' with its screen' : ''}.`);
  } else if (p.thermal_zone < 3) {
    why.push(`Hot climate: the dataset ranks down sun-absorbing finishes; this finish absorbs ${Math.round(a.solar_absorptance * 100)}% of sunlight.`);
  }
  if (a.advantages) why.push(a.advantages);
  if (parts.moisture) caution.push('Moisture-sensitive materials in a humid or marine climate: needs a detailed moisture review (dataset rule).');
  if (opts.stories > 4 && a.layers.some(l => TIMBER_FRAME.includes(l.material_id) || l.parallel?.some(q => TIMBER_FRAME.includes(q.material_id)))) {
    caution.push(`Timber structure at ${opts.stories} stories: check allowable stories for the construction type (IBC Ch. 5).`);
  }
  caution.push(`Fire rating: ${a.fire_rating}.`);
  caution.push('Verify rain, condensation, fire and local code. Climate targets are heuristic, not IECC or ASHRAE limits.');
  const ref = side
    ? `Dataset score ${r.score}${r.adj ? ` ${r.adj > 0 ? '+' : '−'} ${Math.abs(r.adj)} for orientation` : ''} (BuildSkin dataset; orientation rules after ${BCI}, pp. 1.14–1.19)`
    : `Dataset score ${r.score} (BuildSkin synthetic dataset, data/Dataset)`;
  return { why, caution, facing, fit: r.climate_fit, ref };
}
