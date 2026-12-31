// "טבלת ניהול" (the owner, 30.12.2026; docs/ops.md, section 163): every active client and every
// step of the 11 domains on one screen, built over the data the system already has. Nothing is
// marked twice: each step reads the protocol process that already does it (app/protocol.js), the
// package counters ("נערכו": the Drive and the editors' counters, app/tracking-logic.js workDone),
// the shoot days, the vault's statuses (status only), Metricool's month count and what Ofir's
// Claude brought in (public.process_evidence). A mark made in this table (public.process_marks,
// app/process-data.js) beats all of them. A step nothing tells about says "לא ידוע", never 0.
// Late is the protocol's (clientState: status 'overdue') and the domain's own target in business
// days (Sunday-Thursday, app/protocol-logic.js addBusinessDays), written in words.
//
// Pure: no DOM, no database (tests/process-table.test.mjs). The answer is plain JSON, with no
// price, no amount and no login in it: the MCP tools may hand it out as it is (processTable).
import { clientState, addBusinessDays, businessDaysBetween, parseDate, shootHeld, packageDeliverables } from './protocol-logic.js';
import { SHOOT_TYPES } from './protocol.js';
import { contractSummary } from './contract-summary.js';
import { workDone, shootDaysOf } from './tracking-logic.js';
import { contractMonths, monthOfClient, monthOf } from './content-month-logic.js';
import { isMonthly } from './edit-count.js';
import { lastContact } from './health.js';
import { dayKeyIL, daysBetweenIL, partsIL } from './tz.js';
// No lateness in the new system (the owner, 30.12.2026): no late domain, no "באיחור" filter.
import { SHOW_LATE } from './late-view.js';

// ── The domains and their steps (the owner's list of 30.12.2026, in order) ──
// `procs`: the protocol processes that do the step (the first round's); `item`: one mark instead.
// `rule`: the domain's target, business days from `from`. `manual`: no process does it today.
export const DOMAINS = [
  { key: 'pkg', no: 1, name: 'חבילה', steps: [
    { id: 'pkg.videos', label: 'סרטונים' }, { id: 'pkg.graphics', label: 'גרפיקות' }, { id: 'pkg.shootdays', label: 'ימי צילום' },
    { id: 'pkg.campaign', label: 'עשינו קמפיין' }, { id: 'pkg.contract', label: 'חוזה' }, { id: 'pkg.influencers', label: 'משפיענים' },
    { id: 'pkg.extras', label: 'תוספות' }] },
  { key: 'sales', no: 2, name: 'מכירות', steps: [
    { id: 'sales.paid', label: 'סליקה וחוזה', procs: ['p01'] }, { id: 'sales.charcall', label: 'קביעת שיחת אפיון', short: 'שיחת אפיון', procs: ['p03'] }] },
  { key: 'char', no: 3, name: 'אפיון', rule: { from: 'deal', days: 3 }, steps: [
    { id: 'char.done', label: 'אפיון בוצע', procs: ['p04'] }, { id: 'char.access', label: 'גישות התקבלו', short: 'גישות', procs: ['p05'] }] },
  { key: 'sched', no: 4, name: 'קביעת יום צילום', rule: { from: 'deal', days: 10 }, steps: [
    { id: 'sched.date', label: 'תאריך סגור עם כולם', short: 'תאריך סגור', procs: ['p11'] },
    { id: 'sched.cmd', label: 'פקודה להתחיל תסריטים', short: 'פקודה לתסריטים', manual: true }] },
  { key: 'setup', no: 5, name: 'הקמה', rule: { from: 'deal', days: 4 }, steps: [
    { id: 'setup.gfx', label: 'גרפיקות ראשונות', procs: ['p07'] }, { id: 'setup.pages', label: 'עיצוב עמודים', procs: ['p08'] },
    { id: 'setup.metricool', label: 'חיבור למטריקול', short: 'מטריקול', item: 'p06.metricool', procs: ['p06'] }] },
  { key: 'scripts', no: 6, name: 'תסריטים', rule: { from: 'deal', days: 7 }, steps: [
    { id: 'scripts.written', label: 'התסריטים נכתבו', short: 'נכתבו', procs: ['p12'] }, { id: 'scripts.zoom', label: 'זום עם הלקוח', short: 'זום', item: 'p13.zoom', procs: ['p13'] },
    { id: 'scripts.ok', label: 'אישור בכתב', procs: ['p13'] }] },
  { key: 'shoot', no: 7, name: 'יום צילום', rule: { from: 'shoot', days: 0, step: 'shoot.done' }, steps: [
    { id: 'shoot.confirm', label: 'אישור הגעה יום לפני', short: 'אישור הגעה', manual: true },
    { id: 'shoot.done', label: 'צולם והחומרים אצלנו', short: 'צולם', procs: ['p19'] }] },
  { key: 'edit', no: 8, name: 'עריכה', rule: { from: 'shoot', days: 14, step: 'edit.sent' }, steps: [
    { id: 'edit.edited', label: 'נערך', procs: ['p22', 'p24'] }, { id: 'edit.sent', label: 'נשלח ללקוח', procs: ['p26'] },
    { id: 'edit.approved', label: 'הלקוח אישר', procs: ['p27'] }] },
  { key: 'ops', no: 9, name: 'ניהול שוטף', steps: [
    { id: 'ops.gantt', label: 'גאנט מאושר', procs: ['p29'] }, { id: 'ops.scheduled', label: 'תכנים מתוזמנים', short: 'מתוזמנים', procs: ['p28'] },
    { id: 'ops.campaign', label: 'קמפיין פעיל', procs: ['p30'] }, { id: 'ops.talk', label: 'מתי דיברנו לאחרונה', short: 'דיברנו' }] },
  { key: 'complaints', no: 10, name: 'תלונות לקוח', steps: [{ id: 'complaints', label: 'תלונות' }] },
  { key: 'keep', no: 11, name: 'שימור', steps: [{ id: 'keep.upgrade', label: 'הצעת שדרוג', procs: ['p34'] }] },
];
export const STEPS = DOMAINS.flatMap((d) => d.steps.map((s) => ({ ...s, domain: d.key })));
export const stepOf = (id) => STEPS.find((s) => s.id === id) || null;
export const domainOf = (key) => DOMAINS.find((d) => d.key === key) || null;

// The states a step can be in (public.process_marks.state), and 'unknown' for nothing known.
export const STATES = ['none', 'work', 'done', 'stuck', 'missing', 'na'];
export const STATE_WORDS = { none: 'לא סומן', work: 'בעבודה', done: 'בוצע', stuck: 'תקוע', missing: 'חסר פרט', na: 'לא רלוונטי', unknown: 'לא ידוע' };
const FINISHED = new Set(['done', 'na']);
export const finished = (state) => FINISHED.has(state);

// Where a step's value came from.
export const SOURCE = { system: 'מהמערכת', calendar: 'מהיומן', manual: 'ידני', drive: 'מהדרייב והעורכים', metricool: 'לפי Metricool' };
export const claudeSource = (name) => `Claude בשם ${name || 'אופיר'}`;
// "חזרה לנתון מהמערכת": a mark with this note ends the override (the table is append-only; the
// mark before it stays in the history). Its state is 'none'.
export const AUTO_NOTE = '@auto';
export const isClear = (m) => !!m && m.note === AUTO_NOTE;
// Step labels and owners from the office's own settings (app/process-settings.js, when it exists):
// settings(stepId, defaults) -> { label?, owner?, target_days? }. Without it, the defaults.
// (settingsFor answers { label, owners, ownerText, target_days, changed }: an owner only when it was
// changed, a target only when one was set.)
export function labelsOf(settings) {
  if (typeof settings !== 'function') return () => ({});
  return (id) => {
    try {
      const r = settings(id, { label: stepOf(id)?.label }) || {};
      const owner = r.changed ? (r.changed.owner ? r.ownerText : undefined) : r.owner;
      return { label: r.label, owner: owner || undefined, target_days: Number.isInteger(r.target_days) ? r.target_days : null };
    } catch { return {}; }
  };
}

// "עבר יום עבודה אחד", "עברו 5 ימי עבודה" (the owner: late is written in words).
export function lateWords(n) {
  if (!(n > 0)) return '';
  return n === 1 ? 'עבר יום עבודה אחד' : `עברו ${n} ימי עבודה`;
}
// "3.11", with the year when it is not this year's.
export function dayText(key, now = new Date()) {
  if (!key) return '';
  const [y, m, d] = String(key).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return y === Number(dayKeyIL(now).slice(0, 4)) ? `${d}.${m}` : `${d}.${m}.${String(y).slice(2)}`;
}
const keyOf = (v) => { const d = parseDate(v); return d ? dayKeyIL(d) : null; };
const live = (c) => !!c && !c.archived_at && (c.status === 'active' || c.status === 'ending');
const nameOf = (c) => String(c?.business || c?.name || '').trim();
const n0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// The latest row per key of an append-only table (the latest `at` wins; a later id on a tie).
export function latestBy(rows = [], keyFn) {
  const out = new Map();
  for (const r of rows || []) {
    const k = keyFn(r);
    const was = out.get(k);
    if (!was || String(r.at || '') > String(was.at || '') || (String(r.at || '') === String(was.at || '') && n0(r.id) > n0(was.id))) out.set(k, r);
  }
  return out;
}

// ── One step from a protocol process ──
const procState = (state, id) => state?.states?.find((s) => s.proc.id === id) || null;
function fromProcs(step, state, checks) {
  const list = (step.procs || []).map((id) => procState(state, id)).filter(Boolean);
  if (step.item) {
    const c = checks[step.item];
    if (c && FINISHED.has(c.state)) return { state: c.state, date: keyOf(c.at), source: SOURCE.system, late: false };
  }
  if (!list.length) return null;
  const all = list.every((s) => s.complete);
  const late = list.some((s) => s.status === 'overdue');
  const due = list.map((s) => s.dueAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
  if (all) {
    const at = list.map((s) => s.completedAt).filter(Boolean).sort((a, b) => b - a)[0];
    return { state: 'done', date: at ? dayKeyIL(at) : null, source: SOURCE.system, late: false, target: due ? dayKeyIL(due) : null };
  }
  const waiting = list.some((s) => s.status === 'client');
  const touched = list.some((s) => s.touched || s.resolved > 0);
  return {
    state: waiting || touched ? 'work' : 'none', source: SOURCE.system, late, dueAt: due, target: due ? dayKeyIL(due) : null,
    text: waiting ? 'מחכים ללקוח' : '', waiting,
  };
}

// The influencers of the package, from the shoot type.
function influencers(client) {
  const t = client.shoot_type;
  if (t && SHOOT_TYPES[t]) return { state: 'done', value: t === 'dms' ? 'ד.מ.ס' : SHOOT_TYPES[t].short || SHOOT_TYPES[t].name, text: SHOOT_TYPES[t].name, source: SOURCE.system };
  if (client.deliverables?.shoot_crew) return { state: 'na', text: 'בלי משפיענים', source: SOURCE.system };
  return { state: 'unknown', text: 'לא רשום בכרטיס מי המשפיענים' };
}
const EXTRAS = [['collabs', 'קולאב'], ['stories', 'סטורי'], ['ch14', 'ערוץ 14'], ['monthly', 'צלם חודשי']];
function extras(client) {
  const d = client.deliverables || {};
  const got = EXTRAS.filter(([k]) => n0(d[k]) > 0).map(([k, w]) => `${w} ${n0(d[k])}`);
  return got.length ? { state: 'done', value: '+', text: got.join(', '), source: SOURCE.system } : { state: 'na', text: 'אין תוספות רשומות', source: SOURCE.system };
}
// A count against the package: { done, total } -> the step.
function countStep(done, total, source, contract = null) {
  if (contract !== null && contract !== undefined && total && Number(contract) !== Number(total)) {
    const base = countStep(done, total, source);
    return { ...base, conflict: { contract: Number(contract), card: Number(total) }, text: `בחוזה ${contract}, בכרטיס ${total}. ${base.text}` };
  }
  if (!total) return { state: 'unknown', text: 'הכמות חסרה בכרטיס הלקוח', count: { done: done ?? null, total: null } };
  const d = done ?? null;
  const state = d === null ? 'unknown' : d >= total ? 'done' : d > 0 ? 'work' : 'none';
  return { state, value: d === null ? null : `${d}/${total}`, text: d === null ? `${total} בחבילה, הביצוע לא ידוע` : d >= total ? `${d} מתוך ${total}, הכול בוצע` : `${d} מתוך ${total}, נשארו ${total - d}`, source, count: { done: d, total } };
}
// What Ofir's Claude or Yogev's Meta said about the campaign (process_evidence 'campaign').
function campaignOf(ev, dealKey = null) {
  const raw = ev?.value || {};
  // The connector writes { state, last_created } (app/process-rules.js, agent C's tools).
  const v = { ...raw, created: raw.created ?? raw.last_created };
  const s = String(v.state || v.s || '').toLowerCase();
  // Only a campaign created since the deal, with impressions, counts as "עשינו קמפיין".
  if ((s === 'on' || s === 'off') && dealKey && v.created && String(v.created).slice(0, 10) < dealKey) return { state: 'none', value: 'לא', text: 'יש רק קמפיין ישן, מלפני העסקה' };
  if ((s === 'on' || s === 'off') && v.impressions !== undefined && !(Number(v.impressions) > 0)) return { state: 'none', value: 'לא', text: 'יש קמפיין, אבל בלי חשיפות' };
  if (s === 'on') return { state: 'done', value: 'רץ', text: 'עשינו קמפיין, רץ עכשיו' };
  if (s === 'off') return { state: 'done', value: 'כבוי', text: 'עשינו קמפיין, כרגע כבוי', off: true };
  if (s === 'na') return { state: 'na', text: 'אין קמפיין בחבילה' };
  if (s === 'none' || s === 'no') return { state: 'none', value: 'לא', text: 'עוד לא עשינו קמפיין' };
  return null;
}
// The vault's statuses of the client's networks (status only, never a login).
const NETS = { facebook: 'פייסבוק', instagram: 'אינסטגרם', tiktok: 'טיקטוק' };
// Facebook: the page is in the business portfolio (what Claude read from Yogev's Meta, evidence
// 'access' { facebook: true|false }); Instagram and TikTok: the vault's status 'ok' (or linked).
function accessOf(rows, ev) {
  // The connector writes a status per network ('ok' | 'missing' | 'broken' ...); a boolean is taken too.
  const fbRaw = ev?.value?.facebook;
  const fb = typeof fbRaw === 'boolean' ? fbRaw : typeof fbRaw === 'string' ? ['ok', 'linked'].includes(fbRaw) : null;
  if (fb !== null) {
    const byNet = new Map((rows || []).map((r) => [r.network, r.status]));
    const ok = (n) => (n === 'facebook' ? fb : ['ok', 'linked'].includes(byNet.get(n)));
    const known = (n) => n === 'facebook' || byNet.has(n);
    const missing = Object.keys(NETS).filter((n) => known(n) && !ok(n));
    const unknown = Object.keys(NETS).filter((n) => !known(n));
    if (missing.length) return { state: 'missing', value: `${3 - missing.length - unknown.length} מתוך 3`, text: `חסר: ${missing.map((n) => NETS[n]).join(', ')}`, source: 'מהכספת ומ-Meta', missingAccess: true };
    if (unknown.length) return { state: 'work', text: `לא ידוע: ${unknown.map((n) => NETS[n]).join(', ')}`, source: 'מהכספת ומ-Meta' };
    return { state: 'done', text: 'פייסבוק בפורטפוליו, אינסטגרם וטיקטוק תקינים בכספת', source: 'מהכספת ומ-Meta' };
  }
  if (!rows?.length) return null;
  const bad = rows.filter((r) => r.status === 'broken' || r.status === 'missing');
  const fresh = rows.filter((r) => r.status === 'new');
  if (bad.length) return { state: 'missing', text: `${bad.length === 1 ? 'רשת אחת' : `${bad.length} רשתות`} בלי גישה תקינה בכספת`, source: 'מהכספת', missingAccess: true };
  if (fresh.length) return { state: 'work', text: 'התקבל מהלקוח, עוד לא נבדק', source: 'מהכספת' };
  return { state: 'done', text: 'כל הגישות בכספת תקינות', source: 'מהכספת' };
}
// "דיברנו היום", "דיברנו לפני 3 ימים": up to a week fine, two weeks in work, then missing.
function talkOf(date, now, source) {
  if (!date) return { state: 'unknown', text: 'לא רשום מתי דיברנו' };
  const n = Math.max(0, daysBetweenIL(parseDate(date), now));
  const text = n === 0 ? 'דיברנו היום' : n === 1 ? 'דיברנו אתמול' : `דיברנו לפני ${n} ימים`;
  return { state: n <= 7 ? 'done' : n <= 14 ? 'work' : 'missing', date: keyOf(date), value: n === 0 ? 'היום' : `${n} ימים`, text, source };
}

// A domain's target in business days: the settings screen's target (per step, section 166) when one was
// set — the step the domain is judged by (rule.step), else the largest set on its steps — else its rule.
export function domainDays(d, custom = () => ({})) {
  const ids = d.rule?.step ? [d.rule.step] : d.steps.map((s) => s.id);
  const set = ids.map((id) => custom(id)?.target_days).filter(Number.isInteger);
  return set.length ? Math.max(...set) : d.rule?.days ?? 0;
}

// ── One client ──
// data: { checks, state, marks (Map step -> row), evidence (Map kind -> row), complaints [rows],
//   access [rows], work ({ videos, graphics } or null), month (monthOfClient answer or null),
//   messages, tasks, proposals [approved דגש rows] }
export function clientRow(client, data = {}, now = new Date(), { nameOf: personName = (e) => String(e || '').split('@')[0], settings = null } = {}) {
  const custom = labelsOf(settings);
  const checks = data.checks || {};
  const state = data.state || clientState(client, checks, now);
  const marks = data.marks || new Map();
  const ev = data.evidence || new Map();
  const today = dayKeyIL(now);
  const dealKey = keyOf(client.deal_at);
  const shootKey = keyOf(client.shoot_at);
  const held = shootHeld({ ctx: client, pid: '' }, checks, now);
  const shot = !!held || (shootKey && shootKey < today);

  // The package counts as the contract summary counts them (the card's numbers).
  const summary = contractSummary(client, state, checks, { work: data.work || null, now });
  const item = (k) => summary.items.find((x) => x.key === k);
  const vids = item('videos');
  const gfx = item('graphics');
  const totals = client.deliverables || {};
  const sd = shootDaysOf(client, checks, now);

  const auto = {};
  // The signed contract's own numbers (public.quotes model, no price): a difference from the card is shown, never chosen.
  const ct = data.contract || null;
  auto['pkg.videos'] = countStep(vids ? vids.done : null, vids ? vids.total : n0(totals.videos) || null, SOURCE.drive, ct?.videos);
  auto['pkg.graphics'] = countStep(gfx ? gfx.done : null, gfx ? gfx.total : n0(totals.graphics) || null, SOURCE.drive, ct?.graphics);
  auto['pkg.shootdays'] = sd.of ? countStep(sd.done, sd.of, SOURCE.calendar, ct?.shoot_days) : { state: 'unknown', text: 'מספר ימי הצילום לא רשום בחוזה' };
  const camp = ev.get('campaign') ? campaignOf(ev.get('campaign'), dealKey) : null;
  const p30 = fromProcs(stepOf('ops.campaign'), state, checks);
  auto['pkg.campaign'] = camp ? { ...camp, state: camp.state === 'done' ? 'done' : camp.state, source: claudeSource(personName(ev.get('campaign').by_email)), checked: ev.get('campaign').checked_at || null }
    : p30?.state === 'done' ? { state: 'done', value: 'כן', text: 'הקמפיין עלה לפי המערכת', source: SOURCE.system, date: p30.date }
      : { state: 'unknown', text: 'לא ידוע אם עשינו קמפיין' };
  const signed = checks['p01.signed'];
  auto['pkg.contract'] = client.quote_id || (signed && signed.state === 'done')
    ? { state: 'done', date: dealKey, text: 'חוזה חתום', source: SOURCE.system }
    : { state: 'missing', text: 'לא נמצא חוזה חתום במערכת', source: SOURCE.system };
  auto['pkg.influencers'] = influencers(client);
  auto['pkg.extras'] = extras(client);

  for (const s of STEPS) {
    if (auto[s.id] || s.manual || !s.procs) continue;
    auto[s.id] = fromProcs(s, state, checks) || { state: 'unknown', text: 'אין תהליך כזה ללקוח' };
  }
  // Dates the calendar sets: the characterization meeting and the shoot day.
  if (client.char_at && auto['sales.charcall'].state !== 'done') auto['sales.charcall'] = { state: 'done', date: keyOf(client.char_at), text: `האפיון נקבע ל-${dayText(keyOf(client.char_at), now)}`, source: SOURCE.calendar };
  if (shootKey && auto['sched.date'].state !== 'done') auto['sched.date'] = { state: 'done', date: shootKey, text: `יום הצילום: ${dayText(shootKey, now)}`, source: SOURCE.calendar };
  if (shootKey) auto['sched.date'] = { ...auto['sched.date'], value: dayText(shootKey, now), source: SOURCE.calendar };
  if (held && auto['shoot.done'].state !== 'done') auto['shoot.done'] = { state: 'done', date: held.at ? dayKeyIL(held.at) : shootKey, text: 'צולם', source: SOURCE.calendar };
  // The vault's statuses tell the access better than the old mark.
  const acc = accessOf(data.access, ev.get('access'));
  if (acc && !(acc.state === 'done' && auto['char.access'].state === 'done')) auto['char.access'] = { ...auto['char.access'], ...acc, late: acc.state === 'done' ? false : auto['char.access'].late };
  // Edited: every video of the package edited (the counters) closes it too.
  if (auto['edit.edited'].state !== 'done' && vids?.total && vids.done >= vids.total) auto['edit.edited'] = { state: 'done', text: `נערכו ${vids.done} מתוך ${vids.total}`, source: SOURCE.drive };
  else if (auto['edit.edited'].state === 'none' && vids?.done > 0) auto['edit.edited'] = { ...auto['edit.edited'], state: 'work', text: `נערכו ${vids.done} מתוך ${vids.total}`, source: SOURCE.drive };
  // "נערכו X מתוך Y" on the cell itself, whatever its state (Yariv's table, section 175): from the counters (Drive).
  if (vids?.total && vids.done !== null && vids.done !== undefined) auto['edit.edited'] = { ...auto['edit.edited'], edited: `נערכו ${vids.done} מתוך ${vids.total}` };
  // Videos this month (the owner's rule): published or scheduled this month against the month's
  // target (the contract's own number a month, else the package over the contract's months). Pink only
  // in the last 10 days of the month; failed posts apart; only after the shoot, never for an ended
  // contract or a package already used up.
  const evMonth = ev.get('month');
  const ended = client.status === 'ended' || (!!client.contract_end && String(client.contract_end).slice(0, 10) < today);
  const usedUp = !isMonthly(client) && !!vids?.total && vids.done >= vids.total;
  const perMonth = n0(totals.videos_month) || (n0(totals.videos) ? Math.max(1, Math.round(n0(totals.videos) / contractMonths(client))) : 0);
  // The connector writes { 'YYYY-MM': { published_or_scheduled, scheduled, failed } }: this month's entry.
  const pm = partsIL(now);
  const monthKey = `${pm.year}-${String(pm.month).padStart(2, '0')}`;
  const evM = evMonth?.value && evMonth.value[monthKey] ? { planned: evMonth.value[monthKey].published_or_scheduled, failed: evMonth.value[monthKey].failed } : evMonth?.value && !Object.keys(evMonth.value).some((k) => /^\d{4}-\d{2}$/.test(k)) ? evMonth.value : null;
  const fromEv = evM ? { have: n0(evM.planned ?? evM.videos ?? evM.posted), target: n0(evM.target) || perMonth, failed: n0(evM.failed), from: 'claude' } : null;
  const fromMc = data.month ? { have: n0(data.month.planned), target: n0(data.month.target) || perMonth, failed: 0, from: 'metricool' } : null;
  const m = fromEv || fromMc;
  if (!shot) auto['ops.scheduled'] = { ...auto['ops.scheduled'], text: 'עוד לא צולם' };
  else if (ended) auto['ops.scheduled'] = { state: 'na', text: 'החוזה הסתיים', source: SOURCE.system };
  else if (usedUp) auto['ops.scheduled'] = { state: 'na', text: 'כל החבילה כבר נוצלה', source: SOURCE.system };
  else if (m && m.target > 0) {
    const p = partsIL(now);
    const daysInMonth = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
    const lastTen = daysInMonth - p.day < 10;
    const short = m.have < m.target;
    const failed = m.failed ? `. ${m.failed === 1 ? 'סרטון אחד לא עלה' : `${m.failed} סרטונים לא עלו`} בגלל תקלה` : '';
    auto['ops.scheduled'] = {
      state: !short ? 'done' : lastTen ? 'missing' : m.have > 0 ? 'work' : 'none', value: `${m.have}/${m.target}`,
      text: `החודש: ${m.have} עלו או מתוזמנים מתוך ${m.target}${short ? `, חסרים ${m.target - m.have}` : ''}${failed}`,
      source: m.from === 'claude' ? claudeSource(personName(evMonth.by_email)) : SOURCE.metricool, checked: m.from === 'claude' ? evMonth.checked_at || null : today,
      month: { have: m.have, target: m.target, failed: m.failed, short, red: short && lastTen },
    };
  } else auto['ops.scheduled'] = { ...auto['ops.scheduled'], state: auto['ops.scheduled']?.state === 'done' ? 'done' : 'unknown', text: 'אין ספירה של החודש' };
  // The campaign now.
  if (camp) auto['ops.campaign'] = { state: camp.value === 'רץ' ? 'done' : camp.off ? 'work' : camp.state === 'na' ? 'na' : 'none', value: camp.value, text: camp.text, source: auto['pkg.campaign'].source };
  // When we last talked: what Claude read in the WhatsApp group, else the system's own contacts.
  const talkEv = ev.get('last_talk');
  const talkDate = talkEv?.value?.date || talkEv?.checked_at || null;
  const sys = lastContact(client, checks, data.messages || null);
  auto['ops.talk'] = talkDate && (!sys || keyOf(talkDate) >= dayKeyIL(sys))
    ? { ...talkOf(talkDate, now, claudeSource(personName(talkEv.by_email))), checked: talkEv.checked_at || null }
    : talkOf(sys, now, SOURCE.system);
  // Complaints: open ones make the domain stuck, "לבדוק" missing.
  const cs = data.complaints || [];
  const open = cs.filter((c) => c.status === 'open').length;
  const check = cs.filter((c) => c.status === 'check').length;
  auto.complaints = open ? { state: 'stuck', value: String(open), text: open === 1 ? 'תלונה פתוחה' : `${open} תלונות פתוחות`, source: SOURCE.system }
    : check ? { state: 'missing', value: String(check), text: 'לבדוק אם נסגר', source: SOURCE.system }
      : { state: 'na', text: 'אין תלונות פתוחות', source: SOURCE.system };
  // The renewal is not relevant before its process is ready.
  if (auto['keep.upgrade'].state === 'none' && !procState(state, 'p34')?.ready) auto['keep.upgrade'] = { ...auto['keep.upgrade'], state: 'none', text: '' };

  // The two steps no process does: passed once the step after them is done.
  const passed = (later) => finished(auto[later]?.state);
  if (passed('scripts.written') || shot) auto['sched.cmd'] = { state: 'done', text: 'עבר, בלי סימון בטבלה', source: SOURCE.system };
  if (passed('shoot.done')) auto['shoot.confirm'] = { state: 'done', text: 'עבר, בלי סימון בטבלה', source: SOURCE.system };

  // ── Manual marks beat everything ──
  const steps = {};
  for (const s of STEPS) {
    const a = auto[s.id] || { state: s.manual ? 'none' : 'unknown' };
    const mk0 = marks.get(s.id);
    const mk = isClear(mk0) ? null : mk0;
    let out;
    if (mk) {
      const src = mk.pending ? 'לא נשמר' : mk.source === 'claude' ? claudeSource(personName(mk.by_email)) : mk.source === 'auto' ? SOURCE.system : `${SOURCE.manual}, ${personName(mk.by_email)}`;
      out = { ...a, state: mk.state, date: mk.done_on || (mk.state === 'done' ? keyOf(mk.at) : null), note: mk.note || '', link: mk.link || '', source: src, manual: true, pending: !!mk.pending, late: false, checked: keyOf(mk.at), auto: { state: a.state, text: a.text || '', source: a.source || '' } };
      if (s.id.startsWith('pkg.') && (s.id === 'pkg.videos' || s.id === 'pkg.graphics' || s.id === 'pkg.shootdays')) out.value = a.value; // a count stays a count
    } else out = { ...a, manual: false, checked: a.checked || (a.source ? today : null) };
    const cfg = custom(s.id);
    out.id = s.id;
    out.label = cfg.label || s.label;
    out.short = cfg.label || s.short || s.label;
    if (cfg.owner) out.owner = cfg.owner;
    out.domain = s.domain;
    out.stateText = STATE_WORDS[out.state] || STATE_WORDS.unknown;
    delete out.dueAt;
    delete out.waiting;
    steps[s.id] = out;
  }

  // ── The domains: target, actual, late ──
  // A client already shot is past the beginning: the targets of the first domains no longer make it late.
  const domains = DOMAINS.map((d) => {
    const list = d.steps.map((s) => steps[s.id]);
    const done = list.filter((x) => finished(x.state)).length;
    const complete = done === list.length;
    let target = null;
    let actual = null;
    if (d.rule) {
      const from = d.rule.from === 'deal' ? parseDate(client.deal_at) : parseDate(client.shoot_at);
      if (from) { const days = domainDays(d, custom); target = dayKeyIL(days ? addBusinessDays(from, days) : from); }
      const which = d.rule.step ? [steps[d.rule.step]] : list;
      if (d.key === 'sched') actual = shootKey;
      else if (which.every((x) => finished(x.state))) actual = which.map((x) => x.date).filter(Boolean).sort().pop() || null;
    }
    const early = ['char', 'sched', 'setup', 'scripts'].includes(d.key);
    const stillOpen = d.key === 'sched' ? !shootKey && !finished(steps['sched.date'].state) : d.rule?.step ? !finished(steps[d.rule.step].state) : !complete;
    let lateDays = 0;
    if (target && stillOpen && target < today && !(early && shot)) lateDays = businessDaysBetween(parseDate(target), now);
    // The protocol's own late (its business-day rules), when the domain has no target of its own. Not the
    // sales: the contract and the meeting's date are minutes after the deal; the characterization's target
    // (3 business days) is where a slow start shows.
    const procLate = d.key !== 'sales' && list.some((x) => x.late);
    if (!lateDays && procLate && !(early && shot) && !d.rule) {
      const dues = list.filter((x) => x.late && x.target).map((x) => x.target).sort();
      lateDays = dues.length ? Math.max(1, businessDaysBetween(parseDate(dues[0]), now)) : 1;
    }
    if (!SHOW_LATE) lateDays = 0; // app/late-view.js: a passed target is not "late", and no "היעד היה"
    const stuck = list.some((x) => x.state === 'stuck');
    const st = stuck ? 'stuck' : complete ? 'done' : lateDays ? 'late' : list.some((x) => x.state === 'missing') ? 'missing' : done || list.some((x) => x.state === 'work') ? 'work' : 'none';
    let when = '';
    if (lateDays) when = target ? `היעד היה ${dayText(target, now)}` : '';
    else if (actual && (d.key === 'sched' || d.key === 'shoot')) when = `${actual > today ? 'נקבע ל-' : 'צולם ב-'}${dayText(actual, now)}`;
    else if (actual && target) when = `${actual > today ? 'נקבע ל-' : 'בוצע '}${dayText(actual, now)}`;
    else if (target && !complete && (SHOW_LATE || target >= today)) when = `היעד ${dayText(target, now)}`;
    return {
      key: d.key, no: d.no, name: d.name, state: st, done, of: list.length, target, actual, lateDays, lateText: lateWords(lateDays), when,
      steps: d.steps.map((s) => s.id),
    };
  });
  for (const d of domains) for (const id of d.steps) if (d.lateDays && !finished(steps[id].state)) { steps[id].lateDays = d.lateDays; steps[id].lateText = d.lateText; }

  // The next step: the first open one from the characterization to the running management.
  let next = null;
  for (const d of DOMAINS.filter((x) => x.no >= 3 && x.no <= 9)) {
    const s = d.steps.find((x) => !finished(steps[x.id].state) && !(shot && (x.id === 'char.access' || x.id === 'setup.metricool')) && !(shot && ['char', 'sched', 'setup', 'scripts'].includes(d.key)));
    if (s) { next = { domain: d.key, step: s.id, text: `${d.name}: ${s.label}` }; break; }
  }
  const late = domains.filter((d) => d.lateDays > 0).map((d) => ({ domain: d.key, name: d.name, days: d.lateDays, text: `${d.name}, ${d.lateText}` }));

  // דגשים: the latest approved note from the WhatsApp proposals, else the characterization's "דגשים מיוחדים".
  const dg = (data.proposals || []).filter((p) => p.kind === 'דגש' && p.status === 'approved').sort((a, b) => String(b.decided_at || b.at || '').localeCompare(String(a.decided_at || a.at || '')))[0];
  const special = checks['p04.special'];
  const highlights = dg?.text || (special?.note && special.note !== 'ייבוא' && !/^\{/.test(special.note) ? special.note : '');

  const months = contractMonths(client);
  const tags = [months >= 9 ? 'שנתי' : 'חצי שנתי'];
  if (n0(totals.monthly) > 0) tags.push('איש סושיאל');
  if (isMonthly(client) && n0(totals.videos_month)) tags.push(`${n0(totals.videos_month)} סרטונים בחודש`);
  else if (isMonthly(client)) tags.push('חודשי');
  const monthInfo = steps['ops.scheduled'].month || null;
  const missingAccess = steps['char.access'].state === 'missing' || !!steps['char.access'].missingAccess;
  const openTasks = (data.tasks || []).filter((t) => !t.done_at).length;
  return {
    id: client.id, name: nameOf(client), status: client.status, tags, deal: dealKey, end: client.contract_end || null, shoot: shootKey,
    highlights, next, late, openTasks,
    counts: { videos: steps['pkg.videos'].count || null, graphics: steps['pkg.graphics'].count || null, shootDays: sd.of ? { done: sd.done, total: sd.of } : null },
    month: monthInfo,
    flags: {
      late: late.length > 0,
      stuck: Object.values(steps).some((x) => x.state === 'stuck') || state.states.some((s) => s.status === 'client'),
      noShoot: !shootKey && !shot,
      missingMonth: !!monthInfo?.red,
      missingAccess,
      noCampaign: steps['pkg.campaign'].state === 'none',
      half: tags[0] === 'חצי שנתי',
      ending: client.status === 'ending' || (!!client.contract_end && daysBetweenIL(now, parseDate(client.contract_end)) <= 90),
    },
    domains, steps,
  };
}

// ── Every client ──
// input: { clients, checks (by client id), marks, evidence, complaints, proposals, access, tasks,
//   work ({ progress, months, drive, posted: { id: n } } or null), contentMonths (Map id -> data
//   of app/content-month-logic.js byClient, or null), messages, states (Map id -> clientState) }
// Returns { rows, totals: { active, late, stuck, missingMonth }, proposalsWaiting }.
export function processTable(input = {}, now = new Date(), opts = {}) {
  const group = (rows) => { const m = new Map(); for (const r of rows || []) (m.get(r.client_id) || m.set(r.client_id, []).get(r.client_id)).push(r); return m; };
  // Marks that failed to save stay on screen as "לא נשמר" (input.pending), over the saved ones.
  const marks = latestBy([...(input.marks || []), ...(input.pending || []).map((m) => ({ ...m, pending: true, at: '9999' }))], (r) => `${r.client_id}|${r.step}`);
  const marksBy = new Map();
  for (const r of marks.values()) (marksBy.get(r.client_id) || marksBy.set(r.client_id, new Map()).get(r.client_id)).set(r.step, r);
  const ev = latestBy(input.evidence, (r) => `${r.client_id}|${r.kind}`);
  const evBy = new Map();
  for (const r of ev.values()) (evBy.get(r.client_id) || evBy.set(r.client_id, new Map()).get(r.client_id)).set(r.kind, r);
  const complaintsBy = group(input.complaints);
  const proposalsBy = group(input.proposals);
  const accessBy = group(input.access);
  const tasksBy = group(input.tasks);
  const key = monthOf(now);
  const rows = [];
  for (const c of (input.clients || []).filter(live)) {
    const checks = input.checks?.[c.id] || {};
    const state = input.states?.get?.(c.id) || clientState(c, checks, now);
    const work = input.work ? workDone(c, checks, { ...input.work, posted: input.work.posted?.[c.id] || 0 }, now) : null;
    const month = input.contentMonths ? monthOfClient(c, input.contentMonths.get(c.id), key, now) : null;
    rows.push(clientRow(c, {
      checks, state, work, month: month ? { planned: month.planned, target: month.target } : null,
      marks: marksBy.get(c.id), evidence: evBy.get(c.id), complaints: complaintsBy.get(c.id), proposals: proposalsBy.get(c.id),
      access: accessBy.get(c.id), tasks: tasksBy.get(c.id), messages: input.messages || null, contract: input.contracts?.get?.(c.id) || null,
    }, now, opts));
  }
  rows.sort((a, b) => (b.late.length ? 1 : 0) - (a.late.length ? 1 : 0) || Math.max(0, ...b.late.map((x) => x.days)) - Math.max(0, ...a.late.map((x) => x.days)) || a.name.localeCompare(b.name, 'he'));
  return {
    rows,
    totals: {
      active: rows.length,
      late: rows.filter((r) => r.flags.late).length,
      stuck: rows.filter((r) => r.flags.stuck).length,
      missingMonth: rows.filter((r) => r.flags.missingMonth).length,
    },
    proposalsWaiting: (input.proposals || []).filter((p) => p.status === 'waiting').length,
  };
}

// ── The filters of the screen ──
export const FILTERS = [
  { key: 'all', label: 'הכול' }, { key: 'late', label: 'באיחור' }, { key: 'noShoot', label: 'בלי יום צילום' },
  { key: 'missingMonth', label: 'חסר החודש' }, { key: 'missingAccess', label: 'חסרות גישות' },
].filter((f) => SHOW_LATE || f.key !== 'late');
export const MORE_FILTERS = [
  { key: 'stuck', label: 'תקועים, מחכים ללקוח' }, { key: 'half', label: 'חצי שנתי' }, { key: 'noCampaign', label: 'בלי קמפיין' }, { key: 'ending', label: 'מסיימים בקרוב' },
];
const plain = (s) => String(s || '').toLowerCase().replace(/[\s"'״׳\-]+/g, '');
export function filterRows(rows, { q = '', filter = 'all', domain = null, newFrom = null } = {}) {
  const t = plain(q);
  return rows.filter((r) => {
    if (newFrom && !(r.deal && r.deal >= newFrom)) return false;
    if (t && !plain(`${r.name} ${r.highlights} ${r.tags.join(' ')}`).includes(t)) return false;
    if (filter === 'all') return true;
    if (filter === 'late' && domain) return r.late.some((x) => x.domain === domain);
    return !!r.flags[filter];
  });
}

// ── The domain tab: every client in one domain ──
export function domainRows(rows, key) {
  return rows.map((r) => ({ row: r, domain: r.domains.find((d) => d.key === key) }))
    .sort((a, b) => b.domain.lateDays - a.domain.lateDays || a.row.name.localeCompare(b.row.name, 'he'));
}

// ── "הצעות שנשלחו": sent and not signed, with no amount ──
// quotes: public.quotes rows (status, created_at, created_by_email, first_viewed_at, signed_at,
// business / company / client_name, token). Pure of every money column: only what is named here leaves.
export const QUOTE_STATE = { sent: 'נשלחה', opened: 'נפתחה', signed: 'נחתמה', dead: 'לא רלוונטי' };
export function sentQuotes(quotes = [], now = new Date(), { nameOf: personName = (e) => String(e || '').split('@')[0], business = (q) => q.business || q.company || q.client_name || '' } = {}) {
  return (quotes || []).filter((q) => q && q.status === 'sent' && !q.signed_at && !q.legacy && !q.manual).map((q) => {
    const sent = parseDate(q.created_at);
    const days = sent ? Math.max(0, daysBetweenIL(sent, now)) : null;
    const expired = !!q.expires_at && parseDate(q.expires_at) <= now;
    const st = expired ? 'dead' : q.first_viewed_at ? 'opened' : 'sent';
    return { id: q.id, token: q.token || null, business: String(business(q) || '').trim() || 'בלי שם', sent: sent ? dayKeyIL(sent) : null, by: personName(q.created_by_email), state: st, stateText: QUOTE_STATE[st], days, old: days !== null && days > 7 };
  }).sort((a, b) => String(a.sent).localeCompare(String(b.sent)));
}

// ── A step's history (public.process_marks is append-only): who changed it, from what to what, when ──
// [{ id, at, by, from, to, note, link, done_on, clear, row }] newest first; `from` is the state before.
export function markHistory(marks = [], clientId, step, { nameOf: personName = (e) => String(e || '').split('@')[0] } = {}) {
  const rows = (marks || []).filter((m) => m.client_id === clientId && m.step === step && !m.pending)
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || n0(a.id) - n0(b.id));
  const word = (m) => (!m || isClear(m) ? 'הנתון מהמערכת' : STATE_WORDS[m.state] || m.state);
  return rows.map((m, i) => ({
    id: m.id, at: m.at, by: m.source === 'claude' ? claudeSource(personName(m.by_email)) : personName(m.by_email),
    from: word(rows[i - 1]), to: word(m), note: isClear(m) ? '' : m.note || '', link: m.link || '', done_on: m.done_on || null, clear: isClear(m), row: m,
  })).reverse();
}
// The mark that puts a step back to the value before `entry` (from markHistory): the row before it, or the system's value.
export function previousMark(history, index) {
  const before = history[index + 1];
  const h0 = history[index];
  const base = { client_id: h0.row.client_id, step: h0.row.step };
  if (!before || before.clear) return { ...base, state: 'none', done_on: null, note: AUTO_NOTE, link: null };
  return { ...base, state: before.row.state, done_on: before.row.done_on || null, note: before.row.note || null, link: before.row.link || null };
}
// The signed contract's numbers from its quote row (no price is read): { videos, graphics, shoot_days } or null.
export function contractCounts(q) {
  if (!q?.package_id || !q.selection) return null;
  const d = packageDeliverables({ package: { id: q.package_id }, selection: q.selection, termMonths: Number(q.term_months) || undefined });
  return d && Number.isFinite(d.videos) ? { videos: d.videos, graphics: d.graphics, shoot_days: d.shoot_days } : null;
}
