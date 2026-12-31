// "טבלת ניהול" on owner.html#process (docs/ops.md, section 163): the owners and the managers.
// The numbers and the states: app/process-table.js (pure). This module loads the data, draws the
// table (a computer) or a card per client (a phone), and saves a mark made in a cell
// (app/process-data.js saveProcessMark). Every ~30 seconds while it is on screen it reads the data
// again; when nothing changed nothing is drawn, and a change patches only what differs (app/pt-dom.js),
// so the table never flashes and its scroll never jumps. The table pans with a mouse drag and with
// Shift+wheel (docs/ops.md, section 172). No prices anywhere.
import { fill, who, errorText } from './protocol-ui.js';
import { h, patch, dragScroll } from './pt-dom.js';
import { dataSignature } from './pt-signature.js';
import { loadClients, loadChecks, loadTasks } from './protocol-data.js';
import { loadAccessStatus } from './owner-data.js';
import { loadEditorProgress, loadEditorMonths, loadDriveCounts } from './production-data.js';
import { loadPostedGraphics } from './gantt-data.js';
import { loadContentMonths } from './card-metricool.js';
import { byClient } from './content-month-logic.js';
import { monthKey } from './edit-count.js';
import { supabase, quoteLink, currentStaff } from './supa.js';
import { clientTools, stepTool, stepOpens, mayNewContract, NEW_CONTRACT } from './pt-tools.js';
import { canSeeQuoteList, isTableManager } from './manager-rules.js';
import { PEOPLE, PROCESSES } from './protocol.js';
import { worldOf, peopleWithSteps, canMarkStep, ownerWords, cacheSettingRows, canEditHighlight, stepsOf, onlyOwnClients, editsClient } from './process-mine.js';
import { viewingAs } from './view-as.js';
import { TEXT_MAX, textProblem, TEXT_WORDS } from './process-rules.js';
import {
  loadProcessMarks, saveProcessMark, loadEvidence, loadProposals, decideProposal, loadComplaints, saveComplaint, saveHighlight,
} from './process-data.js';
import {
  DOMAINS, STATES, STATE_WORDS, processTable, filterRows, domainRows, sentQuotes, FILTERS, MORE_FILTERS, dayText, finished, stepOf, domainOf,
  AUTO_NOTE, markHistory, previousMark, contractCounts, latestBy,
} from './process-table.js';
// No lateness and no red in the new system (the owner, 30.12.2026): app/late-view.js.
import { SHOW_LATE } from './late-view.js';
import { dayKeyIL } from './tz.js';

const REFRESH_MS = 30e3;
const HEAVY_MS = 5 * 60e3; // the counters and Metricool: every five minutes
// The tone of "תקוע" and "חסר": red only while lateness is shown; else a plain cell.
const HOT = SHOW_LATE ? 'late' : 'open';
const COUNT_STEPS = new Set(['pkg.videos', 'pkg.graphics', 'pkg.shootdays']);
const PHONE_TILES = [['char', 'אפיון'], ['sched', 'יום צילום'], ['setup', 'הקמה'], ['scripts', 'תסריטים'], ['edit', 'עריכה'], ['ops', 'שוטף']];
const COMPLAINT_STATUS = [['open', 'פתוח'], ['check', 'לבדוק'], ['handled', 'טופל']];
const HANDLERS = ['anna', 'nadia', 'irit', 'lior', 'omer', 'ilai', 'amit', 'ofir'].filter((k) => PEOPLE[k]);
const clientUrl = (id) => `client.html?id=${encodeURIComponent(id)}`;
const ganttUrl = (id) => `gantt.html?id=${encodeURIComponent(id)}`;
const contentUrl = (id) => `client.html?id=${encodeURIComponent(id)}#content-months`;
const settled = (p) => p.then((v) => v, () => null);
// The office's step settings (app/process-settings.js, added separately): read when the file exists.
let settingsFn = null;
let settingsLoad = null;
const SETTINGS_MODULE = './process-settings.js'; // optional: a variable, so the page builds without it
const SETTINGS_DATA = './process-settings-data.js';
const settingsAsked = Promise.all([import(SETTINGS_MODULE), import(SETTINGS_DATA).catch(() => null)]).then(([m, d]) => {
  settingsFn = typeof m.settingsFor === 'function' ? m.settingsFor : null;
  settingsLoad = typeof d?.loadSettings === 'function' ? d.loadSettings : null;
}, () => {});
let settingRows = [];
const NEW_KEY = 'astrateg:pt-new-from';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private window */ } } };

// el: the section to draw into. Returns { show, hide }.
// `mine`: a person key for "הטבלה שלי" (the person's own domains only, docs/ops.md, section 169);
// without it the managers' table, with "העולם של" at the top to see one person's table.
// `band` ("ניהול תהליכים", my-table.html; docs/ops.md, section 173): { world, tabs } — the header band's two
// places, where "העולם של" and the tabs are drawn (Ofir's layout); `start`: the world it opens on (a manager
// opens on their own and may switch; `mine` is a world that cannot be switched).
export function mountProcessTable(el, { viewer, toast = () => {}, mine = null, band = null, start = null } = {}) {
  const seesQuotes = !mine && !band && canSeeQuoteList(viewer);
  let world = mine || start || '';  // "העולם של": '' is everyone
  let sort = 'new';       // "החדשים למעלה" (Ofir's default), 'old', 'name'
  let data = null;        // the raw rows
  let table = null;       // processTable(...), cut to the world's own clients (Yariv: his only)
  let full = null;        // processTable(...) of every client read
  let heavyAt = 0;
  let tab = 'table';      // 'table' | a domain key | 'quotes'
  let q = '';
  let filter = 'all';
  let compact = false;
  let moreOpen = false;
  let waOpen = false;
  let timer = null;
  let loading = null;
  let error = '';
  let pending = [];       // marks that failed to save: on screen as "לא נשמר", with "לנסות שוב"
  let newFrom = store.get(NEW_KEY) || '';  // "רק לקוחות חדשים": the deal from this day (off when empty)
  let dataSig = '';       // the fingerprint of the data the table was computed from
  let rev = 0;            // counts every computing of the table (a load that changed, a save here)
  let drawn = '';         // what the screen shows now: the data, rev and the screen's choices
  let dragging = false;
  const hlUnsaved = new Map(); // client id → the highlight row that did not save (kept on screen)
  const dlg = h('dialog', { class: 'pt-dlg', 'aria-labelledby': 'pt-dlg-h' });
  document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.classList.remove('is-pop'); dlg.removeAttribute('style'); });
  // The person's vault flag (public.can_use_vault(); in "צפייה בתור" the viewed person's row), for "כספת".
  let vault = false;
  loadVault().then((v) => { vault = v; }, () => {});
  async function loadVault() {
    const st = await currentStaff().catch(() => null);
    if (st?.email) {
      const { data: rows, error: err } = await supabase.from('staff').select('person, vault').eq('email', st.email).limit(1);
      if (!err && rows?.length) return rows[0].vault === true && rows[0].person !== 'omer';
    }
    const { data: ok } = await supabase.rpc('can_use_vault');
    return ok === true;
  }

  // ── Data ──
  async function load() {
    loading ||= (async () => {
      const now = new Date();
      const heavy = !data || Date.now() - heavyAt > HEAVY_MS;
      await settingsAsked;
      // The saved settings (before the migration: none, and the defaults).
      if (settingsLoad) {
        const got = await settled(settingsLoad());
        settingRows = got || [];
        if (got && !got.missing) cacheSettingRows(got); // the menu's "הטבלה שלי" (app/process-mine.js)
      }
      const [clients, checks, tasks, access, marks, evidence, proposals, complaints, quotes, work, months] = await Promise.all([
        loadClients(), loadChecks(), settled(loadTasks({ openOnly: true })), settled(loadAccessStatus()),
        settled(loadProcessMarks()), settled(loadEvidence()), settled(loadProposals({ status: null })), settled(loadComplaints({})),
        seesQuotes ? settled(loadSentQuotes()) : null,
        heavy ? Promise.all([settled(loadEditorProgress()), settled(loadEditorMonths(null, monthKey(now))), settled(loadDriveCounts()), settled(loadPostedGraphics())]) : null,
        heavy ? settled(loadContentMonths(null)) : null,
      ]);
      const keep = data || {};
      data = {
        clients, checks, tasks: tasks || [], access: access || [], marks: marks || keep.marks || [], evidence: evidence || keep.evidence || [],
        proposals: proposals || keep.proposals || [], complaints: complaints || keep.complaints || [], quotes: quotes || keep.quotes || [],
        work: heavy ? (work ? { progress: work[0] || [], months: work[1] || [], drive: work[2] || [], posted: work[3] || {} } : null) : keep.work,
        contentMonths: heavy ? (months ? byClient(months) : null) : keep.contentMonths,
        missing: { marks: !marks, complaints: !complaints, proposals: !proposals, quotes: seesQuotes && !quotes },
      };
      // A highlight written here that did not save stays on screen ("לא נשמר") until saved.
      if (hlUnsaved.size) data.proposals = [...data.proposals, ...hlUnsaved.values()];
      // The signed contracts' own numbers (no price), to show where they differ from the card.
      if (heavy) {
        const ids = [...new Set(clients.map((c) => c.quote_id).filter(Boolean))];
        const rows = ids.length ? await settled(loadContracts(ids)) : [];
        const byQuote = new Map((rows || []).map((q) => [q.id, contractCounts(q)]));
        data.contracts = new Map(clients.filter((c) => byQuote.get(c.quote_id)).map((c) => [c.id, byQuote.get(c.quote_id)]));
        heavyAt = Date.now();
      } else data.contracts = keep.contracts || null;
      // The same rows as last time: the table stays as it is (no computing, no drawing).
      const sig = dataSignature(data, settingRows, now);
      if (sig !== dataSig || !table) { dataSig = sig; compute(); }
      error = '';
    })().catch((err) => { error = errorText(err); }).finally(() => { loading = null; });
    return loading;
  }
  // The quotes sent: only the columns named here, never an amount.
  async function loadSentQuotes() {
    const { data: rows, error: err } = await supabase.from('quotes')
      .select('id, token, number, client_name, created_at, created_by_email, status, first_viewed_at, signed_at, expires_at, company:model->client->>company')
      .eq('status', 'sent').order('created_at', { ascending: false }).limit(300);
    if (err) throw err;
    return rows || [];
  }
  async function loadContracts(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data: rows, error: err } = await supabase.from('quotes').select('id, package_id:model->package->>id, selection:model->selection, term_months:model->>termMonths').in('id', ids.slice(i, i + 100));
      if (err) throw err;
      out.push(...(rows || []));
    }
    return out;
  }
  function compute() {
    if (!data) return;
    rev += 1;
    full = processTable({ ...data, pending }, new Date(), { nameOf: who, settings: settingsFn && ((id, def) => settingsFn(id, def, settingRows)) });
    table = cut(full);
  }
  // An editor whose world is "8. עריכה" alone (Yariv; section 175) sees only the clients he edits, in his own
  // table and in "העולם של יריב". A client assigned to him comes on the next read (30 seconds).
  function cut(t) {
    if (!t || !world || !onlyOwnClients(world, settingRows)) return t;
    const byId = new Map((data?.clients || []).map((c) => [c.id, c]));
    const rows = t.rows.filter((r) => editsClient(byId.get(r.id), world));
    return { ...t, rows, totals: { ...t.totals, active: rows.length, missingMonth: rows.filter((r) => r.flags.missingMonth).length } };
  }
  function setWorld(to) { world = to; tab = 'table'; filter = 'all'; moreOpen = false; table = cut(full); rev += 1; render(); }

  // ── One person's world: their domains only ("הטבלה שלי", "העולם של") ──
  // Exactly the domains of Ofir's table (app/process-mine.js worldOf): a shared step outside them (the accesses of
  // Anna and Nadia) is a column inside one of their domains, not a tab.
  const worldNow = () => (world ? worldOf(world, settingRows) : null);
  const worldDomains = () => worldNow()?.domains || null;
  const shownDomains = () => {
    const w = worldNow();
    const list = w ? DOMAINS.filter((d) => w.domains.includes(d.key)) : DOMAINS;
    return list.map((d) => (w?.extra[d.key] ? { ...d, steps: [...w.extra[d.key].map((id) => stepOf(id)).filter(Boolean), ...d.steps] } : d));
  };
  // "10. תלונות" in the band (the office's word; Ofir's prototype says "משברים").
  const tabName = (d) => (band && d.key === 'complaints' ? 'תלונות' : d.name);
  const shownDomain = (key) => shownDomains().find((d) => d.key === key) || domainOf(key);
  const lateIn = (r) => { const ks = worldDomains(); return ks ? r.late.filter((x) => ks.includes(x.domain)) : r.late; };
  const mayMark = (id) => canMarkStep(viewer, id, settingRows);
  // The highlight ("דגש") is edited by the managers the database lets (process-mine.js); in "צפייה בתור" read only.
  const mayHl = canEditHighlight(viewer) && !viewingAs();
  const worldName = () => PEOPLE[world]?.name || world;
  // "העולם של": the managers' table only; the people who own a step, from the settings.
  function worldBox() {
    if (band && mine) return h('div', { class: 'pt-world is-fixed', 'data-k': 'world' }, h('span', {}, 'העולם של'), h('b', { class: 'pt-world-name' }, worldName()));
    if (mine) return null;
    const people = peopleWithSteps(settingRows);
    const sel = h('select', {
      class: 'input', id: 'pt-world',
      onchange: (e) => { setWorld(e.target.value); document.getElementById('pt-world')?.focus({ preventScroll: true }); },
    }, h('option', { value: '' }, 'כולם'), ...people.map((p) => h('option', { value: p.key }, p.name)));
    sel.value = people.some((p) => p.key === world) ? world : '';
    // "הטבלה שלי" / "כל הטבלה" (the owner, 31.12.2026): a table manager with a world of their own (Irit, Ofir,
    // Lior) lands on the whole table and switches to their own world and back with one button.
    const own = band && viewer?.me && people.some((p) => p.key === viewer.me) ? viewer.me : null;
    const flip = own ? h('button', {
      type: 'button', class: 'ptb-btn pt-mine-btn', id: 'pt-mine-toggle', 'aria-pressed': String(world === own),
      onclick: () => { setWorld(world === own ? '' : own); document.getElementById('pt-mine-toggle')?.focus({ preventScroll: true }); },
    }, world === own ? 'כל הטבלה' : 'הטבלה שלי') : null;
    return h('div', { class: 'pt-world', 'data-k': 'world' }, flip, h('label', { for: 'pt-world' }, 'העולם של'), sel,
      world && !band ? h('span', { class: 'pt-sub' }, `רואים בדיוק את מה ש${worldName()} רואה ב"הטבלה שלי"`) : null);
  }

  // ── Drawing ──
  // Draws only when something the screen shows changed, and then patches the page in place.
  function render() {
    if (el.hidden) return;
    if (world && table && !['table', ...worldDomains()].includes(tab)) tab = 'table';
    const now = `${dataSig}|${rev}|${JSON.stringify([table ? 1 : 0, error, tab, q, filter, compact, moreOpen, waOpen, world, newFrom, pending.length, sort])}`;
    if (now === drawn && el.firstChild) return;
    drawn = now;
    const wrap = el.querySelector('.pt-wrap');
    const keep = { left: wrap?.scrollLeft || 0, top: window.scrollY, focus: document.activeElement?.id || null };
    if (!table) {
      if (band) { patch(band.world, worldBox()); patch(band.tabs); }
      patch(el, h('p', { class: 'pt-state', role: 'status', 'data-k': 'state' }, error || 'טוען…'));
      return;
    }
    if (world && !worldDomains().length) {
      if (band) { patch(band.world, worldBox()); patch(band.tabs); }
      patch(el, band ? null : worldBox(), h('p', { class: 'pt-empty', 'data-k': 'none' }, mine ? 'אין לך שלבים בטבלה. מי אחראי על כל שלב נקבע במסך "הגדרות שלבים".' : `ל${worldName()} אין שלבים בטבלה.`));
      return;
    }
    // The band (Ofir's layout): "העולם של" and the tabs in the header; the numbers and the WhatsApp line on the
    // management table only, a domain's own head on its tab.
    if (band) { patch(band.world, worldBox()); patch(band.tabs, tabsRow()); }
    // Every block has its key, so a box that comes or goes never redraws the table under it.
    patch(el,
      band ? null : worldBox(),
      band && tab !== 'table' ? null : stats(),
      band ? (tab === 'table' && isTableManager(viewer) ? waBox() : null) : world ? null : waBox(),
      band ? null : tabsRow(),
      unsavedBox(),
      error ? h('p', { class: 'pt-err', role: 'alert', 'data-k': 'err' }, error) : null,
      tab === 'table' ? mainView() : tab === 'complaints' ? complaintsView() : tab === 'quotes' ? quotesView() : domainView(tab));
    const w2 = el.querySelector('.pt-wrap');
    // A new table (another tab): it opens where the last one was. The same table kept its own scroll.
    if (w2 && w2 !== wrap) { w2.scrollLeft = keep.left; window.scrollTo({ top: keep.top, behavior: 'instant' }); }
    if (keep.focus && document.activeElement?.id !== keep.focus) document.getElementById(keep.focus)?.focus({ preventScroll: true });
    fit();
  }
  // A computer: the table is as high as the screen, with its header row and client column fixed, so
  // its sideways scrollbar is on screen once the table is. The page moves first, then the rows.
  const wide = () => !!window.matchMedia?.('(min-width: 701px)').matches;
  const wrapClass = (extra) => `pt-wrap${extra}${wide() ? ' is-fit' : ''}`;
  function fit() {
    for (const w of el.querySelectorAll('.pt-wrap')) w.classList.toggle('is-fit', wide());
  }
  dragScroll(el, { onDrag: (on) => { dragging = on; } });
  el.addEventListener('wheel', (e) => {
    if (e.shiftKey || e.ctrlKey || e.deltaY <= 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const wrap = e.target.closest?.('.pt-wrap.is-fit');
    if (!wrap || wrap.scrollHeight <= wrap.clientHeight) return;
    const gap = wrap.getBoundingClientRect().top - 8;
    const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
    if (gap <= 1 || room <= 1) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    window.scrollBy({ top: Math.min(e.deltaY * unit, gap, room), behavior: 'instant' });
  }, { passive: false });

  function stats() {
    if (band) return numbers();
    const t = table.totals;
    const tile = (n, label, hot) => h('li', { class: `pt-stat${hot && n ? ' is-hot' : ''}` }, h('b', { class: 'num' }, String(n)), h('span', {}, label));
    if (world) {
      return h('ul', { class: 'pt-stats is-two', 'aria-label': 'במספרים', 'data-k': 'stats' },
        tile(t.active, 'לקוחות פעילים'), SHOW_LATE ? tile(table.rows.filter((r) => lateIn(r).length).length, mine ? 'באיחור אצלי' : `באיחור אצל ${worldName()}`, true) : null);
    }
    if (!SHOW_LATE) return h('ul', { class: 'pt-stats is-two', 'aria-label': 'במספרים', 'data-k': 'stats' }, tile(t.active, 'לקוחות פעילים'), tile(t.missingMonth, 'חסרים סרטונים החודש', false));
    return h('ul', { class: 'pt-stats', 'aria-label': 'במספרים', 'data-k': 'stats' },
      tile(t.active, 'לקוחות פעילים'), tile(t.late, 'באיחור לפי ימי עבודה', true), tile(t.stuck, 'תקועים, מחכים ללקוח', false), tile(t.missingMonth, 'חסרים סרטונים החודש', true));
  }

  // Ofir's row of numbers (the band): every client, the contracts that end, the videos missing this month, and
  // the videos done of the packages. No lateness and no red (docs/ops.md, section 162ב): his "עבר היעד" is not
  // shown, and nothing is coloured. A number with a filter behind it is a button that turns the filter on.
  function numbers() {
    const rows = table.rows;
    const half = rows.filter((r) => r.flags.half).length;
    const ending = rows.filter((r) => r.flags.ending).length;
    const vids = rows.map((r) => r.counts?.videos).filter((c) => c?.total);
    const known = vids.filter((c) => c.done !== null);
    const done = known.reduce((n, c) => n + c.done, 0);
    const total = known.reduce((n, c) => n + c.total, 0);
    const unknown = vids.length - known.length;
    const fmt = (n) => Number(n).toLocaleString('en-US');
    const plain = (n, label) => h('div', { class: 'pt-kp-i' }, h('b', { class: 'num' }, fmt(n)), h('span', {}, label));
    const go = (n, label, key) => h('button', {
      type: 'button', class: 'pt-kp-i', id: `pt-kp-${key}`, 'aria-pressed': String(filter === key),
      onclick: () => { filter = filter === key ? 'all' : key; render(); },
    }, h('b', { class: 'num' }, fmt(n)), h('span', {}, label));
    const make = mayNewContract(viewer) ? h('a', { class: 'btn btn-sm btn-primary pt-make-btn', id: 'pt-new-contract', href: NEW_CONTRACT.href }, NEW_CONTRACT.label) : null;
    return h('div', { class: 'pt-kp', role: 'group', 'aria-label': 'במספרים', 'data-k': 'stats' },
      plain(rows.length, half ? `לקוחות בטבלה, ${half === 1 ? 'אחד מהם חצי שנתי' : `${half} מהם חצי שנתיים`}` : 'לקוחות בטבלה'),
      go(ending, 'החוזה נגמר תוך 3 חודשים או כבר נגמר', 'ending'),
      go(table.totals.missingMonth, 'חסרים להם סרטונים החודש', 'missingMonth'),
      total ? plain(done, `סרטונים בוצעו מתוך ${fmt(total)}${unknown ? `, בלי ${unknown} לקוחות שהספירה שלהם לא מעודכנת` : ''}`) : null,
      make);
  }

  // "N הצעות מוואטסאפ מחכות לאישור": what Ofir's Claude read in the groups, approved or rejected here.
  function waBox() {
    const waiting = data.proposals.filter((p) => p.status === 'waiting');
    if (!waiting.length) return null;
    const names = new Map(data.clients.map((c) => [c.id, c.business || c.name || '']));
    return h('section', { class: 'pt-wa', 'aria-labelledby': 'pt-wa-h', 'data-k': 'wa' },
      h('div', { class: 'pt-wa-head' },
        h('h2', { id: 'pt-wa-h' }, waiting.length === 1 ? 'הצעה אחת מהוואטסאפ מחכה לאישור שלך' : `${waiting.length} הצעות מהוואטסאפ מחכות לאישור שלך`),
        h('button', { type: 'button', class: 'btn btn-sm', id: 'pt-wa-toggle', 'aria-expanded': String(waOpen), onclick: () => { waOpen = !waOpen; render(); } }, waOpen ? 'סגירה' : 'לראות')),
      waOpen ? h('ul', { class: 'pt-wa-list' }, ...waiting.map((p) => h('li', { 'data-k': String(p.id) },
        h('div', { class: 'pt-wa-text' }, h('b', {}, names.get(p.client_id) || 'לקוח'), ` · ${p.kind}${p.on_date ? ` · ${dayText(p.on_date)}` : ''}`, h('p', {}, p.text)),
        h('div', { class: 'pt-wa-acts' },
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: (e) => decide(p, 'approved', e.currentTarget) }, 'אישור'),
          h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: (e) => decide(p, 'rejected', e.currentTarget) }, 'דחייה'))))) : null);
  }
  async function decide(p, status, btn) {
    btn.disabled = true;
    try {
      await decideProposal(p.id, status);
      p.status = status;
      p.decided_at = new Date().toISOString();
      compute();
      toast(status === 'approved' ? 'אושר' : 'נדחה');
      render();
    } catch (err) {
      btn.disabled = false;
      toast(errorText(err));
    }
  }

  // Marks that did not save: they stay, with one button to try again.
  function unsavedBox() {
    if (!pending.length) return null;
    return h('div', { class: 'pt-unsaved', role: 'alert', 'data-k': 'unsaved' },
      h('span', {}, pending.length === 1 ? 'סימון אחד לא נשמר. הוא מסומן "לא נשמר" בטבלה.' : `${pending.length} סימונים לא נשמרו. הם מסומנים "לא נשמר" בטבלה.`),
      h('button', { type: 'button', class: 'btn btn-sm', id: 'pt-retry', onclick: retryAll }, 'לנסות שוב'));
  }
  async function retryAll(e) {
    e.currentTarget.disabled = true;
    const left = [];
    for (const m of pending) {
      try { const saved = await saveProcessMark(m); data.marks.push(saved && saved.step ? saved : { ...m, source: 'manual', at: new Date().toISOString() }); } catch { left.push(m); }
    }
    pending = left;
    compute();
    toast(left.length ? 'עדיין לא נשמר. בדקו את החיבור ונסו שוב' : 'נשמר');
    render();
  }
  function tabsRow() {
    const late = (key) => table.rows.filter((r) => r.late.some((x) => x.domain === key)).length;
    const open = data.complaints.filter((c) => c.status === 'open').length;
    const first = band ? 'טבלת ניהול' : mine ? 'הטבלה שלי' : world ? `הטבלה של ${worldName()}` : 'טבלת ניהול';
    const list = [['table', first], ...shownDomains().map((d) => [d.key, `${d.no}. ${tabName(d)}`]), ...(seesQuotes && !world ? [['quotes', 'הצעות שנשלחו']] : [])];
    return h('div', { class: 'pt-tabs', role: 'tablist', 'aria-label': 'תחומים', 'data-k': 'tabs' }, ...list.map(([k, label]) => {
      const n = k === 'complaints' ? open : k === 'table' || k === 'quotes' ? 0 : late(k);
      return h('button', {
        type: 'button', role: 'tab', class: 'pt-tab', id: `pt-tab-${k}`, 'aria-selected': String(tab === k),
        onclick: () => { tab = k; filter = 'all'; render(); (band?.tabs || el).querySelector('.pt-tabs [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
      }, label, n ? h('span', { class: 'pt-tab-n' }, String(n)) : null);
    }));
  }

  function tools(domain = null) {
    const chip = (f) => {
      const n = f.key === 'late' ? table.rows.filter((r) => (domain ? r.late.some((x) => x.domain === domain) : lateIn(r).length)).length : null;
      return h('button', { type: 'button', class: 'chip', id: `pt-f-${f.key}`, 'aria-pressed': String(filter === f.key), onclick: () => { filter = filter === f.key && f.key !== 'all' ? 'all' : f.key; render(); } },
        f.label, n ? h('span', { class: 'pt-chip-n' }, String(n)) : null);
    };
    const moreOn = MORE_FILTERS.some((f) => f.key === filter);
    if (band) return bandTools(chip, moreOn);
    return h('div', { class: 'pt-tools', role: 'search', 'aria-label': 'סינון', 'data-k': 'tools' },
      h('input', {
        class: 'input pt-q', id: 'pt-q', type: 'search', placeholder: 'חיפוש לקוח', 'aria-label': 'חיפוש לקוח', autocomplete: 'off', value: q,
        oninput: (e) => { q = e.target.value; drawBody(); },
      }),
      chipsRow(chip, moreOn),
      moreOpen && !world ? h('div', { class: 'pt-chips pt-more-list', 'data-k': 'more' }, ...MORE_FILTERS.map(chip)) : null,
      h('div', { class: 'pt-new', 'data-k': 'new' },
        h('label', { class: 'pt-switch' }, h('input', {
          type: 'checkbox', id: 'pt-new', checked: !!newFrom, role: 'switch',
          onchange: (e) => { newFrom = e.target.checked ? (store.get(`${NEW_KEY}:last`) || new Date().toISOString().slice(0, 10)) : ''; store.set(NEW_KEY, newFrom); render(); },
        }), h('span', {}, 'רק לקוחות חדשים')),
        newFrom ? h('label', { class: 'pt-new-from', 'data-k': 'from' }, h('span', {}, 'עסקה מ־'), h('input', {
          class: 'input', type: 'date', id: 'pt-new-from', value: newFrom,
          onchange: (e) => { if (!e.target.value) return; newFrom = e.target.value; store.set(NEW_KEY, newFrom); store.set(`${NEW_KEY}:last`, newFrom); render(); },
        })) : null));
  }
  // The filter chips. One person's table: only "הכול" and "באיחור" (a simple screen); a lone "הכול"
  // (no lateness, docs/ops.md, section 162ב) filters nothing, so it is not shown, nor an empty row.
  function chipsRow(chip, moreOn) {
    const fs = world ? FILTERS.filter((f) => f.key === 'all' || f.key === 'late') : FILTERS;
    const kids = [
      ...(fs.length > 1 ? fs.map(chip) : []),
      world ? null : h('button', { type: 'button', class: `chip pt-more${moreOn ? ' is-on' : ''}`, id: 'pt-more', 'aria-expanded': String(moreOpen), onclick: () => { moreOpen = !moreOpen; render(); } }, 'עוד סינונים ▾'),
      tab === 'table' ? h('button', { type: 'button', class: 'chip', id: 'pt-compact', 'aria-pressed': String(compact), onclick: () => { compact = !compact; render(); } }, 'תצוגה מקוצרת') : null,
    ].filter(Boolean);
    return kids.length ? h('div', { class: 'pt-chips', 'data-k': 'chips' }, ...kids) : null;
  }
  // Ofir's row (the band): the search, the chips, "עוד סינונים" and the order as two lists, "תצוגה מקוצרת" at
  // the far end; "רק לקוחות חדשים" (ours) after them. The same chips in every world.
  function bandTools(chip, moreOn) {
    const select = (id, label, opts, value, change) => {
      const s = h('select', { class: 'input pt-sel', id, 'aria-label': label, onchange: (e) => change(e.target.value) },
        ...opts.map(([k, t]) => h('option', { value: k }, t)));
      s.value = value;
      return s;
    };
    return h('div', { class: 'pt-tools pt-bar-row', role: 'search', 'aria-label': 'סינון', 'data-k': 'tools' },
      h('input', {
        class: 'input pt-q', id: 'pt-q', type: 'search', placeholder: 'חיפוש לקוח', 'aria-label': 'חיפוש לקוח', autocomplete: 'off', value: q,
        oninput: (e) => { q = e.target.value; drawBody(); },
      }),
      h('div', { class: 'pt-chips', 'data-k': 'chips' }, ...FILTERS.map(chip)),
      // "רק לקוחות חדשים" (ours, not Ofir's) is one of "עוד סינונים", so the row stays one line; its date beside it.
      select('pt-more-sel', 'עוד סינונים', [['', 'עוד סינונים'], ...MORE_FILTERS.map((f) => [f.key, f.label]), ['new', 'רק לקוחות חדשים']], moreOn ? filter : newFrom ? 'new' : '', (v) => {
        if (v === 'new') { newFrom = store.get(`${NEW_KEY}:last`) || new Date().toISOString().slice(0, 10); if (moreOn) filter = 'all'; } else { newFrom = ''; filter = v || (moreOn ? 'all' : filter); }
        store.set(NEW_KEY, newFrom);
        render();
      }),
      select('pt-sort', 'סדר', [['new', 'החדשים למעלה'], ['old', 'הוותיקים למעלה'], ['name', 'לפי שם']], sort, (v) => { sort = v; render(); }),
      newFrom ? h('label', { class: 'pt-new-from', 'data-k': 'from' }, h('span', {}, 'עסקה מ־'), h('input', {
        class: 'input', type: 'date', id: 'pt-new-from', value: newFrom,
        onchange: (e) => { if (!e.target.value) return; newFrom = e.target.value; store.set(NEW_KEY, newFrom); store.set(`${NEW_KEY}:last`, newFrom); render(); },
      })) : null,
      tab === 'table' ? h('button', { type: 'button', class: 'chip pt-full', id: 'pt-compact', 'aria-pressed': String(compact), onclick: () => { compact = !compact; render(); } }, 'תצוגה מקוצרת') : null);
  }
  // Typing in the search redraws only the rows (the field keeps its focus and its caret).
  function drawBody() {
    const body = el.querySelector('#pt-body');
    if (!body) return;
    patch(body, tab === 'table' ? tableBody() : domainBody(tab));
  }

  // ── The main table ──
  function shownRows(domain = null) {
    // "באיחור" in one person's table: late in one of their domains.
    const rows = world && !domain && filter === 'late' ? filterRows(table.rows, { q, filter: 'all', newFrom: newFrom || null }).filter((r) => lateIn(r).length)
      : filterRows(table.rows, { q, filter, domain, newFrom: newFrom || null });
    return band ? sorted(rows) : rows;
  }
  // The band's order (Ofir's list): the newest deal first, the oldest first, or by name.
  function sorted(rows) {
    const byName = (a, b) => a.name.localeCompare(b.name, 'he');
    const deal = (r) => r.deal || '';
    if (sort === 'name') return [...rows].sort(byName);
    if (sort === 'old') return [...rows].sort((a, b) => (deal(a) || '9999').localeCompare(deal(b) || '9999') || byName(a, b));
    return [...rows].sort((a, b) => deal(b).localeCompare(deal(a)) || byName(a, b));
  }
  function mainView() {
    const make = !band && mayNewContract(viewer) ? h('div', { class: 'pt-make', 'data-k': 'make' }, h('a', { class: 'btn btn-sm btn-primary', id: 'pt-new-contract', href: NEW_CONTRACT.href }, NEW_CONTRACT.label)) : null;
    return h('div', { class: 'pt-main', 'data-k': 'view-table' }, make, tools(), h('div', { id: 'pt-body', 'data-k': 'body' }, tableBody()), legend());
  }
  function tableBody() {
    const rows = shownRows();
    if (!rows.length) return h('p', { class: 'pt-empty' }, table.rows.length ? 'אין לקוחות שמתאימים לסינון' : 'אין לקוחות פעילים');
    const doms = shownDomains();
    const head1 = h('tr', {}, h('th', { class: 'pt-client', scope: 'col', rowspan: compact ? 1 : 2 }, 'לקוח'), h('th', { class: 'pt-hl-h', scope: 'col', rowspan: compact ? 1 : 2 }, 'דגשים'),
      ...doms.map((d) => h('th', { class: 'grp', scope: 'colgroup', colspan: compact ? 1 : d.steps.length }, `${d.no}. ${tabName(d)}`)));
    const head2 = compact ? null : h('tr', {}, ...doms.flatMap((d) => d.steps.map((s, i) => h('th', { class: i === 0 ? 'grp' : null, scope: 'col' }, s.short || s.label))));
    return h('div', { class: 'pt-list' },
      h('p', { class: 'pt-count', role: 'status' }, rows.length === table.rows.length ? `${rows.length} לקוחות` : `${rows.length} מתוך ${table.rows.length} לקוחות`),
      h('div', { class: wrapClass(''), tabindex: '0', role: 'region', 'aria-label': 'טבלת הלקוחות והשלבים' },
        // One person's table has fewer columns: as wide as its steps need (the whole one is 2900px).
        h('table', { class: `pt-table${compact ? ' is-compact' : ''}`, style: world ? `min-width:${Math.max(720, 380 + (compact ? doms.length : doms.reduce((n, d) => n + d.steps.length, 0)) * 90)}px` : null },
          h('thead', {}, head1, head2),
          h('tbody', {}, ...rows.map((r) => h('tr', { 'data-k': r.id },
            clientCell(r),
            h('td', { class: `pt-hl${r.highlights ? '' : ' is-empty'}` }, hlFace(r)),
            ...(compact ? doms.map((d) => h('td', { class: 'grp' }, domainCell(r, d.key)))
              : doms.flatMap((d) => d.steps.map((s, i) => h('td', { class: i === 0 ? 'grp' : null }, ...cellKids(r, s.id)))))))))),
      h('div', { class: 'pt-cards' }, ...rows.map(card)));
  }
  // The highlight: a button for whoever may edit it ("הוספת דגש" when empty, as in Ofir's table), text otherwise.
  function hlFace(r) {
    const unsaved = hlUnsaved.has(r.id);
    if (!mayHl) return r.highlights || '';
    return h('button', { type: 'button', class: `pt-hl-btn${r.highlights ? '' : ' is-add'}${unsaved ? ' is-unsaved' : ''}`, 'aria-haspopup': 'dialog',
      'aria-label': r.highlights ? `עריכת הדגש של ${r.name}` : `הוספת דגש ל${r.name}`, onclick: () => openHighlight(r) },
    r.highlights || 'הוספת דגש', unsaved ? h('span', { class: 'pt-hl-err' }, 'לא נשמר, ללחוץ כדי לנסות שוב') : null);
  }
  function openHighlight(r) {
    const was = r.highlights || '';
    const err = h('p', { class: 'err', role: 'alert', hidden: true });
    const count = h('span', { class: 'pt-hl-count', id: 'pt-hl-count', 'aria-live': 'polite' }, `${was.length}/${TEXT_MAX}`);
    const area = h('textarea', { class: 'input', id: 'pt-hl-text', rows: '4', maxlength: String(TEXT_MAX), 'aria-describedby': 'pt-hl-count' }, was);
    area.addEventListener('input', () => { count.textContent = `${area.value.length}/${TEXT_MAX}`; err.hidden = true; });
    fill(dlg,
      h('form', { method: 'dialog', novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const text = area.value.trim();
        const problem = textProblem(text, { max: TEXT_MAX });
        if (problem) { err.textContent = problem === 'empty' ? 'כתבו דגש' : TEXT_WORDS[problem]; err.hidden = false; return; }
        if (text === was && !hlUnsaved.has(r.id)) { dlg.close(); return; }
        // At once on the screen; saved behind (a failure keeps it, with "לא נשמר").
        const tmp = { id: `tmp-dg-${r.id}`, client_id: r.id, kind: 'דגש', text, status: 'approved', decided_at: new Date().toISOString(), at: new Date().toISOString() };
        hlUnsaved.delete(r.id);
        data.proposals = [...data.proposals.filter((p) => p.id !== tmp.id), tmp];
        compute();
        dlg.close();
        render();
        // Back to the highlight that was edited (the one on screen: the table's cell or the phone's card).
        [...el.querySelectorAll(`[data-k="${CSS.escape(r.id)}"] .pt-hl-btn`)].find((b) => b.offsetParent)?.focus({ preventScroll: true });
        saveHighlight({ client_id: r.id, text }).then((row) => {
          data.proposals = [...data.proposals.filter((p) => p.id !== tmp.id && p.id !== row.id), { ...row, decided_at: row.decided_at || tmp.decided_at }];
          toast('הדגש נשמר');
        }, (ex) => {
          hlUnsaved.set(r.id, tmp);
          toast(`הדגש לא נשמר: ${errorText(ex)}`);
        }).finally(() => { compute(); render(); });
      } },
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, `דגש · ${r.name}`), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        h('div', { class: 'field' }, h('label', { for: 'pt-hl-text' }, 'הדגש ללקוח'), area, count),
        h('p', { class: 'pt-sub' }, 'בלי טלפונים, מיילים, סכומים או סיסמאות.'), err),
      h('div', { class: 'dlg-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => dlg.close() }, 'ביטול'), h('button', { type: 'submit', class: 'btn btn-primary', id: 'pt-hl-save' }, 'שמירה'))));
    dlg.showModal();
    area.focus();
  }
  function clientCell(r) {
    return h('th', { class: 'pt-client', scope: 'row' },
      h('button', { type: 'button', class: 'pt-cn', 'aria-haspopup': 'dialog', onclick: (e) => openTools(r, e.currentTarget) }, r.name),
      h('div', { class: 'pt-tags' }, ...r.tags.map((t) => h('span', { class: `pt-tag${t === 'שנתי' || t === 'חצי שנתי' ? ' is-year' : ''}` }, t))),
      band ? h('div', { class: 'pt-dates' }, ...datesLines(r)) : h('div', { class: 'pt-dates' }, datesText(r)),
      // The band (Ofir's client column): the name opens the tools (גאנט and תכנים among them), no links under it.
      band ? null : h('div', { class: 'pt-links' },
        h('a', { class: 'pt-link', href: ganttUrl(r.id) }, 'גאנט'),
        h('a', { class: 'pt-link', href: contentUrl(r.id) }, 'תכנים')));
  }
  const datesLines = (r) => [r.deal ? h('span', {}, `סגירה ${dayText(r.deal)}`) : null, r.end ? h('span', {}, `סיום ${dayText(r.end)}`) : null].filter(Boolean);
  const datesText = (r) => [r.deal ? `סגירה ${dayText(r.deal)}` : '', r.end ? `סיום ${dayText(r.end)}` : ''].filter(Boolean).join(' · ') || 'בלי תאריכים';

  // One cell: a button that opens the step's panel.
  function stepCell(r, id) {
    const s = r.steps[id];
    const late = !!s.lateDays && !finished(s.state);
    const label = `${r.name}, ${s.label}: ${late ? `באיחור, ${s.lateText}` : s.stateText}${s.text ? `. ${s.text}` : ''}`;
    let face;
    let tone;
    if (COUNT_STEPS.has(id) && s.count?.total) {
      const c = s.count;
      const pct = c.done === null ? 0 : Math.min(100, Math.round((c.done / c.total) * 100));
      return h('button', { type: 'button', class: 'pt-cell pt-cnt', 'aria-label': label, onclick: () => openStep(r, id) },
        h('span', { class: 'pt-cnt-n' }, h('b', { class: 'num' }, c.done === null ? '?' : String(c.done)), ` מתוך ${c.total}`),
        h('span', { class: 'pt-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })),
        h('span', { class: 'pt-sub' }, c.done === null ? 'לא ידוע' : c.done >= c.total ? 'הכול בוצע' : `נשארו ${c.total - c.done}`),
        s.conflict ? h('span', { class: 'pt-conflict' }, `בחוזה ${s.conflict.contract}, בכרטיס ${s.conflict.card}`) : null,
        s.pending ? h('span', { class: 'pt-src is-late' }, 'לא נשמר') : s.manual ? h('span', { class: 'pt-src' }, 'ידני') : null);
    }
    if (s.state === 'stuck') { face = 'תקוע'; tone = HOT; }
    else if (late) { face = 'באיחור'; tone = 'late'; }
    else if (s.state === 'done') { face = s.value || '✓'; tone = 'ok'; }
    else if (s.state === 'work') { face = s.value || 'בעבודה'; tone = 'part'; }
    else if (s.state === 'stuck') { face = 'תקוע'; tone = 'late'; }
    else if (s.state === 'missing') { face = s.value && id !== 'complaints' ? s.value : 'חסר'; tone = HOT; }
    else if (s.state === 'na') { face = '-'; tone = 'na'; }
    else if (s.state === 'unknown') { face = 'לא ידוע'; tone = 'unk'; }
    else { face = '-'; tone = 'open'; }
    if (id === 'complaints' && s.state === 'stuck') face = s.value;
    const dom = r.domains.find((d) => d.key === s.domain);
    const under = late ? h('span', { class: 'pt-sub is-late' }, s.lateText)
      : id === 'edit.edited' && s.edited ? h('span', { class: 'pt-sub pt-edited' }, s.edited)
        : s.state === 'done' && s.date && !s.value ? h('span', { class: 'pt-sub' }, `בוצע ${dayText(s.date)}`)
        : !finished(s.state) && dom?.target && s.state !== 'unknown' && (SHOW_LATE || dom.target >= dayKeyIL(new Date())) ? h('span', { class: 'pt-sub' }, `יעד ${dayText(dom.target)}`)
          : s.state === 'missing' && s.text ? h('span', { class: `pt-sub${SHOW_LATE ? ' is-late' : ''}` }, short(s.text)) : null;
    const src = s.pending ? 'לא נשמר' : s.manual ? 'ידני' : /^Claude/.test(s.source || '') ? 'Claude' : s.source === 'מהיומן' && s.state === 'done' && s.value ? 'מהיומן' : null;
    if (s.pending) tone = `${tone} is-pending`;
    return h('button', { type: 'button', class: `pt-cell is-${tone}`, 'aria-label': label, title: [s.text || s.stateText, sourceLine(s)].filter(Boolean).join('. '), onclick: () => openStep(r, id) },
      h('span', { class: 'pt-face' }, face), under, src ? h('span', { class: 'pt-src' }, src) : null);
  }
  // The step's own page beside the cell, for the person's own steps (section 175): a link under the cell; two
  // pages ("אפיון בוצע": to fill the form, or to read it) a small choice. The panel has them too (openStep).
  const myOwn = new Set();
  const ownSteps = () => { if (!myOwn.size && viewer?.me) for (const x of stepsOf(viewer.me, settingRows)) myOwn.add(x); return myOwn; };
  const opensOf = (r, id) => stepOpens(viewer, id, r.id, { vault, rows: settingRows });
  function cellKids(r, id) {
    const cell = stepCell(r, id);
    if (!ownSteps().has(id)) return [cell];
    const list = opensOf(r, id);
    if (!list.length) return [cell];
    const name = `${r.name}: ${list.length > 1 ? stepOf(id)?.label || '' : list[0].label}`;
    const go = list.length > 1
      ? h('button', { type: 'button', class: 'pt-go', 'data-step': id, 'aria-haspopup': 'dialog', 'aria-label': name, onclick: (e) => openChoice(r, id, e.currentTarget) }, 'פתיחה ▾')
      : h('a', { class: 'pt-go', 'data-step': id, 'data-tool': list[0].key, href: list[0].href, 'aria-label': name }, list[0].label);
    return [h('div', { class: 'pt-cw' }, cell, go)];
  }
  function openChoice(r, id, from) {
    const list = opensOf(r, id);
    fill(dlg,
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, `${r.name} · ${stepOf(id)?.label || ''}`), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' }, h('ul', { class: 'pt-tools-list', 'aria-label': 'פתיחה' },
        ...list.map((t) => h('li', {}, h('a', { class: 'btn pt-tool pt-open', 'data-tool': t.key, href: t.href }, t.label))))));
    popNear(from);
  }
  // A small window beside what opened it (a computer); from below on a phone.
  function popNear(from) {
    dlg.classList.add('is-pop');
    dlg.showModal();
    if (from && window.matchMedia?.('(min-width: 701px)').matches) {
      const b = from.getBoundingClientRect();
      const w = dlg.offsetWidth;
      const hgt = dlg.offsetHeight;
      const left = Math.max(8, Math.min(b.right - w, window.innerWidth - w - 8));
      const top = Math.max(8, Math.min(b.bottom + 6, window.innerHeight - hgt - 8));
      dlg.style.cssText = `margin:0;position:fixed;inset:${top}px auto auto ${left}px`;
    }
    dlg.querySelector('.pt-tool')?.focus();
  }
  // "מהיומן, נבדק 29.12".
  const sourceLine = (s) => (s.source ? `${s.source}${s.checked && !s.pending ? `, נבדק ${dayText(s.checked)}` : ''}` : '');
  const short = (t) => (t.length > 22 ? `${t.slice(0, 21)}…` : t);
  // The compact view: one cell per domain.
  function domainCell(r, key) {
    const d = r.domains.find((x) => x.key === key);
    const tone = { done: 'ok', late: 'late', stuck: HOT, missing: HOT, work: 'part', none: 'open' }[d.state] || 'open';
    const face = d.state === 'done' ? '✓' : d.state === 'late' ? 'באיחור' : d.state === 'stuck' ? 'תקוע' : d.state === 'missing' ? 'חסר' : `${d.done}/${d.of}`;
    return h('button', { type: 'button', class: `pt-cell is-${tone}`, 'aria-label': `${r.name}, ${d.name}: ${face}${d.lateText ? `, ${d.lateText}` : ''}`, onclick: () => { tab = key; render(); } },
      h('span', { class: 'pt-face' }, face), d.lateText ? h('span', { class: 'pt-sub is-late' }, d.lateText) : d.when ? h('span', { class: 'pt-sub' }, d.when) : null);
  }
  function legend() {
    return h('ul', { class: 'pt-legend', 'aria-label': 'מקרא' },
      h('li', {}, h('i', { class: 'is-ok' }), 'בוצע'), h('li', {}, h('i', { class: 'is-part' }), 'בעבודה / חלקי'),
      SHOW_LATE ? h('li', {}, h('i', { class: 'is-late' }), 'באיחור, תקוע או חסר') : null, h('li', {}, h('i', { class: 'is-open' }), 'עוד לא הגיע הזמן'));
  }

  // ── A card per client (the phone) ──
  function card(r) {
    const top = lateIn(r)[0];
    const ks = worldDomains();
    const tiles = ks ? ks.map((k) => PHONE_TILES.find(([x]) => x === k) || [k, domainOf(k).name]) : PHONE_TILES;
    const next = r.next && (!ks || ks.includes(r.next.domain)) ? r.next : null;
    return h('article', { class: 'pt-card', 'data-k': r.id },
      h('div', { class: 'pt-card-head' },
        h('button', { type: 'button', class: 'pt-cn', 'aria-haspopup': 'dialog', onclick: (e) => openTools(r, e.currentTarget) }, r.name),
        h('div', { class: 'pt-tags' }, ...r.tags.map((t) => h('span', { class: `pt-tag${t === 'שנתי' || t === 'חצי שנתי' ? ' is-year' : ''}` }, t))),
        h('div', { class: 'pt-dates' }, datesText(r))),
      top ? h('p', { class: 'pt-card-late' }, `באיחור: ${top.text}`) : next ? h('p', { class: 'pt-card-next' }, `הבא: ${next.text}`) : h('p', { class: 'pt-card-next' }, mayHl || !r.highlights ? 'הכול לפי התוכנית' : r.highlights),
      mayHl || r.highlights ? h('div', { class: 'pt-card-hl' }, h('span', { class: 'pt-card-hl-l' }, 'דגש: '), hlFace(r)) : null,
      ks ? null : h('div', { class: 'pt-card-counts' }, countBox(r, 'pkg.videos', 'סרטונים'), countBox(r, 'pkg.graphics', 'גרפיקות')),
      h('div', { class: 'pt-card-steps' }, ...tiles.map(([k, label]) => {
        const d = r.domains.find((x) => x.key === k);
        const tone = { done: 'ok', late: 'late', stuck: HOT, missing: HOT, work: 'part' }[d.state] || 'open';
        const face = d.state === 'done' ? '✓' : d.state === 'late' ? 'באיחור' : d.state === 'stuck' ? 'תקוע' : d.state === 'missing' ? 'חסר' : d.target && d.state === 'none' ? `יעד ${dayText(d.target)}` : d.state === 'work' ? `${d.done}/${d.of}` : '-';
        return h('button', { type: 'button', class: `pt-tile is-${tone}`, onclick: () => openMap(r, k) }, h('span', {}, label), h('b', {}, face));
      })),
      h('div', { class: 'pt-card-links' },
        h('a', { class: 'btn btn-sm btn-ghost', href: ganttUrl(r.id) }, 'גאנט'),
        h('a', { class: 'btn btn-sm btn-ghost', href: contentUrl(r.id) }, 'תכנים'),
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => openMap(r) }, 'כל השלבים')));
  }
  function countBox(r, id, label) {
    const c = r.steps[id].count;
    return h('button', { type: 'button', class: 'pt-count-box', onclick: () => openStep(r, id) }, h('span', {}, label),
      c?.total ? h('span', {}, h('b', { class: 'num' }, c.done === null ? '?' : String(c.done)), ` מתוך ${c.total}`) : h('span', {}, 'לא ידוע'));
  }

  // ── A domain's tab: every client, the target and the actual ──
  function domainView(key) {
    return h('div', { class: 'pt-main', 'data-k': `view-${key}` }, band ? domainHead(key) : null, tools(key), h('div', { id: 'pt-body', 'data-k': 'body' }, domainBody(key)));
  }
  // A domain's head on its tab (Ofir's layout): the title, its target, "הפרוטוקול: איך עושים" (our protocol's
  // processes behind each step, to read; marking is in the table) and "אחראים" (the step settings; the
  // managers change them on "הגדרות שלבים").
  function domainHead(key) {
    const d = shownDomain(key);
    const rule = DOMAINS.find((x) => x.key === key)?.rule;
    const target = rule ? `היעד: ${rule.days ? `עד ${rule.days} ימי עבודה` : 'באותו יום'} ${rule.from === 'shoot' ? 'מיום הצילום' : 'מהעסקה'}.` : '';
    const owners = [...new Set(d.steps.flatMap((s) => ownerWords(s.id, settingRows).split(', ').filter(Boolean)))].join(', ');
    const procs = (s) => (s.procs || []).map((id) => PROCESSES.find((p) => p.id === id)).filter(Boolean);
    const how = d.steps.map((s, i) => h('li', {}, h('b', {}, `${i + 1}. ${s.label}`),
      ...procs(s).map((p) => h('span', { class: 'pt-how-p' }, ` · תהליך ${p.num}: ${p.title}${p.what ? `. ${firstLine(p.what)}` : ''}`)),
      !procs(s).length ? h('span', { class: 'pt-how-p' }, ' · מסמנים בטבלה.') : null));
    return h('div', { class: 'pt-ah', 'data-k': `head-${key}` },
      h('div', { class: 'pt-ah-main' },
        h('h2', { id: `pt-h-${key}` }, `${d.no}. ${tabName(d)}`),
        target ? h('p', { class: 'pt-ah-sub' }, target) : null,
        h('details', { class: 'pt-how' }, h('summary', {}, 'הפרוטוקול: איך עושים, בלי לסמן'), h('ol', {}, ...how))),
      h('div', { class: 'pt-owners' }, h('span', { class: 'pt-owners-l', id: `pt-own-${key}` }, 'אחראים'),
        h('div', { class: 'pt-owners-v', role: 'note', 'aria-labelledby': `pt-own-${key}` }, owners || 'המנהלים'),
        isTableManager(viewer) ? h('a', { class: 'pt-owners-go', href: 'owner.html#settings' }, 'שינוי בהגדרות שלבים') : null));
  }
  const firstLine = (t) => { const s = String(t).split(/[.!?]\s/)[0]; return s.length > 140 ? `${s.slice(0, 139)}…` : s.replace(/\.$/, ''); };
  function domainBody(key) {
    const d = band ? shownDomain(key) : domainOf(key);
    const order = new Map(shownRows(key).map((r, i) => [r.id, i]));
    const list = domainRows(table.rows, key).filter((x) => order.has(x.row.id));
    if (band) list.sort((a, b) => order.get(a.row.id) - order.get(b.row.id)); // the band's chosen order
    if (!list.length) return h('p', { class: 'pt-empty' }, 'אין לקוחות שמתאימים לסינון');
    const notes = (r) => d.steps.map((s) => r.steps[s.id]).filter((s) => s.note).map((s) => `${s.short || s.label}: ${s.note}`).join(' · ');
    if (band) return bandDomainTable(d, list, notes);
    return h('div', { class: wrapClass(' pt-dwrap'), tabindex: '0', role: 'region', 'aria-label': `${d.name}: כל הלקוחות` },
      h('table', { class: 'pt-table pt-domain' },
        h('thead', {}, h('tr', {}, h('th', { class: 'pt-client', scope: 'col' }, 'לקוח'), ...d.steps.map((s) => h('th', { scope: 'col' }, s.short || s.label)),
          h('th', { scope: 'col' }, 'יעד'), h('th', { scope: 'col' }, 'בפועל'), h('th', { scope: 'col' }, 'מצב'), h('th', { scope: 'col', class: 'pt-hl-h' }, 'הערות'))),
        h('tbody', {}, ...list.map(({ row: r, domain: x }) => h('tr', { 'data-k': r.id },
          clientCell(r),
          ...d.steps.map((s) => h('td', {}, ...cellKids(r, s.id))),
          h('td', { class: 'pt-when' }, x.target ? dayText(x.target) : '-'),
          h('td', { class: 'pt-when' }, x.actual ? dayText(x.actual) : '-'),
          h('td', { class: `pt-when${x.lateDays ? ' is-late' : ''}` }, x.lateText || (x.state === 'done' ? 'הושלם' : STATE_WORDS[x.state] || (x.state === 'late' ? 'באיחור' : ''))),
          h('td', { class: 'pt-hl' }, notes(r)))))));
  }

  // Ofir's domain table: the client, the target, the actual, "איפה זה עומד", the numbered steps, the notes.
  // A domain with a target has "יעד", "בפועל" and "איפה זה עומד"; the package's counts stand first where Ofir has them.
  const COUNT_COLS = { setup: [['pkg.graphics', 'גרפיקות שבוצעו']], edit: [['pkg.videos', 'סרטונים שבוצעו']], ops: [['pkg.videos', 'סרטונים שבוצעו'], ['pkg.graphics', 'גרפיקות שבוצעו']] };
  function bandDomainTable(d, list, notes) {
    const timed = !!DOMAINS.find((x) => x.key === d.key)?.rule;
    const counts = COUNT_COLS[d.key] || [];
    return h('div', { class: wrapClass(' pt-dwrap'), tabindex: '0', role: 'region', 'aria-label': `${d.name}: כל הלקוחות` },
      h('table', { class: 'pt-table pt-domain' },
        h('thead', {}, h('tr', {}, h('th', { class: 'pt-client', scope: 'col' }, 'לקוח'),
          ...counts.map(([, t]) => h('th', { scope: 'col' }, t)),
          ...(timed ? [h('th', { scope: 'col' }, 'יעד'), h('th', { scope: 'col' }, 'בפועל'), h('th', { scope: 'col' }, 'איפה זה עומד')] : []),
          ...d.steps.map((s, i) => h('th', { scope: 'col' }, `${i + 1}. ${s.short || s.label}`)),
          h('th', { scope: 'col', class: 'pt-hl-h' }, 'הערות'))),
        h('tbody', {}, ...list.map(({ row: r, domain: x }) => h('tr', { 'data-k': r.id },
          clientCell(r),
          ...counts.map(([id]) => h('td', { class: 'pt-stepc pt-cntc' }, ...cellKids(r, id))),
          ...(timed ? [h('td', { class: 'pt-when' }, x.target ? dayText(x.target) : '-'),
            h('td', { class: 'pt-when' }, x.actual ? dayText(x.actual) : '-'),
            h('td', { class: 'pt-when pt-where' }, x.lateText || (x.state === 'done' ? 'הושלם' : STATE_WORDS[x.state] || (x.state === 'late' ? 'בעבודה' : '')) || '-')] : []),
          ...d.steps.map((s) => h('td', { class: 'pt-stepc' }, ...cellKids(r, s.id))),
          h('td', { class: 'pt-hl' }, notes(r) || ''))))));
  }

  // ── "תלונות לקוח": every complaint, its status and who handles it ──
  function complaintsView() {
    const names = new Map(data.clients.map((c) => [c.id, c.business || c.name || '']));
    const order = { open: 0, check: 1, handled: 2 };
    const list = [...data.complaints].sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || String(b.on_date || '').localeCompare(String(a.on_date || '')));
    const t = q.trim();
    const shown = t ? list.filter((c) => `${names.get(c.client_id) || ''} ${c.about || ''} ${c.said || ''}`.includes(t)) : list;
    return h('div', { class: 'pt-main', 'data-k': 'view-complaints' },
      band ? domainHead('complaints') : null,
      h('div', { class: 'pt-tools' }, h('input', { class: 'input pt-q', id: 'pt-q', type: 'search', placeholder: 'חיפוש תלונה', 'aria-label': 'חיפוש תלונה', value: q, oninput: (e) => { q = e.target.value; render(); } }),
        mayMark('complaints') ? h('button', { type: 'button', class: 'btn btn-sm', id: 'pt-cr-new', onclick: () => openComplaint(null) }, 'תלונה חדשה') : null),
      data.missing.complaints ? h('p', { class: 'pt-empty' }, 'רשימת התלונות עוד לא הופעלה במערכת.')
        : !shown.length ? h('p', { class: 'pt-empty' }, 'אין תלונות')
          : h('ul', { class: 'pt-cr-list' }, ...shown.map((c) => h('li', { class: `pt-cr is-${c.status}` },
            h('div', { class: 'pt-cr-main' },
              h('div', { class: 'pt-cr-top' }, h('b', {}, names.get(c.client_id) || 'לקוח'), c.on_date ? h('span', { class: 'pt-sub' }, dayText(c.on_date)) : null, c.about ? h('span', { class: 'pt-cr-about' }, c.about) : null),
              c.said ? h('p', { class: 'pt-cr-said' }, c.said) : null,
              c.what ? h('p', { class: 'pt-cr-what' }, `מה נעשה: ${c.what}`) : null),
            h('div', { class: 'pt-cr-side' },
              h('span', { class: `pt-cr-st is-${c.status}` }, (COMPLAINT_STATUS.find(([k]) => k === c.status) || [, c.status])[1]),
              h('span', { class: 'pt-sub' }, c.handler ? `מטפל: ${PEOPLE[c.handler]?.name || c.handler}` : 'אין מטפל'),
              mayMark('complaints') ? h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => openComplaint(c) }, 'עריכה') : null)))));
  }
  function openComplaint(c) {
    const isNew = !c;
    const row = c ? { ...c } : { client_id: '', on_date: new Date().toISOString().slice(0, 10), about: '', said: '', status: 'open', handler: '', what: '' };
    const err = h('p', { class: 'err', role: 'alert', hidden: true });
    const sel = (id, label, opts, value) => h('div', { class: 'field' }, h('label', { for: id }, label),
      h('select', { class: 'input', id }, ...opts.map(([k, t]) => { const o = h('option', { value: k }, t); if (k === value) o.selected = true; return o; })));
    const txt = (id, label, value, area = false) => h('div', { class: 'field' }, h('label', { for: id }, label),
      area ? h('textarea', { class: 'input', id, rows: '3', maxlength: '1000' }, value || '') : h('input', { class: 'input', id, value: value || '', maxlength: '160' }));
    const clients = [...data.clients].filter((x) => x.status === 'active' || x.status === 'ending').sort((a, b) => String(a.business || a.name).localeCompare(String(b.business || b.name), 'he'));
    fill(dlg,
      h('form', { method: 'dialog', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const v = (id) => dlg.querySelector(`#${id}`).value.trim();
        const out = { ...row, client_id: v('pt-cr-client'), about: v('pt-cr-about'), said: v('pt-cr-said'), status: v('pt-cr-status'), handler: v('pt-cr-handler') || null, what: v('pt-cr-what') || null };
        if (!out.client_id) { err.textContent = 'בחרו לקוח'; err.hidden = false; return; }
        if (isNew) out.id = `web-${globalThis.crypto?.randomUUID?.() || Date.now()}`;
        const btn = dlg.querySelector('[type="submit"]');
        btn.disabled = true;
        try {
          const saved = await saveComplaint(out);
          const keep = saved || out;
          data.complaints = [...data.complaints.filter((x) => x.id !== keep.id), keep];
          compute();
          dlg.close();
          toast('התלונה נשמרה');
          render();
        } catch (ex) { err.textContent = errorText(ex); err.hidden = false; btn.disabled = false; }
      } },
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, isNew ? 'תלונה חדשה' : 'תלונה'), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        sel('pt-cr-client', 'לקוח', [['', 'בחרו לקוח'], ...clients.map((x) => [x.id, x.business || x.name])], row.client_id),
        txt('pt-cr-about', 'על מה', row.about), txt('pt-cr-said', 'מה הלקוח אמר', row.said, true),
        sel('pt-cr-status', 'מצב', COMPLAINT_STATUS, row.status),
        sel('pt-cr-handler', 'מי מטפל', [['', 'עוד לא נקבע'], ...HANDLERS.map((k) => [k, PEOPLE[k].name])], row.handler || ''),
        txt('pt-cr-what', 'מה נעשה', row.what, true), err),
      h('div', { class: 'dlg-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => dlg.close() }, 'ביטול'), h('button', { type: 'submit', class: 'btn btn-primary' }, 'שמירה'))));
    dlg.showModal();
  }

  // ── "הצעות שנשלחו": sent and not signed, no amounts ──
  function quotesView() {
    if (data.missing.quotes) return h('p', { class: 'pt-empty', 'data-k': 'view-quotes' }, 'לא הצלחנו לטעון את ההצעות.');
    const list = sentQuotes(data.quotes, new Date(), { nameOf: who, business: (x) => x.company || x.client_name });
    if (!list.length) return h('p', { class: 'pt-empty', 'data-k': 'view-quotes' }, 'אין הצעות שמחכות לחתימה');
    return h('div', { class: 'pt-main', 'data-k': 'view-quotes' },
      h('p', { class: 'pt-count', role: 'status' }, list.length === 1 ? 'הצעה אחת מחכה לחתימה' : `${list.length} הצעות מחכות לחתימה`),
      h('div', { class: wrapClass(' pt-qwrap'), tabindex: '0', role: 'region', 'aria-label': 'הצעות שנשלחו' },
        h('table', { class: 'pt-table pt-quotes' },
          h('thead', {}, h('tr', {}, ...['עסק', 'נשלחה', 'על ידי', 'מצב', 'ימים מאז', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, ...list.map((x) => h('tr', {},
            h('th', { scope: 'row', class: 'pt-qname' }, x.business),
            h('td', { 'data-l': 'נשלחה' }, x.sent ? dayText(x.sent) : '-'),
            h('td', { 'data-l': 'על ידי' }, x.by || '-'),
            h('td', { 'data-l': 'מצב' }, h('span', { class: `pt-qst is-${x.state}` }, x.stateText)),
            h('td', { 'data-l': 'ימים מאז', class: x.old && SHOW_LATE ? 'is-late' : null }, x.days === null ? '-' : x.days === 0 ? 'היום' : x.days === 1 ? 'יום אחד' : `${x.days} ימים`),
            h('td', {}, x.token ? h('a', { class: 'btn btn-sm btn-ghost', href: quoteLink(x.token), target: '_blank', rel: 'noopener' }, 'פתיחה') : null)))))));
  }

  // ── The step's panel: state, date, note, link; the history; back to the system's value ──
  // One save path for the panel, "להחזיר לערך הקודם" and "חזרה לנתון מהמערכת". Before writing, the
  // step's latest mark is read again: if someone saved it since the panel opened, what they saved is
  // shown and the save waits for a second "שמירה". A failed save keeps its message, and the mark
  // stays on screen as "לא נשמר" with "לנסות שוב".
  const latestOf = (rows, r, id) => latestBy((rows || []).filter((m) => m.client_id === r.id && m.step === id), () => 'k').get('k') || null;
  async function writeMark(mark, { seen, err, btn, force }) {
    btn.disabled = true;
    err.hidden = true;
    let fresh = null;
    try { fresh = latestOf(await loadProcessMarks([mark.client_id]), { id: mark.client_id }, mark.step); } catch { fresh = undefined; }
    if (!force && fresh && String(fresh.id) !== String(seen?.id ?? '')) {
      const said = fresh.note === AUTO_NOTE ? 'הנתון מהמערכת' : STATE_WORDS[fresh.state] || fresh.state;
      err.textContent = `${who(fresh.by_email)} שמר/ה בינתיים: ${said}${fresh.note && fresh.note !== AUTO_NOTE ? ` (${fresh.note})` : ''}. ללחוץ שוב על "שמירה" כדי לשמור בכל זאת.`;
      err.hidden = false;
      btn.disabled = false;
      btn.dataset.force = '1';
      if (fresh && !data.marks.some((m) => String(m.id) === String(fresh.id))) { data.marks.push(fresh); compute(); render(); }
      return false;
    }
    try {
      const saved = await saveProcessMark(mark);
      data.marks.push(saved && saved.step ? saved : { ...mark, source: 'manual', at: new Date().toISOString() });
      pending = pending.filter((m) => !(m.client_id === mark.client_id && m.step === mark.step));
      compute();
      dlg.close();
      toast('הסימון נשמר');
      render();
      return true;
    } catch (ex) {
      err.textContent = `לא נשמר: ${errorText(ex)}. הסימון נשאר בטבלה כ"לא נשמר", ואפשר לנסות שוב.`;
      err.hidden = false;
      btn.disabled = false;
      pending = [...pending.filter((m) => !(m.client_id === mark.client_id && m.step === mark.step)), mark];
      compute();
      render();
      return false;
    }
  }
  function openStep(r, id) {
    if (!mayMark(id)) { openStepRead(r, id); return; }
    const s = r.steps[id];
    const step = stepOf(id);
    const dom = domainOf(step.domain);
    const seen = latestOf(data.marks, r, id);
    const history = markHistory(data.marks, r.id, id, { nameOf: who });
    let chosen = s.manual ? s.state : null;
    const err = h('p', { class: 'err', role: 'alert', hidden: true });
    const btns = h('div', { class: 'pt-states', role: 'group', 'aria-label': 'מצב' }, ...STATES.map((k) => h('button', {
      type: 'button', class: 'chip', 'data-state': k, 'aria-pressed': String(chosen === k),
      onclick: (e) => {
        chosen = k;
        for (const b of btns.children) b.setAttribute('aria-pressed', String(b.dataset.state === k));
        const d = dlg.querySelector('#pt-s-date');
        if (k === 'done' && !d.value) d.value = new Date().toISOString().slice(0, 10);
        e.currentTarget.focus();
      },
    }, STATE_WORDS[k])));
    const late = s.lateDays && !finished(s.state);
    const sideBtn = (label, mark) => h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: (e) => writeMark(mark, { seen, err, btn: e.currentTarget, force: e.currentTarget.dataset.force === '1' }) }, label);
    fill(dlg,
      h('form', { method: 'dialog', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        if (!chosen) { err.textContent = 'בחרו מצב'; err.hidden = false; return; }
        const note = dlg.querySelector('#pt-s-note').value.trim();
        const link = dlg.querySelector('#pt-s-link').value.trim();
        if (chosen === 'stuck' && !note) { err.textContent = 'תקוע צריך הערה: מה תקוע ולמה'; err.hidden = false; dlg.querySelector('#pt-s-note').focus(); return; }
        if (link && !/^https:\/\//.test(link)) { err.textContent = 'קישור מתחיל ב-https://'; err.hidden = false; return; }
        const btn = dlg.querySelector('[type="submit"]');
        await writeMark({ client_id: r.id, step: id, state: chosen, done_on: dlg.querySelector('#pt-s-date').value || null, note: note || null, link: link || null },
          { seen, err, btn, force: btn.dataset.force === '1' });
      } },
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, r.name), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        h('p', { class: 'pt-dlg-sub' }, `${dom.no}. ${dom.name} - ${s.label}${s.owner ? ` · אחראי: ${PEOPLE[s.owner]?.name || s.owner}` : ''}`),
        opensRow(r, id),
        h('p', {}, h('b', {}, late ? `באיחור, ${s.lateText}` : s.stateText), s.text ? ` · ${s.text}` : ''),
        s.source ? h('p', { class: 'pt-sub' }, `המקור: ${sourceLine(s)}`) : null,
        s.manual && s.auto ? h('p', { class: 'pt-sub' }, `מהמערכת: ${STATE_WORDS[s.auto.state] || ''}${s.auto.text ? `, ${s.auto.text}` : ''}${s.auto.source ? ` (${s.auto.source})` : ''}`) : null,
        s.note ? h('p', {}, `הערה: ${s.note}`) : null,
        s.link ? h('p', {}, h('a', { href: s.link, target: '_blank', rel: 'noopener' }, 'פתיחת המסמך')) : null,
        step.manual && !s.manual ? h('p', { class: 'pt-sub' }, 'שלב שאין לו תהליך במערכת: מסמנים אותו כאן.') : null,
        s.manual && !s.pending ? h('div', { class: 'pt-side-acts' }, sideBtn('חזרה לנתון מהמערכת', { client_id: r.id, step: id, state: 'none', done_on: null, note: AUTO_NOTE, link: null })) : null,
        btns,
        h('div', { class: 'field' }, h('label', { for: 'pt-s-date' }, 'תאריך ביצוע'), h('input', { class: 'input', id: 'pt-s-date', type: 'date', value: s.manual && s.date ? s.date : '' })),
        h('div', { class: 'field' }, h('label', { for: 'pt-s-note' }, 'הערה'), h('textarea', { class: 'input', id: 'pt-s-note', rows: '3', maxlength: '1000' }, s.manual ? s.note || '' : '')),
        h('div', { class: 'field' }, h('label', { for: 'pt-s-link' }, 'קישור למסמך'), h('input', { class: 'input', id: 'pt-s-link', dir: 'ltr', inputmode: 'url', placeholder: 'https://', value: s.manual ? s.link || '' : '' })),
        err,
        history.length ? h('details', { class: 'pt-hist' }, h('summary', {}, `היסטוריה (${history.length})`),
          h('ol', {}, ...history.map((x, i) => h('li', {},
            h('span', {}, `${x.by}: ${x.from} ← ${x.to}`), h('span', { class: 'pt-sub' }, `${dayText(String(x.at).slice(0, 10))}${x.note ? ` · ${x.note}` : ''}`),
            i === 0 ? sideBtn('להחזיר לערך הקודם', previousMark(history, 0)) : null)))) : null),
      h('div', { class: 'dlg-foot' },
        opensOf(r, id).length ? null : toolLink(r, id),
        h('a', { class: 'btn btn-ghost', href: clientUrl(r.id) }, 'כרטיס הלקוח'),
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => dlg.close() }, 'ביטול'),
        h('button', { type: 'submit', class: 'btn btn-primary' }, s.pending ? 'לנסות שוב' : 'שמירה'))));
    dlg.showModal();
  }

  // A step that is someone else's ("הטבלה שלי"): what it says, who marks it, and no way to change it.
  function openStepRead(r, id) {
    const s = r.steps[id];
    const dom = domainOf(stepOf(id).domain);
    const late = s.lateDays && !finished(s.state);
    const owners = ownerWords(id, settingRows);
    fill(dlg,
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, r.name), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        h('p', { class: 'pt-dlg-sub' }, `${dom.no}. ${dom.name} - ${s.label}${owners ? ` · אחראי: ${owners}` : ''}`),
        opensRow(r, id),
        h('p', {}, h('b', {}, late ? `באיחור, ${s.lateText}` : s.stateText), s.text ? ` · ${s.text}` : ''),
        s.source ? h('p', { class: 'pt-sub' }, `המקור: ${sourceLine(s)}`) : null,
        s.note ? h('p', {}, `הערה: ${s.note}`) : null,
        h('p', { class: 'pt-readonly', role: 'note' }, owners ? `את השלב הזה מסמן/ת ${owners}. אפשר רק לראות.` : 'את השלב הזה מסמנים המנהלים. אפשר רק לראות.')),
      h('div', { class: 'dlg-foot' },
        opensOf(r, id).length ? null : toolLink(r, id),
        h('a', { class: 'btn btn-ghost', href: clientUrl(r.id) }, 'כרטיס הלקוח'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => dlg.close() }, 'סגירה')));
    dlg.showModal();
  }

  // The step's own pages (section 175), first in its panel: one button each.
  function opensRow(r, id) {
    const list = opensOf(r, id);
    return list.length ? h('div', { class: 'pt-opens', role: 'group', 'aria-label': 'פתיחה' },
      ...list.map((t) => h('a', { class: 'btn btn-sm pt-tool-go pt-open', 'data-tool': t.key, href: t.href }, t.label))) : null;
  }
  // "פתיחת <tool>": the page the step is worked in, when it has one and this person may open it (app/pt-tools.js).
  function toolLink(r, id) {
    const t = stepTool(viewer, id, r.id, { vault });
    return t ? h('a', { class: 'btn btn-ghost pt-tool-go', 'data-tool': t.key, href: t.href }, t.text) : null;
  }

  // ── A client's tools: a button per page this person may open (a computer: beside the name; a phone: from below) ──
  function openTools(r, from) {
    const row = table.rows.find((x) => x.id === r.id) || r;
    const list = clientTools(viewer, row.id, { vault });
    fill(dlg,
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, row.name), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body' },
        h('ul', { class: 'pt-tools-list', 'aria-label': 'פתיחה' }, ...list.map((t) => h('li', {}, h('a', { class: 'btn pt-tool', 'data-tool': t.key, href: t.href }, t.label)))),
        h('button', { type: 'button', class: 'btn btn-ghost pt-tool-map', onclick: () => openMap(row) }, 'כל השלבים של הלקוח')));
    // A computer: next to the name (RTL: its right edge on the name's right edge), inside the screen.
    popNear(from);
  }

  // ── The client's map: every domain, the next step, what is late ──
  function openMap(r, focusKey = null) {
    const row = table.rows.find((x) => x.id === r.id) || r;
    if (dlg.open) dlg.close();
    fill(dlg,
      h('div', { class: 'dlg-head' }, h('h2', { id: 'pt-dlg-h' }, row.name), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
      h('div', { class: 'dlg-body pt-map' },
        h('p', { class: 'pt-sub' }, `${row.tags.join(' · ')} · ${datesText(row)}`),
        lateIn(row).length ? h('p', { class: 'pt-map-late' }, `באיחור: ${lateIn(row).map((x) => x.text).join(' · ')}`) : null,
        row.next && (!worldDomains() || worldDomains().includes(row.next.domain)) ? h('p', { class: 'pt-map-next' }, `הבא: ${row.next.text}`) : null,
        row.highlights ? h('p', { class: 'pt-map-hl' }, `דגשים: ${row.highlights}`) : null,
        h('ol', { class: 'pt-map-list' }, ...row.domains.filter((d) => !worldDomains() || worldDomains().includes(d.key)).map((d) => h('li', { class: `pt-map-d is-${!SHOW_LATE && d.state === 'stuck' ? 'open' : d.state}`, id: `pt-map-${d.key}` },
          h('div', { class: 'pt-map-dh' }, h('b', {}, `${d.no}. ${d.name}`), h('span', { class: d.lateDays ? 'is-late' : 'pt-sub' }, d.lateText || d.when || (d.state === 'done' ? 'הושלם' : ''))),
          // A step shown inside this domain in the person's world (Anna's and Nadia's accesses in "5. הקמה").
          h('ul', {}, ...[...(worldNow()?.extra[d.key] || []), ...d.steps].map((id) => {
            const s = row.steps[id];
            return h('li', {}, h('button', { type: 'button', class: 'pt-map-step', onclick: () => openStep(row, id) },
              h('span', { class: `pt-dot is-${finished(s.state) ? 'ok' : s.lateDays ? 'late' : s.state === 'work' ? 'part' : ['stuck', 'missing'].includes(s.state) ? HOT : 'open'}` }),
              h('span', {}, s.label), h('span', { class: 'pt-sub' }, [s.value && !COUNT_STEPS.has(id) ? s.value : '', s.text || s.stateText].filter(Boolean).join(' · '))));
          })))))),
      h('div', { class: 'dlg-foot' },
        h('a', { class: 'btn btn-ghost', href: ganttUrl(row.id) }, 'גאנט'),
        h('a', { class: 'btn btn-ghost', href: contentUrl(row.id) }, 'תכנים'),
        h('a', { class: 'btn', href: clientUrl(row.id) }, 'כרטיס הלקוח')));
    dlg.showModal();
    if (focusKey) dlg.querySelector(`#pt-map-${focusKey}`)?.scrollIntoView({ block: 'center' });
  }

  // ── Live: every ~30 seconds while on screen; never while a panel is open, the table is dragged or
  // a field is typed in (the next round draws what came) ──
  const typing = () => {
    const a = document.activeElement;
    return !!a && el.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(a.type)));
  };
  const busy = () => el.hidden || document.hidden || dlg.open || dragging;
  function tick() {
    if (busy()) return;
    load().then(() => { if (!busy() && !typing()) render(); });
  }
  window.addEventListener('resize', fit);
  return {
    // Called on every drawing of the page: draws only when the tab is opened (the timer keeps it fresh).
    async show() {
      el.hidden = false;
      if (timer) return;
      timer = setInterval(tick, REFRESH_MS);
      if (!table) { render(); await load(); }
      render();
    },
    hide() { clearInterval(timer); timer = null; },
    // For the tests and the MCP tools later: the computed table as it is now.
    snapshot: () => table,
  };
}
