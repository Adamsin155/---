// The tools of a client, opened from the management table (the owner, 30.12.2026; docs/ops.md,
// section 171): a click on a client's name gives one button per page this person may open today;
// a step's panel gives "פתיחת <tool>" when the step has one; "יצירת חוזה חדש" above the table.
// Every button is a link to a page that already exists; who gets which is the rule the card and the
// menu already apply (app/manager-rules.js, app/shell-rules.js). Pure: no DOM, no database.
import { seesQuoteMoney, canBuildQuote, isTableManager } from './manager-rules.js';
import { writesChar, menuOf } from './shell-rules.js';
import { PEOPLE, isSales } from './protocol.js';
import { stepsOf } from './process-mine.js';

const enc = encodeURIComponent;
const known = (v) => !!v && !v.error;
// Who reads the characterization without writing it (as readsChar in app/intake-ui.js).
const CHAR_READERS = ['ilai', 'nirel'];
// Who writes the scripts (as writesScripts in app/intake-ui.js): the owner, Lior and Omer.
const writesScripts = (v) => known(v) && ((!v.me && v.scope === 'office') || v.me === 'lior' || v.me === 'omer');
const inMenu = (v, page) => menuOf(v).some((it) => String(it.href).split(/[?#]/)[0] === page);

// The tools, in the order they show. `may(v, ctx)`: today's rule; `href(id, v)`: the page.
export const TOOLS = [
  { key: 'card', label: 'כרטיס לקוח', may: (v) => known(v), href: (id) => `client.html?id=${enc(id)}` },
  // The contract part of the card ("חוזה ומסמכים"): not for whoever sees no money (Nadia, Anna, Ilai…).
  { key: 'contract', label: 'חוזה', may: (v) => seesQuoteMoney(v), href: (id) => `client.html?id=${enc(id)}#contract-docs` },
  { key: 'char', label: 'טופס איפיון', may: (v) => writesChar(v) || (known(v) && CHAR_READERS.includes(v.me)),
    href: (id, v) => (writesChar(v) ? `intake.html?id=${enc(id)}&only=char` : `intake.html?id=${enc(id)}`) },
  { key: 'gantt', label: 'גאנט', may: (v) => known(v), href: (id) => `gantt.html?id=${enc(id)}` },
  { key: 'content', label: 'תכנים', may: (v) => known(v), href: (id) => `client.html?id=${enc(id)}#content-months` },
  // The card's vault tab, as the characterization form opens it: the person's vault flag (public.can_use_vault()).
  { key: 'vault', label: 'כספת', may: (v, ctx) => known(v) && ctx.vault === true, href: (id) => `client.html?id=${enc(id)}#tab-access` },
  { key: 'scripts', label: 'תסריטים', may: (v) => writesScripts(v), href: (id) => `scripts.html?id=${enc(id)}` },
  { key: 'calendar', label: 'יומן', may: (v) => known(v) && inMenu(v, 'calendar.html'), href: () => 'calendar.html' },
];
const byKey = new Map(TOOLS.map((t) => [t.key, t]));
// The client's panel shows these (the scripts and the calendar come from a step only).
const PANEL = ['card', 'contract', 'char', 'gantt', 'content', 'vault'];

// [{ key, label, href }] for a client's panel. ctx: { vault: the person's vault flag }.
export function clientTools(viewer, clientId, ctx = {}) {
  return PANEL.map((k) => byKey.get(k)).filter((t) => t.may(viewer, ctx)).map((t) => ({ key: t.key, label: t.label, href: t.href(clientId, viewer) }));
}

// Each step's tool (app/process-table.js DOMAINS). A step not here has no page of its own.
export const STEP_TOOLS = {
  'pkg.videos': 'content', 'pkg.graphics': 'content', 'pkg.shootdays': 'calendar',
  'pkg.contract': 'contract', 'pkg.influencers': 'contract', 'pkg.extras': 'contract', 'sales.paid': 'contract',
  'sales.charcall': 'calendar',
  'char.done': 'char', 'char.access': 'vault',
  'sched.date': 'calendar',
  'scripts.written': 'scripts', 'scripts.zoom': 'calendar', 'scripts.ok': 'scripts',
  'shoot.confirm': 'calendar', 'shoot.done': 'calendar',
  'edit.edited': 'gantt', 'edit.sent': 'gantt', 'edit.approved': 'gantt',
  'ops.gantt': 'gantt', 'ops.scheduled': 'content',
};

// { key, label, href, text: 'פתיחת <tool>' } of a step for this person, or null.
export function stepTool(viewer, stepId, clientId, ctx = {}) {
  const t = byKey.get(STEP_TOOLS[stepId]);
  if (!t || !t.may(viewer, ctx)) return null;
  return { key: t.key, label: t.label, href: t.href(clientId, viewer), text: `פתיחת ${t.label}` };
}

// "יצירת חוזה חדש": the builder (index.html), for whoever builds quotes today.
export const NEW_CONTRACT = { label: 'יצירת חוזה חדש', href: 'index.html' };
export const mayNewContract = (viewer) => canBuildQuote(viewer);

// ── A cell opens the step's own page (the owner, 31.12.2026; docs/ops.md, section 175) ──
// For whoever owns the step (and the table's managers): the page where the step is done, for that client.
// [{ key, label, href }]: usually one; "אפיון בוצע" gives two (to fill the form, or to read the filled one).
// ctx: { vault: the person's vault flag, rows: the step settings }. In "צפייה בתור" the pages open read only.
const cardHref = (id) => `client.html?id=${enc(id)}`;
const one = (key, label, href) => ({ key, label, href });
export const STEP_OPENS = {
  'char.done': (v, id) => [
    ...(writesChar(v) ? [one('char-fill', 'ביצוע אפיון', `intake.html?id=${enc(id)}&only=char`)] : []),
    one('char-read', 'צפייה בטופס האפיון', `intake.html?id=${enc(id)}&doc=1`)],
  'char.access': (v, id, ctx) => [ctx.vault === true ? one('vault', 'פתיחת הכספת', `client.html?id=${enc(id)}#tab-access`) : one('card', 'כרטיס הלקוח', cardHref(id))],
  'sched.date': () => [one('calendar', 'פתיחת היומן', 'calendar.html')],
  'setup.gfx': (v, id) => [one('card', 'כרטיס הלקוח', cardHref(id))],
  'setup.metricool': (v, id) => [one('gantt', 'פתיחת הגאנט', `gantt.html?id=${enc(id)}`)],
  'ops.gantt': (v, id) => [one('gantt', 'פתיחת הגאנט', `gantt.html?id=${enc(id)}`)],
  'ops.scheduled': (v, id) => [one('gantt', 'פתיחת הגאנט', `gantt.html?id=${enc(id)}`)],
  'shoot.confirm': (v, id) => [one('prep', 'לפני יום הצילום', `prep.html?id=${enc(id)}`)],
  'shoot.done': (v, id) => [one('shoot', 'יום הצילום', `shoot.html?id=${enc(id)}`)],
  'scripts.written': (v, id) => [one('scripts', 'פתיחת התסריטים', `scripts.html?id=${enc(id)}`)],
  'scripts.ok': (v, id) => [one('scripts', 'פתיחת התסריטים', `scripts.html?id=${enc(id)}`)],
  // Stav's deals are on deal.html (her list); for anyone else the client's contract, when they see money.
  'sales.paid': (v, id) => (isSales(v.me) ? [one('deal', 'פתיחת העסקאות', 'deal.html')]
    : seesQuoteMoney(v) ? [one('contract', 'פתיחת החוזה', `client.html?id=${enc(id)}#contract-docs`)] : []),
  // An editor's own editing page, at the client; anyone else the Gantt.
  'edit.edited': (v, id) => (PEOPLE[v.me]?.editor ? [one('editor', 'העריכה שלי', `editor.html#c-${enc(id)}`)] : [one('gantt', 'פתיחת הגאנט', `gantt.html?id=${enc(id)}`)]),
};
export const mayOpenStep = (viewer, stepId, rows = []) => known(viewer) && (isTableManager(viewer) || stepsOf(viewer.me, rows).has(stepId));
export function stepOpens(viewer, stepId, clientId, ctx = {}) {
  const f = STEP_OPENS[stepId];
  if (!f || !mayOpenStep(viewer, stepId, ctx.rows || [])) return [];
  return f(viewer, clientId, ctx);
}
