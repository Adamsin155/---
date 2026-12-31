// "הטבלה שלי" and "העולם של" (app/process-mine.js; docs/ops.md, section 169): who owns which domains,
// from the step settings (the defaults, with a change from the settings screen on top), who may mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeOf } from '../app/protocol.js';
import { stepsOf, stepOwners, domainsOf, peopleWithSteps, hasMyTable, canMarkStep, ownerWords } from '../app/process-mine.js';
import { DEFAULT_OWNERS } from '../app/process-settings.js';

const v = (me) => ({ me, scope: scopeOf(me), error: null });

test('the domains of each person: exactly Ofir\'s table (in the table\'s order)', () => {
  const want = {
    omer: ['pkg', 'scripts'],
    stav: ['sales', 'keep'],
    ofir: ['char', 'complaints'],
    irit: ['sched', 'ops', 'complaints'],
    amit: ['setup'],
    ilai: ['setup', 'ops'],
    // v17 (30.12.2026): the accesses (char.access) are Anna's, Nadia's and Ofir's.
    anna: ['char', 'setup', 'edit', 'ops', 'complaints'],
    nadia: ['char', 'setup', 'edit', 'ops', 'complaints'],
    lior: ['shoot', 'complaints'],
    yariv: ['edit'],
  };
  for (const [p, d] of Object.entries(want)) assert.deepEqual(domainsOf(p), d, p);
  // Not on Ofir's table: Eli (his shoot page stays), Shiel, Nirel; nobody who left; never Semion.
  for (const p of ['eli', 'shiel', 'nirel', 'noam', 'amos', 'tal', 'gal', null]) assert.deepEqual(domainsOf(p), [], String(p));
  assert.deepEqual(stepOwners().get('complaints'), ['irit', 'anna', 'nadia', 'lior', 'ofir']);
});

test('a change on the settings screen moves the step, and the domain with it', () => {
  const rows = [{ step: 'scripts.written', owner: 'lior', updated_at: '2026-12-30T10:00:00Z' }, { step: 'shoot.confirm', owner: 'eli', updated_at: '2026-12-30T10:00:00Z' }, { step: 'shoot.done', owner: 'eli' }];
  assert.deepEqual(domainsOf('lior', rows), ['scripts', 'complaints']);
  assert.deepEqual(domainsOf('omer', rows), ['pkg', 'scripts']); // zoom and ok are still his
  assert.equal(stepsOf('omer', rows).has('scripts.written'), false);
  assert.equal(hasMyTable(v('eli'), rows), true);
  assert.equal(hasMyTable(v('eli')), false);
  assert.equal(ownerWords('edit.sent'), 'יריב, אנה, נדיה');
  // An empty owner keeps the default.
  assert.deepEqual(domainsOf('stav', [{ step: 'keep.upgrade', owner: null }]), ['sales', 'keep']);
});

test('"העולם של": everyone who owns a step, never someone who left, nobody twice', () => {
  const keys = peopleWithSteps().map((p) => p.key);
  assert.deepEqual([...keys].sort(), ['amit', 'anna', 'ilai', 'irit', 'lior', 'nadia', 'ofir', 'omer', 'stav', 'yariv']);
  assert.equal(new Set(keys).size, keys.length);
  const owners = new Set(Object.values(DEFAULT_OWNERS).flatMap((x) => x.split(',')));
  for (const k of keys) assert.ok(owners.has(k), k);
});

test('who may mark: the table managers every step, everyone else only their own', () => {
  for (const m of [v(null), v('irit'), v('ofir'), v('lior')]) {
    assert.equal(canMarkStep(m, 'pkg.videos'), true, m.me || 'owner');
    assert.equal(canMarkStep(m, 'complaints'), true, m.me || 'owner'); // Adam's complaints: the owner account marks everything
  }
  // Nadia and Anna are not the table's managers (section 175): their own steps only.
  for (const m of [v('nadia'), v('anna')]) {
    assert.equal(canMarkStep(m, 'pkg.videos'), false, m.me);
    assert.equal(canMarkStep(m, 'complaints'), true, m.me);
    assert.equal(canMarkStep(m, 'char.access'), true, m.me);
    assert.equal(canMarkStep(m, 'sched.date'), false, m.me);
  }
  assert.equal(canMarkStep(v('ilai'), 'setup.gfx'), true);
  assert.equal(canMarkStep(v('ilai'), 'scripts.ok'), false);
  assert.equal(canMarkStep(v('yariv'), 'edit.sent'), true);
  assert.equal(canMarkStep(v('yariv'), 'ops.gantt'), false);
  assert.equal(canMarkStep(v('omer'), 'scripts.written'), true);
  assert.equal(canMarkStep(v('omer'), 'pkg.contract'), true);
  assert.equal(canMarkStep(v('eli'), 'shoot.done'), false);
  assert.equal(canMarkStep(v('eli'), 'shoot.done', [{ step: 'shoot.done', owner: 'eli' }]), true);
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
