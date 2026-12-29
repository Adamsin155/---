// generated — edit app/ instead. Source: app/production.js. Regenerate: node scripts/sync-functions.mjs
// The production pages (stage 3, part 2; docs/plan/system-plan.md §3: העורכים,
// ניראל, אלי, and Lior's shoot-day mode) as pure logic: no DOM, no network, Israel
// time only (tz.js). The pages (app/editor.js, app/shoot.js), the reminder rules
// (app/reminder-rules.js, also in the edge function) and the unit tests read the
// same functions.
//
// Everything a person marks is a protocol check (public.protocol_checks), keyed by
// a stable key (never renamed or reused; docs/protocols/README.md). Existing items
// are used where they exist; the states between them are process marks, like the
// existing `pNN.wait` and `pNN.pause`. In a shoot round the keys carry its prefix
// ('r2.p22.received'). The marks added here:
//   p22.missing  the editor reported a missing logo / phone / footage / scripts (note
//                JSON { what, note, notes, have, of, going, to }; MISSING_WHAT below). A
//                blocking one holds while the process waits (p22.wait, and p24/p27
//                with it), so the deadline is "חסום", not late (decision 3 moves it on
//                by the blocked time); a going one (22.10.2026) leaves the clock running
//   p27.fixed    the client's fixes done so far (note JSON { videos: [n] }); all of
//                them = the existing item p27.fixes
//   p16.brief    Lior's briefing to Eli (note JSON { label, notes }): the drive label
//   p17b.brollq  Eli's answer to "הבי־רול גמור?" 15 minutes before (note 'yes' | 'no')
//   p18.shot     Lior's counter "צולמו X מתוך Y" (note JSON { videos: [1, 2, …] })
//   p18.quiet    Lior started the shoot's quiet mode himself (Eli had not arrived yet)
//   p18.count    a day without influencers (25.10.2026): how many videos Lior shoots that
//                day (note JSON { videos: N }); the counter and the closing lock use it
// Ofir's returns for fixes and the editor's "תוקן" are the office's marks
// (app/office-marks.js: p25.return.N, p25.fixed.N.I, p25.fixed.N; marking the
// videos ready again, p24.notify, after a return counts as fixed too), and Ilai's
// "קיבלתי" on the final versions is the item p27.toilai (protocol v5).
// The existing items they sit with: p22.check.footage / scripts, p22.self.* (spelling, sound,
// exposure) + p24.folder + p24.drive + p24.notify ("מוכן לבדיקה"; protocol v14: "התקבל הכונן",
// the logo and phone checks, p22.edited, three self-checks, three of the critical mistakes and
// p24.dropbox left, `retired: 14`, and are never written), p27.notes (Irit: the client's notes, JSON { videos: [{ n, text }] } or
// plain text), p27.fixes, p27.final (button 4) and Ilai's p27.toilai, p16.photographer (Eli's
// "קיבלתי" on the briefing), p17b.arrived / p17b.drive (arrival), p17b.gear (the
// gear list), p19b.folders / complete / opens / cards / handed (the finish),
// p19b.notes (Eli's notes for the editor, in its note), p19.testimonial / p19.took
// (Lior's side of the handoff) and p22.pause (note JSON { stage, left, why, for,
// task }: `for` is whoever asked for the urgent task, "עצירה לבקשת <שם>").
import { PEOPLE, WORK_HOURS, CRITICAL_MISTAKES, PHOTOGRAPHERS, SOLO, isEditorOf, editorNames, isSolo, eliFilms, photographerOf, crewWords, isStarDay, starShort, PROCESSES, isRetired } from './protocol.js';
import { editingDaysOf } from './protocol-versions.js';
import {
  roundsOf, roundContext, businessDaysBetween, parseDate, erevOn, IMPORT_NOTE, addBusinessDays, isBusinessDay, nextWorkMoment,
  inLanding, workFloor,
} from './protocol-logic.js';
import { partsIL, dayKeyIL, daysBetweenIL, atTimeIL, endOfDayIL, addDaysIL } from './tz.js';
import { qaState, qaRounds, readTodo, TODO_KEY } from './office-marks.js';
import { businessPhoneOf, logoUrlOf, closingLine, validUrl } from './characterization.js';

const MIN = 6e4;
const HOUR = 36e5;
const pad = (n) => String(n).padStart(2, '0');

// ── Words for days and times (Israel time) ──
export const WEEKDAY_LONG = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const clockText = (d) => { const p = partsIL(d); return `${pad(p.hour)}:${pad(p.minute)}`; };
const isEndOfDay = (d) => { const p = partsIL(d); return p.hour === 23 && p.minute === 59; };
// "היום", "מחר", "רביעי", or "רביעי 14.10" when it is a week or more away (or past).
export function dayWords(d, now = new Date()) {
  if (!d) return '';
  const days = daysBetweenIL(now, d);
  const p = partsIL(d);
  if (days === 0) return 'היום';
  if (days === 1) return 'מחר';
  if (days === -1) return 'אתמול';
  if (days > 1 && days < 7) return WEEKDAY_LONG[p.weekday];
  return `${WEEKDAY_LONG[p.weekday]} ${p.day}.${p.month}`;
}
// A deadline in words with its hour: a deadline at the end of a day is the end of
// that office day (18:00, or 13:00 on erev chag), as the plan writes it
// ("אצל אופיר עד רביעי 18:00"); any other deadline keeps its own time.
export function dueWords(d, now = new Date()) {
  if (!d) return '';
  const hour = isEndOfDay(d) ? `${pad(erevOn(d) ? WORK_HOURS.erevEnd : WORK_HOURS.end)}:00` : clockText(d);
  return `${dayWords(d, now)} ${hour}`;
}
// The end of the office day an event falls in (or of the next one, after hours):
// "the same business day" for a reminder.
export function nextWorkClose(d) {
  const m = nextWorkMoment(d);
  return atTimeIL(m, erevOn(m) ? WORK_HOURS.erevEnd : WORK_HOURS.end);
}
// "יום ה׳ 15.10" style for a shoot date.
export const dateWords = (d) => { const p = partsIL(d); return `יום ${WEEKDAY_LONG[p.weekday]} ${p.day}.${p.month}`; };

// ── Day X of 3 ─────────────────────────────
// The editing day: business days since the assignment, the assignment day itself not
// counted (the count starts the next business day). 0 on the assignment day.
export const editingDay = (assignedAt, now = new Date()) => (assignedAt ? businessDaysBetween(assignedAt, now) : 0);
// `of`: the editing days of the client (editingDaysOf: 2 since protocol v11, 3 before).
export function editingDayText(n, now = new Date(), assignedAt = null, of = 3) {
  if (n <= 0) {
    const first = assignedAt ? addBusinessDays(assignedAt, 1) : null;
    return `יום השיוך · יום 1 מתוך ${of} מתחיל ${first ? dayWords(first, now) : 'ביום העסקים הבא'}`;
  }
  if (n <= of) return `יום ${n} מתוך ${of}`;
  if (n <= 4) return `יום ${n} · תיקוני הלקוח`;
  return `יום ${n} · אחרי יום 4`;
}

// Videos for one shoot day: the package's videos, split over its shoot days.
export function videosPerDay(client) {
  const d = client?.deliverables || {};
  const videos = Number(d.videos) || 0;
  if (!videos) return null;
  const days = Math.max(1, Number(d.shoot_days) || 1);
  return Math.ceil(videos / days);
}

// How many scripts a client has (21.10.2026). Lior writes them in Google Docs (links.scripts);
// the office writes the number beside the link ("כמה תסריטים": deliverables.scripts). Without
// a number, the scripts written in the system count (systemN); null when nothing is known.
export function scriptsCountOf(client, systemN = 0) {
  const v = client?.deliverables?.scripts;
  if (v !== undefined && v !== null && v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0) return Number(v);
  return systemN > 0 ? systemN : null;
}

// ── Reading marks ──────────────────────────
// The words a person wrote on a check (Eli's notes, the drive label, a 12א point),
// never the notes the system writes (imported history, a whole process marked at once).
const SYSTEM_NOTES = new Set([IMPORT_NOTE, 'בסימון כל התהליך', 'בעמוד העריכה', 'בסגירת יום הצילום', 'בתדריך לאלי']);
export function noteOf(check) {
  if (!check || check.state !== 'done') return '';
  const t = String(check.note || '').trim();
  return SYSTEM_NOTES.has(t) ? '' : t;
}
const done = (checks, key) => checks?.[key]?.state === 'done';
const resolved = (checks, key) => ['done', 'na'].includes(checks?.[key]?.state);
const atOf = (checks, key) => (done(checks, key) ? new Date(checks[key].at) : null);
const laterOf = (at, floor) => (at && floor && at < floor ? floor : at);
const json = (note) => { try { const v = JSON.parse(note); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const nums = (list) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
// Per-video notes, as [{ n, text }], from { videos: [...] } (a video may be a number,
// a string or { n, text }); plain text, with no per-video list, is kept as `text`.
function videoNotes(note) {
  const v = json(note);
  if (!v) return { videos: [], text: String(note || '').trim() };
  const videos = (Array.isArray(v.videos) ? v.videos : []).map((x, i) => {
    if (typeof x === 'number') return { n: x, text: '' };
    if (typeof x === 'string') return { n: i + 1, text: x };
    return { n: Number(x?.n) || i + 1, text: String(x?.text || '').trim() };
  }).filter((x) => x.n > 0);
  return { videos, text: String(v.text || '').trim(), round: Number(v.round) || null, due: v.due || null };
}

// The client's notes (Irit types them per video, process 27).
export function clientNotesOf(checks, pre = '') {
  const r = checks?.[`${pre}p27.notes`];
  if (!r || r.state !== 'done') return null;
  const v = videoNotes(r.note);
  return { at: new Date(r.at), videos: v.videos, text: v.text };
}
export function clientFixedOf(checks, pre = '') {
  return new Set(nums(json(checks?.[`${pre}p27.fixed`]?.note)?.videos));
}
export const clientFixedNote = (videos) => JSON.stringify({ videos: nums(videos) });

// "חסר לוגו / טלפון / חומר": what the editor reported missing (p22.missing, note JSON
// { what, note, notes, have, of, going }). Two kinds (Anna and Irit, 22.10.2026):
//   - going: the editing goes on and its clock runs ("קיבלתי את הכונן והתחלתי" with a
//     line answered "חסר", or "לדווח, והעריכה ממשיכה"); no wait. Irit is rung, and for
//     part of the footage Lior gets a task (materialTask).
//   - blocked ("לעצור את העריכה", until 5.11.2026): gone. Nothing stops the editing (the owner:
//     "כל אחד יש לו את המשימה שלו לעשות ואף אחד לא חוסם אף אחד"); a report made that way
//     before reads as one made while the editing goes on, and its old wait does not hold the
//     deadline (protocol-logic.js waitOf).
// `notes` is what the editor wrote under each missing thing ({ logo: 'מטושטש' });
// `have`/`of`: the footage there is for `have` of the editor's `of` videos.
// 'upload': a video does not go up into the system (uploading there is optional: the
// videos are handed over in the client's Drive; a failed upload can still be reported).
export const MISSING_WHAT = [['logo', 'לוגו'], ['phone', 'טלפון העסק'], ['footage', 'חומר צילום'], ['scripts', 'תסריטים וסדר הסרטונים'], ['upload', 'העלאה למערכת (לא עובדת)']];
export const missingText = (what) => MISSING_WHAT.filter(([k]) => (what || []).includes(k)).map(([, l]) => l).join(', ');
// The start check each missing thing stands for (START_CHECKS). v14: the logo and phone checks left
// (`retired: 14`): a missing logo or phone can still be reported, and closes with "הגיע הכול" or
// "מוכן לבדיקה", never by writing the retired check.
export const CHECK_OF = { footage: 'p22.check.footage', scripts: 'p22.check.scripts' };
export const missingKeyOf = (check) => Object.keys(CHECK_OF).find((k) => CHECK_OF[k] === check) || null;
export const NOTE_MAX = 200; // what is missing, per line
// Who gets the report (the owner, 29.10.2026: "שיהיה להם אופציה ... לשלוח דיווח לאופיר או
// ליאור"). Irit stays the default, as before; only these three can be chosen. Anything else
// in the note (an old report, or a value typed by hand) reads as Irit, so the ring the
// reminders function sends goes to one of the three and never to anyone else.
export const REPORT_TO = [['irit', 'עירית'], ['lior', 'ליאור'], ['ofir', 'אופיר']];
export const reportTo = (v) => (REPORT_TO.some(([k]) => k === v) ? v : 'irit');
export const reportToName = (v) => REPORT_TO.find(([k]) => k === reportTo(v))[1];
// "עירית קיבלה הודעה" / "ליאור קיבל הודעה".
export const reportGot = (v) => `${reportToName(v)} ${reportTo(v) === 'irit' ? 'קיבלה' : 'קיבל'}`;
const cleanNotes = (notes, what) => Object.fromEntries(Object.entries(notes && typeof notes === 'object' ? notes : {})
  .map(([k, t]) => [k, String(t ?? '').trim().slice(0, NOTE_MAX)]).filter(([k, t]) => t && what.includes(k)));
const videoCount = (n) => (Number.isInteger(n) && n >= 0 && n <= 999 ? n : null);
function readReport(m) {
  const v = json(m.note) || {};
  const what = Array.isArray(v.what) ? v.what : [];
  const have = what.includes('footage') ? videoCount(v.have) : null;
  return {
    at: new Date(m.at), what, note: String(v.note || ''), notes: cleanNotes(v.notes, what),
    have, of: have === null ? null : videoCount(v.of) || null, going: v.going === true, to: reportTo(v.to), by_email: m.by_email,
  };
}
// A report that stopped the editing: none since 5.11.2026 (kept for the callers: always null).
export function missingOf() {
  return null;
}
// The report made while the editing goes on, until it is closed ("הגיע הכול", or "מוכן לבדיקה").
// A thing whose start check is marked since (its row's "סיימתי" on the client card, 29.10.2026)
// has arrived: it drops out, and with nothing left the report is closed.
export function reportOf(checks, pre = '') {
  const m = checks?.[`${pre}p22.missing`];
  if (!m || m.state !== 'done') return null;
  const r = readReport(m);
  const what = r.what.filter((k) => !CHECK_OF[k] || checks?.[pre + CHECK_OF[k]]?.state !== 'done');
  if (!what.length) return null;
  if (what.length === r.what.length) return r;
  return { ...r, what, notes: cleanNotes(r.notes, what), have: what.includes('footage') ? r.have : null, of: what.includes('footage') ? r.of : null };
}
// "לא התקבל" on a row of the client card (the owner, 29.10.2026; p22.check.logo / phone /
// footage / scripts): the start check's key → { pre, k } ('r2.p22.check.logo' →
// { pre: 'r2.', k: 'logo' }), or null for any other row.
export function checkRowOf(key) {
  const m = /^((?:r\d+\.)?)(p22\.check\.[a-z]+)$/.exec(String(key || ''));
  const k = m ? missingKeyOf(m[2]) : null;
  return k ? { pre: m[1], k } : null;
}
// The note of p22.missing after "לא התקבל" on one row: added to the report made while the
// editing goes on (what it names already stays, with its words), to whom the editor chose.
export function rowReportNote(checks, pre, k, { note = '', to = 'irit' } = {}) {
  const r = reportOf(checks, pre);
  const what = MISSING_WHAT.map(([x]) => x).filter((x) => x === k || r?.what.includes(x));
  const notes = { ...(r?.notes || {}) };
  const said = String(note || '').trim();
  if (said) notes[k] = said; else if (!r?.what.includes(k)) delete notes[k];
  return missingNote(what, r?.note || '', { notes, have: r?.have ?? null, of: r?.of ?? null, going: true, to });
}
export const missingNote = (what, note = '', { notes = null, have = null, of = null, going = false, to = 'irit' } = {}) => {
  const n = cleanNotes(notes, what);
  const h = what.includes('footage') ? videoCount(have) : null;
  return JSON.stringify({
    what, note: String(note || '').trim(), ...(Object.keys(n).length ? { notes: n } : {}),
    ...(h !== null ? { have: h, of: videoCount(of) || null } : {}), ...(going ? { going: true } : {}),
    ...(reportTo(to) !== 'irit' ? { to: reportTo(to) } : {}),
  });
};
// "חומר ל־14 מתוך 36" (or "חומר ל־14 סרטונים" when the editor's part is not known).
export const materialText = (have, of) => `חומר ל־${have}${of ? ` מתוך ${of}` : ' סרטונים'}`;
// Each missing thing with the words written under it: "לוגו (מטושטש), חומר צילום (חומר ל־14 מתוך 36)".
export function missingWords(r) {
  if (!r) return '';
  return MISSING_WHAT.filter(([k]) => r.what.includes(k)).map(([k, l]) => {
    const extra = [k === 'footage' && r.have !== null ? materialText(r.have, r.of) : null, r.notes?.[k] || null].filter(Boolean);
    return extra.length ? `${l} (${extra.join(', ')})` : l;
  }).join(', ');
}
// The reason written on the processes' wait while blocked.
export const blockedReason = (what) => `חסר לעורך: ${missingText(what) || 'חומר'}`;
// Part of the footage is missing: Lior plans the rest (a completion or a shoot day). One open
// task per shoot round, due the next business day; found again by its title.
export const MATERIAL_TITLE = 'להשלים חומר';
export const materialPrefix = (round = 1) => `${MATERIAL_TITLE}${round > 1 ? ` (סבב ${round})` : ''}:`;
export function materialTask(client, round, r, now = new Date()) {
  const said = r.notes?.footage ? ` (${r.notes.footage})` : '';
  return {
    client_id: client.id, owner: 'lior', urgent: false, due_on: dayKeyIL(addBusinessDays(now, 1)),
    title: `${materialPrefix(round)} יש ל־${r.have}${r.of ? ` מתוך ${r.of}` : ' סרטונים'}${said} — לקבוע השלמה/יום צילום`.slice(0, 500),
  };
}
export const isMaterialTask = (t, round = 1) => !t.done_at && t.owner === 'lior' && String(t.title || '').startsWith(materialPrefix(round));
// The editor's processes that stop (and move on) while the editing is blocked.
export const BLOCKS = ['p22', 'p24', 'p27'];

// The editing pause (the existing p22.pause mark), with whoever asked for the task.
export function pauseText(p) {
  if (!p) return '';
  const who = p.for && PEOPLE[p.for] ? PEOPLE[p.for].name : null;
  return who ? `עצירה לבקשת ${who}` : 'העריכה נעצרה';
}
export const pauseNote = ({ stage, left, why = '', for: forWhom = null, task = null }) => JSON.stringify({
  stage: String(stage || '').trim(), left: String(left || '').trim(), why: String(why || '').trim(),
  ...(forWhom ? { for: forWhom } : {}), ...(task ? { task } : {}),
});

// ── The editor's cases ─────────────────────
// Each editing job of `person`: the client's main editing and every shoot round
// that is theirs, once assigned (22א), as the main editor or the second one.
// `state` is clientState() of the client.
export function editingCases(client, checks, person, state) {
  if (!person || !client || !(client.status === 'active' || client.status === 'ending')) return [];
  const jobs = [{ n: 1, pre: '', ctx: client },
    ...roundsOf(client).map((r) => ({ n: r.n, pre: `r${r.n}.`, ctx: roundContext(client, r) }))];
  const out = [];
  for (const j of jobs) {
    if (!isEditorOf(j.ctx, person) || !done(checks, `${j.pre}p22a.assigned`)) continue;
    const pid = (b) => (j.pre ? `r${j.n}-${b}` : b);
    const st = (b) => state?.states.find((s) => s.proc.id === pid(b)) || null;
    out.push({
      key: `${client.id}:${j.n}`, client, round: j.n, pre: j.pre, ctx: j.ctx,
      // "יום X מתוך 3" of a client that came from the old system: from its activation,
      // and not counted at all while it is in landing.
      assignedAt: inLanding(client) ? null : laterOf(atOf(checks, `${j.pre}p22a.assigned`), workFloor(client)),
      p22: st('p22'), p24: st('p24'), p25: st('p25'), p27: st('p27'), todo: readTodo(checks?.[TODO_KEY(j.pre)]),
    });
  }
  return out;
}

// Ilai received the final versions: his "קיבלתי" (the item p27.toilai, protocol v5),
// or he already began scheduling or the Gantt with them (28, 29).
export const ilaiGot = (checks, pre = '') => ['p27.toilai', 'p28.scheduled', 'p29.filled', 'p28.auto'].some((k) => done(checks, pre + k)); // p28.auto: GANTT_READY (v13)

// The state of one editing job: the four buttons of §3 in order.
//   editing      from the assignment (protocol v14: no "ממתין לכונן" / "קיבלתי את הכונן"
//                step; "התקבל הכונן", p22.received, left) → (2) "מוכן לבדיקה"
//   qa           with Ofir (first check, or again after a round of fixes)
//   fixes        Ofir returned it (p25.return.N): per-issue "תוקן" / "סמן הכול תוקן"
//                (app/office-ui.js fixList) → back to Ofir
//   client       Ofir approved; with the client
//   clientFixes  the client's notes: per video → p27.fixes
//   final        → (4) "תיקונים הושלמו, הגרסאות הסופיות בדרייב"
//   ilai         with Ilai until he marks "קיבלתי"
//   done         closed: Ilai got it, or the client approved the videos (p27.approved)
// `blocked` (a missing logo / phone / footage that stopped the editing), `report` (one
// reported while the editing goes on) and `paused` can sit on any open state.
export function editorState(job, checks) {
  const k = (x) => `${job.pre}${x}`;
  const is = (x) => done(checks, k(x));
  // Nothing is blocked or paused since 5.11.2026: an old p22.pause mark or blocking report is ignored.
  const base = { blocked: null, report: reportOf(checks, job.pre), paused: null };
  // The client approved the videos (p27.approved, Irit; the owner, 10.11.2026): the job left the
  // editor, nothing of 27 is asked of them any more (`passedIf` on p27.fixes and p27.final).
  if (ilaiGot(checks, job.pre) || is('p27.approved')) return { ...base, key: 'done', blocked: null, report: null, paused: null };
  if (is('p27.final')) return { ...base, key: 'ilai' };
  if (is('p25.approved')) {
    const notes = clientNotesOf(checks, job.pre);
    if (resolved(checks, k('p27.fixes'))) return { ...base, key: 'final', notes };
    if (notes) return { ...base, key: 'clientFixes', notes, fixed: clientFixedOf(checks, job.pre) };
    return { ...base, key: 'client' };
  }
  const q = qaState(checks || {}, job.pre, 'videos');
  if (q.stage === 'fixing') return { ...base, key: 'fixes', ret: q.open, qa: q };
  if (q.stage === 'ofir') return { ...base, key: 'qa', since: q.readyAt, round: q.round };
  return { ...base, key: 'editing' };
}
export const STATE_TEXT = {
  waiting: 'ממתין לכונן', editing: 'בעריכה', qa: 'אצל אופיר לבקרה', fixes: 'תיקונים מאופיר',
  client: 'אצל הלקוח לאישור', clientFixes: 'תיקוני הלקוח', final: 'לסגירה', ilai: 'אצל עילאי', done: 'הושלם',
};
// Button 4 is open only when Ofir approved and the client's fixes are done (once the client
// approved, the job is closed for the editor: 'done').
export const canFinish = (st) => st?.key === 'final';

// The items no protocol version retired (an editor never writes a retired key: the database refuses it).
const LIVE = new Set(PROCESSES.filter((p) => !isRetired(p)).flatMap((p) => p.items.filter((i) => !isRetired(i)).map((i) => i.key)));
export const isLiveItem = (key) => LIVE.has(String(key).replace(/^r\d+\./, ''));
// The checks of the material (protocol v14: two; the logo and phone checks left). They are asked in
// "מוכן לבדיקה", as there is no start step any more.
export const START_CHECKS = [
  ['p22.check.footage', 'כל חומרי הצילום בכונן'], ['p22.check.scripts', 'התסריטים וסדר הסרטונים ברורים'],
  ['p22.check.logo', 'יש לוגו תקין של העסק'], ['p22.check.phone', 'יש טלפון תקין של העסק'],
].filter(([k]) => isLiveItem(k));
// (2) the short self-check before "מוכן לבדיקה", each an existing item.
export function selfCheck(needsDropbox) {
  return [
    ['p22.self.spelling', 'אין שגיאות כתיב: כתוביות, כותרות, שמות, טלפונים ומחירים'],
    ['p22.self.closing', 'סגיר עם הלוגו והטלפון הנכונים של העסק, בלי תוספות'],
    ['p22.self.broll', 'אותה תבנית בי־רול בלא יותר מ־3 סרטונים'],
    ['p22.self.complete', 'כל כמות הסרטונים הושלמה ותואמת לתסריטים'],
    ['p24.drive', 'כל הסרטונים בדרייב של הלקוח ונפתחים, בלי גרסאות ישנות'],
    ...(needsDropbox ? [['p24.dropbox', 'הסרטונים הועלו גם ל־Dropbox']] : []),
    // Protocol v10: the five critical mistakes (the head of the editors' written protocol), each one tap.
    ...CRITICAL_MISTAKES.map(([k, , l]) => [`p22.self.${k}`, l, 'critical']),
  ].filter(([k]) => isLiveItem(k)); // v14: what the editors marked "מיותר" is not asked
}
// What "מוכן לבדיקה" marks: the self-check, and the notice to Ofir (last: its time starts his
// one-hour clock, app/reminder-rules.js `qa`). v14: p22.edited left; the Drive (p24.drive) says it.
export const readyKeys = (needsDropbox) => [...selfCheck(needsDropbox).map(([k]) => k), 'p24.notify'];
// Dropbox is needed when the office put the client's Dropbox link in the card.
export const needsDropbox = (client) => !!String(client?.links?.dropbox || '').trim();

// ── What the editor needs from the business ──
// The business phone and the logo link come from the characterization form
// (public.characterizations.fields.phone / .logo_url, app/characterization.js);
// the client's own phone (clients.phone) is never read here. A logo link the office
// put in the card's links is the fallback. A logo FILE uploaded to the client's files
// (public.client_files, kind 'logo') comes first: `logoFile` is its row (the page
// signs a download link for it), and `logo` the link, when there is one.
// `hasLogo` is what the start check "יש לוגו תקין של העסק" stands on.
export function sheetOf(client, charRow = null, logoFile = null) {
  const phone = businessPhoneOf(charRow) || '';
  const cardLogo = String(client?.links?.logo || '').trim();
  const logo = logoUrlOf(charRow) || (validUrl(cardLogo) ? cardLogo : '');
  const file = logoFile?.storage_path ? logoFile : null;
  return { phone, logo, logoFile: file, hasLogo: !!(file || logo), closing: phone ? closingLine(phone) : '' };
}
export { closingLine };

// ── The editor's own numbers (no leaderboard) ──
// On time: of the editing processes they closed (22, 24, 27; rows of
// health.closedProcesses), how many met the deadline.
export function onTimeOf(rows, person) {
  const mine = (rows || []).filter((r) => ['p22', 'p24', 'p27'].includes(r.key) && (r.people || []).includes(person));
  const onTime = mine.filter((r) => r.onTime).length;
  return { done: mine.length, onTime, rate: mine.length ? onTime / mine.length : null };
}
// First pass: of the videos Ofir decided on the first time, how many he did not
// return. Per job: the first return (p25.return.1, its videos, or the whole batch
// when it names none), or an approval with no return.
export function firstPassOf(jobs) {
  let videos = 0;
  let first = 0;
  for (const j of jobs) {
    const total = Number(j.videos) || 0;
    if (!total || (!j.firstReturn && !j.approved)) continue;
    const back = j.firstReturn ? Math.min(total, j.firstReturn.videos?.length || total) : 0;
    videos += total;
    first += total - back;
  }
  return { videos, first, rate: videos ? first / videos : null };
}
// The first return of a job (round 1 of app/office-marks.js), as { videos: [n] }:
// the numbered videos its issues name (an issue without a number: the whole batch).
export function firstReturnOf(checks, pre = '') {
  const r = qaRounds(checks || {}, pre, 'videos')[0];
  if (!r) return null;
  const refs = r.issues.map((x) => Number(String(x.ref).replace(/[^\d]/g, '')));
  return { videos: refs.length && refs.every((n) => Number.isInteger(n) && n > 0) ? nums(refs) : [] };
}
export const percent = (rate) => (rate === null || rate === undefined ? '—' : `${Math.round(rate * 100)}%`);

// ── Nirel's briefs ─────────────────────────
// Finishing a brief task: what was done (required), what is left, and a link to the
// result (the field is still named `drive` in the saved result).
export function briefResultErrors(v) {
  const out = {};
  if (!String(v.done || '').trim()) out.done = 'כתבו בקצרה מה בוצע.';
  const link = String(v.drive || '').trim();
  if (!link) out.drive = 'הדביקו קישור לתוצר.';
  else if (!/^https:\/\/\S+$/i.test(link)) out.drive = 'קישור מלא, שמתחיל ב־https://.';
  else if (/password|passwd|pwd=|token=|key=/i.test(link)) out.drive = 'קישור בלי סיסמה או קוד.';
  return out;
}
export const briefResult = (v, now = new Date()) => ({
  done: String(v.done || '').trim().slice(0, 1000), left: String(v.left || '').trim().slice(0, 1000),
  drive: String(v.drive || '').trim().slice(0, 500), client: !!v.client, at: now.toISOString(),
});
// What opens when a brief task is finished:
//   something left → a follow-up for whoever asked, the next business day;
//   work that goes to the client (graphics, a problem client) → Ofir checks first,
//   then Irit sends (decision 19): Ofir's task carries `route: 'irit'`, and closing
//   it opens Irit's (the database does that: 20260930140000_production.sql).
export function briefFollowups(task, result, requester, now = new Date()) {
  const out = [];
  const asker = requester && requester !== task.owner && PEOPLE[requester] && requester !== 'editor' && requester !== 'eli' ? requester : 'lior';
  const nextDay = dayKeyIL(addBusinessDays(now, 1));
  if (result.left) {
    out.push({
      client_id: task.client_id, owner: asker, due_on: nextDay,
      title: `המשך אחרי ${PEOPLE[task.owner]?.name || ''}: ${task.title}`.slice(0, 500),
      brief: { problem: `נשאר: ${result.left}`, result: `בוצע: ${result.done}`, materials: result.drive },
    });
  }
  if (result.client) {
    out.push({
      client_id: task.client_id, owner: 'ofir', due_on: dayKeyIL(now),
      title: `לבדוק לפני שליחה ללקוח: ${task.title}`.slice(0, 500),
      brief: { problem: `עבודה של ${PEOPLE[task.owner]?.name || ''} שיוצאת ללקוח. אחרי האישור עירית שולחת.`, result: result.done, materials: result.drive, route: 'irit' },
    });
  }
  return out;
}
// Prefilled pause for an urgent task taken while editing: the stage and what is left.
export function pausePrefill(job, st, now = new Date()) {
  const day = editingDay(job.assignedAt, now);
  const stage = `${STATE_TEXT[st?.key] || 'בעריכה'}${day > 0 ? ` · ${editingDayText(day, now, null, editingDaysOf(job.client))}` : ''}`;
  const videos = videosPerDay(job.ctx);
  const due = job.p24?.goalAt || job.p24?.dueAt; // the editor's own goal (section 162)
  const open = st?.key === 'fixes' ? (st.ret?.issues?.length || 0) - (st.ret?.fixed?.size || 0) : 0;
  const left = st?.key === 'fixes' ? `תיקונים מאופיר (${open === 1 ? 'תיקון אחד' : open > 1 ? `${open} תיקונים` : 'כל התיקונים'})`
    : st?.key === 'clientFixes' ? 'תיקוני הלקוח'
      : `${videos ? `${videos} סרטונים` : 'הסרטונים'}${due ? `, אצל אופיר עד ${dueWords(due, now)}` : ''}`;
  return { stage, left };
}

// ── Shoot days (Eli, and Lior's shoot-day mode) ──
// Each shoot (the main one and every round) with its own key prefix.
export function shootCases(client) {
  if (!client || !(client.status === 'active' || client.status === 'ending')) return [];
  const list = [{ n: 1, pre: '', ctx: client }, ...roundsOf(client).map((r) => ({ n: r.n, pre: `r${r.n}.`, ctx: roundContext(client, r) }))];
  // `solo`: a day without influencers (25.10.2026); `crew`: who films it; `eli`: whether it is Eli.
  // `natali`: a day like Natali's (hers, Niro's or "הצל"'s since 28.10.2026), `star` its name.
  return list.map((x) => ({
    ...x, key: `${client.id}:${x.n}`, client, shootAt: parseDate(x.ctx.shoot_at), natali: isStarDay(x.ctx.shoot_type), star: starShort(x.ctx.shoot_type),
    solo: isSolo(x.ctx), crew: photographerOf(x.ctx), eli: eliFilms(x.ctx),
  }))
    .filter((x) => x.shootAt);
}
// Eli arrives an hour before the influencers (shoot_at is their arrival). On a day without
// influencers shoot_at is the shoot's own time, and the photographer arrives then.
export const arrivalOf = (shootAt, solo = false) => (solo ? new Date(shootAt.getTime()) : new Date(shootAt.getTime() - HOUR));
// Length of the shooting window: Natali 3 hours; Denis, Michel and Semyon 5.5 hours (20, 21);
// a day without influencers SOLO.minutes (protocol.js).
export const windowMinutes = (natali, solo = false) => (solo ? SOLO.minutes : natali ? 180 : 330);
// "אליאל" / "אלי": the photographer of a shoot case.
export const photographerName = (sc) => PHOTOGRAPHERS[sc?.crew || 'eli'].name;
// Navigation links for an address (Waze, Google Maps).
export function navLinks(address) {
  const a = String(address || '').trim();
  if (!a) return null;
  const q = encodeURIComponent(a);
  return { waze: `https://waze.com/ul?q=${q}&navigate=yes`, maps: `https://www.google.com/maps/dir/?api=1&destination=${q}` };
}
// The day's timeline, with the time-management prompts (§3, 20, 21).
export function timeline(sc) {
  const t = sc.shootAt.getTime();
  const at = (min) => new Date(t + min * MIN);
  // A day without influencers: the team arrives at the shoot's time and starts with the business's B-roll.
  if (sc.solo) {
    return [
      { key: 'start', at: at(0), label: `${crewWords(sc.ctx)} מגיעים · בי־רול של העסק ואז הסרטונים` },
      { key: 'end', at: at(windowMinutes(false, true)), label: 'סוף החלון' },
    ];
  }
  const list = [
    ...(sc.natali ? [{ key: 'makeup', at: at(-120), label: `המאפרת בבית של ${sc.star || 'נטלי'}` }] : []),
    { key: 'eli', at: at(-60), label: 'אלי מגיע · בי־רול של העסק' },
    { key: 'influencers', at: at(0), label: 'המשפיענים מגיעים' },
    ...(sc.natali
      ? [{ key: 'hourLeft', at: at(120), label: 'נותרה שעה', prompt: true }]
      : [{ key: 'begin', at: at(30), label: 'להתחיל לצלם', prompt: true }, { key: 'progress', at: at(240), label: 'בדיקת התקדמות', prompt: true }]),
    { key: 'end', at: at(windowMinutes(sc.natali)), label: 'סוף החלון' },
  ];
  return list.sort((a, b) => a.at - b.at);
}
// The counter: the numbered videos shot so far.
export const shotOf = (checks, pre = '') => nums(json(checks?.[`${pre}p18.shot`]?.note)?.videos);
export const shotNote = (videos) => JSON.stringify({ videos: nums(videos) });
export const nextVideo = (shot) => (shot.length ? Math.max(...shot) + 1 : 1);
export const counterText = (n, y) => (y ? `צולמו ${n} מתוך ${y}` : `צולמו ${n}`);

// ── A day without influencers: Lior's number for the day (25.10.2026) ──
// There is no package share to count against (some clients have such a day every month), so
// Lior writes how many videos are shot that day, before the start or at it ("כמה סרטונים
// מצלמים היום", app/shoot.js). The mark p18.count (the round's own key in a round), note JSON
// { videos: N }. The counter counts against it and the closing lock asks for it.
export const COUNT_KEY = 'p18.count';
export const COUNT_MAX = 99;
export function dayCountOf(checks, pre = '') {
  const c = checks?.[`${pre}${COUNT_KEY}`];
  if (!c || c.state !== 'done') return null;
  const n = Number(json(c.note)?.videos);
  return Number.isInteger(n) && n >= 1 && n <= COUNT_MAX ? n : null;
}
export const dayCountNote = (n) => JSON.stringify({ videos: Number(n) });
// Why a typed number cannot be saved (null: it can). Digits only, 1 to COUNT_MAX.
export function dayCountProblem(v) {
  const t = String(v ?? '').trim();
  if (!t) return 'כמה סרטונים? מספר.';
  if (!/^\d+$/.test(t)) return 'רק ספרות.';
  const n = Number(t);
  return n >= 1 && n <= COUNT_MAX ? null : `מספר בין 1 ל־${COUNT_MAX}.`;
}
// The videos one shoot day counts to: Lior's number on a day without influencers (null until he
// wrote it), the package's share on any other day (videosPerDay).
export const dayTarget = (sc, checks) => (sc?.solo ? dayCountOf(checks, sc.pre || '') : videosPerDay(sc?.ctx));

// ── The raw material and the chosen take, per script (protocol v10; docs/ops.md, section 58) ──
// The photographer's and the editors' protocols: next to every script, during the shoot
// day, the number (or file name) of its raw material and the take that was chosen, so the
// editor gets "script → raw material → the take". One mark per shoot round, `p18b.files`
// (the round's own key: `r2.p18b.files`), note JSON { v: 1, f: { "<n>": [raw, take] } }.
// Lior (the counter's screen) and Eli (his day's card) both write it; the assigned editor
// and the client card read it. Optional per script: it never holds the shoot day open.
export const FILES_KEY = 'p18b.files';
export const RAW_MAX = 16;        // characters of a file / clip number or name
export const TAKE_MAX = 6;        // characters of a take
export const FILES_ROWS_MAX = 50; // scripts in one shoot day (the note must stay under the 2,000 characters a mark holds)
const cleanField = (v, max) => String(v ?? '').replace(/[\u0000-\u001f"\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// The files of a shoot round: Map of the script's number → { raw, take } (only what was filled in).
export function filesOf(checks, pre = '') {
  const c = checks?.[`${pre}${FILES_KEY}`];
  const out = new Map();
  if (!c || c.state !== 'done') return out;
  const f = json(c.note)?.f;
  if (!f || typeof f !== 'object') return out;
  for (const [k, v] of Object.entries(f)) {
    const n = Number(k);
    const raw = cleanField(Array.isArray(v) ? v[0] : '', RAW_MAX);
    const take = cleanField(Array.isArray(v) ? v[1] : '', TAKE_MAX);
    if (Number.isInteger(n) && n >= 1 && n <= 200 && (raw || take)) out.set(n, { raw, take });
  }
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}
// The same files with one script's row set (both fields empty: the row is taken out).
export function withFile(files, n, raw, take) {
  const out = new Map(files);
  const r = cleanField(raw, RAW_MAX);
  const t = cleanField(take, TAKE_MAX);
  if (r || t) out.set(Number(n), { raw: r, take: t }); else out.delete(Number(n));
  return new Map([...out].sort((a, b) => a[0] - b[0]).slice(0, FILES_ROWS_MAX));
}
// The note of the mark ('' when nothing is filled in: the mark is then cleared).
export const filesNote = (files) => (files.size ? JSON.stringify({ v: 1, f: Object.fromEntries([...files].map(([n, x]) => [n, [x.raw, x.take]])) }) : '');
// The rows the screen offers: every script of the day (the package's count), and never
// fewer than what was shot or already filled in.
export function fileRows(files, target, shot = []) {
  const top = Math.min(FILES_ROWS_MAX, Math.max(Number(target) || 0, ...shot, ...files.keys(), 1));
  return Array.from({ length: top }, (_, i) => ({ n: i + 1, raw: files.get(i + 1)?.raw || '', take: files.get(i + 1)?.take || '' }));
}
// "3 מתוך 12 תסריטים עם קובץ": the hint next to "לכל חומר ברור לאיזה מספר סרטון הוא שייך".
export const filesHint = (files, total) => {
  const n = [...files.values()].filter((x) => x.raw).length;
  return total ? `${n} מתוך ${total} תסריטים עם קובץ` : `${n === 1 ? 'תסריט אחד' : `${n} תסריטים`} עם קובץ`;
};
// One script's line, for whoever only reads it: "סרטון 3 · קובץ 0123 · טייק 2".
export const fileLine = (n, x) => [`סרטון ${n}`, x.raw ? `קובץ ${x.raw}` : null, x.take ? `טייק ${x.take}` : null].filter(Boolean).join(' · ');
// Lior's briefing to Eli, and Eli's "קיבלתי".
export function briefingOf(checks, pre = '') {
  const b = checks?.[`${pre}p16.brief`];
  if (!b || b.state !== 'done') return null;
  const v = json(b.note) || {};
  const ack = checks?.[`${pre}p16.photographer`];
  return { label: String(v.label || '').trim(), notes: String(v.notes || '').trim(), at: new Date(b.at), by_email: b.by_email, ack: ack?.state === 'done' ? new Date(ack.at) : null };
}
// The drive by its label: "כונן 3" whether Lior typed "3" or "כונן 3".
export const driveName = (label) => { const l = String(label || '').trim(); return !l ? '' : /^כונן/.test(l) ? l : `כונן ${l}`; };
export const briefNote = (label, notes = '') => JSON.stringify({ label: String(label || '').trim(), notes: String(notes || '').trim() });
// The briefing goes out the evening before (17:00 of the business day before the shoot;
// for a Sunday shoot, Thursday; decision 15).
export function briefingDay(shootAt) {
  let d = atTimeIL(shootAt, 12);
  do d = addDaysIL(d, -1); while (!isBusinessDay(d));
  return atTimeIL(d, 17);
}
// Eli's gear checklist, the evening before (the only place it appears).
export const GEAR = [['batteries', 'סוללות טעונות'], ['cards', 'כרטיסים ריקים'], ['mics', 'מיקרופונים'], ['lights', 'תאורה']];
// Eli's finish: two items, then "מסרתי לליאור" (locked until they are done). v13 (9.11.2026):
// "the videos and the B-roll are all there" and "they open, numbered as the scripts" are one item
// (p19b.checked; either old mark answers it), and "nothing left only on the cards" left.
export const FINISH = [
  ['p19b.folders', 'בכונן תיקיית "בי־רול" ותיקיית "סרטונים" 01 עד N, לפי התסריטים'],
  ['p19b.checked', 'כל הסרטונים והבי־רול בכונן, נפתחים תקין, והמספור תואם לתסריטים', ['p19b.complete', 'p19b.opens']],
];
export const finishOpen = (checks, pre = '') => FINISH.filter(([k, , old = []]) => ![k, ...old].some((x) => done(checks, pre + x))).map(([k]) => k);
// The drive going back to Lior: recorded once, confirmed by both.
// `eli: false`: a day Eli does not film (Eliel, who has no account): Lior's "הכונן אצלי" alone.
export function handoffOf(checks, pre = '', { eli: byEli = true } = {}) {
  // v15: Eli's "חומרים הועלו לדרייב" is his handing over (until v15: "מסרתי לליאור").
  const eli = atOf(checks, `${pre}p19b.handed`) || atOf(checks, `${pre}p19b.drive`);
  const lior = atOf(checks, `${pre}p19.took`);
  if (!byEli) return { eli: null, lior, done: !!lior, at: lior, solo: true };
  return { eli, lior, done: !!(eli && lior), at: eli && lior ? new Date(Math.max(eli, lior)) : null };
}
// The shoot day runs from its start (shoot_at, when the influencers arrive): the
// counter and the closing are not available before it (found live, 6.10.2026: a day
// counted 25/25 and closed 36 minutes before it began). Eli's steps before the
// arrival (the briefing, the gear, "הגעתי") are not held by this.
export const shootStarted = (sc, now = new Date()) => !!sc?.shootAt && now >= sc.shootAt;
export const startsText = (shootAt) => `מתחיל ב־${clockText(shootAt)}`;
// The shoot day can be closed only from its start, with the testimonial video, the
// full quantity (the counter, or Lior's check when the package has no number) and
// the drive back. `startAt` is the shoot's start; without it only the marks decide.
// A day without influencers (`solo`, 25.10.2026): no testimonial is required, and the full
// quantity is Lior's own number for the day (`target`; asked for while it is not written).
// `eli: false` (Eliel films): the drive is Lior's confirmation alone.
export function closeLock(checks, pre = '', target = null, { startAt = null, now = new Date(), solo = false, eli = true } = {}) {
  const missing = [];
  const early = !!startAt && now < startAt;
  if (early) missing.push(`יום הצילום ${startsText(startAt)}`);
  const shot = shotOf(checks, pre).length;
  if (!solo && !done(checks, `${pre}p19.testimonial`)) missing.push('סרטון המלצה');
  if (solo && !target) missing.push('כמה סרטונים מצלמים היום');
  else if (target ? shot < target : !done(checks, `${pre}p18.all`)) missing.push(target ? `עוד ${target - shot} סרטונים (${counterText(shot, target)})` : 'סימון שכל הכמות צולמה');
  const h = handoffOf(checks, pre, { eli });
  if (eli && !h.eli) missing.push('אלי עוד לא סימן שמסר את הכונן');
  if (!h.lior) missing.push(eli ? 'לא אישרת שהכונן חזר אליך' : 'לא סימנת שהכונן אצלך');
  return { ok: !missing.length, missing, shot, early };
}
// The lock of one shoot case (shootCases), as the shoot-day screen reads it.
export const caseLock = (sc, checks, now = new Date()) => closeLock(checks, sc.pre, dayTarget(sc, checks), { startAt: sc.shootAt, now, solo: !!sc.solo, eli: sc.eli !== false });
// After the day is closed: who edits. Since protocol v9 Ofir assigns the editor (he is
// rung at that moment and has ten minutes: the rule `fast`); an editor that is already
// in the card is what his dialog proposes.
export function afterCloseText(checks, pre = '', ctx = null) {
  const editor = ctx?.editor && PEOPLE[ctx.editor] ? editorNames(ctx) : null;
  if (done(checks, `${pre}p22a.assigned`) && editor) return `העריכה אצל ${editor}.`;
  if (editor) return `בכרטיס רשום ${editor} כעורך. עובר לאופיר לשיוך.`;
  return 'עובר לאופיר לשיוך עורך.';
}
// What closing the day marks (with the testimonial and the handoff already marked).
export const CLOSE_KEYS = ['p18.order', 'p18.all', 'p19.all', 'p19.drive'];

// Lior's quiet mode on a shoot (decision 8, "מצב שקט"): from Lior's own start (p18.quiet, the shoot
// page) until the drive is back and confirmed by both, the day is closed (19), or the day ends. Only
// marks made on the shoot day count. Until protocol v12 Eli's "הגעתי" (p17b.arrived) started it too:
// since Lior's shoot day left the protocol (the owner, 3.11.2026), he is not assumed to be at a shoot.
export function quietWindow(sc, checks, p19CompletedAt = null) {
  const day = dayKeyIL(sc.shootAt);
  const onDay = (k) => {
    const c = checks?.[sc.pre + k];
    return c && c.state === 'done' && c.note !== IMPORT_NOTE && dayKeyIL(new Date(c.at)) === day ? new Date(c.at) : null;
  };
  const starts = [onDay('p18.quiet')].filter(Boolean);
  if (!starts.length) return null;
  const from = new Date(Math.min(...starts));
  const h = handoffOf(checks, sc.pre, { eli: sc.eli !== false });
  const ends = [endOfDayIL(sc.shootAt), h.done ? h.at : null, p19CompletedAt].filter(Boolean);
  const to = new Date(Math.min(...ends));
  return to > from ? { from, to, by: 'lior' } : null;
}

// ── History lines for the marks above (client card) ──
export function markHistory(base, r) {
  const clear = r.action === 'clear';
  const v = json(r.note) || {};
  switch (base) {
    case 'p22.missing': {
      if (clear) return 'סימן/ה שהחוסר אצל העורך טופל';
      const m = readReport(r);
      return `דיווח/ה שחסר לעריכה: ${missingWords(m) || 'חומר'}${m.note ? ` (${m.note})` : ''}${m.going ? ', והעריכה ממשיכה' : ''}`;
    }
    case 'p27.fixed': return clear ? null : `סימן/ה תיקוני לקוח: סרטונים ${nums(v.videos).join(', ') || '—'}`;
    case 'p16.brief': return clear ? 'ביטל/ה את התדריך לאלי' : `שלח/ה תדריך לאלי${v.label ? `, ${driveName(v.label)}` : ''}`;
    case 'p17b.brollq': return clear ? null : r.note === 'no' ? 'ענה/תה שהבי־רול לא גמור' : 'ענה/תה שהבי־רול גמור';
    case 'p18.shot': return clear ? 'איפס/ה את מונה הסרטונים' : `מונה יום הצילום: צולמו ${nums(v.videos).length}`;
    case 'p18.quiet': return clear ? 'ביטל/ה מצב שקט' : 'הפעיל/ה מצב שקט ליום הצילום';
    case 'p18.count': return clear ? 'ניקה/תה את מספר הסרטונים של היום' : `קבע/ה שמצלמים היום ${Number(v.videos) || '—'} סרטונים`;
    default: return null;
  }
}
