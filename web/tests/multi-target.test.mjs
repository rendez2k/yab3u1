// One click, one project per slicer: the session writes each target as it would
// alone, zips them, and returns to the slicer the page is showing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ConvertSession } from '../shared/convertSession.js';
import { readZip } from '../zip.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
class Worker {
  constructor(fail = null) { this.calls = []; this.fail = fail; }
  async load() { return { meta: { kind: 'bambu', title: 'Pumpkin', colors: ['#0080C0', '#FF0000'], types: ['PLA', 'PLA'], warnings: [], plates: [{ id: 1, name: 'Plate 1' }] },
    summary: { triangles: 12, plate: { id: 1, name: 'Plate 1', objects: 1 }, mixtures: [] } }; }
  async convert(plateId, objects, target, mapping, title, options) {
    this.calls.push({ target, layout: options.layout });
    await tick();
    if (target === this.fail) throw new Error('this slicer cannot hold the project');
    return { bytes: new TextEncoder().encode(`project for ${target}`), ms: 1 };
  }
  dispose() {}
}
const file = { name: 'Pumpkin.3mf', arrayBuffer: async () => new ArrayBuffer(8) };
async function session(worker, seen) {
  const blobs = [];
  const s = new ConvertSession(() => worker, { output: (e) => seen.output.push(e), error: (m) => seen.error.push(m) },
    { create: (blob) => { blobs.push(blob); return `blob:${blobs.length}`; }, revoke: () => {} });
  await s.load(file);
  s.bambuRequired = false;
  return { s, blobs };
}

test('writes one project per chosen slicer into a single zip', async () => {
  const worker = new Worker(), seen = { output: [], error: [] };
  const { s, blobs } = await session(worker, seen);
  s.setTarget('snapmaker'); s.setLayout({ copies: 2 });
  const layout = structuredClone(s.layout), rules = structuredClone(s.rules);
  const entry = await s.convertMany(['snapmaker', 'orca', 'prusa', 'orca'], 1);
  assert.deepEqual(worker.calls.map((c) => c.target), ['snapmaker', 'orca', 'prusa']);
  assert.equal(entry.name, 'Pumpkin-3-slicers.zip');
  assert.deepEqual(entry.multi.map((r) => [r.target, r.name]), [['snapmaker', 'Pumpkin-snapmaker.3mf'], ['orca', 'Pumpkin-orca.3mf'], ['prusa', 'Pumpkin-prusa.3mf']]);
  const files = await readZip(new Uint8Array(await blobs.at(-1).arrayBuffer()));
  assert.deepEqual([...files.keys()].sort(), ['Pumpkin-orca.3mf', 'Pumpkin-prusa.3mf', 'Pumpkin-snapmaker.3mf', 'export-report.txt']);
  assert.equal(new TextDecoder().decode(files.get('Pumpkin-prusa.3mf')), 'project for prusa');
  // The page is still on the slicer it was showing, with its own layout and slots.
  assert.equal(s.target, 'snapmaker');
  assert.deepEqual(s.layout, layout); assert.deepEqual(s.rules, rules);
  assert.equal(s.output, entry); assert.equal(seen.output.at(-1), entry);
  assert.equal(s.busy, false); assert.deepEqual(seen.error, []);
});

test('a slicer that cannot be written is skipped with its reason', async () => {
  const worker = new Worker('prusa'), seen = { output: [], error: [] };
  const { s, blobs } = await session(worker, seen);
  const entry = await s.convertMany(['orca', 'prusa'], 1);
  assert.equal(entry.name, 'Pumpkin-1-slicers.zip');
  assert.equal(entry.multi[1].skipped, 'this slicer cannot hold the project');
  const files = await readZip(new Uint8Array(await blobs.at(-1).arrayBuffer()));
  assert.match(new TextDecoder().decode(files.get('export-report.txt')), /SKIPPED prusa: this slicer cannot hold the project/);
});

test('one slicer is not a multi-export, and a single export still works afterwards', async () => {
  const worker = new Worker(), seen = { output: [], error: [] };
  const { s } = await session(worker, seen);
  assert.equal(await s.convertMany(['orca'], 1), null);
  const single = await s.convert('orca', 1);
  assert.equal(single.name, 'Pumpkin-orca.3mf'); assert.ok(single.url); assert.equal(single.multi, undefined);
});

test('Orca-family slicers get the OrcaSlicer project under their own name, written once', async () => {
  const worker = new Worker(), seen = { output: [], error: [] };
  const { s, blobs } = await session(worker, seen);
  const entry = await s.convertMany(['snapmaker', 'creality', 'orca', 'elegoo'], 1);
  assert.deepEqual(worker.calls.map((c) => c.target), ['snapmaker', 'orca']);
  assert.equal(entry.name, 'Pumpkin-4-slicers.zip');
  assert.deepEqual(entry.multi.map((r) => [r.target, r.name, r.sameAs]), [['snapmaker', 'Pumpkin-snapmaker.3mf', undefined], ['creality', 'Pumpkin-creality.3mf', 'orca'], ['orca', 'Pumpkin-orca.3mf', undefined], ['elegoo', 'Pumpkin-elegoo.3mf', 'orca']]);
  const files = await readZip(new Uint8Array(await blobs.at(-1).arrayBuffer()));
  assert.equal(new TextDecoder().decode(files.get('Pumpkin-creality.3mf')), 'project for orca');
  assert.match(new TextDecoder().decode(files.get('export-report.txt')), /creality: Pumpkin-creality\.3mf \(the OrcaSlicer project, for Creality Print\)/);
  assert.equal(s.target, 'snapmaker');
});

test("the measured size leaves out an original kept only for Undo", () => {
  const box = (min, max) => ({ min, max });
  const fake = { state: { bounds: { min: [0, 0, 0], max: [262, 262, 10], size: [262, 262, 10] },
    footprints: [{ objectId: "1", bounds: box([0, 31, 0], [262, 231, 10]) },
                 { objectId: "2", bounds: box([31, 0, 0], [231, 262, 10]) }] },
    layout: { quantities: { 1: 0 } } };
  const print = ConvertSession.prototype.printBounds.call(fake);
  assert.deepEqual(print.size, [200, 262, 10]);
  fake.layout.quantities = {};
  assert.deepEqual(ConvertSession.prototype.printBounds.call(fake).size, [262, 262, 10]);
});
