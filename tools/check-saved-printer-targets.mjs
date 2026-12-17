// Production session/client/worker export from a reloaded local target library.
// node tools/check-saved-printer-targets.mjs cube.3mf multicolor.3mf fresh-output Bambu-profiles
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {BrowserWorker} from '../web/tests/helpers/browser-worker.mjs';
import {RecolourWorker} from '../web/shared/workerClient.js';
import {ConvertSession} from '../web/shared/convertSession.js';
import {BambuProfiles} from '../web/shared/bambuProfiles.js';
import {createPrinterTargetStore,groupPrinterTargets} from '../web/shared/printerTargets.js';
import {readZip} from '../web/zip.js';
const [cube,multicolor,directory,profileDirectory]=process.argv.slice(2);
if(!profileDirectory)throw Error('usage: cube.3mf multicolor.3mf fresh-output Bambu-profiles');
const output=resolve(directory);mkdirSync(output);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),dec=new TextDecoder();
const profiles=new BambuProfiles(async path=>JSON.parse(readFileSync(join(profileDirectory,path),'utf8')));
const targets=[];
for(const [id,name,machine] of [['x1','Workshop X1','Bambu Lab X1 Carbon 0.4 nozzle'],['p1','Workshop P1S','Bambu Lab P1S 0.4 nozzle']]) {
 const setup=await profiles.setup(machine,['PLA']);
 targets.push({id,name,settings:{target:'bambu',capacity:8,width:setup.bed.width,depth:setup.bed.depth,bambuSetup:setup}});
}
targets.push(...['0.4','0.6'].map((nozzle,i)=>({id:'u'+i,name:'U1 '+nozzle,settings:{target:'snapmaker',u1Nozzle:nozzle}})));
const storage={value:null,getItem(){return this.value;},setItem(key,value){this.value=value;}};
const store=createPrinterTargetStore(storage);store.load();
store.save({version:1,targets,groups:[{id:'shop',name:'Workshop',targetIds:targets.map(t=>t.id)}]});
const library=createPrinterTargetStore(storage).load();
writeFileSync(join(output,'target-library.json'),JSON.stringify(library,null,2)+'\n');
const receipt={targets:library.targets.map(t=>({id:t.id,name:t.name,target:t.settings.target,nozzle:t.settings.u1Nozzle,
 machine:t.settings.bambuSetup?.machine.name})),library_sha256:hash(new TextEncoder().encode(storage.value)),cases:[]};
const previous=globalThis.Worker;globalThis.Worker=BrowserWorker;
try {
 for(const [index,path] of [cube,multicolor].entries()) {
  const bytes=readFileSync(path),folder=join(output,'case-'+index);mkdirSync(folder);
  const blobs=[],errors=[];
  const session=new ConvertSession(()=>new RecolourWorker(),{error:m=>errors.push(m)},
   {create:blob=>{blobs.push(blob);return 'blob:actual-group';},revoke(){}});
  try {
   assert.ok(await session.load(new File([bytes],basename(path))),errors.join('\n'));
   const before=JSON.stringify({target:session.target,rules:session.rules,layout:session.layout,nozzle:session.u1Nozzle});
   const result=await session.convertSavedTargets(groupPrinterTargets(library,'shop'),session.state.plateId,'Workshop');
   assert.ok(result,errors.join('\n'));
   assert.equal(JSON.stringify({target:session.target,rules:session.rules,layout:session.layout,nozzle:session.u1Nozzle}),before);
   const zipped=new Uint8Array(await blobs.at(-1).arrayBuffer());writeFileSync(join(folder,result.name),zipped);
   const members=await readZip(zipped),exports=[];
   for(const row of result.multi) {
    if(row.skipped){exports.push({id:row.id,skipped:row.skipped});continue;}
    const data=members.get(row.name);assert.ok(data);writeFileSync(join(folder,row.name),data);
    const archive=await readZip(data),cfg=JSON.parse(dec.decode(archive.get('Metadata/project_settings.config')));
    const target=library.targets.find(t=>t.id===row.id);
    if(row.target==='bambu')assert.equal(cfg.printer_settings_id,target.settings.bambuSetup.machine.name);
    else assert.equal(Number(cfg.nozzle_diameter[0]),Number(target.settings.u1Nozzle));
    exports.push({id:row.id,file:row.name,sha256:hash(data),target:row.target,printer:cfg.printer_settings_id,nozzle:cfg.nozzle_diameter});
   }
   assert.ok(exports.some(e=>e.id==='x1'&&!e.skipped));assert.ok(exports.some(e=>e.id==='p1'&&!e.skipped));
   if(index===0)assert.equal(exports.filter(e=>!e.skipped).length,4);
   receipt.cases.push({source:path,source_sha256:hash(bytes),folder:'case-'+index,bundle:result.name,exports,
    report:dec.decode(members.get('export-report.txt'))});
   assert.equal(hash(readFileSync(path)),hash(bytes));
  } finally {session.close();}
 }
} finally {globalThis.Worker=previous;writeFileSync(join(output,'verification.json'),JSON.stringify(receipt,null,2)+'\n');}
console.log(receipt.cases.map(c=>`${basename(c.source)}: ${c.exports.filter(e=>!e.skipped).length} exports, ${c.exports.filter(e=>e.skipped).length} explicit skips`).join('\n'));
