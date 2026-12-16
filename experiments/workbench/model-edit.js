// Workbench-only editing. Source objects and archive members remain intact.
// Each edited copy gets new resources so shared meshes cannot repaint siblings.
import {readProject,selectionInstances,matrixFromText,matmul,applyMatrix,isHiddenPart,isPrintablePart,MODEL_FILE,SRC_BBL_MODEL,SRC_BBL_PROJECT,MAX_SOURCE_COLOURS} from '../../web/shared/project.js';
import {decode,encode} from '../../web/shared/paint.js';
import {leafTriangles} from '../../web/shared/standard.js';
import {connectedParts} from './mesh-cut.js';
import {cutPaintedPart as cutPart} from './painted-cut.js';
import {separateColour,separateShape} from './mesh-joint.js';
import {orientPinUp,turnParts} from './orientation.js';
import {autoSeparate,wholeFaceColours} from './auto-split.js';
import {autoAssembly,assemblyMeshHealth} from './assembly-split.js';
import {repairMesh} from './mesh-repair.js';
import {detectShapeParts} from './shape-parts.js';
import {detectRaisedParts} from './raised-parts.js';
import {mapShapePreview,matchPreview} from './shape-preview.js';
import {surfaceGraph,traceBoundary} from './surface-boundary.js';
import {inspectionSoup} from './split-inspection.js';
const decoder=new TextDecoder(),encoder=new TextEncoder();
const text=(entries,name)=>decoder.decode(entries.get(name)||new Uint8Array());
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const attr=(s,k)=>new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(s)?.[1];
const paintRE=/(?:slic3rpe:)?(?:mmu_segmentation|paint_color)="([0-9a-f]*)"/i;
const paintLeaf=n=>` paint_color="${encode({kind:'leaf',state:n})}"`;
const stripPaint=s=>s.replace(/\s*(?:slic3rpe:)?(?:mmu_segmentation|paint_color)="[^"]*"/g,'');

function objectBlock(entries,member,id){const found=[...text(entries,member).matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)].find(m=>attr(m[1],'id')===String(id));if(!found)throw Error('A referenced part is missing from the source file.');return found[2];}
export function sourceParts(project,plateId,id){
  const object=project.objects.get(String(id)),meta=project.meta.get(String(id))||{};
  if(!object)throw Error('Select an object on the current plate.');
  const parts=[];
  for(const [,instance]of selectionInstances(project,plateId,[String(id)])){
    const components=object.hasMesh?[{objectid:id,path:MODEL_FILE}]:object.components;
    for(const c of components){
      const member=(c.path||MODEL_FILE).replace(/^\//,''),body=objectBlock(project.entries,member,c.objectid);
      if(!body.includes('<mesh'))throw Error('This nested assembly must be separated in its slicer first.');
      const part=(meta.parts||[]).find(p=>String(p.id)===String(c.objectid))||{},base=part.extruder||meta.extruder||1;
      const matrix=matmul(matrixFromText(c.transform),matrixFromText(instance)),points=[];
      for(const v of body.matchAll(/<vertex\b([^>]*)\/>/g)){const p=['x','y','z'].map(a=>Number(attr(v[1],a)));if(p.some(n=>!Number.isFinite(n)))throw Error('The source has an invalid vertex.');points.push(applyMatrix(matrix,p));}
      const faces=[];
      for(const t of body.matchAll(/<triangle\b([^>]*)\/>/g)){const ids=['v1','v2','v3'].map(a=>Number(attr(t[1],a)));if(ids.some(i=>!points[i]))throw Error('A source triangle references a missing vertex.');faces.push({points:ids.map(i=>points[i]),attrs:t[1].replace(/\s*v[123]="[^"]*"/g,'')});}
      parts.push({name:part.name||meta.name||`Object ${id}`,base,settings:part.settings||{},subtype:isPrintablePart(part.subtype)?'normal_part':part.subtype,faces});
    }
  }
  if(!parts.length)throw Error('This object has no printable instances.');
  return {parts,meta};
}

function recolour(part,from,to){
  if(isHiddenPart(part.subtype))return part;
  return {...part,faces:part.faces.map(face=>{
    const original=paintRE.exec(face.attrs)?.[1];
    let value;
    if(from==='all')value=paintLeaf(to);
    else if(original){const node=decode(original);const map={[Number(from)]:to};if(Number(from)===part.base)map[0]=to;
      const replace=n=>n.kind==='leaf'?{...n,state:map[n.state]??n.state}:{...n,children:n.children.map(replace)};
      value=` paint_color="${encode(replace(node))}"`;
    }else value=paintLeaf(part.base===Number(from)?to:part.base);
    return {...face,attrs:stripPaint(face.attrs)+value};
  })};
}

const hasAttachedPin=connector=>connector&&(connector.kind||'pin')==='pin';
const dowelPart=(part,{faces,joint,colour})=>({name:'Separate dowel',base:colour||part.base,settings:{},subtype:'normal_part',faces,dowel:true,pinDirections:[joint.normal]});

function colourFaces(part){
  return part.faces.flatMap(f=>{
    const code=paintRE.exec(f.attrs)?.[1],node=code?decode(code):{kind:'leaf',state:part.base};
    if(node.kind==='split')for(const a of f.attrs.matchAll(/(?:support|seam)[\w:]*="([0-9a-f]+)"/gi))if(decode(a[1]).kind!=='leaf')throw Error('This object has overlapping subdivided colour and support/seam painting. Separate it in the slicer to preserve both.');
    return leafTriangles(f.points,node).map(leaf=>({points:leaf.triangle,attrs:node.kind==='leaf'?f.attrs:stripPaint(f.attrs)+paintLeaf(leaf.state||part.base),colour:leaf.state||part.base}));
  });
}

export function inspectRegions(input,{plateId=1,objectIds=[],from}={},progress=()=>{}){
  if(objectIds.length!==1)throw Error('Select one object to choose a painted region.');
  const project=readProject(input,{allowNegative:true,allowModifiers:true,allowSupportControls:true}),{parts}=sourceParts(project,plateId,objectIds[0]),regions=[];
  if(parts.some(p=>isHiddenPart(p.subtype)))throw Error('This object contains a negative, settings modifier or support-control volume. Split it in your slicer to preserve its roles.');
  for(const [partIndex,part] of parts.entries()){
    const faces=colourFaces(part),groups=connectedParts(faces.filter(f=>f.colour===Number(from)));
    if(groups.length>32)throw Error('This colour has more than 32 disconnected patches. Separate it in your slicer or use a plane cut.');
    for(const [index,group] of groups.entries()){
      progress(`Checking colour region ${regions.length+1}…`);
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      for(const f of group)for(const p of f.points)for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}
      let error='';try{separateColour(faces,Number(from),{region:index,capAttributes:paintLeaf});}catch(e){error=e.message;}
      regions.push({id:`${partIndex}:${index}`,size:max.map((v,i)=>v-min[i]),bounds:{min,max},error,triangles:group.length});
    }
  }
  return regions;
}

// 'raised:balanced' looks for detail standing proud of the body instead of following creases;
// 'both:balanced' does that and then divides the body that is left along its creases.
function proposals(faces,detail){
  if(detail.startsWith('raised:'))return detectRaisedParts(faces,{detail:detail.slice(7)});
  if(!detail.startsWith('both:'))return detectShapeParts(faces,{detail});
  const [body,...raised]=detectRaisedParts(faces,{detail:detail.slice(5)});
  if(!raised.length)return detectShapeParts(faces,{detail:'coarse'});
  // Faces with no area cannot be judged by their creases; they ride along with the first body piece.
  return [...creased(faces,body,'coarse'),...raised];
}
// The crease finder on some of a part's faces, answered in that part's face numbers.
function creased(faces,chosen,detail){
  const flat=f=>{const [a,b,c]=f.points,u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];return !(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>=1e-12);};
  const sound=chosen.filter(i=>!flat(faces[i])),spare=chosen.filter(i=>flat(faces[i]));
  const pieces=sound.length?detectShapeParts(sound.map(i=>faces[i]),{detail}).map(g=>g.map(i=>sound[i])):[[]];
  pieces[0]=[...pieces[0],...spare].sort((a,b)=>a-b);
  return pieces.filter(g=>g.length);
}
/** A region's faces in smaller pieces along its creases: at most `most`, largest first, or null when it has no crease to divide along. */
export function divideRegion(faces,chosen,most=8){
  for(const detail of ['coarse','balanced','fine']){
    let pieces;try{pieces=creased(faces,chosen,detail);}catch{continue;}
    if(pieces.length<2)continue;
    return gather(faces,pieces.sort((a,b)=>b.length-a.length),most);
  }
  return null;
}
// Keep the `most` largest pieces; each smaller one joins the piece it shares the most edges with.
function gather(faces,pieces,most){
  if(pieces.length<=most)return pieces;
  const key=p=>p.map(n=>Math.round(n*1e5)).join(','),edges=new Map(),shared=pieces.map(()=>new Map());
  pieces.forEach((group,k)=>{for(const f of group){const points=faces[f].points.map(key);for(let e=0;e<3;e++){
    const a=points[e],b=points[(e+1)%3],id=a<b?`${a}|${b}`:`${b}|${a}`,other=edges.get(id);
    if(other===undefined)edges.set(id,k);
    else if(other!==k){shared[k].set(other,(shared[k].get(other)||0)+1);shared[other].set(k,(shared[other].get(k)||0)+1);}
  }}});
  const into=pieces.map((_,k)=>k),root=k=>{while(into[k]!==k)k=into[k];return k;};
  for(let k=pieces.length-1;k>=most;k--){
    const touching=new Map();for(const [other,n] of shared[k]){const r=root(other);if(r!==k)touching.set(r,(touching.get(r)||0)+n);}
    let best=0,count=0;for(const [r,n] of touching)if(n>count||n===count&&r<best){best=r;count=n;}
    into[k]=best;for(const [other,n] of shared[k])shared[best].set(other,(shared[best].get(other)||0)+n);
  }
  const whole=pieces.slice(0,most).map(g=>[...g]);
  for(let k=most;k<pieces.length;k++)whole[root(k)].push(...pieces[k]);
  return whole.map(g=>g.sort((a,b)=>a-b)).sort((a,b)=>b.length-a.length);
}
/**
 * The part of a region within reach of a point: the faces whose middles are inside
 * `radius` of `point` and joined to the face nearest it. Returns [spot, rest], or
 * null when the spot would be nothing or the whole region.
 */
export function spotRegion(faces,chosen,point,radius){
  const middle=i=>[0,1,2].map(a=>(faces[i].points[0][a]+faces[i].points[1][a]+faces[i].points[2][a])/3),gap=i=>Math.hypot(...middle(i).map((v,a)=>v-point[a]));
  let start=-1,near=Infinity;const inside=[];
  for(const i of chosen){const d=gap(i);if(d<=radius){inside.push(i);if(d<near){near=d;start=i;}}}
  if(start<0)return null;
  const key=p=>p.map(n=>Math.round(n*1e5)).join(','),edges=new Map();
  for(const i of inside){const points=faces[i].points.map(key);for(let e=0;e<3;e++){const a=points[e],b=points[(e+1)%3],id=a<b?`${a}|${b}`:`${b}|${a}`;if(!edges.has(id))edges.set(id,[]);edges.get(id).push(i);}}
  const spot=new Set([start]),queue=[start];
  while(queue.length){const i=queue.pop(),points=faces[i].points.map(key);for(let e=0;e<3;e++){const a=points[e],b=points[(e+1)%3];for(const next of edges.get(a<b?`${a}|${b}`:`${b}|${a}`))if(!spot.has(next)){spot.add(next);queue.push(next);}}}
  if(spot.size===chosen.length)return null;
  return [chosen.filter(i=>spot.has(i)),chosen.filter(i=>!spot.has(i))];
}
/**
 * The regions of an object. `splits` lists the regions divided by hand, in the
 * order they were divided: a region name divides it along its creases, and
 * {id, point, radius} cuts a round spot out of it. `memo`, an object the caller
 * keeps, saves finding the same regions twice.
 */
export function shapeRegions(parts,detail,progress=()=>{},splits=[],memo=null){
  if(parts.some(p=>isHiddenPart(p.subtype)))throw Error('This object contains a modifier, negative volume or support-control volume. Use your slicer to preserve its role.');
  if(parts.reduce((n,p)=>n+p.faces.length,0)>750000)throw Error('Select an object with fewer than 750,000 triangles for shape detection.');
  const measure=(id,part,faces)=>{
    const min=[Infinity,Infinity,Infinity],max=min.map(()=>-Infinity);
    for(const f of faces)for(const v of parts[part].faces[f].points)for(let a=0;a<3;a++){min[a]=Math.min(min[a],v[a]);max[a]=Math.max(max[a],v[a]);}
    return {id,part,faces,bounds:{min,max},size:max.map((v,a)=>v-min[a]),triangles:faces.length};
  };
  splits=Array.isArray(splits)?splits:[];
  const steps=splits.map(s=>JSON.stringify(s));let regions,done=0;
  if(memo?.detail===String(detail)){
    regions=[...memo.base];
    // Carry on from the divisions already made, when this list starts with them.
    if(memo.steps&&memo.steps.length<=steps.length&&memo.steps.every((s,i)=>s===steps[i])){regions=[...memo.regions];done=memo.steps.length;}
  }else{
    regions=[];
    for(const [part,p] of parts.entries()){
      progress(`Finding shape regions in part ${part+1} of ${parts.length}…`);
      for(const [i,faces] of proposals(p.faces,String(detail)).entries())regions.push(measure(`${part}:${i}`,part,faces));
    }
    if(memo){memo.detail=String(detail);memo.base=[...regions];memo.steps=null;}
  }
  // A piece is named after its parent, so the same list always gives the same regions.
  for(const split of splits.slice(done)){
    const spot=split&&typeof split==='object',id=String(spot?split.id:split);
    const at=regions.findIndex(r=>r.id===id);if(at<0)throw Error('Choose the shape regions again; this selection is no longer available.');
    progress('Dividing the region…');
    const whole=regions[at];let pieces;
    if(spot){
      const point=(split.point||[]).map(Number),radius=Number(split.radius);
      if(point.length!==3||point.some(n=>!Number.isFinite(n))||!(radius>0))throw Error('Click the spot on the model again.');
      pieces=spotRegion(parts[whole.part].faces,whole.faces,point,radius);
      if(!pieces)throw Error('The spot covers this whole region or misses it. Change the spot width and click again.');
    }else{
      pieces=divideRegion(parts[whole.part].faces,whole.faces);
      if(!pieces)throw Error('This region has no crease to divide along. Cut a round spot out of it instead, or paint it by hand.');
    }
    regions.splice(at,1,...pieces.map((faces,k)=>measure(`${whole.id}.${k}`,whole.part,faces)));
  }
  if(regions.length>96)throw Error('This detail produces more than 96 regions. Choose Fewer parts and detect again.');
  if(memo){memo.steps=steps;memo.regions=[...regions];}
  return regions;
}
// Region faces passed in from an earlier detection, checked against this object: one entry per wanted region, real faces, none shared.
function knownRegions(parts,regionFaces,shapeIds){
  if(!Array.isArray(regionFaces)||!regionFaces.length)return null;
  const wanted=new Set(shapeIds.map(String)),seen=parts.map(()=>new Set()),out=[];
  if(regionFaces.length!==wanted.size)return null;
  for(const r of regionFaces){
    const id=String(r?.id),part=r?.part,faces=r?.faces;
    if(!wanted.delete(id)||!Number.isInteger(part)||!parts[part]||!faces?.length)return null;
    const limit=parts[part].faces.length,mine=seen[part];
    for(const f of faces){if(!Number.isInteger(f)||f<0||f>=limit||mine.has(f))return null;mine.add(f);}
    out.push({id,part,faces:Array.from(faces)});
  }
  return out;
}
/** The faces of the named regions from a kept detection, for handing to editProject as `regionFaces`; null when it no longer holds them. */
export function regionFacesFrom(memo,{detail='coarse',splits=[],ids=[]}={}){
  if(!memo?.regions||memo.detail!==String(detail)||JSON.stringify((memo.steps||[]))!==JSON.stringify((Array.isArray(splits)?splits:[]).map(s=>JSON.stringify(s))))return null;
  const out=[];for(const id of ids){const r=memo.regions.find(r=>r.id===String(id));if(!r)return null;out.push({id:r.id,part:r.part,faces:Int32Array.from(r.faces)});}
  return out;
}
export function inspectShapes(input,{plateId=1,objectIds=[],detail='coarse',previewPositions=[],splits=[]}={},progress=()=>{},memo=null){
  if(objectIds.length!==1)throw Error('Select one object to detect its shape regions.');
  // `memo` keeps the read geometry, the regions and the preview match between calls for the same file, object and view.
  const parts=memo?.parts||sourceParts(readProject(input,{allowNegative:true,allowModifiers:true,allowSupportControls:true}),plateId,objectIds[0]).parts;
  if(memo)memo.parts=parts;
  const regions=shapeRegions(parts,detail,progress,splits,memo);
  let match=memo?.match;
  if(!match){progress('Matching the highlighted regions to your preview…');match=matchPreview(parts,previewPositions);if(memo)memo.match=match;}
  return {regions:regions.map(({faces,...r})=>r),previewRegions:mapShapePreview(parts,regions,previewPositions,match),offset:match.offset};
}

function meshXml(part,id){
  const vertices=[],triangles=[],indices=new Map();
  const add=p=>{const key=p.map(n=>Number(n.toFixed(7))).join(',');if(indices.has(key))return indices.get(key);const index=vertices.length;indices.set(key,index);vertices.push(`<vertex x="${+p[0].toFixed(7)}" y="${+p[1].toFixed(7)}" z="${+p[2].toFixed(7)}"/>`);return index;};
  for(const f of part.faces){const ids=f.points.map(add);if(new Set(ids).size<3)continue;triangles.push(`<triangle v1="${ids[0]}" v2="${ids[1]}" v3="${ids[2]}"${f.attrs}/>`);}
  return `<object id="${id}" type="model"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
}
const settingsXml=settings=>Object.entries(settings||{}).map(([k,v])=>`<metadata key="${esc(k)}" value="${esc(v)}"/>`).join('');

// Prusa range expansion creates virtual mesh members. Native edit metadata must
// reference those same members so untouched objects keep their volume identity.
function preserveExpandedVolumes(entries,project){
  for(const [name,data] of project.entries)if(!entries.has(name))entries.set(name,data);
  let root=text(entries,MODEL_FILE),external=false;
  root=root.replace(/<object\b([^>]*)>([\s\S]*?)<\/object>/g,(full,attributes,body)=>{
    const object=project.objects.get(attr(attributes,'id'));
    if(!object||object.hasMesh||!body.includes('<mesh'))return full;
    const components=object.components.map(c=>{
      if(c.path)external=true;
      return `<component objectid="${esc(c.objectid)}"${c.path?` p:path="${esc(c.path)}"`:''}${c.transform?` transform="${esc(c.transform)}"`:''}/>`;
    }).join('');
    return `<object${attributes}>${body.replace(/<mesh\b[\s\S]*?<\/mesh>/,`<components>${components}</components>`)}</object>`;
  });
  if(external&&!/xmlns:p=/.test(root))root=root.replace('<model ','<model xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" ');
  entries.set(MODEL_FILE,encoder.encode(root));
}

const originalMetaXml=m=>`<object id="${esc(m.id)}"><metadata key="name" value="${esc(m.name)}"/><metadata key="extruder" value="${m.extruder??1}"/>${settingsXml(m.settings)}${(m.parts||[]).map(p=>`<part id="${esc(p.id)}" subtype="${esc(p.subtype||'normal_part')}"><metadata key="name" value="${esc(p.name)}"/>${p.extruder!=null?`<metadata key="extruder" value="${p.extruder}"/>`:''}${settingsXml(p.settings)}</part>`).join('')}</object>`;

export function editProject(input,{plateId=1,objectIds=[],operation,from='all',colour,axis=2,position=50,connector=null,region=null,orientPins=true,shapeIds=[],detail='coarse',splits=[],regionFaces=null,assignments=[],boundary=null,turn=null,inlay=null,minArea=0,previewOnly=false,includeAssembly=false}={},progress=()=>{}){
  const entries=new Map(input),project=readProject(entries,{allowNegative:true,allowModifiers:true,allowSupportControls:true});
  if(!objectIds.length)throw Error('Select an object first.');
  // Native edit metadata cannot describe untouched inline Prusa volume ranges.
  // Even editing a different object would make those ranges lose their roles.
  if(project.kind==='prusa' && [...project.meta.values()].some(meta=>meta.parts.length>1 || meta.parts.some(part=>isHiddenPart(part.subtype))))
    throw Error('This Prusa project contains volume ranges. Convert it to Orca first, then edit it to preserve every volume and its role.');
  if(!Number.isFinite(minArea)||minArea<0||minArea>10000)throw Error('Choose a smallest part size between 0 and 10,000 mm².');
  if(inlay&&(!Number.isFinite(inlay.depth)||inlay.depth<.4||inlay.depth>2))throw Error('Use an inlay depth between 0.4 and 2 mm.');
  if(!['colour','cut','separate','separate-colour','remove-colour','auto-separate','auto-assembly','shape-colour','shape-separate','boundary-separate','repair','orient'].includes(operation))throw Error('Choose Colour, Split or Repair mesh.');
  const repairing=operation==='repair',turning=operation==='orient';
  const automatic=['auto-separate','auto-assembly'].includes(operation);
  const shaping=operation.startsWith('shape-')||operation==='boundary-separate',painting=operation==='colour'||operation==='shape-colour';
  if(shaping&&objectIds.length!==1)throw Error('Select one object for a shape edit.');
  if(automatic&&connector&&connector.side==='base')throw Error('Automatic separation places pins on the detached pieces.');
  if(['separate-colour','remove-colour'].includes(operation)&&(!Number.isInteger(Number(from))||Number(from)<1||Number(from)>project.colors.length))throw Error('Choose a source colour to separate.');
  const colours=project.colors.slice();let target=0;
  const filamentFor=hex=>{
    if(!/^#[0-9a-f]{6}$/i.test(hex||''))throw Error('Choose a valid filament colour.');
    let at=colours.findIndex(c=>c.toUpperCase()===hex.toUpperCase())+1;
    if(!at){if(colours.length>=MAX_SOURCE_COLOURS)throw Error(`This file already contains ${MAX_SOURCE_COLOURS} colours. Choose an existing filament.`);colours.push(hex.toUpperCase());at=colours.length;}
    return at;
  };
  // Colour by number: each shape region can carry its own filament.
  const numbered=operation==='shape-colour'&&Array.isArray(assignments)&&assignments.length>0,regionFilament=new Map();
  if(numbered){
    for(const a of assignments){if(regionFilament.has(String(a?.id)))throw Error('A region is listed twice. Choose its colour again.');regionFilament.set(String(a?.id),filamentFor(a?.colour));}
    shapeIds=[...regionFilament.keys()];
  }else if(painting)target=filamentFor(colour);
  let next=Math.max(1,...[...project.objects.keys()].map(Number))+1;
  const resources=[],newItems=[],newMeta=[],changes=[],reports=[],joins=[],assemblyGroups=[],assemblyNames=[];
  for(const oldId of objectIds){
    if(operation==='colour' && project.meta.get(String(oldId))?.parts?.some(p=>p.subtype==='modifier_part'))
      throw Error('This object contains a settings modifier. Reassign its filament in Colours, or edit it in your slicer to preserve the modifier.');
    const {parts,meta}=sourceParts(project,plateId,oldId);let groups=[],names=[];const dowels=[];
    const collect=(result,part)=>{joins.push(...(result.joints||[result.joint]).filter(Boolean).map(j=>({...j,objectId:String(oldId),name:meta.name||`Object ${oldId}`})));dowels.push(...(result.loose||[]).map(piece=>[dowelPart(part,piece)]));};
    if(repairing){
      if(parts.some(p=>isHiddenPart(p.subtype)))throw Error('This object includes a modifier, negative volume or support-control volume. Repair its solid parts separately in the slicer to preserve those roles.');
      const repaired=parts.map(part=>({...repairMesh(part.faces,{progress}),part}));
      reports.push({objectId:String(oldId),name:meta.name||`Object ${oldId}`,strategy:'repair',repairs:repaired.map(r=>r.report)});
      if(!repaired.some(r=>r.changed))continue;
      groups=[repaired.map(r=>({...r.part,faces:r.faces}))];names=['repaired'];
    }else if(turning){
      // Every part turns together, so modifiers and cutouts keep their place in the object.
      groups=[turnParts(parts,turn||{})];names=['turned'];
    }else if(shaping){
      let chosen;
      if(operation==='boundary-separate'){
        if(parts.some(p=>isHiddenPart(p.subtype)))throw Error('This object contains a modifier, negative volume or support-control volume. Use your slicer to preserve its role.');
        if(!boundary||!Number.isInteger(boundary.part)||!parts[boundary.part])throw Error('Draw a closed boundary on one part first.');
        progress('Following the boundary on the original mesh…');
        const selection=traceBoundary(surfaceGraph(parts[boundary.part].faces),boundary.points,{closed:true,flip:boundary.flip});
        chosen=[{part:boundary.part,faces:selection.indices}];
      }else{
        // The shape tool can hand over the faces of the regions it already found; anything out of place and they are found again.
        const known=knownRegions(parts,regionFaces,shapeIds);
        const suggestions=known||shapeRegions(parts,detail,progress,splits);chosen=suggestions.filter(r=>shapeIds.includes(r.id));
        if(!chosen.length||chosen.length!==new Set(shapeIds).size)throw Error('Choose the shape regions again; this selection is no longer available.');
      }
      const rest=[],detached=[];
      for(const [partIndex,part] of parts.entries()){
        const mine=chosen.filter(r=>r.part===partIndex),ids=mine.flatMap(r=>r.faces);
        if(!ids.length){rest.push(part);continue;}
        if(painting){
          const wanted=new Map();for(const r of mine)for(const f of r.faces)wanted.set(f,numbered?regionFilament.get(r.id):target);
          rest.push({...part,faces:part.faces.map((f,i)=>wanted.has(i)?{...f,attrs:stripPaint(f.attrs)+paintLeaf(wanted.get(i))}:f)});continue;
        }
        if(ids.length===part.faces.length){if(connector)throw Error('This is an existing complete part. Turn off the locating pin.');detached.push([part]);continue;}
        progress('Checking and closing the selected join…');
        // Give the new cap/pin the selected surface's dominant colour. Keep the
        // original base so implicit paint on the untouched faces means the same.
        const selectedFaces=colourFaces({...part,faces:ids.map(i=>part.faces[i])}),counts=new Map();
        for(const f of selectedFaces){const [a,b,c]=f.points,u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);const area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);counts.set(f.colour,(counts.get(f.colour)||0)+area);}
        const detachedBase=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0];
        const result=separateShape(part.faces,ids,{connector,capAttributes:paintLeaf(part.base),selectedCapAttributes:paintLeaf(detachedBase)});
        collect(result,{...part,base:detachedBase});
        rest.push({...part,faces:result.remaining,pinDirections:hasAttachedPin(connector)&&connector.side==='base'?result.joints.filter(Boolean).map(j=>j.normal):[]});
        detached.push(...result.parts.map((faces,i)=>[{...part,faces,pinDirections:hasAttachedPin(connector)&&connector.side!=='base'&&result.joints[i]?[result.joints[i].normal.map(v=>-v)]:[]}]));
      }
      if(painting)groups=[rest];else{groups=[...(rest.length?[rest]:[]),...detached];names=[...(rest.length?['body']:[]),...detached.map((_,i)=>`shape part ${i+1}`)];if(groups.length<2)throw Error('The entire object is selected. Leave a region on the body or choose Recolour.');}
    }
    else if(operation==='colour')groups=[parts.map(p=>recolour(p,from,target))];
    else {
      if(parts.some(p=>isHiddenPart(p.subtype))){
        if(automatic){reports.push({objectId:String(oldId),name:meta.name,strategy:operation==='auto-assembly'?'assembly':'colour',parts:1,separated:[],retained:[{count:1,reason:'Contains modifier or negative volumes. Use your slicer to preserve their roles.'}]});continue;}
        throw Error('This object contains a negative or modifier volume. Split it in your slicer so its cutouts stay correct.');
      }
      if(automatic){
        let result;
        try{result=operation==='auto-assembly'?autoAssembly(parts,{connector,progress}):autoSeparate(parts.map(p=>({...p,faces:colourFaces(p)})),{connector,inlay,minArea,progress});}
        catch(error){reports.push({objectId:String(oldId),name:meta.name,strategy:operation==='auto-assembly'?'assembly':'colour',parts:1,separated:[],retained:[{count:1,reason:error.message}]});continue;}
        // Fine painting can leave no clean boundary to cut along. Try again with one colour per triangle.
        if(operation==='auto-separate'&&(inlay||(!result.report.separated.length&&!result.report.disconnected))){
          const whole=parts.map(wholeFaceColours);
          if(whole.some(Boolean)){
            progress('Tidying fine paint detail before trying again…');
            try{
              const retry=autoSeparate(parts.map((p,i)=>whole[i]||{...p,faces:colourFaces(p)}),{connector,inlay,minArea,progress});
              if(retry.report.separated.length>result.report.separated.length){retry.report.simplified=true;retry.report.retained.push({count:1,informational:true,reason:'Fine paint detail was tidied to one colour per triangle so the colours could be cut apart.'});result=retry;}
            }catch{/* keep the first, exact result */}
          }
        }
        reports.push({objectId:String(oldId),name:meta.name,...result.report});
        if(result.groups.length<2)continue;
        groups=result.groups;names=result.names;
        joins.push(...(result.joints||[]).map(j=>({...j,objectId:String(oldId),name:meta.name||`Object ${oldId}`})));
      }else if(operation.endsWith('-colour')){
        const rest=[],detached=[];let found=false;
        for(const [partIndex,part] of parts.entries()){
          const faces=colourFaces(part);
          if(!faces.some(f=>f.colour===Number(from))){rest.push(part);continue;}
          if(region&&Number(region.split(':')[0])!==partIndex){rest.push(part);continue;}
          found=true;
          const result=separateColour(faces,Number(from),{connector:operation==='remove-colour'?null:connector,capAttributes:paintLeaf,region:region?Number(region.split(':')[1]):null});
          collect(result,part);
          if(result.remaining.length)rest.push({...part,faces:result.remaining,pinDirections:hasAttachedPin(connector)&&connector.side==='base'?result.joints.filter(Boolean).map(j=>j.normal):[]});
          detached.push(...result.parts.map((faces,i)=>[{...part,base:Number(from),faces,pinDirections:hasAttachedPin(connector)&&connector.side!=='base'&&result.joints[i]?[result.joints[i].normal.map(v=>-v)]:[]}]));
        }
        if(!found)throw Error('This colour is not painted on one of the selected objects. Select only objects that use it.');
        if(rest.length){groups.push(rest);names.push('remainder');}
        if(operation==='separate-colour')for(let i=0;i<detached.length;i++){groups.push(detached[i]);names.push(`colour ${from}${detached.length>1?` · ${i+1}`:''}`);}
      }else if(operation==='separate'){
        groups=parts.flatMap(p=>connectedParts(p.faces).map(faces=>[{...p,faces}]));
        if(groups.length<2)throw Error('This is one connected piece. Use a plane cut to make separate parts.');
        if(groups.length>64)throw Error('This object contains more than 64 disconnected shells. Repair or group them in your slicer first.');
      } else {
        if(![0,1,2].includes(axis))throw Error('Choose an X, Y or Z cut direction.');
        if(!Number.isFinite(position)||position<=0||position>=100)throw Error('Place the cut between 1% and 99% of the object.');
        let lo=Infinity,hi=-Infinity;for(const p of parts)for(const f of p.faces)for(const v of f.points){lo=Math.min(lo,v[axis]);hi=Math.max(hi,v[axis]);}
        const height=lo+(hi-lo)*position/100;groups=[[],[]];for(const part of parts){const split=cutPart(part,axis,height,connector);collect(split,part);split.parts.forEach((p,i)=>{if(p)groups[i].push(p);});}
        if(groups.some(g=>!g.length))throw Error('The cut leaves an empty part. Change the cut position.');
      }
    }
    if(dowels.length){names=groups.map((_,i)=>names[i]||`part ${i+1}`).concat(dowels.map((_,i)=>`dowel ${i+1}`));groups.push(...dowels);}
    if(previewOnly){if(includeAssembly){assemblyGroups.push(...groups);assemblyNames.push(...groups.map((_,i)=>names[i]||`part ${i+1}`));}continue;}
    const created=[];
    for(let g=0;g<groups.length;g++){
      let group=groups[g];
      if(!painting&&!repairing){
        if((connector&&orientPins)||group.some(p=>p.dowel))group=orientPinUp(group,group.flatMap(p=>p.pinDirections||[]));
        // Inlays lie with their shown surface upwards, not standing on edge.
        const faceUp=group.find(p=>p.faceUp)?.faceUp;if(faceUp&&Math.hypot(...faceUp)>1e-9)group=orientPinUp(group,[faceUp]).map(({faceUp:_,...p})=>p);
        let floor=Infinity;for(const p of group)for(const f of p.faces)for(const v of f.points)floor=Math.min(floor,v[2]);
        group=group.map(p=>({...p,faces:p.faces.map(f=>({...f,points:f.points.map(v=>[v[0],v[1],v[2]-floor])}))}));
      }
      const id=String(next++),name=(meta.name||`Object ${oldId}`)+(turning?'':painting?(/ · coloured$/.test(meta.name||'')?'':' · coloured'):` · ${names[g]||`part ${g+1}`}`);
      const components=[],partMeta=[];
      for(const p of group){const pid=String(next++);resources.push(meshXml(p,pid));components.push(`<component objectid="${pid}"/>`);partMeta.push(`<part id="${pid}" subtype="${esc(p.subtype)}"><metadata key="name" value="${esc(p.name)}"/><metadata key="extruder" value="${p.base}"/>${settingsXml(p.settings)}</part>`);}
      resources.push(`<object id="${id}" type="model"><components>${components.join('')}</components></object>`);
      newItems.push(`<item objectid="${id}" printable="1"/>`);
      newMeta.push(`<object id="${id}"><metadata key="name" value="${esc(name)}"/><metadata key="extruder" value="${meta.extruder||1}"/>${settingsXml(meta.settings)}${partMeta.join('')}</object>`);
      created.push({id,name});
    }
    changes.push({oldId:String(oldId),created});
  }
  if(!changes.length)return {entries,changes,colours,reports,joins,...(includeAssembly?{assembly:inspectionSoup(assemblyGroups,colours,assemblyNames)}:{})};
  if(!entries.has(SRC_BBL_MODEL))preserveExpandedVolumes(entries,project);
  const root=text(entries,MODEL_FILE).replace('</resources>',resources.join('')+'</resources>').replace('</build>',newItems.join('')+'</build>');
  entries.set(MODEL_FILE,encoder.encode(root));
  let config=text(entries,SRC_BBL_MODEL);
  if(!config){config='<config>'+[...project.meta.values()].map(originalMetaXml).join('')+project.plates.map(p=>`<plate><metadata key="plater_name" value="${esc(p.name)}"/>${p.objectIds.map(id=>`<model_instance><metadata key="object_id" value="${id}"/><metadata key="instance_id" value="0"/></model_instance>`).join('')}</plate>`).join('')+'</config>';}
  let plateIndex=0;
  config=config.replace(/<plate>([\s\S]*?)<\/plate>/g,(full,body)=>++plateIndex===Number(plateId)?`<plate>${body}${changes.flatMap(c=>c.created).map(c=>`<model_instance><metadata key="object_id" value="${c.id}"/><metadata key="instance_id" value="0"/></model_instance>`).join('')}</plate>`:full).replace('</config>',newMeta.join('')+'</config>');
  entries.set(SRC_BBL_MODEL,encoder.encode(config));
  const cfg={...project.sourceSettings,...JSON.parse(text(entries,SRC_BBL_PROJECT)||'{}')};cfg.filament_colour=colours;cfg.filament_type=colours.map((_,i)=>project.types[i]||'PLA');entries.set(SRC_BBL_PROJECT,encoder.encode(JSON.stringify(cfg)));
  // Generated source is re-read before it can replace the live workspace.
  const checked=readProject(entries,{allowNegative:true,allowModifiers:true,allowSupportControls:true});for(const c of changes)for(const n of c.created){
    if(!checked.objects.has(n.id))throw Error('The edit could not be validated.');
    if(repairing&&sourceParts(checked,plateId,n.id).parts.some(p=>!assemblyMeshHealth(p.faces).ok))throw Error('The saved repair did not pass its edge checks. Your original model is unchanged.');
  }
  return {entries,changes,colours,reports,joins};
}
