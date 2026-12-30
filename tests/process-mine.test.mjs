// "הטבלה שלי" and "העולם של" (app/process-mine.js; docs/ops.md, section 167): who owns which domains,
// from the step settings (the defaults, with a change from the settings screen on top), who may mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeOf } from '../app/protocol.js';
import { stepsOf, domainsOf, peopleWithSteps, hasMyTable, canMarkStep, ownerWords } from '../app/process-mine.js';
import { DEFAULT_OWNERS } from '../app/process-settings.js';

const v = (me) => ({ me, scope: scopeOf(me), error: null });

test('the domains of each person, from the default owners (in the table\'s order)', () => {
  assert.deepEqual(domainsOf('ilai'), ['setup', 'ops']);
  assert.deepEqual(domainsOf('amit'), ['setup']);
  assert.deepEqual(domainsOf('yariv'), ['edit']);
  assert.deepEqual(domainsOf('ofir'), ['char']);
  assert.deepEqual(domainsOf('lior'), ['scripts', 'shoot']);
  assert.deepEqual(domainsOf('eli'), ['shoot']);
  assert.deepEqual(domainsOf('stav'), ['keep']);
  assert.deepEqual(domainsOf('irit'), ['sales', 'sched', 'edit', 'ops', 'complaints']);
  for (const p of ['anna', 'nadia']) assert.deepEqual(domainsOf(p), ['char', 'setup', 'ops'], p);
  for (const p of ['omer', 'nirel', 'shiel', 'noam', null]) assert.deepEqual(domainsOf(p), [], String(p));
  // Nobody owns the package's own steps.
  for (const p of peopleWithSteps()) assert.equal(p.domains.includes('pkg'), false, p.key);
});

test('a change on the settings screen moves the step, and the domain with it', () => {
  const rows = [{ step: 'scripts.written', owner: 'omer', updated_at: '2026-12-30T10:00:00Z' }, { step: 'complaints', owner: 'irit,ofir,lior', updated_at: '2026-12-30T10:00:00Z' }];
  assert.deepEqual(domainsOf('omer', rows), ['scripts']);
  assert.deepEqual(domainsOf('ofir', rows), ['char', 'complaints']);
  assert.deepEqual(domainsOf('lior', rows), ['scripts', 'shoot', 'complaints']); // zoom and ok are still his
  assert.equal(stepsOf('lior', rows).has('scripts.written'), false);
  assert.equal(hasMyTable(v('omer'), rows), true);
  assert.equal(hasMyTable(v('omer')), false);
  assert.equal(ownerWords('complaints', rows), 'עירית, אופיר, ליאור');
  // An empty owner keeps the default.
  assert.deepEqual(domainsOf('stav', [{ step: 'keep.upgrade', owner: null }]), ['keep']);
});

test('"העולם של": everyone who owns a step, never someone who left, nobody twice', () => {
  const keys = peopleWithSteps().map((p) => p.key);
  assert.deepEqual([...keys].sort(), ['amit', 'anna', 'eli', 'ilai', 'irit', 'lior', 'nadia', 'ofir', 'stav', 'yariv']);
  assert.equal(new Set(keys).size, keys.length);
  const owners = new Set(Object.values(DEFAULT_OWNERS).flatMap((x) => x.split(',')));
  for (const k of keys) assert.ok(owners.has(k), k);
});

test('who may mark: the managers every step, everyone else only their own', () => {
  for (const m of [v(null), v('irit'), v('ofir'), v('lior'), v('nadia'), v('anna')]) {
    assert.equal(canMarkStep(m, 'edit.edited'), true, m.me || 'owner');
    assert.equal(canMarkStep(m, 'pkg.videos'), true, m.me || 'owner');
  }
  assert.equal(canMarkStep(v('ilai'), 'setup.gfx'), true);
  assert.equal(canMarkStep(v('ilai'), 'setup.pages'), false);
  assert.equal(canMarkStep(v('yariv'), 'edit.edited'), true);
  assert.equal(canMarkStep(v('yariv'), 'edit.sent'), false);
  assert.equal(canMarkStep(v('eli'), 'shoot.confirm'), false);
  assert.equal(canMarkStep(v('omer'), 'scripts.written'), false);
  assert.equal(canMarkStep(v('omer'), 'scripts.written', [{ step: 'scripts.written', owner: 'omer' }]), true);
  assert.equal(canMarkStep(null, 'setup.gfx'), false);
  assert.equal(canMarkStep({ me: 'ilai', scope: 'office', error: new Error('x') }, 'setup.gfx'), false);
  assert.equal(hasMyTable(v(null)), false); // the owner is no person: no "הטבלה שלי"
});

test('owner.html: no address, #now or #all opens "טבלת ניהול" for whoever sees it', async () => {
  const { firstOwnerTab, ownerTabFor } = await import('../app/process-mine.js');
  const managers = ['eod', 'work', 'process', 'table', 'shoots', 'content', 'settings', 'archive'];
  for (const h of ['', '#', '#now', '#all', '#nothing']) assert.equal(ownerTabFor(h, managers), 'process', h);
  assert.equal(ownerTabFor('#table', managers), 'table');
  assert.equal(ownerTabFor('#settings', managers), 'settings');
  // Even if a hidden tab were shown, its address does not open it.
  assert.equal(ownerTabFor('#now', ['now', 'process']), 'process');
  assert.equal(firstOwnerTab(['table', 'shoots']), 'table');
  assert.equal(firstOwnerTab([]), 'all');
});
