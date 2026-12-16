import test from 'node:test';
import assert from 'node:assert/strict';
import {readProject, convertProject} from '../shared/project.js';
import {readZip, writeZip} from '../zip.js';

const encode = value => new TextEncoder().encode(value);
const colours = ['#FF8000', '#123456', '#00FF00', '#FF00FF'];

function source(toolColours, filamentColours = colours) {
  return new Map([
    ['3D/3dmodel.model', encode('<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>')],
    ['Metadata/Slic3r_PE.config', encode(`${toolColours === null ? '' : `; extruder_colour = ${toolColours}\n`}; filament_colour = ${filamentColours.join(';')}\n; filament_type = ${filamentColours.map(() => 'PLA').join(';')}\n`)],
  ]);
}

// PrusaSlicer's seam_test_object.3mf has extruder_colour = "" and
// filament_colour = #FF8000. The empty override must not erase the filament.
for (const count of [1, 2, 4]) {
  for (const empty of [null, '', Array(count).fill('""').join(';'), Array(count).fill('').join(';')]) {
    test(`${count} filament colours survive an empty tool palette ${JSON.stringify(empty)}`, async () => {
      const expected = colours.slice(0, count);
      const parsed = readProject(source(empty, expected));
      assert.deepEqual(parsed.colors, expected);
      assert.equal(parsed.paletteSource, 'filament_colour');
      for (const target of ['snapmaker', 'bambu', 'orca', 'prusa']) {
        const result = convertProject(parsed, 1, null, {target});
        assert.deepEqual(result.problems, []);
        const bytes = await writeZip([...result.entries].map(([name, data]) => ({name, data})));
        const reread = readProject(await readZip(bytes));
        assert.deepEqual(reread.colors, expected, target);
      }
    });
  }
}

test('a populated tool palette still takes precedence without compacting empty slots', () => {
  const parsed = readProject(source('#112233;;#445566'));
  assert.deepEqual(parsed.colors, ['#112233', '', '#445566']);
  assert.equal(parsed.paletteSource, 'extruder_colour');
});
