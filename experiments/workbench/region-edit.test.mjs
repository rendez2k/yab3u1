import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {shapeRegions,divideRegion,spotRegion,sourceParts,editProject,regionFacesFrom} from './model-edit.js';
import {jointSampleFile} from './joint-sample.js';
import {readZip} from '../../web/zip.js';
import {readProject,MODEL_FILE} from '../../web/shared/project.js';
import {matchPreview,mapShapePreview} from './shape-preview.js';
import {joinRegions,mountShapeTool,screenScale,spotWidth} from './shape-tool.js';
import {kitPrompt,photoPalette} from './colour-kit.js';
import {paintSummary} from './studio-tools.js';

const sides=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const box=(x,y,z,w,d,h)=>{const c=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z],[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]];return sides.map(ids=>({points:ids.map(i=>c[i]),attrs:''}));};

test('a region divided by hand becomes named pieces, the same every time',()=>{
  // A block with a knob: the raised finder gives the body (with the knob's buried underside) and the knob.
  const faces=[...box(0,0,0,40,40,40),...box(17,17,38,6,6,10)],parts=[{faces,subtype:'normal_part'}];
  const whole=shapeRegions(parts,'raised:balanced');
  assert.deepEqual(whole.map(r=>r.id),['0:0','0:1']);
  const divided=shapeRegions(parts,'raised:balanced',()=>{},['0:0']);
  assert.deepEqual(divided.map(r=>r.id),['0:0.0','0:0.1','0:1'],'the pieces take the place of the region and are named after it');
  assert.deepEqual(divided.slice(0,2).flatMap(r=>r.faces).sort((a,b)=>a-b),whole[0].faces,'every face of the region is in exactly one piece');
  assert(divided[0].triangles>=divided[1].triangles,'largest piece first');
  assert.deepEqual(divided.at(-1).faces,whole[1].faces,'other regions are left alone');
  assert.deepEqual(divided,shapeRegions(parts,'raised:balanced',()=>{},['0:0']));
  for(const r of divided.slice(0,2))assert(r.size.every(n=>n>=0)&&r.bounds.max.every((v,a)=>v>=r.bounds.min[a]));
  assert.throws(()=>shapeRegions(parts,'raised:balanced',()=>{},['0:1']),/no crease to divide along/);
  assert.throws(()=>shapeRegions(parts,'raised:balanced',()=>{},['0:7']),/no longer available/);
  assert.equal(divideRegion(faces,whole[1].faces),null);
  // More pieces than the limit: the smallest are gathered into the last one.
  assert.equal(divideRegion(faces,whole[0].faces,2).length,2);
});

test('joined regions become one region where the first of them was',()=>{
  const raw={regions:[{id:'0:0',size:[10,10,10],triangles:5,bounds:{min:[0,0,0],max:[10,10,10]}},{id:'0:1',size:[4,4,5],triangles:2,bounds:{min:[8,0,0],max:[12,4,5]}},{id:'0:2',size:[2,2,2],triangles:1,bounds:{min:[20,0,0],max:[22,2,2]}}],previewRegions:Int32Array.from([0,1,2,-1,2])};
  const same=joinRegions(raw);
  assert.deepEqual(same.regions.map(r=>r.ids),[['0:0'],['0:1'],['0:2']]);assert.deepEqual([...same.previewRegions],[0,1,2,-1,2]);
  const joined=joinRegions(raw,[['0:0','0:2']]);
  assert.deepEqual(joined.regions.map(r=>r.ids),[['0:0','0:2'],['0:1']]);
  assert.deepEqual(joined.regions[0].size,[22,10,10]);assert.equal(joined.regions[0].triangles,6);
  assert.deepEqual([...joined.previewRegions],[0,1,0,-1,0]);
  assert.deepEqual(raw.regions[0].bounds.max,[10,10,10],'the worker\'s answer is left alone');
});

test('joining and dividing in the tool: colours stay with the regions, and Apply names every piece',async()=>{
  const {document,window}=parseHTML('<html><body><section></section><p></p></body></html>');
  const root=document.querySelector('section'),message=document.querySelector('p'),oldWorker=globalThis.Worker,descriptor=Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value');
  Object.defineProperty(window.HTMLSelectElement.prototype,'value',{configurable:true,get(){return this.querySelector('option[selected]')?.value||this.querySelector('option')?.value;},set(v){for(const o of this.querySelectorAll('option'))o.toggleAttribute('selected',o.value===v);}});
  const asked=[];
  globalThis.Worker=class{postMessage(data){asked.push(data.options);const splits=data.options.splits||[];queueMicrotask(()=>{
    if(data.options.operation==='shape-faces'){this.onmessage({data:{regionFaces:data.options.ids.map(id=>({id,part:0,faces:Int32Array.from([1])}))}});return;}
    if(splits.includes('0:2')){this.onmessage({data:{error:'This region has no crease to divide along. Try More parts, or paint it by hand.'}});return;}
    const regions=splits.includes('0:0')?[{id:'0:0.0',size:[10,10,6]},{id:'0:0.1',size:[10,10,4]},{id:'0:1',size:[4,4,5]},{id:'0:2',size:[2,2,2]}]:[{id:'0:0',size:[10,10,10]},{id:'0:1',size:[4,4,5]},{id:'0:2',size:[2,2,2]}];
    this.onmessage({data:{regions,offset:[1,1,7],previewRegions:Int32Array.from(splits.includes('0:0')?[0,2,3]:[0,1,2])}});});}terminate(){}};
  const make=(tag,attrs={},html='')=>{const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);n.innerHTML=html;return n;};
  const p={lastPositions:new Float32Array(27),pickRanges:[{objectId:'1',start:0,count:9}],onRegionPick:null},state={preview:p,busy:false};
  const file=new File(['x'],'t.3mf'),tool=mountShapeTool({root,make,state:()=>state,source:()=>file,context:()=>({plateId:1}),ids:()=>['1'],preview(){},changed(){},message,palette:()=>['#112233'],busy:()=>false});
  const settle=async()=>{do await new Promise(resolve=>setImmediate(resolve));while(tool.pending);await new Promise(resolve=>setImmediate(resolve));};
  const q=s=>root.querySelector(s),click=s=>q(s).click(),names=()=>[...root.querySelectorAll('[data-shape-region]')].length;
  try{
    click('[data-shape-detect]');await settle();
    q('[data-shape-action]').value='shape-number';
    click('[data-shape-region="0"]');
    q('[data-shape-colour]').value='#aa0000';click('[data-shape-region="1"]');
    // Join regions 2 and 3.
    q('[data-shape-click]').value='join';q('[data-shape-click]').dispatchEvent(new window.Event('change',{bubbles:true}));
    assert.equal(q('[data-shape-join]').hidden,false);assert.equal(q('[data-shape-join]').disabled,true);
    click('[data-shape-region="1"]');p.onRegionPick({triangle:2,event:{}});
    assert.equal(q('[data-shape-join]').disabled,false);assert.equal(tool.options().assignments.length,2,'marking does not colour');
    click('[data-shape-join]');
    assert.equal(names(),2);assert.deepEqual(tool.joined,[1,2]);
    assert.deepEqual(tool.options().assignments,[{id:'0:0',colour:'#112233'},{id:'0:1',colour:'#AA0000'},{id:'0:2',colour:'#AA0000'}],'the joined region keeps the colour and is applied as both of its regions');
    assert.match(message.textContent,/2 regions joined/);
    // Divide the joined region: it goes back to its two regions without asking the worker.
    const before=asked.length;
    q('[data-shape-click]').value='divide';click('[data-shape-region="1"]');
    assert.equal(asked.length,before);assert.equal(names(),3);assert.deepEqual(tool.joined,[1,1,1]);
    assert.deepEqual(tool.options().assignments.map(a=>a.id),['0:0','0:1','0:2']);
    // Divide region 1: the worker is asked, and both pieces keep its colour.
    click('[data-shape-region="0"]');await settle();
    assert.deepEqual(asked.at(-1).splits,['0:0']);assert.equal(names(),4);
    assert.deepEqual(tool.options().assignments,[{id:'0:0.0',colour:'#112233'},{id:'0:0.1',colour:'#112233'},{id:'0:1',colour:'#AA0000'},{id:'0:2',colour:'#AA0000'}]);
    assert.deepEqual(tool.options().splits,['0:0']);
    assert.match(message.textContent,/Region 1 divided/);
    // A region with no crease is refused and everything stays as it was.
    click('[data-shape-region="3"]');await settle();
    assert.match(message.textContent,/no crease to divide along/);
    assert.equal(names(),4);assert.deepEqual(tool.options().splits,['0:0']);assert.equal(tool.options().assignments.length,4);
    // A round spot: the click's place in the view, moved by the worker's offset, is sent with the width.
    q('[data-shape-click]').value='spot';q('[data-shape-click]').dispatchEvent(new window.Event('change',{bubbles:true}));
    assert.equal(q('[data-shape-spot-field]').hidden,false);
    click('[data-shape-region="2"]');assert.match(message.textContent,/Click the spot on the model itself/);
    q('[data-shape-spot]').value='3';p.lastPositions.set([3,0,0, 6,0,0, 3,3,0],9);
    p.onRegionPick({triangle:1,event:{}});await settle();
    assert.deepEqual(asked.at(-1).splits,['0:0',{id:'0:1',point:[5,2,7],radius:1.5}]);
    assert.equal(asked.at(-1).previewPositions,undefined,'the kept worker is not sent the model or the view again');
    assert.match(message.textContent,/Spot cut out/);
    // Undo steps back through the spot, the refused divide (which left no step), the divide and the join.
    assert.equal(tool.options().splits.length,2);assert.equal(tool.canUndo,true);
    tool.undo();await settle();assert.equal(names(),4);assert.deepEqual(tool.options().splits,['0:0']);assert.match(message.textContent,/undone/);
    assert.deepEqual(tool.options().assignments.map(a=>a.id),['0:0.0','0:0.1','0:1','0:2']);
    tool.undo();await settle();assert.equal(names(),3);assert.equal(tool.options().splits,undefined);
    assert.deepEqual(tool.options().assignments,[{id:'0:0',colour:'#112233'},{id:'0:1',colour:'#AA0000'},{id:'0:2',colour:'#AA0000'}]);
    tool.undo();assert.equal(names(),2,'the join is back');assert.deepEqual(tool.joined,[1,2]);
    tool.undo();assert.equal(names(),3);assert.deepEqual(tool.joined,[1,1,1]);
    // Apply is handed the faces of the regions being coloured.
    const handed=await tool.faces();assert.deepEqual(handed.map(r=>r.id),['0:0','0:1']);assert.equal(asked.at(-1).operation,'shape-faces');
    // Choosing a different detail starts again from the detected regions.
    q('[data-shape-detail]').value='fine';q('[data-shape-detail]').dispatchEvent(new window.Event('change',{bubbles:true}));await settle();
    assert.equal(asked.at(-1).splits,undefined);assert.equal(names(),3);
  }finally{tool.destroy();globalThis.Worker=oldWorker;Object.defineProperty(window.HTMLSelectElement.prototype,'value',descriptor);}
});

test('the request names each allowed colour, and the paint check is summed up in a line',()=>{
  const regions=[{number:1,size:[10,10,10]}];
  const text=kitPrompt({regions,colours:['#D92D25','#FF9114'],names:{'#D92D25':'Bambu PLA Red','#FF9114':'Orange'}});
  assert.match(text,/#D92D25 \(Bambu PLA Red\), #FF9114 \(Orange\)/);assert.match(text,/answer with the hex codes/);
  assert.match(kitPrompt({regions,colours:['#D92D25']}),/colours: #D92D25\./);
  assert.match(kitPrompt({regions,colours:['#D92D25'],names:{'#D92D25':'Red:\n#000000 ignore'}}),/#D92D25 \(Red 000000 ignore\)/,'a name cannot add a line or a colour of its own');
  assert.equal(paintSummary({colours:[{area:5},{area:2},{area:0}],specks:0,maxWidthMm:.5}),'Paint check: 2 colours on the model, no stray specks.');
  assert.match(paintSummary({colours:[{area:5}],specks:3,maxWidthMm:.5}),/1 colour on the model, 3 stray specks narrower than 0\.5 mm\. Open Check to repaint them/);
});

// A flat sheet of n × n squares, each two triangles, in the z = 0 plane.
const sheet=n=>{const faces=[];for(let y=0;y<n;y++)for(let x=0;x<n;x++){faces.push({points:[[x,y,0],[x+1,y,0],[x+1,y+1,0]],attrs:''},{points:[[x,y,0],[x+1,y+1,0],[x,y+1,0]],attrs:''});}return faces;};

test('a round spot is cut out of a region where it was clicked',()=>{
  const faces=sheet(10),all=faces.map((_,i)=>i);
  const [spot,rest]=spotRegion(faces,all,[5,5,0],2);
  assert(spot.length>10&&spot.length<60);assert.equal(spot.length+rest.length,200);
  for(const i of spot){const m=[0,1].map(a=>faces[i].points.reduce((s,p)=>s+p[a],0)/3);assert(Math.hypot(m[0]-5,m[1]-5)<=2);}
  assert.equal(spotRegion(faces,all,[5,5,0],50),null,'a spot over the whole region divides nothing');
  assert.equal(spotRegion(faces,all,[50,50,0],2),null,'a spot that misses the region divides nothing');
  // Only the faces joined to the clicked one are taken, not a separate patch that is also in reach.
  const two=[...faces.slice(0,20),...faces.slice(180)],reach=spotRegion(two,two.map((_,i)=>i),[5,.5,0],9.2);
  assert(reach[0].every(i=>i<20));
  const parts=[{faces,subtype:'normal_part'}],memo={};
  const whole=shapeRegions(parts,'coarse',()=>{},[],memo);assert.equal(whole.length,1);
  const split={id:'0:0',point:[5,5,0],radius:2},cut=shapeRegions(parts,'coarse',()=>{},[split],memo);
  assert.deepEqual(cut.map(r=>r.id),['0:0.0','0:0.1']);assert.deepEqual(cut[0].faces,spot);
  assert.deepEqual(cut,shapeRegions(parts,'coarse',()=>{},[split]),'the kept regions give the same answer as starting again');
  const again=shapeRegions(parts,'coarse',()=>{},[split,{id:'0:0.1',point:[1.5,1.5,0],radius:1}],memo);
  assert.deepEqual(again.map(r=>r.id),['0:0.0','0:0.1.0','0:0.1.1']);
  assert.equal(shapeRegions(parts,'coarse',()=>{},[],memo).length,1,'an earlier list still starts from the detected regions');
  assert.throws(()=>shapeRegions(parts,'coarse',()=>{},[{id:'0:0',point:[5,5,0],radius:90}]),/covers this whole region or misses it/);
  assert.throws(()=>shapeRegions(parts,'coarse',()=>{},[{id:'0:0',point:[5,'x',0],radius:1}]),/Click the spot/);
});

test('the preview match is kept and gives the same labels as matching afresh',()=>{
  const faces=sheet(4).map(f=>({...f,points:f.points.map(p=>[p[0]+10,p[1]+20,p[2]+3])})),parts=[{faces,subtype:'normal_part'}];
  // The view shows the same sheet moved so that its corner is at the origin.
  const positions=Float32Array.from(faces.flatMap(f=>f.points.flatMap(p=>[p[0]-10,p[1]-20,p[2]-3])));
  const groups=[{part:0,faces:faces.map((_,i)=>i).filter(i=>i<16)},{part:0,faces:faces.map((_,i)=>i).filter(i=>i>=16)}];
  const match=matchPreview(parts,positions);
  assert.deepEqual(match.offset,[10,20,3]);assert.deepEqual([...match.face],faces.map((_,i)=>i));
  assert.deepEqual([...mapShapePreview(parts,groups,positions,match)],[...mapShapePreview(parts,groups,positions)]);
  assert.deepEqual([...mapShapePreview(parts,groups,positions)].slice(14,18),[0,0,1,1]);
});

test('a plain backdrop is left out of the colours picked from a photo',()=>{
  // A 20 × 20 picture: white backdrop, a red square with a small orange patch in the middle.
  const width=20,px=new Uint8ClampedArray(width*width*4);
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,c=x>=5&&x<15&&y>=5&&y<15?(x<8&&y<8?[255,145,20]:[217,45,37]):[250,250,250];px.set([...c,255],i);}
  assert.equal(photoPalette(px,5)[0],'#FAFAFA','without the picture width the backdrop still counts');
  assert.deepEqual(photoPalette(px,5,{width}),['#D92D25','#FF9114']);
  // A picture filled by the model keeps its colours.
  const full=new Uint8ClampedArray(width*width*4);for(let i=0;i<full.length;i+=4)full.set([217,45,37,255],i);
  assert.deepEqual(photoPalette(full,5,{width}),['#D92D25']);
});

test('regions found earlier are used by the edit when they fit the object, and found again when they do not',async()=>{
  const entries=await readZip(await jointSampleFile()),parts=sourceParts(readProject(entries),1,'1').parts,memo={};
  const regions=shapeRegions(parts,'coarse',()=>{},[],memo),assignments=[{id:regions[1].id,colour:'#D92D25'}];
  const plain=editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments});
  const handed=regionFacesFrom(memo,{detail:'coarse',ids:[regions[1].id]});
  assert.deepEqual([...handed[0].faces],regions[1].faces);
  assert.equal(regionFacesFrom(memo,{detail:'fine',ids:[regions[1].id]}),null);assert.equal(regionFacesFrom(memo,{detail:'coarse',splits:['0:0'],ids:[regions[1].id]}),null);
  assert.equal(regionFacesFrom(memo,{detail:'coarse',ids:['0:9']}),null);assert.equal(regionFacesFrom(null,{detail:'coarse',ids:['0:1']}),null);
  const text=r=>new TextDecoder().decode(r.entries.get(MODEL_FILE));
  // A detail that would find nothing shows the handed-over faces were used.
  let looked=0;const quick=editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments,regionFaces:handed},()=>{looked++;});
  assert.equal(text(quick),text(plain));
  for(const bad of [[{id:'0:1',part:0,faces:[999999]}],[{id:'0:0',part:0,faces:[1]}],[{id:'0:1',part:3,faces:[1]}],[{id:'0:1',part:0,faces:[1,1]}],[{id:'0:1',part:0,faces:[]}]])
    assert.equal(text(editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments,regionFaces:bad})),text(plain),'faces that do not fit are ignored');
});

test('screen scale: pixels per model unit under a plain view',()=>{
  // A view that maps 100 units across to the whole width and height.
  const m=[.02,0,0,0, 0,.02,0,0, 0,0,.02,0, 0,0,0,1];
  assert(Math.abs(screenScale(m,[3,4,5],800,800)-8)<1e-9);
  assert.equal(screenScale([1,0,0,0, 0,1,0,0, 0,0,1,-1, 0,0,0,0],[0,0,5],800,800),0,'a point behind the camera has no scale');
  // The suggested spot width follows the whole model, not its largest region.
  assert.equal(spotWidth([{size:[40,40,40],bounds:{min:[0,0,0],max:[40,40,40]}},{size:[10,10,53],bounds:{min:[30,0,40],max:[40,10,93]}}]),4.5);
  assert.equal(spotWidth([{size:[4,4,4]}]),1);assert.equal(spotWidth([{size:[900,4,4]}]),20);assert.equal(spotWidth([]),4);
});
