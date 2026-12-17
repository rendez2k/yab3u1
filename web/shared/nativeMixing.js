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
  const options={cap:0,gradient:null,curve:'',curveBounds:null,perPart:false};
  if(r.nativeParts.length===2&&(r.nativeParts[0].slot!==Number(tokens[0])||r.nativeParts[1].slot!==Number(tokens[1])
    ||Math.abs(r.percent-Number(tokens[tokens.length===4?3:4]))>1e-8))
    fail('the pair and grouped ingredient definitions disagree. Keep the source format.');
  for(const t of extra) {
    if(/^(?:0|g[1-9]*|w[\d/]*|m[02]|xa0|xb0|d0|o[01]|u\d+|cm[023])$/.test(t))continue;
    if(/^z\d+$/.test(t)){options.cap=Number(t.slice(1));continue;}
    if(t.startsWith('rc')){options.curve=t.slice(2).replaceAll(':',',');options.curveBounds=validateNativeCurve(options.curve);continue;}
    if(t==='rp0'||t==='rp1'){options.perPart=t==='rp1';continue;}
    const g=/^r1\/([\d.]+)\/([\d.]+)$/.exec(t);
    if(g) {
      const start=Number(g[1]),end=Number(g[2]);
      if(![start,end].every(n=>Number.isFinite(n)&&n>=.01&&n<=.99))
        fail('the Snapmaker gradient range is invalid or would be disabled by its slicer.');
      options.gradient={start,end};continue;
    }
    fail('Snapmaker explicit patterns, pointillism, offsets or unknown row controls have no exact cross-format representation.');
  }
  if(options.gradient&&Math.abs(options.gradient.start-options.gradient.end)<.05-1e-8&&!options.curve)
    fail('the Snapmaker gradient range would be disabled by its slicer.');
  if(options.gradient)Object.assign(options.gradient,{curve:options.curve,curveBounds:options.curveBounds,perPart:options.perPart});
  else if(options.curve||options.perPart)fail('inactive native curves need their source format.');
  if(options.gradient&&r.nativeParts.length!==2)fail('only two-ingredient linear gradients can cross formats.');
  return options;
}

function validateNativeCurve(curve) {
  const points=curve.split('|').map(p=>p.split(',').map(s=>s.trim()));
  const finite=s=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(Number(s));
  if(points.length<2||points.length>1024||points.some(p=>![2,4].includes(p.length)||!p.slice(0,2).every(finite)
    ||p.slice(2).some(s=>s!==''&&!/^nan$/i.test(s)&&!finite(s))))fail('invalid native gradient curve.');
  const x=points.map(p=>Math.max(0,Math.min(1,Number(p[0]))));
  if(new Set(x).size!==x.length)fail('native gradient anchors must have distinct heights.');
  const clamp=v=>Math.max(.1,Math.min(.9,v));
  const p=points.map((v,i)=>({x:x[i],y:clamp(Number(v[1])),incoming:finite(v[2]||'')?Number(v[2]):null,outgoing:finite(v[3]||'')?Number(v[3]):null})).sort((a,b)=>a.x-b.x);
  const d=p.slice(1).map((v,i)=>(v.y-p[i].y)/Math.max(1e-12,v.x-p[i].x));
  const m=p.map((_,i)=>i===0?d[0]:i===p.length-1?d.at(-1):.5*(d[i-1]+d[i]));
  for(let i=0;i<d.length;i++) {
    if(d[i]===0){m[i]=0;m[i+1]=0;continue;}
    const a=m[i]/d[i],b=m[i+1]/d[i],length=a*a+b*b;
    if(length>9){const scale=3/Math.sqrt(length);m[i]=scale*a*d[i];m[i+1]=scale*b*d[i];}
  }
  const values=p.map(p=>p.y);
  for(let i=1;i<p.length;i++) {
    const left=p[i-1],right=p[i],h=Math.max(1e-12,right.x-left.x);
    const l=left.outgoing??m[i-1],r=right.incoming??m[i];
    const a=2*left.y-2*right.y+h*(l+r),b=-3*left.y+3*right.y-h*(2*l+r),c=h*l;
    if(![a,b,c].every(Number.isFinite))fail('native gradient tangent arithmetic overflow.');
    const roots=[];
    // Normalize before solving the derivative so finite, steep tangents do
    // not overflow the quadratic discriminant and hide an interior extremum.
    const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c),1),da=3*(a/scale),db=2*(b/scale),dc=c/scale;
    if(da===0){if(db!==0)roots.push(-dc/db);}
    else {
      const discriminant=db*db-4*da*dc;
      if(discriminant>=0) {
        const q=-.5*(db+(db<0?-1:1)*Math.sqrt(discriminant));
        roots.push(q/da);if(q!==0)roots.push(dc/q);
      }
    }
    for(const u of roots)if(u>0&&u<1) {
      const value=((a*u+b)*u+c)*u+left.y;
      if(!Number.isFinite(value))fail('native gradient tangent arithmetic overflow.');
      values.push(clamp(value));
    }
  }
  return [Math.min(...values),Math.max(...values)];
}

function bambuGradient(r,nativeFork=false) {
  const f=r.nativeFields||{},curve=String(f.filament_mixed_gradient_curve||'').trim();
  const range=String(f.filament_mixed_gradient_range||'').trim();
  if(!on(f.filament_mixed_gradient)) {
    if(curve||range)fail('an inactive stored gradient curve/range cannot be preserved in Snapmaker output.');
    return null;
  }
  if(on(f.filament_mixed_gradient_per_part)&&!nativeFork)fail('per-part gradients cannot yet cross to Snapmaker.');
  if(r.nativeParts.length!==2)fail('only two-ingredient linear gradients can cross formats.');
  let endpoints=range?range.split(',').map(Number):[.1,.9];
  let curveBounds=null;
  if(curve&&nativeFork)curveBounds=validateNativeCurve(curve);
  else if(curve) {
    const points=curve.split('|').map(p=>p.split(',').map(Number));
    if(points.length!==2||points[0][0]!==0||points[1][0]!==1||points.some(p=>![2,4].includes(p.length)))
      fail('custom gradient curves need Bambu/Orca output; Snapmaker supports two linear endpoints.');
    const slope=points[1][1]-points[0][1];
    if(points.some(p=>p.length===4&&p.slice(2).some(n=>!Number.isFinite(n)||Math.abs(n-slope)>1e-8)))
      fail('nonlinear gradient tangents cannot cross to Snapmaker.');
    endpoints=points.map(p=>p[1]);
  }
  if(endpoints.length!==2||endpoints.some(n=>!Number.isFinite(n)||n<.01||n>.99)||!nativeFork&&Math.abs(endpoints[0]-endpoints[1])<.05-1e-8)
    fail('gradient endpoints must lie between 1% and 99% and differ by at least 5%.');
  return {start:endpoints[0],end:endpoints[1],...(nativeFork?{curveBounds,curve:curve||(Math.abs(endpoints[0]-endpoints[1])<.05?`0,${endpoints[0]}|1,${endpoints[1]}`:''),perPart:on(f.filament_mixed_gradient_per_part)}:{})};
}

export function translateNativeMixing(info,target,{nativeGradientFork=false}={}) {
  const physical=info.physicalIds.length;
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
      filament_mixed_gradient_per_part:[...list(physical,'0'),...rows.map(r=>r.gradient?.perPart?'1':'0')],
      filament_mixed_gradient_range:[...list(physical,''),...rows.map(r=>r.gradient?`${text(r.gradient.start)},${text(r.gradient.end)}`:'')],
      filament_mixed_gradient_curve:[...list(physical,''),...rows.map(r=>r.gradient?.curve||'')]};
    return {patch,subdivide:effective,gradients:rows.map(r=>r.gradient),
      bounds:effective?[Number(s.mixed_filament_height_lower_bound??.04),Number(s.mixed_filament_height_upper_bound??.16)]:null};
  }
  const gradients=info.recipes.map(r=>bambuGradient(r,nativeGradientFork===true)),subdivide=on(info.settings.enable_mixed_color_sublayer);
  if(gradients.some(Boolean)&&!subdivide)fail('Bambu/Orca gradient subdivision must be enabled before translating to Snapmaker.');
  const rows=info.recipes.map((r,i)=>{
    if(r.nativeParts.some(p=>Math.abs(p.percent-Math.round(p.percent))>1e-8))
      fail('this recipe needs a fractional layer-pattern translation that is not yet supported.');
    if(r.c&&!subdivide)fail('three-ingredient cross-format mixing requires subdivision.');
    const ids=r.nativeParts.map(p=>info.physicalIds.indexOf(p.slot)+1),weights=r.nativeParts.map(p=>Math.round(p.percent));
    if(ids.some(id=>id>9))fail('Snapmaker grouped components require physical slots 1..9.');
    const g=gradients[i];
    return `${ids[0]},${ids[1]},1,1,${weights[1]},0,g${r.c?ids.join(''):''},w${r.c?weights.join('/'):''},m${r.c||g?0:2},z0,xa0,xb0,d0,o0,u${i+1},cm${g?3:0}`
      +(g?`,r1/${text(g.start)}/${text(g.end)}`:'')
      +(g?.curve?`,rc${g.curve.split('|').map(p=>p.split(',').map(s=>s.trim()).join(':')).join('|')}`:'')
      +(g?.perPart?',rp1':'');
  });
  return {subdivide,gradients,patch:{mixed_filament_definitions:rows.join(';'),dithering_local_z_mode:subdivide?'1':'0',
    dithering_local_z_whole_objects:subdivide?'1':'0',dithering_local_z_infill:subdivide?'1':'0',dithering_local_z_direct_multicolor:'1',
    mixed_filament_height_lower_bound:'0.01',mixed_filament_height_upper_bound:'1'}};
}

export function gradientShares(g) {
  const [low,high]=g.curveBounds||[g.start,g.end];
  return [low,1-low,high,1-high];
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
    const g=translation.gradients[i],shares=g?gradientShares(g):r.nativeParts.map(p=>p.percent/100);
    if(shares.some(share=>h*share<low-1e-8||h*share>high+1e-8))
      fail('the destination layer height would exceed the source Local-Z sublayer bounds. Choose a compatible layer height.');
  }
}
