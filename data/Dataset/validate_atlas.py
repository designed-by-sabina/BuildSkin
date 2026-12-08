from pathlib import Path
import json,csv,collections,xml.etree.ElementTree as ET
from PIL import Image
import numpy as np
p=Path(__file__).resolve().parent
data=p/'data'
rows=json.loads((data/'facade_variants.json').read_text())
a={x['id'] for x in json.loads((data/'assemblies.json').read_text())}
m={x['id'] for x in json.loads((data/'materials.json').read_text())}
src={x['id'] for x in json.loads((data/'sources.json').read_text())}
assert len(rows)==len({r['id'] for r in rows})==900
for r in rows:
 assert all(x in a for x in r['parent_assembly_ids'])
 assert r['material_id'] in m or r['material_id'] is None
 assert all(x in src for x in r['source_ids'])
 sv=ET.parse(p/r['massing_asset']).getroot()
 assert np.allclose([float(x) for x in sv.attrib['viewBox'].split()][2:],[r['repeat_width_mm'],r['repeat_height_mm']])
 ET.parse(p/r['axon_asset'])
 with Image.open(p/r['realistic_asset']) as im:
  assert im.size==(r['realistic_pixel_width'],r['realistic_pixel_height'])
  if r['visibility']=='filtered_view' and r['pattern'] in ['perforated','mesh','slats','lattice']:
   alpha=np.array(im.convert('RGBA'))[:,:,3]
   r['open_area_fraction']=round(float((255-alpha).mean()/255),3)
   r['open_area_basis']='approximate orthographic raster alpha; not angular or solar transmittance'
 r['exposed_surface_material_id']='lime' if 'Lime-rendered' in r['name'] else r['material_id']
 r['gwp_metric_status']='finish only; not full assembly'
 if r['family']=='Concrete':
  r['mix_specific_gwp_A1_A3_kgCO2e_m3']=None
  r['mix_specific_thermal_conductivity_W_mK']=None
  r['mix_specific_status']='verify project mix, strength, EPD and measured conductivity; generic material estimate is not mix-specific'
 if r['pattern']=='header' or r['pattern']=='flemish':
  r['unit_count_per_m2']=None
  r['installation_note']+=' Bond uses mixed or partial units; quantify actual units and cuts.'
 # No selection of historic single glazing for new construction without current code verification.
 if 'A111' in r['parent_assembly_ids']:r['parent_link_type']='historic monolithic reference; not a recommended new wall'
(data/'facade_variants.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
with (data/'facade_variants.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(dict.fromkeys(k for r in rows for k in r)));w.writeheader();w.writerows({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v for k,v in r.items()} for r in rows)
for kind in ['massing','realistic','axon']:assert len(list((p/'variants'/kind).glob('*')))==900
report={'variant_count':len(rows),'families':dict(collections.Counter(r['family'] for r in rows)),'assets':{'massing_svg':900,'realistic_webp':900,'axon_svg':900},'parent_assemblies_retained':len(a),'materials_retained':len(m),'variants_with_candidate_parent':sum(bool(r['parent_assembly_ids']) for r in rows),'variants_without_parent':sum(not r['parent_assembly_ids'] for r in rows),'checks':['all IDs unique','all material and assembly references resolve','asset filenames exist','all SVG XML parses','physical SVG viewBox matches record','all WEBP files readable and dimensionally consistent','all optical source IDs resolve'],'limits':'Structural details, climate compliance and product-specific data not validated.'}
(data/'atlas_validation.json').write_text(json.dumps(report,indent=2))
print(report)
