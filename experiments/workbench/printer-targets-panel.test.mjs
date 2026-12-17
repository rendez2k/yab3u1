import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {mountPrinterTargets} from '../../web/shared/printerTargetsPanel.js';
import {createPrinterTargetStore} from '../../web/shared/printerTargets.js';
import {ConvertSession} from '../../web/shared/convertSession.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

test('target creation, rename, groups, persistence and group export use the visible controls',async()=>{
 const {document,window}=parseHTML('<html><body><details></details></body></html>');
 Object.defineProperty(window.HTMLSelectElement.prototype,'value',{configurable:true,
  get(){return this.querySelector('option[selected]')?.value || this.querySelector('option')?.value || '';},
  set(v){for(const o of this.querySelectorAll('option'))o.toggleAttribute('selected',o.value===v);}});
 const storage={value:null,getItem(){return this.value;},setItem(k,v){this.value=v;}};
 const host=document.querySelector('details'),session=new ConvertSession(()=>null);
 session.state={plateId:1};let sequence=0,calls=[];
 session.convertSavedTargets=async(targets,plateId,name)=>{calls.push({targets,plateId,name});return {multi:targets};};
 const mount=()=>mountPrinterTargets(host,session,{store:createPrinterTargetStore(storage),id:()=>`id-${++sequence}`});
 mount();const $=name=>host.querySelector(`[data-targets="${name}"]`);
 const click=async key=>{$(key).click();await tick();};
 $('target-name').value='Fine U1';await click('add');
 session.u1Nozzle='0.6';$('target-name').value='Fast U1';await click('add');
 assert.equal(JSON.parse(storage.value).targets.length,2);
 $('target-name').value='Workshop U1';await click('rename');
 assert.equal(JSON.parse(storage.value).targets[1].name,'Workshop U1');
 $('group-name').value='Workshop';for(const input of $('members').querySelectorAll('input'))input.checked=true;
 await click('save-group');assert.equal($('export').disabled,false);
 await click('export');assert.equal(calls.length,1);assert.equal(calls[0].targets.length,2);
 assert.deepEqual(calls[0].targets.map(t=>t.settings.u1Nozzle),['auto','0.6']);
 mount();$('group').value='id-3';$('group').dispatchEvent(new window.Event('change'));
 assert.equal($('group-name').value,'Workshop');assert.equal($('members').querySelectorAll('input').length,2);
 $('group-name').value='Unsaved';$('group-name').dispatchEvent(new window.Event('input'));
 assert.equal($('export').disabled,true);await click('export');assert.equal(calls.length,1);
 $('target').value='id-1';$('target').dispatchEvent(new window.Event('change'));await click('remove');
 assert.deepEqual(JSON.parse(storage.value).groups[0].targetIds,['id-2']);
});

test('storage failure is visible and cannot prevent the converter from mounting',()=>{
 const {document}=parseHTML('<html><body><details></details></body></html>');
 const host=document.querySelector('details');
 assert.doesNotThrow(()=>mountPrinterTargets(host,{busy:false},{store:{load(){throw Error('storage unavailable');}}}));
 assert.match(host.querySelector('[role=status]').textContent,/storage unavailable/);
 assert.equal(host.querySelector('[data-targets=controls]').disabled,true);
 assert.equal(host.querySelector('[data-targets=refresh]').disabled,false);
});
