// Lateness hidden on the manager view and the office screens (the owner, 30.12.2026;
// Since docs/ops.md section 167 the switch belongs to the live system: these tests read app/live/.
// app/late-off.js). With SHOW_LATE = true these tests skip, and the older tests of
// lateness (skipped meanwhile) run again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOW_LATE } from '../app/live/late-off.js';
import { scopeOf } from '../app/live/protocol.js';
import { lateNow } from '../app/live/health.js';
import { itemState } from '../app/live/year-logic.js';
import { thursdayTarget } from '../app/live/pass-logic.js';
import { campaignCheck } from '../app/live/decisions-logic.js';
import { swapNote } from '../app/live/qa-logic.js';
import { examplesFor, HOWTO_EXAMPLES, EXAMPLES } from '../app/live/ask-logic.js';
import { guideOf } from '../app/live/ask-guide.js';
import { dateIL } from '../app/tz.js';

const ON = { skip: SHOW_LATE && 'lateness is shown (app/late-off.js)' };
const IL = (y, m, d, h = 12) => dateIL(y, m, d, h, 0, 0, 0);
const v = (me) => ({ me, scope: scopeOf(me), error: null });

test('the late count of the manager view is 0: a process past its date and a task past its day are not late', ON, () => {
  const now = IL(2026, 12, 30);
  const c = { id: 'c1', status: 'active' };
  const stateOf = () => ({ states: [{ status: 'overdue' }] }); // even if one were 'overdue'
  const tasks = [{ client_id: 'c1', due_on: '2026-12-20', done_at: null }];
  assert.equal(lateNow([c], stateOf, tasks, now), 0);
});

test('an item of the monthly cycle past its date is an item of today, never overdue', ON, () => {
  const now = IL(2026, 12, 30);
  const s = itemState({ month: 2, key: 'x', dueAt: IL(2026, 12, 20) }, {}, now);
  assert.equal(s.status, 'today');
  assert.equal(s.resolved, false);
});

test('Thursday 13:00 and the campaign check never "passed"', ON, () => {
  assert.equal(thursdayTarget(IL(2026, 10, 22, 15)).late, false);
  assert.equal(campaignCheck([], IL(2026, 10, 21, 10)).late, false);
});

test('a swap note says nothing of lateness', ON, () => {
  const note = JSON.parse(swapNote({ editor: 'anna', from: 'yariv', late: true }));
  assert.ok(!/באיחור/.test(note.reason || JSON.stringify(note)));
});

test('the ask chips and the guide: no "באיחור"', ON, () => {
  assert.ok(![...EXAMPLES, ...HOWTO_EXAMPLES.own].some((q) => /באיחור/.test(q)));
  for (const me of [null, 'irit', 'lior', 'ofir', 'yariv', 'eli']) {
    assert.ok(!examplesFor(v(me)).some((q) => /באיחור/.test(q)), me || 'owner');
    const g = JSON.stringify(guideOf(v(me)));
    assert.ok(!/לשונית "באיחור"|לשונית \\"באיחור\\"/.test(g), me || 'owner');
    assert.ok(!/פריטים באיחור/.test(g), me || 'owner');
  }
});
