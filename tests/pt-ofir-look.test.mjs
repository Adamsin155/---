// "ניהול תהליכים" in Ofir's layout (docs/ops.md, section 173): each person's world is exactly Ofir's, every
// one of them lands on it in the new system, "המשימות שלי" has no entry there, "עוד" holds the rest of the
// menu, the contract builder is the owners', Irit's, Ofir's and Lior's, and the live tree did not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { worldOf, BORROWED_STEPS } from '../app/process-mine.js';
import { menuOf, moreOf, bandGantt, landsOnTable, homeHref, profileMenu, profileSwitch, TABLE_HOME } from '../app/shell-rules.js';
import { canBuildQuote, canEditQuote, QUOTE_BUILDERS, QUOTE_BUILDERS_V17 } from '../app/manager-rules.js';
import { mayNewContract } from '../app/pt-tools.js';
import { scopeOf } from '../app/protocol.js';

const v = (me) => ({ me, scope: me ? scopeOf(me) : 'office', error: null });
const OWNER = v(null);
// The new system on this "page" (app/new-system.js isNewSystem reads <html class="ns-on">).
function inNew(fn) {
  const was = globalThis.document;
  globalThis.document = { documentElement: { classList: { contains: (c) => c === 'ns-on' } } };
  try { return fn(); } finally { if (was === undefined) delete globalThis.document; else globalThis.document = was; }
}

// The owner's list of 30.12.2026 (Ofir's list.tsv, "משברים" = our "תלונות"): nothing more, nothing less.
const OFIR = {
  omer: ['pkg', 'scripts'], stav: ['sales', 'keep'], ofir: ['char', 'complaints'], irit: ['sched', 'ops', 'complaints'],
  amit: ['setup'], ilai: ['setup', 'ops'], anna: ['setup', 'edit', 'ops', 'complaints'], nadia: ['setup', 'edit', 'ops', 'complaints'],
  lior: ['shoot', 'complaints'], yariv: ['edit'],
};

test('each person\'s world is exactly the tabs Ofir gave them', () => {
  for (const [p, want] of Object.entries(OFIR)) assert.deepEqual(worldOf(p).domains, want, p);
  assert.deepEqual(worldOf('eli').domains, [], 'Eli is not in Ofir\'s table');
});

test('Anna and Nadia keep the accesses as a column of "5. הקמה", with no "3. אפיון" tab; Ofir keeps his', () => {
  assert.equal(BORROWED_STEPS['char.access'], 'setup');
  for (const p of ['anna', 'nadia']) {
    assert.ok(!worldOf(p).domains.includes('char'), p);
    assert.deepEqual(worldOf(p).extra, { setup: ['char.access'] }, p);
  }
  assert.deepEqual(worldOf('ofir').extra, {});
  // Someone who owns only the accesses (a change on the settings screen) still sees them, as their own tab.
  assert.deepEqual(worldOf('amit', [{ step: 'char.access', owner: 'amit', updated_at: '2027-01-01' }]).extra, { setup: ['char.access'] });
  assert.deepEqual(worldOf('shiel', [{ step: 'char.access', owner: 'shiel', updated_at: '2027-01-01' }]).domains, ['char']);
});

test('in the new system every person of Ofir\'s table, the owners and the managers land on the table; Eli and those with no step do not', () => {
  inNew(() => {
    for (const p of [null, ...Object.keys(OFIR)]) {
      assert.equal(landsOnTable(v(p)), true, p || 'owner');
      assert.equal(homeHref(v(p)), TABLE_HOME, p || 'owner');
    }
    for (const p of ['eli', 'nirel', 'shiel', 'amos', 'tal', 'gal']) assert.equal(landsOnTable(v(p)), false, p);
    assert.equal(homeHref(v('eli')), 'clients.html#mine', 'Eli keeps his page');
    assert.equal(homeHref(v('amos')), 'deal.html');
  });
  // The live system: nothing changes.
  for (const p of [null, ...Object.keys(OFIR)]) assert.equal(landsOnTable(v(p)), false, p || 'owner');
  assert.equal(homeHref(v('irit')), 'clients.html#mine');
});

test('no "המשימות שלי" entry in the new system for whoever lands on the table; the table is first; "עוד" holds the rest', () => {
  inNew(() => {
    for (const p of [null, ...Object.keys(OFIR)]) {
      const who = p || 'owner';
      const items = menuOf(v(p));
      assert.equal(items[0].href, TABLE_HOME, who);
      assert.equal(items[0].label, 'ניהול תהליכים', who);
      assert.ok(!items.some((it) => it.id === 'mine' || it.label === 'המשימות שלי'), `${who}: ${items.map((it) => it.label)}`);
      const more = moreOf(v(p));
      assert.ok(!more.some((it) => it.id === 'mine' || it.href === TABLE_HOME || it.href === 'pass.html'), who);
      // Nothing of the menu is lost: "עוד" is the menu without the table.
      assert.deepEqual(more.map((it) => it.id).sort(), items.filter((it) => it.id !== 'mytable' && !(p === 'ilai' && ['year', 'calendar'].includes(it.id))).map((it) => it.id).sort(), who);
      // Both profiles keep the way home.
      for (const prof of ['mine', 'manager']) assert.ok(profileMenu(v(p), prof).some((it) => it.id === 'mytable'), `${who} ${prof}`);
    }
    // No "מבט מנהל" in the new system (section 175): no profile switch at all.
    assert.equal(profileSwitch(v('irit'), 'manager'), null);
    assert.equal(profileSwitch(v('irit'), 'mine'), null);
    // Stav's deals stay one tap away; Eli keeps "המשימות שלי".
    assert.ok(moreOf(v('stav')).some((it) => it.href === 'deal.html'));
    assert.ok(menuOf(v('eli')).some((it) => it.id === 'mine'));
  });
});

test('"גאנט תוכן" in the band for whoever has it in the menu: Ilai first of all', () => {
  inNew(() => {
    assert.deepEqual(bandGantt(v('ilai')), { id: 'gantt', href: 'gantt.html', label: 'גאנט תוכן' });
    for (const p of [null, 'irit', 'ofir', 'lior', 'anna', 'nadia', 'amit']) assert.ok(bandGantt(v(p)), p || 'owner');
    for (const p of ['omer', 'stav', 'yariv']) assert.equal(bandGantt(v(p)), null, p);
  });
});

test('contracts in the new system: the owners, Irit, Ofir and Lior only; the live system as before', () => {
  assert.deepEqual(QUOTE_BUILDERS_V17, ['irit', 'ofir', 'lior']);
  inNew(() => {
    for (const p of [null, 'irit', 'ofir', 'lior']) {
      assert.equal(canBuildQuote(v(p)), true, p || 'owner');
      assert.equal(canEditQuote(v(p)), true, p || 'owner');
      assert.equal(mayNewContract(v(p)), true, p || 'owner');
    }
    for (const p of ['amit', 'omer', 'anna', 'nadia']) {
      assert.equal(canBuildQuote(v(p)), false, p);
      assert.equal(canEditQuote(v(p)), false, p);
      assert.equal(mayNewContract(v(p)), false, p);
      assert.ok(!menuOf(v(p)).some((it) => it.href === 'index.html'), `${p}: no builder in the menu`);
    }
  });
  for (const p of QUOTE_BUILDERS) assert.equal(canBuildQuote(v(p)), true, `live ${p}`);
  assert.ok(menuOf(v('omer')).some((it) => it.href === 'index.html'), 'live Omer keeps the builder');
});

test('the live tree did not change: app/live is its ref\'s bytes, and has no "ניהול תהליכים"', () => {
  execFileSync(process.execPath, ['scripts/live-snapshot.mjs', '--check'], { stdio: 'pipe' });
  assert.ok(!existsSync('app/live/my-table.js'));
  assert.ok(/data-new-only/.test(readFileSync('my-table.html', 'utf8')), 'my-table.html is a new-system page');
  if (existsSync('app/live/shell-rules.js')) assert.ok(!/landsOnTable/.test(readFileSync('app/live/shell-rules.js', 'utf8')));
  if (existsSync('app/live/manager-rules.js')) assert.ok(!/QUOTE_BUILDERS_V17/.test(readFileSync('app/live/manager-rules.js', 'utf8')));
});
