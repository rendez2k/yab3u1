import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editProject} from './model-edit.js';
import * as project from '../../web/shared/project.js';
import {readZip,writeZip} from '../../web/zip.js';

const encode=value=>new TextEncoder().encode(value);
test('editing a Prusa copy preserves the untouched volume geometry and filaments after reopening',async()=>{
  const entries=new Map([
    [project.MODEL_FILE,encode('<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="20" y="0" z="0"/><vertex x="21" y="0" z="0"/><vertex x="20" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="3" v2="4" v3="5"/></triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 10 30 0"/></build></model>')],
    [project.SRC_PRUSA_PRINT,encode('; extruder_colour = #FF0000;#00FF00\n; filament_type = PLA;PLA\n')],
    [project.SRC_PRUSA_MODEL,encode('<config><object id="1"><metadata type="object" key="name" value="Original"/><volume firstid="0" lastid="0"><metadata type="volume" key="name" value="Left"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="1"/></volume><volume firstid="1" lastid="1"><metadata type="volume" key="name" value="Right"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="2"/></volume></object></config>')],
  ]);
  const saved=[...entries].map(([name,data])=>[name,data.slice()]);
  const before=project.readProject(entries),positions=[...project.previewSoup(before,1,['1'],{},{}).positions];
  const result=editProject(entries,{objectIds:['1'],operation:'colour',colour:'#1122FF'});
  const bytes=await writeZip([...result.entries].map(([name,data])=>({name,data})));
  const reopened=project.readProject(await readZip(bytes));
  assert.deepEqual(project.analyse(reopened,1,['1']).used,[1,2]);
  assert.deepEqual(reopened.meta.get('1').parts.map(p=>[p.name,p.extruder]),[['Left',1],['Right',2]]);
  assert.deepEqual([...project.previewSoup(reopened,1,['1'],{},{}).positions],positions);
  assert.deepEqual(project.analyse(reopened,1,[result.changes[0].created[0].id]).used,[3]);
  assert.deepEqual([...entries],saved);
});
