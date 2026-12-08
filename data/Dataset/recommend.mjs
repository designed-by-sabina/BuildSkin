// Pure functions; load data JSON using your application's asset loader.
export function recommend(assemblies, profiles, {zone='4A', orientation='south', hemisphere='north', count=6, retrofit=false, experimental=false}={}) {
 const p=profiles.find(x=>x.id===zone); if(!p) throw Error('Unknown climate profile');
 const equator=orientation.toLowerCase()===(hemisphere==='north'?'south':'north');
 const target=equator?p.equator_SHGC_target:p.pole_SHGC_target;
 const ranked=assemblies.filter(a=>(retrofit||!a.existing_only)&&(experimental||a.availability!=='experimental')).map(a=>{
 const opaque=a.visibility==='opaque', limit=opaque?p.opaque_U_target:p.glazing_U_target;
 const solar=a.SHGC===null?null:a.SHGC*a.screen_solar_multiplier;
 const moisture=(p.moisture==='A'||p.moisture==='C')&&a.layers.some(l=>['earth','adobe','straw','hempcrete','mycelium'].includes(l.material_id));
 const thermalPenalty=Math.max(0,a.whole_system_U_W_m2K/limit-1);
 const solarPenalty=opaque?(p.thermal_zone<3?a.solar_absorptance*.6:0):Math.abs(solar-target)*3;
 const score=100-30*thermalPenalty-15*solarPenalty- (moisture?15:0)-a.gwp_A1_A3_kgCO2e_m2*.035-a.material_cost_USD_sf*.12-a.labor_cost_USD_sf*.12;
 return {...a,score:Math.round(score*10)/10,climate_fit:thermalPenalty>0?'below schematic thermal target':moisture?'conditional moisture review':'meets schematic thermal target; other checks pending',reasons:[`U ${a.whole_system_U_W_m2K} vs schematic target ${limit}`,opaque?'Opaque enclosure':`Effective solar proxy ${solar.toFixed(2)} vs target ${target}`,moisture?'Moisture-sensitive materials require detailed review':'Verify rain, condensation, fire and local code']};
 }).sort((a,b)=>b.score-a.score);
 const n=Math.max(3,Math.min(9,Math.floor(count))); const chosen=[]; const add=a=>{if(a&&!chosen.some(x=>x.id===a.id))chosen.push(a)};
 add(ranked.find(a=>a.visibility==='opaque'));add(ranked.find(a=>a.visibility==='clear'));add(ranked.find(a=>a.visibility==='filtered'||a.visibility==='translucent'));
 for(const a of ranked){if(chosen.length>=n)break;if(!chosen.some(x=>x.finish_id===a.finish_id&&x.visibility===a.visibility))add(a)}
 for(const a of ranked){if(chosen.length>=n)break;add(a)}return chosen;
}
export function recalculateOpaque(assembly, materials){
 if(assembly.visibility!=='opaque')throw Error('Glazing changes require optical/thermal system calculation');
 const map=new Map(materials.map(m=>[m.id,m]));let r=.17,mass=0,carbon=0,heat=0,cost=0,thickness=0;
 for(const l of assembly.layers){thickness+=l.thickness_mm;if(l.role==='ventilated_cavity'){r=.17;continue}const paths=l.parallel||[{material_id:l.material_id,fraction:1}];if(Math.abs(paths.reduce((s,p)=>s+p.fraction,0)-1)>1e-6)throw Error('Fractions must sum to one');let k=0;for(const p of paths){const m=map.get(p.material_id);if(!m)throw Error('Unknown material');const t=l.thickness_mm/1000,kg=t*m.density_kg_m3*p.fraction;k+=p.fraction*m.k_W_mK;mass+=kg;carbon+=kg*m.gwp_A1_A3_kgCO2e_kg;heat+=kg*m.cp_J_kgK;cost+=kg*m.material_cost_USD_kg;}r+=l.thickness_mm/1000/k;}
 const u=1.12/r;return {...assembly,whole_system_U_W_m2K:+u.toFixed(3),R_US:+(5.678/u).toFixed(2),R_SI:+(1/u).toFixed(3),mass_kg_m2:+mass.toFixed(1),heat_capacity_kJ_m2K:+(heat/1000).toFixed(1),gwp_A1_A3_kgCO2e_m2:+(carbon+assembly.accessory_gwp_allowance).toFixed(1),material_cost_USD_sf:+(cost/10.7639+assembly.accessory_gwp_allowance*.4).toFixed(2),thickness_mm:thickness,code_status:'unverified',assets_stale:true,fire_rating:'to be verified',fire_rating_status:'to_be_verified',fire_rating_min:null,fire_rating_estimate_hours:null,fire_rating_source_id:null,fire_rating_scope:'whole_assembly',fire_rating_basis:'Assembly modified; prior evidence and estimates invalidated. Verify exact revised construction.',exterior_fire_propagation_status:'to be verified; separate from hourly resistance',WRB_status:'to be verified',vapor_retarder_class:null,LEED_status:'not_evaluated',WELL_status:'not_evaluated',labor_cost_tier:null,material_cost_tier:null};
}
