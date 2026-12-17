// Controlled height bands on an actual Bambu project. Original bytes stay intact.
// node tools/prepare-height-range-cases.mjs source.3mf fresh-output bambu-profiles
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {createHash} from 'node:crypto';
import {readZip, writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';
import {BambuProfiles} from '../web/shared/bambuProfiles.js';
import {BBL_LAYER_RANGES, PRUSA_LAYER_RANGES, writeLayerRanges, parseLayerRanges} from '../web/shared/layerFeatures.js';

const [input, directory, profilesDirectory] = process.argv.slice(2);
if (!profilesDirectory) throw Error('usage: source.3mf fresh-output bambu-profiles');
const source = resolve(input), out = resolve(directory), profilesPath = resolve(profilesDirectory);
mkdirSync(out); // Refuse reused output directories, including the source directory.
const enc = new TextEncoder(), dec = new TextDecoder();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = readFileSync(source), sourceHash = hash(original);
const entries = await readZip(original);
const bands = [{min: 2, max: 8, options: {extruder:'0', layer_height:'0.2', wall_loops:'6', sparse_infill_density:'65%', sparse_infill_pattern:'grid'}}];
entries.delete(PRUSA_LAYER_RANGES);
entries.set(BBL_LAYER_RANGES, enc.encode(writeLayerRanges([{index:1, ranges:bands}])));
const open = data => p.readProject(data, {allowNegative:true, allowModifiers:true, allowSupportControls:true});
const options = {nativeProject:true, carrySettings:false, preserveSourceSettings:false, layerHeight:{mode:'custom',value:0.2}};
const profiles = new BambuProfiles(async path => JSON.parse(readFileSync(join(profilesPath, path), 'utf8')));
const setup = await profiles.setup('Bambu Lab X1 Carbon 0.4 nozzle', ['PLA']);
writeFileSync(join(out,'bambu-setup.json'), JSON.stringify(setup,null,2)+'\n');
const records = [];
async function save(file, data, extra={}) {
  const bytes = await writeZip([...data].map(([name,data])=>({name,data})));
  writeFileSync(join(out,file),bytes);
  records.push({file,sha256:hash(bytes),...extra});
}
await save('source-with-height-band.3mf',entries,{role:'controlled source'});
const prusa = p.convertProject(open(entries),1,null,{...options,target:'prusa'});
assert.deepEqual(prusa.problems,[]);
const parsedPrusa = parseLayerRanges(dec.decode(prusa.entries.get(PRUSA_LAYER_RANGES)));
assert.equal(parsedPrusa.get(1)[0].options.perimeters,'6');
assert.equal(parsedPrusa.get(1)[0].options.fill_density,'65%');
const outputs = new Map([['prusa',prusa.entries]]);
const native = open(prusa.entries);
const bambu = p.convertProject(native,1,null,{...options,target:'bambu',bambuSetup:setup});
assert.deepEqual(bambu.problems,[]);
outputs.set('bambu',bambu.entries);
for (const target of ['orca','snapmaker']) {
  const result = p.convertProject(native,1,null,{...options,target});
  assert.deepEqual(result.problems,[]);
  if (target==='orca') {
    // Pin a complete Bambu machine/process base for this Orca CLI comparison.
    // This does not qualify a generic Orca printer-profile adapter.
    const base = JSON.parse(dec.decode(bambu.entries.get(p.SRC_BBL_PROJECT)));
    const own = JSON.parse(dec.decode(result.entries.get(p.SRC_BBL_PROJECT)));
    result.entries.set(p.SRC_BBL_PROJECT, enc.encode(JSON.stringify({...base,...own,version:'2.5.0.0'})));
  }
  outputs.set(target,result.entries);
}
for (const [target,data] of outputs) {
  const path = target==='prusa' ? PRUSA_LAYER_RANGES : BBL_LAYER_RANGES;
  const ranges = parseLayerRanges(dec.decode(data.get(path)));
  assert.equal(ranges.size,1);
  const band = [...ranges.values()][0][0];
  assert.deepEqual([band.min,band.max],[2,8]);
  assert.equal(band.options[target==='prusa'?'perimeters':'wall_loops'],'6');
  assert.equal(band.options[target==='prusa'?'fill_density':'sparse_infill_density'],'65%');
  await save(`${target}-present.3mf`,data,{target,control:false,ranges:[...ranges]});
  for (const [label,key] of [['walls',target==='prusa'?'perimeters':'wall_loops'],
    ['density',target==='prusa'?'fill_density':'sparse_infill_density']]) {
    const control = new Map(data);
    control.set(path,enc.encode(writeLayerRanges([...ranges].map(([index,list])=>({index,ranges:list.map(range=>{
      const options={...range.options}; delete options[key]; return {...range,options};
    })})))));
    await save(`${target}-lost-${label}.3mf`,control,{target,control:label});
  }
}
assert.equal(hash(readFileSync(source)),sourceHash);
writeFileSync(join(out,'manifest.json'),JSON.stringify({source:input,source_sha256:sourceHash,
  controlled_change:'Replace height ranges on object 1 with a 2..8 mm band, six walls, 65% grid infill; preserve meshes and existing volume controls',
  records},null,2)+'\n');
console.log('Prepared four targets with isolated wall/density controls; original hash unchanged');
