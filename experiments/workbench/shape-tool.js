// Inspector and temporary highlighting for geometric part selection.
import {mountKit} from './kit-panel.js';
import {pickTriangle} from '../../web/shared/preview.js';
const cache=new WeakMap();
export function mountShapeTool({root,make,state,source,context,ids,preview,changed,message,palette,busy=()=>false}){
  root.innerHTML='<p class="hint">Find regions from the shape, even when they share a colour. Review the highlight before changing the model. Raised detail suits sculpted models; on sharp-cornered ones the corners can be picked up too.</p><label class="studio-field">Look for<select data-shape-kind><option value="">Parts divided by creases</option><option value="raised">Raised detail · flames, horns, lettering</option><option value="both">Raised detail, then the body in pieces</option></select></label><div class="shape-detection"><label class="studio-field">Detection detail<select data-shape-detail><option value="coarse">Fewer parts</option><option value="balanced">Balanced</option><option value="fine">More parts</option></select></label><button data-shape-detect>Detect parts</button></div><div data-shape-result hidden><div class="shape-selection-heading"><strong data-shape-count></strong><button data-shape-clear>Clear</button></div><label class="studio-field">Clicking a region<select data-shape-click><option value="">Selects it</option><option value="divide">Divides it into smaller regions</option><option value="spot">Cuts a round spot out of it · eyes, buttons</option><option value="join">Marks it to join with others</option></select></label><label class="studio-field" data-shape-spot-field hidden>Spot width (mm)<input type="number" data-shape-spot min="0.5" max="200" step="0.5" value="4"></label><button data-shape-join hidden>Join marked regions</button><p class="hint" data-shape-how>Click a region on the model. Shift/Ctrl adds or removes it; the buttons below work with touch too.</p><div class="shape-region-list" aria-label="Detected shape regions" data-shape-list></div><button data-shape-undo>Undo selection</button><label class="studio-field">With the selected regions<select data-shape-action><option value="shape-separate">Separate from the body</option><option value="shape-colour">Recolour selection</option><option value="shape-number">Colour by number</option></select></label><div data-shape-paint hidden><label class="studio-field">Filament colour<input type="color" data-shape-colour aria-label="Shape filament colour"></label><div class="studio-swatches" data-shape-swatches></div></div><p class="hint" data-shape-help>Selected regions are combined for the edit. A curved or flat surface patch may be suitable for colouring only.</p><div data-shape-kit></div></div>';
  const q=s=>root.querySelector(s);let result=null,raw=null,joins=[],splits=[],marked=new Set(),chosen=new Set(),assigned=new Map(),numbers=null,ring=null,spotTyped=false,kit=null,history=[],pending=false,request=0,worker=null,warm=null,positions=null,range=null,previousPick=null,attachedPreview=null,dead=false;
  const detail=()=>(q('[data-shape-kind]').value?q('[data-shape-kind]').value+':':'')+q('[data-shape-detail]').value;
  const numbering=()=>action()==='shape-number';
  const clicking=()=>q('[data-shape-click]').value;
  const action=()=>q('[data-shape-action]').value;
  q('[data-shape-list]').before(q('[data-shape-action]').closest('label'));q('[data-shape-list]').before(q('[data-shape-paint]'));
  q('[data-shape-colour]').value=palette()[0]||'#246B50';
  for(const c of palette()){const b=make('button',{'data-shape-swatch':c,'aria-label':`Use ${c}`});b.style.setProperty('--swatch',c);q('[data-shape-swatches]').append(b);}
  // Each step back holds the divisions, the joins and what the regions held, by the worker's names.
  const remember=()=>{history.push({splits:splits.map(s=>typeof s==='object'?{...s}:s),joins:joins.map(ids=>[...ids]),held:held()});if(history.length>30)history.shift();};
  const kitData=()=>result&&range&&positions&&!dead?{positions:positions.subarray(range.start*3,(range.start+range.count)*3),labels:result.previewRegions,regions:result.regions.map((r,i)=>({number:i+1,size:r.size})),name:source()?.yab3dDisplayName||source()?.name||'model'}:null;
  function select(next){remember();chosen=next;sync();preview();changed();}
  // Colour by number: a click gives the region the current colour; the same colour again clears it.
  function assign(label){
    const colour=q('[data-shape-colour]').value.toUpperCase();remember();
    if(assigned.get(label)===colour)assigned.delete(label);else assigned.set(label,colour);
    sync();preview();changed();
  }
  function pick({triangle,event}){
    if(dead||busy()||pending||!result||!range)return true;
    const index=triangle-range.start/3,label=result.previewRegions[index];
    if(label===undefined||label<0)return true;
    if(clicking()==='spot'){const at=triangle*9,seen=hitPoint(state().preview,triangle,event)||[0,1,2].map(a=>(positions[at+a]+positions[at+3+a]+positions[at+6+a])/3);edit(label,seen.map((v,a)=>v+(raw.offset?.[a]||0)));return true;}
    if(clicking()){edit(label);return true;}
    if(numbering()){assign(label);return true;}
    const next=event.shiftKey||event.ctrlKey||event.metaKey?new Set(chosen):new Set();
    if(next.has(label))next.delete(label);else next.add(label);select(next);return true;
  }
  // What the regions hold now, by the names the worker gave them, so it can be put back after they are renumbered.
  const held=()=>result?{chosen:[...chosen].flatMap(l=>result.regions[l].ids),assigned:[...assigned].map(([l,colour])=>[result.regions[l].ids,colour])}:{chosen:[],assigned:[]};
  // A divided region's pieces are named after it, so they take over its colour and selection.
  const within=(id,ids)=>ids.some(old=>id===old||id.startsWith(old+'.'));
  function show(keep){
    result=joinRegions(raw,joins);chosen=new Set();assigned=new Map();marked=new Set();
    result.regions.forEach((r,label)=>{
      if(r.ids.some(id=>within(id,keep.chosen)))chosen.add(label);
      const mine=keep.assigned.find(([ids])=>r.ids.some(id=>within(id,ids)));if(mine)assigned.set(label,mine[1]);
    });
    const list=q('[data-shape-list]');list.replaceChildren();
    result.regions.forEach((r,i)=>{const b=make('button',{'data-shape-region':String(i),'aria-pressed':'false'});b.append(make('span',{class:'shape-chip','data-shape-chip':''}),make('span',{class:'shape-name'},`Region ${i+1}`),make('span',{class:'shape-size'},r.size.map(n=>n.toFixed(1)).join(' × ')+' mm'));list.append(b);});
  }
  // Divide or join, depending on what a click is set to do.
  function edit(label,point=null){
    const region=result.regions[label];
    if(clicking()==='spot'){
      const width=Number(q('[data-shape-spot]').value);
      if(!point){message.textContent='Click the spot on the model itself, where its middle should be.';return;}
      if(!(width>=.5&&width<=200)){message.textContent='Choose a spot width from 0.5 to 200 mm.';return;}
      if(region.ids.length>1){message.textContent='Take this joined region apart first: set clicking to divide and click it.';return;}
      remember();splits.push({id:region.id,point:point.map(n=>Number(n.toFixed(4))),radius:width/2});detect({keep:held(),divided:label+1,spot:true});return;
    }
    if(clicking()==='join'){if(marked.has(label))marked.delete(label);else marked.add(label);sync();preview();return;}
    if(region.ids.length>1){const keep=held();remember();joins=joins.filter(ids=>!ids.includes(region.id));show(keep);message.textContent=`Region ${label+1} is back in the ${region.ids.length} regions it was joined from.`;sync();preview();changed();return;}
    remember();splits.push(region.id);detect({keep:held(),divided:label+1});
  }
  function join(){
    if(marked.size<2)return;
    const keep=held(),ids=[...marked].sort((a,b)=>a-b).flatMap(l=>result.regions[l].ids),count=marked.size;remember();
    // The joined region takes the colour of its first coloured member.
    const colour=[...marked].sort((a,b)=>a-b).map(l=>assigned.get(l)).find(Boolean);
    keep.assigned=keep.assigned.filter(([old])=>!old.some(id=>ids.includes(id)));if(colour)keep.assigned.push([ids,colour]);
    if(keep.chosen.some(id=>ids.includes(id)))keep.chosen.push(...ids);
    joins=[...joins.filter(old=>!old.some(id=>ids.includes(id))),ids];show(keep);
    message.textContent=`${count} regions joined into one. Undo takes them apart again.`;sync();preview();changed();
  }
  async function detect({keep=null,divided=0,spot=false,undone=false}={}){
    if(dead||busy())return;
    const s=state(),file=source(),objectIds=ids();if(!file||objectIds.length!==1){message.textContent='Select one object before detecting shape regions.';return;}
    const p=s.preview;range=p?.pickRanges?.find(r=>String(r.objectId)===objectIds[0]);
    if(!range||!p.lastPositions){message.textContent='Wait for the model preview, then detect again.';return;}
    const hints=result?[...chosen].map(label=>result.previewRegions.indexOf(label)).filter(i=>i>=0):[];
    const kept=result?[...assigned].map(([label,colour])=>[result.previewRegions.indexOf(label),colour]).filter(([i])=>i>=0):[];
    if(!keep){splits=[];joins=[];history=[];}
    const stamp=++request;if(pending){worker?.terminate();worker=null;}pending=true;result=null;raw=null;chosen.clear();assigned.clear();marked.clear();positions=p.lastPositions;sync();changed();preview();
    message.textContent=spot?`Cutting a spot out of region ${divided}…`:divided?`Dividing region ${divided}…`:'Finding shape regions… You can cancel while this runs.';
    const key=`${context().plateId}|${objectIds[0]}|${detail()}|${JSON.stringify(splits)}`;let failed=null;
    try{
      let saved=cache.get(file);if(!saved){saved=new Map();cache.set(file,saved);}
      const hit=saved.get(key);
      if(hit?.positions===positions)raw=hit.result;
      else{
        const options={operation:'inspect-shapes',plateId:context().plateId,objectIds,detail:detail(),...(splits.length?{splits:splits.map(s=>typeof s==='object'?{...s}:s)}:{})};
        // The worker is kept while the same model and view are open, so it need not read and search them again.
        const same=worker&&warm&&warm.file===file&&warm.positions===positions&&warm.plate===context().plateId&&warm.object===objectIds[0];
        const ask=fresh=>new Promise((resolve,reject)=>{
          worker.onmessage=({data})=>{if(stamp!==request)return;if(data.progress){message.textContent=data.progress;return;}data.error?reject(Error(data.error)):resolve(data);};
          worker.onerror=()=>{worker?.terminate();worker=null;reject(Error('Shape detection stopped. Try Fewer parts or a smaller object.'));};
          if(fresh)worker.postMessage({bytes:fresh,options:{...options,previewPositions:positions.slice(range.start*3,(range.start+range.count)*3)}},[fresh]);else worker.postMessage({options});
        });
        let data=same?await ask(null):{stale:true};if(stamp!==request)return;
        if(data.stale){
          worker?.terminate();worker=null;warm=null;
          const bytes=await file.arrayBuffer();if(stamp!==request)return;
          worker=new Worker(new URL('./model-edit-worker.js',import.meta.url),{type:'module'});warm={file,positions,plate:context().plateId,object:objectIds[0]};
          data=await ask(bytes);
        }
        if(stamp!==request)return;raw=data;saved.set(key,{positions,result:raw});if(saved.size>4)saved.delete(saved.keys().next().value);
      }
      if(stamp!==request)return;
      show(keep||{chosen:[],assigned:[]});
      if(!keep)for(const i of hints){const label=result.previewRegions[i];if(label>=0)chosen.add(label);}
      if(!keep)for(const [i,colour] of kept){const label=result.previewRegions[i];if(label>=0&&!assigned.has(label))assigned.set(label,colour);}
      if(!attachedPreview){previousPick=p.onRegionPick;attachedPreview=p;}p.onRegionPick=pick;
      ring?.destroy();ring=mountSpotRing(p,()=>result&&range&&!dead&&!pending&&clicking()==='spot'?{labels:result.previewRegions,start:range.start,width:Number(q('[data-shape-spot]').value)}:null);
      numbers?.destroy();numbers=mountNumbers(p,()=>result&&range&&!dead?{labels:result.previewRegions,start:range.start,count:result.regions.length,chosen:clicking()==='join'?marked:numbering()?new Set(assigned.keys()):chosen}:null);
      if(!keep&&!spotTyped)q('[data-shape-spot]').value=String(spotWidth(result.regions));
      message.textContent=undone?'Last change to the regions undone.':spot?`Spot cut out as region ${divided}; the rest of it is region ${divided+1}. Both keep the old colour until you change it.`:divided?`Region ${divided} divided. The regions are renumbered; join any pieces that belong together.`:result.regions.length===1?'One region found. Try More parts or a plane cut.':'Choose regions, then separate or recolour. Your model is unchanged until Apply.';
    }catch(e){if(stamp===request){message.textContent=e.message;failed=e.message;}}
    finally{if(stamp===request){pending=false;sync();preview();changed();}}
    // A region that would not divide leaves the regions as they were.
    if(failed&&divided&&stamp===request&&!dead){splits.pop();history.pop();await detect({keep});if(!dead)message.textContent=failed;}
  }
  function sync(){
    if(dead)return;
    if(result&&state().preview?.lastPositions!==positions){worker?.terminate();worker=null;warm=null;result=null;raw=null;joins=[];splits=[];marked.clear();chosen.clear();assigned.clear();history=[];numbers?.destroy();numbers=null;ring?.destroy();ring=null;if(attachedPreview?.onRegionPick===pick)attachedPreview.onRegionPick=previousPick;attachedPreview=null;message.textContent='The preview changed. Detect parts again to update the selection.';}
    const locked=pending||state().busy||busy();
    q('[data-shape-result]').hidden=!result;
    const byNumber=numbering(),how=clicking();
    q('[data-shape-click]').options[0].textContent=byNumber?'Colours it':'Selects it';q('[data-shape-click]').disabled=locked;
    q('[data-shape-spot-field]').hidden=how!=='spot';q('[data-shape-spot]').disabled=locked;
    q('[data-shape-join]').hidden=how!=='join';q('[data-shape-join]').disabled=locked||marked.size<2;q('[data-shape-join]').textContent=marked.size>1?`Join ${marked.size} marked regions`:'Join marked regions';
    q('[data-shape-count]').textContent=byNumber?`${assigned.size} of ${result?.regions.length||0} coloured`:`${chosen.size} of ${result?.regions.length||0} selected`;
    q('[data-shape-how]').textContent=how==='spot'?'Set the spot width, then click the middle of the feature on the model. Everything of that region within the spot becomes a region of its own.':how==='divide'?'Click a region to divide it along its creases. A joined region goes back to the regions it was made from. Colours stay with the pieces.':how==='join'?'Click each region that belongs together, then Join marked regions. They become one region with one number.':byNumber?'Pick a colour below, then click each region that should use it, on the model or in this list. Click again to clear it.':'Click a region on the model. Shift/Ctrl adds or removes it; the buttons below work with touch too.';
    for(const b of root.querySelectorAll('[data-shape-region]')){
      const label=Number(b.dataset.shapeRegion),colour=byNumber?assigned.get(label):null,chip=b.querySelector('[data-shape-chip]');
      b.setAttribute('aria-pressed',String(how==='join'?marked.has(label):byNumber?Boolean(colour):chosen.has(label)));b.disabled=locked;
      if(chip){chip.hidden=!colour;if(colour)chip.style.setProperty('--swatch',colour);}
      b.setAttribute('aria-label',`Region ${label+1}${colour?`, ${colour}`:''}`);
    }
    numbers?.refresh();ring?.refresh();
    q('[data-shape-undo]').disabled=locked||!history.length;q('[data-shape-undo]').textContent='Undo';q('[data-shape-clear]').disabled=locked||!(byNumber?assigned.size:chosen.size);
    q('[data-shape-detect]').disabled=locked;q('[data-shape-detect]').textContent=pending?'Detecting…':result?'Detect again':'Detect parts';
    q('[data-shape-detail]').disabled=locked;q('[data-shape-action]').disabled=locked;
    q('[data-shape-paint]').hidden=action()==='shape-separate';
    q('[data-shape-help]').textContent=byNumber?'Preview only until Apply. Every coloured region is painted in one go; regions left without a colour keep their paint. Undo restores the original.':action()==='shape-colour'?'Preview only until Apply. The selected regions will use this filament; Undo restores their original paint.':'Selected regions are combined for the edit. The join is checked before separation; curved seams and flat patches may need a plane cut. Highlighting follows the simplified preview.';
  }
  function paint(colours,source){
    if(!result||!range||!colours||dead)return;
    const unit=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),MARK=[.1,.35,.85];
    if(numbering()){
      // Uncoloured regions get a pale tint each, so their outlines show before any colour is chosen.
      const shades=new Map([...assigned].map(([label,colour])=>[label,unit(colour)]));
      for(let f=0;f<result.previewRegions.length;f++){
        const label=result.previewRegions[f],shade=marked.has(label)?MARK:shades.get(label)||tint(label);
        for(let v=0;v<9;v++)colours[range.start*3+f*9+v]=label<0?source[range.start*3+f*9+v]*.3+.5:shade[v%3];
      }
      return;
    }
    const hex=q('[data-shape-colour]').value,rgb=action()==='shape-colour'?unit(hex):[.12,.62,.41];
    for(let f=0;f<result.previewRegions.length;f++)for(let v=0;v<9;v++){
      const at=range.start*3+f*9+v;
      const label=result.previewRegions[f];
      colours[at]=marked.has(label)?MARK[v%3]:chosen.has(label)?rgb[v%3]:source[at]*.3+.5;
    }
  }
  function destroy(){if(dead)return;dead=true;numbers?.destroy();numbers=null;ring?.destroy();ring=null;kit?.destroy();kit=null;request++;worker?.terminate();worker=null;pending=false;if(attachedPreview?.onRegionPick===pick)attachedPreview.onRegionPick=previousPick;root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);root.removeEventListener('input',onInput);}
  function undo(){
    if(!history.length||pending||busy()||dead||!result)return;
    const back=history.pop(),same=JSON.stringify(back.splits)===JSON.stringify(splits);
    splits=back.splits;joins=back.joins;
    // Joins and colours come back at once; a division has to be asked of the worker, which still holds it.
    if(same){show(back.held);sync();preview();changed();}else detect({keep:back.held,undone:true});
  }
  function onClick(e){const b=e.target.closest('button');if(!b||pending||dead||busy())return;
    if(b.matches('[data-shape-detect]'))detect();
    if(b.matches('[data-shape-join]')){join();return;}
    if(b.dataset.shapeRegion!==undefined&&clicking()){edit(Number(b.dataset.shapeRegion));return;}
    if(b.dataset.shapeRegion!==undefined&&numbering()){assign(Number(b.dataset.shapeRegion));return;}
    if(b.dataset.shapeRegion!==undefined){const i=Number(b.dataset.shapeRegion),next=new Set(chosen);next.has(i)?next.delete(i):next.add(i);select(next);}
    if(b.matches('[data-shape-clear]')){if(numbering()){remember();assigned.clear();sync();preview();changed();}else select(new Set());}
    if(b.matches('[data-shape-undo]'))undo();
    if(b.dataset.shapeSwatch){q('[data-shape-colour]').value=b.dataset.shapeSwatch;preview();}
  }
  function onChange(e){if(dead)return;if(e.target.matches('[data-shape-detail],[data-shape-kind]'))detect();else{if(e.target.matches('[data-shape-click]'))marked.clear();sync();preview();changed();}}
  function onInput(e){if(dead)return;if(e.target.matches('[data-shape-colour]'))preview();if(e.target.matches('[data-shape-spot]'))spotTyped=true;}
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);root.addEventListener('input',onInput);
  const api={destroy,sync,paint,undo,get canUndo(){return !dead&&!pending&&history.length>0;},get pending(){return pending;},get ready(){return !dead&&!pending&&Boolean(result)&&(numbering()?assigned.size>0:chosen.size>0);},get painting(){return action()!=='shape-separate';},get label(){return numbering()?'Apply colours':action()==='shape-colour'?'Apply colour':'Separate selection';},
    /** Give regions their colours from outside, as [region number from 1, '#RRGGBB'] pairs. Returns how many were set. */
    number(pairs){
      if(dead||pending||!result)return 0;
      remember();q('[data-shape-action]').value='shape-number';let set=0;
      for(const [n,colour] of pairs){const label=Number(n)-1;if(Number.isInteger(label)&&label>=0&&label<result.regions.length&&/^#[0-9a-f]{6}$/i.test(colour)){assigned.set(label,colour.toUpperCase());set++;}}
      sync();preview();changed();return set;
    },
    /** The faces of the regions about to be edited, from the kept detection; null when it has to be found again. */
    async faces(){
      if(dead||pending||!result||!worker||!warm)return null;
      const now=api.options(),ids=now.assignments?now.assignments.map(a=>a.id):now.shapeIds,mine=worker;
      if(!ids?.length)return null;
      try{
        return await new Promise(resolve=>{
          const timer=setTimeout(()=>resolve(null),4000);
          mine.onmessage=({data})=>{if(data.progress)return;clearTimeout(timer);resolve(data.regionFaces||null);};
          mine.onerror=()=>{clearTimeout(timer);resolve(null);};
          mine.postMessage({options:{operation:'shape-faces',detail:now.detail,splits:now.splits||[],ids}});
        });
      }catch{return null;}
    },
    get regions(){return result?result.regions.map((r,i)=>({number:i+1,size:r.size,colour:assigned.get(i)||null})):[];},
    /** How many detected regions each shown region holds; more than one means it was joined by hand. */
    get joined(){return result?result.regions.map(r=>r.ids.length):[];},
    options(){
      const divided=()=>splits.length?{splits:[...splits]}:{};
      if(numbering())return {operation:'shape-colour',detail:detail(),assignments:[...assigned].sort((a,b)=>a[0]-b[0]).flatMap(([i,colour])=>result.regions[i].ids.map(id=>({id,colour}))),colour:q('[data-shape-colour]').value,...divided()};
      return {operation:action(),detail:detail(),shapeIds:[...chosen].flatMap(i=>result.regions[i].ids),colour:q('[data-shape-colour]').value,...divided()};
    }};
  kit=mountKit({root:q('[data-shape-kit]'),data:kitData,number:pairs=>api.number(pairs)});
  return api;
}

/**
 * The worker's regions with the hand-joined ones merged: `joins` lists the region
 * names in each group. A group sits where its first member was. Returns the
 * regions (each with the `ids` it holds) and the preview labels renumbered to match.
 */
export function joinRegions(raw,joins=[]){
  const group=new Map();joins.forEach((ids,g)=>ids.forEach(id=>group.set(id,g)));
  const regions=[],slot=new Map(),relabel=new Int32Array(raw.regions.length);
  raw.regions.forEach((r,i)=>{
    const g=group.get(r.id),into=g===undefined?undefined:slot.get(g);
    if(into!==undefined){
      const whole=regions[into];whole.ids.push(r.id);whole.triangles+=r.triangles||0;relabel[i]=into;
      if(whole.bounds&&r.bounds){for(let a=0;a<3;a++){whole.bounds.min[a]=Math.min(whole.bounds.min[a],r.bounds.min[a]);whole.bounds.max[a]=Math.max(whole.bounds.max[a],r.bounds.max[a]);}whole.size=whole.bounds.max.map((v,a)=>v-whole.bounds.min[a]);}
      else whole.size=whole.size.map((v,a)=>Math.max(v,r.size[a]));
      return;
    }
    if(g!==undefined)slot.set(g,regions.length);
    relabel[i]=regions.length;
    regions.push({id:r.id,ids:[r.id],size:[...r.size],triangles:r.triangles||0,bounds:r.bounds?{min:[...r.bounds.min],max:[...r.bounds.max]}:null});
  });
  return {regions,previewRegions:Int32Array.from(raw.previewRegions,label=>label<0?label:relabel[label])};
}

/** A pale colour for region `label`, different from its neighbours in the list. */
export function tint(label){
  const hue=(label*137.508)%360,c=.22,x=c*(1-Math.abs((hue/60)%2-1)),m=.62;
  const [r,g,b]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
  return [r+m,g+m,b+m];
}

/**
 * Where each region's number belongs on screen: the middle of the part of it the
 * camera can see. `labels` gives a region per triangle from `start`; other
 * triangles still hide what is behind them. Returns [{label,x,y}] with x, y from 0 to 1.
 */
export function numberPlaces(positions,matrix,labels,start,grid=72){
  const depth=new Float32Array(grid*grid).fill(Infinity),owner=new Int32Array(grid*grid).fill(-1),first=start/3,last=first+labels.length;
  for(let t=0,i=0;i<positions.length;i+=9,t++){
    const x=(positions[i]+positions[i+3]+positions[i+6])/3,y=(positions[i+1]+positions[i+4]+positions[i+7])/3,z=(positions[i+2]+positions[i+5]+positions[i+8])/3;
    const w=matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15];if(w<=0)continue;
    const sx=((matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])/w+1)/2,sy=(1-(matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])/w)/2,sz=(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14])/w;
    if(sx<0||sx>=1||sy<0||sy>=1||sz<-1||sz>1)continue;
    const cell=Math.floor(sy*grid)*grid+Math.floor(sx*grid);
    if(sz<depth[cell]){depth[cell]=sz;owner[cell]=t>=first&&t<last?labels[t-first]:-1;}
  }
  const seen=new Map();
  for(let cell=0;cell<owner.length;cell++)if(owner[cell]>=0){const s=seen.get(owner[cell])||{x:0,y:0,cells:[]};s.x+=cell%grid;s.y+=Math.floor(cell/grid);s.cells.push(cell);seen.set(owner[cell],s);}
  const out=[];
  for(const [label,s] of seen){
    if(s.cells.length<2)continue;
    const mx=s.x/s.cells.length,my=s.y/s.cells.length;let best=s.cells[0],near=Infinity;
    for(const cell of s.cells){const d=(cell%grid-mx)**2+(Math.floor(cell/grid)-my)**2;if(d<near){near=d;best=cell;}}
    out.push({label,x:(best%grid+.5)/grid,y:(Math.floor(best/grid)+.5)/grid});
  }
  return out.sort((a,b)=>a.label-b.label);
}

/** A starting spot width in mm: about a twentieth of the model's longest side, in half millimetres from 1 to 20. */
export function spotWidth(regions){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const r of regions)for(let a=0;a<3;a++){min[a]=Math.min(min[a],r.bounds?r.bounds.min[a]:0);max[a]=Math.max(max[a],r.bounds?r.bounds.max[a]:r.size[a]);}
  const longest=Math.max(...max.map((v,a)=>v-min[a]));
  return Number.isFinite(longest)?Math.min(20,Math.max(1,Math.round(longest*.05*2)/2)):4;
}

// Where on the model a click landed, in the view's own measure; null when it cannot be told.
function hitPoint(p,triangle,event){
  const m=p?.viewProjection,positions=p?.lastPositions,rect=p?.canvas?.getBoundingClientRect?.();
  if(!m||!positions||!rect||!Number.isFinite(event?.clientX)||triangle<0)return null;
  const x=2*(event.clientX-rect.left)/rect.width-1,y=1-2*(event.clientY-rect.top)/rect.height;
  const points=[0,1,2].map(i=>[positions[triangle*9+i*3],positions[triangle*9+i*3+1],positions[triangle*9+i*3+2]]);
  const flat=points.map(([a,b,c])=>{const w=m[3]*a+m[7]*b+m[11]*c+m[15];return w>0?[(m[0]*a+m[4]*b+m[8]*c+m[12])/w,(m[1]*a+m[5]*b+m[9]*c+m[13])/w,w]:null;});
  if(flat.some(f=>!f))return null;
  const [a,b,c]=flat,d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(d)<1e-12)return null;
  const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d,weights=[u/a[2],v/b[2],(1-u-v)/c[2]],sum=weights[0]+weights[1]+weights[2];
  const out=[0,1,2].map(i=>points.reduce((n,q,j)=>n+q[i]*weights[j]/sum,0));
  return out.every(Number.isFinite)?out:null;
}

/**
 * How many screen pixels one model unit covers at `point`. Steps along the three
 * axes are projected; across any three directions at right angles their squared
 * lengths on screen add up to twice the scale squared.
 */
export function screenScale(matrix,point,width,height){
  const at=([x,y,z])=>{const w=matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15];return w>0?[(matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])/w*width/2,(matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])/w*height/2]:null;};
  const here=at(point);if(!here)return 0;let sum=0;
  for(let a=0;a<3;a++){const moved=at(point.map((v,i)=>i===a?v+1:v));if(!moved)return 0;sum+=(moved[0]-here[0])**2+(moved[1]-here[1])**2;}
  return Math.sqrt(sum/2);
}

// A ring under the pointer showing how much a spot of the chosen width would take.
function mountSpotRing(p,current){
  const canvas=p.canvas,host=canvas?.parentElement;if(!host||typeof document==='undefined'||!canvas.addEventListener)return null;
  const mark=document.createElement('div');mark.className='shape-spot-ring';mark.setAttribute('aria-hidden','true');mark.hidden=true;host.append(mark);
  let last=null,frame=0,gone=false;
  const draw=()=>{
    frame=0;if(gone)return;const now=current();
    if(!now||!last||!p.lastPositions||!p.viewProjection||!(now.width>0)){mark.hidden=true;return;}
    const rect=canvas.getBoundingClientRect(),triangle=pickTriangle(p.lastPositions,p.viewProjection,2*(last.clientX-rect.left)/rect.width-1,1-2*(last.clientY-rect.top)/rect.height),index=triangle-now.start/3;
    const point=index>=0&&index<now.labels.length&&now.labels[index]>=0?hitPoint(p,triangle,last):null,scale=point?screenScale(p.viewProjection,point,rect.width,rect.height):0;
    if(!scale){mark.hidden=true;return;}
    const size=Math.max(6,now.width*scale);
    mark.hidden=false;mark.style.cssText=`left:${(canvas.offsetLeft+last.clientX-rect.left-size/2).toFixed(1)}px;top:${(canvas.offsetTop+last.clientY-rect.top-size/2).toFixed(1)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px`;
  };
  const refresh=()=>{if(!frame&&!gone)frame=setTimeout(draw,30);};
  const move=event=>{last={clientX:event.clientX,clientY:event.clientY};refresh();},leave=()=>{last=null;refresh();};
  canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerleave',leave);
  return {refresh,destroy(){gone=true;clearTimeout(frame);mark.remove();canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerleave',leave);}};
}

// Region numbers drawn over the model, following the camera.
function mountNumbers(p,current){
  const canvas=p.canvas,host=canvas?.parentElement;if(!host||typeof document==='undefined')return null;
  const layer=document.createElement('div');layer.className='shape-numbers';layer.setAttribute('aria-hidden','true');host.append(layer);
  const before=p.onDraw;let timer=0,gone=false;
  const draw=()=>{
    timer=0;if(gone)return;const now=current();
    if(!now||!p.lastPositions||!p.viewProjection){layer.replaceChildren();return;}
    const width=canvas.clientWidth,height=canvas.clientHeight,places=numberPlaces(p.lastPositions,p.viewProjection,now.labels,now.start*3);
    layer.style.cssText=`left:${canvas.offsetLeft}px;top:${canvas.offsetTop}px;width:${width}px;height:${height}px`;
    layer.replaceChildren(...places.map(({label,x,y})=>{const n=document.createElement('span');n.textContent=String(label+1);n.style.left=`${(x*width).toFixed(1)}px`;n.style.top=`${(y*height).toFixed(1)}px`;if(now.chosen.has(label))n.dataset.chosen='';return n;}));
  };
  const refresh=()=>{if(!timer&&!gone)timer=setTimeout(draw,60);};
  p.onDraw=()=>{before?.();refresh();};refresh();
  return {refresh,destroy(){gone=true;clearTimeout(timer);layer.remove();p.onDraw=before;}};
}
