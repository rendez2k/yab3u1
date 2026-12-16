// Adapt the actual-file corpus prepared by prepare-gradient-cases.mjs.
// node tools/prepare-snapmaker-native-gradients.mjs source-cases output [bambu-setup.json]
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';

const [directory,destination,bambuProfile]=process.argv.slice(2);
if(!destination)throw Error('usage: node tools/prepare-snapmaker-native-gradients.mjs source-cases output [bambu-setup.json]');
const input=resolve(directory),output=resolve(destination);assert.notEqual(input,output);
const setup=bambuProfile?JSON.parse(readFileSync(bambuProfile,'utf8')):null;
if(setup)assert.ok(setup.machine?.name&&setup.process?.name&&setup.materials&&setup.bed?.width>0&&setup.bed?.depth>0,
  'Return conversions require a BambuProfiles.setup snapshot with machine, process, materials and bed.');
assert.ok(!existsSync(output)||readdirSync(output).length===0,'Use a fresh output directory to exclude stale cases.');
mkdirSync(output,{recursive:true});
const dec=new TextDecoder(),enc=new TextEncoder(),hash=b=>createHash('sha256').update(b).digest('hex'),records=[];
const manifest=JSON.parse(readFileSync(join(input,'manifest.json'),'utf8'));
const config=entries=>JSON.parse(dec.decode(entries.get(p.SRC_BBL_PROJECT)));
async function save(name,entries,details) {
  const bytes=await writeZip([...entries].map(([name,data])=>({name,data})));
  writeFileSync(join(output,name+'.3mf'),bytes);records.push({...details,file:name+'.3mf',sha256:hash(bytes)});
}
for(const record of manifest.records.filter(r=>r.source&&!r.version_labels_only&&!r.controlled_fuzzy_disabled)) {
  const bytes=readFileSync(join(input,record.file));assert.equal(hash(bytes),record.sha256);
  const source=p.readProject(await readZip(bytes));
  const result=p.convertProject(source,1,null,{target:'snapmaker',nativeGradientFork:true,nativeProject:true,
    carrySettings:false,layerHeight:{mode:'custom',value:.2}});
  assert.deepEqual(result.problems,[]);
  const name=record.file.replace(/-source\.3mf$/,'');
  const {file:source_file,sha256:source_sha256,source:wasSource,...details}=record;
  await save(name,result.entries,{...details,source_file,source_sha256,target:'snapmaker',native:true});
  if(record.curve==='linear'&&!record.perPart) {
    const legacy=new Map(result.entries),cfg=config(legacy);
    cfg.version='2.4.2.0';legacy.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
    for(const [path,data] of legacy)if(path.endsWith('.model'))
      legacy.set(path,enc.encode(dec.decode(data).replaceAll('Snapmaker_Orca-2.5.0-native-gradients.1','Snapmaker_Orca-2.4.2')));
    await save(name+'-stock-control',legacy,{kind:record.kind,curve:'linear',target:'snapmaker',stock_control:true});
  }
  if(record.kind==='parts'&&record.curve==='custom') {
    const walls=new Map(result.entries),settingsPath='Metadata/model_settings.config';
    const xml=dec.decode(walls.get(settingsPath));
    assert.equal((xml.match(/key="extruder" value="5"/g)||[]).length,4);
    walls.set(settingsPath,enc.encode(xml.replaceAll('<metadata key="extruder" value="5"/>',
      '<metadata key="extruder" value="1"/><metadata key="wall_filament" value="5"/>')));
    await save(name+'-walls',walls,{kind:'parts',curve:'custom',perPart:record.perPart,target:'snapmaker',
      controlled_feature_assignment:true,derived_from:name+'.3mf'});
  }
  // A separate control disables the nonlinear function, retaining its stored
  // anchors and the 50/50 recipe. Part-domain controls are the object variants.
  if(record.kind==='cube'&&record.curve!=='linear') {
    const control=new Map(result.entries),cfg=config(control);
    cfg.mixed_filament_definitions=cfg.mixed_filament_definitions.replace(/,r1\//g,',r0/');
    control.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
    await save(name+'-disabled',control,{kind:'cube',curve:record.curve,target:'snapmaker',negative_control:true});
  }
  if(record.kind==='painted') {
    const control=new Map(result.entries),cfg=config(control);
    cfg.mixed_filament_definitions=cfg.mixed_filament_definitions.replace(/,rc[^,;]*/g,'');
    control.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
    await save(name+'-linear-control',control,{kind:'painted',target:'snapmaker',negative_control:true});
  }
  if(record.kind==='cube'&&record.curve==='custom') {
    const reversed=await readZip(bytes),cfg=config(reversed);
    cfg.filament_mixed_components[4]='2,1';
    reversed.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
    const built=p.convertProject(p.readProject(reversed),1,null,{target:'snapmaker',nativeGradientFork:true,nativeProject:true,
      carrySettings:false,layerHeight:{mode:'custom',value:.2}});
    await save('cube-custom-reversed',built.entries,{kind:'cube',curve:'custom',reversed_ingredients:true,target:'snapmaker'});
  }
}
assert.equal(records.length,18,'The complete cube, parts and painted corpus is required.');
writeFileSync(join(output,'manifest.json'),JSON.stringify({sources:manifest.sources,requires:'cdracars/snapmaker-orca native gradient fork',records},null,2)+'\n');
const rejectDirectory=join(output,'rejections');mkdirSync(rejectDirectory,{recursive:true});
const boundSource=records.find(r=>r.file==='cube-custom-object.3mf');
const boundEntries=await readZip(readFileSync(join(output,boundSource.file))),boundConfig=config(boundEntries);
boundConfig.mixed_filament_height_lower_bound='0.09';boundConfig.mixed_filament_height_upper_bound='0.11';
boundEntries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(boundConfig)));
const boundBytes=await writeZip([...boundEntries].map(([name,data])=>({name,data}))),boundFile='incompatible-curve-bounds.3mf';
writeFileSync(join(rejectDirectory,boundFile),boundBytes);
writeFileSync(join(rejectDirectory,'manifest.json'),JSON.stringify({records:[{file:boundFile,sha256:hash(boundBytes),
  target:'snapmaker',source_file:boundSource.file,source_sha256:boundSource.sha256,
  expected_error:'Native gradient curve exceeds the configured sublayer height bounds'}]},null,2)+'\n');
const backDirectory=join(output,'roundtrips'),backRecords=[];
if(bambuProfile) {
  mkdirSync(backDirectory,{recursive:true});
  for(const record of records.filter(r=>['cube-custom-object.3mf','parts-custom-part.3mf','painted-custom.3mf'].includes(r.file))) {
    const source=p.readProject(await readZip(readFileSync(join(output,record.file))));
    const options={nativeProject:true,carrySettings:false,preserveSourceSettings:false,layerHeight:{mode:'custom',value:.2}};
    const bambu=p.convertProject(source,1,null,{...options,target:'bambu',bambuSetup:setup});
    for(const target of ['bambu','orca']) {
      const result=target==='bambu'?bambu:p.convertProject(source,1,null,{...options,target});
      assert.deepEqual(result.problems,[]);
      const cfg={...config(bambu.entries),...config(result.entries),wipe_tower_x:['50'],wipe_tower_y:['180']};
      if(target==='orca')cfg.version='2.5.0.0';
      result.entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
      const bytes=await writeZip([...result.entries].map(([name,data])=>({name,data})));
      const file=record.file.replace('.3mf','-'+target+'.3mf');writeFileSync(join(backDirectory,file),bytes);
      backRecords.push({file,sha256:hash(bytes),target,source_file:record.file,source_sha256:record.sha256,
        kind:record.kind,curve:record.curve,perPart:record.perPart});
    }
  }
  writeFileSync(join(backDirectory,'manifest.json'),JSON.stringify({
    destination_profile_sha256:hash(readFileSync(bambuProfile)),destination_machine:setup.machine.name,destination_profile_revision:setup.revision,
    qualification:'Pinned Bambu machine/process base also supplies the Orca CLI harness; no production Orca profile adapter is claimed.',
    records:backRecords},null,2)+'\n');
}
console.log(`Prepared ${records.length} native fork projects and ${backRecords.length} return conversions; source cases unchanged.`);
