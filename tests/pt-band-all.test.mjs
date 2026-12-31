// The navy band on every staff page of the new system (docs/ops.md, section 174): who gets it, on which
// pages, its main buttons (shell-rules.js bandTools when it is there, "גאנט תוכן" otherwise), "חזרה לטבלה"
// on every page but the table, the gate's early sign, and the live tree untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { bandHere, bandToolsOf, backHere, titleOf, toolIsHere, NO_BAND_PAGES, BACK_TO_TABLE } from '../app/band-rules.js';
import { bandGantt, landsOnTable } from '../app/shell-rules.js';
import { shellState } from '../app/shell-state.js';
import { scopeOf } from '../app/protocol.js';

const v = (me) => ({ me, scope: me ? scopeOf(me) : 'office', error: null });
const OWNER = v(null);
function inNew(fn) {
  const was = globalThis.document;
  globalThis.document = { documentElement: { classList: { contains: (c) => c === 'ns-on' } } };
  try { return fn(); } finally { if (was === undefined) delete globalThis.document; else globalThis.document = was; }
}

const STAFF_PAGES = ['gantt.html', 'calendar.html', 'clients.html', 'client.html', 'tracking.html', 'owner.html', 'shoot.html',
  'prep.html', 'scripts.html', 'editor.html', 'year.html', 'insights.html', 'decisions.html', 'index.html', 'quotes.html',
  'deal.html', 'team.html', 'ask.html', 'intake.html', 'qa.html', 'messages.html', 'payments.html'];

test('the owner gets the band on every staff page of the new system, and never in the live system', () => {
  inNew(() => { for (const p of STAFF_PAGES) assert.equal(bandHere(OWNER, p, { newSystem: true }), true, p); });
  for (const p of STAFF_PAGES) assert.equal(bandHere(OWNER, p, { newSystem: false }), false, `live: ${p}`);
});

test('one person\'s single screens and the shared-link pages never get the staff band', () => {
  for (const p of ['makeup.html', 'bookkeeper.html', 'intake-link.html', 'staff-privacy.html']) assert.ok(NO_BAND_PAGES.has(p), p);
  inNew(() => { for (const p of NO_BAND_PAGES) assert.equal(bandHere(OWNER, p, { newSystem: true }), false, p); });
});

test('whoever lands on the table gets the band; Eli and whoever owns no step keep the old frame', () => {
  inNew(() => {
    for (const p of ['irit', 'ofir', 'lior', 'ilai', 'anna', 'nadia', 'amit', 'omer', 'yariv']) {
      assert.equal(bandHere(v(p), 'gantt.html', { newSystem: true }), landsOnTable(v(p)), p);
      assert.equal(bandHere(v(p), 'gantt.html', { newSystem: true }), true, p);
    }
    assert.equal(bandHere(v('eli'), 'shoot.html', { newSystem: true }), false, 'Eli keeps his page');
    assert.equal(bandHere({ me: null, scope: 'own', error: new Error('x') }, 'gantt.html', { newSystem: true }), false, 'unknown');
    assert.equal(bandHere(null, 'gantt.html', { newSystem: true }), false);
  });
});

test('the main buttons: bandTools when shell-rules.js has it, otherwise "גאנט תוכן" for whoever has it', () => {
  inNew(() => {
    const g = bandGantt(OWNER);
    assert.ok(g);
    assert.deepEqual(bandToolsOf(OWNER, { bandGantt }), [g]);
    assert.deepEqual(bandToolsOf(v('omer'), { bandGantt: () => null }), []);
    const tools = [{ id: 'gantt', href: 'gantt.html', label: 'גאנט תוכן' }, { id: 'contract', href: 'index.html', label: 'הכנת חוזה' }, { id: 'bad' }];
    assert.deepEqual(bandToolsOf(OWNER, { bandTools: () => tools, bandGantt: () => null }), tools.slice(0, 2), 'a tool without href or label is dropped');
    // The real module: either way, the owner has "גאנט תוכן".
    assert.ok(bandToolsOf(OWNER).some((t) => t.href.startsWith('gantt.html')));
  });
});

test('"חזרה לטבלה" on every page but the table; the title; the tool of this page', () => {
  assert.equal(BACK_TO_TABLE, 'חזרה לטבלה');
  assert.equal(backHere('my-table.html'), false);
  for (const p of STAFF_PAGES) assert.equal(backHere(p), true, p);
  assert.equal(titleOf({ product: ' גאנט התוכן ', docTitle: 'x · astrateg' }), 'גאנט התוכן');
  assert.equal(titleOf({ product: '', docTitle: 'יומן · astrateg' }), 'יומן');
  assert.equal(titleOf({}), 'astrateg');
  assert.equal(toolIsHere({ href: 'gantt.html' }, '/x/gantt.html'), true);
  assert.equal(toolIsHere({ href: 'gantt.html?id=1' }, '/gantt.html'), true);
  assert.equal(toolIsHere({ href: 'calendar.html' }, '/gantt.html'), false);
});

test('the kept frame says "band" for whoever lands on the table, so the gate draws no side menu', () => {
  inNew(() => {
    assert.equal(shellState(OWNER, { email: 'o@x', uid: 'u' }).band, 1);
    assert.equal(shellState(v('eli'), { email: 'e@x', uid: 'u' }).band, undefined, 'Eli');
  });
  assert.equal(shellState(OWNER, { email: 'o@x', uid: 'u' }).band, undefined, 'the live system keeps no band');
  const gate = readFileSync(new URL('../app/shell-gate.js', import.meta.url), 'utf8');
  assert.match(gate, /shell\.band === 1 && forced !== 'live'/, 'never on a device that picked the live system');
  assert.match(readFileSync(new URL('../app/styles/shell.css', import.meta.url), 'utf8'), /html\[data-band-early\] body > header\.topbar \{ visibility: hidden; \}/);
});

test('the new shell draws it; the live tree is untouched', () => {
  const shell = readFileSync(new URL('../app/shell.js', import.meta.url), 'utf8');
  assert.match(shell, /bandHere\(viewer, pageOf\(location\.pathname\), \{ newSystem: true \}\)/);
  assert.match(shell, /function bandMarkup\(\)/);
  const live = readFileSync(new URL('../app/live/shell.js', import.meta.url), 'utf8');
  assert.ok(!/band-rules|bandMarkup/.test(live), 'app/live/shell.js has no band of other pages');
  execFileSync(process.execPath, ['scripts/live-snapshot.mjs', '--check'], { cwd: new URL('..', import.meta.url) });
});
