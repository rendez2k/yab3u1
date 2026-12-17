import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readZip,writeZip} from '../zip.js';
import * as p from '../shared/project.js';
import {readModelMaterials,writeModelMaterials} from '../shared/modelMaterials.js';
import {ConvertSession} from '../shared/convertSession.js';
import {RecolourWorker} from '../shared/workerClient.js';
import {BrowserWorker} from './helpers/browser-worker.mjs';
const enc=new TextEncoder(),dec=new TextDecoder();
const source=async(name='shared-gradient')=>readZip(readFileSync(new URL(`../../tests/fixtures/native-material-overrides/${name}.3mf`,import.meta.url)));
const options={target:'snapmaker',nativeGradientFork:true};
const parts=project=>[...project.meta.values()].flatMap(m=>m.parts||[]);

test('actual shared material records survive two native fork conversions without flattening local settings',async()=>{
  let entries=await source();const original=p.readProject(entries),materials=original.materials;
  assert.equal(materials.size,2);
  assert.equal(materials.get('shared & "gradient"').attributes.multiline,'first\nsecond\tthird\rfourth');
  for(let round=0;round<2;round++){
    const project=p.readProject(entries);
    assert.ok(parts(project).every(part=>part.extruder===5));
    entries=p.convertProject(project,1,null,options).entries;
    const restored=p.readProject(entries);
    assert.deepEqual(restored.materials,materials);
    assert.deepEqual(parts(restored).map(part=>part.materialId),parts(original).map(part=>part.materialId));
    assert.deepEqual(parts(restored).map(part=>part.materialOriginal),parts(original).map(part=>part.materialOriginal));
  }
});

test('material records require explicit fork output even for physical-only projects',async()=>{
  const entries=await source('physical'),cfg=JSON.parse(dec.decode(entries.get(p.SRC_BBL_PROJECT)));
  cfg.mixed_filament_definitions='';entries.set(p.SRC_BBL_PROJECT,enc.encode(JSON.stringify(cfg)));
  entries.set(p.SRC_BBL_MODEL,enc.encode(dec.decode(entries.get(p.SRC_BBL_MODEL)).replace(/key="extruder" value="5"/g,'key="extruder" value="3"')));
  const project=p.readProject(entries);
  for(const target of ['snapmaker','orca','bambu','prusa'])assert.throws(()=>p.convertProject(project,1,null,{target}),/Shared material overrides/);
  assert.ok(p.convertProject(project,1,null,options));
});

test('material selectors remap while zero inheritance and raw part assignments survive',async()=>{
  const project=p.readProject(await source('feature-gradient'));
  assert.ok(parts(project).every(part=>part.materialOriginal.settings.perimeter_extruder==='3' && part.materialOriginal.settings.infill_extruder==='3' && part.materialOriginal.settings.solid_infill_extruder==='3'));
  assert.ok(parts(project).every(part=>part.settings.perimeter_extruder==='5' && part.settings.infill_extruder==='3'));
  const output=p.exportProject(project,1,null,{...options,mapping:{1:2,2:1,3:4,4:3,5:2},physical:project.colors.slice(0,4).map(color=>({color,type:'PLA'}))});
  const restored=p.readProject(output.entries);
  assert.equal(restored.materials.get('shared & "gradient"').config.wall_filament,'2');
  assert.ok(parts(restored).every(part=>part.materialOriginal.extruder===4));
  const table=new Map([['zero',{attributes:{},config:{extruder:'0',wall_filament:'0'}}]]);
  assert.deepEqual(readModelMaterials(writeModelMaterials(table,()=>{throw Error('zero remapped');})),table);
});

test('malformed material records and missing references reject explicitly',async()=>{
  for(const xml of ['<materials version="2"/>','<materials version="1"><material id="x"/><material id="x"/></materials>',
    '<materials version="1"><material id="x"><metadata type="config" key="extruder" value="1"/><metadata type="config" key="extruder" value="2"/></material></materials>',
    '<materials version="1"><unknown/></materials>','<materials version="1">'])assert.throws(()=>readModelMaterials(xml),/Material overrides/);
  for(const replacement of ['material_id="missing"','material_id=""']){
    const entries=await source();let xml=dec.decode(entries.get(p.SRC_BBL_MODEL));
    if(replacement.includes('missing'))xml=xml.replace(/material_id="[^"]*"/g,replacement);
    else xml=xml.replace('key="extruder" value="5"','key="extruder" value="bad"');
    entries.set(p.SRC_BBL_MODEL,enc.encode(xml));assert.throws(()=>p.readProject(entries),/Material overrides/);
  }
});

test('actual material project survives the worker download boundary',async t=>{
  const previous=globalThis.Worker,downloads=[],errors=[];globalThis.Worker=BrowserWorker;
  const session=new ConvertSession(()=>new RecolourWorker(),{error:m=>errors.push(m)},
    {create:blob=>{downloads.push(blob);return 'blob:materials';},revoke(){}});
  t.after(()=>{session.close();globalThis.Worker=previous;});
  const entries=await source(),bytes=await writeZip([...entries].map(([name,data])=>({name,data})));
  assert.ok(await session.load(new File([bytes],'materials.3mf')),errors.join('\n'));
  assert.equal(await session.convert('snapmaker'),null);
  session.setNativeGradientFork(true);assert.ok(await session.convert('snapmaker'),errors.join('\n'));
  const restored=await readZip(new Uint8Array(await downloads[0].arrayBuffer()));
  assert.deepEqual(p.readProject(restored).materials,p.readProject(entries).materials);
});

test('material XML round trips generated identities and values exactly once',()=>{
  const values=['','plain','&amp;','<tag> & "quote"','line\nnext\r\tend',"apostrophe's",'?? ??'];
  for(let i=0;i<values.length;i++)for(let j=0;j<values.length;j++){
    const materials=new Map([[`id${i}-${values[i]}`,{attributes:{[values[j]||'empty']:values[i]},config:{wall_loops:String(j+1)}}]]);
    assert.deepEqual(readModelMaterials(writeModelMaterials(materials,id=>id)),materials);
  }
});
