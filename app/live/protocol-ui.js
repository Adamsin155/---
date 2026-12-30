// Shared view helpers for the client protocol pages: login, people, dates, statuses.
import {
  supabase, currentStaff, explainError, sendPasswordReset, looksLikeEmail, cleanEmail, RESET_NEEDS_EMAIL, RESET_SENT, signOutHere, LINK_KEPT,
  sessionEmail, staffPerson, requestsIdle, warmStaff, warmNow, AUTH_LOST,
} from './supa.js';
// The session's data cache between the staff pages and the server (docs/ops.md, section 60).
import { shownFromStore } from './session-store.js';
import { SHOW_LATE } from './late-off.js';
import { warmDirectory } from './protocol-data.js';
import { h } from '../quote-doc.js';
import { PEOPLE, PROCESSES, scopeOf } from './protocol.js';
import { businessDaysBetween, readWaited } from './protocol-logic.js';
import { TZ, partsIL, daysBetweenIL, dayFromKeyIL, needsYear } from '../tz.js';
import { shootDateConcerns, shootDateQuestion, shootDateNote } from './shoot-prep.js';
import { landFromLink, LINK_EXPIRED, PASSWORD_SAVED } from './set-password.js';
// The sign-in screen and its button with the door (docs/ops.md, section 51).
import { loginDoor } from '../login-ui.js';
import { resetMode } from '../manager-rules.js';
// Where a person stands after a sign-in, and what a place remembers (docs/ops.md, section 54).
import { forgetPlace, signInPlan, refusedHere, visitStore } from './visit.js';
import { CLIENT_BY, CLIENT_BY_NAME } from '../access-logic.js';

export { h };
export const $ = (id) => document.getElementById(id);
// replaceChildren without the null/false placeholders that conditional rendering leaves.
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

// The toast is a live region that stays in the page, so every message is announced.
// An optional action (for example "undo") keeps it up longer.
let toastTimer;
export function toast(msg, action = null) {
  const t = $('toast');
  fill(t, h('span', {}, msg), action ? h('button', {
    type: 'button', class: 'toast-act',
    onclick: () => { t.classList.remove('on'); action.run(); },
  }, action.label) : null);
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('on'); fill(t); }, action ? 7000 : 4000);
}

export function errorText(err) {
  const msg = String(err?.message || err || '');
  // Each person may change only the clients they work on (the database decides): a
  // client moved to someone else while the page was open is refused.
  if (/violates row-level security/i.test(msg)) return 'אין לך הרשאה לפעולה הזו. אם העבודה בלקוח הועברה למישהו אחר, רעננו את הדף.';
  if (/permission denied/i.test(msg)) return 'אין הרשאה לפעולה. יש להתחבר מחדש עם משתמש צוות.';
  // An update that reached no row: the row is gone, or no longer this person's to see.
  if (err?.code === 'PGRST116' || /Cannot coerce the result to a single JSON object/i.test(msg)) return 'הפעולה לא נשמרה: הלקוח או הפריט כבר לא זמינים לך. רעננו את הדף.';
  if (/relation .* does not exist|Could not find the table/i.test(msg)) return 'טבלאות הלקוחות עוד לא הוקמו במסד הנתונים.';
  if (/not allowed/i.test(msg)) return 'אין לך הרשאה לפעולה הזו.';
  if (/clients_quote_id_key/i.test(msg)) return 'מההסכם הזה כבר נפתח לקוח. הוא מופיע ברשימת הלקוחות.';
  if (/round numbers must be unique/i.test(msg)) return 'יש כבר סבב צילום עם המספר הזה. רעננו את הדף ונסו שוב.';
  return explainError(err);
}

// Person chip: always the name in text; the colour is only a secondary cue.
// A client from the old system that was not activated yet (docs/ops.md, sections 41 and
// 46): the same quiet "בקליטה" mark next to its name on every page that lists its work.
export const LANDING_TITLE = 'לקוח מהמערכת הישנה: בלי שעונים והתראות עד שיופעל';
export const landingTag = (client) => (client?.landing === true ? h('span', { class: 'tag tag-landing', title: LANDING_TITLE }, 'בקליטה') : null);
export const personChip = (key, extra = '') => h('span', { class: `pchip p-${key} ${extra}`.trim() }, PEOPLE[key]?.name || key);
export const peopleChips = (keys) => h('span', { class: 'pchips' }, ...keys.map((k) => personChip(k)));

// Staff are shown by their name in the protocol when known, else by their email's name part.
export const directory = {};
export const who = (email) => {
  if (!email) return '';
  // A login the client filled in the logins form (app/access-logic.js): not a staff member.
  if (email === CLIENT_BY) return CLIENT_BY_NAME;
  const p = directory[String(email).toLowerCase()];
  return p && PEOPLE[p] ? PEOPLE[p].name : String(email).split('@')[0];
};

// Dates are shown in Israel time on every device (a phone abroad shows the office's clock).
const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const fullFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric' });

const isEndOfDay = (d) => { const p = partsIL(d); return p.hour === 23 && p.minute === 59; };
export function formatWhen(d, now = new Date()) {
  if (!d) return '';
  const t = isEndOfDay(d) ? '' : ` ${timeFmt.format(d)}`;
  const days = daysBetweenIL(now, d);
  if (days === 0) return `היום${t}`;
  if (days === 1) return `מחר${t}`;
  if (days === -1) return `אתמול${t}`;
  return `${dayFmt.format(d)}${needsYear(d, now) ? `.${partsIL(d).year}` : ''}${t}`;
}
// The words of a calendar leaf for a moment (app/kit.js dateLeaf; section 61): the day's
// name ("היום", "מחר", "יום א׳"), the day of the month, the hour (none at the end of a day),
// and how near it is as a tone: navy today, blue tomorrow, purple later, pink once it passed.
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' });
// `late: false`: a moment that passed and is not anybody's lateness (the client's turn, a
// deadline at today's close) is amber, not pink. The default is as it always was.
export function leafOf(d, now = new Date(), { late = true } = {}) {
  if (!d) return null;
  const days = daysBetweenIL(now, d);
  const top = days === 0 ? 'היום' : days === 1 ? 'מחר' : days === -1 ? 'אתמול' : weekdayFmt.format(d);
  // Lateness hidden (app/late-off.js): a moment that passed is not pink or amber, it is of today.
  const tone = d < now ? (!SHOW_LATE ? 'navy' : late ? 'pink' : 'orange') : days === 0 ? 'navy' : days === 1 ? 'blue' : 'purple';
  const p = partsIL(d);
  return { top, day: needsYear(d, now) ? `${p.day}.${p.month}` : String(p.day), sub: isEndOfDay(d) ? null : timeFmt.format(d), tone, label: formatWhen(d, now) };
}
// The leaf of ANY moment (a history that goes back months, a deadline of last month;
// docs/ops.md, section 61): the month is said once the day is not of this month, and the
// year takes the place of the day's name once it is another year.
export function leafFar(d, now = new Date(), opts = {}) {
  const w = leafOf(d, now, opts);
  if (!w) return null;
  const a = partsIL(d);
  const b = partsIL(now);
  if (a.year !== b.year) return { ...w, top: String(a.year), day: `${a.day}.${a.month}` };
  return a.month !== b.month ? { ...w, day: `${a.day}.${a.month}` } : w;
}
// A bare day ('2026-10-01': a recheck date, a contract end) is that Israel day.
export const formatDay = (d) => (d ? fullFmt.format(dayFromKeyIL(d) || new Date(d)) : '');
// A stamp from another year carries the year ("יום ב׳, 5.10.2025 14:00").
export const formatStamp = (v, now = new Date()) => (v ? `${dayFmt.format(new Date(v))}${needsYear(new Date(v), now) ? `.${partsIL(new Date(v)).year}` : ''} ${timeFmt.format(new Date(v))}` : '');

// A length of office time: "40 דק׳", "2 ש׳", "3 ש׳ ו־15 דק׳".
export const officeMinutes = (min) => (min < 60 ? `${min} דק׳` : `${Math.floor(min / 60)} ש׳${min % 60 ? ` ו־${min % 60} דק׳` : ''}`);

// Late by minutes or hours within a day; beyond that in business days (weekends do not count).
export function lateBy(d, now = new Date()) {
  const mins = Math.round((now - d) / 6e4);
  if (mins < 60) return `${Math.max(mins, 1)} דק׳`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? 'שעה' : `${hours} שעות`;
  const days = businessDaysBetween(d, now);
  if (days <= 1) return 'יום עסקים';
  return `${days} ימי עסקים`;
}

// After a wait ends: whether it moved the deadline (a wait that began after the
// deadline does not). `before` and `after` are the notes of the `waited` mark.
export function endWaitText(before, after) {
  const a = readWaited(before);
  const b = readWaited(after);
  if (b.ext > a.ext) return 'ההמתנה הסתיימה. היעד הוארך בזמן ההמתנה.';
  if (b.min > a.min) return 'ההמתנה הסתיימה. היא התחילה אחרי היעד, ולכן היעד לא זז.';
  return 'ההמתנה הסתיימה.';
}

// Processes where the client is part of the work (access, approvals, corrections):
// "waiting on the client" is offered there even before they are late, and it is
// the only place an 'own' role marks a wait.
export const CLIENT_PROCS = new Set(['p05', 'p07', 'p11', 'p13', 'p23', 'p26', 'p27']);

export const STATUS_TEXT = {
  overdue: SHOW_LATE ? 'באיחור' : 'להיום', today: 'להיום', open: 'פתוח', waiting: 'טרם התחיל', done: 'הושלם', due: 'לביצוע השבוע',
  client: 'ממתין ללקוח',
};

export function statusBadge(status, dueAt, now = new Date()) {
  // Lateness hidden (app/late-off.js): whatever is still 'overdue' anywhere shows as of today.
  if (!SHOW_LATE && status === 'overdue') status = 'today';
  const text = status === 'overdue' && dueAt ? `באיחור · ${lateBy(dueAt, now)}` : STATUS_TEXT[status];
  return h('span', { class: `sbadge s-${status}` }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), text);
}

const numOf = (id) => PROCESSES.find((p) => p.id === id)?.num || id.replace(/^p0?/, '');
// A start on either of two marks ('p05.access|p05.got', v14) is named by the one still in use, not by its keys.
const itemLabel = (key) => {
  const items = key.split('|').map((k) => PROCESSES.flatMap((p) => p.items).find((i) => i.key === k)).filter(Boolean);
  return (items.find((i) => !i.retired) || items[0])?.label || key;
};
export function dueText(state, now = new Date()) {
  if (state.status === 'done') return '';
  // Waiting on the client moved the deadline on (office time); say by how much.
  if (state.dueAt && state.extended > 0) return `יעד: ${formatWhen(state.dueAt, now)} · הוארך ב־${officeMinutes(state.extended)} של המתנה ללקוח`;
  if (state.dueAt) return `יעד: ${formatWhen(state.dueAt, now)}`;
  const from = state.proc.start?.from || '';
  if (state.proc.start && !state.startAt) {
    // What it waits for: a process, or one item ("the editor was assigned"), or a date.
    const proc = /^(?:r\d+-)?(p\d+[a-z]?)$/.exec(from);
    if (proc) return `ממתין לסיום תהליך ${numOf(proc[1])}`;
    const item = /^item:(?:r\d+\.)?((p\d+[a-z]?)\..+)$/.exec(from);
    if (item) return `ממתין ל: ${itemLabel(item[1])} (תהליך ${numOf(item[2])})`;
    return 'ממתין לתאריך';
  }
  if (state.startAt && state.startAt > now) return `מתחיל: ${formatWhen(state.startAt, now)}`;
  return '';
}

export function progressBar(done, total, label) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return h('span', { class: 'pbar', role: 'img', 'aria-label': `${label}: ${done} מתוך ${total}` },
    h('span', { class: 'pbar-fill', style: `inline-size:${pct}%` }));
}

// Whether this tab had not shown any page of the app before this one (a new tab,
// the installed app starting): the first screens land only then (app/office-ui.js).
const TAB_SEEN = 'astrateg.tabSeen';
export const TAB_FRESH = (() => { try { return !sessionStorage.getItem(TAB_SEEN); } catch { return true; } })();
const markTabSeen = () => { try { sessionStorage.setItem(TAB_SEEN, '1'); } catch { /* no storage */ } };
// Landed on the first screen in this tab (app/office-ui.js firstScreenOf): set by
// clients.html when it sends the person there, and by the first screens themselves.
// Without storage: as landed, so the list is never left behind by itself.
const LANDED = 'astrateg.firstLanded';
export function markFirstLanded() { try { sessionStorage.setItem(LANDED, '1'); } catch { /* no storage */ } }
export function firstLanded() { try { return sessionStorage.getItem(LANDED) === '1'; } catch { return true; } }

// The first screen of a page arrives in pieces (who is signed in, the menu, the lists,
// the cards above them), and a piece that lands above another pushes it down under the
// finger. So while a page opens, <html data-boot> keeps #app out of sight (it is laid
// out as usual) and shell.css draws a quiet placeholder; the page is shown once, whole.
// The staff pages carry data-boot in their markup, so the placeholder is there from the
// first paint (docs/ops.md, section 42).
// KEEP_BOOT: what a page returns when it is leaving for another one, so nothing of it is shown.
export const KEEP_BOOT = new Promise(() => {});
const bootStart = () => { if (!('boot' in document.documentElement.dataset)) document.documentElement.dataset.boot = ''; };
export const bootEnd = () => { delete document.documentElement.dataset.boot; };

// A page that opens with what it showed last time (the session's store, app/supa.js) is
// shown as soon as that is drawn, without waiting for the few answers that are never
// kept (the vault's, the deals', a part of the page that reads by itself). Those parts
// arrive a moment later, and a part that arrives above a list would push it down under
// the finger. So the page remembers how tall each of its parts was when it last
// settled (numbers only, with the session's store and removed with it), and holds that
// room until the part is there: a part that is still hidden gets a quiet placeholder of
// its size, a part that is still short keeps its height (docs/ops.md, section 60).
// A page seen for the first time in this tab has no sizes, and waits as before.
const SIZES = 'astrateg.cache.sizes';
const PARTS = '#app section[id], #app [id$="-card"], #app [id$="-slot"]';
const placeKey = () => `${location.pathname.split('/').pop() || 'index.html'}${location.search}${location.hash}`;
const readSizes = () => { try { return JSON.parse(sessionStorage.getItem(SIZES) || '{}') || {}; } catch { return {}; } };
function rememberSizes() {
  if ('boot' in document.documentElement.dataset || $('app')?.hidden !== false) return;
  const mine = {};
  for (const el of document.querySelectorAll(PARTS)) {
    const height = el.closest('[hidden]') ? 0 : Math.round(el.getBoundingClientRect().height);
    if (height > 0) mine[el.id] = height;
  }
  try {
    const all = readSizes();
    delete all[placeKey()];
    all[placeKey()] = mine;
    const places = Object.keys(all);
    for (const old of places.slice(0, Math.max(0, places.length - 40))) delete all[old]; // the places seen longest ago go
    sessionStorage.setItem(SIZES, JSON.stringify(all));
  } catch { /* no storage: the next opening waits for every answer, as before */ }
}
const knowsSizes = () => !!readSizes()[placeKey()];
// Holds the room of the parts that are not there yet; returns how to let go.
function holdParts() {
  const sizes = readSizes()[placeKey()] || {};
  const undo = [];
  const parts = Object.entries(sizes).map(([id, height]) => [document.getElementById(id), height]).filter(([el]) => el && el.closest('#app') && !el.parentElement.closest('[hidden]'));
  for (const [el, height] of parts) {
    if (!el.hidden) continue;
    const room = h('div', { class: 'ds-hold', 'aria-hidden': 'true', style: `block-size:${height}px` });
    el.before(room);
    const seen = new MutationObserver(() => { if (!el.hidden) { seen.disconnect(); room.remove(); } });
    seen.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    undo.push(() => { seen.disconnect(); room.remove(); });
  }
  for (const [el, height] of parts) {
    if (el.hidden || el.getBoundingClientRect().height >= height - 1) continue;
    el.style.minBlockSize = `${height}px`;
    undo.push(() => { el.style.minBlockSize = ''; });
  }
  return () => { for (const back of undo) back(); };
}
// "Back" to a page the browser did not keep whole, so that it loaded again: it is put
// back where the person left it. The browser tries by itself when the page loads, but
// the page is not built yet then; so the place of every entry of the tab's history is
// noted when the page is left, and taken again once the page is shown. (A page the
// browser did keep whole needs none of this; the tab of a page is in its address.)
const SCROLL = 'astrateg.scroll';
const entryKey = () => { try { return globalThis.navigation.currentEntry.key || placeKey(); } catch { return placeKey(); } };
const cameBack = () => {
  try { const how = globalThis.navigation?.activation?.navigationType; if (how) return how === 'traverse'; } catch { /* no Navigation API */ }
  try { return performance.getEntriesByType('navigation')[0]?.type === 'back_forward'; } catch { return false; }
};
function keepScroll() {
  try {
    const all = JSON.parse(sessionStorage.getItem(SCROLL) || '{}') || {};
    delete all[entryKey()];
    all[entryKey()] = Math.round(window.scrollY);
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 30))) delete all[old];
    sessionStorage.setItem(SCROLL, JSON.stringify(all));
  } catch { /* no storage: "back" opens at the top, as before */ }
}
function restoreScroll() {
  if (!cameBack()) return;
  try {
    const y = Number((JSON.parse(sessionStorage.getItem(SCROLL) || '{}') || {})[entryKey()]);
    if (y > 0 && Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  } catch { /* no storage */ }
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('pagehide', keepScroll);

// Shows the page: at once when it was drawn from the store and the room of its late
// parts is known, otherwise when no request is on its way (never held for long).
async function reveal(shell) {
  const early = shownFromStore() && knowsSizes();
  await Promise.race([Promise.all([shell, early ? null : requestsIdle()]), new Promise((done) => { setTimeout(done, 1500); })]);
  const letGo = early ? holdParts() : null;
  bootEnd();
  restoreScroll();
  Promise.race([requestsIdle(), new Promise((done) => { setTimeout(done, 4000); })]).then(() => {
    letGo?.();
    // Measured once the page has settled, for its next opening.
    requestsIdle().then(() => requestAnimationFrame(rememberSizes));
  });
}

// Session bar + login form. Calls onReady(staff) once a staff member is signed in.
// A personal sign-in link in the address bar first asks for a password (set-password.js).
// A session that could not be renewed (app/supa.js, AUTH_LOST): said once, with the way back in,
// instead of a save that failed quietly (the owner, 25.10.2026).
let authLostSaid = false;
if (typeof window !== 'undefined') window.addEventListener(AUTH_LOST, () => {
  if (authLostSaid) return;
  authLostSaid = true;
  toast('החיבור למערכת פג, ולכן זה לא נשמר. נכנסים מחדש ומנסים שוב.', {
    label: 'כניסה מחדש',
    run: async () => { try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* already out */ } location.reload(); },
  });
  setTimeout(() => { authLostSaid = false; }, 30000);
});
export function mountSession(onReady) {
  const setSession = (staff) => {
    $('session-dot').classList.toggle('on', !!staff?.isStaff);
    $('session-who').textContent = staff ? staff.email : 'לא מחובר';
    $('btn-logout').hidden = !staff;
  };
  // `guard`: the home of whoever just signed in on a page they opened on purpose; if the
  // page answers "אין לך גישה", they are taken there instead of being shown the refusal.
  async function boot(guard = null) {
    let staff = null;
    // Someone is signed in on this device: who they are and the team's names are asked
    // for now, while the server confirms the session, and not one after the other.
    sessionEmail().then((email) => { if (email) { staffPerson(email); warmDirectory(); } });
    try { staff = await currentStaff(); } catch { /* offline */ }
    setSession(staff);
    const ok = !!staff?.isStaff;
    // The page is built out of sight and shown whole (bootStart): from here until the
    // first screen is ready, the placeholder of shell.css stands in its place.
    if (ok) bootStart(); else bootEnd();
    $('login-block').hidden = ok;
    $('app').hidden = !ok;
    if (ok) {
      markTabSeen();
      // Stage 4: the one-time WhatsApp consent screen, only when the owner turned WhatsApp on (app/whatsapp.js).
      import('./whatsapp.js').then((m) => m.promptWhatsapp()).catch(() => {});
      // The app shell: the menu of this person's screens (the side menu, or the bottom bar on a
      // phone) with the managers' switch, "המשימות שלי" / "מבט מנהל", as its first entries (app/shell.js).
      const shell = import('./shell.js').then((m) => m.mountShell(staff.email)).catch(() => {});
      try {
        const result = await onReady(staff);
        if (guard && refusedHere()) { location.replace(guard); await KEEP_BOOT; }
        return result;
      } finally {
        // Shown together with the page: the menu (it hides the head's links to screens it
        // already offers) and what the page's cards asked for on their own. Never held for long.
        await reveal(shell);
      }
    }
    if (staff && !staff.isStaff) {
      $('lg-err').textContent = 'המשתמש מחובר אך אינו מורשה. יש לבקש הרשאה ממנהל המערכת.';
      $('lg-err').hidden = false;
    }
    return null;
  }
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('lg-submit').disabled = true;
    $('lg-err').hidden = true;
    $('lg-msg').hidden = true;
    // The door on the button: half open for as long as the server is asked, shut again on
    // a refusal. It opens by itself when boot() puts the form away (app/login-ui.js).
    loginDoor.signing();
    const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail($('lg-email').value), password: $('lg-pass').value });
    $('lg-submit').disabled = false;
    if (error) { $('lg-err').textContent = explainError(error); $('lg-err').hidden = false; loginDoor.failed(); return; }
    resetMode(); // a fresh sign-in starts in the personal profile (app/manager-rules.js)
    // The server said yes. Everything the first screen needs is asked for now, together:
    // whether this is one of the staff, the team's names, and the page's own first rows
    // (they used to follow one another: who, then the staff check, then the rows).
    warmStaff();
    warmDirectory();
    warmNow();
    // Their home, whatever page the form happened to be on (the owner's rule, 9.10.2026):
    // only a page opened on purpose in this visit keeps them, if it is theirs to open.
    const plan = await signInPlan(data?.user?.email || cleanEmail($('lg-email').value));
    if (plan?.go) { await loginDoor.leave(); location.replace(plan.go); return; }
    if (plan?.rewrite) history.replaceState(null, '', plan.rewrite);
    await boot(plan?.guard || null);
    if (!$('login-block').hidden) loginDoor.failed(); // signed in, but not one of the staff
  });
  $('lg-forgot').addEventListener('click', async (e) => {
    const btn = e.currentTarget; // gone from the event once the request is awaited (the button stayed disabled)
    const email = cleanEmail($('lg-email').value);
    $('lg-err').hidden = true;
    $('lg-msg').hidden = true;
    if (!looksLikeEmail(email)) { $('lg-err').textContent = RESET_NEEDS_EMAIL; $('lg-err').hidden = false; $('lg-email').focus(); return; }
    btn.disabled = true;
    try { await sendPasswordReset(email); $('lg-msg').textContent = RESET_SENT; $('lg-msg').hidden = false; } catch (err) { $('lg-err').textContent = explainError(err); $('lg-err').hidden = false; }
    btn.disabled = false;
  });
  $('btn-logout').addEventListener('click', async () => { resetMode(); forgetPlace(); await signOutHere(); location.reload(); });
  // Opened from a personal sign-in link (team.html): choose a password first.
  return (async () => {
    const landed = await landFromLink();
    if (landed === 'password') toast(PASSWORD_SAVED);
    if (landed === 'kept') toast(LINK_KEPT);
    // A password was just chosen from a sign-in link: this is a sign-in like any other,
    // and the page the link happened to open is not a place the person chose.
    if (landed === 'password') {
      resetMode();
      forgetPlace();
      const email = await sessionEmail();
      const plan = email ? await signInPlan(email, { entry: false }) : null;
      if (plan?.go) { location.replace(plan.go); return KEEP_BOOT; }
      if (plan?.rewrite) history.replaceState(null, '', plan.rewrite);
    }
    const result = await boot();
    if (landed === 'expired') {
      if ($('login-block').hidden) toast(LINK_EXPIRED);
      else { $('lg-err').textContent = LINK_EXPIRED; $('lg-err').hidden = false; }
    }
    return result;
  })();
}

// Who is signed in, from the database (staff.person), and what they see (SCOPE in
// protocol.js). The owner's row has no person and sees the office. This shapes the
// screens only: what anyone may read or change is decided by the database.
// If the lookup fails, nothing is assumed: the screens show only a notice.
export async function viewerOf(email) {
  const { person, error } = await staffPerson(email);
  if (error) return { me: null, scope: 'own', error };
  return { me: person && person !== 'editor' && PEOPLE[person] ? person : null, scope: scopeOf(person), error: null };
}
export const VIEWER_UNKNOWN = 'לא הצלחנו לזהות את המשתמש שלך בפרוטוקול. רעננו את הדף; אם זה חוזר, פנו למנהל המערכת.';

// Per-browser conveniences only (never who the user is).
export { visitStore };
export const store = {
  get(k) { try { return localStorage.getItem(`astrateg.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`astrateg.${k}`, v); } catch { /* private mode */ } },
};

// Agreement numbers for clients opened from a signed agreement: Map id -> { number, signed_at }.
export async function loadQuoteNumbers(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  // Without money: public.quote_facts() (app/protocol-data.js quoteFacts); the table before its migration.
  let facts = null;
  try {
    const got = await supabase.rpc('quote_facts', { p_ids: list });
    if (!got.error && Array.isArray(got.data)) facts = got.data;
  } catch { /* the table, below */ }
  if (facts) return new Map(facts.map((q) => [q.id, { id: q.id, number: q.number, signed_at: q.signed_at }]));
  const { data, error } = await supabase.from('quotes').select('id, number, signed_at').in('id', list);
  if (error) throw error;
  return new Map(data.map((q) => [q.id, q]));
}

// ── Tasks: urgent flag, escalations to Lior, briefs ──
// (Import declarations are hoisted, so this one works from the end of the module.)
import { BRIEF_FIELDS } from './protocol.js';

export const isEscalation = (t) => t?.source === 'escalation';
// Urgent is the task's own flag only (the card sorts by it too); an escalation is urgent only when marked so.
export const isUrgentTask = (t) => !!t?.urgent;
export const hasBrief = (t) => !!t?.brief && BRIEF_FIELDS.some(([k]) => String(t.brief[k] ?? '').trim());

// Where a task came from, for a short neutral label ('escalation' has its own badge).
export const TASK_SOURCES = {
  p31: 'משיחה שבועית', p33: 'מהבקרה', status: 'מסיכום מצב', pause: 'עריכה הושהתה', followup: 'בדיקה אחרי שיחה',
};

// "Urgent" and "reported exception": text and icon, never colour alone. Null for an ordinary task.
export function taskBadge(t) {
  const badge = (cls, text) => h('span', { class: `sbadge ${cls}` }, h('span', { class: 'sicon', 'aria-hidden': 'true' }), text);
  const list = [isUrgentTask(t) ? badge('s-urgent', 'דחוף') : null, isEscalation(t) ? badge('s-escalation', 'חריגה שדווחה') : null].filter(Boolean);
  return list.length ? list : null;
}

// The brief of a task (what exactly to fix), folded under the task.
export function briefDetails(t, open = false) {
  if (!hasBrief(t)) return null;
  return h('details', { class: 'brief', open },
    h('summary', {}, 'בריף למשימה'),
    h('dl', { class: 'brief-list' }, ...BRIEF_FIELDS.filter(([k]) => String(t.brief[k] ?? '').trim())
      .flatMap(([k, label]) => [h('dt', {}, label), h('dd', {}, String(t.brief[k]).trim())])));
}

// ── Short lists (the phone review of 4.10.2026) ─────────────
// A long list shows its first `limit` rows and one "הצג עוד" button for the rest.
// The choice is kept by `key` for the life of the page, so a rebuild of the list
// (a mark, the minute's tick) does not fold it again. `list` is the element whose
// children are the rows (a <ul>, an <ol>, a <div>); returns it.
const shownAll = new Set();
export const isShownAll = (key) => shownAll.has(key);
export function capList(list, limit, key, { label = 'הצג עוד', tag = null } = {}) {
  if (!list) return list;
  const rows = [...list.children];
  if (rows.length <= limit + 1 || shownAll.has(key)) return list; // one hidden row is not worth a button
  const rest = rows.slice(limit);
  for (const r of rest) r.hidden = true;
  const more = h(tag || (/^(UL|OL)$/.test(list.tagName) ? 'li' : 'div'), { class: 'more-row' }, h('button', {
    type: 'button', class: 'btn btn-sm btn-ghost more-btn', 'data-more': key,
    onclick: () => {
      shownAll.add(key);
      for (const r of rest) r.hidden = false;
      more.remove();
      rest[0].querySelector('a, button, input, summary, select')?.focus();
    },
  }, `${label} (${rest.length})`));
  list.append(more);
  return list;
}

// A shoot date set against the usual order (in the past, before the characterization,
// or too soon after it): the office is asked to confirm, with the reasons. Returns
// { ok, note }: `note` is what to keep in the date-change history (null: nothing to ask).
export function confirmShootDate({ shootAt, charAt = null, now = new Date() }) {
  const concerns = shootDateConcerns({ shootAt, charAt, now });
  if (!concerns.length) return { ok: true, note: null };
  return window.confirm(shootDateQuestion(shootAt, concerns)) ? { ok: true, note: shootDateNote(concerns) } : { ok: false, note: null };
}
