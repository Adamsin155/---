// "טבלת ניהול" (docs/ops.md, section 163): the states of the 30 steps, a manual mark over the data,
// "לא ידוע" for what nothing tells, late in words, no price in the answer. Invented clients.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DOMAINS, STEPS, processTable, clientRow, lateWords, latestBy, filterRows, sentQuotes, STATE_WORDS, domainRows,
  AUTO_NOTE, markHistory, previousMark, contractCounts,
} from '../app/process-table.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const NOW = new Date('2026-10-20T10:00:00+03:00'); // a Tuesday
const id = (n) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const client = (n, fields = {}) => ({
  id: id(n), name: `לקוח ${n}`, business: `עסק בדוי ${n}`, address: 'רחוב בדוי 1', package_name: 'חבילה בדויה', shoot_type: 'dms', characterizer: 'ofir',
  has_logo: true, editor: null, deal_at: '2026-10-19T09:00:00+03:00', char_at: null, shoot_at: null, contract_end: '2027-10-19', status: 'active',
  quote_id: null, created_at: '2026-10-19T09:00:00+03:00', links: {}, deliverables: { videos: 24, graphics: 12, shoot_days: 1 }, rounds: [], archived_at: null,
  ...fields,
});
const done = (cid, key, at = '2026-10-15T10:00:00+03:00') => ({ client_id: cid, item_key: key, state: 'done', note: null, by_email: 'irit@astrateg.test', at });

test('the 11 domains and the 30 steps, in the owner\'s order, with the stable ids', () => {
  assert.deepEqual(DOMAINS.map((d) => d.name), ['חבילה', 'מכירות', 'אפיון', 'קביעת יום צילום', 'הקמה', 'תסריטים', 'יום צילום', 'עריכה', 'ניהול שוטף', 'תלונות לקוח', 'שימור']);
  assert.deepEqual(STEPS.map((s) => s.id), ['pkg.videos', 'pkg.graphics', 'pkg.shootdays', 'pkg.campaign', 'pkg.contract', 'pkg.influencers', 'pkg.extras',
    'sales.paid', 'sales.charcall', 'char.done', 'char.access', 'sched.date', 'sched.cmd', 'setup.gfx', 'setup.pages', 'setup.metricool',
    'scripts.written', 'scripts.zoom', 'scripts.ok', 'shoot.confirm', 'shoot.done', 'edit.edited', 'edit.sent', 'edit.approved',
    'ops.gantt', 'ops.scheduled', 'ops.campaign', 'ops.talk', 'complaints', 'keep.upgrade']);
});

test('a client signed yesterday is not late, and its targets are counted in business days', () => {
  const out = processTable({ clients: [client(1)], checks: {} }, NOW);
  const r = out.rows[0];
  assert.equal(r.late.length, 0);
  assert.equal(out.totals.late, 0);
  const ch = r.domains.find((d) => d.key === 'char');
  assert.ok(ch.target > '2026-10-20', ch.target);
  assert.equal(r.steps['char.done'].state, 'none');
  assert.equal(r.steps['char.done'].stateText, 'לא סומן');
});

test('late is written in words: "עברו N ימי עבודה"', { skip: LATE_SKIP }, () => {
  assert.equal(lateWords(0), '');
  assert.equal(lateWords(1), 'עבר יום עבודה אחד');
  assert.equal(lateWords(5), 'עברו 5 ימי עבודה');
  const r = processTable({ clients: [client(2, { deal_at: '2026-09-20T09:00:00+03:00' })], checks: {} }, NOW).rows[0];
  const ch = r.domains.find((d) => d.key === 'char');
  assert.ok(ch.lateDays > 0);
  assert.match(ch.lateText, /^(עבר יום עבודה אחד|עברו \d+ ימי עבודה)$/);
  assert.match(r.steps['char.done'].lateText, /ימי עבודה|יום עבודה/);
  assert.ok(r.late.some((x) => x.domain === 'char' && /^אפיון, עבר/.test(x.text)));
  assert.equal(r.flags.late, true);
  assert.deepEqual(filterRows([r], { filter: 'late' }).length, 1);
});

test('a client already shot is not late on the first domains', () => {
  const c = client(3, { deal_at: '2026-08-02T09:00:00+03:00', shoot_at: '2026-09-01T10:00:00+03:00' });
  const r = clientRow(c, { checks: {} }, NOW);
  for (const k of ['char', 'sched', 'setup', 'scripts']) assert.equal(r.domains.find((d) => d.key === k).lateDays, 0, k);
  assert.equal(r.steps['sched.date'].state, 'done');
  assert.equal(r.steps['sched.date'].source, 'מהיומן');
});

test('the steps read the protocol marks that already exist', () => {
  const c = client(4, { deal_at: '2026-10-01T09:00:00+03:00', char_at: '2026-10-05T10:00:00+03:00' });
  const checks = { [c.id]: Object.fromEntries(['p04.address', 'p04.phone', 'p04.services', 'p04.audiences', 'p04.advantages', 'p04.goals', 'p04.offers', 'p04.content', 'p04.graphics', 'p04.campaigns', 'p04.special', 'p04.saved', 'p04.ended']
    .map((k) => [k, done(c.id, k)])) };
  const r = processTable({ clients: [c], checks }, NOW).rows[0];
  assert.equal(r.steps['char.done'].state, 'done');
  assert.equal(r.steps['char.done'].source, 'מהמערכת');
  assert.equal(r.steps['sales.charcall'].state, 'done');
});

test('a manual mark beats the data, the latest mark wins, and stuck makes the domain stuck', () => {
  const c = client(5);
  const marks = [
    { id: 1, client_id: c.id, step: 'char.done', state: 'done', done_on: '2026-10-19', note: null, link: null, source: 'manual', by_email: 'irit@astrateg.test', at: '2026-10-19T10:00:00Z' },
    { id: 2, client_id: c.id, step: 'char.done', state: 'stuck', done_on: null, note: 'הלקוח לא עונה', link: 'https://example.com/x', source: 'manual', by_email: 'irit@astrateg.test', at: '2026-10-20T06:00:00Z' },
    { id: 3, client_id: c.id, step: 'pkg.campaign', state: 'done', done_on: null, note: null, link: null, source: 'claude', by_email: 'ofir@astrateg.test', at: '2026-10-20T06:00:00Z' },
  ];
  const r = processTable({ clients: [c], checks: {}, marks }, NOW, { nameOf: (e) => (e.startsWith('ofir') ? 'אופיר' : 'עירית') }).rows[0];
  const s = r.steps['char.done'];
  assert.equal(s.state, 'stuck');
  assert.equal(s.manual, true);
  assert.equal(s.note, 'הלקוח לא עונה');
  assert.equal(s.source, 'ידני, עירית');
  assert.equal(s.auto.state, 'none');
  assert.equal(r.domains.find((d) => d.key === 'char').state, 'stuck');
  assert.equal(r.flags.stuck, true);
  assert.equal(r.steps['pkg.campaign'].source, 'Claude בשם אופיר');
  assert.equal(latestBy(marks, (m) => m.step).get('char.done').id, 2);
});

test('what nothing tells is "לא ידוע", never 0', () => {
  const c = client(6, { deliverables: {}, shoot_type: null });
  const r = processTable({ clients: [c], checks: {} }, NOW).rows[0];
  for (const k of ['pkg.videos', 'pkg.graphics', 'pkg.shootdays', 'pkg.campaign', 'pkg.influencers', 'ops.talk']) {
    assert.equal(r.steps[k].state, 'unknown', k);
    assert.equal(r.steps[k].stateText, 'לא ידוע', k);
  }
  assert.equal(r.counts.videos.total, null);
  assert.equal(STATE_WORDS.unknown, 'לא ידוע');
});

test('the package counts with "נערכו" and the two steps without a process', () => {
  const c = client(7, { deal_at: '2026-08-02T09:00:00+03:00', shoot_at: '2026-09-01T10:00:00+03:00' });
  const r = clientRow(c, { checks: {}, work: { videos: 10, graphics: 12 } }, NOW);
  assert.deepEqual(r.counts.videos, { done: 10, total: 24 });
  assert.equal(r.steps['pkg.videos'].state, 'work');
  assert.equal(r.steps['pkg.graphics'].state, 'done');
  assert.equal(r.steps['edit.edited'].state, 'work');
  assert.equal(r.steps['sched.cmd'].state, 'done'); // shot: the command to start the scripts was given
  assert.equal(r.steps['pkg.influencers'].value, 'ד.מ.ס');
});

test('evidence from Claude: the last talk, and the month pink only in its last 10 days', () => {
  const c = client(8, { deal_at: '2026-08-02T09:00:00+03:00', shoot_at: '2026-09-01T10:00:00+03:00' });
  const evidence = [
    { id: 1, client_id: c.id, kind: 'last_talk', value: { date: '2026-10-18' }, checked_at: '2026-10-20', source: 'claude', by_email: 'ofir@astrateg.test', at: '2026-10-20T07:00:00Z' },
    { id: 2, client_id: c.id, kind: 'month', value: { planned: 2, target: 6, failed: 1 }, checked_at: '2026-10-20', source: 'claude', by_email: 'ofir@astrateg.test', at: '2026-10-20T07:00:00Z' },
  ];
  const out = processTable({ clients: [c], checks: {}, evidence }, NOW, { nameOf: () => 'אופיר' });
  const r = out.rows[0];
  assert.equal(r.steps['ops.talk'].state, 'done');
  assert.equal(r.steps['ops.talk'].text, 'דיברנו לפני 2 ימים');
  assert.equal(r.steps['ops.talk'].checked, '2026-10-20');
  assert.equal(r.steps['ops.scheduled'].value, '2/6');
  assert.equal(r.steps['ops.scheduled'].state, 'work');
  assert.match(r.steps['ops.scheduled'].text, /סרטון אחד לא עלה/);
  assert.equal(r.flags.missingMonth, false);
  const late = processTable({ clients: [c], checks: {}, evidence }, new Date('2026-10-25T10:00:00+02:00')).rows[0];
  assert.equal(late.steps['ops.scheduled'].state, 'missing');
  assert.equal(late.flags.missingMonth, true);
  // Before the shoot it is not counted at all.
  const fresh = processTable({ clients: [client(80)], checks: {}, evidence: [{ ...evidence[1], client_id: id(80) }] }, NOW).rows[0];
  assert.notEqual(fresh.steps['ops.scheduled'].state, 'missing');
  assert.equal(fresh.flags.missingMonth, false);
});

test('"חזרה לנתון מהמערכת", the history, and back to the value before', () => {
  const c = client(20);
  const m = (n, state, note, at) => ({ id: n, client_id: c.id, step: 'setup.gfx', state, done_on: null, note, link: null, source: 'manual', by_email: 'irit@astrateg.test', at });
  const marks = [m(1, 'work', null, '2026-10-19T08:00:00Z'), m(2, 'done', 'נשלח', '2026-10-19T09:00:00Z'), m(3, 'none', AUTO_NOTE, '2026-10-20T06:00:00Z')];
  const r = processTable({ clients: [c], checks: {}, marks }, NOW).rows[0];
  assert.equal(r.steps['setup.gfx'].manual, false);
  const hist = markHistory(marks, c.id, 'setup.gfx', { nameOf: () => 'עירית' });
  assert.deepEqual(hist.map((x) => [x.from, x.to]), [['בוצע', 'הנתון מהמערכת'], ['בעבודה', 'בוצע'], ['הנתון מהמערכת', 'בעבודה']]);
  assert.equal(hist[0].by, 'עירית');
  assert.deepEqual(previousMark(hist, 0), { client_id: c.id, step: 'setup.gfx', state: 'done', done_on: null, note: 'נשלח', link: null });
  assert.equal(previousMark(hist, 2).note, AUTO_NOTE);
});

test('a mark that failed to save stays as "לא נשמר"', () => {
  const c = client(21);
  const r = processTable({ clients: [c], checks: {}, pending: [{ client_id: c.id, step: 'char.done', state: 'done', note: null }] }, NOW).rows[0];
  assert.equal(r.steps['char.done'].pending, true);
  assert.equal(r.steps['char.done'].source, 'לא נשמר');
});

test('the contract and the card disagree: both are shown', () => {
  const c = client(22);
  const r = processTable({ clients: [c], checks: {}, contracts: new Map([[c.id, { videos: 30, graphics: 12, shoot_days: 1 }]]) }, NOW).rows[0];
  assert.deepEqual(r.steps['pkg.videos'].conflict, { contract: 30, card: 24 });
  assert.match(r.steps['pkg.videos'].text, /^בחוזה 30, בכרטיס 24/);
  assert.equal(r.steps['pkg.graphics'].conflict, undefined);
  assert.equal(contractCounts({ package_id: null }), null);
});

test('tags, the accesses, the campaign since the deal, new clients only', () => {
  const c = client(23, { deal_at: '2026-08-02T09:00:00+03:00', contract_end: '2027-02-02', deliverables: { videos: 12, graphics: 9, shoot_days: 1, monthly: 48 } });
  const evidence = [
    { id: 1, client_id: c.id, kind: 'access', value: { facebook: true }, checked_at: '2026-10-19', source: 'claude', by_email: 'ofir@astrateg.test', at: '2026-10-19T07:00:00Z' },
    { id: 2, client_id: c.id, kind: 'campaign', value: { state: 'on', created: '2026-05-01', impressions: 900 }, checked_at: '2026-10-19', source: 'claude', by_email: 'ofir@astrateg.test', at: '2026-10-19T07:00:00Z' },
  ];
  const access = [{ client_id: c.id, network: 'instagram', status: 'ok' }, { client_id: c.id, network: 'tiktok', status: 'broken' }];
  const r = processTable({ clients: [c, client(24)], checks: {}, evidence, access }, NOW).rows.find((x) => x.id === c.id);
  assert.deepEqual(r.tags, ['חצי שנתי', 'איש סושיאל']);
  assert.equal(r.steps['char.access'].state, 'missing');
  assert.equal(r.steps['char.access'].text, 'חסר: טיקטוק');
  assert.equal(r.steps['pkg.campaign'].state, 'none');
  const both = processTable({ clients: [c, client(24)], checks: {} }, NOW).rows;
  assert.deepEqual(filterRows(both, { newFrom: '2026-10-01' }).map((x) => x.id), [id(24)]);
});

test('complaints: an open one makes the domain stuck', () => {
  const c = client(9);
  const r = processTable({ clients: [c], checks: {}, complaints: [{ id: 'x1', client_id: c.id, status: 'open' }, { id: 'x2', client_id: c.id, status: 'handled' }] }, NOW).rows[0];
  assert.equal(r.steps.complaints.state, 'stuck');
  assert.equal(r.steps.complaints.text, 'תלונה פתוחה');
});

test('no price, amount or login in the answer', () => {
  const c = client(10, { monthly_gross_agorot: 123456, price: 999, term_gross_agorot: 5 });
  const out = processTable({ clients: [c], checks: {}, access: [{ client_id: c.id, network: 'instagram', status: 'broken', username: 'secret.user', password: 'x' }] }, NOW);
  const text = JSON.stringify(out);
  assert.doesNotMatch(text, /agorot|price|amount|gross|₪|username|password|secret\.user|123456/);
  assert.equal(out.rows[0].steps['char.access'].state, 'missing');
  assert.equal(out.rows[0].flags.missingAccess, true);
  const q = sentQuotes([
    { id: 'q1', token: 't1', status: 'sent', created_at: '2026-10-05T09:00:00+03:00', created_by_email: 'irit@astrateg.test', first_viewed_at: '2026-10-06T09:00:00+03:00', client_name: 'עסק בדוי', monthly_gross_agorot: 500000 },
    { id: 'q2', token: 't2', status: 'sent', created_at: '2026-10-18T09:00:00+03:00', created_by_email: 'irit@astrateg.test', client_name: 'עסק אחר' },
    { id: 'q3', token: 't3', status: 'signed', signed_at: '2026-10-10T09:00:00+03:00', created_at: '2026-10-01T09:00:00+03:00', client_name: 'חתם' },
  ], NOW);
  assert.equal(q.length, 2);
  assert.equal(q[0].state, 'opened');
  assert.equal(q[0].stateText, 'נפתחה');
  assert.equal(q[0].old, true);
  assert.equal(q[1].old, false);
  assert.doesNotMatch(JSON.stringify(q), /agorot|500000/);
});

test('only active and ending clients, the late ones first, and the domain tab', { skip: LATE_SKIP }, () => {
  const out = processTable({ clients: [client(11), client(12, { deal_at: '2026-09-01T09:00:00+03:00' }), client(13, { status: 'ended' }), client(14, { archived_at: '2026-10-01' })], checks: {} }, NOW);
  assert.equal(out.rows.length, 2);
  assert.equal(out.rows[0].id, id(12));
  const d = domainRows(out.rows, 'char');
  assert.equal(d[0].row.id, id(12));
  assert.ok(d[0].domain.lateDays > 0);
});
