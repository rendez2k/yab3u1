import test from 'node:test';
import assert from 'node:assert/strict';
import { blendSuggestions, QUICK_SHARES } from '../shared/quickBlend.js';

const reel = (color, extra = {}) => ({ color, type: 'PLA', ...extra });
const brown = reel('#8B5A2B', { name: 'Medium brown' }), black = reel('#000000', { name: 'Black' }), white = reel('#FFFFFF', { name: 'White' }), red = reel('#EC3C3C', { name: 'Red' });

test('a dark brown comes from medium brown with a little black', () => {
  const { blends, single } = blendSuggestions('#684522', [brown, black, white, red]);
  assert.equal(blends.length, 6, 'every pair of four reels');
  assert.deepEqual([blends[0].a, blends[0].b], [1, 2]); assert.ok(blends[0].percent <= 20, `a light touch of black, not ${blends[0].percent}%`);
  assert.ok(blends[0].miss < 6); assert.equal(single.slot, 1); assert.ok(blends[0].miss < single.miss, 'the blend beats the reel alone');
  assert.ok(blends.every((r, i) => !i || r.miss >= blends[i - 1].miss), 'closest first');
  assert.equal(new Set(blends.map(r => `${r.a}-${r.b}`)).size, 6, 'one row per pair of reels');
  // Each row carries the whole range of that pair, and its closest step is the one reported.
  for (const r of blends) { assert.deepEqual(r.ramp.map(step => step.percent), QUICK_SHARES); assert.equal(Math.min(...r.ramp.map(step => step.miss)), r.miss); }
  assert.ok(blends.every(r => QUICK_SHARES.includes(r.percent) && /^#[0-9A-F]{6}$/.test(r.color) && r.model));
});
test('a light brown comes from medium brown with white', () => {
  const { blends } = blendSuggestions('#C68C53', [brown, black, white, red]);
  assert.deepEqual([blends[0].a, blends[0].b], [1, 3]);
});
test('reels that cannot be blended are left out', () => {
  // A different material, a reserved support reel and a duplicate colour make no pairs.
  assert.deepEqual(blendSuggestions('#684522', [brown, reel('#000000', { type: 'PETG' })]).blends, []);
  assert.deepEqual(blendSuggestions('#684522', [brown, reel('#000000', { role: 'support-interface' })]).blends, []);
  assert.deepEqual(blendSuggestions('#684522', [brown, reel('#8B5A2B')]).blends, []);
  assert.equal(blendSuggestions('#684522', [brown, reel('#000000', { role: 'support-interface' })]).single.slot, 1);
  assert.deepEqual(blendSuggestions('nonsense', [brown, black]), { blends: [], single: null });
});
test('a colour a reel already matches is reported as needing no blend', () => {
  const { blends, single } = blendSuggestions('#EC3C3C', [brown, black, white, red]);
  assert.equal(single.slot, 4); assert.equal(single.miss, 0); assert.ok(blends[0].miss > 0);
});
