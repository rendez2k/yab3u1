import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceTags } from '../shared/sourceTags.js';

const by = (tags, id) => tags.find(t => t.id === id);
test('a support-free file says so, without raising an alert', () => {
  const tags = sourceTags({ settings: { enable_support: '0', support_type: 'tree(auto)', layer_height: '0.2', brim_type: 'auto_brim', brim_width: '5', raft_layers: '0', sparse_infill_density: '15%', wall_loops: '3', ironing_type: 'no ironing', fuzzy_skin: 'none' }, printer: 'Bambu Lab P1S 0.4 nozzle' });
  assert.deepEqual(tags.map(t => t.label), ['No supports', '0.2 mm layers', '15% infill', '3 walls', 'Made for Bambu Lab P1S']);
  assert.ok(tags.every(t => t.tone === 'info' && t.detail));
});
test('things the print relies on are alerts', () => {
  const tags = sourceTags({ settings: { enable_support: '1', support_type: 'tree(auto)', raft_layers: '2', brim_type: 'outer_only', brim_width: '8', ironing_type: 'top', fuzzy_skin: 'external' }, customLayerActions: true, negativeVolumes: true, objectSettings: [{}, {}] });
  assert.equal(by(tags, 'supports').label, 'Supports on · tree');
  assert.equal(by(tags, 'raft').label, 'Raft · 2 layers'); assert.equal(by(tags, 'brim').label, 'Brim · 8 mm');
  for (const id of ['supports', 'raft', 'brim', 'ironing', 'fuzzy', 'pauses', 'cutouts']) assert.equal(by(tags, id).tone, 'alert', id);
  assert.equal(by(tags, 'objects').label, '2 objects with own settings');
});
test('painted supports win over the switch, and Prusa files are read too', () => {
  assert.equal(by(sourceTags({ settings: { enable_support: '0' }, supportsPainted: true }), 'supports').label, 'Painted supports');
  assert.equal(by(sourceTags({ settings: { support_material: '1', fill_density: '20%', perimeters: '2' } }), 'supports').label, 'Supports on');
  const prusa = sourceTags({ settings: { support_material: '0', fill_density: '20%', perimeters: '1' } });
  assert.deepEqual(prusa.map(t => t.label), ['No supports', '20% infill', '1 wall']);
});
test('a logo coloured by a modifier is flagged, and the note says how the preview draws it', () => {
  const tag = by(sourceTags({ settings: {}, filamentModifiers: 1 }), 'modifier');
  assert.equal(tag.label, 'Colour set by a modifier'); assert.notEqual(tag.tone, 'alert'); assert.match(tag.detail, /preview shows it face by face/);
  assert.equal(by(sourceTags({ settings: {}, filamentModifiers: 0 }), 'modifier'), undefined);
});
test('a file that states nothing gives no tags', () => {
  assert.deepEqual(sourceTags(), []); assert.deepEqual(sourceTags({ settings: {} }), []); assert.deepEqual(sourceTags({ settings: null }), []);
});
