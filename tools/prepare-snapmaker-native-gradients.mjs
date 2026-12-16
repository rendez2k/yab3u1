// Adapt the actual-file corpus prepared by prepare-gradient-cases.mjs.
// node tools/prepare-snapmaker-native-gradients.mjs source-cases output
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';

const [directory,destination]=process.argv.slice(2);
if(!destination)throw Error('usage: node tools/prepare-snapmaker-native-gradients.mjs source-cases output');
const input=resolve(directory),output=resolve(destination);assert.notEqual(input,output);mkdirSync(output,{recursive:true});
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
writeFileSync(join(output,'manifest.json'),JSON.stringify({sources:manifest.sources,requires:'cdracars/snapmaker-orca native gradient fork',records},null,2)+'\n');
console.log(`Prepared ${records.length} native fork projects; source cases unchanged.`);
