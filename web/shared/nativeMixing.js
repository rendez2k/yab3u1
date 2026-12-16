// Cross-dialect execution settings for native mixtures. Ratios stay exact;
// explicit sequences and custom gradient curves are never reduced to averages.
const fail=why=>{throw Error(`Native blends: ${why}`);};
const on=v=>{
  if(v===undefined||v===false||v===0||v==='0')return false;
  if(v===true||v===1||v==='1')return true;
  fail('invalid native mixing boolean.');
};
const zero=v=>v===undefined||v===false||v===0||typeof v==='string'&&v.trim()!==''&&Number(v)===0;
const list=(count,value)=>Array(count).fill(value);
const text=n=>String(Number(n.toFixed(10)));
const inert=new Set(['mixed_filament_height_lower_bound','mixed_filament_height_upper_bound',
  'mixed_filament_definitions','dithering_local_z_mode','dithering_local_z_whole_objects',
  'dithering_local_z_infill','dithering_local_z_direct_multicolor','dithering_step_painted_zones_only',
  'mixed_filament_region_collapse']);
const disabled=new Set(['mixed_color_layer_height_a','mixed_color_layer_height_b','mixed_filament_gradient_mode',
  'mixed_filament_advanced_dithering','dithering_z_step_size','adaptive_layer_height','mixed_filament_component_bias_enabled',
  'mixed_filament_pointillism_line_gap','mixed_filament_pointillism_pixel_size','mixed_filament_surface_indentation']);

function snapRow(r) {
  const tokens=r.nativeRow.split(',').map(s=>s.trim()),extra=tokens.slice(5);
  const options={cap:0,gradient:null};
  if(r.nativeParts.length===2&&(r.nativeParts[0].slot!==Number(tokens[0])||r.nativeParts[1].slot!==Number(tokens[1])
    ||Math.abs(r.percent-Number(tokens[tokens.length===4?3:4]))>1e-8))
    fail('the pair and grouped ingredient definitions disagree. Keep the source format.');
  for(const t of extra) {
    if(/^(?:0|g[1-9]*|w[\d/]*|m[02]|xa0|xb0|d0|o[01]|u\d+|cm[023])$/.test(t))continue;
    if(/^z\d+$/.test(t)){options.cap=Number(t.slice(1));continue;}
    const g=/^r1\/([\d.]+)\/([\d.]+)$/.exec(t);
    if(g) {
      const start=Number(g[1]),end=Number(g[2]);
      if(![start,end].every(n=>Number.isFinite(n)&&n>=.01&&n<=.99)||Math.abs(start-end)<.05-1e-8)
        fail('the Snapmaker gradient range is invalid or would be disabled by its slicer.');
      options.gradient={start,end};continue;
    }
    fail('Snapmaker explicit patterns, pointillism, offsets or unknown row controls have no exact cross-format representation.');
  }
  if(options.gradient&&r.nativeParts.length!==2)fail('only two-ingredient linear gradients can cross formats.');
  return options;
}

function bambuGradient(r) {
  const f=r.nativeFields||{},curve=String(f.filament_mixed_gradient_curve||'').trim();
  const range=String(f.filament_mixed_gradient_range||'').trim();
  if(!on(f.filament_mixed_gradient)) {
    if(curve||range)fail('an inactive stored gradient curve/range cannot be preserved in Snapmaker output.');
    return null;
  }
  if(on(f.filament_mixed_gradient_per_part))fail('per-part gradients cannot yet cross to Snapmaker.');
  if(r.nativeParts.length!==2)fail('only two-ingredient linear gradients can cross formats.');
  let endpoints=range?range.split(',').map(Number):[.1,.9];
  if(curve) {
    const points=curve.split('|').map(p=>p.split(',').map(Number));
    if(points.length!==2||points[0][0]!==0||points[1][0]!==1||points.some(p=>![2,4].includes(p.length)))
      fail('custom gradient curves need Bambu/Orca output; Snapmaker supports two linear endpoints.');
    const slope=points[1][1]-points[0][1];
    if(points.some(p=>p.length===4&&p.slice(2).some(n=>!Number.isFinite(n)||Math.abs(n-slope)>1e-8)))
      fail('nonlinear gradient tangents cannot cross to Snapmaker.');
    endpoints=points.map(p=>p[1]);
  }
  if(endpoints.length!==2||endpoints.some(n=>!Number.isFinite(n)||n<.01||n>.99)||Math.abs(endpoints[0]-endpoints[1])<.05-1e-8)
    fail('gradient endpoints must lie between 1% and 99% and differ by at least 5%.');
  return {start:endpoints[0],end:endpoints[1]};
}

export function translateNativeMixing(info,target) {
  const physical=info.physicalIds.length,total=physical+info.recipes.length;
  if(info.dialect==='snapmaker') {
    const s=info.settings;
    for(const [key,value] of Object.entries(s))if(!inert.has(key)&&!(disabled.has(key)&&zero(value)))
      fail(`Snapmaker patterns, gradients or local-Z control ${key} cannot be translated faithfully.`);
    const rows=info.recipes.map(snapRow),subdivide=on(s.dithering_local_z_mode);
    const gradients=rows.some(r=>r.gradient);
    if(gradients&&!subdivide&&rows.some(r=>!r.gradient))
      fail('mixed whole-layer and gradient-only subdivision needs per-recipe subdivision, which Bambu/Orca cannot encode.');
    const effective=subdivide||gradients;
    if(effective&&(!on(s.dithering_local_z_whole_objects)||!on(s.dithering_local_z_infill)))
      fail('cross-format subdivision requires Snapmaker Full domain and infill subdivision.');
    if(info.recipes.some((r,i)=>rows[i].cap!==0&&(!effective||rows[i].cap!==r.nativeParts.length)))
      fail('the per-row sublayer cap has no equivalent on this output.');
    if(info.recipes.some(r=>r.nativeParts.length===3)&&(!effective||!on(s.dithering_local_z_direct_multicolor)))
      fail('three-ingredient cross-format mixing requires direct multicolor subdivision.');
    const patch={enable_mixed_color_sublayer:effective?'1':'0',
      filament_mixed_gradient:[...list(physical,'0'),...rows.map(r=>r.gradient?'1':'0')],
      filament_mixed_gradient_per_part:list(total,'0'),
      filament_mixed_gradient_range:[...list(physical,''),...rows.map(r=>r.gradient?`${text(r.gradient.start)},${text(r.gradient.end)}`:'')],
      filament_mixed_gradient_curve:list(total,'')};
    return {patch,subdivide:effective,gradients:rows.map(r=>r.gradient),
      bounds:effective?[Number(s.mixed_filament_height_lower_bound??.04),Number(s.mixed_filament_height_upper_bound??.16)]:null};
  }
  const gradients=info.recipes.map(bambuGradient),subdivide=on(info.settings.enable_mixed_color_sublayer);
  if(gradients.some(Boolean)&&!subdivide)fail('Bambu/Orca gradient subdivision must be enabled before translating to Snapmaker.');
  const rows=info.recipes.map((r,i)=>{
    if(r.nativeParts.some(p=>Math.abs(p.percent-Math.round(p.percent))>1e-8))
      fail('this recipe needs a fractional layer-pattern translation that is not yet supported.');
    if(r.c&&!subdivide)fail('three-ingredient cross-format mixing requires subdivision.');
    const ids=r.nativeParts.map(p=>info.physicalIds.indexOf(p.slot)+1),weights=r.nativeParts.map(p=>Math.round(p.percent));
    if(ids.some(id=>id>9))fail('Snapmaker grouped components require physical slots 1..9.');
    const g=gradients[i];
    return `${ids[0]},${ids[1]},1,1,${weights[1]},0,g${r.c?ids.join(''):''},w${r.c?weights.join('/'):''},m${r.c||g?0:2},z0,xa0,xb0,d0,o0,u${i+1},cm${g?3:0}`
      +(g?`,r1/${text(g.start)}/${text(g.end)}`:'');
  });
  return {subdivide,gradients,patch:{mixed_filament_definitions:rows.join(';'),dithering_local_z_mode:subdivide?'1':'0',
    dithering_local_z_whole_objects:subdivide?'1':'0',dithering_local_z_infill:subdivide?'1':'0',dithering_local_z_direct_multicolor:'1',
    mixed_filament_height_lower_bound:'0.01',mixed_filament_height_upper_bound:'1'}};
}

export function validateMixingHeight(translation,recipes,cfg) {
  if(!translation?.subdivide)return;
  const h=Number(cfg.layer_height);
  if(!Number.isFinite(h)||h<=0)fail('subdivision needs a valid destination layer height.');
  if(translation.localHeights.some(value=>!Number.isFinite(value)||Math.abs(value-h)>1e-8))
    fail('object-specific layer heights must match the destination nominal height for cross-format subdivision.');
  if(!translation.bounds)return;
  const [low,high]=translation.bounds;
  if(!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<low)
    fail('subdivision needs valid destination layer height and source height bounds.');
  for(const [i,r] of recipes.entries()) {
    const g=translation.gradients[i],shares=g?[g.start,1-g.start,g.end,1-g.end]:r.nativeParts.map(p=>p.percent/100);
    if(shares.some(share=>h*share<low-1e-8||h*share>high+1e-8))
      fail('the destination layer height would exceed the source Local-Z sublayer bounds. Choose a compatible layer height.');
  }
}
