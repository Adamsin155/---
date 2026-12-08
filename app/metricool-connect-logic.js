// "לקוחות שלא מחוברים ל-Metricool" (the owner's request of 6.10.2026; docs/ops.md,
// section 33): one card in Ilai's "המשימות שלי" with every active client that has no
// Metricool brand, the oldest deal first. A client leaves the list when it is
// connected to its brand (clients.metricool_blog_id, public.gantt_set_brand). A client
// marked "ללקוח אין מותג" (clients.metricool_none, public.metricool_set_none) is NOT
// connected (the owner, 26.10.2026): it moves to a group of its own at the end of the
// card, "לא רלוונטי ל־Metricool", is counted with the clients that are not connected, and
// comes back with "החזרה לרשימה". It reads only what is stored on the client: nothing
// here depends on the sync or on its switch.
// Pure, no DOM and no network: the card (app/metricool-connect-ui.js) and the unit
// tests read the same rules. The database decides who may write
// (public.can_connect_metricool(): Ofir, Ilai and the owner).
import { suggestBrand } from './metricool-logic.js';
import { partsIL } from './tz.js';

const OWNER = 'owner';
// Who connects a client to its brand, and so who has the card. The same three as
// public.can_connect_metricool(); tests/sql/protocol-2110.test.mjs holds the two lists equal.
// v11 (the owner, 21.10.2026): connecting is Ofir's step, right after he takes the accesses;
// Ilai keeps the right (the Gantt is his) but it is no longer his task. It is the step of
// whoever sets the client's pages up (6: Ofir; Noam too from 1.11 until she left on 10.11.2026).
// Amit since 15.11.2026: she sets the pages up of the clients she characterizes (6), as Noam did.
export const CONNECTORS = [OWNER, 'ofir', 'ilai', 'amit', 'irit', 'lior', 'nadia', 'anna']; // Irit and Lior since 4.11.2026 (public.can_connect_metricool)
const personOfViewer = (viewer) => {
  if (!viewer || viewer.error) return null;
  if (viewer.me) return viewer.me;
  return viewer.scope === 'office' ? OWNER : null;
};
export const canConnect = (viewer) => CONNECTORS.includes(personOfViewer(viewer));
// Where the card is shown (8.10.2026). Connecting the clients is Ofir's task since v11
// (Ilai's before): the card is on the Gantt index, and his "המשימות שלי" has a line to it. The owners may connect too, but it is not their
// own task: not in their personal "המשימות שלי" (#mine), only in the manager profile's
// "עבודת הצוות" (#team), where it was.
// Irit and Lior (4.11.2026) connect too, as the owners do, and it is not their task either.
// Nadia and Anna (managers since 8.12.2026) connect too; it is not their task either.
const NOT_THEIR_TASK = [OWNER, 'irit', 'lior', 'nadia', 'anna'];
export const showsCard = (viewer, personal = false) => canConnect(viewer) && !(personal && NOT_THEIR_TASK.includes(personOfViewer(viewer)));

// The first rows shown; the rest wait behind "הצג עוד".
export const CONNECT_CAP = 8;

const inWork = (c) => (c.status === 'active' || c.status === 'ending') && !c.archived_at;
const time = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isNaN(t) ? Infinity : t; };
const byName = (a, b) => clientLabel(a).localeCompare(clientLabel(b), 'he');

// "העסק · איש הקשר", as everywhere a client is named in one line.
export const clientLabel = (c) => (c?.business && c.business !== c.name ? `${c.business} · ${c.name}` : c?.name || c?.business || '');

// The list: active (or ending), not archived, no brand, not marked "no brand needed".
// The oldest deal first; a client with no deal date last.
export function unconnected(clients) {
  return (clients || []).filter((c) => inWork(c) && !c.metricool_blog_id && !c.metricool_none)
    .sort((a, b) => (time(a.deal_at) - time(b.deal_at)) || byName(a, b));
}
// The clients marked "no brand needed": not connected, in their own group at the end.
export function withoutBrand(clients) {
  return (clients || []).filter((c) => inWork(c) && !c.metricool_blog_id && c.metricool_none).sort(byName);
}
// Every client in work with no brand: the ones to connect and the "not relevant" ones.
// Nobody marked "ללקוח אין מותג" is counted as connected anywhere.
export const notConnectedCount = (clients) => unconnected(clients).length + withoutBrand(clients).length;

// The search at the top of the card (the owner, 26.10.2026): by the business or the
// person, every word typed, in any order, any case. An empty search keeps every client.
const fold = (v) => String(v || '').toLocaleLowerCase('he').replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();
export function matchesQuery(c, q) {
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = fold(`${c?.business || ''} ${c?.name || ''}`);
  return words.every((w) => hay.includes(w));
}
// The brands other clients already use (any client: one brand, one client).
export const takenBy = (clients, clientId) => (clients || []).filter((c) => c.id !== clientId && c.metricool_blog_id).map((c) => String(c.metricool_blog_id));

// The select of one client: every brand of the account, the ones another client uses
// marked and not choosable, and the one suggested by the name chosen in advance.
// → { options: [{ id, label, taken, suggested }], pick: id or '' }
export function brandChoices(client, brands, taken = []) {
  const used = new Set(taken.map(String));
  const hint = suggestBrand(client, brands || [], [...used]);
  const options = (brands || []).map((b) => ({ id: String(b.id), label: b.label, taken: used.has(String(b.id)), suggested: hint?.brand.id === b.id }));
  return { options, pick: hint ? String(hint.brand.id) : '' };
}
export const optionText = (o) => `${o.label}${o.taken ? ' (מחובר ללקוח אחר)' : o.suggested ? ' (הצעה לפי השם)' : ''}`;

// "עסקה מ־12.3.2026" (the day in Israel): why the row is where it is.
export function sinceText(dealAt) {
  const d = dealAt ? new Date(dealAt) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const p = partsIL(d);
  return `עסקה מ־${p.day}.${p.month}.${p.year}`;
}

export const cardTitle = (n) => `לקוחות שלא מחוברים ל־Metricool (${n})`;
export const withoutTitle = (n) => `לא רלוונטי ל־Metricool (${n})`;
export const ganttUrl = (clientId) => `gantt.html?id=${encodeURIComponent(clientId)}`;

// What the database answered, in words.
export function explainConnect(err) {
  const msg = `${err?.message || ''} ${err?.code || ''}`;
  if (/brand_taken/.test(msg)) return 'המותג הזה כבר מחובר ללקוח אחר.';
  if (/connected:/.test(msg)) return 'הלקוח כבר מחובר למותג. הרשימה רועננה.';
  if (/client not found/.test(msg)) return 'הלקוח לא נמצא. הרשימה רועננה.';
  if (/not allowed|42501|permission denied/.test(msg)) return 'רק אופיר, עילאי והבעלים מחברים לקוח למותג.';
  return 'לא נשמר. נסו שוב.';
}
