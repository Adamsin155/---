// placeholder, replaced by agent C's file at merge
// The four tables of "טבלת ניהול" (docs/ops.md, section 164). Only the signatures the screen
// (app/process-table-ui.js) calls; agent C writes the real module.
import { supabase, sessionEmail } from './supa.js';

const fail = (error, words) => { if (error) throw new Error(words); };
const byClients = (q, ids) => (ids && ids.length ? q.in('client_id', ids) : q);

export async function loadProcessMarks(clientIds = null) {
  const { data, error } = await byClients(supabase.from('process_marks').select('id, client_id, step, state, done_on, note, link, source, by_email, at').order('at', { ascending: true }), clientIds);
  fail(error, 'לא הצלחנו לטעון את הסימונים של הטבלה');
  return data || [];
}
export async function saveProcessMark({ client_id, step, state, done_on = null, note = null, link = null }) {
  if (state === 'stuck' && !String(note || '').trim()) throw new Error('תקוע צריך הערה: מה תקוע ולמה');
  const by_email = await sessionEmail().catch(() => null);
  const { data, error } = await supabase.from('process_marks').insert({ client_id, step, state, done_on, note, link, source: 'manual', by_email }).select().single();
  fail(error, 'הסימון לא נשמר. נסו שוב');
  return data;
}
export async function loadEvidence(clientIds = null) {
  const { data, error } = await byClients(supabase.from('process_evidence').select('id, client_id, kind, value, checked_at, source, by_email, at').order('at', { ascending: true }), clientIds);
  fail(error, 'לא הצלחנו לטעון את מה שנבדק');
  return data || [];
}
export async function loadProposals({ status = null } = {}) {
  let q = supabase.from('process_proposals').select('id, client_id, kind, text, on_date, status, decided_by, decided_at, created_by, at').order('at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  fail(error, 'לא הצלחנו לטעון את ההצעות');
  return data || [];
}
export async function decideProposal(id, status) {
  const decided_by = await sessionEmail().catch(() => null);
  const { error } = await supabase.from('process_proposals').update({ status, decided_by, decided_at: new Date().toISOString() }).eq('id', id);
  fail(error, 'ההחלטה לא נשמרה. נסו שוב');
}
export async function loadComplaints({ clientId = null } = {}) {
  let q = supabase.from('client_complaints').select('id, client_id, on_date, about, said, status, handler, what, level, created_by, at').order('on_date', { ascending: false });
  if (clientId) q = q.eq('client_id', clientId);
  const { data, error } = await q;
  fail(error, 'לא הצלחנו לטעון את התלונות');
  return data || [];
}
export async function saveComplaint(row) {
  const { data, error } = await supabase.from('client_complaints').upsert(row).select().single();
  fail(error, 'התלונה לא נשמרה. נסו שוב');
  return data;
}
export async function loadComplaintLog(id) {
  const { data, error } = await supabase.from('client_complaints_log').select('*').eq('complaint_id', id).order('at', { ascending: false });
  fail(error, 'לא הצלחנו לטעון את ההיסטוריה');
  return data || [];
}
