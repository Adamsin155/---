// Lateness hidden on the screens (the owner, 30.12.2026; app/late-off.js): no "באיחור" tab,
// Since docs/ops.md section 167 the switch belongs to the live system: these tests read app/live/.
// group, count, column, filter or pink because a deadline passed. With SHOW_LATE true each of
// these is as before; the tests below say what the switch does while it is false.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHOW_LATE } from '../app/live/late-off.js';
import { leafOf, STATUS_TEXT } from '../app/live/protocol-ui.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const skip = SHOW_LATE && 'SHOW_LATE is true: lateness is shown';

test('a moment that passed is not pink, and "overdue" reads as today', { skip }, () => {
  const now = new Date('2026-12-30T10:00:00+02:00');
  const past = new Date('2026-12-28T18:00:00+02:00');
  assert.equal(leafOf(past, now).tone, 'navy');
  assert.equal(leafOf(past, now, { late: false }).tone, 'navy');
  assert.equal(STATUS_TEXT.overdue, 'להיום');
});

test('"המשימות שלי": no "באיחור" tab (#late opens the list), no count, no filter, no columns', { skip }, () => {
  const src = read('app/live/clients.js');
  assert.match(src, /const hasLateTab = \(\) => SHOW_LATE && /);
  assert.match(src, /\(!SHOW_LATE && v === 'late'\) \? 'mine'/);
  assert.match(src, /\['client', 'מחכה ללקוח'\]\]\.filter\(\(\[k\]\) => SHOW_LATE \|\| k !== 'overdue'\)/);
  assert.match(src, /\.\.\.\(SHOW_LATE \? \[\['late', 'עם איחור'\]\] : \[\]\)/);
  assert.match(src, /SHOW_LATE \? 'overdue' : 'today'/); // a task past its day is of today
  assert.match(src, /PERSON_COLS = .*\.filter\(\(t\) => SHOW_LATE \|\| !\/איחור\/\.test\(t\)\)/);
  assert.match(src, /TEAM_COLS = .*\.filter\(\(t\) => SHOW_LATE \|\| t !== 'באיחור'\)/);
});

test('the pages a client opens say nothing about lateness', () => {
  for (const f of ['status.html', 'app/live/status.js', 'app/live/status-logic.js', 'q.html', 'gallery.html']) {
    assert.doesNotMatch(read(f).split('\n').filter((l) => !/^\s*(\/\/|<!--)/.test(l)).join('\n'), /באיחור/, f);
  }
});
