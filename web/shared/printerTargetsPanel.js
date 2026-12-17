import {capturePrinterTarget,createPrinterTargetStore,validateTargetLibrary,removePrinterTarget,groupPrinterTargets,MAX_TARGET_LIBRARY_BYTES} from './printerTargets.js';

export function mountPrinterTargets(host,session,{store=null,apply=()=>{},id=()=>crypto.randomUUID()}={}) {
  host.innerHTML=`<summary>Saved printer targets and groups</summary>
    <p class="hint">Save the current format, printer profile, nozzle, filament presets, capacity and planning area. Targets stay in this browser. Model files, slot mappings and copy counts are not saved.</p>
    <fieldset data-targets="controls"><legend>Printer targets</legend>
      <div class="row"><label class="field grow">Saved target<select data-targets="target"></select></label>
      <label class="field grow">Target name<input type="text" data-targets="target-name" maxlength="80" placeholder="Workshop U1 · 0.4 mm"></label></div>
      <p class="hint" data-targets="description"></p>
      <div class="row"><button type="button" data-targets="add">Save current setup as new target</button>
      <button type="button" data-targets="use">Use target setup</button>
      <button type="button" data-targets="replace">Replace with current setup</button>
      <button type="button" data-targets="rename">Rename target</button><button type="button" data-targets="remove">Delete target</button></div>
      <h3>Named groups</h3><div class="row"><label class="field grow">Saved group<select data-targets="group"></select></label>
      <label class="field grow">Group name<input type="text" data-targets="group-name" maxlength="80" placeholder="Workshop"></label></div>
      <div data-targets="members" aria-label="Targets in group"></div>
      <p class="hint">Tick the printers to include and save the group. Each saved setup gets its own project, including printers using the same slicer.</p>
      <div class="row"><button type="button" data-targets="save-group">Save group</button><button type="button" data-targets="remove-group">Delete group</button>
      <button type="button" class="primary" data-targets="export">Export saved group for this plate</button></div>
      <p class="hint">Orca and Prusa targets retain a portable planning setup; select the actual printer in the destination slicer. Saved Bambu profiles and U1 nozzle choices are written into their native projects. Review skipped targets in the ZIP report.</p>
      <div class="row"><button type="button" data-targets="backup">Back up library</button><label class="field">Restore library JSON<input type="file" accept=".json,application/json" data-targets="restore"></label>
      </div>
      <p class="hint">Restore replaces this browser's target library after validation. A backup contains printer settings, not your models.</p>
    </fieldset><button type="button" data-targets="refresh">Refresh saved targets</button><p role="status" aria-live="polite" data-targets="status"></p>`;
  const $=key=>host.querySelector(`[data-targets="${key}"]`), doc=host.ownerDocument;
  let library={version:1,targets:[],groups:[]},ready=false,working=false;
  const say=text=>{$('status').textContent=text;};
  const target=()=>library.targets.find(t=>t.id===$('target').value);
  const group=()=>library.groups.find(g=>g.id===$('group').value);
  const selected=()=>[...$('members').querySelectorAll('input')].filter(n=>n.checked).map(n=>n.value);
  const dirty=()=>!group() || group().name!==$('group-name').value.trim() || JSON.stringify([...group().targetIds].sort())!==JSON.stringify(selected().sort());
  function sync() {
    $('controls').disabled=working || session.busy || !ready;
    $('refresh').disabled=working || session.busy;
    $('export').disabled=!session.state || !group()?.targetIds.length || dirty();
    for(const key of ['use','replace','rename','remove'])$(''+key).disabled=!target();
    $('remove-group').disabled=!group();
  }
  function options(select,items,first,value) {
    select.replaceChildren();
    for(const item of [{id:'',name:first},...items]) {const node=doc.createElement('option');node.value=item.id;node.textContent=item.name;select.append(node);}
    select.value=items.some(item=>item.id===value)?value:'';
  }
  function showTarget() {
    const row=target();$('target-name').value=row?.name || '';
    const settings=row?.settings;
    $('description').textContent=!settings?'Configure the format and printer below, then save that setup.'
      :settings.target==='bambu'?`${settings.bambuSetup.machine.name || settings.bambuSetup.machine.printer_model} · ${settings.capacity ?? 'unspecified'} filament inputs`
      :settings.target==='snapmaker'?`Snapmaker U1 · ${settings.u1Nozzle==='auto'?'source nozzle':settings.u1Nozzle+' mm nozzle'} · ${settings.nativeGradientFork?'native-gradient fork':'stock format'}`
      :`${settings.target==='orca'?'OrcaSlicer':'PrusaSlicer'} portable setup · ${settings.width} × ${settings.depth} mm planning area · choose printer in slicer`;
    sync();
  }
  function showGroup() {
    const row=group();$('group-name').value=row?.name || '';$('members').replaceChildren();
    for(const t of library.targets) {
      const label=doc.createElement('label');label.className='check';
      const input=doc.createElement('input');input.type='checkbox';input.value=t.id;input.checked=Boolean(row?.targetIds.includes(t.id));
      label.append(input,doc.createTextNode(' '+t.name));$('members').append(label);
    }
    sync();
  }
  function render(targetId=$('target').value,groupId=$('group').value) {
    options($('target'),library.targets,'Choose a saved target',targetId);
    options($('group'),library.groups,'New group',groupId);showTarget();showGroup();
  }
  function commit(next,targetId,groupId) {library=store.save(next);session.dropOutput?.();render(targetId,groupId);say('Saved in this browser.');}
  const action=(key,fn)=>$(key).addEventListener('click',async()=>{try{await fn();}catch(error){say(error.message);}finally{sync();}});
  action('add',()=>{const row={id:id(),name:$('target-name').value,settings:capturePrinterTarget(session)};commit({...library,targets:[...library.targets,row]},row.id);});
  action('replace',()=>{const row=target();if(row)commit({...library,targets:library.targets.map(t=>t.id===row.id?{...t,name:$('target-name').value,settings:capturePrinterTarget(session)}:t)},row.id);});
  action('rename',()=>{const row=target();if(row)commit({...library,targets:library.targets.map(t=>t.id===row.id?{...t,name:$('target-name').value}:t)},row.id);});
  action('use',()=>{const row=target();if(row){apply(structuredClone(row.settings));say(`Using ${row.name}.`);}});
  action('remove',()=>{if(target())commit(removePrinterTarget(library,target().id),'');});
  action('save-group',()=>{const row={id:group()?.id || id(),name:$('group-name').value,targetIds:selected()};
    commit({...library,groups:[...library.groups.filter(g=>g.id!==row.id),row]},undefined,row.id);});
  action('remove-group',()=>{if(group())commit({...library,groups:library.groups.filter(g=>g.id!==group().id)},undefined,'');});
  action('export',async()=>{
    if(!ready || working || session.busy || !session.state || dirty())return;
    const row=group(),targets=groupPrinterTargets(library,row.id);working=true;sync();say(`Exporting ${row.name}…`);
    try {const result=await session.convertSavedTargets(targets,session.state.plateId,row.name);
      say(result?`${result.multi.filter(r=>!r.skipped).length} projects saved; ${result.multi.filter(r=>r.skipped).length} skipped. Review the ZIP report.`:'No group download was produced. Check the conversion status.');}
    finally {working=false;}
  });
  action('backup',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:'application/json'}));
    const link=doc.createElement('a');link.href=url;link.download='yab3d-printer-targets.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  $('restore').addEventListener('change',async event=>{if(working || session.busy)return;try {
    const file=event.target.files?.[0];if(!file)return;
    working=true;sync();
    if(file.size>MAX_TARGET_LIBRARY_BYTES)throw Error('Saved target library exceeds 1 MB.');
    const next=validateTargetLibrary(JSON.parse(await file.text()));commit(next,'','');
  }catch(error){say(error.message);}finally{working=false;event.target.value='';sync();}});
  function refresh(){try{store??=createPrinterTargetStore();library=store.load();ready=true;render();say('Saved targets loaded from this browser.');}catch(error){ready=false;say(error.message);sync();}}
  action('refresh',refresh);
  $('target').addEventListener('change',showTarget);$('group').addEventListener('change',showGroup);
  $('group-name').addEventListener('input',sync);$('members').addEventListener('change',sync);
  refresh();
  return {sync,refresh};
}
