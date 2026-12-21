// Synthetic Dataset page (dataset.html): counts read from data/Dataset (js/dataset.js), so they
// follow the dataset if it changes. Groups below are by materiality.
import { DS, DS_ERRORS } from './dataset.js';
import { mountIntroHead } from './sketch-head.js';

mountIntroHead(document.getElementById('head'), 'dataset.html');

const { assemblies, materials, variants, profiles } = DS;
const fmt = n => n.toLocaleString('en-US');

// Wall systems, from the assembly names and visibility in assemblies.json
const SYSTEMS = [
  ['Ventilated rainscreens over CMU', a => /ventilated facade/i.test(a.name)],
  ['Timber-framed walls', a => /timber framed wall/i.test(a.name)],
  ['Mass walls, 0–200 mm exterior insulation', a => /exterior insulation/i.test(a.name)],
  ['Screens over glazing', a => /screen over/i.test(a.name)],
  ['Glazing', a => a.visibility !== 'opaque'],
  ['Other walls (historic brick, hempcrete, ICF, SIP)', () => true],
];
// Materials by family (ids in materials.json)
const MATERIAL_GROUPS = [
  ['Bio-based & recycled insulation', 'hemp straw woodfiber cork textile denim cellulose wool flax grass coir pet mycelium'],
  ['Mineral & foam insulation', 'foamglass mineral fiberglass perlite eps xps pir aerogel'],
  ['Brick & masonry', 'brick rebrick solidbrick clayblock cmu aac mortar'],
  ['Concrete', 'concrete lowconcrete'],
  ['Natural stone', 'limestone granite slate sandstone marble'],
  ['Terracotta & ceramics', 'terracotta porcelain'],
  ['Manufactured cladding', 'fiber cement gfrc hpl'],
  ['Metal', 'aluminum steel zinc copper steelstud'],
  ['Timber & bamboo', 'timber bamboo clt stud osb'],
  ['Earth & hempcrete', 'earth adobe hempcrete mud'],
  ['Plasters & boards', 'lime stucco gypsum'],
  ['Glass', 'glass lowiron pvglass'],
  ['Membranes', 'wrb'],
];

const sys = SYSTEMS.map(([name]) => [name, 0]);
for (const a of assemblies) sys[SYSTEMS.findIndex(([, test]) => test(a))][1]++;

const byId = new Map(materials.map(m => [m.id, m]));
const ids = s => s.replace('fiber cement', 'fiber_cement').split(' ').map(x => x.replace('_', ' '));
const matGroups = MATERIAL_GROUPS.map(([name, list]) => [name, ids(list).filter(id => byId.has(id)).map(id => byId.get(id).name)]);
const grouped = new Set(MATERIAL_GROUPS.flatMap(([, l]) => ids(l)));
const other = materials.filter(m => !grouped.has(m.id)).map(m => m.name);
if (other.length) matGroups.push(['Other', other]);

const families = new Map();
for (const v of variants) families.set(v.family, (families.get(v.family) ?? 0) + 1);

// Possible combinations: each façade finish variant with each of its candidate parent assemblies
const pairings = variants.reduce((n, v) => n + (v.parent_assembly_ids?.length ?? 0), 0);

const stat = (n, label) => `<li><b>${fmt(n)}</b><span>${label}</span></li>`;
const rows = list => list.map(([name, n]) => `<li><span>${name}</span><b>${fmt(n)}</b></li>`).join('');

document.getElementById('ds').innerHTML = DS_ERRORS.length
  ? `<p class="ds-err">The dataset could not be read (${DS_ERRORS.map(e => e.path).join(', ')}). Open the site through start.bat or a local server.</p>`
  : `
  <h1 class="sh-h ds-title">Synthetic Dataset</h1>
  <div class="ds-cols">
    <section>
      <h2 class="ds-h">Materials by family</h2>
      <ul class="ds-rows ds-mats">${matGroups.map(([name, names]) => `<li><span>${name}<small>${names.join(', ')}</small></span><b>${names.length}</b></li>`).join('')}</ul>
    </section>
    <section>
      <h2 class="ds-h">Assemblies by wall system</h2>
      <ul class="ds-rows">${rows(sys)}</ul>
    </section>
    <section>
      <h2 class="ds-h">Finish variants by material family</h2>
      <ul class="ds-rows">${rows([...families])}</ul>
    </section>
  </div>
  <ul class="ds-stats">
    ${stat(profiles.length, 'Climate profiles')}
    ${stat(materials.length, 'Materials')}
    ${stat(assemblies.length, 'Assemblies')}
    ${stat(variants.length, 'Façade finish variants')}
    ${stat(pairings, 'Possible assembly + finish combinations')}
  </ul>
`;
