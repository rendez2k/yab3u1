import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readZip} from '../zip.js';
import * as p from '../shared/project.js';
import {ConvertSession} from '../shared/convertSession.js';
const enc=new TextEncoder(),dec=new TextDecoder();
async function source(cfg) {
  const entries=await readZip(readFileSync(new URL('./five-colours.3mf',import.meta.url)));
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00'],filament_type:['PLA','PLA','PLA','PLA'],...cfg})));
  return p.readProject(entries);
}
test('incoming Snapmaker blends append virtual colours, skip tombstones and survive native roundtrip',async()=>{
  const definitions='1,2,0,1,50,0,g,w,m2,z0,xa0,xb0,d1,o0,u1;1,3,1,1,26,0,g,w,m2,z0,xa0,xb0,d0,o0,u2,cm0';
  const project=await source({mixed_filament_definitions:definitions,dithering_local_z_mode:'1'});
  assert.equal(project.colors.length,5);
  const out=p.convertProject(project,1,null,{target:'snapmaker',carrySettings:false});
  assert.equal(out.recipes.length,1);
  const cfg=JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)));
  assert.equal(cfg.filament_colour.length,4);
  assert.equal(cfg.mixed_filament_definitions,definitions);
  assert.equal(cfg.dithering_local_z_mode,'1');
  assert.equal(p.readProject(out.entries).mixtures.recipes.length,1);
});
test('incoming Bambu ingredients are separate from virtual slots across native and Snapmaker outputs',async()=>{
  const project=await source({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],filament_is_mixed:['0','0','0','0','1'],filament_mixed_components:['','','','','1,2'],filament_mixed_sublayer_ratios:['','','','','0.5,0.5'],enable_mixed_color_sublayer:'0'});
  for(const target of ['bambu','orca','snapmaker']) {
    const out=p.convertProject(project,1,null,{target});
    assert.equal(out.table.physical.length,4);
    assert.equal(out.recipes.length,1);
    const again=p.readProject(out.entries);
    assert.equal(again.colors.length,5);
    assert.deepEqual(again.mixtures.recipes[0].nativeParts,[{slot:1,percent:50},{slot:2,percent:50}]);
  }
  assert.throws(()=>p.convertProject(project,1,null,{target:'prusa'}),/Prusa 2.9/);
});
test('native part fuzzy-skin decisions are retained instead of omitted during blend import',async()=>{
  const project=await source({mixed_filament_definitions:'1,2,1,1,50'});
  const entries=new Map(project.entries);
  entries.set(p.SRC_BBL_MODEL,enc.encode(dec.decode(entries.get(p.SRC_BBL_MODEL)).replace(/(<part\b[^>]*>)/,'$1<metadata key="fuzzy_skin" value="external"/>')));
  const parsed=p.readProject(entries);
  assert.ok([...parsed.meta.values()].some(m=>m.parts.some(part=>part.settings?.fuzzy_skin==='external')));
  for(const target of ['snapmaker','bambu','orca']) {
    const out=p.convertProject(parsed,1,null,{target});
    assert.match(dec.decode(out.entries.get(p.SRC_BBL_MODEL)),/key="fuzzy_skin" value="external"/);
  }
});
test('native blend conversion refuses malformed ratios, nested mixtures and semantic edits',async()=>{
  const base={filament_is_mixed:['0','0','0','1'],filament_mixed_components:['','','','1,2'],filament_mixed_sublayer_ratios:['','','','0.5,0.5']};
  for(const bad of [{filament_mixed_sublayer_ratios:['','','','0.1,0.2']},{filament_mixed_components:['','','','1,4']}]) {
    const project=await source({...base,...bad});
    assert.throws(()=>p.convertProject(project,1,null,{target:'bambu'}),/blend/i);
  }
  const project=await source(base);
  assert.throws(()=>p.convertProject(project,1,null,{target:'bambu',mapping:{1:2}}),/blend/i);
});
test('all virtual-slot positions normalize ingredient indices without changing source entries',async()=>{
  for(let mixed=0;mixed<5;mixed++) {
    const physical=Array.from({length:5},(_,i)=>i+1).filter(id=>id!==mixed+1);
    const project=await source({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],
      filament_is_mixed:Array.from({length:5},(_,i)=>i===mixed?'1':'0'),
      filament_mixed_components:Array.from({length:5},(_,i)=>i===mixed?`${physical[0]},${physical[2]}`:''),
      filament_mixed_sublayer_ratios:Array.from({length:5},(_,i)=>i===mixed?'0.3333,0.6667':'')});
    const snapshot=new Map([...project.entries].map(([k,v])=>[k,v.slice()]));
    const out=p.convertProject(project,1,null,{target:'bambu',removeUnused:true});
    const cfg=JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)));
    assert.equal(cfg.filament_mixed_components[4],'1,3');
    assert.equal(cfg.filament_mixed_sublayer_ratios[4],'0.3333,0.6667');
    assert.equal(out.mapping[mixed+1],5);
    const again=p.readProject(out.entries);
    assert.deepEqual(p.analyse(again,1,null).used,[...new Set(p.analyse(project,1,null).used.map(id=>out.mapping[id]))].sort((a,b)=>a-b));
    for(const [key,value] of project.entries)assert.deepEqual(value,snapshot.get(key));
    assert.throws(()=>p.convertProject(project,1,null,{target:'snapmaker'}),/layer-pattern/);
  }
});
test('Bambu gradients retain their exact curve and flags within their native dialect',async()=>{
  const project=await source({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],
    filament_is_mixed:['0','0','0','0','1'],filament_mixed_components:['','','','','1,2'],filament_mixed_sublayer_ratios:['','','','','0.5,0.5'],
    filament_mixed_gradient:['0','0','0','0','1'],filament_mixed_gradient_per_part:['0','0','0','0','1'],
    filament_mixed_gradient_curve:['','','','','0,0.9,0,0|1,0.1,0,0'],filament_mixed_gradient_range:['','','','','0.9,0.1'],enable_mixed_color_sublayer:'1'});
  for(const target of ['bambu','orca']) {
    const out=p.convertProject(project,1,null,{target});
    const cfg=JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)));
    assert.equal(cfg.filament_mixed_gradient_curve[4],'0,0.9,0,0|1,0.1,0,0');
    assert.equal(cfg.filament_mixed_gradient_per_part[4],'1');
    assert.equal(cfg.enable_mixed_color_sublayer,'1');
  }
  assert.throws(()=>p.convertProject(project,1,null,{target:'snapmaker'}),/gradients/);
  assert.throws(()=>p.convertProject(project,1,null,{target:'prusa'}),/Prusa 2.9/);
});
test('three-ingredient native recipes keep exact component order and shares in Bambu/Orca',async()=>{
  const project=await source({filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],
    filament_is_mixed:['0','0','0','0','1'],filament_mixed_components:['','','','','3,1,4'],filament_mixed_sublayer_ratios:['','','','','0.25,0.35,0.40']});
  for(const target of ['bambu','orca']) {
    const out=p.convertProject(project,1,null,{target});
    const again=p.readProject(out.entries);
    assert.deepEqual(again.mixtures.recipes[0].nativeParts,[{slot:3,percent:25},{slot:1,percent:35},{slot:4,percent:40}]);
  }
  assert.throws(()=>p.convertProject(project,1,null,{target:'snapmaker'}),/layer-pattern/);
});
test('advanced Snapmaker rows survive unchanged and refuse a lossy cross-dialect export',async()=>{
  const definitions='1,2,1,1,50,0,g12,w50/50,m0,z2,xa0,xb0,d0,o0,u9,cm3,r1/0.8000/0.2000';
  const project=await source({mixed_filament_definitions:definitions});
  const out=p.convertProject(project,1,null,{target:'snapmaker'});
  assert.equal(JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT))).mixed_filament_definitions,definitions);
  assert.throws(()=>p.convertProject(project,1,null,{target:'bambu'}),/patterns, gradients/);
});
test('active or unknown Snapmaker global mixing controls cannot disappear across dialects',async()=>{
  for(const key of ['mixed_filament_gradient_mode','mixed_color_layer_height_a','dithering_z_step_size','mixed_future_mode']) {
    const project=await source({mixed_filament_definitions:'1,2,1,1,50',[key]:'1'});
    assert.throws(()=>p.convertProject(project,1,null,{target:'bambu'}),/patterns, gradients/);
    const out=p.convertProject(project,1,null,{target:'snapmaker'});
    assert.equal(JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)))[key],'1');
  }
  const project=await source({mixed_filament_definitions:'1,2,1,1,50',mixed_filament_region_collapse:'1'});
  const out=p.convertProject(project,1,null,{target:'bambu'});
  assert.ok(out.settings.notes.some(note=>note.includes('region-collapse policy is not transferred')));
});
test('converter counts physical inputs separately and keeps all recipe dependencies',async()=>{
  const project=await source({mixed_filament_definitions:'1,2,1,1,50'});
  const session=new ConvertSession(()=>{});
  session.state={colours:project.colors,types:project.types,nativeBlends:project.mixtures};
  session.assignmentMode='repaint';session.rules.repaint=Object.fromEntries(project.colors.map((_,i)=>[i+1,i+1]));
  assert.equal(session.capacityStatus().needed,4);
  assert.equal(session.capacityStatus().blocked,false);
  assert.equal(session.conversionPlan().physical.length,4);
  session.rules.repaint[5]=1;
  assert.equal(session.capacityStatus().blocked,true);
});
test('loading a blend file selects preservation mode before the converter plans capacity',async()=>{
  const project=await source({mixed_filament_definitions:'1,2,1,1,50'});
  const worker={dispose(){},async load(){return {meta:{kind:'snapmaker',title:'Native blend',colors:project.colors,types:project.types,warnings:[],nativeBlends:project.mixtures,plates:[{id:1,name:'Plate 1'}]},summary:{triangles:1,mixtures:project.mixtures.sources,nativeBlends:project.mixtures}};}};
  const session=new ConvertSession(()=>worker);
  await session.load({name:'native.3mf',arrayBuffer:async()=>new ArrayBuffer(8)});
  assert.equal(session.assignmentMode,'repaint');
  assert.equal(session.capacityStatus().blocked,false);
  assert.equal(session.conversionPlan().recipes.length,1);
  session.close();
});
