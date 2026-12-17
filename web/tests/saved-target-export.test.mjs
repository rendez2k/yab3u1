import assert from 'node:assert/strict';
import test from 'node:test';
import {ConvertSession} from '../shared/convertSession.js';
import {readZip} from '../zip.js';
class Worker {
 calls=[];
 async load(){return {meta:{kind:'bambu',title:'Cube',colors:['#FF0000'],types:['PLA'],plates:[{id:1,name:'Plate 1'}]},summary:{triangles:12,plate:{id:1}}};}
 async convert(plate,objects,target,mapping,title,options){this.calls.push({target,options});return {bytes:new TextEncoder().encode(options.u1Nozzle),ms:1};}
 dispose(){}
}
const target=(id,nozzle='0.4')=>({id,name:'Printer',settings:{target:'snapmaker',u1Nozzle:nozzle}});
async function setup(worker=new Worker()){
 const blobs=[],events=[];
 const session=new ConvertSession(()=>worker,{output:e=>events.push(e)},{create:blob=>{blobs.push(blob);return 'blob:group';},revoke(){}});
 await session.load({name:'cube.3mf',arrayBuffer:async()=>new ArrayBuffer(1)});
 return {session,worker,blobs,events};
}
test('two saved printers using the same slicer get separate isolated exports',async()=>{
 const {session,worker,blobs,events}=await setup();
 const before=structuredClone({target:session.target,layout:session.layout,rules:session.rules,nozzle:session.u1Nozzle});
 const result=await session.convertSavedTargets([target('a'),target('b','0.6')],1,'Shop');
 assert.equal(worker.calls.length,2);assert.deepEqual(worker.calls.map(c=>c.options.u1Nozzle),['0.4','0.6']);
 assert.deepEqual({target:session.target,layout:session.layout,rules:session.rules,nozzle:session.u1Nozzle},before);
 const zip=await readZip(new Uint8Array(await blobs[0].arrayBuffer()));
 assert.equal(zip.size,3);assert.equal(result.multi.length,2);assert.notEqual(result.multi[0].name,result.multi[1].name);
 assert.equal(events.length,1);assert.equal(session.busy,false);
});
test('unresolvable targets are reported and do not reuse a previous printer export',async()=>{
 const {session,worker,blobs}=await setup();
 const bad={id:'bad',name:'No profile',settings:{target:'bambu'}};
 const result=await session.convertSavedTargets([bad,target('good')],1,'Shop');
 assert.equal(worker.calls.length,1);assert.match(result.multi[0].skipped,/complete Bambu/);
 const zip=await readZip(new Uint8Array(await blobs[0].arrayBuffer()));
 assert.match(new TextDecoder().decode(zip.get('export-report.txt')),/SKIPPED No profile/);
});
test('changing the source during group export discards the obsolete bundle',async()=>{
 const worker=new Worker();let release;
 worker.convert=()=>new Promise(resolve=>{release=()=>resolve({bytes:new Uint8Array([1]),ms:1});});
 const {session,blobs}=await setup(worker);
 const pending=session.convertSavedTargets([target('a')],1,'Shop');
 await new Promise(resolve=>setTimeout(resolve,0));
 session.epoch++;release();assert.equal(await pending,null);assert.equal(blobs.length,0);
});

test('changing current settings while a saved export is pending discards its bundle',async()=>{
 const worker=new Worker();let release;
 worker.convert=()=>new Promise(resolve=>{release=()=>resolve({bytes:new Uint8Array([1]),ms:1});});
 const {session,blobs}=await setup(worker);
 const pending=session.convertSavedTargets([target('a')],1,'Shop');
 await new Promise(resolve=>setTimeout(resolve,0));session.setU1Nozzle('0.6');release();
 assert.equal(await pending,null);assert.equal(blobs.length,0);assert.equal(session.busy,false);
});

test('a group with no representable output reports failure without a download',async()=>{
 const {session,blobs}=await setup();const errors=[];session.hooks.error=message=>errors.push(message);
 const result=await session.convertSavedTargets([{id:'bad',name:'Missing profile',settings:{target:'bambu'}}],1,'Shop');
 assert.equal(result,null);assert.equal(blobs.length,0);assert.equal(session.busy,false);
 assert.match(errors.join(' '),/No saved target.*Missing profile/);
});
