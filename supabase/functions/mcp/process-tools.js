// The management table's tools of the mcp function ("טבלת ניהול", 30.12.2026; docs/ops.md, section 164): what
// Ofir's Claude reads and writes so his scheduled scans (WhatsApp, Yogev's Meta, Metricool) land in the system
// instead of files on his computer. Plain JavaScript, so node tests run it whole (tests/mcp-process.test.mjs).
//
//   - who: the owners and the managers who may connect (Ofir, Irit, Lior; mayProcess). The handler lists and
//     runs these tools for them alone, and the database's gate (public.mcp_request_gate(),
//     supabase/migrations/20270103100000_process_table.sql) opens these tables to the owners and managers only;
//   - every write goes with the person's own token: row level security, and the stamps (by_email, and source
//     'claude' for a connected app, shown as "קלוד, בשם אופיר") are the database's. Never the service key;
//   - every write carries a stable id (update_id, or the proposal's / complaint's id): sent again, nothing is
//     written and the answer says it was already recorded;
//   - clients by their id in the system (a uuid), never by name;
//   - automatic evidence never replaces a mark: it is kept beside it. A Claude mark does not replace a
//     person's mark unless replace_manual is said;
//   - no delete tool, no tool that decides a proposal, no message to a client; no price, amount, phone,
//     email, user name or password goes in or out (contract_terms and vault_status hold none).
import { STEP_IDS, isStep, stepWords, MARK_STATES, ACCESS_STATES, ACCESS_NETWORKS, CAMPAIGN_STATES, TALK_BY, PROPOSAL_KINDS, COMPLAINT_STATUS, textProblem, TEXT_WORDS, TEXT_MAX, ABOUT_MAX, HANDLER_MAX, NOTE_MAX, authorWords, isDay, isMonth, isUuid, isStableId, latestBy } from '../_shared/app/process-rules.js';
import { contractSummary, fileCounts } from '../_shared/app/contract-summary.js';
import { clientState } from '../_shared/app/protocol-logic.js';
import { monthTarget } from '../_shared/app/edit-count.js';
import { dayKeyIL } from '../_shared/app/tz.js';
import { PEOPLE } from '../_shared/app/protocol.js';
import { withoutMoney } from '../ask/tools.js';

// ── Who ─────────────────────────────────────
// Besides the owners: the managers who may connect Claude (app/mcp-logic.js MCP_PEOPLE).
export const PROCESS_PEOPLE = ['ofir', 'irit', 'lior'];
export const mayProcess = ({ owner, me } = {}) => owner === true || PROCESS_PEOPLE.includes(me);

// ── What a connected app's token may do in the database with these tools (the gate's lists) ──
// tests/sql/process-table.test.mjs holds these equal to public.mcp_request_gate().
export const PROCESS_GATE = {
  read: ['process_marks', 'process_evidence', 'process_proposals', 'client_complaints', 'client_complaints_log'],
  insert: ['process_marks', 'process_evidence', 'process_proposals', 'client_complaints'],
  update: ['client_complaints'],
  rpcs: ['access_status_overview'],
};
// Read besides: what every switched-on person reads (TABLES in ../ask/tools.js).
const READ_TABLES = ['clients', 'protocol_checks', 'client_files', 'client_gantt', 'client_tasks', ...PROCESS_GATE.read];
export function guardProcess(client) {
  const allowed = (table, op) => (op === 'select' ? READ_TABLES : PROCESS_GATE[op] || []).includes(table);
  return {
    from(table) {
      const q = client.from(table);
      const wrap = (op) => (...args) => {
        if (!allowed(table, op)) throw Object.assign(new Error(`not allowed: ${op} ${table}`), { code: 'not_allowed' });
        if (op === 'select' && (typeof args[0] !== 'string' || args[0].includes('*'))) throw new Error('name the columns');
        return q[op](...args);
      };
      return { select: wrap('select'), insert: wrap('insert'), update: wrap('update') };
    },
    rpc(fn, args) {
      if (!PROCESS_GATE.rpcs.includes(fn)) throw Object.assign(new Error(`not allowed: rpc ${fn}`), { code: 'not_allowed' });
      return client.rpc(fn, args);
    },
  };
}

// ── Small helpers ──────────────────────────────
class Refusal extends Error {
  constructor(text, code = 'refused', extra = {}) { super(text); this.code = code; this.extra = extra; }
}
const refuse = (text, code, extra) => { throw new Refusal(text, code, extra); };
async function rows(query) {
  const { data, error } = await query;
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  return Array.isArray(data) ? data : data ? [data] : [];
}
const PAGE = 1000;
const PAGES_MAX = 30;
async function allRows(build) {
  const out = [];
  for (let p = 0; p < PAGES_MAX; p += 1) {
    const got = await rows(build().range(p * PAGE, p * PAGE + PAGE - 1));
    out.push(...got);
    if (got.length < PAGE) break;
  }
  return out;
}
const label = (c) => (c.business && c.business !== c.name ? `${c.name} (${c.business})` : c.name);
const nameOf = (ctx) => (ctx.person ? PEOPLE[ctx.person]?.name || ctx.person : 'הבעלים');
const author = (ctx) => authorWords('claude', nameOf(ctx));
const today = (ctx) => dayKeyIL(ctx.now());
const dm = (day) => (isDay(day) ? `${Number(day.slice(8, 10))}.${Number(day.slice(5, 7))}` : '');
const textCheck = (v, opts) => { const p = textProblem(v, opts); if (p) refuse(TEXT_WORDS[p] || TEXT_WORDS.too_long, p === 'too_long' || p === 'empty' ? 'bad_input' : 'personal_details'); };
const MAX_IDS = 200;

const CLIENT_LITE = 'id, name, business, status, archived_at';
// As the card reads a client for its contract summary (never phone, notes or email).
const CLIENT_COLS = 'id, name, business, package_name, shoot_type, characterizer, has_logo, editor_name, deal_at, char_at, shoot_at, contract_end, status, quote_id, created_at, links, deliverables, rounds, editor, editor2, editor_split, protocol_version, archived_at, landing, landed_at, landing_slot';
const isCurrent = (c) => !c.archived_at && (c.status === 'active' || c.status === 'ending');

// The client ids asked for: a list of uuids, at most MAX_IDS. null = every current client.
function idsOf(raw, { required = false } = {}) {
  if (raw === undefined || raw === null) { if (required) refuse('צריך מספר לקוח במערכת (client_id).', 'bad_input'); return null; }
  const list = Array.isArray(raw) ? raw : [raw];
  if (!list.length || list.length > MAX_IDS) refuse(`בין 1 ל-${MAX_IDS} לקוחות.`, 'bad_input');
  const bad = list.filter((x) => !isUuid(x));
  if (bad.length) refuse('לקוח מזוהה לפי המספר שלו במערכת (uuid), לא לפי שם.', 'bad_client_id');
  return [...new Set(list.map((x) => String(x).toLowerCase()))];
}
async function clientsOf(ctx, ids, cols = CLIENT_LITE) {
  if (ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) out.push(...await rows(ctx.db.from('clients').select(cols).in('id', ids.slice(i, i + 100))));
    return out;
  }
  return (await allRows(() => ctx.db.from('clients').select(cols).order('name'))).filter(isCurrent);
}
async function oneClient(ctx, id) {
  if (!isUuid(id)) refuse('לקוח מזוהה לפי המספר שלו במערכת (uuid), לא לפי שם.', 'bad_client_id');
  const [c] = await clientsOf(ctx, [String(id).toLowerCase()]);
  if (!c) refuse('לא נמצא לקוח עם המספר הזה (או שאין הרשאה לראות אותו).', 'not_found');
  return c;
}
// Rows of a table for these clients (in chunks of 100), or all.
async function ofClients(ctx, table, cols, ids) {
  if (!ids) return allRows(() => ctx.db.from(table).select(cols).order('client_id'));
  const out = [];
  for (let i = 0; i < ids.length; i += 100) out.push(...await allRows(() => ctx.db.from(table).select(cols).in('client_id', ids.slice(i, i + 100)).order('client_id')));
  return out;
}

// ── Read 1. contract_terms: quantities and dates, never a price ──
const CHECK_COLS = 'client_id, item_key, state, note, by_email, at';
const n = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
async function contractTerms(ctx, a) {
  const ids = idsOf(a.client_ids);
  const now = ctx.now();
  const list = await clientsOf(ctx, ids, CLIENT_COLS);
  const cids = list.map((c) => c.id);
  const [checkRows, fileRows] = await Promise.all([
    cids.length ? ofClients(ctx, 'protocol_checks', CHECK_COLS, cids) : [],
    cids.length ? ofClients(ctx, 'client_files', 'client_id, kind, deleted_at', cids).catch(() => null) : [],
  ]);
  const checks = {};
  for (const r of checkRows) (checks[r.client_id] ||= {})[r.item_key] = r;
  const out = list.map((c) => {
    const d = c.deliverables || {};
    const sum = contractSummary(c, clientState(c, checks[c.id] || {}, now), checks[c.id] || {}, { files: fileRows ? fileCounts(fileRows, c.id) : null, now });
    const perMonth = monthTarget(c, now);
    return {
      client_id: c.id,
      name: label(c),
      package: c.package_name || null,
      start: c.deal_at ? dayKeyIL(new Date(c.deal_at)) : null,
      end: c.contract_end || null,
      videos: n(d.videos), graphics: n(d.graphics), shoot_days: n(d.shoot_days), photo_days: n(d.photo_days) || undefined,
      videos_per_month: perMonth,
      shoot_every_month: d.shoot_monthly === true || undefined,
      // What the agreement grants against what was done (the card's own count).
      items: sum.items.map((x) => ({ what: x.short, in_agreement: x.total, done: x.done, left: x.left })),
      // Lines added by hand, only when their words hold no sum.
      extras: sum.extras.filter((x) => !textProblem(x, { max: 200 })),
    };
  });
  // The last net: no money key, whatever the rows held.
  return { clients: out.length, rows: withoutMoney(out), unknown: ids ? ids.filter((id) => !list.some((c) => c.id === id)) : undefined };
}

// ── Read 2. vault_status: per network only ok / missing / broken / linked / new ──
async function vaultStatus(ctx, a) {
  const ids = idsOf(a.client_ids);
  const list = await clientsOf(ctx, ids);
  const { data, error } = await ctx.db.rpc('access_status_overview');
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  const by = {};
  for (const r of Array.isArray(data) ? data : []) {
    const net = ACCESS_NETWORKS.includes(r?.network) ? r.network : 'other';
    const st = ACCESS_STATES.includes(r?.status) ? r.status : 'broken';
    const had = (by[r?.client_id] ||= {})[net];
    // Two rows of one network: the worse one shows.
    const rank = { broken: 0, missing: 1, new: 2, linked: 3, ok: 4 };
    if (!had || rank[st] < rank[had]) by[r.client_id][net] = st;
  }
  return {
    clients: list.length,
    meaning: { ok: 'יש גישה', linked: 'משויך לאסטרטג במטא', new: 'התקבל מהלקוח, לא נבדק', missing: 'חסר', broken: 'לא עובד' },
    rows: list.map((c) => ({ client_id: c.id, name: label(c), networks: by[c.id] || {} })),
  };
}

// ── Read 3-4. process_table / process_client (the table's own function, app/process-table.js) ──
// WIRING AFTER MERGE (agent B writes app/process-table.js): add 'process-table.js' to ENTRIES in
// scripts/sync-functions.mjs, run it, and replace this loader with a static import from
// '../_shared/app/process-table.js'. The path is built here so this file loads before that module exists.
const TABLE_MODULE = ['..', '_shared', 'app', 'process-table.js'].join('/');
export async function loadTableModule() {
  try { return await import(TABLE_MODULE); } catch { return null; }
}
const MARK_COLS = 'id, client_id, step, state, done_on, note, link, source, by_email, at';
const EVIDENCE_COLS = 'id, client_id, kind, value, checked_at, source, at';
const COMPLAINT_COLS = 'id, client_id, on_date, about, said, status, handler, what, level, source, at, updated_at';
const PROPOSAL_COLS = 'id, client_id, kind, text, on_date, status, source, at';
async function tableData(ctx, ids) {
  const clients = await clientsOf(ctx, ids, CLIENT_COLS);
  const cids = clients.map((c) => c.id);
  if (!cids.length) return { clients, checks: [], marks: [], evidence: [], complaints: [], proposals: [], gantt: [] };
  const [checks, marks, evidence, complaints, proposals, gantt] = await Promise.all([
    ofClients(ctx, 'protocol_checks', CHECK_COLS, cids),
    ofClients(ctx, 'process_marks', MARK_COLS, cids),
    ofClients(ctx, 'process_evidence', EVIDENCE_COLS, cids),
    ofClients(ctx, 'client_complaints', COMPLAINT_COLS, cids),
    ofClients(ctx, 'process_proposals', PROPOSAL_COLS, cids),
    ofClients(ctx, 'client_gantt', 'client_id, kind, state, day', cids).catch(() => []),
  ]);
  return { clients, checks, marks, evidence, complaints, proposals, gantt };
}
async function processTableTool(ctx, a, one = false) {
  const mod = ctx.tableModule !== undefined ? ctx.tableModule : await loadTableModule();
  const ids = one ? [(await oneClient(ctx, a.client_id)).id] : idsOf(a.client_ids);
  const data = await tableData(ctx, ids);
  if (!mod || typeof mod.processTable !== 'function') {
    // Until the table's function is wired: what the scans need, as rows (the open complaints, the waiting proposals).
    const names = Object.fromEntries(data.clients.map((c) => [c.id, label(c)]));
    return {
      table_ready: false,
      note: 'מסך הטבלה עוד לא חובר לשרת. אלה התלונות הפתוחות וההצעות שמחכות.',
      complaints: data.complaints.filter((x) => x.status !== 'handled' || one).map((x) => ({ id: x.id, client_id: x.client_id, client: names[x.client_id], on_date: x.on_date, about: x.about, said: x.said, status: x.status, handler: x.handler, what: x.what })),
      proposals_waiting: data.proposals.filter((x) => x.status === 'waiting').map((x) => ({ id: x.id, client_id: x.client_id, client: names[x.client_id], kind: x.kind, text: x.text, on_date: x.on_date })),
    };
  }
  const table = await mod.processTable(data, { now: ctx.now(), domain: a.domain, owner: a.owner, late_only: a.late_only === true, changed_since: a.changed_since, history: one });
  return withoutMoney(table);
}

// ── Write 1. process_mark ──────────────────────
async function processMark(ctx, a) {
  const c = await oneClient(ctx, a.client_id);
  if (!isStep(a.step) || a.step === 'complaints') refuse(`שלב לא מוכר. אחד מאלה: ${STEP_IDS.filter((s) => s !== 'complaints').join(', ')}.`, 'bad_step');
  if (!Object.prototype.hasOwnProperty.call(MARK_STATES, a.state)) refuse('מצב לא מוכר.', 'bad_state');
  if (!isStableId(a.update_id)) refuse('חסר מזהה עדכון קבוע (update_id).', 'bad_update_id');
  const note = String(a.note ?? '').trim();
  if (a.state === 'stuck' && !note) refuse('ב"תקוע" כותבים מה תקוע (note).', 'bad_input');
  if (note) textCheck(note, { max: NOTE_MAX });
  if (a.done_on !== undefined && a.done_on !== null && !isDay(a.done_on)) refuse('התאריך בצורה YYYY-MM-DD.', 'bad_date');
  const link = String(a.link ?? '').trim();
  if (link && (!/^https:\/\/\S+$/.test(link) || link.length > 500)) refuse('הקישור צריך להתחיל ב-https://', 'bad_link');
  const [had] = await rows(ctx.db.from('process_marks').select('id').eq('update_id', a.update_id).limit(1));
  if (had) return { done: 'העדכון הזה כבר נרשם. לא נרשם שוב.', repeat: true };
  const marks = await rows(ctx.db.from('process_marks').select(MARK_COLS).eq('client_id', c.id).eq('step', a.step).order('at', { ascending: false }).limit(1));
  const last = marks[0];
  if (last && last.source === 'manual' && a.replace_manual !== true) {
    refuse(`בשלב הזה יש סימון של אדם (${MARK_STATES[last.state] || last.state}${last.done_on ? `, ${dm(last.done_on)}` : ''}). הוא לא מוחלף בלי replace_manual: true, ורק אם האדם ביקש.`, 'manual_mark');
  }
  const words = `${label(c)}: "${stepWords(a.step)}" יסומן "${MARK_STATES[a.state]}"${a.done_on ? ` (${dm(a.done_on)})` : ''}${note ? `, הערה: "${note}"` : ''}${link ? ', עם קישור' : ''}. יירשם: ${author(ctx)}.`;
  if (a.dry_run !== false) return { preview: words };
  const { error } = await ctx.db.from('process_marks').insert({ client_id: c.id, step: a.step, state: a.state, done_on: a.done_on || null, note: note || null, link: link || null, update_id: a.update_id }).select('id');
  if (error?.code === '23505') return { done: 'העדכון הזה כבר נרשם. לא נרשם שוב.', repeat: true };
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  return { done: `נרשם. ${words.replace('יסומן', 'סומן').replace('יירשם', 'נרשם')}` };
}

// ── Write 2. process_evidence_update (many clients at once) ──
const EVIDENCE_MAX = 60;
const count = (v) => Number.isInteger(v) && v >= 0 && v <= 999;
// One kind's value as sent, checked: { value } or { error }.
function evidenceValue(kind, v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: `${kind}: צריך אובייקט.` };
  if (kind === 'access') {
    const out = {};
    for (const [net, st] of Object.entries(v)) {
      if (!ACCESS_NETWORKS.includes(net)) return { error: `access: רשת לא מוכרת (${String(net).slice(0, 20)}).` };
      if (!ACCESS_STATES.includes(st)) return { error: `access: מצב לא מוכר ל-${net}.` };
      out[net] = st;
    }
    return Object.keys(out).length ? { value: out } : { error: 'access: ריק.' };
  }
  if (kind === 'campaign') {
    const extra = Object.keys(v).filter((k) => !['state', 'last_created'].includes(k));
    if (extra.length) return { error: 'campaign: רק state ו-last_created (בלי סכומים).' };
    if (!Object.prototype.hasOwnProperty.call(CAMPAIGN_STATES, v.state)) return { error: 'campaign.state: on, off, none או unknown.' };
    if (v.last_created !== undefined && v.last_created !== null && !isDay(v.last_created)) return { error: 'campaign.last_created: YYYY-MM-DD.' };
    return { value: { state: v.state, ...(v.last_created ? { last_created: v.last_created } : {}) } };
  }
  if (kind === 'month') {
    const out = {};
    for (const [m, x] of Object.entries(v)) {
      if (!isMonth(m)) return { error: 'month: מפתח בצורה YYYY-MM.' };
      if (!x || typeof x !== 'object') return { error: `month.${m}: צריך אובייקט.` };
      const keys = Object.keys(x).filter((k) => ['published_or_scheduled', 'scheduled', 'failed'].includes(k));
      if (keys.length !== Object.keys(x).length || !keys.length || !keys.every((k) => count(x[k]))) return { error: `month.${m}: published_or_scheduled, scheduled, failed - מספרים שלמים.` };
      if (count(x.scheduled) && count(x.published_or_scheduled) && x.scheduled > x.published_or_scheduled) return { error: `month.${m}: scheduled נכלל ב-published_or_scheduled.` };
      out[m] = Object.fromEntries(keys.map((k) => [k, x[k]]));
    }
    return Object.keys(out).length ? { value: out } : { error: 'month: ריק.' };
  }
  if (kind === 'last_talk') {
    if (!isDay(v.date)) return { error: 'last_talk.date: YYYY-MM-DD.' };
    if (v.by !== undefined && !TALK_BY.includes(v.by)) return { error: 'last_talk.by: client או team.' };
    return { value: { date: v.date, ...(v.by ? { by: v.by } : {}) } };
  }
  return { error: 'סוג לא מוכר.' };
}
const KINDS = ['access', 'campaign', 'month', 'last_talk'];
async function evidenceUpdate(ctx, a) {
  const list = Array.isArray(a.updates) ? a.updates : null;
  if (!list || !list.length || list.length > EVIDENCE_MAX) refuse(`updates: בין 1 ל-${EVIDENCE_MAX} לקוחות.`, 'bad_input');
  const skipped = [];
  const valid = [];
  list.forEach((u, i) => {
    const at = `#${i + 1}`;
    if (!u || typeof u !== 'object') { skipped.push({ at, why: 'לא אובייקט.' }); return; }
    const extra = Object.keys(u).filter((k) => !['client_id', 'update_id', 'checked_at', ...KINDS].includes(k));
    if (extra.length) { skipped.push({ at, why: `שדה שהכלי לא מקבל: ${extra.slice(0, 3).join(', ')}.` }); return; }
    if (!isUuid(u.client_id)) { skipped.push({ at, why: 'client_id: המספר במערכת (uuid).' }); return; }
    if (!isStableId(u.update_id)) { skipped.push({ at, why: 'חסר update_id קבוע.' }); return; }
    if (u.checked_at !== undefined && !isDay(u.checked_at)) { skipped.push({ at, why: 'checked_at: YYYY-MM-DD.' }); return; }
    const kinds = {};
    for (const k of KINDS) {
      if (u[k] === undefined || u[k] === null) continue; // not checked: not sent, the old value stays
      const r = evidenceValue(k, u[k]);
      if (r.error) { skipped.push({ at, why: r.error }); return; }
      kinds[k] = r.value;
    }
    if (!Object.keys(kinds).length) { skipped.push({ at, why: 'אין אף נתון שנבדק.' }); return; }
    valid.push({ client_id: String(u.client_id).toLowerCase(), update_id: u.update_id, checked_at: u.checked_at || today(ctx), kinds, at });
  });
  const ids = [...new Set(valid.map((v) => v.client_id))];
  const clients = ids.length ? await clientsOf(ctx, ids) : [];
  const known = new Set(clients.map((c) => c.id));
  const prior = ids.length ? await ofClients(ctx, 'process_evidence', 'id, client_id, kind, value, at, update_id', ids) : [];
  const latest = latestBy(prior, (r) => `${r.client_id}|${r.kind}`);
  const seen = new Set(prior.map((r) => r.update_id).filter(Boolean));
  const inserts = [];
  let repeats = 0;
  for (const v of valid) {
    if (!known.has(v.client_id)) { skipped.push({ at: v.at, why: 'לא נמצא לקוח עם המספר הזה.' }); continue; }
    for (const [kind, value] of Object.entries(v.kinds)) {
      const uid = `${v.update_id}:${kind}`;
      if (seen.has(uid)) { repeats += 1; continue; }
      seen.add(uid);
      const old = latest.get(`${v.client_id}|${kind}`)?.value;
      // A network or a month that was not checked now keeps its old value.
      const merged = (kind === 'access' || kind === 'month') && old && typeof old === 'object' ? { ...old, ...value } : value;
      inserts.push({ client_id: v.client_id, kind, value: merged, checked_at: v.checked_at, update_id: uid });
    }
  }
  const byKind = Object.fromEntries(KINDS.map((k) => [k, inserts.filter((r) => r.kind === k).length]));
  const summary = { clients: new Set(inserts.map((r) => r.client_id)).size, rows: inserts.length, by_kind: byKind, already_recorded: repeats, skipped: skipped.length ? skipped.slice(0, 30) : undefined };
  const words = `יירשמו נתונים אוטומטיים ל-${summary.clients} לקוחות (${inserts.length} עדכונים: גישות ${byKind.access}, קמפיין ${byKind.campaign}, סרטונים בחודש ${byKind.month}, שיחה אחרונה ${byKind.last_talk}). סימון של אדם לא משתנה: הנתון נשמר לידו.${repeats ? ` ${repeats} כבר נרשמו קודם.` : ''}${skipped.length ? ` ${skipped.length} לא נכנסים (ראו skipped).` : ''} יירשם: ${author(ctx)}.`;
  if (a.dry_run !== false) return { preview: words, summary };
  let written = 0;
  for (let i = 0; i < inserts.length; i += 100) {
    const { error } = await ctx.db.from('process_evidence').insert(inserts.slice(i, i + 100)).select('id');
    if (!error) { written += Math.min(100, inserts.length - i); continue; }
    if (error.code !== '23505') throw Object.assign(new Error('db'), { code: error.code || 'db' });
    // A repeat raced in: one by one, the repeats skipped.
    for (const r of inserts.slice(i, i + 100)) {
      const one = await ctx.db.from('process_evidence').insert(r).select('id');
      if (!one.error) written += 1;
      else if (one.error.code === '23505') summary.already_recorded += 1;
      else throw Object.assign(new Error('db'), { code: one.error.code || 'db' });
    }
  }
  return { done: `נרשמו ${written} עדכונים ל-${summary.clients} לקוחות.${summary.already_recorded ? ` ${summary.already_recorded} כבר נרשמו קודם.` : ''}${skipped.length ? ` ${skipped.length} לא נכנסו.` : ''}`, summary: { ...summary, written } };
}

// ── Write 3. process_proposal_add ──────────────
async function proposalAdd(ctx, a) {
  if (!isStableId(a.id)) refuse('חסר מזהה קבוע להצעה (id), למשל "demo-music-1228".', 'bad_update_id');
  const c = await oneClient(ctx, a.client_id);
  if (!PROPOSAL_KINDS.includes(a.kind)) refuse(`סוג הצעה: ${PROPOSAL_KINDS.join(', ')}.`, 'bad_kind');
  const text = String(a.text ?? '').trim();
  textCheck(text, { max: TEXT_MAX });
  if (a.date !== undefined && !isDay(a.date)) refuse('date בצורה YYYY-MM-DD.', 'bad_date');
  const [had] = await rows(ctx.db.from('process_proposals').select('id, status').eq('id', a.id).limit(1));
  if (had) return { done: 'ההצעה הזו כבר נרשמה. לא נרשמה שוב.', repeat: true };
  const words = `הצעה ל${label(c)} (${a.kind}): "${text}"${a.date ? `, ${dm(a.date)}` : ''}. היא מחכה לאישור של אדם במערכת, ורק אז נכנסת לטבלה. יירשם: ${author(ctx)}.`;
  if (a.dry_run !== false) return { preview: words };
  const { error } = await ctx.db.from('process_proposals').insert({ id: a.id, client_id: c.id, kind: a.kind, text, on_date: a.date || today(ctx) }).select('id');
  if (error?.code === '23505') return { done: 'ההצעה הזו כבר נרשמה. לא נרשמה שוב.', repeat: true };
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  return { done: `נרשמה הצעה ל${label(c)}. היא מחכה לאישור במערכת.` };
}

// ── Write 4-5. Complaints ───────────────────────
function complaintFields(a, { creating }) {
  const out = {};
  for (const [k, col, max] of [['about', 'about', ABOUT_MAX], ['said', 'said', TEXT_MAX], ['what', 'what', TEXT_MAX], ['handler', 'handler', HANDLER_MAX]]) {
    if (a[k] === undefined) continue;
    const v = String(a[k] ?? '').trim();
    if (v) textCheck(v, { max });
    out[col] = v || null;
  }
  if (a.status !== undefined) {
    if (!Object.prototype.hasOwnProperty.call(COMPLAINT_STATUS, a.status)) refuse('status: open (פתוח), check (לבדוק) או handled (טופל).', 'bad_status');
    out.status = a.status;
  } else if (creating) out.status = 'open';
  if (a.level !== undefined && a.level !== null) {
    if (!Number.isInteger(a.level) || a.level < 0 || a.level > 4) refuse('level: 0 עד 4.', 'bad_input');
    out.level = a.level;
  }
  return out;
}
const complaintWords = (f) => [f.about && `על: ${f.about}`, f.said && `הלקוח אמר: "${f.said}"`, f.status && `מצב: ${COMPLAINT_STATUS[f.status]}`, f.handler && `מטפל: ${f.handler}`, f.what && `מה קורה: "${f.what}"`, f.level !== undefined && `רמה ${f.level}`].filter(Boolean).join(', ');
async function complaintAdd(ctx, a) {
  if (!isStableId(a.id)) refuse('חסר מזהה קבוע לתלונה (id), למשל "cr-1229-1".', 'bad_update_id');
  const c = await oneClient(ctx, a.client_id);
  if (a.date !== undefined && !isDay(a.date)) refuse('date בצורה YYYY-MM-DD.', 'bad_date');
  const f = complaintFields(a, { creating: true });
  if (!f.said && !f.about) refuse('כותבים על מה התלונה (about) או מה הלקוח אמר (said).', 'bad_input');
  const [had] = await rows(ctx.db.from('client_complaints').select('id').eq('id', a.id).limit(1));
  if (had) return { done: 'התלונה הזו כבר רשומה. לעדכון שלה: client_complaint_update.', repeat: true };
  const words = `תלונה של ${label(c)}${a.date ? ` מ-${dm(a.date)}` : ''}: ${complaintWords(f)}. נכנסת ישר ל"תלונות לקוח", לא נמחקת, וכל שינוי נשמר. יירשם: ${author(ctx)}.`;
  if (a.dry_run !== false) return { preview: words };
  const { error } = await ctx.db.from('client_complaints').insert({ id: a.id, client_id: c.id, on_date: a.date || today(ctx), ...f }).select('id');
  if (error?.code === '23505') return { done: 'התלונה הזו כבר רשומה. לעדכון שלה: client_complaint_update.', repeat: true };
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  return { done: `התלונה של ${label(c)} נרשמה ב"תלונות לקוח".` };
}
async function complaintUpdate(ctx, a) {
  if (!isStableId(a.id)) refuse('חסר המזהה של התלונה (id).', 'bad_input');
  if (!isStableId(a.update_id)) refuse('חסר מזהה עדכון קבוע (update_id), למשל "cr-1229-1-1230".', 'bad_update_id');
  const f = complaintFields(a, { creating: false });
  if (!Object.keys(f).length) refuse('אין מה לעדכן: status, handler, what, about, said או level.', 'bad_input');
  const [had] = await rows(ctx.db.from('client_complaints_log').select('id').eq('update_id', a.update_id).limit(1));
  if (had) return { done: 'העדכון הזה כבר נרשם. לא נרשם שוב.', repeat: true };
  const [cur] = await rows(ctx.db.from('client_complaints').select('id, client_id, status, handler, what').eq('id', a.id).limit(1));
  if (!cur) refuse('לא נמצאה תלונה עם המזהה הזה.', 'not_found');
  const [c] = await clientsOf(ctx, [cur.client_id]);
  const words = `עדכון התלונה ${a.id}${c ? ` של ${label(c)}` : ''}: ${complaintWords(f)}. הקודם נשמר בהיסטוריה. יירשם: ${author(ctx)}.`;
  if (a.dry_run !== false) return { preview: words };
  const { data, error } = await ctx.db.from('client_complaints').update({ ...f, update_id: a.update_id }).eq('id', a.id).select('id');
  if (error?.code === '23505') return { done: 'העדכון הזה כבר נרשם. לא נרשם שוב.', repeat: true };
  if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
  if (!Array.isArray(data) || !data.length) refuse('התלונה לא עודכנה (אין הרשאה, או שהלקוח בארכיון).', 'not_allowed');
  return { done: `התלונה ${a.id} עודכנה.` };
}

// ── The tools as MCP lists them ────────────────
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const DRY = { type: 'boolean', description: 'true (the default): only a Hebrew preview, nothing is written. false: write it.' };
const UID = str('A stable id of this update (letters, digits, - _ . :), the same every time the same update is sent, e.g. "<client>-<what>-2026-12-29". Sent again, nothing is written twice.');
const CID = str('The client\'s id in the system (uuid, from find_clients or process_table). Never a name.');
const IDS = { type: 'array', items: { type: 'string' }, maxItems: MAX_IDS, description: 'Optional: clients by their id in the system (uuid). Without it: every current client.' };
const ASK_FIRST = 'When the person is in the chat: first call with dry_run: true and show the preview; only after a yes, call again with dry_run: false and the same arguments.';
const SCAN_OK = `${ASK_FIRST} In a scheduled scan the person set up for exactly this (their written scan instructions), dry_run: false directly is allowed.`;
export const PROCESS_TOOLS = [
  {
    name: 'contract_terms', title: 'תנאי ההסכם (בלי מחירים)',
    description: 'Reads, for each client: the package, start (the deal day) and end of the agreement, how many videos, graphics and shoot days the agreement grants, videos per month for a monthly client, and per item what was done and what is left (as the client card counts it). Never a price or an amount.',
    input_schema: { type: 'object', properties: { client_ids: IDS }, additionalProperties: false },
    annotations: { readOnlyHint: true }, read: true, run: contractTerms,
  },
  {
    name: 'vault_status', title: 'מצב הכספת לכל רשת',
    description: 'Reads, for each client, the status of the logins in the vault per network only: ok, linked (the page is linked to Astrateg in Meta), new (received, not checked), missing, broken. Never a user name or a password; a network with no row is simply absent.',
    input_schema: { type: 'object', properties: { client_ids: IDS }, additionalProperties: false },
    annotations: { readOnlyHint: true }, read: true, run: vaultStatus,
  },
  {
    name: 'process_table', title: 'טבלת הניהול',
    description: 'Reads the management table: every client with every step\'s state (the manual mark first, then the automatic data), its target, how late it is in working days, notes, complaints and waiting proposals. Filters: domain, owner (who is responsible), late_only, changed_since (YYYY-MM-DD).',
    input_schema: { type: 'object', properties: { client_ids: IDS, domain: str('Optional: one domain id (pkg, sales, char, sched, setup, scripts, shoot, edit, ops, complaints, keep).'), owner: str('Optional: who is responsible (Hebrew name or key).'), late_only: { type: 'boolean' }, changed_since: str('Optional: YYYY-MM-DD.') }, additionalProperties: false },
    annotations: { readOnlyHint: true }, read: true, run: (ctx, a) => processTableTool(ctx, a, false),
  },
  {
    name: 'process_client', title: 'לקוח אחד בטבלת הניהול, עם היסטוריה',
    description: 'Reads one client of the management table, as process_table, with the history of its marks and complaints.',
    input_schema: { type: 'object', properties: { client_id: CID }, required: ['client_id'], additionalProperties: false },
    annotations: { readOnlyHint: true }, read: true, run: (ctx, a) => processTableTool(ctx, a, true),
  },
  {
    name: 'process_mark', title: 'סימון שלב בטבלת הניהול',
    description: `WRITES: marks one step of one client in the management table: state (none לא סומן, work בעבודה, done בוצע, stuck תקוע - needs a note, missing חסר פרט, na לא רלוונטי), optional done_on (YYYY-MM-DD), note and an https link. Steps: ${STEP_IDS.filter((s) => s !== 'complaints').join(', ')}. A step a person marked is not replaced unless the person asked and replace_manual is true. Recorded as "קלוד, בשם <the person>". ${ASK_FIRST} Never from a scheduled scan.`,
    input_schema: { type: 'object', properties: { client_id: CID, step: { type: 'string', enum: STEP_IDS.filter((s) => s !== 'complaints') }, state: { type: 'string', enum: Object.keys(MARK_STATES) }, done_on: str('Optional: YYYY-MM-DD.'), note: str(`Optional, up to ${NOTE_MAX} characters; required for stuck.`), link: str('Optional: an https link.'), update_id: UID, replace_manual: { type: 'boolean', description: 'Only when the person asked to replace a person\'s mark.' }, dry_run: DRY }, required: ['client_id', 'step', 'state', 'update_id', 'dry_run'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: processMark,
  },
  {
    name: 'process_evidence_update', title: 'עדכון נתונים אוטומטיים בטבלת הניהול',
    description: `WRITES: the automatic data of many clients at once (up to ${EVIDENCE_MAX}), each with its own update_id and checked_at (YYYY-MM-DD): access {network: ok|missing|broken|linked|new} (facebook = the page is in Yogev's business manager; instagram, tiktok = logins in the vault), campaign {state: on|off|none|unknown, last_created: YYYY-MM-DD} (only a campaign with impressions created from the deal day on; never an amount), month {"YYYY-MM": {published_or_scheduled, scheduled, failed}} (videos only; published_or_scheduled includes the scheduled), last_talk {date, by: client|team}. A field that was not checked is not sent, and its old value stays (also a network or a month not sent). Never replaces a person's mark: kept beside it. Bad items are skipped and listed. ${SCAN_OK}`,
    input_schema: { type: 'object', properties: { updates: { type: 'array', maxItems: EVIDENCE_MAX, items: { type: 'object', properties: { client_id: CID, update_id: UID, checked_at: str('YYYY-MM-DD, the day it was checked.'), access: { type: 'object' }, campaign: { type: 'object' }, month: { type: 'object' }, last_talk: { type: 'object' } }, required: ['client_id', 'update_id'], additionalProperties: false } }, dry_run: DRY }, required: ['updates', 'dry_run'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: evidenceUpdate,
  },
  {
    name: 'process_proposal_add', title: 'הצעה מוואטסאפ שמחכה לאישור',
    description: `WRITES: a proposal read in the client's WhatsApp group, which waits for a person to approve it in the system: kind (${PROPOSAL_KINDS.join(', ')}), text up to ${TEXT_MAX} characters (matter-of-fact; no sums or payments, phones, emails, passwords or personal matters: refused), date (YYYY-MM-DD). id: a stable id, e.g. "<client>-music-1228"; the same id again writes nothing. It cannot be approved from here. ${SCAN_OK}`,
    input_schema: { type: 'object', properties: { id: UID, client_id: CID, kind: { type: 'string', enum: PROPOSAL_KINDS }, text: str(`Up to ${TEXT_MAX} characters.`, { maxLength: TEXT_MAX }), date: str('YYYY-MM-DD.'), dry_run: DRY }, required: ['id', 'client_id', 'kind', 'text', 'dry_run'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: proposalAdd,
  },
  {
    name: 'client_complaint_add', title: 'תלונת לקוח חדשה',
    description: `WRITES: a client's complaint into "תלונות לקוח" directly (no approval first): id (stable, e.g. "cr-1229-1"; the same id again writes nothing), client_id, date (the day of the complaint), about (up to ${ABOUT_MAX}), said (what the client said, up to ${TEXT_MAX}), status (open פתוח default, check לבדוק, handled טופל), handler (who handles it, only when clear), what (what is being done, up to ${TEXT_MAX}), level (0-4, optional). A complaint wholly about money, billing or a legal matter does not go here (it is the owner's alone); sums, phones, emails and passwords are refused. Never deleted. ${SCAN_OK}`,
    input_schema: { type: 'object', properties: { id: UID, client_id: CID, date: str('YYYY-MM-DD.'), about: str('', { maxLength: ABOUT_MAX }), said: str('', { maxLength: TEXT_MAX }), status: { type: 'string', enum: Object.keys(COMPLAINT_STATUS) }, handler: str('', { maxLength: HANDLER_MAX }), what: str('', { maxLength: TEXT_MAX }), level: { type: 'integer', minimum: 0, maximum: 4 }, dry_run: DRY }, required: ['id', 'client_id', 'dry_run'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: complaintAdd,
  },
  {
    name: 'client_complaint_update', title: 'עדכון תלונת לקוח',
    description: `WRITES: changes a complaint by its id: status (open, check, handled), handler, what, about, said, level; only the fields sent change, and every change is kept in its history. update_id: a stable id of this change (e.g. "cr-1229-1-1230"); the same again writes nothing. Never deleted. ${SCAN_OK}`,
    input_schema: { type: 'object', properties: { id: str('The complaint\'s id.'), update_id: UID, status: { type: 'string', enum: Object.keys(COMPLAINT_STATUS) }, handler: str('', { maxLength: HANDLER_MAX }), what: str('', { maxLength: TEXT_MAX }), about: str('', { maxLength: ABOUT_MAX }), said: str('', { maxLength: TEXT_MAX }), level: { type: 'integer', minimum: 0, maximum: 4 }, dry_run: DRY }, required: ['id', 'update_id', 'dry_run'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, run: complaintUpdate,
  },
];
export const PROCESS_NAMES = new Set(PROCESS_TOOLS.map((t) => t.name));
export const MCP_PROCESS_TOOLS = PROCESS_TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.input_schema, annotations: t.annotations }));

const WORDS = { not_allowed: 'אין הרשאה לפעולה הזו.', '42501': 'אין הרשאה לפעולה הזו.', '23514': 'הערך לא תקין.', '22001': 'הטקסט ארוך מדי.', '42P01': 'טבלת הניהול עוד לא הופעלה במערכת.', PGRST205: 'טבלת הניהול עוד לא הופעלה במערכת.', PGRST202: 'טבלת הניהול עוד לא הופעלה במערכת.' };
// One call: { text, isError, code } (the code for mcp_usage). ctx: { db: guardProcess(the person's client), now(), person }.
export async function runProcess(ctx, name, args) {
  const tool = PROCESS_TOOLS.find((t) => t.name === name);
  if (!tool) return { text: JSON.stringify({ error: 'unknown tool' }), isError: true, code: 'unknown_tool' };
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const known = Object.keys(tool.input_schema.properties);
  const extra = Object.keys(a).filter((k) => !known.includes(k));
  if (extra.length) return { text: JSON.stringify({ error: 'יש שדה שהכלי לא מקבל.', code: 'unknown_field', fields: extra.map((k) => k.slice(0, 40)).slice(0, 10) }), isError: true, code: 'unknown_field' };
  if (a.dry_run !== undefined && typeof a.dry_run !== 'boolean') return { text: JSON.stringify({ error: 'dry_run הוא true או false.', code: 'bad_input' }), isError: true, code: 'bad_input' };
  try {
    const out = await tool.run(ctx, a);
    if (tool.read) return { text: JSON.stringify(out), isError: false, code: 'ok' };
    if (out.preview) return { text: JSON.stringify({ dry_run: true, nothing_was_changed: true, preview: out.preview, ...(out.summary ? { summary: out.summary } : {}), next: 'Show the person this preview. Only after a yes, call again with dry_run: false.' }), isError: false, code: 'preview' };
    const { done, ...rest } = out;
    return { text: JSON.stringify({ done: true, result: done, ...rest }), isError: false, code: rest.repeat ? 'repeat' : 'ok' };
  } catch (e) {
    if (e instanceof Refusal) return { text: JSON.stringify({ error: e.message, code: e.code, ...e.extra, nothing_was_changed: true }), isError: true, code: String(e.code).slice(0, 32) };
    const code = String(e?.code || 'error').slice(0, 20);
    return { text: JSON.stringify({ error: `הפעולה לא הושלמה. ${WORDS[code] || ''}`.trim(), code }), isError: true, code: code === 'not_allowed' ? 'not_allowed' : 'db_error' };
  }
}
