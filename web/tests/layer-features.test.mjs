import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {readZip} from '../zip.js';
import {readProject,convertProject,conversionUsage,SRC_BBL_PROJECT} from '../shared/project.js';
import {parseLayerActions,parseLayerRanges,planLayerRanges,BBL_LAYER_ACTIONS,BBL_LAYER_RANGES,PRUSA_LAYER_ACTIONS,PRUSA_LAYER_RANGES} from '../shared/layerFeatures.js';
const enc=new TextEncoder(),dec=new TextDecoder();
const mesh=(id)=>`<object id="${id}" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/><vertex x="0" y="0" z="10"/></vertices><triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="1" v2="2" v3="3"/><triangle v1="2" v2="0" v3="3"/></triangles></mesh></object>`;
const ACTIONS='<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n'
 +'<layer top_z="2.4" type="0" extruder="1" color="#FF0000" extra="" gcode=""/>\n'
 +'<layer top_z="4" type="1" extruder="1" color="" extra="Insert &quot;magnets&quot;" gcode="M400 U1"/>\n'
 +'<layer top_z="6.2" type="2" extruder="3" color="#00FF00" extra="" gcode="tool_change"/>\n'
 +'<layer top_z="8" type="4" extruder="1" color="" extra="M106 S255" gcode="M106 S255"/>\n'
 +'<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n';
// Object 7 is the second build item, so Bambu numbers it 2.
const RANGES='<?xml version="1.0" encoding="utf-8"?>\n<objects>\n <object id="2">\n  <range min_z="1" max_z="3.5">\n   <option opt_key="extruder">3</option>\n   <option opt_key="layer_height">0.12</option>\n   <option opt_key="wall_loops">4</option>\n  </range>\n </object>\n</objects>\n';
function bambu(extra=[]){return readProject(new Map([
 ['3D/3dmodel.model',enc.encode(`<model unit="millimeter"><resources>${mesh(5)}${mesh(7)}</resources><build><item objectid="5" transform="1 0 0 0 1 0 0 0 1 40 40 0"/><item objectid="7" transform="1 0 0 0 1 0 0 0 1 80 40 0"/></build></model>`)],
 ['Metadata/model_settings.config',enc.encode('<config><object id="5"><metadata key="extruder" value="2"/></object><object id="7"><metadata key="extruder" value="2"/></object></config>')],
 [SRC_BBL_PROJECT,enc.encode(JSON.stringify({filament_colour:['#FFFFFF','#000000','#00FF00','#0000FF'],filament_type:['PLA','PLA','PLA','PLA'],nozzle_diameter:['0.4'],layer_height:'0.2'}))],
 ...extra]));}

test('reads Bambu layer actions and height ranges',()=>{
 const plates=parseLayerActions(ACTIONS);
 assert.deepEqual([...plates.keys()],[1]);
 assert.equal(plates.get(1).mode,'MultiAsSingle');
 assert.deepEqual(plates.get(1).items.map(i=>[i.z,i.type,i.extruder]),[[2.4,0,1],[4,1,1],[6.2,2,3],[8,4,1]]);
 assert.equal(plates.get(1).items[1].extra,'Insert "magnets"');
 const ranges=parseLayerRanges(RANGES);
 assert.deepEqual(ranges.get(2),[{min:1,max:3.5,options:{extruder:'3',layer_height:'0.12',wall_loops:'4'}}]);
});

test('reads PrusaSlicer layer actions, including the pre-2.3 form',()=>{
 const plates=parseLayerActions('<custom_gcodes_per_print_z><code print_z="1.2" type="0" extruder="1" color="#112233" extra="" gcode="M600"/><code print_z="3" extruder="1" color="note" gcode="M601"/><mode value="SingleExtruder"/></custom_gcodes_per_print_z>');
 assert.deepEqual(plates.get(1).items.map(i=>[i.z,i.type,i.extra]),[[1.2,0,''],[3,1,'note']]);
});

test('a filament named only by a layer feature counts as used',()=>{
 assert.deepEqual(conversionUsage(bambu()).kept,[1,2]);
 const usage=conversionUsage(bambu([[BBL_LAYER_ACTIONS,enc.encode(ACTIONS)]]));
 assert.deepEqual(usage.kept,[1,2,3]); assert.equal(usage.uncertain,false);
});

for(const target of ['snapmaker','orca','bambu']) test(`carries layer actions and ranges to ${target}`,()=>{
 const source=bambu([[BBL_LAYER_ACTIONS,enc.encode(ACTIONS)],[BBL_LAYER_RANGES,enc.encode(RANGES)]]);
 const result=convertProject(source,1,null,{target,nativeProject:true});
 assert.deepEqual(result.problems,[]);
 // On the U1 the filament swap takes a free tool instead of pausing the print.
 const swapped=target==='snapmaker';
 assert.deepEqual({c:result.layers.colourChanges,p:result.layers.pauses,t:result.layers.toolChanges,r:result.layers.ranges},{c:swapped?0:1,p:1,t:swapped?2:1,r:1});
 assert.match(result.layers.notes.join(' '),/1 custom G-code entry was left out/);
 const again=readProject(result.entries);
 const plate=again.layerFeatures.actions.get(1);
 assert.equal(plate.mode,'MultiAsSingle');
 assert.deepEqual(plate.items.map(i=>[i.z,i.type]),[[2.4,swapped?2:0],[4,1],[6.2,2]]);
 // The tool change and the range follow the filament wherever the mapping put it.
 const green=result.mapping[3];
 assert.ok(green>=1);
 assert.equal(plate.items[2].extruder,green);
 if(swapped){assert.notEqual(plate.items[0].extruder,green);assert.notEqual(plate.items[0].extruder,result.mapping[2]);}
 else assert.equal(plate.items[0].extruder,result.mapping[1]);
 assert.equal(plate.items[1].extra,'Insert "magnets"');
 const ranged=[...again.layerFeatures.ranges.entries()];
 assert.equal(ranged.length,1);
 // Still the second object on the plate.
 assert.equal(ranged[0][0],again.items[1].objectid);
 assert.deepEqual(ranged[0][1],[{min:1,max:3.5,options:{extruder:String(green),layer_height:'0.12',wall_loops:'4'}}]);
});

test('PrusaSlicer output translates height-range wall settings into its own files',()=>{
 const source=bambu([[BBL_LAYER_ACTIONS,enc.encode(ACTIONS)],[BBL_LAYER_RANGES,enc.encode(RANGES)]]);
 const result=convertProject(source,1,null,{target:'prusa'});
 assert.deepEqual(result.problems,[]);
 assert.ok(!result.entries.has(BBL_LAYER_ACTIONS)&&!result.entries.has(BBL_LAYER_RANGES));
 const actions=dec.decode(result.entries.get(PRUSA_LAYER_ACTIONS));
 assert.match(actions,/<custom_gcodes_per_print_z>/);
 assert.match(actions,/<code print_z="2.4" type="0" extruder="\d+" color="#FF0000" extra="" gcode="M600"\/>/);
 const ranges=parseLayerRanges(dec.decode(result.entries.get(PRUSA_LAYER_RANGES)));
 assert.deepEqual(Object.keys([...ranges.values()][0][0].options).sort(),['extruder','layer_height','perimeters']);
 assert.equal([...ranges.values()][0][0].options.perimeters,'4');
 assert.doesNotMatch(result.layers.notes.join(' '),/wall_loops/);
});

test('cross-family height ranges retain reviewed shell and infill overrides both ways',()=>{
 const native={wall_loops:'4',top_shell_layers:'6',bottom_shell_layers:'5',sparse_infill_density:'45%',
   sparse_infill_pattern:'grid',top_surface_pattern:'monotonicline',bottom_surface_pattern:'rectilinear',
   sparse_infill_anchor:'3',sparse_infill_anchor_max:'8',infill_wall_overlap:'18%'};
 const prusa={perimeters:'4',top_solid_layers:'6',bottom_solid_layers:'5',fill_density:'45%',
   fill_pattern:'grid',top_fill_pattern:'monotoniclines',bottom_fill_pattern:'rectilinear',
   infill_anchor:'3',infill_anchor_max:'8',infill_overlap:'18%'};
 const range=options=>[{min:2,max:8,options:{layer_height:'0.2',extruder:'2',...options}}];
 const forward=planLayerRanges(range(native),{sourceKind:'bambu',target:'prusa',mapping:{2:3}});
 assert.deepEqual(forward,{ranges:range(prusa).map(r=>({...r,options:{...r.options,extruder:'3'}})),left:[]});
 for(const target of ['bambu','orca','snapmaker']) {
   const back=planLayerRanges(range(prusa),{sourceKind:'prusa',target});
   const expected={...native};
   if(target!=='bambu'){expected.infill_anchor=expected.sparse_infill_anchor;delete expected.sparse_infill_anchor;
     expected.infill_anchor_max=expected.sparse_infill_anchor_max;delete expected.sparse_infill_anchor_max;}
   assert.deepEqual(back,{ranges:range(expected),left:[]});
 }
});

test('unsupported range settings remain reported and incompatible reviewed values refuse export',()=>{
 const run=(options,sourceKind='bambu',target='prusa')=>planLayerRanges([{min:1,max:2,options}],{sourceKind,target});
 assert.deepEqual(run({wall_loops:'4',unknown_option:'x'}),{ranges:[{min:1,max:2,options:{perimeters:'4',extruder:'0'}}],left:['unknown_option']});
 for(const options of [{wall_loops:'-1'},{wall_loops:'1.5'},{sparse_infill_density:'101%'},
   {sparse_infill_pattern:'crosshatch'},{sparse_infill_density:'20%',skin_infill_density:'40%'},
   {wall_loops:'3',perimeters:'4'}]) assert.throws(()=>run(options),/range|Conflicting|cannot preserve/);
 assert.throws(()=>run({infill_overlap:'0.2'},'prusa','orca'),/absolute Prusa infill overlap/);
 assert.deepEqual(run({custom_source_value:'kept'},'orca','bambu').ranges[0].options,{custom_source_value:'kept',extruder:'0'});
});

test('range translation does not mutate the source across repeated target choices',()=>{
 for(let count=0;count<=24;count++)for(const density of ['0%','12.5%','100%']) {
   const original=[{min:1,max:3,options:{perimeters:String(count),fill_density:density}}];
   const before=structuredClone(original);
   for(const target of ['orca','bambu','snapmaker']) {
     const native=planLayerRanges(original,{sourceKind:'prusa',target});
     const back=planLayerRanges(native.ranges,{sourceKind:target,target:'prusa'});
     assert.deepEqual(back.ranges[0].options,{...original[0].options,extruder:'0'});
     assert.deepEqual(original,before);
   }
 }
});

test('the actual cube band survives Prusa conversion and each native return',async()=>{
 const bytes=await readFile(new URL('../../tests/fixtures/height-range-settings/cube-with-band.3mf',import.meta.url));
 const open=entries=>readProject(entries,{allowNegative:true,allowModifiers:true,allowSupportControls:true});
 const source=open(await readZip(bytes));
 const prusa=convertProject(source,1,null,{target:'prusa'});
 assert.equal([...open(prusa.entries).layerFeatures.ranges.values()][0][0].options.perimeters,'6');
 for(const target of ['bambu','orca','snapmaker']) {
   const built=convertProject(open(prusa.entries),1,null,{target});
   assert.deepEqual(built.problems,[]);
   const ranges=[...open(built.entries).layerFeatures.ranges.values()];
   assert.equal(ranges.length,1);
   assert.deepEqual(ranges[0],[{min:2,max:8,options:{wall_loops:'6',sparse_infill_density:'65%',sparse_infill_pattern:'grid',extruder:'0',layer_height:'0.2'}}]);
 }
});

test('a project without layer features gets no layer files',()=>{
 const result=convertProject(bambu(),1,null,{target:'snapmaker'});
 assert.deepEqual(result.layers,{colourChanges:0,pauses:0,toolChanges:0,swapsAsTools:0,ranges:0,notes:[]});
 for(const name of [BBL_LAYER_ACTIONS,BBL_LAYER_RANGES,PRUSA_LAYER_ACTIONS,PRUSA_LAYER_RANGES])assert.ok(!result.entries.has(name));
});

// A single-filament PrusaSlicer print with two filament swaps and a swap back.
function prusaSwaps(codes='<code print_z="2" type="0" extruder="1" color="#FF0000" extra="" gcode="M600"/><code print_z="4" type="0" extruder="1" color="#0000FF" extra="" gcode="M600"/><code print_z="6" type="0" extruder="1" color="#FFFFFF" extra="" gcode="M600"/>'){return readProject(new Map([
 ['3D/3dmodel.model',enc.encode(`<model unit="millimeter"><resources>${mesh(1)}</resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 40 40 0"/></build></model>`)],
 ['Metadata/Slic3r_PE_model.config',enc.encode('<config><object id="1" instances_count="1"><metadata type="object" key="name" value="Sign"/><volume firstid="0" lastid="3"><metadata type="volume" key="name" value="Sign"/></volume></object></config>')],
 ['Metadata/Slic3r_PE.config',enc.encode('; filament_colour = #FFFFFF\n; filament_type = PLA\n; layer_height = 0.2\n')],
 [PRUSA_LAYER_ACTIONS,enc.encode(`<custom_gcodes_per_print_z>${codes}<mode value="SingleExtruder"/></custom_gcodes_per_print_z>`)]]));}

test('on the U1 a filament swap becomes a tool change into a free slot',()=>{
 const result=convertProject(prusaSwaps(),1,null,{target:'snapmaker'});
 assert.deepEqual(result.problems,[]);
 assert.equal(result.layers.swapsAsTools,3); assert.equal(result.layers.colourChanges,0);
 const config=JSON.parse(dec.decode(result.entries.get(SRC_BBL_PROJECT)));
 assert.deepEqual(config.filament_colour.map(c=>c.slice(0,7).toUpperCase()),['#FFFFFF','#FF0000','#0000FF']);
 const plate=readProject(result.entries).layerFeatures.actions.get(1);
 assert.equal(plate.mode,'MultiAsSingle');
 // Red and blue take slots 2 and 3; the swap back to white returns to slot 1.
 assert.deepEqual(plate.items.map(i=>[i.z,i.type,i.extruder]),[[2,2,2],[4,2,3],[6,2,1]]);
 assert.deepEqual(result.layers.swapSlots,[{color:'#FF0000',slot:2},{color:'#0000FF',slot:3},{color:'#FFFFFF',slot:1}]);
});

test('swaps stay as pauses when there are more colours than tools, when asked, or for other slicers',()=>{
 const many='#FF0000,#00FF00,#0000FF,#FFFF00'.split(',').map((c,i)=>`<code print_z="${i+1}" type="0" extruder="1" color="${c}" extra="" gcode="M600"/>`).join('');
 for(const [source,options] of [[prusaSwaps(many),{target:'snapmaker'}],[prusaSwaps(),{target:'snapmaker',swapsToTools:false}],[prusaSwaps(),{target:'orca'}]]){
  const result=convertProject(source,1,null,options);
  assert.deepEqual(result.problems,[]);
  assert.equal(result.layers.swapsAsTools,0); assert.ok(result.layers.colourChanges>=3);
  assert.equal(JSON.parse(dec.decode(result.entries.get(SRC_BBL_PROJECT))).filament_colour.length,1);
 }
});
