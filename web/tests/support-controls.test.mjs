import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../shared/project.js';
import {editProject,sourceParts} from '../../experiments/workbench/model-edit.js';
const enc=new TextEncoder(),dec=new TextDecoder();
const flags={allowSupportControls:true};
const meta=(key,value)=>`<metadata type="volume" key="${key}" value="${value}"/>`;
function source(role,settings='') {
 return new Map([
  [p.MODEL_FILE,enc.encode(`<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="20" y="0" z="0"/><vertex x="0" y="20" z="0"/><vertex x="100" y="100" z="100"/><vertex x="101" y="100" z="100"/><vertex x="100" y="101" z="100"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="3" v2="4" v3="5" paint_color="FF"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>`)],
  [p.SRC_PRUSA_PRINT,enc.encode('; extruder_colour = #FF0000;#00FF00\n; filament_type = PLA;PLA\n; support_material = 1\n; support_material_auto = 0\n')],
  [p.SRC_PRUSA_MODEL,enc.encode(`<config><object id="1"><volume firstid="0" lastid="0">${meta('volume_type','ModelPart')}${meta('extruder','1')}</volume><volume firstid="1" lastid="1">${meta('volume_type',role)}${meta('extruder','24')}${settings}</volume></object></config>`)]
 ]);
}

test('legacy attribute spacing and small rotation terms retain object placement',()=>{
 const input=source('SupportEnforcer');
 const transform='1 0 0 0 1 1.91378518e-16 0 -1.91378518e-16 1 5.123456789123 7 9';
 input.set(p.MODEL_FILE,enc.encode(dec.decode(input.get(p.MODEL_FILE)).replace('<item objectid="1"/>',`<item objectid="1" transform = "${transform}"/>`)));
 const parsed=p.readProject(input,flags);
 assert.equal(parsed.items[0].transform,transform);
 for(const target of ['prusa','orca','bambu','snapmaker']) {
  const built=p.convertProject(parsed,1,null,{target});
  const again=p.readProject(built.entries,flags);
  assert.equal(again.items[0].transform,transform);
 }
});
for(const [prusa,native] of [['SupportBlocker','support_blocker'],['SupportEnforcer','support_enforcer']]) {
 for(const target of ['prusa','orca','bambu','snapmaker'])test(`${prusa} survives ${target} roundtrip without printing or consuming filament`,()=>{
  const input=source(prusa),before=dec.decode(input.get(p.MODEL_FILE));
  const parsed=p.readProject(input,flags);
  assert.equal(p.isHiddenPart(native),true);
  assert.equal(p.previewSoup(parsed,1,null,{},null).triangles,1);
  assert.deepEqual(p.analyse(parsed,1,null).used,[1]);
  assert.deepEqual(p.conversionUsage(parsed).kept,[1]);
  const built=p.convertProject(parsed,1,null,{target,removeUnused:true,preserveSourceSettings:true});
  const again=p.readProject(built.entries,flags);
  assert.equal(p.previewSoup(again,1,null,{},null).triangles,1);
  assert.ok(again.meta.get('1').parts.some(part=>part.subtype===native));
  assert.equal(again.colors.length,1);
  assert.throws(()=>p.readProject(built.entries),/support-control/);
  if(target==='prusa')assert.equal(again.meta.get('1').settings.support_material_auto,'0');
  else assert.equal(again.meta.get('1').settings.support_type,'normal(manual)');
  if(target==='prusa')assert.match(dec.decode(built.entries.get(p.SRC_PRUSA_MODEL)),new RegExp(`value="${prusa}"`));
  else assert.match(dec.decode(built.entries.get(p.SRC_BBL_MODEL)),new RegExp(`subtype="${native}"`));
  assert.equal(dec.decode(input.get(p.MODEL_FILE)),before);
 });
 test(`${prusa} requires explicit opt-in`,()=>assert.throws(()=>p.readProject(source(prusa)),/support-control|support.*preservation/));
 test(`${prusa} refuses unreviewed local settings`,()=>assert.throws(()=>p.readProject(source(prusa,meta('wall_loops','3')),flags),/support-control.*override/));
}

test('native support controls retain transforms and roles on repeated copies',()=>{
 for(const role of ['SupportBlocker','SupportEnforcer']) {
  const native=p.convertProject(p.readProject(source(role),flags),1,null,{target:'orca'}).entries;
  // The native export stripped control paint. Change only the part placement.
  const model=dec.decode(native.get(p.MODEL_FILE)).replace(/(<component\b[^>]*objectid="2"[^>]*transform=")[^"]*"/,'$10 -1 0 1 0 0 0 0 1 -50 70 -20"');
  native.set(p.MODEL_FILE,enc.encode(model));
  const parsed=p.readProject(native,flags),bounds=p.selectionBounds(parsed,1,null);
  assert.deepEqual(bounds.min,[0,0,0]);assert.deepEqual(bounds.max,[20,20,0]);
  for(const target of ['prusa','orca','bambu','snapmaker']) {
   const built=p.convertProject(parsed,1,null,{target,layout:{copies:2,spacing:5,width:270,depth:270,tower:false},preserveSourceSettings:false,carrySettings:false});
   const again=p.readProject(built.entries,flags);
   assert.equal(p.selectionInstances(again,1,null).length,2);
   assert.equal(p.previewSoup(again,1,null,{},null).triangles,2);
   assert.equal(p.hasSupportControlVolumes(again),true);
   assert.deepEqual(p.analyse(again,1,null).used,[1]);
   const {parts}=sourceParts(again,1,again.items[0].objectid);
   const body=parts[0].faces[0].points[0],control=parts[1].faces[0].points[0];
   assert.deepEqual(control.map((v,i)=>Math.round((v-body[i])*1e6)/1e6),[50,-30,80]);
  }
  assert.throws(()=>editProject(native,{plateId:1,objectIds:['1'],operation:'cut'}),/modifier|negative|support/);
 }
});

test('unknown support roles fail while source-unit descriptors do not become overrides',()=>{
 const entries=p.convertProject(p.readProject(source('SupportEnforcer'),flags),1,null,{target:'orca'}).entries;
 const original=dec.decode(entries.get(p.SRC_BBL_MODEL));
 entries.set(p.SRC_BBL_MODEL,enc.encode(original.replace('subtype="support_enforcer">','subtype="support_enforcer"><metadata key="source_is_builtin_volume" value="1"/><metadata key="source_in_inches" value="0"/>')));
 assert.equal(p.hasSupportControlVolumes(p.readProject(entries,flags)),true);
 entries.set(p.SRC_BBL_MODEL,enc.encode(original.replace('subtype="support_enforcer"','subtype="support_enforcer_unknown"')));
 assert.throws(()=>p.readProject(entries,flags),/cannot yet/);
});

test('editing another Prusa object cannot erase untouched cutout or support roles',()=>{
 for(const role of ['SupportBlocker','SupportEnforcer','NegativeVolume']) {
  const entries=source(role),before=dec.decode(entries.get(p.MODEL_FILE));
  const sibling='<object id="9" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>';
  entries.set(p.MODEL_FILE,enc.encode(before.replace('</resources>',sibling+'</resources>').replace('</build>','<item objectid="9"/></build>')));
  entries.set(p.SRC_PRUSA_MODEL,enc.encode(dec.decode(entries.get(p.SRC_PRUSA_MODEL)).replace('</config>',`<object id="9"><volume firstid="0" lastid="0">${meta('volume_type','ModelPart')}</volume></object></config>`)));
  const snapshot=dec.decode(entries.get(p.MODEL_FILE));
  assert.throws(()=>editProject(entries,{plateId:1,objectIds:['9'],operation:'colour',colour:'#FF0000'}),/Convert it to Orca first/);
  assert.equal(dec.decode(entries.get(p.MODEL_FILE)),snapshot);
  const parsed=p.readProject(entries,{...flags,allowNegative:true});
  assert.equal(p.previewSoup(parsed,1,null,{},null).triangles,2);
 }
});
