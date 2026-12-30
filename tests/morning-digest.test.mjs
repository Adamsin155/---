// The morning reminder (the owner, 30.12.2026; docs/ops.md, section 166): one message per employee at
// 08:30 with what is late and what is for today; the managers see what is late 3 business days or more
// at others'; Yariv sees the editing that is late; the 09:00 late reminder is folded into it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MORNING, NAG_FOLDED, daysWords, morningLines, morningTitle, toldInMorning } from '../app/morning-digest.js';
import { NAG_AT, NAG_WORDS } from '../app/reminder-rules.js';
import { LATE_LADDER } from '../app/late-chain.js';
import { dateIL } from '../app/tz.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
// Wednesday 30.12.2026, 08:30.
const NOW = IL(2026, 12, 30, 8, 30);
let n = 0;
const late = (over) => ({ id: `x${(n += 1)}`, kind: 'proc', cid: 'c1', name: 'קפה הדר', what: '6 · סידור העמודים', holders: ['anna'], clientTurn: false, dueAt: IL(2026, 12, 29, 14), ...over });

test('the numbers: 08:30, three business days for the managers, Yariv on the editing, the 09:00 reminder folded', () => {
  assert.equal(MORNING.at, '08:30');
  assert.equal(MORNING.managerAfterDays, 3);
  assert.deepEqual(MORNING.managers, LATE_LADDER.managers);
  assert.deepEqual(Object.keys(MORNING.watchers), ['yariv']);
  assert.deepEqual(MORNING.watchers.yariv.procs, ['p22', 'p24', 'p27']);
  assert.equal(NAG_FOLDED, '09:00');
  assert.deepEqual(NAG_AT, LATE_LADDER.nagAt.filter((t) => t !== '09:00'));
  assert.match(NAG_WORDS, /^תזכורת בבוקר וב־14:00/);
});

test('days in words', () => {
  assert.deepEqual([0, 1, 2, 5].map(daysWords), ['מהיום', 'עבר יום עבודה אחד', 'עברו 2 ימי עבודה', 'עברו 5 ימי עבודה']);
});

test('her own: what is late, then what is for today; the title says the numbers', { skip: LATE_SKIP }, () => {
  const items = [late({}), late({ what: '5 · לקיחת גישות', dueAt: IL(2026, 12, 24, 14) }), late({ holders: ['amit'], what: '8 · Highlights' })];
  const today = [{ client: 'מספרת גל', what: 'חיבור ל־Metricool' }];
  const lines = morningLines('anna', { items, today, now: NOW });
  assert.deepEqual(lines, [
    'באיחור אצלך (2):',
    'קפה הדר · 6 · סידור העמודים · עבר יום עבודה אחד',
    'קפה הדר · 5 · לקיחת גישות · עברו 4 ימי עבודה', // Thursday 24.12 to Wednesday: Sunday to Wednesday
    'להיום:',
    'מספרת גל · חיבור ל־Metricool',
  ]);
  assert.equal(morningTitle('anna', { items, today, now: NOW }), 'הבוקר שלך: 2 באיחור, 1 להיום');
  // Nothing: no lines, the old title.
  assert.deepEqual(morningLines('ilai', { items, now: NOW }), []);
  assert.equal(morningTitle('ilai', { items, now: NOW }), 'תקציר בוקר');
  // The other topics of the morning come after.
  assert.deepEqual(morningLines('ilai', { items, topics: ['בקרה יומית (32) היום'], now: NOW }), ['בקרה יומית (32) היום']);
});

test('the client\'s turn and work nobody holds are nobody\'s lateness', () => {
  const items = [late({ clientTurn: true }), late({ holders: [] })];
  assert.deepEqual(morningLines('anna', { items, now: NOW }), []);
});

test('long lists: four lines and "ועוד"', { skip: LATE_SKIP }, () => {
  const items = Array.from({ length: 6 }, (_, k) => late({ what: `משימה ${k + 1}` }));
  const lines = morningLines('anna', { items, now: NOW });
  assert.equal(lines[0], 'באיחור אצלך (6):');
  assert.equal(lines.length, 6);
  assert.equal(lines.at(-1), 'ועוד 2');
});

test('the managers: what is late 3 business days or more at others\', the oldest first; not their own twice', { skip: LATE_SKIP }, () => {
  const items = [
    late({ holders: ['anna'], what: 'יומיים', dueAt: IL(2026, 12, 28, 14) }),          // 2 business days: not yet
    late({ holders: ['ilai'], what: 'שלושה', dueAt: IL(2026, 12, 27, 14) }),           // 3 (Sunday to Wednesday)
    late({ holders: ['nadia', 'anna'], what: 'שבוע', dueAt: IL(2026, 12, 21, 14) }),   // 7
    late({ holders: ['ofir'], what: 'שלו', dueAt: IL(2026, 12, 21, 14) }),             // his own, in his own part
  ];
  const lines = morningLines('ofir', { items, now: NOW });
  assert.deepEqual(lines, [
    'באיחור אצלך:',
    'קפה הדר · שלו · עברו 7 ימי עבודה',
    'באיחור 3 ימי עבודה ומעלה אצל הצוות (2):',
    'נדיה, אנה: קפה הדר · שבוע · עברו 7 ימי עבודה',
    'עילאי: קפה הדר · שלושה · עברו 3 ימי עבודה',
  ]);
  // Not a manager: no team part.
  assert.ok(!morningLines('irit', { items, now: NOW }).some((l) => /אצל הצוות/.test(l)));
  // The number is configurable.
  const cfg = { ...MORNING, managerAfterDays: 2 };
  assert.match(morningLines('lior', { items, now: NOW, cfg }).join('\n'), /באיחור 2 ימי עבודה ומעלה אצל הצוות \(4\):/); // Lior sees Ofir's too
});

test('Yariv: the editing late at any editor\'s, from one business day; nothing else of theirs', { skip: LATE_SKIP }, () => {
  const items = [
    late({ procId: 'p22', holders: ['nirel'], what: '22 · עריכת הסרטונים', dueAt: IL(2026, 12, 29, 18) }),
    late({ procId: 'r2-p27', holders: ['nadia'], what: '27 · תיקוני הלקוח', dueAt: IL(2026, 12, 28, 18) }),
    late({ procId: 'p07', holders: ['ilai'], what: '7 · גרפיקות', dueAt: IL(2026, 12, 21, 18) }),
    late({ kind: 'task', procId: undefined, holders: ['nadia'], what: 'משימה' }),
  ];
  const lines = morningLines('yariv', { items, now: NOW });
  assert.deepEqual(lines, [
    'עריכה באיחור (2):',
    'ניראל: קפה הדר · 22 · עריכת הסרטונים · עבר יום עבודה אחד',
    'נדיה: קפה הדר · 27 · תיקוני הלקוח · עברו 2 ימי עבודה',
  ]);
});

test('the 09:00 ring is the morning\'s news when the work became late overnight; a deadline of today still rings', () => {
  assert.equal(toldInMorning({ kind: 'proc', dueAt: IL(2026, 12, 29, 18), lateAt: IL(2026, 12, 30, 9, 15) }), true);
  assert.equal(toldInMorning({ kind: 'task', dueAt: IL(2026, 12, 29, 23, 59), lateAt: IL(2026, 12, 30, 9, 15) }), true);
  assert.equal(toldInMorning({ kind: 'proc', dueAt: IL(2026, 12, 30, 12), lateAt: IL(2026, 12, 30, 12, 15) }), false);
  assert.equal(toldInMorning({ kind: 'proc', dueAt: IL(2026, 12, 29, 18), lateAt: IL(2026, 12, 30, 9, 15) }, null, { ...MORNING, foldsNag: false }), false);
  // Section 162: late from the day after the deadline's day, so a ring on a later day was this morning's news.
  assert.equal(toldInMorning({ kind: 'proc', dueAt: IL(2026, 12, 29, 14), lateAt: IL(2026, 12, 29, 14, 15) }, IL(2026, 12, 30, 9)), true);
  assert.equal(toldInMorning({ kind: 'proc', dueAt: IL(2026, 12, 30, 9), lateAt: IL(2026, 12, 30, 9, 15) }, IL(2026, 12, 30, 9, 20)), false);
});
