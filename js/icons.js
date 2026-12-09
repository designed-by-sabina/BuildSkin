// Material and assembly icons: simplified line drawings, one consistent stroke, drawn in currentColor
// so they read white on the blueprint blue and blue inside white windows. Each sits in a visible
// square (.ico).
//
// Every icon has a role ('material' or 'assembly') so a later animation can send materials to assemblies:
// the cover grid marks each square with data-icon and data-role.

// 48 × 48 drawing box. B = a shape filled with the square's own background, so shapes in front hide
// the lines behind them (stacked sheets, exploded layers).
const B = 'class="bgf"';
const dot = (x, y, r = 0.9) => `<circle cx="${x}" cy="${y}" r="${r}" class="inkf"/>`;
const tri = (x, y, s = 2.2, a = 0) => {
  const p = [0, 1, 2].map(i => {
    const t = a + (i * 2 * Math.PI) / 3;
    return `${(x + s * Math.cos(t)).toFixed(1)},${(y + s * Math.sin(t)).toFixed(1)}`;
  });
  return `<polygon points="${p.join(' ')}"/>`;
};
// oblique box: front face x,y,w,h and depth d (up and to the right)
const box = (x, y, w, h, d) =>
  `<path ${B} d="M${x} ${y}h${w}v${h}h${-w}z"/>` +
  `<path ${B} d="M${x} ${y}l${d} ${-d}h${w}l${-d} ${d}z"/>` +
  `<path ${B} d="M${x + w} ${y}l${d} ${-d}v${h}l${-d} ${d}z"/>`;
// batt insulation loops between two lines, from y0 to y1
const loops = (x0, x1, y0, y1, n) => {
  const step = (y1 - y0) / n;
  let d = `M${(x0 + x1) / 2} ${y0}`;
  for (let i = 0; i < n; i++) {
    const ya = y0 + i * step, yb = ya + step;
    const side = i % 2 ? x0 : x1;
    d += ` C${side} ${ya} ${side} ${yb} ${(x0 + x1) / 2} ${yb}`;
  }
  return `<path d="${d}"/>`;
};

export const ICONS = {
  // ---------- masonry, concrete, stone ----------
  brick: { label: 'Brick', role: 'material', svg:
    box(4, 22, 32, 16, 9) + [15, 24, 33].map(x => `<ellipse cx="${x - 1}" cy="17.5" rx="2.4" ry="1.4"/>`).join('') + '<path d="M36 26l9-9M36 30l9-9M36 34l9-9" stroke-width="0.6"/>' },
  bricks: { label: 'Brick wall', role: 'material', svg:
    '<rect x="6" y="10" width="36" height="28"/><path d="M6 17h36M6 24h36M6 31h36M18 10v7M30 10v7M12 17v7M24 17v7M36 17v7M18 24v7M30 24v7M12 31v7M24 31v7M36 31v7"/>' },
  cmu: { label: 'Concrete block', role: 'material', svg:
    box(6, 20, 30, 16, 7) + '<path d="M11 18.5l3-3h7l-3 3zM23 18.5l3-3h7l-3 3z"/><path d="M21 20v16"/><path d="M36 24l7-7M36 28l7-7M36 32l7-7" stroke-width="0.6"/>' },
  concrete: { label: 'Concrete', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/>' + tri(15, 15, 2.2, 0.3) + tri(29, 13, 1.8, 1.2) + tri(21, 27, 2.4, 2) + tri(33, 31, 2, 0.8) + tri(13, 34, 1.8, 1.6) +
    dot(23, 16) + dot(34, 22) + dot(16, 24) + dot(27, 35) + dot(20, 37) + dot(36, 15) },
  precast: { label: 'Precast panel', role: 'material', svg:
    '<rect x="8" y="6" width="32" height="36"/><path d="M24 6v36M8 24h32"/><path d="M12 10h8v10h-8zM28 28h8v10h-8z" stroke-dasharray="2 2"/>' },
  stone: { label: 'Stone', role: 'material', svg:
    '<rect x="6" y="8" width="36" height="32"/><path d="M6 18l12-1 10 2 14-1M6 29l9 1 13-2 14 1M18 8l1 9M30 8l-2 11M13 18l2 12M25 19l3 9M36 18l-1 11M20 30l1 10M33 29l-2 11"/>' },
  marble: { label: 'Marble', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M8 17c6-2 9 4 15 2s9-6 17-3M8 29c5 1 7-4 12-3s5 6 10 5 6-4 10-3M27 8c-1 5 3 7 1 11M16 40c0-4 4-5 3-10"/>' },
  stucco: { label: 'Stucco', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/>' +
    [[13, 13], [20, 12], [28, 14], [35, 12], [16, 19], [24, 20], [33, 19], [12, 25], [20, 26], [29, 26], [36, 27], [15, 32], [24, 33], [32, 33], [12, 37], [21, 38], [29, 38], [36, 36]].map(([x, y]) => dot(x, y, 0.8)).join('') },
  eifs: { label: 'EIFS', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M24 40l16-16"/><path d="M30 36v4M34 32v8M38 28v12M30 36h10M34 32h6M38 28h2" stroke-width="0.8"/><path d="M8 18h16M8 28h10" stroke-dasharray="1.5 2.5" stroke-width="1"/>' },
  // ---------- claddings ----------
  lap: { label: 'Lap siding', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M8 16h32M8 24h32M8 32h32"/><path d="M8 17.8h32M8 25.8h32M8 33.8h32" stroke-width="0.8"/>' },
  boards: { label: 'Board siding', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M16 8v32M24 8v32M32 8v32"/><path d="M14.5 8v32M17.5 8v32M30.5 8v32M33.5 8v32M22.5 8v32M25.5 8v32" stroke-width="0.8"/>' },
  shingle: { label: 'Shingles', role: 'material', svg:
    '<path d="M8 8h32v32H8zM8 18h32M8 28h32M8 38h32"/><path d="M16 8v10M27 8v10M36 8v10M12 18v10M22 18v10M31 18v10M17 28v10M26 28v10M35 28v10"/>' },
  plywood: { label: 'Plywood', role: 'material', svg:
    box(6, 12, 30, 28, 4) + '<path d="M37.3 10.7v28M38.7 9.3v28" stroke-width="0.7"/>' },
  osb: { label: 'OSB', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M12 13l6 2M22 11l5 4M31 12l6-1M13 21l4 5M21 20l7 1M32 18l3 6M11 31l7-2M22 27l2 6M29 30l7 2M14 36l5 1M25 37l6-2M35 26l2 5"/>' },
  panel: { label: 'Metal panel', role: 'material', svg:
    '<path d="M8 8h14.5v14.5H8zM25.5 8H40v14.5H25.5zM8 25.5h14.5V40H8zM25.5 25.5H40V40H25.5z"/><path d="M11 11l3 3" stroke-width="1"/>' },
  seam: { label: 'Standing seam metal', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M16 8v32M24 8v32M32 8v32"/><path d="M15 8v32M17 8v32M23 8v32M25 8v32M31 8v32M33 8v32" stroke-width="0.6"/>' },
  tile: { label: 'Tile', role: 'material', svg:
    '<path ' + B + ' d="M4 30l8-16h28l4 16z"/><path d="M4 30v4h40v-4"/>' + tri(14, 24, 1.6, 0.5) + tri(26, 19, 1.4, 1.4) + tri(33, 26, 1.6, 2.2) + tri(20, 28, 1.3, 0.2) + dot(30, 20, 0.7) + dot(18, 19, 0.7) + dot(38, 28, 0.7) },
  tiles: { label: 'Tiles', role: 'material', svg:
    '<path d="M6 38l4-15h12v15zM26 38V23h12l4 15zM10 21l3-11h9v11zM26 21V10h9l3 11z"/><path d="M6 40h16M26 40h16"/>' },
  wood: { label: 'Wood', role: 'material', svg:
    box(12, 10, 20, 32, 5) + '<path d="M17 42c0-8 4-10 3-18s2-10 1-14M25 42c0-6-3-9 0-15s1-11 2-17"/><ellipse cx="22" cy="27" rx="1.6" ry="3.4"/>' },
  plank: { label: 'Wood plank', role: 'material', svg:
    '<path ' + B + ' d="M4 36l28-26h12L16 36z"/><path ' + B + ' d="M4 36h12v4H4zM16 36l28-26v4L16 40z"/><path d="M13 32c6-4 12-10 21-17M19 32c5-4 11-9 17-14M24 27c2-3 6-3 5-6" stroke-width="0.9"/>' },
  // ---------- glass ----------
  glass: { label: 'Glass', role: 'material', svg:
    '<rect x="15" y="6" width="26" height="32"/><rect ' + B + ' x="8" y="11" width="26" height="32"/><path d="M8 11l7-5M34 11l7-5M34 43l7-5"/><path d="M20 33l9-11M24 35l7-8"/>' },
  channel: { label: 'Channel glass', role: 'material', svg:
    '<rect x="8" y="12" width="32" height="30"/><path d="M8 12V8h6v4M15 12V8h6v4M21 12V8h6v4M27 12V8h6v4M33 12V8h7v4" stroke-width="1"/><path d="M15 12v30M21 12v30M27 12v30M33 12v30"/><path d="M11 36l2-6M24 36l2-6" stroke-width="0.9"/>' },
  glassblock: { label: 'Glass block', role: 'material', svg:
    '<rect x="8" y="8" width="32" height="32"/><path d="M18.7 8v32M29.3 8v32M8 18.7h32M8 29.3h32"/><path d="M11 11h5v5h-5zM21.7 11h5v5h-5zM32.3 11h5v5h-5zM11 21.7h5v5h-5zM21.7 21.7h5v5h-5zM32.3 21.7h5v5h-5zM11 32.3h5v5h-5zM21.7 32.3h5v5h-5zM32.3 32.3h5v5h-5z" stroke-width="0.8"/>' },
  curtainwall: { label: 'Curtain wall', role: 'material', svg:
    '<rect x="8" y="6" width="32" height="36"/><path d="M23 6v36M25 6v36M8 18h32M8 30h32"/><path d="M12 15l6-6M29 27l7-7M13 39l6-6" stroke-width="0.9"/>' },
  // ---------- air, water ----------
  gap: { label: 'Air gap', role: 'material', svg:
    '<path d="M14 6v36M34 6v36"/><path d="M24 38V12M20 16l4-5 4 5"/><path d="M19 30c3-2 7-2 10 0" stroke-width="0.9"/>' },
  wrb: { label: 'Weather barrier', role: 'material', svg:
    '<path ' + B + ' d="M10 8h24c3 6-2 11 2 17s0 11 2 17H10z"/><path d="M10 16h22M10 26h24M10 36h25" stroke-dasharray="2 2.5" stroke-width="1"/>' },
  flashing: { label: 'Flashing', role: 'material', svg:
    '<path d="M14 6v26h24l4 6"/><path d="M10 6v30h26"/>' + dot(20, 40, 1.2) + dot(28, 40, 1.2) },
  tie: { label: 'Anchors and ties', role: 'material', svg:
    '<path d="M6 14h4v20H6z"/><path d="M10 24h6l3-5 4 10 4-10 4 10 3-5h8"/><path d="M38 19v10"/>' },
  // ---------- insulation ----------
  rigid: { label: 'Rigid insulation', role: 'material', svg:
    '<rect x="8" y="14" width="32" height="20"/><path d="M8 14l5.3 20 5.4-20 5.3 20 5.3-20 5.4 20 5.3-20"/>' },
  mineralwool: { label: 'Mineral wool board', role: 'material', svg:
    '<rect x="8" y="12" width="32" height="24"/><path d="M8 17c4-2 6 2 10 0s6 2 10 0 6 2 12 0M8 24c4-2 6 2 10 0s6 2 10 0 6 2 12 0M8 31c4-2 6 2 10 0s6 2 10 0 6 2 12 0" stroke-width="1"/>' },
  batt: { label: 'Batt insulation', role: 'material', svg:
    '<path d="M12 4v40M36 4v40"/>' + loops(12, 36, 6, 42, 6) },
  loosefill: { label: 'Loose fill', role: 'material', svg:
    '<path d="M10 8v32h28V8"/>' + [[15, 32], [20, 35], [26, 33], [32, 35], [17, 27], [24, 28], [31, 29], [14, 21], [21, 22], [28, 23], [34, 22], [18, 16], [25, 17], [31, 15]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.4 + (i % 3) * 0.5}"/>`).join('') },
  sprayfoam: { label: 'Spray foam', role: 'material', svg:
    '<path d="M10 40V20c4-4 8 2 12-2s8-6 12-2 4 2 4 2v22z"/>' + [[15, 27, 2.4], [23, 25, 1.6], [30, 28, 2.8], [18, 34, 2], [27, 35, 1.5], [34, 35, 1.4], [13, 36, 1]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('') },
  // ---------- boards, structure ----------
  gypsum: { label: 'Gypsum board', role: 'material', svg:
    box(8, 9, 26, 32, 4) + dot(12, 13) + dot(30, 13) + dot(12, 37) + dot(30, 37) + dot(12, 25) + dot(30, 25) },
  woodstud: { label: 'Wood framing', role: 'material', svg:
    '<path d="M6 6h36v4H6zM6 38h36v4H6z"/><path d="M8 10h3v28H8zM22.5 10h3v28h-3zM37 10h3v28h-3z"/><path d="M11 24h11.5M25.5 24H37" stroke-width="1"/>' },
  metalstud: { label: 'Metal stud', role: 'material', svg:
    '<path d="M36 6V4H22v30h14v-2"/><path ' + B + ' d="M28 12v-2H14v30h14v-2H17V12z"/><path d="M14 10l8-6M28 10l8-6M14 40l8-6M28 40l8-6M28 12l8-6M28 38l8-6"/>' },
  sip: { label: 'Structural insulated panel', role: 'material', svg:
    '<path d="M10 6h4v36h-4zM34 6h4v36h-4z"/><path d="M14 6l20 7.2L14 20.4l20 7.2L14 34.8l20 7.2" stroke-width="1"/>' },
  // ---------- assemblies ----------
  assembly: { label: 'Wall assembly', role: 'assembly', svg:
    [0, 1, 2, 3].map(i => `<path ${B} d="M${22 - i * 5} ${6 + i * 4}h${20}v${28}h-20z"/>`).join('') +
    '<path d="M7 23h20M7 30h20" stroke-width="0.8"/>' },
  section: { label: 'Wall section', role: 'assembly', svg:
    '<g transform="translate(4 0)"><path d="M6 6v36M10 6v36M15 6v36M28 6v36M32 6v36M34 6v36"/><path d="M6 13h4M6 20h4M6 27h4M6 34h4" stroke-width="0.9"/>' + loops(15, 28, 8, 40, 4) + '</g>' }, // centred
  veneer: { label: 'Brick veneer wall', role: 'assembly', svg:
    box(21, 4, 22, 26, 1.5) + // gypsum board
    [0, 9.5, 19].map(s => box(16 + s, 9, 3, 26, 3)).join('') + // studs
    box(11, 14, 22, 26, 1.5) + // sheathing
    box(6, 19, 22, 25, 3) + // brick
    (() => { // brick courses on the front face
      let d = '';
      const h = 25 / 6, w = 22 / 3;
      for (let k = 0; k < 6; k++) {
        const y = 19 + k * h;
        if (k) d += `M6 ${(y).toFixed(2)}h22`;
        for (let x = 6 + (k % 2 ? w / 2 : w); x < 27.9; x += w) d += `M${x.toFixed(2)} ${y.toFixed(2)}v${h.toFixed(2)}`;
      }
      return `<path d="${d}" stroke-width="0.8"/>`;
    })() },
};

// Material name -> icon id (first match wins). Covers every layer in data/catalog.json.
const RULES = [
  [/glass block/, 'glassblock'],
  [/channel glass/, 'channel'],
  [/curtain wall|storefront|window wall|perimeter frame/, 'curtainwall'],
  [/insulating glass|igu|glaz|spandrel glass|\bglass\b(?!.*(fiber|mat))/, 'glass'],
  [/spandrel/, 'mineralwool'],
  [/cmu|concrete masonry|concrete block/, 'cmu'],
  [/inner wythe/, 'bricks'],
  [/brick/, 'brick'],
  [/marble/, 'marble'],
  [/stone/, 'stone'],
  [/eifs/, 'eifs'],
  [/stucco|render|plaster/, 'stucco'],
  [/uhpc|precast/, 'precast'],
  [/concrete/, 'concrete'],
  [/fiber cement|fibre cement|vinyl|lap/, 'lap'],
  [/shingle/, 'shingle'],
  [/\bsip\b/, 'sip'],
  [/osb/, 'osb'],
  [/plywood/, 'plywood'],
  [/siding|board siding|cedar/, 'boards'],
  [/wood stud|lvl/, 'woodstud'],
  [/metal stud|steel stud|cold-formed/, 'metalstud'],
  [/stud/, 'woodstud'],
  [/copper|zinc|steel panel|standing seam/, 'seam'],
  [/acm|aluminum composite|aluminum plate|metal panel/, 'panel'],
  [/tile/, 'tile'],
  [/gypsum|gwb|drywall/, 'gypsum'],
  [/flashing|weep/, 'flashing'],
  [/mortar|anchor|tie|collar joint/, 'tie'],
  [/weather|wrb|building paper|felt|membrane|barrier/, 'wrb'],
  [/air ?space|cavity|furring|drainage|gap/, 'gap'],
  [/spray foam/, 'sprayfoam'],
  [/loose fill|cellulose|perlite in|vermiculite/, 'loosefill'],
  [/batt|cotton|wool batt|sheep/, 'batt'],
  [/mineral wool|glass fiber board|rock wool/, 'mineralwool'],
  [/rigid|xps|eps|polyiso|polystyrene|polyurethane|cork|perlite board|cellular glass|wood fiber/, 'rigid'],
  [/wood|timber|plank/, 'wood'],
];

export function iconIdFor(name) {
  const n = String(name ?? '').toLowerCase();
  for (const [re, id] of RULES) if (re.test(n)) return id;
  return 'assembly';
}

// ---------- Mini drawings ----------
// Each icon drawn as a small architectural detail sheet: the drawing, extension and dimension lines
// with tick marks, a leader to a label, and a detail number, in the manner of a blueprint detail.
// Dimensions are typical nominal sizes; where none is standard the sheet says N.T.S. (not to scale).
const DIMS = {
  brick: ['7 5/8"', '2 1/4"'],
  bricks: ['2\'-0"', '3 CRS = 8"'],
  cmu: ['15 5/8"', '7 5/8"'],
  gypsum: ['4\'-0"', '8\'-0"'],
  plywood: ['4\'-0"', '8\'-0"'],
  osb: ['4\'-0"', '4\'-0"'],
  metalstud: ['1 5/8"', '3 5/8"'],
  woodstud: ['16" O.C.', 'PLATE TO PLATE'],
  glassblock: ['3 @ 8"', '3 @ 8"'],
  lap: ['', '4 @ EXP.'],
};
// where the leader lands, in the 48-unit drawing box
const ANCHOR = { brick: [20, 29], cmu: [20, 28], section: [25, 20], assembly: [30, 20], plank: [26, 22], gap: [24, 24], tie: [22, 24] };
const ORDER_NO = Object.fromEntries(Object.keys(ICONS).map((k, i) => [k, i + 1]));
const T = (x, y, str, extra = '') => `<text x="${x}" y="${y}" ${extra}>${str}</text>`;

// Extents of each drawing in its 48-unit box [x0, y0, x1, y1], so dimensions land on the drawing
const BOX = {
  brick: [4, 13, 45, 38], bricks: [6, 10, 42, 38], cmu: [6, 13, 43, 36], precast: [8, 6, 40, 42], stone: [6, 8, 42, 40],
  plywood: [6, 8, 40, 40], tile: [4, 14, 44, 34], tiles: [6, 10, 42, 40], wood: [12, 5, 37, 42], plank: [4, 10, 44, 40],
  glass: [8, 6, 41, 43], channel: [8, 8, 40, 42], curtainwall: [8, 6, 40, 42], gap: [14, 6, 34, 42], wrb: [10, 8, 38, 42],
  flashing: [10, 6, 42, 41], tie: [6, 14, 42, 34], rigid: [8, 14, 40, 34], mineralwool: [8, 12, 40, 36], batt: [12, 4, 36, 44],
  loosefill: [10, 8, 38, 40], sprayfoam: [10, 16, 38, 40], gypsum: [8, 5, 38, 41], woodstud: [6, 6, 42, 42],
  metalstud: [14, 4, 36, 40], sip: [10, 6, 38, 42], assembly: [7, 6, 42, 46], veneer: [6, 2.5, 44.5, 44], section: [10, 6, 38, 42],
};

function sheet(id, ic, no) {
  const [bx0, by0, bx1, by1] = BOX[id] ?? [8, 8, 40, 40];
  const k = Math.min(64 / (bx1 - bx0), 64 / (by1 - by0), 2);
  const W = (bx1 - bx0) * k, H = (by1 - by0) * k;
  const x0 = 62 - W / 2, y0 = 54 - H / 2, x1 = x0 + W, y1 = y0 + H; // drawing extents on the sheet
  const ox = x0 - bx0 * k, oy = y0 - by0 * k;
  const [aw, ah] = ANCHOR[id] ?? [(bx0 + bx1) / 2, (by0 + by1) / 2];
  const ax = ox + aw * k, ay = oy + ah * k;
  const [dw, dh] = DIMS[id] ?? [];
  const f = v => v.toFixed(1);
  const tick = (x, y) => `<path d="M${f(x - 2)} ${f(y + 2)}l4 -4"/>`;
  const dy = y1 + 9, dx = x0 - 9; // dimension line positions
  const anno = [
    `<path d="M${f(x0)} ${f(y1 + 3)}V${f(dy + 3)}M${f(x1)} ${f(y1 + 3)}V${f(dy + 3)}M${f(x0 - 3)} ${f(y0)}H${f(dx - 3)}M${f(x0 - 3)} ${f(y1)}H${f(dx - 3)}"/>`,
    `<path d="M${f(x0 - 3)} ${f(dy)}H${f(x1 + 3)}M${f(dx)} ${f(y0 - 3)}V${f(y1 + 3)}"/>`,
    tick(x0, dy), tick(x1, dy), tick(dx, y0), tick(dx, y1),
    `<path d="M${f(ax)} ${f(ay)}L84 10H117"/><circle cx="${f(ax)}" cy="${f(ay)}" r="1.1" class="inkf"/>`,
    `<circle cx="9" cy="111" r="5.5"/>`,
  ].join('');
  const txt = [
    T(117, 8, ic.label.toUpperCase(), 'text-anchor="end"'),
    T(f((x0 + x1) / 2), f(dy + 7.5), dw || 'N.T.S.', 'text-anchor="middle"'),
    dh ? T(0, 0, dh, `text-anchor="middle" transform="translate(${f(dx - 2.5)} ${f((y0 + y1) / 2)}) rotate(-90)"`) : '',
    T(9, 113, String(no ?? ORDER_NO[id]), 'text-anchor="middle" class="dn"'),
  ].join('');
  return `<g class="anno">${anno}</g><g class="lbl">${txt}</g><g class="art" transform="translate(${f(ox)} ${f(oy)}) scale(${k.toFixed(3)})">${ic.svg}</g>`;
}

// Markup for an icon id. Default: the mini drawing sheet. { plain: true } gives the bare line icon
// (for small sizes such as table rows). size in CSS px; without it, CSS sets --ico.
export function iconSVG(id, { size = null, title = true, plain = false, no = null } = {}) {
  const ic = ICONS[id] ?? ICONS.assembly;
  const body = plain ? `<svg viewBox="0 0 48 48" aria-hidden="true">${ic.svg}</svg>` : `<svg class="sheet" viewBox="0 0 120 120" aria-hidden="true">${sheet(id, ic, no)}</svg>`;
  return `<span class="ico${plain ? ' plain' : ''}" data-icon="${id}" data-role="${ic.role}"${size ? ` style="--ico:${size}px"` : ''}${title ? ` title="${ic.label}"` : ''}>${body}</span>`;
}

export const iconFor = (name, opts) => iconSVG(iconIdFor(name), opts);
