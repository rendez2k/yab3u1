// Map a simplified view to the original surface regions. This mapping is only
// for highlighting/picking; edits always use the original face index sets.
/**
 * For each triangle of the simplified view, the original face nearest to it.
 * Returns {part, face} (one entry per view triangle, -1 when nothing is near)
 * and `offset`, which added to a view position gives the model's own position.
 */
export function matchPreview(parts,positions){
  const min=[Infinity,Infinity,Infinity],viewMin=min.slice(),points=[];
  parts.forEach((part,pi)=>part.faces.forEach((f,i)=>{
    for(const p of f.points)for(let a=0;a<3;a++)min[a]=Math.min(min[a],p[a]);
    points.push({p:[0,1,2].map(a=>f.points.reduce((s,v)=>s+v[a],0)/3),part:pi,face:i});
  }));
  for(let i=0;i<positions.length;i++)viewMin[i%3]=Math.min(viewMin[i%3],positions[i]);
  // Spatial bins keep both construction and queries bounded on detailed meshes.
  const max=min.slice();for(const q of points)for(let a=0;a<3;a++)max[a]=Math.max(max[a],q.p[a]);
  const cell=Math.max(.01,Math.hypot(...max.map((v,a)=>v-min[a]))/80),bins=new Map();
  const grid=p=>p.map((v,a)=>Math.floor((v-min[a])/cell));
  for(const point of points){const k=grid(point.p).join(',');if(!bins.has(k))bins.set(k,[]);bins.get(k).push(point);}
  const count=positions.length/9,part=new Int32Array(count).fill(-1),face=new Int32Array(count).fill(-1);
  for(let f=0;f<count;f++){
    const p=[0,1,2].map(a=>(positions[f*9+a]+positions[f*9+3+a]+positions[f*9+6+a])/3-viewMin[a]+min[a]),g=grid(p);
    let nearest=Infinity,found=null;
    for(let r=0;r<=4;r++){
      for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(let z=-r;z<=r;z++){
        if(r&&Math.max(Math.abs(x),Math.abs(y),Math.abs(z))!==r)continue;
        for(const q of bins.get([g[0]+x,g[1]+y,g[2]+z].join(','))||[]){const d=q.p.reduce((s,v,a)=>s+(v-p[a])**2,0);if(d<nearest){nearest=d;found=q;}}
      }
      // Nearest points beyond the searched box cannot beat this result.
      if(nearest<(r*cell)**2)break;
    }
    if(found){part[f]=found.part;face[f]=found.face;}
  }
  return {part,face,offset:min.map((v,a)=>Number.isFinite(v)&&Number.isFinite(viewMin[a])?v-viewMin[a]:0)};
}
/** The region of each view triangle; `match` is a kept matchPreview answer for the same view. */
export function mapShapePreview(parts,groups,positions,match=matchPreview(parts,positions)){
  const labels=parts.map(p=>new Int32Array(p.faces.length).fill(-1));
  groups.forEach((g,label)=>g.faces.forEach(i=>labels[g.part][i]=label));
  return Int32Array.from(match.face,(face,f)=>face<0?-1:labels[match.part[f]][face]);
}
