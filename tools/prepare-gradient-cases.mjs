// Controlled gradients on public slicer meshes. Originals stay unchanged.
// node tools/prepare-gradient-cases.mjs CubeLines.3mf wipe_tower.3mf output setup.json
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';
const [cube,multipart,directory,profile,painted]=process.argv.slice(2);
if(!profile)throw Error('usage: node tools/prepare-gradient-cases.mjs cube.3mf multipart.3mf output setup.json');
const out=resolve(directory);mkdirSync(out,{recursive:true});
const enc=new TextEncoder(),dec=new TextDecoder(),hash=b=>createHash('sha256').update(b).digest('hex');
const setup=JSON.parse(readFileSync(profile,'utf8')),records=[],sources=[];
const reels=['#009BC3','#C9378C','#F6B921','#FFFFFF'].map(color=>({color,type:'PLA'}));
const config=entries=>JSON.parse(dec.decode(entries.get(p.SRC_BBL_PROJECT)));
async function save(name,entries,details={}) {
  const path=join(out,name+'.3mf');assert.ok(![cube,multipart,painted].filter(Boolean).map(file=>resolve(file)).includes(path));
  const bytes=await writeZip([...entries].map(([name,data])=>({name,data})));
  writeFileSync(path,bytes);records.push({file:name+'.3mf',sha256:hash(bytes),...details});
}
for(const [kind,file] of [['cube',cube],['parts',multipart]]) {
  const bytes=readFileSync(file),entries=await readZip(bytes);
  sources.push({kind,file:file.split(/[\\/]/).at(-1),sha256:hash(bytes)});
  // Remove source mixing from the official cube while retaining its geometry.
  if(kind==='cube') {
    const cfg=config(entries);
    for(const key of Object.keys(cfg))if(/^(mixed_|dithering_)/.test(key))delete cfg[key];
    entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
    for(const [name,data] of entries)if(name.endsWith('.model'))entries.set(name,enc.encode(dec.decode(data).replace(/\s(?:paint_color|slic3rpe:mmu_segmentation)="[^"]*"/g,'')));
  } else {
    // A documented derivative: ground all three source boxes and give them
    // heights 25, 12.5 and 37.5 mm. This isolates part domains without overhangs.
    const name='3D/3dmodel.model',xml=dec.decode(entries.get(name));
    const vertices=[...xml.matchAll(/<vertex\b[^>]*\bz="([^"]+)"[^>]*\/>/g)];
    assert.equal(vertices.length,24,'expected the pinned three-box fixture');
    let index=0;
    entries.set(name,enc.encode(xml.replace(/<vertex\b[^>]*\bz="([^"]+)"[^>]*\/>/g,(tag,z)=>{
      const part=Math.floor(index++/8),zs=vertices.slice(part*8,part*8+8).map(v=>Number(v[1]));
      const height=[25,12.5,37.5][part];
      return tag.replace(/\bz="[^"]+"/,`z="${(Number(z)-Math.min(...zs))*height/(Math.max(...zs)-Math.min(...zs))-18.75}"`);
    })));
  }
  const source=p.readProject(entries);
  for(const curve of ['linear','smooth','custom'])for(const perPart of kind==='parts'?[false,true]:[false]) {
    const recipe={a:1,b:2,percent:50,gradient:{start:80,end:20,curve,perPart,
      ...(curve==='custom'?{points:[[0,80],[.4,35],[1,20]]}:{})}};
    const mapping=Object.fromEntries(source.colors.map((_,i)=>[i+1,5]));
    const native=p.exportProject(source,1,null,{target:'bambu',nativeProject:true,reels,mapping,recipes:[recipe],subdivideMixLayer:true});
    await save(`${kind}-${curve}-${perPart?'part':'object'}-source`,native.entries,{kind,curve,perPart,source:true});
    const project=p.readProject(native.entries);
    const options={nativeProject:true,carrySettings:false,preserveSourceSettings:false,layerHeight:{mode:'custom',value:.2}};
    if(curve==='linear'&&!perPart) {
      const snap=p.convertProject(project,1,null,{...options,target:'snapmaker'});
      await save(`${kind}-linear-object-snapmaker`,snap.entries,{kind,curve,perPart,target:'snapmaker',regression:true});
    }
    const bambu=p.convertProject(project,1,null,{...options,target:'bambu',bambuSetup:setup});
    for(const target of ['bambu','orca']) {
      const result=target==='bambu'?bambu:p.convertProject(project,1,null,{...options,target:'orca'});
      const cfg={...config(bambu.entries),...config(result.entries)};
      cfg.wipe_tower_x=['50'];cfg.wipe_tower_y=['180'];
      if(target==='orca')cfg.version='2.5.0.0';
      result.entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg,null,2)));
      await save(`${kind}-${curve}-${perPart?'part':'object'}-${target}`,result.entries,{kind,curve,perPart,target});
      // Verify re-import, conversion and the second export, not just our writer.
      const again=p.convertProject(p.readProject(result.entries),1,null,{...options,target,bambuSetup:target==='bambu'?setup:null});
      assert.equal(config(again.entries).filament_mixed_gradient_curve[4],cfg.filament_mixed_gradient_curve[4]);
      assert.equal(config(again.entries).filament_mixed_gradient_per_part[4],cfg.filament_mixed_gradient_per_part[4]);
      if(curve!=='linear'||perPart)assert.throws(()=>p.convertProject(p.readProject(result.entries),1,null,{...options,target:'snapmaker'}),/per-part|nonlinear|custom gradient/);
    }
  }
  assert.equal(hash(readFileSync(file)),hash(bytes));
}
if(painted) {
  const bytes=readFileSync(painted),entries=await readZip(bytes),cfg=config(entries);
  sources.push({kind:'painted',file:painted.split(/[\\/]/).at(-1),sha256:hash(bytes)});
  // Controlled derivative of the painted project: use full-domain subdivision
  // for all its existing recipes, then author the same curve on each mixture.
  Object.assign(cfg,{dithering_local_z_mode:'1',dithering_local_z_whole_objects:'1',dithering_local_z_infill:'1',
    mixed_filament_height_lower_bound:'0.01',mixed_filament_height_upper_bound:'0.2'});
  entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
  const options={nativeProject:true,carrySettings:false,preserveSourceSettings:false,layerHeight:{mode:'custom',value:.2}};
  const base=p.convertProject(p.readProject(entries),1,null,{...options,target:'bambu',bambuSetup:setup}),bc=config(base.entries);
  for(let i=0;i<bc.filament_is_mixed.length;i++)if(bc.filament_is_mixed[i]==='1') {
    bc.filament_mixed_gradient[i]='1';bc.filament_mixed_gradient_per_part[i]='1';
    bc.filament_mixed_gradient_range[i]='0.8,0.2';
    bc.filament_mixed_gradient_curve[i]='0,0.8,0,0|0.4,0.35,0,0|1,0.2,0,0';
  }
  bc.wipe_tower_x=['50'];bc.wipe_tower_y=['180'];base.entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(bc)));
  await save('painted-custom-source',base.entries,{kind:'painted',source:true});
  // Orca's CLI rejects newer Bambu Application versions before slicing. This
  // reference changes only the version labels; geometry and native arrays stay.
  const reference=new Map(base.entries),refConfig={...bc,version:'2.5.0.0'};
  reference.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(refConfig)));
  reference.set('3D/3dmodel.model',enc.encode(dec.decode(reference.get('3D/3dmodel.model'))
    .replace(/(<metadata name="Application">)[^<]*/, '$1OrcaSlicer-2.5.0.0')));
  await save('painted-custom-orca-reference',reference,{kind:'painted',source:true,version_labels_only:true});
  const noFuzzy=entries=>{
    const copy=new Map(entries);
    copy.set(p.SRC_BBL_MODEL,enc.encode(dec.decode(copy.get(p.SRC_BBL_MODEL))
      .replace(/(<metadata key="fuzzy_skin" value=")external("\/>)/g,'$1none$2')));
    return copy;
  };
  await save('painted-custom-orca-reference-no-fuzzy',noFuzzy(reference),{kind:'painted',source:true,controlled_fuzzy_disabled:true});
  for(const target of ['bambu','orca']) {
    const result=p.convertProject(p.readProject(base.entries),1,null,{...options,target,bambuSetup:target==='bambu'?setup:null});
    result.entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify({...bc,...config(result.entries),
      ...(target==='orca'?{version:'2.5.0.0'}:{}),wipe_tower_x:['50'],wipe_tower_y:['180']})));
    await save(`painted-custom-${target}`,result.entries,{kind:'painted',curve:'custom',perPart:true,target});
    if(target==='orca')await save('painted-custom-orca-no-fuzzy',noFuzzy(result.entries),{kind:'painted',source:true,controlled_fuzzy_disabled:true});
    assert.throws(()=>p.convertProject(p.readProject(result.entries),1,null,{...options,target:'snapmaker'}),/per-part/);
  }
  assert.equal(hash(readFileSync(painted)),hash(bytes));
}
writeFileSync(join(out,'manifest.json'),JSON.stringify({sources,records},null,2)+'\n');
console.log(`Prepared ${records.length} archives; source bytes unchanged.`);
