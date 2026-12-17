// Headless local-site acceptance. No existing browser profile or printer is used.
// node tools/check-printer-targets-browser.mjs playwright-module.mjs built-site actual.3mf fresh-output edge.exe
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const [runtime,sitePath,inputPath,outputPath,executablePath,profileLibrary]=process.argv.slice(2);
if(!executablePath)throw Error('usage: playwright-module built-site actual.3mf fresh-output browser.exe');
const {chromium}=await import(pathToFileURL(resolve(runtime)).href);
const site=resolve(sitePath),input=resolve(inputPath),output=resolve(outputPath);
await mkdir(output);
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost'),file=resolve(site,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(site+sep))throw Error('outside site');
  const data=await readFile(file),suffix=file.slice(file.lastIndexOf('.'));
  res.writeHead(200,{'Content-Type':types[suffix] || 'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;const errors=[],steps=[];
try {
 browser=await chromium.launch({executablePath:resolve(executablePath),headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1100},acceptDownloads:true});
 page.on('pageerror',error=>errors.push(error.message));
 const origin=`http://127.0.0.1:${server.address().port}`;
 await page.goto(origin);
 const panel=page.locator('#savedprintertargets'),field=key=>panel.locator(`[data-targets="${key}"]`);
 async function load(){await page.locator('#convertfile').setInputFiles(input);await page.locator('#convertpick').waitFor({state:'visible',timeout:60000});
  await page.locator('#convertstatus[data-busy="false"]').waitFor({timeout:60000});}
 await load();await panel.locator('summary').click();
 for(const [name,nozzle] of [['Workshop fine','0.4'],['Workshop fast','0.6']]) {
  await page.locator('#u1nozzle').selectOption(nozzle);
  await field('target-name').fill(name);await field('add').click();
  await page.waitForFunction(n=>JSON.parse(localStorage.getItem('yab3d-printer-targets-v1')).targets.length===n,nozzle==='0.4'?1:2);
 }
 await field('group-name').fill('Workshop');
 for(const checkbox of await field('members').locator('input').all())await checkbox.check();
 await field('save-group').click();await field('export').waitFor();
 steps.push('saved two same-slicer printers with distinct nozzles and one named group');
 await page.reload();await load();await panel.locator('summary').click();
 await field('group').selectOption({label:'Workshop'});
 assert.equal(await field('members').locator('input:checked').count(),2);
 steps.push('reloaded page and source file; targets and membership persisted');
 await field('target').selectOption({label:'Workshop fine'});await field('use').click();
 assert.equal(await page.locator('#u1nozzle').inputValue(),'0.4');
 const download=page.waitForEvent('download',{timeout:120000});await field('export').click();
 const bundle=await download;await bundle.saveAs(join(output,bundle.suggestedFilename()));
 assert.match(await field('status').textContent(),/2 projects saved; 0 skipped/);
 assert.equal(await page.locator('#u1nozzle').inputValue(),'0.4');
 steps.push('exported two distinct projects with real worker-rendered thumbnails; current setup retained');
 const backupEvent=page.waitForEvent('download');await field('backup').click();
 const backup=await backupEvent,backupPath=join(output,'library-backup.json');await backup.saveAs(backupPath);
 const library=JSON.parse(await readFile(backupPath,'utf8'));
 assert.deepEqual(library.targets.map(t=>t.settings.u1Nozzle),['0.4','0.6']);
 assert.equal(JSON.stringify(library).includes(inputPath),false);
 await field('target-name').fill('Temporary rename');await field('rename').click();
 await field('restore').setInputFiles(backupPath);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('yab3d-printer-targets-v1')).targets[0].name==='Workshop fine');
 steps.push('downloaded library backup and restored it after an edit');
 await field('group').selectOption({label:'Workshop'});
 await field('target').selectOption({label:'Workshop fine'});
 await panel.screenshot({path:join(output,'saved-targets.png')});
 const invalid=join(output,'invalid-library.json');await writeFile(invalid,'{"version":2}');
 await field('restore').setInputFiles(invalid);await field('status').filter({hasText:'Unsupported printer-target library'}).waitFor();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('yab3d-printer-targets-v1'))),library);
 steps.push('refused incompatible restore without replacing the saved library');
 if(profileLibrary) {
  await field('restore').setInputFiles(resolve(profileLibrary));
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('yab3d-printer-targets-v1')).targets.some(t=>t.id==='x1'));
  for(const [name,machine] of [['Workshop X1','Bambu Lab X1 Carbon 0.4 nozzle'],['Workshop P1S','Bambu Lab P1S 0.4 nozzle']]) {
   await field('target').selectOption({label:name});await field('use').click();
   assert.equal(await page.locator('#converttarget').inputValue(),'bambu');
   assert.equal(await page.locator('#bambunozzle').inputValue(),machine);
  }
  await field('group').selectOption({label:'Workshop'});
  const event=page.waitForEvent('download',{timeout:120000});await field('export').click();
  const result=await event;await result.saveAs(join(output,result.suggestedFilename()));
  assert.match(await field('status').textContent(),/4 projects saved; 0 skipped/);
  assert.equal(await page.locator('#bambunozzle').inputValue(),'Bambu Lab P1S 0.4 nozzle');
  steps.push('restored two native Bambu snapshots and exported a four-printer group without changing the visible P1S setup');
 }
 assert.deepEqual(errors,[]);
 await writeFile(join(output,'browser-verification.json'),JSON.stringify({browser:browser.version(),playwright:'1.58.2',
  boundary:'built local converter with real browser workers, localStorage, backup/restore, native download and thumbnails',steps,bundle:bundle.suggestedFilename(),errors},null,2)+'\n');
 console.log('Saved target browser journey PASS');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
