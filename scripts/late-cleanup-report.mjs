// What the late rules of docs/ops.md, section 162 close by themselves, per client: the steps a
// later step passed ("עבר, בלי תאריך"), the ones a delivered package closed, and what is still
// late or stuck. READ ONLY: it reads two exported JSON files and prints; it writes nothing, to
// the database or anywhere else. No clean-up in the database is needed: the rules are computed
// from the marks as they are.
//
//   node scripts/late-cleanup-report.mjs clients.json protocol_checks.json [--now=2026-12-30T10:00:00+02:00]
//
// clients.json: the rows of `clients` (an array, or { clients: [...] }); protocol_checks.json:
// the rows of `protocol_checks` ({ client_id, item_key, state, note, at }). Phones, emails and
// other details in the files are never printed: only the client's id, name and the steps.
import { readFileSync } from 'node:fs';
import { clientState } from '../app/protocol-logic.js';

const args = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const nowArg = args.find((a) => a.startsWith('--now='));
if (files.length !== 2) {
  console.error('usage: node scripts/late-cleanup-report.mjs clients.json protocol_checks.json [--now=ISO]');
  process.exit(1);
}
const rows = (file, key) => {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return Array.isArray(data) ? data : data[key] || [];
};
const clients = rows(files[0], 'clients');
const checks = {};
for (const r of rows(files[1], 'protocol_checks')) (checks[r.client_id] ||= {})[r.item_key] = r;
const now = nowArg ? new Date(nowArg.slice(6)) : new Date();
if (Number.isNaN(now.getTime())) { console.error('bad --now'); process.exit(1); }

const label = (s) => `${s.proc.num} ${s.proc.title}`;
const WHY = { later: 'עבר (שלב מאוחר יותר בוצע)', package: 'החבילה נמסרה' };
let passed = 0;
let late = 0;
let stuck = 0;
let shown = 0;
for (const c of clients) {
  if (c.landing === true || !['active', 'ending'].includes(c.status)) continue;
  const s = clientState(c, checks[c.id] || {}, now);
  const closed = s.states.filter((x) => x.passed);
  const lateNow = s.states.filter((x) => x.late);
  const stuckNow = s.states.filter((x) => x.stuck);
  passed += closed.length;
  late += lateNow.length;
  stuck += stuckNow.length;
  if (!closed.length && !lateNow.length && !stuckNow.length) continue;
  shown += 1;
  console.log(`\n${c.name || c.business || c.id} (${c.id})`);
  for (const x of closed) console.log(`  נסגר: ${label(x)} · ${WHY[x.passed] || x.passed}`);
  for (const x of lateNow) console.log(`  באיחור: ${label(x)}`);
  for (const x of stuckNow) console.log(`  תקוע: ${label(x)}${x.turn ? ' · אצל הלקוח' : ' · ממתין'}`);
}
console.log(`\nלקוחות ברשימה: ${shown} · שלבים שנסגרו: ${passed} · באיחור: ${late} · תקועים: ${stuck}`);
console.log('לא נכתב דבר. אין צורך בניקוי במסד: הכללים מחושבים מהסימונים כפי שהם.');
