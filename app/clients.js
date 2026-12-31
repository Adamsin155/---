// Clients list, "my work" across clients, the daily control view (protocol
// processes 32 and 33) and the performance report.
import {
  PEOPLE, STAFF_PEOPLE, EDITORS, PHASES, PROCESSES, CLIENT_STATUS, OFFICE_REVIEWS, REVIEW_TOPICS,
  STATUS_FIELDS, BRIEF_REQUIRED, STATIONS, DELIVERABLES, PASS_OWNER, editorsOf, characterizerOf, CHARACTERIZERS, isSilent, isSales,
} from './protocol.js';
import { passDue } from './pass-logic.js';
import {
  clientState, openItemsFor, byUrgency, bucketOf, CLAIM, WAIT, waitNote, bulkEligible, isResolved,
  isBusinessDay, businessDaysBetween, addBusinessDays, weekKey, roundsOf, parseDate,
  upcomingFor, involves, WAITED, waitOf, parseWaitNote, endWaitNote, IMPORT_NOTE, ANSWERED, clientLabel,
  inLanding, workFloor,
} from './protocol-logic.js';
import { clocksFor, clockTime } from './clocks.js';
import { loadIntake } from './landing-data.js';
import { intakeFor, intakeLeft, quietWork, landingBoard } from './landing-logic.js';
import { glide } from './shell.js'; // a filter chosen: the rows that stay glide to their place
import { renderNowBar, updateNowBar, clockRows, ranOutText } from './now-bar.js';
import {
  loadClients, loadChecks, loadTasks, setCheck, clearCheck, setChecksBulk, clearChecksBulk, setTaskDone, createClient,
  signedQuotes, loadDirectory, loadReviews, markReview, loadAllLog, loadLogBrief, addTask,
  loadStatusNotes, saveStatusNote, setTaskStarted, updateClient,
} from './protocol-data.js';
import {
  $, fill, h, toast, errorText, personChip, peopleChips, formatWhen, formatDay, leafOf, leafFar, statusBadge, progressBar, capList,
  KEEP_BOOT, mountSession, store, visitStore, directory, who, lateBy, formatStamp, loadQuoteNumbers, briefDetails, taskBadge,
  isUrgentTask, isEscalation, TASK_SOURCES, viewerOf, VIEWER_UNKNOWN, CLIENT_PROCS, officeMinutes, endWaitText,
} from './protocol-ui.js';
import { whatsappLink } from './quote-doc.js';
import { warm, taken, onFresh } from './supa.js';
import { pacer } from './turns.js';
import { TZ, partsIL, dayKeyIL, dayFromKeyIL, endOfDayIL, weekdayIL, addDaysIL, atTimeIL, dateIL, inputValueIL, fromInputIL } from './tz.js';
import { PACKAGES } from './catalog.js';
import { PACKAGE_OPTIONS, packageName, shootTypeOf, dealDeliverables, importKeys, openedBySigning } from './client-open.js';
import { canManageTeam, canAdminTeam } from './team-rules.js';
import { canSendMessages, stationTitle } from './messages-logic.js';
import { offerHandoff, dropHandoff } from './handoff-ui.js';
import { canSeeAllClients, canSeeOwnerScreen, seesWholeTeam, closedProcesses, teamRows, EDITOR_CAP, historyKeys, withHistory } from './health.js';
import { loadDateChanges, loadLogFor, noteDateChange, loadAccessStatus } from './owner-data.js';
import { refreshQuestions } from './questions-ui.js';
import { mountPush, siteWorker, pushActive } from './push.js';
import { mountWhatsappCard } from './whatsapp.js';
import { mountConnect, openConnect, paintConnectLine } from './mine-connect.js';
import { mountCalendar } from './calendar-card.js';
// Stage 3, part 2 (the office's flows): Ilai's day in "המשימות שלי", the first screens of Ofir and Lior.
import { ilaiSection, coveredByCard } from './ilai-card.js';
import { accessPanel, watchAccess, isAccessCard } from './access-check-ui.js';
import { landingNow, officeLinks } from './office-ui.js';
import { hasProfiles, modeOf, isClientDesk } from './manager-rules.js';
import { ownersV17 } from './new-system.js';
import { doesWork, roleV17 } from './owners-v17.js';
import { profileOf, managerTabs, opensClients, writesChar, listsAllClients, landsOnTable, isMineHash, TABLE_HOME } from './shell-rules.js';
// The signed contract's file in "לקוח חדש" (27.10.2026); the upload itself (app/files-ui.js) loads only when one is chosen.
import { CONTRACT_KIND, CONTRACT_LABEL, MANUAL_CONTRACT_NOTE, contractFileProblem } from './contract-file.js';
import { folderItemOf, jobStage, workText, waitingText } from './qa-logic.js';
import { uploadStepOf } from './files-logic.js';
// 3.10.2026: Stav's deals waiting for a contract (the office), and Stav's own page.
import { mountDeals, refreshDeals } from './deal-ui.js';
import { mountApprovals } from './approvals-ui.js';
import { mountStaffTasks } from './staff-tasks-ui.js';
import { mountNotesCard } from './staff-notes-ui.js';
import { landingOf } from './deal-logic.js';
// A link to a part of this page (#mine, #control, a sign-in link) opens that part:
// nobody is sent to their first screen then.
const ARRIVED_WITH = location.hash;
import { intakeShortcut } from './intake-ui.js';
// Stage 5: the monthly cycle (a draft) in "המשימות שלי", and the way to the package year.
import { showMonths, worksCycle } from './month-ui.js';
import { renewalsDue } from './year-logic.js'; // Lior's renewals line (the owner, 20.10.2026)
// Irit's daily control (process 32): her eleven topics, each with what is open now.
import { controlTopics, unseenTopics, topicsRecord, recordText, topicLabel, ageText } from './control-topics.js';
import { loadDeals } from './deal-data.js';
import { fixTaskOf, fixNote, FIX_ITEM_LABEL, lateItems, countsLate, lateKey } from './late-chain.js';
// Lateness hidden (the owner, 30.12.2026): no "באיחור" tab, group, count, column or red; a passed deadline is "היום".
import { SHOW_LATE } from './late-view.js';
// The shared look (docs/ops.md, section 50): icon squares, the counted line, the empty state.
import { headIcon, sectionHead, emptyState, countedLine, dateLeaf, leafRow, cardMark, iconSquare } from './kit.js';
import { mountTabs } from './page-tabs.js';
import { canSeeDeals, canSeeQuoteList } from './manager-rules.js';
// Everything that waits for me on another page, as counted lines (docs/ops.md, section 46).
import { flowLines, flowNeeds, joinDecisions } from './mine-flow.js';
// Protocol v8 (docs/ops.md, section 49): a mark the system looks into before it is
// taken, the question of process 5, and the links Irit sends from her own list.
import { checkMark } from './mark-guards.js';
import { accessGapQuestion } from './access-logic.js';
import { canManageAccessLinks } from './access-data.js';
import { setShootLine } from './shoot-plan.js';
// "מי מצלם" (25.10.2026): with influencers, or Lior and one photographer.
import { choiceOf, soloOf, crewPatch, isChoice } from './shoot-crew.js';
import { loadFlowExtra } from './mine-flow-data.js';
import { setOfirMeetings, fastCaseOf, ladderAt, MEETING_WORDS } from './fast-ladder.js';
import { ofirMeetings } from './office-marks.js';
import { loadOfirMeetings } from './office-data.js';
// Protocol v10 (docs/ops.md, section 58): a fix the client asked for outside the status page,
// the question after the Zoom, and a contract that ended while the client is still active.
import { fixSpecOf, mayRecordFix, awaitsClient } from './fix-request.js';
import { openFixRequest, fixButton } from './fix-request-ui.js';
import { contractsEnded } from './contract-end.js';
import { contractCard } from './contract-end-ui.js';
// "ארכיון לקוחות" under the list (moved from owner.html, 30.12.2026; docs/ops.md, section 171).
import { mountArchive } from './archive-ui.js';

let clients = [];
let checks = {};
let tasks = [];
let reviews = null;         // office_reviews rows of the last 7 business days (null = not loaded)
let reviewsError = null;
let deals = null;           // Stav's deals, for the control's "חוזים" and "חתימות" (null: not this viewer's, or not loaded)
let statusNotes = null;     // client_status_notes of this week and the last (null = not loaded)
let statusError = null;
let lastLog = new Map();    // client id -> time of the latest history entry (last 3 weeks)
let quoteInfo = new Map();  // quote id -> { number, signed_at }, for clients opened automatically
let me = null;              // this user's person key (staff.person; null for the owner)
let scope = 'office';       // 'own': only my work and my clients; 'office': plus the office screens
let viewerError = null;     // the signed-in person could not be looked up
let minePerson = null;      // whose work the "my work" tab shows ('' = everyone; office only)
let view = 'mine';
// The owners, Irit, Ofir and Lior in their personal profile (app/manager-rules.js
// hasProfiles; app/shell-rules.js profileOf): "המשימות שלי" shows their own work only,
// and the performance waits in the manager profile; so does the office's daily review,
// except for Ofir and Irit, whose own process it is (managerTabs).
// In the manager profile the same list is the team's work, with the choice of whose, at
// its own address (#team), so that "המשימות שלי" (#mine) is always the personal profile.
let personal = false;
let managing = false;
function syncProfile() {
  const viewer = { me, scope, error: viewerError };
  const was = personal;
  const profile = profileOf(viewer, location.pathname, location.hash, location.search, modeOf(viewer));
  personal = profile === 'mine';
  managing = profile === 'manager';
  return was !== personal;
}
// "המשימות שלי" and its "באיחור" tab are one panel (the list alone, with the late items only).
const onMine = () => view === 'mine' || view === 'late';
// The view an address asks for, and the address of a view.
const viewOfHash = () => { const v = location.hash.slice(1); return v === 'team' || (!SHOW_LATE && v === 'late') ? 'mine' : v; };
const hashOfView = (v) => (v === 'mine' && managing ? 'team' : v);
// A tab of the manager profile is not offered in the personal one.
const managerTab = (t) => personal && managerTabs({ me, scope, error: viewerError }).includes(t);
// Omer, the clients' desk (9.12.2026; app/manager-rules.js CLIENT_DESK): the clients list only. No
// "המשימות שלי" (no item of the protocol is his), no team list, daily review or performance.
const desk = () => isClientDesk({ me, scope, error: viewerError });
// v17 (the new system; app/owners-v17.js): the scripts (12, 13) are Omer's, so he has "המשימות שלי" and starts there.
const deskNoMine = () => desk() && !ownersV17();
const homeView = () => (deskNoMine() ? 'clients' : 'mine');
let clientFilter = 'active';
// "בלי גישות" (the owner, 21.10.2026): the clients with no login in the vault at all. The set of clients
// that have one, read once for the office (statuses only, never a secret); null until read or when not readable.
let withLogins = null;
let withLoginsAsked = false;
function askLogins() {
  if (withLoginsAsked) return;
  withLoginsAsked = true;
  loadAccessStatus().then((rows) => { withLogins = Array.isArray(rows) ? new Set(rows.map((r) => r.client_id)) : null; if (withLogins) renderClients(); }).catch(() => {});
}
let lastLoad = 0;
let loads = 0;
const laterOpen = new Set();   // the folded "this week" and "later" groups a person opened
let waitGroupOpen = null;   // the collapsed "waiting on client" group keeps its state across renders
let landFoldOpen = false; // the folded landing lines ("בקליטה"), as the person left them
const clientUrl = (id, hash = '') => `client.html?id=${encodeURIComponent(id)}${hash}`;

// ── What is worked out from the rows, and what is on the page (docs/ops.md, section 59) ──
// One draw of a screen asks the same question many times ("what is late now" five times
// for one list, every person's work twice for the chips of the team's list). Each answer
// is worked out once per turn of the page: it is dropped when the turn ends and whenever
// a row changes, so no answer outlives the rows it was read from.
const derived = new Map();
let held = 0; // a reload works its answers out in one turn and draws in the next: they stay for it
const endOfTurn = () => { if (!held) derived.clear(); };
function once(key, make) {
  if (derived.has(key)) return derived.get(key);
  if (!derived.size) queueMicrotask(endOfTurn);
  const value = make();
  derived.set(key, value);
  return value;
}
// The answers the last draw was made from. While a built view still stands (`fresh`), no
// row has changed since, so a tab that is opened for the first time starts from them.
let answers = null;
function startFromAnswers() {
  if (!answers || !fresh.size) return;
  if (!derived.size) queueMicrotask(endOfTurn);
  for (const [k, v] of answers) if (!derived.has(k)) derived.set(k, v);
}
// A view that was built stays on the page as it is while nothing it shows has changed:
// going back to its tab shows it at once, with nothing built again. `fresh`: the views
// that are built from the rows as they are now. `kept`: "המשימות שלי" and "באיחור" share
// one panel, so the one that is left is put aside whole (its own nodes) and put back.
const fresh = new Set();
const kept = new Map();
let switching = false; // setView is showing a view: that draw is not a change of the rows
// A draw that an action, a reload or the minute asked for: whatever else was built is old.
function drawn(v, { keep = switching } = {}) {
  if (!keep) { fresh.clear(); kept.clear(); answers = null; }
  fresh.add(v);
}
// A row changed (a mark, a task, a reload, the minute): nothing worked out or built stays.
function changed() {
  derived.clear();
  fresh.clear();
  kept.clear();
  answers = null;
}
// The state of each client, worked out once and kept until its rows change. Every change
// of a mark in this file drops its client from here, which is what tells the rest.
let stateRev = 0; // counts the changes of the states themselves (warmStates stops at one)
class StateMap extends Map {
  delete(k) { stateRev += 1; changed(); return super.delete(k); }
  clear() { stateRev += 1; changed(); super.clear(); }
}
const states = new StateMap();
function stateOf(c) {
  if (!states.has(c.id)) states.set(c.id, clientState(c, checks[c.id] || {}, new Date()));
  return states.get(c.id);
}
// Every client's state, a few at a time with a turn of the page between (app/turns.js):
// forty clients in one go hold a phone for most of a second. It stops when a row changes
// meanwhile (whoever changed it draws; a state that is missing is worked out when asked for).
async function warmStates() {
  const rev = stateRev;
  const pause = pacer();
  for (const c of clients) {
    stateOf(c);
    const p = pause();
    if (p) { await p; if (rev !== stateRev) return; }
  }
}

// ── Small helpers ───────────────────────────
// Days and hours are Israel's (tz.js), whatever the zone of the device.
const dayIso = (d) => dayKeyIL(d);
const dm = (d) => { const p = partsIL(d); return `${p.day}.${p.month}`; };
const WEEKDAY = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
// A bare date (yyyy-mm-dd) as "ב׳ 30.9", read as an Israel calendar day.
const dayShort = (iso) => { const x = dayFromKeyIL(iso); return x ? `${WEEKDAY[weekdayIL(x)]} ${dm(x)}` : String(iso); };
const weekdayLong = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long' });
const hmFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const hm = (d) => hmFmt.format(new Date(d));
const live = (c) => c.status !== 'cancelled';
// The clients from the old system that are in landing (docs/ops.md, section 41): what
// was said about them so far. Loaded only while some client is in landing.
let intake = { marks: {}, done: {}, ready: false };
// The rows of the queues that are worked on another page, for the counted lines of
// "המשימות שלי" (app/mine-flow.js): { name: rows | null }.
let flowExtra = {};
const landingTag = (c) => (c.landing === true ? h('span', { class: 'tag tag-landing', title: 'לקוח מהמערכת הישנה: בלי שעונים והתראות עד שיופעל' }, 'בקליטה') : null);
// A client opened by the signing trigger stays "new" until someone confirms its details.
// An imported client is never "new" (openedBySigning in app/client-open.js).
const dealTime = (c) => (c.deal_at ? new Date(c.deal_at).getTime() || 0 : 0);
const isAuto = (c) => openedBySigning(c, checks[c.id]) && !c.verified_at && live(c);
const roundOf = (proc) => /^r(\d+)-/.exec(proc.id)?.[1] || null;
const procLabel = (proc, sep = ' · ') => `${roundOf(proc) ? `סבב ${roundOf(proc)} · ` : ''}${proc.num}${sep}${proc.title}`;
const namesOf = (keys) => keys.map((k) => PEOPLE[k]?.name || k).join(', ');
const busy = () => !!document.querySelector('dialog[open]');
const recheckDue = (wait, today = dayIso(new Date())) => !!(wait?.recheck && wait.recheck <= today);
const peopleOf = (x) => (x.claim ? [x.claim.person] : x.proc.owners);
const clientOf = (id) => clients.find((c) => c.id === id) || null;
// Clients the office still works with (the weekly summary and the integrity checks).
// A client in landing (docs/ops.md, section 41) is asked for nothing yet: no weekly
// summary, and it is not "quiet" or missing details in the integrity checks.
const inWork = (c) => (c.status === 'active' || c.status === 'ending') && !inLanding(c);
const isStaff = (key) => STAFF_PEOPLE().some((p) => p.key === key);
// Everyone but the editors, then the editors (grouped under their own heading where lists are long).
const officePeople = () => STAFF_PEOPLE().filter((p) => !p.editor);
const editorPeople = () => STAFF_PEOPLE().filter((p) => p.editor);

// The first rows of the page, asked for while the session is being confirmed (app/supa.js warm).
const firstRows = () => Promise.all([loadClients({ includeEnded: true }), loadChecks(), loadTasks({ openOnly: true })]);
warm('clients', firstRows);
// Opened with what this tab remembers; when the server's answers differ, read and draw again (app/supa.js onFresh).
onFresh(() => load());
// A reload ends by drawing the open view. A card that asks for a draw while one is on its
// way (the notifications' card when its state is known, Ilai's files) does not draw the
// list by itself: the list would be built twice, the first time from rows that are still
// arriving (docs/ops.md, section 59). The reload draws; if it could not, the draw is owed.
let loading = 0;
let owed = false;
async function load() {
  loading += 1;
  try {
    await loadRows();
  } finally {
    loading -= 1;
    if (!loading && owed) cardsChanged();
  }
}
async function loadRows() {
  $('state').textContent = clients.length ? '' : 'טוען…';
  const now = new Date();
  const first = !loads; // the page is opening (the cards have just read their own rows)
  loads += 1;
  const office = scope === 'office';
  const viewer = { me, scope, error: viewerError };
  // What does not wait for the clients is asked for together with them, and not in a
  // round of its own after they arrive (docs/ops.md, section 59). Reviews, summaries and
  // the history are extras: the page works without them. They serve the office screens
  // only, so an 'own' view does not load them (it reads Ofir's meetings instead).
  const none = Promise.reject(null); // eslint-disable-line prefer-promise-reject-errors
  const since21 = new Date(now.getTime() - 21 * 864e5).toISOString();
  const early = Promise.allSettled([
    office ? loadReviews(dayIso(lastBusinessDays(7, now).at(-1))) : none,
    office ? loadStatusNotes({ sinceWeek: weekKey(new Date(now.getTime() - 7 * 864e5)) }) : none,
    // Of the history, the newest row of each client is what the list reads (`lastLog`): in one
    // answer (docs/ops.md, section 77); before its migration, the three weeks as before.
    office ? loadLogBrief(since21).then((brief) => brief ?? loadAllLog(since21)) : none,
    // The deals answer only Irit and the owners (the database decides; canSeeDeals mirrors it).
    office ? (canSeeDeals(viewer) ? loadDeals() : null) : none,
    office ? none : loadOfirMeetings(new Date(now.getTime() - 864e5).toISOString()).catch(() => null),
  ]);
  // The counted lines of "המשימות שלי" ask for their own rows meanwhile (app/mine-flow-data.js),
  // together with the clients; only Ofir's "Lior is on a shoot" waits for them (it is worked
  // out from the clients' marks), as before (docs/ops.md, section 77).
  const flowWants = flowNeeds(viewer, now);
  // The owners have no list of their own: they read the contracts still out for signature
  // for the control's "חתימות" (the database answers only whoever may read the quotes).
  if (!flowWants.includes('unsigned') && canSeeQuoteList(viewer)) flowWants.push('unsigned');
  const AFTER_ROWS = ['liorShoot'];
  const flowEarly = loadFlowExtra(flowWants.filter((n) => !AFTER_ROWS.includes(n)), { now });
  try {
    [clients, checks, tasks] = await taken('clients', firstRows);
  } catch (err) {
    $('state').textContent = errorText(err);
    return;
  }
  // The rows are new: no state worked out from the old ones is read from here on.
  states.clear();
  // Each client's state needs only its own row and marks: it is worked out (a few at a time)
  // while the extras below are still on their way, not after them (docs/ops.md, section 102).
  // The draw then finds them ready; a row that changes meanwhile stops it (warmStates).
  if (!document.hidden) warmStates();
  // The cards that read their own rows ask now, side by side with the rest. (The deals'
  // card has just read its rows when the page opens: mountDeals.)
  refreshQuestions($('my-questions'), me, clients);
  if (!first) refreshDeals();
  const flowLate = loadFlowExtra(flowWants.filter((n) => AFTER_ROWS.includes(n)), { now, clients, checks, stateOf });
  // What does wait for the clients: the agreement numbers of the new ones (an extra too),
  // and what was said about the clients still in landing.
  const [qi, landed, [rv, sn, lg, dl, om]] = await Promise.all([
    office ? loadQuoteNumbers(clients.filter(isAuto).map((c) => c.quote_id)).then((value) => ({ value }), () => null) : null,
    clients.some((c) => c.landing === true) ? loadIntake() : null,
    early,
  ]);
  if (landed) intake = landed;
  deals = dl.status === 'fulfilled' ? dl.value : null;
  reviews = rv.status === 'fulfilled' ? rv.value : null;
  reviewsError = rv.status === 'rejected' ? rv.reason : null;
  if (qi) quoteInfo = qi.value;
  statusNotes = sn.status === 'fulfilled' ? sn.value : null;
  statusError = sn.status === 'rejected' ? sn.reason : null;
  if (lg.status === 'fulfilled') {
    lastLog = new Map();
    for (const r of lg.value) if (!lastLog.has(r.client_id) || r.at > lastLog.get(r.client_id)) lastLog.set(r.client_id, r.at);
  }
  if (!office) setOfirMeetings(om.value);
  flowExtra = { ...(await flowEarly), ...(await flowLate) };
  changed();
  lastLoad = Date.now();
  $('state').textContent = '';
  watchNewClients();
  await drawFromRows(() => !document.hidden);
}
// The rows (or the minute) changed: the clocks, what turned late, and the open view. In
// three parts with a turn of the page between them, so none holds a phone for long: the
// state of every client (a few at a time), then what the screen is made from, then the
// screen itself. The answers of the second part stay for the third (`held`).
async function drawFromRows(shown) {
  if (!document.hidden) await warmStates();
  held += 1;
  try {
    // (A turn is given only when the part before it took its time: a short list is one piece.)
    const pause = pacer(8);
    rebuildClocks();
    checkLate();
    if (shown()) {
      warmAnswers();
      const p = pause();
      if (p) await p;
      if (shown()) renderKeepingFocus();
    }
  } finally {
    held -= 1;
    if (!held) derived.clear();
  }
}
// What the open view will ask for when it is built (each is kept by `once`).
function warmAnswers() {
  lateState();
  if (me) { workFor(me); flowOfMe(); }
  // The team's list counts every person's work for its chips.
  if (view === 'mine' && scope === 'office' && !personal) for (const p of STAFF_PEOPLE()) workFor(p.key);
  if (view !== 'clients' && (!me || view === 'control')) workFor(null);
}

// Re-rendering replaces elements; keep keyboard focus and scroll where they were.
function renderKeepingFocus() {
  const focusId = document.activeElement?.id;
  // While the page is still being built out of sight it stands at its top: there is no
  // place to keep, and asking for it would lay the whole page out for nothing. The same
  // at the top of a page that is shown: it stays there by itself.
  const y = 'boot' in document.documentElement.dataset ? 0 : window.scrollY;
  render();
  if (y) window.scrollTo({ top: y });
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

// ── Identity and scope ──────────────────────
// Who I am comes from the database (staff.person); nobody picks it. The owner has
// no person and sees the office, and can show any one person's list.
function renderMe() {
  const bar = $('me-bar');
  if (me) {
    fill(bar, h('span', { class: 'me-label' }, 'אני:'), personChip(me, 'is-me'), h('span', { class: 'muted' }, roleV17(me) || PEOPLE[me].role));
  } else if (scope === 'office' && personal && !ownersV17()) {
    fill(bar, h('span', { class: 'me-label' }, 'המשימות שלי:'), h('span', { class: 'muted' }, 'מה שמחכה לך. כל השאר נמצא ב״מבט מנהל״, בכפתור שבראש העמוד.'));
  } else if (scope === 'office') {
    fill(bar, h('span', { class: 'me-label' }, 'תצוגת משרד:'), h('span', { class: 'muted' }, 'העבודה של כל הצוות. אפשר להציג את הרשימה של כל עובד.'));
  } else {
    fill(bar, h('p', { class: 'err', role: 'alert' }, viewerError ? VIEWER_UNKNOWN : 'לא הוגדר לך תפקיד בפרוטוקול. פנו למנהל המערכת.'));
  }
}

// 'own': only "my work" and my clients. The office screens are not offered at all.
function applyScope() {
  // v17: Stav (sales) reaches "המשימות שלי" (her items); like 'own', none of the office screens.
  const own = scope === 'own' || scope === 'sales';
  document.documentElement.dataset.scope = scope;
  $('tab-control').hidden = own || managerTab('control') || desk();
  // Everyone sees their own row of screen 4 (decision 22); 'own' roles only that.
  $('tab-performance').hidden = (own && !me) || managerTab('performance') || desk() || scope === 'sales';
  // The new system: "המשימות שלי" left (the owner, 31.12.2026); the table is everyone's home.
  $('tab-mine').hidden = deskNoMine() || ownersV17();
  if (deskNoMine() || ownersV17()) $('tab-late').hidden = true;
  // The new system: no lone tab and no "office view" line over the list (the band says where you are; 31.12.2026).
  if (ownersV17()) {
    const tabs = document.querySelector('.tabs[role="tablist"]');
    if (tabs) tabs.hidden = [...tabs.querySelectorAll('[role="tab"]')].filter((t) => !t.hidden).length < 2;
    if (!me) $('me-bar').hidden = true;
  }
  $('tab-performance').textContent = own ? 'הנתונים שלי' : 'ביצועים';
  $('btn-new').hidden = desk() || !opensClients({ me, scope, error: viewerError }); // the owners, Irit, Lior and Ofir (27.10.2026)
  $('cta-char').hidden = !writesChar({ me, scope, error: viewerError }); // "אפיון חדש": the same four (27.10.2026)
  $('tab-clients').textContent = own && !listsAllClients(me) ? 'הלקוחות שלי' : 'לקוחות';
  $('tab-mine').textContent = managing || (!me && !personal) ? 'עבודת הצוות' : 'המשימות שלי';
  // One plain heading for everyone who is a person in the protocol: "שלום <name>" (it
  // was "לקוחות ופרוטוקול עבודה" for the office and "שלום …" for the rest; 6.10.2026).
  // The owner's login, which is not a person, keeps the page's own name.
  const head = document.querySelector('#app .page-head');
  const h1 = head?.querySelector('h1');
  if (h1 && me) h1.textContent = `שלום ${PEOPLE[me].name}`;
  if (own && head) {
    const sub = head.querySelector('h1 + p');
    if (h1 && !me) h1.textContent = 'המשימות שלי';
    if (sub) sub.textContent = 'מה פתוח אצלך עכשיו, והלקוחות שיש לך בהם עבודה.';
  }
}

// ── Tabs ────────────────────────────────────
const TABS = ['mine', 'late', 'clients', 'control', 'performance'];
const tabsShown = () => TABS.filter((t) => !$(`tab-${t}`).hidden);
// "באיחור" has no panel of its own: it is the list of "המשימות שלי" with the late items alone.
const panelOf = (t) => (t === 'late' ? 'mine' : t);
// What the one panel of "המשימות שלי" and "באיחור" holds, to put aside and to put back:
// the parts either of them fills, and what either of them hides.
const MINE_PARTS = ['mine-people', 'mine-tools', 'mine-foot', 'mine-list'];
const MINE_HIDES = ['mine-people', 'my-months', 'land-line', 'land-quiet'];
let mineShown = null;  // which of the two the panel holds now ('mine' | 'late')
let mineFor = '';      // whose list, and in which profile, it was built for
let mineShares = false; // its cards hold nodes that the next draw takes over (Ilai's file blocks): not kept
const mineKey = () => `${minePerson ?? ''}|${personal}|${managing}`;
function keepMine(v) {
  if (panelOf(v) !== 'mine' || !fresh.has(v) || mineShown !== v) return;
  kept.set(v, {
    for: mineFor, kids: mineShares ? null : MINE_PARTS.map((id) => [...$(id).childNodes]), hidden: MINE_HIDES.map((id) => $(id).hidden),
    short: $('mine-list').classList.contains('is-short'),
  });
}
// Shows `v` as it was built, when it still is as the rows are: true, and nothing is built.
function showKept(v) {
  if (!fresh.has(v)) return false;
  if (panelOf(v) === 'mine') {
    const k = kept.get(v);
    if (!k || k.for !== mineKey() || (mineShown !== v && !k.kids)) return false;
    if (mineShown !== v) MINE_PARTS.forEach((id, i) => $(id).replaceChildren(...k.kids[i]));
    MINE_HIDES.forEach((id, i) => { $(id).hidden = k.hidden[i]; });
    $('mine-list').classList.toggle('is-short', k.short);
    $('view-mine').classList.toggle('is-late', v === 'late');
    mineShown = v;
  }
  // As render() and syncLateTab() leave them: the landing line belongs to "המשימות שלי"
  // alone, and the "באיחור" tab that stayed for its last item goes when it is left.
  if (v !== 'mine') { $('land-line').hidden = true; $('land-quiet').hidden = true; }
  if (v !== 'late') { lateStays = false; $('tab-late').hidden = !(hasLateTab() && lateN > 0); }
  if (v === 'mine') clockTick(); // the countdowns stood still while the bar was out of sight
  return true;
}
function setView(v, focus = false) {
  // Nothing is built from the rows as they are now: the number of "באיחור" first, as it
  // decides whether that tab is there to open. (While a built view stands, it is up to date.)
  if (!fresh.size) syncLateTab();
  keepMine(view);
  view = tabsShown().includes(v) ? v : homeView();
  if (view === 'late') lateStays = true;
  // The pressed tab and its panel first: the tap is answered before anything is built.
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === view));
    $(`tab-${t}`).tabIndex = t === view ? 0 : -1;
    if (t !== 'late') $(`view-${t}`).hidden = t !== panelOf(view);
  }
  $('view-mine').setAttribute('aria-labelledby', view === 'late' ? 'tab-late' : 'tab-mine');
  if (focus) $(`tab-${view}`).focus();
  history.replaceState(null, '', `#${hashOfView(view)}`);
  // The address changed without an event: the app menu marks the screen by it (app/shell.js).
  window.dispatchEvent(new Event('hashchange'));
  if (showKept(view)) return;
  switching = true;
  try { startFromAnswers(); render(); } finally { switching = false; }
}
for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => setView(t));

// ── "המשימות שלי" in parts (the owner, 8.12.2026: "everything organized and small, not scrolling
// 100 times"; app/page-tabs.js) ── The day's work is the first tab; the page's other cards (Stav's
// deals, the notes to the staff, the calendar, the month) each wait in a tab of
// their own beside it instead of above or under it. A tab with nothing in it for this person is
// not offered; when only the work is there, there is no tab row at all. The cards are as before.
// A question from the owners stays with the work, above the list: it is asked of this person now.
const countIn = (sel) => document.querySelectorAll(sel).length || null;
const MINE_ITEMS = '#deals-card .deal-task, #approvals-card .apv-item';
const mineTabs = mountTabs({
  bar: $('mine-tabs'), panels: $('mine-panels'), root: $('view-mine'), storeKey: 'mine.tab', label: 'חלקי המשימות שלי', first: 'mwork',
  tabs: [
    { key: 'mwork', label: 'העבודה שלי', parts: ['#now-bar', '#staff-tasks-card', '#my-questions', '#mine-people', '#mine-tools', '#mine-list', '#mine-foot'] },
    { key: 'mdeals', label: 'עסקאות וחוזים', parts: ['#deals-card', '#approvals-card'], badge: () => countIn('#deals-card .deal-task, #approvals-card .apv-item') },
    { key: 'mnotes', label: 'הערות לעובדים', parts: ['#staff-notes-card'] },
    { key: 'mmonth', label: 'החודש', parts: ['#my-months'] },
    { key: 'mcal', label: 'היומן', parts: ['#cal-card'] },
    { key: 'mmetri', label: 'Metricool', parts: ['#metricool-card'] },
  ],
});
// A card that fills or empties itself later (a new deal, a question answered) keeps its tab's number.
{
  let soon = 0;
  const items = (list) => [...list].some((n) => n.nodeType === 1 && (n.matches(MINE_ITEMS) || n.querySelector(MINE_ITEMS)));
  new MutationObserver((list) => {
    if (!list.some((m) => items(m.addedNodes) || items(m.removedNodes))) return;
    cancelAnimationFrame(soon);
    soon = requestAnimationFrame(() => mineTabs.arrange());
  }).observe($('view-mine'), { childList: true, subtree: true });
}

// The counts on top of "המשימות שלי" (8.12.2026): the numbers of the list's own groups, as their
// headings say them; a tap goes to that group (and "באיחור" to its tab, where the person has it).
const COUNTS = [['urgent', 'דחוף'], ['overdue', 'באיחור'], ['today', 'היום'], ['week', 'השבוע'], ['client', 'מחכה ללקוח']].filter(([k]) => SHOW_LATE || k !== 'overdue');
function paintCounts(counts, { lateTab = false } = {}) {
  const box = $('mine-count');
  const shown = counts ? COUNTS.filter(([k]) => k !== 'urgent' || counts[k]) : [];
  box.hidden = !shown.length;
  fill(box, ...shown.map(([k, label]) => h('button', {
    type: 'button', class: `mc-n mc-${k}${counts[k] ? '' : ' is-zero'}`, 'data-group': k,
    'aria-label': `${label}: ${counts[k] || 0}`,
    onclick: () => {
      if (k === 'overdue' && lateTab && counts[k]) { setView('late', true); return; }
      mineTabs.show('mwork');
      const g = document.querySelector(`#mine-list .wgroup.g-${k}`);
      if (!g) return;
      if (g.tagName === 'DETAILS') g.open = true;
      g.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  }, h('b', { class: 'num' }, String(counts[k] || 0)), h('span', {}, label))));
}
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  const list = tabsShown();
  const i = list.indexOf(view);
  const next = { ArrowLeft: list[(i + 1) % list.length], ArrowRight: list[(i + list.length - 1) % list.length], Home: list[0], End: list[list.length - 1] }[e.key];
  if (!next) return;
  e.preventDefault();
  setView(next, true);
});

function render() {
  owed = false;
  // The landing line and list belong to "המשימות שלי" alone.
  if (view !== 'mine') { $('land-line').hidden = true; $('land-quiet').hidden = true; }
  if (onMine()) renderMine(); else syncLateTab();
  // Each of these marks itself built (`drawn`); a draw that was not asked for by a tab
  // (an action, a reload, the minute) leaves no other view standing as built.
  if (view === 'clients') { drawn('clients'); renderClients(); }
  if (view === 'control') renderControl();
  if (view === 'performance') { drawn('performance'); renderPerformance(); }
  // What this draw was made from, for the next tab opened while it stands (startFromAnswers).
  answers = new Map([...(switching && answers ? answers : []), ...derived]);
}

// ── My work ─────────────────────────────────
// Open work grouped by client and process (tasks are groups of one).
// Cancelled clients have no open work (openItemsFor), and their tasks are left out too.
// (The list is worked out once per turn, see `once`: nobody sorts or changes it in place.)
const workFor = (person) => once(`work:${person ?? ''}`, () => workOf(person));
function workOf(person) {
  const now = new Date();
  const groups = new Map();
  for (const c of clients) {
    for (const e of openItemsFor(person, c, checks[c.id] || {}, stateOf(c), now)) {
      const k = `${c.id}:${e.proc.id}`;
      if (!groups.has(k)) groups.set(k, { key: k, client: c, proc: e.proc, status: e.status, dueAt: e.dueAt, claim: e.claim, shared: e.shared, wait: e.wait, entries: [] });
      groups.get(k).entries.push(e);
    }
  }
  for (const t of tasks) {
    if (person && t.owner !== person) continue;
    const client = clients.find((c) => c.id === t.client_id);
    if (!client || !live(client)) continue;
    const dueAt = t.due_on ? endOfDayIL(dayFromKeyIL(t.due_on)) : null;
    // Lateness hidden: a task whose day passed is of today, it still has to be done.
    const status = dueAt && dueAt < now ? (SHOW_LATE ? 'overdue' : 'today') : dueAt && t.due_on === dayIso(now) ? 'today' : 'open';
    groups.set(`task:${t.id}`, { key: `task:${t.id}`, client, task: t, status, dueAt, urgent: isUrgentTask(t), escalation: isEscalation(t), entries: [{ client, task: t }] });
  }
  // What is late is one answer for every screen (app/late-chain.js; docs/ops.md, section
  // 50): `late` is a card this person holds past its deadline; `turn` is a deadline that
  // passed while the work waits for the client's answer, which is nobody's lateness.
  const late = lateState(now);
  const held = late.held(person);
  for (const g of groups.values()) { g.late = held.has(g.key); g.turn = !g.late && late.turn.has(g.key); g.send = !g.late && late.send.has(g.key); }
  // The client's fixes (27) before the client answered are nobody's work (the owner, 8.11.2026: once the
  // editor marked the editing done, nothing is hers until the client asks for fixes): not listed at all.
  return [...groups.values()].filter((g) => !g.send).sort(byUrgency);
}
// Every late item of the office now, as the reminders and the owners' table read it.
const lateState = (now = new Date()) => once('late', () => {
  const items = lateItems({ clients, checksOf: (c) => checks[c.id] || {}, stateOf, tasks, now });
  const counted = items.filter((x) => countsLate(x, now));
  return {
    items: (person) => counted.filter((x) => !person || x.holders.includes(person)),
    held: (person) => new Set(counted.filter((x) => !person || x.holders.includes(person)).map(lateKey)),
    turn: new Set(items.filter((x) => x.clientTurn).map(lateKey)),
    send: new Set(items.filter((x) => x.waitsSend).map(lateKey)),
  };
});

// What is late comes first by its own count: the "באיחור" group holds exactly what the
// "באיחור" tab counts, an urgent task past its day too (it keeps its mark, first in the
// group). Then "urgent" (an urgent task is done at that moment, Lior's protocol), then
// the exceptions reported to Lior. A deadline that passed and is not this person's
// lateness (the client's turn; due at today's close) is work for today.
// The owner, 20.10.2026: what is urgent comes first of all, a late one too (it keeps its
// pink leaf and its "באיחור" pill); the "באיחור" tab still counts it.
const bucketFor = (g, now = new Date()) => (g.urgent ? 'urgent' : g.escalation ? 'escalation' : g.late ? 'overdue'
  : g.status === 'overdue' ? 'today' : bucketOf(g.status, g.dueAt, now));
// How a card is coloured: red only for what counts as late.
const shownStatus = (g) => (g.status === 'overdue' && !g.late ? 'today' : g.status);
// Inside "באיחור": urgent, then reported exceptions, then the longest lateness.
const worstFirst = (a, b) => (!!b.urgent - !!a.urgent) || (!!b.escalation - !!a.escalation) || ((a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
const byReported = (a, b) => (isEscalation(b.task) - isEscalation(a.task)) || (new Date(a.task.created_at) - new Date(b.task.created_at));

// Outside the office, a mark that hands finished files on ("מוכן לבדיקה", the final
// versions) is pressed on the page where the files go up, where its lock is seen
// (app/files-logic.js uploadStepOf): here the row only points there.
// The client asked for a fix on the status page: the approval item says so, until the
// fix is done (docs/ops.md, section 48; the task of whoever fixes is in `tasks`).
const fixOf = (e) => (e.task ? null : fixTaskOf(tasks, e.client.id, e.item.key));
const baseKeyOf = (key) => String(key || '').replace(/^r\d+\./, '');
const entryLabel = (e) => (e.task ? e.task.title : fixOf(e) ? FIX_ITEM_LABEL
  : baseKeyOf(e.item.key) === 'p05.allnets' ? accessGapQuestion(checks[e.client.id]?.['p05.access']) : e.item.label);
// The weekly call is recorded in its own dialog, which asks for the summary: the row
// leads there instead of a pill that would close it with nothing written.
const viaCall = (e) => !e.task && e.item.guard === 'callSummary';
const callUrl = (e) => `client.html?id=${encodeURIComponent(e.client.id)}&call=${encodeURIComponent(e.item.key)}#${e.proc.id}`;
function tickOf(e, id) {
  if (viaCall(e)) return h('a', { class: 'btn btn-sm wcall', id, href: callUrl(e) }, 'תיעוד שיחה', h('span', { class: 'sr-only' }, `: ${e.client.name}`));
  return h('input', { type: 'checkbox', id, class: 'cbx fin', 'data-word': e.item?.word || null, disabled: !!viaPage(e), onchange: (ev) => toggleEntry(e, ev.currentTarget) });
}
const fixLine = (e) => { const t = fixOf(e); return t ? h('p', { class: 'hint fix-note' }, fixNote(t, (p) => PEOPLE[p]?.name || p)) : null; };
// "הלקוח ביקש תיקון": next to an approval that waits for the client's answer (app/fix-request.js).
// It opens the same task as a fix written on the status page; the row then reads FIX_ITEM_LABEL.
function fixAsk(e) {
  if (e.task || !fixSpecOf(e.item.key) || !mayRecordFix({ me, scope, error: viewerError })) return null;
  if (!awaitsClient(e.item.key, checks[e.client.id] || {}, tasks, e.client.id)) return null;
  const id = `fx-${e.client.id}-${e.item.key}`.replace(/[^\w-]/g, '_');
  return h('p', { class: 'fix-ask-line' }, fixButton({ id, onclick: () => openFixRequest({ client: e.client, key: e.item.key, name: clientLabel(e.client), focusId: id, onDone: () => load() }) }));
}
// The Zoom took place (13): were fixes left? "נשארו תיקונים" opens the item p13.fixes with its
// own deadline (the mark p13.left; app/protocol.js `neededIf`); "אין תיקונים" closes it.
const roundPre = (proc) => { const kb = proc.keyBase || proc.id; return kb.slice(0, kb.length - baseId(proc).length); };
function zoomFixesLine(g) {
  if (g.task || baseId(g.proc) !== 'p13' || viewerError || scope !== 'office' || !(doesWork(me, 'p13', 'lior') || me === null)) return null;
  const pre = roundPre(g.proc);
  const cs = checks[g.client.id] || {};
  if (cs[`${pre}p13.zoom`]?.state !== 'done' || cs[`${pre}p13.left`] || ['done', 'na'].includes(cs[`${pre}p13.fixes`]?.state)) return null;
  const id = `zf-${g.key}`.replace(/[^\w-]/g, '_');
  const answer = async (left, btn) => {
    btn.disabled = true;
    const key = left ? `${pre}p13.left` : `${pre}p13.fixes`;
    try {
      (checks[g.client.id] ||= {})[key] = await setCheck(g.client.id, key, left ? 'done' : 'na', left ? null : 'אין תיקונים אחרי הזום');
      states.delete(g.client.id);
    } catch (err) { btn.disabled = false; toast(`לא נשמר. ${errorText(err)}`); return; }
    renderKeepingFocus();
    toast(left ? 'נפתח פריט: תיקוני התסריטים, עד סוף יום העסקים הבא.' : 'נרשם: אין תיקונים אחרי הזום.');
  };
  return h('div', { class: 'need wneed zoom-fixes', role: 'group', 'aria-label': 'תיקונים אחרי הזום' },
    h('span', {}, 'נשארו תיקונים אחרי הזום?'),
    h('span', { class: 'zoom-fixes-acts' },
      h('button', { type: 'button', class: 'btn btn-sm', id: `${id}-y`, onclick: (ev) => answer(true, ev.currentTarget) }, 'נשארו תיקונים'),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', id: `${id}-n`, onclick: (ev) => answer(false, ev.currentTarget) }, 'אין תיקונים')));
}
// Nadia and Anna are of the office since 8.12.2026 (managers): on their own list their editing is still
// marked on the editor's page, where the files go up; on the team's list or another person's, here.
const viaPage = (e) => (e.task || (scope === 'office' && (!me || (minePerson || null) !== me)) ? null : uploadStepOf(e.item.key, me, e.client.id));
function viaLine(e) {
  const via = viaPage(e);
  return via ? h('p', { class: 'hint via-page' }, via.text, ' ', h('a', { href: via.href }, 'לעמוד')) : null;
}

function nextFocusAfter(input) {
  const all = [...document.querySelectorAll('#mine-list .cbx:not(:disabled)')];
  const i = all.indexOf(input);
  return (all[i + 1] || all[i - 1])?.id || null;
}

async function toggleEntry(e, input) {
  const next = nextFocusAfter(input);
  input.disabled = true;
  try {
    if (e.task) {
      await setTaskDone(e.task.id, true);
      tasks = tasks.filter((t) => t.id !== e.task.id);
      changed();
      // Ofir's folder task (24) is the item "יש תיקייה מסודרת": done together.
      const folder = folderItemOf(e.task);
      if (folder) try { (checks[e.client.id] ||= {})[folder] = await setCheck(e.client.id, folder, 'done'); states.delete(e.client.id); } catch { /* the item stays for the card */ }
    } else {
      const verdict = await checkMark(e.client.id, e.item.key);
      // v12: Lior's forms (the campaign's details, the pre-shoot form, the scripts' link) are filled
      // in the client card, in the card of that process; the tick leads there.
      if (verdict?.via === 'form') {
        input.checked = false;
        input.disabled = false;
        location.href = clientUrl(e.client.id, `#${e.proc?.id || ''}`);
        return;
      }
      if (verdict?.refuse) {
        input.checked = false;
        input.disabled = false;
        toast(verdict.refuse);
        input.focus();
        return;
      }
      const row = await setCheck(e.client.id, e.item.key, 'done');
      (checks[e.client.id] ||= {})[e.item.key] = row;
      states.delete(e.client.id);
      await endWaitIfComplete(e.client, e.proc);
    }
  } catch (err) {
    input.checked = false;
    input.disabled = false;
    toast(`הסימון לא נשמר. ${errorText(err)}`);
    return;
  }
  renderMine();
  if (next) document.getElementById(next)?.focus();
  toast(`סומן כבוצע: ${e.task ? e.task.title : e.item.label}`, { label: 'ביטול', run: () => undo(e) });
  offerHandoff({ client: e.client, key: e.task ? null : e.item.key, checks: () => checks[e.client.id], me, canTeam: canAdminTeam({ me, scope, error: viewerError }) });
}

async function undo(e) {
  try {
    if (e.task) {
      const row = await setTaskDone(e.task.id, false);
      tasks = [row, ...tasks];
      changed();
      const folder = folderItemOf(e.task);
      if (folder && checks[e.client.id]?.[folder]) try { await clearCheck(e.client.id, folder); delete checks[e.client.id][folder]; states.delete(e.client.id); } catch { /* the item stays */ }
    } else {
      await clearCheck(e.client.id, e.item.key);
      delete checks[e.client.id][e.item.key];
      states.delete(e.client.id);
      dropHandoff(e.item.key);
    }
    renderMine();
    toast('הסימון בוטל.');
  } catch (err) {
    toast(`הביטול לא נשמר. ${errorText(err)}`);
  }
}

async function claim(g, take) {
  try {
    if (take) {
      const row = await setCheck(g.client.id, CLAIM(g.proc), 'done', me);
      (checks[g.client.id] ||= {})[CLAIM(g.proc)] = row;
    } else {
      await clearCheck(g.client.id, CLAIM(g.proc));
      delete checks[g.client.id][CLAIM(g.proc)];
    }
    states.delete(g.client.id);
    renderKeepingFocus();
    toast(take ? `לקחת את תהליך ${g.proc.num} אצל ${g.client.name}.` : 'התהליך שוחרר.');
  } catch (err) {
    toast(errorText(err));
  }
}

function claimControl(g, person) {
  if (!g.shared || !person) return null;
  const others = g.proc.owners.filter((o) => o !== person).map((o) => PEOPLE[o].name).join(', ');
  if (g.claim?.person === person) {
    return h('span', { class: 'claim' }, person === me ? 'לקחת את זה' : `${PEOPLE[person].name} לקח/ה את זה`,
      person === me ? h('button', { type: 'button', class: 'btn-text', onclick: () => claim(g, false) }, 'שחרור') : null);
  }
  return h('span', { class: 'claim' }, `משותף עם ${others}`,
    person === me ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => claim(g, true) }, 'אני על זה') : null);
}

// ── Mark the whole process (spec §1) ─────────
// Offered by `me` only, never on behalf of the person being viewed.
function bulkFor(g) {
  if (!me || g.task) return null;
  const s = stateOf(g.client).states.find((x) => x.proc.id === g.proc.id);
  if (!s) return null;
  const cs = checks[g.client.id] || {};
  const items = bulkEligible(s, me, g.client, cs);
  if (items.length < 2) return null;
  const open = g.proc.items.filter((i) => !i.optional && !isResolved(i, cs[i.key]));
  return { items, whole: items.length === open.length };
}

// ── One button, "בוצע" (the owner, 3.11.2026: "יש אלף סעיפים לרשום כן כן כן") ──
// Where `me` may close several items of a process at once (bulkFor), that is the card's
// main action: one big "בוצע" that marks exactly those items (the same keys as the old
// "סימון כל התהליך"). Their rows wait under it in a closed "רשימת הבדיקה (N)", still there
// to tick one by one. What the button does not mark (a guard, a link, a date, a choice,
// a wait, somebody else's confirmation) stays in sight as before.
const checksOpen = new Set(); // cards whose "רשימת הבדיקה" is open: kept across rebuilds
const oneButton = (g, bulk) => !!bulk && !isAccessCard(g);
function doneButton(g, bulk) {
  return h('button', {
    type: 'button', class: 'btn k-btn-navy bulk-btn done-btn',
    'aria-label': `בוצע: סימון ${bulk.items.length} פריטים כבוצעו בתהליך ${procLabel(g.proc)}`,
    onclick: (ev) => bulkMark(g, bulk, ev.currentTarget),
  }, 'בוצע');
}
function doneBox(g, bulk, rows) {
  const d = h('details', { class: 'chk-fold', open: checksOpen.has(g.key) },
    h('summary', {}, `רשימת הבדיקה (${rows.length})`),
    h('ul', { class: 'wlist' }, ...rows.map((e) => rowOf(e))));
  d.addEventListener('toggle', () => { if (d.open) checksOpen.add(g.key); else checksOpen.delete(g.key); });
  return h('div', { class: 'wc-done' }, doneButton(g, bulk), rows.length ? d : null);
}
// The entries of a card split by the button: [what it marks, what stays a row of its own].
function splitByBulk(bulk, entries) {
  const keys = new Set(bulk.items.map((i) => i.key));
  return [entries.filter((e) => !e.task && keys.has(e.item.key)), entries.filter((e) => e.task || !keys.has(e.item.key))];
}

function focusGroupAt(index) {
  const cards = [...document.querySelectorAll('#mine-list .wproc')];
  const card = cards[Math.min(index, cards.length - 1)];
  card?.querySelector('.cbx:not(:disabled), .bulk-btn, a')?.focus();
}

async function bulkMark(g, bulk, btn) {
  const c = g.client;
  const keys = bulk.items.map((i) => i.key);
  const index = [...document.querySelectorAll('#mine-list .wproc')].indexOf(btn.closest('.wproc'));
  btn.disabled = true;
  let rows;
  try {
    rows = await setChecksBulk(c.id, keys, 'done', 'בסימון כל התהליך');
  } catch (err) {
    btn.disabled = false;
    toast(`הסימון לא נשמר ולכן בוטל. אף פריט לא סומן. ${errorText(err)}`);
    return;
  }
  for (const r of rows) (checks[c.id] ||= {})[r.item_key] = r;
  states.delete(c.id);
  await endWaitIfComplete(c, g.proc);
  const cs = checks[c.id];
  // Items that were blocked stay open for a separate, deliberate check.
  const left = g.proc.items.filter((i) => !i.optional && i.owners.includes(me) && !isResolved(i, cs[i.key]));
  renderMine();
  focusGroupAt(index);
  const n = keys.length;
  const msg = left.length
    ? `סומנו ${n} פריטים. ${left.map((i) => `״${i.label}״`).join(', ')} ${left.length > 1 ? 'נשארו פתוחים' : 'נשאר פתוח'} לסימון נפרד.`
    : `סומנו ${n} פריטים בתהליך ${procLabel(g.proc)}.`;
  toast(msg, { label: 'ביטול', run: () => bulkUndo(c, keys, g) });
}

async function bulkUndo(c, keys, g) {
  try {
    await clearChecksBulk(c.id, keys);
  } catch (err) {
    toast(`הביטול לא נשמר. הפריטים נשארו מסומנים. ${errorText(err)}`);
    return;
  }
  for (const k of keys) delete checks[c.id][k];
  states.delete(c.id);
  renderMine();
  document.querySelector(`#mine-list .wproc[data-key="${CSS.escape(g.key)}"]`)?.querySelector('.bulk-btn, .cbx')?.focus();
  toast(`הסימון של ${keys.length} הפריטים בוטל.`);
}

// ── A missing detail, set right here (docs/ops.md, section 47) ──
// Process 3 stays on the list while the characterization meeting has no date (or
// nobody to run it): the card says so in one sentence, and the button opens two
// fields, the same two of the client card ("השלמת פרטים"), saved the same way
// (updateClient). Saving also marks "the meeting was set", which is what was just done.
const MEET_FIELDS = ['characterizer', 'char_at'];
const gapOf = (g) => g.entries.find((e) => e.fields) || null;
// v12: Lior's forms (the campaign, the pre-shoot form, the scripts' link) are not ticked: saving the
// form in the client card marks them, and the card's one button leads there (app/intake-ui.js).
// v13: what the system closes by itself (`auto`: the meeting's and the shoot day's lines, the scheduling) is not ticked either.
const checkable = (g) => g.entries.filter((e) => !e.fields && !e.item?.form && !e.item?.auto);
const isFormCard = (g) => !g.task && g.entries.some((e) => e.item?.form || e.item?.auto);
// Process 11 (protocol v8): the same shape for the shoot day. A second shoot round's
// date is set in the client card, where the rounds are.
const SHOOT_FIELDS = ['shoot_type', 'shoot_at'];
// v13: the one line of 3 and 11 ("לקבוע אפיון ל<לקוח>", "לקבוע ל<לקוח> יום צילום 1 מתוך 2"), which
// closes by itself once the date is saved.
const gapText = (fields, g) => (fields.includes('char_at') ? `לקבוע אפיון ל${clientLabel(g.client)}.`
  : fields.includes('characterizer') ? 'עוד לא נקבע מי מבצע את האפיון.'
    : fields.includes('shoot_at') ? `${setShootLine(g.client, clientLabel(g.client), roundOf(g.proc))}.` : 'עוד לא נקבע עם מי מצלמים.');
function needLine(g) {
  const e = gapOf(g);
  if (!e) return null;
  const meeting = e.fields.every((f) => MEET_FIELDS.includes(f));
  const shoot = e.fields.every((f) => SHOOT_FIELDS.includes(f)) && !roundOf(g.proc);
  const id = `need-${g.key}`.replace(/[^\w-]/g, '_');
  return h('div', { class: 'need wneed', role: 'note', 'data-need': e.fields.join(',') },
    h('span', {}, gapText(e.fields, g), scope === 'office' ? '' : ' המשרד משלים את זה בכרטיס הלקוח.'),
    scope !== 'office' ? null : meeting
      ? h('button', { type: 'button', class: 'btn btn-sm btn-primary', id, onclick: () => openMeet(g, id) }, e.fields.includes('char_at') ? 'קביעת מועד' : 'בחירת מבצע')
      : shoot ? h('button', { type: 'button', class: 'btn btn-sm btn-primary', id, onclick: () => openShoot(g, id) }, 'קביעת יום צילום')
        // A later shoot day is a round: its date is set in the round's dialog of the client card.
        : roundOf(g.proc) && e.fields.includes('shoot_at') ? h('a', { class: 'btn btn-sm btn-primary', id, href: clientUrl(g.client.id, `#round-${roundOf(g.proc)}`) }, 'קביעת יום צילום')
          : h('a', { class: 'btn btn-sm', id, href: clientUrl(g.client.id, `#${g.proc.id}`) }, 'לכרטיס הלקוח'));
}

// ── The shoot date, set from the card (process 11; docs/ops.md, section 49) ──
// One button on Irit's card opens it: when, with whom, and who already approved. It
// writes the same two fields of the client card, the same way (updateClient, with the
// same questions as "לפני יום צילום": a day the photographer did not mark free, a date
// against the usual order), and ticks the approvals that were pressed. The
// photographer's next free days are offered when he handed his month over.
const shootDlg = $('dlg-shoot');
let shootTarget = null;
let shootHint = null;
// v13 (9.11.2026): a date saved here is the approved shoot day. There are no approvals to tick.
// The dialog follows "מי מצלם": the time's words.
function shootCrewShown() {
  const crew = soloOf($('shoot-type').value);
  $('shoot-at-l').textContent = crew ? 'מתי הצילום? (שעת הצילום)' : 'מתי מגיעים המשפיענים?';
  shootHint?.refresh?.();
  if (shootTarget && shootDlg.open) showFreeDays(shootTarget.g);
}
// The day's photographer's next free days, as chips. Only a photographer whose availability
// is kept has them (Eliel; Eli hands none over since 16.11.2026): none for anyone else.
async function showFreeDays(g) {
  const who = soloOf($('shoot-type').value) || 'eli';
  fill($('shoot-free'));
  $('shoot-free').hidden = true;
  try {
    const A = await import('./availability-ui.js');
    const free = await A.freeDaysAhead({ me, who });
    if (shootTarget?.g !== g || !shootDlg.open || !free || (soloOf($('shoot-type').value) || 'eli') !== who) return;
    fill($('shoot-free'), h('span', { class: 'hint' }, free.length ? 'הימים הפנויים הקרובים של הצלם:' : 'לצלם אין ימים פנויים שנמסרו בחודשיים הקרובים.'),
      ...free.map((d) => h('button', {
        type: 'button', class: 'chip', 'data-day': d,
        onclick: () => {
          const time = ($('shoot-at').value || '').slice(11, 16) || '10:00';
          $('shoot-at').value = `${d}T${time}`;
          $('shoot-at').dispatchEvent(new Event('change', { bubbles: true }));
          $('shoot-at').focus();
        },
      }, dayShort(d))));
    $('shoot-free').hidden = false;
  } catch { /* the date can still be typed */ }
}
$('shoot-type').addEventListener('change', shootCrewShown);
shootDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === shootDlg) shootDlg.close(); });
async function openShoot(g, focusId) {
  shootTarget = { g, focusId };
  const c = g.client;
  $('shoot-form').reset();
  $('shoot-err').hidden = true;
  $('shoot-at').removeAttribute('aria-invalid');
  $('shoot-ctx').textContent = clientLabel(c);
  $('shoot-at').value = c.shoot_at ? inputValueIL(new Date(c.shoot_at)) : '';
  $('shoot-type').value = choiceOf(c);
  shootCrewShown();
  fill($('shoot-free'));
  $('shoot-free').hidden = true;
  fill($('shoot-avail-slot'));
  shootDlg.showModal();
  $('shoot-at').focus();
  // The photographer's days: read after the dialog is open, so it opens at once.
  try {
    const A = await import('./availability-ui.js');
    if (shootTarget?.g !== g || !shootDlg.open) return;
    shootHint = A.shootDayHint($('shoot-at'), { me, own: c.shoot_at, who: () => soloOf($('shoot-type').value) || 'eli' });
    shootHint.id = 'shoot-avail';
    fill($('shoot-avail-slot'), shootHint);
    if ($('shoot-at').value) shootHint.refresh();
  } catch { /* the date can still be typed */ }
  await showFreeDays(g);
}
$('shoot-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const { g, focusId } = shootTarget;
  const c = g.client;
  const cid = c.id;
  const at = $('shoot-at').value ? fromInputIL($('shoot-at').value) : null;
  const type = $('shoot-type').value;
  const fail = (text, el) => { $('shoot-err').textContent = text; $('shoot-err').hidden = false; el?.focus(); };
  $('shoot-at').setAttribute('aria-invalid', String(!at));
  if (!at) return fail('בחרו יום ושעה ליום הצילום.', $('shoot-at'));
  if (!isChoice(type)) return fail('בחרו מי מצלם.', $('shoot-type'));
  const crew = soloOf(type);
  $('shoot-err').hidden = true;
  // A day the photographer did not mark free, a day that is taken, a date against the
  // usual order: asked, with a reason that is kept (as on "לפני יום צילום").
  let asked = { ok: true, note: null };
  try {
    const A = await import('./availability-ui.js');
    asked = await A.confirmShootDay({ shootAt: at, charAt: c.char_at, own: c.shoot_at, me, who: crew || 'eli' });
  } catch { /* nothing known here: the date is saved as typed */ }
  if (!asked.ok) { $('shoot-at').focus(); return; }
  $('shoot-submit').disabled = true;
  try {
    const row = await updateClient(cid, { shoot_at: at.toISOString(), ...crewPatch(c, type) });
    if (asked.note) { try { await noteDateChange(cid, 'shoot_at', null, at.toISOString(), asked.note); } catch { /* the date itself is saved */ } }
    clients = clients.map((x) => (x.id === cid ? { ...x, ...row } : x));
    states.delete(cid);
  } catch (err) {
    $('shoot-submit').disabled = false;
    return fail(`המועד לא נשמר. ${errorText(err)}`, $('shoot-at'));
  }
  $('shoot-submit').disabled = false;
  shootDlg.close();
  renderKeepingFocus();
  const card = `#mine-list .wproc[data-key="${CSS.escape(g.key)}"]`;
  (document.getElementById(focusId) || document.querySelector(`${card} .cbx, ${card} button`))?.focus();
  toast(`יום הצילום נשמר: ${formatStamp(at)}.`);
});

// ── A link to send the client, copied from the card (5ב, 7א; section 49) ──
// The card of a step whose whole work is sending the client a link carries the button
// that gets it: the link that waits, or a new one when there is none. The ready message
// with the link goes to the clipboard; where the browser refuses, it is shown to copy.
const linkShown = new Map(); // card key → the message, when it could not be copied
function linkLine(g, entry = null) {
  const kind = g.proc?.link;
  if (!kind || g.task) return null;
  const id = `link-${g.key}`.replace(/[^\w-]/g, '_');
  // The status-page and gallery links: the owners, Irit, Lior, and Ofir since 4.11.2026 (public.can_manage_status_links).
  const may = kind === 'access' ? canManageAccessLinks({ me, scope, error: viewerError }) : scope === 'office' && !viewerError && (me === null || ['irit', 'lior', 'ofir', 'nadia', 'anna'].includes(me));
  if (!may) return null;
  const shown = linkShown.get(g.key);
  return h('div', { class: 'wlink', role: 'group', 'aria-label': 'הקישור ללקוח' },
    // Outlined, like every action of a row: pink is the screen's one main action.
    h('button', { type: 'button', class: 'btn btn-sm', id, onclick: (ev) => copyLink(g, kind, ev.currentTarget) }, 'העתקת הקישור'),
    entry ? (() => {
      const tid = `w-${entry.client.id}-${entry.item.key}`.replace(/[^\w-]/g, '_');
      return h('label', { class: 'wrow wlink-done', for: tid }, tickOf(entry, tid), h('span', { class: 'wlabel sr-only' }, entryLabel(entry)));
    })() : null,
    shown ? h('p', { class: 'wlink-text' }, h('label', { class: 'sr-only', for: `${id}-t` }, 'ההודעה עם הקישור, להעתקה'),
      h('input', { class: 'input', id: `${id}-t`, readonly: true, dir: 'auto', value: shown, onfocus: (ev) => ev.currentTarget.select() })) : null);
}
async function copyLink(g, kind, btn) {
  btn.disabled = true;
  const { copyClientLink } = await import('./client-links.js');
  const r = await copyClientLink(kind, g.client);
  btn.disabled = false;
  if (!r.ok) { toast(r.error); return; }
  if (r.filled) { toast('הלקוח כבר מילא את הטופס. אין מה לשלוח.'); return; }
  if (r.copied) { linkShown.delete(g.key); toast(`${r.made ? 'נוצר קישור. ' : ''}ההודעה עם הקישור הועתקה. שולחים ללקוח ומסמנים ״סיימתי״.`); return; }
  linkShown.set(g.key, r.message);
  renderKeepingFocus();
  document.getElementById(`${btn.id}-t`)?.focus();
  toast('ההעתקה לא הצליחה. ההודעה מוצגת בכרטיס: מסמנים ומעתיקים.');
}
const meetDlg = $('dlg-meet');
let meetTarget = null;
meetDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === meetDlg) meetDlg.close(); });
function openMeet(g, focusId) {
  meetTarget = { g, focusId };
  $('meet-form').reset();
  $('meet-err').hidden = true;
  $('meet-at').removeAttribute('aria-invalid');
  $('meet-ctx').textContent = clientLabel(g.client);
  $('meet-at').value = g.client.char_at ? inputValueIL(new Date(g.client.char_at)) : '';
  $('meet-who').querySelector('option[value="amit"]')?.remove(); // v16: clients.html keeps her for the live system only
  $('meet-who').value = characterizerOf(g.client);
  meetDlg.showModal();
  $('meet-at').focus();
}
$('meet-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const { g, focusId } = meetTarget;
  const at = $('meet-at').value ? fromInputIL($('meet-at').value) : null;
  const person = $('meet-who').value;
  $('meet-at').setAttribute('aria-invalid', String(!at));
  if (!at || !CHARACTERIZERS.includes(person)) {
    $('meet-err').textContent = 'בחרו יום ושעה לפגישה.';
    $('meet-err').hidden = false;
    $('meet-at').focus();
    return;
  }
  $('meet-submit').disabled = true;
  const cid = g.client.id;
  try {
    const row = await updateClient(cid, { char_at: at.toISOString(), characterizer: person });
    clients = clients.map((c) => (c.id === cid ? { ...c, ...row } : c));
    states.delete(cid);
  } catch (err) {
    $('meet-err').textContent = `המועד לא נשמר. ${errorText(err)}`;
    $('meet-err').hidden = false;
    $('meet-submit').disabled = false;
    return;
  }
  // (v13: the date itself closes the line; nothing is marked.)
  $('meet-submit').disabled = false;
  meetDlg.close();
  renderKeepingFocus();
  const card = `#mine-list .wproc[data-key="${CSS.escape(g.key)}"]`;
  (document.getElementById(focusId) || document.querySelector(`${card} .cbx, ${card} button`))?.focus();
  toast(`המועד נשמר: ${formatStamp(at)} · ${PEOPLE[person].name}.`);
});

// ── Waiting on the client (spec §4) ──────────
const waitDlg = $('dlg-wait');
let waitTarget = null;
waitDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === waitDlg) waitDlg.close(); });
function openWait(g) {
  waitTarget = g;
  $('wait-form').reset();
  $('wait-err').hidden = true;
  $('wait-reason').removeAttribute('aria-invalid');
  $('wait-ctx').textContent = `${g.client.name} · תהליך ${procLabel(g.proc)}`;
  $('wait-recheck').value = dayIso(addBusinessDays(new Date(), 1));
  waitDlg.showModal();
  $('wait-reason').focus();
}
$('wait-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const g = waitTarget;
  const reason = $('wait-reason').value.trim();
  $('wait-reason').setAttribute('aria-invalid', String(!reason));
  if (!reason) {
    $('wait-err').textContent = 'כתבו בקצרה למה ממתינים, כדי שמי שבודק יידע מה לבקש מהלקוח.';
    $('wait-err').hidden = false;
    $('wait-reason').focus();
    return;
  }
  $('wait-submit').disabled = true;
  try {
    const row = await setCheck(g.client.id, WAIT(g.proc), 'done', waitNote(reason, $('wait-recheck').value || null));
    (checks[g.client.id] ||= {})[WAIT(g.proc)] = row;
    states.delete(g.client.id);
    waitDlg.close();
    renderKeepingFocus();
    toast(`תהליך ${g.proc.num} סומן כממתין ללקוח.`, { label: 'ביטול', run: () => endWait(g, true) });
  } catch (err) {
    $('wait-err').textContent = `ההמתנה לא נשמרה. ${errorText(err)}`;
    $('wait-err').hidden = false;
  } finally {
    $('wait-submit').disabled = false;
  }
});

// Puts a check back as it was before (or removes it): undo and rollback.
async function restoreCheck(cid, key, row) {
  const cs = (checks[cid] ||= {});
  if (row) cs[key] = await setCheck(cid, key, row.state, row.note ?? null);
  else { await clearCheck(cid, key); delete cs[key]; }
}

// Ending a wait stops the client's clock: its office minutes are added to the
// process's waited time first, and the deadline moves on by them (decision 3).
// Undoing a wait that was just marked adds nothing.
async function endWait(g, isUndo = false) {
  const cid = g.client.id;
  const cs = (checks[cid] ||= {});
  const prev = cs[WAIT(g.proc)];
  const prevWaited = cs[WAITED(g.proc)];
  const since = waitOf(g.proc, cs)?.at || null;
  let ended = null;
  try {
    if (!isUndo) ended = cs[WAITED(g.proc)] = await setCheck(cid, WAITED(g.proc), 'done', endWaitNote(g.client, g.proc, cs));
    await clearCheck(cid, WAIT(g.proc));
  } catch (err) {
    if (!isUndo) await restoreCheck(cid, WAITED(g.proc), prevWaited).catch(() => {});
    toast(`${isUndo ? 'הביטול' : 'סיום ההמתנה'} לא נשמר. ${errorText(err)}`);
    return;
  }
  delete cs[WAIT(g.proc)];
  states.delete(cid);
  renderKeepingFocus();
  if (isUndo) { toast('הסימון בוטל.'); return; }
  toast(endWaitText(prevWaited?.note, ended?.note), {
    label: 'ביטול',
    // The waited time goes back first, then the wait; if the wait cannot be
    // restored, the finished wait's minutes are kept (never counted twice or lost).
    run: async () => {
      try {
        await restoreCheck(cid, WAITED(g.proc), prevWaited);
      } catch (err) { toast(`הביטול לא נשמר. ${errorText(err)}`); return; }
      try {
        const p = parseWaitNote(prev?.note);
        cs[WAIT(g.proc)] = await setCheck(cid, WAIT(g.proc), 'done', waitNote(p.reason, p.recheck, since));
        toast('ההמתנה חזרה.');
      } catch (err) {
        await restoreCheck(cid, WAITED(g.proc), ended).catch(() => {});
        toast(`הביטול לא נשמר. ${errorText(err)}`);
      }
      states.delete(cid);
      renderKeepingFocus();
    },
  });
}

// A process completed from "my work" no longer waits on the client: the wait
// ends at the completion and its office minutes are kept (as on the client card).
async function endWaitIfComplete(c, proc) {
  const cs = checks[c.id] || {};
  if (!cs[WAIT(proc)]) return;
  states.delete(c.id);
  if (!stateOf(c).states.find((x) => x.proc.id === proc.id)?.complete) return;
  const prevWaited = cs[WAITED(proc)];
  try { cs[WAITED(proc)] = await setCheck(c.id, WAITED(proc), 'done', endWaitNote(c, proc, cs)); } catch { return; /* the wait stays and counts until completion */ }
  try {
    await clearCheck(c.id, WAIT(proc));
    delete cs[WAIT(proc)];
  } catch {
    await restoreCheck(c.id, WAITED(proc), prevWaited).catch(() => {}); // the wait still counts until completion
  }
  states.delete(c.id);
}

function waitLine(wait, id) {
  if (!wait) return null;
  return h('p', { class: 'wait-line', id },
    `ממתין ללקוח מאז ${formatStamp(wait.at)}`,
    wait.by_email ? ` · ${who(wait.by_email)}` : '',
    wait.reason ? ` · ״${wait.reason}״` : '',
    wait.recheck ? ` · לבדוק שוב: ${dayShort(wait.recheck)}` : '',
    recheckDue(wait) ? h('span', { class: 'tag tag-warn' }, 'הגיע מועד הבדיקה') : null);
}

// Who opened an urgent task or reported an exception, and since when.
function taskMeta(t, now = new Date()) {
  if (!(isUrgentTask(t) || isEscalation(t)) || !t.created_at) return null;
  const by = t.created_by_email ? who(t.created_by_email) : '';
  return h('p', { class: 'task-meta' },
    `${isEscalation(t) ? 'דווח' : 'נפתח'}${by ? ` ע״י ${by}` : ''} · ${formatStamp(t.created_at)} · לפני ${lateBy(new Date(t.created_at), now)}`);
}

// ── The short list (the phone review of 4.10.2026) ──
// "המשימות שלי" is short by default: a card per client and process with the client, the
// action, the deadline in words and ONE action; the checklist, "ממתין ללקוח", the
// shared-process claim and the exact deadline open with a tap ("פירוט"). Every group
// shows its first MINE_CAP cards and "הצג עוד". "תצוגה מלאה" (kept per browser) gives
// the whole list, as it was. Nothing is removed, only folded.
const MINE_CAP = 5;
// The owner, 20.10.2026: a person's own list offers one view, the short one (no toggle
// there); "תצוגה מלאה" is offered on the team's list. The choice is kept for the tab only.
const fullView = () => visitStore.get('mine.full') === 'on';
const openCards = new Set();   // cards whose details are open: kept across rebuilds
function viewToggle() {
  const full = fullView();
  return h('div', { class: 'view-toggle', role: 'group', 'aria-label': 'אורך הרשימה' },
    ...[['off', 'תצוגה קצרה'], ['on', 'תצוגה מלאה']].map(([v, label]) => h('button', {
      type: 'button', class: 'chip', id: `mine-view-${v}`, 'aria-pressed': String((full ? 'on' : 'off') === v),
      onclick: () => { visitStore.set('mine.full', v); renderMine(); document.getElementById(`mine-view-${v}`)?.focus(); },
    }, label)));
}
// The deadline in words: "באיחור 3 ימי עסקים", "היום עד 14:00", "מחר", "עד יום ה׳, 22.10".
function whenWords(g, now = new Date()) {
  // Ofir's fast ladder while he is in a characterization meeting (protocol v10): the count waits.
  if (g.proc && !g.task && !g.late) {
    const st = stateOf(g.client);
    const s = st.states.find((x) => x.proc.id === g.proc.id);
    const f = s ? fastCaseOf(g.client, s, st.states, checks[g.client.id] || {}) : null;
    const t = f ? ladderAt(f, now) : null;
    if (t?.meeting && t.phase !== 'told') return MEETING_WORDS;
  }
  // "באיחור" is said only of what counts as late (section 50): a deadline that passed while
  // the client has the work is the client's turn, and one at today's close is still today's.
  if (g.status === 'overdue' && g.dueAt) return g.late ? `באיחור ${lateBy(g.dueAt, now)}` : g.turn ? 'מחכה לתשובת הלקוח' : g.send ? 'מחכה שהסרטונים יישלחו ללקוח' : 'היעד עבר';
  if (g.status === 'client') return 'ממתין ללקוח';
  if (!g.dueAt) return g.urgent ? 'עכשיו' : '';
  const w = formatWhen(shownDue(g, now), now);
  return /^(היום|מחר)$/.test(w) ? w : /^(היום|מחר) /.test(w) ? w.replace(' ', ' עד ') : `עד ${w}`;
}

// ── A process as one card (the owner, 13.10.2026: "no pale rows"; docs/ops.md, section 61) ──
// Every card of the list starts with a mark: the leaf of its deadline (pink once it counts
// as late, amber when the deadline passed and it is not this person's lateness; today navy,
// tomorrow blue, later purple), or the icon of its kind when it has no deadline. The leaf is
// drawn from data (app/kit.js leafMark), so the words of the card are what they were.
// Lateness hidden (app/late-off.js): a deadline that passed is shown as today's (its leaf and its words).
const shownDue = (g, now = new Date()) => (!SHOW_LATE && g.dueAt && g.dueAt < now ? endOfDayIL(now) : g.dueAt);
function markOf(g, now = new Date()) {
  if (g.dueAt && g.status !== 'client') {
    return cardMark(leafFar(shownDue(g, now), now, { late: !!g.late }));
  }
  return cardMark(null, ...(g.status === 'client' ? ['hourglass', 'orange'] : g.urgent ? ['bolt', 'pink'] : g.escalation ? ['flag', 'pink'] : g.task ? ['check-circle', 'navy'] : ['list', 'navy']));
}
// The deadline in words only repeats the leaf beside it ("היום עד 14:00", "מחר", "עד יום ה׳,
// 22.10"): it stays in the card for whoever does not see the leaf, and is not drawn twice.
// What the leaf does not say stays a pill: how late, whose turn, "ממתין ללקוח", a meeting.
const echoesLeaf = (g, when) => !!g.dueAt && g.status !== 'overdue' && g.status !== 'client' && when !== MEETING_WORDS;

// Ilai's new logo is his only item in process 5 (the owner, 20.10.2026): a card of 5 that
// holds only it is named "לוגו חדש" and opens the client's files, where the logo goes up,
// not the characterization (that is what the rest of 5, the access, is done from).
const logoOnly = (g) => !g.task && checkable(g).length > 0 && checkable(g).every((e) => baseKeyOf(e.item.key) === 'p05.newlogo');
const procTitle = (g) => (logoOnly(g) ? `${g.proc.num} · לוגו חדש` : procLabel(g.proc));
// One line of a card: its tick (or the page it is done on), and what stands beside it.
// `label`: a shorter name where the card lays its lines out its own way (process 6's page setup).
function rowOf(e, label = null) {
  const id = `w-${e.client.id}-${e.task ? e.task.id : e.item.key}`.replace(/[^\w-]/g, '_');
  return h('li', { class: `witem${e.task && briefDetails(e.task) ? ' has-brief' : ''}` },
    h('label', { class: 'wrow', for: id },
      tickOf(e, id),
      h('span', { class: 'wlabel' }, label || entryLabel(e))),
    viaLine(e),
    fixLine(e),
    fixAsk(e),
    e.task ? briefDetails(e.task) : null);
}
// Process 6 (Ofir's since 28.10.2026): the check of the logins and the page setup, in two
// short parts (app/access-check-ui.js); its statuses in the vault mark the check by themselves.
const accessCtx = (g) => ({
  checks: checks[g.client.id] || {},
  mayMark: scope === 'office' && !viewerError,
  refresh: cardsChanged,
  onMarked: (row) => { (checks[g.client.id] ||= {})[row.item_key] = row; states.delete(g.client.id); cardsChanged(); },
});
const listOf = (g, ticks) => (isAccessCard(g) ? accessPanel(g, { checks: checks[g.client.id] || {}, row: rowOf })
  : h('ul', { class: 'wlist' }, ...ticks.map((e) => rowOf(e))));
const shortcutOf = (g) => (!g.proc ? null : logoOnly(g) ? h('a', { class: 'btn btn-sm ik-go files-go', href: clientUrl(g.client.id, '#fl-slot') }, 'תיק הלקוח')
  : intakeShortcut(g.proc.id, g.client.id, { checks: checks[g.client.id] || {}, scope, me }));
function compactCard(g, person) {
  const href = clientUrl(g.client.id, g.proc ? `#${g.proc.id}` : '#tasks');
  const owners = g.task ? [g.task.owner] : [...new Set(g.entries.flatMap((e) => e.item.owners))];
  const bulk = bulkFor(g);
  const safe = g.key.replace(/[^\w-]/g, '_');
  const waitId = `wl-${safe}`;
  const panelId = `wd-${safe}`;
  const canWait = !g.task && !g.proc.recurring && !isFormCard(g) && (scope === 'office' || CLIENT_PROCS.has(baseId(g.proc)));
  // An entry that waits for a detail of the client is not a tick: it is the line above the items.
  const ticks = checkable(g);
  const need = needLine(g);
  const n = ticks.length;
  const one = n === 1 && !need;
  const shortcut = shortcutOf(g);
  const start = g.task && g.urgent ? taskStart(g.task) : null;
  const needsStart = !!start?.querySelector('button');
  // The action in words: the task, or the process (a single item is named by its own check).
  const what = g.task ? g.task.title : procTitle(g);
  const sub = g.task ? [isEscalation(g.task) ? null : 'משימה', TASK_SOURCES[g.task.source]].filter(Boolean).join(' · ') : one || !n ? '' : n === 1 ? 'פריט אחד לסימון' : `${n} פריטים לסימון`;
  const rows = () => (one ? h('ul', { class: 'wlist' }, ...ticks.map((e) => rowOf(e))) : listOf(g, ticks));
  // "בוצע" (3.11.2026): the button is the action, its items fold under it, the rest stay rows.
  const done = oneButton(g, bulk) && !needsStart;
  const [bulkTicks, restTicks] = done ? splitByBulk(bulk, ticks) : [[], ticks];
  // The one action: "התחלתי" on an urgent task; "בוצע" for the items closed together; the
  // form the process is worked in; the single item's own check; or the list of items, which opens here.
  const listIsAction = !done && !needsStart && !shortcut && !one && n > 0;
  const single = !done && !needsStart && !shortcut && one;
  if (shortcut && !done) shortcut.classList.add('wc-go');
  const extras = [
    g.dueAt ? h('p', { class: 'wc-due num' }, `יעד: ${formatWhen(g.dueAt)}`) : null,
    !person ? peopleChips(owners) : null,
    claimControl(g, person),
    g.task ? taskMeta(g.task) : null,
    g.status === 'client' ? waitLine(g.wait, waitId) : null,
    (bulk && !done) || canWait ? h('div', { class: 'wproc-acts' },
      bulk && !done ? h('button', {
        type: 'button', class: 'btn btn-sm btn-ghost bulk-btn',
        'aria-label': `סימון ${bulk.items.length} פריטים כבוצעו בתהליך ${procLabel(g.proc)}`,
        onclick: (ev) => bulkMark(g, bulk, ev.currentTarget),
      }, g.proc.bulkWord ? `${g.proc.bulkWord} (${bulk.items.length})` : bulk.whole ? `סימון כל התהליך כבוצע (${bulk.items.length})` : `סימון כל הפריטים שלי כבוצעו (${bulk.items.length})`) : null,
      canWait && g.status !== 'client' ? h('button', { type: 'button', class: 'btn-text', onclick: () => openWait(g) }, 'ממתין ללקוח') : null,
      canWait && g.status === 'client' ? h('button', { type: 'button', class: 'btn-text', onclick: () => endWait(g) }, 'סיום המתנה') : null) : null,
    done || single || !n ? null : rows(),
  ].filter(Boolean);
  const open = openCards.has(g.key);
  const panel = extras.length ? h('div', { class: 'wc-panel', id: panelId, hidden: !open }, ...extras) : null;
  const toggle = (label, cls) => h('button', {
    type: 'button', class: cls, 'aria-expanded': String(open), 'aria-controls': panelId,
    'aria-label': `${label}: ${g.client.name}, ${what}`,
    onclick: (ev) => {
      const now = panel.hidden;
      panel.hidden = !now;
      if (now) openCards.add(g.key); else openCards.delete(g.key);
      for (const b of ev.currentTarget.closest('.wproc').querySelectorAll('[aria-controls]')) b.setAttribute('aria-expanded', String(now));
      if (now) panel.querySelector('.cbx:not(:disabled), button, a')?.focus();
    },
  }, label);
  const when = whenWords(g);
  // Whoever may not make the link (a viewer of somebody else's list) keeps the plain row.
  const link = linkLine(g, single ? ticks[0] : null);
  return h('li', { class: `wproc wc k-pc pc${g.late ? ' k-pc-late' : ''} s-${shownStatus(g)}${g.urgent || g.escalation ? ' is-urgent' : ''}`, 'data-key': g.key },
    h('div', { class: 'k-pc-top' },
      markOf(g),
      h('div', { class: 'k-pc-body' },
        h('div', { class: 'wc-head', 'aria-describedby': g.wait ? waitId : null },
          h('a', { class: 'wclient', href }, clientLabel(g.client)),
          isAuto(g.client) ? h('span', { class: 'auto-tag' }, 'חדש') : null,
          g.task ? taskBadge(g.task) : null),
        h('div', { class: 'wc-what' },
          // A single task is named by its own check below; its kind is the line here.
          h('p', { class: 'wc-title' }, single && g.task ? h('span', { class: 'wc-sub' }, sub || 'משימה') : [what, sub ? h('span', { class: 'wc-sub' }, ` · ${sub}`) : null])),
        when ? h('span', { class: `wc-when s-${g.turn || g.send ? 'client' : shownStatus(g)}${echoesLeaf(g, when) ? ' is-echo' : ''}` }, when) : null),
      panel && !listIsAction ? toggle('פירוט', 'btn-text wc-more') : null),
    need, // a detail of the client that is still missing, set from here
    zoomFixesLine(g), // 13: were fixes left after the Zoom?
    link, // the link this step sends to the client, with its "סיימתי" in the same row
    start, // "התחלתי", or when it was pressed
    done ? doneBox(g, bulk, bulkTicks) : null, // "בוצע", and its checklist folded under it
    done && restTicks.length ? h('ul', { class: 'wlist wc-rest' }, ...restTicks.map((e) => rowOf(e))) : null,
    shortcut,
    single && !link ? rows() : null,
    listIsAction ? toggle(`הצגת הפריטים (${n})`, 'btn btn-sm wc-go wc-open') : null,
    panel);
}

function groupCard(g, person) {
  if (!fullView()) return compactCard(g, person);
  // A reported exception is named by its badge; its reason is the task's own title below.
  const title = g.task ? (isEscalation(g.task) ? null : ['משימה', TASK_SOURCES[g.task.source]].filter(Boolean).join(' · ')) : procTitle(g);
  const href = clientUrl(g.client.id, g.proc ? `#${g.proc.id}` : '#tasks');
  const owners = g.task ? [g.task.owner] : [...new Set(g.entries.flatMap((e) => e.item.owners))];
  const bulk = bulkFor(g);
  const done = oneButton(g, bulk);
  const [bulkTicks, restTicks] = done ? splitByBulk(bulk, checkable(g)) : [[], checkable(g)];
  const waitId = `wl-${g.key}`.replace(/[^\w-]/g, '_');
  // 'own' roles mark a wait only where the client is part of their work (approvals, corrections).
  const canWait = !g.task && !g.proc.recurring && !isFormCard(g) && (scope === 'office' || CLIENT_PROCS.has(baseId(g.proc)));
  // The whole card of the full list: the same head as the short one (the leaf, who, what,
  // the state), and under it everything the short card folds.
  return h('li', { class: `wproc k-pc pc pc-full${g.late ? ' k-pc-late' : ''} s-${shownStatus(g)}${g.urgent || g.escalation ? ' is-urgent' : ''}`, 'data-key': g.key },
    h('div', { class: 'k-pc-top' },
      markOf(g),
      h('div', { class: 'wproc-h k-pc-body', 'aria-describedby': g.wait ? waitId : null },
        h('a', { class: 'wclient', href }, clientLabel(g.client)),
        isAuto(g.client) ? h('span', { class: 'auto-tag' }, 'חדש') : null,
        g.task ? taskBadge(g.task) : null,
        title ? h('span', { class: 'wtitle' }, title) : null,
        person ? null : peopleChips(owners),
        // The leaf beside it shows this moment: the sentence stays for whoever does not see it.
        g.dueAt ? h('span', { class: `num pc-due${g.status !== 'client' ? ' is-echo' : ''}` }, `יעד: ${formatWhen(g.dueAt)}`) : null,
        g.status === 'overdue' && !g.late ? h('span', { class: 'sbadge s-today' }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), whenWords(g)) : statusBadge(g.status, g.dueAt),
        claimControl(g, person))),
    g.task ? taskMeta(g.task) : null,
    g.task && g.urgent ? taskStart(g.task) : null,
    needLine(g),
    zoomFixesLine(g),
    linkLine(g),
    shortcutOf(g),
    g.status === 'client' ? waitLine(g.wait, waitId) : null,
    done ? doneBox(g, bulk, bulkTicks) : null,
    bulk || canWait ? h('div', { class: 'wproc-acts' },
      bulk && !done ? h('button', {
        type: 'button', class: 'btn btn-sm btn-ghost bulk-btn',
        'aria-label': `סימון ${bulk.items.length} פריטים כבוצעו בתהליך ${procLabel(g.proc)}`,
        onclick: (ev) => bulkMark(g, bulk, ev.currentTarget),
      }, g.proc.bulkWord ? `${g.proc.bulkWord} (${bulk.items.length})` : bulk.whole ? `סימון כל התהליך כבוצע (${bulk.items.length})` : `סימון כל הפריטים שלי כבוצעו (${bulk.items.length})`) : null,
      canWait && g.status !== 'client' ? h('button', { type: 'button', class: 'btn-text', onclick: () => openWait(g) }, 'ממתין ללקוח') : null,
      canWait && g.status === 'client' ? h('button', { type: 'button', class: 'btn-text', onclick: () => endWait(g) }, 'סיום המתנה') : null) : null,
    done && !restTicks.length ? null : listOf(g, restTicks));
}

// ── One card per client (Ofir; the owner, 20.10.2026) ──
// Several open processes of his in one client (4, 5 and 8 after a characterization) are
// one card: the client once, and under it each process as it was, with its own action.
// Joined within one group of the list only, so nothing moves to another heading.
const joinsByClient = (person) => person === 'ofir';
function joinByClient(list) {
  const by = new Map();
  for (const g of list) {
    const k = g.task ? g.key : `client:${g.client.id}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(g);
  }
  return [...by.values()].map((subs) => (subs.length < 2 ? subs[0] : {
    ...subs[0], key: `client:${subs[0].client.id}:${subs.map((s) => s.proc.id).join('+')}`, joined: subs,
    late: subs.some((s) => s.late), entries: subs.flatMap((s) => s.entries),
  }));
}
function joinedCard(m, person) {
  const nums = m.joined.map((s) => s.proc.num).join(', ');
  return h('li', { class: `wproc wc k-pc pc wc-joined${m.late ? ' k-pc-late' : ''} s-${shownStatus(m)}`, 'data-key': m.key },
    h('div', { class: 'k-pc-top' },
      markOf(m),
      h('div', { class: 'k-pc-body' },
        h('div', { class: 'wc-head' }, h('a', { class: 'wclient', href: clientUrl(m.client.id) }, clientLabel(m.client)),
          isAuto(m.client) ? h('span', { class: 'auto-tag' }, 'חדש') : null),
        h('div', { class: 'wc-what' }, h('p', { class: 'wc-title' }, `${m.joined.length} תהליכים פתוחים`, h('span', { class: 'wc-sub' }, ` · ${nums}`))))),
    h('ul', { class: 'wprocs wc-subs' }, ...m.joined.map((s) => groupCard(s, person))));
}
const cardOf = (g, person) => (g.drives ? driveCard(g) : g.joined ? joinedCard(g, person) : groupCard(g, person));

// ── Lior: the drive back from a shoot day, for all its clients at once (the owner, 20.10.2026) ──
// "ליאור החזיר את הכונן" (22א) is one drive for every client of that shoot day: their
// cards are one, "החזרת כונן: N לקוחות", with a tick per client and one for all of them.
const isDriveOnly = (g) => !g.task && baseId(g.proc) === 'p22a' && checkable(g).length > 0 && checkable(g).every((e) => baseKeyOf(e.item.key) === 'p22a.drive');
const shootDayOf = (g) => { const d = parseDate((g.proc.ctx || g.client).shoot_at); return d ? dayIso(d) : null; };
function joinDrives(list) {
  const days = new Map();
  for (const g of list) {
    const day = isDriveOnly(g) ? shootDayOf(g) : null;
    if (day) { if (!days.has(day)) days.set(day, []); days.get(day).push(g); }
  }
  const out = [];
  const done = new Set();
  for (const g of list) {
    const day = isDriveOnly(g) ? shootDayOf(g) : null;
    const subs = day ? days.get(day) : null;
    if (!subs || subs.length < 2) { out.push(g); continue; }
    if (done.has(day)) continue;
    done.add(day);
    out.push({ ...subs[0], key: `drive:${day}`, drives: subs, day, late: subs.some((s) => s.late), entries: subs.flatMap((s) => checkable(s)) });
  }
  return out;
}
function driveCard(m) {
  const n = m.drives.length;
  return h('li', { class: `wproc wc k-pc pc wc-drives${m.late ? ' k-pc-late' : ''} s-${shownStatus(m)}`, 'data-key': m.key },
    h('div', { class: 'k-pc-top' },
      markOf(m),
      h('div', { class: 'k-pc-body' },
        h('div', { class: 'wc-what' }, h('p', { class: 'wc-title' }, `החזרת כונן: ${n} לקוחות`,
          h('span', { class: 'wc-sub' }, ` · יום הצילום ${dayShort(m.day)}`))),
        whenWords(m) ? h('span', { class: `wc-when s-${shownStatus(m)}${echoesLeaf(m, whenWords(m)) ? ' is-echo' : ''}` }, whenWords(m)) : null)),
    h('ul', { class: 'wlist' }, ...m.entries.map((e) => {
      const id = `w-${e.client.id}-${e.item.key}`.replace(/[^\w-]/g, '_');
      return h('li', { class: 'witem' }, h('label', { class: 'wrow', for: id }, tickOf(e, id), h('span', { class: 'wlabel' }, clientLabel(e.client))));
    })),
    me ? h('div', { class: 'wproc-acts' }, h('button', {
      type: 'button', class: 'btn btn-sm wc-go drive-all', onclick: (ev) => driveAll(m, ev.currentTarget),
    }, `הכונן הוחזר לכל ה־${n}`)) : null);
}
async function driveAll(m, btn) {
  btn.disabled = true;
  const marked = [];
  try {
    for (const e of m.entries) {
      const row = await setCheck(e.client.id, e.item.key, 'done');
      (checks[e.client.id] ||= {})[e.item.key] = row;
      states.delete(e.client.id);
      marked.push(e);
    }
  } catch (err) {
    toast(`${marked.length ? `סומנו ${marked.length}, ` : ''}השאר לא נשמרו. ${errorText(err)}`);
  }
  changed();
  renderMine();
  if (marked.length) {
    toast(`סומן: הכונן הוחזר (${marked.length} לקוחות).`, { label: 'ביטול', run: async () => {
      try {
        for (const e of marked) { await clearCheck(e.client.id, e.item.key); delete checks[e.client.id][e.item.key]; states.delete(e.client.id); }
        toast('הסימון בוטל.');
      } catch (err) { toast(`הביטול לא נשמר. ${errorText(err)}`); }
      changed();
      renderMine();
    } });
  }
}

// An urgent task: "התחלתי" within 30 office minutes, or it goes back to Lior
// (decision 9; the reminder engine watches started_at, stamped by the database).
function taskStart(t) {
  if (!('started_at' in t)) return null; // before migration 20260930110001
  if (t.started_at) return h('p', { class: 'task-start' }, `${t.owner === me ? 'התחלת' : 'התחיל/ה'} ${formatStamp(t.started_at)}`);
  if (t.owner !== me) return null;
  return h('p', { class: 'task-start' },
    h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: (ev) => startTask(t, ev.currentTarget) }, 'התחלתי'),
    h('span', { class: 'hint' }, 'בלי ״התחלתי״ תוך 30 דקות עבודה, המשימה עוברת לליאור.'));
}
async function startTask(t, btn) {
  btn.disabled = true;
  try {
    Object.assign(t, await setTaskStarted(t.id, true));
    changed();
  } catch (err) {
    btn.disabled = false;
    toast(`הסימון לא נשמר. ${errorText(err)}`);
    return;
  }
  renderKeepingFocus();
  toast(`נרשם שהתחלת: ${t.title}`);
}

// The icon square of each group's heading (app/kit.js): the colour is in the icon only.
const GROUP_ICON = {
  urgent: ['bolt', 'pink'], escalation: ['flag', 'pink'], overdue: ['alert', 'pink'], today: ['sun', 'orange'], tomorrow: ['calendar', 'blue'],
  week: ['calendar', 'navy'], later: ['calendar', 'navy'], client: ['hourglass', 'purple'], soon: ['clock', 'teal'],
};
// The order of the list: urgent first of all, then what is late, then what is due today, then the rest
// ("מה עליי היום", the owner, 30.12.2026; docs/ops.md, section 166). From 20.10.2026 until then today came
// before late; since late counts in whole business days (section 162) it is rare and comes first, and
// more than LATE_INLINE of it is still one counted line to the "באיחור" tab.
const BUCKETS = [['urgent', 'דחוף'], ['escalation', 'חריגות שדווחו'], ['overdue', 'באיחור'], ['today', 'היום'], ['tomorrow', 'מחר'], ['week', 'השבוע'], ['later', 'בהמשך'], ['client', 'ממתין ללקוח']];
// On my own list, more late things than this are one counted line to the "באיחור" tab
// instead of their cards (the owner, 20.10.2026); this many or fewer stay cards.
const LATE_INLINE = 3;

// Clients the signing trigger opened, shown to Irit and to the whole-team view (spec §10).
function autoBanner() {
  const list = clients.filter(isAuto).sort((a, b) => new Date(b.deal_at) - new Date(a.deal_at));
  if (!list.length) return null;
  const now = new Date();
  return h('div', { class: 'auto-banner', role: 'status' },
    ...list.slice(0, 3).map((c) => {
      const q = quoteInfo.get(c.quote_id);
      const at = q?.signed_at || c.created_at;
      return h('p', {},
        `לקוח חדש נפתח אוטומטית: ${c.name}`,
        q ? [' · הסכם ', h('bdi', { class: 'num', dir: 'ltr' }, q.number)] : null,
        `${at ? ` · לפני ${lateBy(new Date(at), now)}` : ''} `,
        h('a', { href: clientUrl(c.id) }, 'לכרטיס'));
    }),
    list.length > 3 ? h('p', { class: 'muted' }, `ועוד ${list.length - 3}`) : null);
}

// ── Coming up: not checkable yet ─────────────
// Processes of the person with a known start in the next 30 days, one card per
// client and shoot round. For the photographer these are the coming shoot days.
// A process of the shoot day itself (in any round), not one that merely starts from it.
const SHOOT_DAY = new Set(PROCESSES.filter((p) => p.phase === 'shoot').map((p) => p.id));
const onShootDay = (proc) => SHOOT_DAY.has(proc.id.replace(/^r\d+-/, ''));
function upcomingGroups(person, now = new Date()) {
  const groups = new Map();
  for (const c of clients) {
    for (const s of upcomingFor(person, c, stateOf(c), now)) {
      const round = Number(roundOf(s.proc) || 1);
      const k = `${c.id}:${round}`;
      if (!groups.has(k)) groups.set(k, { key: k, client: c, round, shootAt: null, startAt: s.startAt, list: [] });
      const g = groups.get(k);
      g.list.push(s);
      if (s.startAt < g.startAt) g.startAt = s.startAt;
      if (onShootDay(s.proc)) g.shootAt = parseDate((s.proc.ctx || c).shoot_at);
    }
  }
  return [...groups.values()].sort((a, b) => a.startAt - b.startAt);
}

function upcomingCard(g) {
  // A leaf of the calendar says when; the row says whose and what (the owner, 13.10.2026).
  const at = g.shootAt || g.startAt;
  const kind = [g.shootAt ? 'יום צילום · הגעת המשפיענים' : null, g.round > 1 ? `סבב ${g.round}` : null].filter(Boolean).join(' · ');
  return leafRow(dateLeaf(leafOf(at)), [
    h('a', { class: 'wclient', href: clientUrl(g.client.id, `#${g.list[0].proc.id}`) }, clientLabel(g.client)),
    kind ? h('span', { class: 'soon-kind' }, kind) : null,
    g.shootAt && g.client.address ? h('span', { class: 'soon-what' }, `כתובת: ${g.client.address}`) : null,
    h('ul', { class: 'soon-list' }, ...g.list.map((s) => h('li', {},
      h('span', {}, `${s.proc.num} · ${s.proc.title}`),
      // Said only when this item starts at another moment than the leaf shows.
      +s.startAt !== +at ? h('span', { class: 'num soon-at' }, ` · ${formatWhen(s.startAt)}`) : null))),
  ], { tag: 'li', cls: 'soon-card', data: { key: `soon:${g.key}` } });
}

// Open for 'own' views (it is often all they have this week); folded in the office.
function upcomingSection(list, open) {
  if (!list.length) return null;
  const title = 'בקרוב · עוד אין מה לסמן';
  const n = h('span', { class: 'n' }, String(list.length));
  const body = h('ul', { class: 'wprocs' }, ...list.map(upcomingCard));
  if (!fullView()) capList(body, MINE_CAP, 'mine:soon');
  if (open) return h('section', { class: 'wgroup g-soon', 'aria-label': title }, h('h2', { class: 'wgroup-h' }, title, n), body);
  return h('details', { class: 'wgroup g-soon' }, h('summary', { class: 'wgroup-h' }, title, n), body);
}

// The one line at the top of "המשימות שלי" while I have old clients to take in, and
// under the list what I left open on clients still in landing (no clock, no colour).
function renderLanding(flow = []) {
  const now = new Date();
  const line = $('land-line');
  const quiet = $('land-quiet');
  const mine = !!me;
  const list = mine && intake.ready ? intakeFor(me, clients, checks, intake.marks, intake.done, now) : [];
  const left = intakeLeft(list);
  // The owners: how many are still in landing, and where they activate.
  const total = !me && scope === 'office' && !viewerError ? landingBoard(clients, checks, intake.marks, intake.done, now).total : 0;
  // Work that waits for me on the clients still in landing, each a counted line to the
  // page it is done on: said plainly, with no clock and no colour (section 46).
  const quietLines = flow.filter((f) => f.bucket === 'landing');
  line.hidden = !left && !total && !quietLines.length;
  // Each is a solid counted line (app/kit.js; section 50): a big number, one sentence, a button.
  const lines = [left ? countedLine({ n: left, tone: 'landing', cls: 'land-line', href: 'landing.html', cta: 'לקליטה',
    text: left === 1 ? 'יש לקוח קיים אחד לקלוט' : `יש ${left} לקוחות קיימים לקלוט` })
    : total ? countedLine({ n: total, tone: 'landing', cls: 'land-line', href: 'owner.html#landing', cta: 'להפעלה',
      text: total === 1 ? 'לקוח קיים אחד עדיין בקליטה' : `${total} לקוחות קיימים עדיין בקליטה` }) : null,
  ...quietLines.map((f) => countedLine({ id: `flow-${f.id}`, n: f.n, text: f.text, cta: f.cta, href: f.href, tone: 'landing', cls: 'land-line flow-line is-landing', data: { flow: f.id } }))].filter(Boolean);
  // Two lines or more fold into one, "בקליטה (N)", that opens onto the same lines (the
  // owner, 20.10.2026): N is how many things wait, each line counted once.
  fill(line, lines.length < 2 ? lines : h('details', {
    class: 'land-fold', id: 'land-fold', open: landFoldOpen, ontoggle: (ev) => { landFoldOpen = ev.currentTarget.open; },
  },
  h('summary', { class: 'k-line k-line-landing land-fold-s' },
    h('b', { class: 'k-num', 'data-n': String(lines.length), 'aria-hidden': 'true' }),
    h('strong', { class: 'k-line-t' }, h('b', { class: 'sr-only' }, `${lines.length} `), 'דברים בקליטה', h('small', { class: 'k-line-sub' }, h('i', { class: 'k-sep' }, ' · '), 'בלי שעון')),
    h('span', { class: 'k-go il-fold-go' }, h('span', { class: 'il-fold-open' }, 'הצגה'), h('span', { class: 'il-fold-close' }, 'הסתרה'))),
  h('div', { class: 'land-fold-list' }, ...lines)));
  const rest = mine ? quietWork(me, clients, checks, intake.marks, intake.done, now) : [];
  const n = rest.reduce((sum, x) => sum + x.items.length, 0);
  quiet.hidden = !n;
  fill(quiet, n ? h('details', { class: 'wgroup g-landing' },
    h('summary', { class: 'wgroup-h' }, 'בקליטה · בלי שעון', h('span', { class: 'n' }, String(n))),
    h('p', { class: 'hint' }, 'פריטים שאמרת שעדיין פתוחים, בלקוחות שעוד לא הופעלו. אפשר לעבוד עליהם ולסמן בכרטיס הלקוח; המועד יתחיל ביום ההפעלה.'),
    h('ul', { class: 'land-quiet-list' }, ...rest.map((x) => h('li', { class: 'k-pc' },
      h('div', { class: 'k-pc-top' },
        cardMark(null, 'inbox', 'navy'),
        h('div', { class: 'k-pc-body' },
          h('a', { class: 'wclient', href: clientUrl(x.client.id) }, clientLabel(x.client)),
          h('ul', { class: 'k-inset' }, ...x.items.map((i) => h('li', {}, i.label))))))))) : null);
}

// One counted line of work that is done on another page: what waits and how many. The
// whole row is the link to the place (one sentence, 44px and up).
// A line with a clock carries the colour of its urgency: late (and urgent), today, or plain.
const FLOW_TONE = { urgent: 'late', escalation: 'late', overdue: 'late', today: 'today' };
function flowCard(f) {
  return h('li', { class: 'wproc flow-card', 'data-flow': f.id },
    countedLine({ id: `flow-${f.id}`, n: f.n, text: f.text, cta: f.cta, href: f.href, tone: f.tone || FLOW_TONE[f.bucket] || 'plain', cls: 'flow-line' }));
}

// ── The kit on the cards of "המשימות שלי" (docs/ops.md, section 50) ──
// Every card above the list is drawn by its own module, which other pages use too. Here,
// on this screen only, each card's heading takes its icon square as it is drawn: one
// table, and the modules stay as they are. (The squares are added in the same turn the
// card is drawn, before the page is painted, so nothing moves.)
const CARD_ICONS = [
  ['#now-h', 'clock', 'orange'], ['#staff-tasks-h', 'megaphone', 'purple'], ['#sn-h', 'flag', 'pink'], ['#deals-h', 'handshake', 'green'], ['#approvals-h', 'file', 'blue'],
  ['#metricool-h', 'chart', 'teal'], ['#wa-card-h', 'chat', 'green'], ['#cal-h', 'calendar', 'blue'], ['#myq-h', 'question', 'purple'],
  ['#mc-h', 'loop', 'teal'], ['#il-h', 'image', 'purple'], ['.g-soon > .wgroup-h', 'clock', 'teal'], ['.g-landing > .wgroup-h', 'inbox', 'navy'],
  // The other tabs (docs/ops.md, section 52). "בקרה יומית": each part of the control.
  ['#ctl-urgent', 'bolt', 'pink'], ['#ctl-esc', 'flag', 'orange'], ['#rv-h', 'check-circle', 'blue'], ['#ctl-people', 'users', 'teal'], ['#ctl-late', 'alert', 'pink'],
  ['#ctl-wait', 'hourglass', 'orange'], ['#ctl-status', 'file', 'purple'], ['#ctl-editors', 'scissors', 'blue'], ['#ctl-health', 'shield', 'green'],
  // The numbers: mine, by process, the weekly call, the team.
  ['.perf-me > .wgroup-h', 'user', 'purple'], ['.perf-team > .wgroup-h', 'users', 'teal'], ['.perf > h2.wgroup-h:first-of-type', 'chart', 'blue'], ['.perf > h2.wgroup-h:last-of-type', 'phone', 'green'],
  // The clients: one square per client, by what the row already says (late, in landing, or neither).
  ['.crow:has(.s-overdue) > .cname', 'alert', 'pink', 'md'], ['.crow:has(.tag-landing) > .cname', 'inbox', 'navy', 'md'], ['.crow > .cname', 'user', 'blue', 'md'],
];
function dressCards(root = $('app')) {
  for (const [sel, name, tone, size = 'sm'] of CARD_ICONS) for (const el of root.querySelectorAll(sel)) headIcon(el, name, tone, { size, end: true });
  // The notifications card says its state in its heading: blocked or missing is the pink one.
  for (const el of root.querySelectorAll('h2#push-h')) headIcon(el, /חסומות|לא /.test(el.textContent) ? 'bell-off' : 'bell', /חסומות|לא /.test(el.textContent) ? 'pink' : 'blue', { size: 'sm', end: true });
}
new MutationObserver(() => dressCards()).observe($('app'), { childList: true, subtree: true });

// ── "באיחור": the tab, and the list with the late items alone (docs/ops.md, section 50) ──
// Whoever has "המשימות שלי" of their own has the tab, only while something is late: what
// this person holds past its deadline (app/late-chain.js: the same answer as the
// reminders and the owners' table), and each counted line that sits in "באיחור" (a line
// is one thing to do, so it counts once, whatever its own number).
const flowOfMe = (now = new Date()) => (me && !viewerError ? once('flow', () => joinDecisions(flowLines({ viewer: { me, scope, error: viewerError }, clients, checks, stateOf, tasks, reviews, extra: flowExtra, now }))) : []);
const hasLateTab = () => SHOW_LATE && !!me && !viewerError && !managing && !deskNoMine();
function lateOfMe(flow = flowOfMe()) {
  const lines = flow.filter((f) => f.bucket === 'overdue');
  const items = lateState().items(me);
  return { lines, items, n: lines.length + items.length };
}
// The tab stays while it is the open view (the last item was just closed there), and goes when it is left.
let lateStays = false;
let lateN = 0; // the number the tab was last given
function syncLateTab() {
  const tab = $('tab-late');
  const n = hasLateTab() ? lateOfMe().n : 0;
  lateN = n;
  if (view !== 'late') lateStays = false;
  tab.hidden = !(hasLateTab() && (n > 0 || lateStays));
  $('tab-late-n').textContent = n ? String(n) : '';
  $('tab-late-n').hidden = !n;
  return n;
}
// A late item with no card in this person's list (they hold the process, and its open
// item is another's to tick): a plain row to the place, so the count is what is listed.
function lateRow(x) {
  return h('li', { class: 'wproc wc k-pc k-pc-late pc s-overdue late-row', 'data-key': lateKey(x) },
    h('div', { class: 'k-pc-top' },
      cardMark(x.dueAt ? { ...leafFar(x.dueAt), tone: 'pink' } : null, 'alert', 'pink'),
      h('div', { class: 'k-pc-body' },
        h('div', { class: 'wc-head' }, h('a', { class: 'wclient', href: clientUrl(x.cid, x.procId ? `#${x.procId}` : '#tasks') }, x.name)),
        h('div', { class: 'wc-what' }, h('p', { class: 'wc-title' }, x.what)),
        h('span', { class: 'wc-when s-overdue' }, `באיחור ${lateBy(x.dueAt, new Date())}`))),
    h('a', { class: 'btn btn-sm wc-go', href: clientUrl(x.cid, x.procId ? `#${x.procId}` : '#tasks') }, 'לכרטיס הלקוח'));
}
function renderLate(flow) {
  const wrap = $('mine-list');
  for (const id of ['mine-people', 'mine-tools', 'mine-foot']) fill($(id));
  $('mine-people').hidden = true;
  $('my-months').hidden = true;
  wrap.classList.toggle('is-short', !fullView());
  const { lines, items, n } = lateOfMe(flow);
  if (!n) {
    fill(wrap, emptyState({ icon: 'check-circle', tone: 'green', text: 'אין אצלך כרגע שום דבר באיחור.',
      action: h('button', { type: 'button', class: 'btn btn-sm', id: 'late-back', onclick: () => setView('mine', true) }, 'חזרה להמשימות שלי') }));
    return;
  }
  const work = workFor(me);
  const byKey = new Map(work.map((g) => [g.key, g]));
  // Ilai's own cards (the graphics, the Gantt, the final versions) hold his late work: the same cards, the late ones alone.
  const ilaiCtx = me === 'ilai' ? { clients, checks, stateOf, me, viewer: { me, scope, error: viewerError }, refresh: cardsChanged } : null;
  mineShares = !!ilaiCtx;
  const covered = ilaiCtx ? coveredByCard(ilaiCtx) : () => false;
  const ilai = ilaiCtx ? ilaiSection(ilaiCtx, new Set(items.map(lateKey))) : null;
  for (const g of work) watchAccess(g, accessCtx(g)); // process 6 closes by itself from the vault's statuses
  // Worst first: urgent, then the longest lateness (lateItems is sorted by its deadline).
  const cards = items.map((x) => byKey.get(lateKey(x)) || x).filter((g) => !(g.key && covered(g)))
    .sort((a, b) => (a.key && b.key ? worstFirst(a, b) : 0));
  fill(wrap,
    sectionHead({ icon: 'alert', tone: 'pink', id: 'late-h', title: n === 1 ? 'דבר אחד באיחור אצלך' : `${n} דברים באיחור אצלך`,
      hint: 'מהמאוחר ביותר. מסמנים כאן בדיוק כמו ב״המשימות שלי״, והם נשארים גם שם.' }),
    ilai,
    h('ul', { class: 'wprocs late-list', 'aria-labelledby': 'late-h' }, ...lines.map(flowCard), ...(joinsByClient(me) || me === 'lior' ? [...(me === 'lior' ? joinDrives : joinByClient)(cards.filter((g) => g.key)), ...cards.filter((g) => !g.key)] : cards).map((g) => (g.key ? cardOf(g, me) : lateRow(g)))));
}

// A card read or wrote something of its own that the list stands on (the notifications'
// card: on or off; Ilai's cards: the files, the access, a mark): the list is drawn again.
// When another view is open, it is only no longer kept as built; while a reload is on
// its way, the reload draws (see `load`).
function cardsChanged() {
  changed();
  if (loading) { owed = true; return; }
  owed = false;
  if (onMine() && !$('app').hidden && !busy()) renderKeepingFocus();
}

// The quiet line at the very bottom of "המשימות שלי" (26.10.2026; app/mine-connect.js): on
// the person's own list only (not the team's, not another person's; "באיחור" and the other
// tabs hide it in app/styles/push.css, as the line stands after the panel).
function paintConnect() {
  const ownList = scope === 'own' || personal || (!!me && (minePerson || null) === me);
  // Nothing to connect for whoever gets no notification (Shiel, 9.11.2026; SILENT_PEOPLE).
  paintConnectLine($('mine-connect'), { own: ownList && !viewerError && !isSilent(me) });
}

function renderMine() {
  drawn(view === 'late' ? 'late' : 'mine');
  mineShown = view === 'late' ? 'late' : 'mine';
  mineFor = mineKey();
  mineShares = false;
  syncLateTab(); // every redraw of the list (a tick, a refresh) keeps the tab's number with it
  paintCounts(null); // drawn again below, with the list's groups
  try { drawMine(); } finally { mineTabs.arrange(); }
}
function drawMine() {
  const wrap = $('mine-list');
  const own = scope === 'own' || scope === 'sales';
  paintConnect();
  rebuildClocks();
  paintNowBar();
  // What waits for me on another page (app/mine-flow.js): on my own list only.
  const showsMine = !!me && (own || personal || (minePerson || null) === me);
  const flow = showsMine || view === 'late' ? flowOfMe() : [];
  // "באיחור": the same panel with the list alone, and in it only what is late.
  const lateView = view === 'late' && hasLateTab();
  $('view-mine').classList.toggle('is-late', lateView);
  if (lateView) { $('land-line').hidden = true; $('land-quiet').hidden = true; renderLate(flow); return; }
  renderLanding(flow);
  if (own && !me) {
    $('mine-people').hidden = true;
    fill($('mine-people'));
    fill($('mine-tools'));
    fill($('mine-foot'));
    fill(wrap, h('p', { class: 'empty' }, viewerError ? VIEWER_UNKNOWN : 'לא הוגדר לך תפקיד בפרוטוקול, ולכן אין כאן רשימה. פנו למנהל המערכת.'));
    return;
  }
  // The personal profile of an owner: the cards above are what waits for them; the whole
  // team's list stays closed in one line until asked for (nothing is taken away).
  if (personal && !me) {
    $('mine-people').hidden = true;
    fill($('mine-people'));
    fill($('mine-tools'));
    fill($('mine-foot'));
    $('my-months').hidden = true;
    const n = workFor(null).length;
    fill(wrap, h('p', { class: 'team-fold', id: 'team-fold' },
      iconSquare('users', 'teal'),
      h('span', { class: 'team-fold-t' }, n ? `עבודת הצוות: ${n} פתוחים.` : 'עבודת הצוות: אין כרגע פריטים פתוחים.'),
      h('a', { class: 'btn btn-sm', id: 'team-open', href: '#team' }, 'הצגת עבודת הצוות')));
    return;
  }
  // An 'own' view is always the signed-in person's; the office can show anyone's. In the
  // personal profile the list is the person's own, and the others' are one tap away (#team).
  const mineOnly = own || personal;
  const person = mineOnly ? me : minePerson || null;
  $('mine-people').hidden = mineOnly;
  if (mineOnly) {
    fill($('mine-people'));
  } else {
    const opts = [...STAFF_PEOPLE().map((p) => [p.key, p.key === me ? `${p.name} (אני)` : p.name]), ['', 'כל הצוות']];
    const count = (k) => workFor(k || null).length;
    fill($('mine-people'),
      h('div', { class: 'chips-row wide-only' }, ...opts.map(([k, label]) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String((minePerson || '') === k),
        onclick: () => { minePerson = k; renderMine(); },
      }, label, h('span', { class: 'n' }, String(count(k)))))),
      h('label', { class: 'narrow-only person-select' }, h('span', {}, 'מציג:'),
        h('select', { class: 'input', id: 'mine-select', onchange: (ev) => { minePerson = ev.currentTarget.value; renderMine(); } },
          ...opts.map(([k, label]) => h('option', { value: k, selected: (minePerson || '') === k }, `${label} (${count(k)})`)))));
  }
  const full = fullView();
  $('mine-list').classList.toggle('is-short', !full);
  // The morning summary and the browser notifications fold on a short list.
  const tools = [!own && person ? summaryActions(person, 'mine') : null, person && person === me && !pushActive() ? notifyRow() : null].filter(Boolean);
  fill($('mine-tools'), full ? tools : null);
  // Under the list: the length of the list, and on a short one the tools.
  // On my own list neither adds anything (the owner, 20.10.2026): the notifications have
  // their card above, and there is one view; both stay on the team's list.
  fill($('mine-foot'), tools.length && !full && !mineOnly ? h('details', { class: 'mine-more' }, h('summary', {}, 'סיכום בוקר והתראות'), ...tools) : null, mineOnly ? null : viewToggle(),
    mineOnly && !own ? h('a', { class: 'btn-text', id: 'team-open', href: '#team' }, 'הרשימה של עובד אחר') : null);
  showMonths($('my-months'), { person, me, office: worksCycle({ me, scope, error: viewerError }), clients, stateOf, checks, short: !full });

  const nothing = person === me ? 'אין כרגע משהו פתוח אצלך.' : person ? `אין כרגע משהו פתוח אצל ${PEOPLE[person].name}.` : 'אין כרגע פריטים פתוחים.';
  // With no client at all the list is still not empty when something waits on another
  // page (a contract out for signature is there before its client exists; section 47).
  if (!clients.length && !flow.some((f) => f.bucket !== 'landing')) {
    fill(wrap, own ? emptyState({ text: nothing }) : emptyState({ icon: 'users', tone: 'blue', text: 'עדיין אין לקוחות. לקוח חדש נפתח בכפתור ״לקוח חדש״.' }));
    return;
  }
  // Ilai: the characterization day's card (and the rest of his graphics, the final
  // versions, the Gantt) comes first and replaces the process groups it covers.
  const ilaiCtx = person === 'ilai' ? { clients, checks, stateOf, me, viewer: { me, scope, error: viewerError }, refresh: cardsChanged } : null;
  mineShares = !!ilaiCtx;
  const ilai = ilaiCtx ? ilaiSection(ilaiCtx) : null;
  const covered = ilaiCtx ? coveredByCard(ilaiCtx) : () => false;
  if (ilai && !full) capList(ilai.querySelector('.il-list'), MINE_CAP, 'mine:ilai');
  // No duplicates (the owner, 20.10.2026): what has a card is not repeated in "בקרוב" (Ilai's
  // cards are not repeated in "עכשיו" either: shownClocks).
  // Lior's renewals (the owner, 20.10.2026): one line, "חידושים ב־90 יום: N", to the
  // renewals list (year.html#renewals, where each has its quote and process 34); the
  // cards of 34 are not laid out here one by one.
  // v17 (app/owners-v17.js): the renewals are Stav's items, each its own card; Lior has no such line.
  const renewsHere = person === 'lior' && !ownersV17();
  const renewing = (procId) => renewsHere && /^(r\d+-)?p34$/.test(String(procId || ''));
  const renewOpen = workFor(person).filter((g) => !g.task && renewing(g.proc.id));
  const renewN = renewsHere ? renewalsDue(clients, new Date()).length : 0;
  const renewLine = renewN || renewOpen.length ? flowCard({ id: 'renewals', n: renewN || renewOpen.length, href: 'year.html#renewals', cta: 'לחידושים', tone: renewOpen.length ? 'today' : 'plain',
    text: `חידושים ב־90 יום: ${renewN || renewOpen.length}` }) : null;
  const list = workFor(person).filter((g) => !covered(g) && !renewing(g.proc?.id));
  // Process 6: the vault's statuses close the check by themselves, also while its card is folded
  // behind "N דברים באיחור" or "הצג עוד" (app/access-check-ui.js).
  for (const g of list) watchAccess(g, accessCtx(g));
  const shownKeys = new Set(list.map((g) => g.key));
  const soonGroups = person ? upcomingGroups(person).map((g) => ({ ...g, list: g.list.filter((s) => !shownKeys.has(`${g.client.id}:${s.proc.id}`) && !renewing(s.proc.id) && !covered({ client: g.client, proc: s.proc })) })).filter((g) => g.list.length) : [];
  const soon = person ? upcomingSection(soonGroups, own) : null;
  // The person's own daily reviews: Irit's control (32) and, since 26.10.2026, her pass over the clients (33).
  const ownReviews = person ? OFFICE_REVIEWS.filter((r) => r.owner === person && reviewPending(r)) : [];
  const thursday = person && person === PASS_OWNER ? thursdayCard() : null;
  const banner = !person || person === 'irit' ? autoBanner() : null;
  // The counted lines with a clock sit in the group of their urgency, before its cards.
  const flowIn = (k) => flow.filter((f) => f.bucket === k).map(flowCard);
  const heldItems = person ? lateState().items(person) : [];
  // A contract that ended while the client is still active: Lior's to decide (and the owners see it).
  const ended = person === 'lior' || (!person && !me) ? contractsEnded(clients, new Date()) : [];
  const endedCards = ended.map((x) => contractCard(x, { viewer: { me, scope, error: viewerError }, href: clientUrl(x.cid, '#p34'), onDone: () => load() }));
  if (!list.length && !ownReviews.length && !thursday && !renewLine && !heldItems.length && !ended.length && !flow.some((f) => f.bucket !== 'landing')) {
    fill(wrap, banner, ilai, ilai ? null : emptyState({ text: nothing }), soon);
    return;
  }
  // The late items this person holds, as the tab counts them. One with no card of its own
  // here is a plain row of the group; Ilai's, inside his cards above, are said in one line.
  const listKeys = new Set(list.map((g) => g.key));
  const inCards = heldItems.filter((x) => covered({ client: { id: x.cid }, proc: x.procId ? { id: x.procId } : null, task: x.task })).length;
  const lateRows = heldItems.filter((x) => !renewing(x.procId) && !listKeys.has(lateKey(x)) && !covered({ client: { id: x.cid }, proc: x.procId ? { id: x.procId } : null, task: x.task })).map(lateRow);
  // My own long "באיחור": one counted line to its tab, which lists them all (the owner, 20.10.2026).
  const lateTotal = person === me && hasLateTab() ? lateOfMe(flow).n : 0;
  const lateFolded = !full && lateTotal > LATE_INLINE; // the full view is the whole list, as it was
  const lateNote = inCards ? h('li', { class: 'wproc late-note' }, h('p', { class: 'hint' },
    inCards === 1 ? 'אחד מהם נמצא בכרטיסים שלך למעלה.' : `${inCards} מהם נמצאים בכרטיסים שלך למעלה.`, ' ',
    person === me && hasLateTab() ? h('a', { href: '#late' }, 'הצגת כל האיחורים') : null)) : null;
  const today = dayIso(new Date());
  // A short list: each group shows its first cards and "הצג עוד" (kept per person and group).
  // The fixed lines before the cards (the counted lines with a clock and Irit's daily reviews,
  // one of a kind each) are always shown and are not counted in the cap: since her pass over
  // the clients (33) joined her control (32) on 26.10.2026, they could fill all five places of
  // "היום" and leave every card of her day behind "הצג עוד".
  const fixedOf = (k) => (k === 'client' ? 0 : flowIn(k).length) + (k === 'today' ? ownReviews.length : 0);
  const cap = (ul, k) => (full ? ul : capList(ul, MINE_CAP + fixedOf(k), `mine:${person || 'all'}:${k}`));
  // Thursday's pass is a fixed card of its own, right after urgent work.
  const counts = {}; // the number of each group, as its heading says it (the counts on top)
  const thuGroup = thursday ? h('section', { class: 'wgroup g-thu', 'aria-label': 'מעבר חובה של יום חמישי' }, h('ul', { class: 'wprocs' }, thursday)) : null;
  fill(wrap, banner, ilai, ...BUCKETS.flatMap(([k, title]) => [k === 'today' ? thuGroup : null, k === 'client' ? soon : null, (() => {
    let g = list.filter((x) => bucketFor(x) === k);
    if (k === 'urgent' || k === 'escalation') g = g.sort(byReported);
    if (k === 'overdue') g = g.sort(worstFirst);
    if (joinsByClient(person) && k !== 'client') g = joinByClient(g);
    if (person === 'lior' && k !== 'client') g = joinDrives(g);
    if (k === 'overdue' && lateFolded) {
      counts[k] = lateTotal;
      return h('section', { class: 'wgroup g-overdue g-late-line', 'aria-label': title },
        // What waits on another page stays its own line (it is one thing to do there); the cards are behind the line.
        h('ul', { class: 'wprocs' }, ...flowIn('overdue'), h('li', { class: 'wproc flow-card late-fold' },
          countedLine({ id: 'late-line', n: lateTotal, text: `${lateTotal} דברים באיחור אצלך`, cta: 'לשונית באיחור', href: '#late', tone: 'late', cls: 'late-line' }))));
    }
    const extra = [...(k === 'today' ? endedCards : []), ...(renewLine && k === (renewOpen.length ? 'today' : 'later') ? [renewLine] : []), ...(k === 'client' ? [] : flowIn(k)), ...(k === 'today' ? ownReviews.map(reviewCard) : []), ...(k === 'overdue' ? lateRows : [])];
    if (!g.length && !extra.length && !(k === 'overdue' && inCards)) return null;
    // The number of "באיחור" is the number of the tab: Ilai's late work inside his cards is part of it.
    const more = k === 'overdue' ? inCards : 0;
    counts[k] = (k === 'client' ? g.length : g.length + extra.length) + more;
    const head = (tag, n) => headIcon(h(tag, { class: 'wgroup-h' }, k === 'urgent' || k === 'escalation' ? [h('span', { class: 'sicon', 'aria-hidden': 'true' }), title] : title,
      h('span', { class: 'n' }, String(n + more))), ...GROUP_ICON[k], { size: 'sm', end: true });
    if (k === 'client') {
      // What reached its recheck day first, then the longest wait.
      g = g.sort((a, b) => (recheckDue(b.wait, today) - recheckDue(a.wait, today)) || (new Date(a.wait?.at || 0) - new Date(b.wait?.at || 0)));
      if (waitGroupOpen === null) waitGroupOpen = !window.matchMedia('(max-width: 760px)').matches;
      return h('details', {
        class: 'wgroup g-client', open: waitGroupOpen,
        ontoggle: (ev) => { waitGroupOpen = ev.currentTarget.open; },
      },
      head('summary', g.length),
      cap(h('ul', { class: 'wprocs' }, ...g.map((x) => cardOf(x, person))), k));
    }
    // On a short list what is not for today or tomorrow waits folded, one tap away.
    if (!full && (k === 'week' || k === 'later')) {
      return h('details', { class: `wgroup g-${k}`, open: laterOpen.has(k), ontoggle: (ev) => { if (ev.currentTarget.open) laterOpen.add(k); else laterOpen.delete(k); } },
        head('summary', g.length + extra.length),
        cap(h('ul', { class: 'wprocs' }, ...extra, ...g.map((x) => cardOf(x, person))), k));
    }
    return h('section', { class: `wgroup g-${k}`, 'aria-label': title },
      head('h2', g.length + extra.length),
      cap(h('ul', { class: 'wprocs' }, k === 'overdue' ? lateNote : null, ...extra, ...g.map((x) => cardOf(x, person))), k));
  })()]));
  paintCounts(counts, { lateTab: person === me && hasLateTab() });
}

// ── Morning summary via WhatsApp (spec §6a) ──
const listUrl = () => new URL('clients.html#mine', location.href).href;
const PER_SECTION = 8;

function personSummary(person, now = new Date()) {
  const name = PEOPLE[person].name;
  const w = workFor(person);
  const procs = w.filter((g) => !g.task);
  const today = dayIso(now);
  const until = (d) => { const p = partsIL(d); return p.hour === 23 && p.minute === 59 ? 'עד סוף היום' : `עד ${hm(d)}`; };
  const line = (g) => `${g.client.name} · ${procLabel(g.proc, ' ')}`;
  const taskLine = (g) => `${isEscalation(g.task) ? 'חריגה שדווחה: ' : ''}${g.client.name} · ${g.task.title}${g.dueAt ? ` · עד ${dm(g.dueAt)}` : ''}`;
  const sections = [
    ['דחוף', w.filter((g) => g.urgent).sort(byReported), taskLine],
    ['חריגות שדווחו', w.filter((g) => g.escalation && !g.urgent).sort(byReported), taskLine],
    ['באיחור', procs.filter((g) => g.late), (g) => `${line(g)} · באיחור ${lateBy(g.dueAt, now)}`],
    ['היום', procs.filter((g) => bucketFor(g, now) === 'today'), (g) => (g.status === 'overdue' ? `${line(g)} · ${whenWords(g, now)}` : g.dueAt ? `${line(g)} · ${until(g.dueAt)}` : line(g))],
    ['מחר', procs.filter((g) => bucketFor(g, now) === 'tomorrow'), line],
    ['ממתין ללקוח, לבדוק היום', procs.filter((g) => g.status === 'client' && recheckDue(g.wait, today)), (g) => `${line(g)}${g.wait?.reason ? ` · ${g.wait.reason}` : ''}`],
    ['משימות', w.filter((g) => g.task && !g.urgent && !g.escalation).sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity)), taskLine],
  ].filter(([, list]) => list.length);
  // The Thursday pass over every client (process 33): Irit's since 26.10.2026 (Ofir's until then).
  const pass = person && person === PASS_OWNER ? thursdayPass(now) : null;
  if (pass) sections.unshift(['מעבר חובה של יום חמישי', [pass], () => `סיכום מצב לכל הלקוחות: סוכמו ${pass.done} מתוך ${pass.total}`]);
  const head = `בוקר טוב ${name},`;
  if (!sections.length) {
    return [head, SHOW_LATE ? 'אין לך היום תהליכים באיחור, להיום או למחר. יום טוב.' : 'אין לך תהליכים להיום או למחר. יום טוב.', `הרשימה המלאה: ${listUrl()}`].join('\n');
  }
  let cut = 0;
  const body = sections.flatMap(([title, list, fmt]) => {
    cut += Math.max(0, list.length - PER_SECTION);
    return [`${title} (${list.length}):`, ...list.slice(0, PER_SECTION).map((g) => `- ${fmt(g)}`)];
  });
  return [head, `הסיכום שלך ל${weekdayLong.format(now)} ${dm(now)}:`, '', ...body, '',
    ...(cut ? [`ועוד ${cut} ברשימה המלאה.`] : []), `הרשימה המלאה: ${listUrl()}`].join('\n');
}

function lateProcsOf(c) {
  return stateOf(c).states.filter((x) => x.status === 'overdue' && (c.status !== 'ended' || x.proc.id === 'p35'));
}
function waitingProcsOf(c) {
  return stateOf(c).states.filter((x) => x.status === 'client' && (c.status !== 'ended' || x.proc.id === 'p35'));
}

function teamSummary(now = new Date()) {
  const lines = [`סיכום בוקר, ${weekdayLong.format(now)} ${dm(now)}:`];
  for (const p of STAFF_PEOPLE()) {
    const w = workFor(p.key);
    const urgent = w.filter((g) => g.urgent).length;
    lines.push(`${p.name}: ${urgent ? `דחוף ${urgent} · ` : ''}${SHOW_LATE ? `באיחור ${w.filter((g) => g.late).length} · ` : ''}להיום ${w.filter((g) => bucketFor(g, now) === 'today').length}`);
  }
  const esc = openEscalations();
  if (esc.length) {
    lines.push(`חריגות פתוחות אצל ליאור (${esc.length}):`, ...esc.slice(0, PER_SECTION).map(({ c, t }) => `- ${c.name} · ${t.title}`));
    if (esc.length > PER_SECTION) lines.push(`ועוד ${esc.length - PER_SECTION} ברשימה המלאה.`);
  }
  const late = clients.filter(live).flatMap((c) => lateProcsOf(c).map((x) => ({ c, x })));
  if (late.length) {
    lines.push('באיחור אצלנו:', ...late.slice(0, PER_SECTION).map(({ c, x }) => `- ${c.name} · ${procLabel(x.proc, ' ')} · ${namesOf(peopleOf(x))}`));
    if (late.length > PER_SECTION) lines.push(`ועוד ${late.length - PER_SECTION} ברשימה המלאה.`);
  }
  const waiting = clients.filter((c) => live(c) && waitingProcsOf(c).length).length;
  if (waiting) lines.push(`ממתינים ללקוח: ${waiting} לקוחות`);
  return lines.join('\n');
}

const openedKey = (person) => `summary.${person}.${dayIso(new Date())}`;
function summaryActions(person, where) {
  const text = () => (person === 'team' ? teamSummary() : personSummary(person));
  const label = person === 'team' ? 'סיכום לכל הצוות ב־WhatsApp' : where === 'mine' ? 'שליחת סיכום בוקר ב־WhatsApp' : 'סיכום בוקר ב־WhatsApp';
  const link = h('a', {
    class: where === 'row' ? 'btn-text wa-link' : 'btn btn-sm wa-link', href: whatsappLink('', text()), target: '_blank', rel: 'noopener',
    'aria-label': person === 'team' || where === 'mine' ? null : `סיכום בוקר ב־WhatsApp ל${PEOPLE[person].name}`,
    onclick: (ev) => {
      ev.currentTarget.href = whatsappLink('', text()); // fresh at the moment of the click
      store.set(openedKey(person), new Date().toISOString());
      changed(); // the daily control shows when each summary was opened
      toast('WhatsApp נפתח עם הסיכום. השליחה עצמה נעשית שם.');
      if (view === 'control') setTimeout(() => { if (!busy()) renderKeepingFocus(); }, 0);
    },
  }, label);
  if (where === 'row') return link;
  return h('div', { class: 'summary-acts' }, link,
    h('button', {
      type: 'button', class: 'btn-text',
      onclick: async () => {
        try { await navigator.clipboard.writeText(text()); toast('הסיכום הועתק.'); } catch (err) { toast(`הטקסט לא הועתק. ${errorText(err)}`); }
      },
    }, 'העתקת הטקסט'));
}

// ── Browser notifications (spec §6b) ─────────
const canNotify = () => typeof window.Notification === 'function';
function notifyState() {
  if (!canNotify()) return 'none';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && store.get('notify') === 'on') return 'on';
  return 'off';
}
function notifyRow() {
  const st = notifyState();
  if (st === 'none') return null;
  if (st === 'blocked') return h('p', { class: 'notify-row muted' }, 'ההתראות חסומות בדפדפן. אפשר לאפשר אותן בהגדרות האתר.');
  if (st === 'on') {
    return h('p', { class: 'notify-row' }, SHOW_LATE ? 'התראות על איחורים ועל לקוח שלא ענה פעילות בדפדפן הזה. ' : 'התראות על לקוח שלא ענה פעילות בדפדפן הזה. ',
      h('button', { type: 'button', class: 'btn-text', onclick: () => { store.set('notify', 'off'); renderMine(); } }, 'כיבוי'));
  }
  return h('div', { class: 'notify-row' },
    h('button', {
      type: 'button', class: 'btn-text', id: 'btn-notify',
      onclick: async () => {
        // Permission is asked only here, on a click, never on load.
        const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (p === 'granted') store.set('notify', 'on');
        renderMine();
      },
    }, SHOW_LATE ? 'התראה כשמשהו שלי נכנס לאיחור או כשלקוח לא ענה' : 'התראה כשלקוח לא ענה'),
    h('span', { class: 'hint' }, 'עובד רק כשהעמוד פתוח בדפדפן, גם בלשונית ברקע.'));
}

// A system notification; a click opens `href`. Chrome on Android lets only a
// service worker show one (`new Notification` throws a TypeError there), so
// from the first such refusal the site's worker (sw.js, the same registration
// that receives the pushes: app/push.js) shows them.
let workerNotes = false;
const notifyWorker = () => siteWorker();
function showNote(title, body, tag, href) {
  if (!workerNotes) {
    try {
      const n = new Notification(title, { body, tag });
      n.onclick = () => { window.focus(); location.href = href; n.close(); };
      return;
    } catch (err) {
      if (err?.name !== 'TypeError') return; // the browser refused
      workerNotes = true;
    }
  }
  const url = new URL(href, location.href).href;
  notifyWorker().then((reg) => reg?.showNotification(title, { body, tag, data: { href: url } })).catch(() => { /* refused */ });
}

// Alerts once a day for `keys` (one key, or every process a row of the "now"
// bar covers). With the page hidden: a notification. `ring`: a clock of the
// "now" bar ran out; it also notifies when the page is open but its window is
// not in front, and on the "my work" tab it needs no toast (the bar shows it,
// in red, and it is read out). Returns 'note', 'toast' or null.
function alertOnce(keys, title, body, href, { ring = false } = {}) {
  const day = dayIso(new Date());
  const ks = [keys].flat().map((key) => `notified.${key}.${day}`);
  if (ks.every((k) => store.get(k))) return null;
  for (const k of ks) store.set(k, '1');
  if (document.hidden || (ring && !document.hasFocus())) {
    // A clock that ran out also rings from the server when this phone is connected (sw.js): once is enough.
    if (!(ring && pushActive())) showNote(title, body, [keys].flat()[0], href);
    return 'note';
  }
  if (ring && view === 'mine') return null;
  toast(`${title} · ${body}`, { label: 'מעבר', run: () => { location.href = href; } });
  return 'toast';
}

// A process alerts once a day, whether its clock in the "now" bar ran out or
// it turned overdue, whichever came first.
const procAlertKey = (c) => `${c.client.id}:${c.proc.id}`;

// Processes of `me` that turned overdue since the previous check. The first
// check only records the state: on load every overdue process is "new".
let lastLate = null;
function checkLate() {
  if (!me || !isStaff(me) || !clients.length) return;
  const late = SHOW_LATE ? workFor(me).filter((g) => !g.task && g.status === 'overdue') : [];
  const prev = lastLate;
  lastLate = new Set(late.map((g) => g.key));
  if (!prev || notifyState() !== 'on') return;
  for (const g of late) {
    if (prev.has(g.key)) continue;
    alertOnce(procAlertKey(g), `באיחור: ${g.client.name}`,
      `תהליך ${procLabel(g.proc)}. היעד היה ${formatWhen(g.dueAt)}.`, clientUrl(g.client.id, `#${g.proc.id}`));
  }
}

// ── "Now" bar: the clocks running right now (app/clocks.js) ──
// Stage 1: they run while this page is open (a server engine takes over in stage 3).
// The signed-in person's own clocks; the owner (no person) sees everyone's.
let clocks = [];
let clockSeen = new Map(); // clock id -> 'running' | 'expired' at the last second
const clockPerson = () => me || (scope === 'office' && !viewerError ? null : undefined);
function rebuildClocks(now = new Date()) {
  const person = clockPerson();
  // Once per turn (see `once`): a reload and the draw that follows it ask one after the other.
  clocks = once('clocks', () => {
    // Ofir's characterization meetings: his fast ladder waits for their end (protocol v10).
    // The office reads them from the clients it sees; whoever sees only their own clients
    // keeps what the server answered at the last load (times only).
    if (scope === 'office' && !viewerError) setOfirMeetings(ofirMeetings(clients.filter((c) => c.status === 'active' || c.status === 'ending'), (c) => checks[c.id] || {}));
    return person === undefined || !clients.length ? [] : clocksFor(person, clients, checks, { now, stateOf, tasks });
  });
}
// What "עכשיו" shows: the clocks, less those of Ilai's own cards (the card is where that work
// is done, with its deadline; the owner, 20.10.2026: one place for each thing). Other clocks
// stay beside their card: the row is the countdown (the Highlights' 30 minutes, the new deal),
// the card holds the ticks. The alerts still run on every clock.
function shownClocks() {
  if (me !== 'ilai' || viewerError) return clocks;
  const covered = coveredByCard({ clients, checks, stateOf, me, viewer: { me, scope, error: viewerError } });
  return clocks.filter((c) => !(c.client && c.proc && covered({ client: c.client, proc: c.proc })));
}
let nowShown = []; // the clocks "עכשיו" shows, as of its last draw (the countdowns update these)
function paintNowBar() {
  nowShown = shownClocks();
  renderNowBar($('now-bar'), nowShown, { everyone: !me, onAnswered: markAnswered });
}

// Once a second: the countdowns, without rebuilding anything else. Only a clock
// seen running and now run out counts as running out while the page is open.
function clockTick() {
  if ($('app').hidden) return;
  const now = new Date();
  const seen = new Map();
  const ranOut = [];
  for (const c of clocks) {
    const { state } = clockTime(c, now);
    if ((state === 'expired' || state === 'passed') && clockSeen.get(c.id) === 'running') ranOut.push(c);
    seen.set(c.id, state);
  }
  clockSeen = seen;
  if (ranOut.length) clocksRanOut(ranOut);
  const bar = $('now-bar');
  if (!document.hidden && view === 'mine' && !bar.hidden) updateNowBar(bar, nowShown, { now, onAnswered: markAnswered });
}
setInterval(clockTick, 1000);

// Clocks ran out: one alert per row of the bar (the new deal's three processes
// are one "time is up"). With notifications on, a notification when the page is
// not in front, a toast on another tab; every process of the row counts as
// alerted, so turning overdue a minute later does not alert it again. Read out
// at once, unless the one toast already says it (a toast is a live region too).
// My bar has only my clocks; the owner hears the team's only while looking at them.
function clocksRanOut(list) {
  if (!me && !(view === 'mine' && !document.hidden)) return;
  // Lateness hidden: a clock of ours that ran out is not announced; "the client did not answer: call" still is.
  const rows = clockRows(list).filter((r) => SHOW_LATE || r.kind === 'answer');
  if (!rows.length) return;
  const toasted = !me || notifyState() !== 'on' ? [] : rows.filter((r) => {
    const t = ranOutText(r);
    const keys = r.clocks.map((c) => (c.kind === 'answer' ? c.id : procAlertKey(c)));
    return alertOnce(keys, t.title, t.body, clientUrl(r.client.id, `#${r.proc.id}`), { ring: true }) === 'toast';
  });
  if (rows.length === 1 && toasted.length === 1) return;
  fill($('now-live'), h('p', {}, rows.map((r) => { const t = ranOutText(r); return `${t.title}. ${t.body}`; }).join(' ')));
}

// "The client answered": stops that clock (the ANSWERED mark), with undo.
async function markAnswered(c, btn) {
  const cid = c.client.id;
  const key = ANSWERED(c.proc);
  const index = [...document.querySelectorAll('#now-bar .now-clock')].findIndex((li) => li.dataset.clock === c.id);
  btn.disabled = true;
  let row;
  try {
    row = await setCheck(cid, key, 'done');
  } catch (err) {
    btn.disabled = false;
    toast(`הסימון לא נשמר. ${errorText(err)}`);
    return;
  }
  (checks[cid] ||= {})[key] = row;
  states.delete(cid);
  rebuildClocks();
  paintNowBar();
  // Focus moves on to the next clock (or back to the list when the bar is empty).
  const items = [...document.querySelectorAll('#now-bar .now-clock')];
  const next = items[Math.min(index, items.length - 1)];
  (next?.querySelector('.now-answered, .now-client') || document.querySelector('#mine-list .cbx:not(:disabled)') || $('tab-mine')).focus();
  toast(`סומן שהלקוח ענה: ${c.client.name} · ${c.what}.`, { label: 'ביטול', run: () => unmarkAnswered(c) });
}

async function unmarkAnswered(c) {
  const cid = c.client.id;
  const key = ANSWERED(c.proc);
  try {
    await clearCheck(cid, key);
  } catch (err) {
    toast(`הביטול לא נשמר. ${errorText(err)}`);
    return;
  }
  if (checks[cid]) delete checks[cid][key];
  states.delete(cid);
  rebuildClocks();
  paintNowBar();
  document.querySelector(`#now-bar .now-clock[data-clock="${CSS.escape(c.id)}"] .now-answered`)?.focus();
  toast('הסימון בוטל. השעון חזר לפס.');
}

// A client the signing trigger opened while this page was open (spec §10).
let knownAuto = null;
function watchNewClients() {
  const ids = new Set(clients.filter(isAuto).map((c) => c.id));
  const prev = knownAuto;
  knownAuto = ids;
  if (!prev || me !== 'irit' || notifyState() !== 'on') return;
  for (const c of clients.filter((x) => ids.has(x.id) && !prev.has(x.id))) {
    alertOnce(`new:${c.id}`, `לקוח חדש נחתם: ${c.name}`, 'תהליכים 2 ו־3: עד 5 דקות.', clientUrl(c.id));
  }
}

// ── Clients ─────────────────────────────────
// The next step skips processes that wait on the client.
function nextStep(c, s) {
  const open = openItemsFor(null, c, checks[c.id] || {}, s).sort(byUrgency);
  const ours = open.find((e) => e.status !== 'client');
  if (ours) return { proc: ours.proc, owners: ours.claim ? [ours.claim.person] : ours.item.owners };
  return open[0] ? { proc: open[0].proc, waiting: true } : null;
}

function autoTag(c) {
  const q = quoteInfo.get(c.quote_id);
  return h('span', { class: 'auto-tag' }, 'חדש · נפתח אוטומטית מהסכם', q ? [' ', h('bdi', { class: 'num', dir: 'ltr' }, q.number)] : null);
}

// An 'own' view lists only the person's clients: open or scheduled work of theirs,
// an open task, or the client's editing assigned to them.
function myClients(person) {
  return clients.filter((c) => involves(person, c, checks[c.id] || {}, stateOf(c))
    || tasks.some((t) => t.client_id === c.id && t.owner === person && live(c)));
}

// "Your next step" in one client: open work first, then what starts soon.
function myNextIn(c, work, soon) {
  const g = work.find((x) => x.client.id === c.id);
  if (g) return h('span', {}, g.task ? `משימה: ${g.task.title} ` : `${procLabel(g.proc)} `, statusBadge(g.status, g.dueAt));
  const u = soon.find((x) => x.client.id === c.id);
  if (u) return h('span', {}, `${u.shootAt ? 'יום צילום' : `${u.list[0].proc.num} · ${u.list[0].proc.title}`} · מתחיל ${formatWhen(u.startAt)}`);
  return h('span', { class: 'muted' }, 'אין כרגע משהו פתוח אצלך');
}

function renderClients() {
  const own = scope === 'own';
  $('view-clients').classList.toggle('is-own', own); // no progress column in a person's own list (app/styles/clients-compact.css)
  if (!$('ar-box')) { const box = h('div', { class: 'ar-box', id: 'ar-box', hidden: true }); $('client-list').after(box); mountArchive(box, { viewer: { me, scope, error: viewerError }, toast, onChange: () => load() }); }
  if (!own && scope === 'office') askLogins();
  const noLogins = (c) => (c.status === 'active' || c.status === 'ending') && withLogins && !withLogins.has(c.id);
  const FILTERS = [['active', 'פעילים'], ...(SHOW_LATE ? [['late', 'עם איחור']] : []), ['client', 'ממתין ללקוח'],
    ...(withLogins ? [['nologins', `בלי גישות (${clients.filter(noLogins).length})`]] : []),
    ['ending', 'מסיימים'], ['ended', 'הסתיימו'], ['cancelled', 'בוטלו']];
  fill($('client-filters'), own && listsAllClients(me) ? h('p', { class: 'muted mine-hint' }, 'כל הלקוחות הפעילים. בכרטיס הלקוח, ב״גישות לרשתות״, נמצאות הסיסמאות.') : own ? h('p', { class: 'muted mine-hint' }, 'לקוחות שיש לך בהם עבודה פתוחה או מתוכננת, או שהעריכה שלהם אצלך.')
    : FILTERS.map(([k, label]) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(clientFilter === k),
      onclick: () => glide(() => { clientFilter = k; renderClients(); }),
    }, label)));

  const q = $('client-search').value.trim();
  const open = (c) => c.status === 'active' || c.status === 'ending';
  const pool = own && listsAllClients(me) ? clients.filter(open) : own ? (me ? myClients(me) : []) : clients;
  const list = pool.filter((c) => {
    if (q && !`${c.name} ${c.business || ''} ${own ? '' : c.phone || ''}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (own) return true;
    if (clientFilter === 'active') return c.status === 'active';
    if (clientFilter === 'late') return open(c) && stateOf(c).overdue > 0;
    if (clientFilter === 'client') return open(c) && stateOf(c).waitingOnClient > 0;
    if (clientFilter === 'nologins') return noLogins(c);
    return c.status === clientFilter;
  // By the deal, the newest first, as in "הצעות שנשלחו" (the owner, 15.11.2026: "פשוט שיהיה לפי הסדר"; a client
  // opened from a contract uploaded by hand was lost in the middle). "באיחור" keeps the most late first.
  }).sort((a, b) => (clientFilter === 'late' ? stateOf(b).overdue - stateOf(a).overdue : 0) || dealTime(b) - dealTime(a));


  if (!list.length) {
    fill($('client-list'), emptyState({ icon: 'users', tone: 'blue', text: own ? 'אין כרגע לקוחות עם עבודה שלך.'
      : clients.length ? 'אין לקוחות בסינון הזה.' : 'עדיין אין לקוחות. לקוח חדש נפתח בכפתור ״לקוח חדש״.' }));
    return;
  }
  const now = new Date();
  const work = own ? workFor(me) : [];
  const soon = own ? upcomingGroups(me, now) : [];
  // A long list shows its first twelve and "הצג עוד" (the search and the filters cover the rest).
  fill($('client-list'), capList(h('ul', { class: 'clist' }, ...list.map((c) => {
    const s = stateOf(c);
    const next = live(c) && !own ? nextStep(c, s) : null;
    const signed = quoteInfo.get(c.quote_id)?.signed_at;
    return h('li', { style: `--vt:cl-${String(c.id).replace(/[^\w-]/g, '')}` },
      h('a', { class: 'crow', href: clientUrl(c.id) },
        h('div', { class: 'cname' },
          h('strong', {}, clientLabel(c)),
          landingTag(c),
          isAuto(c) && !own ? autoTag(c) : null,
          isAuto(c) && signed ? h('small', { class: 'auto-when' }, `נחתם ${formatWhen(new Date(signed), now)}`) : null,
          h('small', {}, c.package_name || ' ')),
        h('div', { class: 'cphase' },
          h('span', { class: 'k' }, 'שלב'),
          h('span', {}, c.status === 'active' ? phaseTitle(c) : CLIENT_STATUS[c.status])),
        own ? null : h('div', { class: 'cprog' },
          h('span', { class: 'k' }, 'תהליכים שהושלמו'),
          h('span', { class: 'num', dir: 'ltr' }, `${s.procsDone}/${s.procsTotal}`),
          progressBar(s.procsDone, s.procsTotal, 'תהליכים שהושלמו')),
        h('div', { class: 'cnext' },
          h('span', { class: 'k' }, own ? 'הצעד הבא שלך' : 'הצעד הבא'),
          own ? myNextIn(c, work, soon)
            : !next ? h('span', { class: 'muted' }, 'אין פריטים פתוחים')
              : next.waiting ? h('span', {}, `ממתין ללקוח (${procLabel(next.proc)})`)
                : h('span', {}, `${procLabel(next.proc)} `, peopleChips(next.owners))),
        h('div', { class: 'cflags' },
          live(c) && s.overdue && !own ? h('span', { class: 'flag' }, statusBadge('overdue', null), h('span', { class: 'num' }, ` · ${s.overdue} תהליכים`)) : null,
          live(c) && s.waitingOnClient && !own ? h('span', { class: 'flag' }, statusBadge('client', null), h('span', { class: 'num' }, ` · ${s.waitingOnClient}`)) : null,
          c.shoot_at && live(c) ? h('span', { class: 'muted' }, `צילום: ${formatWhen(new Date(c.shoot_at))}`) : null)));
  })), q ? Infinity : 12, `clients:${clientFilter}`));
}
$('client-search').addEventListener('input', renderClients);

// ── Daily reviews (spec §7) ──────────────────
function lastBusinessDays(n, now = new Date()) {
  const out = [];
  let d = atTimeIL(now, 12);
  for (let guard = 0; out.length < n && guard < 60; guard += 1) {
    if (isBusinessDay(d)) out.push(d);
    d = addDaysIL(d, -1);
  }
  return out;
}
const reviewKind = (r) => `p${r.num}`;
const reviewOn = (day, kind) => reviews?.find((x) => x.day === day && x.kind === kind) || null;
// The note is JSON { general, clients: { clientId: text } }; plain text is read as general.
// Process 32 also keeps what the tick saw: { open: { topic: count }, unseen: [topic] }
// (app/control-topics.js topicsRecord), carried along when the notes are edited.
function parseReviewNote(note) {
  if (!note) return { general: '', clients: {}, topics: null };
  try {
    const v = JSON.parse(note);
    if (v && typeof v === 'object') {
      const topics = v.open && typeof v.open === 'object' ? { open: v.open, unseen: Array.isArray(v.unseen) ? v.unseen : [] } : null;
      return { general: v.general || '', clients: v.clients || {}, topics };
    }
  } catch { /* plain text */ }
  return { general: note, clients: {}, topics: null };
}
// The pass over the clients (33) is asked for on the days it is due (at least every other
// business day, and Thursday; app/pass-logic.js passDue), not as a card every day.
function reviewPending(r) {
  const now = new Date();
  if (reviews === null || !isBusinessDay(now) || reviewOn(dayIso(now), reviewKind(r))) return false;
  return reviewKind(r) !== 'p33' || passDue(reviews, now).due;
}

async function doMarkReview(r, input) {
  // Process 32: one tick closes the day, and it says first which topics with open
  // items were not opened today. What the tick saw is kept in the record.
  let note;
  if (reviewKind(r) === 'p32') {
    const topics = topicsNow();
    const left = showsTopics() ? unseenTopics(topics, seenTopics()) : [];
    if (left.length && !(await confirmUnseen(left))) {
      if (input?.type === 'checkbox') input.checked = false;
      return;
    }
    // Marked from a screen that does not show the topics (on Irit's behalf): none of them was opened there.
    note = JSON.stringify({ general: '', clients: {}, ...topicsRecord(topics, showsTopics() ? seenTopics() : []) });
  }
  if (input) input.disabled = true;
  const day = dayIso(new Date());
  try {
    const row = await markReview(day, reviewKind(r), note);
    reviews = [row, ...(reviews || []).filter((x) => !(x.day === row.day && x.kind === row.kind))];
    changed();
  } catch (err) {
    if (input) { input.checked = false; input.disabled = false; }
    toast(`הסימון לא נשמר. ${errorText(err)}`);
    return;
  }
  renderKeepingFocus();
  // No undo: review records cannot be deleted (the table has no delete grant).
  toast('הבקרה של היום סומנה.');
}

function reviewMarkControl(r, idPrefix) {
  const owner = PEOPLE[r.owner];
  if (me === r.owner) {
    const id = `${idPrefix}-${reviewKind(r)}`;
    return h('label', { class: 'wrow rv-check', for: id },
      h('input', {
        type: 'checkbox', id, class: 'cbx fin', 'aria-label': `הבקרה היומית בוצעה: תהליך ${r.num}, ${r.title}`,
        onchange: (ev) => doMarkReview(r, ev.currentTarget),
      }),
      h('span', { class: 'wlabel' }, 'הבקרה היומית בוצעה'));
  }
  return h('button', { type: 'button', class: 'btn btn-sm', onclick: (ev) => doMarkReview(r, ev.currentTarget) }, `סימון בשם ${owner.name}`);
}

// The fixed cards in Irit's "today" group, until the review is marked.
function reviewCard(r) {
  // The pass over the clients (33; Irit's since 26.10.2026, Ofir's until then): it is done on
  // pass.html and finishing the pass marks it there (app/pass.js), so the card is the way in,
  // with no tick of its own.
  if (r.num === '33' && me === r.owner) {
    return h('li', { class: 'wproc rv-card k-pc pc pc-full rv-pass' },
      h('div', { class: 'k-pc-top' },
        cardMark(null, 'check-circle', 'blue'),
        h('div', { class: 'wproc-h k-pc-body' },
          h('span', { class: 'wtitle' }, `מעבר על הלקוחות · תהליך ${r.num}`),
          h('p', { class: 'task-meta' }, 'סיום המעבר מסמן את הבקרה של היום.'))),
      h('a', { class: 'btn btn-sm wc-go', id: 'rv-pass-go', href: 'pass.html' }, 'למעבר על הלקוחות'));
  }
  return h('li', { class: 'wproc rv-card k-pc pc pc-full' },
    h('div', { class: 'k-pc-top' },
      cardMark(null, 'check-circle', 'blue'),
      h('div', { class: 'wproc-h k-pc-body' },
        h('span', { class: 'wtitle' }, `בקרה יומית · תהליך ${r.num} · ${r.title}`),
        h('a', { class: 'btn-text', href: '#control' }, 'מעבר לבקרה'))),
    h('div', { class: 'k-inset-row pc-one' }, reviewMarkControl(r, 'rvm')));
}

function reviewDone(rec, r) {
  // Marked by someone else on the owner's behalf: the record keeps who actually marked it.
  const by = directory[String(rec.by_email || '').toLowerCase()];
  const onBehalf = by && by !== r.owner ? ` (בשם ${PEOPLE[r.owner].name})` : '';
  return `בוצעה · ${who(rec.by_email)} · ${hm(rec.at)}${onBehalf}`;
}

function reviewWeek(r, now) {
  const today = dayIso(now);
  const days = lastBusinessDays(7, now).reverse();
  const items = days.map((d) => {
    const iso = dayIso(d);
    const rec = reviewOn(iso, reviewKind(r));
    const label = iso === today ? 'היום' : `${WEEKDAY[weekdayIL(d)]} ${dm(d)}`;
    const cls = rec ? 'is-done' : iso === today ? 'is-pending' : 'is-miss';
    const text = rec ? `בוצעה ${hm(rec.at)} · ${who(rec.by_email)}` : iso === today ? 'טרם בוצעה' : 'לא בוצעה';
    return { cls, label, text };
  });
  const done = items.filter((x) => x.cls === 'is-done').length;
  const list = (cls) => h('ol', { class: cls }, ...items.map((x) => h('li', { class: `rv-day ${x.cls}` },
    h('span', { class: 'rv-icon', 'aria-hidden': 'true' }), h('span', { class: 'rv-d' }, x.label), h('span', { class: 'rv-s' }, x.text))));
  const summary = `בוצעה ב־${done} מתוך 7 ימי העבודה האחרונים`;
  return h('div', { class: 'rv-hist' },
    h('p', { class: 'rv-sum rv-wide' }, summary),
    list('rv-week rv-wide'),
    h('details', { class: 'rv-narrow' }, h('summary', {}, summary), list('rv-week')));
}

// ── Irit's eleven topics (process 32; her protocol, step 19) ──
// One row per topic in the protocol's order, with how many items are open and the
// items one tap away (app/control-topics.js). Irit sees them, and so does whoever
// looks at the office from the manager profile; in Ofir's personal profile process
// 32 keeps its one short line (his own control is 33).
const showsTopics = () => me === 'irit' || !personal;
const topicsOpen = new Set();      // rows left open, across the re-renders
const seenToday = new Set();       // opened today on this screen (the store may be closed: private mode)
const seenKey = () => `control.seen.${dayIso(new Date())}`;
function seenTopics() {
  let saved = [];
  try { saved = JSON.parse(store.get(seenKey()) || '[]'); } catch { /* not ours */ }
  return [...new Set([...(Array.isArray(saved) ? saved : []), ...seenToday])];
}
function markTopicSeen(key) {
  if (seenTopics().includes(key)) return;
  seenToday.add(key);
  store.set(seenKey(), JSON.stringify(seenTopics()));
}
const workRows = (rows) => rows.map((x) => ({ key: x.p.key, late: x.late, urgent: x.urgent, today: x.today, open: x.open }));
const topicsNow = (now = new Date(), rows = personRows()) => controlTopics({ clients, checks, stateOf, tasks, deals, unsigned: flowExtra.unsigned || null, work: workRows(rows), now });

// The rest of a topic that the control already lists in full, lower on the page.
const TOPIC_MORE = { ...(SHOW_LATE ? { tasks: ['ctl-late', 'לכל האיחורים'] } : {}), staff: ['ctl-people', 'לטבלה של כל הצוות'], back: ['ctl-wait', 'לרשימה המלאה, עם התקשרות'] };
const lateWord = (t, x) => (t.key === 'staff' || x.recheck ? null : ['approvals', 'signatures', 'back'].includes(t.key) ? 'יותר מיומיים' : 'באיחור');
function jumpTo(id) {
  const el = $(id);
  el?.scrollIntoView({ block: 'start' });
  el?.focus({ preventScroll: true });
}
function topicItem(t, x, now) {
  const name = x.client ? clientLabel(x.client) : x.title;
  const word = x.late ? lateWord(t, x) : null;
  return h('li', { class: `tp-item${x.late ? ' is-late' : ''}` },
    x.client ? h('a', { class: 'wclient', href: clientUrl(x.client.id, x.hash ? `#${x.hash}` : '') }, name)
      : x.href ? h('a', { class: 'wclient', href: x.href }, name)
        : h('strong', { class: 'tp-who' }, name),
    h('span', { class: 'tp-text' }, x.text,
      x.when ? h('span', { class: 'num' }, ` · ${formatWhen(x.when, now)}`) : null,
      x.since ? h('span', { class: 'muted num' }, ` · ${ageText(x.since, now)}`) : null),
    word ? h('span', { class: 'k-pill k-pill-warn' }, word) : null,
    // "עובדים שטרם סיימו": the person's own list, as in the table below.
    t.key === 'staff' ? h('button', {
      type: 'button', class: 'btn-text', onclick: () => { minePerson = x.person; if (personal) location.hash = '#team'; else setView('mine'); },
    }, `הרשימה של ${name}`) : null,
    // Her step 20: a real exception goes to Lior, through the card's own report.
    x.late && x.client ? h('a', { class: 'btn-text tp-esc', href: clientUrl(x.client.id, '#btn-escalate'), 'aria-label': `דיווח חריגה לליאור: ${name}` }, 'חריגה לליאור') : null);
}
function topicRow(t, now) {
  if (!t.count) {
    return h('li', { class: 'tp-row is-empty', id: `tp-${t.key}` }, h('span', { class: 'tp-name' }, t.label), h('span', { class: 'tp-none' }, 'אין'));
  }
  const more = TOPIC_MORE[t.key];
  return h('li', { class: 'tp-row', id: `tp-${t.key}` },
    h('details', {
      open: topicsOpen.has(t.key),
      ontoggle: (ev) => {
        if (ev.currentTarget.open) { topicsOpen.add(t.key); markTopicSeen(t.key); } else topicsOpen.delete(t.key);
        syncTopicsLeft();
      },
    },
    h('summary', {},
      h('span', { class: 'tp-name' }, t.label),
      t.late ? h('span', { class: 'tp-late' }, `${t.late} באיחור`) : null,
      h('span', { class: 'n', 'aria-label': `${t.count} פתוחים` }, String(t.count))),
    capList(h('ul', { class: 'tp-items' }, ...t.items.map((x) => topicItem(t, x, now))), 6, `tp:${t.key}`),
    more ? h('p', { class: 'tp-more' }, h('button', { type: 'button', class: 'btn-text', onclick: () => jumpTo(more[0]) }, more[1])) : null));
}
// Under the rows: how many topics with something in them were not opened yet today.
function topicsLeftText(topics) {
  if (!topics.some((t) => t.count)) return 'אין היום פריטים פתוחים באף נושא.';
  const left = unseenTopics(topics, seenTopics());
  if (!left.length) return 'עברת על כל הנושאים שיש בהם פריטים פתוחים.';
  return `${left.length === 1 ? 'נושא אחד שיש בו פריטים פתוחים עוד לא נפתח' : `${left.length} נושאים שיש בהם פריטים פתוחים עוד לא נפתחו`} היום: ${left.map((t) => t.label).join(', ')}.`;
}
let shownTopics = [];
function syncTopicsLeft() {
  const el = $('tp-left');
  if (el) el.textContent = topicsLeftText(shownTopics);
}
function topicsBlock(now, rows, pending) {
  shownTopics = topicsNow(now, rows);
  return h('div', { class: 'tp-block' },
    h('ol', { class: 'tp-list', 'aria-label': 'על מה עוברים בבקרה היומית' }, ...shownTopics.map((t) => topicRow(t, now))),
    // The daily messages to the clients are part of 32 too; they have their own page.
    canSendMessages({ me, scope, error: viewerError }) && me !== 'irit' ? h('p', { class: 'tp-msgs' }, h('a', { class: 'btn-text', href: 'messages.html' }, 'הודעות יומיות ללקוחות')) : null,
    pending ? h('p', { class: 'tp-left', id: 'tp-left', role: 'status' }, topicsLeftText(shownTopics)) : null);
}
function goToTopic(key) {
  if (view !== 'control') setView('control');
  topicsOpen.add(key);
  markTopicSeen(key);
  renderKeepingFocus();
  const row = $(`tp-${key}`);
  row?.scrollIntoView({ block: 'center' });
  row?.querySelector('summary')?.focus({ preventScroll: true });
}
// "הבקרה היומית בוצעה" with topics not opened: say so, and let her decide. Resolves
// true to mark anyway; "לעבור עליהם" opens the first of them instead.
function confirmUnseen(left) {
  return new Promise((resolve) => {
    let answer = false;
    const dlg = h('dialog', { id: 'dlg-unseen', 'aria-labelledby': 'unseen-h' },
      h('div', { class: 'dlg-head' }, h('h2', { id: 'unseen-h' }, 'לסמן שהבקרה בוצעה?'),
        h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        h('p', {}, left.length === 1 ? 'בנושא אחד יש פריטים פתוחים, והוא עוד לא נפתח היום:' : `ב־${left.length} נושאים יש פריטים פתוחים, והם עוד לא נפתחו היום:`),
        h('ul', { class: 'tp-unseen' }, ...left.map((t) => h('li', {}, `${t.label} (${t.count})`)))),
      h('div', { class: 'dlg-foot' },
        h('button', { type: 'button', class: 'btn btn-ghost', id: 'unseen-mark', onclick: () => { answer = true; dlg.close(); } }, 'לסמן בכל זאת'),
        h('button', { type: 'button', class: 'btn btn-primary', id: 'unseen-go', onclick: () => { answer = 'go'; dlg.close(); } }, 'לעבור עליהם')));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (answer === 'go') goToTopic(left[0].key);
      resolve(answer === true);
    });
    document.body.append(dlg);
    dlg.showModal();
    $('unseen-go').focus();
  });
}
// What the tick saw, under a marked review.
function reviewRecord(notes) {
  if (!notes.topics) return null;
  const text = recordText(notes.topics);
  const unseen = notes.topics.unseen.map(topicLabel);
  return h('p', { class: 'rv-record muted' }, text ? `בזמן הסימון היו פתוחים: ${text}.` : 'בזמן הסימון לא היו פריטים פתוחים.',
    unseen.length ? ` לא נפתחו: ${unseen.join(', ')}.` : null);
}

function reviewRow(r, now, rows) {
  const kind = reviewKind(r);
  const rec = reviewOn(dayIso(now), kind);
  const notes = parseReviewNote(rec?.note);
  const walk = kind === 'p32' && showsTopics();
  const meta = h('p', { class: 'rv-meta' }, `תהליך ${r.num} · ${r.title} · `, personChip(r.owner), ` · ${r.sla}`);
  // With the topics the work comes first and the tick after it.
  return h('div', { class: `rv-row${walk ? ' rv-walk' : ''}` },
    walk ? [meta, topicsBlock(now, rows || personRows(), !rec && isBusinessDay(now))] : null,
    h('div', { class: 'rv-main' },
      !isBusinessDay(now) ? h('p', { class: 'muted rv-off' }, 'היום אינו יום עבודה.')
        : rec ? h('div', { class: 'rv-state' },
          h('label', { class: 'wrow rv-check' },
            h('input', { type: 'checkbox', class: 'cbx fin', checked: true, disabled: true, 'aria-label': `הבקרה היומית בוצעה: תהליך ${r.num}, ${r.title}` }),
            h('span', { class: 'wlabel' }, 'הבקרה היומית בוצעה')),
          h('span', { class: 'rv-by' }, reviewDone(rec, r)),
          h('button', { type: 'button', class: 'btn-text', onclick: () => openNotes(r) }, notes.general || Object.keys(notes.clients).length ? 'עריכת הערות' : 'הוספת הערות'))
          : reviewMarkControl(r, 'rv'),
      walk ? null : meta),
    reviewStale(r, now),
    reviewRecord(notes),
    notes.general ? h('p', { class: 'rv-general' }, `הערות: ״${notes.general}״`) : null,
    walk ? null : h('details', { class: 'rv-topics' }, h('summary', {}, 'על מה עוברים'),
      h('ul', {}, ...(REVIEW_TOPICS[kind] || []).map((t) => h('li', {}, t)))),
    reviewWeek(r, now));
}

// Process 33 runs at least every other business day: flag a longer gap until today's is marked.
function reviewStale(r, now) {
  const kind = reviewKind(r);
  if (kind !== 'p33' || reviews === null || !isBusinessDay(now) || reviewOn(dayIso(now), kind)) return null;
  const last = reviews.filter((x) => x.kind === kind).map((x) => x.day).sort().at(-1) || null;
  if (last && businessDaysBetween(parseDate(last), now) <= 2) return null;
  return h('p', { class: 'rv-stale' }, h('span', { class: 'k-pill k-pill-warn' }, 'עבר יותר מיומיים מהבקרה האחרונה'),
    h('span', {}, last ? `הבקרה האחרונה: ${dayShort(last)}` : 'אין בקרה ב־7 ימי העבודה האחרונים'));
}

function reviewPanel(now, rows = null) {
  return h('section', { class: 'rv-panel', 'aria-labelledby': 'rv-h' },
    h('h2', { class: 'wgroup-h', id: 'rv-h', tabindex: '-1' }, 'הבקרה של היום'),
    reviews === null
      ? h('p', { class: 'muted' }, `הבקרות לא נטענו. ${reviewsError ? errorText(reviewsError) : ''}`)
      : OFFICE_REVIEWS.map((r) => reviewRow(r, now, rows)));
}

// Notes written today next to a client in the control lists.
function clientNotes(c, now) {
  const today = dayIso(now);
  return OFFICE_REVIEWS.map((r) => {
    const rec = reviewOn(today, reviewKind(r));
    const text = rec && parseReviewNote(rec.note).clients[c.id];
    if (!text) return null;
    return h('p', { class: 'rv-cnote' }, `${who(rec.by_email)}, ${partsIL(rec.at).hour < 12 ? 'הבוקר' : 'היום'}: ״${text}״`);
  });
}

// Notes dialog for today's review.
const notesDlg = $('dlg-notes');
let notesFor = null;
notesDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === notesDlg) notesDlg.close(); });
function controlLists(now) {
  const late = clients.filter(live).map((c) => ({
    c,
    lateProcs: lateProcsOf(c),
    lateTasks: tasks.filter((t) => t.client_id === c.id && t.due_on && t.due_on < dayIso(now)),
  })).filter((x) => SHOW_LATE && (x.lateProcs.length || x.lateTasks.length));
  const today = dayIso(now);
  const waiting = clients.filter(live).flatMap((c) => waitingProcsOf(c).map((x) => ({ c, x })))
    .sort((a, b) => (recheckDue(b.x.wait, today) - recheckDue(a.x.wait, today)) || (new Date(a.x.wait?.at || 0) - new Date(b.x.wait?.at || 0)));
  return { late, waiting };
}
function openNotes(r) {
  notesFor = r;
  const now = new Date();
  const rec = reviewOn(dayIso(now), reviewKind(r));
  const notes = parseReviewNote(rec?.note);
  const { late, waiting } = controlLists(now);
  const seen = new Set();
  const list = [...late.map((x) => x.c), ...waiting.map((x) => x.c)].filter((c) => !seen.has(c.id) && seen.add(c.id));
  $('notes-h').textContent = `הערות לבקרה של היום · תהליך ${r.num}`;
  $('notes-err').hidden = true;
  fill($('notes-fields'), list.length ? list.map((c, i) => h('div', { class: 'field note-field' },
    h('label', { for: `note-c-${i}` }, `${c.name}: למה תקוע ומה הצעד הבא`),
    h('input', { class: 'input', id: `note-c-${i}`, 'data-client': c.id, value: notes.clients[c.id] || '', autocomplete: 'off', maxlength: 300 }),
    h('a', { class: 'btn-text', href: clientUrl(c.id, '#tasks'), target: '_blank', rel: 'noopener' }, 'פתיחת משימה בכרטיס')))
    : h('p', { class: 'muted' }, SHOW_LATE ? 'אין היום לקוחות באיחור או ממתינים ללקוח.' : 'אין היום לקוחות שממתינים ללקוח.'));
  $('notes-general').value = notes.general;
  notesDlg.showModal();
  (notesDlg.querySelector('.note-field input') || $('notes-general')).focus();
}
$('notes-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = notesFor;
  const clientsNotes = {};
  for (const el of notesDlg.querySelectorAll('[data-client]')) if (el.value.trim()) clientsNotes[el.dataset.client] = el.value.trim();
  const general = $('notes-general').value.trim();
  // What the tick saw (process 32) stays in the record when the notes change.
  const kept = parseReviewNote(reviewOn(dayIso(new Date()), reviewKind(r))?.note).topics;
  const note = general || Object.keys(clientsNotes).length || kept ? JSON.stringify({ general, clients: clientsNotes, ...(kept || {}) }) : null;
  if (note && note.length > 2000) {
    $('notes-err').textContent = 'ההערות ארוכות מדי לשמירה. קצרו אותן, או פתחו משימה בכרטיס הלקוח.';
    $('notes-err').hidden = false;
    return;
  }
  $('notes-submit').disabled = true;
  try {
    const row = await markReview(dayIso(new Date()), reviewKind(r), note);
    reviews = [row, ...(reviews || []).filter((x) => !(x.day === row.day && x.kind === row.kind))];
    changed();
    notesDlg.close();
    renderKeepingFocus();
    toast('ההערות נשמרו.');
  } catch (err) {
    $('notes-err').textContent = `ההערות לא נשמרו. ${errorText(err)}`;
    $('notes-err').hidden = false;
  } finally {
    $('notes-submit').disabled = false;
  }
});

// ── Urgent tasks and exceptions reported to Lior ──
// Every employee protocol: "update Lior on any exception". The card opens them as
// tasks with source 'escalation'; the control view and Lior's list show them first.
const withClient = (list) => list.map((t) => ({ t, c: clientOf(t.client_id) })).filter(({ c }) => c && live(c))
  .sort((a, b) => new Date(a.t.created_at) - new Date(b.t.created_at));
const openEscalations = () => withClient(tasks.filter(isEscalation));
const openUrgent = () => withClient(tasks.filter((t) => t.urgent && !isEscalation(t)));

function taskRow({ t, c }, now) {
  // A card with the mark of its kind (section 61): who, the task bold, whose it is, until when.
  return h('li', { class: 'task-row k-pc' },
    h('div', { class: 'k-pc-top' },
      cardMark(null, ...(isEscalation(t) ? ['flag', 'orange'] : ['bolt', 'pink'])),
      h('div', { class: 'k-pc-body' },
        h('div', { class: 'task-head' },
          h('a', { class: 'wclient', href: clientUrl(c.id, '#tasks') }, clientLabel(c)),
          taskBadge(t),
          h('span', { class: 'task-title' }, t.title),
          personChip(t.owner),
          t.due_on ? h('span', { class: 'k-pill num' }, `עד ${dayShort(t.due_on)}`) : null),
        taskMeta(t, now),
        t.urgent ? taskStart(t) : null,
        briefDetails(t))));
}

// Section heading that the jump links at the top of the control view can focus.
const secHead = (id, title, n = null, icon = false) => h('h2', { class: 'wgroup-h', id, tabindex: '-1' },
  icon ? h('span', { class: 'sicon', 'aria-hidden': 'true' }) : null, title, n === null ? null : h('span', { class: 'n' }, String(n)));

function urgentSection(now) {
  const list = openUrgent();
  if (!list.length) return null;
  return h('section', { class: 'ctl-sec ctl-urgent', 'aria-labelledby': 'ctl-urgent' },
    secHead('ctl-urgent', 'משימות דחופות', list.length, true),
    h('p', { class: 'perf-intro' }, 'משימה דחופה מתבצעת באותו רגע, לפני כל דבר אחר.'),
    h('ul', { class: 'task-list' }, ...list.map((x) => taskRow(x, now))));
}

function escalationSection(now) {
  const list = openEscalations();
  return h('section', { class: 'ctl-sec ctl-esc', 'aria-labelledby': 'ctl-esc' },
    secHead('ctl-esc', 'חריגות פתוחות', list.length),
    list.length
      ? [h('p', { class: 'perf-intro' }, 'חריגות שדווחו לליאור ועוד לא נסגרו. נסגרות כשליאור מסמן את המשימה כבוצעה.'),
        h('ul', { class: 'task-list' }, ...list.map((x) => taskRow(x, now)))]
      : h('p', { class: 'muted ctl-none' }, 'אין חריגות פתוחות.'));
}

// ── Ofir's weekly status summary (process 33, stages 8–10) ──
function statusWeek(now = new Date()) {
  const wk = weekKey(now);
  const list = clients.filter(inWork);
  const notes = new Map((statusNotes || []).filter((n) => n.week === wk).map((n) => [n.client_id, n]));
  return { wk, list, notes, done: list.filter((c) => notes.has(c.id)).length, total: list.length };
}
// Thursday: every client gets a summary, without exception.
function thursdayPass(now = new Date()) {
  if (weekdayIL(now) !== 4 || statusNotes === null || !isBusinessDay(now)) return null;
  const w = statusWeek(now);
  return w.total && w.done < w.total ? w : null;
}
function goToStatus() {
  // Not a tab of this profile (Ofir's personal one since 20.10.2026): the address moves to the
  // manager profile (the hashchange handler), then the summary takes the focus.
  if (!tabsShown().includes('control')) { window.addEventListener('hashchange', goToStatus, { once: true }); location.hash = '#control'; return; }
  setView('control');
  const el = document.getElementById('ctl-status');
  el?.scrollIntoView({ block: 'start' });
  el?.focus({ preventScroll: true });
}
function thursdayCard() {
  const w = thursdayPass();
  if (!w) return null;
  return h('li', { class: 'wproc rv-card thu-card k-pc pc pc-full' },
    h('div', { class: 'k-pc-top' },
      cardMark(null, 'file', 'purple'),
      h('div', { class: 'wproc-h k-pc-body' },
        h('span', { class: 'wtitle' }, `מעבר חובה של יום חמישי: סיכום מצב לכל הלקוחות (${w.done}/${w.total})`),
        // Irit writes the Thursday summaries in her pass (pass.html, "סיכום חמישי"; Ofir's until
        // 26.10.2026); anyone else who opens the card, in the control.
        me === PASS_OWNER ? h('a', { class: 'btn-text', href: 'pass.html#th-h' }, 'מעבר לסיכום המצב')
          : h('a', { class: 'btn-text', href: '#control', onclick: (ev) => { ev.preventDefault(); goToStatus(); } }, 'מעבר לסיכום המצב'))),
    h('p', { class: 'task-meta' }, 'על כל לקוח: מצב נוכחי, מה חסר, פעולה הבאה, אחראי ומועד יעד.'),
    progressBar(w.done, w.total, 'לקוחות שסוכמו השבוע'));
}

// Where the client is: its station (the 8 stations, one source: messages-logic.js
// stationTitle), the same word as the card's "עכשיו" line and the client's status page.
const phaseTitle = (c) => (c.status === 'active' ? stationTitle(c, stateOf(c), new Date()) : CLIENT_STATUS[c.status]);

// The task opened from a summary's next action, while it is open.
const noteTask = (c, note) => tasks.find((t) => t.client_id === c.id && t.source === 'status' && t.title === noteTitle(note));
const noteTitle = (note) => String(note.next || '').trim().slice(0, 500);

async function taskFromNote(c, note, btn) {
  btn.disabled = true;
  try {
    const row = await addTask({ client_id: c.id, title: noteTitle(note), owner: note.owner, due_on: note.due_on, source: 'status' });
    tasks = [row, ...tasks];
    changed();
  } catch (err) {
    btn.disabled = false;
    toast(`המשימה לא נפתחה. ${errorText(err)}`);
    return;
  }
  renderKeepingFocus();
  document.querySelector(`#st-${CSS.escape(c.id)} .status-task a`)?.focus();
  toast(`נפתחה משימה ל${PEOPLE[note.owner].name}: ${noteTitle(note)}`);
}

function noteTaskControl(c, note) {
  if (!note.next) return null;
  if (!note.owner || !note.due_on) return h('span', { class: 'muted' }, 'כדי לפתוח משימה מהפעולה הבאה חסרים אחראי ומועד יעד.');
  if (noteTask(c, note)) {
    return h('span', { class: 'status-task' }, h('span', { class: 'sbadge s-done' }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), 'נפתחה משימה'),
      h('a', { class: 'btn-text', href: clientUrl(c.id, '#tasks') }, 'למשימה'));
  }
  // A task for Nirel needs a brief, which is written in the client card.
  if (BRIEF_REQUIRED.has(note.owner)) {
    return h('a', { class: 'btn-text', href: clientUrl(c.id, '#tasks') }, `פתיחת משימה ל${PEOPLE[note.owner].name} בכרטיס (עם בריף)`);
  }
  return h('button', {
    type: 'button', class: 'btn btn-sm', 'aria-label': `פתיחת משימה ל${PEOPLE[note.owner].name} אצל ${c.name}: ${noteTitle(note)}`,
    onclick: (ev) => taskFromNote(c, note, ev.currentTarget),
  }, 'פתיחת משימה');
}

function statusRow(c, note) {
  return h('li', { class: `status-row k-pc${note ? ' is-done' : ''}`, id: `st-${c.id}` },
    h('div', { class: 'status-head' },
      iconSquare(note ? 'check-circle' : 'note', note ? 'green' : 'purple'),
      h('a', { class: 'wclient', href: clientUrl(c.id) }, clientLabel(c)),
      h('span', { class: 'k-pill status-phase' }, phaseTitle(c)),
      note ? h('span', { class: 'sbadge s-done' }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), 'סוכם')
        : h('span', { class: 'sbadge s-waiting' }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), 'טרם סוכם'),
      h('button', {
        type: 'button', class: note ? 'btn-text status-edit' : 'btn btn-sm status-edit', 'aria-label': `${note ? 'עריכת' : 'כתיבת'} סיכום המצב של ${c.name}`,
        onclick: () => openStatus(c),
      }, note ? 'עריכה' : 'כתיבת סיכום')),
    note ? h('dl', { class: 'status-sum' },
      ...STATUS_FIELDS.filter(([k]) => note[k]).flatMap(([k, label]) => [h('dt', {}, label), h('dd', {}, note[k])]),
      note.owner ? [h('dt', {}, 'אחראי'), h('dd', {}, personChip(note.owner))] : null,
      note.due_on ? [h('dt', {}, 'מועד יעד'), h('dd', {}, dayShort(note.due_on))] : null) : null,
    note ? h('div', { class: 'status-by' }, h('span', { class: 'muted' }, `נכתב ע״י ${who(note.by_email)} · ${formatStamp(note.at)}`), noteTaskControl(c, note)) : null);
}

// Not summarised yet first, in the order of the clients list.
const passOrder = (w) => [...w.list].sort((a, b) => w.notes.has(a.id) - w.notes.has(b.id));

function statusSection(now) {
  const head = secHead('ctl-status', 'סיכום מצב שבועי', statusNotes === null ? null : `${statusWeek(now).done}/${statusWeek(now).total}`);
  if (statusNotes === null) {
    return h('section', { class: 'ctl-sec status-sec', 'aria-labelledby': 'ctl-status' }, head,
      h('p', { class: 'muted' }, `סיכומי המצב לא נטענו. ${statusError ? errorText(statusError) : ''}`));
  }
  const w = statusWeek(now);
  return h('section', { class: 'ctl-sec status-sec', 'aria-labelledby': 'ctl-status' }, head,
    h('p', { class: 'perf-intro' }, `השבוע שמתחיל ב־${dayShort(w.wk)}. לפחות פעם ביומיים עוברים על כל הלקוחות; ביום חמישי מעבר חובה עם סיכום מצב לכל לקוח. פעולה שצריך לבצע הופכת למשימה במערכת.`),
    h('p', { class: 'status-progress' }, h('span', {}, `סוכמו ${w.done} מתוך ${w.total} לקוחות`), progressBar(w.done, w.total, 'לקוחות שסוכמו השבוע')),
    w.total ? h('ul', { class: 'status-list' }, ...passOrder(w).map((c) => statusRow(c, w.notes.get(c.id))))
      : h('p', { class: 'muted ctl-none' }, 'אין לקוחות פעילים.'));
}

// The summary dialog. It stays open while the page refreshes in the background.
const statusDlg = $('dlg-status');
let statusFor = null;
statusDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === statusDlg) statusDlg.close(); });
const STATUS_REQUIRED = new Set(['current', 'next']);
fill($('status-fields'), ...STATUS_FIELDS.map(([k, label, hint]) => h('div', { class: 'field' },
  h('label', { for: `stf-${k}` }, label, STATUS_REQUIRED.has(k) ? null : h('span', { class: 'muted small' }, ' (אם יש)')),
  h('textarea', { class: 'input', id: `stf-${k}`, rows: 2, maxlength: k === 'next' ? 500 : 1000, placeholder: hint, required: STATUS_REQUIRED.has(k) }))));

// What the system already knows about the client, to write the summary from.
function systemFacts(c) {
  const s = stateOf(c);
  const next = live(c) ? nextStep(c, s) : null;
  const open = tasks.filter((t) => t.client_id === c.id).length;
  return [
    `שלב: ${phaseTitle(c) || '—'}`,
    next ? ` · הצעד הבא: ${procLabel(next.proc)}${next.waiting ? ' (ממתין ללקוח)' : ` (${namesOf(next.owners)})`}` : '',
    s.overdue && SHOW_LATE ? ` · ${s.overdue} תהליכים באיחור` : '',
    s.waitingOnClient ? ` · ממתין ללקוח: ${s.waitingOnClient}` : '',
    open ? ` · ${open} משימות פתוחות` : '',
  ].join('');
}
// "Fill from the system": the current phase, what is late, and the next step with its owner and due date.
function fillFromSystem(c) {
  const s = stateOf(c);
  const next = live(c) ? nextStep(c, s) : null;
  const late = s.states.filter((x) => x.status === 'overdue');
  if (!$('stf-current').value.trim()) $('stf-current').value = phaseTitle(c) || '';
  if (!$('stf-missing').value.trim() && late.length) $('stf-missing').value = late.map((x) => procLabel(x.proc)).join(', ');
  if (next && !next.waiting) {
    if (!$('stf-next').value.trim()) $('stf-next').value = procLabel(next.proc);
    const owner = next.owners.find(isStaff);
    if (!$('stf-owner').value && owner && next.owners.length === 1) $('stf-owner').value = owner;
    const st = s.states.find((x) => x.proc.id === next.proc.id);
    if (!$('stf-due').value && st?.dueAt) $('stf-due').value = dayIso(st.dueAt);
  }
  $('stf-current').focus();
}

function openStatus(c) {
  statusFor = c;
  const wk = weekKey(new Date());
  const note = (statusNotes || []).find((n) => n.client_id === c.id && n.week === wk) || null;
  const prev = (statusNotes || []).filter((n) => n.client_id === c.id && n.week < wk).sort((a, b) => (a.week < b.week ? 1 : -1))[0] || null;
  $('status-h').textContent = `סיכום מצב · ${c.name}`;
  fill($('status-ctx'), h('span', {}, `מהמערכת: ${systemFacts(c)}`), ' ',
    h('button', { type: 'button', class: 'btn-text', onclick: () => fillFromSystem(c) }, 'מילוי מהמערכת'));
  for (const [k] of STATUS_FIELDS) {
    $(`stf-${k}`).value = note?.[k] || '';
    $(`stf-${k}`).removeAttribute('aria-invalid');
  }
  $('stf-owner').removeAttribute('aria-invalid');
  $('stf-due').removeAttribute('aria-invalid');
  fill($('stf-owner'), h('option', { value: '' }, 'בחירה'),
    h('optgroup', { label: 'צוות' }, ...officePeople().map((p) => h('option', { value: p.key, selected: note?.owner === p.key }, p.name))),
    h('optgroup', { label: 'עורכים' }, ...editorPeople().map((p) => h('option', { value: p.key, selected: note?.owner === p.key }, p.name))));
  $('stf-due').value = note?.due_on || '';
  fill($('status-prev'), prev ? `בשבוע של ${dayShort(prev.week)} (${who(prev.by_email)}): ${[prev.current, prev.next].filter(Boolean).join(' · ')}` : null);
  $('status-prev').hidden = !prev;
  $('status-err').hidden = true;
  const w = statusWeek();
  $('status-next').hidden = !passOrder(w).some((x) => x.id !== c.id && !w.notes.has(x.id));
  statusDlg.showModal();
  $('stf-current').focus();
}

$('status-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const c = statusFor;
  const goNext = e.submitter?.id === 'status-next';
  const val = (id) => $(id).value.trim() || null;
  const row = {
    client_id: c.id, week: weekKey(new Date()),
    current: val('stf-current'), missing: val('stf-missing'), next: val('stf-next'),
    owner: $('stf-owner').value || null, due_on: $('stf-due').value || null,
  };
  // Ofir's protocol: every summary has the current state, the next action, who owns it and by when.
  const required = [['current', 'stf-current', 'מצב נוכחי'], ['next', 'stf-next', 'פעולה הבאה'], ['owner', 'stf-owner', 'אחראי'], ['due_on', 'stf-due', 'מועד יעד']];
  const missing = required.filter(([k]) => !row[k]);
  for (const [k, id] of required) $(id).setAttribute('aria-invalid', String(!row[k]));
  if (missing.length) {
    $('status-err').textContent = `חסר: ${missing.map(([, , label]) => label).join(', ')}. לכל לקוח רושמים מצב נוכחי, פעולה הבאה, אחראי ומועד יעד.`;
    $('status-err').hidden = false;
    $(missing[0][1]).focus();
    return;
  }
  for (const b of statusDlg.querySelectorAll('.dlg-foot .btn')) b.disabled = true;
  try {
    const saved = await saveStatusNote(row);
    statusNotes = [saved, ...(statusNotes || []).filter((n) => !(n.client_id === saved.client_id && n.week === saved.week))];
    changed();
  } catch (err) {
    $('status-err').textContent = `הסיכום לא נשמר. ${errorText(err)}`;
    $('status-err').hidden = false;
    return;
  } finally {
    for (const b of statusDlg.querySelectorAll('.dlg-foot .btn')) b.disabled = false;
  }
  const w = statusWeek();
  const next = goNext ? passOrder(w).find((x) => !w.notes.has(x.id)) : null;
  statusDlg.close();
  renderKeepingFocus();
  toast(`סיכום המצב של ${c.name} נשמר. סוכמו ${w.done} מתוך ${w.total} לקוחות.`);
  if (next) openStatus(next);
  else document.querySelector(`#st-${CSS.escape(c.id)} .status-edit`)?.focus();
});

// ── Editor load (Ofir, stage 5: before assigning a client to an editor) ──
const EDIT_STEPS = [['p22', 'עריכה'], ['p24', 'העלאה לדרייב והעברה לאופיר'], ['p27', 'תיקונים וסגירה']];
// Every editing job not finished in post: the client's own, and each extra shoot round's.
// `stage` as qa.html counts it (app/qa-logic.js jobStage, 10.11.2026): 'editing' and 'fixes'
// are the editor's load; 'waiting' (finished, with Ofir or the client) is not; once the
// client approved the videos the job is not here at all.
function editingJobs() {
  const out = [];
  for (const c of clients.filter(inWork)) {
    const s = stateOf(c);
    const st = (id) => s.states.find((x) => x.proc.id === id) || null;
    // A shoot with two editors is in the load of each of them.
    for (const u of [{ x: c, pre: '', round: null }, ...roundsOf(c).map((r) => ({ x: r, pre: `r${r.n}-`, round: r.n }))]) {
      const stage = jobStage(checks[c.id] || {}, u.pre.replace('-', '.'), { p24: st(`${u.pre}p24`), p27: st(`${u.pre}p27`) });
      if (!u.x.editor || !stage) continue;
      for (const editor of editorsOf(u.x)) out.push({ c, editor, round: u.round, stage, steps: EDIT_STEPS.map(([id, label]) => ({ label, s: st(`${u.pre}${id}`) })).filter((x) => x.s) });
    }
  }
  return out;
}
const inLoad = (j) => j.stage !== 'waiting';
// Shot and waiting for Ofir to assign an editor (process 22א).
const awaitingEditor = () => clients.filter(inWork).flatMap((c) => stateOf(c).states
  .filter((x) => x.proc.id.replace(/^r\d+-/, '') === 'p22a' && x.ready && !x.complete).map((x) => ({ c, x })));

function editorSection(now) {
  const jobs = editingJobs();
  const waiting = awaitingEditor();
  return h('section', { class: 'ctl-sec editor-sec', 'aria-labelledby': 'ctl-editors' },
    secHead('ctl-editors', 'עומס עורכים'),
    h('p', { class: 'perf-intro' }, 'לפני שיוך לקוח לעורך: כמה לקוחות כל עורך מחזיק, אילו משימות פתוחות לו, ומתי כל עריכה צריכה להסתיים (עד יום העסקים השלישי אצל אופיר, הרביעי כולל תיקונים).'),
    waiting.length ? h('div', { class: 'await-editor' },
      h('h3', { class: 'health-h' }, 'ממתינים לשיוך עורך', h('span', { class: 'n' }, String(waiting.length))),
      h('ul', { class: 'stuck' }, ...waiting.map(({ c, x }) => h('li', {},
        h('a', { class: 'wclient', href: clientUrl(c.id, `#${x.proc.id}`) }, clientLabel(c)), ' ',
        h('span', {}, procLabel(x.proc)), ' ', statusBadge(x.status, x.dueAt, now))))) : null,
    h('ul', { class: 'editor-list' }, ...EDITORS.map((key) => {
      const mine = jobs.filter((j) => j.editor === key && inLoad(j));
      const waits = jobs.filter((j) => j.editor === key && !inLoad(j)).length;
      const openTasks = tasks.filter((t) => t.owner === key && live(clientOf(t.client_id) || { status: 'cancelled' })).length;
      return h('li', { class: 'editor-card' },
        h('div', { class: 'editor-head' },
          personChip(key),
          h('span', { class: 'editor-count' }, `${workText({ jobs: mine })} · ${openTasks} ${openTasks === 1 ? 'משימה פתוחה' : 'משימות פתוחות'}`),
          waits ? h('span', { class: 'editor-count muted' }, waitingText(waits)) : null),
        mine.length ? h('ul', { class: 'edit-jobs' }, ...mine.map((j) => h('li', {},
          h('a', { class: 'wclient', href: clientUrl(j.c.id, `#${j.steps[0]?.s.proc.id || ''}`) }, clientLabel(j.c), j.round ? ` · סבב ${j.round}` : ''),
          h('ol', { class: 'edit-steps' }, ...j.steps.map(({ label, s }) => h('li', {},
            h('span', { class: 'edit-k' }, `${s.proc.num} · ${label}`),
            statusBadge(s.status, s.dueAt, now),
            s.status !== 'done' && s.dueAt ? h('span', { class: 'muted num' }, `יעד ${formatWhen(s.dueAt, now)}`) : null))))))
          : h('p', { class: 'muted ctl-none' }, 'אין כרגע לקוחות בעריכה.'));
    })));
}

// ── System integrity (Ofir, stages 12–14) ────
function lastActivity(c) {
  const times = [c.created_at, c.deal_at, workFloor(c), lastLog.get(c.id),
    ...Object.values(checks[c.id] || {}).map((x) => x.at),
    ...tasks.filter((t) => t.client_id === c.id).map((t) => t.created_at),
    ...(statusNotes || []).filter((n) => n.client_id === c.id).map((n) => n.at),
  ].filter(Boolean).map((v) => new Date(v).getTime()).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}
const FIELD_LABEL = { char_at: 'מועד פגישת האפיון', shoot_at: 'מועד יום הצילום', editor: 'עורך משויך' };
const phaseAt = (key) => (key.startsWith('round-') ? PHASES.findIndex((p) => p.key === 'ongoing') - 0.5 : PHASES.findIndex((p) => p.key === key));
// Details a client must have by the phase it reached.
function missingKeyFields(c) {
  const cur = phaseAt(stateOf(c).current);
  const out = [];
  if (cur > phaseAt('onboarding') && !c.char_at) out.push('char_at');
  if (cur >= phaseAt('prep') && !c.shoot_at) out.push('shoot_at');
  if (cur >= phaseAt('post') && !c.editor) out.push('editor');
  return out;
}
function integrity(now) {
  const open = clients.filter(inWork);
  return {
    idle: open.map((c) => ({ c, at: lastActivity(c) })).filter((x) => x.at && businessDaysBetween(x.at, now) >= 5).sort((a, b) => a.at - b.at),
    noDue: withClient(tasks.filter((t) => !t.due_on)),
    missing: open.map((c) => ({ c, fields: missingKeyFields(c) })).filter((x) => x.fields.length),
    late: open.flatMap((c) => stateOf(c).states.filter((x) => SHOW_LATE && x.status === 'overdue' && businessDaysBetween(x.dueAt, now) > 2).map((x) => ({ c, x })))
      .sort((a, b) => a.x.dueAt - b.x.dueAt),
  };
}

// One row per client, its most overdue process first.
function lateByClient(late) {
  const m = new Map();
  for (const r of late) (m.get(r.c.id) || m.set(r.c.id, { c: r.c, list: [] }).get(r.c.id)).list.push(r.x);
  return [...m.values()];
}

function healthSection(now) {
  const { idle, noDue, missing, late } = integrity(now);
  const total = idle.length + noDue.length + missing.length + lateByClient(late).length;
  const group = (cls, title, list, row) => (list.length ? h('div', { class: `health-group ${cls}` },
    h('h3', { class: 'health-h' }, title, h('span', { class: 'n' }, String(list.length))),
    capList(h('ul', { class: 'stuck health-list' }, ...list.map(row)), 5, `ctl:${cls}`)) : null);
  return h('section', { class: 'ctl-sec health-sec', 'aria-labelledby': 'ctl-health' },
    secHead('ctl-health', 'תקינות המערכת', total),
    h('p', { class: 'perf-intro' }, 'המערכת צריכה לשקף את המצב בפועל: לכל לקוח שלב נכון, לכל משימה אחראי ומועד יעד, ואף לקוח לא נתקע בין שלבים.'),
    total ? [
      group('h-late', 'תהליכים באיחור של יותר מיומיים', lateByClient(late), ({ c, list }) => h('li', {},
        h('a', { class: 'wclient', href: clientUrl(c.id) }, clientLabel(c)),
        h('span', { class: 'muted' }, ` · ${list.length === 1 ? 'תהליך אחד' : `${list.length} תהליכים`}`),
        h('ul', { class: 'late-procs' }, ...list.map((x) => h('li', {},
          h('a', { href: clientUrl(c.id, `#${x.proc.id}`) }, procLabel(x.proc)), ' ', peopleChips(peopleOf(x)),
          h('span', { class: 'muted' }, ` · באיחור ${lateBy(x.dueAt, now)}`)))))),
      group('h-idle', 'לקוחות בלי פעילות 5 ימי עסקים ומעלה', idle, ({ c, at: t }) => h('li', {},
        h('a', { class: 'wclient', href: clientUrl(c.id) }, clientLabel(c)),
        h('span', { class: 'muted' }, ` · ${phaseTitle(c) || ''} · פעילות אחרונה ${formatStamp(t)} (${businessDaysBetween(t, now)} ימי עסקים)`))),
      group('h-missing', 'חסרים פרטים לשלב שהלקוח נמצא בו', missing, ({ c, fields }) => h('li', {},
        h('a', { class: 'wclient', href: clientUrl(c.id) }, clientLabel(c)),
        h('span', {}, ` · חסר: ${fields.map((f) => FIELD_LABEL[f]).join(', ')}`),
        h('span', { class: 'muted' }, ` · שלב: ${phaseTitle(c) || ''}`))),
      group('h-nodue', 'משימות פתוחות בלי מועד יעד', noDue, ({ t, c }) => h('li', {},
        h('a', { class: 'wclient', href: clientUrl(c.id, '#tasks') }, clientLabel(c)), ' · ',
        h('span', {}, t.title), ' ', personChip(t.owner), taskBadge(t))),
    ] : h('p', { class: 'muted ctl-none' }, 'לא נמצאו חוסרים. המערכת תקינה.'));
}

// ── Daily control (processes 32, 33) ─────────
function contactLinks(c) {
  if (!c.phone) return h('span', { class: 'muted' }, 'אין טלפון בכרטיס');
  return h('span', { class: 'contact' },
    h('a', { class: 'btn-text', href: `tel:${String(c.phone).replace(/[^\d+]/g, '')}` }, 'התקשרות'),
    h('a', { class: 'btn-text', href: whatsappLink(c.phone, ''), target: '_blank', rel: 'noopener' }, 'WhatsApp'));
}

const PERSON_COLS = ['עובד', 'דחוף', 'באיחור', 'להיום', 'פתוחים', 'ממתין ללקוח', 'לקוחות עם איחור'].filter((t) => SHOW_LATE || !/איחור/.test(t));
function personRows() {
  return STAFF_PEOPLE().map((p) => {
    const w = workFor(p.key);
    const late = w.filter((g) => g.late); // the same count as that person's "באיחור" tab (section 50)
    return {
      p, late: late.length, today: w.filter((g) => bucketFor(g) === 'today').length, open: w.length, urgent: w.filter((g) => g.urgent).length,
      waiting: w.filter((g) => g.status === 'client').length, opened: store.get(openedKey(p.key)),
      clients: [...new Set(late.map((g) => g.client.name))],
    };
  });
}
function personRow(r) {
  return h('tr', {},
    h('td', { 'data-label': 'עובד' }, personChip(r.p.key), h('small', { class: 'by' }, r.p.role)),
    h('td', { 'data-label': 'דחוף', class: r.urgent ? 'late num' : 'num' }, String(r.urgent)),
    SHOW_LATE ? h('td', { 'data-label': 'באיחור', class: r.late ? 'late num' : 'num' }, String(r.late)) : null,
    h('td', { 'data-label': 'להיום', class: 'num' }, String(r.today)),
    h('td', { 'data-label': 'פתוחים', class: 'num' }, String(r.open)),
    h('td', { 'data-label': 'ממתין ללקוח', class: 'num' }, String(r.waiting)),
    SHOW_LATE ? h('td', { 'data-label': 'לקוחות עם איחור', class: 'client' }, r.clients.join(', ') || '—') : null,
    h('td', { class: 'acts-cell' }, h('div', { class: 'row-acts' },
      h('button', {
        // Someone else's list is the manager profile's (#team). From the daily control of
        // Ofir or Irit in their personal profile the address opens it there (it showed
        // their own list instead), and the button at the top leads back.
        type: 'button', class: 'btn-text', onclick: () => { minePerson = r.p.key; if (personal) location.hash = '#team'; else setView('mine'); },
      }, `הרשימה של ${r.p.name}`),
      summaryActions(r.p.key, 'row'),
      r.opened ? h('span', { class: 'muted small' }, `נפתח היום ${hm(r.opened)}`) : null)));
}

function jumpLinks(items) {
  return h('nav', { class: 'ctl-nav', 'aria-label': 'חלקי הבקרה' },
    h('ul', { class: 'chips-row' }, ...items.filter(Boolean).map(([id, label, n]) => h('li', {},
      h('button', {
        type: 'button', class: 'chip', onclick: () => { const el = $(id); el?.scrollIntoView({ block: 'start' }); el?.focus({ preventScroll: true }); },
      }, label, n === null || n === undefined ? null : h('span', { class: 'n' }, String(n)))))));
}

function renderControl() {
  drawn('control');
  const now = new Date();
  const rows = personRows();
  const { late: stuck, waiting } = controlLists(now);
  const byClient = new Map();
  for (const w of waiting) (byClient.get(w.c.id) || byClient.set(w.c.id, { c: w.c, list: [] }).get(w.c.id)).list.push(w.x);
  const teamOpened = store.get(openedKey('team'));
  const urgentN = openUrgent().length;
  const sw = statusNotes === null ? null : statusWeek(now);
  const health = integrity(now);

  fill($('control'),
    jumpLinks([
      urgentN ? ['ctl-urgent', 'דחוף', urgentN] : null,
      ['ctl-esc', 'חריגות', openEscalations().length],
      ['rv-h', 'הבקרה של היום', null],
      ['ctl-people', 'לפי עובד', null],
      SHOW_LATE ? ['ctl-late', 'באיחור', stuck.length] : null,
      ['ctl-wait', 'ממתין ללקוח', byClient.size],
      ['ctl-status', 'סיכום מצב שבועי', sw ? `${sw.done}/${sw.total}` : null],
      ['ctl-editors', 'עומס עורכים', null],
      ['ctl-health', 'תקינות המערכת', health.idle.length + health.noDue.length + health.missing.length + lateByClient(health.late).length],
    ]),
    urgentSection(now),
    escalationSection(now),
    reviewPanel(now, rows),
    h('div', { class: 'team-summary' }, summaryActions('team', 'control'),
      teamOpened ? h('span', { class: 'muted small' }, `נפתח היום ${hm(teamOpened)}`) : null),
    h('h2', { class: 'wgroup-h', id: 'ctl-people', tabindex: '-1' }, 'לפי עובד', h('span', { class: 'muted small' }, 'נספר בתהליכים')),
    h('div', { class: 'table-wrap' }, h('table', { class: 'qtable ctable' },
      h('thead', {}, h('tr', {}, ...PERSON_COLS.map((t) => h('th', { scope: 'col' }, t)), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'פעולות')))),
      h('tbody', {}, ...rows.filter((r) => !r.p.editor).map(personRow)),
      h('tbody', { class: 'editors-group' },
        h('tr', { class: 'group-row' }, h('th', { scope: 'colgroup', colspan: String(PERSON_COLS.length + 1) }, 'עורכים')),
        ...rows.filter((r) => r.p.editor).map(personRow)))),
    !SHOW_LATE ? null : h('h2', { class: 'wgroup-h', id: 'ctl-late', tabindex: '-1' }, 'באיחור אצלנו', h('span', { class: 'n' }, String(stuck.length))),
    !SHOW_LATE ? null : stuck.length
      // A card per client; each late process a soft row inside it, its deadline a hot pill (section 61).
      ? capList(h('ul', { class: 'stuck ctl-cards' }, ...stuck.map(({ c, lateProcs, lateTasks }) => h('li', { class: 'k-pc k-pc-late' },
        h('div', { class: 'ctl-card-h' }, iconSquare('alert', 'pink'), h('a', { href: clientUrl(c.id), class: 'wclient' }, clientLabel(c))),
        clientNotes(c, now),
        h('ul', { class: 'k-inset' },
          ...lateProcs.map((x) => h('li', {},
            h('a', { href: clientUrl(c.id, `#${x.proc.id}`) }, procLabel(x.proc)), ' ',
            peopleChips(peopleOf(x)),
            x.proc.owners.length > 1 && !x.claim ? h('span', { class: 'k-pill' }, 'לא נלקח') : null,
            h('span', { class: 'ctl-when num' }, h('i', { class: 'k-sep' }, ' · '), h('span', { class: 'k-pill k-pill-late' }, `יעד ${formatWhen(x.dueAt)}`)))),
          ...lateTasks.map((t) => h('li', {},
            h('a', { href: clientUrl(c.id, '#tasks') }, `משימה: ${t.title}`), ' ', personChip(t.owner), taskBadge(t),
            h('span', { class: 'ctl-when num' }, h('i', { class: 'k-sep' }, ' · '), h('span', { class: 'k-pill k-pill-late' }, `עד ${formatDay(t.due_on)}`)))))))), 6, 'ctl:late')
      : emptyState({ text: 'אין לקוחות עם תהליכים או משימות באיחור.' }),
    h('h2', { class: 'wgroup-h', id: 'ctl-wait', tabindex: '-1' }, 'ממתין ללקוח · צריך ליצור קשר', h('span', { class: 'n' }, String(byClient.size))),
    byClient.size
      ? capList(h('ul', { class: 'stuck waiting-list ctl-cards' }, ...[...byClient.values()].map(({ c, list }) => h('li', { class: 'k-pc' },
        h('div', { class: 'wait-head ctl-card-h' }, iconSquare('hourglass', 'orange'), h('a', { href: clientUrl(c.id), class: 'wclient' }, clientLabel(c)), contactLinks(c)),
        clientNotes(c, now),
        h('ul', { class: 'k-inset' }, ...list.map((x) => h('li', {},
          h('a', { href: clientUrl(c.id, `#${x.proc.id}`) }, procLabel(x.proc)),
          h('span', { class: 'muted' }, ` · מאז ${formatStamp(x.wait.at)}`),
          x.wait.reason ? h('span', {}, ` · ״${x.wait.reason}״`) : null,
          x.wait.recheck ? h('span', { class: 'muted' }, ` · לבדוק שוב: ${dayShort(x.wait.recheck)}`) : null,
          recheckDue(x.wait) ? h('span', { class: 'k-pill k-pill-warn' }, 'הגיע מועד הבדיקה') : null,
          businessDaysBetween(new Date(x.wait.at), now) > 2 ? h('span', { class: 'k-pill' }, 'ממתין יותר מיומיים') : null)))))), 6, 'ctl:wait')
      : emptyState({ text: 'אין לקוחות שממתינים להם.' }),
    statusSection(now),
    editorSection(now),
    healthSection(now),
  );
}

// ── Performance: screen 4, the team (section 6; decision 22) ──
let perfDays = 30;
const perfLog = new Map(); // days -> { rows, changes }
const baseId = (proc) => proc.id.replace(/^r\d+-/, '');

// Processes closed in the window, with their due date and how long they took,
// in office minutes (the protocol's target too). A process closed entirely as
// "not relevant" is not counted, and neither is imported history. Waiting on the
// client is not the employee's time, and neither is editing stopped for someone
// else's task: both are taken off the duration and move the deadline (app/health.js).
function closings(days, now, log = null) {
  return closedProcesses(clients, { stateOf, checksByClient: checks, since: new Date(now.getTime() - days * 864e5), now, log });
}
const medianRow = (rows, f) => {
  const r = rows.filter((x) => x[f] !== null).sort((a, b) => a[f] - b[f]);
  return r.length ? r[Math.floor((r.length - 1) / 2)] : null;
};
const FEW = 5;
function onTimeCell(done, onTime) {
  if (done < FEW) return h('span', { class: 'muted' }, `מעט מדי נתונים (${done})`);
  return h('span', { class: 'rate' }, `${onTime} מתוך ${done} (${Math.round((onTime / done) * 100)}%) `,
    h('span', { class: 'pbar', role: 'img', 'aria-label': `בזמן: ${onTime} מתוך ${done}` },
      h('span', { class: 'pbar-fill', style: `inline-size:${Math.round((onTime / done) * 100)}%` })));
}

// Weekly calls (31): logged calls out of the client-weeks the call was due
// (imported history is not a call made that week).
function weeklyCalls(log, days, now) {
  const since = new Date(now.getTime() - days * 864e5);
  let due = 0; let done = 0;
  for (const c of clients.filter(live)) {
    if (inLanding(c)) continue;
    const s = stateOf(c).states.find((x) => x.proc.id === 'p31');
    if (!s?.startAt) continue;
    const from = new Date(Math.max(since, s.startAt));
    const weeks = Math.floor((now - from) / (7 * 864e5));
    if (weeks <= 0) continue;
    due += weeks;
    const hit = new Set(log.filter((l) => l.client_id === c.id && l.item_key === 'p31.call' && l.action === 'done' && l.note !== IMPORT_NOTE && new Date(l.at) >= from)
      .map((l) => Math.floor((new Date(l.at) - from) / (7 * 864e5))).filter((i) => i < weeks));
    done += hit.size;
  }
  return { due, done };
}

// Editing jobs an editor holds now, against the cap (null for anyone else).
const editorLoad = (key) => (EDITORS.includes(key) ? editingJobs().filter((j) => j.editor === key && inLoad(j)).length : null);
const TEAM_COLS = ['עובד', 'פתוחים', 'באיחור', 'להשבוע', 'בזמן', 'זמן חציוני מול נורמה', 'עומס עריכה', 'החזרות לתיקון', 'לא רלוונטי', 'שינויי מועד'].filter((t) => SHOW_LATE || t !== 'באיחור');

async function renderPerformance() {
  const box = $('performance');
  const now = new Date();
  const own = scope === 'own';
  const viewer = { me, scope, error: viewerError };
  const chips = h('div', { class: 'chips-row', role: 'group', 'aria-label': 'תקופה' }, ...[30, 90].map((d) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(perfDays === d), onclick: () => { perfDays = d; renderPerformance(); },
  }, `${d} הימים האחרונים`)));
  const intro = h('p', { class: 'perf-intro' }, 'נמדד מהיעד המחושב עד שהתהליך נסגר. הזמנים בשעות העבודה: א׳–ה׳, בלי חגים, 09:00–18:00 (בערב חג עד 13:00). תהליך שכולו ״לא רלוונטי״ לא נספר, וגם לא היסטוריה שיובאה. זמן שבו התהליך המתין ללקוח לא נספר, וגם לא עריכה שנעצרה בגלל משימה של מישהו אחר: הם יורדים מהזמן בפועל, והיעד הוארך בהם אם התחילו לפני היעד.');
  const days = perfDays;
  if (!perfLog.has(days)) {
    fill(box, chips, intro, h('p', { class: 'state' }, 'מחשב…'));
    const since = new Date(now.getTime() - days * 864e5).toISOString();
    try {
      // Returns to fix count against the whole history of their items, not just the window's.
      const hist = historyKeys(clients);
      const [rows, changes, full] = await Promise.all([loadAllLog(since), loadDateChanges({ sinceIso: since }).catch(() => null), loadLogFor(hist).catch(() => null)]);
      perfLog.set(days, { rows: withHistory(rows, full, hist), changes });
    } catch (err) {
      if (view !== 'performance' || days !== perfDays) return;
      fill(box, chips, intro, h('div', { class: 'state' }, `הנתונים לא נטענו. ${errorText(err)} `,
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => renderPerformance() }, 'ניסיון נוסף')));
      return;
    }
    if (view !== 'performance' || days !== perfDays) return;
  }
  const { rows: log, changes } = perfLog.get(days);
  const rows = closings(days, now, log);
  const calls = weeklyCalls(log, days, now);
  const byProc = PROCESSES.filter((p) => !p.recurring).map((p) => ({ p, list: rows.filter((r) => r.key === p.id) })).filter((x) => x.list.length);
  const procTable = !byProc.length ? emptyState({ icon: 'chart', tone: 'blue', text: 'עוד אין מספיק תהליכים שנסגרו בתקופה הזו. הנתונים יופיעו אחרי שייסגרו תהליכים עם יעד מחושב.' })
    : h('div', { class: 'table-wrap' }, h('table', { class: 'qtable ctable perf-table' },
      h('caption', { class: 'sr-only' }, 'לפי תהליך'),
      h('thead', {}, h('tr', {}, ...['תהליך', 'זמן ביצוע בפרוטוקול', 'נסגרו', 'בזמן', 'זמן בפועל (חציון)', 'יעד'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...byProc.map(({ p, list }) => {
        const onTime = list.filter((r) => r.onTime).length;
        const med = medianRow(list, 'min');
        const tgt = medianRow(list, 'targetMin');
        const flag = list.length >= FEW && med && tgt && med.min > 2 * tgt.targetMin;
        return h('tr', {},
          h('td', { 'data-label': 'תהליך', class: 'client' },
            h('details', { class: 'perf-proc' }, h('summary', {}, `${p.num} · ${p.title}`),
              h('ul', {}, ...list.sort((a, b) => b.completedAt - a.completedAt).map((r) => h('li', {},
                `${r.client.name}${roundOf(r.proc) ? ` · סבב ${roundOf(r.proc)}` : ''} · יעד ${formatWhen(r.dueAt, now)} · נסגר ${formatWhen(r.completedAt, now)}${r.min !== null ? ` · ${officeMinutes(r.min)} בשעות העבודה` : ''}${r.onTime ? '' : ' · אחרי היעד'}`)))),
            flag ? h('span', { class: 'tag tag-warn' }, 'כדאי לבדוק את התהליך או את היעד') : null),
          h('td', { 'data-label': 'זמן ביצוע בפרוטוקול', class: 'client sla' }, p.sla),
          h('td', { 'data-label': 'נסגרו', class: 'num' }, String(list.length)),
          h('td', { 'data-label': 'בזמן', class: 'client' }, onTimeCell(list.length, onTime)),
          h('td', { 'data-label': 'זמן בפועל (חציון)' }, med ? officeMinutes(med.min) : '—'),
          h('td', { 'data-label': 'יעד' }, tgt ? officeMinutes(tgt.targetMin) : '—'));
      }))));

  // One row per person: open, late and this week; on time; median against the
  // norm; an editor's load against the cap; returns to fix; and the anti-gaming
  // counts ("not relevant" on a required item, deadline changes).
  const team = (keys) => teamRows(keys, {
    work: (k) => workFor(k), rows, log, changes, directory, jobs: editorLoad, clients, since: new Date(now.getTime() - days * 864e5), now,
  });
  const personRow = (r) => h('tr', {},
    h('td', { 'data-label': 'עובד' }, personChip(r.key)),
    h('td', { 'data-label': 'פתוחים', class: 'num' }, String(r.open)),
    SHOW_LATE ? h('td', { 'data-label': 'באיחור', class: r.late ? 'late num' : 'num' }, String(r.late)) : null,
    h('td', { 'data-label': 'להשבוע', class: 'num' }, String(r.week)),
    h('td', { 'data-label': 'בזמן', class: 'client' }, onTimeCell(r.done, r.onTime)),
    h('td', { 'data-label': 'זמן חציוני מול נורמה' }, r.median === null ? '—' : `${officeMinutes(r.median)}${r.norm ? ` · נורמה ${officeMinutes(r.norm)}` : ''}`),
    h('td', { 'data-label': 'עומס עריכה' }, r.load === null ? '—' : [`${r.load} מתוך ${r.cap}`, r.load > r.cap ? h('span', { class: 'tag tag-warn' }, 'מעל התקרה') : null]),
    h('td', { 'data-label': 'החזרות לתיקון', class: 'num' }, String(r.rework)),
    h('td', { 'data-label': 'לא רלוונטי', class: 'num' }, String(r.na)),
    h('td', { 'data-label': 'שינויי מועד', class: 'num' }, r.moves === null ? '—' : String(r.moves)));
  const personTable = (caption, keys) => {
    const list = team(keys);
    const office = list.filter((r) => !PEOPLE[r.key]?.editor);
    const editors = list.filter((r) => PEOPLE[r.key]?.editor);
    return h('div', { class: 'table-wrap' }, h('table', { class: 'qtable ctable perf-table perf-people' },
      h('caption', { class: 'sr-only' }, caption),
      h('thead', {}, h('tr', {}, ...TEAM_COLS.map((t) => h('th', { scope: 'col' }, t)))),
      office.length ? h('tbody', {}, ...office.map(personRow)) : null,
      editors.length ? h('tbody', { class: 'editors-group' },
        office.length ? h('tr', { class: 'group-row' }, h('th', { scope: 'colgroup', colspan: String(TEAM_COLS.length) }, 'עורכים')) : null,
        ...editors.map(personRow)) : null));
  };

  // Decision 22: the owner and Lior see everyone; everyone else sees only their own row.
  fill(box, chips, intro,
    me ? h('section', { class: 'perf-me', 'aria-label': 'הנתונים שלי' }, h('h2', { class: 'wgroup-h' }, 'הנתונים שלי'), personTable('הנתונים שלי', [me])) : null,
    own ? null : [
      h('h2', { class: 'wgroup-h' }, 'לפי תהליך'),
      h('p', { class: 'perf-intro' }, 'אחוז נמוך בתהליך הוא קודם כול סימן לבדוק את התהליך או את היעד.'),
      procTable,
      h('h2', { class: 'wgroup-h' }, 'שיחה שבועית (31)'),
      h('p', { class: 'perf-calls' }, calls.due ? `שיחות שתועדו: ${calls.done} מתוך ${calls.due} שבועות־לקוח` : 'עוד אין לקוחות בשלב השיחות השבועיות בתקופה הזו.')],
    seesWholeTeam(viewer) ? h('section', { class: 'perf-team', 'aria-label': 'הצוות' },
      h('h2', { class: 'wgroup-h' }, 'הצוות'),
      h('p', { class: 'perf-intro' }, `כל אחד בצוות רואה רק את השורה שלו. אין טבלת דירוג. עומס עריכה: לקוחות בעריכה מול תקרה של ${EDITOR_CAP}. ״לא רלוונטי״ ושינויי מועד נספרים לפי מי שסימן.`),
      personTable('הצוות', STAFF_PEOPLE().map((p) => p.key))) : null);
}

// ── New client: the deal details, or an existing client imported mid-way ──
const dlg = $('dlg-new');
let quotesForNew = [];
let importing = false;
let derivedShoot = false;   // the shoot type shown was set from the package, not picked
let pendingChecks = null;   // the client opened but its first checks did not save: submitting retries only them
const P01 = ['p01.prepared', 'p01.sent', 'p01.signed'];
const pad2 = (n) => String(n).padStart(2, '0');
// Date inputs are in Israel time, whatever the device's zone.
const toLocalInput = (v) => inputValueIL(new Date(v));
const fromLocalInput = (v) => (v ? fromInputIL(v)?.toISOString() ?? null : null);
const quoteOf = () => quotesForNew.find((x) => x.id === $('new-quote').value) || null;
// The agreement's add-ons count only while its own package is the one chosen.
const selectionFor = (pkg, q) => (q && q.package_id === pkg ? q.selection : null);
const delivText = (d) => [...DELIVERABLES.map((x) => [x.label, d[x.key]]), ['ימי צילום', d.shoot_days]]
  .filter(([, n]) => n > 0).map(([l, n]) => `${l} ${n}`).join(' · ');
// A field fixed after a failed save stops being marked; the message goes when none is left.
function clearInvalid(el) {
  if (!el?.hasAttribute('aria-invalid')) return;
  el.removeAttribute('aria-invalid');
  if (!dlg.querySelector('[aria-invalid]')) $('new-err').hidden = true;
}

fill($('new-package'), h('option', { value: '' }, 'לא מהקטלוג (כמויות בכרטיס)'), ...PACKAGE_OPTIONS.map((p) => h('option', { value: p.id }, p.name)));
fill($('new-station'), h('option', { value: '' }, 'בחירת תחנה'), ...STATIONS.map((st, i) => h('option', { value: st.key }, `${i + 1}. ${st.title}`)));

function setMode(imp) {
  importing = imp;
  $('new-mode-new').setAttribute('aria-pressed', String(!imp));
  $('new-mode-import').setAttribute('aria-pressed', String(imp));
  $('new-import').hidden = !imp;
  $('new-station').required = imp;
  $('new-submit').textContent = imp ? 'ייבוא הלקוח' : 'פתיחת כרטיס לקוח';
}
$('new-mode-new').addEventListener('click', () => setMode(false));
$('new-mode-import').addEventListener('click', () => { setMode(true); $('new-station').focus(); });

// Quantities and the shoot type follow the package, for manual opens too.
function packageChanged() {
  const pkg = $('new-package').value;
  const q = quoteOf();
  const d = dealDeliverables(pkg, selectionFor(pkg, q));
  $('new-package-hint').textContent = Object.keys(d).length
    ? `בכרטיס: ${delivText(d)}${selectionFor(pkg, q) ? ' (כולל התוספות בהסכם)' : ''}`
    : 'את הכמויות מזינים בכרטיס הלקוח.';
  const st = shootTypeOf(pkg);
  if (st) { $('new-shoot-type').value = st; clearInvalid($('new-shoot-type')); } else if (derivedShoot) $('new-shoot-type').value = '';
  derivedShoot = !!st;
  $('new-shoot-hint').textContent = st ? 'לפי החבילה.' : 'לבחור במפורש.';
}
$('new-package').addEventListener('change', packageChanged);
$('new-shoot-type').addEventListener('change', () => { derivedShoot = false; $('new-shoot-hint').textContent = ''; });
for (const type of ['input', 'change']) dlg.addEventListener(type, (e) => clearInvalid(e.target));

// The client opened but its first checks did not save. Closing drops the retry, and
// nothing else can redo an import: everything before the station would show as late.
// So the dialog closes only after the user agrees to lose them.
const unsaved = () => !!(pendingChecks && (pendingChecks.signed.length || pendingChecks.imported.length || pendingChecks.contract));
let letGo = false;
function mayClose() {
  if (!unsaved()) return true;
  letGo = confirm(!pendingChecks.signed.length && !pendingChecks.imported.length
    ? 'הלקוח כבר נפתח, אבל קובץ החוזה לא הועלה. אפשר להעלות אותו אחר כך מהכרטיס, תחת ״החוזה והחבילה״. לסגור?'
    : pendingChecks.imported.length
    ? 'הלקוח כבר נפתח, אבל סימוני הייבוא לא נשמרו. בלעדיהם כל מה שלפני התחנה יופיע באיחור, ואי אפשר להריץ את הייבוא שוב. לסגור בכל זאת?'
    : 'הלקוח כבר נפתח, אבל הסימון של תהליך 1 (נחתם במערכת) לא נשמר. לסגור בכל זאת?');
  if (!letGo) $('new-submit').focus();
  return letGo;
}
dlg.addEventListener('click', (e) => { if ((e.target.closest('[data-close]') || e.target === dlg) && mayClose()) dlg.close(); });
dlg.addEventListener('cancel', (e) => { if (e.cancelable && !mayClose()) e.preventDefault(); });
dlg.addEventListener('close', () => {
  // An Escape the browser does not let the page stop: reopen, with the retry still there.
  if (unsaved() && !letGo) { dlg.showModal(); $('new-submit').focus(); return; }
  letGo = false;
  // Closed after the client opened: the list shows it.
  if (pendingChecks) { pendingChecks = null; load(); }
});
$('btn-new').addEventListener('click', async () => {
  $('new-form').reset();
  $('new-err').hidden = true;
  for (const el of dlg.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  pendingChecks = null;
  derivedShoot = false;
  setMode(false);
  packageChanged();
  contractChanged();
  $('new-submit').disabled = false;
  dlg.showModal();
  $('new-name').focus();
  try {
    quotesForNew = await signedQuotes();
  } catch { quotesForNew = []; }
  $('from-quote-field').hidden = !quotesForNew.length;
  contractChanged();
  fill($('new-quote'), h('option', { value: '' }, 'בלי הסכם (מילוי ידני)'),
    ...quotesForNew.map((q) => h('option', { value: q.id }, `${q.number} · ${q.client_name}${q.company ? ` (${q.company})` : ''} · נחתם ${formatDay(q.signed_at)}`)));
});
// The contract: an agreement signed in the system, or else a signed contract's file.
const FILE_HINT = 'חוזה שנחתם על נייר או מחוץ למערכת. לא חובה. נשמר בכרטיס, תחת ״החוזה והחבילה״, ובתיק הלקוח.';
function contractChanged() {
  const q = quoteOf();
  $('new-file-field').hidden = !!q;
  $('new-file-label').textContent = quotesForNew.length ? 'או קובץ חוזה חתום (PDF או תמונה)' : 'קובץ חוזה חתום (PDF או תמונה)';
  if (q) $('new-contract-file').value = '';
  if (!$('new-contract-file').files?.length) { $('new-file-hint').textContent = FILE_HINT; $('new-file-hint').classList.remove('err'); }
}
$('new-contract-file').addEventListener('change', () => {
  const f = $('new-contract-file').files?.[0];
  const p = f ? contractFileProblem(f) : null;
  $('new-file-hint').textContent = p || (f ? `נבחר: ${f.name}. יישמר בכרטיס, תחת ״החוזה והחבילה״, ובתיק הלקוח.` : FILE_HINT);
  $('new-file-hint').classList.toggle('err', !!p);
});
$('new-quote').addEventListener('change', () => {
  const q = quoteOf();
  contractChanged();
  if (!q) { packageChanged(); return; }
  $('new-name').value = q.client_name || '';
  $('new-business').value = q.company || '';
  $('new-phone').value = q.phone || '';
  // The shoot type comes from the agreement's package in the catalog.
  $('new-package').value = PACKAGES[q.package_id] ? q.package_id : '';
  packageChanged();
  const p = partsIL(new Date(q.signed_at));
  $('new-contract-end').value = dayKeyIL(dateIL(p.year, p.month + (Number(q.term_months) || 12), p.day, 12));
  $('new-deal-at').value = q.signed_at ? toLocalInput(q.signed_at) : '';
});

// The client's first checks: process 1 when it was signed in the system, and the
// import of everything before its station. Each batch saves whole or not at all.
async function saveFirstChecks(p) {
  if (p.signed.length) { await setChecksBulk(p.row.id, p.signed, 'done', p.signedNote); p.signed = []; }
  if (p.imported.length) { await setChecksBulk(p.row.id, p.imported, 'done', IMPORT_NOTE); p.imported = []; }
}
// The signed contract's file, into the new client's files (app/contract-file.js).
async function saveContractFile(p) {
  if (!p.contract) return;
  const { uploadClientFile } = await import('./files-ui.js');
  const row = await uploadClientFile(p.row.id, CONTRACT_KIND, p.contract, { label: CONTRACT_LABEL });
  p.contract = null;
  // Read on the card at once (5.11.2026): what was found is shown there for confirmation.
  p.readFile = row?.id || null;
}

$('new-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fail = (msg, el = null) => {
    $('new-err').textContent = msg; $('new-err').hidden = false;
    if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); }
  };
  $('new-err').hidden = true;
  for (const el of dlg.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  $('new-submit').disabled = true;
  const done = async () => {
    try {
      await saveFirstChecks(pendingChecks);
    } catch (err) {
      fail(`הלקוח נפתח, אבל הסימונים ${pendingChecks.imported.length ? 'של הייבוא ' : ''}לא נשמרו (${errorText(err)}). לחיצה נוספת תנסה לשמור אותם שוב.`);
      $('new-submit').textContent = 'שמירת הסימונים';
      $('new-submit').disabled = false;
      return;
    }
    try {
      $('new-submit').textContent = 'מעלה את החוזה…';
      await saveContractFile(pendingChecks);
      location.href = clientUrl(pendingChecks.row.id) + (pendingChecks.readFile ? `#read-${pendingChecks.readFile}` : '');
    } catch (err) {
      const { uploadError } = await import('./files-logic.js');
      fail(`הלקוח נפתח, אבל קובץ החוזה לא הועלה (${uploadError(err)}). לחיצה נוספת תנסה שוב, או מהכרטיס אחר כך.`);
      $('new-submit').textContent = 'העלאת החוזה שוב';
      $('new-submit').disabled = false;
    }
  };
  if (pendingChecks) return done();

  const name = $('new-name').value.trim();
  const shoot = $('new-shoot-type').value;
  const station = importing ? $('new-station').value : '';
  const invalid = !name ? ['חסר שם לקוח.', $('new-name')]
    : !shoot ? ['חסר סוג יום הצילום: עם משפיענים (נטלי, נירו, הצל, אריק, או דניס, מישל וסמיון), או בלי משפיענים (ליאור + צלם).', $('new-shoot-type')]
      : importing && !station ? ['בחרו את התחנה שבה הלקוח נמצא עכשיו.', $('new-station')] : null;
  const q = quoteOf();
  const contract = q ? null : $('new-contract-file').files?.[0] || null;
  const badFile = contract ? contractFileProblem(contract) : null;
  if (!invalid && badFile) { $('new-submit').disabled = false; return fail(badFile, $('new-contract-file')); }
  if (invalid) { $('new-submit').disabled = false; return fail(...invalid); }
  const pkg = $('new-package').value;
  const val = (id) => $(id).value.trim() || null;
  const fields = {
    name, business: val('new-business'), phone: val('new-phone'),
    package_name: packageName(pkg) || (q ? [q.tier, q.influencer].filter(Boolean).join(' · ') || null : null),
    contract_end: val('new-contract-end'), quote_id: q?.id || null,
    // "מי מצלם": the shoot type, or a day without influencers kept with the package (app/shoot-crew.js).
    ...crewPatch({ deliverables: dealDeliverables(pkg, selectionFor(pkg, q)) }, shoot),
  };
  if (!fields.deliverables) fields.deliverables = dealDeliverables(pkg, selectionFor(pkg, q));
  // The deal clock starts at the signature. A new deal without an agreement
  // reaches the office now (the database default); an import may know its dates.
  const typed = importing ? $('new-deal-at').value : '';
  const dealAt = q?.signed_at && (!typed || typed === toLocalInput(q.signed_at)) ? q.signed_at : fromLocalInput(typed);
  if (dealAt) fields.deal_at = dealAt;
  if (importing) {
    fields.char_at = fromLocalInput($('new-char-at').value);
    fields.shoot_at = fromLocalInput($('new-shoot-at').value);
  }
  let row;
  try {
    row = await createClient(fields);
  } catch (err) {
    $('new-submit').disabled = false;
    return fail(errorText(err));
  }
  // An agreement signed in the system covers process 1; so does a signed contract uploaded by hand (5.11.2026).
  const signed = q || contract ? P01 : [];
  pendingChecks = {
    row, signed, signedNote: q ? `נחתם במערכת: ${q.number}` : contract ? MANUAL_CONTRACT_NOTE : null, contract,
    imported: importing ? importKeys(station, { shootSet: !!fields.shoot_at }).filter((k) => !signed.includes(k)) : [],
  };
  return done();
});

$('btn-refresh').addEventListener('click', () => { perfLog.clear(); load(); });
// "אפיון חדש" (27.10.2026): the client is picked there.
$('cta-char').addEventListener('click', () => { location.href = 'intake.html'; });
window.addEventListener('hashchange', () => {
  if ($('app').hidden) return;
  // The address may belong to the other profile (the button at the top, a link): the tabs follow it.
  const moved = syncProfile();
  if (moved) { changed(); applyScope(); renderMe(); }
  const v = viewOfHash();
  if (tabsShown().includes(v) && (v !== view || moved)) setView(v);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden && !busy()) load(); });
// Statuses depend on the clock: every minute, even in a background tab, check
// for processes that turned overdue (for the notification); render only when visible.
// With notifications on, a background tab also reloads the data every 5 minutes.
async function tick() {
  if ($('app').hidden) return;
  states.clear();
  // Fresh data every 5 minutes: a screen left open all day shows other people's checks.
  if (Date.now() - lastLoad > 5 * 60e3 && (document.hidden ? notifyState() === 'on' : !busy())) { load(); return; }
  // On a screen that is being used, the minute's work is done in parts (drawFromRows): a
  // tap in the middle of it is answered.
  await drawFromRows(() => !document.hidden && !busy());
}
setInterval(tick, 60e3);

mountSession(async (staff) => {
  const [dir, viewer] = await Promise.all([loadDirectory(), viewerOf(staff.email)]);
  Object.assign(directory, dir);
  ({ me, scope } = viewer);
  viewerError = viewer.error;
  // Everyone's first screen (app/office-ui.js firstScreenOf): the editors' page, Eli's
  // shoot days, and the manager view for whoever chose that profile on this browser;
  // the owners, Ofir and Lior otherwise stay here, in their personal profile. Only
  // when the tab opens here without a view, once per tab; "המשימות שלי" stays #mine.
  // Sales (Stav) have no client work: always their own page.
  // v17 (the new system; app/owners-v17.js): Stav owns 1, 3, 34 and 35, so her "המשימות שלי" opens here.
  // "ניהול תהליכים" (the new system; docs/ops.md, section 173): "המשימות שלי" has no entry for whoever starts on
  // the table; its address (a notification, an old link, "חזרה") opens the table, where a given task waits too.
  if (landsOnTable(viewer) && isMineHash(location.hash)) { location.replace(TABLE_HOME); return KEEP_BOOT; }
  if (landingOf(me) && !(ownersV17() && isSales(me))) { location.replace(landingOf(me)); return KEEP_BOOT; }
  const first = landingNow({ me, viewer, arrived: ARRIVED_WITH || location.hash });
  if (first) { location.replace(first); return KEEP_BOOT; }
  // The shortcuts of each role in the page head: the editors' page; the shoot day
  // (Eli's page, Lior's shoot-day mode and the counter the office watches); the
  // office's screens (Ofir's queue and pass, Lior's decisions).
  $('cta-editor').hidden = !PEOPLE[me]?.editor;
  $('cta-shoot').hidden = !(me === 'eli' || (scope === 'office' && !viewer.error)) || isClientDesk(viewer);
  $('cta-prep').before(...officeLinks(viewer)); // after "מה דורש אותי", before the rest
  // Screen 2, "כל הלקוחות במבט", for Lior; screen 1 for the managers (the owner, Irit, Ofir).
  // The top bar folds away on phones: the page head keeps a way in (cta-owner).
  for (const el of [$('nav-owner'), $('cta-owner')]) {
    el.hidden = !canSeeAllClients(viewer);
    if (!canSeeOwnerScreen(viewer)) { el.href = 'owner.html#all'; el.textContent = 'כל הלקוחות במבט'; }
  }
  $('nav-team').hidden = !canManageTeam(viewer);
  // The top bar folds away on phones: the page head keeps a way in to the messages.
  $('nav-messages').hidden = $('cta-messages').hidden = !canSendMessages(viewer) || viewer.me === 'irit'; // off for Irit since 9.11.2026
  // Before the shoot day and client requests (prep.html): the office's.
  $('nav-prep').hidden = $('cta-prep').hidden = scope !== 'office' || !!viewerError || desk();
  // Always land on the signed-in person's own list; the owner lands on the whole team.
  minePerson = scope === 'own' ? me : me || '';
  syncProfile();
  applyScope();
  renderMe();
  // Notifications on the phone and today's list (app/push.js); the owner's list is 'owner'.
  // (The cards here each ask for their own rows; the page is shown when they have
  // answered, so none lands above a list that is already on the screen: bootEnd in protocol-ui.js.)
  // Since 26.10.2026 both cards are in the window "ההתראות שלך" (#dlg-connect), not in the list:
  // "המשימות שלי" holds tasks only, and says at its bottom what is not connected (paintConnect).
  mountConnect($('dlg-connect'), { closed: cardsChanged });
  $('inbox-settings').addEventListener('click', () => { $('dlg-inbox').close(); openConnect('btn-inbox'); });
  mountPush({
    who: me || (scope === 'office' && !viewerError ? 'owner' : null), card: $('push-card'), button: $('btn-inbox'), dialog: $('dlg-inbox'),
    changed: () => { paintConnect(); cardsChanged(); },
  });
  mountWhatsappCard($('push-card'), { changed: paintConnect }); // stage 4: WhatsApp on or off, under the notifications card
  // "היומן שלי": the personal calendar link (app/calendar-card.js).
  if (!viewerError) mountCalendar($('cal-card'));
  // Tasks given on the spot: the ones this person got ("בוצע"), and giving them (Irit, the owner).
  mountStaffTasks($('staff-tasks-card'), { me, scope, error: viewerError });
  // "הערות מיוחדות לעובדים" (9.11.2026): the owners, Irit, Lior and Ofir write and delete them (app/staff-notes-ui.js).
  mountNotesCard($('staff-notes-card'), { me, scope, error: viewerError }, { toast });
  // Stav's deals waiting for a contract (the office): "להכין חוזה ל־…" with its clock.
  mountDeals($('deals-card'), { me, scope, error: viewerError });
  // Exceptional contracts: the approvers decide here; Irit sees "ממתין לאישור", "אושר — אפשר לשלוח", "לא אושר".
  mountApprovals($('approvals-card'), { me, scope, error: viewerError }, { mail: staff.email, toast, changed: refreshDeals });
  // "לקוחות שלא מחוברים ל־Metricool" moved to the Gantt index (gantt.html; the owner,
  // 20.10.2026): Ilai's own list keeps one line of Metricool problems (app/mine-metricool.js).
  const fromHash = viewOfHash();
  view = tabsShown().includes(fromHash) ? fromHash : homeView();
  await load();
  // "באיחור" (#late) is known only once the rows are here: asked for now, and it falls back to the list when nothing is late.
  setView(fromHash === 'late' ? 'late' : view);
});
