import test from 'node:test';
import assert from 'node:assert/strict';
import {inlayRegions} from './inlay-split.js';
import {autoSeparate} from './auto-split.js';
import {signedVolume} from './mesh-cut.js';

// A box whose faces are divided into 1 mm squares; `colourAt(x, y)` paints its top.
function box(size,height,colourAt=()=>1){
  const faces=[],quad=(a,b,c,d,colour)=>{faces.push({points:[a,b,c],attrs:'',colour},{points:[a,c,d],attrs:'',colour});};
  const zs=[...Array(Math.max(1,Math.round(height))+1).keys()].map(i=>i*height/Math.max(1,Math.round(height)));
  for(let i=0;i<size;i++)for(let j=0;j<size;j++){
    quad([i,j,height],[i+1,j,height],[i+1,j+1,height],[i,j+1,height],colourAt(i,j));
    quad([i,j,0],[i,j+1,0],[i+1,j+1,0],[i+1,j,0],1);
  }
  for(let i=0;i<size;i++)for(let k=0;k<zs.length-1;k++){
    const a=zs[k],b=zs[k+1];
    quad([i,0,a],[i+1,0,a],[i+1,0,b],[i,0,b],1);quad([i+1,size,a],[i,size,a],[i,size,b],[i+1,size,b],1);
    quad([0,i+1,a],[0,i,a],[0,i,b],[0,i+1,b],1);quad([size,i,a],[size,i+1,a],[size,i+1,b],[size,i,b],1);
  }
  return faces;
}
const manifold=faces=>{const edges=new Map(),key=p=>p.map(n=>n.toFixed(5)).join(',');for(const f of faces)for(let i=0;i<3;i++){const a=key(f.points[i]),b=key(f.points[(i+1)%3]),k=[a,b].sort().join('|'),e=edges.get(k)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(k,e);}return [...edges.values()].every(([n,d])=>n===2&&d===0);};
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} is not ${b}`);

test('a painted patch becomes a thin part, and the body keeps a matching pocket',()=>{
  const faces=box(10,6,(x,y)=>x>=3&&x<7&&y>=3&&y<7?2:1),result=inlayRegions(faces,1,{depth:.8,attributes:c=>` c="${c}"`});
  assert.equal(result.pieces.length,1);assert.equal(result.pieces[0].colour,2);
  const piece=result.pieces[0].faces;
  // The shown surface gives the way up: one clear direction, here straight along an axis.
  {const up=result.pieces[0].up,len=Math.hypot(...up);assert.ok(len>0);assert.ok(Math.max(...up.map(Math.abs))/len>.99);}
  assert.ok(manifold(piece)&&manifold(result.body));
  const volume=signedVolume(piece);assert.ok(volume>16*.8*.85&&volume<=16*.8+1e-6,String(volume));near(signedVolume(result.body)+volume,600);
  // The visible surface is untouched: the original painted faces are the top of the part.
  assert.equal(piece.filter(f=>f.points.every(p=>p[2]===6)).length,32);
  assert.ok(piece.filter(f=>f.points.some(p=>p[2]!==6)).every(f=>f.attrs===' c="2"'));
  // The pocket is new body surface, in the body's colour.
  const original=new Set(faces),pocket=result.body.filter(f=>!original.has(f));assert.ok(pocket.length>=32&&pocket.every(f=>f.colour===1&&f.attrs===' c="1"'));
});
test('two colours that meet share the wall between them, and nothing is lost',()=>{
  const faces=box(10,6,(x,y)=>y>=3&&y<7?(x>=2&&x<5?2:x>=5&&x<8?3:1):1),result=inlayRegions(faces,1,{depth:.6});
  assert.deepEqual(result.pieces.map(p=>p.colour).sort(),[2,3]);
  for(const p of result.pieces){assert.ok(manifold(p.faces));const volume=signedVolume(p.faces);assert.ok(volume>12*.6*.85&&volume<=12*.6+1e-6,String(volume));}
  assert.ok(manifold(result.body));near(signedVolume(result.body)+result.pieces.reduce((n,p)=>n+signedVolume(p.faces),0),600);
});
test('patches that only touch at a corner, tiny patches and thin models are left alone, with a reason',()=>{
  // Two squares meeting at one point: the corner faces go back to the body, the rest still separates.
  const corner=inlayRegions(box(10,6,(x,y)=>(x>=2&&x<5&&y>=2&&y<5)||(x>=5&&x<8&&y>=5&&y<8)?2:1),1,{depth:.8,minArea:1});
  assert.equal(corner.pieces.length,2);assert.ok(manifold(corner.body)&&corner.pieces.every(p=>manifold(p.faces)));
  const tiny=inlayRegions(box(10,6,(x,y)=>x===4&&y===4?2:1),1,{depth:.8});
  assert.equal(tiny.pieces.length,0);assert.match(tiny.kept[0].reason,/Smaller than 3 mm²/);assert.equal(tiny.body.length,box(10,6).length);
  const thin=inlayRegions(box(10,.4,(x,y)=>x>=3&&x<7&&y>=3&&y<7?2:1),1,{depth:.8});
  assert.equal(thin.pieces.length,0);assert.match(thin.kept.map(k=>k.reason).join(' '),/too thin under this colour/);
  // Painted sub-triangles whose edges do not meet are refused, not guessed at.
  const open=box(10,6,(x,y)=>x>=3&&x<7&&y>=3&&y<7?2:1).slice(1);
  assert.match(inlayRegions(open,1).kept[0].reason,/edges that do not meet/);
});
test('automatic separation sinks surface colours when asked, and leaves them painted on otherwise',()=>{
  const part={name:'Tile',base:1,subtype:'normal_part',settings:{},faces:box(10,6,(x,y)=>x>=3&&x<7&&y>=3&&y<7?2:1).map(f=>({...f,attrs:''}))};
  const without=autoSeparate([part]);assert.equal(without.report.separated.length,0);
  const sunk=autoSeparate([part],{inlay:{depth:.8}});
  assert.deepEqual(sunk.report.separated,[{colour:2,part:0,inlay:true,pin:false,connector:null}]);
  assert.deepEqual(sunk.names,['body','colour 2 · inlay 1']);assert.equal(sunk.groups[1][0].base,2);
  assert.ok(sunk.report.retained.every(r=>r.informational));
  // 16 mm² of colour is below a 25 mm² limit, so it stays painted and nothing is cut.
  const small=autoSeparate([part],{inlay:{depth:.8},minArea:25});
  assert.equal(small.report.separated.length,0);assert.deepEqual(small.names,['body']);
  assert.ok(small.report.retained.some(r=>/Smaller than 25 mm²/.test(r.reason)&&r.informational));
  assert.equal(autoSeparate([part],{inlay:{depth:.8},minArea:10}).report.separated.length,1);
});
