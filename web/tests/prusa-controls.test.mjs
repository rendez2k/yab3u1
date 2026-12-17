import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../shared/project.js';
import {normaliseVolumeSettings,exportVolumeSettings} from '../shared/volumeSettings.js';

const enc=new TextEncoder(),dec=new TextDecoder();
const flags={allowNegative:true,allowModifiers:true};
function source(role='NegativeVolume',settings='') {
  const vertices=[[0,0,0],[20,0,0],[0,20,0],[5,5,0],[10,5,0],[5,10,0]];
  return new Map([
    [p.MODEL_FILE,enc.encode(`<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices>${vertices.map(([x,y,z])=>`<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="3" v2="4" v3="5"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>`)],
    [p.SRC_PRUSA_PRINT,enc.encode('; extruder_colour = #FF0000;#00FF00\n; filament_type = PLA;PLA\n')],
    [p.SRC_PRUSA_MODEL,enc.encode(`<config><object id="1"><metadata type="object" key="name" value="Body with control volume"/><volume firstid="0" lastid="0"><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="1"/></volume><volume firstid="1" lastid="1"><metadata type="volume" key="name" value="Control"/><metadata type="volume" key="volume_type" value="${role}"/><metadata type="volume" key="extruder" value="0"/>${settings}</volume></object></config>`)],
  ]);
}
const meta=(key,value)=>`<metadata type="volume" key="${key}" value="${value}"/>`;

for(const target of ['prusa','orca','bambu','snapmaker']) {
  test(`Prusa negative volume stays a cutout in ${target}`,()=>{
    const parsed=p.readProject(source(),flags);
    assert.equal(p.previewSoup(parsed,1,null,{},null).triangles,1);
    assert.deepEqual(p.analyse(parsed,1,null).used,[1]);
    const built=p.convertProject(parsed,1,null,{target});
    const again=p.readProject(built.entries,flags);
    assert.equal(p.hasNegativeVolumes(again),true);
    assert.equal(p.previewSoup(again,1,null,{},null).triangles,1);
    const role=again.meta.get('1').parts.find(part=>part.subtype==='negative_part');
    assert.ok(role);
  });
  test(`Prusa shell/density modifiers preserve local overrides in ${target}`,()=>{
    const parsed=p.readProject(source('ParameterModifier',meta('modifier','1')+meta('top_solid_layers','9')+meta('fill_density','45%')),flags);
    const built=p.convertProject(parsed,1,null,{target,carrySettings:false,preserveSourceSettings:false});
    const again=p.readProject(built.entries,flags);
    assert.equal(p.previewSoup(again,1,null,{},null).triangles,1);
    assert.deepEqual(again.meta.get('1').parts.find(part=>part.subtype==='modifier_part').settings,
      {top_shell_layers:'9',sparse_infill_density:'45%'});
    if(target==='prusa')assert.match(dec.decode(built.entries.get(p.SRC_PRUSA_MODEL)),/value="ParameterModifier"/);
  });
}

test('Prusa control-volume opening still requires opt-in',()=>{
  assert.throws(()=>p.readProject(source()),/negative cutout/);
  assert.throws(()=>p.readProject(source('ParameterModifier',meta('top_solid_layers','9'))),/modifier_part/);
});

test('support-control roles and unsupported settings remain explicit errors',()=>{
  assert.throws(()=>p.readProject(source('SupportEnforcer'),flags),/unsupported|cannot yet|non-printable/);
  assert.throws(()=>p.readProject(source('ParameterModifier',meta('machine_start_gcode','G28')),flags),/cannot yet|unsupported/);
});

for(const target of ['prusa','orca']) {
  test(`feature-only filament selectors are retained and remapped in ${target}`,()=>{
    const parsed=p.readProject(source('ParameterModifier',meta('perimeter_extruder','2')),flags);
    assert.deepEqual(p.analyse(parsed,1,null).used,[1,2]);
    assert.deepEqual(p.conversionUsage(parsed).kept,[1,2]);
    const built=p.convertProject(parsed,1,null,{target,assignmentMode:'slots',mapping:{1:2,2:1}});
    const again=p.readProject(built.entries,flags);
    const modifier=again.meta.get('1').parts.find(part=>part.subtype==='modifier_part');
    if(target==='prusa')assert.deepEqual(modifier.settings,{perimeter_extruder:'1'});
    else assert.deepEqual(modifier.settings,{outer_wall_filament_id:'1',inner_wall_filament_id:'1'});
    const back=p.convertProject(again,1,null,{target:'prusa'});
    assert.match(dec.decode(back.entries.get(p.SRC_PRUSA_MODEL)),/key="perimeter_extruder" value="1"/);
  });
}

test('feature filaments are refused on unverified slicers instead of changing their meaning',()=>{
  const parsed=p.readProject(source('ParameterModifier',meta('perimeter_extruder','2')),flags);
  for(const target of ['snapmaker','bambu'])assert.throws(()=>p.convertProject(parsed,1,null,{target}),/Feature-specific filament/);
});

test('a non-printing cutter cannot require a filament or readable paint',()=>{
  const entries=source();
  entries.set(p.MODEL_FILE,enc.encode(dec.decode(entries.get(p.MODEL_FILE)).replace('<triangle v1="3"','<triangle paint_color="FF" v1="3"')));
  entries.set(p.SRC_PRUSA_MODEL,enc.encode(dec.decode(entries.get(p.SRC_PRUSA_MODEL)).replace('value="0"','value="24"')));
  const parsed=p.readProject(entries,flags);
  const built=p.convertProject(parsed,1,null,{target:'prusa',removeUnused:true});
  assert.deepEqual(built.problems,[]);
  assert.ok(!dec.decode(built.entries.get(p.MODEL_FILE)).includes('mmu_segmentation="FF"'));
});

test('overlap units survive or fail instead of converting millimeters to percent',()=>{
  const settings=normaliseVolumeSettings({infill_overlap:'0.2'});
  assert.deepEqual(exportVolumeSettings(settings,'prusa'),{infill_overlap:'0.2'});
  assert.throws(()=>exportVolumeSettings(settings,'orca'),/absolute Prusa infill overlap/);
  assert.deepEqual(exportVolumeSettings({infill_wall_overlap:'15'},'prusa'),{infill_overlap:'15%'});
  assert.throws(()=>exportVolumeSettings({prusa_infill_overlap_mm:'0.2',infill_wall_overlap:'15%'},'prusa'),/Conflicting/);
});

test('unrepresentable densities and filament selectors fail explicitly',()=>{
  assert.throws(()=>exportVolumeSettings({skin_infill_density:'30%',sparse_infill_density:'15%'},'prusa'),/separate skin/);
  assert.throws(()=>exportVolumeSettings({outer_wall_filament_id:'1',inner_wall_filament_id:'2'},'prusa'),/different/);
  assert.throws(()=>exportVolumeSettings({perimeter_extruder:'1',outer_wall_filament_id:'2'},'orca'),/Conflicting/);
  assert.throws(()=>normaliseVolumeSettings({perimeters:'2',wall_loops:'3'}),/Conflicting/);
});

test('printable volume overrides remain local when global settings are disabled',()=>{
  const entries=source();
  entries.set(p.SRC_PRUSA_MODEL,enc.encode(dec.decode(entries.get(p.SRC_PRUSA_MODEL)).replace(meta('extruder','1'),meta('extruder','1')+meta('fill_pattern','gyroid'))));
  const parsed=p.readProject(entries,flags);
  for(const target of ['prusa','orca','bambu','snapmaker']) {
    const built=p.convertProject(parsed,1,null,{target,carrySettings:false,preserveSourceSettings:false});
    const again=p.readProject(built.entries,flags);
    assert.equal(again.meta.get('1').parts.find(part=>part.subtype==='normal_part').settings.sparse_infill_pattern,'gyroid');
  }
});

test('native exports declare the namespace for retained Prusa triangle attributes',()=>{
  const entries=source();
  entries.set(p.MODEL_FILE,enc.encode(dec.decode(entries.get(p.MODEL_FILE)).replace('<triangle v1="0"','<triangle slic3rpe:fuzzy_skin="1" v1="0"')));
  const built=p.convertProject(p.readProject(entries,flags),1,null,{target:'orca'});
  const meshes=[...built.entries].filter(([name])=>name.endsWith('.model')).map(([,data])=>dec.decode(data));
  assert.ok(meshes.some(xml=>xml.includes('slic3rpe:fuzzy_skin="1"')));
  for(const xml of meshes)assert.match(xml,/xmlns:slic3rpe="http:\/\/schemas.slic3r.org\/3mf\/2017\/06"/);
});

test('legacy Prusa modifier flags without volume_type remain non-printing modifiers',()=>{
  const entries=source('ParameterModifier',meta('modifier','1')+meta('top_solid_layers','9'));
  entries.set(p.SRC_PRUSA_MODEL,enc.encode(dec.decode(entries.get(p.SRC_PRUSA_MODEL)).replace(meta('volume_type','ParameterModifier'),'')));
  const parsed=p.readProject(entries,flags);
  assert.equal(p.previewSoup(parsed,1,null,{},null).triangles,1);
  const built=p.convertProject(parsed,1,null,{target:'prusa'});
  assert.match(dec.decode(built.entries.get(p.SRC_PRUSA_MODEL)),/key="volume_type" value="ParameterModifier"/);
});

for(const inline of [false,true])test(`printable feature filaments survive palette planning and native roundtrips, inline=${inline}`,()=>{
  const entries=source('ModelPart',meta('perimeter_extruder','2'));
  if(inline) {
    let xml=dec.decode(entries.get(p.SRC_PRUSA_MODEL));
    xml=xml.replace(/<volume firstid="0" lastid="0">[\s\S]*?<\/volume>/,'').replace('firstid="1"','firstid="0"');
    entries.set(p.SRC_PRUSA_MODEL,enc.encode(xml));
  }
  const parsed=p.readProject(entries);
  assert.deepEqual(p.analyse(parsed,1,null).used,[1,2]);
  const built=p.convertProject(parsed,1,null,{target:'orca',removeUnused:true});
  const again=p.readProject(built.entries);
  assert.deepEqual(p.analyse(again,1,null).used,[1,2]);
  assert.ok(again.meta.get('1').parts.some(part=>part.settings.outer_wall_filament_id==='2' && part.settings.inner_wall_filament_id==='2'));
  const back=p.convertProject(again,1,null,{target:'prusa'});
  assert.match(dec.decode(back.entries.get(p.SRC_PRUSA_MODEL)),/key="perimeter_extruder" value="2"/);
});

test('local infill anchors use each destination native setting names',()=>{
  const settings=normaliseVolumeSettings({infill_anchor:'0',infill_anchor_max:'5'});
  for(const target of ['snapmaker','orca','prusa'])
    assert.deepEqual(exportVolumeSettings(settings,target),{infill_anchor:'0',infill_anchor_max:'5'});
  assert.deepEqual(exportVolumeSettings(settings,'bambu'),{sparse_infill_anchor:'0',sparse_infill_anchor_max:'5'});
});

test('Prusa local patterns are representable or explicitly refused',()=>{
  assert.throws(()=>exportVolumeSettings({sparse_infill_pattern:'crosshatch'},'prusa'),/cannot preserve.*crosshatch/);
  assert.throws(()=>exportVolumeSettings({top_surface_pattern:'grid'},'prusa'),/cannot preserve.*grid/);
  assert.deepEqual(exportVolumeSettings({top_surface_pattern:'monotonicline'},'prusa'),{top_fill_pattern:'monotoniclines'});
  assert.deepEqual(normaliseVolumeSettings({top_fill_pattern:'monotoniclines'}),{top_surface_pattern:'monotonicline'});
  assert.deepEqual(exportVolumeSettings({internal_solid_infill_pattern:'rectilinear'},'prusa'),{});
  assert.throws(()=>exportVolumeSettings({internal_solid_infill_pattern:'monotonic'},'prusa'),/cannot preserve.*monotonic/);
});


test('Snapmaker native selectors import and remap through the explicit fork export',()=>{
  const parsed=p.readProject(source('ParameterModifier',meta('wall_filament','2')),flags);
  assert.deepEqual(p.analyse(parsed,1,null).used,[1,2]);
  for(const target of ['snapmaker','bambu'])
    assert.throws(()=>p.convertProject(parsed,1,null,{target}),/Feature-specific filament/);
  const built=p.convertProject(parsed,1,null,{target:'snapmaker',nativeGradientFork:true,
    assignmentMode:'slots',mapping:{1:2,2:1}});
  const again=p.readProject(built.entries,flags);
  assert.deepEqual(again.meta.get('1').parts.find(part=>part.subtype==='modifier_part').settings,
    {perimeter_extruder:'1'});
  assert.match(dec.decode(built.entries.get(p.SRC_BBL_MODEL)),/key="wall_filament" value="1"/);
});

test('fork feature selectors keep grouped inheritance and reject unequal subfeatures',()=>{
  for(const mapping of [{1:2,2:1},{1:1,2:2}]) {
    const settings=normaliseVolumeSettings({wall_filament:'2',sparse_infill_filament:'1',solid_infill_filament:'0'});
    assert.deepEqual(exportVolumeSettings(settings,'snapmaker',id=>mapping[id],{nativeGradientFork:true}),
      {wall_filament:String(mapping[2]),sparse_infill_filament:String(mapping[1]),solid_infill_filament:'0'});
  }
  assert.throws(()=>exportVolumeSettings({outer_wall_filament_id:'1',inner_wall_filament_id:'2'},
    'snapmaker',id=>id,{nativeGradientFork:true}),/different/);
  assert.throws(()=>exportVolumeSettings({perimeter_extruder:'1',outer_wall_filament_id:'2',inner_wall_filament_id:'2'},
    'snapmaker',id=>id,{nativeGradientFork:true}),/Conflicting/);
});
