// Shoot days (shoot.html; docs/plan/system-plan.md §3 "אלי הצלם" and Lior's "מצב
// יום צילום", §4 station 4). Two views of the same days:
//  - Eli, "ימי הצילום שלי": per day the date, the client, the address with Waze and
//    Google Maps, his arrival (an hour before the influencers), the number of
//    scripts (and the scripts themselves, read-only, behind one button: his own
//    shoot days only, public.shoot_scripts), the client's Drive folder, and his two
//    marks, "בוצע יום צילום" and "חומרים הועלו לדרייב", or "אני לא ביום הצילום הזה"
//    (protocol v15, the owner, 27.12.2026: no briefing, no gear list, no handing over).
//  - Lior (the owner too; the rest of the office sees it without buttons): the day's
//    timeline, the counter "צולמו X מתוך Y" with +1 per numbered video (decision 13),
//    the quiet mode (decision 8; the reminder engine reads the same marks), the
//    drive coming back and the closing lock; and the 17:00 briefing to Eli with the
//    drive label, for the next shoot day (for a Sunday shoot, on Thursday): one per
//    shoot day with all its clients (since 20.10.2026).
// A day without influencers (the owner's decision of 25.10.2026): Lior and one photographer.
// Its time is the shoot's own (no hour before), Lior writes how many videos are shot that day
// ("כמה סרטונים מצלמים היום", the counter and the lock count to it), the testimonial is not
// required, and when Eliel films it (he has no account) the day is not on Eli's page, there is
// no briefing to Eli, and the drive is Lior's "הכונן אצלי" alone.
// Every mark is a protocol check; the keys are in app/production.js.
import { shootTypeName, crewWords, eliNewDay, ELI_ABSENT } from './protocol.js';
import { clientState, clientLabel } from './protocol-logic.js';
import { loadChecks, loadCheck, setCheck, clearCheck, setChecksBulk, loadDirectory } from './protocol-data.js';
import { loadWorkClients, loadShootScripts } from './production-data.js';
import { STATUS, scriptLabel, linkName } from './scripts-logic.js';
import {
  $, fill, h, toast, errorText, mountSession, viewerOf, directory, formatWhen, leafOf, progressBar, VIEWER_UNKNOWN,
} from './protocol-ui.js';
import { mountPush } from './push.js';
import { offerHandoff } from './handoff-ui.js';
import { dayKeyIL, daysBetweenIL } from '../tz.js';
import * as P from './production.js';
import { mountAvailability } from './availability-ui.js';
import { headIcon, leadIcon, icon, iconSquare, sectionHead, emptyState, noteIcon, facts, dress, dateLeaf, leafRow } from '../kit.js';

let me = null;
let mode = null; // 'eli' | 'lior'
let canAct = false;
let clients = [];
let checks = {};
let lastLoad = 0;
const cs = (c) => (checks[c.id] ||= {});
const busy = () => !!document.querySelector('dialog[open]');
const isDone = (sc, k) => cs(sc.client)[sc.pre + k]?.state === 'done';
const atOf = (sc, k) => (isDone(sc, k) ? new Date(cs(sc.client)[sc.pre + k].at) : null);
const cardId = (sc) => `s-${sc.client.id}${sc.n > 1 ? `-r${sc.n}` : ''}`;
const scName = (sc) => `${clientLabel(sc.client)}${sc.n > 1 ? ` · סבב ${sc.n}` : ''}`;

async function load() {
  $('state').textContent = clients.length ? '' : 'טוען…';
  try {
    [clients, checks] = await Promise.all([loadWorkClients(), loadChecks()]);
  } catch (err) {
    $('state').textContent = errorText(err);
    return;
  }
  lastLoad = Date.now();
  $('state').textContent = '';
  render();
  const id = new URLSearchParams(location.search).get('id');
  const el = id && document.querySelector(`[id^="s-${CSS.escape(id)}"], [id^="b-${CSS.escape(id)}"]`);
  if (el && !load.jumped) { load.jumped = true; el.scrollIntoView({ block: 'start' }); el.querySelector('h2')?.focus({ preventScroll: true }); }
}

function render() {
  if (mode === 'eli') renderEli(); else renderLior();
}
function renderKeepingFocus(focusId = document.activeElement?.id) {
  const y = window.scrollY;
  render();
  window.scrollTo({ top: y });
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

async function mark(sc, keys, note = null, focusId = null) {
  const c = cs(sc.client);
  const list = (Array.isArray(keys) ? keys : [keys]).map((k) => sc.pre + k);
  try {
    const rows = list.length === 1 ? [await setCheck(sc.client.id, list[0], 'done', note)] : await setChecksBulk(sc.client.id, list, 'done', note);
    for (const r of rows) c[r.item_key] = r;
  } catch (err) {
    toast(`הסימון לא נשמר. ${errorText(err)}`);
    return false;
  }
  renderKeepingFocus(focusId);
  return true;
}
async function unmark(sc, key, focusId = null) {
  try {
    await clearCheck(sc.client.id, sc.pre + key);
    delete cs(sc.client)[sc.pre + key];
  } catch (err) {
    toast(`לא נשמר. ${errorText(err)}`);
    return false;
  }
  renderKeepingFocus(focusId);
  return true;
}
const notYet = (sc, keys) => keys.filter((k) => !isDone(sc, k));

// ── Shared pieces ───────────────────────────
const btn = (id, text, onclick, cls = 'btn', extra = {}) => h('button', { type: 'button', class: cls, id, onclick, disabled: !canAct, ...extra }, text);
function placeBlock(sc) {
  const nav = P.navLinks(sc.client.address);
  return h('div', { class: 'sh-place' },
    h('p', { class: 'sh-addr' }, iconSquare('pin', 'blue', { size: 'sm' }), h('span', {}, h('span', { class: 'ed-k' }, 'כתובת'), sc.client.address || 'אין כתובת בכרטיס. לבקש מליאור.')),
    nav ? h('div', { class: 'sh-nav' },
      h('a', { class: 'btn btn-sm', href: nav.waze, target: '_blank', rel: 'noopener noreferrer' }, 'ניווט ב־Waze'),
      h('a', { class: 'btn btn-sm btn-ghost', href: nav.maps, target: '_blank', rel: 'noopener noreferrer' }, 'Google Maps')) : null);
}
// The day's number of videos: the package's share, or Lior's own number on a day without influencers.
const scriptsCount = (sc) => P.dayTarget(sc, cs(sc.client));
// "10:00 · שעה לפני המשפיענים (11:00)", or the shoot's own time on a day without influencers.
const arrivalWords = (sc) => (sc.solo
  ? `${P.clockText(sc.shootAt)} · שעת הצילום (בלי משפיענים: ליאור ואתה)`
  : `${P.clockText(P.arrivalOf(sc.shootAt))} · שעה לפני המשפיענים (${P.clockText(sc.shootAt)})`);
// The page's one status sentence, as a notice strip (app/kit.js): the words are the same.
function say(text, kind = 'info', name = 'camera') {
  const el = $('sh-summary');
  el.textContent = text;
  if (text) noteIcon(el, kind, name);
}
// A card's heading with its icon square.
const cardHead = (id, text, name, tone) => headIcon(h('h2', { id: `${id}-h`, tabindex: '-1' }, text), name, tone, { size: 'md' });
// A shoot day's card opens with the leaf of its day (docs/ops.md, section 62): the day and
// the hour are seen before a word is read; the heading keeps its words.
const leafHead = (id, text, at, now) => [dateLeaf(leafOf(at, now)), h('h2', { id: `${id}-h`, tabindex: '-1' }, text)];

// ── The raw material and the chosen take, per script (protocol v10; docs/ops.md, section 58) ──
// Next to every script of the day: the number of its file (or clip) and the take that was
// chosen. Two short fields a row, typed in a second and saved by themselves; Lior (next to
// his counter) and Eli (in his day) fill the same list, and the editor reads it on his
// page. Not required, and it holds nothing open. One mark per shoot round (P.FILES_KEY):
// before a row is written the mark is read again, so two phones do not overwrite each other.
const fileDrafts = new Map(); // what is typed in a field and not saved yet (the page redraws by the minute)
const filesOpen = new Set();  // the lists that were opened: kept across redraws
const draftKey = (sc, n, f) => `${sc.client.id}:${sc.pre}:${n}:${f}`;
function filesBlock(sc) {
  const id = cardId(sc);
  const c = cs(sc.client);
  const files = P.filesOf(c, sc.pre);
  const target = scriptsCount(sc);
  const rows = P.fileRows(files, target, P.shotOf(c, sc.pre));
  const field = (r, f, label, max) => h('input', {
    class: 'input num sh-file-in', id: `${id}-f${r.n}-${f}`, type: 'text', inputmode: 'numeric', dir: 'ltr', autocomplete: 'off', enterkeyhint: 'next',
    maxlength: String(max), disabled: !canAct, 'aria-label': `${label}, סרטון ${r.n}`,
    value: fileDrafts.has(draftKey(sc, r.n, f)) ? fileDrafts.get(draftKey(sc, r.n, f)) : r[f],
    oninput: (e) => fileDrafts.set(draftKey(sc, r.n, f), e.currentTarget.value),
    onchange: () => saveFile(sc, r.n),
  });
  return h('details', {
    class: 'ed-more sh-files', id: `${id}-files`, open: filesOpen.has(id),
    ontoggle: (e) => { if (e.currentTarget.open) filesOpen.add(id); else filesOpen.delete(id); },
  },
  // (One run of text next to the icon: on a phone the count wraps under the title, not beside it.)
  leadIcon(h('summary', {}, h('span', { class: 'sh-files-t' }, 'חומר גלם וטייק לכל תסריט', h('span', { class: 'muted sh-files-n', id: `${id}-files-n` }, ` · ${P.filesHint(files, target)}`))), 'drive'),
  h('p', { class: 'hint' }, 'ליד כל סרטון: מספר הקובץ והטייק שנבחר. לא חובה. נשמר לבד, והעורך רואה את זה בעמוד שלו.'),
  h('div', { class: 'sh-file-head', 'aria-hidden': 'true' }, h('span', {}, 'סרטון'), h('span', {}, 'קובץ'), h('span', {}, 'טייק')),
  h('ol', { class: 'sh-file-rows' }, ...rows.map((r) => h('li', { class: 'sh-file-row' },
    h('span', { class: 'num sh-file-n' }, String(r.n)),
    field(r, 'raw', 'מספר הקובץ', P.RAW_MAX),
    field(r, 'take', 'הטייק שנבחר', P.TAKE_MAX)))));
}
// One save at a time: each one reads the list as it is on the server, sets its row and writes.
// Two fields left one after the other would otherwise both read the old list, and the second
// write would lose the first row.
let fileSaves = Promise.resolve();
function saveFile(sc, n) {
  fileSaves = fileSaves.then(() => saveFileNow(sc, n), () => saveFileNow(sc, n));
  return fileSaves;
}
async function saveFileNow(sc, n) {
  const id = cardId(sc);
  const raw = $(`${id}-f${n}-raw`)?.value ?? '';
  const take = $(`${id}-f${n}-take`)?.value ?? '';
  const key = `${sc.pre}${P.FILES_KEY}`;
  const c = cs(sc.client);
  try {
    const latest = await loadCheck(sc.client.id, key);
    if (latest) c[key] = latest; else delete c[key];
  } catch { /* not read: the row is set on what this page holds */ }
  const files = P.withFile(P.filesOf(c, sc.pre), n, raw, take);
  const note = P.filesNote(files);
  try {
    if (note) c[key] = await setCheck(sc.client.id, key, 'done', note);
    else if (c[key]) { await clearCheck(sc.client.id, key); delete c[key]; }
  } catch (err) {
    toast(`לא נשמר. ${errorText(err)}`);
    return;
  }
  fileDrafts.delete(draftKey(sc, n, 'raw'));
  fileDrafts.delete(draftKey(sc, n, 'take'));
  // Only the count is rewritten: the fields keep the focus, so the next row is typed at once.
  const hint = P.filesHint(files, scriptsCount(sc));
  if ($(`${id}-files-n`)) $(`${id}-files-n`).textContent = ` · ${hint}`;
  if ($(`${id}-numbered`)) $(`${id}-numbered`).textContent = `${hint}.`;
}

// ── Eli ─────────────────────────────────────
// v15 (the owner, 27.12.2026): Eli's day is two marks, "בוצע יום צילום" and "חומרים הועלו
// לדרייב", the client's Drive folder a tap away, and "אני לא ביום הצילום הזה" (Irit hears of it,
// and the day tells him nothing more). Only the days he films, from ELI_SIMPLE.from on (19ב).
// The days to show: up to 30 days ahead, and any day behind him while its two marks are not done (no time limit, the owner 27.12).
const ELI_MARKS = [['p19b.shot', 'בוצע יום צילום'], ['p19b.drive', 'חומרים הועלו לדרייב']];
const eliAway = (sc) => isDone(sc, ELI_ABSENT);
function eliDays(now = new Date()) {
  return clients.flatMap((c) => P.shootCases(c)).filter((sc) => {
    if (!sc.eli || !eliNewDay(sc.ctx)) return false;
    const d = daysBetweenIL(now, sc.shootAt);
    if (d < 0) return !eliAway(sc) && ELI_MARKS.some(([k]) => !isDone(sc, k));
    return d <= 30;
  }).sort((a, b) => a.shootAt - b.shootAt);
}

function renderEli() {
  const now = new Date();
  const days = eliDays(now);
  const next = days.find((sc) => !eliAway(sc) && dayKeyIL(sc.shootAt) >= dayKeyIL(now));
  say(next ? `הקרוב: ${P.dayWords(next.shootAt, now)} · ${scName(next)} · הגעה ${P.clockText(P.arrivalOf(next.shootAt, next.solo))}` : '', 'info', 'clock');
  fill($('sh-list'), days.length ? days.map((sc) => eliCard(sc, now))
    : emptyState({ icon: 'calendar', tone: 'blue', text: 'אין ימי צילום בחודש הקרוב. כשיום צילום ייסגר, הוא יופיע כאן.' }));
}

// The client's Drive folder (the card's link, filled by the Drive auto-link or by the office).
function driveBlock(sc, id) {
  const url = String(sc.client.links?.drive || '').trim();
  return url
    ? h('a', { class: 'btn k-btn-navy sh-drive', id: `${id}-folder`, href: url, target: '_blank', rel: 'noopener noreferrer' },
      'תיקיית הדרייב של הלקוח', h('span', { class: 'sr-only' }, ' (נפתח בחלון חדש)'))
    : h('p', { class: 'muted', id: `${id}-folder-none` }, 'עוד אין קישור לתיקיית הדרייב בכרטיס הלקוח. לבקש מעירית.');
}

function eliCard(sc, now) {
  const id = cardId(sc);
  const today = dayKeyIL(sc.shootAt) === dayKeyIL(now);
  const away = eliAway(sc);
  const n = scriptsCount(sc);
  return h('article', { class: `sh-card${today && !away ? ' is-today' : ''}${away ? ' is-away' : ''}`, id, 'aria-labelledby': `${id}-h` },
    h('header', { class: 'ed-head sh-leafhead' },
      leafHead(id, `${P.dayWords(sc.shootAt, now) === 'היום' ? 'היום' : P.dateWords(sc.shootAt)} · ${scName(sc)}`, sc.shootAt, now),
      away ? h('span', { class: 'ed-state' }, 'לא אצלך') : today ? h('span', { class: 'ed-state s-editing' }, 'יום צילום היום') : null),
    away ? null : h('dl', { class: 'sh-facts' },
      h('dt', {}, 'ההגעה שלך'), h('dd', { class: 'num' }, arrivalWords(sc)),
      h('dt', {}, 'תסריטים'), h('dd', {}, n ? `${n} סרטונים` : 'לפי מה שליאור יביא',
        h('button', { type: 'button', class: 'btn btn-sm sh-scripts-btn', id: `${id}-scripts`, 'aria-haspopup': 'dialog', onclick: () => openScripts(sc) }, 'לקרוא את התסריטים'))),
    away ? null : placeBlock(sc),
    away ? null : driveBlock(sc, id),
    away
      ? h('div', { class: 'sh-away' },
        h('p', { class: 'note-ok', id: `${id}-away-ok` }, 'סימנת שאתה לא ביום הצילום הזה. עירית קיבלה הודעה, ולא יגיעו אליך התראות על היום הזה.'),
        btn(`${id}-back`, 'טעות, אני כן ביום הזה', () => unmark(sc, ELI_ABSENT, `${id}-away`), 'btn btn-sm'))
      : h('fieldset', { class: 'prod-checks sh-finish' },
        h('legend', {}, 'הסימונים שלך'),
        ...ELI_MARKS.map(([k, l]) => h('label', { class: 'prod-check', for: `${id}-${k.slice(5)}` },
          h('input', {
            type: 'checkbox', id: `${id}-${k.slice(5)}`, class: 'cbx', checked: isDone(sc, k), disabled: !canAct,
            onchange: (e) => (e.currentTarget.checked ? mark(sc, k, null, `${id}-${k.slice(5)}`) : unmark(sc, k, `${id}-${k.slice(5)}`)),
          }), h('span', {}, l)))),
    // "אני לא ביום הצילום הזה": only while nothing says he was there.
    away || isDone(sc, 'p19b.shot') ? null : h('div', { class: 'ed-act sh-away-act' },
      btn(`${id}-away`, 'אני לא ביום הצילום הזה', () => markAway(sc), 'btn btn-ghost btn-sm')));
}
async function markAway(sc) {
  if (await mark(sc, ELI_ABSENT, 'אלי סימן שהוא לא ביום הצילום', `${cardId(sc)}-back`)) toast('נרשם. עירית קיבלה הודעה.');
}

// The scripts of this shoot day, to read (title, text, order, inspiration links).
// The database gives them only for Eli's own shoot days, from the day the shoot is
// in his list until the day after it; nothing here can be changed.
const scriptsDlg = $('dlg-scripts');
// The dialog's head takes its icon square (app/kit.js); the title is rewritten on every opening.
dress(scriptsDlg, [['.dlg-head h2', 'file', 'blue', 'md']]);
scriptsDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === scriptsDlg) scriptsDlg.close(); });
let scriptsBack = null;
scriptsDlg.addEventListener('close', () => { document.getElementById(scriptsBack)?.focus(); });
async function openScripts(sc) {
  scriptsBack = `${cardId(sc)}-scripts`;
  $('scr-h').textContent = `התסריטים · ${scName(sc)}`;
  $('scr-sum').textContent = 'טוען…';
  fill($('scr-list'));
  scriptsDlg.showModal();
  $('scr-h').focus();
  let data;
  try {
    data = await loadShootScripts(sc.client.id);
  } catch {
    $('scr-sum').textContent = 'התסריטים לא נטענו. נסו שוב; אם זה חוזר, לבקש מליאור.';
    return;
  }
  const list = (data?.scripts || []).filter((s) => s.round === sc.n);
  $('scr-sum').textContent = list.length
    ? `${list.length === 1 ? 'תסריט אחד' : `${list.length} תסריטים`}, לפי סדר הצילום. לקריאה בלבד.`
    : 'ליאור עוד לא כתב כאן תסריטים ליום הזה. כשייכתבו, הם יופיעו כאן.';
  fill($('scr-list'), list.map((s) => h('li', { class: 'sh-script' },
    h('h3', {}, scriptLabel(s.n), s.title ? ` · ${s.title}` : '', s.status === 'draft' ? h('span', { class: 'tag tag-warn' }, `${STATUS.draft}: עוד יכול להשתנות`) : null),
    s.body ? h('p', { class: 'sh-script-body' }, s.body) : null,
    s.links?.length ? h('ul', { class: 'sh-script-links', 'aria-label': 'קישורים להשראה' }, s.links.map((l) => h('li', {},
      h('a', { href: l, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, linkName(l), h('span', { class: 'sr-only' }, ' (נפתח בחלון חדש)'))))) : null)));
}

// ── Lior ────────────────────────────────────
function renderLior() {
  const now = new Date();
  const all = clients.flatMap((c) => P.shootCases(c));
  const today = all.filter((sc) => dayKeyIL(sc.shootAt) === dayKeyIL(now)).sort((a, b) => a.shootAt - b.shootAt);
  // (The briefing to Eli, the evening before, left in v15: the owner, 27.12.2026.)
  // The shoot days after those, one short row a day (the owner's page review, 20.10.2026: the
  // calendar and the shoot table hold the rest; this is only what comes next).
  const later = byDay(all.filter((sc) => sc.shootAt > now && !today.includes(sc))).sort((a, b) => a.scs[0].shootAt - b.scs[0].shootAt).slice(0, 6);
  // No banner when there is no shoot today (the owner's page review, 20.10.2026).
  say(today.length ? `יום צילום היום: ${today.map(scName).join(', ')}` : '', today.length ? 'late' : 'info', 'video');
  fill($('sh-list'),
    ...today.map((sc) => shootMode(sc, now)),
    later.length ? h('section', { class: 'prod-sec k-sec sh-later-sec', 'aria-labelledby': 'later-h' },
      sectionHead({ icon: 'calendar', tone: 'blue', id: 'later-h', title: 'ימי הצילום הבאים', count: later.length }),
      // Each day is a leaf of the calendar (the day, the hour), then whose it is.
      h('ul', { class: 'sh-later k-rows' }, ...later.map(({ scs }) => leafRow(dateLeaf(leafOf(scs[0].shootAt, now)), [
        h('strong', { class: 'k-row-title' }, scs.map(scName).join(' · ')),
        h('span', { class: 'k-row-sub num' }, [`הגעה ${P.clockText(P.arrivalOf(scs[0].shootAt, scs[0].solo))}`, ...scs.filter((sc) => sc.solo).map((sc) => shootTypeName(sc.ctx))].join(' · ')),
      ], { tag: 'li' }))),
      h('a', { class: 'btn btn-sm btn-ghost sh-later-all', href: 'calendar.html' }, 'הכול ביומן')) : null,
    !today.length && !later.length ? emptyState({ icon: 'calendar', tone: 'blue', text: 'אין ימי צילום קרובים.' }) : null);
}

// ── A day without influencers: "כמה סרטונים מצלמים היום" (25.10.2026) ──
// Lior writes it before the start or at it; the counter and the closing count to it. Typed
// key by key into a short text field (digits only), kept across the page's redraws while it
// is not saved, and saved with Enter or "שמירה".
const countDrafts = new Map();
function dayCountBlock(sc, closed) {
  const id = cardId(sc);
  const n = P.dayCountOf(cs(sc.client), sc.pre);
  if (closed) return n ? h('p', { class: 'sh-daycount-set', id: `${id}-daycount-set` }, `צילמו היום ${n} סרטונים (המספר של ליאור).`) : null;
  const draft = countDrafts.get(id);
  return h('form', { class: 'sh-daycount', novalidate: true, onsubmit: (e) => { e.preventDefault(); saveDayCount(sc); } },
    h('label', { for: `${id}-daycount` }, 'כמה סרטונים מצלמים היום'),
    h('div', { class: 'sh-daycount-row' },
      h('input', {
        class: 'input sh-daycount-in', id: `${id}-daycount`, type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 2, dir: 'ltr',
        autocomplete: 'off', enterkeyhint: 'done', disabled: !canAct, value: draft ?? (n ? String(n) : ''),
        'aria-describedby': `${id}-daycount-err ${id}-daycount-h`,
        oninput: (e) => { countDrafts.set(id, e.currentTarget.value); e.currentTarget.removeAttribute('aria-invalid'); $(`${id}-daycount-err`).hidden = true; },
      }),
      btn(`${id}-daycount-save`, n ? 'עדכון' : 'שמירה', null, 'btn k-btn-navy', { type: 'submit' })),
    h('p', { class: 'err', id: `${id}-daycount-err`, role: 'alert', hidden: true }),
    h('p', { class: 'hint', id: `${id}-daycount-h` }, n ? `המונה והסגירה סופרים עד ${n}. אפשר לשנות.` : 'יום בלי משפיענים: המונה והסגירה סופרים לפי המספר הזה.'));
}
async function saveDayCount(sc) {
  const id = cardId(sc);
  const input = $(`${id}-daycount`);
  const problem = P.dayCountProblem(input.value);
  if (problem) {
    const err = $(`${id}-daycount-err`);
    err.textContent = problem;
    err.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  const n = Number(input.value.trim());
  if (await mark(sc, P.COUNT_KEY, P.dayCountNote(n), `${id}-daycount`)) {
    countDrafts.delete(id);
    toast(`נשמר: מצלמים היום ${n} סרטונים.`);
  }
}

function shootMode(sc, now) {
  const id = cardId(sc);
  const c = cs(sc.client);
  const target = scriptsCount(sc);
  const shot = P.shotOf(c, sc.pre);
  const next = P.nextVideo(shot);
  const st = clientState(sc.client, c, now).states.find((s) => s.proc.id === (sc.pre ? `r${sc.n}-p19` : 'p19'));
  const closed = !!st?.complete;
  const q = P.quietWindow(sc, c, closed ? st.completedAt : null);
  const quietOn = q && now >= q.from && now < q.to;
  const started = P.shootStarted(sc, now);
  const lock = P.caseLock(sc, c, now);
  const h2 = P.handoffOf(c, sc.pre, { eli: sc.eli });
  const who = P.photographerName(sc);
  const tl = P.timeline(sc);
  const nextPoint = tl.find((x) => x.at > now);
  return h('article', { class: 'sh-card sh-mode is-today', id, 'aria-labelledby': `${id}-h` },
    h('header', { class: 'ed-head' },
      cardHead(id, `מצב יום צילום · ${scName(sc)}`, 'video', 'pink'),
      h('span', { class: `ed-state ${closed ? 's-done' : 's-editing'}` }, closed ? 'היום נסגר' : !started ? P.startsText(sc.shootAt) : sc.solo ? 'בצילום' : shootTypeName(sc.ctx))),
    sc.solo ? h('p', { class: 'sh-crew', id: `${id}-crew` }, `בלי משפיענים · ${crewWords(sc.ctx)}`) : null,
    // Quiet mode (decision 8): from Eli's "הגעתי" until the drive is back.
    closed ? null : quietOn
      ? h('p', { class: 'sh-quiet', role: 'note' }, h('strong', {}, 'מצב שקט'), ` מאז ${P.clockText(q.from)}${q.by === 'eli' ? ' (אלי הגיע)' : ''}: חריגות עוברות לאופיר, ושאר ההודעות יגיעו בסיכום אחד אחרי המסירה.`)
      : !h2.done ? h('div', { class: 'sh-quiet is-off' }, h('p', {}, sc.eli ? 'מצב שקט מתחיל כשאלי מסמן ״הגעתי״.' : 'מצב שקט: להפעיל כשמתחילים לצלם.'),
        btn(`${id}-quiet`, 'להפעיל מצב שקט עכשיו', () => mark(sc, 'p18.quiet', null, `${id}-h`), 'btn btn-sm')) : null,
    // The counter replaces the green marks in Google Docs (decision 13).
    h('section', { class: 'sh-counter', 'aria-labelledby': `${id}-count` },
      sc.solo ? dayCountBlock(sc, closed) : null,
      h('p', { class: 'sh-count num', id: `${id}-count`, 'aria-live': 'polite' }, P.counterText(shot.length, target)),
      target ? progressBar(Math.min(shot.length, target), target, 'סרטונים שצולמו') : null,
      // Once the day is closed the counter is final: no controls. Before the start it waits.
      closed ? null : h('div', { class: 'ed-act' },
        btn(`${id}-plus`, `+1 · סרטון ${next}`, () => count(sc, [...shot, next], `${id}-plus`), 'btn btn-primary btn-big', { disabled: !canAct || !started, ...(started ? {} : { 'aria-describedby': `${id}-early` }) }),
        shot.length ? btn(`${id}-minus`, `ביטול סרטון ${Math.max(...shot)}`, () => count(sc, shot.filter((x) => x !== Math.max(...shot)), `${id}-minus`), 'btn btn-sm btn-ghost', { disabled: !canAct || !started }) : null),
      closed || started ? null : h('p', { class: 'hint', id: `${id}-early` }, `יום הצילום ${P.startsText(sc.shootAt)}. המונה והסגירה נפתחים אז.`)),
    started ? filesBlock(sc) : null,
    h('ol', { class: 'sh-timeline' }, ...tl.map((x) => h('li', { class: `${x.at <= now ? 'is-past' : ''}${x === nextPoint ? ' is-next' : ''}${x.prompt ? ' is-prompt' : ''}` },
      h('span', { class: 'num sh-t' }, P.clockText(x.at)), h('span', { class: x.prompt ? 'sh-prompt' : null }, x.prompt ? icon('clock', { size: 16 }) : null, x.label), x === nextPoint ? h('span', { class: 'sr-only' }, ' (הבא)') : null))),
    h('p', { class: 'sh-fixed' }, 'להחזיק את הראיונות על המסר.'),
    // The photographer, at a glance (Eliel has no account: only where the drive is).
    // v15: Eli's two marks, or that he is not at this day.
    sc.eli ? h('dl', { class: 'sh-facts' },
      h('dt', {}, 'אלי'), h('dd', {}, isDone(sc, ELI_ABSENT) ? 'סימן שהוא לא ביום הזה' : isDone(sc, 'p19b.shot') ? 'סימן ״בוצע יום צילום״' : '—'),
      h('dt', {}, 'דרייב'), h('dd', {}, isDone(sc, 'p19b.drive') ? 'החומרים הועלו לדרייב' : 'עוד לא סומן'))
      : h('dl', { class: 'sh-facts' },
        h('dt', {}, who), h('dd', { id: `${id}-who` }, h2.lior || closed ? 'הכונן אצל ליאור' : 'אין לו חשבון במערכת: ליאור מסמן כשהכונן אצלו')),
    // Closing: the lock (testimonial, the full quantity, the drive back and confirmed by both).
    closed ? h('p', { class: 'note-ok' }, `יום הצילום נסגר ${formatWhen(st.completedAt, now)}. ${P.afterCloseText(c, sc.pre, sc.ctx)}`)
      : h('section', { class: 'sh-close', 'aria-labelledby': `${id}-close-h` },
        headIcon(h('h3', { id: `${id}-close-h` }, 'סגירת היום'), 'lock', 'navy'),
        h('label', { class: 'prod-check', for: `${id}-testimonial` },
          h('input', { type: 'checkbox', id: `${id}-testimonial`, class: 'cbx', checked: isDone(sc, 'p19.testimonial'), disabled: !canAct || !started, onchange: (e) => (e.currentTarget.checked ? mark(sc, 'p19.testimonial', null, `${id}-testimonial`) : unmark(sc, 'p19.testimonial', `${id}-testimonial`)) }),
          h('span', {}, sc.solo ? 'צולם סרטון המלצה של הלקוח (לא חובה היום)' : 'צולם סרטון המלצה של הלקוח עם המשפיענים')),
        // A day without influencers counts to Lior's number (asked for above): no "all of it" tick.
        target || sc.solo ? null : h('label', { class: 'prod-check', for: `${id}-all` },
          h('input', { type: 'checkbox', id: `${id}-all`, class: 'cbx', checked: isDone(sc, 'p18.all'), disabled: !canAct || !started, onchange: (e) => (e.currentTarget.checked ? mark(sc, 'p18.all', null, `${id}-all`) : unmark(sc, 'p18.all', `${id}-all`)) }),
          h('span', {}, 'צולמה כל הכמות (אין כמות בחבילה בכרטיס)')),
        !sc.eli
          // Eliel has no account: Lior's own "הכונן אצלי" is the whole handoff.
          ? (h2.lior ? h('p', { class: 'note-ok', id: `${id}-took-ok` }, `סימנת שהכונן אצלך ${P.clockText(h2.lior)}.`)
            : btn(`${id}-took`, 'הכונן אצלי', () => mark(sc, 'p19.took', `ליאור: הכונן אצלי (${who})`, `${id}-close`), 'btn', { disabled: !canAct || !started }))
          : h2.lior ? h('p', { class: 'note-ok' }, `אישרת שהכונן חזר ${P.clockText(h2.lior)}.${h2.eli ? '' : ' אלי עוד לא סימן מסירה.'}`)
            : btn(`${id}-took`, h2.eli ? `אלי מסר את הכונן · קיבלתי` : 'הכונן חזר אליי', () => mark(sc, 'p19.took', h2.eli ? null : 'ליאור אישר לפני אלי', `${id}-close`), 'btn', { disabled: !canAct || !started }),
        h('div', { class: 'ed-act' },
          btn(`${id}-close`, 'סגירת יום הצילום', () => closeDay(sc), 'btn k-btn-navy', { disabled: !canAct || !lock.ok, 'aria-describedby': `${id}-lock` }),
          h('p', { class: lock.ok ? 'hint' : 'ed-miss', id: `${id}-lock` }, lock.ok ? 'אפשר לסגור.' : `עוד חסר: ${lock.missing.join(' · ')}`))));
}
async function count(sc, videos, focusId) {
  if (!P.shootStarted(sc, new Date())) { toast(`יום הצילום ${P.startsText(sc.shootAt)}. המונה נפתח אז.`); return; }
  const target = scriptsCount(sc);
  if (await mark(sc, 'p18.shot', P.shotNote(videos), focusId) && target && videos.length === target) toast(`צולמו כל ${target} הסרטונים.`);
}
async function closeDay(sc) {
  const lock = P.caseLock(sc, cs(sc.client), new Date());
  if (!lock.ok) { toast(`עוד חסר: ${lock.missing.join(' · ')}`); return; }
  const keys = notYet(sc, P.CLOSE_KEYS);
  if (keys.length && !await mark(sc, keys, 'בסגירת יום הצילום', `${cardId(sc)}-h`)) return;
  // What really happens next: Ofir is rung to assign the editor (protocol v9, the rule `fast`).
  toast(`יום הצילום נסגר. ${P.afterCloseText(cs(sc.client), sc.pre, sc.ctx)}${sc.eli ? ' אלי קיבל ״אפשר לפרמט את הכרטיסים״.' : ''}`);
  offerHandoff({ client: sc.client, keys: keys.map((k) => sc.pre + k), checks: () => cs(sc.client), me });
}

// The shoot days by day (the days after today, one row a day).
const byDay = (list) => {
  const days = new Map();
  for (const sc of list) { const k = dayKeyIL(sc.shootAt); if (!days.has(k)) days.set(k, []); days.get(k).push(sc); }
  return [...days.entries()].map(([day, scs]) => ({ day, scs: scs.sort((a, b) => a.shootAt - b.shootAt) }));
};

// ── Start ───────────────────────────────────
$('btn-refresh').addEventListener('click', () => load());
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden && !busy()) load(); });
// The shoot day moves by the minute (the timeline, the quiet mode); data every 2 minutes.
setInterval(() => {
  if ($('app').hidden || document.hidden || busy()) return;
  if (document.activeElement?.matches?.('input[type="text"], input:not([type]), textarea')) return;
  if (Date.now() - lastLoad > 2 * 60e3) { load(); return; }
  renderKeepingFocus();
}, 60e3);

mountSession(async (staff) => {
  const [dir, viewer] = await Promise.all([loadDirectory(), viewerOf(staff.email)]);
  Object.assign(directory, dir);
  me = viewer.me;
  if (me === 'eli') {
    mode = 'eli';
    canAct = true;
  } else if (viewer.scope === 'office' && !viewer.error) {
    mode = 'lior';
    // Lior runs the day; the owner may too (decision 23). The rest of the office watches.
    // Irit and Ofir too since 4.11.2026 (the managers); Ilai watches.
    canAct = me === 'lior' || me === null || me === 'irit' || me === 'ofir';
  } else {
    $('no-access').hidden = false;
    $('sh-summary').textContent = viewer.error ? VIEWER_UNKNOWN : '';
    $('btn-refresh').hidden = true;
    return;
  }
  $('sh-h1').textContent = mode === 'eli' ? 'ימי הצילום שלי' : 'מצב יום צילום';
  $('sh-sub').textContent = mode === 'eli'
    ? 'לכל יום צילום: לאן ומתי להגיע, תיקיית הדרייב של הלקוח, ושני סימונים: בוצע יום צילום, וחומרים הועלו לדרייב.'
    : `ציר הזמן, מונה הסרטונים ונעילת הסיום${canAct ? '' : ' (לצפייה: ליאור מנהל את היום)'}.`;
  mountPush({ who: me || 'owner', card: $('push-card'), button: $('btn-inbox'), dialog: $('dlg-inbox'), changed: () => {} });
  // The photographer's monthly availability (docs/ops.md, section 39): its own mount point, above the shoot days.
  mountAvailability($('availability'), { me, compact: mode === 'lior' });
  // The cards other modules draw on this page take their icon square (app/kit.js).
  dress($('app'), [['#availability h2#av-h', 'calendar-check', 'teal'], ['#availability summary#av-h > strong', 'calendar-check', 'teal'], ['#na-h', 'lock', 'navy']]);
  await load();
});
