// Reviewed local-volume settings. Unlike optional global intent, these cannot
// be omitted: doing so changes the meaning of the control volume.
const aliases={wall_filament:'perimeter_extruder',sparse_infill_filament:'infill_extruder',solid_infill_filament:'solid_infill_extruder',fill_density:'sparse_infill_density',perimeters:'wall_loops',
  top_solid_layers:'top_shell_layers',bottom_solid_layers:'bottom_shell_layers',
  fill_pattern:'sparse_infill_pattern',top_fill_pattern:'top_surface_pattern',
  bottom_fill_pattern:'bottom_surface_pattern',solid_infill_pattern:'internal_solid_infill_pattern',
  infill_overlap:'infill_wall_overlap',infill_anchor:'sparse_infill_anchor',infill_anchor_max:'sparse_infill_anchor_max'};
const prusaNames=Object.fromEntries(Object.entries(aliases).map(([a,b])=>[b,a]));
const featureKeys=['perimeter_extruder','infill_extruder','solid_infill_extruder',
  'outer_wall_filament_id','inner_wall_filament_id','sparse_infill_filament_id',
  'internal_solid_filament_id','top_surface_filament_id','bottom_surface_filament_id'];
// Values exposed by PrusaSlicer 2.9.7 --help-fff. Its internal solid infill
// has no configurable pattern, unlike the Bambu-family setting.
const prusaSparsePatterns=new Set(['rectilinear','alignedrectilinear','grid','triangles','stars','cubic','line',
  'concentric','honeycomb','3dhoneycomb','gyroid','hilbertcurve','archimedeanchords','octagramspiral',
  'adaptivecubic','supportcubic','lightning','zigzag']);
const prusaSurfacePatterns=new Set(['rectilinear','monotonic','monotoniclines','alignedrectilinear',
  'concentric','hilbertcurve','archimedeanchords','octagramspiral']);
export function normaliseVolumeSettings(settings) {
  const out={};
  for(const [key,value] of Object.entries(settings || {})) {
    const name=key==='infill_overlap' && !String(value).endsWith('%') ? 'prusa_infill_overlap_mm' : aliases[key] || key;
    const normalised=['top_surface_pattern','bottom_surface_pattern','internal_solid_infill_pattern'].includes(name)
      && value==='monotoniclines' ? 'monotonicline' : value;
    if(name in out && String(out[name])!==String(normalised))throw Error(`Conflicting volume setting ${name}.`);
    out[name]=normalised;
  }
  return out;
}
export const modifierFilaments=settings=>[...new Set(featureKeys.map(key=>Number(settings?.[key])).filter(id=>Number.isInteger(id)&&id>0))];
export const isFeatureFilament=key=>featureKeys.includes(aliases[key] || key);

export function exportVolumeSettings(settings,target,remap=id=>id,options={}) {
  const nativeFork=target==='snapmaker' && options.nativeGradientFork===true;
  const out={};
  const put=(key,value)=>{
    if(key in out && String(out[key])!==String(value))throw Error(`Conflicting volume setting ${key}.`);
    out[key]=value;
  };
  for(const [key,value] of Object.entries(settings || {})) {
    if(isFeatureFilament(key)) {
      if(!nativeFork && !['prusa','orca'].includes(target) && Number(value)!==0)
        throw Error(`Feature-specific filament modifiers are supported only for PrusaSlicer and OrcaSlicer 2.5; ${target} cannot preserve ${key}.`);
      if(!nativeFork && !['prusa','orca'].includes(target))continue;
      const mapped=Number(value)===0 ? 0 : remap(Number(value));
      if(target==='orca') {
        const names={perimeter_extruder:['outer_wall_filament_id','inner_wall_filament_id'],
          infill_extruder:['sparse_infill_filament_id'],solid_infill_extruder:['internal_solid_filament_id','top_surface_filament_id','bottom_surface_filament_id']};
        for(const name of names[key] || [key])put(name,String(mapped));
      } else put(key,String(mapped));
      continue;
    }
    if(key==='prusa_infill_overlap_mm') {
      if(target!=='prusa')throw Error(`${target} cannot preserve absolute Prusa infill overlap without a line-width conversion.`);
      put('infill_overlap',value); continue;
    }
    if(target==='prusa' && key.endsWith('_pattern')) {
      const mapped=value==='monotonicline' ? 'monotoniclines' : value;
      const choices=key==='sparse_infill_pattern' ? prusaSparsePatterns
        : key==='internal_solid_infill_pattern' ? new Set(['rectilinear']) : prusaSurfacePatterns;
      if(!choices.has(mapped))throw Error(`PrusaSlicer cannot preserve ${key}=${value}. Choose a supported pattern in the source slicer.`);
      if(key!=='internal_solid_infill_pattern')put(prusaNames[key] || key,mapped);
      continue;
    }
    if(target==='prusa' && ['skin_infill_density','skeleton_infill_density'].includes(key)) {
      if(settings.sparse_infill_density===undefined || Number(String(value).replace('%',''))!==Number(String(settings.sparse_infill_density).replace('%','')))
        throw Error(`PrusaSlicer cannot preserve separate ${key}; match it to sparse infill density first.`);
      continue;
    }
    const name=target==='prusa' ? prusaNames[key] || key
      : target!=='bambu' && ['sparse_infill_anchor','sparse_infill_anchor_max'].includes(key) ? key.slice(7) : key;
    put(name,target==='prusa' && key==='infill_wall_overlap' && !String(value).endsWith('%') ? `${value}%` : value);
  }
  // Prusa and the native Snapmaker fork group both walls and all solid infill.
  if(target==='prusa' || nativeFork) {
    for(const [destination,keys] of [['perimeter_extruder',['outer_wall_filament_id','inner_wall_filament_id']],
      ['infill_extruder',['sparse_infill_filament_id']],['solid_infill_extruder',['internal_solid_filament_id','top_surface_filament_id','bottom_surface_filament_id']]]) {
      if(!keys.some(key=>key in out))continue;
      const values=keys.map(key=>Number(out[key] ?? 0));
      if(!values.every(v=>v===values[0]))throw Error(`${nativeFork?'Snapmaker':'PrusaSlicer'} cannot preserve different ${keys.join(', ')} values.`);
      if(destination in out && Number(out[destination])!==values[0])throw Error(`Conflicting volume setting ${destination}.`);
      out[destination]=String(values[0]); keys.forEach(key=>delete out[key]);
    }
  }
  if(nativeFork) {
    for(const [source,destination] of Object.entries({perimeter_extruder:'wall_filament',infill_extruder:'sparse_infill_filament',solid_infill_extruder:'solid_infill_filament'})) {
      if(source in out) {out[destination]=out[source];delete out[source];}
    }
  }
  return out;
}
