import {test} from 'node:test';
import assert from 'node:assert/strict';
import {KIT_VIEWS,renderView,kitShade,photoPalette,snapToReels,readColours,kitPrompt,readAnswer,colourGap} from './colour-kit.js';

const sides=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const box=(x,y,z,w,d,h)=>{const c=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z],[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]];return sides.flatMap(ids=>ids.flatMap(i=>c[i]));};

test('a view shows only the regions facing the camera and puts each number on its own region',()=>{
  // A body with a knob on its +X side and another on its -X side.
  const positions=Float32Array.from([...box(0,0,0,20,20,20),...box(20,8,8,4,4,4),...box(-4,8,8,4,4,4)]),labels=Int32Array.from([...Array(12).fill(0),...Array(12).fill(1),...Array(12).fill(2)]);
  const right=renderView(positions,labels,{turn:0,rise:0,size:120}),left=renderView(positions,labels,{turn:180,rise:0,size:120});
  assert.deepEqual(right.places.map(p=>p.label),[0,1]);assert.deepEqual(left.places.map(p=>p.label),[0,2]);
  const at=(v,p)=>[...v.pixels.slice((p.y*120+p.x)*4,(p.y*120+p.x)*4+3)],knob=right.places[1];
  assert(at(right,knob).every((v,i)=>Math.abs(v-kitShade(1)[i]*255)<=1),'the knob faces the camera square on, so it has its full label colour');
  assert.deepEqual([...right.pixels.slice(0,4)],[255,255,255,255],'the background is white');
  assert(Math.abs(knob.x-60)<8&&Math.abs(knob.y-60)<8,'the knob is in the middle of the right-hand view');
  assert.equal(renderView(new Float32Array(0),new Int32Array(0),{size:16}).places.length,0);
  assert.equal(KIT_VIEWS.length,6);assert.notDeepEqual(kitShade(1),kitShade(2));
});
test('photo colours, reel matching and typed colour lists',()=>{
  const px=[];for(let i=0;i<300;i++)px.push(217,45,37,255);for(let i=0;i<150;i++)px.push(250,146,22,255);for(let i=0;i<50;i++)px.push(252,144,20,255);for(let i=0;i<3;i++)px.push(0,0,255,255);for(let i=0;i<40;i++)px.push(9,9,9,0);
  const colours=photoPalette(Uint8ClampedArray.from(px));
  assert.equal(colours.length,2,'near-identical oranges merge, a few stray pixels and see-through ones are ignored');
  assert.equal(colours[0],'#D92D25');assert(colourGap(colours[1],'#FA9216')<3);
  assert.deepEqual(snapToReels(['#D0302A','#F59015','#DD2A20'],['#FF0000','#FF9500','#FFFFFF']),['#FF0000','#FF9500']);
  assert.deepEqual(snapToReels(['#aa0000','#AA0000'],[]),['#AA0000']);
  assert.deepEqual(readColours('#d92d25, FF9114; and #D92D25 again, not #12345'),['#D92D25','#FF9114']);
});
test('the request names the regions, photos and allowed colours, and the answer reads back',()=>{
  const regions=[{number:1,size:[128.1,112.6,137]},{number:2,size:[22.7,8.8,40.1]}];
  const text=kitPrompt({name:'Fire Egg',regions,colours:['#D92D25','#FF9114'],photos:2});
  assert.match(text,/Fire Egg/);assert.match(text,/2 numbered regions/);assert.match(text,/2 photos/);assert.match(text,/Use only these filament colours: #D92D25, #FF9114\./);
  assert.match(text,/^1: 128 × 113 × 137$/m);assert.match(text,/^2: 23 × 9 × 40$/m);
  assert.match(kitPrompt({regions,photos:0}),/hex code/);assert.doesNotMatch(kitPrompt({regions,photos:0}),/photo of the same/);
  const answer='Here you go:\n1: #FF9114\nRegion 2 - d92d25\n**2:** #D0302A (flames)\n3: #000000\nthanks';
  assert.deepEqual(readAnswer(answer,{regions:2}),{pairs:[[1,'#FF9114'],[2,'#D0302A']],skipped:3});
  assert.deepEqual(readAnswer(answer,{regions:2,allowed:['#D92D25','#FF9114']}).pairs,[[1,'#FF9114'],[2,'#D92D25']],'answers move to the nearest allowed colour');
  assert.deepEqual(readAnswer('',{regions:2}),{pairs:[],skipped:0});
});
