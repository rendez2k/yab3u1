// Raised-detail proposals: faces that stand proud of a smoothed copy of the
// surface (flames on an egg, lettering, scales). Like shape detection this is a
// geometric aid only; the original faces are never remeshed.
const LIMIT=750000,MAX_ISLANDS=63,REACH=.09;

/** Corner ids, corner places and face areas for a triangle list. */
function index(faces){
  const ids=new Map(),places=[],corners=new Uint32Array(faces.length*3),areas=new Float64Array(faces.length);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let f=0;f<faces.length;f++){
    const p=faces[f].points;
    for(let k=0;k<3;k++){
      const v=p[k],key=`${Math.round(v[0]*1e5)},${Math.round(v[1]*1e5)},${Math.round(v[2]*1e5)}`;
      let id=ids.get(key);
      if(id===undefined){id=places.length/3;ids.set(key,id);places.push(v[0],v[1],v[2]);}
      corners[f*3+k]=id;
      for(let a=0;a<3;a++){if(v[a]<min[a])min[a]=v[a];if(v[a]>max[a])max[a]=v[a];}
    }
    const ux=p[1][0]-p[0][0],uy=p[1][1]-p[0][1],uz=p[1][2]-p[0][2],vx=p[2][0]-p[0][0],vy=p[2][1]-p[0][1],vz=p[2][2]-p[0][2];
    areas[f]=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)/2;
  }
  return {corners,points:places.length/3,areas,min:{min,max},scale:Math.hypot(max[0]-min[0],max[1]-min[1],max[2]-min[2])};
}

/** For each face, the faces across its three edges (-1 where there is none or more than one). */
function neighbours(corners,points){
  const count=corners.length/3,seen=new Map(),across=new Int32Array(count*3).fill(-1);
  for(let f=0;f<count;f++)for(let e=0;e<3;e++){
    const a=corners[f*3+e],b=corners[f*3+(e+1)%3],key=a<b?a*points+b:b*points+a,other=seen.get(key);
    if(other===undefined)seen.set(key,f*3+e);
    else if(other>=0){across[f*3+e]=Math.floor(other/3);across[other]=f;seen.set(key,-1);}
    else{/* a third face on this edge: leave the first pair joined */}
  }
  return across;
}

/** Squared distance, in cells, from every cell to the nearest marked cell. */
function distances(marked,nx,ny,nz){
  const far=1e12,out=new Float32Array(marked.length),longest=Math.max(nx,ny,nz);
  for(let i=0;i<marked.length;i++)out[i]=marked[i]?0:far;
  const f=new Float64Array(longest),v=new Int32Array(longest),z=new Float64Array(longest+1);
  const line=(start,step,n)=>{
    for(let q=0;q<n;q++)f[q]=out[start+q*step];
    let k=0;v[0]=0;z[0]=-Infinity;z[1]=Infinity;
    for(let q=1;q<n;q++){
      let s;
      for(;;){const p=v[k];s=((f[q]+q*q)-(f[p]+p*p))/(2*q-2*p);if(s<=z[k]&&k>0)k--;else break;}
      if(s<=z[k]){v[k]=q;z[k+1]=Infinity;}else{k++;v[k]=q;z[k]=s;z[k+1]=Infinity;}
    }
    k=0;
    for(let q=0;q<n;q++){while(z[k+1]<q)k++;const p=v[k];out[start+q*step]=(q-p)*(q-p)+f[p];}
  };
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)line((k*ny+j)*nx,1,nx);
  for(let k=0;k<nz;k++)for(let i=0;i<nx;i++)line(k*ny*nx+i,nx,ny);
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)line(j*nx+i,nx*ny,nz);
  return out;
}

/**
 * How far each face stands outside the model once everything slimmer than `reach`
 * has been worn away, in mm. Null when nothing is left after the wearing away.
 */
function standing(faces,{min,scale}){
  const cell=scale/170,reach=scale*REACH,seal=Math.max(1.5,scale*.012/cell),pad=Math.ceil(seal)+3;
  const nx=Math.ceil((min.max[0]-min.min[0])/cell)+pad*2+1,ny=Math.ceil((min.max[1]-min.min[1])/cell)+pad*2+1,nz=Math.ceil((min.max[2]-min.min[2])/cell)+pad*2+1;
  const at=(v,a)=>(v-min.min[a])/cell+pad,size=nx*ny*nz,skin=new Uint8Array(size);
  for(const face of faces){
    const [a,b,c]=face.points,steps=Math.max(1,Math.ceil(Math.max(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),Math.hypot(c[0]-a[0],c[1]-a[1],c[2]-a[2]),Math.hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]))/(cell*.6)));
    for(let i=0;i<=steps;i++)for(let j=0;j<=steps-i;j++){
      const u=i/steps,w=j/steps,t=1-u-w;
      skin[(Math.round(at(a[2]*t+b[2]*u+c[2]*w,2))*ny+Math.round(at(a[1]*t+b[1]*u+c[1]*w,1)))*nx+Math.round(at(a[0]*t+b[0]*u+c[0]*w,0))]=1;
    }
  }
  // Thicken the skin so hairline gaps close, then everything the outside cannot reach is model.
  let field=distances(skin,nx,ny,nz);
  const outside=new Uint8Array(size),stack=new Int32Array(size),limit=seal*seal;
  let top=0;stack[top++]=0;outside[0]=1;
  while(top){
    const i=stack[--top],x=i%nx,y=Math.floor(i/nx)%ny,k=Math.floor(i/(nx*ny));
    const visit=o=>{if(!outside[o]&&field[o]>limit){outside[o]=1;stack[top++]=o;}};
    if(x>0)visit(i-1);if(x<nx-1)visit(i+1);if(y>0)visit(i-nx);if(y<ny-1)visit(i+nx);if(k>0)visit(i-nx*ny);if(k<nz-1)visit(i+nx*ny);
  }
  field=distances(outside,nx,ny,nz);
  const core=new Uint8Array(size),deep=(seal+reach/cell)**2;let left=0;
  for(let i=0;i<size;i++)if(field[i]>deep){core[i]=1;left++;}
  if(!left)return null;
  field=distances(core,nx,ny,nz);
  const lift=new Float64Array(faces.length),value=(x,y,z)=>Math.sqrt(field[(z*ny+y)*nx+x]);
  for(let f=0;f<faces.length;f++){
    const p=faces[f].points,x=at((p[0][0]+p[1][0]+p[2][0])/3,0),y=at((p[0][1]+p[1][1]+p[2][1])/3,1),z=at((p[0][2]+p[1][2]+p[2][2])/3,2);
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),u=x-i,v=y-j,w=z-k;
    const low=(value(i,j,k)*(1-u)+value(i+1,j,k)*u)*(1-v)+(value(i,j+1,k)*(1-u)+value(i+1,j+1,k)*u)*v;
    const high=(value(i,j,k+1)*(1-u)+value(i+1,j,k+1)*u)*(1-v)+(value(i,j+1,k+1)*(1-u)+value(i+1,j+1,k+1)*u)*v;
    lift[f]=(low*(1-w)+high*w)*cell-reach;
  }
  return lift;
}

/**
 * Groups of face numbers: the plain body first, then each raised patch, largest first.
 * `detail` moves the height a patch must reach: coarse finds only bold detail.
 */
export function detectRaisedParts(faces,{detail='balanced'}={}){
  if(!['coarse','balanced','fine'].includes(detail))throw Error('Choose a valid detection detail.');
  if(faces.length>LIMIT)throw Error('Shape detection supports up to 750,000 triangles per part. Use painted regions or split a smaller object first.');
  if(!faces.length)return [];
  const mesh=index(faces),{corners,areas,scale,points}=mesh,count=faces.length;
  const lift=standing(faces,mesh);
  if(!lift)return [faces.map((_,i)=>i)];
  const across=neighbours(corners,points);
  // The wearing away is measured on a grid, which leaves a small even error: take off the middle value.
  const middle=Float64Array.from(lift).sort()[count>>1];
  for(let f=0;f<count;f++)lift[f]-=middle;
  const strength={coarse:1.5,balanced:1,fine:.65}[detail],sure=scale*.011*strength,maybe=scale*.0045*strength;
  // Faces clearly proud of the body, grown outwards over faces that are a little proud.
  const raised=new Uint8Array(count),queue=[];
  for(let f=0;f<count;f++)if(lift[f]>sure){raised[f]=1;queue.push(f);}
  while(queue.length){const f=queue.pop();for(let e=0;e<3;e++){const o=across[f*3+e];if(o>=0&&!raised[o]&&lift[o]>maybe){raised[o]=1;queue.push(o);}}}
  const total=areas.reduce((a,b)=>a+b,0);
  const patches=kind=>{
    const label=new Int32Array(count).fill(-1),list=[];
    for(let s=0;s<count;s++)if(raised[s]===kind&&label[s]<0){
      const members=[s];label[s]=list.length;let area=0;
      for(let at=0;at<members.length;at++){const f=members[at];area+=areas[f];for(let e=0;e<3;e++){const o=across[f*3+e];if(o>=0&&raised[o]===kind&&label[o]<0){label[o]=list.length;members.push(o);}}}
      list.push({members,area});
    }
    return list;
  };
  // Small patches either way are noise: flatten tiny bumps, fill pinholes in raised detail.
  const bumps=patches(1);
  for(const p of bumps)if(p.area<total*.0012)for(const f of p.members)raised[f]=0;
  const holes=patches(0).sort((a,b)=>b.area-a.area);
  for(const p of holes.slice(1))if(p.area<total*.002)for(const f of p.members)raised[f]=1;
  const islands=patches(1).sort((a,b)=>b.area-a.area||a.members[0]-b.members[0]);
  for(const p of islands.slice(MAX_ISLANDS))for(const f of p.members)raised[f]=0;
  const body=[];for(let f=0;f<count;f++)if(!raised[f])body.push(f);
  return [...(body.length?[body]:[]),...islands.slice(0,MAX_ISLANDS).map(p=>p.members.sort((a,b)=>a-b))];
}
