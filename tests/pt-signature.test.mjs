// The management table's refresh draws nothing when the data did not change (app/pt-signature.js; docs/ops.md, section 170).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signature, hourKey, dataSignature } from '../app/pt-signature.js';

const base = () => ({
  clients: [{ id: 'c1', business: 'עסק' }], marks: [{ id: 1, client_id: 'c1', step: 'char.done', state: 'done' }],
  contracts: new Map([['c1', { videos: 8 }]]), work: { posted: { c1: 2 } },
});
const NOW = new Date('2026-12-30T10:15:00+02:00');

test('the same rows give the same signature; a new copy of them too', () => {
  assert.equal(dataSignature(base(), [], NOW), dataSignature(base(), [], NOW));
  assert.equal(signature({ a: [1, 2] }), signature(JSON.parse('{"a":[1,2]}')));
});
test('one changed mark, a new row, a Map entry or a setting changes it', () => {
  const s = dataSignature(base(), [], NOW);
  const a = base(); a.marks[0].state = 'stuck';
  const b = base(); b.marks.push({ id: 2 });
  const c = base(); c.contracts.set('c1', { videos: 9 });
  assert.notEqual(dataSignature(a, [], NOW), s);
  assert.notEqual(dataSignature(b, [], NOW), s);
  assert.notEqual(dataSignature(c, [], NOW), s);
  assert.notEqual(dataSignature(base(), [{ step: 'char.done', owner: 'ofir' }], NOW), s);
});
test('within the hour the same; the next hour (late days move) different', () => {
  const s = dataSignature(base(), [], NOW);
  assert.equal(dataSignature(base(), [], new Date('2026-12-30T10:59:59+02:00')), s);
  assert.notEqual(dataSignature(base(), [], new Date('2026-12-30T11:00:00+02:00')), s);
  assert.equal(hourKey(new Date('2026-12-30T22:30:00Z')), '2026-12-31T00');
});
test('no collision on near strings', () => {
  const seen = new Set();
  for (let i = 0; i < 5000; i += 1) seen.add(signature({ n: i, t: `x${i}` }));
  assert.equal(seen.size, 5000);
});
