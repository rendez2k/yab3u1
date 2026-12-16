// Real-archive acceptance through the browser engine, without a browser.
// node tools/check-multivolume.mjs <output-directory> <project.3mf> [...]
// Sources are read only; outputs and a SHA-256 manifest go under the directory.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readZip,writeZip} from '../web/zip.js';
import * as p from '../web/shared/project.js';

const args=process.argv.slice(2), controls=args.includes('--controls'), preserveSettings=!args.includes('--no-source-settings');
const targets=(args.find(a=>a.startsWith('--targets='))?.slice(10) || 'snapmaker,bambu,orca,prusa').split(',');
const [directory,...sources]=args.filter(a=>a!=='--controls' && a!=='--no-source-settings' && !a.startsWith('--targets='));
const read=entries=>p.readProject(entries,{allowNegative:controls,allowModifiers:controls,allowSupportControls:controls});
if(!directory || !sources.length)throw Error('usage: node tools/check-multivolume.mjs <output-directory> <project.3mf> [...]');
const out=resolve(directory);mkdirSync(out,{recursive:true});
const sourcePaths=new Set(sources.map(file=>resolve(file)));
if(new Set(sources.map(file=>basename(file))).size!==sources.length)throw Error('source basenames must be unique');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report=[];
for(const source of sources) {
  const bytes=readFileSync(source), parsed=read(await readZip(bytes));
  const name=basename(source).replace(/\.3mf$/i,''), row={source:basename(source),sha256:hash(bytes),plates:[]};
  for(const plate of parsed.plates) {
    const before=p.analyse(parsed,plate.id,null), plateRow={id:plate.id,triangles:before.counts.triangles,used:before.used,outputs:[]};
    for(const target of targets) {
      const built=p.convertProject(parsed,plate.id,null,{target,nativeProject:true,preserveSourceSettings:preserveSettings,carrySettings:preserveSettings});
      assert.deepEqual(built.problems,[],`${name} ${plate.id} ${target}`);
      const output=await writeZip([...built.entries].map(([name,data])=>({name,data})));
      const again=read(await readZip(output)), after=p.analyse(again,1,null);
      assert.equal(after.counts.triangles,before.counts.triangles,'triangle count');
      assert.deepEqual(after.used,before.used,'used filament ids');
      assert.deepEqual(again.colors,parsed.colors,'filament palette');
      const file=`${name}-plate${plate.id}-${target}.3mf`;
      assert.ok(!sourcePaths.has(resolve(out,file)),'an output must not overwrite a source');
      writeFileSync(join(out,file),output);
      plateRow.outputs.push({target,file,sha256:hash(output)});
    }
    row.plates.push(plateRow);
    console.log(`${name} plate ${plate.id}: ${plateRow.triangles} printable triangles, filaments ${plateRow.used.join(',')}, ${targets.length} targets passed`);
  }
  report.push(row);
  writeFileSync(join(out,'manifest.json'),JSON.stringify(report,null,2)+'\n');
}
