import test from 'node:test';
import assert from 'node:assert/strict';
import * as project from '../shared/project.js';

// A two-colour logo done the slicer's way: the body is one part, and a second
// "modifier" volume names another filament for the region it overlaps.
const enc = new TextEncoder(), dec = new TextDecoder();
const cube = (id, x0, size) => {
  const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(p => p.map((c, i) => (i === 0 ? x0 : 0) + c * size));
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return `<object id="${id}" type="model"><mesh><vertices>${v.map(p => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`).join('')}</vertices><triangles>${f.map(t => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh></object>`;
};
function fixture(modifier) {
  const ns = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"';
  return new Map([
    ['3D/3dmodel.model', enc.encode(`<?xml version="1.0"?><model unit="millimeter" ${ns}><metadata name="Application">BambuStudio-02.09.01.70</metadata><resources><object id="3" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/><component p:path="/3D/Objects/object_1.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources><build><item objectid="3" transform="1 0 0 0 1 0 0 0 1 100 100 0" printable="1"/></build></model>`)],
    ['3D/Objects/object_1.model', enc.encode(`<?xml version="1.0"?><model unit="millimeter" ${ns}><resources>${cube(1, 0, 20)}${cube(2, 5, 4)}</resources><build/></model>`)],
    ['Metadata/model_settings.config', enc.encode(`<?xml version="1.0"?><config><object id="3"><metadata key="name" value="Box"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="Body"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/></part><part id="2" subtype="modifier_part"><metadata key="name" value="Logo"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>${modifier}</part></object><plate><metadata key="plater_id" value="1"/><model_instance><metadata key="object_id" value="3"/><metadata key="instance_id" value="0"/></model_instance></plate></config>`)],
    ['Metadata/project_settings.config', enc.encode(JSON.stringify({ filament_colour: ['#FFFFFF', '#FF6A13', '#000000'], filament_type: ['PLA', 'PLA', 'PLA'], printer_settings_id: 'Bambu Lab P1S 0.4 nozzle', layer_height: '0.2', enable_support: '0' }))],
  ]);
}
const open = modifier => project.readProject(fixture(modifier), { allowNegative: true, allowModifiers: true });
const logo = entries => /<part id="2" subtype="modifier_part">([\s\S]*?)<\/part>/.exec(dec.decode(entries.get('Metadata/model_settings.config')))[1];

test('a modifier that names a filament opens, and that filament counts as used', () => {
  const parsed = open('<metadata key="extruder" value="2"/>'), plate = parsed.plates[0].id;
  assert.match(parsed.warnings.join(' '), /changes the filament of the part of the model it overlaps/);
  assert.deepEqual(project.analyse(parsed, plate, null).used, [1, 2]);
  const usage = project.conversionUsage(parsed);
  assert.deepEqual(usage.kept, [1, 2]); assert.deepEqual(usage.unused, [3]);
  // The modifier adds a colour, not printed geometry.
  assert.equal(project.summary(parsed, plate).triangles, 12);
});
test('the filament is exported on the modifier and follows the colour mapping', () => {
  const parsed = open('<metadata key="extruder" value="2"/>'), plate = parsed.plates[0].id, ids = parsed.plates[0].objectIds.map(String);
  for (const target of ['snapmaker', 'bambu', 'orca']) {
    const built = project.convertProject(parsed, plate, ids, { target });
    assert.deepEqual(built.problems, [], target); assert.match(logo(built.entries), /key="extruder" value="2"/, target);
  }
  const swapped = project.convertProject(parsed, plate, ids, { target: 'snapmaker', mapping: { 1: 2, 2: 1 } });
  assert.match(logo(swapped.entries), /key="extruder" value="1"/);
});
test('a modifier without a filament stays without one, and its reviewed settings are kept', () => {
  const parsed = open('<metadata key="wall_loops" value="1"/><metadata key="sparse_infill_density" value="45%"/><metadata key="sparse_infill_pattern" value="honeycomb"/><metadata key="sparse_infill_anchor" value="400%"/><metadata key="sparse_infill_anchor_max" value="20"/><metadata key="infill_wall_overlap" value="50%"/>');
  assert.deepEqual(project.analyse(parsed, parsed.plates[0].id, null).used, [1]);
  const built = project.convertProject(parsed, parsed.plates[0].id, parsed.plates[0].objectIds.map(String), { target: 'snapmaker' }), text = logo(built.entries);
  assert.doesNotMatch(text, /key="extruder"/);
  for (const key of ['wall_loops', 'sparse_infill_density', 'sparse_infill_pattern', 'sparse_infill_anchor', 'sparse_infill_anchor_max', 'infill_wall_overlap']) assert.match(text, new RegExp(`key="${key}"`), key);
});
test('settings that have not been reviewed are still refused, by name', () => {
  assert.throws(() => open('<metadata key="outer_wall_speed" value="20"/>'), /settings modifier with outer_wall_speed=20/);
  assert.throws(() => open('<metadata key="sparse_infill_pattern" value="grid; rm"/>'), /sparse_infill_pattern/);
  assert.throws(() => open('<metadata key="extruder" value="x"/>'), /filament override that is not a filament number/);
  // A filament the file does not have is caught at export, not silently dropped.
  const parsed = open('<metadata key="extruder" value="9"/>');
  assert.throws(() => project.convertProject(parsed, parsed.plates[0].id, parsed.plates[0].objectIds.map(String), { target: 'snapmaker' }), /filament 9/);
});
test('the preview shows the modifier\'s colour on the faces it covers', async () => {
  // A finely divided body wall, with a slab modifier over the middle of it.
  const n = 10, size = 20, vs = [], ts = [];
  for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) vs.push([0, i * size / n, j * size / n]);
  for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const a = j * (n + 1) + i; ts.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
  const wall = `<object id="1" type="model"><mesh><vertices>${vs.map(p => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`).join('')}</vertices><triangles>${ts.map(t => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh></object>`;
  const box = (id, lo, hi) => cube(id, 0, 1).replace(/<vertex x="([\d.-]+)" y="([\d.-]+)" z="([\d.-]+)"\/>/g, (_, x, y, z) => `<vertex x="${lo[0] + x * (hi[0] - lo[0])}" y="${lo[1] + y * (hi[1] - lo[1])}" z="${lo[2] + z * (hi[2] - lo[2])}"/>`);
  const entries = fixture('<metadata key="extruder" value="2"/>');
  const ns = /<model [^>]*>/.exec(dec.decode(entries.get('3D/Objects/object_1.model')))[0];
  const withLogo = slab => { entries.set('3D/Objects/object_1.model', enc.encode(`<?xml version="1.0"?>${ns}<resources>${wall}${slab}</resources><build/></model>`)); return project.readProject(new Map(entries), { allowNegative: true, allowModifiers: true }); };
  const counts = async parsed => { const soup = await project.previewSoup(parsed, parsed.plates[0].id, parsed.plates[0].objectIds.map(String), ['#FFFFFF', '#FF6A13', '#000000'], null, 100000); const by = {}; for (const state of soup.states || soup.state || []) by[state] = (by[state] || 0) + 1; return { by, soup }; };
  const { by, soup } = await counts(withLogo(box(2, [-0.1, 4, 6], [2, 16, 14])));
  assert.ok(soup, 'a preview is produced');
  // 6 columns by 4 rows of squares lie wholly inside the slab: 48 triangles of 200.
  assert.equal(by[2], 48); assert.equal(by[1], 152);
  // A modifier that misses the model changes nothing.
  assert.equal((await counts(withLogo(box(2, [5, 4, 6], [7, 16, 14])))).by[2], undefined);
});
