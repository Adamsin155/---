// "קליטת לקוחות קיימים" (landing.html; docs/ops.md, section 41): the one screen on
// which a person goes over the clients that came from the old system. For each client
// in landing that has something of theirs: the items the system shows as open for
// them, and next to each "כבר בוצע" / "עדיין פתוח" / "לא רלוונטי". One tap accepts
// the system's proposal for a client, one tap says "everything of mine here was done",
// and "סיימתי עם הלקוח הזה" closes it (it can be taken back until the client is
// activated). The office also corrects the client's station here.
// No clock, no lateness and no colour of urgency anywhere on this screen.
// The logic: app/landing-logic.js; the writes: app/landing-data.js (functions of the
// database that check whose item it is and stamp who and when).
import { STATIONS, PEOPLE, isSales } from './protocol.js';
import { isOwnerView } from '../team-rules.js';
import { homeLink } from './shell-rules.js';
import { clientLabel } from './protocol-logic.js';
import { loadClients, loadChecks, loadDirectory, setChecksBulk, clearChecksBulk } from './protocol-data.js';
import { $, fill, h, toast, errorText, mountSession, directory, viewerOf, VIEWER_UNKNOWN, progressBar } from './protocol-ui.js';
import { loadIntake, takeIn, setLandingEditor } from './landing-data.js';
import {
  intakeFor, intakeLeft, waitingPeople, stationNow, evidentStation, stationPlan, canSetEditor, editorSlots,
} from './landing-logic.js';
import { IMPORT_NOTE } from './client-open.js';
import { inLanding } from './protocol-logic.js';
import { dress, iconSquare } from '../kit.js';

let viewer = null;
let me = null;
let clients = [];
let checks = {};
let intake = { marks: {}, done: {}, ready: false };
const busy = new Set();     // client ids with a write on its way
const openDone = new Set(); // finished clients whose items are shown again
const openItems = new Set(); // clients whose items are shown one by one

const clientUrl = (id) => `client.html?id=${encodeURIComponent(id)}`;
// The personal link (intake-link.html; the owner, 15.10.2026): the same screen with no sign-in,
// no menu and no way into the rest of the system. The page says so in a meta tag; app/landing-link.js
// starts it (startLink) with the link's own reads and writes.
const LINK = typeof document !== 'undefined' && !!document.querySelector('meta[name="astrateg-page"][content="intake-link"]');
const nameOf = (c) => (LINK ? h('span', {}, clientLabel(c)) : h('a', { href: clientUrl(c.id) }, clientLabel(c)));
const backLink = () => (LINK ? null : h('a', { href: 'clients.html#mine' }, 'חזרה להמשימות שלי'));
let source = {
  load: async () => { const [c, k, i] = await Promise.all([loadClients(), loadChecks(), loadIntake()]); return { clients: c, checks: k, intake: i }; },
  take: takeIn,
};
const office = () => viewer?.scope === 'office' && !!me;
const marksOf = (id) => (intake.marks[id] ||= {});
const doneOf = (id) => (intake.done[id] ||= {});
const procText = (proc) => `${/^r(\d+)-/.test(proc.id) ? `סבב ${/^r(\d+)-/.exec(proc.id)[1]} · ` : ''}${proc.num} · ${proc.title}`;

async function load() {
  if (!clients.length) $('state').textContent = 'טוען…';
  try {
    ({ clients, checks, intake } = await source.load());
  } catch (err) {
    $('state').textContent = errorText(err);
    return;
  }
  $('state').textContent = '';
  render();
}

// ── Writes ──────────────────────────────────
// Whoever else still has to go over the client, once I have finished it.
const othersWaiting = (client) => waitingPeople(client, checks[client.id] || {}, marksOf(client.id), { ...doneOf(client.id), [me]: { done: true } }).filter((p) => p !== me);

async function save(client, marks, done = null) {
  if (busy.has(client.id)) return false;
  busy.add(client.id);
  const before = { marks: { ...marksOf(client.id) }, done: { ...doneOf(client.id) } };
  // Shown at once; taken back if the database refuses.
  for (const [k, choice] of Object.entries(marks)) marksOf(client.id)[k] = { choice, person: me, at: new Date().toISOString() };
  if (done !== null) doneOf(client.id)[me] = { done, at: new Date().toISOString() };
  render();
  try {
    const res = await source.take(client.id, marks, done, done ? othersWaiting(client) : null);
    busy.delete(client.id);
    if (res?.landing === false) {
      toast(`${clientLabel(client)} הופעל: כולם סיימו לעבור עליו.`);
      await load();
    } else render();
    return true;
  } catch (err) {
    busy.delete(client.id);
    intake.marks[client.id] = before.marks;
    intake.done[client.id] = before.done;
    render();
    toast(/not in landing/i.test(String(err?.message)) ? 'הלקוח כבר הופעל. מרעננים את הרשימה.' : `לא נשמר: ${errorText(err)}`);
    if (/not in landing/i.test(String(err?.message))) load();
    return false;
  }
}

const choose = (client, key, choice) => save(client, { [key]: choice });
async function finish(x, marks, said) {
  // What was not answered stays open, and is recorded so.
  const rest = Object.fromEntries(x.items.filter((i) => !i.choice && !(i.key in marks)).map((i) => [i.key, 'open']));
  openDone.delete(x.client.id);
  const ok = await save(x.client, { ...rest, ...marks }, true);
  if (ok && clients.some((c) => c.id === x.client.id && c.landing)) {
    toast(said, { label: 'ביטול', run: () => reopen(x.client) });
    $('land-h').focus?.();
  }
}
const reopen = (client) => save(client, {}, false);

// The office corrects the station, exactly as the import form marks it: everything
// before the station becomes imported history, and imported history from it on is
// taken back. Real marks stay.
async function fixStation(client, key) {
  const plan = stationPlan(client, checks[client.id] || {}, key);
  if (!plan || busy.has(client.id)) return;
  if (!plan.set.length && !plan.clear.length) { toast('הלקוח כבר בתחנה הזו.'); return; }
  busy.add(client.id);
  render();
  try {
    if (plan.clear.length) await clearChecksBulk(client.id, plan.clear);
    if (plan.set.length) await setChecksBulk(client.id, plan.set, 'done', IMPORT_NOTE);
    toast(`${clientLabel(client)}: התחנה תוקנה ל״${STATIONS.find((s) => s.key === key).title}״.`);
  } catch (err) {
    toast(`התחנה לא תוקנה: ${errorText(err)}`);
  }
  busy.delete(client.id);
  await load();
}

// The real editor of a client already in editing (the owner, 14.10.2026): recorded here,
// quietly, by the office and the owners. One tap saves; "עוד לא ידוע" takes it back.
const EDITOR_ERRORS = [
  [/not in landing/i, 'הלקוח כבר הופעל. החלפת עורך מעכשיו דרך אופיר.'],
  [/already assigned/i, 'ללקוח הזה כבר רשום שיוך. החלפת עורך דרך אופיר.'],
  [/editor not allowed/i, 'העורך הזה לא עורך את סוג הצילום הזה.'],
];
async function setEditor(client, slot, editor) {
  if (busy.has(client.id)) return;
  busy.add(client.id);
  render();
  let refused = false;
  try {
    await setLandingEditor(client.id, editor, slot.n);
    const round = slot.n ? ` (סבב ${slot.n})` : '';
    toast(editor ? `${clientLabel(client)}${round}: העורך נרשם, ${PEOPLE[editor].name}. בלי הודעה ובלי שעון.` : `${clientLabel(client)}${round}: העורך הוסר. עוד לא ידוע.`);
  } catch (err) {
    refused = true;
    const known = EDITOR_ERRORS.find(([re]) => re.test(String(err?.message)));
    toast(known ? known[1] : `לא נשמר: ${errorText(err)}`);
  }
  busy.delete(client.id);
  await load();
  if (!refused) document.querySelector(`[data-ed="${client.id}:${slot.pre}"] .is-on`)?.focus({ preventScroll: true });
}

function editorBlock(c) {
  if (!canSetEditor(viewer)) return null;
  const slots = editorSlots(c, checks[c.id] || {}, marksOf(c.id));
  if (!slots.length) return null;
  const off = busy.has(c.id);
  return slots.map((s) => {
    const hid = `land-ed-${c.id}-${s.pre || 'base'}`.replace(/\W/g, '_');
    const chip = (editor, label, extra = null) => h('button', {
      type: 'button', class: `land-ed-chip${s.editor === editor ? ' is-on' : ''}${!s.editor && editor && s.notes === editor ? ' is-notes' : ''}`,
      'aria-pressed': String(s.editor === editor), disabled: off, 'data-editor': editor || '',
      onclick: () => { if (s.editor !== editor) setEditor(c, s, editor); },
    }, label, extra);
    const note = s.editor ? `נרשם: ${PEOPLE[s.editor].name}. בלי הודעה לעורך ובלי שעון; כשהלקוח יופעל השיוך ייחשב כבר בוצע.`
      : s.notes ? `בטבלה של הבעלים כתוב ${PEOPLE[s.notes].name}. לחיצה על השם שומרת.`
        : 'מי עורך את הלקוח עכשיו? לחיצה על השם שומרת. לא ידוע: אופיר ישייך אחרי ההפעלה.';
    return h('div', { class: 'land-ed', role: 'group', 'aria-labelledby': hid, 'data-ed': `${c.id}:${s.pre}` },
      h('p', { class: 'land-ed-h', id: hid }, iconSquare('scissors', 'navy', { size: 'sm' }),
        h('strong', {}, 'העורך של הלקוח'), s.n ? h('span', { class: 'muted' }, ` · סבב ${s.n}`) : null),
      h('div', { class: 'land-ed-chips' },
        ...s.editors.map((e) => chip(e, PEOPLE[e].name, !s.editor && s.notes === e ? h('span', { class: 'land-ed-tag' }, 'מתוך הטבלה') : null)),
        chip(null, 'עוד לא ידוע')),
      h('p', { class: 'land-ed-note muted' }, note));
  });
}
// The clients whose editor can be recorded and that have no card of mine above (nothing of
// mine to take in there, or the owners, who take in nothing).
function editorOnly(shown) {
  if (!canSetEditor(viewer)) return [];
  return clients.filter((c) => inLanding(c) && !shown.has(c.id) && editorSlots(c, checks[c.id] || {}, marksOf(c.id)).length)
    .sort((a, b) => String(a.business || a.name || '').localeCompare(String(b.business || b.name || ''), 'he'));
}
function editorCard(c, now) {
  const cur = STATIONS[stationNow(c, checks[c.id] || {}, now)];
  return h('li', { class: 'land-card land-ed-only', id: `land-${c.id}`, 'data-id': c.id },
    h('div', { class: 'land-head' },
      h('h2', {}, nameOf(c)),
      h('span', { class: 'tag' }, `לפי המערכת: ${cur.title}`)),
    editorBlock(c));
}
function renderEditorOnly(shown, now) {
  const list = editorOnly(shown);
  fill($('land-done'), list.length ? h('section', { class: 'land-ed-sec', 'aria-labelledby': 'land-ed-sec-h' },
    h('h2', { class: 'land-ed-sec-h', id: 'land-ed-sec-h' }, 'לקוחות בעריכה: מי העורך?'),
    h('p', { class: 'muted' }, 'לקוחות שכבר בעריכה ואין בהם פריטים שלך לקלוט. רושמים כאן את העורך שעובד עליהם, כדי שאופיר לא ינחש.'),
    h('ul', { class: 'land-list' }, ...list.map((c) => editorCard(c, now)))) : null);
}

// ── Render ──────────────────────────────────
// One item as a line of a checklist (the owner, 14.10.2026: "make it clear that part of it can be marked"):
// a tick says "already done"; no tick is "not done yet" (that is what "שמירה וסיום" records for it); "לא רלוונטי"
// is a small link beside it. The answers are the same three as before (CHOICES), only asked as one tick.
function checkLine(x, item) {
  const disabled = busy.has(x.client.id);
  const on = item.choice === 'done', na = item.choice === 'na';
  return h('div', { class: `land-check${on ? ' is-on' : ''}${na ? ' is-na' : ''}` },
    h('button', {
      type: 'button', class: `land-choice c-done${on ? ' is-on' : ''}`, role: 'checkbox', 'aria-checked': String(on), 'aria-pressed': String(on), disabled,
      'data-key': item.key, 'data-choice': 'done', onclick: () => choose(x.client, item.key, on ? 'open' : 'done'),
    }, h('span', { class: 'land-box', 'aria-hidden': 'true' }, on ? '✓' : ''), h('span', { class: 'land-label' }, item.label)),
    item.approval ? null : h('button', {
      type: 'button', class: `land-choice c-na btn-text${na ? ' is-on' : ''}`, 'aria-pressed': String(na), disabled,
      'data-key': item.key, 'data-choice': 'na', onclick: () => choose(x.client, item.key, na ? 'open' : 'na'),
    }, na ? 'לא רלוונטי ✓' : 'לא רלוונטי'));
}

// Whether the data itself says the client is further than the system has it.
const stationOff = (c, now) => { const ev = evidentStation(c, checks[c.id] || {}, now); return !!ev.why && ev.index !== ev.guessed; };

function stationRow(x, now) {
  const c = x.client;
  const cur = stationNow(c, checks[c.id] || {}, now);
  const ev = evidentStation(c, checks[c.id] || {}, now);
  const id = `land-st-${c.id}`;
  const select = h('select', { class: 'input land-st', id, 'aria-label': `התחנה של ${clientLabel(c)}` },
    ...STATIONS.map((s, i) => h('option', { value: s.key, selected: i === (ev.why ? ev.index : cur) }, s.title)));
  return h('div', { class: 'land-station' },
    h('label', { for: id }, ev.why && ev.index !== cur ? `${ev.why}. באיזו תחנה הלקוח באמת?` : 'התחנה לא נכונה? באיזו תחנה הלקוח באמת?'),
    h('div', { class: 'land-station-row' }, select,
      h('button', { type: 'button', class: 'btn btn-sm', disabled: busy.has(c.id), 'data-act': 'station', onclick: () => fixStation(c, select.value) }, 'תיקון התחנה')));
}

const answered = (x) => x.items.filter((i) => i.choice).length;

function clientCard(x, now) {
  const c = x.client;
  const cur = STATIONS[stationNow(c, checks[c.id] || {}, now)];
  const id = `land-${c.id}`;
  const off = busy.has(c.id);
  if (x.finished && !openDone.has(c.id)) {
    const open = x.items.filter((i) => i.choice !== 'done' && i.choice !== 'na').length;
    return h('li', { class: 'land-card is-finished', id, 'data-id': c.id },
      h('div', { class: 'land-fin' },
        h('span', { class: 'land-fin-name' }, h('span', { class: 'land-tick', 'aria-hidden': 'true' }, '✓'), clientLabel(c)),
        h('span', { class: 'muted' }, open ? `נקלט · ${open === 1 ? 'פריט אחד נשאר פתוח' : `${open} פריטים נשארו פתוחים`}` : 'נקלט · הכול כבר נעשה'),
        h('button', { type: 'button', class: 'btn-text land-undo', disabled: off, 'data-act': 'undo', onclick: () => { openItems.add(c.id); reopen(c); } }, 'ביטול')),
      editorBlock(c));
  }
  const p = x.proposal;
  const all = Object.fromEntries(x.items.map((i) => [i.key, 'done']));
  return h('li', { class: 'land-card', id, 'data-id': c.id },
    h('div', { class: 'land-head' },
      h('h2', {}, nameOf(c)),
      h('span', { class: 'tag' }, `לפי המערכת: ${cur.title}`),
      h('span', { class: 'muted' }, x.items.length === 1 ? 'פריט אחד שלך' : `${x.items.length} פריטים שלך`)),
    editorBlock(c),
    office() && stationOff(c, now) ? stationRow(x, now) : null,
    p ? h('div', { class: 'land-proposal' },
      h('p', {}, h('strong', {}, 'ההצעה: '), `${p.why}, ולכן ${p.done.length === 1 ? 'פריט אחד כבר נעשה' : `${p.done.length} פריטים כבר נעשו`}${p.open.length ? ` ו${p.open.length === 1 ? 'אחד עדיין פתוח' : `־${p.open.length} עדיין פתוחים`}` : ''}.`),
      h('button', {
        type: 'button', class: 'btn k-btn-navy', disabled: off, 'data-act': 'accept',
        onclick: () => finish(x, { ...Object.fromEntries(p.done.map((k) => [k, 'done'])), ...Object.fromEntries(p.open.map((k) => [k, 'open'])) }, `${clientLabel(c)}: ההצעה התקבלה.`),
      }, 'לקבל את ההצעה ולסיים')) : null,
    // Two ways (the owner, 14.10.2026): everything is done, or tick what is done (a checklist; what stays
    // unticked is "not done yet" and becomes a task at the activation). The list opens in place.
    h('div', { class: 'land-actions' },
      h('button', { type: 'button', class: 'btn', disabled: off, 'data-act': 'all', onclick: () => finish(x, all, `${clientLabel(c)}: הכול סומן ״כבר נעשה״.`) }, 'הכול כבר נעשה'),
      h('button', {
        type: 'button', class: p ? 'btn' : 'btn k-btn-navy', disabled: off, 'data-act': 'items', 'aria-expanded': String(openItems.has(c.id)),
        onclick: () => { if (openItems.has(c.id)) openItems.delete(c.id); else openItems.add(c.id); render(); },
      }, openItems.has(c.id) ? 'סגירת הרשימה' : `לסמן מה נעשה (${x.items.length})`)),
    // Always in the page (hidden while closed), so what the card holds can be read and found.
    h('div', { class: 'land-more', hidden: !openItems.has(c.id) },
      h('p', { class: 'land-question' }, 'סמנו מה כבר נעשה. מה שלא מסומן יופיע לכם כמשימה ביום ההפעלה.'),
      office() && !stationOff(c, now) ? stationRow(x, now) : null,
      h('ul', { class: 'land-items' }, ...x.items.map((i) => h('li', { class: `land-item${p?.done.includes(i.key) && !i.choice ? ' is-proposed' : ''}` },
        checkLine(x, i),
        h('small', { class: 'muted land-item-proc' }, procText(i.proc), p?.done.includes(i.key) && !i.choice ? ' · ההצעה: כבר נעשה' : '',
          i.assumed ? ' · סומן לפי השלב של הלקוח. לא נעשה? מורידים את הווי' : '')))),
      h('button', {
        type: 'button', class: 'btn k-btn-navy land-save', disabled: off, 'data-act': 'finish',
        onclick: () => { openItems.delete(c.id); finish(x, {}, `${clientLabel(c)} נקלט. ${answered(x) ? 'מה שלא סומן' : 'הכול'} יופיע לך כמשימה ביום ההפעלה.`); },
      }, 'שמירה וסיום')));
}

function render() {
  const now = new Date();
  if (viewer?.error) { fill($('land-progress'), h('p', { class: 'muted' }, VIEWER_UNKNOWN)); fill($('land-list')); return; }
  // The owners' line is for the owners only (a staff row with no person): a login with a
  // role that has nothing to take in here is not one of them.
  if (!me && isOwnerView(viewer)) {
    fill($('land-progress'), h('p', {}, 'לבעלים אין פריטים לקלוט. מי סיים לקלוט וההפעלה נמצאים ב״מבט מנהל״. ', h('a', { href: 'owner.html#landing' }, 'למבט מנהל')));
    fill($('land-list'));
    renderEditorOnly(new Set(), now);
    return;
  }
  const list = intakeFor(me, clients, checks, intake.marks, intake.done, now);
  const left = intakeLeft(list);
  const total = list.length;
  if (!total) {
    fill($('land-progress'), h('p', { class: 'land-empty' }, 'אין לקוחות קיימים שמחכים לך. ', backLink()));
    fill($('land-list'));
    renderEditorOnly(new Set(), now);
    return;
  }
  fill($('land-progress'),
    h('p', { class: 'land-count' }, left ? `נשארו ${left} מתוך ${total} לקוחות` : `סיימת: ${total} לקוחות נקלטו`, progressBar(total - left, total, 'לקוחות שנקלטו')),
    left ? null : h('p', { class: 'muted' }, 'לקוח יוצא מקליטה כשכל מי שיש לו בו עבודה סיים לעבור עליו, או כשהבעלים מפעילים. מה שנשאר פתוח יקבל אז מועד חדש, מיום ההפעלה. ',
      backLink()));
  fill($('land-list'), ...list.map((x) => clientCard(x, now)));
  renderEditorOnly(new Set(list.map((x) => x.client.id)), now);
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && (viewer || (LINK && me)) && !busy.size && $('no-access').hidden) load(); });

// The kit (docs/ops.md, section 52): quiet here too, so every square is the navy one.
dress($('app'), [['.land-count', 'inbox', 'navy', 'md'], ['.land-empty', 'check-circle', 'green', 'md'], ['.land-card:not(.is-finished) .land-head h2', 'user', 'navy', 'md'], ['#na-h', 'lock', 'navy']]);

// The link's screen: the person the link stands for, and the link's own reads and writes.
export function startLink(person, src) {
  me = person;
  source = src;
  return load();
}

if (!LINK) mountSession(async (staff) => {
  const [dir, v] = await Promise.all([loadDirectory(), viewerOf(staff.email)]);
  Object.assign(directory, dir);
  viewer = v;
  me = v.me && PEOPLE[v.me] && !PEOPLE[v.me].sales ? v.me : null;
  // The field sales have no client work, and so nothing to take in: not their page.
  if (!v.error && isSales(v.me)) {
    const home = homeLink(v);
    const a = $('na-home');
    a.href = home.href;
    a.textContent = home.label;
    $('land-page').hidden = true;
    $('no-access').hidden = false;
    return;
  }
  await load();
});
