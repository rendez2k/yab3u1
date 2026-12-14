import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectRaisedParts} from './raised-parts.js';
import {numberPlaces,tint,mountShapeTool} from './shape-tool.js';
import {shapeRegions,sourceParts,editProject} from './model-edit.js';
import {jointSampleFile} from './joint-sample.js';
import {readZip} from '../../web/zip.js';
import {readProject,MODEL_FILE,analyse} from '../../web/shared/project.js';
import {parseHTML} from 'linkedom';

const sides=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const box=(x,y,z,w,d,h)=>{const c=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z],[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]];return sides.map(ids=>({points:ids.map(i=>c[i]),attrs:''}));};

test('a small block standing on a large body is found as its own raised region',()=>{
  const faces=[...box(0,0,0,40,40,40),...box(17,17,38,6,6,10)],before=JSON.stringify(faces);
  const groups=detectRaisedParts(faces);
  assert.equal(groups.length,2);
  // The body comes first and is everything that does not stand proud, including the block's buried underside.
  assert.deepEqual(groups[1],[14,15,16,17,18,19,20,21,22,23]);
  assert.deepEqual(groups[0],[0,1,2,3,4,5,6,7,8,9,10,11,12,13]);
  assert.deepEqual(groups,detectRaisedParts(faces),'the same model gives the same regions');
  assert.equal(JSON.stringify(faces),before,'the model is left alone');
  assert.equal(new Set(groups.flat()).size,faces.length);
});
test('raised detail first, then the body divided along its creases',async()=>{
  // A block with a small knob standing on it.
  const faces=[...box(0,0,0,40,40,40),...box(17,17,38,6,6,10)],parts=[{faces,subtype:'normal_part'}];
  const raised=shapeRegions(parts,'raised:balanced'),both=shapeRegions(parts,'both:balanced');
  assert.equal(raised.length,2);assert(both.length>=2);
  assert.deepEqual(both.at(-1).faces,raised[1].faces,'the raised knob is kept as found');
  assert.equal(new Set(both.flatMap(r=>r.faces)).size,faces.length);assert.equal(both.flatMap(r=>r.faces).length,faces.length);
});
test('a model with no body left after wearing away is one region; bad requests are refused',()=>{
  const plate=box(0,0,0,60,60,1.2);
  assert.deepEqual(detectRaisedParts(plate),[plate.map((_,i)=>i)]);
  assert.deepEqual(detectRaisedParts([]),[]);
  assert.throws(()=>detectRaisedParts(plate,{detail:'huge'}),/valid detection/);
  assert.throws(()=>detectRaisedParts(new Array(750001)),/750,000/);
});
test('colour by number paints each listed region with its own filament in one edit',async()=>{
  const entries=await readZip(await jointSampleFile()),parts=sourceParts(readProject(entries),1,'1').parts;
  const regions=shapeRegions(parts,'coarse'),original=entries.get(MODEL_FILE).slice();
  assert.equal(regions.length,2);
  const result=editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments:[{id:regions[0].id,colour:'#246BA0'},{id:regions[1].id,colour:'#D92D25'}]});
  const p=readProject(result.entries),id=result.changes[0].created[0].id,after=sourceParts(p,1,id).parts[0];
  assert.deepEqual(result.colours.slice(-2),['#246BA0','#D92D25']);
  const first=result.colours.length-1,used=analyse(p,1,[id]).used;
  assert.deepEqual(used,[first,first+1],'only the two new filaments are left on the object');
  assert.equal(after.faces.length,parts[0].faces.length);assert.deepEqual(entries.get(MODEL_FILE),original);
  assert.throws(()=>editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments:[{id:regions[0].id,colour:'#246BA0'},{id:regions[0].id,colour:'#D92D25'}]}),/listed twice/);
  assert.throws(()=>editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments:[{id:regions[0].id,colour:'red'}]}),/valid filament colour/);
  assert.throws(()=>editProject(entries,{objectIds:['1'],operation:'shape-colour',detail:'coarse',assignments:[{id:'0:99',colour:'#246BA0'}]}),/selection|regions/);
  // The raised-detail finder is reachable through the same door.
  assert(shapeRegions(parts,'raised:balanced').length>=1);
  // With nothing raised, 'both' falls back to the crease finder; every face is still in exactly one region.
  const both=shapeRegions(parts,'both:balanced');
  assert.equal(both.length,2);assert.equal(new Set(both.flatMap(r=>r.faces)).size,parts[0].faces.length);
});
test('numbers sit on the part of each region the camera can see',()=>{
  // Two triangles side by side facing the camera, and one hidden behind the first.
  const tri=(x,z)=>[x,0,z, x+.4,0,z, x+.2,.4,z],positions=Float32Array.from([...tri(-.8,0),...tri(-.4,0),...tri(.2,0),...tri(.5,0),...tri(-.8,.5),...tri(-.4,.5)]);
  const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const places=numberPlaces(positions,identity,Int32Array.from([0,0,1,1,2,2]),0,8);
  assert.deepEqual(places.map(p=>p.label),[0,1],'the region behind gets no number');
  assert(places[0].x<.5&&places[1].x>.5);
  assert.deepEqual(numberPlaces(positions,identity,Int32Array.from([0,0]),6,8),[{label:0,x:places[1].x,y:places[1].y}].map(p=>({...p})),'labels start at the object\'s first triangle');
  assert.notDeepEqual(tint(0),tint(1));assert(tint(5).every(v=>v>=0&&v<=1));
});
test('colour by number in the tool: click to colour, click again to clear, undo, and a pasted list',async()=>{
  const {document,window}=parseHTML('<html><body><section></section><p></p></body></html>');
  const root=document.querySelector('section'),message=document.querySelector('p'),oldWorker=globalThis.Worker,descriptor=Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value');
  Object.defineProperty(window.HTMLSelectElement.prototype,'value',{configurable:true,get(){return this.querySelector('option[selected]')?.value||this.querySelector('option')?.value;},set(v){for(const o of this.querySelectorAll('option'))o.toggleAttribute('selected',o.value===v);}});
  let asked=null;globalThis.Worker=class{postMessage(data){asked=data.options;queueMicrotask(()=>this.onmessage({data:{regions:[{id:'0:0',size:[10,10,10]},{id:'0:1',size:[4,4,5]},{id:'0:2',size:[2,2,2]}],previewRegions:Int32Array.from([0,1,2])}}));}terminate(){}};
  const make=(tag,attrs={},html='')=>{const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);n.innerHTML=html;return n;};
  const p={lastPositions:new Float32Array(27),pickRanges:[{objectId:'1',start:0,count:9}],onRegionPick:null},state={preview:p,busy:false};
  const tool=mountShapeTool({root,make,state:()=>state,source:()=>new File(['x'],'t.3mf'),context:()=>({plateId:1}),ids:()=>['1'],preview(){},changed(){},message,palette:()=>['#112233'],busy:()=>false});
  try{
    root.querySelector('[data-shape-kind]').value='raised';
    root.querySelector('[data-shape-detect]').click();while(tool.pending)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(asked.detail,'raised:coarse');
    root.querySelector('[data-shape-action]').value='shape-number';
    assert.equal(tool.ready,false);assert.equal(tool.painting,true);assert.equal(tool.label,'Apply colours');
    root.querySelector('[data-shape-region="1"]').click();
    assert.deepEqual(tool.options(),{operation:'shape-colour',detail:'raised:coarse',assignments:[{id:'0:1',colour:'#112233'}],colour:'#112233'});
    root.querySelector('[data-shape-colour]').value='#aa0000';p.onRegionPick({triangle:2,event:{}});p.onRegionPick({triangle:0,event:{}});
    assert.deepEqual(tool.options().assignments,[{id:'0:0',colour:'#AA0000'},{id:'0:1',colour:'#112233'},{id:'0:2',colour:'#AA0000'}]);
    p.onRegionPick({triangle:0,event:{}});assert.deepEqual(tool.options().assignments.map(a=>a.id),['0:1','0:2'],'the same colour again clears the region');
    tool.undo();assert.equal(tool.options().assignments.length,3);
    assert.equal(tool.number([[1,'#00ff00'],[9,'#00ff00'],[2,'green']]),1);
    assert.deepEqual(tool.regions.map(r=>r.colour),['#00FF00','#112233','#AA0000']);
    root.querySelector('[data-shape-clear]').click();assert.equal(tool.ready,false);
  }finally{tool.destroy();globalThis.Worker=oldWorker;Object.defineProperty(window.HTMLSelectElement.prototype,'value',descriptor);}
});
