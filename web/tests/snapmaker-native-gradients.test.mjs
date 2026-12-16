import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readZip} from '../zip.js';
import * as p from '../shared/project.js';
import {ConvertSession} from '../shared/convertSession.js';

const enc=new TextEncoder(),dec=new TextDecoder();
const cfg=out=>JSON.parse(dec.decode(out.entries.get(p.SRC_BBL_PROJECT)));
async function source() {
  const entries=await readZip(readFileSync(new URL('./five-colours.3mf',import.meta.url)));
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify({
    filament_colour:['#FFFFFF','#000000','#FF0000','#00FF00','#808080'],filament_type:Array(5).fill('PLA'),
    filament_is_mixed:['0','0','0','0','1'],filament_mixed_components:['','','','','1,2'],
    filament_mixed_sublayer_ratios:['','','','','0.5,0.5'],layer_height:'0.2',enable_mixed_color_sublayer:'1',
    filament_mixed_gradient:['0','0','0','0','1'],filament_mixed_gradient_per_part:['0','0','0','0','1'],
    filament_mixed_gradient_range:['','','','','0.8,0.2'],
    filament_mixed_gradient_curve:['','','','','0,0.8,0,0|0.4,0.35,0,0|1,0.2,0,0']
  })));
  return p.readProject(entries);
}

test('native Snapmaker gradients require an explicit fork selection and retain controls',async()=>{
  const project=await source(),before=[...project.entries].map(([k,v])=>[k,v.slice()]);
  assert.throws(()=>p.convertProject(project,1,null,{target:'snapmaker'}),/per-part/);
  const result=p.convertProject(project,1,null,{target:'snapmaker',nativeGradientFork:true});
  assert.match(cfg(result).mixed_filament_definitions,/,rc0:0.8:0:0\|0.4:0.35:0:0\|1:0.2:0:0,rp1/);
  assert.equal(cfg(result).version,'2.5.0.0');
  assert.match(dec.decode(result.entries.get('3D/3dmodel.model')),/Snapmaker_Orca-2.5.0-native-gradients.1/);
  const restored=p.readProject(result.entries);
  assert.throws(()=>p.convertProject(restored,1,null,{target:'snapmaker'}),/fork/);
  for(const target of ['bambu','orca']) {
    const back=cfg(p.convertProject(restored,1,null,{target}));
    assert.equal(back.filament_mixed_gradient_curve[4],'0,0.8,0,0|0.4,0.35,0,0|1,0.2,0,0');
    assert.equal(back.filament_mixed_gradient_per_part[4],'1');
  }
  assert.deepEqual([...project.entries],before);
});

test('fork selection invalidates old downloads and reaches the native blend plan',async()=>{
  const project=await source(),revoked=[];
  const session=new ConvertSession(()=>{}, {}, {revoke:url=>revoked.push(url)});
  session.state={colours:project.colors,types:project.types,nativeBlends:project.mixtures};
  session.assignmentMode='repaint';session.rules.repaint=Object.fromEntries(project.colors.map((_,i)=>[i+1,i+1]));
  assert.equal(session.capacityStatus().blocked,true);
  session.output={url:'old-download'};
  assert.equal(session.setNativeGradientFork(true),true);
  assert.deepEqual(revoked,['old-download']);
  assert.equal(session.output,null);
  assert.equal(session.capacityStatus().blocked,false);
  assert.match(session.conversionPlan().nativeBlends.translation.patch.mixed_filament_definitions,/,rp1/);
  assert.equal(session.setNativeGradientFork(true),false);
});

test('native curves retain equal endpoints and refuse malformed anchors',async()=>{
  const project=await source(),settings={...JSON.parse(dec.decode(project.entries.get(p.SRC_BBL_PROJECT))),
    filament_mixed_gradient_range:['','','','','0.8,0.8'],
    filament_mixed_gradient_curve:['','','','','0,0.8,0,0|0.5,0.2,0,0|1,0.8,0,0']};
  const entries=new Map(project.entries);
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(settings)));
  const result=p.convertProject(p.readProject(entries),1,null,{target:'snapmaker',nativeGradientFork:true});
  const back=cfg(p.convertProject(p.readProject(result.entries),1,null,{target:'orca'}));
  assert.equal(back.filament_mixed_gradient_curve[4],settings.filament_mixed_gradient_curve[4]);
  for(const curve of ['0,0.8|0,0.2','0,0.8,bad,0|1,0.2','nan,0.8|1,0.2']) {
    entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify({...settings,filament_mixed_gradient_curve:['','','','',curve]})));
    assert.throws(()=>p.convertProject(p.readProject(entries),1,null,{target:'snapmaker',nativeGradientFork:true}),/native gradient/);
  }
});


test('native curve extrema include steep interior overshoot when checking height bounds',async()=>{
  const project=await source(),entries=new Map(project.entries);
  const settings=JSON.parse(dec.decode(entries.get(p.SRC_BBL_PROJECT)));
  settings.filament_mixed_gradient_curve[4]='0,0.5,0,1e200|1,0.5,-1e200,0';
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(settings)));
  // Endpoints would fit 0.05 mm layers. The clamped interior reaches 90%,
  // leaving a 0.005 mm sublayer, below the converter's 0.01 mm minimum.
  assert.throws(()=>p.convertProject(p.readProject(entries),1,null,{target:'snapmaker',nativeGradientFork:true,
    layerHeight:{mode:'custom',value:.05}}),/0.01|sublayer|height/i);
});
