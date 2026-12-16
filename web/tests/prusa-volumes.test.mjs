import test from 'node:test';
import assert from 'node:assert/strict';
import * as project from '../shared/project.js';
import {readZip, writeZip} from '../zip.js';

const encode = value => new TextEncoder().encode(value);
const decode = value => new TextDecoder().decode(value);
const colours = ['#FF0000', '#00FF00'];
function source(ranges = [[0, 0], [1, 1]]) {
  const vertices = [[0,0,0],[1,0,0],[0,1,0],[20,0,0],[21,0,0],[20,1,0]];
  return new Map([
    [project.MODEL_FILE, encode(`<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices>${vertices.map(([x,y,z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles><triangle v1="0" v2="1" v3="2" slic3rpe:custom_seam="4"/><triangle v1="3" v2="4" v3="5"/></triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 10 30 0"/></build></model>`) ],
    [project.SRC_PRUSA_PRINT, encode(`; extruder_colour = ${colours.join(';')}\n; filament_type = PLA;PLA\n`)],
    [project.SRC_PRUSA_MODEL, encode(`<config><object id="1"><metadata type="object" key="name" value="Two parts"/>${ranges.map(([first,last],i) => `<volume firstid="${first}" lastid="${last}"><metadata type="volume" key="name" value="Part ${i+1}"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="${i+1}"/></volume>`).join('')}</object></config>`)],
  ]);
}

test('Prusa triangle ranges retain their individual filaments and object placement', () => {
  const parsed = project.readProject(source());
  assert.deepEqual(project.analyse(parsed,1,null).used,[1,2]);
  const soup = project.previewSoup(parsed,1,null,{},{});
  assert.equal(soup.triangles,2);
  assert.deepEqual([...soup.positions],[10,30,0,11,30,0,10,31,0,30,30,0,31,30,0,30,31,0]);
});

test('a native single-part default filament remains assigned after Prusa export',()=>{
  const entries=source([[0,1]]);
  entries.delete(project.SRC_PRUSA_MODEL);
  entries.set(project.SRC_BBL_MODEL,encode('<config><object id="1"><metadata key="name" value="Single part"/><metadata key="extruder" value="2"/></object></config>'));
  const parsed=project.readProject(entries);
  assert.deepEqual(project.analyse(parsed,1,null).used,[2]);
  const out=project.convertProject(parsed,1,null,{target:'prusa'});
  assert.deepEqual(project.analyse(project.readProject(out.entries),1,null).used,[2]);
});

for(const target of ['snapmaker','bambu','orca','prusa']) {
  test(`multi-volume conversion to ${target} keeps colours, geometry and seam paint`, async () => {
    const parsed = project.readProject(source());
    const result = project.convertProject(parsed,1,null,{target});
    assert.deepEqual(result.problems,[]);
    const bytes = await writeZip([...result.entries].map(([name,data])=>({name,data})));
    const reread = project.readProject(await readZip(bytes));
    assert.deepEqual(reread.colors,colours);
    assert.deepEqual(project.analyse(reread,1,null).used,[1,2]);
    assert.deepEqual([...project.previewSoup(reread,1,null,{},{}).positions],
      [10,30,0,11,30,0,10,31,0,30,30,0,31,30,0,30,31,0]);
    if(target==='prusa') {
      const config=decode(result.entries.get(project.SRC_PRUSA_MODEL));
      assert.match(config,/<volume firstid="0" lastid="0">/);
      assert.match(config,/<volume firstid="1" lastid="1">/);
      assert.match(decode(result.entries.get(project.MODEL_FILE)),/slic3rpe:custom_seam="4"/);
      assert.match(decode(result.entries.get(project.MODEL_FILE)),/<metadata name="slic3rpe:Version3mf">1<\/metadata>/,
        'Prusa must load its volume metadata as a native project, not a generic mesh');
    }
  });
}

test('reading a multi-volume project leaves the source archive unchanged and can be repeated',()=>{
  const entries=source(), original=[...entries].map(([name,data])=>[name,decode(data)]);
  const first=project.readProject(entries);
  assert.deepEqual([...entries].map(([name,data])=>[name,decode(data)]),original);
  assert.deepEqual(project.analyse(project.readProject(first.entries),1,null).used,[1,2]);
});

for(const ranges of [[[0,0],[0,1]],[[0,0],[2,2]],[[0,0],[1,2]],[[0,0],[1,0]],[[0,0],[0.5,1]],[[0,0],[1,NaN]]]) {
  test(`invalid triangle partition ${JSON.stringify(ranges)} is refused`,()=>{
    assert.throws(()=>project.readProject(source(ranges)),/triangle ranges/);
  });
}

test('metadata order can differ from triangle order without changing a volume colour',()=>{
  const parsed=project.readProject(source([[1,1],[0,0]]));
  const soup=project.previewSoup(parsed,1,null,{},{});
  assert.deepEqual([...soup.positions],[30,30,0,31,30,0,30,31,0,10,30,0,11,30,0,10,31,0]);
});

test('native Bambu export retains two material volumes',()=>{
  const parsed=project.readProject(source());
  const built=project.convertProject(parsed,1,null,{target:'bambu',nativeProject:true});
  const again=project.readProject(built.entries);
  assert.deepEqual(again.meta.get('1').parts.map(p=>p.extruder),[1,2]);
});

test('support-control roles and unsupported per-volume settings are refused instead of discarded',()=>{
  for(const replacement of ['value="SupportEnforcer"','value="SupportBlocker"']) {
    const entries=source();entries.set(project.SRC_PRUSA_MODEL,encode(decode(entries.get(project.SRC_PRUSA_MODEL)).replace('value="ModelPart"',replacement)));
    assert.throws(()=>project.readProject(entries,{allowNegative:true,allowModifiers:true}),/non-printable.*volumes/);
  }
  const entries=source();entries.set(project.SRC_PRUSA_MODEL,encode(decode(entries.get(project.SRC_PRUSA_MODEL)).replace('</volume>','<metadata type="volume" key="unknown_option" value="50%"/></volume>')));
  assert.throws(()=>project.readProject(entries),/per-volume print settings/);
});

test('Prusa export bakes each component transform once and retains all instances',()=>{
  const parsed=project.readProject(source());
  parsed.objects.get('1').components[1].transform='0 1 0 -1 0 0 0 0 1 0 5 0';
  parsed.items.push({...parsed.items[0],transform:'1 0 0 0 1 0 0 0 1 100 50 0'});
  const built=project.convertProject(parsed,1,null,{target:'prusa'});
  const again=project.readProject(built.entries);
  assert.deepEqual(again.items.map(item=>item.transform),['1 0 0 0 1 0 0 0 1 10 30 0','1 0 0 0 1 0 0 0 1 100 50 0']);
  const soup=project.previewSoup(again,1,null,{},{});
  assert.equal(soup.triangles,4);
  assert.deepEqual([...soup.positions.slice(9,18)],[10,55,0,10,56,0,9,55,0]);
});

test('Prusa source plate retains its wipe-tower position',()=>{
  const entries=source(), path='Metadata/Prusa_Slicer_wipe_tower_information.xml';
  entries.set(path,encode('<wipe_tower_information bed_idx="0" position_x="94.7" position_y="87.3" rotation_deg="15"/>'));
  const built=project.convertProject(project.readProject(entries),1,null,{target:'prusa'});
  assert.match(decode(built.entries.get(path)),/bed_idx="0" position_x="94.7" position_y="87.3" rotation_deg="15"/);
});

test('Orca tower coordinates use the selected plate and reset the Prusa bed index',()=>{
  const entries=project.convertProject(project.readProject(source()),1,null,{target:'orca'}).entries;
  const cfg=JSON.parse(decode(entries.get(project.SRC_BBL_PROJECT)));
  Object.assign(cfg,{wipe_tower_x:['35','135'],wipe_tower_y:['42','142'],wipe_tower_rotation_angle:'90'});
  entries.set(project.SRC_BBL_PROJECT,encode(JSON.stringify(cfg)));
  entries.set(project.MODEL_FILE,encode(decode(entries.get(project.MODEL_FILE)).replace('</build>','<item objectid="1"/></build>')));
  const plate=index=>`<plate><model_instance><metadata key="object_id" value="1"/><metadata key="instance_id" value="${index}"/></model_instance></plate>`;
  entries.set(project.SRC_BBL_MODEL,encode(decode(entries.get(project.SRC_BBL_MODEL)).replace('</config>',plate(0)+plate(1)+'</config>')));
  const built=project.convertProject(project.readProject(entries),2,null,{target:'prusa'});
  assert.match(decode(built.entries.get('Metadata/Prusa_Slicer_wipe_tower_information.xml')),/bed_idx="0" position_x="135" position_y="142" rotation_deg="90"/);
});

test('Prusa volume names roundtrip XML escapes once',()=>{
  const entries=source();
  entries.set(project.SRC_PRUSA_MODEL,encode(decode(entries.get(project.SRC_PRUSA_MODEL)).replace('Part 1','Part &amp; one')));
  const built=project.convertProject(project.readProject(entries),1,null,{target:'prusa'});
  assert.equal(project.readProject(built.entries).meta.get('1').parts[0].name,'Part & one');
});

test('reflected components are refused before Prusa baking reverses winding',()=>{
  for(const scale of [[-1,1,1],[-1,-1,1],[-1,-1,-1]]) {
    const native=project.convertProject(project.readProject(source()),1,null,{target:'orca'}).entries;
    const xml=decode(native.get(project.MODEL_FILE));
    native.set(project.MODEL_FILE,encode(xml.replace(/(<component\b[^>]*transform=")[^"]*"/,`$1${scale[0]} 0 0 0 ${scale[1]} 0 0 0 ${scale[2]} 0 0 0"`)));
    const parsed=project.readProject(native);
    assert.doesNotThrow(()=>project.convertProject(parsed,1,null,{target:'orca'}));
    if(scale.reduce((a,b)=>a*b)<0)assert.throws(()=>project.convertProject(parsed,1,null,{target:'prusa'}),/Reflected component/);
    else assert.doesNotThrow(()=>project.convertProject(parsed,1,null,{target:'prusa'}));
    assert.equal(decode(native.get(project.MODEL_FILE)),xml.replace(/(<component\b[^>]*transform=")[^"]*"/,`$1${scale[0]} 0 0 0 ${scale[1]} 0 0 0 ${scale[2]} 0 0 0"`));
  }
});
