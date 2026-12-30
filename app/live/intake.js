// "אפיון ותוכן" (intake.html?id=<client>): the characterization and the content
// of one client, on the phone (docs/plan/system-plan.md, section 3: Ofir finishing
// a characterization, Lior's 12א, 12 and 13; decisions 12 and 14).
//   #end      "האפיון הסתיים": one tap with the 4 required short fields (the clocks
//             of Ilai, Ofir and Lior start at once; the access goes to the vault)
//   #form     the full form, filled in the meeting (no clock after "האפיון הסתיים",
//             26.10.2026): 11 fields plus the logo link, the brand colors and the
//             materials; a draft stays on the phone meanwhile
//   #focus    Lior's focus call (12א): the 10 topics, saved for the editors
//   #scripts  the scripts link (12), the Zoom time, "בוצע / לא בוצע" (23.11.2026) and the client's
//             approval (13), which is never "not relevant"
// The logic is in characterization.js and briefs.js; the office writes, the database
// stamps who and when (supabase/migrations/20260930160000_intake.sql).
// Whoever makes graphics from the characterization and does not fill these forms
// (Ilai; Nirel on a client she works on: app/intake-ui.js readsChar) gets it here
// read-only, on one screen: what the meeting gave and the client's materials.
// The characterization at any time (the owner, 27.10.2026), for the owners, Irit, Lior and
// Ofir (app/shell-rules.js writesChar), apart from the meeting's form:
//   ?id=<client>&only=char  the same form alone ("אפיון" / "עדכון אפיון" in the card),
//                           saved to the client's characterization and nothing else: no
//                           mark in the protocol, no clock, no task, no ring
//   (no client)             "אפיון חדש": the client picked from a list, searched by words
import { PEOPLE, NETWORKS, shootTypeName, characterizerOf, pagesOwnerOf } from './protocol.js';
import { clientState, blockers, roundsOf, CHAR_ENDED } from './protocol-logic.js';
import {
  loadClient, loadChecks, loadTasks, setCheck, clearCheck, updateClient, addTask, loadDirectory,
  loadAccess, saveAccess, canUseVault, revealAccess, setPasswordGate, GATE_CANCELLED,
} from './protocol-data.js';
import { askVaultCode } from './vault-gate.js';
import {
  $, fill, h, toast, errorText, mountSession, viewerOf, VIEWER_UNKNOWN, directory, who, formatStamp, formatWhen, store,
} from './protocol-ui.js';
import { dress } from '../kit.js';
import { checkMark } from './mark-guards.js';
import {
  accessStatusesFor, MAIN_NETWORKS, networkName, FORM_FIELDS, MATERIALS, MATERIAL_STATES, endedProblems, endedNote, endedChecks,
  endedClientFields, formProblems, isComplete, missingFields, filledCount, missingMaterials, formChecks, missingTask, blockingTask,
  MISSING_TITLE, isBlockingTitle, DRAFT_KEY, readDraft, draftText, draftWins, validUrl, CAMPAIGN_FIELDS, campaignValue, CLIENT_FIELDS,
} from './characterization.js';
import { FOCUS_TOPICS, MUST, MUST_NOT, briefChecks, emptyTopics, roundKey, NOT_RAISED, SUMMARY, BRIEF_KEYS } from './briefs.js';
import { loadCharacterization, saveCharacterization, loadBriefs, saveBrief, missingTable } from './intake-data.js';
// The client's logins form (6.10.2026): what the client already sent is not asked again.
import { loadAccessStatusForWork } from './office-data.js';
import { byClient, accessStatusLabel } from '../access-logic.js';
import { googleCalendarUrl } from '../calendar.js';
import { inputValueIL, fromInputIL } from '../tz.js';
// The materials themselves (logo, photos, videos) go into the client's files from the phone.
import { mountClientFiles, fileCount } from './files-ui.js';
import { readsChar, charDocHref } from './intake-ui.js';
import { writesChar, MEETING_PEOPLE } from './shell-rules.js';
import { searchClients } from '../client-search.js';
import { loadCharacterizations } from './intake-data.js';
import { supabase } from './supa.js';
// "מסמך אפיון" (8.11.2026): the whole characterization as one document to copy and download.
import { charDoc, docText, docWordHtml, docFileName, EMPTY } from './char-doc.js';

const params = new URLSearchParams(location.search);
const id = params.get('id');
// The form alone, at any time, with no clock (27.10.2026).
const charOnly = !!id && params.get('only') === 'char';
// The characterization as a document (8.11.2026): ?id=<client>&doc=1.
const docMode = !!id && params.get('doc') === '1';
const SECTIONS = [
  ['end', 'סיום אפיון'], ['form', 'טופס אפיון'], ['focus', 'דגשים לקוח'], ['scripts', 'תסריטים וזום'],
];
let client = null;
let checks = {};
let tasks = [];
let access = [];
let accessStatus = [];       // the status of each login (access_work_statuses): never a user name
let vaultOk = false;
let charRow = null;          // public.characterizations (null: not saved yet)
let charError = null;        // the table is missing, or could not be read
let briefs = [];             // public.content_briefs of this client
let me = null;
let myEmail = '';
let scope = 'office';
let section = 'end';
let round = Math.max(1, Number(params.get('round')) || 1); // a shoot round's focus call and scripts
let busy = false;
// What is being typed, kept across renders.
let endV = null;
let formV = null;
let formDraftAt = null;      // a draft restored from the phone (its time)
let briefV = null;
let briefDraftAt = null;
let formErrors = {};         // what the last save found wrong in the form
let vaultV = null;           // the vault rows in the form: typed logins, never in the phone's draft
let scV = null;              // the scripts link, the Zoom time and its recording, as typed
let saveTimer = null;
let readMode = false;        // the read-only view (no tabs, nothing to save)

const clean = (v) => String(v ?? '').trim();
// The scripts page (scripts.html) is Lior's and the owner's (others by a grant there).
const writesScripts = () => me === null || me === 'lior' || me === 'omer'; // Omer since 9.12.2026
const scriptsHref = () => `scripts.html?id=${encodeURIComponent(id)}${round > 1 ? `&round=${round}` : ''}`;
const fromScripts = params.get('from') === 'scripts';
const pre = () => (round > 1 ? `r${round}.` : '');
const key = (k) => `${pre()}${k}`;
const isDone = (k) => checks[k]?.state === 'done';
const stateNow = () => clientState(client, checks, new Date());
// A process of the chosen shoot round (the characterization's are the client's own).
const procState = (pid, base = false) => stateNow().states.find((s) => s.proc.id === (round > 1 && !base ? `r${round}-${pid}` : pid)) || null;
const briefRow = () => briefs.find((b) => b.round === round) || null;
// "עד מחר 12:00", or, once it passed, "באיחור: היעד היה אתמול".
const dueWords = (s) => (!s?.dueAt ? null : s.status === 'overdue' ? `באיחור: היעד היה ${formatWhen(s.dueAt)}` : `עד ${formatWhen(s.dueAt)}`);

// ── Loading ───────────────────────────────
async function load() {
  if (!id) { $('state').textContent = 'לא נבחר לקוח.'; return; }
  $('state').textContent = client ? '' : 'טוען…';
  try {
    const [c, ch, t] = await Promise.all([loadClient(id), loadChecks(id), loadTasks({ clientId: id })]);
    if (!c) { $('state').textContent = 'הלקוח לא נמצא, או שאין לך גישה אליו.'; $('app').hidden = true; return; }
    client = c;
    checks = ch[id] || {};
    tasks = t;
  } catch (err) {
    $('state').textContent = errorText(err);
    return;
  }
  vaultOk = await canUseVault(id).catch(() => false);
  [access, charRow, briefs, accessStatus] = await Promise.all([
    vaultOk ? loadAccess(id).catch(() => []) : [],
    loadCharacterization(id).then((r) => { charError = null; return r; }).catch((err) => { charError = err; return null; }),
    loadBriefs(id).catch(() => []),
    // What the vault already holds for each network, statuses only (no vault flag
    // needed): what the client filled in the logins form is not asked again.
    scope === 'office' ? loadAccessStatusForWork([id]).then((rows) => (Array.isArray(rows) ? rows : [])).catch(() => []) : [],
  ]);
  $('state').textContent = '';
  document.title = `${client.name} · אפיון ותוכן · astrateg`;
  $('back').href = fromScripts ? scriptsHref() : `client.html?id=${encodeURIComponent(id)}`;
  $('back').textContent = fromScripts ? `→ לכתיבת התסריטים של ${client.name}` : `→ לכרטיס של ${client.name}`;
  if (!roundsOf(client).some((r) => r.n === round)) round = 1;
  if (!formV) initForm();
  if (!briefV) initBrief();
  render();
}

// ── Frame ─────────────────────────────────
function render(focusId = null) {
  renderHead();
  renderTabs();
  const body = $('ik-body');
  const view = charOnly ? renderForm : { end: renderEnd, form: renderForm, focus: renderFocus, scripts: renderScripts }[section];
  fill(body, view());
  if (focusId) document.getElementById(focusId)?.focus();
}

function renderHead() {
  const c = client;
  const charBy = PEOPLE[characterizerOf(c)]?.name;
  fill($('ik-head'),
    h('div', { class: 'kicker' }, 'אפיון ותוכן'),
    h('h1', {}, c.name),
    h('p', { class: 'muted' }, [c.business, c.char_at ? `אפיון ${formatStamp(c.char_at)}${charBy ? ` · ${charBy}` : ''}` : null,
      shootTypeName(c) || null].filter(Boolean).join(' · ')),
    roundsOf(c).length && (section === 'focus' || section === 'scripts') ? h('label', { class: 'ik-round' }, h('span', {}, 'סבב צילום:'),
      h('select', { class: 'input', id: 'ik-round', onchange: (e) => { round = Number(e.currentTarget.value); briefV = null; initBrief(); render('ik-round'); } },
        h('option', { value: '1', selected: round === 1 }, 'הצילום הראשון'),
        ...roundsOf(c).map((r) => h('option', { value: String(r.n), selected: round === r.n }, `סבב ${r.n}`)))) : null);
}

// Shiel (MEETING_PEOPLE) is not the office: the meeting's end and its form only.
let meetingOnly = false;
const shownSections = () => (meetingOnly ? SECTIONS.filter(([k]) => k === 'end' || k === 'form') : SECTIONS);

function renderTabs() {
  $('ik-tabs').hidden = charOnly;
  if (charOnly) { fill($('ik-tabs')); return; }
  fill($('ik-tabs'), h('ul', {}, ...shownSections().map(([k, label]) => h('li', {},
    h('a', { href: `#${k}`, class: `ik-tab${k === section ? ' is-on' : ''}`, 'aria-current': k === section ? 'page' : null, id: `tab-${k}` }, label)))));
}

function setSection(k, focusId = null) {
  if (!shownSections().some(([x]) => x === k)) k = 'end';
  section = k;
  if (location.hash !== `#${k}`) history.replaceState(null, '', `#${k}`);
  render(focusId);
  if (!focusId) window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', () => { if (!readMode && !charOnly) setSection(location.hash.slice(1) || 'end', `tab-${location.hash.slice(1) || 'end'}`); });

// ── Small builders ────────────────────────
function field({ fid, label, hint = null, error = null, control, cls = '' }) {
  const hintId = hint ? `${fid}-hint` : null;
  const errId = `${fid}-err`;
  control.setAttribute('id', fid);
  if (error) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
  const describedBy = [hintId, error ? errId : null].filter(Boolean).join(' ');
  if (describedBy) control.setAttribute('aria-describedby', describedBy);
  return h('div', { class: `field ik-field ${cls}`.trim() },
    h('label', { for: fid }, label),
    control,
    hint ? h('p', { class: 'hint', id: hintId }, hint) : null,
    h('p', { class: 'err', id: errId, hidden: !error }, error || ''));
}
// Textareas grow with what is typed (or dictated), so nothing hides behind a scrollbar.
const grow = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
function textArea(value, onInput, rows = 3) {
  const el = h('textarea', { class: 'input ik-text', rows: String(rows), lang: 'he', dir: 'auto', spellcheck: 'true', autocomplete: 'off', maxlength: '3000' });
  el.value = value || '';
  el.addEventListener('input', () => { grow(el); onInput(el.value); });
  requestAnimationFrame(() => grow(el));
  return el;
}
function textInput(value, onInput, attrs = {}) {
  const el = h('input', { class: 'input', autocomplete: 'off', ...attrs });
  el.value = value || '';
  el.addEventListener('input', () => onInput(el.value));
  return el;
}
function radios(name, options, value, onChange, legend, { error = null, describe = null } = {}) {
  const lid = `${name}-legend`;
  return h('fieldset', { class: `ik-seg${error ? ' is-invalid' : ''}`, 'aria-describedby': [describe, error ? `${name}-err` : null].filter(Boolean).join(' ') || null },
    h('legend', { id: lid }, legend),
    h('div', { class: 'ik-seg-opts' }, ...options.map(([v, label]) => h('label', { class: 'ik-opt' },
      h('input', { type: 'radio', name, value: v, checked: value === v, id: `${name}-${v || 'none'}`, onchange: () => onChange(v) }),
      h('span', {}, label)))),
    h('p', { class: 'err', id: `${name}-err`, hidden: !error }, error || ''));
}
async function saveChecks(list) {
  for (const w of list) {
    checks[w.key] = await setCheck(id, w.key, w.state, w.note ?? null);
  }
}
function showProblems(problems, order, prefix) {
  for (const k of order) {
    const el = document.getElementById(`${prefix}${k}-err`);
    if (el) { el.textContent = problems[k] || ''; el.hidden = !problems[k]; }
    const ctl = document.getElementById(`${prefix}${k}`);
    if (ctl && ctl.tagName !== 'FIELDSET') { if (problems[k]) ctl.setAttribute('aria-invalid', 'true'); else ctl.removeAttribute('aria-invalid'); }
  }
  const first = order.find((k) => problems[k]);
  if (first) (document.getElementById(`${prefix}${first}`) || document.querySelector(`[name="${prefix}${first}"]`))?.focus();
}

// ── #end: "האפיון הסתיים" ────────────────────
function initEnd() {
  const inVault = new Map(access.map((a) => [a.network, a]));
  // The status each network has now ('other' rows are platforms by name: not here).
  const known = new Map(accessStatus.filter((a) => a.network !== 'other').map((a) => [a.network, a]));
  const nets = [...new Set([...MAIN_NETWORKS, ...access.map((a) => a.network), ...known.keys()])].filter((n) => n !== 'other' || inVault.has(n));
  endV = {
    address: client.address || charRow?.fields?.address || '',
    phone: charRow?.fields?.phone || '',
    has_logo: client.has_logo === true || client.has_logo === false ? client.has_logo : null,
    // `fromClient`: the status the client's own form gave this network, still as the
    // client left it. Such a network is shown as received and asked only on "לשנות".
    // `inVault` (8.11.2026): the status the office already gave it in the vault. The same: shown
    // as there, counted, and asked only on "לשנות".
    nets: Object.fromEntries(nets.map((n) => [n, {
      status: '', username: '', password: '', existing: inVault.get(n) || null,
      known: known.get(n)?.status || null, fromClient: byClient(known.get(n)) ? known.get(n).status : null,
      inVault: known.get(n) && !byClient(known.get(n)) ? known.get(n).status : null, open: false,
    }])),
  };
}
const endValue = () => ({
  address: endV.address, phone: endV.phone, has_logo: endV.has_logo,
  networks: Object.entries(endV.nets).map(([network, n]) => ({ network, status: n.status || null, username: n.username, password: n.password, existing: n.existing, fromClient: n.fromClient, inVault: n.inVault })),
});

function renderEnd() {
  const ended = checks[CHAR_ENDED];
  if (ended?.state === 'done') {
    const p4 = procState('p04', true);
    const mins = (Date.now() - new Date(ended.at)) / 6e4;
    return h('section', { class: 'ik-card ik-done', 'aria-labelledby': 'end-h' },
      h('h2', { id: 'end-h', tabindex: '-1' }, 'האפיון הסתיים'),
      h('p', {}, `סומן ${formatStamp(ended.at)} · ${who(ended.by_email)}`),
      // The accesses and the pages are Ofir's since 28.10.2026 (the owner).
      h('p', {}, 'השעונים התחילו: עילאי (9 גרפיקות וגאנט), אופיר (גישות, סידור העמודים ו־Highlights) וליאור (Meta).'),
      ended.note ? h('p', { class: 'muted' }, ended.note.replace(/^האפיון הסתיים · /, '')) : null,
      p4?.complete ? h('p', { class: 'ok-line' }, 'טופס האפיון המלא נשמר.')
        : h('a', { class: 'btn btn-primary ik-big', href: '#form', id: 'to-form' }, `לטופס המלא${p4?.dueAt ? ` · ${dueWords(p4)}` : ''}`),
      mins < 10 && !p4?.complete ? h('button', { type: 'button', class: 'btn-text', id: 'end-undo', onclick: undoEnded }, 'סימנתי בטעות: ביטול') : null);
  }
  if (!endV) initEnd();
  const problems = endV.problems || {};
  const netRow = (n) => {
    const v = endV.nets[n];
    const name = `end-net-${n}`;
    const showLogin = vaultOk && (v.status === 'ok' || v.status === 'broken');
    // The client already filled this network in the logins form: its status only
    // (never the login), and nothing to ask unless Ofir chooses to change it.
    if ((v.fromClient || v.inVault) && !v.open) {
      return h('div', { class: 'ik-net ik-net-got', id: `${name}-got` },
        h('p', { class: 'ik-got' }, h('strong', {}, networkName(n)), h('span', { class: 'tag' }, v.fromClient ? `הלקוח כבר מילא: ${accessStatusLabel(v.fromClient)}` : `כבר בכספת: ${accessStatusLabel(v.inVault)}`)),
        h('button', { type: 'button', class: 'btn-text', id: `${name}-change`, onclick: () => { v.open = true; renderEndKeep(`${name}-none`); } },
          'לשנות', h('span', { class: 'sr-only' }, ` את ${networkName(n)}`)));
    }
    return h('div', { class: 'ik-net' },
      radios(name, [['', v.fromClient || v.inVault ? 'בלי שינוי' : 'לא נבדק'], ...accessStatusesFor(n)], v.status || '', (s) => { v.status = s; renderEndKeep(`${name}-${s || 'none'}`); },
        [networkName(n), v.fromClient ? h('span', { class: 'tag' }, `מהלקוח: ${accessStatusLabel(v.fromClient)}`)
          : v.existing || v.known ? h('span', { class: 'tag' }, v.known ? `כבר בכספת: ${accessStatusLabel(v.known)}` : 'כבר בכספת') : null]),
      showLogin ? h('div', { class: 'ik-login' },
        field({ fid: `${name}-user`, label: 'שם משתמש', control: textInput(v.username || v.existing?.username || '', (x) => { v.username = x; }, { dir: 'ltr', autocapitalize: 'off', spellcheck: 'false' }) }),
        field({ fid: `${name}-pass`, label: v.existing?.has_secret ? 'סיסמה חדשה (לא חובה)' : 'סיסמה', control: textInput(v.password, (x) => { v.password = x; }, { type: 'password', dir: 'ltr', autocomplete: 'new-password' }) })) : null);
  };
  const others = NETWORKS.map(([k]) => k).filter((k) => !endV.nets[k]);
  return h('form', { class: 'ik-card', id: 'end-form', novalidate: true, 'aria-labelledby': 'end-h', onsubmit: (e) => { e.preventDefault(); submitEnd(); } },
    h('h2', { id: 'end-h' }, 'האפיון הסתיים'),
    h('p', { class: 'muted' }, 'ארבעה פרטים קצרים, ומיד מתחילים השעונים של עילאי, אופיר וליאור. את שאר הטופס ממלאים עד שעה אחרי זה.'),
    field({ fid: 'end-address', label: 'כתובת העסק', error: problems.address, control: textInput(endV.address, (x) => { endV.address = x; }, { enterkeyhint: 'next' }) }),
    field({ fid: 'end-phone', label: 'טלפון העסק', hint: 'המספר שיופיע בסגיר של הסרטונים. לא הטלפון הפרטי של הלקוח.', error: problems.phone,
      control: textInput(endV.phone, (x) => { endV.phone = x; }, { type: 'tel', inputmode: 'tel', dir: 'ltr', enterkeyhint: 'next' }) }),
    radios('end-has_logo', [['yes', 'יש לוגו'], ['no', 'אין לוגו (עילאי מכין)']], endV.has_logo === true ? 'yes' : endV.has_logo === false ? 'no' : null,
      (v) => { endV.has_logo = v === 'yes'; }, 'יש ללקוח לוגו?', { error: problems.has_logo }),
    h('fieldset', { class: `ik-nets${problems.networks ? ' is-invalid' : ''}`, 'aria-describedby': 'end-networks-hint end-networks-err' },
      h('legend', { id: 'end-networks' }, 'גישה לכל רשת'),
      h('p', { class: 'hint', id: 'end-networks-hint' }, vaultOk
        ? 'כל רשת עם הסטטוס שלה. הגישות נכנסות ישר לכספת, מוצפנות.'
        : 'אין לך הרשאה לכספת: הסטטוסים נשמרים, ועירית מכניסה את הגישות עצמן.'),
      Object.values(endV.nets).some((v) => v.fromClient || v.inVault) ? h('p', { class: 'hint', id: 'end-networks-client' },
        Object.values(endV.nets).some((v) => v.fromClient) ? 'מה שהלקוח כבר מילא בטופס פרטי הכניסה מסומן כאן, ואין צורך לבקש אותו שוב. משלימים רק את מה שחסר.'
          : 'מה שכבר בכספת מסומן כאן, ואין צורך לסמן אותו שוב. משלימים רק את מה שחסר.') : null,
      ...Object.keys(endV.nets).map(netRow),
      others.length ? h('label', { class: 'ik-more' }, h('span', {}, 'עוד רשת:'),
        h('select', { class: 'input', id: 'end-more', onchange: (e) => { const k = e.currentTarget.value; if (!k) return; endV.nets[k] = { status: '', username: '', password: '', existing: null }; renderEndKeep(`end-net-${k}-none`); } },
          h('option', { value: '' }, 'בחירה…'), ...others.map((k) => h('option', { value: k }, networkName(k))))) : null,
      h('p', { class: 'err', id: 'end-networks-err', hidden: !problems.networks }, problems.networks || '')),
    h('div', { class: 'ik-actions' },
      h('button', { type: 'submit', class: 'btn btn-primary ik-big', id: 'end-submit', disabled: busy }, busy ? 'שומר…' : 'האפיון הסתיים')));
}
function renderEndKeep(focusId) { render(focusId); }

async function submitEnd() {
  if (busy) return;
  const v = endValue();
  const problems = endedProblems(v);
  endV.problems = problems;
  if (Object.keys(problems).length) {
    render();
    const first = ['address', 'phone', 'has_logo', 'networks'].find((k) => problems[k]);
    const target = first === 'has_logo' ? document.querySelector('input[name="end-has_logo"]') : first === 'networks' ? document.querySelector('.ik-net input') : $(`end-${first}`);
    target?.focus();
    toast('חסרים פרטים. הם מסומנים בטופס.');
    return;
  }
  busy = true;
  render();
  const failed = [];
  // 1. The mark itself: the clocks start now.
  try {
    checks[CHAR_ENDED] = await setCheck(id, CHAR_ENDED, 'done', endedNote(v));
  } catch (err) {
    busy = false;
    render();
    toast(`לא נשמר. ${errorText(err)}`);
    return;
  }
  // 2. The client's address and logo; 3. the characterization's first fields.
  try { client = await updateClient(id, endedClientFields(v)); } catch { failed.push('הכתובת והלוגו בכרטיס'); }
  try {
    charRow = await saveCharacterization(id, { ...(charRow?.fields || {}), address: clean(v.address), phone: clean(v.phone), has_logo: v.has_logo,
      networks: v.networks.filter((n) => n.status).map(({ network, status }) => ({ network, status })) }, !!charRow?.completed_at);
  } catch (err) { if (!missingTable(err)) failed.push('פרטי האפיון'); }
  // 4. The vault, each network with its own status.
  let inVault = vaultOk;
  if (vaultOk) {
    for (const n of v.networks.filter((x) => x.status)) {
      const ex = n.existing;
      try {
        await saveAccess(id, { id: ex?.id || null, network: n.network, label: ex?.label || null, username: clean(n.username) || ex?.username || null, password: n.password || null, status: n.status, note: ex?.note || null });
      } catch { inVault = false; failed.push(`הגישה ל־${networkName(n.network)}`); }
    }
    access = await loadAccess(id).catch(() => access);
  }
  // 5. Process 5: the access was received (and is in the vault); no logo.
  try { await saveChecks(endedChecks(v, { inVault }).filter((w) => !checks[w.key])); } catch { failed.push('הסימון בתהליך 5'); }
  for (const n of Object.values(endV.nets)) n.password = '';
  busy = false;
  formV = null;
  initForm();
  if (failed.length) toast(`האפיון סומן והשעונים התחילו, אבל לא נשמרו: ${failed.join(', ')}. לנסות שוב מהכרטיס.`);
  else toast('האפיון הסתיים. השעונים של עילאי, אופיר וליאור התחילו.');
  setSection('form', firstEmptyId());
}

async function undoEnded() {
  if (!confirm('לבטל את הסימון "האפיון הסתיים"? השעונים של עילאי, אופיר וליאור ייעצרו.')) return;
  try {
    await clearCheck(id, CHAR_ENDED);
    delete checks[CHAR_ENDED];
    endV = null;
    render('end-address');
    toast('הסימון בוטל.');
  } catch (err) { toast(errorText(err)); }
}

// ── #form: the full characterization ─────
function initForm() {
  const saved = charRow?.fields || {};
  const raw = store.get(DRAFT_KEY(id));
  const draft = readDraft(raw);
  formV = { materials: {}, ...saved, materials: { ...(saved.materials || {}) } };
  formDraftAt = null;
  if (draftWins(draft, charRow)) {
    formV = { ...formV, ...draft.fields, materials: { ...formV.materials, ...(draft.fields.materials || {}) } };
    formDraftAt = draft.at;
  }
  if (!clean(formV.address) && client.address) formV.address = client.address;
}
function writeDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    store.set(DRAFT_KEY(id), draftText(formV));
    const s = document.getElementById('form-draft');
    if (s) s.textContent = `טיוטה נשמרה בטלפון · ${formatStamp(new Date())}`;
  }, 400);
}
const firstEmptyId = () => { const m = missingFields(formV || {})[0]; return m ? `form-${m.key}` : 'form-logo_url'; };
function progressText() {
  const n = filledCount(formV);
  return n === FORM_FIELDS.length ? 'כל 11 השדות מולאו.' : `מולאו ${n} מתוך ${FORM_FIELDS.length} שדות.`;
}
// The client's materials, uploaded from the phone at the meeting (the camera roll or
// the camera) into the client's files. A photo or a video marks that material as
// received in the form (saved with the form, as a tap on "התקבל" would be).
function filesSlot() {
  const slot = h('div', { class: 'ik-files' });
  mountClientFiles(slot, {
    client, me, myEmail, toast, only: 'materials', compact: true,
    onUploaded: (kind) => {
      const mat = kind === 'image' ? 'photos' : kind === 'video_existing' ? 'videos' : null;
      if (!mat || formV.materials?.[mat] === 'got') return;
      formV.materials = { ...formV.materials, [mat]: 'got' };
      writeDraft();
      render();
    },
  });
  return slot;
}

function renderForm() {
  const ended = isDone(CHAR_ENDED);
  const p4 = procState('p04', true);
  const problems = formErrors;
  const onField = (k) => (x) => {
    formV[k] = x;
    writeDraft();
    // A field's error goes while it is being corrected (it is checked again on saving).
    if (formErrors[k]) {
      delete formErrors[k];
      const e = document.getElementById(`form-${k}-err`);
      if (e) { e.hidden = true; e.textContent = ''; }
      document.getElementById(`form-${k}`)?.removeAttribute('aria-invalid');
    }
    const p = document.getElementById('form-progress');
    if (p && p.textContent !== progressText()) p.textContent = progressText(); // announced only when it changes
    const btn = document.getElementById('form-save');
    if (btn && !busy) btn.textContent = saveLabel();
  };
  const hasLogo = client.has_logo !== false;
  return h('form', { class: 'ik-card', id: 'form-form', novalidate: true, 'aria-labelledby': 'form-h', onsubmit: (e) => { e.preventDefault(); if (charOnly) submitCharOnly(); else submitForm(); } },
    h('h2', { id: 'form-h' }, charOnly ? (charRow ? 'עדכון אפיון' : 'אפיון') : 'טופס האפיון'),
    ended || charOnly ? null : h('p', { class: 'ik-note' }, 'עוד לא סומן "האפיון הסתיים". ', h('a', { href: '#end' }, 'קודם ארבעת הפרטים הקצרים'), ', כדי שהשעונים של כולם יתחילו.'),
    charOnly ? h('p', { class: 'muted', id: 'form-only' }, `${charRow?.at ? `עודכן לאחרונה ${formatStamp(charRow.at)}${charRow.by_email ? ` · ${who(charRow.by_email)}` : ''}. ` : ''}אפשר למלא ולעדכן בכל זמן, לפני הפגישה, אחריה או בלעדיה. נשמר בתיק הלקוח, בלי שעונים ובלי סימונים בפרוטוקול.`)
      : h('p', { class: 'muted' }, p4?.complete ? `נשמר במלואו${charRow?.completed_at ? ` ${formatStamp(charRow.completed_at)}` : ''}. אפשר לעדכן.`
        : `${p4?.dueAt && ended ? `${dueWords(p4)}. ` : ''}אפשר להקליד בקול: במקלדת של הטלפון לוחצים על המיקרופון.`),
    formDraftAt ? h('div', { class: 'ik-draft', role: 'status' },
      h('span', {}, `שוחזרה טיוטה מהטלפון מ־${formatStamp(formDraftAt)} שעוד לא נשמרה.`),
      h('button', { type: 'button', class: 'btn-text', id: 'draft-drop', onclick: dropDraft }, 'לבטל את הטיוטה')) : null,
    charRow ? h('p', { class: 'doc-go' }, h('a', { class: 'btn btn-sm', id: 'form-doc', href: charDocHref(id) }, 'מסמך האפיון'), h('span', { class: 'hint' }, ' להעתקה ולהורדה של כל מה שנשמר')) : null,
    h('p', { class: 'ik-progress', id: 'form-progress', 'aria-live': 'polite' }, progressText()),
    clientGroup(onField, problems),
    vaultGroup(),
    ...FORM_FIELDS.flatMap((f) => [field({
      fid: `form-${f.key}`, label: f.label, hint: f.hint || null, error: problems[f.key],
      control: f.short ? textInput(formV[f.key], onField(f.key), f.tel ? { type: 'tel', inputmode: 'tel', dir: 'ltr' } : {}) : textArea(formV[f.key], onField(f.key)),
    }), f.key === 'campaigns' ? campaignGroup(onField) : null]),
    h('fieldset', { class: 'ik-group' },
      h('legend', {}, 'מיתוג וחומרים'),
      hasLogo ? field({ fid: 'form-logo_url', label: 'קישור ללוגו', hint: 'קישור לקובץ, בלי סיסמה בקישור. אפשר במקום זה להעלות את הקובץ עצמו למטה.', error: problems.logo_url,
        control: textInput(formV.logo_url, onField('logo_url'), { type: 'url', inputmode: 'url', dir: 'ltr' }) }) : h('p', { class: 'muted' }, 'אין ללקוח לוגו: עילאי מכין לוגו חדש.'),
      field({ fid: 'form-colors', label: 'צבעי המותג', control: textInput(formV.colors, onField('colors')) }),
      ...MATERIALS.map((m) => radios(`form-mat-${m.key}`, MATERIAL_STATES, formV.materials?.[m.key] || null,
        (v) => { formV.materials = { ...formV.materials, [m.key]: v }; writeDraft(); }, m.label)),
      filesSlot()),
    // Apart from the meeting (27.10.2026) nothing rings: no "missing today" question.
    charOnly ? null : h('fieldset', { class: 'ik-group' },
      h('legend', {}, 'חסר משהו לעבודה היום?'),
      h('label', { class: 'ik-check' },
        h('input', { type: 'checkbox', id: 'form-blocking', checked: !!formV.blocking, onchange: (e) => { formV.blocking = e.currentTarget.checked; writeDraft(); render('form-blocking'); } }),
        h('span', {}, 'כן, חסר מידע או חומר לעבודה היום (ליאור יקבל הודעה מיד)')),
      formV.blocking ? field({ fid: 'form-blocking_what', label: 'מה חסר ולמי', control: textInput(formV.blocking_what, onField('blocking_what')) }) : null),
    h('div', { class: 'ik-actions ik-sticky' },
      h('span', { class: 'hint', id: 'form-draft', 'aria-live': 'off' }),
      h('button', { type: 'submit', class: 'btn btn-primary ik-big', id: 'form-save', disabled: busy }, busy ? 'שומר…' : saveLabel())));
}
// "כספת: גישות לרשתות" (the owner, 23.12.2026): the client's vault inside the form. A row for
// each main network and each one already in the vault; what is typed is saved to the vault
// (access_save, encrypted, logged) with the form's "שמירה", and never goes into the phone's
// draft or into the characterization. An empty password keeps the one in the vault.
function initVault() {
  const ex = new Map(access.filter((a) => a.network !== 'other').map((a) => [a.network, a]));
  const nets = [...new Set([...MAIN_NETWORKS, ...ex.keys()])];
  vaultV = { rows: nets.map(vaultRow), err: {} };
  function vaultRow(n) { const e = ex.get(n) || null; return { network: n, existing: e, username: e?.username || '', password: '', status: startStatus(e) }; }
}
// "מצב הגישה" as in the card (the owner, 23.12.2026): תקינה, שויך, לא עובדת, אין רשת.
// A login that came from the client's form ('new') starts with no choice.
const VAULT_STATES = ['ok', 'linked', 'broken', 'missing'];
const startStatus = (e) => (e && VAULT_STATES.includes(e.status) ? e.status : '');
const noLogin = (st) => st === 'linked' || st === 'missing';
const vaultChanged = (r) => !!r.password || r.status !== startStatus(r.existing) || (!noLogin(r.status) && clean(r.username) !== clean(r.existing?.username || ''));
function vaultProblems() {
  const out = {};
  for (const r of vaultV?.rows || []) {
    if (!vaultChanged(r) || noLogin(r.status)) continue;
    if (r.status === 'ok' && !clean(r.username)) out[r.network] = 'לגישה תקינה צריך שם משתמש.';
    else if (!clean(r.username) && r.password) out[r.network] = 'צריך גם שם משתמש.';
  }
  return out;
}
async function saveVault() {
  if (!vaultOk || !vaultV) return { saved: 0, failed: [] };
  const failed = [];
  let saved = 0;
  let opened = 0;
  for (const r of vaultV.rows.filter(vaultChanged)) {
    if (!r.status && !clean(r.username) && !r.existing) continue;
    const ex = r.existing;
    const status = r.status || (ex ? ex.status || 'ok' : 'ok');
    const bare = noLogin(status);
    try {
      await saveAccess(id, { id: ex?.id || null, network: r.network, label: ex?.label || null, username: bare ? null : clean(r.username), password: bare ? null : r.password || null,
        status, note: ex?.note || null });
      saved += 1;
    } catch { failed.push(`הגישה ל־${networkName(r.network)}`); continue; }
    // As the card does (its box is ticked by default): a login that does not work goes to
    // Lior, a network to open to whoever sets the pages up.
    if ((status === 'broken' || status === 'missing') && ex?.status !== status) {
      const net = networkName(r.network);
      try {
        tasks.push(await addTask(status === 'broken'
          ? { client_id: id, title: `לשחזר עם הלקוח את הגישה ל־${net} ולהכניס לכספת`, owner: 'lior', urgent: true }
          : { client_id: id, title: `לפתוח ללקוח ${net} ולהכניס את הגישה לכספת`, owner: pagesOwnerOf(client), urgent: true }));
        opened += 1;
      } catch { failed.push(`המשימה ל־${net}`); }
    }
  }
  if (saved) access = await loadAccess(id).catch(() => access);
  initVault();
  return { saved, failed, opened };
}
setPasswordGate(askVaultCode);
async function showVaultPassword(r) {
  const box = document.getElementById(`vault-${r.network}-shown`);
  try {
    const pw = await revealAccess(r.existing.id);
    if (box) { box.hidden = false; box.textContent = pw || '—'; }
    setTimeout(() => { const b = document.getElementById(`vault-${r.network}-shown`); if (b) { b.textContent = ''; b.hidden = true; } }, 30e3);
  } catch (err) {
    if (err?.message === GATE_CANCELLED) return;
    toast(`לא ניתן להציג את הסיסמה. ${errorText(err)}`);
  }
}
window.addEventListener('pagehide', () => { for (const r of vaultV?.rows || []) r.password = ''; for (const b of document.querySelectorAll('.ik-vault-shown')) { b.textContent = ''; b.hidden = true; } });
function vaultGroup() {
  if (!vaultOk) return h('fieldset', { class: 'ik-group', id: 'form-vault' }, h('legend', {}, 'כספת: גישות לרשתות'), h('p', { class: 'hint', id: 'ik-vault-no' }, 'אין לך גישה לכספת. בעל המשרד מפעיל אותה בעמוד הצוות.'));
  if (!vaultV) initVault();
  const errs = vaultV.err || {};
  const row = (r) => {
    const fid = `vault-${r.network}`;
    const has = !!r.existing;
    return h('div', { class: 'ik-vrow', id: `${fid}-row` },
      h('div', { class: 'ik-vhead' }, h('strong', {}, networkName(r.network)),
        has ? h('span', { class: 'tag' }, 'כבר בכספת') : null,
        has && r.existing.has_secret ? h('button', { type: 'button', class: 'btn-text', id: `${fid}-show`, onclick: () => showVaultPassword(r) }, 'הצגת סיסמה') : null,
        h('span', { class: 'num ik-vault-shown', dir: 'ltr', id: `${fid}-shown`, hidden: true })),
      radios(`${fid}-st`, accessStatusesFor(r.network), r.status, (s) => { r.status = s; render(`${fid}-st-${s}`); }, 'מצב הגישה'),
      r.status === 'linked' ? h('p', { class: 'hint', id: `${fid}-linked` }, 'בלי שם משתמש וסיסמה: העמוד משויך לאסטרטג במנהל העסקים.') : null,
      r.status === 'missing' && r.existing?.status !== 'missing' ? h('p', { class: 'hint', id: `${fid}-missing` }, `בשמירה תיפתח משימה ל${PEOPLE[pagesOwnerOf(client)]?.name || 'מבצע האפיון'} לפתוח את הרשת.`) : null,
      r.status === 'broken' && r.existing?.status !== 'broken' ? h('p', { class: 'hint', id: `${fid}-broken` }, 'בשמירה תיפתח משימה לליאור לשחזר את הגישה עם הלקוח.') : null,
      noLogin(r.status) ? null : h('div', { class: 'ik-vfields' },
        field({ fid: `${fid}-user`, label: 'שם משתמש', error: errs[r.network] || null,
          control: textInput(r.username, (x) => { r.username = x; }, { dir: 'ltr', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'next' }) }),
        field({ fid: `${fid}-pass`, label: 'סיסמה', hint: has && r.existing.has_secret ? 'ריק: נשארת הסיסמה שבכספת.' : null,
          control: textInput(r.password, (x) => { r.password = x; }, { type: 'text', dir: 'ltr', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'data-lpignore': 'true', enterkeyhint: 'next' }) })));
  };
  const others = NETWORKS.map(([k]) => k).filter((k) => k !== 'other' && !vaultV.rows.some((r) => r.network === k));
  return h('fieldset', { class: 'ik-group', id: 'form-vault' },
    h('legend', {}, 'כספת: גישות לרשתות'),
    h('p', { class: 'muted' }, 'נשמר בכספת של הלקוח, מוצפן, כשלוחצים על ״שמירה״ למטה. לא נכנס למסמך האפיון.'),
    ...vaultV.rows.map(row),
    others.length ? h('label', { class: 'ik-vmore' }, h('span', {}, 'רשת נוספת:'),
      h('select', { class: 'input', id: 'vault-more', onchange: (e) => { const k = e.currentTarget.value; if (!k) return; vaultV.rows.push({ network: k, existing: null, username: '', password: '', status: '' }); render(`vault-${k}-user`); } },
        h('option', { value: '' }, 'בחירה'), ...others.map((k) => h('option', { value: k }, networkName(k))))) : null);
}
// "פרטי הלקוח" (Irit and the owner, 26.11.2026): at the top, none of them required; what is missing
// in the client's card is filled from them when the form is saved (the database does it).
function clientGroup(onField, problems) {
  return h('fieldset', { class: 'ik-group', id: 'form-client' },
    h('legend', {}, 'פרטי הלקוח'),
    h('p', { class: 'muted' }, 'לא חובה. נכנס לכרטיס הלקוח, רק לשדות שעוד ריקים שם.'),
    ...CLIENT_FIELDS.map((x) => field({
      fid: `form-${x.key}`, label: x.label, hint: x.hint || null, error: problems[x.key],
      control: textInput(formV[x.key], onField(x.key), {
        maxlength: String(x.max), autocomplete: 'off',
        ...(x.tel ? { type: 'tel', inputmode: 'tel', dir: 'ltr' } : x.email ? { type: 'email', inputmode: 'email', dir: 'ltr', autocapitalize: 'off', spellcheck: 'false' } : x.numeric ? { inputmode: 'numeric', dir: 'ltr' } : {}),
      }),
    })));
}
// "קמפיין ממומן" (Ofir, 28.10.2026): five questions under "צרכים לקמפיינים", none of them required.
function campaignGroup(onField) {
  return h('fieldset', { class: 'ik-group', id: 'form-ads' },
    h('legend', {}, 'קמפיין ממומן'),
    h('p', { class: 'muted' }, 'לא חובה, אבל זה מה שאופיר צריך כדי לבנות את הקמפיין.'),
    ...CAMPAIGN_FIELDS.map((x) => (x.choices
      ? h('div', { class: 'ik-field' },
        radios(`form-${x.key}`, x.choices, formV[x.key] || null, (v) => { formV[x.key] = v; writeDraft(); }, x.label, { describe: `form-${x.key}-hint` }),
        h('p', { class: 'hint', id: `form-${x.key}-hint` }, x.hint))
      : field({ fid: `form-${x.key}`, label: x.label, hint: x.hint, control: x.short ? textInput(formV[x.key], onField(x.key)) : textArea(formV[x.key], onField(x.key), 2) }))));
}
function saveLabel() {
  const left = FORM_FIELDS.length - filledCount(formV);
  return left ? `שמירה (חסרים ${left} שדות)` : charOnly ? 'שמירת האפיון' : 'שמירת טופס האפיון';
}
function dropDraft() {
  store.set(DRAFT_KEY(id), '');
  initForm();
  render('form-h');
  toast('הטיוטה בוטלה. מוצג מה שנשמר.');
}

const vaultNotes = (v) => [v.saved ? `${v.saved === 1 ? 'גישה אחת נשמרה' : `${v.saved} גישות נשמרו`} בכספת` : null, v.opened ? (v.opened === 1 ? 'נפתחה משימה אחת על גישה' : `נפתחו ${v.opened} משימות על גישות`) : null, v.failed.length ? `לא נשמרו בכספת: ${v.failed.join(', ')}` : null].filter(Boolean);
async function submitForm() {
  if (busy) return;
  const f = { ...formV };
  const problems = formProblems(f);
  formErrors = problems;
  if (Object.keys(problems).length) { render(); showProblems(problems, ['contact_phone', 'email', 'company_id', 'phone', 'logo_url'], 'form-'); return; }
  if (vaultV) {
    vaultV.err = vaultProblems();
    const bad = Object.keys(vaultV.err)[0];
    if (bad) { render(`vault-${bad}-user`); toast(`בכספת: ${vaultV.err[bad]}`); return; }
  }
  const complete = isComplete(f);
  busy = true;
  render();
  const vault = await saveVault();
  try {
    charRow = await saveCharacterization(id, f, complete);
  } catch (err) {
    busy = false;
    render();
    toast([missingTable(err) ? 'טבלת האפיון עוד לא הוקמה במסד הנתונים. הטיוטה נשמרת בטלפון.' : `לא נשמר. ${errorText(err)} הטיוטה נשמרת בטלפון.`, ...vaultNotes(vault)].join(' · '));
    return;
  }
  const notes = [];
  // A logo uploaded to the client's files counts as received, like a link to it.
  const logoFile = client.has_logo !== false && fileCount(id, 'logo') > 0;
  const want = formChecks(f, checks, { hasLogo: client.has_logo });
  if (logoFile && !want.some((w) => w.key === 'p05.logo') && !['done', 'na'].includes(checks['p05.logo']?.state)) want.push({ key: 'p05.logo', state: 'done', note: null });
  try { await saveChecks(want); } catch (err) { notes.push(`הסימונים בפרוטוקול לא נשמרו (${errorText(err)})`); }
  // Missing material: one task for Irit; blocking today's work: Lior at once.
  const open = (prefix) => tasks.some((t) => !t.done_at && t.title.startsWith(prefix));
  const missing = missingMaterials(f, client.has_logo).filter((m) => !(logoFile && m === 'לוגו'));
  try {
    if (missing.length && !open(MISSING_TITLE)) { tasks.push(await addTask(missingTask(client, missing))); notes.push('נפתחה משימה לעירית להשלים מהלקוח'); }
    if (f.blocking && !tasks.some((t) => !t.done_at && isBlockingTitle(t.title))) { tasks.push(await addTask(blockingTask(client, f.blocking_what, missing))); notes.push('ליאור קיבל הודעה שחסר מידע לעבודה היום'); }
  } catch (err) { notes.push(`המשימה לא נפתחה (${errorText(err)})`); }
  store.set(DRAFT_KEY(id), '');
  formDraftAt = null;
  busy = false;
  render();
  const head = complete ? 'טופס האפיון נשמר במלואו. המעקב של עירית נסגר.' : `נשמר. חסרים עוד ${missingFields(f).length} שדות.`;
  toast([head, ...vaultNotes(vault), ...notes].join(' · '));
  document.getElementById(complete ? 'form-h' : firstEmptyId())?.focus();
}

// The form alone (27.10.2026): saved to the client's characterization, and nothing else
// (no mark, no clock, no task for Irit, no ring for Lior). The meeting's form reads the
// same row, so what is saved here is there too.
async function submitCharOnly() {
  if (busy) return;
  const f = { ...formV };
  const problems = formProblems(f);
  formErrors = problems;
  if (Object.keys(problems).length) { render(); showProblems(problems, ['contact_phone', 'email', 'company_id', 'phone', 'logo_url'], 'form-'); return; }
  if (vaultV) {
    vaultV.err = vaultProblems();
    const bad = Object.keys(vaultV.err)[0];
    if (bad) { render(`vault-${bad}-user`); toast(`בכספת: ${vaultV.err[bad]}`); return; }
  }
  busy = true;
  render();
  const vault = await saveVault();
  try {
    charRow = await saveCharacterization(id, f, isComplete(f));
  } catch (err) {
    busy = false;
    render();
    toast([missingTable(err) ? 'טבלת האפיון עוד לא הוקמה במסד הנתונים. הטיוטה נשמרת בטלפון.' : `לא נשמר. ${errorText(err)} הטיוטה נשמרת בטלפון.`, ...vaultNotes(vault)].join(' · '));
    return;
  }
  store.set(DRAFT_KEY(id), '');
  formDraftAt = null;
  busy = false;
  render();
  const left = missingFields(f).length;
  toast([left ? `האפיון נשמר בתיק הלקוח. חסרים עוד ${left} שדות.` : 'האפיון נשמר בתיק הלקוח.', ...vaultNotes(vault)].join(' · '));
  document.getElementById('form-h')?.focus();
}

// ── "אפיון חדש": the client picked from a list (27.10.2026) ──
// Every word typed, in any order (app/client-search.js); only the list is drawn again while
// typing, so the field keeps its focus and what is being typed.
let pickClients = [];
let pickChars = {};
const PICK_MAX = 40;
async function showPicker() {
  readMode = true;
  document.title = 'אפיון חדש · astrateg';
  $('back').href = 'clients.html#mine';
  $('back').textContent = '→ המשימות שלי';
  $('ik-tabs').hidden = true;
  fill($('ik-tabs'));
  fill($('ik-head'),
    h('div', { class: 'kicker' }, 'אפיון'),
    h('h1', { id: 'pk-h', tabindex: '-1' }, 'אפיון חדש'),
    h('p', { class: 'muted' }, 'בוחרים לקוח וממלאים את טופס האפיון. אפשר בכל זמן, לפני הפגישה, אחריה או בלעדיה, בלי שעונים ובלי סימונים בפרוטוקול.'));
  const search = h('input', { class: 'input', id: 'pk-search', type: 'search', autocomplete: 'off', enterkeyhint: 'search', 'aria-describedby': 'pk-hint pk-count', 'aria-controls': 'pk-list' });
  const list = h('ul', { class: 'pk-list', id: 'pk-list' });
  const count = h('p', { class: 'hint', id: 'pk-count', 'aria-live': 'polite' });
  fill($('ik-body'), h('section', { class: 'ik-card pk-card', 'aria-labelledby': 'pk-sh' },
    h('h2', { id: 'pk-sh' }, 'איזה לקוח?'),
    h('div', { class: 'field ik-field' }, h('label', { for: 'pk-search' }, 'חיפוש לקוח'), search,
      h('p', { class: 'hint', id: 'pk-hint' }, 'שם העסק או שם הלקוח. אפשר כמה מילים, בכל סדר.')),
    count, list));
  $('state').textContent = 'טוען…';
  try {
    const { data, error } = await supabase.from('clients').select('id, name, business').in('status', ['active', 'ending']);
    if (error) throw error;
    pickClients = data || [];
    pickChars = await loadCharacterizations(pickClients.map((c) => c.id));
    $('state').textContent = '';
  } catch (err) {
    $('state').textContent = errorText(err);
    return;
  }
  const draw = () => {
    const found = searchClients(pickClients, search.value);
    const shown = found.slice(0, PICK_MAX);
    fill(list, ...shown.map((c) => h('li', {},
      h('a', { class: 'pk-row', href: `intake.html?id=${encodeURIComponent(c.id)}&only=char`, id: `pk-${c.id}` },
        h('span', { class: 'pk-name' }, c.label),
        h('span', { class: `tag${pickChars[c.id] ? ' pk-has' : ''}` }, pickChars[c.id] ? 'עדכון אפיון' : 'אפיון חדש')))));
    count.textContent = !found.length ? (search.value.trim() ? 'אין לקוח בשם הזה.' : 'אין לקוחות פעילים.')
      : found.length > shown.length ? `${found.length} לקוחות. מוצגים ${shown.length}: אפשר לדייק את החיפוש.` : found.length === 1 ? 'לקוח אחד.' : `${found.length} לקוחות.`;
  };
  search.addEventListener('input', draw);
  draw();
  search.focus({ preventScroll: true });
}

// ── #focus: the focus call (12א) ──────────
function initBrief() {
  const saved = briefRow()?.fields || {};
  const draft = readDraft(store.get(`brief.${id}.${round}`));
  briefV = { ...saved };
  briefDraftAt = null;
  if (draftWins(draft, briefRow())) { briefV = { ...briefV, ...draft.fields }; briefDraftAt = draft.at; }
}
function renderFocus() {
  const s = procState('p12a');
  const cf = charRow?.fields || {};
  const onTopic = (k) => (x) => {
    briefV[k] = x;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.set(`brief.${id}.${round}`, draftText(briefV)), 400);
  };
  const order = [...FOCUS_TOPICS.filter(([k]) => k === MUST || k === MUST_NOT), ...FOCUS_TOPICS.filter(([k]) => k !== MUST && k !== MUST_NOT)];
  const context = FORM_FIELDS.filter((f) => !f.short && clean(cf[f.key]));
  const called = isDone(key('p12a.call'));
  return h('form', { class: 'ik-card', id: 'focus-form', novalidate: true, 'aria-labelledby': 'focus-h', onsubmit: (e) => { e.preventDefault(); submitBrief(false); } },
    h('h2', { id: 'focus-h' }, `סיכום דגשים לקוח · שיחת דגשים (12א)${round > 1 ? ` · סבב ${round}` : ''}`),
    h('p', { class: 'muted' }, [s?.complete ? null : dueWords(s), called ? 'השיחה סומנה כהסתיימה.' : null,
      'התשובות נשמרות בכרטיס הלקוח. העורכים, אופיר (בבקרה) וניראל רואים אותן.'].filter(Boolean).join(' · ')),
    writesScripts() ? h('a', { class: 'btn btn-sm ik-go', id: 'focus-to-scripts', href: scriptsHref() }, 'לכתיבת התסריטים') : null,
    briefDraftAt ? h('p', { class: 'ik-draft', role: 'status' }, `שוחזרה טיוטה מהטלפון מ־${formatStamp(briefDraftAt)}.`) : null,
    context.length ? h('details', { class: 'ik-context' }, h('summary', {}, 'מה נאמר באפיון'),
      h('dl', {}, ...context.flatMap((f) => [h('dt', {}, f.label), h('dd', {}, cf[f.key])]))) : null,
    // During the Zoom (13) too: what the client stressed, in Lior's words, first for the editors.
    field({
      fid: `focus-${SUMMARY}`, label: 'סיכום דגשים', cls: 'is-key',
      hint: 'מה הלקוח הדגיש, במילים שלך. אפשר למלא גם בזמן הזום. העורכים רואים את זה ראשון.',
      control: textArea(briefV[SUMMARY], onTopic(SUMMARY), 4),
    }),
    h('label', { class: 'ik-check' },
      h('input', { type: 'checkbox', id: 'focus-read', checked: isDone(key('p12a.read')), disabled: isDone(key('p12a.read')) }),
      h('span', {}, 'קראתי את האפיון לעומק')),
    ...order.map(([k, label]) => field({
      fid: `focus-${k}`, label: k === MUST ? `${label} (חייבים להגיד)` : k === MUST_NOT ? `${label} (אסור להגיד)` : label,
      cls: k === MUST || k === MUST_NOT ? 'is-key' : '',
      control: textArea(briefV[k], onTopic(k), 2),
      hint: checks[key(`p12a.t.${k}`)]?.state === 'na' ? NOT_RAISED : null,
    })),
    h('div', { class: 'ik-actions ik-sticky' },
      h('button', { type: 'submit', class: 'btn ik-big', id: 'focus-save', disabled: busy }, 'שמירה'),
      called ? null : h('button', { type: 'button', class: 'btn btn-primary ik-big', id: 'focus-done', disabled: busy, onclick: () => submitBrief(true) }, 'השיחה הסתיימה')));
}
async function submitBrief(done) {
  if (busy) return;
  const read = $('focus-read') ? $('focus-read').checked : false;
  const fields = Object.fromEntries(BRIEF_KEYS.map((k) => [k, clean(briefV[k])]).filter(([, v]) => v));
  if (done) {
    const empty = emptyTopics(fields);
    if (empty.length && !confirm(`${empty.length === 1 ? 'נושא אחד ריק ויסומן' : `${empty.length} נושאים ריקים ויסומנו`} "${NOT_RAISED}". להמשיך?`)) return;
  }
  busy = true;
  render();
  try {
    const row = await saveBrief(id, round, fields);
    briefs = [...briefs.filter((b) => b.round !== round), row];
    await saveChecks(briefChecks(fields, checks, { round, read: read && !isDone(key('p12a.read')), done }));
    store.set(`brief.${id}.${round}`, '');
    briefDraftAt = null;
    toast(done ? 'שיחת הדגשים נשמרה והסתיימה. הדגשים מופיעים לעורכים.' : 'נשמר.');
  } catch (err) {
    toast(missingTable(err) ? 'טבלת הדגשים עוד לא הוקמה במסד הנתונים. הטיוטה נשמרת בטלפון.' : `לא נשמר. ${errorText(err)}`);
  }
  busy = false;
  render(done ? 'focus-h' : 'focus-save');
}

// ── #scripts: scripts and the Zoom (12, 13) ─
function itemCheck(k, label, { note = null, hint = null } = {}) {
  const full = key(k);
  const s = stateNow();
  const it = s.states.flatMap((x) => x.proc.items.map((i) => ({ i, ctx: x.proc.ctx || client }))).find((x) => x.i.key === full);
  const block = it && !isDone(full) ? blockers(it.i, it.ctx, checks) : null;
  const cid = `chk-${full.replace(/\./g, '-')}`;
  return h('div', { class: 'ik-item' },
    h('label', { class: 'ik-check' },
      h('input', { type: 'checkbox', id: cid, checked: isDone(full), disabled: !!block || busy, 'aria-describedby': block || hint ? `${cid}-d` : null,
        onchange: (e) => toggle(full, e.currentTarget.checked, cid, note) }),
      h('span', {}, label)),
    block || hint ? h('p', { class: 'hint', id: `${cid}-d` }, block ? 'קודם שיחת הדגשים (12א) צריכה להסתיים.' : hint) : null);
}
async function toggle(k, on, focusId, note = null) {
  busy = true;
  try {
    if (on) checks[k] = await setCheck(id, k, 'done', note);
    else { await clearCheck(id, k); delete checks[k]; }
  } catch (err) { toast(`הסימון לא נשמר. ${errorText(err)}`); }
  busy = false;
  render(focusId);
}
function renderScripts() {
  const p12 = procState('p12');
  const p13 = procState('p13');
  const link = (round === 1 ? client.links?.scripts : null) || checks[key('p12.docs')]?.note || '';
  const zoomAt = checks[key('p13.zoomat')]?.state === 'done' ? new Date(checks[key('p13.zoomat')].note) : null;
  const zoomDone = isDone(key('p13.zoom'));
  if (!scV || scV.round !== round) scV = { round, link, at: zoomAt && !Number.isNaN(zoomAt.getTime()) ? inputValueIL(zoomAt) : '' };
  const videos = client.deliverables?.videos;
  const zoomEvent = zoomAt && !Number.isNaN(zoomAt.getTime()) ? googleCalendarUrl({ title: `זום לאישור התסריטים · ${client.name}`, start: zoomAt, minutes: 60, details: link ? `תסריטים: ${link}` : '' }) : null;
  return h('div', { class: 'ik-stack' },
    h('section', { class: 'ik-card', 'aria-labelledby': 'sc-h' },
      h('h2', { id: 'sc-h' }, `תסריטים (12)${round > 1 ? ` · סבב ${round}` : ''}`),
      h('p', { class: 'muted' }, p12?.complete ? 'התסריטים מוכנים.' : `${dueWords(p12) || 'עד סוף יום העסקים השני מהאפיון'}. היעד: סוף יום העסקים השני, כדי שהזום ייכנס ביום השלישי.`),
      writesScripts() ? h('a', { class: 'btn btn-sm ik-go', id: 'sc-write', href: scriptsHref() }, 'כתיבת התסריטים') : null,
      field({ fid: 'sc-link', label: 'קישור לתסריטים (הקישור לשיתוף מעמוד התסריטים)', hint: 'הקישור נשמר בקישורים של הלקוח.',
        control: textInput(scV.link, (x) => { scV.link = x; }, { type: 'url', inputmode: 'url', dir: 'ltr' }) }),
      h('button', { type: 'button', class: 'btn', id: 'sc-save', disabled: busy, onclick: saveScriptsLink }, link ? 'עדכון הקישור' : 'שמירת הקישור'),
      itemCheck('p12.scripts', `התסריטים הוכנו לפי החבילה${videos ? ` (${videos} סרטונים)` : ''}, תסריט לכל סרטון`),
      itemCheck('p12.numbered', 'לכל סרטון מספר ברור')),
    h('section', { class: 'ik-card', 'aria-labelledby': 'zm-h' },
      h('h2', { id: 'zm-h' }, 'זום לאישור התוכן (13)'),
      h('p', { class: 'muted' }, zoomDone ? 'הזום התקיים: התסריטים אושרו.' : `${dueWords(p13) || 'עד יום העסקים השלישי מהאפיון'}.`),
      link ? null : h('p', { class: 'ik-note' }, 'כשמדביקים את קישור התסריטים, מתאמים זום.'),
      h('a', { class: 'btn btn-sm ik-go', id: 'zm-focus', href: '#focus' }, 'סיכום דגשים לקוח (גם בזמן הזום)'),
      field({ fid: 'zm-at', label: 'מועד הזום', control: textInput(scV.at, (x) => { scV.at = x; }, { type: 'datetime-local', dir: 'ltr' }) }),
      h('div', { class: 'ik-row' },
        h('button', { type: 'button', class: 'btn', id: 'zm-save', disabled: busy, onclick: saveZoomAt }, zoomAt ? 'עדכון המועד' : 'קביעת הזום'),
        zoomEvent ? h('a', { class: 'btn btn-ghost', href: zoomEvent, target: '_blank', rel: 'noopener' }, 'הוספה ליומן', h('span', { class: 'sr-only' }, ' (נפתח בחלון חדש)')) : null),
      zoomAt ? h('p', { class: 'hint' }, `הזום: ${formatStamp(zoomAt)}`) : null,
      // Lior marks the Zoom done or not, nothing to paste (the owner, 23.11.2026; docs/ops.md, section 148):
      // "בוצע" marks p13.zoom, "לא בוצע" takes the mark off. Since v12 the Zoom is the client's approval,
      // so "הלקוח אישר" and the fixes after it are not shown here.
      h('div', { class: 'ik-approve zm-done', role: 'group', 'aria-labelledby': 'zm-q' },
        h('p', { class: 'zm-q', id: 'zm-q' }, 'הזום התקיים?'),
        h('div', { class: 'ik-row' },
          h('button', { type: 'button', class: `btn ${zoomDone ? 'btn-primary' : ''}`, id: 'zm-yes', 'aria-pressed': String(zoomDone), disabled: busy, onclick: () => { if (!zoomDone) toggle(key('p13.zoom'), true, 'zm-no'); } }, 'בוצע'),
          h('button', { type: 'button', class: `btn ${zoomDone ? '' : 'btn-primary'}`, id: 'zm-no', 'aria-pressed': String(!zoomDone), disabled: busy, onclick: () => { if (zoomDone) toggle(key('p13.zoom'), false, 'zm-yes'); } }, 'לא בוצע')),
        zoomDone ? h('p', { class: 'ok-line' }, `הזום בוצע · ${who(checks[key('p13.zoom')].by_email)} · ${formatStamp(checks[key('p13.zoom')].at)}`)
          : h('p', { class: 'hint' }, 'מסמנים "בוצע" אחרי שהזום התקיים והלקוח אישר את התסריטים.'))));
}
async function saveScriptsLink() {
  const v = clean($('sc-link').value);
  if (!validUrl(v)) { $('sc-link').setAttribute('aria-invalid', 'true'); $('sc-link-err').textContent = 'קישור שמתחיל ב־https://, בלי סיסמה.'; $('sc-link-err').hidden = false; $('sc-link').focus(); return; }
  busy = true;
  try {
    if (round === 1) client = await updateClient(id, { links: { ...(client.links || {}), scripts: v } });
    // The link is kept; "the scripts are on the scripts page" is marked with it only when
    // there is a script there for this round (protocol v8, app/mark-guards.js).
    const verdict = await checkMark(id, key('p12.docs'));
    if (verdict?.refuse) toast(`הקישור נשמר. ${verdict.refuse}`);
    else {
      checks[key('p12.docs')] = await setCheck(id, key('p12.docs'), 'done', v);
      toast('הקישור נשמר. עכשיו לתאם זום.');
    }
  } catch (err) { toast(`לא נשמר. ${errorText(err)}`); }
  busy = false;
  render('zm-at');
}
async function saveZoomAt() {
  const d = fromInputIL($('zm-at').value);
  if (!d) { $('zm-at').setAttribute('aria-invalid', 'true'); $('zm-at-err').textContent = 'לבחור תאריך ושעה.'; $('zm-at-err').hidden = false; $('zm-at').focus(); return; }
  busy = true;
  try {
    checks[key('p13.zoomat')] = await setCheck(id, key('p13.zoomat'), 'done', d.toISOString());
    toast(`הזום נקבע ל־${formatStamp(d)}.`);
  } catch (err) { toast(`לא נשמר. ${errorText(err)}`); }
  busy = false;
  render('zm-save');
}
// ── The characterization, read-only ────────
// Everything the meeting gave, as text: the 11 fields, the brand's colours and logo
// link, what was received, and the client's materials from the client's files (no
// upload here: the viewer may not add materials, so no button is drawn). Which
// clients they may read is the database's (characterizations: can_see_client).
async function showRead() {
  readMode = true;
  $('ik-tabs').hidden = true;
  if (!id) { $('state').textContent = 'לא נבחר לקוח.'; return; }
  $('state').textContent = 'טוען…';
  try {
    client = await loadClient(id);
  } catch (err) { $('state').textContent = errorText(err); return; }
  if (!client) { $('state').textContent = 'הלקוח לא נמצא, או שאין לך גישה אליו.'; $('app').hidden = true; return; }
  charRow = await loadCharacterization(id).then((r) => { charError = null; return r; }).catch((err) => { charError = err; return null; });
  $('state').textContent = '';
  document.title = `${client.name} · האפיון · astrateg`;
  $('back').href = me === 'nirel' ? 'editor.html' : 'clients.html#mine';
  $('back').textContent = me === 'nirel' ? '→ העריכה והבריפים שלי' : '→ המשימות שלי';
  const f = charRow?.fields || {};
  const charBy = PEOPLE[characterizerOf(client)]?.name;
  fill($('ik-head'),
    h('div', { class: 'kicker' }, 'האפיון של הלקוח · לקריאה'),
    h('h1', { id: 'rd-h', tabindex: '-1' }, client.name),
    h('p', { class: 'muted' }, [client.business, client.char_at ? `אפיון ${formatStamp(client.char_at)}${charBy ? ` · ${charBy}` : ''}` : null].filter(Boolean).join(' · ')),
    h('div', { class: 'ik-links' },
      charRow ? h('a', { class: 'btn btn-sm', id: 'rd-doc', href: charDocHref(id) }, 'מסמך אפיון') : null,
      h('a', { class: 'btn btn-sm btn-ghost', id: 'rd-card', href: `client.html?id=${encodeURIComponent(id)}` }, 'לכרטיס הלקוח')));
  const row = (label, value, { ltr = false } = {}) => [h('dt', {}, label),
    h('dd', { class: clean(value) ? '' : 'muted' }, clean(value) ? (ltr ? h('bdi', { dir: 'ltr', class: 'num' }, clean(value)) : clean(value)) : 'לא מולא')];
  const filled = FORM_FIELDS.filter((x) => clean(f[x.key])).length;
  const slot = h('div', { id: 'rd-files' });
  fill($('ik-body'), h('div', { class: 'ik-stack' },
    h('section', { class: 'ik-card', 'aria-labelledby': 'rd-char-h' },
      h('h2', { id: 'rd-char-h' }, 'מה הלקוח סיפר באפיון'),
      !charRow ? h('p', { class: 'ik-note', id: 'rd-none' }, charError && !missingTable(charError) ? 'לא הצלחנו לטעון את האפיון. רעננו את הדף.' : 'האפיון עוד לא נשמר במערכת. כשהוא יישמר, הוא יופיע כאן.')
        : [filled < FORM_FIELDS.length ? h('p', { class: 'muted' }, `מולאו ${filled} מתוך ${FORM_FIELDS.length} השדות. מה שחסר: לשאול את ${charBy || 'אופיר'}.`) : null,
          h('dl', { class: 'ik-read', id: 'rd-fields' }, ...FORM_FIELDS.flatMap((x) => row(x.label, f[x.key], { ltr: !!x.tel })))]),
    charRow ? h('section', { class: 'ik-card', 'aria-labelledby': 'rd-client-h' },
      h('h2', { id: 'rd-client-h' }, 'פרטי הלקוח'),
      h('dl', { class: 'ik-read', id: 'rd-client' }, ...CLIENT_FIELDS.flatMap((x) => row(x.label, f[x.key], { ltr: !!(x.tel || x.email || x.numeric) })))) : null,
    charRow ? h('section', { class: 'ik-card', 'aria-labelledby': 'rd-ads-h' },
      h('h2', { id: 'rd-ads-h' }, 'קמפיין ממומן'),
      h('dl', { class: 'ik-read', id: 'rd-ads' }, ...CAMPAIGN_FIELDS.flatMap((x) => row(x.label, campaignValue(f, x))))) : null,
    charRow ? h('section', { class: 'ik-card', 'aria-labelledby': 'rd-brand-h' },
      h('h2', { id: 'rd-brand-h' }, 'מותג וחומרים'),
      h('dl', { class: 'ik-read', id: 'rd-brand' },
        ...row('צבעי המותג', f.colors),
        h('dt', {}, 'לוגו'), h('dd', {}, validUrl(f.logo_url) ? h('a', { href: clean(f.logo_url), target: '_blank', rel: 'noopener noreferrer' }, 'פתיחת הלוגו', h('span', { class: 'sr-only' }, ' (נפתח בחלון חדש)'))
          : client.has_logo === false ? 'אין ללקוח לוגו (מכינים לוגו חדש)' : 'אין קישור. אם הועלה קובץ, הוא למטה.'),
        ...MATERIALS.flatMap((m) => [h('dt', {}, m.label), h('dd', {}, MATERIAL_STATES.find(([k]) => k === f.materials?.[m.key])?.[1] || 'לא סומן')]))) : null,
    slot));
  mountClientFiles(slot, { client, me, myEmail, toast, only: 'materials' });
  $('rd-h').focus({ preventScroll: true });
}

// ── "מסמך אפיון" (8.11.2026) ───────────────
// Built from what was saved, each time it opens: the 11 fields, the paid campaign, the
// brand and materials, each network's status (never a login), and the focus calls.
// "העתקת המסמך" puts it all as text on the clipboard; "הורדה כקובץ Word" saves a .doc.
const DOC_DAY = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' });
async function showDoc() {
  readMode = true;
  $('ik-tabs').hidden = true;
  $('state').textContent = 'טוען…';
  try {
    client = await loadClient(id);
  } catch (err) { $('state').textContent = errorText(err); return; }
  if (!client) { $('state').textContent = 'הלקוח לא נמצא, או שאין לך גישה אליו.'; $('app').hidden = true; return; }
  [charRow, briefs] = await Promise.all([
    loadCharacterization(id).then((r) => { charError = null; return r; }).catch((err) => { charError = err; return null; }),
    loadBriefs(id).catch(() => []),
  ]);
  $('state').textContent = '';
  document.title = `${client.name} · מסמך אפיון · astrateg`;
  $('back').href = `client.html?id=${encodeURIComponent(id)}`;
  $('back').textContent = `→ לכרטיס של ${client.name}`;
  const when = client.char_at || charRow?.completed_at || charRow?.at;
  const doc = charDoc({ client, char: charRow, briefs, byName: PEOPLE[characterizerOf(client)]?.name || '', dateText: when ? DOC_DAY.format(new Date(when)) : '' });
  const edits = writesChar({ me, scope });
  fill($('ik-head'),
    h('div', { class: 'kicker' }, 'מסמך אפיון'),
    h('h1', { id: 'doc-h', tabindex: '-1' }, client.name),
    h('p', { class: 'muted', id: 'doc-meta' }, doc.meta.join(' · ')),
    charRow ? h('div', { class: 'ik-links doc-actions' },
      h('button', { type: 'button', class: 'btn btn-primary', id: 'doc-copy', onclick: () => copyDoc(doc) }, 'העתקת המסמך'),
      h('button', { type: 'button', class: 'btn', id: 'doc-download', onclick: () => downloadDoc(doc) }, 'הורדה כקובץ Word'),
      edits ? h('a', { class: 'btn btn-ghost', id: 'doc-edit', href: `intake.html?id=${encodeURIComponent(id)}&only=char` }, 'עדכון אפיון') : null) : null);
  if (!charRow) {
    fill($('ik-body'), h('div', { class: 'ik-stack' }, h('section', { class: 'ik-card' },
      h('p', { class: 'ik-note', id: 'doc-none' }, charError && !missingTable(charError) ? 'לא הצלחנו לטעון את האפיון. רעננו את הדף.' : 'האפיון עוד לא נשמר במערכת. אחרי שממלאים את טופס האפיון ושומרים, המסמך מוכן כאן.'),
      edits ? h('a', { class: 'btn btn-primary', href: `intake.html?id=${encodeURIComponent(id)}&only=char` }, 'למילוי האפיון') : null)));
    return;
  }
  fill($('ik-body'), h('div', { class: 'ik-stack doc-sheet', id: 'doc-body' },
    ...doc.sections.map((s) => h('section', { class: 'ik-card', 'aria-labelledby': `doc-${s.key}-h` },
      h('h2', { id: `doc-${s.key}-h` }, s.title),
      s.note ? h('p', { class: 'muted' }, s.note) : null,
      h('dl', { class: 'ik-read', id: `doc-${s.key}` }, ...s.rows.flatMap((r) => [h('dt', {}, r.label),
        h('dd', { class: r.value ? 'doc-val' : 'muted' }, !r.value ? EMPTY
          : r.link ? h('a', { href: r.value, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, r.value)
            : r.ltr ? h('bdi', { dir: 'ltr', class: 'num' }, r.value) : r.value)]))))));
  $('doc-h').focus({ preventScroll: true });
}
async function copyDoc(doc) {
  const text = docText(doc);
  try {
    await navigator.clipboard.writeText(text);
    toast('המסמך הועתק. אפשר להדביק בוואטסאפ, במייל או ב־Word.');
  } catch {
    // Older phones: a hidden text box, selected and copied.
    const ta = h('textarea', { readonly: true, 'aria-hidden': 'true', style: 'position:fixed;inset:0 auto auto 0;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    toast(ok ? 'המסמך הועתק. אפשר להדביק בוואטסאפ, במייל או ב־Word.' : 'ההעתקה לא הצליחה. אפשר להוריד כקובץ Word.');
  }
}
function downloadDoc(doc) {
  const url = URL.createObjectURL(new Blob([docWordHtml(doc)], { type: 'application/msword' }));
  const a = h('a', { href: url, download: docFileName(client), hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('הקובץ ירד. הוא נפתח ב־Word, ב־Google Docs ובטלפון.');
}

// ── Start ─────────────────────────────────
// The kit (docs/ops.md, section 52): each form and each read-only card opens with its icon square.
dress($('app'), [['.ik-done > #end-h', 'check-circle', 'green', 'md'], ['#end-h', 'flag', 'green', 'md'], ['#form-h', 'file', 'purple', 'md'], ['#focus-h', 'mic', 'orange', 'md'],
  ['#sc-h', 'edit', 'blue', 'md'], ['#zm-h', 'video', 'teal', 'md'], ['#rd-char-h', 'chat', 'purple', 'md'], ['#rd-brand-h', 'palette', 'orange', 'md'],
  ['#doc-char-h', 'chat', 'purple', 'md'], ['#doc-ads-h', 'flag', 'blue', 'md'], ['#doc-brand-h', 'palette', 'orange', 'md'], ['#doc-nets-h', 'check-circle', 'green', 'md'], ['[id^="doc-brief-"][id$="-h"]', 'mic', 'orange', 'md']]);

mountSession(async (staff) => {
  const v = await viewerOf(staff.email);
  myEmail = staff.email;
  me = v.me;
  scope = v.scope;
  Object.assign(directory, await loadDirectory());
  if (v.error) { $('state').textContent = VIEWER_UNKNOWN; $('app').hidden = true; return; }
  // "אפיון חדש" and the form alone (27.10.2026): the owners, Irit, Lior and Ofir.
  // "מסמך אפיון": whoever reads the characterization (the office, Shiel, Ilai, Nirel on her clients).
  if (docMode) {
    if (scope === 'office' || MEETING_PEOPLE.includes(me) || readsChar(me)) { await showDoc(); return; }
    $('app').hidden = true;
    $('state').textContent = 'מסמך האפיון פתוח לצוות המשרד.';
    return;
  }
  if (!id || charOnly) {
    if (!writesChar(v)) {
      $('app').hidden = true;
      $('state').textContent = id ? 'עדכון האפיון פתוח לבעלים, לעירית, לליאור, לאופיר, לעמית ולשיאל.' : 'לא נבחר לקוח.';
      return;
    }
    if (!id) { await showPicker(); return; }
    section = 'form';
    await load();
    return;
  }
  meetingOnly = scope !== 'office' && MEETING_PEOPLE.includes(me);
  if (scope !== 'office' && !meetingOnly && readsChar(me)) { await showRead(); return; }
  if (scope !== 'office' && !meetingOnly) {
    $('app').hidden = true;
    $('state').textContent = 'האפיון ושיחת הדגשים פתוחים לצוות המשרד. הדגשים עצמם מופיעים בכרטיס הלקוח.';
    return;
  }
  const asked = shownSections().some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : null;
  if (asked) section = asked;
  await load();
  if (client && !asked) {
    // Where the work is: the end of the meeting, then the form, then the content.
    const p4 = procState('p04', true);
    setSection(!isDone(CHAR_ENDED) && !p4?.complete ? 'end' : !p4?.complete ? 'form' : 'focus');
  }
});
