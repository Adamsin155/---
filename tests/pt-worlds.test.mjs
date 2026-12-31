// Every person's own world (the owner, 31.12.2026; docs/ops.md, section 175): the table's managers land on the
// whole table, everyone else on their own world; each person's band buttons; no contract for Omer, Amit, Anna
// and Nadia; no "מבט מנהל", "מעקב לקוחות", "החלטות", "תובנות", "שנת החבילה" in the new system; Yariv sees his
// own clients; a cell opens the step's own page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { menuOf, moreOf, bandTools, bandMore, GONE_V17, SETTINGS_ITEM, profileMenu } from '../app/shell-rules.js';
import { isTableManager, isManager } from '../app/manager-rules.js';
import { onlyOwnClients, editsClient, canMarkStep, worldOf } from '../app/process-mine.js';
import { stepOpens, STEP_OPENS, mayOpenStep } from '../app/pt-tools.js';
import { DOMAINS } from '../app/process-table.js';
import { scopeOf } from '../app/protocol.js';

const v = (me) => ({ me, scope: me ? scopeOf(me) : 'office', error: null });
function inNew(fn) {
  const was = globalThis.document;
  globalThis.document = { documentElement: { classList: { contains: (c) => c === 'ns-on' } } };
  try { return fn(); } finally { if (was === undefined) delete globalThis.document; else globalThis.document = was; }
}
const labels = (list) => list.map((it) => it.label);
const STAFF = [null, 'irit', 'ofir', 'lior', 'anna', 'nadia', 'ilai', 'omer', 'amit', 'stav', 'yariv', 'eli', 'tal'];

test('the table managers: the owners, Irit, Ofir and Lior; not Anna and Nadia (still managers elsewhere)', () => {
  for (const p of [null, 'irit', 'ofir', 'lior']) assert.equal(isTableManager(v(p)), true, p || 'owner');
  for (const p of ['anna', 'nadia', 'ilai', 'omer', 'amit', 'stav', 'yariv', 'eli']) assert.equal(isTableManager(v(p)), false, p);
  assert.equal(isManager(v('anna')), true);
  assert.equal(isTableManager({ me: 'irit', scope: 'office', error: new Error('x') }), false);
});

test('Anna and Nadia: their four tabs only (5. הקמה with the accesses, 8. עריכה, 9. ניהול שוטף, תלונות), marking their own', () => {
  for (const p of ['anna', 'nadia']) {
    assert.deepEqual(worldOf(p).domains, ['setup', 'edit', 'ops', 'complaints'], p);
    assert.deepEqual(worldOf(p).extra, { setup: ['char.access'] }, p);
    assert.equal(canMarkStep(v(p), 'char.done'), false, p);
    assert.equal(canMarkStep(v(p), 'edit.sent'), true, p);
  }
});

test('the band buttons of each person', () => {
  inNew(() => {
    const want = {
      owner: ['גאנט תוכן', 'הכנת חוזה', 'יומן', 'לקוחות'],
      irit: ['גאנט תוכן', 'הכנת חוזה', 'יומן', 'לקוחות', 'ימי צילום'],
      ofir: ['גאנט תוכן', 'הכנת חוזה', 'יומן', 'לקוחות'],
      lior: ['גאנט תוכן', 'הכנת חוזה', 'יומן', 'לקוחות', 'ימי צילום', 'לפני יום צילום'],
      ilai: ['גאנט תוכן'],
      omer: ['לקוחות', 'יומן'],
      amit: ['לקוחות'],
      stav: ['עסקה חדשה', 'יומן'],
      yariv: ['הלקוחות שלי בעריכה'],
      anna: ['לקוחות'],
      nadia: ['לקוחות'],
      eli: [],
      tal: [],
    };
    for (const p of STAFF) assert.deepEqual(labels(bandTools(v(p))), want[p || 'owner'], p || 'owner');
    assert.deepEqual(bandTools(v('irit')).find((t) => t.id === 'quote'), { id: 'quote', href: 'index.html', label: 'הכנת חוזה' });
    assert.equal(bandTools(v('yariv'))[0].href, 'editor.html');
    assert.equal(bandTools(v('stav'))[0].href, 'deal.html');
    assert.deepEqual(bandTools({ me: 'irit', scope: 'office', error: new Error('x') }), []);
    // "עוד" beside them: the rest of the menu, never a band button twice.
    for (const p of STAFF) {
      const band = new Set(bandTools(v(p)).map((t) => t.id));
      const more = bandMore(v(p));
      assert.ok(!more.some((it) => band.has(it.id)), p || 'owner');
      assert.deepEqual([...more.map((it) => it.id), ...band].sort(), [...new Set([...moreOf(v(p)).map((it) => it.id), ...band])].sort(), p || 'owner');
    }
  });
});

test('out of everyone\'s menu in the new system: מבט מנהל, מעקב לקוחות, החלטות, תובנות, שנת החבילה; the settings stay the owners\'', () => {
  inNew(() => {
    for (const p of STAFF) {
      const ids = menuOf(v(p)).map((it) => it.id);
      for (const gone of GONE_V17) assert.ok(!ids.includes(gone), `${p || 'owner'}: ${gone}`);
      assert.ok(!menuOf(v(p)).some((it) => /^(owner\.html|tracking\.html|decisions\.html|insights\.html|year\.html)$/.test(it.href)), p || 'owner');
      for (const prof of ['mine', 'manager']) assert.ok(!profileMenu(v(p), prof).some((it) => GONE_V17.includes(it.id)), `${p || 'owner'} ${prof}`);
    }
    assert.ok(menuOf(v(null)).some((it) => it.id === 'settings' && it.href === SETTINGS_ITEM.href));
    assert.ok(moreOf(v(null)).some((it) => it.label === 'הגדרות שלבים'));
    for (const p of ['irit', 'ofir', 'lior', 'anna', 'ilai']) assert.ok(!menuOf(v(p)).some((it) => it.id === 'settings'), p);
  });
});

test('no contract for Omer, Amit, Anna and Nadia; no "הלקוחות שלי בעריכה" for Anna and Nadia; "לקוחות" for everyone', () => {
  inNew(() => {
    for (const p of ['omer', 'amit', 'anna', 'nadia']) {
      const ls = labels(menuOf(v(p)));
      assert.ok(!ls.includes('הצעה חדשה והכנת חוזה'), p);
      assert.ok(!ls.includes('הצעות שנשלחו'), p);
      assert.ok(!menuOf(v(p)).some((it) => it.href === 'index.html' || it.href === 'quotes.html'), p);
    }
    for (const p of ['anna', 'nadia']) assert.ok(!labels(menuOf(v(p))).includes('הלקוחות שלי בעריכה'), p);
    assert.ok(labels(menuOf(v('yariv'))).includes('הלקוחות שלי בעריכה'));
    for (const p of ['ilai', 'yariv', 'eli']) assert.ok(labels(menuOf(v(p))).includes('לקוחות'), p);
    for (const p of [null, 'irit', 'ofir', 'lior']) assert.ok(menuOf(v(p)).some((it) => it.href === 'index.html'), p || 'owner');
  });
});

test('the live system keeps its menus (the cuts are the new system\'s only)', () => {
  assert.ok(menuOf(v(null)).some((it) => it.id === 'manager'));
  assert.ok(menuOf(v('irit')).some((it) => it.id === 'tracking'));
  assert.ok(menuOf(v('anna')).some((it) => it.id === 'editor'));
  assert.ok(!menuOf(v(null)).some((it) => it.id === 'settings'));
});

test('Yariv sees only the clients he edits (editor, second editor, a round\'s editor); nobody else is cut', () => {
  assert.equal(onlyOwnClients('yariv'), true);
  for (const p of ['anna', 'nadia', 'irit', 'ilai', 'omer', 'stav', 'eli', null]) assert.equal(onlyOwnClients(p), false, String(p));
  assert.equal(editsClient({ editor: 'yariv' }, 'yariv'), true);
  assert.equal(editsClient({ editor: 'nadia', editor2: 'yariv' }, 'yariv'), true);
  assert.equal(editsClient({ editor: 'nadia', rounds: [{ n: 2, editor: 'yariv' }] }, 'yariv'), true);
  assert.equal(editsClient({ editor: 'nadia', rounds: [{ n: 2, editor: 'anna' }] }, 'yariv'), false);
  assert.equal(editsClient(null, 'yariv'), false);
  assert.equal(editsClient({ editor: 'yariv' }, null), false);
});

test('a cell opens the step\'s own page, for whoever owns the step and the table managers', () => {
  const steps = new Set(DOMAINS.flatMap((d) => d.steps.map((s) => s.id)));
  for (const id of Object.keys(STEP_OPENS)) assert.ok(steps.has(id), id);
  const keys = (p, step, ctx = {}) => stepOpens(v(p), step, 'c 1', ctx).map((t) => `${t.label}=${t.href}`);
  assert.deepEqual(keys('ofir', 'char.done'), ['ביצוע אפיון=intake.html?id=c%201&only=char', 'צפייה בטופס האפיון=intake.html?id=c%201&doc=1']);
  assert.deepEqual(keys('ilai', 'ops.gantt'), ['פתיחת הגאנט=gantt.html?id=c%201']);
  assert.deepEqual(keys('ilai', 'ops.scheduled'), ['פתיחת הגאנט=gantt.html?id=c%201']);
  assert.deepEqual(keys('ilai', 'setup.metricool'), ['פתיחת הגאנט=gantt.html?id=c%201']);
  assert.deepEqual(keys('irit', 'sched.date'), ['פתיחת היומן=calendar.html']);
  assert.deepEqual(keys('lior', 'shoot.done'), ['יום הצילום=shoot.html?id=c%201']);
  assert.deepEqual(keys('lior', 'shoot.confirm'), ['לפני יום הצילום=prep.html?id=c%201']);
  assert.deepEqual(keys('omer', 'scripts.written'), ['פתיחת התסריטים=scripts.html?id=c%201']);
  assert.deepEqual(keys('amit', 'setup.gfx'), ['כרטיס הלקוח=client.html?id=c%201']);
  assert.deepEqual(keys('stav', 'sales.paid'), ['פתיחת העסקאות=deal.html']);
  assert.deepEqual(keys('yariv', 'edit.edited'), ['העריכה שלי=editor.html#c-c%201']);
  assert.deepEqual(keys('anna', 'char.access', { vault: true }), ['פתיחת הכספת=client.html?id=c%201#tab-access']);
  assert.deepEqual(keys('nadia', 'char.access', { vault: false }), ['כרטיס הלקוח=client.html?id=c%201']);
  // Not one's step: nothing (the table managers: every step).
  assert.deepEqual(keys('yariv', 'ops.gantt'), []);
  assert.deepEqual(keys('ilai', 'char.done'), []);
  assert.deepEqual(keys('anna', 'char.done'), []);
  assert.equal(mayOpenStep(v('irit'), 'char.done'), true);
  assert.deepEqual(keys(null, 'edit.edited'), ['פתיחת הגאנט=gantt.html?id=c%201']);
  assert.deepEqual(keys(null, 'sales.paid'), ['פתיחת החוזה=client.html?id=c%201#contract-docs']);
  // Ofir writes the characterization; a reader would get the filled form only.
  assert.equal(stepOpens(v('irit'), 'char.done', 'x').length, 2);
  assert.deepEqual(keys('ofir', 'sched.cmd'), []); // a mark in the table only
});
