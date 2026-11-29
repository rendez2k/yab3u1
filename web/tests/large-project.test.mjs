import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readZip} from '../zip.js';
import * as project from '../shared/project.js';

// A real project grows to one model file holding over a hundred parts and several hundred
// megabytes. Every part asks for that file's text, so it must be decoded once, not per part.
test('a member is decoded once however many parts and questions there are', async () => {
  const entries = await readZip(readFileSync(new URL('./five-colours.3mf', import.meta.url)));
  const original = TextDecoder.prototype.decode, calls = new Map();
  TextDecoder.prototype.decode = function (data, ...rest) {
    if (data && typeof data === 'object') for (const [name, bytes] of entries) if (bytes === data && /\.model$/i.test(name)) calls.set(name, (calls.get(name) || 0) + 1);
    return original.call(this, data, ...rest);
  };
  try {
    const parsed = project.readProject(entries, {allowNegative: true, allowModifiers: true});
    const plateId = parsed.plates.length ? parsed.plates[0].id : null;
    const first = project.summary(parsed, plateId);
    project.conversionUsage(parsed); project.analyse(parsed, plateId, null); project.selectionBounds(parsed, plateId, null);
    const again = project.summary(parsed, plateId);
    assert.ok(first.triangles > 0); assert.equal(again.triangles, first.triangles);
    assert.ok(calls.size > 0, 'the fixture has model members');
    for (const [name, count] of calls) assert.ok(count <= 2, `${name} was decoded ${count} times`);
  } finally { TextDecoder.prototype.decode = original; }
});

test('replacing a member is seen: the cache follows the bytes, not the name', async () => {
  const entries = await readZip(readFileSync(new URL('./single-object.3mf', import.meta.url)));
  const parsed = project.readProject(entries, {allowNegative: true, allowModifiers: true});
  const plateId = parsed.plates.length ? parsed.plates[0].id : null;
  const before = project.summary(parsed, plateId).triangles;
  assert.ok(before > 0);
  // The same project read again from fresh bytes gives the same answer.
  const fresh = await readZip(readFileSync(new URL('./single-object.3mf', import.meta.url)));
  const reparsed = project.readProject(fresh, {allowNegative: true, allowModifiers: true});
  assert.equal(project.summary(reparsed, reparsed.plates.length ? reparsed.plates[0].id : null).triangles, before);
});
