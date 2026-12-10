// The "More info" dropdown of an assembly window, without quartile colors (Sabina, Dec 9: green /
// orange / red only mean something among the suggestions). Used by the Vocabulary page and
// Customize Assembly.
import { dsAssemblyById, materialById } from './dataset.js';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const matName = id => materialById.get(id)?.name ?? id;

const INFO_ROWS = [
  ['U-value', a => `U-${(a.whole_system_U_W_m2K / 5.678).toFixed(3)} · ${a.whole_system_U_W_m2K} W/m²K`],
  ['R-value', a => `R-${a.R_US}`],
  ['Embodied carbon', a => `${a.gwp_A1_A3_kgCO2e_m2} kg CO₂e/m²`],
  ['Material cost', a => `$${a.material_cost_USD_sf.toFixed(2)}/SF`],
  ['Labor cost', a => `$${a.labor_cost_USD_sf.toFixed(2)}/SF`],
  ['Total cost', a => `$${(a.material_cost_USD_sf + a.labor_cost_USD_sf).toFixed(2)}/SF`],
  ['Thickness', a => `${(Math.round(a.thickness_mm / 25.4 * 4) / 4)} in · ${a.thickness_mm} mm`],
];

export function infoHTML(a) {
  const d = a.ds ?? dsAssemblyById.get(a.id); // dataset values; Revit / saved assemblies have none
  const layers = (d?.layers ?? a.layers ?? []).map(l => (l.material_id ? matName(l.material_id) : l.name ?? (l.role === 'ventilated_cavity' ? 'ventilated cavity' : 'air space')));
  const layerLine = `<p class="sg-note">Layers, outside to inside: ${esc(layers.join(' · '))}</p>`;
  if (!d) return layerLine;
  return `<dl class="sg-nums">${INFO_ROWS.map(([label, text]) => `<div><dt>${esc(label)}</dt><dd>${esc(text(d))}</dd></div>`).join('')}</dl>
    ${layerLine}
    <p class="sg-note">Fire rating: ${esc(d.fire_rating)}${d.fire_test_standard ? ` (${esc(d.fire_test_standard.split(' or ')[0])})` : ''}. ${esc(d.id)}, synthetic dataset values.</p>`;
}
