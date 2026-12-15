const icons={select:'<path d="m5 3 14 9-7 1-3 7z"/>',colour:'<path d="m14 3 7 7-10 10H4v-7zM11 6l7 7M3 21h18"/>',split:'<path d="M3 4h7v6H3zM14 14h7v6h-7zM18 3 6 21"/>',arrange:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'};
const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
import {fitCompleteSets,fitOnOnePlate,waitForMeasuredState} from './auto-layout.js';
import {colourName} from '../../web/shared/assignment.js';
import {mountShapeTool} from './shape-tool.js';
import {mountJointTool} from './joint-tool.js';
import {mountBoundaryTool} from './boundary-tool.js';
import {mountSplitPreview} from './split-preview-tool.js';
import {createInspectionView} from './inspection-view.js';
import {noSplitReason} from './split-result.js';
import {mountMoveTool} from './move-tool.js';
export function mountStudio({view,engine,kind,api,objects,setPanel}){
  const doc=view.stage.ownerDocument,make=view.make;
  let multiple=false,preferredColour='',preferredShape=false,colourDirty=false,shape=null,jointTool=null,boundary=null,splitPreview=null;
  const inspection=createInspectionView({stage:view.stage,make:view.make});
  let regions=[],regionPending=false,regionWorker=null,regionRequest=0,regionKey='';const regionCache=new WeakMap();
  let mode='select',selectionKey='',knownSource=null,working=false,committing=false,worker=null,rejectPending=null,baseColours=null,sourceColours=null,previewPending=false,previewRequest=0,undo=[],redo=[],redoOrder=[],reselect=[],lastAngle=90,request=0;const superseded=new Set();
  const tools=make('nav',{class:'studio-toolstrip','aria-label':'Model tools'},Object.entries({select:'Select',colour:'Colour',split:'Split',arrange:'Arrange'}).map(([key,label])=>`<button data-studio-tool="${key}" aria-pressed="${key===mode}" title="${label}">${svg(key)}<span>${label}</span></button>`).join('')+'<button data-studio-undo title="Undo model edit (Ctrl+Z)" aria-label="Undo model edit" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5-5 5 5 5M3 10h10a6 6 0 0 1 0 12"/></svg></button><button data-studio-redo title="Nothing to redo" aria-label="Redo" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 5 5-5 5M21 10H11a6 6 0 0 0 0 12"/></svg></button>');
  view.stage.append(tools);
  const panel=make('section',{'data-task':'edit',hidden:'','aria-label':'Selected objects'},'<div class="task-heading"><h1 data-edit-heading>Objects</h1><p data-selection-title>Choose an object on the canvas.</p></div><button data-multi-select aria-pressed="false">Select multiple</button><p class="hint" data-multi-hint hidden>Tap objects on the canvas or in the list to add or remove them from the selection.</p><div data-selection-controls></div><div data-tool-settings></div><p class="studio-message" role="status" aria-live="polite"></p><div class="studio-apply" hidden><button data-edit-cancel>Cancel</button><button class="primary" data-edit-apply>Apply colour</button></div><details class="studio-objects" open><summary>Objects on this plate <span data-scene-count></span></summary><div data-scene-list></div></details>');
  view.panels.edit=panel;view.inspector.append(panel);
  // Completed edit feedback belongs to the model, not to a disposable tool preview.
  // Keep it visible when Select or another feature replaces the settings panel.
  let repairTargets=[];
  const outcome=make('div',{class:'studio-edit-outcome',hidden:'',role:'status','aria-live':'polite','aria-atomic':'true'},'<strong></strong><button type="button" aria-label="Dismiss edit result">Dismiss</button><p></p><button type="button" data-repair-result hidden>Repair mesh</button>');
  view.inspector.prepend(outcome);
  outcome.querySelector('button').addEventListener('click',()=>{outcome.hidden=true;});
  outcome.querySelector('[data-repair-result]').addEventListener('click',()=>repairSelected(repairTargets));
  function showOutcome(title,detail,ids=[]){repairTargets=ids;outcome.querySelector('[data-repair-result]').hidden=!ids.length;outcome.querySelector('strong').textContent=title;outcome.querySelector('p').textContent=detail;outcome.hidden=false;}
  panel.querySelector('[data-selection-controls]').append(objects.element);
  const oldUndo=objects.element.querySelector('[data-object-edit=undo]');if(oldUndo)oldUndo.hidden=true;
  const settings=panel.querySelector('[data-tool-settings]'),message=panel.querySelector('.studio-message'),actions=panel.querySelector('.studio-apply');
  const autoResult=make('section',{class:'studio-auto-result',hidden:'','aria-label':'Automatic separation result'},'<strong data-auto-summary></strong><p class="hint"></p><details><summary>Notes on this split</summary><ul></ul></details>');message.after(autoResult);
  function showAutoReport(reports,container=panel,previewOnly=false){
    if(!reports.length){autoResult.hidden=true;return;}
    const assembly=reports.some(r=>r.strategy==='assembly'),separated=reports.reduce((n,r)=>n+(r.separated?.length||0),0),existing=reports.reduce((n,r)=>n+(r.disconnected||0),0),retained=reports.flatMap(r=>(r.retained||[]).map(p=>({...p,name:r.name}))).sort((a,b)=>Number(!!a.informational)-Number(!!b.informational));
    autoResult.hidden=false;
    autoResult.querySelector('[data-auto-summary]').textContent=separated?`${separated} ${assembly?'larger':'coloured'} part${separated===1?'':'s'} ${previewOnly?'ready to separate':'separated'}`:existing?`${existing} existing pieces ${previewOnly?'ready to separate':'separated'}`:`No safe ${assembly?'larger-part':'automatic colour'} split found`;
    const blocking=retained.filter(r=>!r.informational),kept=[...new Set(blocking.map(r=>r.colour).filter(Boolean))].map(n=>colourName(palette()[n-1]||'#FFFFFF'));
    const neck=reports.some(r=>r.separated?.some(p=>p.method==='neck-plane'));
    autoResult.querySelector('p').textContent=neck?'A straight cut through a narrow section keeps the colours on both pieces. Review the joining face in the split preview.':retained.length&&!blocking.length?'Every colour was separated. See the notes below.':retained.length?`${kept.length?`${kept.join(' and ')} regions remain attached.`:'Some regions stayed attached.'} See the reasons below.${separated||existing?' They stay on the body when it is duplicated.':' Your model and quantities are unchanged.'}`:'The main body and its remaining paint are preserved.';
    autoResult.querySelector('details').hidden=!retained.length;autoResult.querySelector('details').open=!separated&&!existing;
    const list=autoResult.querySelector('ul');list.replaceChildren();const grouped=new Map();
    for(const row of retained){const key=`${row.colour?`${colourName(palette()[row.colour-1]||'#FFFFFF')} — `:''}${row.reason}`,count=grouped.get(key)||0;grouped.set(key,count+row.count);}
    for(const [reason,count]of grouped){const item=make('li');item.textContent=`${reason}${count>1?` (${count} regions)`:''}`;list.append(item);}
    if(previewOnly)container.append(autoResult);else if(container===panel)message.after(autoResult);else container.querySelector('.task-heading').after(autoResult);
  }
  const palette=()=>kind==='converter'?engine.session.state?.colours||[]:engine.state.project?.colors||[];
  const state=()=>engine.workbenchObjects();
  const selected=()=>{const s=state(),visible=new Set(s.objects.filter(o=>(s.quantities[o.objectId]??1)*s.copies>0).map(o=>String(o.objectId)));return objects.selected().filter(id=>visible.has(String(id)));};
  const snapshot=()=>({file:api.source(),context:api.context(),settings:engine.workbenchCaptureSettings?.()});
  const sourceName=(colour,i)=>`Colour ${i+1} · ${colour}`;
  const commonColours=()=>{const s=state(),ids=selected();return palette().map((colour,i)=>({colour,index:i+1})).filter(c=>ids.every(id=>{const o=s.objects.find(o=>String(o.objectId)===id);return !o?.colours?.length||o.colours.some(v=>Number(v.extruder)===c.index);}));};
  const splitMethod=()=>settings.querySelector('[data-split-method]')?.value||'cut';
  const isAutomatic=(method=splitMethod())=>['auto-assembly','auto-separate'].includes(method);
  const splitOperation=()=>splitMethod()==='by-colour'?settings.querySelector('[data-colour-action]').value:splitMethod();
  const autoFinish=()=>settings.querySelector('[data-auto-finish]')?.value||'once';
  const applyLabel=()=>mode==='colour'?'Apply colour':splitMethod()==='boundary'?'Separate at boundary':splitMethod()==='by-shape'?(shape?.label||'Separate selection'):isAutomatic()?({once:'Separate automatically',fill:'Separate & fill plate',sequential:'Separate & prepare plates'}[autoFinish()]):splitOperation()==='remove-colour'?'Remove coloured part':splitMethod()==='by-colour'?'Separate colour':'Split objects';
  const chosenRegion=()=>regions.find(r=>r.id===settings.querySelector('[data-region-piece]')?.value);
  function stopRegions(){regionRequest++;regionWorker?.terminate();regionWorker=null;regionPending=false;regionKey='';regions=[];}
  function regionFeedback(){const selected=chosenRegion();message.textContent=selected?.error?`${selected.error} This region has not been changed.`:regions.length>1?'Choose one region. Other areas using this colour stay on the model. The highlight is a simplified preview.':'';}
  async function loadRegions(){
    const from=settings.querySelector('[data-region-colour]')?.value,file=api.source(),ids=selected();
    const key=`${from}|${ids.join(',')}`;if(key===regionKey)return;
    stopRegions();regionKey=key;const picker=settings.querySelector('[data-region-piece]');if(!picker)return;
    picker.replaceChildren(new Option('Checking colour regions…',''));
    if(!from){picker.replaceChildren(new Option('Choose a colour first',''));sync();return;}
    if(ids.length!==1){message.textContent='Select one object to choose a painted region.';sync();return;}
    if(!file)return;
    const stamp=regionRequest;regionPending=true;message.textContent='Checking the separate regions of this colour…';sync();
    try{
      let cache=regionCache.get(file);if(!cache){cache=new Map();regionCache.set(file,cache);}
      let result=cache.get(key);
      if(!result){const bytes=await file.arrayBuffer();if(stamp!==regionRequest)return;
        result=await new Promise((resolve,reject)=>{regionWorker=new Worker(new URL('./model-edit-worker.js',import.meta.url),{type:'module'});regionWorker.onmessage=({data})=>{if(data.progress){message.textContent=data.progress;return;}data.error?reject(Error(data.error)):resolve(data.regions);};regionWorker.onerror=()=>reject(Error('Region checking stopped. Choose the colour again to retry.'));regionWorker.postMessage({bytes,options:{operation:'inspect-regions',plateId:api.context().plateId,objectIds:ids,from}},[bytes]);});
        cache.set(key,result);
      }
      if(stamp!==regionRequest)return;regions=result;
      picker.replaceChildren(new Option(regions.length>1?'Choose a region':'Selected region',''));
      regions.forEach((r,i)=>picker.add(new Option(`Region ${i+1} · ${r.size.map(n=>n.toFixed(1)).join(' × ')} mm${r.error?' · needs slicer editing':''}`,r.id)));
      if(regions.length===1)picker.value=regions[0].id;
      if(!regions.length)throw Error('This object has no regions in that colour.');
      regionFeedback();
    }catch(e){if(stamp===regionRequest){regionKey='';message.textContent=e.message;}}
    finally{if(stamp===regionRequest){regionWorker?.terminate();regionWorker=null;regionPending=false;preview();sync();}}
  }
  function loadSourcePreview(){const stamp=++previewRequest;previewPending=true;engine.workbenchSourceColours().then(colours=>{if(stamp!==previewRequest)return;sourceColours=colours;previewPending=false;preview();sync();}).catch(error=>{if(stamp!==previewRequest)return;previewPending=false;message.textContent=error.message;sync();});}
  function restorePreview(){splitPreview?.invalidate();boundary?.destroy();boundary=null;inspection.hide();jointTool?.invalidate();colourDirty=false;shape?.destroy();shape=null;stopRegions();previewRequest++;previewPending=false;sourceColours=null;const p=state().preview;if(p){p.suppressSelection=false;if(baseColours&&baseColours.length===p.lastPositions?.length)p.setColors(baseColours);p.requestDraw();}baseColours=null;}
  function show(next){
    if(working)return;
    restorePreview();mode=next;message.textContent='';
    // With one object on the plate there is nothing to choose: start editing it.
    if(['colour','split'].includes(next)&&!selected().length){const p=state().preview;if(p?.pickRanges.length===1){p.selectRange(0);objects.sync();}}
    for(const b of tools.querySelectorAll('[data-studio-tool]'))b.setAttribute('aria-pressed',String(b.dataset.studioTool===mode));
    if(next==='arrange'){setPanel('layout');return;}
    setPanel('edit');render();
  }
  function render(){
    boundary?.destroy();boundary=null;splitPreview?.destroy();splitPreview=null;
    jointTool?.destroy();jointTool=null;
    const s=state(),ids=selected(),colours=palette();
    panel.dataset.editing=String(['colour','split'].includes(mode)&&ids.length>0);
    panel.querySelector('[data-edit-heading]').textContent={select:'Objects',colour:'Colour selection',split:'Split selection'}[mode]||'Objects';
    const names=ids.map(id=>s.objects.find(o=>String(o.objectId)===id)?.name||`Object ${id}`);
    panel.querySelector('[data-selection-title]').textContent=!ids.length?'Click an object on the canvas or choose it below.':ids.length===1?names[0]:`${ids.length} copies selected`;
    objects.element.hidden=mode!=='select';actions.hidden=!['colour','split'].includes(mode)||!ids.length;settings.replaceChildren();
    if(mode==='select'){
      const quick=make('div',{class:'studio-colour-select'},'<h2>Select single-colour objects</h2><div class="studio-region-swatches" data-find-colours></div><p class="hint">Select whole objects by their original colour, then remove or duplicate them.</p><button data-open-colour-split>Separate a painted colour…</button>');
      let count=0;
      colours.forEach((colour,i)=>{const matches=s.objects.filter(o=>(s.quantities[o.objectId]??1)*s.copies>0&&!o.undecodable&&o.colours?.length===1&&Number(o.colours[0].extruder)===i+1);if(!matches.length)return;count++;const b=make('button',{'data-find-colour':String(i+1),title:sourceName(colour,i)},`<i aria-hidden="true"></i><span>Colour ${i+1}</span>`);b.style.setProperty('--swatch',colour);quick.querySelector('[data-find-colours]').append(b);});
      if(!count){quick.querySelector('h2').textContent='Remove part of a model';quick.querySelector('.hint').textContent='Choose a painted colour to detach or remove just that region. The rest of the object stays.';}
      if(ids.length===1)quick.append(make('button',{'data-open-shape-split':''},'Select parts by shape…'));
      // Turning is a whole-object edit, offered as soon as something is selected.
      if(ids.length){const turn=make('div',{class:'studio-turn'},'<h2>Move, turn &amp; resize</h2><div class="studio-turn-row"><button type="button" data-turn="flat">Lay flat</button><label class="studio-angle">Angle (°)<input type="number" data-turn-angle min="-360" max="360" step="1" value="90"></label></div><div class="studio-turn-row studio-turn-axes"><button type="button" data-turn="0" title="Turn about the left–right axis by the angle above" aria-label="Tip forwards or backwards about X">Tip X</button><button type="button" data-turn="1" title="Turn about the front–back axis by the angle above" aria-label="Tip sideways about Y">Tip Y</button><button type="button" data-turn="2" title="Turn on the plate by the angle above" aria-label="Spin on the plate about Z">Spin Z</button></div><p class="hint">Drag the selected object on the plate, or type where its centre should sit, measured from the front-left corner. Lay flat rests the object on its largest flat face. Tip and Spin turn by the angle shown; a negative angle turns the other way. All copies of the object turn together; painting is kept. Undo restores the previous orientation.</p><div class="studio-position" hidden><label>X (mm)<input type="number" data-move-x step="0.5"></label><label>Y (mm)<input type="number" data-move-y step="0.5"></label><button type="button" data-move-apply>Move</button></div><div class="studio-scale"><label>Size (%)<input type="number" data-scale-percent min="10" max="1000" step="1" value="100"></label><button type="button" data-scale-apply>Resize</button></div><p class="hint" data-scale-result role="status"></p>');settings.append(turn);
        const single=ids.length===1?s.objects.find(o=>String(o.objectId)===ids[0]):null,size=single?.bounds?single.bounds.max.map((n,i)=>n-single.bounds.min[i]):null,readout=()=>{const percent=Number(turn.querySelector('[data-scale-percent]').value);turn.querySelector('[data-scale-result]').textContent=size&&Number.isFinite(percent)&&percent>0?`${size.map(n=>n.toFixed(1)).join(' × ')} mm now · ${size.map(n=>(n*percent/100).toFixed(1)).join(' × ')} mm at ${percent}%`:'Every dimension changes by the same amount. Pins and sockets added earlier are resized too.';};
        turn.querySelector('[data-scale-percent]').addEventListener('input',readout);readout();turn.querySelector('[data-turn-angle]').value=String(lastAngle);
        // Typed position for the one selected object, measured to its centre from the front-left corner.
        const spot=mover?.selected();if(spot){const row=turn.querySelector('.studio-position');row.hidden=false;row.querySelector('[data-move-x]').value=spot.centre[0].toFixed(1);row.querySelector('[data-move-y]').value=spot.centre[1].toFixed(1);row.querySelector('[data-move-x]').max=String(spot.width);row.querySelector('[data-move-y]').max=String(spot.depth);}}
      settings.append(quick);return;
    }
    if(!ids.length){settings.append(make('p',{class:'hint'},'Select the copies you want to change. Shift-click adds to your selection.'));return;}
    if(mode==='colour'){
      settings.innerHTML='<label class="studio-field">Paint area<select data-paint-area><option value="all">Whole selected objects</option></select></label><label class="studio-field">Filament colour<div class="studio-colour-input"><input type="color" value="#F58231" data-paint-colour aria-label="New filament colour"><span data-hex>#F58231</span></div></label><div class="studio-swatches" aria-label="Source filament colours"></div><p class="hint">Only the selected copies change. Choosing an existing colour reuses its filament.</p>';
      const area=settings.querySelector('[data-paint-area]');
      colours.forEach((c,i)=>area.add(new Option(`Replace colour ${i+1} · ${c}`,String(i+1))));
      for(const colour of colours){const b=make('button',{type:'button','aria-label':`Use ${colour}`,title:colour,'data-swatch':colour});b.style.setProperty('--swatch',colour);settings.querySelector('.studio-swatches').append(b);}
      settings.querySelector('[data-paint-colour]').value=colours[0]||'#F58231';
      settings.querySelector('.hint').textContent='Choose a swatch to preview a colour on these copies, then Apply. Undo or Cancel restores their paint. Export palette replacements still apply.';
      panel.querySelector('[data-edit-apply]').textContent='Apply colour';
      loadSourcePreview();
    }else if(mode==='split'){
      settings.innerHTML='<label class="studio-field">Split method<select data-split-method><option value="by-colour">By painted colour</option><option value="cut">Plane cut</option><option value="separate">Disconnected parts</option></select></label><div data-region-settings><label class="studio-field">Colour to separate<select data-region-colour aria-label="Colour to separate"><option value="">Choose a source colour</option></select></label><div class="studio-region-swatches" data-region-swatches aria-label="Choose a source colour"></div><label class="studio-field">Painted region<select data-region-piece aria-label="Painted region"><option value="">Choose a colour first</option></select></label><label class="studio-field">What to do<select data-colour-action><option value="separate-colour">Keep both parts</option><option value="remove-colour">Remove this coloured part</option></select></label></div><div data-plane-settings hidden><label class="studio-field">Direction<select data-cut-axis><option value="2">Horizontal · Z</option><option value="0">Left / right · X</option><option value="1">Front / back · Y</option></select></label><label class="studio-field">Cut position <output data-cut-label>50%</output><input type="range" min="1" max="99" step="0.5" value="50" data-cut-position></label></div><div data-joint-settings></div><p class="hint" data-split-hint></p>';
      const area=settings.querySelector('[data-region-colour]');
      jointTool=mountJointTool({root:settings.querySelector('[data-joint-settings]'),source:api.source,options:editOptions,busy:()=>working||state().busy,changed:sync});
      const method=settings.querySelector('[data-split-method]');method.prepend(new Option('Automatic · larger assembly parts','auto-assembly'),new Option('Automatic · painted regions','auto-separate'));method.value=preferredColour?'by-colour':'auto-assembly';
      // Repair is an occasional first aid step, so it sits folded beneath the split flow.
      const repair=make('details',{class:'studio-repair-tools'},'<summary>Mesh problems? Repair first</summary><button type="button" data-repair-selected>Repair mesh</button><p class="hint">Fix duplicate faces and tiny pinched joins before splitting. Local adjustments are at most 0.001 mm. Undo restores the original.</p>');settings.append(repair);
      const step=(node,number,title)=>node.prepend(make('h2',{class:'split-step'},`<b>${number}</b>${title}`));
      step(settings,1,'Choose how to split');
      method.append(new Option('By shape · review parts','by-shape'));if(preferredShape)method.value='by-shape';preferredShape=false;
      method.append(new Option('Draw boundary · place points','boundary'));
      const boundaryRoot=make('div',{'data-boundary-settings':''});method.closest('label').after(boundaryRoot);
      boundary=mountBoundaryTool({root:boundaryRoot,make,source:api.source,context:api.context,ids:selected,inspection,busy:()=>working||state().busy,changed:()=>{splitPreview?.invalidate();sync();}});
      const previewRoot=make('div',{'data-split-preview-settings':'',class:'split-preview-controls'});settings.querySelector('[data-joint-settings]').before(previewRoot);
      splitPreview=mountSplitPreview({root:previewRoot,source:api.source,options:editOptions,inspection,busy:()=>working||state().busy,changed:sync,reports:reports=>showAutoReport(reports,previewRoot,true),returnToEdit:()=>{if(splitMethod()==='boundary')boundary?.resume();}});
      step(previewRoot,2,'Preview the pieces');step(settings.querySelector('[data-joint-settings]'),3,'Connect them');
      const shapeRoot=make('div',{'data-shape-settings':''});method.closest('label').after(shapeRoot);
      shape=mountShapeTool({root:shapeRoot,make,state,source:api.source,context:api.context,ids:selected,preview,changed:sync,message,palette,busy:()=>working});
      const automatic=make('div',{'data-auto-settings':''},'<p class="hint">Checks disconnected pieces and each painted region. Separates what can be closed safely; the main body and unsuitable paint patches stay intact.</p><label class="studio-field">After separating<select data-auto-finish><option value="once">Keep one set of parts</option><option value="fill">Fill one plate with complete sets</option><option value="sequential">Fill sequential colour-group plates</option></select></label><p class="hint" data-auto-fill-help>All colours are checked in one pass. Undo restores the complete model.</p><div data-inlay-settings><label class="studio-field">Smallest part to separate<select data-min-area><option value="0">Any size</option><option value="25">25 mm² (a 5 mm square)</option><option value="100" selected>100 mm² (a 10 mm square)</option><option value="250">250 mm² (a 16 mm square)</option></select></label><p class="hint">Smaller colours stay painted on the body, so there are fewer tiny parts to print and glue.</p><label class="studio-check"><input type="checkbox" data-inlay> Sink surface colours into the body as inlays</label><label class="studio-field" data-inlay-depth-row hidden>Inlay depth<select data-inlay-depth><option value="0.6">0.6 mm</option><option value="0.8" selected>0.8 mm</option><option value="1.2">1.2 mm</option></select></label><p class="hint">For colours that are only painted on, with no shape of their own. Each becomes a thin part, and the body keeps a matching pocket. The fit is exact, so print a test before a full set.</p></div>');area.closest('[data-region-settings]').before(automatic);
      settings.querySelector('[data-add-pin]').checked=!preferredColour;
      for(const {colour,index} of commonColours()){area.add(new Option(sourceName(colour,index-1),String(index)));const b=make('button',{'data-region-colour-button':String(index),'aria-label':sourceName(colour,index-1),'aria-pressed':'false'},`<i aria-hidden="true"></i><span>${index}</span>`);b.style.setProperty('--swatch',colour);settings.querySelector('[data-region-swatches]').append(b);}
      if(preferredColour&&commonColours().some(c=>String(c.index)===preferredColour))area.value=preferredColour;
      preferredColour='';if(!isAutomatic())loadSourcePreview();
      panel.querySelector('[data-edit-apply]').textContent='Split objects';
    }
    preview();
  }
  function preview(){
    if(!['colour','split'].includes(mode)||working)return;
    const p=state().preview;
    if(!baseColours)baseColours=p?.lastColors?.slice();
    const source=sourceColours?.length===baseColours?.length?sourceColours:baseColours;
    const colours=source?.slice(),ranges=p?.lastPositions&&colours?[...p.selectedRanges].map(i=>p.pickRanges[i]).filter(Boolean):[];
    if(mode==='colour'){
      const hex=settings.querySelector('[data-paint-colour]').value,from=settings.querySelector('[data-paint-area]').value;
      settings.querySelector('[data-hex]').textContent=hex.toUpperCase();
      if(!colourDirty){sync();return;}
      const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),hexSource=palette()[Number(from)-1];
      const match=hexSource?[1,3,5].map(i=>parseInt(hexSource.slice(i,i+2),16)/255):null;
      for(const r of ranges)for(let i=r.start*3;i<(r.start+r.count)*3;i+=3)if(!match||match.every((c,j)=>Math.abs(c-source[i+j])<.015))colours.set(rgb,i);
    }else if(mode==='split'){
      const method=splitMethod(),axis=Number(settings.querySelector('[data-cut-axis]').value),position=Number(settings.querySelector('[data-cut-position]').value),removing=splitOperation()==='remove-colour';
      settings.querySelector('[data-plane-settings]').hidden=method!=='cut';settings.querySelector('[data-cut-label]').textContent=`${position}%`;
      settings.querySelector('[data-region-settings]').hidden=method!=='by-colour';settings.querySelector('[data-joint-settings]').hidden=method==='separate'||removing;
      settings.querySelector('[data-auto-settings]').hidden=!isAutomatic();
      settings.querySelector('[data-inlay-settings]').hidden=method!=='auto-separate';settings.querySelector('[data-inlay-depth-row]').hidden=!settings.querySelector('[data-inlay]').checked;
      settings.querySelector('[data-auto-settings]>.hint').textContent=method==='auto-assembly'?'Finds larger parts from the shape, keeping their colours. If curved joins cannot be closed, it tries one straight cut through a narrow section. Use Preview split to check the proposed pieces and connectors.':'Checks disconnected pieces and each painted region. Separates what can be closed safely; the main body and unsuitable paint patches stay intact.';
      settings.querySelector('[data-shape-settings]').hidden=method!=='by-shape';
      settings.querySelector('[data-boundary-settings]').hidden=method!=='boundary';
      settings.querySelector('[data-split-preview-settings]').hidden=removing||(method==='by-shape'&&shape?.painting);
      if(method==='boundary')settings.querySelector('[data-joint-settings]').hidden=!boundary?.ready;
      if(method==='by-shape'){settings.querySelector('[data-joint-settings]').hidden=shape?.painting||!shape?.ready;shape?.paint(colours,source);}
      settings.querySelector('[data-pin-side]').closest('label').hidden=isAutomatic();
      settings.querySelector('[data-auto-fill-help]').textContent=autoFinish()==='once'?(method==='auto-assembly'?'Parts can keep several colours. Undo restores the complete model.':'All colours are checked in one pass. Undo restores the complete model.'):autoFinish()==='fill'?'Adds matching quantities of every piece, up to 64 per part. Other objects keep their quantities. The fit uses your printer, spacing and reserved areas.':'Fits complete sets, up to 64 per part: single-colour pieces share sequential groups; multicoloured bodies get a separate by-layer job. Check head clearance in your slicer.';
      settings.querySelector('[data-pin-settings]').hidden=!settings.querySelector('[data-add-pin]').checked;
      settings.querySelector('[data-pin-side]').options[0].textContent=['by-colour','by-shape','boundary'].includes(method)?'Selected part':'Upper / positive half';settings.querySelector('[data-pin-side]').options[1].textContent=['by-colour','by-shape','boundary'].includes(method)?'Remaining model':'Lower / negative half';
      settings.querySelector('[data-split-hint]').textContent=method==='cut'?'Cuts through the object and closes both faces. Both parts stay on this plate.':method==='by-colour'?(removing?'Removes the highlighted coloured region and closes the remaining model. Undo brings it back.':'Follows the original paint boundary and closes both parts. Best for protruding parts such as a stalk; flat paint patches cannot be detached.'):'Separates existing disconnected pieces without changing their painting. Turn to By painted colour for a part joined to the model.';
      if(isAutomatic())settings.querySelector('[data-split-hint]').textContent='Each join is checked. If it cannot hold the chosen connector, that region stays attached. Turn connectors off to try separation without them.';
      if(['by-shape','boundary'].includes(method))settings.querySelector('[data-split-hint]').textContent='';
      if(method==='cut')for(const r of ranges){let lo=Infinity,hi=-Infinity;for(let i=r.start*3+axis;i<(r.start+r.count)*3;i+=3){lo=Math.min(lo,p.lastPositions[i]);hi=Math.max(hi,p.lastPositions[i]);}const cut=lo+(hi-lo)*position/100;for(let i=r.start*3;i<(r.start+r.count)*3;i+=9){const side=(p.lastPositions[i+axis]+p.lastPositions[i+3+axis]+p.lastPositions[i+6+axis])/3>cut,rgb=side?[.34,.64,.85]:[.94,.57,.28];for(let k=0;k<9;k++)colours[i+k]=.45*colours[i+k]+.55*rgb[k%3];}}
      if(method==='by-colour'){
        const from=settings.querySelector('[data-region-colour]').value,hex=palette()[Number(from)-1],match=hex?[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255):null,region=chosenRegion();
        for(const b of settings.querySelectorAll('[data-region-colour-button]'))b.setAttribute('aria-pressed',String(b.dataset.regionColourButton===from));
        if(match)for(const r of ranges){
          const bounds=state().objects.find(o=>String(o.objectId)===String(r.objectId))?.bounds,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
          for(let i=r.start*3;i<(r.start+r.count)*3;i+=3)for(let j=0;j<3;j++){min[j]=Math.min(min[j],p.lastPositions[i+j]);max[j]=Math.max(max[j],p.lastPositions[i+j]);}
          const offset=min.map((v,j)=>bounds?(v+max[j]-bounds.min[j]-bounds.max[j])/2:0);
          for(let i=r.start*3;i<(r.start+r.count)*3;i+=3){
            const yes=match.every((c,j)=>Math.abs(c-source[i+j])<.015)&&(!region||[0,1,2].every(j=>p.lastPositions[i+j]-offset[j]>=region.bounds.min[j]-.25&&p.lastPositions[i+j]-offset[j]<=region.bounds.max[j]+.25));
            if(!yes)for(let j=0;j<3;j++)colours[i+j]=source[i+j]*.18+.68;
          }
        }
      }
    }
    if(p&&colours){p.suppressSelection=true;p.setColors(colours);}sync();
  }
  async function loadSnapshot(saved){if(!await api.load(saved.file,{...saved.context,edit:true}))throw Error('The edited model could not be opened.');await engine.workbenchRestoreSettings?.(saved.settings);objects.history.reset();knownSource=api.source();setPanel('edit');}
  function editOptions(){
    const ids=selected();if(!ids.length)throw Error('Select an object first.');
    const options={objectIds:ids,plateId:api.context().plateId,operation:mode==='colour'?'colour':splitOperation(),from:mode==='colour'?settings.querySelector('[data-paint-area]')?.value||'all':settings.querySelector('[data-region-colour]')?.value,colour:settings.querySelector('[data-paint-colour]')?.value,axis:Number(settings.querySelector('[data-cut-axis]')?.value??2),position:Number(settings.querySelector('[data-cut-position]')?.value??50),inlay:splitOperation()==='auto-separate'&&settings.querySelector('[data-inlay]')?.checked?{depth:Number(settings.querySelector('[data-inlay-depth]').value)}:null,minArea:splitOperation()==='auto-separate'?Number(settings.querySelector('[data-min-area]')?.value||0):0};
    if(mode==='split'&&splitMethod()==='by-colour'){const region=chosenRegion();if(!region||region.error)throw Error(region?.error||'Choose one colour region first.');options.region=region.id;}
    if(mode==='split'&&splitMethod()==='by-shape'){if(!shape?.ready)throw Error('Choose shape regions first.');Object.assign(options,shape.options());}
    if(mode==='split'&&splitMethod()==='boundary'){if(!boundary?.ready)throw Error('Close the boundary first.');Object.assign(options,boundary.options());}
    if(mode==='split')options.orientPins=settings.querySelector('[data-orient-pins]')?.checked!==false;
    if(mode==='split'&&['cut','separate-colour','auto-separate','auto-assembly','shape-separate','boundary-separate'].includes(options.operation)){
      options.connector=jointTool?.settings()||null;
      if(options.connector&&isAutomatic(options.operation))options.connector.side='selected';
    }
    return options;
  }
  function repairSelected(ids=selected()){
    if(working||state().busy)return;
    if(!ids.length){show('split');message.textContent='Select an object to repair.';return;}
    show('split');apply('repair',ids);
  }
  function turnSelected(turn){const ids=selected();if(working||state().busy||!ids.length)return;apply('orient',ids,{turn});}
  async function apply(operation=null,targetIds=null,extra={}){
    const turning=operation==='orient';
    if(working||previewPending||regionPending||shape?.pending||boundary?.pending||splitPreview?.pending||jointTool?.pending||(!turning&&!['colour','split'].includes(mode)))return;
    const repairing=operation==='repair',s=state(),ids=targetIds||selected(),before=snapshot(),finish=autoFinish();if(!ids.length||!before.file)return;
    if(!repairing&&mode==='split'&&splitMethod()==='by-colour'&&!settings.querySelector('[data-region-colour]').value){message.textContent='Choose the source colour to separate.';return;}
    let options;try{options=repairing||turning?{operation,objectIds:ids,plateId:before.context.plateId,...extra}:editOptions();}catch(error){message.textContent=error.message;return;}
    autoResult.hidden=true;outcome.hidden=true;
    const recolouring=['colour','shape-colour'].includes(options.operation),splitting=!repairing&&!turning&&mode==='split'&&!['shape-colour','remove-colour'].includes(options.operation);let applied=false;
    const stamp=++request;working=true;splitPreview?.invalidate();if(!['by-shape','boundary'].includes(splitMethod()))restorePreview();message.textContent='Preparing your edit…';sync();
    try{
      // Regions the shape tool has already found are handed over, so the edit does not search for them again.
      if(String(options.operation).startsWith('shape-')&&shape?.faces){const known=await shape.faces();if(stamp!==request)return;if(known)options.regionFaces=known;}
      const bytes=await before.file.arrayBuffer();
      if(stamp!==request)return;
      const result=await new Promise((resolve,reject)=>{
        rejectPending=reject;
        worker=new Worker(new URL('./model-edit-worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>{if(data.progress){message.textContent=data.progress;return;}data.error?reject(Error(data.error)):resolve(data);};worker.onerror=()=>reject(Error('The editing worker stopped. Your current model is unchanged.'));
        worker.postMessage({bytes,options},[bytes]);
      });
      if(stamp!==request)return;
      if(!result.changes.length){
        if(repairing){showOutcome('No repair needed','The selected mesh passed the local edge checks. No changes were made.');message.textContent='No repair needed. Your model is unchanged.';return;}
        showAutoReport(result.reports||[]);
        message.textContent=`No parts were separated.${finish==='once'?'':' Filling was not started.'} Your model is unchanged.`;
        const reason=noSplitReason(result.reports);
        if(splitting)showOutcome('No split made',`Your model is unchanged. ${reason}`,result.reports?.some(r=>r.needsRepair)?ids:[]);
        return;
      }
      const quantities=Object.fromEntries(s.objects.map(o=>[o.objectId,(s.quantities[o.objectId]??1)*s.copies]));
      for(const c of result.changes){if(turning){const count=quantities[c.oldId]??1;quantities[c.oldId]=0;superseded.add(String(c.oldId));for(const n of c.created)quantities[n.id]=count;continue;}quantities[c.oldId]=Math.max(0,(quantities[c.oldId]??1)-1);for(const n of c.created)quantities[n.id]=1;
        // A repainted or repaired object replaces its original; Undo brings the original back.
        if((repairing||recolouring)&&!quantities[c.oldId])superseded.add(String(c.oldId));}
      const file=result.changes.length?new File([result.bytes],before.file.name,{type:before.file.type}):before.file;
      // A full replacement can keep the original grouped positions. If an old
      // copy remains, pack it separately from the repaired copy at that position.
      const keepArrangement=(repairing||(turning||recolouring)&&Object.values(quantities).every(n=>n<=1))&&result.changes.every(c=>!quantities[c.oldId])&&Object.values(quantities).every(n=>n<=1);
      // A replaced object (turned, repainted, repaired) keeps the spot it was placed in by hand.
      let manual=before.context.layout.manual;
      if(manual&&(turning||recolouring||repairing)){manual={...manual};for(const c of result.changes){if(c.created.length!==1||quantities[c.oldId])continue;for(const key of Object.keys(manual)){const [id,ordinal]=key.split(':');if(id===String(c.oldId)){manual[`${c.created[0].id}:${ordinal}`]=manual[key];delete manual[key];}}}}
      const next={...before,file,context:{...before.context,layout:{...before.context.layout,...(manual?{manual}:{}),copies:1,quantities,arrangement:keepArrangement?before.context.layout.arrangement:'objects'}}};
      committing=true;sync();
      restorePreview();
      try{await loadSnapshot(next);}catch(error){await loadSnapshot(before);throw error;}
      undo.push(before);if(undo.length>6)undo.shift();redo=[];redoOrder=[];applied=true;
      if(turning){
        mode='select';selectionKey='';reselect=result.changes.flatMap(c=>c.created.map(n=>String(n.id)));render();
        message.textContent=extra.turn?.scale?`Resized to ${Math.round(extra.turn.scale*100)}%. Check connector fit if this object has pins or sockets. Undo restores the previous size.`:extra.turn?.flat?'Laid flat on its largest face. Undo restores the previous orientation.':`Object turned ${extra.turn?.degrees}°. Undo restores the previous orientation.`;return;
      }
      if(repairing){
        const repairs=result.reports.flatMap(r=>r.repairs||[]),removed=repairs.reduce((n,r)=>n+r.duplicateFaces+r.zeroThicknessFaces+r.degenerateFaces,0),movement=Math.max(0,...repairs.map(r=>r.maxMovement));
        mode='select';selectionKey='';render();
        showOutcome('Mesh repaired',`${removed} redundant face${removed===1?'':'s'} removed. ${movement?`Largest surface adjustment: ${movement.toFixed(4)} mm. `:''}Edge checks passed; painting on the retained surface is preserved. Choose Split & connect to continue. Undo restores the original.`);
        message.textContent='Repair complete. Your original model is available through Undo.';return;
      }
      if(splitting){const count=result.changes.reduce((n,c)=>n+c.created.length,0);showOutcome(`Split complete · ${count} new parts`,'The parts are separate objects. Open Plates & arrange to review their positions. Undo restores the original model.');}
      if(isAutomatic(options.operation)){
        const changed=new Set(result.changes.map(c=>c.oldId)),fillIds=[...result.changes.flatMap(c=>c.created.map(n=>n.id)),...ids.filter(id=>!changed.has(id))];
        mode='select';selectionKey='';render();showAutoReport(result.reports||[]);
        message.textContent='Automatic separation complete. Undo restores the original model.';
        if(finish!=='once'){message.textContent='Measuring the separated parts before filling…';await waitForMeasuredState(state);}
        if(finish==='fill'){
          try{
            const current=state(),filled=await fitCompleteSets(current,fillIds,fitOnOnePlate,async()=>{message.textContent='Finding how many complete sets fit…';await new Promise(resolve=>setTimeout(resolve,0));});
            current.apply({quantities:filled.quantities,copies:1,arrangement:'objects'});
            objects.history.reset();
            message.textContent=`${filled.sets} complete set${filled.sets===1?'':'s'} fitted on the plate. Other object quantities are unchanged. Undo restores the original model.`;
          }catch(error){message.textContent=`Separation kept; the plate was not filled. ${error.message}`;}
        }else if(finish==='sequential'){
          mode='arrange';setPanel('layout');showAutoReport(result.reports||[],view.panels.layout);
          await api.preparePlates({mode:'sequential',fillIds});
        }
        return;
      }
      const jointLabel=options.connector?.kind==='dowel'?'matching sockets and separate upright dowels':options.connector?.kind==='sockets'?'matching sockets for your own pins':`an attached pin and matching socket${options.orientPins?' · pins facing upwards':''}`;
      mode='select';selectionKey='';message.textContent=['colour','shape-colour'].includes(options.operation)?'Colour applied to the selected regions or copies. Undo restores the original paint.':options.operation==='remove-colour'?'Coloured part removed; the remaining surface is closed. Undo restores it.':options.connector?`Parts separated with ${jointLabel}. Use Arrange for printing; Undo restores the original.`:'Parts separated. Use Arrange to prepare colour plates or sequential groups.';render();
      if(options.operation==='shape-colour'&&options.assignments?.length)paintNote(message.textContent);
    }catch(error){if(stamp===request){message.textContent=error.message;if(turning)showOutcome(extra.turn?.scale?'Not resized':'Not turned',error.message);else if(repairing)showOutcome('Repair not applied',error.message);else if(splitting)showOutcome(applied?'Parts separated; plate setup not completed':'Split not completed',error.message);}}finally{worker?.terminate();worker=null;rejectPending=null;working=false;committing=false;sync();}
  }
  // After colouring by number, say how the paint came out without a trip to the Check step.
  async function paintNote(base){
    if(kind!=='converter'||!engine.session?.checkPaint)return;
    for(let tries=0;tries<25;tries++){
      if(message.textContent!==base)return;
      const report=await engine.session.checkPaint(.5);
      if(report){if(message.textContent===base&&!report.error)message.textContent=`${base} ${paintSummary(report)}`;return;}
      await new Promise(resolve=>setTimeout(resolve,400));
    }
  }
  async function undoEdit(){if(working||!undo.length)return;working=true;restorePreview();message.textContent='Restoring your previous model…';try{const current=snapshot();await loadSnapshot(undo.at(-1));undo.pop();redo.push(current);redoOrder.push('model');autoResult.hidden=true;outcome.hidden=true;mode='select';selectionKey='';render();message.textContent='Model edit undone.';}catch(e){message.textContent=e.message;}finally{working=false;sync();}}
  async function redoEdit(){if(working||!redo.length)return;working=true;restorePreview();message.textContent='Reapplying your model edit…';try{const current=snapshot();await loadSnapshot(redo.at(-1));redo.pop();undo.push(current);if(undo.length>6)undo.shift();autoResult.hidden=true;outcome.hidden=true;mode='select';selectionKey='';render();message.textContent='Model edit redone.';}catch(e){message.textContent=e.message;}finally{working=false;sync();}}
  // Redo follows the order edits were undone in; entries a newer edit has invalidated are skipped.
  const canRedo=kind=>kind==='plate'?Boolean(objects.history?.canRedo):redo.length>0;
  const redoKind=()=>{while(redoOrder.length&&!canRedo(redoOrder.at(-1)))redoOrder.pop();return redoOrder.at(-1)||null;};
  async function redoCurrent(){if(working||state().busy||boundary?.pending||['colour','split'].includes(mode)&&selected().length)return;const next=redoKind();if(!next)return;redoOrder.pop();if(next==='plate')await objects.act('redo');else await redoEdit();sync();}
  const undoKind=()=>boundary?.canUndo?'boundary':shape?.canUndo?'shape selection':colourDirty?'colour preview':engine.workbenchBlends?.canUndo?'blend':objects.history?.canUndo?'plate':undo.length?'model':null;
  async function undoCurrent(){if(working||state().busy||boundary?.pending)return;if(boundary?.canUndo)boundary.undo();else if(shape?.canUndo){shape.undo();}else if(colourDirty){show('select');message.textContent='Colour preview undone. Original paint restored.';}else if(undoKind()==='blend')engine.workbenchBlends.undo();else if(undoKind()==='plate'){await objects.act('undo');redoOrder.push('plate');}else await undoEdit();sync();}
  let listStamp='';
  function sync(){
    const s=state();mover?.sync(s.preview?.ok===false?null:s.preview);const byShape=mode==='split'&&splitMethod()==='by-shape';panel.querySelector('[data-multi-select]').hidden=byShape;panel.querySelector('[data-edit-heading]').textContent=byShape?'Shape selection':mode==='split'?'Split selection':mode==='colour'?'Colour selection':'Objects';tools.hidden=!s.objects.length;if(s.preview)s.preview.selectionToggle=multiple;
    panel.querySelector('[data-multi-select]').setAttribute('aria-pressed',String(multiple));panel.querySelector('[data-multi-hint]').hidden=!multiple;
    const guide=objects.element.querySelector('[data-object-message]');if(guide&&/Shift-click/.test(guide.textContent))guide.textContent='Use Select multiple to pick several copies. Keyboard: Shift adds, Ctrl/Cmd toggles; Delete removes; Ctrl/Cmd+Z undoes.';
    const currentSource=api.source();if(!working&&currentSource!==knownSource){knownSource=currentSource;undo=[];redo=[];redoOrder=[];superseded.clear();baseColours=null;message.textContent='';autoResult.hidden=true;outcome.hidden=true;}
    if(reselect.length&&!working&&!s.busy&&s.preview?.pickRanges?.length){const index=s.preview.pickRanges.findIndex(r=>reselect.includes(String(r.objectId)));if(index>=0){reselect=[];s.preview.selectRange(index);objects.sync();}}
    const ids=selected(),key=JSON.stringify([s.key,ids]);
    if(!working&&!s.busy&&!api.loading&&key!==selectionKey){restorePreview();selectionKey=key;if(mode!=='arrange'){if(ids.length)setPanel('edit');render();}}
    const catalogue=JSON.stringify([s.key,s.objects.map(o=>[o.objectId,o.name]),s.quantities,s.copies,ids]);
    if(catalogue!==listStamp){listStamp=catalogue;if(mode==='select'&&!working)render();const list=panel.querySelector('[data-scene-list]');list.replaceChildren();let total=0;
      for(const o of s.objects){const count=(s.quantities[o.objectId]??1)*s.copies;if(!count)continue;total+=count;const b=make('button',{'data-scene-object':o.objectId,'aria-pressed':String(ids.includes(String(o.objectId)))});b.append(make('span',{},''),make('span',{},''));b.children[0].textContent=o.name||`Object ${o.objectId}`;b.children[1].textContent=`×${count}`;list.append(b);}
      panel.querySelector('[data-scene-count]').textContent=String(total);
    }
    const apply=panel.querySelector('[data-edit-apply]');apply.disabled=working||s.busy;apply.textContent=working?'Working…':applyLabel();
    outcome.querySelector('[data-repair-result]').disabled=working||s.busy||!repairTargets.every(id=>s.objects.some(o=>String(o.objectId)===String(id)&&(s.quantities[o.objectId]??1)*s.copies>0));
    panel.setAttribute('aria-busy',String(working));for(const b of tools.querySelectorAll('button')){b.disabled=working||s.busy;if(b.dataset.studioTool)b.setAttribute('aria-pressed',String(b.dataset.studioTool===mode));}const undoButton=tools.querySelector('[data-studio-undo]'),nextUndo=undoKind();undoButton.disabled=working||s.busy||!nextUndo;undoButton.setAttribute('aria-label',nextUndo?`Undo ${nextUndo} edit`:'Undo');undoButton.title=nextUndo?`Undo ${nextUndo} edit (Ctrl/Cmd+Z)`:'Nothing to undo';const redoButton=tools.querySelector('[data-studio-redo]'),nextRedo=['colour','split'].includes(mode)&&ids.length?null:redoKind();redoButton.disabled=working||s.busy||!nextRedo;redoButton.setAttribute('aria-label',nextRedo?`Redo ${nextRedo} edit`:'Redo');redoButton.title=nextRedo?`Redo ${nextRedo} edit (Ctrl/Cmd+Shift+Z)`:'Nothing to redo';
    for(const control of panel.querySelectorAll('input,select,button'))if(!control.closest('.workbench-object-tools'))control.disabled=working||s.busy;
    panel.querySelector('[data-edit-cancel]').disabled=committing;
    apply.disabled=working||s.busy||previewPending||regionPending||(mode==='colour'&&!colourDirty)||(mode==='split'&&splitMethod()==='by-colour'&&(!chosenRegion()||Boolean(chosenRegion().error)));
    const regionPicker=settings.querySelector('[data-region-piece]');if(regionPicker)regionPicker.disabled=working||s.busy||regionPending;
    if(mode==='split'&&splitMethod()==='by-shape'){if(!working)shape?.sync();apply.disabled=apply.disabled||!shape?.ready;}
    if(mode==='split'&&splitMethod()==='boundary'){boundary?.sync();apply.disabled=apply.disabled||!boundary?.ready;panel.querySelector('[data-multi-select]').hidden=true;panel.querySelector('[data-edit-heading]').textContent='Draw a split boundary';settings.querySelector('[data-joint-settings]').hidden=!boundary?.ready;}
    const canInspect=mode==='split'&&!previewPending&&!regionPending&&!shape?.pending&&!boundary?.pending&&(['cut','auto-separate','auto-assembly'].includes(splitMethod())||(splitMethod()==='by-colour'&&chosenRegion()&&!chosenRegion().error&&splitOperation()!=='remove-colour')||(byShape&&shape?.ready&&!shape.painting)||(splitMethod()==='boundary'&&boundary?.ready));
    jointTool?.sync({enabled:canInspect&&!splitPreview?.pending,automatic:isAutomatic(),plane:splitMethod()==='cut'});
    splitPreview?.sync({enabled:(canInspect||splitMethod()==='separate')&&!jointTool?.pending});
    apply.disabled=apply.disabled||Boolean(jointTool?.pending)||Boolean(splitPreview?.pending)||Boolean(boundary?.pending);
    objects.element.inert=working;
  }
  const mover=objects.history?.apply?mountMoveTool({getState:state,enabled:()=>mode==='select'&&!working&&!state().busy&&doc.body.dataset.workspaceMode!=='quick',history:objects.history,say:text=>{message.textContent=text;},changed:()=>sync()}):null;
  // Clicking an object that is already selected changes nothing in the selection, so open its panel here.
  let pressed=null;
  view.stage.addEventListener('pointerdown',e=>{pressed=e.target.closest?.('canvas')?[e.clientX,e.clientY]:null;},true);
  view.stage.addEventListener('pointerup',e=>{const start=pressed;pressed=null;if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)return;setTimeout(()=>{if(!working&&mode==='select'&&selected().length)setPanel('edit');},0);},true);
  tools.addEventListener('click',e=>{const b=e.target.closest('button');if(b?.dataset.studioTool)show(b.dataset.studioTool);if(b?.matches('[data-studio-undo]'))undoCurrent();if(b?.matches('[data-studio-redo]'))redoCurrent();});
  panel.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.matches('[data-multi-select]')){multiple=!multiple;sync();}
    if(b.dataset.swatch){colourDirty=true;settings.querySelector('[data-paint-colour]').value=b.dataset.swatch;preview();}
    if(b.dataset.regionColourButton){settings.querySelector('[data-region-colour]').value=b.dataset.regionColourButton;loadRegions();preview();}
    if(b.matches('[data-open-colour-split]'))show('split');
    if(b.matches('[data-open-shape-split]')){preferredShape=true;show('split');}
    if(b.matches('[data-move-apply]')){try{mover.moveTo(Number(settings.querySelector('[data-move-x]').value),Number(settings.querySelector('[data-move-y]').value));}catch(error){message.textContent=error.message;}return;}
    if(b.matches('[data-scale-apply]')){const percent=Number(settings.querySelector('[data-scale-percent]')?.value);if(!Number.isFinite(percent)||percent<10||percent>1000){message.textContent='Enter a size between 10% and 1000%.';return;}if(percent===100){message.textContent='The object is already at 100%. Enter a different size.';return;}turnSelected({scale:percent/100});return;}
    if(b.dataset.turn){if(b.dataset.turn==='flat'){turnSelected({flat:true});return;}const degrees=Number(settings.querySelector('[data-turn-angle]')?.value);if(!Number.isFinite(degrees)||Math.abs(degrees)>360||degrees%360===0){message.textContent='Enter an angle between -360° and 360°, other than a full turn.';return;}lastAngle=degrees;turnSelected({axis:Number(b.dataset.turn),degrees});return;}
    if(b.dataset.findColour){const s=state(),ids=new Set(s.objects.filter(o=>(s.quantities[o.objectId]??1)*s.copies>0&&!o.undecodable&&o.colours?.length===1&&Number(o.colours[0].extruder)===Number(b.dataset.findColour)).map(o=>String(o.objectId))),p=s.preview;
      if(p?.pickRanges.length){p.selectedRanges.clear();for(let i=0;i<p.pickRanges.length;i++)if(ids.has(String(p.pickRanges[i].objectId)))p.selectedRanges.add(i);p.selectedRange=[...p.selectedRanges][0]??null;p.onSelectionChange?.();p.requestDraw();objects.sync();sync();message.textContent=p.selectedRanges.size===1?'One single-colour object selected. Remove one deletes this whole object.':`${p.selectedRanges.size} single-colour copies selected. Remove selected deletes these whole objects.`;}
      else message.textContent='Select the matching objects by name below; 3D selection is unavailable in this browser.';
    }
    if(b.matches('[data-edit-cancel]')){if(committing)return;if(working){request++;worker?.terminate();rejectPending?.(Error('Cancelled'));working=false;message.textContent='Edit cancelled. Your model is unchanged.';}show('select');}
    if(b.matches('[data-edit-apply]'))apply();
    if(b.matches('[data-repair-selected]'))repairSelected();
    if(b.dataset.sceneObject){const p=state().preview;if(p?.pickRanges.length){p.selectRange(p.pickRanges.findIndex(r=>String(r.objectId)===b.dataset.sceneObject),e);objects.sync();}else{objects.element.querySelector('select').value=b.dataset.sceneObject;objects.element.querySelector('select').dispatchEvent(new Event('change'));}sync();}
  });
  settings.addEventListener('input',e=>{if(e.target.matches('[data-paint-colour]'))colourDirty=true;preview();});
  settings.addEventListener('change',e=>{
    if(e.target.matches('[data-split-method]')){
      stopRegions();shape?.destroy();boundary?.destroy();splitPreview?.invalidate();inspection.hide();
      shape=mountShapeTool({root:settings.querySelector('[data-shape-settings]'),make,state,source:api.source,context:api.context,ids:selected,preview,changed:sync,message,palette,busy:()=>working});
      boundary=mountBoundaryTool({root:settings.querySelector('[data-boundary-settings]'),make,source:api.source,context:api.context,ids:selected,inspection,busy:()=>working||state().busy,changed:()=>{splitPreview?.invalidate();sync();}});
      if(!isAutomatic())loadSourcePreview();
    }
    if(e.target.matches('[data-region-colour]'))loadRegions();if(e.target.matches('[data-region-piece]'))regionFeedback();preview();
  });
  return {sync,show,superseded,turnObjects(ids,turn){if(working||state().busy||!ids.length)return null;return apply('orient',ids.map(String),{turn});},hide(ids){superseded.clear();for(const id of ids||[])superseded.add(String(id));},get mode(){return mode;},get busy(){return working;},get pending(){return ['colour','split'].includes(mode)&&selected().length>0;},leavePanel(){if(!working&&['colour','split'].includes(mode)){restorePreview();mode='select';}},key(e){if(e.target?.closest?.('input,select,textarea,[contenteditable=true]'))return false;if(working){if(['Delete','Escape','z'].includes(e.key)){e.preventDefault();return true;}return false;}if(e.key==='Delete'&&['colour','split'].includes(mode)){e.preventDefault();message.textContent=mode==='split'?'To remove only a colour, choose “Remove this coloured part”. Cancel to delete whole objects.':'Apply or cancel the colour edit before deleting whole objects.';return true;}if(e.key==='Escape'){show('select');return true;}if((e.ctrlKey||e.metaKey)&&(e.shiftKey&&e.key.toLowerCase()==='z'||!e.shiftKey&&e.key.toLowerCase()==='y')){e.preventDefault();redoCurrent();return true;}if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){e.preventDefault();undoCurrent();return true;}return false;}};
}

/** One line on a paint check report: how many colours, and whether any stray specks need repainting. */
export function paintSummary(report){
  const colours=(report.colours||[]).filter(c=>c.area>0).length,specks=report.specks||0;
  return `Paint check: ${colours} colour${colours===1?'':'s'} on the model, ${specks?`${specks} stray speck${specks===1?'':'s'} narrower than ${report.maxWidthMm} mm. Open Check to repaint ${specks===1?'it':'them'} when you download.`:'no stray specks.'}`;
}
