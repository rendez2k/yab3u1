import assert from 'node:assert/strict';
import test from 'node:test';
import {createPrinterTargetStore,validateTargetLibrary,removePrinterTarget,groupPrinterTargets,TARGET_LIBRARY_KEY} from '../shared/printerTargets.js';
const target=(id='u1')=>({id,name:'U1 fine',settings:{target:'snapmaker',u1Nozzle:'0.2'}});
const library=()=>({version:1,targets:[target(),target('spare')],groups:[{id:'shop',name:'Shop',targetIds:['spare','u1']}]});
const memory=()=>({value:null,getItem(){return this.value;},setItem(key,value){this.value=value;}});

test('targets and named groups survive storage reload without model data',()=>{
 const storage=memory(),store=createPrinterTargetStore(storage);store.load();
 const source=library();source.targets[0].settings.sourceFile='private.3mf';source.targets[0].settings.mapping={1:3};
 const saved=store.save(source),again=createPrinterTargetStore(storage).load();
 assert.deepEqual(saved,again);assert.equal(JSON.stringify(again).includes('private.3mf'),false);
 assert.equal('mapping' in again.targets[0].settings,false);
 assert.deepEqual(groupPrinterTargets(again,'shop').map(t=>t.id),['spare','u1']);
 again.targets[0].name='changed';assert.equal(store.load().targets[0].name,'U1 fine');
});
test('deleting a target removes every group reference without deleting other targets',()=>{
 const after=removePrinterTarget(library(),'spare');
 assert.deepEqual(after.groups[0].targetIds,['u1']);assert.equal(after.targets.length,1);
});
test('invalid libraries, missing members and unresolved Bambu profiles are refused',()=>{
 for(const bad of [{...library(),version:2},{...library(),targets:[target(),target()]},
  {...library(),groups:[{id:'x',name:'x',targetIds:['absent']}]},
  {...library(),targets:[{...target(),settings:{target:'bambu'}}]},
  {...library(),targets:[{...target(),settings:{target:'snapmaker',filamentProfiles:[{}]}}]},
  {...library(),targets:[{...target(),name:'Invalid\nname'}]},
  {...library(),targets:[{...target(),settings:{target:'orca',capacity:0}}]}])assert.throws(()=>validateTargetLibrary(bad));
 assert.throws(()=>groupPrinterTargets({...library(),groups:[{id:'shop',name:'Shop',targetIds:[]}]},'shop'));
});
test('failed writes and concurrent tabs cannot silently replace saved targets',()=>{
 const storage=memory(),a=createPrinterTargetStore(storage),b=createPrinterTargetStore(storage);
 a.load();b.load();a.save(library());assert.throws(()=>b.save(library()),/another tab/);
 b.load();const before=storage.value;storage.setItem=()=>{throw Error('quota');};
 assert.throws(()=>b.save({...library(),groups:[]}),/quota/);assert.equal(storage.value,before);
 storage.value='{"version":2}';assert.throws(()=>a.load());assert.equal(storage.value,'{"version":2}');
 assert.equal(TARGET_LIBRARY_KEY,'yab3d-printer-targets-v1');
});
test('a bounded sequence of target removals preserves group membership integrity',()=>{
 for(let size=1;size<=25;size++){
  let data=validateTargetLibrary({version:1,targets:Array.from({length:size},(_,i)=>target('p'+i)),
   groups:[{id:'all',name:'All',targetIds:Array.from({length:size},(_,i)=>'p'+i)}]});
  for(let i=0;i<size;i++){
   data=removePrinterTarget(data,'p'+i);
   assert.equal(data.targets.length,size-i-1);
   assert.deepEqual(data.groups[0].targetIds,data.targets.map(t=>t.id));
  }
 }
});
