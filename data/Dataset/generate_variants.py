from pathlib import Path
import json,csv,math,random,html,collections
import numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parent
D=ROOT/'data'; OUT=ROOT/'variants'
for s in ['massing','realistic','axon']: (OUT/s).mkdir(parents=True,exist_ok=True)
A=json.loads((D/'assemblies.json').read_text()); M={m['id']:m for m in json.loads((D/'materials.json').read_text())}
byid={a['id']:a for a in A}
rows=[]
def hx(c): return tuple(int(c[i:i+2],16) for i in (1,3,5))
def tint(c,f): return '#'+''.join(f'{max(0,min(255,round(x*f))):02x}' for x in hx(c))
def rect(x,y,w,h,c): return ('rect',x,y,w,h,c)
def circle(x,y,r,c): return ('circle',x,y,r,c)
def add(family,material,name,color,kind,w,h,thick,parent,**kw):
    rows.append(dict(id=f'F{len(rows)+1:04}',family=family,material_id=material,name=name,color=color,pattern=kind,module_width_mm=w,module_height_mm=h,finish_thickness_mm=thick,parent_assembly_ids=parent,**kw))
def ids(n): return [f'A{i:03}' for i in n]
# Glass, optical values explicitly specimen-level, not interchangeable with full assembly.
glass=[
('Clear float','#b6d0d3','glass',.88,.82,'PILK-ATS116',6,111),
('Green iron-bearing tint','#82ab91','glass',.76,.61,'PILK-ATS116',6,111),
('Blue-green tint','#75aab3','glass',.75,.62,'PILK-ATS116',6,111),
('Bronze tint','#a28a72','glass',.51,.62,'PILK-ATS116',6,111),
('Gray tint','#92999f','glass',.44,.58,'PILK-ATS116',6,111),
('EverGreen tint','#5a9d7c','glass',.66,.53,'PILK-ATS116',6,111),
('Arctic blue tint','#629abc','glass',.53,.52,'PILK-ATS116',6,111),
('Supergray tint','#46535c','glass',.09,.36,'PILK-ATS116',6,111),
('SNX 62/27 clear','#9dbbbb','glass',.62,.26,'GUARD-SNX',25,99),
('SNX 62/27 low iron','#c0d8d6','glass',.63,.26,'GUARD-SNX',25,99),
('SNX 62/27 CrystalGray','#87979b','glass',.44,.21,'GUARD-SNX',25,99),
('SNX 62/27 gray','#6d7a85','glass',.31,.17,'GUARD-SNX',25,99),
('SNX 62/27 green','#7d9f90','glass',.52,.23,'GUARD-SNX',25,99),
('High solar gain triple low-E','#a7c7c7','glass',None,None,None,44,100),
('Solar control triple low-E','#789cae','glass',None,None,None,44,101),
('Ceramic frit dot glazing','#b5c9cc','frit',None,None,None,28,105),
('Translucent U-profile channel glass','#a7c8c1','channel',None,None,None,60,106),
('Modular translucent glass block','#a8c8c3','block',None,None,None,80,107),
('Semi-transparent photovoltaic glazing','#576e82','pv',None,None,None,30,109),
('Opaque ceramic enamel spandrel glass','#3b5054','spandrel',0,None,None,6,None)]
for name,c,k,v,s,src,t,p in glass:
    dims=([(232,3000),(262,3000),(331,3000),(232,4200),(262,4200),(331,4200)] if k=='channel' else [(100,100),(150,150),(190,190),(240,240),(190,90),(240,115)] if k=='block' else [(600,1200),(900,1800),(1200,2400),(1500,3000),(1800,3600),(2000,3600)])
    for w,h in dims:
        vis='opaque' if k=='spandrel' else 'diffuse' if k in ['channel','block'] else 'filtered_view' if k in ['frit','pv'] else 'clear_view'
        add('Glass','pvglass' if k=='pv' else 'lowiron' if 'low iron' in name or 'triple' in name else 'glass',name,c,k,w,h,t,ids([p]) if p else [],visibility=vis,glazing_VLT=v,glazing_SHGC=s,center_glass_U_W_m2K=1.35 if src=='GUARD-SNX' else None,optical_source_id=src,optical_scope='6 mm monolithic glass' if src=='PILK-ATS116' else '6/12.7/6 mm 90% argon IGU, coating surface 2; center glass' if src=='GUARD-SNX' else 'product-specific: to be verified',joint_mm=6 if k=='block' else 50 if k not in ['channel'] else 3)
# Masonry colors independent from conductivity.
palette=[('Chalk white','#e6dfcf',.25),('Cream','#d9c5a4',.35),('Buff','#c9aa7e',.45),('Ochre','#c79843',.50),('Orange','#c37647',.6),('Terracotta','#b36549',.65),('Red','#a34f3c',.55),('Burgundy','#76433d',.8),('Brown','#765645',.75),('Charcoal','#454648',.85)]
formats=[('US modular',203.2,67,92,['running','stack','third','flemish']),('Roman',305,54,90,['running','stack','quarter','soldier']),('Norman',305,67,92,['running','stack','third','header']),('Long-format',490,50,90,['running','stack','quarter','projected'])]
for col,c,sa in palette:
 for fmt,w,h,t,patterns in formats:
  for k in patterns:
   add('Brick & masonry','brick',f'{col} fired clay • {fmt} • {k}',c,k,w,h,t,ids(range(1,4)),solar_absorptance=sa,joint_mm=10,visibility='opaque',bond=k,solid_wall_alternatives=ids(range(91,95)),notes='Bond geometry is illustrative; solid loadbearing masonry needs engineered bonding and thickness.')
# Concrete mix choices; visual color/aggregate is separate from cement replacement.
mixes=[('Conventional Portland cement','concrete','#adaaa2',0,'Portland cement'),('25% slag replacement','lowconcrete','#abaeaa',25,'slag'),('50% slag replacement','lowconcrete','#c3c1b6',50,'slag'),('20% fly ash replacement','lowconcrete','#a29f98',20,'fly ash'),('35% fly ash replacement','lowconcrete','#92928e',35,'fly ash'),('Limestone calcined clay (LC3) concept','lowconcrete','#ad9a82',None,'calcined clay + limestone'),('White cement concrete','concrete','#e3e0d5',0,'white Portland cement'),('Iron oxide red pigment','concrete','#a56d59',0,'Portland cement + pigment'),('Black pigmented concrete','concrete','#555859',0,'Portland cement + pigment'),('Recycled aggregate concrete','concrete','#a6a39c',None,'recycled aggregate; binder unspecified')]
for name,m,c,scm,binder in mixes:
 for k in ['smooth','boardformed','aggregate','ribbed','bushhammer']:
  for w,h in [(1200,1200),(2400,3300)]:
   add('Concrete',m,f'{name} • {k} precast',c,k,w,h,120,ids([71,72] if m=='concrete' else [74,75]),scm_replacement_mass_pct=scm,binder_description=binder,joint_mm=15,notes='Precast finish concept; structural concrete parent is a different construction. Mix strength, EPD, anchorage and panel weight require project design.')
# 10 stones x 10 module configurations
stones=[('Ivory limestone','limestone','#d6cbb4'),('Golden limestone','limestone','#c9ad83'),('Gray granite','granite','#88898a'),('Pink granite','granite','#b3968c'),('Black granite','granite','#414548'),('Blue gray slate','slate','#57666d'),('Rust slate','slate','#8d6c55'),('Buff sandstone','sandstone','#c6ac81'),('White marble','marble','#e1ded8'),('Green marble','marble','#647f6c')]
stone_dims=[('stack',300,300),('running',600,300),('running',900,450),('ashlar',600,400),('ashlar',900,600),('stack',600,1200),('stack',900,1800),('stack',1200,2400),('ribbed',600,1200),('bushhammer',600,600)]
for n,m,c in stones:
 p=[a['id'] for a in A if a['layers'][0]['material_id']==m]
 for k,w,h in stone_dims:
  add('Natural stone',m,f'{n} • {k}',c,k,w,h,40 if w>=900 else 30,p,joint_mm=8,notes='Stone slab thickness/anchor design dependent on stone strength and panel size.')
metals=[('Natural anodized aluminum','aluminum','#b8bdc0'),('Bronze anodized aluminum','aluminum','#8d7562'),('White coated aluminum','aluminum','#e3e4df'),('Black coated aluminum','aluminum','#45494c'),('Galvanized steel','steel','#929da1'),('Weathering steel','steel','#995939'),('Brushed stainless steel','steel','#a4a8a9'),('Preweathered zinc','zinc','#7b858b'),('Bright copper','copper','#b97854'),('Patinated copper','copper','#659b88')]
metal_dims=[('stack',600,1200),('stack',1200,3000),('stack',1500,3600),('seam',430,3000),('seam',600,3000),('corrugated',750,3000),('corrugated',1000,1800),('perforated',600,1200),('perforated',1200,3000),('mesh',900,1800)]
for n,m,c in metals:
 for k,w,h in metal_dims:
  p=[a['id'] for a in A if a['layers'][0]['material_id']==m and a['id']<'A055']
  if k in ['perforated','mesh']: p=ids([114]) if m=='aluminum' else []
  add('Metal',m,f'{n} • {k}',c,k,w,h,2 if k in ['perforated','stack'] else 1,p,joint_mm=12,visibility='filtered_view' if k in ['perforated','mesh'] else 'opaque',open_area_fraction=0.30 if k=='perforated' else .50 if k=='mesh' else None,notes='Open screens require separate weather/thermal enclosure; optical openness is not SHGC.')
woods=[('Cedar','timber','#b48459'),('Larch','timber','#c19b62'),('Thermally modified wood','timber','#805a42'),('Charred wood','timber','#343331'),('Weathered gray wood','timber','#92938a'),('Acetylated wood','timber','#bc9467'),('Natural engineered bamboo','bamboo','#c5ab71'),('Dark engineered bamboo','bamboo','#886b42')]
wood_dims=[('boards',90,2400),('boards',140,3000),('boards',190,3600),('horizontal',1200,110),('horizontal',2400,145),('horizontal',3000,200),('shingle',180,300),('slats',120,3000),('slats',180,3000),('stack',1200,2400)]
for n,m,c in woods:
 for k,w,h in wood_dims:
  p=ids([113]) if k=='slats' and m=='bamboo' else [] if k=='slats' else ids(range(43,46)) if m=='timber' else ids(range(46,49))
  add('Timber & bamboo',m,f'{n} • {k}',c,k,w,h,22,p,joint_mm=8,visibility='filtered_view' if k=='slats' else 'opaque',open_area_fraction=.33 if k=='slats' else None)
ceramics=[('Natural red terracotta','terracotta','#b56248'),('Buff terracotta','terracotta','#c79c72'),('Dark terracotta','terracotta','#75594f'),('White glazed ceramic','terracotta','#dddcd3'),('Green glazed ceramic','terracotta','#668d7d'),('Blue glazed ceramic','terracotta','#527a97'),('Sand porcelain','porcelain','#c7b8a2'),('Graphite porcelain','porcelain','#545b5c')]
cer_dims=[('stack',300,300),('running',600,300),('stack',900,450),('stack',1200,600),('stack',600,1200),('stack',1200,2400),('ribbed',600,1200),('ribbed',900,1800),('horizontal',1200,250),('slats',160,1200)]
for n,m,c in ceramics:
 for k,w,h in cer_dims:
  p=ids([115]) if k=='slats' and m=='terracotta' else [] if k=='slats' else ids(range(22,25)) if m=='terracotta' else ids(range(52,55))
  add('Terracotta & ceramics',m,f'{n} • {k}',c,k,w,h,32 if m=='terracotta' else 12,p,joint_mm=8,visibility='filtered_view' if k=='slats' else 'opaque',open_area_fraction=.33 if k=='slats' else None)
earths=[('Rammed earth','earth','#b69a75',85),('Adobe block','adobe','#b58c63',88),('Compressed earth block','earth','#9f7756',85),('Lime-rendered hempcrete','hempcrete','#c6bba0',95),('Lime-rendered straw bale','straw','#e2d7be',68),('Mud plaster','mud','#a78668',None)]
for n,m,c,p in earths:
 for i in range(10):
  # Distinct pigments x formwork lifts or block modules; render finishing thickness is not structural thickness.
  cc=tint(c,[.86,.94,1,1.06,1.13][i%5]); k='strata' if n=='Rammed earth' else 'running' if 'block' in n.lower() else 'plaster'
  w,h=([(1200,300),(1800,450)] if k=='strata' else [(300,150),(400,200)] if k=='running' else [(1200,1200),(2400,2400)])[i//5]
  add('Earth & bio-based',m,f'{n} • tone {i%5+1} • '+('lift/module A' if i<5 else 'lift/module B'),cc,k,w,h,15 if k=='plaster' else None,ids([p]) if p else [],joint_mm=10 if k=='running' else 0,notes='For render, displayed module is only texture repeat, not a physical panel. Exposure, freeze-thaw, rain and fire protection require verification.')
manufactured=[('Fiber cement natural','fiber cement','#a9aaa4'),('Fiber cement colored','fiber cement','#657b7c'),('GFRC','gfrc','#bdbab0'),('HPL woodgrain','hpl','#a17b57'),('Expanded cork cladding','cork','#89684b'),('Mineral stucco','stucco','#ddd3bf')]
for n,m,c in manufactured:
 for i,(k,w,h) in enumerate([('stack',300,600),('stack',600,600),('stack',600,1200),('stack',900,1800),('stack',1200,2400),('stack',1200,3000),('running',600,300),('boards',200,2400),('horizontal',1200,200),('ribbed',600,1200)]):
  if m=='stucco': k='plaster'; c2=tint(c,.86+i*.03); w,h=1200,1200
  else:c2=c
  p=[a['id'] for a in A if a['layers'][0]['material_id']==m]
  add('Manufactured cladding',m,f'{n} • {k} {i+1}',c2,k,w,h,12 if m!='gfrc' else 25,p,joint_mm=0 if k=='plaster' else 8,notes='Product-specific dimensions and mounting to be verified.')
innov=[('Electrochromic glazing','glass','#668fa6','glass',108),('Vacuum insulated glazing','lowiron','#b5ced1','glass',104),('Reclaimed brick','rebrick','#a16c51','running',5),('Brick lattice screen','brick','#b36c51','lattice',112),('Building-integrated opaque PV','pvglass','#313c49','pv',None),('Translucent aerogel glazing','glass','#c5d9d6','channel',None),('Recycled plastic composite panel',None,'#637b72','stack',None),('Mycelium composite protected panel','mycelium','#c2ad89','stack',None)]
for n,m,c,k,p in innov:
 for w,h in ([(203,67),(305,67),(305,100),(400,100),(490,100)] if k in ['running','lattice'] else [(600,1200),(900,1800),(1200,2400),(1500,3000),(1800,3600)]):
  add('Innovative & adaptive',m,n,c,k,w,h,92 if k in ['running','lattice'] else 30,ids([p]) if p else [],joint_mm=10 if k in ['running','lattice','stack'] else 50,visibility='filtered_view' if k=='lattice' else 'diffuse' if k=='channel' else 'clear_view' if k=='glass' else 'opaque',availability='experimental' if m in ['mycelium',None] else 'product_specific',notes='Innovation concept: do not assume commercial availability, code compliance or validated performance.')
assert len(rows)==900, len(rows)
# Geometry (all coordinates in mm); repeat domain matches visual pattern.
def geometry(r):
 k=r['pattern']; w,h=r['module_width_mm'],r['module_height_mm']; c=r['color']; j=r.get('joint_mm',8); p=[]; bg='#bfb5a5' if r['family'] in ['Brick & masonry','Natural stone','Earth & bio-based','Innovative & adaptive'] else '#666767'
 if k in ['running','third','quarter','flemish','header','soldier','projected','lattice','shingle','ashlar']:
  if k=='soldier': w,h=h,w
  if k=='header': w=max(70,(w-j)/2+j)
  cycles={'running':2,'third':3,'quarter':4,'flemish':2,'header':2,'soldier':1,'projected':2,'lattice':2,'shingle':2,'ashlar':2}[k]
  W,H=w*(1.5 if k=='flemish' else 2 if k=='ashlar' else 1),h*cycles
  if k=='lattice': bg=None
  for iy in range(cycles):
   off=iy*w/({'third':3,'quarter':4}.get(k,2)) if k not in ['soldier','header'] else 0
   for ix in range(-2,4):
    x=ix*W+off
    if k=='flemish':
     p += [rect(x+j/2,iy*h+j/2,w-j,h-j,tint(c,1.03)),rect(x+w+j/2,iy*h+j/2,w/2-j,h-j,tint(c,.91))]
    elif k=='ashlar':
     for xx,ww in [(x,w*1.2),(x+w*1.2,w*.8)]:p.append(rect(xx+j/2,iy*h+j/2,ww-j,h-j,tint(c,1.04 if iy else .96)))
    else:
     ww=w-j-(w*.3 if k=='lattice' else 0)
     p.append(rect(x+j/2,iy*h+j/2,ww,h-j,tint(c,1+(.05 if (ix+iy)%2==0 else -.035))))
     if k=='projected' and iy%2==0:
      p.extend([rect(x+j/2,iy*h+j/2,ww,4,tint(c,1.18)),rect(x+j/2,iy*h+h-j/2-5,ww,5,tint(c,.64))])
  return W,H,bg,p
 if k=='plaster':return w,h,c,[]
 if k=='strata':
  return w,h,c,[rect(0,h*i/5,w,h/5,tint(c,[.9,1.04,.98,1.09,.95][i])) for i in range(5)]
 if k=='slats':return w,h,None,[rect(0,0,w*.67,h,c),rect(w*.62,0,w*.05,h,tint(c,.65))]
 if k=='mesh':
  W,H=60,60; return W,H,None,[('poly',[(0,0),(6,0),(60,54),(60,60),(54,60),(0,6)],c),('poly',[(54,0),(60,0),(60,6),(6,60),(0,60),(0,54)],c)]
 if k=='perforated':
  # 30% theoretical perforation area on 40-mm square pitch; holes clipped to panel interior.
  W,H=w,h; p=[rect(j/2,j/2,w-j,h-j,c)]; pitch=40; rad=pitch*math.sqrt(.30/math.pi)
  for yy in range(25,int(h-20),pitch):
   for xx in range(25,int(w-20),pitch):p.append(circle(xx,yy,rad,None))
  return W,H,None,p
 if k=='lattice':pass
 W,H=w,h
 if k in ['glass','frit','pv','spandrel','channel','block']:
  bg='#4e5a60' if k!='block' else '#c2c4b7'
  if k=='channel':p=[rect(j/2,0,w-j,h,c),rect(w*.1,0,w*.08,h,tint(c,1.18)),rect(w*.85,0,w*.08,h,tint(c,.78))]
  else:
   p=[rect(j/2,j/2,w-j,h-j,c)]
   if k=='glass':p += [rect(j/2+4,j/2+4,max(1,w-j-8),max(1,h*.025),tint(c,1.13))]
   if k=='block':p += [rect(w*.15,h*.15,w*.7,h*.7,tint(c,1.13)),rect(w*.3,h*.3,w*.4,h*.4,c)]
   if k=='frit':
    for y in range(60,int(h-40),100):
     for x in range(60,int(w-40),100):p.append(circle(x,y,27,'#e4e3dc'))
   if k=='pv':
    for y in range(60,int(h-80),165):
     for x in range(60,int(w-80),165):p.append(rect(x,y,137,137,'#273c50'))
  return W,H,bg,p
 p=[rect(j/2,j/2,w-j,h-j,c)]
 if k in ['seam','boards','horizontal']:p.extend([rect(j/2,j/2, max(2,w*.025),h-j,tint(c,.76))] if k!='horizontal' else [rect(j/2,h-j-4,w-j,4,tint(c,.74))])
 if k in ['ribbed','corrugated','boardformed']:
  step=75 if k=='ribbed' else 100 if k=='corrugated' else 150
  for x in range(int(j/2),int(w-j/2),step):
   if k=='boardformed':
    break
   p.append(rect(x,j/2,min(step*.20,w-j/2-x),h-j,tint(c,.72)));p.append(rect(x+step*.20,j/2,min(step*.12,max(0,w-j/2-x-step*.20)),h-j,tint(c,1.11)))
 if k=='boardformed':
  for y in range(150,int(h-j/2),150):p.append(rect(j/2,y,w-j,2,tint(c,.78)))
 if k=='aggregate' or k=='bushhammer':
  rng=random.Random(22)
  for _ in range(min(600,int(w*h/2800))):
   x=rng.uniform(j,w-j);y=rng.uniform(j,h-j);p.append(circle(x,y,rng.uniform(2,9),tint(c,rng.uniform(.73,1.2))))
 return W,H,bg,p
def svg_element(e):
 if e[0]=='rect':
  _,x,y,w,h,c=e;return f'<rect x="{x:g}" y="{y:g}" width="{max(0,w):g}" height="{max(0,h):g}" fill="{c or "black"}"'+(' data-hole="true"' if c is None else '')+'/>'
 if e[0]=='circle':
  _,x,y,r,c=e;return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" fill="{c or "black"}"'+(' data-hole="true"' if c is None else '')+'/>'
 return '<polygon points="'+' '.join(f'{x},{y}' for x,y in e[1])+f'" fill="{e[2]}"/>'
def content(W,H,bg,p):
 holes=[e for e in p if e[-1] is None]; solid=[e for e in p if e[-1] is not None]
 base=(f'<rect width="{W:g}" height="{H:g}" fill="{bg}"/>' if bg else '')+''.join(map(svg_element,solid))
 if holes:return f'<mask id="holes" maskUnits="userSpaceOnUse" x="0" y="0" width="{W:g}" height="{H:g}"><rect width="{W:g}" height="{H:g}" fill="white"/>'+''.join(map(svg_element,holes))+'</mask><g mask="url(#holes)">'+base+'</g>'
 return base
def raster(W,H,bg,p,r,px=512):
 # scale aspect exactly within one pixel, alpha preserved for open screens
 scale=px/max(W,H); ww=max(1,round(W*scale));hh=max(1,round(H*scale))
 im=Image.new('RGBA',(ww,hh),hx(bg)+(255,) if bg else (0,0,0,0)); d=ImageDraw.Draw(im)
 for e in p:
  c=e[-1]; f=hx(c)+(255,) if c else (0,0,0,0)
  if e[0]=='rect':
   _,x,y,w,h,_=e
   if w*scale>=.5 and h*scale>=.5:d.rectangle((round(x*scale),round(y*scale),max(round(x*scale),round((x+w)*scale)-1),max(round(y*scale),round((y+h)*scale)-1)),fill=f)
  elif e[0]=='circle':
   _,x,y,rad,_=e;d.ellipse(((x-rad)*scale,(y-rad)*scale,(x+rad)*scale,(y+rad)*scale),fill=f)
  else:d.polygon([(x*scale,y*scale) for x,y in e[1]],fill=f)
 ar=np.array(im).astype(float);rng=np.random.default_rng(int(r['id'][1:])); k=r['pattern'];fam=r['family']
 # Periodic microtexture / coarse grain, plus relief at color transitions. No baked cast-shadow direction assumptions for thermal data.
 y,x=np.mgrid[0:hh,0:ww]; noise=rng.normal(0,1,(hh,ww))
 wood=fam=='Timber & bamboo' or 'woodgrain' in r['name']
 glass=fam=='Glass' or k=='glass'
 amp=2.3 if glass else 3.5 if fam=='Metal' else 8 if wood else 6.5
 def periodic_noise(gx,gy):
  field=rng.normal(0,1,(gy,gx)); X=x/max(1,ww)*gx;Y=y/max(1,hh)*gy
  ix=X.astype(int);iy=Y.astype(int);fx=X-ix;fy=Y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy)
  return (field[iy%gy,ix%gx]*(1-fx)+field[iy%gy,(ix+1)%gx]*fx)*(1-fy)+(field[(iy+1)%gy,ix%gx]*(1-fx)+field[(iy+1)%gy,(ix+1)%gx]*fx)*fy
 low=periodic_noise(5,5)*1.1+periodic_noise(18,18)*.65+periodic_noise(50,50)*.30
 if fam=='Natural stone' and 'marble' not in r['name'].lower():low+=periodic_noise(80,80)*.8
 if 'Weathering steel' in r['name'] or 'Patinated copper' in r['name']:low*=2.5
 if wood:
  grain=np.sin((x/max(1,ww) if k!='horizontal' else y/max(1,hh))*2*np.pi*19+1.7*np.sin(y/max(1,hh)*2*np.pi*3));low+=grain*1.8
 if 'marble' in r['name'].lower():low-=3.0*np.exp(-((np.sin(2*np.pi*(x/max(1,ww)*2+y/max(1,hh))+periodic_noise(6,6)*.7))**2)*18)
 if glass:low+=2*np.sin(2*np.pi*(x/max(1,ww)+y/max(1,hh)))*2
 gray=ar[:,:,:3].mean(axis=2); edge=(gray-np.roll(gray,1,axis=0))*.10+(gray-np.roll(gray,1,axis=1))*.08
 ar[:,:,:3]=np.clip(ar[:,:,:3]+(noise*amp+low*amp*.6+edge)[:,:,None],0,255)
 return im,Image.fromarray(ar.astype('uint8'),'RGBA')
def axon(r,W,H,body):
 pids=r['parent_assembly_ids']; parent=byid[pids[0]] if pids else None
 layers=parent['layers'] if parent else []
 is_glass=r['family']=='Glass' or r['pattern']=='glass'
 # candidate wall diagram: first plane shows actual variant; backing from candidate only, no claim of compatibility.
 if is_glass and pids:
  layers=parent['layers']
 elif not layers: layers=[{'material_id':r['material_id'],'role':'finish','thickness_mm':r['finish_thickness_mm']}]
 if not layers:layers=[{'material_id':r['material_id'],'role':'finish','thickness_mm':None}]
 n=len(layers); step=148; CW=max(800,60+n*step); CH=435
 # pattern tiles physical mm, projected to 1200 x 1600 face; floor-scale panel drawn cropped rather than shrunk.
 defs=f'<defs><pattern id="finish" patternUnits="userSpaceOnUse" width="{W:g}" height="{H:g}" viewBox="0 0 {W:g} {H:g}">{body}</pattern></defs>'
 s=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CW} {CH}" font-family="Arial">{defs}<rect width="100%" height="100%" fill="#faf8f3"/><text x="24" y="29" font-size="16" font-weight="bold">{html.escape(r["id"]+" • "+r["name"])}</text><text x="24" y="49" font-size="11" fill="#635d53">EXTERIOR → INTERIOR | {"Candidate "+parent["id"] if parent else "Finish-only; backing to be verified"} | schematic, not construction detail</text>']
 # draw rightmost first so exterior layers can be read; 1600 x 1200 mm face
 for i in reversed(range(n)):
  layer=layers[i]; x=36+i*step;y=159+i*5
  role=layer['role']; m=M.get(layer['material_id'],{}); col=r['color'] if i==0 else m.get('color','#dad6cc');t=(layer['thickness_mm'] if is_glass and parent else r['finish_thickness_mm']) if i==0 else layer['thickness_mm'];dep=min(35,max(2,(t or 10)*.085))
  s.append(f'<g stroke="#575650" stroke-width=".8"><path d="M{x} {y}l118 -59 {dep} 5 -118 59Z" fill="{tint(col,1.13)}"/><path d="M{x+118} {y-59}l{dep} 5v156l-{dep} -5Z" fill="{tint(col,.72)}"/>')
  if i==0:s.append(f'<g transform="matrix(.09833 -.04917 0 .0975 {x} {y})"><rect width="1200" height="1600" fill="url(#finish)" stroke="#575650" stroke-width="8"/></g>')
  else:s.append(f'<path d="M{x} {y}l118 -59v156l-118 59Z" fill="{col}" opacity="{.45 if "cavity" in role else 1}"/>')
  if i!=0 and role=='insulation':
   for jj in range(5):s.append(f'<path d="M{x+jj*23} {y-jj*11.5}v156" stroke="{tint(col,.83)}" fill="none" stroke-dasharray="3 3"/>')
  s.append(f'</g><circle cx="{x+15}" cy="{y+18}" r="9" fill="#faf8f3" stroke="#666"/><text x="{x+15}" y="{y+22}" text-anchor="middle" font-size="10">{i+1}</text>')
 for i,layer in enumerate(layers):
  x=25+(i%3)*(CW-50)/3;y=345+(i//3)*25; m=M.get(layer['material_id'],{}); label='Variant exterior face' if i==0 else m.get('name',layer['role']); t=(layer['thickness_mm'] if is_glass and parent else r['finish_thickness_mm']) if i==0 else layer['thickness_mm']
  s.append(f'<text x="{x:g}" y="{y}" font-size="10">{i+1}. {html.escape(label[:30])} · {str(t)+" mm" if t is not None else "TBD"}</text>')
 s.append('</svg>');return ''.join(s)
def save_json(p,d):p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
def save_csv(p,rows):
 keys=list(dict.fromkeys(k for r in rows for k in r))
 with p.open('w',newline='') as f:
  wr=csv.DictWriter(f,fieldnames=keys);wr.writeheader();wr.writerows({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v for k,v in r.items()} for r in rows)
preview=[]
for i,r in enumerate(rows):
 r.setdefault('visibility','opaque');r.setdefault('joint_mm',8);r.setdefault('optical_source_id',None)
 r.setdefault('solar_absorptance',None);r['solar_reflectance']=round(1-r['solar_absorptance'],2) if r['solar_absorptance']!=None else None
 r['solar_property_quality']='synthetic color scenario; verify measured reflectance' if r['solar_absorptance']!=None else 'not established; RGB does not imply solar reflectance'
 r['fire_rating']='to be verified';r['fire_rating_estimate_hours']=None
 r['source_ids']=['SYN']+([r['optical_source_id']] if r['optical_source_id'] else [])
 r['availability']=r.get('availability','product_specific');r['recommendation_group']=r['family']+' / '+str(r['material_id'] or r['name'])+' / '+r['visibility']
 r['whole_system_metrics_status']='not computed for this variation; parent references are unmodified baseline values';r['technical_status']='concept / parent compatibility not established'; r['parent_link_type']='candidate reference only'
 p=byid[r['parent_assembly_ids'][0]] if r['parent_assembly_ids'] else None
 r['parent_reference_metrics']={k:p.get(k) for k in ['id','whole_system_U_W_m2K','R_US','R_SI','gwp_A1_A3_kgCO2e_m2','material_cost_tier','labor_cost_tier','fire_rating','advantages']} if p else None
 m=M.get(r['material_id'],{});t=r['finish_thickness_mm']
 # Only homogeneous opaque variants with nominal thickness can estimate material-only GWP; no glass IGU, screens, core substitution or proprietary products.
 r['finish_gwp_A1_A3_kgCO2e_m2']=round(t/1000*m['density_kg_m3']*m['gwp_A1_A3_kgCO2e_kg'],2) if t and m.get('density_kg_m3') and m.get('gwp_A1_A3_kgCO2e_kg') is not None and r['visibility']=='opaque' and r['family'] not in ['Glass','Innovative & adaptive'] and r['pattern']!='plaster' else None
 r['finish_gwp_basis']='nominal solid coverage × generic density × generic A1-A3 factor; excludes joints, fixings, backing and mix-specific EPD' if r['finish_gwp_A1_A3_kgCO2e_m2'] is not None else 'not established'
 r['unit_count_per_m2']=round(1e6/(r['module_width_mm']*r['module_height_mm']),3) if r['pattern'] not in ['plaster','strata','mesh'] else None
 r['grid_joint_m_per_m2']=round(1000/r['module_width_mm']+1000/r['module_height_mm'],3) if r['pattern'] in ['stack','glass','spandrel','pv','frit','block'] else None
 r['installation_note']='Large units reduce joint count but may require crane, heavier anchors and access; small units increase handling and joints. Labor cost not inferred from size alone.'
 W,H,bg,pieces=geometry(r)
 r['repeat_width_mm']=W;r['repeat_height_mm']=H
 body=content(W,H,bg,pieces); fid=r['id']
 for typ,ext in [('massing','svg'),('realistic','webp'),('axon','svg')]:r[typ+'_asset']=f'variants/{typ}/{fid}.{ext}'
 (ROOT/r['massing_asset']).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:g}mm" height="{H:g}mm" viewBox="0 0 {W:g} {H:g}" overflow="hidden">{body}</svg>')
 flat,real=raster(W,H,bg,pieces,r);real.save(ROOT/r['realistic_asset'],'WEBP',quality=85,method=2)
 r['realistic_pixel_width'],r['realistic_pixel_height']=real.size
 (ROOT/r['axon_asset']).write_text(axon(r,W,H,body))
 if i in [9,45,97,124,208,284,329,387,465,505,588,625,710,765,812,878]:preview.append((r,flat,real))
 if i%100==0:print(i,flush=True)
save_json(D/'facade_variants.json',rows);save_csv(D/'facade_variants.csv',rows)
# web catalog, local-only and loaded lazily; scale repeated tile using dimensions rather than stretching.
(ROOT/'gallery.html').write_text('''<!doctype html><meta charset="utf-8"><title>BuildSkin | finish atlas</title><style>
*{box-sizing:border-box}body{background:#f6f4ee;color:#282824;font:15px/1.4 system-ui;margin:32px}h1{font-weight:550;letter-spacing:-.04em;font-size:36px;margin:0}header{max-width:980px}select,input,button{font:inherit;padding:8px;border:1px solid #b5b0a5;background:white;border-radius:4px}#list{display:grid;grid-template-columns:repeat(auto-fill,minmax(350px,1fr));gap:16px;margin-top:22px}article{background:white;border:1px solid #d9d5ca;padding:12px}h3{font-size:15px;min-height:42px;margin:6px 0}.two{display:grid;grid-template-columns:1fr 1fr;gap:6px}.sample{height:146px;background-color:#e5e6e1;background-repeat:repeat;border:1px solid #d0cdc2}.caption{font-size:11px;color:#6b6961}.meta{font-size:12px}a{color:#4a655a}button{margin:12px 0}
</style><header><h1>BuildSkin / 900 façade variants</h1><p>Equal physical sample width: 3 m. Left = massing; right = procedural material approximation. Actual product color, surface and thermal properties need verification. Transparent/open screen areas shown against a neutral background.</p><select id="family"><option value="">All families</option></select> <input id="q" placeholder="Search materials, bonds, colors"> <span id="count"></span></header><div id="list"></div><button id="more">Show more</button><script src="gallery-data.js"></script><script>
let filtered=[],limit=60;const family=document.getElementById('family'),q=document.getElementById('q'),list=document.getElementById('list'),count=document.getElementById('count'),more=document.getElementById('more');for(const f of [...new Set(DATA.map(x=>x.family))]) family.add(new Option(f,f));
function render(reset){if(reset)limit=60;filtered=DATA.filter(x=>(!family.value||x.family===family.value)&&[x.name,x.pattern,x.id,x.family].join(' ').toLowerCase().includes(q.value.toLowerCase()));list.replaceChildren();count.textContent=filtered.length+' variants';for(const x of filtered.slice(0,limit)){const e=document.createElement('article');e.innerHTML='<div class="caption">'+x.id+' / '+x.family+'</div><h3></h3><div class="two"><div><div class="sample"></div><small>2D massing</small></div><div><div class="sample"></div><small>Textured</small></div></div><p class="meta">'+x.module_width_mm+' × '+x.module_height_mm+' mm module · '+x.visibility+'<br>Candidate assemblies: '+(x.parent_assembly_ids.join(', ')||'none verified')+'<br><a href="'+x.axon_asset+'" target="_blank">Color-matched exploded axon ↗</a></p>';e.querySelector('h3').textContent=x.name;list.append(e);const a=e.querySelectorAll('.sample');for(let i=0;i<2;i++){const el=a[i];const update=()=>{const px=el.clientWidth/3000;el.style.backgroundSize=(x.repeat_width_mm*px)+'px '+(x.repeat_height_mm*px)+'px';};el.style.backgroundImage='url("'+(i?x.realistic_asset:x.massing_asset)+'")';new ResizeObserver(update).observe(el);update();}}more.hidden=limit>=filtered.length;}family.onchange=q.oninput=()=>render(true);more.onclick=()=>{limit+=60;render(false)};render(true);
</script>''')
(ROOT/'gallery-data.js').write_text('const DATA='+json.dumps([{k:r[k] for k in ['id','name','family','pattern','module_width_mm','module_height_mm','repeat_width_mm','repeat_height_mm','visibility','parent_assembly_ids','axon_asset','massing_asset','realistic_asset']} for r in rows],ensure_ascii=False)+';')
# contact sheet of 16 pairs, all at equal physical crop width per family
fontpath='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'; boldpath='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
font=lambda n,b=False:ImageFont.truetype(boldpath if b else fontpath,n)
sheet=Image.new('RGB',(1520,1640),'#f4f0e8');d=ImageDraw.Draw(sheet);d.text((36,24),'BUILDSKIN / FINISH ATLAS',fill='#232521',font=font(34,True));d.text((36,73),'16 of 900 variants  •  2D massing / procedural material  •  equal 3 m sample width',fill='#54554b',font=font(18))
def tiled(im,r,wh):
 w,h=wh;tw=max(1,round(w*r['repeat_width_mm']/3000));th=max(1,round(tw*r['repeat_height_mm']/r['repeat_width_mm']));tile=im.resize((tw,th),Image.Resampling.LANCZOS);base=Image.new('RGBA',wh,(207,211,205,255))
 for y in range(0,h,th):
  for x in range(0,w,tw):base.alpha_composite(tile,(x,y))
 return base.convert('RGB')
for i,(r,flat,real) in enumerate(preview):
 x=36+(i%2)*744;y=122+(i//2)*184
 d.text((x,y),r['id']+' / '+r['family'],fill='#5d5e53',font=font(13,True));d.text((x,y+21),r['name'][:72],fill='#222520',font=font(15))
 for j,im in enumerate([flat,real]):sheet.paste(tiled(im,r,(350,111)),(x+j*359,y+46));d.text((x+j*359,y+159),'2D MASSING' if j==0 else 'TEXTURED',fill='#5b5b50',font=font(11))
sheet.save(ROOT/'finish-atlas-preview.png')
print(collections.Counter(r['family'] for r in rows))
