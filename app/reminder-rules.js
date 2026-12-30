// The reminder matrix (docs/plan/system-plan.md, section 5, and decisions 7–24
// in docs/plan/decisions.md) as data: which event or process starts a ladder,
// who gets each step, when (relative to the event, the due date or the start),
// at what level, and where it goes when nobody acts. Pure, no DOM: the server
// engine (supabase/functions/reminders, through app/reminder-engine.js) and the
// unit tests read the same rules as the screens, and every date is Israel time
// (tz.js) with the office rules of protocol-logic.js.
//
// A rule: { id, event (the matrix row, in words), procs, instances(env), steps }.
//   instances(env) → the live cases, each { id, cid (client id or null), client,
//     anchors: { name: Date }, url, ref (the process key, e.g. 'r2.p11'), snooze
//     (a "לדחות עד…" date), ... }. A case that reached a stop condition (done,
//     "אני על זה", waiting on the client, paused, the event no longer true) is
//     simply not returned, so its ladder stops.
//   steps: [{ id, from (anchor name, default 'event'), timing, to, level, ... }] or
//     (inst, env) → steps, where the timing is any of
//       minutes (real time), officeMinutes (office hours only; negative = before),
//       businessDays (the nth business day after), prevBusinessDays (before),
//       days (calendar days), at ('HH:MM' on the resulting day, Israel time),
//     and
//       to        a person key, 'owner', or (inst, env) → person key(s)
//       level     'ring' (push: something to do now), 'quiet' (an update; the owner's rule
//                 of 7.10.2026, "אין הודעות שקטות": it is pushed to the phone exactly as
//                 a ring is, and keeps its own level only so that the weekly count of
//                 rings still counts what asks for an action; the name is the value
//                 public.reminder_log.level already allows), 'digest' (a line in the
//                 next digest, which is one push; Lior's non-urgent escalations land in
//                 his 12:00 and 16:00 lists), 'board' (the owner's screen and his 18:00
//                 digest). Every level reaches the phone: docs/ops.md, section 40.
//       batch     true: a lateness note. It is not pushed by itself: the notes of one
//                 person go out together, one push at most every LATE_BATCH_MINUTES
//                 (planDigests in app/reminder-engine.js); each stays a row of its own
//                 in "התראות"
//       exempt    'clock' (a protocol clock), 'shoot' (a shoot-day event, also sent
//                 outside the sending hours) or 'urgent': kept on the log row (the daily
//                 cap they were exempt from is gone since 7.10.2026)
//       ownHours  true: the rule keeps its own hours (the tasks given on the spot, `nag`:
//                 09:00–20:00; Ofir's fast ladder, `fast`: until 21:00), so the sending
//                 hours above do not hold it for a digest
//       exception true: an exception for Lior (decision 8: on his shoot day it goes to Ofir)
//       handover  the step follows whoever holds the work now (the assigned editor, the
//                 owner of a task). When the work passes to someone else, the step is new
//                 for them although its moment is long past: it is told now, not recorded
//                 as stale (planHandover in app/reminder-engine.js). With { title, body,
//                 url? } whoever had it before is told too, once (the step `off`).
//       when      (inst, env) → false skips the step (the thing it reminds of is done)
//       expires   an anchor name: the step is not sent from that moment on
//       overdue   true: a digest lists it with what is late
//       title / body (inst, env) → text (plain Hebrew; the title is also the digest line)
//       url       (inst, env) → where this step opens, when not the case's own page
import { ELI_ABSENT, PEOPLE, STAFF_PEOPLE, TEAM_PEOPLE, PROCESSES, WORK_HOURS, FAST_LADDER, SOLO, PASS_OWNER, editorsOf, editorNames, isSolo, eliFilms, starShort, characterizerOf, pagesOwnerOf, accessOwnerOf, answersFor, isSilent, GANTT_READY } from './protocol.js';
import { editingDaysOf } from './protocol-versions.js';
// v17 (Ofir's domains, the new system only): a hand-off goes to whoever owns that work now (app/owners-v17.js).
import { doerOf } from './owners-v17.js';
import { ownersV17 } from './new-system.js';
import {
  isBusinessDay, addWorkingMinutes, parseDate, IMPORT_NOTE, isImported, pauseOf, workFloor,
  businessDaysBetween, weekKey, erevOn, nextWorkMoment, CHAR_ENDED, clientLabel, clientState, blockers,
} from './protocol-logic.js';
// The owner's decisions of 3.10.2026: Stav's deals and the station-change message.
import { DEAL_MINUTES, DEAL_PREPARERS, contractTitle, dealSummary, dealUrl, dealDue, dealRingSlot } from './deal-logic.js';
import { stationChange, MESSAGES_OFF } from './messages-logic.js';
// Protocol v9: Ofir's fast ladder for the graphics and the editor's assignment.
import { fastCases, fastCaseOf, ladderAt, fastWaited, fastOpen, pauseNow } from './fast-ladder.js';
import { TELL, requestOf, followupRows, followupDue, followupLine, FOLLOWUP_URL } from './shoot-prep.js';
import { nextShootDay } from './shoot-plan.js';
import { isBlockingTitle } from './characterization.js';
import { ANSWER_CLOCKS, CALL_CLOCKS, fixAnswered } from './clocks.js';
import {
  QA_KINDS, qaState, qaDue, SHIFT_KEY, readShift, ACCESS_FIXED, readAccessFix,
} from './office-marks.js';
import { partsIL, dayKeyIL, atTimeIL, addDaysIL, dayFromKeyIL, daysBetweenIL, weekdayIL } from './tz.js';
import {
  missingOf, reportOf, missingWords, missingText, reportTo, reportToName, briefingOf, pauseText, arrivalOf, driveName, noteOf,
} from './production.js';
// The client's logins form (6.10.2026): filled, or still waiting (rules accessForm, accessLink).
import { linkState, summaryText, platformName } from './access-logic.js';
import { nudgeTimes } from './access-nudge.js';
// Stage 4: the client's fix requests and low scores (their own ladders).
import { STATUS_RULES, STATUS_SOURCES } from './status-rules.js';
// Stage 5: the monthly cycle (a draft) and the 90-day renewals list.
import { YEAR_RULES } from './year-rules.js';
// The ladder of a late item and the owners' end-of-day table (docs/ops.md, section 48).
import { LATE_LADDER, LATE_URL, lateItems, lateWords } from './late-chain.js';
// Section 166: the 08:30 morning reminder carries what is late, so the 09:00 hour and the overnight "באיחור" are folded into it.
import { MORNING, NAG_FOLDED, toldInMorning } from './morning-digest.js';
import { EOD } from './day-summary.js';

export const OWNER = 'owner';
// Who has reminders: the owner and the team, sales too (reminder_log.person).
// Not the silent (SILENT_PEOPLE in app/protocol.js: Shiel, 9.11.2026).
export const REMINDER_PEOPLE = new Set([OWNER, ...TEAM_PEOPLE().map((p) => p.key).filter((k) => !isSilent(k))]);
// Sending hours (section 5): Sunday–Thursday 08:30–19:00, not on holidays. On erev
// chag the office works until 13:00 (decision 2), and so do the rings. Shoot-day
// events are the exception. The digests run inside them.
export const SEND_HOURS = { from: 8 * 60 + 30, to: 19 * 60, erevTo: WORK_HOURS.erevEnd * 60 };
// No daily cap (the owner's rule of 7.10.2026: everything reaches the phone, and a
// cap would swallow messages). What keeps the phone bearable instead: the sending
// hours, the digests, one banner per case (pushPayload's tag in
// app/reminder-engine.js) and the lateness notes going out in batches.
// The lateness notes (`batch` steps) of one person: at most one push in this many minutes.
export const LATE_BATCH_MINUTES = 30;
// The reason on a lateness note while it waits for its batch, and once it went out in one.
export const BATCH = 'batch';
// More than this many pushes for one person in one minute (Thursday 12:00: a ring to
// Lior for every client with no weekly call yet, which the cap used to cut at 6; or
// the first minute after the engine was down) go out as ONE push that lists them
// (`BURST`), in that same minute. Shoot-day events and the rules with their own hours
// are never held for it.
export const BURST_MAX = 4;
export const BURST = 'burst';
// Digest times (principle 4, section 3, decision 24).
// The owners' end-of-day table goes out at the END of the sending window (19:00; on erev
// chag at 13:00, when the window ends): `ownerDigestAt`. It replaced the 18:00 digest
// "חריגות היום" on 8.10.2026 (docs/ops.md, section 48); the numbers are EOD in app/day-summary.js.
export const DIGESTS = { morning: '08:30', lists: ['12:00', '16:00'], owner: EOD.at, ownerErev: EOD.erevAt, ownerWeek: '08:30' };
// What is scheduled for 09:00–09:30 goes into the 08:30 digest instead.
export const FOLD = { from: '09:00', to: '09:30' };
// Rings a day each person is expected to get (section 5), for the owner's weekly report.
export const RING_TARGETS = { irit: 8, lior: 6, ofir: 5, ilai: 5, amit: 5, nirel: 3, nadia: 3, yariv: 3, anna: 3, eli: 3, owner: 1 };
// A step that should have gone out this long ago and never did (the engine was
// down, or the rules were just switched on) is recorded as stale, never sent late.
// A digest line belongs to the digest of its moment (the engine queues it within
// the minute): an hour late, it would land in the wrong day's digest.
export const STALE_MINUTES = { ring: 6 * 60, quiet: 6 * 60, board: 24 * 60, digest: 60 };
// Steps that report something that happened (a missed call, a missed review): once
// queued, they stay in the next digest even though the day that produced them is over.
// (Since 26.10.2026 the pass over the clients, 33, and its Thursday summaries are Irit's, and
// late for her alone: `control33.late` replaced Lior's line and the owner's board.)
export const FACTS = new Set(['control32.lior', 'control33.late', 'weekly.missed', 'editing.off']);
// The step that tells whoever had the work before that it passed on (`handover`).
export const OFF = 'off';
// The end of the key of Lior's copy of an exception that went to Ofir on his shoot
// day (decision 8): held for his summary after the day, never pushed.
export const SHOOT_COPY = '+shoot';
// 'rule.step' of a reminder key (`rule:client:case:step@person`; the case may hold ':').
export const stepOfKey = (key) => { const parts = String(key).split(':'); return `${parts[0]}.${parts.at(-1).split('@')[0]}`; };

// "לדחות עד…": a process mark `pNN.snooze` whose note is the moment (ISO) to remind again.
export const SNOOZE = (keyBase) => `${keyBase}.snooze`;

// ── Time ──────────────────────────────────
const MIN = 6e4;
const hm = (s) => s.split(':').map(Number);
export const minuteOfDay = (d) => { const p = partsIL(d); return p.hour * 60 + p.minute; };
export const atIL = (d, s) => { const [h, m] = hm(s); return atTimeIL(d, h, m); };
// Whether a push may go out at `d` (outside it only shoot-day events do).
export const ownerDigestAt = (d) => (erevOn(d) ? DIGESTS.ownerErev : DIGESTS.owner);
export const inSendHours = (d) => isBusinessDay(d) && minuteOfDay(d) >= SEND_HOURS.from && minuteOfDay(d) < (erevOn(d) ? SEND_HOURS.erevTo : SEND_HOURS.to);
// The nth business day after (n > 0) or before (n < 0) the Israel day of `d`, same wall time.
export function businessDayFrom(d, n) {
  const p = partsIL(d);
  let x = atTimeIL(d, 12);
  let left = Math.abs(n);
  while (left > 0) { x = addDaysIL(x, n > 0 ? 1 : -1); if (isBusinessDay(x)) left -= 1; }
  return atTimeIL(x, p.hour, p.minute, p.second);
}
// The moment `minutes` of office time before `due` (office clocks stop at night,
// on weekends and holidays; erev chag closes at 13:00), walking back day by day.
export function officeMinutesBefore(due, minutes) {
  let left = minutes * MIN;
  let t = new Date(due);
  for (let i = 0; i < 400; i += 1) {
    const open = atTimeIL(t, WORK_HOURS.start);
    const close = atTimeIL(t, erevOn(t) ? WORK_HOURS.erevEnd : WORK_HOURS.end);
    if (isBusinessDay(t) && t > open) {
      if (t > close) t = close;
      if (left <= t - open) return new Date(t.getTime() - left);
      left -= t - open;
    }
    t = atTimeIL(addDaysIL(atTimeIL(t, 12), -1), 23, 59); // the evening before
  }
  return t;
}
// A step's time from its anchors (null when the anchor is not known yet).
export function timeOf(step, anchors) {
  const base = anchors[step.from || 'event'];
  if (!base) return null;
  let d = new Date(base);
  if (step.prevBusinessDays) d = businessDayFrom(d, -step.prevBusinessDays);
  if (step.businessDays) d = businessDayFrom(d, step.businessDays);
  if (step.days) d = addDaysIL(d, step.days);
  if (step.at) d = atIL(d, step.at);
  if (step.officeMinutes > 0) d = addWorkingMinutes(d, step.officeMinutes);
  if (step.officeMinutes < 0) d = officeMinutesBefore(d, -step.officeMinutes);
  if (step.minutes) d = new Date(d.getTime() + step.minutes * MIN);
  return d;
}

// ── Words ─────────────────────────────────
const WEEKDAY = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const pad = (n) => String(n).padStart(2, '0');
export const dayText = (d) => { const p = partsIL(d); return `${WEEKDAY[p.weekday]} ${p.day}.${p.month}.${p.year}`; };
export const clock = (d) => { const p = partsIL(d); return `${pad(p.hour)}:${pad(p.minute)}`; };
// "היום 10:03", "מחר 09:00", "ה׳ 8.10 12:00" (Israel time).
export function whenText(d, now) {
  if (!d) return '';
  const days = daysBetweenIL(now, d);
  const p = partsIL(d);
  const day = days === 0 ? 'היום' : days === 1 ? 'מחר' : days === -1 ? 'אתמול' : `${WEEKDAY[p.weekday]} ${p.day}.${p.month}`;
  return `${day} ${clock(d)}`;
}
// "בעוד שעה", "בעוד 12 דקות", "עכשיו": the time really left until `target` at `now`.
export function inTimeWords(target, now) {
  const m = Math.ceil((target - now) / MIN);
  if (m <= 0) return 'עכשיו';
  if (m === 1) return 'בעוד דקה';
  if (m < 60) return `בעוד ${m} דקות`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hours = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  return r ? `בעוד ${hours} ו־${r === 1 ? 'דקה' : `${r} דקות`}` : `בעוד ${hours}`;
}
// A reminder "X minutes before" that goes out late (the event was created close to its
// time, or the engine was held up) must not promise the full X (found live, 6.10.2026:
// "בעוד שעה אפיון" a minute before it). Within LATE_SLACK minutes of its time it keeps
// its usual words; later it is worded by the time really left.
export const LATE_SLACK = 5;
export const sentOnTime = (target, now, minutesBefore) => (target - now) / MIN >= minutesBefore - LATE_SLACK;
// A list of people (the two editors of a shoot) reads "נדיה + יריב".
export const personName = (key) => (Array.isArray(key) ? key.map(personName).join(' + ') : key === OWNER ? 'הבעלים' : PEOPLE[key]?.name || key);
const names = (list, max = 4) => (list.length > max ? `${list.slice(0, max).join(', ')} ועוד ${list.length - max}` : list.join(', '));
const procName = (proc) => `${proc.num} · ${proc.title}`;
export const clientUrl = (id, hash = '') => `client.html?id=${encodeURIComponent(id)}${hash ? `#${hash}` : ''}`;
export const MINE_URL = 'clients.html#mine';
// The production pages: the editor's (editor.html) and the shoot day's (shoot.html).
export const EDITOR_URL = (id) => `editor.html#c-${encodeURIComponent(id)}`;
export const SHOOT_URL = (id) => `shoot.html?id=${encodeURIComponent(id)}`;

// ── Reading a client ──────────────────────
export const baseId = (id) => id.replace(/^r\d+-/, '');
const ROUND = new Set(PROCESSES.filter((p) => p.round).map((p) => p.id));
const liveClient = (c) => c.status === 'active' || c.status === 'ending';

// One process of one client (the base or a shoot round), with what the ladders ask of it.
export function procCase(env, c, s) {
  const checks = env.checksOf(c);
  const kb = s.proc.keyBase || s.proc.id;
  const pre = kb.slice(0, kb.length - baseId(s.proc.id).length); // '' or 'r2.'
  const check = (k) => checks[pre + k];
  const states = env.stateOf(c).states;
  const snoozeMark = checks[SNOOZE(kb)];
  const snooze = snoozeMark?.state === 'done' ? parseDate(snoozeMark.note) : null;
  return {
    cid: c.id, client: c, s, proc: s.proc, pre, ctx: s.proc.ctx || c, checks, ref: kb, url: clientUrl(c.id, s.proc.id), snooze,
    name: clientLabel(c),
    check,
    resolved: (k) => { const x = check(k); return !!x && (x.state === 'done' || x.state === 'na'); },
    // An item added to the protocol after this client started (app/protocol-versions.js):
    // still work, never rung as late (the engine skips `overdue` steps; see freshCase).
    fresh: (k) => !!s.proc.items.find((it) => it.key === pre + k)?.fresh,
    // When an item was done now (imported history is not an event).
    doneAt: (k) => { const x = check(k); return x && x.state === 'done' && x.note !== IMPORT_NOTE ? new Date(x.at) : null; },
    // The same round's state of another process.
    same: (b) => states.find((x) => x.proc.id === (pre && ROUND.has(b) ? `${pre.slice(0, -1)}-${b}` : b)) || null,
    // A process finished now (not by importing history), and when.
    finishedAt(b) {
      const x = this.same(b);
      return x && x.complete && x.completedAt && !isImported(x.proc, checks) ? x.completedAt : null;
    },
  };
}
// Why a process's ladder stopped: done, taken ("אני על זה"), waiting on the client, editing paused.
export function halted(i, { claim = true, wait = true } = {}) {
  if (i.s.complete) return 'done';
  if (wait && i.s.wait) return 'client';
  if (claim && i.s.claim) return 'claim';
  if (pauseOf(i.proc, i.checks)) return 'pause';
  return null;
}
// Every case of process `b` (the base and each round) in the live clients.
export function casesOf(env, b, keep = () => true) {
  const out = [];
  for (const c of env.clients) {
    for (const s of env.stateOf(c).states) {
      if (baseId(s.proc.id) !== b) continue;
      const i = procCase(env, c, s);
      if (keep(i)) out.push(i);
    }
  }
  return out;
}
const shootAt = (i) => parseDate(i.ctx.shoot_at);
const charAt = (i) => parseDate(i.ctx.char_at);
const characterizer = (c) => characterizerOf(c);
// Items of `person` in a process that are still open.
const openOf = (i, person) => i.proc.items.filter((it) => !it.optional && it.owners.includes(person) && !i.resolved(it.key.slice(i.pre.length)));
const openItems = (i, keys) => keys.filter((k) => !i.resolved(k));
const TASK_URL = (cid) => clientUrl(cid, 'tasks');

// Office days in Israel between the start of the case and today, for "day X of 3".
const dayOfThree = (from, now) => Math.max(1, businessDaysBetween(from, now));

// ── The rules ─────────────────────────────
// In the comments below, "quiet" and "quietly" name the level 'quiet' (an update, as
// against a ring that asks for an action). Since the owner's rule of 7.10.2026 an
// update is pushed to the phone like a ring; the word no longer means "in the app only".
// Processes whose lateness also has its own ladder below (they keep ringing as
// before). Since 3.10.2026 every late process, these too, also tells Ofir and Lior
// quietly (`late`); since 8.10.2026 whoever holds it is reminded twice a day from the
// next day on (`lateNag`), and it is in the owners' end-of-day table.
// (22א left the list with protocol v9: on Ofir's fast ladder it is not on the ladder of a
// late item at all, `fast` in app/late-chain.js; off it, a client that came out of landing
// with an assignment waiting, it is a late item like any other.)
export const OWN_LATE = new Set(['p01', 'p02', 'p03', 'p06', 'p11b', 'p14', 'p15', 'p16', 'p17', 'p17b', 'p18', 'p18b', 'p19', 'p19b', 'p20', 'p21', 'p25', 'p31']);
// Quality and editing (principle 5).
export const QA_PAIR = ['ofir', 'irit'];
export const QUALITY = new Set(['p22', 'p23', 'p24', 'p25', 'p27']);
// Who hears of every late item (the owner's decision of 3.10.2026), quietly.
export const LATE_WATCHERS = ['ofir', 'lior'];
// How far past its deadline an item is before Ofir and Lior are told (office minutes):
// a handoff that just landed is not "late" in the minute it arrives (found live, 6.10.2026).
export const LATE_GRACE_MINUTES = 15;
// A late process whose own ladder already rings one of the watchers at the deadline
// (8ב: whoever uploads the client's Highlights, `highlightsUpload`): `late` does not tell that
// watcher again; the other still hears. A value may depend on the client: since 1.11.2026 8ב
// is the characterizer's, Ofir (pagesOwnerOf; Noam too from 1.11 to 10.11.2026), and Noam is no watcher, so when it is
// his both Ofir and Lior hear.
export const LATE_RUNG = { p08b: (c) => pagesOwnerOf(c) };
export const lateRungOf = (procId, client) => {
  const r = LATE_RUNG[baseId(procId)];
  return typeof r === 'function' ? r(client || {}) : r || null;
};

// The pass over the clients (33) is late from the third business day without one (and
// "never" is 99: due today, not late by 99 days).
const lateGap = (gap) => gap >= 3 && gap < 99;

// The characterization meeting is over: "האפיון הסתיים" was pressed, or the whole form was sent
// (p04.saved, closed by the complete form; the owner, 3.11.2026: "הוא לחץ שבוצע").
const charOver = (i) => i.resolved(CHAR_ENDED) || i.resolved('p04.saved');
export const RULES = [
  // 1–3: a new deal. Irit at once; again at 5 office minutes if the group (with its
  // members) or the meeting date is missing, and at 10 if the contract is (the
  // owner's decision of 3.10.2026: the contract has DEAL_MINUTES, as a deal from the
  // field has); Lior after 30 office minutes; the owner's screen after an office hour.
  {
    id: 'deal', event: 'פרטי עסקה התקבלו (1, 2, 3)', procs: ['p01', 'p02', 'p03'],
    instances(env) {
      const out = [];
      for (const c of env.clients) {
        if (workFloor(c)) continue; // taken in from the old system: it never was a "new deal" here (docs/ops.md, section 41)
        const dealAt = parseDate(c.deal_at);
        const st = env.stateOf(c).states;
        const [p1, p3] = ['p01', 'p03'].map((id) => st.find((s) => s.proc.id === id));
        if (!dealAt || !p1) continue;
        const i = procCase(env, c, p1);
        const missing = [];
        if (p3 && !p3.complete && !p3.wait) missing.push('מועד אפיון');
        if (!missing.length) continue;
        out.push({ ...i, id: 'deal', ref: 'p01', url: clientUrl(c.id, 'p01'), missing, anchors: { event: dealAt, due: addWorkingMinutes(dealAt, 5), contractDue: addWorkingMinutes(dealAt, DEAL_MINUTES) } });
      }
      return out;
    },
    steps: [
      // v13: the contract's preparing and sending and the group left the protocol: only the meeting's date is asked.
      { id: 'now', to: (i) => doerOf('p03', 'irit', i.ctx), level: 'ring', exempt: 'clock', title: (i) => `עסקה חדשה: ${i.name}`, body: (i, env) => `מועד אפיון עד ${whenText(i.anchors.due, env.now)}.` },
      { id: 'due', from: 'due', to: (i) => doerOf('p03', 'irit', i.ctx), level: 'ring', exempt: 'clock', when: (i) => i.missing.some((m) => m !== 'חוזה'), title: (i) => `עברו 5 דקות: ${i.name}`, body: (i) => `עוד חסר: ${i.missing.filter((m) => m !== 'חוזה').join(', ')}.` },
      { id: 'contract', from: 'contractDue', to: (i) => doerOf('p01', 'irit', i.ctx), level: 'ring', exempt: 'clock', when: (i) => i.missing.includes('חוזה'), title: (i) => `עברו ${DEAL_MINUTES} דקות בלי חוזה: ${i.name}`, body: () => 'החוזה עוד לא נשלח ללקוח.' },
      { id: 'lior', officeMinutes: 30, to: 'lior', level: 'ring', title: (i) => `עסקה חדשה בלי טיפול: ${i.name}`, body: (i) => `עברו 30 דקות עבודה ועוד חסר: ${i.missing.join(', ')}.` },
      { id: 'board', officeMinutes: 60, to: OWNER, level: 'board', overdue: true, title: (i) => `עסקה חדשה בלי טיפול שעה: ${i.name}`, body: (i) => `חסר: ${i.missing.join(', ')}.` },
    ],
  },

  // 3–4: the characterization kit, the evening before (18:30, the business day
  // before) and an hour before; "the meeting ended" not marked 15 minutes after its
  // planned end (the characterizer), and Irit half an hour later.
  {
    id: 'char', event: 'לפני אפיון, ואחריו', procs: ['p04'],
    instances(env) {
      return casesOf(env, 'p04', (i) => !i.pre && charAt(i) && !halted(i, { claim: false }))
        .map((i) => {
          const meeting = charAt(i);
          return { ...i, id: `p04@${meeting.toISOString()}`, who: characterizer(i.client), anchors: { event: meeting, meeting, end: new Date(meeting.getTime() + 2 * 36e5) } };
        });
    },
    steps: [
      { id: 'eve', from: 'meeting', prevBusinessDays: 1, at: '18:30', to: (i) => i.who, level: 'ring', expires: 'meeting', title: (i, env) => `אפיון ${whenText(i.anchors.meeting, env.now)}: ${i.name}`, body: (i) => [i.client.address, i.client.business].filter(Boolean).join(' · ') || 'הכתובת והטלפון בכרטיס הלקוח.' },
      { id: 'hour', from: 'meeting', minutes: -60, to: (i) => i.who, level: 'ring', expires: 'meeting', title: (i, env) => (sentOnTime(i.anchors.meeting, env.now, 60) ? `בעוד שעה אפיון: ${i.name}` : `האפיון מתחיל ${inTimeWords(i.anchors.meeting, env.now)}: ${i.name}`), body: (i) => [i.client.address, 'ניווט וטלפון בכרטיס.'].filter(Boolean).join(' · ') },
      // A full form sent is the end of the meeting too (the owner, 3.11.2026): nobody asks then.
      { id: 'end', from: 'end', minutes: 15, to: (i) => i.who, level: 'ring', when: (i) => !charOver(i) && openOf(i, i.who).length > 0, title: (i) => `האפיון הסתיים? ${i.name}`, body: () => 'עברו 15 דקות מסוף הפגישה המתוכנן. ללחוץ "האפיון הסתיים" עם ארבעת השדות.' },
      // Not about a silent characterizer (Shiel, 9.11.2026): when his meeting is not marked, nobody is told instead.
      { id: 'irit', from: 'end', minutes: 45, to: 'irit', level: 'quiet', when: (i) => !isSilent(i.who) && !charOver(i) && openOf(i, i.who).length > 0, title: (i) => `האפיון לא סומן: ${i.name}`, body: (i) => `${personName(i.who)} עוד לא סימן/ה שהאפיון הסתיים.` },
    ],
  },

  // 4: the full form after "the characterization ended" had a ladder of its own here
  // (`charForm`: the characterizer at 60 minutes, Irit, then Lior's list). Since 26.10.2026
  // the form is filled in the meeting (the owner): after the mark nothing of process 4 rings
  // (clockStopped in app/protocol-logic.js), and the form stays open to fill in.

  // 6–10: the clocks that start when the characterization is marked done. One
  // message each ("your clock started") and one 30 minutes before the two-hour target.
  // 9 (the yearly gantt) has no clock since 11.11.2026 (the owner): it is in Ilai's start
  // message without a time, and no "30 minutes left" is for it (Ilai's is 7's).
  {
    id: 'started', event: 'השעון התחיל (6–10)', procs: ['p07', 'p08', 'p09', 'p10'],
    instances(env) {
      const out = [];
      for (const c of env.clients) {
        // 8 (the Highlights) is the client's characterizer's since 1.11.2026: Ofir (pagesOwnerOf; Noam too from 1.11 to 10.11.2026).
        // v16 (30.12.2026): 8 is Amit's, page design only.
        const TEAM = [['ilai', ['p07', 'p09'], 'p07'], ['amit', ['p08'], 'p08'], ['lior', ['p10'], 'p10']];
        const p4 = env.stateOf(c).states.find((s) => s.proc.id === 'p04');
        if (!p4) continue;
        const i0 = procCase(env, c, p4);
        const endAt = i0.doneAt(CHAR_ENDED) || i0.finishedAt('p04');
        if (!endAt) continue;
        for (const [person, ids, main] of TEAM) {
          const open = ids.map((id) => i0.same(id)).filter((s) => s && !s.complete && !s.wait && !s.claim);
          const m = i0.same(main);
          if (!open.length || !m) continue;
          // Once the work was handed on inside the process (7: the graphics are with Ofir,
          // protocol v9) its deadline is the next person's: no "30 minutes left" to this one.
          const mc = procCase(env, c, m);
          out.push({ ...mc, id: person, who: person, open, mainOpen: open.includes(m) && openOf(mc, person).some((it) => !blockers(it, mc.ctx, mc.checks)), anchors: { event: endAt, due: m.goalAt || m.dueAt } });
        }
      }
      return out;
    },
    steps: [
      { id: 'start', to: (i) => i.who, level: 'ring', exempt: 'clock', title: (i) => `השעון שלך התחיל: ${i.name}`, body: (i, env) => i.open.map((s) => (s.dueAt ? `${s.proc.title} עד ${whenText(s.goalAt || s.dueAt, env.now)}` : `${s.proc.title} (בלי זמן קצוב)`)).join(' · ') },
      { id: 'pre30', from: 'due', officeMinutes: -30, to: (i) => i.who, level: 'ring', exempt: 'clock', when: (i) => i.mainOpen, title: (i) => `עוד 30 דקות: ${i.name}`, body: (i, env) => `${i.proc.title} · יעד ${whenText(i.anchors.due, env.now)}.` },
    ],
  },

  // 5→6: access received. Whoever checks them at once (30 minutes to check); Lior after 30
  // office minutes. Process 6 was Ofir's from 28.10.2026 (it was Ilai's); since 1.11.2026 it is
  // the client's characterizer's, Ofir (pagesOwnerOf; Noam too from 1.11 to 10.11.2026). When the checker took the
  // accesses himself (he runs the characterization) he is not told what he just marked
  // (`self`); his deadline ring and Lior's stay. (The step ids keep their old names.)
  {
    id: 'access', event: 'גישות התקבלו (5→6)', procs: ['p05', 'p06'],
    instances(env) {
      // v14: the access came (the vault, the client's form) or the characterizer's one mark of 5 (p05.got),
      // whichever first; it stops once 6 is done (its one mark p06.ok, or the old p06.verified).
      const gotKey = (i) => ['p05.access', 'p05.got'].filter((k) => i.doneAt(k)).sort((a, b) => i.doneAt(a) - i.doneAt(b))[0];
      return casesOf(env, 'p06', (i) => !i.pre && !i.s.complete && !i.resolved('p06.verified') && !i.s.wait && !!gotKey(i))
        .map((i) => ({ ...i, id: 'p06', checker: pagesOwnerOf(i.client), self: env.personOf(i.check(gotKey(i))?.by_email) === pagesOwnerOf(i.client), anchors: { event: i.doneAt(gotKey(i)) } }));
    },
    steps: [
      { id: 'now', to: (i) => i.checker, level: 'ring', exempt: 'clock', when: (i) => !i.self, title: (i) => `קיבלת גישות: ${i.name}`, body: (i, env) => `יש לך 30 דקות לבדוק אותן מהכספת ולסדר את העמודים. יעד ${whenText(addWorkingMinutes(i.anchors.event, 30), env.now)}.` },
      // v10: whoever checks hears at his own deadline too (the deadline of 6: these same 30 office
      // minutes). Until then only Lior was rung, and the checker heard nothing until the next
      // morning's reminder (6 is in OWN_LATE: no "באיחור" of `lateOwn`). Nothing is added for Lior.
      { id: 'ofir30', officeMinutes: 30, to: (i) => i.checker, level: 'ring', exempt: 'clock', overdue: true, title: (i) => `באיחור: לבדוק את הגישות של ${i.name}`, body: () => `עבר היעד לבדיקת הגישות. לבדוק אותן מהכספת ולסמן. ${personName('lior')} קיבל הודעה.` },
      // v16: the checker is Anna or Nadia (pagesOwnerOf), hence the feminine words.
      { id: 'lior', officeMinutes: 30, to: 'lior', level: 'ring', overdue: true, title: (i) => `גישות לא נבדקו: ${i.name}`, body: (i) => `עבר היעד לבדיקת הגישות ו${personName(i.checker)} עוד לא סימנה שבדקה.` },
    ],
  },

  // 6: broken access. Lior at once and again after two office hours; the owner's
  // screen after a business day.
  {
    id: 'broken', event: 'גישה שבורה (6)', procs: ['p06'],
    instances(env) {
      const out = [];
      for (const a of env.access) {
        const c = env.clientById.get(a.client_id);
        // Since when it is broken (client_access.broken_since, kept by a trigger): an
        // edit of a broken row (a note, a new password that still fails) moves
        // updated_at, and must not start the ladder again or push the owner's step back.
        const at = parseDate(a.broken_since) || parseDate(a.updated_at);
        if (!c || a.status !== 'broken' || !at) continue;
        // Lior closed it as partly fixed ("עדיין חסר"): it stays red, and only the owner's screen follows it.
        const fix = readAccessFix(env.checksOf(c)[`p06.fixed.${a.network}`]);
        const partial = !!fix?.partial && fix.at >= new Date(at.getTime() - 5 * MIN);
        out.push({ id: `${a.id}@${at.toISOString()}`, cid: c.id, client: c, name: clientLabel(c), ref: 'p06', url: clientUrl(c.id, 'access'), network: a.network, partial, anchors: { event: at } });
      }
      return out;
    },
    steps: [
      { id: 'now', to: 'lior', level: 'ring', exception: true, when: (i) => !i.partial, title: (i) => `גישה לא עובדת: ${i.name}`, body: (i) => `${NETWORK_NAME[i.network] || i.network}. לתקן עם הלקוח ולעדכן בכספת.` },
      { id: 'again', officeMinutes: 120, to: 'lior', level: 'ring', exception: true, when: (i) => !i.partial, title: (i) => `גישה עדיין לא עובדת: ${i.name}`, body: (i) => `${NETWORK_NAME[i.network] || i.network}. עברו שעתיים עבודה.` },
      { id: 'board', businessDays: 1, to: OWNER, level: 'board', overdue: true, title: (i) => `גישה שבורה יותר מיום עסקים: ${i.name}`, body: (i) => NETWORK_NAME[i.network] || i.network },
    ],
  },

  // 5: the client filled the logins form (the owner's request of 6.10.2026;
  // app/access-logic.js, public.access_form_submit). Irit hears quietly. Ofir's (Ilai's
  // until 28.10.2026) "קיבלת גישות" and his 30 office minutes are the rule `access` above: the submission
  // marks 5's "access received", so that ladder starts from it. Only when 5 was marked
  // before the form came (the meeting was first, and `access` rang then) is Ofir rung
  // here, for what the client sent now; Lior after 30 office minutes while a login
  // from the client still waits for its check (status 'new').
  {
    id: 'accessForm', event: 'הלקוח מילא את פרטי הכניסה לרשתות (5)', procs: ['p05', 'p06'],
    instances(env) {
      const out = [];
      for (const l of env.accessLinks || []) {
        const c = env.clientById.get(l.client_id);
        const at = parseDate(l.submitted_at);
        if (!c || !at) continue;
        const checks = env.checksOf(c);
        const got = checks['p05.access'];
        const gotAt = got?.state === 'done' ? new Date(got.at) : null;
        const verified = ['p06.verified', 'p06.ok'].some((k) => ['done', 'na'].includes(checks[k]?.state));
        // `access` rings Ofir for this very event when the form itself marked 5.
        const covered = !!gotAt && Math.abs(gotAt - at) < MIN && !verified;
        const have = (l.summary || []).filter((s) => s.choice === 'have').map((s) => platformName(s.network, s.label));
        const pending = (env.access || []).filter((a) => a.client_id === c.id && a.status === 'new');
        out.push({ id: l.id, cid: c.id, client: c, name: clientLabel(c), ref: 'p05', url: clientUrl(c.id, 'access'), link: l, covered, have, pending, anchors: { event: at } });
      }
      return out;
    },
    steps: [
      { id: 'irit', to: 'irit', level: 'quiet', title: (i) => `הלקוח מילא את פרטי הכניסה לרשתות: ${i.name}`, body: (i) => summaryText(i.link.summary) || 'הפרטים בכספת.' },
      { id: 'ofir', to: (i) => pagesOwnerOf(i.client), level: 'ring', exempt: 'clock', when: (i) => !i.covered && i.have.length > 0, title: (i) => `קיבלת גישות מהלקוח: ${i.name}`, body: (i, env) => `הלקוח מילא בטופס: ${i.have.join(', ')}. יש לך 30 דקות לבדוק אותן מהכספת. יעד ${whenText(addWorkingMinutes(i.anchors.event, 30), env.now)}.` },
      { id: 'lior', officeMinutes: 30, to: 'lior', level: 'ring', when: (i) => !i.covered && i.pending.length > 0, title: (i) => `גישות מהלקוח לא נבדקו: ${i.name}`, body: () => 'עברו 30 דקות עבודה מאז שהלקוח מילא את הטופס, והגישות עוד מסומנות ״עוד לא נבדק״.' },
    ],
  },

  // 5: the link to the logins form was made and the client did not fill it by the end
  // of the next business day: Irit, quietly, with a ready message to the client in
  // her queue (messages.html, the template `access_nudge`); once more two business
  // days later, and never again. Filled, revoked or expired: the ladder stops. The
  // reminder never carries the link itself.
  {
    id: 'accessLink', event: 'הלקוח עוד לא מילא את פרטי הכניסה (5)', procs: ['p05'],
    instances(env) {
      const out = [];
      for (const l of env.accessLinks || []) {
        const c = env.clientById.get(l.client_id);
        const made = parseDate(l.created_at);
        if (!c || !made || linkState(l, env.now) !== 'waiting') continue;
        const [first, second] = nudgeTimes(l);
        out.push({ id: l.id, cid: c.id, client: c, name: clientLabel(c), ref: 'p05', url: clientUrl(c.id, 'p05'), link: l, anchors: { event: made, first, second, expires: parseDate(l.expires_at) } });
      }
      return out;
    },
    steps: [
      { id: 'nudge1', from: 'first', to: 'irit', level: 'quiet', expires: 'expires', title: (i) => `הלקוח עוד לא מילא את פרטי הכניסה: ${i.name}`, body: (i) => `הקישור נוצר ביום ${dayText(i.anchors.event)}. לשלוח לו תזכורת בקבוצה.` },
      { id: 'nudge2', from: 'second', to: 'irit', level: 'quiet', expires: 'expires', title: (i) => `פרטי הכניסה עדיין חסרים: ${i.name}`, body: (i) => `עברו עוד שני ימי עסקים. לשלוח ללקוח תזכורת אחרונה בקבוצה; הקישור תקף עד יום ${dayText(i.anchors.expires)}.` },
    ],
  },

  // 7: the 9 graphics. Since protocol v9 Ofir alone checks them, on his fast ladder (the
  // rule `fast` at the end of this file): Irit and Lior hear nothing of the check itself.
  // Irit is rung the moment he approved, to send them to the client (as in 23).
  {
    id: 'graphics9', event: 'אופיר אישר את 9 הגרפיקות: לשלוח ללקוח (7)', procs: ['p07'],
    instances(env) {
      return casesOf(env, 'p07', (i) => !!i.doneAt('p07.ofir') && !i.resolved('p07.sent') && !halted(i))
        .map((i) => ({ ...i, id: 'p07.ofir', anchors: { event: i.doneAt('p07.ofir') } }));
    },
    steps: [
      { id: 'irit', to: (i) => doerOf('p07.sent', 'irit', i.ctx), level: 'ring', title: (i) => `לשלוח ללקוח: 9 הגרפיקות · ${i.name}`, body: (i, env) => `${ownersV17() ? 'הגרפיקות אושרו' : 'אופיר אישר'}.${i.s.dueAt ? ` יעד ${whenText(i.s.goalAt || i.s.dueAt, env.now)}.` : ''}` },
    ],
  },

  // 5ב, 7א (protocol v8): the two links only Irit sends to the client, each a step of
  // its own on her list with "העתקת הקישור". Rung when the step opens. From its deadline
  // on it is a late item like any other: `lateOwn` rings her, `lateNag` at 09:00 and
  // 14:00 until it is marked, `late` tells Ofir and Lior (section 48; nothing here).
  // Not for history: a step that was imported, or that the client's own form closed.
  {
    id: 'clientLink', event: 'קישור ללקוח: טופס פרטי הכניסה (5ב), דף הסטטוס (7א)', procs: ['p05b', 'p07a'],
    instances(env) {
      // (7א opens with Ofir's approval of the graphics, protocol v9. An approval that is imported history,
      // as the migration of v9 writes for graphics checked before it, is not an event: the step stays on
      // Irit's list, and no ring says it has just opened.)
      const fromHistory = (i) => { const from = String(i.proc.start?.from || ''); return from.startsWith('item:') && i.checks[from.slice(5)]?.note === IMPORT_NOTE; };
      return ['p05b', 'p07a'].flatMap((b) => casesOf(env, b, (i) => !!i.s.ready && !!i.s.startAt && !!i.s.dueAt && !halted(i) && !fromHistory(i) && openOf(i, i.proc.owners[0]).length > 0)
        .map((i) => ({ ...i, id: `${i.proc.id}@${i.s.startAt.toISOString()}`, url: MINE_URL, anchors: { event: i.s.startAt, due: i.s.goalAt || i.s.dueAt } })));
    },
    steps: [
      { id: 'now', to: (i) => i.proc.owners[0], level: 'ring', exempt: 'clock', title: (i) => `${i.proc.items[0].label}: ${i.name}`, body: (i, env) => `מעתיקים את הקישור מהכרטיס ב״המשימות שלי״, שולחים ללקוח ומסמנים. יעד ${whenText(i.anchors.due, env.now)}.` },
    ],
  },

  // 7, 23, 26: the client did not answer within 10, 10 or 5 office minutes of the sending.
  {
    id: 'answer', event: 'הלקוח לא ענה (7, 23, 26)', procs: ['p07', 'p23', 'p26'],
    instances(env) {
      const out = [];
      // v13: no call any more (CALL_CLOCKS in app/clocks.js): nothing rings Irit to call the client.
      for (const [b, spec] of Object.entries(CALL_CLOCKS ? ANSWER_CLOCKS : {})) {
        for (const i of casesOf(env, b)) {
          const sentAt = i.doneAt(`${b}.sent`);
          if (!sentAt) continue;
          const since = (k) => { const x = i.check(k); return !!x && x.state === 'done' && new Date(x.at) >= sentAt; };
          if (since(`${b}.answered`) || since(`${b}.call`) || (spec.approval && since(spec.approval))) continue;
          // A fix request is an answer (section 48): the client wrote what to fix.
          if ((spec.notes && since(spec.notes)) || (spec.approval && fixAnswered([...env.tasks, ...(env.doneTasks || [])], i.cid, i.pre + spec.approval, sentAt))) continue;
          if (i.s.wait && new Date(i.s.wait.at) >= sentAt) continue;
          out.push({ ...i, id: `${i.proc.id}@${sentAt.toISOString()}`, what: spec.what, minutes: spec.minutes, anchors: { event: sentAt, due: addWorkingMinutes(sentAt, spec.minutes) } });
        }
      }
      return out;
    },
    steps: [
      { id: 'due', from: 'due', to: 'irit', level: 'ring', exempt: 'clock', title: (i) => `הלקוח לא ענה: ${i.name}`, body: (i) => `${i.what}. עברו ${i.minutes} דקות בלי תשובה: להתקשר.` },
    ],
  },

  // 11: setting the shoot day. Since v6 (3.10.2026) it starts right after the group is
  // opened and is due by the end of the next business day (a client that started
  // before keeps 3 business days from the meeting: the same steps, on its own dates).
  // Irit in the app when it starts, her digest every morning while it is open, a ring
  // at 16:00 on the due day. Late: Ofir and Lior quietly, and the owner's summary (`late`).
  {
    id: 'shootDate', event: 'יום צילום לא נסגר (11)', procs: ['p11'],
    instances(env) {
      return casesOf(env, 'p11', (i) => !!i.s.startAt && !!i.s.dueAt && !halted(i))
        .map((i) => ({ ...i, id: i.proc.id, anchors: { event: i.s.startAt, due: i.s.goalAt || i.s.dueAt } }));
    },
    steps: (i, env) => [
      { id: 'start', to: 'irit', level: 'quiet', title: () => `לקבוע יום צילום: ${i.name}`, body: () => `במועד המוקדם ביותר. כשהתאריך במערכת, זה סגור. יעד: ${whenText(i.anchors.due, env.now)}.` },
      ...dailyDigest(i, env, 'irit', (n) => `יום צילום עוד לא נסגר (יום ${n}): ${i.name}`, 99),
      { id: 'due16', from: 'due', at: '16:00', to: 'irit', level: 'ring', title: () => `יום הצילום עוד לא נסגר: ${i.name}`, body: () => 'היעד: סוף היום. עוד אין תאריך במערכת.' },
    ],
  },

  // 12: scripts, due at the end of business day 2 (decision 14: the Zoom is on day
  // 3). A daily count in Lior's digest; a ring at 12:00 on day 2 if not done.
  {
    id: 'scripts', event: 'תסריטים (12)', procs: ['p12'],
    instances(env) {
      return casesOf(env, 'p12', (i) => charAt(i) && !halted(i)).map((i) => ({ ...i, id: i.proc.id, anchors: { event: charAt(i) } }));
    },
    steps: (i, env) => [
      ...dailyDigest(i, env, 'lior', (n) => `תסריטים, יום ${n} מתוך 2: ${i.name}`, 2),
      { id: 'day2', businessDays: 2, at: '12:00', to: 'lior', level: 'ring', title: () => `תסריטים: היום היעד · ${i.name}`, body: () => 'עוד אין תסריטים מוכנים בכרטיס. היעד: סוף היום, והזום מחר.' },
    ],
  },

  // 13: no client approval of the scripts. Lior and Irit two business days before the
  // shoot (a red alert); the owner, at once, one business day before (owner case 2).
  // Waiting on the client does not silence it: that is exactly the risk.
  {
    id: 'approval', event: 'אין אישור לקוח על התסריטים (13)', procs: ['p13'],
    instances(env) {
      return casesOf(env, 'p13', (i) => shootAt(i) && shootAt(i) > env.now && !i.resolved('p13.approved') && !halted(i, { wait: false }))
        .map((i) => ({ ...i, id: `${i.proc.id}@${shootAt(i).toISOString()}`, anchors: { event: shootAt(i), shoot: shootAt(i) } }));
    },
    steps: [
      { id: 'lior', prevBusinessDays: 2, at: '10:00', to: 'lior', level: 'ring', exempt: 'urgent', expires: 'shoot', title: (i) => `אין אישור לקוח על התסריטים: ${i.name}`, body: (i, env) => `הצילום ${whenText(i.anchors.shoot, env.now)}. לא מצלמים תוכן שלא אושר.` },
      { id: 'irit', prevBusinessDays: 2, at: '10:00', to: 'irit', level: 'ring', exempt: 'urgent', expires: 'shoot', title: (i) => `אין אישור לקוח על התסריטים: ${i.name}`, body: (i, env) => `הצילום ${whenText(i.anchors.shoot, env.now)}. לוודא מול הלקוח.` },
      { id: 'owner', prevBusinessDays: 1, at: '10:00', to: OWNER, level: 'ring', expires: 'shoot', title: (i) => `צילום בסיכון: ${i.name}`, body: (i, env) => `אין אישור לקוח על התסריטים, והצילום ${whenText(i.anchors.shoot, env.now)}.` },
    ],
  },

  // 15: the day before the shoot (the business day before; for a Sunday shoot,
  // Thursday). 10:30 Lior with the drafts, 11:15 Irit's check, 12:00 Lior urgent if
  // something is still open, 15:00 the owner if the reminders were not sent.
  {
    id: 'eve', event: 'יום לפני הצילום (15)', procs: ['p15'],
    instances(env) {
      return casesOf(env, 'p15', (i) => shootAt(i) && shootAt(i) > env.now && !halted(i, { wait: false }))
        .map((i) => ({ ...i, id: `${i.proc.id}@${shootAt(i).toISOString()}`, anchors: { event: shootAt(i), shoot: shootAt(i) } }));
    },
    steps: [
      { id: '1030', prevBusinessDays: 1, at: '10:30', to: 'lior', level: 'ring', exempt: 'shoot', shoot: true, expires: 'shoot', when: (i) => openItems(i, eveSent(i)).length > 0, title: (i, env) => `צילום ${whenText(i.anchors.shoot, env.now)}: ${i.name}`, body: (i) => (isSolo(i.ctx) ? 'הנוסחים מוכנים: ללקוח ולצוות (יום בלי משפיענים). לשלוח ולסמן בכרטיס.' : 'הנוסחים מוכנים: ללקוח, למשפיענים ולצוות. לשלוח ולסמן בכרטיס.') },
      { id: '1115', prevBusinessDays: 1, at: '11:15', to: 'irit', level: 'ring', exempt: 'shoot', shoot: true, expires: 'shoot', when: (i) => !i.resolved('p15.irit'), title: (i) => `הכנות ליום צילום: ${i.name}`, body: () => 'לוודא שהכול מוכן ליום הצילום וללחוץ ״בוצע״.' },
      { id: '1200', prevBusinessDays: 1, at: '12:00', to: 'lior', level: 'ring', exempt: 'urgent', shoot: true, expires: 'shoot', when: (i) => openOf(i, 'lior').length > 0, title: (i) => `דחוף: יום לפני הצילום עוד פתוח · ${i.name}`, body: (i) => `עוד פתוח: ${openOf(i, 'lior').length} פריטים בתהליך 15.` },
      { id: '1500', prevBusinessDays: 1, at: '15:00', to: OWNER, level: 'ring', shoot: true, expires: 'shoot', when: (i) => openItems(i, eveSent(i)).length > 0, title: (i) => `צילום בסיכון: ${i.name}`, body: (i, env) => `התזכורות של יום לפני הצילום עוד לא נשלחו. הצילום ${whenText(i.anchors.shoot, env.now)}.` },
    ],
  },

  // 16: the photographer's briefing (Lior at 17:00, Eli's "קיבלתי", Lior at 20:00) left in v15
  // (the owner, 27.12.2026: "תוריד את התדריך").

  // 17–21: the shoot day. Eli an hour before his own arrival (two hours before the
  // influencers: he arrives an hour before them, and every text that tells him a time
  // names his own, the owner's rule of 7.10.2026) and 15 minutes before the influencers;
  // Lior if Eli did not mark arriving 15 minutes after his time; time management by
  // shoot type; the expected end if the day is not closed.
  // A day without influencers (25.10.2026): Eli (when he films it) arrives at the shoot's own
  // time, so his reminder is an hour before it and Lior hears 15 minutes after it; there is no
  // "הבי־רול גמור?" and no influencers' window, only the expected end (SOLO.minutes). With
  // Eliel (no account) the case is the day's closing (19) and only Lior's end is left.
  {
    id: 'shoot', event: 'יום הצילום (17–21)', procs: ['p19b', 'p19'],
    instances(env) {
      const today = (i) => !!shootAt(i) && dayKeyIL(shootAt(i)) === dayKeyIL(env.now);
      // v15: Eli's day is 19ב (his two marks); a day he said he is not at tells him nothing.
      return [...casesOf(env, 'p19b', (i) => today(i) && !i.resolved(ELI_ABSENT)), ...casesOf(env, 'p19', (i) => today(i) && !eliFilms(i.ctx))]
        .map((i) => {
          const at = shootAt(i);
          return { ...i, id: `${i.proc.id}@${at.toISOString()}`, star: starShort(i.ctx.shoot_type), solo: isSolo(i.ctx), eli: eliFilms(i.ctx), url: SHOOT_URL(i.cid), anchors: { event: at, shoot: at, endOfDay: atTimeIL(at, 23, 59) } };
        });
    },
    steps: (i) => {
      const s = { level: 'ring', exempt: 'shoot', shoot: true, expires: 'endOfDay' };
      const dayOpen = (b) => { const x = i.same(b); return !!x && !x.complete; };
      const endMin = i.solo ? SOLO.minutes : i.star ? 180 : 330;
      const endLior = { ...s, id: 'endLior', minutes: endMin, to: 'lior', when: () => dayOpen('p19'), title: () => `סיום יום הצילום: ${i.name}`, body: () => (i.solo ? 'כל הסרטונים של היום, והכונן אצלך.' : 'סרטון המלצה, כל הכמות, והכונן חוזר אליך.') };
      if (!i.eli) return [endLior];
      const arrive = arrivalOf(i.anchors.shoot, i.solo);
      if (i.solo) {
        return [
          { ...s, id: 'eli2h', minutes: -60, to: 'eli', expires: 'shoot', title: (_, env) => (sentOnTime(i.anchors.shoot, env.now, 60) ? `בעוד שעה ההגעה שלך לצילום: ${i.name}` : env.now < arrive ? `ההגעה שלך לצילום ${inTimeWords(arrive, env.now)}: ${i.name}` : `שעת ההגעה שלך לצילום עברה: ${i.name}`), body: () => `${arrivalText(i.anchors.shoot, true)}${i.client.address ? ` · ${i.client.address}` : ''}.` },
          endLior,
          { ...s, id: 'endEli', minutes: endMin, to: 'eli', when: () => dayOpen('p19b'), title: () => `סיום יום הצילום: ${i.name}`, body: () => 'לסמן ״בוצע יום צילום״ ולהעלות את החומרים לדרייב.' },
        ];
      }
      return [
        { ...s, id: 'eli2h', minutes: -120, to: 'eli', expires: 'shoot', title: (_, env) => (sentOnTime(i.anchors.shoot, env.now, 120) ? `בעוד שעה ההגעה שלך לצילום: ${i.name}` : env.now < arrivalOf(i.anchors.shoot) ? `ההגעה שלך לצילום ${inTimeWords(arrivalOf(i.anchors.shoot), env.now)}: ${i.name}` : `שעת ההגעה שלך לצילום עברה: ${i.name}`), body: () => `${arrivalText(i.anchors.shoot)}${i.client.address ? ` · ${i.client.address}` : ''}.` },
        ...(i.star
          ? [{ ...s, id: 'hourLeft', minutes: 120, to: 'lior', when: () => dayOpen('p19'), title: () => `נותרה שעה: ${i.name}`, body: () => `צילום עם ${i.star}: עד 3 שעות.` }]
          : [
            { ...s, id: 'begin', minutes: 30, to: 'lior', when: () => dayOpen('p19'), title: () => `להתחיל לצלם: ${i.name}`, body: () => 'עברה חצי שעה של התארגנות.' },
            { ...s, id: 'progress', minutes: 240, to: 'lior', when: () => dayOpen('p19'), title: () => `בדיקת התקדמות: ${i.name}`, body: () => 'עברו 4 שעות. כמה סרטונים צולמו?' },
          ]),
        endLior,
        { ...s, id: 'endEli', minutes: endMin, to: 'eli', when: () => dayOpen('p19b'), title: () => `סיום יום הצילום: ${i.name}`, body: () => 'לסמן ״בוצע יום צילום״ ולהעלות את החומרים לדרייב.' },
      ];
    },
  },

  // 22א: the editor's assignment. Since protocol v9 it is Ofir's alone, on his fast ladder
  // (the rule `fast` at the end of this file); the rule `assign` (Ofir at once, the next
  // morning's digest, Lior's hard stop at 12:00 the next business day) is gone with it.

  // 22–24: the editor. A ring on assignment (protocol v14: the editing starts there; "עוד לא
  // התחלת" and Lior's and Ofir's "עריכה לא התחילה" left with "התקבל הכונן"), days 2 and 3 in the digest,
  // and day 3 at 15:00. Paused editing stops it.
  {
    id: 'editing', event: 'עורך שויך והתקדמות עריכה (22, 24)', procs: ['p22', 'p24'],
    instances(env) {
      return casesOf(env, 'p22', (i) => !!i.ctx.editor && !!i.doneAt('p22a.assigned') && !pauseOf(i.proc, i.checks) && !i.s.wait)
        .map((i) => {
          const p24 = i.same('p24');
          const assigned = i.doneAt('p22a.assigned');
          // Lior moved the deadlines (editing paused): days 2 and 3 move with them.
          const shift = readShift(i.checks[SHIFT_KEY(i.pre)]);
          return {
            ...i, id: i.proc.id, who: editorsOf(i.ctx), todo: readTodo(i.checks[TODO_KEY(i.pre)]), days: editingDaysOf(i.client), url: EDITOR_URL(i.cid), ready: !!p24 && (p24.complete || i.resolved('p24.notify')), p24due: p24?.goalAt || p24?.dueAt, p27due: i.same('p27')?.goalAt || i.same('p27')?.dueAt,
            anchors: { event: assigned, days: shift ? businessDayFrom(assigned, shift) : assigned },
          };
        })
        .filter((i) => !i.ready);
    },
    steps: [
      {
        id: 'assigned', to: (i) => i.who, level: 'ring',
        // An editor swap (Ofir's "החלפת עורך", Lior's decision on a paused editing, or the card): the one before hears too.
        handover: { title: (i) => `העריכה של ${i.name} עברה ל${personName(i.who)}`, body: () => 'הלקוח כבר לא בעריכה אצלך.', url: () => 'editor.html' },
        title: (i) => `לקוח חדש בעריכה אצלך: ${i.name}`, body: (i, env) => [i.todo && todoText(i.todo), i.p24due && `בדרייב ואצל אופיר עד ${whenText(i.p24due, env.now)}`, i.p27due && `סגירה עד ${whenText(i.p27due, env.now)}`].filter(Boolean).join(' · '),
      },
      // The last editing day: day 2 since protocol v11 (the owner, 21.10.2026), day 3 for a client from before.
      { id: 'day2', from: 'days', businessDays: 2, at: '08:30', to: (i) => i.who, level: 'digest', title: (i) => `עריכה, יום 2 מתוך ${i.days}: ${i.name}`, body: (i) => (i.days === 2 ? 'עד סוף היום: הכול בדרייב ואצל אופיר.' : '') },
      { id: 'day2pm', from: 'days', businessDays: 2, at: '15:00', when: (i) => i.days === 2, to: (i) => i.who, level: 'ring', title: (i) => `היום יום 2: ${i.name}`, body: () => 'עד סוף היום כל הסרטונים בדרייב, ולחיצה על "מוכן לבדיקה".' },
      { id: 'day3', from: 'days', businessDays: 3, at: '08:30', when: (i) => i.days === 3, to: (i) => i.who, level: 'digest', title: (i) => `עריכה, יום 3 מתוך 3: ${i.name}`, body: () => 'עד סוף היום: הכול בדרייב ואצל אופיר.' },
      { id: 'day3pm', from: 'days', businessDays: 3, at: '15:00', when: (i) => i.days === 3, to: (i) => i.who, level: 'ring', title: (i) => `היום יום 3: ${i.name}`, body: () => 'עד סוף היום כל הסרטונים בדרייב, ולחיצה על "מוכן לבדיקה".' },
    ],
  },

  // 23: the rest of the graphics. Ofir's check (and each check after a round of fixes) is
  // on his fast ladder since protocol v9 (the rule `fast`); Irit sends once he approved.
  {
    id: 'graphicsRest', event: 'אופיר אישר את יתרת הגרפיקות: לשלוח ללקוח (23)', procs: ['p23'],
    instances(env) {
      return casesOf(env, 'p23', (i) => !!i.doneAt('p23.ofir') && !i.resolved('p23.sent') && !halted(i))
        .map((i) => ({ ...i, id: 'p23.ofir', anchors: { event: i.doneAt('p23.ofir') } }));
    },
    steps: [
      { id: 'irit', to: 'irit', level: 'ring', title: (i) => `לשלוח ללקוח: יתרת הגרפיקות · ${i.name}`, body: () => 'אופיר אישר.' },
    ],
  },

  // Irit gets the review and the assignment rings as Ofir (the owner, 5.11.2026: "היא עושה את זה בנוסף לאופיר").
  // 24→25: ready for quality control. Ofir at once and again after 40 office
  // minutes (the clock stops while he is in a characterization, decision 11);
  // Lior's list after an office hour.
  // After a return for fixes, "the fixes are ready" (or the videos marked ready
  // again) starts the same ladder for the new check.
  {
    id: 'qa', event: 'מוכן לבדיקה (24→25)', procs: ['p25'],
    instances(env) {
      return casesOf(env, 'p25', (i) => !halted(i)).flatMap((i) => {
        const q = qaState(i.checks, i.pre, 'videos');
        if (q.stage !== 'ofir') return [];
        const at = q.readyAt;
        return [{ ...i, id: `${i.proc.id}@${at.toISOString()}`, round: q.round, anchors: { event: at, due40: qaClock(env, at, 40), due60: qaClock(env, at, 60) } }];
      });
    },
    steps: [
      { id: 'now', to: (i) => (ownersV17() ? [doerOf('p25', 'ofir', i.ctx)] : QA_PAIR), level: 'ring', title: (i) => `${i.round > 1 ? `התיקונים מוכנים לבדיקה (סבב ${i.round - 1})` : 'מוכן לבדיקה'}: ${i.name}`, body: (i, env) => `הסרטונים בדרייב. בקרה עד ${whenText(i.anchors.due60, env.now)}.` },
      { id: 'again', from: 'due40', to: QA_PAIR, level: 'ring', title: (i) => `מחכה לבקרה 40 דקות: ${i.name}`, body: () => 'העורך מחכה לבקרת האיכות.' },
      { id: 'lior', from: 'due60', to: 'lior', level: 'digest', list: true, overdue: true, title: (i) => `בקרת איכות לא בוצעה תוך שעה: ${i.name}`, body: () => 'אופיר עוד לא אישר או החזיר לתיקון.' },
    ],
  },

  // 25: Ofir approved. Irit "send to the client now" (ring); Lior "campaign" (quiet).
  {
    id: 'approved', event: 'אופיר אישר (25)', procs: ['p25', 'p26', 'p30'],
    instances(env) {
      return casesOf(env, 'p25', (i) => !!i.doneAt('p25.approved')).map((i) => {
        const p26 = i.same('p26');
        const p30 = i.same('p30');
        return { ...i, id: i.proc.id, send: !!p26 && !p26.complete && !p26.wait, campaign: !!p30 && !p30.complete, anchors: { event: i.doneAt('p25.approved') } };
      }).filter((i) => i.send || i.campaign);
    },
    steps: [
      { id: 'irit', to: (i) => doerOf('p26', 'irit', i.ctx), level: 'ring', when: (i) => i.send, title: (i) => `לשלוח ללקוח עכשיו: הסרטונים · ${i.name}`, body: () => (ownersV17() ? 'הבקרה אישרה.' : 'אופיר אישר.') + ' אחרי השליחה רץ שעון של 5 דקות.' },
      // v16 (30.12.2026): the campaigns are Anna's and Nadia's (the step id stays 'lior').
      { id: 'lior', to: (i) => accessOwnerOf(i.ctx), level: 'quiet', when: (i) => i.campaign, title: (i) => `אפשר לבנות קמפיין: ${i.name}`, body: () => 'אופיר אישר את הסרטונים. יעד: יום עסקים.' },
    ],
  },

  // 28–29: scheduling and the Gantt, two hours from the client's approval (Ilai),
  // with a message at the start and 30 minutes before; then Irit "send the Gantt".
  {
    id: 'publish', event: 'תזמון וגאנט (28, 29)', procs: ['p28', 'p29'],
    instances(env) {
      return casesOf(env, 'p28', (i) => !!i.finishedAt('p27')).flatMap((i) => {
        const p29 = i.same('p29');
        const out = [];
        const open = !i.s.complete;
        if (open && !i.s.wait) out.push({ ...i, id: i.proc.id, stage: 'ilai', anchors: { event: i.finishedAt('p27'), due: i.s.goalAt || i.s.dueAt } });
        // v13: the Gantt is ready when the system closed the scheduling (GANTT_READY); before v13, Ilai's p29.filled.
        const filled = i.doneAt(GANTT_READY) || i.doneAt('p29.filled');
        // v10: her sending has its own clock from this moment (30 office minutes, the stage of 29's deadline).
        if (filled && !i.resolved('p29.sent')) out.push({ ...i, id: `${i.proc.id}.gantt`, stage: 'irit', sendBy: p29?.goalAt || p29?.dueAt || null, anchors: { event: filled } });
        return out;
      });
    },
    steps: [
      { id: 'start', to: 'ilai', level: 'ring', exempt: 'clock', when: (i) => i.stage === 'ilai', title: (i) => `שעתיים לתזמון ולגאנט: ${i.name}`, body: (i, env) => `הלקוח אישר את הסרטונים. יעד ${whenText(i.anchors.due, env.now)}.` },
      { id: 'pre30', from: 'due', officeMinutes: -30, to: 'ilai', level: 'ring', exempt: 'clock', when: (i) => i.stage === 'ilai', title: (i) => `עוד 30 דקות: תזמון וגאנט · ${i.name}`, body: (i, env) => `יעד ${whenText(i.anchors.due, env.now)}.` },
      { id: 'gantt', to: 'irit', level: 'ring', when: (i) => i.stage === 'irit', title: (i) => `לשלוח גאנט: ${i.name}`, body: (i, env) => `כל התכנים בגאנט תוזמנו.${i.sendBy ? ` יעד ${whenText(i.sendBy, env.now)}.` : ''}` },
    ],
  },

  // 31: the weekly call. Lior's digest on Sunday and Wednesday, a ring on Thursday at
  // 12:00, and at 18:00 on Thursday it is recorded as missed on the owner's screen.
  {
    id: 'weekly', event: 'שיחה שבועית (31)', procs: ['p31'],
    instances(env) {
      const week = weekKey(env.now);
      const sunday = dayFromKeyIL(week);
      return casesOf(env, 'p31', (i) => !i.pre && i.s.ready).filter((i) => {
        const x = i.check('p31.call');
        return !(x && x.state === 'done' && new Date(x.at) >= sunday);
      }).map((i) => ({ ...i, id: `p31@${week}`, anchors: { event: sunday } }));
    },
    steps: [
      { id: 'sun', at: '08:30', to: 'lior', level: 'digest', title: (i) => `שיחה שבועית השבוע: ${i.name}`, body: () => '' },
      { id: 'wed', days: 3, at: '08:30', to: 'lior', level: 'digest', title: (i) => `שיחה שבועית השבוע: ${i.name}`, body: () => 'עוד לא נרשמה.' },
      { id: 'thu', days: 4, at: '12:00', to: 'lior', level: 'ring', title: (i) => `שיחה שבועית: ${i.name}`, body: () => 'עוד לא נרשמה שיחה השבוע.' },
      { id: 'missed', days: 4, at: '18:00', to: OWNER, level: 'board', overdue: true, title: (i) => `שיחה שבועית הוחמצה: ${i.name}`, body: () => 'באחריות ליאור.' },
    ],
  },

  // Irit's daily messages to clients: the list in her 08:30 digest; at 14:00 (quiet)
  // the clients who did not get one yet. Off since 9.11.2026 (the owner, Irit: "מיותר.
  // אין מצב שמספיקה לשלוח הודעות לכולם"): the queue is no one's job, nothing rings.
  {
    id: 'dailyMessages', event: 'הודעות יומיות ללקוחות', procs: [],
    instances(env) {
      if (MESSAGES_OFF) return [];
      if (!isBusinessDay(env.now)) return [];
      const today = dayKeyIL(env.now);
      const got = new Set(env.messages.filter((m) => m.sent_at && dayKeyIL(new Date(m.sent_at)) === today).map((m) => m.client_id));
      const left = env.clients.filter((c) => !got.has(c.id));
      if (!left.length) return [];
      return [{ id: today, cid: null, name: '', left, url: 'messages.html', anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: 'list', at: '08:30', to: 'irit', level: 'digest', title: (i) => `הודעות יומיות ללקוחות: ${i.left.length}`, body: () => '' },
      { id: '1400', at: '14:00', to: 'irit', level: 'quiet', title: (i) => `עוד לא קיבלו הודעה היום: ${i.left.length} לקוחות`, body: (i) => names(i.left.map((c) => c.name)) },
    ],
  },

  // 32: Irit's daily control. In her digest; a ring at 14:00 if not done; Lior's
  // list when it was missed.
  {
    id: 'control32', event: 'בקרה יומית (32)', procs: [],
    instances(env) {
      if (!isBusinessDay(env.now) || !env.clients.length) return [];
      const today = dayKeyIL(env.now);
      if (env.reviews.some((r) => r.kind === 'p32' && r.day === today)) return [];
      return [{ id: today, cid: null, name: '', url: 'clients.html#control', anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: 'list', at: '08:30', to: 'irit', level: 'digest', title: () => 'בקרה יומית (32) היום', body: () => '' },
      { id: '1400', at: '14:00', to: 'irit', level: 'ring', title: () => 'הבקרה היומית עוד לא בוצעה', body: () => 'תהליך 32: לעבור על המשימות ולסמן את החריגות.' },
      { id: 'lior', at: '18:00', to: 'lior', level: 'digest', list: true, overdue: true, title: () => 'הבקרה היומית של עירית הוחמצה', body: () => '' },
    ],
  },

  // 14 (protocol v8): the daily follow-up before the shoot day. One line in Irit's
  // morning digest with the number of clients, and one ring at 12:00 while a client of
  // today is still unanswered. A day that passed is gone: nothing is late, nobody else
  // is told (a topic she marks as stuck goes to Lior as an exception, at once).
  {
    id: 'followup', event: 'מעקב יומי לפני יום הצילום (14)', procs: ['p14'],
    instances(env) {
      if (!isBusinessDay(env.now)) return [];
      const n = followupDue(followupRows({ clients: env.clients, checksOf: env.checksOf, stateOf: env.stateOf, now: env.now })).length;
      if (!n) return [];
      return [{ id: dayKeyIL(env.now), cid: null, name: '', n, url: FOLLOWUP_URL, anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: 'list', at: '08:30', to: 'irit', level: 'digest', title: (i) => followupLine(i.n), body: () => '' },
      { id: '1200', at: '12:00', to: 'irit', level: 'ring', title: (i) => `${followupLine(i.n)} עוד לא נבדקו היום`.replace('לקוח אחד עוד לא נבדקו', 'לקוח אחד עוד לא נבדק'), body: () => 'לכל לקוח לחיצה אחת: ״הכול תקין״, או מה תקוע.' },
    ],
  },

  // 22א: no clock on the assignment since 30.10.2026 (the owner): one ring to Ofir at 12:00 on a
  // working day while clients wait for an editor. None on a day nobody waits at noon: a client
  // that starts waiting in the afternoon is told the next day (`until`).
  {
    id: 'assign12', event: 'לקוחות שמחכים לשיוך עורך (22א)', procs: ['p22a'],
    instances(env) {
      if (!isBusinessDay(env.now)) return [];
      const checks = Object.fromEntries(env.clients.map((c) => [c.id, env.checksOf(c)]));
      const n = awaitingEditor({ clients: env.clients.filter((c) => !inLanding(c)), stateOf: env.stateOf, checks }).length;
      if (!n) return [];
      return [{ id: dayKeyIL(env.now), cid: null, name: '', n, url: 'qa.html#assign-h', anchors: { event: atTimeIL(env.now, 0), until: atTimeIL(env.now, 12, 30) } }];
    },
    steps: [
      { id: '1200', at: '12:00', to: QA_PAIR, level: 'ring', expires: 'until', title: (i) => (i.n === 1 ? 'לקוח אחד מחכה לשיוך עורך' : `${i.n} לקוחות מחכים לשיוך עורך`), body: () => 'בוחרים עורך וזמן עריכה בעמוד בקרה ושיוך.' },
    ],
  },

  // 33: the pass over all clients, at least every other business day. Irit's since
  // 26.10.2026 (the owner; Ofir's until then): in her digest on the day it is due, and from
  // the third business day as late, in her digest. It is nobody else's task: the owner, Lior
  // and Ofir may look at pass.html, and are not told (Lior's list had it until then).
  {
    id: 'control33', event: 'מעבר על הלקוחות (33)', procs: [],
    instances(env) {
      if (!isBusinessDay(env.now) || !env.clients.length) return [];
      const days = env.reviews.filter((r) => r.kind === 'p33').map((r) => r.day).sort();
      const last = days.at(-1);
      const gap = last ? businessDaysBetween(dayFromKeyIL(last), env.now) : 99;
      if (gap < 2) return [];
      return [{ id: dayKeyIL(env.now), cid: null, name: '', gap, url: 'pass.html', anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: 'due', at: '08:30', to: PASS_OWNER, level: 'digest', when: (i) => !lateGap(i.gap), title: () => 'מעבר על הלקוחות (33) היום', body: () => '' },
      { id: 'late', at: '08:30', to: PASS_OWNER, level: 'digest', overdue: true, when: (i) => lateGap(i.gap), title: (i) => `המעבר על הלקוחות (33) באיחור: ${i.gap} ימי עסקים בלי מעבר`, body: () => '' },
    ],
  },

  // Thursday: the status summaries of the full pass (33), Irit's since 26.10.2026 (the
  // owner; Ofir's until then). One message at 09:00 (it falls in 09:00–09:30, so it arrives
  // in the 08:30 digest) and the 13:00 target, to her alone: Lior's list and the owner's
  // board no longer hear of it (the pass is a task for nobody else).
  {
    id: 'thursday', event: 'סיכום חמישי', procs: [],
    instances(env) {
      if (weekdayIL(env.now) !== 4 || !isBusinessDay(env.now)) return [];
      const week = weekKey(env.now);
      const have = new Set(env.statusNotes.filter((n) => n.week === week).map((n) => n.client_id));
      const missing = env.clients.filter((c) => !have.has(c.id));
      if (!missing.length) return [];
      return [{ id: week, cid: null, name: '', missing, url: 'pass.html#th-h', anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: '0900', at: '09:00', to: PASS_OWNER, level: 'ring', title: (i) => `סיכומי מצב לחמישי: ${i.missing.length} לקוחות`, body: () => 'היעד: 13:00, ואז שולחים ללקוחות את העדכון של חמישי.' },
      { id: '1300', at: '13:00', to: PASS_OWNER, level: 'quiet', overdue: true, title: (i) => `יעד 13:00: חסרים ${i.missing.length} סיכומים`, body: (i) => names(i.missing.map((c) => c.name)) },
    ],
  },

  // Urgent tasks and urgent exceptions: the owner of the task at once with
  // "התחלתי"; Lior after 30 office minutes without it (decision 9); the owner of
  // the office after four office hours still open (owner case 1).
  {
    id: 'urgent', event: 'משימה דחופה', procs: [],
    instances(env) {
      return env.tasks.filter((t) => t.urgent && !t.done_at && env.clientById.has(t.client_id) && parseDate(t.created_at)).map((t) => {
        const c = env.clientById.get(t.client_id);
        return { id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, who: t.owner, started: !!t.started_at, url: TASK_URL(c.id), anchors: { event: parseDate(t.created_at) } };
      });
    },
    steps: [
      { id: 'now', to: (i) => i.who, level: 'ring', exempt: 'urgent', exception: true, handover: true, when: (i) => !i.started, title: (i) => `משימה דחופה: ${i.name}`, body: (i) => `${i.task.title}. ללחוץ "התחלתי".` },
      { id: 'lior', officeMinutes: 30, to: 'lior', level: 'ring', exempt: 'urgent', exception: true, when: (i) => !i.started && i.who !== 'lior', title: (i) => `משימה דחופה לא התחילה: ${i.name}`, body: (i) => `${personName(i.who)}: ${i.task.title}. עברו 30 דקות עבודה.` },
      { id: 'owner', officeMinutes: 240, to: OWNER, level: 'ring', title: (i) => `חריגה דחופה פתוחה 4 שעות: ${i.name}`, body: (i) => `${personName(i.who)}: ${i.task.title}` },
    ],
  },

  // An exception reported to Lior that is not urgent: his 12:00 or 16:00 list; the
  // owner's screen after a business day.
  {
    id: 'exception', event: 'חריגה לליאור', procs: [],
    instances(env) {
      return env.tasks.filter((t) => t.source === 'escalation' && !t.urgent && !t.done_at && env.clientById.has(t.client_id) && parseDate(t.created_at)).map((t) => {
        const c = env.clientById.get(t.client_id);
        return { id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, who: t.owner, url: TASK_URL(c.id), anchors: { event: parseDate(t.created_at) } };
      });
    },
    steps: [
      // "אין מי שייצא לאפיון" and missing information that blocks today's work ring at
      // once (the matrix); every other exception goes to his list.
      { id: 'nobody', to: (i) => i.who, level: 'ring', exception: true, when: (i) => i.task.title.startsWith(NO_CHARACTERIZER), title: (i) => `אין מי שייצא לאפיון: ${i.name}`, body: (i) => i.task.title.slice(NO_CHARACTERIZER.length).replace(/^[\s:(]+/, '') },
      { id: 'blocking', to: (i) => i.who, level: 'ring', exception: true, when: (i) => isBlockingTitle(i.task.title), title: (i) => `חסר מידע לעבודה היום: ${i.name}`, body: (i) => i.task.title.replace(/^חסר מידע (שחוסם עבודה|לעבודה) היום[\s:]*/, '') },
      { id: 'list', to: (i) => i.who, level: 'digest', list: true, when: (i) => !ringsAtOnce(i.task.title), title: (i) => `חריגה: ${i.name}`, body: (i) => i.task.title },
      // The matrix: when nobody can go, Irit is told too (quiet).
      { id: 'nobodyIrit', to: 'irit', level: 'quiet', when: (i) => i.task.title.startsWith(NO_CHARACTERIZER) && i.who !== 'irit', title: (i) => `אין מי שייצא לאפיון: ${i.name}`, body: (i) => `עבר לליאור. ${i.task.title.slice(NO_CHARACTERIZER.length).replace(/^[\s:(]+/, '')}` },
      { id: 'board', businessDays: 1, to: OWNER, level: 'board', overdue: true, title: (i) => `חריגה פתוחה יותר מיום עסקים: ${i.name}`, body: (i) => i.task.title },
    ],
  },

  // An ordinary task: quiet when created, in the digest on the morning it is due;
  // a day late, Ofir and Lior are told (quiet; the owner's decision of 3.10.2026) and
  // the ladder of a late item starts for its owner (section 48); what is late is in
  // the owners' end-of-day table.
  {
    id: 'task', event: 'משימה רגילה', procs: [],
    instances(env) {
      return env.tasks.filter((t) => !t.urgent && t.source !== 'escalation' && t.source !== TELL && !STATUS_SOURCES.has(t.source) && !t.done_at && env.clientById.has(t.client_id)).map((t) => {
        const c = env.clientById.get(t.client_id);
        const creator = env.personOf(t.created_by_email);
        return { id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, who: t.owner, creator: creator && creator !== t.owner ? creator : null, url: TASK_URL(c.id), anchors: { event: parseDate(t.created_at), due: t.due_on ? dayFromKeyIL(t.due_on) : null } };
      });
    },
    steps: [
      { id: 'created', to: (i) => i.who, level: 'quiet', handover: true, when: (i) => i.creator !== null || !i.task.created_by_email, title: (i) => `משימה חדשה: ${i.name}`, body: (i) => i.task.title },
      { id: 'due', from: 'due', at: '08:30', to: (i) => i.who, level: 'digest', title: (i) => `משימה להיום: ${i.name} · ${i.task.title}`, body: () => '' },
      // Past its due day it follows the ladder of every late item (`lateOwn`, `lateNag` below;
      // docs/ops.md, section 48): its owner rings and is reminded twice a day. Since 5.11.2026 the
      // managers get no copy (section 100); Lior's "החלטות" still lists it (`screen`):
      { id: 'late', from: 'due', businessDays: 1, at: '09:15', to: (i) => (i.who === 'lior' ? [] : ['lior']), level: 'quiet', screen: true, list: true, overdue: true, title: (i) => `באיחור: ${i.name} · ${i.task.title} · ${personName(i.who)}`, body: (i, env) => `משימה. היעד היה ${whenText(i.anchors.due, env.now).split(' ')[0]}.` },
    ],
  },

  // Irit's section 17: a client's request was done (the database opened a 'tell'
  // task for her): "לעדכן את הלקוח" in the app at once, and in her digest the next
  // morning if the client was not updated yet.
  {
    id: 'tell', event: 'בקשת לקוח טופלה: לעדכן את הלקוח', procs: [],
    instances(env) {
      return env.tasks.filter((t) => t.source === TELL && !t.done_at && env.clientById.has(t.client_id) && parseDate(t.created_at)).map((t) => {
        const c = env.clientById.get(t.client_id);
        return { id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, who: t.owner, url: `prep.html?id=${encodeURIComponent(c.id)}#requests`, anchors: { event: parseDate(t.created_at) } };
      });
    },
    steps: [
      { id: 'now', to: (i) => i.who, level: 'quiet', title: (i) => `לעדכן את הלקוח: ${i.name}`, body: (i) => `הבקשה טופלה: ${requestOf(i.task)}` },
      { id: 'next', businessDays: 1, at: '08:30', to: (i) => i.who, level: 'digest', overdue: true, title: (i) => `הלקוח עוד לא עודכן: ${i.name}`, body: (i) => requestOf(i.task) },
    ],
  },

  // 34: renewal. Lior and Irit's digest 75, 60 and 45 days before the contract ends;
  // the owner at once 30 days before if no renewal call was recorded (owner case 4).
  {
    id: 'renewal', event: 'חידוש (34)', procs: ['p34'],
    instances(env) {
      return casesOf(env, 'p34', (i) => i.client.status === 'active' && !!parseDate(i.client.contract_end) && !i.s.complete && !i.resolved('p34.talk'))
        .map((i) => ({ ...i, id: `p34@${i.client.contract_end}`, anchors: { event: parseDate(i.client.contract_end) } }));
    },
    // (The ring to Lior on the day it opens is `renewalList.start` in app/year-rules.js. Since protocol
    // v10 the process is due RENEWAL_DAYS after that day, and from then on it is a late item like any other.)
    steps: [
      ...[75, 60, 45].flatMap((n) => ['lior', 'irit'].map((p) => ({
        id: `d${n}`, days: -n, at: '08:30', to: p, level: 'digest', title: (i) => `חידוש בעוד ${n} יום: ${i.name}`, body: () => '',
      }))),
      { id: 'owner30', days: -30, at: '10:00', to: OWNER, level: 'ring', title: (i) => `חידוש בלי שיחה, 30 יום לפני הסיום: ${i.name}`, body: (i) => `החוזה מסתיים ב־${dayText(i.anchors.event)}. לא נרשמה שיחת חידוש.` },
    ],
  },

  // Staff not connected to notifications: Irit's digest every business morning.
  {
    id: 'unconnected', event: 'עובד לא מחובר להתראות', procs: [],
    instances(env) {
      if (!isBusinessDay(env.now)) return [];
      const people = STAFF_PEOPLE().map((p) => p.key).filter((k) => !isSilent(k) && env.hasStaff(k) && !env.connected(k));
      if (!people.length) return [];
      return [{ id: dayKeyIL(env.now), cid: null, name: '', people, url: 'team.html', anchors: { event: atTimeIL(env.now, 0) } }];
    },
    steps: [
      { id: 'list', at: '08:30', to: 'irit', level: 'digest', title: (i) => `לא מחוברים להתראות: ${names(i.people.map(personName))}`, body: () => '' },
    ],
  },

  // 1: the contract was sent and not signed. Irit (quiet) after 4 office hours;
  // Lior's list after a business day.
  {
    id: 'contract', event: 'חוזה נשלח ולא נחתם (1)', procs: ['p01'],
    // v13: "החוזה נשלח" left the protocol, and with it this ring (the unsigned agreement has its own: 'unsigned').
    instances(env) {
      return casesOf(env, 'p01', (i) => false && !!i.doneAt('p01.sent') && !i.resolved('p01.signed') && !i.s.wait)
        .map((i) => ({ ...i, id: 'p01', anchors: { event: i.doneAt('p01.sent') } }));
    },
    steps: [
      { id: 'irit', officeMinutes: 240, to: 'irit', level: 'quiet', title: (i) => `החוזה עוד לא נחתם: ${i.name}`, body: () => 'עברו 4 שעות עבודה מהשליחה.' },
      { id: 'lior', businessDays: 1, to: 'lior', level: 'digest', list: true, overdue: true, title: (i) => `חוזה לא נחתם יום עסקים: ${i.name}`, body: () => '' },
    ],
  },

  // 2: the group was opened. The owner's screen when the introduction (Irit's) was not sent within an
  // office hour. Until v12 Lior was rung at once too (the introduction with Irit, an unusual deal,
  // "the client knows who handles them"): his items of 2 left the protocol.
  {
    id: 'group', event: 'קבוצה נפתחה (2)', procs: ['p02'],
    instances(env) {
      return casesOf(env, 'p02', (i) => !!i.doneAt('p02.opened') && !i.resolved('p02.intro') && !i.s.wait)
        .map((i) => ({ ...i, id: 'p02', anchors: { event: i.doneAt('p02.opened') } }));
    },
    steps: [
      { id: 'board', officeMinutes: 60, to: OWNER, level: 'board', overdue: true, when: (i) => !i.resolved('p02.intro'), title: (i) => `הודעת היכרות לא נשלחה שעה: ${i.name}`, body: () => 'באחריות עירית.' },
    ],
  },

  // 5: the access is not in the vault 30 minutes after the meeting (Irit, quiet;
  // it closes by itself when marked). A new logo when there is none (Ilai, quiet).
  {
    id: 'vault', event: 'גישות לא בכספת, לוגו חדש (5)', procs: ['p05'],
    instances(env) {
      const endOf = (i) => i.doneAt(CHAR_ENDED) || i.finishedAt('p04');
      return casesOf(env, 'p05', (i) => !i.s.wait && !!endOf(i))
        .map((i) => ({ ...i, id: 'p05', anchors: { event: endOf(i) } }));
    },
    steps: [
      { id: 'logo', to: 'ilai', level: 'quiet', when: (i) => i.client.has_logo === false && !i.resolved('p05.newlogo'), title: (i) => `לוגו חדש: ${i.name}`, body: () => 'אין ללקוח לוגו. הגרפיקות הראשונות תלויות בו.' },
    ],
  },

  // 11ב: Natali's makeup artist and ride. Lior (quiet) once the date is set; three
  // business days before the shoot, Lior and Irit ring and the owner's screen. The same
  // for Niro's and for "הצל"'s day (28.10.2026), in their own name (`star`); the rule's id stays.
  {
    id: 'natali', event: 'מאפרת והסעה ליום של נטלי, נירו, הצל או אריק (11ב)', procs: ['p11b'],
    instances(env) {
      return casesOf(env, 'p11b', (i) => !halted(i) && shootAt(i) && shootAt(i) > env.now && !!i.finishedAt('p11'))
        .map((i) => ({ ...i, id: `${i.proc.id}@${shootAt(i).toISOString()}`, star: starShort(i.ctx.shoot_type), anchors: { event: i.finishedAt('p11'), shoot: shootAt(i) } }));
    },
    steps: [
      { id: 'lior', to: 'lior', level: 'quiet', title: (i) => `לסדר מאפרת והסעה של ${i.star}: ${i.name}`, body: (i, env) => `הצילום ${whenText(i.anchors.shoot, env.now)}. המאפרת בבית של ${i.star} שעתיים לפני.` },
      ...['lior', 'irit'].map((p) => ({ id: `red${p}`, from: 'shoot', prevBusinessDays: 3, at: '10:00', to: p, level: 'ring', exempt: 'urgent', expires: 'shoot', title: (i) => `מאפרת והסעה של ${i.star} לא סגורות: ${i.name}`, body: (i, env) => `הצילום ${whenText(i.anchors.shoot, env.now)}.` })),
      { id: 'board', from: 'shoot', prevBusinessDays: 3, at: '10:00', to: OWNER, level: 'board', overdue: true, expires: 'shoot', title: (i) => `מאפרת והסעה של ${i.star} לא סגורות: ${i.name}`, body: () => 'באחריות ליאור.' },
    ],
  },

  // 12א: the focus call, in Lior's digest on the next business day.
  {
    id: 'focusCall', event: 'שיחת דגשים (12א)', procs: ['p12a'],
    instances(env) {
      return casesOf(env, 'p12a', (i) => charAt(i) && !halted(i)).map((i) => ({ ...i, id: i.proc.id, anchors: { event: charAt(i) } }));
    },
    steps: [
      { id: 'next', businessDays: 1, at: '08:30', to: 'lior', level: 'digest', title: (i) => `שיחת דגשים היום: ${i.name}`, body: () => '' },
    ],
  },

  // 14: shoot-day blockers (the rule `blockers`) left on 5.11.2026: nothing blocks a shoot day.

  // 19: the shoot day was not closed: Lior's digest the next business day, and the owner's screen.
  {
    id: 'shootOpen', event: 'יום הצילום לא נסגר (19)', procs: ['p19'],
    instances(env) {
      return casesOf(env, 'p19', (i) => shootAt(i) && dayKeyIL(shootAt(i)) < dayKeyIL(env.now) && !halted(i, { wait: false }))
        .map((i) => ({ ...i, id: i.proc.id, anchors: { event: shootAt(i) } }));
    },
    steps: [
      { id: 'lior', businessDays: 1, at: '08:30', to: 'lior', level: 'digest', overdue: true, title: (i) => `יום הצילום לא נסגר: ${i.name}`, body: () => '' },
      { id: 'board', businessDays: 1, at: '08:30', to: OWNER, level: 'board', overdue: true, title: (i) => `יום הצילום לא נסגר: ${i.name}`, body: () => 'באחריות ליאור.' },
    ],
  },

  // 19ב: "אפשר לפרמט את הכרטיסים" and 17ב's "הבי־רול לא גמור" left in v15 (the owner, 27.12.2026):
  // Eli uploads the material to the Drive himself, and his day is two marks.

  // 19ב: Eli said he is not at a shoot day ("אני לא ביום הצילום הזה", the owner, 27.12.2026): Irit
  // at once, so the day gets a photographer or is moved. Once per mark (its moment is in the id).
  {
    id: 'eliAway', event: 'אלי לא ביום הצילום (19ב)', procs: ['p19b'],
    instances(env) {
      return casesOf(env, 'p19b', (i) => i.check(ELI_ABSENT)?.state === 'done' && !!shootAt(i) && dayKeyIL(shootAt(i)) >= dayKeyIL(env.now))
        .map((i) => { const at = new Date(i.check(ELI_ABSENT).at); return { ...i, id: `${i.proc.id}@${at.toISOString()}`, url: SHOOT_URL(i.cid), anchors: { event: at } }; });
    },
    steps: [
      { id: 'irit', to: 'irit', level: 'ring', exempt: 'shoot', title: (i, env) => `אלי לא ביום הצילום ${whenText(shootAt(i), env.now)}: ${i.name}`, body: () => 'צריך צלם אחר או להזיז את יום הצילום.' },
    ],
  },

  // 22: editing paused (the rule `paused`) left on 5.11.2026: nothing stops the editing.

  // 23: the rest of the graphics, in Ilai's digest the morning after the shoot.
  {
    id: 'graphicsRestStart', event: 'יתרת גרפיקות: בוקר שאחרי הצילום (23)', procs: ['p23'],
    instances(env) {
      return casesOf(env, 'p23', (i) => !i.resolved('p23.made') && !halted(i) && !!parseDate(i.client.shoot_at) && parseDate(i.client.shoot_at) < env.now)
        .map((i) => ({ ...i, id: i.proc.id, anchors: { event: parseDate(i.client.shoot_at) } }));
    },
    steps: [
      { id: 'next', businessDays: 1, at: '08:30', to: 'ilai', level: 'digest', title: (i) => `יתרת הגרפיקות היום: ${i.name}`, body: () => '' },
    ],
  },

  // 27: the client did not send notes by the morning of day 4: Irit's digest.
  {
    id: 'clientNotes', event: 'לקוח לא החזיר הערות (27)', procs: ['p27'],
    instances(env) {
      return casesOf(env, 'p27', (i) => !!i.doneAt('p26.sent') && !!i.doneAt('p22a.assigned') && !i.resolved('p27.approved') && !i.resolved('p27.notes') && !halted(i))
        .map((i) => ({ ...i, id: i.proc.id, anchors: { event: i.doneAt('p22a.assigned') } }));
    },
    steps: [
      { id: 'day4', businessDays: 4, at: '08:30', to: 'irit', level: 'digest', title: (i) => `הלקוח לא החזיר הערות: ${i.name}`, body: () => 'אפשר לסמן ממתין ללקוח ולעקוב.' },
    ],
  },

  // 30: the campaign, in Lior's digest the business day after Ofir approved.
  {
    id: 'campaign', event: 'קמפיינים (30)', procs: ['p30'],
    instances(env) {
      return casesOf(env, 'p30', (i) => !!i.doneAt('p25.approved') && !halted(i))
        .map((i) => ({ ...i, id: i.proc.id, anchors: { event: i.doneAt('p25.approved') } }));
    },
    steps: [
      { id: 'next', businessDays: 1, at: '08:30', to: (i) => accessOwnerOf(i.ctx), level: 'digest', title: (i) => `קמפיין היום: ${i.name}`, body: () => '' },
    ],
  },

  // Decision 21: the weekly campaign check, Tuesday in Lior's digest.
  {
    id: 'campaignCheck', event: 'בדיקת קמפיינים שבועית (החלטה 21)', procs: [],
    instances(env) {
      if (weekdayIL(env.now) !== 2 || !isBusinessDay(env.now)) return [];
      // Marked done this week on Lior's screen (office_reviews kind 'campaigns'): nothing to remind.
      const sunday = weekKey(env.now);
      if (env.reviews.some((r) => r.kind === 'campaigns' && r.day >= sunday)) return [];
      const live = casesOf(env, 'p30', (i) => !i.pre && i.s.complete).map((i) => i.name);
      return live.length ? [{ id: dayKeyIL(env.now), cid: null, name: '', live, url: MINE_URL, anchors: { event: atTimeIL(env.now, 0) } }] : [];
    },
    steps: [
      { id: 'tue', at: '08:30', to: 'lior', level: 'digest', title: (i) => `בדיקת קמפיינים שבועית: ${i.live.length} לקוחות`, body: (i) => names(i.live) },
    ],
  },

  // 31: after a weekly call is saved, Irit checks every task has an owner (quiet).
  {
    id: 'callFollowup', event: 'מעקב אחרי שיחה (31)', procs: ['p31'],
    instances(env) {
      return casesOf(env, 'p31', (i) => !!i.doneAt('p31.call')).map((i) => ({ ...i, id: `p31@${i.doneAt('p31.call').toISOString()}`, anchors: { event: i.doneAt('p31.call') } }));
    },
    steps: [
      { id: 'irit', to: 'irit', level: 'quiet', title: (i) => `שיחה שבועית נשמרה: ${i.name}`, body: () => 'לבדוק שלכל משימה מהשיחה יש אחראי ומועד.' },
    ],
  },

  // 35: ending. Lior (quiet) when the client is marked ending; a ring on the last day.
  {
    id: 'ending', event: 'סיום התקשרות (35)', procs: ['p35'],
    instances(env) {
      return casesOf(env, 'p35', (i) => i.client.status === 'ending' && !i.s.complete && !!parseDate(i.client.contract_end))
        .map((i) => ({ ...i, id: `p35@${i.client.contract_end}`, anchors: { event: parseDate(i.client.contract_end) } }));
    },
    steps: [
      { id: 'lior', days: -1, at: '08:30', to: 'lior', level: 'digest', title: (i) => `סיום התקשרות מחר: ${i.name}`, body: () => 'קמפיינים, גישות, חיבורים והכספת.' },
      { id: 'day', at: '10:00', to: 'lior', level: 'ring', title: (i) => `היום מסתיימת ההתקשרות: ${i.name}`, body: () => 'לעצור קמפיינים, להסיר גישות ולסגור את הכספת של הלקוח.' },
    ],
  },

  // 22: the editor reported something missing (p22.missing): whom the editor chose (Irit, or
  // Lior or Ofir, 29.10.2026) at once, with what the editor wrote under each line. The editing
  // goes on and its clock runs (5.11.2026: nothing is "חסום" any more); part of the footage is
  // Lior's own task (app/production.js materialTask).
  {
    id: 'editorMissing', event: 'חסר לוגו, טלפון או חומר (22)', procs: ['p22'],
    instances(env) {
      return casesOf(env, 'p22', (i) => !!reportOf(i.checks, i.pre)).map((i) => {
        const m = reportOf(i.checks, i.pre);
        return { ...i, id: `${i.proc.id}@${m.at.toISOString()}`, who: editorNames(i.ctx), missing: m, going: m.going, anchors: { event: m.at } };
      });
    },
    steps: [
      // To whom the editor chose (Irit, Lior or Ofir; production.js reportTo keeps it to
      // those three). The step keeps its id 'irit' so a report already rung is not rung again.
      { id: 'irit', to: (i) => reportTo(i.missing.to), level: 'ring', title: (i) => `חסר לעורך: ${i.name}`, body: (i) => `${i.who ? `${i.who}: ` : ''}חסר ${missingWords(i.missing) || 'חומר'}${i.missing.note ? ` (${i.missing.note})` : ''}. העריכה ממשיכה.` },
    ],
  },

  // 27: the client's notes reached the editor (Irit typed them): a ring at once.
  // Lateness of 27 itself goes to Lior's list with a copy to Ofir (`late`).
  {
    id: 'clientFixes', event: 'הערות לקוח (27)', procs: ['p27'],
    instances(env) {
      return casesOf(env, 'p27', (i) => !!i.doneAt('p27.notes') && !i.resolved('p27.fixes') && !i.resolved('p27.approved') && !i.resolved('p27.final'))
        .map((i) => ({ ...i, id: `${i.proc.id}@${i.doneAt('p27.notes').toISOString()}`, who: editorsOf(i.ctx), url: EDITOR_URL(i.cid), anchors: { event: i.doneAt('p27.notes') } }));
    },
    steps: [
      { id: 'editor', to: (i) => i.who, level: 'ring', title: (i) => `הערות הלקוח הגיעו: ${i.name}`, body: () => 'לתקן, להחליף בדרייב ולסמן. התיקונים עוברים ישר לעילאי.' },
    ],
  },

  // Nirel (or anyone with a brief) finished a task: whoever asked for it hears at
  // once, ringing only when it was urgent (the matrix: "בקשה לניראל … בסיום").
  // Reads the tasks finished in the last days (env.doneTasks) that carry a result.
  {
    id: 'briefDone', event: 'בקשה לניראל: הסתיימה', procs: [],
    instances(env) {
      const out = [];
      for (const t of env.doneTasks || []) {
        const c = env.clientById.get(t.client_id);
        const who = env.personOf(t.created_by_email);
        const at = parseDate(t.done_at);
        if (!c || !t.result || !at || !who || who === OWNER || who === t.owner) continue;
        out.push({ id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, who, urgent: !!t.urgent, url: TASK_URL(c.id), anchors: { event: at } });
      }
      return out;
    },
    steps: [
      { id: 'ring', to: (i) => i.who, level: 'ring', exempt: 'urgent', when: (i) => i.urgent, title: (i) => `${personName(i.task.owner)} סיים/ה: ${i.name} · ${i.task.title}`, body: (i) => briefBody(i.task.result) },
      { id: 'quiet', to: (i) => i.who, level: 'quiet', when: (i) => !i.urgent, title: (i) => `${personName(i.task.owner)} סיים/ה: ${i.name} · ${i.task.title}`, body: (i) => briefBody(i.task.result) },
    ],
  },

  // Returned for fixes by Ofir (7, 23, 25): the editor (videos) or Ilai (graphics) at
  // once, with the list and the due time; Lior's list if not fixed by then; the
  // owner's screen on a second round.
  {
    id: 'qaReturn', event: 'הוחזר לתיקון מאופיר (7, 23, 25)', procs: ['p07', 'p23', 'p25'],
    instances(env) {
      const out = [];
      for (const kind of Object.keys(QA_KINDS)) {
        const k = QA_KINDS[kind];
        for (const i of casesOf(env, k.base, (x) => !halted(x, { claim: false }))) {
          const q = qaState(i.checks, i.pre, kind);
          if (q.stage !== 'fixing') continue;
          const r = q.open;
          out.push({
            ...i, id: `${i.proc.id}.return.${r.n}`, kind, n: r.n, issues: r.issues.length, left: r.issues.length - r.fixed.size, who: k.fixer(i.ctx), what: k.title,
            url: kind === 'videos' ? EDITOR_URL(i.cid) : clientUrl(i.cid), anchors: { event: r.at, due: r.due },
          });
        }
      }
      return out;
    },
    steps: [
      { id: 'now', to: (i) => i.who, level: 'ring', title: (i) => `הוחזר לתיקון (סבב ${i.n}): ${i.name}`, body: (i, env) => `${i.what}: ${i.issues === 1 ? 'בעיה אחת' : `${i.issues} בעיות`} מאופיר.${i.anchors.due ? ` לתקן עד ${whenText(i.anchors.due, env.now)}.` : ''}` },
      { id: 'late', from: 'due', to: 'lior', level: 'digest', list: true, overdue: true, title: (i) => `תיקון לא הושלם במועד: ${i.name} · ${personName(i.who)}`, body: (i) => `${i.what}, סבב ${i.n}: עוד ${i.left} מתוך ${i.issues}.` },
      { id: 'board', to: OWNER, level: 'board', overdue: true, notLate: true, when: (i) => i.n >= 2, title: (i) => `סבב תיקונים ${i.n} מאופיר: ${i.name}`, body: (i) => `${i.what} · ${personName(i.who)}` },
    ],
  },

  // 6: Lior closed a broken login (fixed, or partly: "עדיין חסר"). Irit and the checker are told
  // (quiet): Ofir checked the accesses from 28.10.2026 (Ilai was told until then); since 1.11.2026
  // the client's characterizer, Ofir (pagesOwnerOf; Noam too from 1.11 to 10.11.2026). The step id stays 'ofir'.
  {
    id: 'accessClosed', event: 'גישה שבורה נסגרה (6)', procs: ['p06'],
    instances(env) {
      const out = [];
      for (const c of env.clients) {
        for (const [key, check] of Object.entries(env.checksOf(c))) {
          const m = ACCESS_FIXED.exec(key);
          const v = m && readAccessFix(check);
          if (!v) continue;
          out.push({ id: `${m[1]}@${v.at.toISOString()}`, cid: c.id, client: c, name: clientLabel(c), ref: 'p06', url: clientUrl(c.id, 'access'), network: m[1], fix: v, anchors: { event: v.at } });
        }
      }
      return out;
    },
    steps: ['irit', 'ofir'].map((p) => ({
      id: p, to: p === 'ofir' ? (i) => pagesOwnerOf(i.client) : p, level: 'quiet',
      title: (i) => `${i.fix.partial ? 'גישה תוקנה חלקית' : 'גישה תוקנה'}: ${i.name}`,
      body: (i) => `${NETWORK_NAME[i.network] || i.network}.${i.fix.partial ? ` עדיין חסר: ${i.fix.missing}` : ''}`,
    })),
  },

  // 27: the final versions are in the Drive. Ilai at once (quiet) to press "קיבלתי",
  // which closes the editing; Lior's list if not by the end of that business day.
  {
    id: 'finalReady', event: 'גרסאות סופיות עברו לעילאי (27)', procs: ['p27'],
    // A client who started before "קיבלתי" was in the protocol (p27.toilai, version 2):
    // Ilai still hears the finals are in the Drive, but Lior's list never calls it late.
    fresh: (i) => i.fresh('p27.toilai'),
    instances(env) {
      // The final versions in the Drive, or the client's approval of the videos (10.11.2026: then
      // nothing more is asked of the editor, p27.final is `passedIf` p27.approved).
      const handed = (i) => i.doneAt('p27.final') || i.doneAt('p27.approved');
      return casesOf(env, 'p27', (i) => !!handed(i) && !i.resolved('p27.toilai') && !i.s.wait).map((i) => {
        const at = handed(i);
        const start = nextWorkMoment(at);
        return { ...i, id: `${i.proc.id}@${at.toISOString()}`, anchors: { event: at, close: atTimeIL(start, erevOn(start) ? WORK_HOURS.erevEnd : WORK_HOURS.end) } };
      });
    },
    steps: [
      { id: 'ilai', to: 'ilai', level: 'quiet', title: (i) => `${i.doneAt('p27.final') ? 'גרסאות סופיות בדרייב' : 'הלקוח אישר את הסרטונים'}: ${i.name}`, body: () => 'לבדוק ולסמן ״קיבלתי״. זה סוגר את העריכה.' },
      { id: 'lior', from: 'close', to: 'lior', level: 'digest', list: true, overdue: true, title: (i) => `עילאי לא סימן ״קיבלתי״ על הגרסאות הסופיות: ${i.name}`, body: () => 'באותו יום עסקים.' },
    ],
  },

  // Every late item of every employee (the owner's decision of 3.10.2026): Ofir and
  // Lior hear of it once per deadline, and only once it is LATE_GRACE_MINUTES office
  // minutes past it. Since 7.10.2026 on the phone too, in batches (`batch`): the first
  // one at once, then at most one push per person every LATE_BATCH_MINUTES with all
  // that became late meanwhile; each item is its own row in "התראות". Whatever already rings for it (its own ladder above: urgent, the
  // protocol clocks, the shoot day) keeps ringing. From 24 hours late it is in the
  // owners' end-of-day table (app/day-summary.js), and whoever holds it follows the
  // ladder of a late item (`lateOwn`, `lateNag` at the end of this file).
  {
    id: 'late', event: 'איחור (רק ברשימה של ליאור, לא נשלח)', procs: [],
    instances(env) {
      const out = [];
      for (const c of env.clients) {
        for (const s of env.stateOf(c).states) {
          if (s.status !== 'overdue' || s.proc.recurring || !s.dueAt) continue;
          const i = procCase(env, c, s);
          // A claim ("אני על זה") stops the reminders, not the report that it is late.
          if (pauseOf(i.proc, i.checks)) continue;
          // After "the characterization ended" process 4 has no clock (26.10.2026); never late here either.
          if (baseId(s.proc.id) === 'p04' && i.resolved(CHAR_ENDED)) continue;
          // The final versions are in the Drive: only Ilai's "קיבלתי" (p27.toilai) keeps
          // 27 open, and finalReady follows it; not a second line, nor the editor's lateness.
          // (Since 10.11.2026 the client's approval too: then p27.final is not asked of the editor.)
          if (baseId(s.proc.id) === 'p27' && (i.resolved('p27.final') || i.resolved('p27.approved'))) continue;
          // Sent to the client and waiting for the client's answer (8.10.2026; docs/ops.md, section
          // 48): nobody in the office is late, so nobody is named as late.
          // Nor while the fix the client asked for is being made: that task has its own due day and carries the lateness.
          const chain = allLate(env).find((x) => x.cid === c.id && x.procId === s.proc.id);
          if (chain && (chain.clientTurn || (chain.fixing && !chain.holders.length))) continue;
          // On Ofir's fast ladder (protocol v9): Lior is told by the ladder itself, once, at its own moment.
          // (Also while its minutes wait for the end of his meeting, v10: then it is not in the late list at all.)
          if (chain?.fast || fastCaseOf(c, s, env.stateOf(c).states, i.checks, env.ofirMeetings || [])) continue;
          const owners = s.claim ? [s.claim.person] : answersFor(s.proc.owners);
          out.push({ ...i, id: `${s.proc.id}@${s.dueAt.toISOString()}`, owners, anchors: { event: s.dueAt } });
        }
      }
      return out;
    },
    // Since 5.11.2026 (the owner: "כן לכולם"; docs/ops.md, section 100) nobody is sent a copy of
    // every late item: the step is `screen` only, so Lior's "החלטות" (decisions.html) still counts
    // them, and the owners' 19:00 table and the "באיחור" tab compute their own.
    steps: ['lior'].map((p) => ({
      id: p, to: p, level: 'quiet', screen: true, overdue: true, list: true, officeMinutes: LATE_GRACE_MINUTES,
      // Not a second message to the watcher its own ladder already rang for this deadline.
      when: (i) => lateRungOf(i.proc.id, i.client) !== p,
      title: (i) => `באיחור: ${i.name} · ${procName(i.proc)} · ${names(i.owners.filter((o) => o !== 'editor').map(personName)) || 'העורך המשויך'}`,
      body: (i, env) => `היעד היה ${whenText(i.anchors.event, env.now)}.`,
    })),
  },

  // ── The owner's decisions of 3.10.2026 ──
  // A new deal from the field (Stav, deal.html): "להכין חוזה ל־<עסק>". Since 31.10.2026 (docs/ops.md,
  // section 85) Irit and Ofir ring together, at once and every 10 office minutes, until one takes it
  // ("אני לוקח", public.deal_take; the ring opens the card, where the button is). Whoever took it
  // rings once more 10 office minutes after taking, if the contract was not sent by then (a quote
  // linked to the deal, or marked sent or cancelled). The other hears nothing more.
  {
    id: 'dealNew', event: 'עסקה חדשה מהשטח: חוזה תוך 10 דקות', procs: [],
    instances(env) {
      return (env.deals || []).filter((d) => d.status === 'pending' && parseDate(d.created_at)).flatMap((d) => {
        const base = { id: d.id, cid: null, deal: d, name: d.business_name, seller: env.personOf(d.created_by_email) };
        if (d.taken_by) return [{ ...base, url: dealUrl(d), anchors: { event: parseDate(d.taken_at) || parseDate(d.created_at), due: dealDue(d) } }];
        const slot = dealRingSlot(d, env.now);
        return slot ? [{ ...base, slot, url: MINE_URL, anchors: { event: slot.at } }] : [];
      });
    },
    steps: (i) => (i.deal.taken_by
      ? [{ id: 'due', from: 'due', to: i.deal.taken_by, level: 'ring', exempt: 'clock', title: () => `עברו ${DEAL_MINUTES} דקות: ${contractTitle(i.deal)}`, body: () => 'החוזה עוד לא נשלח.' }]
      : [{
        id: i.slot.id, to: DEAL_PREPARERS, level: 'ring', exempt: 'clock',
        title: () => (i.slot.n === 0 ? contractTitle(i.deal) : `עוד אף אחד לא לקח: ${contractTitle(i.deal)}`),
        body: () => `${i.seller ? `מ${personName(i.seller)}: ` : ''}${dealSummary(i.deal)}. מי שלוקח ראשון מכין.`,
      }]),
  },

  // The deal's client signed: the seller hears, quietly ("<עסק> חתם 🎉").
  {
    id: 'dealSigned', event: 'העסקה נחתמה: לאיש המכירות', procs: [],
    instances(env) {
      return (env.deals || []).filter((d) => d.status === 'signed' && parseDate(d.signed_at)).map((d) => ({
        id: d.id, cid: null, deal: d, name: d.business_name, seller: env.personOf(d.created_by_email), url: 'deal.html',
        anchors: { event: parseDate(d.signed_at) },
      })).filter((i) => i.seller && i.seller !== OWNER);
    },
    steps: [
      { id: 'seller', to: (i) => i.seller, level: 'quiet', title: (i) => `${i.name} חתם 🎉`, body: () => 'החוזה נחתם. תודה!' },
    ],
  },

  // 6.10.2026, Metricool (docs/ops.md, section 27): a post of a client failed to publish
  // (the sync wrote mc_status 'error' on its Gantt row). Ilai rings, once per failure;
  // the ring opens the client's Gantt on that month.
  {
    id: 'metricoolFailed', event: 'פרסום נכשל ב-Metricool', procs: [],
    instances(env) {
      return (env.ganttFailures || []).map((g) => {
        const c = env.clientById.get(g.client_id);
        const at = parseDate(g.at);
        if (!c || !at || g.mc_status !== 'error') return null;
        return {
          id: `${g.id}@${g.mc_post_id || ''}`, cid: c.id, client: c, name: clientLabel(c), entry: g,
          url: `gantt.html?id=${encodeURIComponent(c.id)}&m=${String(g.day).slice(0, 7)}&d=${g.day}`, anchors: { event: at },
        };
      }).filter(Boolean);
    },
    steps: [
      { id: 'now', to: 'ilai', level: 'ring', title: (i) => `הפרסום של ${i.name} נכשל ב-Metricool`, body: (i) => `${i.entry.title} · ${i.entry.day.split('-').reverse().map(Number).join('.')}. כדאי לבדוק ב־Metricool ולתזמן מחדש.` },
    ],
  },

  // 7ב, 23ב: the client approved graphics (the status page, or Irit marked "אושר"):
  // Ilai rings at once, 30 office minutes to post them. Late: `late` (Ofir and Lior).
  {
    id: 'graphicsUpload', event: 'גרפיקות אושרו: להעלות לרשתות (7ב, 23ב)', procs: ['p07b', 'p23b'],
    instances(env) {
      return ['p07b', 'p23b'].flatMap((b) => casesOf(env, b, (i) => !!i.s.startAt && !!i.s.dueAt && !halted(i)))
        .map((i) => ({ ...i, id: `${i.proc.id}@${i.s.startAt.toISOString()}`, anchors: { event: i.s.startAt, due: i.s.goalAt || i.s.dueAt } }));
    },
    steps: [
      { id: 'now', to: 'ilai', level: 'ring', exempt: 'clock', title: (i) => `הגרפיקות של ${i.name} אושרו — להעלות לרשתות`, body: (i, env) => `${i.proc.title}. יעד ${whenText(i.anchors.due, env.now)} (30 דקות עבודה).` },
    ],
  },

  // 8ב (v7, the owner's decision of 6.10.2026): the Highlights are ready (process 8
  // complete, not by importing history). Whoever just finished them (Ofir; since 1.11.2026
  // the client's characterizer, Ofir: pagesOwnerOf) is told quietly
  // and has 30 office minutes to upload them and mark it; when they pass without the
  // mark he rings (a client that started before v7: the item is new for it, so no
  // lateness ring; see freshCase). Late: `late` tells Lior (Ofir rang: LATE_RUNG).
  {
    // v14: 8ב left (one mark in 8, p08.ok): its process applies to nobody, so this rule rings nobody.
    id: 'highlightsUpload', event: 'Highlights מוכנים: להעלות לרשתות (8ב)', procs: ['p08b'],
    instances(env) {
      return casesOf(env, 'p08b', (i) => !!i.finishedAt('p08') && !!i.s.startAt && !!i.s.dueAt && !halted(i))
        .map((i) => ({ ...i, id: `${i.proc.id}@${i.s.startAt.toISOString()}`, anchors: { event: i.s.startAt, due: i.s.goalAt || i.s.dueAt } }));
    },
    steps: [
      { id: 'now', to: (i) => pagesOwnerOf(i.client), level: 'quiet', title: (i) => `ה־Highlights מוכנים: להעלות לרשתות תוך 30 דקות · ${i.name}`, body: (i, env) => `${i.proc.title}. יעד ${whenText(i.anchors.due, env.now)} (30 דקות עבודה).` },
      { id: 'due', from: 'due', to: (i) => pagesOwnerOf(i.client), level: 'ring', exempt: 'clock', overdue: true, title: (i) => `ה־Highlights של ${i.name} עוד לא הועלו לרשתות`, body: (i, env) => `עברו 30 דקות עבודה מאז שהוכנו (היעד היה ${whenText(i.anchors.due, env.now)}). להעלות לעמודי הלקוח ולסמן.` },
    ],
  },

  // The client moved on to the next station: Irit, quietly, with the ready text for
  // the client's group (she sends it herself; the same message is a milestone in
  // the messages queue that day).
  {
    id: 'stationChange', event: 'הלקוח עבר לשלב הבא: הודעה ללקוח', procs: [],
    instances(env) {
      if (MESSAGES_OFF) return []; // the messages queue is off (9.11.2026), see dailyMessages
      const out = [];
      for (const c of env.clients) {
        const m = stationChange(c, env.checksOf(c), env.stateOf(c), env.now);
        if (m) out.push({ id: m.ref, cid: c.id, client: c, name: clientLabel(c), move: m, url: 'messages.html', anchors: { event: m.at } });
      }
      return out;
    },
    steps: [
      // In her 08:30 list, not a push per client (5.11.2026, section 100).
      { id: 'irit', to: 'irit', level: 'digest', title: (i) => `${i.name} עבר/ה לשלב ${i.move.to}`, body: (i) => `לשלוח בקבוצה: ${i.move.text}` },
    ],
  },

  // (The rule `autoAssigned`, "עורך שויך אוטומטית", went with the automatic assignment
  // itself in protocol v9: Ofir assigns. What was assigned before stays as it is.)
  ...STATUS_RULES,
];
RULES.push(...YEAR_RULES);

// ── Exceptional contracts and their approval (the owner's decisions of 6.10.2026) ──
// One self-contained block (its import included). `env.approvals`: the quotes that went
// for approval (public.quotes with approval <> 'none'; app/approvals-logic.js), each
// with `seller_email` when it was prepared from a deal of the field.
//   contractApproval  Irit sent an exceptional contract for approval: the owner, Ofir
//     and Lior ring at once ("חוזה חריג לאישור: <עסק>", a protocol clock: not counted in
//     the daily cap there was until 7.10.2026). Nobody decided within 30 office minutes: they ring once more, and
//     whoever prepared it is told quietly. Whoever prepared it does not ring for it.
//     A decision, a corrected version (a new case, by its version) or a cancellation
//     ends the case, so nothing more is sent.
//   contractDecided   approved or not: whoever prepared it rings ("החוזה של <עסק> אושר
//     — אפשר לשלוח" / "לא אושר: …"), and the seller of the deal hears quietly.
// Since 29.10.2026 no contract waits for a manager (the owner: "להוריד את חוזה חריג באישור מנהל";
// docs/ops.md, section 79): `contractApproval` has no cases any more (a contract still marked
// 'pending' from before can be sent as it is, so nobody is asked to approve it), and
// `contractDecided` only speaks of a decision taken before that date.
import { APPROVERS, APPROVAL_NUDGE_MINUTES, businessOf as contractBusiness, preparedBy as contractPreparedBy } from './approvals-logic.js';
const contractNote = (q) => { const t = String(q.approval_note || '').replace(/\s+/g, ' ').trim(); return t.length > 90 ? `${t.slice(0, 90)}…` : t; };
const contractCase = (env, q) => {
  const preparer = env.personOf(contractPreparedBy(q)) || 'irit';
  return {
    cid: null, quote: q, name: contractBusiness(q), preparer, url: MINE_URL,
    seller: env.personOf(q.seller_email),
    // Whoever prepared it knows about it (Ofir and Lior cannot approve their own anyway).
    approvers: APPROVERS.filter((p) => p !== preparer),
  };
};
RULES.push(
  {
    id: 'contractApproval', event: 'חוזה חריג לאישור מנהל (עד 29.10.2026)', procs: [],
    // No manager approves a contract any more (29.10.2026): nothing to ring about.
    instances() {
      return [];
    },
    steps: [
      {
        id: 'now', to: (i) => i.approvers, level: 'ring', exempt: 'clock',
        title: (i) => `חוזה חריג לאישור: ${i.name}`,
        body: (i) => [`הכין/ה: ${personName(i.preparer)}`, ...(Array.isArray(i.quote.exceptions) ? i.quote.exceptions : []).map((e) => e?.text).filter(Boolean).slice(0, 3)].join(' · '),
      },
      {
        id: 'again', from: 'nudge', to: (i) => i.approvers, level: 'ring', exempt: 'clock',
        title: (i) => `עדיין מחכה לאישור: החוזה החריג של ${i.name}`,
        body: () => `עברו ${APPROVAL_NUDGE_MINUTES} דקות עבודה. מספיק שאחד מכם יאשר או יחזיר עם הערה.`,
      },
      {
        id: 'wait', from: 'nudge', to: (i) => i.preparer, level: 'quiet', when: (i) => i.preparer !== OWNER,
        title: (i) => `עוד לא הוחלט על החוזה החריג של ${i.name}`,
        body: () => 'נשלחה תזכורת נוספת לאדם, לאופיר ולליאור.',
      },
    ],
  },
  {
    id: 'contractDecided', event: 'חוזה חריג: התקבלה החלטה', procs: [],
    instances(env) {
      return (env.approvals || []).filter((q) => ['approved', 'rejected'].includes(q.approval) && q.status !== 'cancelled' && parseDate(q.approval_at)).map((q) => ({
        ...contractCase(env, q), id: `${q.id}@v${q.version || 1}.${q.approval}`, ok: q.approval === 'approved', anchors: { event: parseDate(q.approval_at) },
      }));
    },
    steps: [
      {
        // Not to the one who decided (the owner approving his own contract).
        id: 'prep', to: (i) => i.preparer, level: 'ring', exempt: 'clock', when: (i) => i.preparer !== i.quote.approval_by,
        title: (i) => (i.ok ? `החוזה של ${i.name} אושר — אפשר לשלוח` : `החוזה של ${i.name} לא אושר: ${contractNote(i.quote)}`),
        body: (i) => (i.ok ? `אישר/ה ${personName(i.quote.approval_by)}. הקישור ללקוח ב״המשימות שלי״ וב״הצעות שנשלחו״.` : `${personName(i.quote.approval_by)} החזיר/ה לתיקון. ״תיקון ושליחה מחדש״ ב״המשימות שלי״.`),
      },
      {
        id: 'seller', to: (i) => i.seller, level: 'quiet', when: (i) => !!i.seller && i.seller !== i.preparer && i.seller !== OWNER,
        title: (i) => (i.ok ? `החוזה של ${i.name} אושר` : `החוזה של ${i.name} לא אושר — בתיקון`),
        body: (i) => (i.ok ? 'עירית שולחת אותו ללקוח.' : 'עירית מתקנת ושולחת שוב לאישור המנהל.'),
      },
    ],
  },
);

// ── Two places where a client was silently lost (docs/ops.md, section 47) ──
// One self-contained block (its imports included).
//   meetingDate  a signed client whose characterization meeting has no date (or nobody
//     to run it): process 3 stays open (fieldGap in app/protocol-logic.js; not asked of
//     a client in landing, of imported history, or once the characterization is behind
//     the client). On the first day the new deal's own ladder speaks (`deal`: Irit at 5
//     office minutes, Lior at 30, the owner's screen at 60) and `late` tells Ofir and
//     Lior. A client that `deal` does not follow (activated out of landing) gets the same
//     two steps from its own deadline here. What was missing is every day after: Irit
//     rings each business morning until the date is set, and Lior's list gets it once,
//     a business day after the deadline. "ממתין ללקוח" on process 3 stops it.
//   unsigned     a contract that was sent for signature and is not signed
//     (app/unsigned-logic.js: not one that waits for a manager, not cancelled, not past
//     its validity). `env.unsigned`: public.quotes rows with the seller of their deal.
//     Irit rings a business day after the sending and then has a line in her digest
//     every business morning; Lior's list gets it after two business days; the field
//     agent who sold it is told once ("הלקוח עוד לא חתם"), with no amounts. When the
//     validity runs out unsigned, Irit rings once more: the client can no longer sign.
//     The numbers are UNSIGNED and MEETING_DATE: each is a one-line change.
import { isSales } from './protocol.js';
import {
  UNSIGNED, UNSIGNED_URL, waitsForSignature, quoteTab, unsignedTimes, businessOf as unsignedBusiness, sentWords,
} from './unsigned-logic.js';
// A ring that would fall in the window the morning digest swallows (FOLD) rings right
// after it instead: it asks for a phone call, and must not become one line among others.
const pastFold = (d) => (d >= atIL(d, FOLD.from) && d <= atIL(d, FOLD.to) ? new Date(atIL(d, FOLD.to).getTime() + MIN) : d);
export const MEETING_DATE = {
  follows: 'irit',          // process 3 is hers
  manager: 'lior',
  managerAfterMinutes: 30,  // office minutes after the deadline: he rings (as the new deal's ladder does)
  dailyAt: '10:00',         // every business morning after the deadline day: she rings again
  listAfter: 1,             // business days after the deadline: a line in the manager's list
};
RULES.push(
  {
    id: 'meetingDate', event: 'לקוח חתום בלי מועד לפגישת אפיון (3)', procs: ['p03'],
    instances(env) {
      return casesOf(env, 'p03', (i) => !i.pre && !!i.s.gap && !!i.s.dueAt && !i.s.wait).map((i) => ({
        ...i, id: 'p03',
        // The new deal's ladder already rings Irit and Lior for this client's first day.
        covered: !workFloor(i.client) && !!parseDate(i.client.deal_at),
        what: i.s.gap.fields.includes('char_at') ? 'מועד לפגישת האפיון' : 'מי שיבצע את האפיון',
        anchors: { event: i.s.goalAt || i.s.dueAt, due: i.s.goalAt || i.s.dueAt },
      }));
    },
    steps: (i, env) => [
      { id: 'due', from: 'due', to: MEETING_DATE.follows, level: 'ring', exempt: 'clock', when: () => !i.covered, title: () => `עוד אין ${i.what}: ${i.name}`, body: () => 'היעד עבר. לקבוע עם הלקוח ולהזין ב״המשימות שלי״.' },
      { id: 'lior', from: 'due', officeMinutes: MEETING_DATE.managerAfterMinutes, to: MEETING_DATE.manager, level: 'ring', when: () => !i.covered, title: () => `לקוח בלי מועד אפיון: ${i.name}`, body: () => `עברו ${MEETING_DATE.managerAfterMinutes} דקות עבודה מהיעד, ועוד אין ${i.what}.` },
      ...(isBusinessDay(env.now) && daysBetweenIL(i.anchors.due, env.now) >= 1 ? [{
        id: `d${dayKeyIL(env.now)}`, from: 'today', at: MEETING_DATE.dailyAt, to: MEETING_DATE.follows, level: 'ring',
        title: () => `עוד אין ${i.what}: ${i.name}`,
        body: () => `הלקוח חתם ועדיין לא נקבעה פגישת אפיון (היעד היה ${whenText(i.anchors.due, env.now)}). לקבוע ולהזין ב״המשימות שלי״.`,
      }] : []),
      { id: 'list', from: 'due', businessDays: MEETING_DATE.listAfter, to: MEETING_DATE.manager, level: 'digest', list: true, overdue: true, title: () => `לקוח חתום בלי מועד אפיון יום עסקים: ${i.name}`, body: () => '' },
    ],
  },
  {
    id: 'unsigned', event: 'הסכם נשלח לחתימה ולא נחתם', procs: [],
    instances(env) {
      const out = [];
      for (const q of env.unsigned || []) {
        const waits = waitsForSignature(q, env.now);
        // Ran out unsigned: rung only for one the client opened, as the tab "פג תוקף" lists it (the
        // owner, 9.11.2026; docs/ops.md, section 118). One never opened was only made: silence.
        const lapsed = !waits && quoteTab(q, env.now) === 'expired';
        const t = waits || lapsed ? unsignedTimes(q) : null;
        if (!t) continue;
        const seller = env.personOf(q.seller_email);
        out.push({
          id: `${q.id}@${t.since.toISOString()}`, cid: null, quote: q, name: unsignedBusiness(q), lapsed, url: UNSIGNED_URL,
          seller: isSales(seller) ? seller : null,
          anchors: { event: t.since, ring: pastFold(t.ring), manager: t.manager, sellerAt: t.seller, expires: t.expires, lapsedAt: t.expires ? nextSendMoment(t.expires) : null },
        });
      }
      return out;
    },
    steps: (i, env) => (i.lapsed ? [
      { id: 'expired', from: 'lapsedAt', to: UNSIGNED.follows, level: 'ring', url: () => 'quotes.html#expired', title: () => `פג תוקף ההסכם בלי חתימה: ${i.name}`, body: () => 'הלקוח פתח את ההסכם ולא חתם, והקישור כבר לא בתוקף. אם עדיין רלוונטי: לשלוח לו הסכם חדש.' },
    ] : [
      { id: 'irit', from: 'ring', to: UNSIGNED.follows, level: 'ring', expires: 'expires', title: () => `ההסכם עוד לא נחתם: ${i.name}`, body: () => `${sentWords(i.anchors.event, env.now)}. להתקשר ללקוח; תזכורת בוואטסאפ והקישור לחתימה מחכים ב״הצעות שנשלחו״.` },
      ...(isBusinessDay(env.now) && daysBetweenIL(i.anchors.ring, env.now) >= 1 ? [{
        id: `d${dayKeyIL(env.now)}`, from: 'today', at: UNSIGNED.dailyAt, to: UNSIGNED.follows, level: 'digest', expires: 'expires',
        title: () => `הסכם עוד לא נחתם (${sentWords(i.anchors.event, env.now)}): ${i.name}`, body: () => '',
      }] : []),
      { id: 'manager', from: 'manager', to: UNSIGNED.manager, level: 'digest', list: true, overdue: true, expires: 'expires', title: () => `הסכם לא נחתם ${UNSIGNED.managerAfter === 1 ? 'יום עסקים' : `${UNSIGNED.managerAfter} ימי עסקים`}: ${i.name}`, body: () => '' },
      { id: 'seller', from: 'sellerAt', to: () => i.seller, level: 'quiet', expires: 'expires', when: () => !!i.seller, url: () => 'deal.html', title: () => `הלקוח עוד לא חתם: ${i.name}`, body: () => `ההסכם ${sentWords(i.anchors.event, env.now)} ועוד לא נחתם. עירית בקשר עם הלקוח; אם אפשר לעזור, זה הזמן.` },
    ]),
  },
);

// ── Tasks given on the spot (the owner's request of 6.10.2026) ──
// One self-contained block (its import included). `env.staffTasks`: public.staff_tasks
// rows, the open ones and those finished in the last two days (app/staff-tasks-logic.js).
//   nag      an open task rings its assignee at once and then every 30 minutes, with
//     no end, until they mark "בוצע" (or it is cancelled): the case is then not
//     returned. One step at a time, the slot `now` falls in; its id names the slot, so
//     the log's unique key lets each slot out once and never twice, and a slot the
//     engine missed is not sent late. The window (09:00–20:00 on working days) is the
//     rule's own (`ownHours`): outside it there is no slot. Not counted in the daily
//     cap or in the weekly report's rings, and not fed to the lateness notes or the
//     owner's digest: the ringing itself is the control. On Lior's shoot day his
//     tasks wait (decision 8, "מצב שקט") and ring again once it is over.
//     "אני על זה" (8.11.2026; staff_tasks.claimed_at): every ON_IT_EVERY minutes instead (claimSlot).
//   nagDone  the assignee marked "בוצע": whoever gave it hears, quietly.
import { taskSlot, shortBody, homeUrl, NAG_EVERY } from './staff-tasks-logic.js';
export const NAG = 'nag';
const nagFrom = (t) => `מ${personName(t.created_by)}`;
RULES.push(
  {
    id: NAG, event: 'משימה מיידית: כל 30 דקות עד ״בוצע״', procs: [],
    instances(env) {
      return (env.staffTasks || []).filter((t) => t.status === 'open' && REMINDER_PEOPLE.has(t.assignee) && !(t.assignee === 'lior' && env.liorShoot?.active)).flatMap((t) => {
        const slot = taskSlot({ created_at: parseDate(t.created_at), claimed_at: parseDate(t.claimed_at) }, env.now);
        return slot ? [{ id: t.id, cid: null, task: t, who: t.assignee, slot, url: homeUrl(t.assignee), anchors: { event: slot.at } }] : [];
      });
    },
    steps: (i) => [{
      id: i.slot.id, to: i.who, level: 'ring', exempt: NAG, ownHours: true,
      title: () => (i.slot.first ? `משימה ${nagFrom(i.task)}: ${shortBody(i.task.body)}` : i.task.claimed_at ? `עדיין בטיפול? ${shortBody(i.task.body)}` : `עוד לא סומן ״בוצע״: ${shortBody(i.task.body)}`),
      body: (x, env) => [
        `${nagFrom(i.task)}, ${whenText(parseDate(i.task.created_at), env.now)}`,
        i.task.client_name ? `לקוח: ${i.task.client_name}` : null,
        i.task.claimed_at ? `סימנת ״אני על זה״: תזכורת כל שעתיים עד שמסמנים ״בוצע״ ב${i.url === MINE_URL ? '״המשימות שלי״' : 'מערכת'}.` : `תזכורת כל ${NAG_EVERY} דקות עד שמסמנים ״בוצע״ ב${i.url === MINE_URL ? '״המשימות שלי״' : 'מערכת'}. לחיצה על ״אני על זה״ מעבירה לתזכורת כל שעתיים.`,
      ].filter(Boolean).join(' · '),
    }],
  },
  {
    id: 'nagDone', event: 'משימה מיידית: בוצעה', procs: [],
    instances(env) {
      // Not a task the system closed (17.11.2026): rule `gfxAuto` tells the giver what it saw.
      return (env.staffTasks || []).filter((t) => t.status === 'done' && parseDate(t.done_at) && t.done_by_email !== AUTO_EMAIL && t.created_by !== t.assignee && REMINDER_PEOPLE.has(t.created_by)).map((t) => ({
        id: t.id, cid: null, task: t, who: t.created_by, url: homeUrl(t.created_by), anchors: { event: parseDate(t.done_at) },
      }));
    },
    steps: [
      { id: 'done', to: (i) => i.who, level: 'quiet', title: (i) => `${personName(i.task.assignee)} סימן/ה ״בוצע״: ${shortBody(i.task.body)}`, body: (i, env) => `נתת את המשימה ${whenText(parseDate(i.task.created_at), env.now)}.` },
    ],
  },
);

// ── Graphics tasks that close by themselves (the owner, 17.11.2026; docs/ops.md, section 138) ──
// `env.staffTasks` (as above: open, and finished in the last two days) and `env.gfxChecks`
// (public.gfx_ai_checks of the last two days, app/gfx-auto-logic.js).
//   gfxAuto  the system closed a task (done_by_email 'system:auto'): its assignee and whoever gave
//            it hear what it saw ("נסגר אוטומטית: עלו 9 גרפיקות בדרייב ב־15.11"), and that it can
//            be opened again. Once per closing (the step names the moment it closed), so a task
//            reopened and closed again is told again.
//   gfxFix   Claude checked a fix task and a note is not fixed: the assignee hears "עוד לא תוקן: …",
//            once per check. Only while the task is still open.
import { AUTO_EMAIL, missingText as gfxMissingText } from './gfx-auto-logic.js';
const doneStamp = (t) => String(parseDate(t.done_at)?.getTime() || '');
RULES.push(
  {
    id: 'gfxAuto', event: 'משימת גרפיקה נסגרה אוטומטית', procs: [],
    instances(env) {
      return (env.staffTasks || []).filter((t) => t.status === 'done' && t.done_by_email === AUTO_EMAIL && parseDate(t.done_at)).map((t) => ({
        id: t.id, cid: null, task: t, url: MINE_URL, anchors: { event: parseDate(t.done_at) },
      }));
    },
    steps: (i) => [
      {
        id: `a${doneStamp(i.task)}`, to: () => (REMINDER_PEOPLE.has(i.task.assignee) ? i.task.assignee : []), level: 'quiet',
        title: () => `${i.task.auto_note || 'נסגר אוטומטית'}: ${shortBody(i.task.body, 60)}`,
        body: () => `${i.task.client_name ? `לקוח: ${i.task.client_name} · ` : ''}המערכת ראתה שהעבודה נעשתה וסגרה את הנודניק. אם זה לא נכון: ״לפתוח מחדש״ ב״המשימות שלי״.`,
      },
      {
        id: `g${doneStamp(i.task)}`, to: () => (i.task.created_by !== i.task.assignee && REMINDER_PEOPLE.has(i.task.created_by) ? i.task.created_by : []), level: 'quiet',
        title: () => `${personName(i.task.assignee)}: ${i.task.auto_note || 'נסגר אוטומטית'}`,
        body: () => `${shortBody(i.task.body)}${i.task.client_name ? ` · לקוח: ${i.task.client_name}` : ''} · אם זה לא נכון: ״לפתוח מחדש״ ב״משימות לעובדים״.`,
      },
    ],
  },
  {
    id: 'gfxFix', event: 'משימת תיקון גרפיקות: ה־AI מצא מה עוד לא תוקן', procs: [],
    instances(env) {
      const open = new Map((env.staffTasks || []).filter((t) => t.status === 'open').map((t) => [t.id, t]));
      return (env.gfxChecks || []).filter((c) => c.status === 'missing' && open.has(c.task_id) && REMINDER_PEOPLE.has(open.get(c.task_id).assignee)).map((c) => ({
        id: c.id, cid: null, task: open.get(c.task_id), check: c, url: MINE_URL, anchors: { event: parseDate(c.created_at) },
      }));
    },
    steps: [{
      id: 'missing', to: (i) => i.task.assignee, level: 'quiet',
      title: (i) => gfxMissingText(Array.isArray(i.check.result) ? i.check.result : []),
      body: (i) => `${shortBody(i.task.body)}${i.task.client_name ? ` · לקוח: ${i.task.client_name}` : ''} · ה־AI בדק את הגרפיקות החדשות בדרייב מול ההערות.`,
    }],
  },
);

// ── "הערה מיוחדת" for one employee (Lior and the owner, 9.11.2026; docs/ops.md, section 114) ──
// `env.staffNotes`: public.staff_notes rows written lately and not deleted. A note pushes
// to its person ONCE, when it is written: one step per note, and the log's unique key never
// lets it out twice. A note deleted before the tick is not returned, so it never pushes.
// It keeps its own hours (pushed at once, as the writer asked for it), and is not part of
// the lateness notes or the digests.
import { freshNote, noteTitle, noteText, noteUrl } from './staff-notes-logic.js';
export const STAFF_NOTE = 'staffNote';
RULES.push({
  id: STAFF_NOTE, event: 'הערה מיוחדת לעובד: התראה אחת כשנכתבה', procs: [],
  instances(env) {
    return (env.staffNotes || []).filter((n) => REMINDER_PEOPLE.has(n.person) && freshNote(n, env.now)).map((n) => ({
      id: n.id, cid: null, note: n, who: n.person, url: noteUrl(n.person), anchors: { event: parseDate(n.created_at) },
    }));
  },
  steps: [
    { id: 'now', to: (i) => i.who, level: 'ring', ownHours: true, title: (i) => noteTitle(i.note), body: (i) => noteText(i.note.body) },
  ],
});

// The photographer's time in words: he arrives an hour before the shoot time, always
// (the owner's rule of 7.10.2026), and every message that tells him a time says so. On a day
// without influencers (25.10.2026) the shoot's own time is his.
export const arrivalText = (shootAt, solo = false) => (solo
  ? `ההגעה שלך ב־${clock(shootAt)}, שעת הצילום (יום בלי משפיענים)`
  : `ההגעה שלך ב־${clock(arrivalOf(shootAt))}, שעה לפני הצילום (${clock(shootAt)})`);
const NO_CHARACTERIZER = 'אין מי שייצא לאפיון';
// Exceptions that ring Lior at once instead of waiting for his 12:00 and 16:00 lists.
const RINGING = [NO_CHARACTERIZER];
const ringsAtOnce = (title) => RINGING.some((t) => title.startsWith(t)) || isBlockingTitle(title);
const NETWORK_NAME = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', google: 'Google Business', meta: 'Meta Business', other: 'רשת אחרת' };
const EVE_SENT = ['p15.influencers', 'p15.client', 'p15.crew'];
// A day without influencers has nobody to remind but the client and the crew (25.10.2026).
const eveSent = (i) => (isSolo(i.ctx) ? EVE_SENT.filter((k) => k !== 'p15.influencers') : EVE_SENT);
const briefBody = (r) => [r?.done && `בוצע: ${r.done}`, r?.left ? `נשאר: ${r.left} (נפתחה משימת המשך)` : 'לא נשאר דבר', r?.client && 'אופיר בודק, ואז עירית שולחת ללקוח'].filter(Boolean).join(' · ');

// One digest line a day from the business day after the start until the due day ("day X of 3").
function dailyDigest(i, env, to, text, of = 3) {
  const start = i.anchors.event;
  const n = dayOfThree(start, env.now);
  if (!isBusinessDay(env.now) || daysBetweenIL(start, env.now) < 1 || n > of) return [];
  const today = dayKeyIL(env.now);
  return [{ id: `d${today}`, from: 'today', at: '08:30', to, level: 'digest', title: () => text(n), body: () => '' }];
}

// Ofir's quality clock (decision 11): office minutes from `from`, stopped while he
// is in a characterization meeting (from its start until it is marked done, or
// two hours).
export const qaClock = (env, from, minutes) => qaDue(env.ofirMeetings, from, minutes);

// The rule a reminder key belongs to (keys are `rule:client:case:step@person`).
export const ruleOfKey = (key) => String(key).split(':')[0];
export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));

// ── The photographer's monthly availability (his protocol, step 1; docs/ops.md, section 39) ──
// One self-contained block (its import included). `env.availability`: { months, changes },
// the rows of public.photographer_months from the current month on and the unexpected
// changes of the last two days (app/availability-logic.js). By the 15th of each month
// the photographer hands over his free dates for the next month.
//   availability           next month is not handed over: he is told quietly on the
//     10th, and rings on the 15th and on the business day before it, at 10:00 (a 15th
//     the office is closed on moves both back to the business days before). A protocol
//     clock. Handing the month over ends the case.
//   availabilityMissing    from the 16th, while it is still missing: one line a business
//     day in the morning digest of the work manager and of whoever sets the shoot days
//     (the step's id names the day, so never twice a day), until it is handed over.
//   availabilitySubmitted  he handed it over: the same two hear, quietly.
//   availabilityChange     an unexpected change (בלת״ם): the two ring at once with the
//     dates and the shoot days that sit on them (urgent; on
//     Lior's shoot day it goes to Ofir, decision 8). Up to two days ahead it rings
//     outside the sending hours too; further ahead it waits for them.
// Since 16.11.2026 (the owner; docs/ops.md, section 136) Eli hands nothing over: these
// rules follow HANDS_OVER (who hands it over himself, signed in), which is now empty, so
// none of them fires; Eliel's month is entered by the office and was never reminded about.
import {
  HANDS_OVER, MANAGERS as AVAIL_MANAGERS, DEADLINE_DAY as AVAIL_DAY, AVAILABILITY_URL, OFFICE_URL as AVAIL_OFFICE_URL,
  askOf as availAsk, remindTimes as availTimes, missingForManagers, monthRow as availRow, monthName as availMonth, monthOfDay as availMonthOf,
  freeSummary, daysWords as availDays, dayShort as availDay, shootsByDay,
} from './availability-logic.js';
const availMissing = (env) => {
  const ask = availAsk(env.now);
  return HANDS_OVER.filter((p) => env.hasStaff(p) && !availRow(env.availability?.months, p, ask.month))
    .map((p) => ({ id: `${p}:${ask.month}`, cid: null, who: p, month: ask.month, monthText: availMonth(ask.month, env.now) }));
};
const AVAILABILITY_RULES = [
  {
    id: 'availability', event: 'זמינות הצלם לחודש הבא: עד ה־15', procs: [],
    instances(env) {
      const t = availTimes(env.now);
      return availMissing(env).map((i) => ({ ...i, url: AVAILABILITY_URL, onTheDay: partsIL(t.last).day === AVAIL_DAY, anchors: { quiet: t.quiet, first: t.first, last: t.last } }));
    },
    steps: [
      { id: 'd10', from: 'quiet', to: (i) => i.who, level: 'quiet', title: (i) => `עוד לא מסרת זמינות ל${i.monthText}`, body: () => `עד ה־${AVAIL_DAY} בחודש: לסמן את הימים הפנויים בעמוד ״ימי הצילום שלי״ ולמסור.` },
      { id: 'd14', from: 'first', to: (i) => i.who, level: 'ring', exempt: 'clock', title: (i) => `זמינות ל${i.monthText}: למסור עד ה־${AVAIL_DAY} בחודש`, body: () => 'לסמן את הימים הפנויים בעמוד ״ימי הצילום שלי״ ולמסור. לוקח דקה.' },
      {
        id: 'd15', from: 'last', to: (i) => i.who, level: 'ring', exempt: 'clock',
        title: (i) => (i.onTheDay ? `היום המועד האחרון: זמינות ל${i.monthText}` : `המועד האחרון ב־${AVAIL_DAY} בחודש: למסור היום זמינות ל${i.monthText}`),
        body: () => 'בלי הזמינות אי אפשר לסגור ימי צילום מול לקוחות ומשפיענים. לסמן את הימים הפנויים ולמסור.',
      },
    ],
  },
  {
    id: 'availabilityMissing', event: 'זמינות הצלם לחודש הבא חסרה', procs: [],
    instances: (env) => (missingForManagers(env.now) ? availMissing(env).map((i) => ({ ...i, url: AVAIL_OFFICE_URL, anchors: {} })) : []),
    steps: (i, env) => (isBusinessDay(env.now) ? [{
      id: `d${dayKeyIL(env.now)}`, from: 'today', at: DIGESTS.morning, to: AVAIL_MANAGERS, level: 'digest', overdue: true,
      title: () => `${personName(i.who)} עוד לא מסר זמינות ל${i.monthText} (המועד היה ה־${AVAIL_DAY} בחודש)`, body: () => '',
    }] : []),
  },
  {
    id: 'availabilitySubmitted', event: 'הצלם מסר זמינות', procs: [],
    instances(env) {
      return (env.availability?.months || []).filter((m) => HANDS_OVER.includes(m.person) && m.by_person === m.person && parseDate(m.submitted_at) && env.now - parseDate(m.submitted_at) < 2 * 864e5)
        .map((m) => ({ id: `${m.person}:${availMonthOf(m.month)}`, cid: null, who: m.person, row: m, monthText: availMonth(availMonthOf(m.month), env.now), url: AVAIL_OFFICE_URL, anchors: { event: parseDate(m.submitted_at) } }));
    },
    steps: [
      { id: 'done', to: AVAIL_MANAGERS, level: 'quiet', title: (i) => `${personName(i.who)} מסר זמינות ל${i.monthText}: ${freeSummary(i.row)}`, body: () => 'כשקובעים יום צילום, ליד התאריך מופיע אם הוא סימן את היום כפנוי.' },
    ],
  },
  {
    id: 'availabilityChange', event: 'בלת״ם של הצלם', procs: [],
    instances(env) {
      const shoots = shootsByDay(env.clients);
      return (env.availability?.changes || []).filter((c) => HANDS_OVER.includes(c.person) && parseDate(c.reported_at) && (c.days || []).length).map((c) => {
        const days = c.days.map((d) => String(d).slice(0, 10)).sort();
        // What sits on them now, by client (a shoot day the office moved since is not named).
        const held = days.filter((d) => shoots.has(d)).map((d) => `${availDay(d)}: ${names(shoots.get(d))}`);
        return {
          id: c.id, cid: null, who: c.person, change: c, days, held, url: AVAIL_OFFICE_URL,
          soon: daysBetweenIL(env.now, dayFromKeyIL(days[0])) <= 2, anchors: { event: parseDate(c.reported_at) },
        };
      });
    },
    steps: (i) => [{
      id: 'now', to: AVAIL_MANAGERS, level: 'ring', exempt: 'urgent', exception: true, ownHours: i.soon,
      title: () => `בלת״ם של ${personName(i.who)}: ${availDays(i.days)}${i.held.length ? ' · קבוע יום צילום' : ''}`,
      body: () => [
        i.held.length ? `קבוע יום צילום ב־${i.held.join(' · ')}. לתאם מחדש מול הלקוח והמשפיענים.` : 'אין יום צילום קבוע בתאריכים האלה. הם ירדו מהימים הפנויים שלו.',
        i.change.note ? `הסיבה: ${String(i.change.note).slice(0, 200)}` : null,
      ].filter(Boolean).join(' '),
    }],
  },
];
RULES.push(...AVAILABILITY_RULES);
for (const r of AVAILABILITY_RULES) RULE_BY_ID.set(r.id, r);

// ── The photographer hears of his shoot days (the owner's rule of 7.10.2026; docs/ops.md, section 40) ──
// One self-contained block (its import included). The moment a shoot day is set, moved
// or taken off (the main one or an extra round's), the photographer is told: the
// client, the day, the address, and HIS time, an hour before the shoot time.
// The engine keeps no state of its own, so the rule compares what is true now with
// what he was last told: `env.shootTold`, this rule's own rows of public.reminder_log
// (the reminders function loads them). For each shoot day of each client:
//   never told, and it is ahead         → 'set'
//   told another time that is ahead     → 'changed' (with what it was)
//   told, and the date is gone (or the client is no longer active) → 'cancelled'
//   told exactly this                   → the same case again: its key is in the log,
//     so nothing is sent, and a line of it that waits for the morning stays alive.
// A new case carries the id of the row it follows, so a day that moves back and forth,
// or is cancelled and set again for the same time, is told each time. The event's
// moment is the minute the engine saw it (a date has no "set at" of its own). Within
// the sending hours; a shoot day up to two days ahead is told at any hour (`ownHours`),
// like a בלת״ם: he must not drive to a shoot that moved the evening before.
import { shootCases } from './production.js';
import { PHOTOGRAPHERS as CREW } from './protocol.js';
export const SHOOT_SET = 'shootSet';
const TOLD_KEY = /^shootSet:([^:]+):(((?:r\d+-)?p17b)@(.+?)(?:#\d+)?):(set|changed|cancelled)@([a-z]+)$/;
// What one of this rule's log rows told, read from its key.
export function toldOf(row) {
  const m = TOLD_KEY.exec(String(row?.key || ''));
  const at = m && new Date(m[4]);
  if (!m || Number.isNaN(+at)) return null;
  return { id: Number(row.id) || 0, cid: m[1], case: m[2], proc: m[3], at, step: m[5], person: m[6], title: row.title || '' };
}
const roundWords = (n) => (n > 1 ? ` (סבב ${n})` : '');
const SHOOT_SET_RULE = {
  id: SHOOT_SET, event: 'יום צילום נקבע, זז או בוטל: לצלם', procs: ['p11', 'p19b'],
  instances(env) {
    const out = [];
    const soon = (d) => daysBetweenIL(env.now, d) <= 2;
    // Every photographer with an account (protocol.js's crew: whether or not he hands over
    // an availability; Eli stopped on 16.11.2026 and is still told of every shoot day).
    for (const who of Object.keys(CREW).filter((p) => env.hasStaff(p))) {
      const told = (env.shootTold || []).map(toldOf).filter((t) => t && t.person === who).sort((a, b) => a.id - b.id);
      const last = new Map(told.map((t) => [`${t.cid}:${t.proc}`, t])); // client and process → the latest row
      // What he had been told before a row (for "במקום…").
      const before = (t) => told.filter((x) => x.cid === t.cid && x.proc === t.proc && x.id < t.id && x.step !== 'cancelled').at(-1) || null;
      const seen = new Set();
      for (const c of env.clients) {
        for (const sc of shootCases(c)) {
          const proc = sc.pre ? `r${sc.n}-p17b` : 'p17b';
          // A shoot day that passed is not news (and a day moved back into the past
          // leaves the one he was told of to the loop below: it is off). A day he does not
          // film (a day without influencers with the other photographer, 25.10.2026) is not
          // his either: one he had been told of is then told as off.
          if (sc.shootAt <= env.now || sc.crew !== who) continue;
          seen.add(`${c.id}:${proc}`);
          // v15: a day he said he is not at ("אני לא ביום הצילום הזה") is not told again, moved or off.
          if (env.checksOf(c)[`${sc.pre}${ELI_ABSENT}`]?.state === 'done') continue;
          const L = last.get(`${c.id}:${proc}`);
          const inst = { cid: c.id, client: c, name: clientLabel(c), who, n: sc.n, at: sc.shootAt, solo: sc.solo, url: SHOOT_URL(c.id), anchors: { event: env.now } };
          if (L && L.step !== 'cancelled' && +L.at === +sc.shootAt) {
            out.push({ ...inst, id: L.case, step: L.step, from: L.step === 'changed' ? before(L)?.at || null : null, soon: soon(sc.shootAt) });
            continue;
          }
          const moved = !!L && L.step !== 'cancelled' && L.at > env.now;
          out.push({
            ...inst, id: `${proc}@${sc.shootAt.toISOString()}${L ? `#${L.id}` : ''}`, step: moved ? 'changed' : 'set',
            from: moved ? L.at : null, soon: soon(sc.shootAt) || (moved && soon(L.at)),
          });
        }
      }
      for (const [k, L] of last) {
        if (seen.has(k) || L.at <= env.now) continue;
        const c = env.clientById.get(L.cid) || null;
        out.push({
          cid: L.cid, client: c, name: c ? clientLabel(c) : '', who, n: Number(/^r(\d+)-/.exec(L.proc)?.[1] || 1), at: L.at, url: 'shoot.html',
          id: L.step === 'cancelled' ? L.case : `${L.proc}@${L.at.toISOString()}#${L.id}`, step: 'cancelled', soon: soon(L.at),
          wasTitle: (L.step === 'cancelled' ? before(L) : L)?.title || '', anchors: { event: env.now },
        });
      }
    }
    return out;
  },
  steps: (i) => [{
    id: i.step, to: i.who, level: 'ring', exempt: 'shoot', ownHours: i.soon,
    title: () => {
      if (i.step === 'cancelled') return i.name ? `יום הצילום בוטל: ${i.name}${roundWords(i.n)} · ${dayText(i.at)}` : `יום צילום בוטל · ${dayText(i.at)}`;
      return `${i.step === 'changed' ? 'יום הצילום זז' : 'נקבע יום צילום'}: ${i.name}${roundWords(i.n)} · ${dayText(i.at)}`;
    },
    body: () => {
      if (i.step === 'cancelled') {
        return [
          `ההגעה שלך הייתה ב־${clock(arrivalOf(i.at))}.`,
          i.name ? 'המועד ירד מהמערכת. כשייקבע מועד חדש תגיע הודעה.' : `הלקוח כבר לא פעיל במערכת.${i.wasTitle ? ` ההודעה הקודמת: ${i.wasTitle}` : ''}`,
        ].join(' ');
      }
      return [
        `${arrivalText(i.at, !!i.solo)}${i.client.address ? ` · ${i.client.address}` : ''}.`,
        i.step === 'changed' && i.from ? `במקום ${dayText(i.from)}, הגעה ב־${clock(arrivalOf(i.from))}.` : null,
      ].filter(Boolean).join(' ');
    },
  }],
};
RULES.push(SHOOT_SET_RULE);
RULE_BY_ID.set(SHOOT_SET, SHOOT_SET_RULE);

// ── What one person tells another (the owner's rule of 7.10.2026, repeated 8.10.2026; docs/ops.md, section 45) ──
// One self-contained block (its import included). The owner asked Irit a question from
// the manager view and it reached her only inside the app: nothing was written to the
// log, so no push went out. Every action of one person that is meant to tell another
// something is a rule here, so that it reaches the phone like everything else:
//   question          a question to the responsible person (public.client_questions,
//     owner.html "שאלה לאחראי"): they ring at once, with who asks, about what, and the
//     question itself; the ring opens "המשימות שלי", where it is answered. Withdrawn
//     (the row is gone) or answered: the case is not returned, so nothing more is sent,
//     and its notification is marked read (`voidWhenGone`; tick.js).
//   questionAnswered  the answer: whoever asked hears.
//   changeRequest     "בקשת שינוי" (pass.html): Lior rings; changeDecided: his decision
//     goes back to whoever asked.
//   exceptionDecided  Lior closed an exception with a decision (decisions.html):
//     whoever reported it hears the decision.
//   pauseDecided      Lior moved the deadlines of a paused editing: the editor hears.
//     (Passing it to another editor is the step `editing.assigned`, with its `handover`.)
//   clientApproved    the client approved on the status page: Irit hears (she sent it and
//     her clock to call runs), Lior for the scripts; and when the videos are approved,
//     however it was marked, the editor.
//   dealSent, dealCancelled  the field agent hears what became of the deal he sent.
// Nobody is told of what they did themselves. A message written outside the sending
// hours is due when they next open (`nextSendMoment`): it goes out by itself at 08:30,
// with its own title, and is never one line among others in a digest.
import { DECISION_KEY, readJson as readMark, readTodo, TODO_KEY, todoText } from './office-marks.js';
import { awaitingEditor } from './qa-logic.js';
import { inLanding } from './protocol-logic.js';
export function nextSendMoment(d) {
  let t = new Date(d);
  for (let i = 0; i < 40; i += 1) {
    if (inSendHours(t)) return t;
    const open = atTimeIL(t, Math.floor(SEND_HOURS.from / 60), SEND_HOURS.from % 60);
    if (isBusinessDay(t) && t < open) return open;
    t = atTimeIL(addDaysIL(atTimeIL(t, 12), 1), 0);
  }
  return t;
}
const said = (text, max = 300) => { const s = String(text || '').replace(/\s+/g, ' ').trim(); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };
// The client a row is about, in words: a live client by its label, any other (in
// landing, archived) by the name the server read for it, and "המשרד" when there is none.
const aboutOf = (env, row) => {
  const c = row.client_id ? env.clientById.get(row.client_id) : null;
  return c ? clientLabel(c) : said(row.client_name, 120) || (row.client_id ? 'לקוח' : 'המשרד');
};
const fromWho = (p) => (p ? ` מ${personName(p)}` : '');
const DAYS_WORDS = (n) => (n === 1 ? 'יום עסקים אחד' : `${n} ימי עסקים`);
const APPROVED_ITEMS = [['p07', '9 הגרפיקות הראשונות'], ['p13', 'התסריטים'], ['p23', 'יתרת הגרפיקות'], ['p27', 'הסרטונים']];
const VIA_PAGE = 'אושר בדף המצב';
const PEOPLE_RULES = [
  {
    id: 'question', event: 'שאלה לאחראי', procs: [], voidWhenGone: true,
    instances(env) {
      return (env.questions || []).filter((q) => !q.answer && parseDate(q.asked_at) && REMINDER_PEOPLE.has(q.to_person) && env.personOf(q.asked_by) !== q.to_person).map((q) => ({
        // The question's own client id (it leaves with the client), never whether the client is live: the key must not change.
        id: q.id, cid: q.client_id || null, q, who: q.to_person, asker: env.personOf(q.asked_by), about: aboutOf(env, q), url: MINE_URL,
        anchors: { event: nextSendMoment(parseDate(q.asked_at)) },
      }));
    },
    steps: [
      {
        id: 'ask', to: (i) => i.who, level: 'ring',
        title: (i) => `שאלה${fromWho(i.asker)}: ${i.about}`,
        body: (i) => [`״${said(i.q.question, 600)}״`, i.q.context ? `על: ${said(i.q.context, 200)}` : null, 'עונים ב״המשימות שלי״, בראש העמוד.'].filter(Boolean).join(' · '),
      },
    ],
  },
  {
    id: 'questionAnswered', event: 'תשובה לשאלה ששאלת', procs: [],
    instances(env) {
      return (env.questions || []).filter((q) => q.answer && parseDate(q.answered_at)).map((q) => ({
        id: q.id, cid: q.client_id || null, q, who: env.personOf(q.asked_by), about: aboutOf(env, q), url: 'owner.html',
        anchors: { event: nextSendMoment(parseDate(q.answered_at)) },
      })).filter((i) => i.who && REMINDER_PEOPLE.has(i.who) && i.who !== i.q.to_person && i.who !== env.personOf(i.q.answered_by));
    },
    steps: [
      {
        id: 'answer', to: (i) => i.who, level: 'quiet',
        title: (i) => `${personName(i.q.to_person)} ענה/תה: ${i.about}`,
        body: (i) => [`״${said(i.q.answer, 600)}״`, `שאלת: ״${said(i.q.question, 200)}״`].join(' · '),
      },
    ],
  },
  {
    id: 'changeRequest', event: 'בקשת שינוי', procs: [],
    instances(env) {
      return (env.changeRequests || []).filter((r) => !r.decided_at && parseDate(r.created_at) && env.personOf(r.created_by_email) !== 'lior').map((r) => ({
        // No client in the key: a request outlives its client (the column is emptied then).
        id: r.id, cid: null, r, from: env.personOf(r.created_by_email), about: r.client_id ? aboutOf(env, r) : '', url: 'decisions.html',
        anchors: { event: nextSendMoment(parseDate(r.created_at)) },
      }));
    },
    steps: [
      {
        id: 'new', to: 'lior', level: 'ring',
        title: (i) => `בקשת שינוי${fromWho(i.from)}${i.about ? `: ${i.about}` : ''}`,
        body: (i) => [said(i.r.problem), `ההצעה: ${said(i.r.proposal)}`, 'ההחלטה נכתבת ב״החלטות״.'].join(' · '),
      },
    ],
  },
  {
    id: 'changeDecided', event: 'בקשת שינוי: התקבלה החלטה', procs: [],
    instances(env) {
      return (env.changeRequests || []).filter((r) => parseDate(r.decided_at) && said(r.decision)).map((r) => ({
        id: r.id, cid: null, r, who: env.personOf(r.created_by_email), by: env.personOf(r.decided_by_email), about: r.client_id ? aboutOf(env, r) : '', url: 'pass.html',
        anchors: { event: nextSendMoment(parseDate(r.decided_at)) },
      })).filter((i) => i.who && REMINDER_PEOPLE.has(i.who) && i.who !== i.by);
    },
    steps: [
      {
        id: 'decided', to: (i) => i.who, level: 'quiet',
        title: (i) => `${i.by ? `${personName(i.by)} החליט/ה` : 'התקבלה החלטה'} על בקשת השינוי שלך${i.about ? `: ${i.about}` : ''}`,
        body: (i) => [`ההחלטה: ${said(i.r.decision)}`, `הבקשה: ${said(i.r.problem, 200)}`].join(' · '),
      },
    ],
  },
  {
    id: 'exceptionDecided', event: 'חריגה: התקבלה החלטה', procs: [],
    instances(env) {
      const out = [];
      for (const d of env.decisions || []) {
        const t = (env.doneTasks || []).find((x) => x.id === d.task_id);
        const c = t && env.clientById.get(t.client_id);
        const at = t && parseDate(t.done_at);
        const who = t && env.personOf(t.created_by_email);
        const by = env.personOf(d.by_email);
        if (!c || !at || !who || !REMINDER_PEOPLE.has(who) || who === by || !said(d.decision)) continue;
        out.push({ id: t.id, cid: c.id, client: c, name: clientLabel(c), task: t, d, who, by, url: TASK_URL(c.id), anchors: { event: nextSendMoment(at) } });
      }
      return out;
    },
    steps: [
      {
        id: 'decided', to: (i) => i.who, level: 'quiet',
        title: (i) => `${i.by ? `${personName(i.by)} החליט/ה` : 'התקבלה החלטה'} על החריגה שדיווחת: ${i.name}`,
        body: (i) => [`ההחלטה: ${said(i.d.decision)}`, said(i.task.title, 200)].join(' · '),
      },
    ],
  },
  {
    id: 'pauseDecided', event: 'עריכה עצורה: המועדים הוזזו', procs: ['p22'],
    instances(env) {
      return casesOf(env, 'p22', (i) => !!i.ctx.editor && !i.s.complete).flatMap((i) => {
        const mark = i.checks[DECISION_KEY(i.pre)];
        const d = readMark(mark);
        const at = d && parseDate(mark.at);
        if (!at || d.choice !== 'move' || !(Number(d.days) > 0)) return [];
        return [{ ...i, id: `${i.proc.id}@${at.toISOString()}`, who: editorsOf(i.ctx), days: Number(d.days), p24due: i.same('p24')?.goalAt || i.same('p24')?.dueAt, url: EDITOR_URL(i.cid), anchors: { event: nextSendMoment(at) } }];
      });
    },
    steps: [
      {
        id: 'editor', to: (i) => i.who, level: 'quiet',
        title: (i) => `מועדי העריכה הוזזו ב־${DAYS_WORDS(i.days)}: ${i.name}`,
        body: (i, env) => ['הוחלט ב״החלטות״, על העריכה העצורה.', i.p24due ? `בדרייב ואצל אופיר עד ${whenText(i.p24due, env.now)}.` : null].filter(Boolean).join(' '),
      },
    ],
  },
  {
    id: 'clientApproved', event: 'הלקוח אישר', procs: ['p07', 'p13', 'p23', 'p27'],
    instances(env) {
      return APPROVED_ITEMS.flatMap(([b, what]) => casesOf(env, b, (i) => !!i.doneAt(`${b}.approved`)).map((i) => {
        const at = i.doneAt(`${b}.approved`);
        const note = String(i.check(`${b}.approved`).note || '');
        return { ...i, id: `${i.proc.id}@${at.toISOString()}`, b, what: `${what}${i.pre ? ` (סבב ${i.pre.slice(1, -1)})` : ''}`, page: note.startsWith(VIA_PAGE), note: said(note, 200), editor: editorsOf(i.ctx), anchors: { event: nextSendMoment(at) } };
      }));
    },
    steps: [
      // On the page, by the client: nobody in the office did it, so the one who sent it hears.
      { id: 'irit', to: 'irit', level: 'quiet', when: (i) => i.page, title: (i) => `הלקוח אישר בדף המצב: ${i.what} · ${i.name}`, body: (i) => `${i.note}.` },
      { id: 'lior', to: 'lior', level: 'quiet', when: (i) => i.page && i.b === 'p13', title: (i) => `הלקוח אישר בדף המצב: ${i.what} · ${i.name}`, body: (i) => `${i.note}.` },
      // The videos: the editor waits for notes, and hears there are none (Ilai's ladder starts when 27 closes).
      {
        id: 'editor', to: (i) => i.editor, level: 'quiet', when: (i) => i.b === 'p27' && i.editor.length > 0 && !i.resolved('p27.final'), url: (i) => EDITOR_URL(i.cid),
        // Since 10.11.2026 the approval closes the job for the editor (p27.fixes / p27.final are `passedIf` it).
        title: (i) => `הלקוח אישר את הסרטונים: ${i.name}`, body: () => 'העבודה שלך על הסרטונים הסתיימה. אין צורך בסימון נוסף.',
      },
    ],
  },
  {
    id: 'dealSent', event: 'עסקה מהשטח: החוזה נשלח ללקוח', procs: [],
    instances(env) {
      // A contract that went through a manager's approval: `contractDecided` already told the seller.
      const approved = new Set((env.approvals || []).filter((q) => q.approval === 'approved').map((q) => q.id));
      return (env.deals || []).filter((d) => d.status === 'sent' && parseDate(d.sent_at) && !approved.has(d.quote_id)).map((d) => ({
        id: d.id, cid: null, deal: d, name: d.business_name, seller: env.personOf(d.created_by_email), by: env.personOf(d.status_by_email), url: 'deal.html',
        anchors: { event: nextSendMoment(parseDate(d.sent_at)) },
      })).filter((i) => i.seller && i.seller !== OWNER && i.seller !== i.by);
    },
    steps: [
      { id: 'seller', to: (i) => i.seller, level: 'quiet', title: (i) => `החוזה של ${i.name} נשלח ללקוח`, body: () => 'כשהלקוח יחתום תגיע הודעה.' },
    ],
  },
  {
    id: 'dealCancelled', event: 'עסקה מהשטח: בוטלה', procs: [],
    instances(env) {
      return (env.deals || []).filter((d) => d.status === 'cancelled' && parseDate(d.cancelled_at)).map((d) => ({
        id: d.id, cid: null, deal: d, name: d.business_name, seller: env.personOf(d.created_by_email), by: env.personOf(d.status_by_email), url: 'deal.html',
        anchors: { event: nextSendMoment(parseDate(d.cancelled_at)) },
      })).filter((i) => i.seller && i.seller !== OWNER && i.seller !== i.by);
    },
    steps: [
      { id: 'seller', to: (i) => i.seller, level: 'quiet', title: (i) => `העסקה של ${i.name} סומנה ״בוטל״`, body: (i) => (i.by ? `סימן/ה: ${personName(i.by)}.` : '') },
    ],
  },
];
RULES.push(...PEOPLE_RULES);
for (const r of PEOPLE_RULES) RULE_BY_ID.set(r.id, r);
// The rules whose notification means nothing once its case is gone (a question that
// was withdrawn or answered): the server marks it read (supabase/functions/reminders/tick.js).
export const VOID_WHEN_GONE = new Set(RULES.filter((r) => r.voidWhenGone).map((r) => r.id));

// ── Whoever is late keeps being reminded (the owner's approval of 8.10.2026; docs/ops.md, section 48) ──
// One self-contained block. What is late, who holds it and who waits for it is one
// answer (app/late-chain.js), shared with the owners' end-of-day table; the numbers are
// LATE_LADDER there, each a one-line change. A late item is a process past its deadline
// or a task (public.client_tasks, a decision's task too) open after its due day.
//   lateOwn.own    when the deadline passes (and the grace): whoever holds it rings,
//                  "באיחור". Several at one moment are ONE message with the list (`batch`:
//                  at most one such push per person every LATE_BATCH_MINUTES). Only then:
//                  whoever is handed late work hours later is not rung "באיחור" in the minute
//                  it lands (LATE_LADDER.tellWithinMinutes); the reminders below reach them.
//   lateOwn.wait   at the same moment, once: whoever waits for that work (the next in
//                  the protocol's chain) is told whose work holds their card.
//   lateOwn.mgr    one full business day late: the managers ring (not themselves).
//   lateOwn.owner  two business days late: the owners ring.
//                  Both go out at the next of the day's two hours (09:00, 14:00), so everything
//                  that crossed the line since the hour before is ONE ring: a manager or an
//                  owner gets at most two of these a day, however many items are late.
//   lateNag        every working day at LATE_LADDER.nagAt (09:00 and 14:00), until it
//                  is done: ONE ring per person with everything they hold that is late.
//                  The step's id names the day and the hour, so each goes out once.
// Not for: a client in landing; a process marked "ממתין ללקוח" or a paused editing; work
// that was sent to the client and waits for the client's answer (`clientTurn`: a
// lateness that is only inherited there is nobody's to act on); process 3 with no
// meeting date and the two cases another rule already follows (`gap`, `ownLadder`).
// A process whose own ladder already rings at its deadline (OWN_LATE: the new deal, the
// shoot day…; LATE_RUNG) gets no second "באיחור" ring at that
// moment, and joins the twice-a-day reminder only from the next day on (`rung`): nobody
// is rung "באיחור" in the middle of the shoot day about the shoot day.
// The sending hours, erev chag, Lior's shoot day and the bursts apply as to every rule,
// and so does "לדחות עד…" on a process (its reminders wait until that moment).
function allLate(env) { return (env.lateAll ||= lateItems({ clients: env.clients, checksOf: env.checksOf, stateOf: env.stateOf, tasks: env.tasks, personOf: env.personOf, now: env.now, meetings: env.ofirMeetings || [] })); }
const lateOf = (env) => (env.lateItems ||= allLate(env)
  .filter((x) => !x.clientTurn && !x.gap && !x.ownLadder && x.holders.length)
  .map((x) => ({ ...x, rung: x.kind === 'proc' && (OWN_LATE.has(baseId(x.procId)) || !!LATE_RUNG[baseId(x.procId)]) })));
const lateUrl = (x) => (x.kind === 'task' ? TASK_URL(x.cid) : clientUrl(x.cid, x.procId));
const lateLine = (x, env) => `${x.name} · ${x.what} (באיחור ${lateWords(x.dueAt, env.now)})`;
const listed = (lines, max = LATE_LADDER.listMax) => (lines.length > max ? [...lines.slice(0, max), `ועוד ${lines.length - max}`] : lines);
// The hours the late reminder still rings at: 09:00 is the morning reminder's (section 166, MORNING.foldsNag).
export const NAG_AT = LATE_LADDER.nagAt.filter((t) => !(MORNING.foldsNag && t === NAG_FOLDED));
export const NAG_WORDS = `תזכורת בבוקר וב־${NAG_AT.join(' וב־')} בכל יום עבודה, עד שזה מסומן`;
// The first of the day's reminder hours at or after `d` (a working day, inside the sending hours).
export function nextNagSlot(d) {
  let day = new Date(d);
  for (let n = 0; n < 40; n += 1) {
    for (const t of LATE_LADDER.nagAt) { const at = atIL(day, t); if (at >= d && inSendHours(at)) return at; }
    day = addDaysIL(atTimeIL(day, 12), 1);
  }
  return new Date(d);
}
// Ofir and Lior hear of every late process through the rule `late` at this very moment, their
// own too ("באיחור: … · אופיר"): they are not told twice.
// Since 5.11.2026 `late` only feeds Lior's screen (section 100): nobody is told by it, so `own` rings them as everyone.
const toldByLate = () => false;
// Who held each late item at the moment of a reminder hour, from the marks as they stood then:
// work that was handed to someone after 09:00 is not "still late" on them at 09:45.
const lateKey = (x) => (x.kind === 'task' ? `t:${x.task.id}` : `${x.cid}:${x.procId}`);
function heldAt(env, slot) {
  if (env.heldAtSlot?.at === +slot.at) return env.heldAtSlot.by;
  const ids = new Set(lateOf(env).map((x) => x.cid));
  const then = new Map();
  const checksAt = (c) => { if (!then.has(c.id)) then.set(c.id, Object.fromEntries(Object.entries(env.checksOf(c)).filter(([, v]) => !v.at || new Date(v.at) <= slot.at))); return then.get(c.id); };
  const states = new Map();
  const items = lateItems({
    clients: env.clients.filter((c) => ids.has(c.id)), checksOf: checksAt, tasks: env.tasks.filter((t) => !t.created_at || new Date(t.created_at) <= slot.at), personOf: env.personOf, now: slot.at, meetings: env.ofirMeetings || [],
    stateOf: (c) => { if (!states.has(c.id)) states.set(c.id, clientState(c, checksAt(c), slot.at)); return states.get(c.id); },
  });
  const by = new Map(items.map((x) => [lateKey(x), new Set(x.holders)]));
  env.heldAtSlot = { at: +slot.at, by };
  return by;
}
const justLate = (i, env) => env.now - i.x.lateAt <= LATE_LADDER.tellWithinMinutes * MIN;
const DAY_WORDS = (n) => (n === 1 ? 'יום עסקים' : n === 2 ? 'יומיים' : `${n} ימי עסקים`);
const LADDER_RULES = [
  {
    id: 'lateOwn', event: 'איחור: למי שמאחר', procs: [],
    instances(env) {
      return lateOf(env).map((x) => ({
        id: x.id, cid: x.cid, client: x.client, name: x.name, ref: x.ref, url: lateUrl(x), x, snooze: x.snooze,
        managers: LATE_LADDER.managers.filter((p) => !x.holders.includes(p)),
        // Ofir and Lior already get the note of the rule `late` (or `task`) at this moment.
        waiters: x.waiters.filter((p) => !LATE_WATCHERS.includes(p) && REMINDER_PEOPLE.has(p)),
        anchors: { event: x.lateAt, mgr: nextNagSlot(businessDayFrom(x.lateAt, LATE_LADDER.managerAfter)), owner: nextNagSlot(businessDayFrom(x.lateAt, LATE_LADDER.ownerAfter)) },
      }));
    },
    steps: [
      // Since 5.11.2026 (section 100) only whoever holds it: no "מתעכב אצל" to those who wait, no copy to
      // the managers or the owners (the owners' 19:00 table and the "באיחור" tab show everything late).
      // Work that became late overnight is in the 08:30 morning reminder already (section 166): no second ring.
      { id: 'own', to: (i) => i.x.holders.filter((p) => !toldByLate(i.x, p)), level: 'ring', batch: true, overdue: true, when: (i, env) => !i.x.rung && justLate(i, env) && !toldInMorning(i.x, env.now), title: (i) => `באיחור: ${i.name} · ${i.x.what}`, body: (i, env) => `היעד היה ${whenText(i.x.dueAt, env.now)}. ${NAG_WORDS}.` },
    ],
  },
  {
    id: 'lateNag', event: 'עדיין באיחור: תזכורת פעמיים ביום עד שזה נסגר', procs: [],
    instances(env) {
      if (!isBusinessDay(env.now)) return [];
      // The slot `now` is in: the last of today's hours that passed (only inside the sending hours).
      const slot = NAG_AT.map((t) => ({ t, at: atIL(env.now, t) })).filter((x) => x.at <= env.now && inSendHours(x.at)).at(-1);
      if (!slot) return [];
      const by = new Map();
      const held = heldAt(env, slot);
      // What became late before this hour (its own "באיחור" ring was the first word on it), and
      // was already this person's at this hour.
      for (const x of lateOf(env)) {
        if (!(x.lateAt < slot.at) || (x.snooze && x.snooze > env.now) || (x.rung && dayKeyIL(x.lateAt) === dayKeyIL(env.now))) continue;
        for (const p of x.holders) if (held.get(lateKey(x))?.has(p)) (by.get(p) || by.set(p, []).get(p)).push(x);
      }
      return [...by].filter(([p]) => REMINDER_PEOPLE.has(p)).map(([p, items]) => ({ id: p, cid: null, who: p, items, slot, url: LATE_URL, anchors: { event: slot.at } }));
    },
    steps: (i, env) => [{
      id: `d${dayKeyIL(env.now)}.${i.slot.t.replace(':', '')}`, to: i.who, level: 'ring', noFold: true, overdue: true,
      // Several: the "באיחור" tab of "המשימות שלי", which lists exactly these (section 50).
      url: () => (i.items.length === 1 ? lateUrl(i.items[0]) : LATE_URL),
      title: () => (i.items.length === 1 ? `עדיין באיחור: ${i.items[0].name} · ${i.items[0].what}` : `${i.items.length} דברים באיחור אצלך`),
      body: () => (i.items.length === 1
        ? `באיחור ${lateWords(i.items[0].dueAt, env.now)}. מסמנים ב״המשימות שלי״; ${NAG_WORDS}.`
        : [...listed(i.items.map((x) => lateLine(x, env))), `מסמנים ב״המשימות שלי״; ${NAG_WORDS}.`].join('\n')),
    }],
  },
];
RULES.push(...LADDER_RULES);
for (const r of LADDER_RULES) RULE_BY_ID.set(r.id, r);

// ── Ofir's fast ladder (protocol v9, the owner's decision of 10.10.2026; docs/ops.md, section 57) ──
// One self-contained block. The graphics Ilai handed over (the first 9: process 7; the
// rest: 23; and each check after a round of fixes) and the editor's assignment once the
// shoot day is closed (22א) are Ofir's alone. The cases, their moments and the window
// are one answer (app/fast-ladder.js); the numbers are FAST_LADDER in app/protocol.js.
//   fast.now       T0, the work reached him: a ring, and `minutes` to do it.
//   fast.late      T0 + minutes, not done: a second ring, worded as lateness; `more` minutes.
//   fast.lior      T0 + minutes + more, not done: the manager is told that Ofir is late.
//                  While Lior is on a shoot day (decision 8) his rings are held for the
//                  summary after it, and Ofir, who takes his exceptions then, is the one
//                  this is about: so it goes to the owners at that moment instead, and
//                  Lior hears after the shoot only if it is still open then.
//   fast.again.N   from then on, every `every` minutes: Ofir again, until he approves,
//                  returns it for fixes or assigns. One step at a time, the slot `now`
//                  falls in; its id names the slot, so each goes out once and a slot the
//                  engine missed is not sent late.
// The window is the ladder's own (`ownHours`: working days until 21:00, and until the
// office closes on erev chag): every moment above is counted in it, and outside it no
// step exists, so nothing rings at night, on a weekend or on a holiday. Not folded into
// the 08:30 digest (`noFold`), not held for a burst.
// This ladder replaces the ladder of a late item for these cases (`fast` in
// app/late-chain.js: no "באיחור" at +15 minutes, no 09:00 / 14:00 reminder, no manager
// after a business day, no note of the rule `late`), and the rules `assign`,
// `autoAssigned` and the step `graphicsRest.ofir` that were here before it.
// Not for a client in landing, imported history, or work that waited from before a
// client's activation (app/fast-ladder.js).
const clockOf = (d) => clock(d);
const FAST_WORDS = {
  review: {
    now: (i) => (i.f.round > 1 ? `התיקונים מוכנים לבדיקה (סבב ${i.f.round - 1}): ${i.f.what} · ${i.name}` : `${i.f.what} ${i.f.qa === 'graphics' ? 'מוכנה' : 'מוכנות'} לבדיקה: ${i.name}`),
    nowBody: (i) => `${i.f.spec.minutes} דקות לעבור עליהן ולאשר (או להחזיר לעילאי לתיקון), עד ${clockOf(i.f.dueAt)}.`,
    late: (i) => `באיחור: לעבור על הגרפיקות של ${i.name} ולאשר — עוד ${i.f.spec.more} דקות`,
    told: (i) => `אופיר באיחור בבדיקת הגרפיקות: ${i.name}`,
    again: (i) => `עדיין באיחור: לעבור על הגרפיקות של ${i.name} ולאשר`,
    until: 'שיאשר או יחזיר לתיקון',
  },
};
const fastWhat = (i) => `${i.f.what}${i.f.round > 1 ? ` (בדיקה ${i.f.round}, אחרי תיקון)` : ''}`;
export const FAST_AGAIN_MAX = 3;
const FAST_RULE = {
  id: 'fast', event: 'הסולם המהיר של אופיר: בדיקת הגרפיקות (7, 23)', procs: ['p07', 'p23'],
  instances(env) {
    return fastCases({ clients: env.clients, checksOf: env.checksOf, stateOf: env.stateOf, meetings: env.ofirMeetings || [] }).map((f) => {
      const i = procCase(env, f.client, f.state);
      const at = ladderAt(f, env.now);
      // The telling of the manager is not lost to a tick that was missed the evening before.
      const today = atIL(env.now, FAST_LADDER.window.from);
      return { ...i, id: `${f.procId}@${f.t0.toISOString()}`, f, at, url: f.url, anchors: { event: f.startAt, due: f.dueAt, tell: f.tellAt < today && today <= env.now ? today : f.tellAt, again: at.slot?.at || null } };
    });
  },
  steps: (i, env) => {
    const w = FAST_WORDS[i.f.kind];
    // v17: Ofir's check of the graphics is Anna's and Nadia's (app/owners-v17.js).
    const who = ownersV17() ? doerOf(`${baseId(i.f.procId)}.ofir`, FAST_LADDER.who, i.ctx) : FAST_LADDER.who;
    const base = { level: 'ring', exempt: 'clock', ownHours: true, noFold: true, when: () => fastOpen(env.now) };
    const waited = `${fastWaited(i.f, env.now)} דקות`;
    return [
      // The work reached him while he sits in a characterization meeting (v10): the ring
      // goes out all the same, and says that the minutes start when the meeting ends.
      { ...base, id: 'now', to: who, title: () => w.now(i), body: () => (pauseNow(i.f.pauses, i.f.startAt) ? `הספירה ממתינה לסוף פגישת האפיון: ${i.f.spec.minutes} דקות מרגע ״האפיון הסתיים״ (לכל המאוחר עד ${clockOf(i.f.dueAt)}).` : w.nowBody(i)) },
      { ...base, id: 'late', from: 'due', to: who, overdue: true, title: () => w.late(i), body: () => `${fastWhat(i)}. היעד היה ${clockOf(i.f.dueAt)}. אם זה לא נסגר עד ${clockOf(i.f.tellAt)}, ${personName(FAST_LADDER.manager)} מקבל הודעה.` },
      {
        ...base, id: FAST_LADDER.manager, from: 'tell', overdue: true,
        to: () => (env.liorShoot?.active && FAST_LADDER.manager === 'lior' ? OWNER : FAST_LADDER.manager),
        title: () => w.told(i), body: () => `${fastWhat(i)} · מחכה מ־${whenText(i.f.t0, env.now)} (${waited}). אופיר מקבל תזכורת כל ${i.f.spec.every} דקות עד ${w.until}.`,
      },
      // At most 3 repeats (5.11.2026, section 100: one reached 71 live).
      ...(i.at.slot?.n && i.at.slot.n <= FAST_AGAIN_MAX ? [{
        ...base, id: `again.${i.at.slot.n}`, from: 'again', to: who, overdue: true,
        title: () => w.again(i), body: () => `${fastWhat(i)} · מחכה ${waited}. ${personName(FAST_LADDER.manager)} עודכן. תזכורת כל ${i.f.spec.every} דקות עד ${w.until}.`,
      }] : []),
    ];
  },
};
RULES.push(FAST_RULE);
RULE_BY_ID.set(FAST_RULE.id, FAST_RULE);

// ── Protocol v10: the gaps the audit of the written protocols found (the owner's approval of 10.10.2026; docs/ops.md, section 58) ──
// One self-contained block (its imports included).
//   clientWaitsLine  an approval that still waits on the client (app/client-waits.js), from the day
//                    after the sending: one line in Irit's morning digest, every working day.
//   clientWaits      and ONE ring a day at 10:00 with every client that still waits (several: one
//                    grouped message). Until the client approves or asks for a fix. It is Irit's
//                    reminder, not a lateness: no `overdue`, nothing to the managers or the owners.
//   contractEnd      a contract's end date arrived and the client is still "active" (app/contract-end.js):
//                    Lior rings once that morning; his card has the two actions. Nothing changes by itself.
//   finalCheck       29ב, Ilai's final check: he rings when it opens (the Gantt was sent to the client);
//                    when he marks "העבודה שלי על הלקוח הושלמה" Irit hears. Past its deadline it is a late
//                    item like any other (`lateOwn`, `lateNag`, `late`).
import { waitingApprovals, waitLine, waitDays, CLIENT_WAITS } from './client-waits.js';
import { contractsEnded, CONTRACT_END } from './contract-end.js';
const waitsOf = (env) => (env.clientWaits ||= waitingApprovals({ clients: env.clients, checksOf: env.checksOf, stateOf: env.stateOf, tasks: [...env.tasks, ...(env.doneTasks || [])], now: env.now }).filter((x) => x.days >= 1));
// The day itself when the office works on it; otherwise the first working day after it
// (a contract that ends on a Saturday or a holiday is asked about on the next morning, at the same hour).
const firstBusinessDay = (d) => { let x = atTimeIL(d, 12); while (!isBusinessDay(x)) x = addDaysIL(x, 1); return x; };
const dayMonth = (d) => { const p = partsIL(d); return `${p.day}.${p.month}`; };
const V10_RULES = [
  {
    id: 'clientWaitsLine', event: 'הלקוח עוד לא אישר: שורה בתקציר הבוקר של עירית (7, 23, 26)', procs: ['p07', 'p23', 'p26'],
    instances: (env) => (isBusinessDay(env.now) ? waitsOf(env).map((x) => ({ id: `${x.procId}@${x.sentAt.toISOString()}`, cid: x.cid, client: x.client, name: x.name, x, url: clientUrl(x.cid, x.procId), anchors: {} })) : []),
    steps: (i, env) => [{ id: `d${dayKeyIL(env.now)}`, from: 'today', at: CLIENT_WAITS.lineAt, to: CLIENT_WAITS.who, level: 'digest', title: () => waitLine(i.x), body: () => '' }],
  },
  {
    id: 'clientWaits', event: 'הלקוח עוד לא אישר: צלצול אחד ביום לעירית, עם כל הלקוחות שמחכים', procs: ['p07', 'p23', 'p26'],
    instances(env) {
      if (!isBusinessDay(env.now)) return [];
      const items = waitsOf(env);
      return items.length ? [{ id: CLIENT_WAITS.who, cid: null, who: CLIENT_WAITS.who, items, url: MINE_URL, anchors: {} }] : [];
    },
    steps: (i, env) => [{
      id: `d${dayKeyIL(env.now)}`, from: 'today', at: CLIENT_WAITS.ringAt, to: i.who, level: 'ring', noFold: true,
      url: () => (i.items.length === 1 ? clientUrl(i.items[0].cid, i.items[0].procId) : MINE_URL),
      title: () => (i.items.length === 1 ? waitLine(i.items[0]) : `${i.items.length} לקוחות עוד לא אישרו`),
      body: () => (i.items.length === 1
        ? `נשלח ${whenText(i.items[0].sentAt, env.now)}. להתקשר ללקוח. תזכורת בכל בוקר עד שהוא מאשר או מבקש תיקון.`
        : [...listed(i.items.map((x) => `${x.name} · ${x.what} · מחכה ${waitDays(x.days)}`), CLIENT_WAITS.listMax), 'להתקשר ללקוחות. תזכורת בכל בוקר עד שהם מאשרים או מבקשים תיקון.'].join('\n')),
    }],
  },
  {
    id: 'contractEnd', event: 'החוזה הסתיים והלקוח עדיין פעיל (34, 35)', procs: ['p34', 'p35'],
    instances: (env) => contractsEnded(env.clients, env.now).map((x) => ({
      id: `end@${x.endKey}`, cid: x.cid, client: x.client, name: x.name, x, url: MINE_URL, anchors: { event: atIL(firstBusinessDay(x.endAt), CONTRACT_END.ringAt) },
    })),
    steps: [{
      id: 'day', to: CONTRACT_END.who, level: 'ring',
      title: (i, env) => `החוזה של ${i.name} הסתיים ${dayKeyIL(env.now) === i.x.endKey ? 'היום' : `ב־${dayMonth(i.x.endAt)}`}: חידוש או סיום התקשרות?`,
      body: () => 'ב״המשימות שלי״: ״נרשם חידוש״ עם תאריך הסיום החדש, או ״סיום התקשרות״, שפותח את תהליך 35. הלקוח נשאר ״פעיל״ עד שבוחרים.',
    }],
  },
  {
    id: 'finalCheck', event: 'הבדיקה הסופית של עילאי (29ב)', procs: ['p29b'],
    instances(env) {
      return casesOf(env, 'p29b').flatMap((i) => {
        const out = [];
        const opened = i.finishedAt('p29');
        if (opened && !i.s.complete && !halted(i)) out.push({ ...i, id: i.proc.id, stage: 'open', url: MINE_URL, anchors: { event: nextSendMoment(opened), due: i.s.goalAt || i.s.dueAt } });
        const done = i.doneAt('p29b.done');
        if (done) out.push({ ...i, id: `${i.proc.id}.done`, stage: 'done', anchors: { event: nextSendMoment(done) } });
        return out;
      });
    },
    steps: [
      { id: 'open', to: 'ilai', level: 'ring', when: (i) => i.stage === 'open', title: (i) => `בדיקה סופית: ${i.name}`, body: (i, env) => `הגאנט נשלח ללקוח. 4 סעיפים, ואז ״העבודה שלי על הלקוח הושלמה״.${i.anchors.due ? ` יעד ${whenText(i.anchors.due, env.now)}.` : ''}` },
      { id: 'irit', to: 'irit', level: 'quiet', when: (i) => i.stage === 'done', title: (i) => `עילאי סיים את העבודה על ${i.name}`, body: (i) => `התזמון והגאנט נבדקו (4 סעיפים)${i.pre ? `, סבב ${i.pre.slice(1, -1)}` : ''}.` },
    ],
  },
];
RULES.push(...V10_RULES);
for (const r of V10_RULES) RULE_BY_ID.set(r.id, r);
export { LATE_LADDER };

// ── "ממתין ללקוח": a reminder every hour (the owner's decision of 21.10.2026) ──
// One self-contained block.
//   waitNag  a process marked "ממתין ללקוח" (the mark `pNN.wait`, app/protocol-logic.js
//     waitOf) rings the employee responsible for it EVERY HOUR while the wait lasts:
//     "<לקוח> עדיין ממתין ללקוח: <מה> · תזכיר/י ללקוח". The employee reminds the client;
//     nothing goes to the client. Only inside the sending hours (SEND_HOURS: Sunday–Thursday
//     08:30–19:00, erev chag until 13:00, never on a holiday), as every other ring. It stops
//     when the wait is cleared (or the process is done: a done process has no wait), and
//     a "לדחות עד…" holds it until that moment. The date "לבדוק שוב" of the wait does not
//     hold it (the owner: every hour, while it waits).
//     Who: whoever marked the wait, when that is an employee; otherwise (the owner marked
//     it, or the mark has no known writer) whoever took the process ("אני על זה"), else
//     its owners. One step at a time, the hourly slot `now` falls in (as the nag's repeat):
//     its id names the slot, so each slot goes out once and a slot the engine missed is
//     never sent late. On the day the wait was marked the slots run from that moment, so
//     the first ring is an hour after it; on a later day from 08:30. Like the nag, its
//     repeats are not counted in the owner's weekly rings and "התראות" shows only the latest.
export const WAIT_NAG = 'waitNag';
export const WAIT_NAG_EVERY = 60; // minutes
// The hourly slot of a wait marked at `since`, at `now` → { id, at, n } or null.
export function waitSlot(since, now) {
  const from0 = since ? new Date(since) : null;
  if (!from0 || Number.isNaN(+from0) || now < from0 || !inSendHours(now)) return null;
  const open = atIL(now, `${pad(Math.floor(SEND_HOURS.from / 60))}:${pad(SEND_HOURS.from % 60)}`);
  const sameDay = from0 > open;
  const from = sameDay ? from0 : open;
  const n = Math.floor((now - from) / (WAIT_NAG_EVERY * MIN));
  if (sameDay && n < 1) return null; // they just marked it: the first ring is an hour later
  return { id: `${dayKeyIL(now)}.${n}`, at: new Date(from.getTime() + n * WAIT_NAG_EVERY * MIN), n };
}
// Who is reminded of a wait (see above).
export function waitNagWho(i, env) {
  const setter = i.s.wait ? env.personOf?.(i.s.wait.by_email) : null;
  const ok = (p) => !!p && p !== OWNER && REMINDER_PEOPLE.has(p);
  if (ok(setter)) return [setter];
  if (i.s.claim && ok(i.s.claim.person)) return [i.s.claim.person];
  return answersFor(i.proc.owners).filter(ok);
}
const waitWhat = (i) => String(i.s.wait?.reason || '').replace(/\s+/g, ' ').trim() || i.proc.title;
RULES.push({
  id: WAIT_NAG, event: '״ממתין ללקוח״: תזכורת כל שעה לעובד/ת האחראי/ת, עד שההמתנה מוסרת', procs: [],
  instances(env) {
    if (!inSendHours(env.now)) return [];
    const out = [];
    for (const c of env.clients) {
      if (!liveClient(c) || c.landing === true) continue;
      for (const s of env.stateOf(c).states) {
        if (!s.wait || s.complete) continue;
        const i = procCase(env, c, s);
        if (i.snooze && i.snooze > env.now) continue;
        const slot = waitSlot(parseDate(s.wait.at), env.now);
        const who = slot ? waitNagWho(i, env) : [];
        if (who.length) out.push({ ...i, id: i.proc.id, who, slot, anchors: { event: slot.at } });
      }
    }
    return out;
  },
  steps: (i) => [{
    id: i.slot.id, to: () => i.who, level: 'ring', noFold: true,
    title: () => `${i.name} עדיין ממתין ללקוח: ${said(waitWhat(i), 90)} · תזכיר/י ללקוח`,
    body: (x, env) => [
      `תהליך ${i.proc.num} · ${i.proc.title}`,
      `ממתין מ־${whenText(parseDate(i.s.wait.at), env.now)}`,
      'תזכורת כל שעה בשעות העבודה, עד שמסירים את ״ממתין ללקוח״.',
    ].join(' · '),
  }],
});
RULE_BY_ID.set(WAIT_NAG, RULES.at(-1));

// ── A monthly shoot day (the owner's request of 28.10.2026) ──
// Some clients have a shoot day every month (the switch "יום צילום חודשי" in the client's
// details: deliverables.shoot_monthly, app/monthly-shoot.js). On the last business day of
// every Israel month (Sunday to Thursday, not a holiday: when the month ends on a Friday,
// a Saturday or a holiday, the working day before it), at 10:00, Irit gets one ring per
// such client: to set the next month's shoot day with them. Once per client and month (the
// case is `<client id>@<next month>`). A client that already has a shoot day (its own, or
// a round's) in the next month is skipped. Active and ending clients only, not in landing.
// It is a ring like any other, so it reaches the phone (the owner's rule of 7.10.2026).
// docs/ops.md, section 72.
import { isShootMonthly, onLastBusinessDay, nextMonthKey, monthName, hasShootIn } from './monthly-shoot.js';
export const MONTHLY_SHOOT = { id: 'monthlyShoot', follows: 'irit', at: '10:00' };
RULES.push({
  id: MONTHLY_SHOOT.id, event: 'לקוח עם יום צילום חודשי: לקבוע את יום הצילום של החודש הבא', procs: [],
  instances(env) {
    if (!onLastBusinessDay(env.now)) return [];
    const next = nextMonthKey(env.now);
    return env.clients
      .filter((c) => liveClient(c) && c.landing !== true && isShootMonthly(c) && !hasShootIn(c, next))
      .map((c) => ({ id: `${c.id}@${next}`, cid: c.id, client: c, name: clientLabel(c), next, url: clientUrl(c.id), anchors: { event: atIL(env.now, MONTHLY_SHOOT.at) } }));
  },
  steps: [{
    id: 'irit', to: MONTHLY_SHOOT.follows, level: 'ring',
    title: (i) => `לקבוע יום צילום חודשי: ${i.name}`,
    body: (i) => `ללקוח יש יום צילום כל חודש. לקבוע איתו את יום הצילום של ${monthName(i.next)}.`,
  }],
});
RULE_BY_ID.set(MONTHLY_SHOOT.id, RULES.at(-1));

// Protocol v13 (the owner's decision of 9.11.2026; app/shoot-plan.js nextShootDay): a package with
// several shoot days. On the 1st of the month after the last day that was set, Irit is rung once to
// set the next one ("יום צילום 2 מתוך 2"); its line stays in "המשימות שלי" until the day has a date.
export const SHOOT_NEXT = { id: 'shootNext', follows: 'irit', at: '09:30' };
RULES.push({
  id: SHOOT_NEXT.id, event: 'חבילה עם כמה ימי צילום: לקבוע את היום הבא', procs: [],
  instances(env) {
    return env.clients
      .filter((c) => liveClient(c) && c.landing !== true)
      .map((c) => ({ c, next: nextShootDay(c, env.now) }))
      .filter((x) => x.next)
      .map(({ c, next }) => ({
        id: `${c.id}@day${next.day}`, cid: c.id, client: c, name: clientLabel(c), next, url: `client.html?id=${encodeURIComponent(c.id)}#add-round`,
        anchors: { event: atIL(next.opensAt, SHOOT_NEXT.at) },
      }));
  },
  steps: [{
    id: 'irit', to: SHOOT_NEXT.follows, level: 'ring',
    title: (i) => `לקבוע ל${i.name} יום צילום ${i.next.day} מתוך ${i.next.total}`,
    body: () => 'היום הקודם כבר נקבע. לקבוע את הבא ולהזין בכרטיס הלקוח.',
  }],
});
RULE_BY_ID.set(SHOOT_NEXT.id, RULES.at(-1));

// ── Natali's makeup artist, Tal (the owner's request of 15.11.2026; docs/ops.md, section 133) ──
// One self-contained block (its import included). Two rules:
//   makeupSet     Tal hears of every shoot day WITH NATALI (shoot_type 'natali' only, not the other
//     stars' days): set, moved (its first shoot's time), or taken off; the date and the hour of the
//     shoot. As the photographer's `shootSet` (section 40, rule 2), but one case per DAY: several
//     clients on one date are one visit at Natali's home (app/makeup-logic.js). The engine keeps no
//     state: what she was last told is this rule's own rows of the log (`env.shootTold`; the
//     reminders function loads the rows of `shootSet` and `makeupSet`). A day up to two days ahead
//     is told at any hour (`ownHours`); later ones within the sending hours, as for the photographer.
//   makeupAnswer  every answer of hers reaches Lior at once (the owner, 15.11.2026): "מאשרת" with the
//     hour she typed, a changed hour, "לא יכולה" (a ring: he arranges another makeup artist; the item
//     stays open), and "מאשרת" after "לא יכולה". One case per answer row (public.makeup_answers,
//     `env.makeupAnswers`), so each is told once. The same hours as `makeupSet`; on his shoot day
//     it goes to Ofir (`exception`, decision 8), as any exception of his.
import { MAKEUP_PERSON, MAKEUP_SCREEN, nataliDays, answersOfDay, answerNews, hourText as makeupHour, dayWords } from './makeup-logic.js';
export const MAKEUP_SET = 'makeupSet';
export const MAKEUP_ANSWER = 'makeupAnswer';
const MAKEUP_TOLD = /^makeupSet:-:((\d{4}-\d{2}-\d{2})@(.+?)(?:#\d+)?):(set|changed|cancelled)@([a-z]+)$/;
// What one of makeupSet's log rows told, read from its key: the day and its shoot time then.
export function makeupToldOf(row) {
  const m = MAKEUP_TOLD.exec(String(row?.key || ''));
  const at = m && new Date(m[3]);
  if (!m || Number.isNaN(+at)) return null;
  return { id: Number(row.id) || 0, case: m[1], day: m[2], at, step: m[4], person: m[5] };
}
const makeupName = () => PEOPLE[MAKEUP_PERSON]?.name || 'המאפרת';
const MAKEUP_SET_RULE = {
  id: MAKEUP_SET, event: 'יום צילום עם נטלי נקבע, זז או בוטל: למאפרת', procs: [],
  instances(env) {
    const who = MAKEUP_PERSON;
    if (!env.hasStaff(who)) return [];
    const soon = (d) => daysBetweenIL(env.now, d) <= 2;
    const told = (env.shootTold || []).map(makeupToldOf).filter((t) => t && t.person === who).sort((a, b) => a.id - b.id);
    const last = new Map(told.map((t) => [t.day, t]));
    const before = (t) => told.filter((x) => x.day === t.day && x.id < t.id && x.step !== 'cancelled').at(-1) || null;
    const out = [];
    const seen = new Set();
    for (const d of nataliDays(env.clients, { after: env.now })) {
      seen.add(d.day);
      const L = last.get(d.day);
      const inst = { cid: null, who, day: d, at: d.shootAt, url: MAKEUP_SCREEN, anchors: { event: env.now } };
      if (L && L.step !== 'cancelled' && +L.at === +d.shootAt) {
        out.push({ ...inst, id: L.case, step: L.step, from: L.step === 'changed' ? before(L)?.at || null : null, soon: soon(d.shootAt) });
        continue;
      }
      const moved = !!L && L.step !== 'cancelled' && L.at > env.now;
      out.push({
        ...inst, id: `${d.day}@${d.shootAt.toISOString()}${L ? `#${L.id}` : ''}`, step: moved ? 'changed' : 'set',
        from: moved ? L.at : null, soon: soon(d.shootAt) || (moved && soon(L.at)),
      });
    }
    for (const [day, L] of last) {
      if (seen.has(day) || L.at <= env.now) continue;
      out.push({
        cid: null, who, day: null, at: L.at, url: MAKEUP_SCREEN, step: 'cancelled', soon: soon(L.at),
        id: L.step === 'cancelled' ? L.case : `${day}@${L.at.toISOString()}#${L.id}`, anchors: { event: env.now },
      });
    }
    return out;
  },
  steps: (i) => [{
    id: i.step, to: i.who, level: 'ring', exempt: 'shoot', ownHours: i.soon,
    title: () => {
      const when = `${dayWords(i.at)} ${makeupHour(i.at)}`;
      if (i.step === 'cancelled') return `יום הצילום עם נטלי בוטל: ${when}`;
      if (i.step === 'changed') return `יום הצילום עם נטלי זז: ${when}`;
      return `נקבע יום צילום עם נטלי: ${when}`;
    },
    body: () => {
      if (i.step === 'cancelled') return 'לא צריך להגיע ביום הזה.';
      return [
        `הצילום ב־${makeupHour(i.at)}.`,
        i.step === 'changed' && i.from ? `במקום ${dayWords(i.from)} ${makeupHour(i.from)}.` : null,
        i.step === 'changed' ? 'לאשר שוב באפליקציה ולכתוב באיזו שעה את מגיעה לנטלי.' : 'לאשר באפליקציה ולכתוב באיזו שעה את מגיעה לנטלי.',
      ].filter(Boolean).join(' ');
    },
  }],
};
const MAKEUP_ANSWER_RULE = {
  id: MAKEUP_ANSWER, event: 'המאפרת של נטלי ענתה: מאשרת (עם שעה), שינתה שעה, או לא יכולה', procs: [],
  instances(env) {
    const out = [];
    for (const d of nataliDays(env.clients, { after: env.now })) {
      const rows = answersOfDay(d, env.makeupAnswers).filter((r) => ['yes', 'no'].includes(r.answer) && !Number.isNaN(+new Date(r.at)));
      rows.forEach((r, n) => {
        // An answer given for another shoot time (the day moved since) is no news any more.
        if (+new Date(r.shoot_at) !== +d.shootAt) return;
        const news = answerNews(d, r, rows[n - 1] || null, makeupName());
        out.push({ id: `${d.day}#${r.id}`, cid: null, day: d, news, url: 'prep.html', soon: daysBetweenIL(env.now, d.shootAt) <= 2, anchors: { event: new Date(r.at) } });
      });
    }
    return out;
  },
  steps: (i) => [{
    id: i.news.kind, to: 'lior', ...(i.news.kind === 'no' ? { level: 'ring' } : { level: 'quiet' }), exempt: 'urgent', exception: true, ownHours: i.soon,
    title: () => i.news.title, body: () => i.news.body,
  }],
};
RULES.push(MAKEUP_SET_RULE, MAKEUP_ANSWER_RULE);
RULE_BY_ID.set(MAKEUP_SET, MAKEUP_SET_RULE);
RULE_BY_ID.set(MAKEUP_ANSWER, MAKEUP_ANSWER_RULE);

// ── "איזו תיקייה בדרייב" (the owner, 19.11.2026; docs/ops.md, section 143) ──
// The drive-link function found folders that could be a client's but is not sure which (or whether):
// Irit and the owners hear of it once per client and set of folders (the case is `<client>@<the
// folders' ids>`, so a new set is a new case), and Irit picks one in the card. Not when the card got a
// Drive link meanwhile. A ring like any other, so it reaches the phone (the owner's rule of 7.10.2026).
import { askWords as driveAskWords } from './drive-autolink-logic.js';
export const DRIVE_ASK = { id: 'driveAsk', follows: 'irit' };
RULES.push({
  id: DRIVE_ASK.id, event: 'תיקייה בדרייב שהמערכת לא בטוחה בה: לבחור בכרטיס הלקוח', procs: [],
  instances(env) {
    const out = [];
    for (const s of env.driveAsks || []) {
      const c = env.clientById.get(s.client_id);
      const candidates = Array.isArray(s.candidates) ? s.candidates : [];
      if (!c || String(c.links?.drive || '').trim() || !candidates.length || !s.ask_key) continue;
      out.push({
        id: `${c.id}@${s.ask_key}`, cid: c.id, client: c, name: clientLabel(c), candidates,
        url: `client.html?id=${encodeURIComponent(c.id)}#drive-pick`, anchors: { event: parseDate(s.updated_at) || env.now },
      });
    }
    return out;
  },
  steps: [{
    id: 'ask', to: () => [DRIVE_ASK.follows, OWNER], level: 'ring',
    title: (i) => driveAskWords(i.name, i.candidates).title,
    body: (i) => driveAskWords(i.name, i.candidates).body,
  }],
});
RULE_BY_ID.set(DRIVE_ASK.id, RULES.at(-1));

// ── The contents of each month against the contract (the owner and Irit, 22.11.2026; docs/ops.md,
// section 145; app/content-month-logic.js). From what Metricool shows went up or is scheduled
// (public.content_months, loaded by the reminders function as env.contentMonths; null: not loaded
// or not there yet, and then nothing is told):
//   contentAhead     from the 20th: next month is scheduled below its target → Ilai and Irit;
//   contentMonthEnd  in the first week: last month went up below its target → Ilai, Irit, Ofir, Lior;
//   contentNoBrand   a client with contents and no Metricool brand, 45 days after the deal → Ilai and Irit, once;
//   contentSummary   the first business day of the month, 09:00: the month's table, short first → the four.
// A case exists only on a business day of its window and holds the month in its key: once a month.
// The per-client notes are `batch`: one push with all of them, never one per client.
import {
  byClient as contentByClient, monthOfClient, monthTable, aheadDue, monthEndDue, summaryDue, noBrand as noContentBrand,
  syncTrusted, alertsStarted, aheadWords, monthEndWords, noBrandWords, summaryWords, AHEAD_TO, MONTH_END_TO, NO_BRAND_TO, SUMMARY_TO, ALERT_AT,
} from './content-month-logic.js';
export const CONTENT_RULES = { ahead: 'contentAhead', monthEnd: 'contentMonthEnd', noBrand: 'contentNoBrand', summary: 'contentSummary' };
const contentMap = (env) => (env.contentMonths ? (env._contentMap ||= contentByClient(env.contentMonths)) : null);
const syncOf = (env, id) => (env._ganttSync ||= new Map((env.ganttSync || []).map((s) => [s.client_id, s]))).get(id);
const cardContent = (c) => `client.html?id=${encodeURIComponent(c.id)}#content-months`;
function contentCases(env, due, test) {
  const map = contentMap(env);
  if (!map || !due) return [];
  const out = [];
  for (const c of env.clients) {
    const m = monthOfClient(c, map.get(c.id), due.key, env.now);
    if (!m || !test(c, m)) continue;
    out.push({ id: `${due.key}`, cid: c.id, client: c, m, url: cardContent(c), anchors: { event: due.at } });
  }
  return out;
}
RULES.push({
  id: CONTENT_RULES.ahead, event: 'חסרים תכנים בתזמון של החודש הבא, מול החוזה', procs: [],
  // Only a client whose last sync read its whole listing: "scheduled" is known.
  instances: (env) => contentCases(env, aheadDue(env.now), (c, m) => !!c.metricool_blog_id && syncTrusted(syncOf(env, c.id)) && m.planned < m.target),
  steps: [{ id: 'ahead', to: AHEAD_TO, level: 'ring', batch: true, title: (i) => aheadWords(i.client, i.m).title, body: (i) => aheadWords(i.client, i.m).body }],
});
RULE_BY_ID.set(CONTENT_RULES.ahead, RULES.at(-1));
RULES.push({
  id: CONTENT_RULES.monthEnd, event: 'בחודש שעבר עלו פחות תכנים ממה שמגיע לפי החוזה', procs: [],
  instances: (env) => contentCases(env, monthEndDue(env.now), (c, m) => !!c.metricool_blog_id && m.posted < m.target),
  steps: [{ id: 'end', to: MONTH_END_TO, level: 'ring', batch: true, title: (i) => monthEndWords(i.client, i.m).title, body: (i) => monthEndWords(i.client, i.m).body }],
});
RULE_BY_ID.set(CONTENT_RULES.monthEnd, RULES.at(-1));
RULES.push({
  id: CONTENT_RULES.noBrand, event: 'לקוח עם תכנים בחוזה שלא מחובר למותג ב־Metricool', procs: [],
  instances(env) {
    if (!env.contentMonths || !alertsStarted(env.now) || !isBusinessDay(env.now)) return [];
    const event = atIL(env.now, ALERT_AT);
    return env.clients.filter((c) => noContentBrand(c, env.now))
      .map((c) => ({ id: 'nobrand', cid: c.id, client: c, url: `gantt.html?id=${encodeURIComponent(c.id)}`, anchors: { event } }));
  },
  steps: [{ id: 'brand', to: NO_BRAND_TO, level: 'ring', batch: true, title: (i) => noBrandWords(i.client).title, body: (i) => noBrandWords(i.client).body }],
});
RULE_BY_ID.set(CONTENT_RULES.noBrand, RULES.at(-1));
RULES.push({
  id: CONTENT_RULES.summary, event: 'סיכום החודש: מה מתוזמן לכל לקוח מול החוזה', procs: [],
  instances(env) {
    const map = contentMap(env);
    const due = summaryDue(env.now);
    if (!map || !due) return [];
    const rows = monthTable(env.clients, map, due.key, env.now);
    if (!rows.length) return [];
    return [{ id: `summary.${due.key}`, cid: null, rows, key: due.key, url: 'owner.html#content', anchors: { event: due.at } }];
  },
  steps: [
    { id: 'ilai', to: ['ilai'], level: 'ring', noFold: true, url: () => 'year.html#content', title: (i) => summaryWords(i.rows, i.key).title, body: (i) => summaryWords(i.rows, i.key).body },
    { id: 'office', to: SUMMARY_TO.filter((p) => p !== 'ilai'), level: 'ring', noFold: true, title: (i) => summaryWords(i.rows, i.key).title, body: (i) => summaryWords(i.rows, i.key).body },
  ],
});
RULE_BY_ID.set(CONTENT_RULES.summary, RULES.at(-1));

// ── The shoot day set from the Google calendar by itself (the owner, 30.12.2026; docs/ops.md, section 165) ──
// The calendar function writes a row in public.calendar_shoot_auto for each change it made
// (app/shoot-from-calendar.js autoShootPlan, migration 20270103120200_calendar_shoot_auto.sql), and
// one with `held` when a reading wanted more changes than allowed and changed nothing. The reminders
// function loads those of the last two days as env.calendarShootAuto. Irit hears of each change once
// ("יום הצילום של X עודכן לפי היומן: 15.10 ← 13.10"; "נקבע לפי היומן" for a first date), like the
// other date changes; the photographer's own message (shootSet above) follows from the new date by
// itself, once. A held reading: Irit and the owner, once, to check the calendar.
import { dayWords as calDay, AUTO_CAP as CAL_AUTO_CAP } from './shoot-from-calendar.js';
export const CAL_SHOOT_RULES = { auto: 'calShootAuto', held: 'calShootHeld' };
const calDayOf = (v) => (parseDate(v) ? calDay(dayKeyIL(parseDate(v))) : '');
RULES.push({
  id: CAL_SHOOT_RULES.auto, event: 'יום הצילום עודכן לפי היומן: לעירית', procs: ['p11'],
  instances(env) {
    return (env.calendarShootAuto || []).filter((r) => r && !r.held && r.client_id && env.clientById.has(r.client_id) && parseDate(r.at) && env.now - parseDate(r.at) < 2 * 864e5)
      .map((r) => {
        const c = env.clientById.get(r.client_id);
        return { id: `cal${r.id}`, cid: c.id, client: c, name: clientLabel(c), from: r.old_value || null, to: r.new_value, noType: !c.shoot_type, url: clientUrl(c.id), anchors: { event: parseDate(r.at) } };
      });
  },
  steps: (i) => [{
    id: 'now', to: ['irit'], level: 'ring',
    title: () => (i.from ? `יום הצילום של ${i.name} עודכן לפי היומן: ${calDayOf(i.from)} ← ${calDayOf(i.to)}` : `יום הצילום של ${i.name} נקבע לפי היומן: ${calDayOf(i.to)}`),
    body: () => [i.from ? 'היומן קובע: התאריך בכרטיס עודכן לבד.' : 'היומן קובע: התאריך נכנס לכרטיס לבד.', i.noType ? 'חסר סוג יום הצילום: לבחור בכרטיס.' : null].filter(Boolean).join(' '),
  }],
});
RULE_BY_ID.set(CAL_SHOOT_RULES.auto, RULES.at(-1));
RULES.push({
  id: CAL_SHOOT_RULES.held, event: 'עדכון ימי הצילום מהיומן נעצר: לבדוק', procs: [],
  instances(env) {
    return (env.calendarShootAuto || []).filter((r) => r && r.held && parseDate(r.at) && env.now - parseDate(r.at) < 864e5)
      .slice(-1).map((r) => ({ id: `held${dayKeyIL(parseDate(r.at))}`, cid: null, count: r.held, url: 'calendar.html', anchors: { event: parseDate(r.at) } }));
  },
  steps: (i) => [{
    id: 'now', to: ['irit', OWNER], level: 'ring',
    title: () => `ימי הצילום מהיומן לא עודכנו: ${i.count} שינויים בבת אחת`,
    body: () => `ביומן נמצאו ${i.count} שינויים של ימי צילום בקריאה אחת (המותר: עד ${CAL_AUTO_CAP}). כדי לא לשבש, שום תאריך לא שונה. לבדוק את היומן ב־Google, ואחר כך הכול ימשיך לבד.`,
  }],
});
RULE_BY_ID.set(CAL_SHOOT_RULES.held, RULES.at(-1));

// ── Hand-offs with no message of their own (the owner, 30.12.2026; docs/ops.md, section 166) ──
// When a step closes, the owner of the next one hears it. Almost every hand-off of the protocol already
// has its own ring (app/handoffs.js and the rules above: the accesses, the graphics, the editor, the
// videos…); these are the ones that had none. Each: `ready(i, env)` says that `from` is closed for `to`'s
// case (`to` open and started); `key(i)` names the moment, so the message goes once per moment (a shoot day
// that moves is a new one). It is a line of the 08:30 morning message ('digest'), not a push of its own:
// the owner wants one morning message, not a message per change.
// (A shoot day closes 11 by its date alone, and the system has no "set at" of a date: the moment is the
// minute the engine sees it, as the photographer's `shootSet` below does.)
export const HAND_NEXT = [
  {
    // "פקודה להתחיל תסריטים": the shoot day was set (11), the scripts (12) can be written for it.
    id: 'handScripts', from: 'p11', to: 'p12', event: 'יום צילום נקבע: לכתוב תסריטים (11→12)',
    ready: (i, env) => !!i.same('p11')?.complete && !!shootAt(i) && shootAt(i) > env.now,
    key: (i) => shootAt(i).toISOString(),
    title: (i) => `נקבע יום צילום: ${i.name}`,
    body: (i, env) => `${whenText(shootAt(i), env.now)}. אפשר להתחיל לכתוב את התסריטים.`,
  },
];
for (const hn of HAND_NEXT) {
  const rule = {
    id: hn.id, event: hn.event, procs: [hn.to],
    instances(env) {
      return casesOf(env, hn.to, (i) => !halted(i) && !!i.s.startAt && hn.ready(i, env))
        .map((i) => ({ ...i, id: `${i.proc.id}@${hn.key(i)}`, anchors: { event: env.now } }));
    },
    steps: [{ id: 'next', to: (i) => answersFor(i.proc.owners), level: 'digest', title: hn.title, body: hn.body }],
  };
  RULES.push(rule);
  RULE_BY_ID.set(rule.id, rule);
}
