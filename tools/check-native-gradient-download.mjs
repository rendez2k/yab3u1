// Exercise the production download path with an actual advanced native 3MF.
// Node threads adapt the browser Worker interfaces; this is not a DOM/UI test.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {ConvertSession} from '../web/shared/convertSession.js';
import {RecolourWorker} from '../web/shared/workerClient.js';
import {BrowserWorker} from '../web/tests/helpers/browser-worker.mjs';
import {readZip} from '../web/zip.js';
import {SRC_BBL_PROJECT} from '../web/shared/project.js';

assert.equal(process.argv.length,4,'usage: node tools/check-native-gradient-download.mjs <advanced-native.3mf> <fresh-output>');
const source=resolve(process.argv[2]),directory=resolve(process.argv[3]),bytes=readFileSync(source);
assert.ok(!existsSync(directory),'use a fresh output directory');
mkdirSync(directory,{recursive:true});
const digest=value=>createHash('sha256').update(value).digest('hex');
const previous=globalThis.Worker,downloads=[],errors=[];
globalThis.Worker=BrowserWorker;
const session=new ConvertSession(()=>new RecolourWorker(),{error:message=>errors.push(message)},
  {create:blob=>{downloads.push(blob);return 'blob:actual-native-gradient';},revoke(){}});
try {
  assert.ok(await session.load(new File([bytes],basename(source))),errors.join('\n'));
  assert.ok(session.state.nativeBlends?.present,'use a native mixed-filament project');
  assert.equal(await session.convert('snapmaker'),null,'stock export must refuse the advanced project');
  session.setNativeGradientFork(true);
  const output=await session.convert('snapmaker');
  assert.ok(output,errors.join('\n'));
  assert.equal(downloads.length,1);
  const result=new Uint8Array(await downloads[0].arrayBuffer()),entries=await readZip(result);
  const settings=JSON.parse(new TextDecoder().decode(entries.get(SRC_BBL_PROJECT)));
  assert.equal(settings.version,'2.5.0.0');
  assert.match(settings.mixed_filament_definitions,/,r[cp]/);
  const file='session-native-gradient.3mf',record={file,target:'snapmaker',sha256:digest(result),
    source_file:basename(source),source_sha256:digest(bytes)};
  writeFileSync(join(directory,file),result,{flag:'wx'});
  writeFileSync(join(directory,'manifest.json'),JSON.stringify({records:[record]},null,2)+'\n',{flag:'wx'});
  writeFileSync(join(directory,'download-result.json'),JSON.stringify({...record,stock_refused:true,
    fork_downloaded:true,assignmentMode:output.assignmentMode,version:settings.version,
    mixed_filament_definitions:settings.mixed_filament_definitions,
    boundary:'Production session, client and worker in Node threads with structured-clone/transfer. No DOM or browser UI acceptance.'},null,2)+'\n',{flag:'wx'});
  assert.equal(digest(readFileSync(source)),digest(bytes),'source project changed');
  console.log(file,'PASS');
} finally {session.close();globalThis.Worker=previous;}
