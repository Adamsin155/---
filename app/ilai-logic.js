// Ilai's part of "המשימות שלי" (system-plan section 3, "עילאי"): when a
// characterization ends, the card "יום אפיון: שעתיים" with one line per client
// showing only the nearest due, and inside it the first 9 graphics (2 hours), the
// Gantt skeleton and a new logo when there is none. Also his "מוכן לבדיקה" routing
// (to Ofir, the first 9 as the rest: protocol v9), "הגאנט מלא" and "קיבלתי" on the
// editor's final versions. Pure, no DOM, Israel time.
// The access check and the page setup (process 6) left this card on 28.10.2026: the whole
// process is Ofir's (the owner), in his "המשימות שלי" (app/access-check.js, app/access-check-ui.js).
import { PROCESSES, GANTT_READY, isRetired } from './protocol.js';
import { IMPORT_NOTE, finalsMark } from './protocol-logic.js';
import { qaState } from './office-marks.js';

// v13: one item (p09.file); its seven columns left the protocol.
export const GANTT_KEYS = PROCESSES.find((p) => p.id === 'p09').items.filter((i) => !isRetired(i)).map((i) => i.key);
const done = (cs, k) => ['done', 'na'].includes(cs[k]?.state);
const inWork = (c) => c.status === 'active' || c.status === 'ending';

// The day's lines of one client, each with its due (null when it has none) and done.
function lines(c, st, cs) {
  const by = new Map(st.states.map((s) => [s.proc.id, s]));
  const p05 = by.get('p05');
  const p07 = by.get('p07');
  const p09 = by.get('p09');
  const out = [
    // Returned by Ofir for fixes (protocol v9): the line is open again, with the fix's own deadline.
    { key: 'graphics', title: '9 גרפיקות', due: p07?.goalAt || p07?.dueAt || null, done: done(cs, 'p07.made') && qaState(cs, '', 'graphics9').stage !== 'fixing' },
    { key: 'gantt', title: 'שלד גאנט', due: p09?.goalAt || p09?.dueAt || null, done: !!p09?.complete },
  ];
  if (c.has_logo === false && p05?.proc.items.some((i) => i.key === 'p05.newlogo')) {
    out.push({ key: 'logo', title: 'לוגו חדש', due: p07?.goalAt || p07?.dueAt || null, done: done(cs, 'p05.newlogo') });
  }
  return out;
}

// The card: clients whose characterization ended in the last day (process 4 done
// now, not by an import) and that still have something of Ilai's day open; what
// is still open a day later is in his list as late. Each: { client, endAt, lines,
// next (the nearest open line with a due) }.
export const CARD_HOURS = 24;
export function charDay({ clients, stateOf, checks, now = new Date() }) {
  const out = [];
  for (const c of clients) {
    if (!inWork(c)) continue;
    const st = stateOf(c);
    const cs = checks[c.id] || {};
    const p4 = st.states.find((s) => s.proc.id === 'p04');
    if (!p4?.complete || !p4.completedAt || p4.proc.items.some((i) => cs[i.key]?.note === IMPORT_NOTE)) continue;
    if (now - p4.completedAt > CARD_HOURS * 36e5) continue;
    const ls = lines(c, st, cs);
    const open = ls.filter((l) => !l.done);
    if (!open.length) continue;
    const next = open.filter((l) => l.due).sort((a, b) => a.due - b.due)[0] || open[0];
    out.push({ client: c, endAt: p4.completedAt, lines: ls, next });
  }
  return out.sort((a, b) => (a.next.due || Infinity) - (b.next.due || Infinity));
}

// After the characterization day: the first 9 graphics when they are still open
// (`first`: the day's card is gone after 24 hours, the upload and its lock stay), the
// rest of the graphics, the final versions to receive ("קיבלתי"), and the Gantt to fill
// ("הגאנט מלא", which tells Irit by itself). Each batch of graphics keeps its card from
// the upload until Ofir approved (protocol v9): to make and hand over (`qa.stage`
// 'none'), with Ofir for his check ('ofir': nothing to press, the card says where it
// is and how long he has), or back with fixes ('fixing').
export function ilaiWork({ clients, stateOf, checks, now = new Date() }) {
  const day = new Set(charDay({ clients, stateOf, checks, now }).map((x) => x.client.id));
  const first = [];
  const rest = [];
  const finals = [];
  const gantt = [];
  for (const c of clients) {
    if (!inWork(c)) continue;
    const st = stateOf(c);
    const cs = checks[c.id] || {};
    const p07 = st.states.find((s) => s.proc.id === 'p07');
    if (p07 && p07.ready && !p07.complete && !day.has(c.id)) {
      const q = qaState(cs, '', 'graphics9');
      // Made and handed over as history (an import), or already approved: nothing of his.
      if (q.stage === 'fixing' || q.stage === 'ofir' || (q.stage === 'none' && !done(cs, 'p07.made'))) first.push({ client: c, state: p07, qa: q });
    }
    const p23 = st.states.find((s) => s.proc.id === 'p23');
    if (p23 && p23.ready && !p23.complete) {
      const q = qaState(cs, '', 'graphics');
      if (q.stage === 'fixing' || q.stage === 'ofir' || (q.stage === 'none' && !done(cs, 'p23.made'))) rest.push({ client: c, state: p23, qa: q });
    }
    for (const s of st.states) {
      const base = s.proc.id.replace(/^r\d+-/, '');
      const pre = s.proc.keyBase.slice(0, -base.length);
      // The final versions in the Drive, or (since 10.11.2026) the client's approval of the videos.
      const fin = finalsMark(cs, pre);
      if (base === 'p27' && fin && !done(cs, `${pre}p27.toilai`)) finals.push({ client: c, state: s, pre, n: s.proc.ctx?.round || null, at: new Date(fin.at) });
      // v13: until the system closed the scheduling (GANTT_READY; Ilai's p29.filled before v13).
      if (base === 'p29' && s.ready && !done(cs, `${pre}${GANTT_READY}`) && !done(cs, `${pre}p29.filled`)) gantt.push({ client: c, state: s, pre, n: s.proc.ctx?.round || null });
    }
  }
  return { first, rest, finals, gantt };
}
