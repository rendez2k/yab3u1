import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editProject} from './model-edit.js';
import * as project from '../../web/shared/project.js';

const encode=value=>new TextEncoder().encode(value);
for(const role of ['ModelPart','NegativeVolume','ParameterModifier'])test(`editing an inline Prusa copy refuses safely with untouched ${role} volumes`,async()=>{
  const entries=new Map([
    [project.MODEL_FILE,encode('<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="20" y="0" z="0"/><vertex x="21" y="0" z="0"/><vertex x="20" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="3" v2="4" v3="5"/></triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 10 30 0"/></build></model>')],
    [project.SRC_PRUSA_PRINT,encode('; extruder_colour = #FF0000;#00FF00\n; filament_type = PLA;PLA\n')],
    [project.SRC_PRUSA_MODEL,encode('<config><object id="1"><metadata type="object" key="name" value="Original"/><volume firstid="0" lastid="0"><metadata type="volume" key="name" value="Left"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="1"/></volume><volume firstid="1" lastid="1"><metadata type="volume" key="name" value="Right"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="2"/></volume></object></config>')],
  ]);
  if(role!=='ModelPart')entries.set(project.SRC_PRUSA_MODEL,encode(new TextDecoder().decode(entries.get(project.SRC_PRUSA_MODEL)).replace('value="ModelPart"','value="'+role+'"')));
  const root=new TextDecoder().decode(entries.get(project.MODEL_FILE));
  const editable=/<object\b[\s\S]*?<\/object>/.exec(root)[0].replace('id="1"','id="10"');
  entries.set(project.MODEL_FILE,encode(root.replace('</resources>',editable+'</resources>').replace('</build>','<item objectid="10"/></build>')));
  const flags={allowNegative:true,allowModifiers:true};
  if(role==='ModelPart')entries.set(project.SRC_PRUSA_MODEL,encode(new TextDecoder().decode(entries.get(project.SRC_PRUSA_MODEL)).replace('</volume>','<metadata type="volume" key="infill_overlap" value="0.2"/></volume>')));
  const saved=[...entries].map(([name,data])=>[name,data.slice()]);
  assert.throws(()=>editProject(entries,{objectIds:['10'],operation:'colour',colour:'#1122FF'}),/Convert it to Orca first/);
  assert.deepEqual([...entries],saved);
});
