// generated — edit app/ instead. Source: app/process-rules.js. Regenerate: node scripts/sync-functions.mjs
// The management table's shared words and checks ("טבלת ניהול", 30.12.2026; docs/ops.md, section 164):
// the stable step ids, the states, the kinds of evidence and proposals, the complaint statuses, and the
// check of a short free text (no phone, email, amount or password). Pure, no DOM, no network: the screen
// (app/process-data.js), the mcp function's tools (supabase/functions/mcp/process-tools.js, a copy in
// supabase/functions/_shared/app) and the tests read the same lists. The database holds the same lists in
// its checks (supabase/migrations/20270103100000_process_table.sql; tests/sql/process-table.test.mjs).

// The steps (columns), by domain, in the table's order. Stable ids: never renamed.
export const STEP_IDS = [
  'pkg.videos', 'pkg.graphics', 'pkg.shootdays', 'pkg.campaign', 'pkg.contract', 'pkg.influencers', 'pkg.extras',
  'sales.paid', 'sales.charcall',
  'char.done', 'char.access',
  'sched.date', 'sched.cmd',
  'setup.gfx', 'setup.pages', 'setup.metricool',
  'scripts.written', 'scripts.zoom', 'scripts.ok',
  'shoot.confirm', 'shoot.done',
  'edit.edited', 'edit.sent', 'edit.approved',
  'ops.gantt', 'ops.scheduled', 'ops.campaign', 'ops.talk',
  'complaints',
  'keep.upgrade',
];
export const isStep = (s) => STEP_IDS.includes(s);
// The domains and the steps' words, as the table shows them (for answers and previews).
export const DOMAINS = [
  { id: 'pkg', name: 'חבילה', steps: { videos: 'סרטונים', graphics: 'גרפיקות', shootdays: 'ימי צילום', campaign: 'עשינו קמפיין', contract: 'חוזה', influencers: 'משפיענים', extras: 'תוספות' } },
  { id: 'sales', name: 'מכירות', steps: { paid: 'סליקה וחוזה', charcall: 'קביעת שיחת אפיון' } },
  { id: 'char', name: 'אפיון', steps: { done: 'אפיון בוצע', access: 'גישות התקבלו' } },
  { id: 'sched', name: 'קביעת יום צילום', steps: { date: 'תאריך סגור עם כולם', cmd: 'פקודה להתחיל תסריטים' } },
  { id: 'setup', name: 'הקמה', steps: { gfx: 'גרפיקות ראשונות', pages: 'עיצוב עמודים', metricool: 'חיבור למטריקול' } },
  { id: 'scripts', name: 'תסריטים', steps: { written: 'התסריטים נכתבו', zoom: 'זום עם הלקוח', ok: 'אישור בכתב' } },
  { id: 'shoot', name: 'יום צילום', steps: { confirm: 'אישור הגעה יום לפני', done: 'צולם והחומרים אצלנו' } },
  { id: 'edit', name: 'עריכה', steps: { edited: 'נערך', sent: 'נשלח ללקוח', approved: 'הלקוח אישר' } },
  { id: 'ops', name: 'ניהול שוטף', steps: { gantt: 'גאנט מאושר', scheduled: 'תכנים מתוזמנים', campaign: 'קמפיין פעיל', talk: 'מתי דיברנו לאחרונה' } },
  { id: 'complaints', name: 'תלונות לקוח', steps: {} },
  { id: 'keep', name: 'שימור', steps: { upgrade: 'הצעת שדרוג' } },
];
// "אפיון - אפיון בוצע" for a step id.
export function stepWords(step) {
  if (step === 'complaints') return 'תלונות לקוח';
  const [d, k] = String(step).split('.');
  const dom = DOMAINS.find((x) => x.id === d);
  return dom && dom.steps[k] ? `${dom.name} - ${dom.steps[k]}` : String(step);
}

// A mark's state, and its words.
export const MARK_STATES = { none: 'לא סומן', work: 'בעבודה', done: 'בוצע', stuck: 'תקוע', missing: 'חסר פרט', na: 'לא רלוונטי' };
export const SOURCES = ['manual', 'claude', 'auto'];

// The automatic evidence, beside a mark (never over it).
export const EVIDENCE_KINDS = ['access', 'campaign', 'month', 'last_talk'];
export const ACCESS_STATES = ['ok', 'missing', 'broken', 'linked', 'new'];
export const ACCESS_NETWORKS = ['facebook', 'instagram', 'tiktok', 'youtube', 'google', 'meta', 'other'];
export const CAMPAIGN_STATES = { on: 'רץ', off: 'היה וכבוי', none: 'לא היה', unknown: 'לא נבדק' };
export const TALK_BY = ['client', 'team'];

// Proposals from WhatsApp: wait for a person in the app.
export const PROPOSAL_KINDS = ['דגש', 'אישור סרטונים', 'אישור תסריטים', 'בקשה'];
export const PROPOSAL_STATUS = { waiting: 'מחכה', approved: 'אושר', rejected: 'נדחה' };

// "תלונות לקוח".
export const COMPLAINT_STATUS = { open: 'פתוח', check: 'לבדוק', handled: 'טופל' };
export const TEXT_MAX = 160;
export const ABOUT_MAX = 80;
export const HANDLER_MAX = 60;
export const NOTE_MAX = 500;

// ── The check of a short free text ──────────
// An email, or a number as long as a phone or an id (as PERSONAL in app/mcp-draft.js).
const PERSONAL = /@|(?:\d[\s().\-‎‏]*){8,}/;
// Money: a currency, a sum in thousands, or the words of paying.
const AMOUNT = /₪|\$|€|ש["״]ח|\b(?:nis|ils|usd)\b|\d\s*(?:אלף|אלפים)|\b\d{1,3}(?:,\d{3})+\b|(?:^|[^א-ת])[והבלמש]?(?:תשלום|תשלומים|חיוב|חיובים|החזר|החזרים|זיכוי|מחיר|אשראי|שקל|שקלים)(?:$|[^א-ת])/i;
const SECRET = /סיסמ|password|passwd|קוד כניסה|קוד אימות/i;
// null when fine, else a short code: 'empty', 'too_long', 'personal', 'amount', 'secret'.
export function textProblem(text, { max = TEXT_MAX, required = true } = {}) {
  const s = String(text ?? '').trim();
  if (!s) return required ? 'empty' : null;
  if (s.length > max) return 'too_long';
  if (PERSONAL.test(s)) return 'personal';
  if (SECRET.test(s)) return 'secret';
  if (AMOUNT.test(s)) return 'amount';
  return null;
}
export const TEXT_WORDS = {
  empty: 'חסר טקסט.',
  too_long: `עד ${TEXT_MAX} תווים.`,
  personal: 'בטקסט יש מייל או מספר ארוך. טלפונים, מיילים ומספרי זהות לא נכנסים לטבלה.',
  amount: 'בטקסט יש סכום או עניין של תשלום. כסף לא נכנס לטבלה, הוא לאופיר בלבד.',
  secret: 'בטקסט יש סיסמה או קוד. סיסמאות נשמרות רק בכספת.',
};

// Who wrote it, in words: "קלוד, בשם אופיר" for a connected app, the person's name otherwise.
export function authorWords(source, name) {
  const who = String(name || '').trim() || 'לא ידוע';
  if (source === 'claude') return `קלוד, בשם ${who}`;
  if (source === 'auto') return 'עדכון אוטומטי';
  return who;
}

// 'YYYY-MM-DD', a real day.
export function isDay(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
export const isMonth = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
// A stable id sent by Claude (an update's, a proposal's, a complaint's): letters, digits, - _ . :
export const isStableId = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,119}$/.test(v);

// The latest row per key (the current value): rows sorted by `at`, newest wins.
export function latestBy(rows, keyOf) {
  const out = new Map();
  for (const r of rows || []) {
    const k = keyOf(r);
    const had = out.get(k);
    if (!had || String(r.at || '') > String(had.at || '') || (String(r.at || '') === String(had.at || '') && Number(r.id) > Number(had.id))) out.set(k, r);
  }
  return out;
}
