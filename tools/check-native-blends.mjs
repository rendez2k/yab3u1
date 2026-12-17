// Engine acceptance for actual incoming mixed-filament archives.
// node tools/check-native-blends.mjs <output-dir> <input.3mf> [...]
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';
const args=process.argv.slice(2),setupFile=args.find(a=>a.startsWith('--bambu-setup='))?.slice(14);
const targets=(args.find(a=>a.startsWith('--targets='))?.slice(10)||'snapmaker,bambu,orca,prusa').split(',');
const controls=args.includes('--controls');
const [directory,...files]=args.filter(a=>!a.startsWith('--'));
const bambuSetup=setupFile?JSON.parse(readFileSync(setupFile,'utf8')):null;
if(!directory||!files.length)throw Error('usage: node tools/check-native-blends.mjs <output-dir> <input.3mf> [...]');
const out=resolve(directory);mkdirSync(out,{recursive:true});
if(new Set(files.map(file=>basename(file))).size!==files.length)throw Error('Input basenames must be unique.');
const flags={allowNegative:true,allowModifiers:true,allowSupportControls:true};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const records=[];
for(const file of files) {
  const bytes=readFileSync(file),source=p.readProject(await readZip(bytes),flags);
  assert.ok(source.mixtures.present,'Input must contain native blends.');
  assert.ok(!source.mixtures.problem,source.mixtures.problem);
  const row={source:basename(file),sha256:sha(bytes),dialect:source.mixtures.dialect,physical:source.mixtures.physicalIds.length,recipes:source.mixtures.recipes.length,outputs:[]};
  for(const plate of source.plates)for(const target of targets) {
    let built;
    try {built=p.convertProject(source,plate.id,null,{target,bambuSetup:target==='bambu'?bambuSetup:null,nativeProject:true,carrySettings:false,preserveSourceSettings:false});}
    catch(error) {row.outputs.push({plate:plate.id,target,refused:error.message});continue;}
    assert.deepEqual(built.problems,[]);
    const again=p.readProject(built.entries,flags);
    assert.ok(!again.mixtures.problem,again.mixtures.problem);
    assert.equal(again.mixtures.recipes.length,row.recipes);
    assert.equal(again.mixtures.physicalIds.length,row.physical);
    assert.deepEqual(again.mixtures.recipes.map(r=>r.nativeParts),built.recipes.map(r=>r.nativeParts));
    const before=p.analyse(source,plate.id,null),after=p.analyse(again,1,null);
    assert.equal(after.counts.triangles,before.counts.triangles);
    assert.deepEqual(after.used,[...new Set(before.used.map(id=>built.mapping[id]))].sort((a,b)=>a-b),'Used physical/virtual filament references must survive.');
    const output=await writeZip([...built.entries].map(([name,data])=>({name,data})));
    const name=`${basename(file,'.3mf')}-plate${plate.id}-${target}.3mf`;
    assert.ok(!files.some(input=>resolve(input)===join(out,name)),'Output cannot overwrite an input.');
    writeFileSync(join(out,name),output);
    row.outputs.push({plate:plate.id,target,file:name,sha256:sha(output),used:p.analyse(again,1,null).used,notes:built.settings?.notes||[]});
    if(controls) {
      const plan=p.conversionPlanForPlate(source,plate.id,null,{target});
      const mapping={...plan.mapping};
      source.mixtures.virtualIds.forEach((id,i)=>{mapping[id]=plan.recipes[i].a;});
      const flat=p.exportProject(source,plate.id,null,{target,bambuSetup:target==='bambu'?bambuSetup:null,physical:plan.physical,mapping,recipes:[],carrySettings:false,preserveSourceSettings:false});
      const control=await writeZip([...flat.entries].map(([name,data])=>({name,data})));
      const controlName=name.replace('.3mf','-flattened.3mf');
      assert.ok(!files.some(input=>resolve(input)===join(out,controlName)),'Control cannot overwrite an input.');
      writeFileSync(join(out,controlName),control);
      row.outputs.at(-1).negative_control={file:controlName,sha256:sha(control),change:'Every virtual region explicitly reassigned to its first physical ingredient; no recipes.'};
    }
  }
  records.push(row);console.log(JSON.stringify(row));
}
writeFileSync(join(out,'manifest.json'),JSON.stringify(records,null,2)+'\n');
