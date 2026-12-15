import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {shapeRegions,divideRegion} from './model-edit.js';
import {joinRegions,mountShapeTool} from './shape-tool.js';
import {kitPrompt} from './colour-kit.js';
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
    if(splits.includes('0:2')){this.onmessage({data:{error:'This region has no crease to divide along. Try More parts, or paint it by hand.'}});return;}
    const regions=splits.includes('0:0')?[{id:'0:0.0',size:[10,10,6]},{id:'0:0.1',size:[10,10,4]},{id:'0:1',size:[4,4,5]},{id:'0:2',size:[2,2,2]}]:[{id:'0:0',size:[10,10,10]},{id:'0:1',size:[4,4,5]},{id:'0:2',size:[2,2,2]}];
    this.onmessage({data:{regions,previewRegions:Int32Array.from(splits.includes('0:0')?[0,2,3]:[0,1,2])}});});}terminate(){}};
  const make=(tag,attrs={},html='')=>{const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);n.innerHTML=html;return n;};
  const p={lastPositions:new Float32Array(27),pickRanges:[{objectId:'1',start:0,count:9}],onRegionPick:null},state={preview:p,busy:false};
  const tool=mountShapeTool({root,make,state:()=>state,source:()=>new File(['x'],'t.3mf'),context:()=>({plateId:1}),ids:()=>['1'],preview(){},changed(){},message,palette:()=>['#112233'],busy:()=>false});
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
