// The compact design first for the owner (app/ui-preview.js, app/shell-gate.js; 8.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keepUi, compactFor, COMPACT_FIRST } from '../app/ui-preview.js';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('only the owner for now', () => {
  assert.deepEqual(COMPACT_FIRST, ['idan']);
  assert.equal(compactFor('idan'), true);
  for (const p of ['irit', 'ofir', 'lior', 'nadia', 'anna', 'ilai', null, undefined]) assert.equal(compactFor(p), false, String(p));
});

test('the owner: kept under his account, drawn again once', () => {
  const s = store();
  assert.equal(keepUi('idan', 'u1', { storage: s, drawn: false }), true);
  assert.deepEqual(JSON.parse(s.getItem('astrateg.ui')), { uid: 'u1' });
  assert.equal(keepUi('idan', 'u1', { storage: s, drawn: true }), false, 'no loop');
});

test('anyone else: nothing kept, the page as it was', () => {
  const s = store({ 'astrateg.ui': JSON.stringify({ uid: 'u1' }) });
  assert.equal(keepUi('irit', 'u2', { storage: s, drawn: false }), false);
  assert.equal(s.getItem('astrateg.ui'), null);
  assert.equal(keepUi('irit', 'u2', { storage: s, drawn: true }), true, 'a compact page for someone else is drawn again');
});

test('a device choice wins, no reload; no account, nothing', () => {
  const s = store({ 'astrateg.ui.force': 'classic' });
  assert.equal(keepUi('idan', 'u1', { storage: s, drawn: false }), false);
  assert.equal(keepUi('idan', null, { storage: store(), drawn: false }), false);
});

test('the gate sets the class before the first paint, for the kept account only', () => {
  const gate = readFileSync(new URL('../app/shell-gate.js', import.meta.url), 'utf8');
  assert.match(gate, /ui\.uid === uid\)\) root\.classList\.add\('ui-compact'\)/);
  assert.ok(gate.indexOf("'astrateg.ui'") < gate.indexOf('if (!shell) return;'), 'before the early return');
});
