// Plain STL files open as a one-colour project.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readStl, weld, stlToProject, projectFileFor, isStl, StlError, STL_COLOUR } from '../shared/stlImport.js';
import { readZip } from '../zip.js';
import * as project from '../shared/project.js';

// A 10 x 20 x 30 mm box away from the origin, as 12 triangles.
function box() {
  const c = (x, y, z) => [5 + x * 10, -7 + y * 20, 2 + z * 30];
  const quads = [[[0,0,0],[0,1,0],[1,1,0],[1,0,0]], [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
    [[0,1,0],[0,1,1],[1,1,1],[1,1,0]], [[0,0,0],[0,0,1],[0,1,1],[0,1,0]], [[1,0,0],[1,1,0],[1,1,1],[1,0,1]]];
  return quads.flatMap(([p, q, r, s]) => [[p, q, r], [p, r, s]]).map(tri => tri.map(v => c(...v)));
}
function binary(triangles, header = 'made for a test') {
  const data = new Uint8Array(84 + triangles.length * 50), view = new DataView(data.buffer);
  data.set(new TextEncoder().encode(header).slice(0, 80));
  view.setUint32(80, triangles.length, true);
  triangles.forEach((tri, i) => tri.flat().forEach((n, k) => view.setFloat32(84 + i * 50 + 12 + k * 4, n, true)));
  return data;
}
const ascii = triangles => new TextEncoder().encode(`solid box\n${triangles.map(tri => `facet normal 0 0 0\n outer loop\n${tri.map(v => `  vertex ${v.join(' ')}`).join('\n')}\n endloop\nendfacet`).join('\n')}\nendsolid box\n`);

test('binary and text STL give the same triangles', () => {
  const a = readStl(binary(box())), b = readStl(ascii(box()));
  assert.equal(a.length, 12 * 9);
  assert.deepEqual([...a], [...b]);
  // A binary file may start with the word "solid" as well.
  assert.equal(readStl(binary(box(), 'solid but binary')).length, 12 * 9);
});

test('repeated corners are joined and flat triangles are dropped', () => {
  const tris = box(); tris.push([[5, -7, 2], [5, -7, 2], [15, -7, 2]]);
  const mesh = weld(readStl(binary(tris)));
  assert.equal(mesh.points.length / 3, 8);
  assert.equal(mesh.faces.length / 3, 12);
  assert.equal(mesh.dropped, 1);
});

test('an STL opens as a one-colour project that converts', async () => {
  const made = await stlToProject(binary(box()), 'Box & "lid"');
  assert.deepEqual(made.size.map(n => Math.round(n)), [10, 20, 30]);
  const parsed = project.readProject(await readZip(made.bytes));
  const report = project.analyse(parsed, 1, null);
  assert.equal(report.counts.triangles, 12);
  assert.deepEqual(report.objects[0].colours.map(c => [c.extruder, c.color]), [[1, STL_COLOUR]]);
  // It rests on the plate, wherever the STL put it.
  const bounds = project.selectionBounds(parsed, 1, null);
  assert.ok(Math.abs(bounds.min[2]) < 1e-6);
  assert.deepEqual(bounds.max.map((n, i) => Math.round(n - bounds.min[i])), [10, 20, 30]);
  assert.deepEqual(project.convertProject(parsed, 1, null, { target: 'snapmaker', mapping: {}, title: 'Box' }).problems, []);
});

test('only STL files are converted, and a broken one says why', async () => {
  const other = new File([new Uint8Array(4)], 'model.3mf');
  assert.equal(await projectFileFor(other), other);
  assert.ok(isStl({ name: 'Egg.STL' }));
  const file = await projectFileFor(new File([binary(box())], 'Egg.STL'));
  assert.equal(file.name, 'Egg.3mf');
  assert.equal(file.yab3dDisplayName, 'Egg');
  assert.throws(() => readStl(new Uint8Array(200)), StlError);
  assert.throws(() => weld(readStl(binary([]))), /no triangles/);
  assert.throws(() => readStl(new TextEncoder().encode('solid x\nvertex 1 2 3\nvertex 1 2 3\nendsolid')), /middle of a triangle/);
});
