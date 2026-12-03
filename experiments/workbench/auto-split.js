import {connectedParts,signedVolume} from './mesh-cut.js';
import {separateColour,colourBoundary} from './mesh-joint.js';
import {inlayRegions} from './inlay-split.js';
import {decode,encode} from '../../web/shared/paint.js';
import {leafTriangles} from '../../web/shared/standard.js';

const paint=c=>` paint_color="${encode({kind:'leaf',state:c})}"`;
const area=f=>{const a=f.points[1].map((v,i)=>v-f.points[0][i]),b=f.points[2].map((v,i)=>v-f.points[0][i]);return Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);};
const bounds=faces=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const f of faces)for(const p of f.points)for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}return {min,max};};
const disjoint=(a,b)=>a.min.some((v,i)=>v>b.max[i]+1e-6||b.min[i]>a.max[i]+1e-6);
function closed(faces){
  const edges=new Map(),key=p=>p.map(n=>Math.round(n/1e-6)).join(',');
  for(const f of faces)for(let i=0;i<3;i++){const a=key(f.points[i]),b=key(f.points[(i+1)%3]),k=[a,b].sort().join('|'),e=edges.get(k)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(k,e);}
  return [...edges.values()].every(([count,direction])=>count===2&&direction===0)&&signedVolume(faces)>.01;
}
function resolvedCaps(faces,base){return faces.map(f=>{if(f.colour!==undefined)return f;const code=/(?:slic3rpe:)?(?:mmu_segmentation|paint_color)="([0-9a-f]*)"/i.exec(f.attrs)?.[1];return {...f,colour:code?decode(code).state||base:base};});}

/** One colour per original triangle: the colour covering most of it. Finely painted
 * models carry thousands of sub-triangle specks and edges that no longer meet, which
 * leave no boundary a part can be cut along. Returns null when nothing is subdivided. */
export function wholeFaceColours(part){
  let subdivided=0;
  const faces=part.faces.map(f=>{
    const code=/(?:slic3rpe:)?(?:mmu_segmentation|paint_color)="([0-9a-f]*)"/i.exec(f.attrs)?.[1],node=code?decode(code):null;
    if(!node||node.kind==='leaf')return {...f,colour:node?.state||part.base};
    subdivided++;const share=new Map();
    for(const leaf of leafTriangles(f.points,node)){const c=leaf.state||part.base;share.set(c,(share.get(c)||0)+area({points:leaf.triangle}));}
    const colour=[...share].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0];
    return {...f,attrs:f.attrs.replace(/\s*(?:slic3rpe:)?(?:mmu_segmentation|paint_color)="[^"]*"/g,'')+paint(colour),colour};
  });
  return subdivided?{...part,faces}:null;
}

/** Conservative auto mode: keep the largest painted area as the body, and
 * test every other connected colour region independently. No guessed cuts. */
export function autoSeparate(parts,{connector=null,inlay=null,minArea=0,progress=()=>{}}={}){
  const report={separated:[],retained:[]},sources=[];
  for(const part of parts){
    const shells=connectedParts(part.faces),boxes=shells.map(bounds);
    // Inner cavity shells and overlapping volumes must remain together.
    const safe=shells.length>1&&shells.length<=64&&shells.every(closed)&&boxes.every((b,i)=>boxes.slice(i+1).every(c=>disjoint(b,c)));
    sources.push(...(safe?shells.map(faces=>({...part,faces})): [part]));
  }
  const boxes=sources.map(p=>bounds(p.faces));
  const separateShells=sources.length>1&&sources.every(p=>closed(p.faces))&&boxes.every((b,i)=>boxes.slice(i+1).every(c=>disjoint(b,c)));
  const anchors=[],detached=[],dowels=[],joints=[];
  for(const [partIndex,part] of sources.entries()){
    let remaining=part.faces;const retainedStart=report.retained.length;
    const sizes=new Map();for(const f of remaining)sizes.set(f.colour,(sizes.get(f.colour)||0)+area(f));
    const [body]=[...sizes].sort((a,b)=>b[1]-a[1])[0]||[];
    const candidates=[...sizes.keys()].filter(c=>c!==body).sort((a,b)=>a-b);
    for(const colour of candidates){
      // Keep stable references to each original region as the body changes.
      const regions=connectedParts(remaining.filter(f=>f.colour===colour));
      const candidates=regions.length>32?regions.map(region=>({region,area:region.reduce((sum,f)=>sum+area(f),0)})).sort((a,b)=>b.area-a.area).slice(0,32).map(r=>r.region):[...regions];
      if(regions.length>32)report.retained.push({colour,count:regions.length-32,reason:'Automatic separation checks up to 32 large regions per colour; these smaller patches stayed attached.'});
      // Colours smaller than the chosen size stay painted on the body.
      if(minArea>0){
        const big=candidates.filter(region=>region.reduce((sum,f)=>sum+area(f),0)/2>=minArea);
        if(big.length<candidates.length)report.retained.push({colour,count:candidates.length-big.length,informational:true,reason:`Smaller than ${minArea} mm², so it stays painted on the body.`});
        candidates.length=0;candidates.push(...big);
      }
      let current=regions;
      for(const [checked,region]of candidates.entries()){
        const index=regions.indexOf(region);
        if(detached.length>=60){report.retained.push({colour,count:1,reason:'Automatic separation is limited to 60 detached pieces per object.'});continue;}
        progress(`Checking colour ${colour}, region ${checked+1} of ${candidates.length}…`);
        current??=connectedParts(remaining.filter(f=>f.colour===colour));
        const at=current.findIndex(group=>group.includes(region[0]));
        if(at<0)continue;
        try{
          // Reject malformed small patches before scanning the full model again.
          colourBoundary(current[at]);
          const alreadySeparate=closed(region);
          let result,flat=false;
          try{result=separateColour(remaining,colour,{region:at,connector:alreadySeparate?null:connector,capAttributes:paint});}
          catch(error){
            // No room for the connector is not a reason to keep the colour attached: separate it with a plain flat join.
            if(!connector||alreadySeparate||!/\b(pin|connector|sockets?|dowel)\b/i.test(error.message))throw error;
            result=separateColour(remaining,colour,{region:at,connector:null,capAttributes:paint});flat=true;
          }
          if(!result.remaining.length)continue;
          const piece=result.parts[0],joint=result.joints[0];
          detached.push([{...part,base:colour,faces:piece,pinDirections:joint?.kind==='pin'?[joint.normal.map(v=>-v)]:[]}]);
          if(joint)joints.push(joint);
          dowels.push(...(result.loose||[]).map(({faces,joint})=>[{name:'Separate dowel',base:colour,faces,settings:{},subtype:'normal_part',dowel:true,pinDirections:[joint.normal]}]));
          remaining=resolvedCaps(result.remaining,part.base);
          current=null;
          report.separated.push({colour,part:partIndex,region:index,pin:joint?.kind==='pin',connector:joint?.kind||null,...(flat?{flat:true}:{})});
          if(flat)report.retained.push({colour,count:1,informational:true,reason:'Separated with a flat join for gluing: the connector does not fit this small piece.'});
        }catch(error){report.retained.push({colour,count:1,reason:error.message.includes('already a disconnected part')?'This small or reversed shell stays with the body to preserve its shape.':error.message});}
      }
    }
    // Colours with no flat base of their own: sink them into the body as thin parts.
    if(inlay&&body!==undefined){
      const sunk=inlayRegions(remaining,body,{depth:inlay.depth,minArea:Math.max(3,minArea),attributes:paint,progress});
      if(sunk.pieces.length){
        remaining=sunk.body;
        const done=new Set(sunk.pieces.map(p=>p.colour));
        report.retained=[...report.retained.slice(0,retainedStart),...report.retained.slice(retainedStart).filter(r=>r.informational||!done.has(r.colour))];
        for(const piece of sunk.pieces){detached.push([{...part,base:piece.colour,faces:piece.faces,pinDirections:[],faceUp:piece.up}]);report.separated.push({colour:piece.colour,part:partIndex,inlay:true,pin:false,connector:null});}
      }
      report.retained.push(...sunk.kept);
    }
    anchors.push({...part,faces:remaining});
  }
  const groups=[...(separateShells?anchors.map(p=>[p]):[anchors]),...detached,...dowels];
  const names=[...(separateShells?anchors.map((_,i)=>`part ${i+1}`):['body']),...report.separated.map((p,i)=>`colour ${p.colour} · ${p.inlay?'inlay':'part'} ${i+1}`),...dowels.map((_,i)=>`dowel ${i+1}`)];
  report.disconnected=separateShells?anchors.length:0;
  report.parts=groups.length;
  return {groups,names,report,joints};
}
