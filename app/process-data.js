// Data for the management table ("טבלת ניהול", 30.12.2026; docs/ops.md, section 164): the marks per client
// and step, the automatic evidence beside them, the proposals from WhatsApp, and the clients' complaints with
// their history (supabase/migrations/20270103100000_process_table.sql). Row level security decides who reads
// and writes; who and when, and whether it came from Claude, are stamped by the database. Nothing here
// deletes: a mark is a new row (the latest per client and step is the current one).
// Each function returns plain rows, or throws an Error with a Hebrew message (err.code: the database's).
import { supabase } from './supa.js';
import { isStep, MARK_STATES, PROPOSAL_STATUS, COMPLAINT_STATUS, textProblem, TEXT_WORDS, TEXT_MAX, ABOUT_MAX, HANDLER_MAX, NOTE_MAX, isDay } from './process-rules.js';

const PAGE = 1000;
const IDS_CHUNK = 150; // client ids per request (the address stays short)
export const MARK_COLS = 'id, client_id, step, state, done_on, note, link, source, by_email, at, update_id';
export const EVIDENCE_COLS = 'id, client_id, kind, value, checked_at, source, by_email, at, update_id';
export const PROPOSAL_COLS = 'id, client_id, kind, text, on_date, status, decided_by, decided_at, source, created_by, at';
export const COMPLAINT_COLS = 'id, client_id, on_date, about, said, status, handler, what, level, source, created_by, at, updated_by, updated_at';
export const COMPLAINT_LOG_COLS = 'id, complaint_id, client_id, action, row, source, by_email, at';

export const WORDS = {
  missing: 'טבלת הניהול עוד לא הופעלה במערכת.',
  denied: 'אין הרשאה לפעולה הזו.',
  load: 'הטעינה לא הצליחה. נסו שוב.',
  save: 'השמירה לא הצליחה. נסו שוב.',
  repeat: 'העדכון הזה כבר נשמר.',
  decided: 'ההצעה הזו כבר טופלה.',
  bad_step: 'שלב לא מוכר.',
  bad_state: 'מצב לא מוכר.',
  stuck_note: 'ב"תקוע" כותבים מה תקוע.',
  bad_date: 'התאריך לא תקין.',
  bad_link: 'הקישור צריך להתחיל ב-https://',
  bad_status: 'סטטוס לא מוכר.',
  no_client: 'חסר לקוח.',
};
// Object.hasOwn is missing on older Safari.
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const missingTable = (e) => ['42P01', 'PGRST205'].includes(e?.code) || /does not exist|Could not find the table/i.test(String(e?.message || ''));
function fail(error, words) {
  const text = missingTable(error) ? WORDS.missing : error?.code === '42501' ? WORDS.denied : error?.code === '23505' ? WORDS.repeat : words;
  return Object.assign(new Error(text), { code: error?.code || 'error' });
}
const bad = (key) => Object.assign(new Error(WORDS[key] || TEXT_WORDS[key] || WORDS.save), { code: key });

// The functions on a given client (the page's supabase, or a fake in the tests).
export function makeProcessData(db) {
  async function all(build) {
    let out = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await build().range(from, from + PAGE - 1);
      if (error) throw fail(error, WORDS.load);
      out = out.concat(data || []);
      if (!data || data.length < PAGE) return out;
    }
  }
  // Every row of a table, or only of these clients (in chunks).
  async function byClients(table, cols, clientIds, order = 'at') {
    const build = (ids) => () => {
      let q = db.from(table).select(cols);
      if (ids) q = q.in('client_id', ids);
      return q.order(order, { ascending: true });
    };
    if (!Array.isArray(clientIds)) return all(build(null));
    const ids = [...new Set(clientIds.filter(Boolean))];
    let out = [];
    for (let i = 0; i < ids.length; i += IDS_CHUNK) out = out.concat(await all(build(ids.slice(i, i + IDS_CHUNK))));
    return out;
  }
  async function one(query, words) {
    const { data, error } = await query;
    if (error) throw fail(error, words);
    return Array.isArray(data) ? data : data ? [data] : [];
  }

  return {
    // The marks, oldest first (the latest per client and step is the current one: latestBy in process-rules.js).
    loadProcessMarks: (clientIds) => byClients('process_marks', MARK_COLS, clientIds),

    // A new mark. "תקוע" needs a note; a link is https.
    async saveProcessMark({ client_id, step, state, done_on = null, note = null, link = null } = {}) {
      if (!client_id) throw bad('no_client');
      if (!isStep(step)) throw bad('bad_step');
      if (!has(MARK_STATES, state)) throw bad('bad_state');
      const n = String(note ?? '').trim();
      if (state === 'stuck' && !n) throw bad('stuck_note');
      if (n.length > NOTE_MAX) throw bad('too_long');
      if (done_on && !isDay(done_on)) throw bad('bad_date');
      const l = String(link ?? '').trim();
      if (l && !/^https:\/\/\S+$/.test(l)) throw bad('bad_link');
      const rows = await one(db.from('process_marks').insert({ client_id, step, state, done_on: done_on || null, note: n || null, link: l || null }).select(MARK_COLS), WORDS.save);
      return rows[0] || null;
    },

    loadEvidence: (clientIds) => byClients('process_evidence', EVIDENCE_COLS, clientIds),

    // Proposals, newest first; { status } one of waiting / approved / rejected, or all.
    async loadProposals({ status = 'waiting' } = {}) {
      if (status && !has(PROPOSAL_STATUS, status)) throw bad('bad_status');
      const rows = await all(() => {
        let q = db.from('process_proposals').select(PROPOSAL_COLS);
        if (status) q = q.eq('status', status);
        return q.order('at', { ascending: false });
      });
      return rows;
    },

    // A person's decision, in the app, once.
    async decideProposal(id, decision) {
      if (decision !== 'approved' && decision !== 'rejected') throw bad('bad_status');
      const rows = await one(db.from('process_proposals').update({ status: decision }).eq('id', id).eq('status', 'waiting').select(PROPOSAL_COLS), WORDS.save);
      if (!rows.length) throw bad('decided');
      return rows[0];
    },

    // A highlight ("דגש") written in the table (the owner, 30.12.2026; docs/ops.md, section 173): a new proposal
    // row (the database makes it wait) and at once its approval by the same person, so it is the client's
    // current highlight. Only the managers may (public.is_manager(): the owners, Irit, Ofir, Lior). If the
    // approval fails the row stays waiting, and shows in "הצעות מהוואטסאפ מחכות לאישור".
    async saveHighlight({ client_id, text } = {}) {
      if (!client_id) throw bad('no_client');
      const t = String(text ?? '').trim();
      const p = textProblem(t, { max: TEXT_MAX });
      if (p) throw bad(p);
      const id = `web-dg-${client_id}-${Date.now().toString(36)}`;
      const made = await one(db.from('process_proposals').insert({ id, client_id, kind: 'דגש', text: t, status: 'waiting' }).select(PROPOSAL_COLS), WORDS.save);
      const rows = await one(db.from('process_proposals').update({ status: 'approved' }).eq('id', id).eq('status', 'waiting').select(PROPOSAL_COLS), WORDS.save);
      if (!rows.length) throw bad('decided');
      return { ...(made[0] || { id, client_id, kind: 'דגש', text: t }), ...rows[0] };
    },

    // The complaints, newest first; { clientId } for one client.
    async loadComplaints({ clientId = null } = {}) {
      return all(() => {
        let q = db.from('client_complaints').select(COMPLAINT_COLS);
        if (clientId) q = q.eq('client_id', clientId);
        return q.order('on_date', { ascending: false }).order('at', { ascending: false });
      });
    },

    // A new complaint (no id, or an id not there yet) or a change of one (its id). Never deleted.
    async saveComplaint(row = {}) {
      const r = row || {};
      const patch = {};
      for (const [k, max] of [['about', ABOUT_MAX], ['said', TEXT_MAX], ['what', TEXT_MAX], ['handler', HANDLER_MAX]]) {
        if (r[k] === undefined) continue;
        const v = String(r[k] ?? '').trim();
        const p = textProblem(v, { max, required: false });
        if (p) throw bad(p);
        patch[k] = v || null;
      }
      if (r.status !== undefined) {
        if (!has(COMPLAINT_STATUS, r.status)) throw bad('bad_status');
        patch.status = r.status;
      }
      if (r.on_date !== undefined) {
        if (r.on_date && !isDay(r.on_date)) throw bad('bad_date');
        if (r.on_date) patch.on_date = r.on_date;
      }
      if (r.level !== undefined && r.level !== null) {
        const lv = Number(r.level);
        if (!Number.isInteger(lv) || lv < 0 || lv > 4) throw bad('bad_status');
        patch.level = lv;
      }
      if (r.id) {
        const changed = await one(db.from('client_complaints').update(patch).eq('id', r.id).select(COMPLAINT_COLS), WORDS.save);
        if (changed.length) return changed[0];
      }
      if (!r.client_id) throw bad('no_client');
      const id = r.id || `cr-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8)}`;
      const made = await one(db.from('client_complaints').insert({ id, client_id: r.client_id, ...patch }).select(COMPLAINT_COLS), WORDS.save);
      return made[0] || null;
    },

    // Every change of one complaint, oldest first.
    loadComplaintLog: (id) => all(() => db.from('client_complaints_log').select(COMPLAINT_LOG_COLS).eq('complaint_id', id).order('at', { ascending: true })),
  };
}

const live = makeProcessData(supabase);
// One named export each (tests/modules-parse.test.mjs reads them).
export const loadProcessMarks = live.loadProcessMarks;
export const saveProcessMark = live.saveProcessMark;
export const loadEvidence = live.loadEvidence;
export const loadProposals = live.loadProposals;
export const decideProposal = live.decideProposal;
export const saveHighlight = live.saveHighlight;
export const loadComplaints = live.loadComplaints;
export const saveComplaint = live.saveComplaint;
export const loadComplaintLog = live.loadComplaintLog;
