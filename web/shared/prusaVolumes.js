// Prusa stores volume boundaries as inclusive triangle ranges in one mesh.
// Coordinates already include the volume's metadata matrix. Applying it again
// would move the volume twice. Component transforms are baked only on export.
const attr = (tag, key) => new RegExp(`\\b${key}="([^"]*)"`).exec(tag)?.[1];

function meshData(mesh) {
  const vertices = [...mesh.matchAll(/<vertex\b([^>]*?)\/>/g)].map(m => {
    const point = ['x','y','z'].map(k => Number(attr(m[1],k) ?? NaN));
    if(!point.every(Number.isFinite)) throw Error('a volume vertex is not three finite coordinates');
    return point;
  });
  const triangles = [...mesh.matchAll(/<triangle\b([^>]*?)\/>/g)].map(m => {
    const ids = ['v1','v2','v3'].map(k => Number(attr(m[1],k) ?? NaN));
    if(!ids.every(id => Number.isSafeInteger(id) && id >= 0 && id < vertices.length))
      throw Error('a volume triangle references a missing vertex');
    return {tag:m[0],ids};
  });
  if(!vertices.length || !triangles.length) throw Error('a volume mesh is empty');
  return {vertices,triangles};
}
const vertex = p => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`;
const triangle = (t, ids) => t.tag.replace(/\bv([123])="[^"]*"/g,(_,n)=>`v${n}="${ids[Number(n)-1]}"`);
const meshXml = (vertices,triangles) => `<mesh><vertices>${vertices.join('\n')}</vertices><triangles>${triangles.join('\n')}</triangles></mesh>`;

export function splitVolumeMesh(mesh, volumes) {
  const data=meshData(mesh);
  // Validate a complete partition independently of the metadata's order.
  const ordered=[...volumes].sort((a,b)=>a.firstid-b.firstid);
  let next=0;
  for(const v of ordered) {
    if(!Number.isSafeInteger(v.firstid) || !Number.isSafeInteger(v.lastid)
      || v.firstid !== next || v.lastid < v.firstid || v.lastid >= data.triangles.length)
      throw Error('Prusa volume triangle ranges must cover the mesh exactly once, without gaps or overlaps');
    next=v.lastid+1;
  }
  if(next!==data.triangles.length) throw Error('Prusa volume triangle ranges leave triangles unassigned');
  return volumes.map(v=>{
    const indices=new Map(), points=[];
    const triangles=data.triangles.slice(v.firstid,v.lastid+1).map(t=>triangle(t,t.ids.map(id=>{
      if(!indices.has(id)){indices.set(id,points.length);points.push(vertex(data.vertices[id]));}
      return indices.get(id);
    })));
    return meshXml(points,triangles);
  });
}

export function mergeVolumeMeshes(parts) {
  const vertices=[],triangles=[],ranges=[];
  for(const part of parts) {
    const data=meshData(part.mesh), offset=vertices.length, firstid=triangles.length;
    const m=part.localTransform;
    const determinant=m ? m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1])
      -m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0])
      +m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]) : 1;
    if(determinant<0)throw Error('Reflected component transforms cannot yet be baked into Prusa volumes without reversing mesh winding and paint. Keep a native project or remove the reflection in the source slicer.');
    for(const p of data.vertices) {
      const point=m ? [0,1,2].map(i=>p[0]*m[0][i]+p[1]*m[1][i]+p[2]*m[2][i]+m[3][i]) : p;
      if(!point.every(Number.isFinite))throw Error('a transformed volume vertex is not finite');
      vertices.push(vertex(point));
    }
    for(const t of data.triangles) triangles.push(triangle(t,t.ids.map(id=>id+offset)));
    ranges.push({firstid,lastid:triangles.length-1});
  }
  return {mesh:meshXml(vertices,triangles),triangles:triangles.length,ranges};
}
