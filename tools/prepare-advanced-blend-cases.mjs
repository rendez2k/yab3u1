// Controlled advanced cases on a real native mesh, without changing its vertices.
// node tools/prepare-advanced-blend-cases.mjs CubeLines.3mf output setup.json
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';
const [file,directory,setupFile]=process.argv.slice(2);
if(!file||!directory||!setupFile)throw Error('usage: node tools/prepare-advanced-blend-cases.mjs input.3mf output setup.json');
const out=resolve(directory),sourcePath=resolve(file);mkdirSync(out,{recursive:true});
const dec=new TextDecoder(),enc=new TextEncoder(),hash=b=>createHash('sha256').update(b).digest('hex');
const sourceBytes=readFileSync(file),original=p.readProject(await readZip(sourceBytes));
const setup=JSON.parse(readFileSync(setupFile,'utf8')),records=[];
const configuration=entries=>JSON.parse(dec.decode(entries.get(p.SRC_BBL_PROJECT)));
const setConfig=(entries,cfg)=>entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg,null,2)));
async function save(name,entries,details={}) {
  const path=join(out,name+'.3mf');assert.notEqual(path,sourcePath);
  const bytes=await writeZip([...entries].map(([name,data])=>({name,data})));
  writeFileSync(path,bytes);records.push({file:name+'.3mf',sha256:hash(bytes),...details});return entries;
}
function uniform(entries) {
  const result=new Map(entries);
  for(const [name,data] of entries)if(name.endsWith('.model'))result.set(name,enc.encode(dec.decode(data).replace(/\s(?:paint_color|slic3rpe:mmu_segmentation)="[^"]*"/g,'')));
  result.set(p.SRC_BBL_MODEL,enc.encode(dec.decode(result.get(p.SRC_BBL_MODEL)).replace(/(key="extruder" value=")[^"]*/g,'$15')));
  return result;
}
async function exports(name,project,targets) {
  const result={};
  for(const target of targets) {
    const built=p.convertProject(project,1,null,{target,bambuSetup:target==='bambu'?setup:null,carrySettings:false,preserveSourceSettings:false,nativeProject:true,layerHeight:{mode:'custom',value:.2}});
    assert.deepEqual(built.problems,[]);
    const cfg=configuration(built.entries);
    if(target==='orca') {
      // CLI qualification uses the same resolved X1C printer/process in both
      // variants. The production Orca writer remains printer-agnostic.
      const native=p.convertProject(project,1,null,{target:'bambu',bambuSetup:setup,carrySettings:false,preserveSourceSettings:false,nativeProject:true,layerHeight:{mode:'custom',value:.2}});
      setConfig(built.entries,{...configuration(native.entries),...cfg,version:'2.5.0.0'});
    }
    const ready=configuration(built.entries);ready.wipe_tower_x=['50'];ready.wipe_tower_y=['180'];setConfig(built.entries,ready);
    await save(`${name}-${target}`,built.entries,{target,case:name,notes:built.settings?.notes||[]});result[target]=built.entries;
  }
  return result;
}
await exports('official-local-z',original,['bambu','orca']);
const base=p.convertProject(original,1,null,{target:'snapmaker',carrySettings:false,layerHeight:{mode:'custom',value:.2}});
const gradient=uniform(base.entries),gcfg=configuration(gradient);
Object.assign(gcfg,{mixed_filament_definitions:'1,2,1,1,50,0,g,w,m0,z2,xa0,xb0,d0,o0,u1,cm3,r1/0.8/0.2',
  dithering_local_z_mode:'1',dithering_local_z_whole_objects:'1',dithering_local_z_infill:'1',dithering_local_z_direct_multicolor:'1'});
setConfig(gradient,gcfg);await save('source-gradient-snapmaker',gradient,{case:'controlled derivative: uniform virtual filament 5, linear 80% to 20% first-component gradient'});
assert.deepEqual(p.selectionBounds(p.readProject(gradient),1,null),p.selectionBounds(original,1,null));
assert.equal(p.analyse(p.readProject(gradient),1,null).counts.triangles,p.analyse(original,1,null).counts.triangles);
const gradients=await exports('gradient',p.readProject(gradient),['bambu','orca']);
await save('source-gradient-bambu',gradients.bambu,{case:'native Bambu input derived from the controlled real cube'});
await exports('gradient-reimport',p.readProject(gradients.bambu),['snapmaker']);
const three=new Map(gradients.bambu),tcfg=configuration(three);
tcfg.filament_mixed_components[4]='1,2,3';tcfg.filament_mixed_sublayer_ratios[4]='0.25,0.35,0.4';
tcfg.filament_mixed_gradient[4]='0';tcfg.filament_mixed_gradient_range[4]='';tcfg.filament_mixed_gradient_curve[4]='';
setConfig(three,tcfg);await save('source-three-bambu',three,{case:'controlled derivative: three ingredients at 25/35/40 percent, subdivision enabled'});
await exports('three',p.readProject(three),['snapmaker','bambu','orca']);
for(const record of [...records].filter(r=>['gradient','gradient-reimport','three'].includes(r.case))) {
  const entries=await readZip(readFileSync(join(out,record.file))),cfg=configuration(entries);
  if(record.case==='three') {
    if(record.target==='snapmaker')cfg.dithering_local_z_mode='0';else cfg.enable_mixed_color_sublayer='0';
  } else if(record.target==='snapmaker')cfg.mixed_filament_definitions=cfg.mixed_filament_definitions.replace(/,r1\/[^,;]+/g,'').replace(/cm3/g,'cm0');
  else {cfg.filament_mixed_gradient=cfg.filament_is_mixed.map(()=> '0');cfg.filament_mixed_gradient_range=cfg.filament_is_mixed.map(()=> '');cfg.filament_mixed_gradient_curve=cfg.filament_is_mixed.map(()=> '');}
  setConfig(entries,cfg);await save(record.file.replace('.3mf','-disabled'),entries,{target:record.target,case:record.case,negative_control:true,change:record.case==='three'?'Subdivision disabled, recipe retained':'Gradient disabled, subdivision and recipe retained'});
}
writeFileSync(join(out,'manifest.json'),JSON.stringify({source:file.split(/[\\/]/).at(-1),source_sha256:hash(sourceBytes),records},null,2)+'\n');
assert.equal(hash(readFileSync(file)),hash(sourceBytes));
console.log(`Prepared ${records.length} archives; original source bytes unchanged.`);
