// "יומן" (calendar.html; the owner's request of 15.10.2026, for Irit): the meetings and
// the shoot days in a week (the phone's first view) or a month, prev / next / today, in
// Israel time. A tap on an event opens the client's card. Irit and the owners (since
// 20.10.2026; the office before) have "שליחת זימון" on each meeting and shoot day: Google Calendar opens with
// the event filled in and its guests in it (the client when the system has their email,
// the characterizer; Lior and Eli on a shoot day), and Google sends the invitations when
// Save is pressed. What is shown and to whom: app/calendar-view.js.
import { loadClients, loadChecks, loadTasks, loadDirectory, quoteFacts } from './protocol-data.js';
import { $, fill, h, errorText, mountSession, viewerOf, VIEWER_UNKNOWN, directory, landingTag } from './protocol-ui.js';
import {
  seesCalendar, sendsInvites, calendarEvents, byDay, weekDays, monthWeeks, rangeOf, shift, titleOf, todayKey, kindOf, wordsOf,
  inviteFor, emailsOf, clientEmails, guestNames, dayOf, WEEKDAYS, OVERVIEW, weekPlan,
  seesShootDays, salesMonth, salesDayText, salesCount, shootCountWords } from './calendar-view.js';
import { supabase } from './supa.js';
import { homeLink } from './shell-rules.js';
import { TZ, dayFromKeyIL } from '../tz.js';
import { icon, iconSquare, dateLeaf, emptyRow } from '../kit.js';
// The person's own Google Calendar beside the system's dates (the owner, 21.10.2026).
import { initGoogle, loadGoogle, googleEvents, googleNode, mountGoogleCard } from './gcal-page.js';
// "פגישה חדשה" (the owner, 21.10.2026): the office and the owners add a meeting from here.
import { addsMeetings } from './new-meeting-logic.js';

let viewer = null;
let clients = [];
let checks = {};
let tasks = [];
let emails = {};      // staff: person → email
let clientMail = {};  // client id → email (the office, from the agreements)
let view = 'week';
let anchor = todayKey();
let selected = null;  // the day open under the month
let busy = false;

const VIEW_KEY = 'astrateg.calendar.view';   // this browser's last choice: a convenience only
const HINT_KEY = 'astrateg.calendar.invited'; // the one line about Google is shown until the first invitation
const readKey = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeKey = (k, val) => { try { localStorage.setItem(k, val); } catch { /* no storage */ } };
const site = () => new URL('.', location.href).href;
const cardHref = (id) => `client.html?id=${encodeURIComponent(id)}`;
const clientOf = (id) => clients.find((c) => c.id === id) || null;
const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'numeric' });
const shortDay = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' });
const dayNum = (key) => Number(key.slice(8));
const countWords = (n) => (n === 1 ? 'אירוע אחד' : `${n} אירועים`);

// ── Loading ───────────────────────────────
async function load() {
  if (busy) return;
  busy = true;
  if (!clients.length) $('state').textContent = 'טוען…';
  try {
    const [cs, ks, ts] = await Promise.all([loadClients(), loadChecks(), loadTasks({ openOnly: true })]);
    [clients, checks, tasks] = [cs, ks, ts];
    emails = emailsOf(directory);
    // The client's email is in the signed agreement (public.quote_facts answers the office).
    if (sendsInvites(viewer)) {
      const ids = [...new Set(clients.map((c) => c.quote_id).filter(Boolean))];
      clientMail = ids.length ? clientEmails(clients, await quoteFacts(ids)) : {};
    }
    await loadGoogle();
    $('state').textContent = '';
  } catch (err) {
    $('state').textContent = errorText(err);
  } finally { busy = false; }
  render();
}

// ── One event ─────────────────────────────
function inviteOf(e) {
  if (!sendsInvites(viewer)) return null;
  const client = clientOf(e.client);
  return inviteFor(e, { client, emails, clientEmail: clientMail[e.client] || null, site: site() });
}
let hintShown = false; // once per drawing: under the first invitation only
function eventNode(e) {
  if (e.kind === 'google') return googleNode(e);
  const k = kindOf(e);
  const client = clientOf(e.client);
  const words = wordsOf(e, client);
  const body = [
    iconSquare(k.icon, k.tone, { size: 'sm' }),
    h('span', { class: 'cp-ev-t' },
      h('strong', { class: 'cp-ev-title' }, words.title, landingTag(client)),
      h('span', { class: 'cp-ev-sub' }, words.sub)),
  ];
  const main = client
    ? h('a', { class: 'cp-ev-main', href: e.kind === 'task' ? `${cardHref(client.id)}#tasks` : cardHref(client.id) }, body)
    : h('div', { class: 'cp-ev-main' }, body);
  const inv = inviteOf(e);
  let invite = null;
  if (inv) {
    const showHint = !hintShown && !readKey(HINT_KEY);
    hintShown = true;
    invite = h('div', { class: 'cp-inv' },
      h('a', {
        class: 'btn btn-sm cp-invite', href: inv.url, target: '_blank', rel: 'noopener', 'data-guests': inv.guests.join(','),
        'aria-label': `שליחת זימון: ${words.title}`, onclick: () => writeKey(HINT_KEY, '1'),
      }, icon('send', { size: 16 }), 'שליחת זימון'),
      h('span', { class: 'cp-inv-who' }, inv.guests.length ? `מוזמנים: ${guestNames(inv)}` : 'אין כתובות מייל: מוסיפים מוזמנים ב־Google'),
      showHint ? h('p', { class: 'cp-hint' }, 'ב־Google לוחצים ״שמירה״, והזימון נשלח לכולם.') : null);
  }
  return h('li', { class: 'cp-ev', 'data-kind': e.kind, 'data-tone': k.tone, 'data-uid': e.uid }, main, invite);
}
const eventList = (list) => h('ul', { class: 'cp-evs' }, list.map(eventNode));

// ── The views ─────────────────────────────
function leafOfDay(key, today) {
  const top = key === today ? 'היום' : shortDay.format(dayFromKeyIL(key));
  return dateLeaf({ top, day: dayNum(key), tone: key === today ? 'navy' : 'purple', label: dayFmt.format(dayFromKeyIL(key)) });
}
// The week (the owner, 20.10.2026): only the days with events; on a phone, in this week,
// from today on, and the days that passed folded above (calendar-view.js weekPlan).
const PHONE = '(max-width: 899.98px)';
const isPhone = () => !!window.matchMedia?.(PHONE).matches;
// A wide screen (8.12.2026, the owner's "everything on one screen"): the work week Sunday to Thursday
// side by side, each day a column of small cards; Friday and Saturday only when they have something.
const WIDE = '(min-width: 1200px)';
const isWide = () => !!window.matchMedia?.(WIDE).matches;
let pastOpen = false; // the folded days that passed, opened in this visit
const dayHead = (key, today) => h('div', { class: 'cp-colh' },
  h('b', { class: 'cp-colh-n', 'aria-hidden': 'true' }, String(dayNum(key))),
  h('span', { class: 'cp-colh-w', 'aria-hidden': 'true' }, key === today ? `${shortDay.format(dayFromKeyIL(key))} · היום` : shortDay.format(dayFromKeyIL(key))),
  h('span', { class: 'sr-only' }, dayFmt.format(dayFromKeyIL(key))));
function weekView(days) {
  const today = todayKey();
  const keys = weekDays(anchor);
  if (isWide()) {
    const col = (key) => h('li', {
      class: `cp-day${key === today ? ' is-today' : ''}${key < today ? ' is-past' : ''}${(days[key] || []).length ? '' : ' is-empty'}`, 'data-day': key,
    }, dayHead(key, today), (days[key] || []).length ? eventList(days[key]) : h('p', { class: 'cp-free' }, 'אין אירועים'));
    // Friday and Saturday share one column, and only when they have something.
    const weekend = keys.slice(5).filter((k) => (days[k] || []).length);
    const cols = keys.slice(0, 5).map(col);
    if (weekend.length) cols.push(h('li', { class: 'cp-wkend' }, h('ol', { class: 'cp-week' }, weekend.map(col))));
    return h('div', { class: 'cp-weekwrap is-cols' }, h('ol', { class: 'cp-week cp-cols', style: `--cols:${cols.length}` }, cols));
  }
  const plan = weekPlan(days, keys, today, { phone: isPhone() });
  const dayNode = (key) => h('li', { class: `cp-day${key === today ? ' is-today' : ''}${key < today ? ' is-past' : ''}`, 'data-day': key },
    leafOfDay(key, today), h('div', { class: 'cp-day-b' }, eventList(days[key])));
  const n = plan.past.reduce((sum, k) => sum + days[k].length, 0);
  // The days ahead are drawn first: the one line about Google goes under the first invitation in sight.
  const ahead = plan.shown.map(dayNode);
  return h('div', { class: 'cp-weekwrap' },
    plan.past.length ? h('details', { class: 'cp-past', open: pastOpen, ontoggle: (e) => { pastOpen = e.currentTarget.open; } },
      h('summary', {}, `ימים שעברו השבוע · ${countWords(n)}`),
      h('ol', { class: 'cp-week' }, plan.past.map(dayNode))) : null,
    ahead.length ? h('ol', { class: 'cp-week' }, ahead) : null,
    plan.rest ? h('p', { class: 'cp-free cp-rest' }, plan.rest) : null);
}
// The day (8.12.2026): that day's events, one under the other.
function dayView(days) {
  const today = todayKey();
  const list = days[anchor] || [];
  return h('div', { class: 'cp-dayview' },
    h('div', { class: `cp-day cp-oneday${anchor === today ? ' is-today' : ''}`, 'data-day': anchor },
      leafOfDay(anchor, today),
      h('div', { class: 'cp-day-b' }, list.length ? eventList(list) : emptyRow({ icon: 'calendar', text: 'אין אירועים ביום הזה.' }))));
}
// The kinds of this view's events, each with its colour (the colour is never the only carrier: every card says its kind).
function legendOf(list) {
  const seen = [...new Map(list.map((e) => [e.kind, kindOf(e)])).entries()];
  if (seen.length < 2) return null;
  return h('ul', { class: 'cp-legend', 'aria-label': 'מקרא' }, seen.map(([kind, k]) => h('li', { 'data-tone': k.tone, 'data-kind': kind }, h('span', { class: 'cp-dot', 'aria-hidden': 'true' }), k.label)));
}
function monthView(days) {
  const today = todayKey();
  const { month, weeks } = monthWeeks(anchor);
  const all = weeks.flat();
  if (!selected || !all.includes(selected)) selected = all.includes(today) && today.startsWith(month) ? today : `${month}-01`;
  const cell = (key) => {
    const list = days[key] || [];
    const out = !key.startsWith(month);
    const label = `${dayFmt.format(dayFromKeyIL(key))}, ${list.length ? countWords(list.length) : 'אין אירועים'}`;
    return h('button', {
      type: 'button', class: `cp-cell${out ? ' is-out' : ''}${key === today ? ' is-today' : ''}`, 'data-day': key,
      'aria-pressed': String(key === selected), 'aria-label': label,
      onclick: () => { selected = key; render(); document.querySelector(`.cp-cell[data-day="${key}"]`)?.focus(); },
    },
    h('span', { class: 'cp-num', 'aria-hidden': 'true' }, String(dayNum(key))),
    list.length ? h('span', { class: 'cp-marks', 'aria-hidden': 'true' },
      list.slice(0, 3).map((e) => h('span', { class: 'cp-mark', 'data-tone': kindOf(e).tone }, h('span', { class: 'cp-mark-t' }, wordsOf(e, clientOf(e.client)).short))),
      list.length > 3 ? h('span', { class: 'cp-more' }, `+${list.length - 3}`) : null) : null);
  };
  const chosen = days[selected] || [];
  return h('div', { class: 'cp-month' },
    h('div', { class: 'cp-grid', role: 'group', 'aria-label': titleOf('month', anchor) },
      WEEKDAYS.map((d) => h('span', { class: 'cp-wd', 'aria-hidden': 'true' }, d)),
      all.map(cell)),
    h('section', { class: 'cp-chosen', 'aria-labelledby': 'cp-chosen-h' },
      h('div', { class: 'cp-chosen-head' }, leafOfDay(selected, today),
        h('h3', { id: 'cp-chosen-h' }, dayFmt.format(dayFromKeyIL(selected)))),
      chosen.length ? eventList(chosen) : emptyRow({ icon: 'calendar', text: 'אין אירועים ביום הזה.' })));
}

// ── The field sales (22.11.2026; docs/ops.md, section 146) ──
// Stav and whoever else is in SALES_CALENDAR: a month of days, taken by shoot days or free.
// Dates and a count only, from public.sales_shoot_days: the page never holds a client.
let sales = false;
const salesRows = new Map(); // 'YYYY-MM' → rows of public.sales_shoot_days
const salesAsked = new Set();
async function loadSales(month) {
  if (salesAsked.has(month)) return;
  salesAsked.add(month);
  const { first, last } = rangeOf('month', `${month}-01`);
  const { data, error } = await supabase.rpc('sales_shoot_days', { p_from: first, p_to: last });
  if (error) { salesAsked.delete(month); $('state').textContent = errorText(error); return; }
  $('state').textContent = '';
  salesRows.set(month, data || []);
  render();
}
const SALES_TONE = { taken: 'pink', free: 'green', closed: 'gray', past: 'gray' };
function salesView() {
  const today = todayKey();
  const month = anchor.slice(0, 7);
  const rows = salesRows.get(month);
  if (!rows) {
    loadSales(month);
    return h('p', { class: 'cp-count', role: 'status' }, 'טוען…');
  }
  const m = salesMonth(anchor, rows, today);
  const keys = m.days.map((d) => d.key);
  if (!selected || !keys.includes(selected)) selected = keys.includes(today) && today.startsWith(month) ? today : `${month}-01`;
  const chosen = m.days.find((d) => d.key === selected);
  const mark = (d) => {
    if (d.state === 'taken' || (d.state === 'past' && d.n)) {
      return h('span', { class: 'cp-sl', 'data-tone': 'pink' },
        h('span', { class: 'cp-sl-long' }, shootCountWords(d.n)), h('span', { class: 'cp-sl-short' }, d.n > 1 ? `צילום ×${d.n}` : 'צילום'));
    }
    if (d.state === 'free') return h('span', { class: 'cp-sl', 'data-tone': 'green' }, 'פנוי');
    return null;
  };
  const cell = (d) => h('button', {
    type: 'button', class: `cp-cell cp-scell is-${d.state}${d.out ? ' is-out' : ''}${d.key === today ? ' is-today' : ''}`, 'data-day': d.key, 'data-state': d.state,
    'aria-pressed': String(d.key === selected), 'aria-label': `${dayFmt.format(dayFromKeyIL(d.key))}: ${salesDayText(d)}`,
    onclick: () => { selected = d.key; render(); document.querySelector(`.cp-cell[data-day="${d.key}"]`)?.focus(); },
  }, h('span', { class: 'cp-num', 'aria-hidden': 'true' }, String(dayNum(d.key))), h('span', { 'aria-hidden': 'true' }, mark(d)));
  return h('div', { class: 'cp-month cp-sales' },
    h('p', { class: 'cp-count', role: 'status' }, salesCount(m)),
    h('div', { class: 'cp-grid', role: 'group', 'aria-label': titleOf('month', anchor) },
      WEEKDAYS.map((d) => h('span', { class: 'cp-wd', 'aria-hidden': 'true' }, d)),
      m.days.map(cell)),
    h('section', { class: 'cp-chosen', 'aria-labelledby': 'cp-chosen-h' },
      h('div', { class: 'cp-chosen-head' }, leafOfDay(selected, today),
        h('div', { class: 'cp-sday' },
          h('h3', { id: 'cp-chosen-h' }, dayFmt.format(dayFromKeyIL(selected))),
          h('p', { class: 'cp-sday-t', 'data-tone': SALES_TONE[chosen?.state] || 'gray' }, salesDayText(chosen))))));
}
function renderSales() {
  $('cp-title').textContent = titleOf('month', anchor);
  $('cp-prev').setAttribute('aria-label', 'החודש הקודם');
  $('cp-next').setAttribute('aria-label', 'החודש הבא');
  $('cp-today').disabled = anchor.slice(0, 7) === todayKey().slice(0, 7);
  fill($('cp-view'), salesView());
}

function render() {
  if (sales) return renderSales();
  const { from, until } = rangeOf(view, anchor);
  const list = calendarEvents({ viewer, clients, checks, tasks, from, until, site: site(), extra: googleEvents() });
  const days = byDay(list);
  hintShown = false;
  $('cp-title').textContent = titleOf(view, anchor);
  $('cp-day').setAttribute('aria-pressed', String(view === 'day'));
  $('cp-week').setAttribute('aria-pressed', String(view === 'week'));
  $('cp-month').setAttribute('aria-pressed', String(view === 'month'));
  const [prevW, nextW] = view === 'month' ? ['החודש הקודם', 'החודש הבא'] : view === 'day' ? ['היום הקודם', 'היום הבא'] : ['השבוע הקודם', 'השבוע הבא'];
  $('cp-prev').setAttribute('aria-label', prevW);
  $('cp-next').setAttribute('aria-label', nextW);
  const now = todayKey();
  const { first, last } = rangeOf(view, anchor);
  $('cp-today').disabled = view === 'month' ? anchor.slice(0, 7) === now.slice(0, 7) : now >= first && now <= last;
  // The month counts its own days only (the grid also shows the ends of the months around it).
  const n = view === 'month' ? list.filter((e) => dayOf(e).startsWith(anchor.slice(0, 7))).length : list.length;
  const unit = view === 'month' ? 'חודש' : view === 'day' ? 'יום' : 'שבוע';
  fill($('cp-view'),
    h('div', { class: 'cp-counts' }, h('p', { class: 'cp-count', role: 'status' }, `${n ? countWords(n) : 'אין אירועים'} ב${unit} הזה`), legendOf(list)),
    view === 'month' ? monthView(days) : view === 'day' ? dayView(days) : weekView(days));
}

function go(next) { anchor = next; selected = null; render(); }
function setView(v) {
  if (v === view) return;
  if (v === 'day' && view === 'month' && selected) anchor = selected; // the day chosen in the month
  view = v;
  writeKey(VIEW_KEY, v);
  if (v === 'month') selected = anchor;
  render();
}

// ── Start ─────────────────────────────────
$('cp-prev').append(icon('go', { size: 20 }));
$('cp-next').append(icon('go', { size: 20 }));
$('cp-day').addEventListener('click', () => setView('day'));
$('cp-week').addEventListener('click', () => setView('week'));
$('cp-month').addEventListener('click', () => setView('month'));
$('cp-prev').addEventListener('click', () => go(shift(view, anchor, -1)));
$('cp-next').addEventListener('click', () => go(shift(view, anchor, 1)));
$('cp-today').addEventListener('click', () => { const t = todayKey(); anchor = t; selected = t; render(); });
// A phone turned or a window made narrow: the week is drawn for the width it has now.
window.matchMedia?.(PHONE).addEventListener?.('change', () => { if (viewer && view === 'week') render(); });
window.matchMedia?.(WIDE).addEventListener?.('change', () => { if (viewer && view === 'week') render(); });

mountSession(async (staff) => {
  const v = await viewerOf(staff.email);
  viewer = v;
  Object.assign(directory, await loadDirectory());
  if (v.error) { $('app').hidden = true; $('state').textContent = VIEWER_UNKNOWN; return; }
  // The field sales of SALES_CALENDAR: the month of taken and free days, nothing else.
  if (seesShootDays(v)) {
    sales = true;
    view = 'month';
    $('cp-week').closest('.cp-views').hidden = true;
    $('cp-lede').textContent = 'אילו ימים תפוסים בצילום ואילו פנויים, כדי לדעת מה להציע ללקוח.';
    render();
    setInterval(() => { if (!document.hidden) { salesAsked.delete(anchor.slice(0, 7)); loadSales(anchor.slice(0, 7)); } }, 120e3);
    return;
  }
  if (!seesCalendar(v)) {
    $('app').hidden = true;
    const home = homeLink(v);
    $('state').classList.add('no-access');
    fill($('state'), h('strong', {}, 'אין לך גישה לעמוד הזה.'), h('a', { class: 'btn', href: home.href }, home.label));
    return;
  }
  // A date set from here (a Google suggestion, "פגישה חדשה"): the client as saved, and
  // "נקבעה פגישה" when it was marked.
  const keepSaved = (row, mark) => {
    clients = clients.map((c) => (c.id === row.id ? { ...c, ...row } : c));
    if (mark) (checks[row.id] ||= {})[mark.item_key] = mark;
  };
  initGoogle({ viewer: v, email: String(staff.email || '').toLowerCase(), clientOf, checksOf: (id) => checks[id] || {}, redraw: render, onSaved: keepSaved });
  mountGoogleCard($('cp-google'));
  if (addsMeetings(v)) {
    $('cp-new').hidden = false;
    $('cp-new').prepend(icon('plus', { size: 18 }));
    $('cp-new').addEventListener('click', async () => {
      const m = await import('./new-meeting.js');
      m.initNewMeeting({
        viewer: v, clients: () => clients, emails: () => emails, clientMail: () => clientMail, site, checksOf: (id) => checks[id] || {},
        onSaved: (row, mark) => { keepSaved(row, mark); render(); },
      });
      m.openNewMeeting();
    });
  }
  // The phone opens on the week; a wide screen on the month; a choice made here is kept.
  const saved = readKey(VIEW_KEY);
  view = saved === 'day' || saved === 'week' || saved === 'month' ? saved : (window.matchMedia?.('(min-width: 900px)').matches ? 'month' : 'week');
  $('cp-lede').textContent = v.scope === 'office' && (!v.me || OVERVIEW.has(v.me))
    ? 'פגישות האפיון וימי הצילום של כל הלקוחות. לחיצה על אירוע פותחת את כרטיס הלקוח.'
    : 'הפגישות והאירועים שלך. לחיצה על אירוע פותחת את כרטיס הלקוח.';
  await load();
  setInterval(() => { if (!document.hidden) load(); }, 120e3);
});
