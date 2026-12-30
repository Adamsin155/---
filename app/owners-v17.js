// "v17 per Ofir" (the owner, 30.12.2026; docs/ops.md, section 170): who owns which protocol process
// follows Ofir's management table exactly, domain by domain, as "הטבלה שלי" does
// (app/process-settings.js DEFAULT_OWNERS). The new system only: in the browser when app/boot.js opened
// the new system (the owner's preview, "צפייה בתור"), on the server when NEW_FOR_ALL is on
// (app/new-system.js ownersV17). The live system (app/live/) keeps the v16 owners.
//
// Ofir's domains and our processes:
//   מכירות (סתיו)                   1 חוזה, 3 קביעת פגישת אפיון
//   אפיון (אופיר; הגישות: אנה, נדיה ואופיר)  4 ביצוע אפיון, 5 + 5ב גישות, 6 בדיקת גישות
//   קביעת יום צילום (עירית)          11
//   הקמה (עמית, עילאי, אנה, נדיה)    7, 7ב, 8 Highlights (Metricool is in 6)
//   תסריטים (עומר)                   12, 13
//   יום צילום (ליאור)                11ג טופס מקדים, 14 מעקב; 19ב is Eli's day, his own marks
//   עריכה (יריב, אנה, נדיה)          22, 22א שיוך, 24, 25 בקרת איכות, 26 שליחה ללקוח, 27 תיקונים
//   ניהול שוטף (עירית, עילאי, אנה, נדיה)  9 גאנט, 23, 23ב, 28, 29, 29ב, 30 קמפיינים
//   שימור (סתיו)                     34 חידוש, 35 סיום
// Inside a domain of several people, each process goes to whoever of them does it: the editing itself to
// the client's editor (22, 24, 27, as before), Ilai's graphics and scheduling stay his, and what the
// office did around them (Ofir's checks of the graphics, the assignment of an editor, the quality
// control, sending to the client) is Anna's and Nadia's: the client's own editor among them first
// (app/protocol.js withAccess), and for the quality control the one who did NOT edit it first.
// Keys, items, clocks and the protocol version do not change: only who owns them (and the words that
// named the old owner).
//
// Pure: no DOM, no network (tests/owners-v17.test.mjs). app/protocol-logic.js resolves the owners
// through ownerSpec, so "המשימות שלי", the client card, the reminders and "הטבלה שלי" agree.
import { ACCESS_PAIR, ACCESS_TRIO, withAccess, editorsOf } from './protocol.js';
import { ownersV17 } from './new-system.js';

export const OWNERS_VERSION_NEW = 17;

// The accesses: Anna, Nadia (the client's own editor among them first) and Ofir.
export const accessV17 = (c) => [...withAccess(c), ...ACCESS_TRIO.filter((p) => !ACCESS_PAIR.includes(p))];
// The office's part of the editing and the graphics: Anna and Nadia, the client's editor first.
export const officeV17 = (c) => withAccess(c);
// The quality control (25): the one of them who did not edit this shoot first.
export const reviewV17 = (c) => { const eds = editorsOf(c); return [...ACCESS_PAIR.filter((p) => !eds.includes(p)), ...ACCESS_PAIR.filter((p) => eds.includes(p))]; };

const STAV = ['stav'];
const OMER = ['omer'];
const LIOR = ['lior'];
// Process id or item key -> owners (a list, or a function of the client). What is not here keeps its
// owners (4 the characterizer, 7/7ב/9/23/23ב/28/29ב Ilai, 8 Amit, 11/29 Irit, 19ב Eli, 22/24/27 the editor).
// An item key here overrides the item; `null` makes the item its process's.
export const OWNERS_V17 = {
  // מכירות
  p01: STAV,
  p03: STAV,
  // אפיון: the accesses
  p05: accessV17,
  p05b: accessV17,
  p06: accessV17,
  // הקמה: Ofir's check of the 9 graphics and sending them to the client (Irit's in v16)
  ...Object.fromEntries(['spelling', 'phone', 'address', 'logo', 'details', 'wording', 'design'].map((k) => [`p07.r.${k}`, officeV17])),
  'p07.ofir': officeV17,
  'p07.sent': officeV17,
  'p07.approved': officeV17,
  // תסריטים
  p12: OMER,
  p13: OMER,
  // יום צילום
  p14: LIOR,
  // עריכה
  p22a: officeV17,
  'p22a.irit': null,
  p25: reviewV17,
  p26: officeV17,
  'p27.approved': officeV17,
  // ניהול שוטף: Ofir's check of the rest of the graphics (sending them stays Irit's: she is in the domain)
  ...Object.fromEntries(['design', 'errors', 'logo', 'contact', 'match', 'pro', 'variety'].map((k) => [`p23.q.${k}`, officeV17])),
  'p23.ofir': officeV17,
  // שימור
  p34: STAV,
  p35: STAV,
};

// The words that named the old owner (the key stays).
export const LABELS_V17 = {
  'p07.ofir': 'הגרפיקות אושרו (תיקון: משימה לעילאי)',
  'p23.ofir': 'הגרפיקות אושרו (תיקון: משימה לעילאי)',
  'p22a.irit': 'וידאנו שהלקוח הועבר לעורך, מי העורך, ומתי מתחילה ומסתיימת העריכה',
  'p24.notify': 'העורך עדכן שהלקוח מוכן לבקרה',
  'p25.approved': 'אושר: החומר מוכן לשליחה ללקוח',
};
export const TITLES_V17 = { p24: 'העלאה לדרייב והעברה לבקרה' };
const CHECKED = /^אופיר בדק: /;

const keyOf = (entry) => entry?.key || entry?.id || null;
const has = (k) => !!k && Object.prototype.hasOwnProperty.call(OWNERS_V17, k);
// The owners an entry (a process of PROCESSES or one of its items) has now: v17 in the new system.
// `undefined` for an item = its process's.
export function ownerSpec(entry, on = ownersV17()) {
  const k = keyOf(entry);
  if (on && has(k)) return OWNERS_V17[k] === null ? undefined : OWNERS_V17[k];
  return entry?.owners;
}
// An item's words in the new system (the label that named Ofir or Irit, where the item moved).
export function wordsV17(item, on = ownersV17()) {
  if (!on || !item) return item;
  const k = item.key;
  if (LABELS_V17[k]) return { ...item, label: LABELS_V17[k] };
  if (has(k) && CHECKED.test(item.label || '')) return { ...item, label: item.label.replace(CHECKED, 'נבדק: ') };
  return item;
}
export const titleV17 = (proc, on = ownersV17()) => (on && TITLES_V17[proc?.id] ? TITLES_V17[proc.id] : proc?.title);

// Who does a piece of work that is not an item (a line of "המשימות שלי", a hand-off), by the process
// that holds it: v17's owners, else the v16 person given.
//   doerOf('p34', 'lior') -> 'stav' in the new system, 'lior' in the live one
export function doersOf(procId, live, client = {}, on = ownersV17()) {
  if (!on || !has(procId)) return Array.isArray(live) ? live : [live];
  const o = OWNERS_V17[procId];
  return typeof o === 'function' ? o(client || {}) : o;
}
export const doerOf = (procId, live, client = {}, on = ownersV17()) => doersOf(procId, live, client, on)[0] || null;
// Whether a person does that work for some client (a line of "המשימות שלי" that counts several clients).
const PROBES = [{}, { editor: 'anna' }, { editor: 'nadia' }];
const anyOwners = (o) => (typeof o === 'function' ? [...new Set(PROBES.flatMap((c) => o(c)))] : o);
export const doesWork = (person, procId, live, on = ownersV17()) => !!person && (on && has(procId) ? anyOwners(OWNERS_V17[procId]) : [live].flat()).includes(person);

// "אני: …" on "המשימות שלי": each person's domains in Ofir's words (the new system only; PEOPLE[].role otherwise).
export const ROLES_V17 = {
  stav: 'מכירות ושימור',
  omer: 'חבילה ותסריטים',
  ofir: 'אפיון, גישות ותלונות לקוח',
  irit: 'קביעת יום צילום, ניהול שוטף ותלונות לקוח',
  amit: 'הקמה: עיצוב עמודים',
  ilai: 'הקמה וניהול שוטף: גרפיקה ותזמון',
  anna: 'גישות, הקמה, עריכה, ניהול שוטף ותלונות לקוח',
  nadia: 'גישות, הקמה, עריכה, ניהול שוטף ותלונות לקוח',
  lior: 'יום צילום ותלונות לקוח',
  yariv: 'עריכה ועמידה בזמני העריכה',
};
export const roleV17 = (person, on = ownersV17()) => (on && ROLES_V17[person]) || null;
