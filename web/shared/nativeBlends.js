// Incoming recipes remain distinct from physical reels. Unknown mixing controls
// travel only within their own dialect; cross-dialect conversion must be explicit.
import {norm} from './colour.js';
import {mixFdmHex} from './fdmMix.js';
import {recipeColour} from './blendRecipes.js';
import {translateNativeMixing,validateMixingHeight,gradientShares} from './nativeMixing.js';

const fail=message=>{throw Error(`Native blends: ${message}`);};
const on=value=>value===true || String(value)==='1';
const copy=value=>JSON.parse(JSON.stringify(value));
const mixKeys=key=>/^(mixed_|dithering_|enable_mixed_color_sublayer$|adaptive_layer_height$)/.test(key);
const arrayKeys=['filament_is_mixed','filament_mixed_components','filament_mixed_sublayer_ratios',
  'filament_mixed_gradient','filament_mixed_gradient_per_part','filament_mixed_gradient_range','filament_mixed_gradient_curve'];
function parts(slots,ratios,physical) {
  if(slots.length<2 || slots.length>3 || ratios.length!==slots.length || new Set(slots).size!==slots.length
    || slots.some(id=>!physical.includes(id)) || ratios.some(n=>!Number.isFinite(n)||n<=0||n>=1)
    || Math.abs(ratios.reduce((a,b)=>a+b,0)-1)>1e-8)fail('invalid ingredients or ratios; nested blends and more than three ingredients are not supported.');
  return slots.map((slot,i)=>({slot,percent:ratios[i]*100}));
}
function recipe(nativeParts,color,extra={}) {
  return {a:nativeParts[0].slot,b:nativeParts[1].slot,percent:nativeParts[1].percent,
    ...(nativeParts[2]?{c:nativeParts[2].slot,percentC:nativeParts[2].percent}:{}),
    nativeParts,nativeColor:norm(color),...extra};
}
export function readNativeBlends(cfg,spectrum,colours,types) {
  const sources=[],flags=cfg?.filament_is_mixed;
  if(Array.isArray(flags)&&flags.some(on))sources.push('filament_is_mixed');
  if(Array.isArray(cfg?.filament_mixed_components)&&cfg.filament_mixed_components.some(v=>String(v||'').trim()))sources.push('filament_mixed_components');
  const rows=String(cfg?.mixed_filament_definitions||'').split(';').filter(s=>s.trim());
  const active=rows.filter(row=>{const t=row.split(',').map(s=>s.trim());return Number(t[2])!==0 && !t.some(s=>/^d[1-9]\d*$/i.test(s));});
  if(active.length)sources.push('mixed_filament_definitions');
  if(spectrum?.virtual_extruders?.length)sources.push('virtual_extruders');
  const info={present:sources.length>0,sources,recipes:[],physicalIds:[],virtualIds:[],settings:{},adaptiveLayers:on(cfg?.adaptive_layer_height)};
  if(!info.present)return info;
  try {
    if([sources.includes('mixed_filament_definitions'),sources.includes('virtual_extruders'),sources.some(s=>s.startsWith('filament_'))].filter(Boolean).length!==1)
      fail('conflicting recipe dialects.');
    if(sources.includes('mixed_filament_definitions')) {
      info.requiresNativeGradientFork=active.some(row=>row.split(',').some(t=>/^r[cp]/.test(t.trim())));
      info.dialect='snapmaker';info.physicalIds=colours.map((_,i)=>i+1);
      info.settings=Object.fromEntries(Object.entries(cfg).filter(([key])=>mixKeys(key)).map(([k,v])=>[k,copy(v)]));
      info.recipes=active.map((row,index)=>{
        const t=row.split(',').map(s=>s.trim());
        const ids=t.find(s=>/^g[1-9]+$/i.test(s))?.slice(1).split('').map(Number);
        const weights=t.find(s=>/^w\d/i.test(s))?.slice(1).split('/').map(Number);
        const pair=[Number(t[0]),Number(t[1])],percent=Number(t[t.length===4?3:4]);
        const ingredients=ids&&weights ? parts(ids,weights.map(n=>n/100),info.physicalIds)
          : parts(pair,[1-percent/100,percent/100],info.physicalIds);
        const simple=t.length===4 || t.slice(5).every(s=>/^(?:0|g|w|m2|z0|xa0|xb0|d0|o[01]|u\d+|cm0)$/.test(s));
        const r=recipe(ingredients,null,{nativeSimple:simple,nativeRow:row});
        info.virtualIds.push(colours.length+index+1);return r;
      });
    } else if(sources.includes('virtual_extruders')) {
      info.dialect='prusa';
      info.physicalIds=spectrum.physical_extruders.map(e=>Number(e.id));
      info.virtualIds=spectrum.virtual_extruders.map(e=>Number(e.id));
      const all=[...info.physicalIds,...info.virtualIds];
      if(new Set(all).size!==all.length || all.some((id,i)=>id!==i+1))fail('Prusa extruder IDs must be unique and contiguous.');
      info.recipes=spectrum.virtual_extruders.map(e=>recipe(parts(e.components.map(c=>Number(c.extruder)),e.components.map(c=>Number(c.ratio)),info.physicalIds),e.color));
      // The spectrum metadata owns virtual slots even when a print config won palette selection.
      colours.splice(0,colours.length,...spectrum.physical_extruders.map(e=>norm(e.color)),...spectrum.virtual_extruders.map(e=>norm(e.color)));
      types.splice(0,types.length,...spectrum.physical_extruders.map(e=>e.type||'PLA'),...info.recipes.map(r=>spectrum.physical_extruders[r.a-1]?.type||'PLA'));
    } else {
      info.dialect='bambu';
      if(!Array.isArray(flags)||flags.length!==colours.length)fail('mixed flags must cover the palette.');
      if(flags.some(v=>![true,false,'0','1',0,1].includes(v)))fail('invalid mixed flag.');
      flags.forEach((v,i)=>(on(v)?info.virtualIds:info.physicalIds).push(i+1));
      for(const key of arrayKeys)if(cfg[key]!==undefined && (!Array.isArray(cfg[key])||cfg[key].length!==flags.length))fail(`${key} must cover the palette.`);
      if(Object.keys(cfg).some(key=>key.startsWith('filament_mixed_')&&!arrayKeys.includes(key)))fail('unknown mixed-filament options.');
      info.recipes=info.virtualIds.map(id=>{
        const ids=String(cfg.filament_mixed_components?.[id-1]||'').split(',').map(Number);
        const ratios=String(cfg.filament_mixed_sublayer_ratios?.[id-1]||'').split(',').map(Number);
        const raw=Object.fromEntries(arrayKeys.filter(k=>cfg[k]).map(k=>[k,cfg[k][id-1]]));
        return recipe(parts(ids,ratios,info.physicalIds),colours[id-1],{nativeFields:raw});
      });
      info.settings={enable_mixed_color_sublayer:cfg.enable_mixed_color_sublayer??'0'};
    }
    if(!info.physicalIds.length || info.physicalIds.some(id=>!norm(colours[id-1])))fail('missing physical filament colours.');
    // Snapmaker omits virtual colours from the physical palette arrays.
    if(info.dialect==='snapmaker')for(const r of info.recipes) {
      r.nativeColor=r.c?recipeColour(r,colours):mixFdmHex(colours[r.a-1],colours[r.b-1],r.percent);
      colours.push(r.nativeColor);types.push(types[r.a-1]||'PLA');
    }
  } catch(error) {info.problem=error.message;}
  return info;
}

export function nativeBlendPlan(project,options={}) {
  const info=project.mixtures||project.nativeBlends;
  if(info.problem)fail(info.problem);
  if(options.supportInterface || (options.assignmentMode && options.assignmentMode!=='repaint')
    || Object.entries(options.mapping||{}).some(([a,b])=>Number(a)!==Number(b)))
    fail('preserve incoming recipes without rearranging or merging slots. Edit blends in the source slicer first.');
  const {dialect,settings}=info,target=options.target||'snapmaker';
  if(target==='snapmaker'&&info.requiresNativeGradientFork&&!options.nativeGradientFork)
    fail('this project requires the Snapmaker Native Gradients fork. Select that fork explicitly.');
  if(target==='prusa')fail('Prusa 2.9 output cannot realize incoming native blends. Choose Bambu, Orca or Snapmaker output.');
  const translation=dialect==='snapmaker'&&target!=='snapmaker'||dialect==='bambu'&&target==='snapmaker'
    ? translateNativeMixing(info,target,options) : null;
  if(translation?.subdivide&&(info.adaptiveLayers||[...project.entries||[]].some(([name,bytes])=>/layer_heights_profile\.txt$/.test(name)&&bytes.length>0)
    ||[...project.layerFeatures?.ranges?.values()||[]].some(ranges=>ranges.some(r=>'layer_height' in r.options))))
    fail('variable layer-height profiles and ranges require source-format output for advanced mixing.');
  if(translation)translation.localHeights=[...project.meta?.values()||[]].flatMap(meta=>[meta,...meta.parts||[]])
    .map(entry=>entry.settings?.layer_height).filter(value=>value!==undefined).map(Number);
  const physical=info.physicalIds.map(id=>({color:project.colors[id-1],type:project.types[id-1]||'PLA',profile:options.filamentProfiles?.[id-1]||null}));
  if(target==='snapmaker' && physical.length>4)fail('Snapmaker output supports at most four physical reels.');
  const mapping=Object.fromEntries([...info.physicalIds,...info.virtualIds].map((id,i)=>[id,i+1]));
  const recipes=info.recipes.map(r=>({...copy(r),nativeParts:r.nativeParts.map(p=>({...p,slot:mapping[p.slot]})),
    a:mapping[r.a],b:mapping[r.b],...(r.c?{c:mapping[r.c]}:{})}));
  return {physical,mapping,recipes,slots:false,occupiedSlots:physical.map((_,i)=>i+1),
    subdivideMixLayer:translation?.subdivide ?? (dialect==='bambu'&&on(settings.enable_mixed_color_sublayer)),
    nativeBlends:translation?{...info,translation,requestedLayerHeight:options.layerHeight?.mode==='custom'?options.layerHeight.value:project.sourceSettings?.layer_height}:info};
}

export function applyIncomingBlendSettings(cfg,info,target) {
  if(info.translation) {
    if(info.translation.subdivide&&cfg.layer_height===undefined)cfg.layer_height=String(info.requestedLayerHeight||'');
    validateMixingHeight(info.translation,info.recipes,cfg);
    Object.assign(cfg,info.translation.patch);
    if(target==='snapmaker'&&info.translation.subdivide) {
      cfg.mixed_filament_height_upper_bound=String(cfg.layer_height);
      if(info.recipes.some((r,i)=>(info.translation.gradients[i]
        ? gradientShares(info.translation.gradients[i])
        :r.nativeParts.map(p=>p.percent/100)).some(v=>Number(cfg.layer_height)*v<.01-1e-8)))
        fail('Snapmaker cannot represent a requested sublayer thinner than 0.01 mm.');
    }
  }
  if(info.dialect==='snapmaker' && target==='snapmaker')Object.assign(cfg,copy(info.settings));
  if(info.dialect==='bambu' && ['bambu','orca'].includes(target)) {
    Object.assign(cfg,copy(info.settings));
    for(const key of arrayKeys)if(info.recipes.some(r=>key in (r.nativeFields||{}))) {
      const blank=['filament_is_mixed','filament_mixed_gradient','filament_mixed_gradient_per_part'].includes(key)?'0':'';
      cfg[key]=[...info.physicalIds.map(()=>blank),...info.recipes.map(r=>r.nativeFields[key]??blank)];
    }
    // Ingredient indices must follow physical-slot normalization.
    cfg.filament_mixed_components=[...info.physicalIds.map(()=>''),...info.recipes.map(r=>r.nativeParts.map(p=>info.physicalIds.indexOf(p.slot)+1).join(','))];
  }
  if(Array.isArray(cfg.different_settings_to_system))cfg.different_settings_to_system[0]=[...new Set([
    ...String(cfg.different_settings_to_system[0]||'').split(';').filter(Boolean),
    ...Object.keys(info.translation?.patch || (info.dialect===target || info.dialect==='bambu'&&target==='orca'?info.settings:{}))
  ])].join(';');
}
