# BuildSkin

BuildSkin tests schematic facade designs. You apply wall assemblies to surfaces of a building massing in 3D, and BuildSkin reports physical properties (thermal performance, shading, transparency) area-weighted across the facade, checked against LEED v4.1 and WELL targets. Results are assembly data × the area each assembly covers. Environmental impact (embodied carbon) and economic feasibility (labor/material cost) have places in the data model but are not calculated yet.

The aim is an assembly vocabulary that encourages envelope solutions that are both distinctive and efficient.

## Look

Blueprint style, two colors only: the cover blue `#043A7A` (RGB 4 58 122, from Cover.ai) and white. Pages are blue with white text and linework; previews, drawings and data panels are white with blue linework (window list near the end of `css/style.css` flips the color variables; 3D paper and ink colors in `js/palette.js`). The cover has no frames: just white line drawings on blue. Fira Sans throughout. Applied finishes on Apply & results are the exception to the two colors: they show the dataset's real finish colors and textures (see Dataset below), and so does the exterior layer of every exploded axon. Materials are mini detail drawings in `js/icons.js` (drawing, dimensions, leader, label, detail number; `iconFor(materialName)`, `{ plain: true }` for the bare line icon); every cover square carries `data-icon` and `data-role` (material or assembly) for the planned animation of materials flying into assemblies.

## Pages

| Page | File | What it does |
| --- | --- | --- |
| 1 Cover | `index.html` | Blueprint grid of 31 white line drawings of materials and assemblies, no frames or annotations (after Cover.ai), the Build Skin wordmark in row 3. No tab: the BuildSkin wordmark on every page links here |
| 2 Climate Zone | `climate.html` | After Sabina's sketch (Dec 8): Project Location on the left (type, then Enter or the search icon), the climate zone appears on the right once found, with its source. Clicking the zone goes on to Massing |
| 3 Massing | `massing.html` | Drop an `.obj` or `.3dm` (read in the browser with rhino3dm.js, `js/rhino-import.js`, same rules as `tools/3dm_to_obj.py`) or pick from the library (4 squares: 2 models, 2 placeholders). No units or up-axis options. Choosing one goes straight to Surfaces |
| 4 Surfaces | `skin.html` | The massing and its floors: Set floors per volume, floor count and heights, type your own floor. The preliminary wall assemblies step was removed (Dec 8, confusing) |
| 5 Assemblies | `suggest.html` | Up to three suggestions from the dataset for the site, per wall orientation (tabs for each compass direction the massing's walls face, by area, plus Whole building; model north = -Z). The dataset's score, plus orientation rules on each wall tab (Sabina, Dec 8; after Ching, BCI pp. 1.14–1.19): cold zones 5–8 put glazing on the sun side and insulation on the shade side, temperate zones 3–4 put windows on the sun side and shade east/west glass, hot zones 0–2 put glazing on the shade side, screened if on the sun side, none east/west. A one-line strategy per tab sits above the cards. The vocabulary and the custom builder open in their own windows. Anything can be added to the project selection (`buildskin:selection`) |
| 6 Vocabulary / custom builder | `build.html?view=vocab` / `?view=custom` | Opened as a window from Assemblies. Pick a type, suggestion, saved or library assembly and customize it slot by slot; ADD TO PROJECT SELECTION |
| 7 Apply & results | `calculator.html` | The massing again, with the selected assemblies on the right: apply wall by wall, by floor, by elevation or to all; mark existing to remain; glazing % per elevation draws windows (`buildskin:glazing:<massing>`); floor lines from Surfaces. Results in four tabs. Changes are kept in the browser as you go; Save project downloads everything (site, floors, glazing, selection, assignments) and Open loads it back; Export CSV and Export image |
| Assembly detail | `assembly.html?id=…` | Detail scale: exploded axon of one assembly, environmental impact, customizable insulation / exterior opacity (what-if, browser only), impact · cost · efficiency |

`floors.html` only redirects to Surfaces now. The window ratio is drawn only; the results still take WWR from the assemblies' own optical data.

## Run locally

Double-clicking an `.html` file won't work: the browser blocks the scripts and the massing library on `file://` pages. Instead, **double-click `start.bat`**. It starts a local server and opens http://localhost:8765/massing.html; keep its window open while you work. Or run this yourself:

```
python tools/serve.py 8765
```

then open http://localhost:8765. (`tools/serve.py` is `python -m http.server` with no-cache headers, so the browser always picks up edited scripts; with plain `http.server`, hard-refresh with Ctrl+Shift+R after an edit.) GitHub Pages works as-is (no build step; Three.js loads from a CDN).

## Data

### Assemblies: `data/assemblies.json`

The library currently has one assembly, from `Wall Assemblies/`: Revit **Basic Wall: Exterior - Brick on Mtl. Stud** (1'-1 7/8").

- Layers are stored exterior → interior with thickness, k, cp, density and emissivity, plus a note on where each value came from. Values with no source are `null` and marked TODO. Nothing is estimated.
- **The Revit R-54.02 (IFC U 0.105 W/m²K) is not usable for compliance.** The Revit material "Metal Stud Layer" has a steel physical asset but an **Air** thermal asset (k 0.0144). So Revit counts the 6" stud layer as about R-35 of still air, ignores the steel studs (no thermal bridging), and treats the 3" air gap as still-air conduction (about R-17). There is no insulation layer. The calculator marks this U with ⚠ until `effective.u_value` is filled from ASHRAE 90.1 Appendix A or thermalenvelope.ca.
- `cost` and `embodied_carbon` are placeholders only.
- `pattern` is for display only (modular brick running bond assumed).

Source priority: codes, standards and manufacturer data first (IECC 2024, IBC 2027 ch. 13–14, ASHRAE 90.1 / AEDG, USGBC LEED v4.1, WELL, thermalenvelope.ca). Use book tables (Allen & Rand, *Architectural Detailing* 3rd ed.) only when nothing else has the data, and cite book and table.

### Layer catalog and assembly types: `data/catalog.json`

Used by Suggest and Assemblies. `materials` are the layer choices per slot; `types` are the assembly types from McMorrough, *The Architecture Reference + Specification Book* (MCM, photos in `References/`), with layer details from Ching, *Building Construction Illustrated* (BCI, cited by figure number): wood stud, SIP, metal stud, composite, brick/CMU cavity, stone on CMU, double-wythe brick, exposed single-wythe CMU, UHPC, stucco, EIFS, curtain wall, storefront / window wall, channel glass, glass block. Each type lists only the slots it has, so glazed systems have no sheathing or cavity, masonry walls no sheathing, and so on.

- Thicknesses: MCM standard sizes (CMU, studs and gauges, IGU), the Revit wall, or `null` with a TODO. A `null` thickness is drawn with `draw_in` (display only) and never enters a calculation.
- R-values: AD3 Table 3-1 (insulation R/in) and AD3 Multiple Glazing fig. 1 (IGU). Hemp, wood fiber, cork, mineral wool board, cotton and wool have no sourced R yet. R shown in the app is nominal clear-field (no thermal bridging, framing factor or air films).
- Embodied carbon, transport and cost: not in the catalog yet. Each material has `origin` (biogenic, mineral, glass, petrochemical, metal) and `sourcing` (regional, specialty, or known `plants` with coordinates). The suggestion ranking uses these until EPD values are added per layer.
- Saved assemblies are kept in the browser (`buildskin:userAssemblies`) and merged into the calculator library as MY ASSEMBLIES.

### Dataset: `data/Dataset/` (Sabina's synthetic seed dataset), `js/dataset.js`

The source for finish colors and textures, layer colors, the assembly library and the suggestions. Read its own `README.md` and `VARIANT_ATLAS.md` for what the numbers are (synthetic, not product or code values).

- Library: the 115 assemblies in `data/Dataset/data/assemblies.json` are in the calculator library (RAINSCREEN, FRAMED, MASS WALLS, GLAZING & SCREENS), converted to IP in `js/assemblies.js` (U, R, heat capacity, GWP A1–A3, material and labor cost, SHGC, VT, fire rating text as given). Nothing is added to them.
- Finish look (`lookForLayers` / `lookFor`): the exterior layer's dataset finish (`finish_id`; for catalog and Revit assemblies the layer name is matched to a dataset material). By default the closest-colored façade variant of the same material from the variant atlas (linked to the assembly first), drawn with its realistic WebP tile at its real repeat size; the flat finish SVG when no variant exists. On Apply & results the selected assembly has an EXTERIOR FINISH menu with the atlas variants (`buildskin:finishVariants`, saved in the project file). Variants are visual only: they don't change the assembly's numbers.
- The massing (`js/finish.js`, `materialFor` in `js/calculator.js`) and the exploded axon (`js/axon.js`, exterior layer only; the rest stays the line drawing) use the same look.

### Suggestions: `js/suggest-engine.js`, `js/climate.js`

- Location and climate zone (`js/site.js`, on the Massing page). The address is found with OpenStreetMap Nominatim (Open-Meteo as a fallback). The IBC sends energy design to the IECC (IBC Section 1301.1.1), and the IECC assigns climate zones by county (IECC 2021/2024 Section C301.1, Table C301.1 and Figure C301.1, from ASHRAE 169). So for a US address the zone is looked up by county in `data/climate-zones-us.json`, made from the PNNL county data file that matches the 2021 IECC map (PNNL-33270, https://basc.pnnl.gov/guide-determining-climate-zone-county-data-files). Virginia's independent cities match by city name. If no county comes back, the state's most common zone is used and the page says to check the county.
- Outside the US (and for Puerto Rico and Kusilvak AK, which have no zone in the PNNL file) the zone is computed from 2014–2023 daily weather (ERA5 via Open-Meteo) with the ASHRAE 169 / IECC Table C301.3 definitions (HDD65, CDD50, dry and marine tests): a screening value. The zone can always be set by hand on the page.
- The ranking is the dataset's `recommend.mjs`, ported as is: score = 100 − 30 × thermal penalty (U over the zone's schematic target in `climate_profiles.json`) − 15 × solar penalty (opaque: absorptance in zones 0–2; glazing: SHGC distance from the orientation's target) − 15 for moisture-sensitive materials in A/C climates − 0.035 × GWP − 0.12 × material $/SF − 0.12 × labor $/SF. Existing-only and experimental assemblies are left out. Picks: best opaque (plus best clear and best filtered/translucent when Glazed systems is on), then different finishes.
- Orientation rules (`orientation()` in `js/suggest-engine.js`) add points to the dataset score and decide which glazed systems get a place on each wall side (cold: clear glass on the sun side, none elsewhere; temperate: clear glass on the sun side, screened/filtered east and west; hot: one clear glass on the shade side, screened on the sun side, none east and west). Opaque walls: insulation below the U target counts on cold and temperate shade sides, thermal mass on sun sides (cold, temperate, hot-dry), darker finishes on cold sun sides, light finishes on hot sunny sides. Each card says what moved it; the score line shows dataset score + orientation points. Whole building uses the dataset score only.
- Timber structure above 4 stories gets a caution (IBC Ch. 5); the dataset has no combustibility field, so nothing is filtered out.
- The custom builder and vocabulary windows still use the layer catalog (`data/catalog.json`); their drawings use the dataset's finish colors.

### Targets: `data/targets.json`

- **LEED v4.1 Optimize Energy Performance, envelope options.** The calculator computes walls-only UA (Σ U × A) against a baseline wall U. Choose a climate zone and enter the baseline U by hand until the ASHRAE 90.1-2016 table values are added. The option structure (25% / 50% UA, SHGC, infiltration) still needs checking against the USGBC rating system.
- **WELL: thermal comfort, daylight, views.** Listed with thresholds where known. None can be computed from envelope data alone yet.

### Massings: `Sample Massing/`

- `Townhouse` and `Apartment building (Fulton Houses)`: Rhino `.3dm` originals, converted to `.obj`, listed in `Sample Massing/manifest.json`.
- To convert another `.3dm`: `pip install rhino3dm`, then `python tools/3dm_to_obj.py "Sample Massing/<file>.3dm"`. The script uses the render meshes saved in the file, keeps the file's units, and converts Z-up to Y-up (Rhino +Y becomes north).
- Files uploaded on page 02 are stored in the browser (IndexedDB) only.

## Orientation

Massings are never rotated. North is Rhino +Y (OBJ −Z). A north arrow in model space shows it in every view, and wall orientations (N, NE, …) use the same convention.

## Massing OBJ guidelines

- Closed, planar faces; no interior/overlapping faces (they'd count as facade area).
- Each connected, coplanar face group becomes one paintable surface. Faces with a mostly vertical normal are walls; roofs and floors are excluded from facade area.

## Calculator controls

- Click a wall: apply the selected assembly · Shift+click: inspect · Alt+click: remove · Double-click: reset view
- APPLY TO ALL / CLEAR in the viewer corner
- Descriptive / Thermal & solar / Environmental impact / Economic tabs above the results table (metrics defined in `js/metrics.js`)
- CALCULATE refreshes the Total column · SAVE PROJECT stores assignments in the browser and downloads a `.json` · EXPORT downloads a per-surface `.csv` schedule
