// Inlays: give a painted surface colour a body of its own.
//
// A colour that is only painted on a curved surface has no flat base to cut along. Here
// each such region is pushed a short way into the model: the region's own surface plus
// the pushed-in copy and a wall round the rim make a thin solid part, and the body keeps
// a pocket of the same shape. Where two regions meet, the wall between them belongs to
// both parts and the body has none. Nothing is moved on the visible surface.
import {signedVolume} from './mesh-cut.js';

const EPS=1e-6,key=p=>p.map(v=>Math.round(v/EPS)).join(',');
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const INLAY_DEPTH=.8;

function closed(faces){
  const edges=new Map();
  for(const f of faces)for(let i=0;i<3;i++){const a=key(f.points[i]),b=key(f.points[(i+1)%3]),k=a<b?`${a}|${b}`:`${b}|${a}`,e=edges.get(k)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(k,e);}
  for(const [count,direction]of edges.values())if(count!==2||direction!==0)return false;
  return signedVolume(faces)>.01;
}

/**
 * @param faces [{points, attrs, colour}] of one closed, conforming mesh.
 * @param body  the colour that stays as the body.
 * @returns {body, pieces:[{colour, faces}], kept:[{colour, count, reason}]}; `pieces` is empty when nothing could be inlaid.
 */
export function inlayRegions(faces,body,{depth=INLAY_DEPTH,minArea=3,maxRegions=48,attributes=()=>'',progress=()=>{}}={}){
  const kept=[],none=reason=>({body:faces,pieces:[],kept:reason?[{count:1,reason}]:kept});
  const F=faces.length;if(!F)return none();
  // Shared vertices.
  const ids=new Map(),pos=[],fv=new Int32Array(F*3);
  for(let f=0;f<F;f++)for(let i=0;i<3;i++){const p=faces[f].points[i],k=key(p);let id=ids.get(k);if(id===undefined){id=pos.length;ids.set(k,id);pos.push(p);}fv[f*3+i]=id;}
  const V=pos.length;
  // Each edge must join exactly two faces that run opposite ways; painted sub-triangles do not.
  const across=new Int32Array(F*3).fill(-1),edgeOwner=new Map();
  for(let f=0;f<F;f++)for(let i=0;i<3;i++){
    const a=fv[f*3+i],b=fv[f*3+(i+1)%3];if(a===b)return none('This mesh has collapsed triangles. Choose Repair mesh first.');
    const mine=a*V+b,twin=edgeOwner.get(b*V+a);
    if(edgeOwner.has(mine))return none('The surface is not a single clean skin here, so colours cannot be sunk into it. Choose Repair mesh first.');
    edgeOwner.set(mine,f*3+i);
    if(twin!==undefined){across[f*3+i]=twin;across[twin]=f*3+i;}
  }
  for(let i=0;i<across.length;i++)if(across[i]<0)return none('The painted surface has edges that do not meet, so colours cannot be sunk into it.');
  // Faces round each vertex.
  const start=new Int32Array(V+1);for(let i=0;i<F*3;i++)start[fv[i]+1]++;for(let v=0;v<V;v++)start[v+1]+=start[v];
  const round=new Int32Array(F*3),fill=start.slice(0,V);for(let f=0;f<F;f++)for(let i=0;i<3;i++)round[fill[fv[f*3+i]]++]=f;
  const normal=new Float64Array(F*3),area=new Float64Array(F);
  for(let f=0;f<F;f++){const [a,b,c]=faces[f].points,n=cross(sub(b,a),sub(c,a)),l=Math.hypot(...n);area[f]=l/2;normal[f*3]=n[0];normal[f*3+1]=n[1];normal[f*3+2]=n[2];}

  // Regions: connected faces of one colour other than the body's.
  const label=new Int32Array(F).fill(-1);let regions=[];
  const wanted=new Uint8Array(F);for(let f=0;f<F;f++)wanted[f]=faces[f].colour!==body?1:0;
  function relabel(){
    label.fill(-1);regions=[];const seen=new Uint8Array(F),found=[];
    for(let seed=0;seed<F;seed++){
      if(!wanted[seed]||seen[seed])continue;
      const colour=faces[seed].colour,members=[seed];seen[seed]=1;let size=0;
      for(let at=0;at<members.length;at++){const f=members[at];size+=area[f];for(let i=0;i<3;i++){const g=Math.floor(across[f*3+i]/3);if(wanted[g]&&!seen[g]&&faces[g].colour===colour){seen[g]=1;members.push(g);}}}
      found.push({colour,members,size});
    }
    found.sort((a,b)=>b.size-a.size);
    for(const region of found){
      if(region.size<minArea||regions.length>=maxRegions){for(const f of region.members)wanted[f]=0;region.dropped=true;continue;}
      for(const f of region.members)label[f]=regions.length;regions.push(region);
    }
    return found.filter(r=>r.dropped);
  }
  const small=relabel();
  if(small.length)kept.push({count:small.length,informational:true,reason:`Smaller than ${minArea} mm², so it stays painted on the body.`});
  if(!regions.length)return none();

  // A rim may pass through a vertex only once, or its wall would fold onto itself.
  function settle(){
    for(let pass=0;pass<12;pass++){
      const own=new Map(),toBody=new Int32Array(V);let pinched=[];
      for(let f=0;f<F;f++){
        const r=label[f];if(r<0)continue;
        for(let i=0;i<3;i++){
          const other=label[Math.floor(across[f*3+i]/3)];if(other===r)continue;
          const a=fv[f*3+i],k=r*V+a,n=(own.get(k)||0)+1;own.set(k,n);if(n>1)pinched.push(a);
          if(other<0&&++toBody[a]>1)pinched.push(a);
        }
      }
      if(!pinched.length)return true;
      for(const v of pinched)for(let i=start[v];i<start[v+1];i++)wanted[round[i]]=0;
      relabel();if(!regions.length)return true;
    }
    return false;
  }

  // Smoothed vertex normals, so the push inward is even across small bumps.
  let vn=new Float64Array(V*3);
  for(let f=0;f<F;f++)for(let i=0;i<3;i++){const v=fv[f*3+i];vn[v*3]+=normal[f*3];vn[v*3+1]+=normal[f*3+1];vn[v*3+2]+=normal[f*3+2];}
  const unitAll=n=>{for(let v=0;v<V;v++){const l=Math.hypot(n[v*3],n[v*3+1],n[v*3+2])||1;n[v*3]/=l;n[v*3+1]/=l;n[v*3+2]/=l;}};
  unitAll(vn);
  for(let pass=0;pass<8;pass++){
    const next=Float64Array.from(vn);
    for(let f=0;f<F;f++)for(let i=0;i<3;i++){const v=fv[f*3+i],w=fv[f*3+(i+1)%3];for(let c=0;c<3;c++){next[v*3+c]+=vn[w*3+c];next[w*3+c]+=vn[v*3+c];}}
    unitAll(next);vn=next;
  }

  // How much material lies under each vertex: a coarse grid of faces, then a short ray inward.
  const reach=depth*2.5+.5,cell=Math.max(1,reach),grid=new Map();
  const cellOf=(x,y,z)=>`${Math.floor(x/cell)},${Math.floor(y/cell)},${Math.floor(z/cell)}`;
  let gridBuilt=false;
  function buildGrid(){
    for(let f=0;f<F;f++){
      const p=faces[f].points,lo=[0,1,2].map(a=>Math.floor(Math.min(p[0][a],p[1][a],p[2][a])/cell)),hi=[0,1,2].map(a=>Math.floor(Math.max(p[0][a],p[1][a],p[2][a])/cell));
      if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>512)continue;
      for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const k=`${x},${y},${z}`,list=grid.get(k);if(list)list.push(f);else grid.set(k,[f]);}
    }
    gridBuilt=true;
  }
  function under(v){
    const o=pos[v],d=[-vn[v*3],-vn[v*3+1],-vn[v*3+2]],end=[o[0]+d[0]*reach,o[1]+d[1]*reach,o[2]+d[2]*reach];let best=Infinity;const tried=new Set();
    const lo=[0,1,2].map(a=>Math.floor(Math.min(o[a],end[a])/cell)),hi=[0,1,2].map(a=>Math.floor(Math.max(o[a],end[a])/cell));
    for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)for(const f of grid.get(`${x},${y},${z}`)||[]){
      if(tried.has(f))continue;tried.add(f);
      if(fv[f*3]===v||fv[f*3+1]===v||fv[f*3+2]===v)continue;
      const [a,b,c]=faces[f].points,e1=sub(b,a),e2=sub(c,a),h=cross(d,e2),det=dot(e1,h);if(Math.abs(det)<1e-12)continue;
      const inv=1/det,s=sub(o,a),u=dot(s,h)*inv;if(u<-1e-9||u>1+1e-9)continue;
      const q=cross(s,e1),w=dot(d,q)*inv;if(w<-1e-9||u+w>1+1e-9)continue;
      const t=dot(e2,q)*inv;if(t>1e-4&&t<best)best=t;
    }
    return best;
  }

  const reasons=new Map();
  const reject=(region,reason)=>{for(const f of region.members)wanted[f]=0;reasons.set(reason,[...(reasons.get(reason)||[]),region.colour]);};
  let push=null;
  for(let round=0;round<5;round++){
    if(!settle())return none('The colour boundaries cross themselves in too many places to sink them into the body.');
    if(!regions.length)break;
    if(!gridBuilt){progress('Measuring the material under each colour…');buildGrid();}
    push=new Float64Array(V).fill(-1);let again=false;
    for(const region of regions){
      const verts=new Set();for(const f of region.members)for(let i=0;i<3;i++)verts.add(fv[f*3+i]);
      let thin=0;
      for(const v of verts){if(push[v]<0){const room=under(v);push[v]=Math.max(.05,Math.min(depth,room*.4));}if(push[v]<Math.min(.3,depth*.5))thin++;}
      if(thin>verts.size*.15){reject(region,'The model is too thin under this colour for an inlay.');again=true;}
    }
    if(!again){
      // A full-depth push can turn faces inside out where the surface curves tightly.
      // Push less there, a little at a time, before giving the colour up.
      const turned=f=>{
        const p=[0,1,2].map(i=>{const v=fv[f*3+i],d=push[v];return [pos[v][0]-vn[v*3]*d,pos[v][1]-vn[v*3+1]*d,pos[v][2]-vn[v*3+2]*d];}),n=cross(sub(p[1],p[0]),sub(p[2],p[0]));
        return n[0]*normal[f*3]+n[1]*normal[f*3+1]+n[2]*normal[f*3+2]<=area[f]*area[f]*.08;
      };
      for(const region of regions){
        let bad=region.members.filter(turned);
        for(let ease=0;ease<14&&bad.length;ease++){
          const lower=new Set();for(const f of bad)for(let i=0;i<3;i++)lower.add(fv[f*3+i]);
          for(const v of lower)push[v]=Math.max(.02,push[v]*.7);
          const check=new Set();for(const v of lower)for(let i=start[v];i<start[v+1];i++)if(label[round[i]]>=0)check.add(round[i]);
          bad=[...check].filter(turned);
        }
        region.shallow=0;const verts=new Set();for(const f of region.members)for(let i=0;i<3;i++)verts.add(fv[f*3+i]);
        for(const v of verts)if(push[v]<Math.min(.3,depth*.5))region.shallow++;
        if(bad.length){reject(region,'This colour sits on a surface too tightly curved for an inlay.');again=true;}
        else if(region.shallow>verts.size*.4){reject(region,'This colour sits on detail too fine for an inlay of this depth.');again=true;}
      }
    }
    if(!again)break;
    relabel();push=null;
  }
  for(const [reason,colours]of reasons)for(const colour of new Set(colours))kept.push({colour,count:colours.filter(c=>c===colour).length,reason});
  if(!regions.length||!push)return none();

  progress('Sinking surface colours into the body…');
  const sunk=v=>{const d=push[v];return [pos[v][0]-vn[v*3]*d,pos[v][1]-vn[v*3+1]*d,pos[v][2]-vn[v*3+2]*d];};
  const low=new Map(),down=v=>{let p=low.get(v);if(!p){p=sunk(v);low.set(v,p);}return p;};
  // A wall whose top edge runs b→a; both neighbours pick the same diagonal.
  const wall=(a,b)=>a<b?[[pos[b],pos[a],down(b)],[pos[a],down(a),down(b)]]:[[pos[b],pos[a],down(a)],[pos[b],down(a),down(b)]];
  const bodyAttrs=attributes(body),out=[],pieces=regions.map(r=>({colour:r.colour,faces:[],up:[0,0,0],attrs:attributes(r.colour)}));
  for(let f=0;f<F;f++){
    const r=label[f];if(r<0){out.push(faces[f]);continue;}
    const piece=pieces[r],[a,b,c]=[fv[f*3],fv[f*3+1],fv[f*3+2]];
    // The shown surface decides which way up the part is laid on the plate.
    {const [p,q,s]=faces[f].points,u=q.map((v,i)=>v-p[i]),w=s.map((v,i)=>v-p[i]);piece.up[0]+=u[1]*w[2]-u[2]*w[1];piece.up[1]+=u[2]*w[0]-u[0]*w[2];piece.up[2]+=u[0]*w[1]-u[1]*w[0];}
    piece.faces.push(faces[f],{points:[down(a),down(c),down(b)],attrs:piece.attrs,colour:piece.colour});
    out.push({points:[down(a),down(b),down(c)],attrs:bodyAttrs,colour:body});
    for(let i=0;i<3;i++){
      const other=label[Math.floor(across[f*3+i]/3)];if(other===r)continue;
      const x=fv[f*3+i],y=fv[f*3+(i+1)%3];
      for(const points of wall(x,y)){
        piece.faces.push({points,attrs:piece.attrs,colour:piece.colour});
        if(other<0)out.push({points:[points[2],points[1],points[0]],attrs:bodyAttrs,colour:body});
      }
    }
  }
  if(!closed(out)||pieces.some(p=>!closed(p.faces)))return none('The inlays could not be closed cleanly on this model, so the colours stay painted on.');
  return {body:out,pieces:pieces.map(({colour,faces,up})=>({colour,faces,up})),kept};
}
