import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readZip} from '../zip.js';
import * as p from '../shared/project.js';
const enc=new TextEncoder(),dec=new TextDecoder();
const config=out=>JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)));
const full={layer_height:'0.2',dithering_local_z_mode:'1',dithering_local_z_whole_objects:'1',dithering_local_z_infill:'1',dithering_local_z_direct_multicolor:'1'};
async function source(settings) {
  const entries=await readZip(readFileSync(new URL('./five-colours.3mf',import.meta.url)));
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00'],filament_type:['PLA','PLA','PLA','PLA'],...settings})));
  return p.readProject(entries);
}
const mixed={filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],filament_is_mixed:['0','0','0','0','1'],filament_mixed_components:['','','','','1,2'],filament_mixed_sublayer_ratios:['','','','','0.5,0.5']};
test('Snapmaker full-domain subdivision becomes native Bambu and Orca sublayers',async()=>{
  const project=await source({...full,mixed_filament_definitions:'1,2,1,1,26,0,g,w,m2,z0,xa0,xb0,d0,o0,u1,cm0'});
  const before=[...project.entries].map(([k,v])=>[k,v.slice()]);
  for(const target of ['bambu','orca']) {
    const cfg=config(p.convertProject(project,1,null,{target}));
    assert.equal(cfg.enable_mixed_color_sublayer,'1');
    assert.equal(cfg.layer_height,'0.2');
    assert.equal(cfg.filament_mixed_sublayer_ratios[4],'0.74,0.26');
  }
  assert.deepEqual([...project.entries],before);
  assert.throws(()=>p.convertProject(project,1,null,{target:'orca',layerHeight:{mode:'custom',value:.12}}),/height.*bounds/);
});
test('linear gradient endpoints and subdivision survive both directions',async()=>{
  const project=await source({...mixed,layer_height:'0.2',enable_mixed_color_sublayer:'1',filament_mixed_gradient:['0','0','0','0','1'],filament_mixed_gradient_range:['','','','','0.8,0.2'],filament_mixed_gradient_curve:['','','','','0,0.8|1,0.2']});
  const out=p.convertProject(project,1,null,{target:'snapmaker'}),cfg=config(out);
  assert.equal(cfg.dithering_local_z_mode,'1');
  assert.match(cfg.mixed_filament_definitions,/r1\/0.8\/0.2/);
  const back=config(p.convertProject(p.readProject(out.entries),1,null,{target:'orca'}));
  assert.equal(back.filament_mixed_gradient[4],'1');
  assert.equal(back.filament_mixed_gradient_range[4],'0.8,0.2');
  assert.equal(back.enable_mixed_color_sublayer,'1');
});
test('three-component subdivision keeps exact ingredient weights across formats',async()=>{
  const project=await source({...mixed,layer_height:'0.2',enable_mixed_color_sublayer:'1',filament_mixed_components:['','','','','3,1,4'],filament_mixed_sublayer_ratios:['','','','','0.25,0.35,0.4']});
  const out=p.convertProject(project,1,null,{target:'snapmaker'}),cfg=config(out);
  assert.match(cfg.mixed_filament_definitions,/g314,w25\/35\/40/);
  const again=p.readProject(out.entries),back=p.convertProject(again,1,null,{target:'bambu'});
  assert.deepEqual(p.readProject(back.entries).mixtures.recipes[0].nativeParts,project.mixtures.recipes[0].nativeParts);
});
test('unrepresentable advanced controls still fail instead of averaging their recipes',async()=>{
  for(const row of ['1,2,1,1,50,0,g12,w50/50,m0,z0,xa0,xb0,d0,o0,u1,cm1,1122','1,2,1,1,50,0,g,w,m2,z3,xa0,xb0,d0,o0,u1']) {
    const project=await source({...full,mixed_filament_definitions:row});
    assert.throws(()=>p.convertProject(project,1,null,{target:'orca'}),/patterns|cap/);
  }
  const project=await source({...full,dithering_local_z_mode:'0',mixed_filament_definitions:'1,2,1,1,50,0,g,w,m2,z0,xa0,xb0,d0,o0,u1;1,2,1,1,50,0,g,w,m0,z2,xa0,xb0,d0,o0,u2,cm3,r1/0.8/0.2'});
  assert.throws(()=>p.convertProject(project,1,null,{target:'bambu'}),/per-recipe subdivision/);
});
test('linear gradients retain direction for generated endpoints and reversed physical order',async()=>{
  for(const [start,end] of [[.8,.2],[.3,.7],[.65,.35]])for(const ids of ['1,2','3,1']) {
    const project=await source({...mixed,layer_height:'0.2',enable_mixed_color_sublayer:'1',filament_mixed_components:['','','','',ids],filament_mixed_gradient:['0','0','0','0','1'],filament_mixed_gradient_range:['','','','',`${start},${end}`]});
    const snap=p.convertProject(project,1,null,{target:'snapmaker'});
    const back=p.convertProject(p.readProject(snap.entries),1,null,{target:'orca'}),cfg=config(back);
    assert.equal(cfg.filament_mixed_components[4],ids);
    for(const [index,t] of [0,.25,.5,.75,1].entries()) {
      const [a,b]=cfg.filament_mixed_gradient_range[4].split(',').map(Number);
      assert.ok(Math.abs(a+(b-a)*t-(start+(end-start)*t))<1e-9,`sample ${index}`);
    }
  }
});
test('custom curves, per-part gradients, partial domains and variable layers remain explicit refusals',async()=>{
  for(const extra of [{filament_mixed_gradient_curve:['','','','','0,0.8|0.5,0.7|1,0.2']},
    {filament_mixed_gradient_curve:['','','','','0,0.8,0,0|1,0.2,0,0']},
    {filament_mixed_gradient_per_part:['0','0','0','0','1']}]) {
    const project=await source({...mixed,layer_height:'0.2',enable_mixed_color_sublayer:'1',filament_mixed_gradient:['0','0','0','0','1'],filament_mixed_gradient_range:['','','','','0.8,0.2'],...extra});
    assert.throws(()=>p.convertProject(project,1,null,{target:'snapmaker'}),/curves|tangents|per-part/);
  }
  const project=await source({...full,dithering_local_z_infill:'0',mixed_filament_definitions:'1,2,1,1,50'});
  assert.throws(()=>p.convertProject(project,1,null,{target:'orca'}),/Full domain/);
  const variable=await source({...full,mixed_filament_definitions:'1,2,1,1,50'});
  variable.entries.set('Metadata/layer_heights_profile.txt',enc.encode('object_id=1|0;0.2;2;0.1'));
  assert.throws(()=>p.convertProject(variable,1,null,{target:'orca'}),/variable layer-height/);
  const local=await source({...full,mixed_filament_definitions:'1,2,1,1,50'});
  [...local.meta.values()][0].settings={layer_height:'0.12'};
  assert.throws(()=>p.convertProject(local,1,null,{target:'orca'}),/object-specific layer heights/);
  const adaptive=await source({...mixed,enable_mixed_color_sublayer:'1',adaptive_layer_height:'1'});
  assert.throws(()=>p.convertProject(adaptive,1,null,{target:'snapmaker'}),/variable layer-height/);
});
