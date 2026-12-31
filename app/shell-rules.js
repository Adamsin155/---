// The app menu's plain rules: which screens the signed-in person is offered, in what
// order, which of them sit in the phone's bottom bar, and which one is the page they
// are on. One list for every page (the side menu on a wide screen, the bottom bar and
// "עוד" on a phone; app/shell.js draws it). It only gathers the rules the pages
// already had: the office's screens (officeScreens, which app/office-ui.js
// officeLinks draws), the managers' two profiles (app/manager-rules.js), the team
// screen (app/team-rules.js), and the predicates of health.js, messages-logic.js and
// insights.js, repeated here in one line each so that the quote pages do not load those
// modules (tests/shell.test.mjs holds them equal for every role).
// Screens only: what anyone may read or open is decided by the database and by each
// page's own gate. No DOM here, so node can test it.
import { PEOPLE, isSales, isMakeup, isBookkeeper, seesShootDaysOnly } from './protocol.js';
import { isOwnerView, canManageTeam } from './team-rules.js';
import { canAsk } from './ask-logic.js';
import {
  isManager, hasProfiles, canSeeShootTable, canSeeQuoteList, canBuildQuote, managerHome, MODES, BACK_LABEL, isClientDesk,
} from './manager-rules.js';
import { hasMyTable, cachedSettingRows } from './process-mine.js';
import { ownersV17, isNewSystem } from './new-system.js';

const known = (v) => !!v && !v.error;
const officeOf = (v) => known(v) && v.scope === 'office';
// As canSendMessages (messages-logic.js), canSeeInsights (insights.js).
const sendsMessages = (v) => known(v) && ((!v.me && v.scope === 'office') || ['irit', 'lior', 'ofir', 'nadia', 'anna'].includes(v.me));
const seesInsights = (v) => known(v) && ((!v.me && v.scope === 'office') || ['lior', 'irit', 'ofir', 'nadia', 'anna'].includes(v.me));
// As canSeePayments (payments-logic.js): the owners and Ofir.
const seesPayments = (v) => isOwnerView(v) || (known(v) && v.me === 'ofir');
// The calendar page ("יומן", calendar.html; 15.10.2026): everyone with client work, not the
// field sales (as seesCalendar in calendar-view.js).
const seesCalendar = (v) => known(v) && v.scope !== 'sales' && v.scope !== 'makeup' && v.scope !== 'bookkeeper' && !isSales(v.me) && (v.scope === 'office' || !!v.me);
// The pink "לקוח חדש" on clients.html (the owner, 20.10.2026; Lior and Ofir since
// 27.10.2026): the owners, Irit, Lior and Ofir (processes 2–3 are Irit's; a signed agreement
// opens its client by itself, app/client-open.js, and the field sales have no clients list).
// Hidden for Ilai, the editors and Eli. A screen only: the database decides who may write a
// client (the office, "office adds clients").
export const CLIENT_OPENERS = ['irit', 'lior', 'ofir', 'nadia', 'anna'];
export const opensClients = (v) => known(v) && v.scope === 'office' && (!v.me || CLIENT_OPENERS.includes(v.me));
// "אפיון" / "עדכון אפיון" / "אפיון חדש" (the owner, 27.10.2026): the characterization form at
// any time, with no clock (intake.html?id=…&only=char, and intake.html with no client to pick
// one): the owners, Irit, Lior and Ofir. public.characterizations is the office's to write.
// Shiel (9.11.2026) runs the meetings and is not the office: he writes the form too, on his own
// screens (MEETING_PEOPLE), and so does Amit (15.11.2026). (Noam did too, from 1.11 until she left on 10.11.2026.)
export const CHAR_WRITERS = ['irit', 'lior', 'ofir', 'amit', 'shiel', 'nadia', 'anna', 'omer']; // Omer since 9.12.2026 // Shiel since 9.11.2026, Amit since 15.11.2026
// Outside the office, who runs the characterization meeting itself: the end of the meeting and
// its form (process 4, intake.html#end and #form) on the clients whose work is theirs.
export const MEETING_PEOPLE = ['amit', 'shiel']; // Amit (15.11.2026); Shiel (9.11.2026): characterizations only
// Their own work like Ilai, but the list of clients is all of them, to reach any client's vault (the
// owner, 1.11.2026). The database already answers them for every client (public.is_office()).
export const ALL_CLIENTS_PEOPLE = ['amit', 'shiel'];
export const listsAllClients = (me) => ALL_CLIENTS_PEOPLE.includes(me);
export const writesChar = (v) => known(v) && (v.scope === 'office' || MEETING_PEOPLE.includes(v.me)) && (!v.me || CHAR_WRITERS.includes(v.me));
// The index of the content Gantt: the office, Ilai and Amit (as worksCycle in month-ui.js; Amit since
// 15.11.2026, for the Metricool card: she connects the pages she set up).
export const seesGantt = (v) => known(v) && (v.scope === 'office' || v.me === 'ilai' || v.me === 'amit');
// Who changes a Gantt: Ilai, Irit (22.10.2026), Ofir and Lior (4.11.2026) and the owner
// (public.can_edit_gantt() decides).
export const GANTT_EDITORS = ['ilai', 'irit', 'ofir', 'lior', 'nadia', 'anna'];
export const editsGantt = (v) => known(v) && (GANTT_EDITORS.includes(v.me) || (!v.me && v.scope === 'office'));

// The office screens, one order everywhere: Ofir's queue, the pass over the clients (Irit's
// since 26.10.2026; Ofir, who did it until then, and the owner look at it), Lior's decisions
// (and the assignment, which he takes when Ofir cannot), all three for the owner; the monthly
// insights for the owner and Lior; the package year for the office and Ilai.
export function officeScreens(viewer) {
  const me = viewer?.me || null;
  const ok = known(viewer);
  const owner = ok && !me && viewer.scope === 'office';
  return [
    // Since 4.11.2026 all three for Irit, Ofir and Lior too (the managers have every screen of the owners').
    ['qa', 'qa.html', 'בקרה ושיוך', me === 'ofir' || me === 'lior' || me === 'irit' || me === 'nadia' || me === 'anna' || owner],
    // "מעבר על הלקוחות" (pass.html) left the menu on 30.12.2026 (the owner; docs/ops.md, section 171): the page stays.
    ['decisions', 'decisions.html', 'החלטות', me === 'lior' || me === 'ofir' || me === 'irit' || me === 'nadia' || me === 'anna' || owner],
    ['insights', 'insights.html', 'תובנות', seesInsights(viewer)],
    ['year', 'year.html', 'שנת החבילה', ok && ((viewer.scope === 'office' && !isClientDesk(viewer)) || me === 'ilai')], // not Omer's (9.12.2026)
  ].filter(([, , , show]) => show).map(([id, href, label, , short]) => (short ? { id, href, label, short } : { id, href, label }));
}

export const QUOTE_LABEL = 'הצעה חדשה והכנת חוזה';
export const MAKEUP_ITEM = { id: 'makeup', href: 'makeup.html', label: 'הימים שלי עם נטלי' };
export const BOOKKEEPER_ITEM = { id: 'bookkeeper', href: 'bookkeeper.html', label: 'לקוחות לחשבוניות' };
// Omer's menu (the owner, 9.12.2026): the clients, the builder, the sent quotes and the calendar (his
// clients' Zoom meetings). No "המשימות שלי": no item of the protocol is his. The scripts and the
// characterization open from each client's card (they are a client's, no list of their own).
export const DESK_HOME = 'clients.html#clients';
export const DESK_MENU = [
  { id: 'clients', href: DESK_HOME, label: 'לקוחות' },
  { id: 'quote', href: 'index.html', label: QUOTE_LABEL, short: 'הצעה וחוזה' },
  { id: 'quotes', href: 'quotes.html', label: 'הצעות שנשלחו' },
  { id: 'calendar', href: 'calendar.html', label: 'יומן' },
];
const ASK_ITEM = { id: 'ask', href: 'ask.html', label: 'שאלו את המערכת', short: 'שאלו' };
// "הטבלה שלי" (the owner, 30.12.2026; docs/ops.md, section 169): the management table cut to this
// person's domains, for everyone who owns at least one step (the step settings, app/process-mine.js;
// the copy last read on this device, else the defaults).
export const MY_TABLE_ITEM = { id: 'mytable', href: 'my-table.html', label: 'הטבלה שלי', short: 'הטבלה' };
const myTable = (viewer) => (hasMyTable(viewer, cachedSettingRows()) ? [MY_TABLE_ITEM] : []);
// v17 (Ofir's domains, the new system only; app/owners-v17.js): Stav (1, 3, 34, 35) and Omer (12, 13) own
// protocol items, so "המשימות שלי" is in their menu too (Omer starts on it; Stav keeps starting on her deals).
const MINE_ITEM = () => ({ id: 'mine', href: MODES.mine.href, label: MODES.mine.label });
const mineV17 = () => (ownersV17() ? [MINE_ITEM()] : []);
// ── "ניהול תהליכים" (the owner, 30.12.2026; docs/ops.md, section 173) ──
// In the new system every member of staff in Ofir's table (and the owners and the managers) starts on the
// management table of their own world (my-table.html), and "המשימות שלי" has no entry: the table is the
// menu's first item instead. Eli is not in Ofir's table and keeps his page; so do whoever owns no step
// (the other editors, Nirel, Shiel, Amos, the makeup artist, the bookkeeper).
export const TABLE_HOME = 'my-table.html';
export const TABLE_ITEM = { id: 'mytable', href: TABLE_HOME, label: 'ניהול תהליכים', short: 'טבלה' };
export const landsOnTable = (viewer) => isNewSystem() && known(viewer) && viewer.me !== 'eli'
  && (isManager(viewer) || hasMyTable(viewer, cachedSettingRows()));
// Every screen this person may open, in the menu's order. The owners, Irit, Ofir and
// Lior see this list in two parts, one profile at a time: profileMenu below.
export function menuOf(viewer) {
  const list = menuBase(viewer);
  const out = landsOnTable(viewer) ? unique([TABLE_ITEM, ...list.filter((it) => it.id !== 'mine' && it.id !== 'mytable')]) : list;
  return isNewSystem() ? cutNew(viewer, out) : out;
}
// ── Every person's own world (the owner, 31.12.2026; docs/ops.md, section 175), the new system only ──
// Out of everyone's menu, "עוד" and band (the owners' too): "מבט מנהל" (owner.html), "מעקב לקוחות", "החלטות",
// "תובנות" and "שנת החבילה". The pages stay; only the links go. The step settings (owner.html#settings), which
// were reached through "מבט מנהל", get an entry of their own, for the owners. No contract for Omer, Amit, Anna
// and Nadia (neither the builder nor the sent quotes), and no "הלקוחות שלי בעריכה" for Anna and Nadia.
// Every member of staff reads every client's card (the owner's decision; the database:
// supabase/migrations/20270103150000_all_staff_read_clients.sql), so the list is "לקוחות" for everyone.
export const GONE_V17 = ['manager', 'tracking', 'decisions', 'insights', 'year'];
export const NO_CONTRACT_V17 = ['omer', 'amit', 'anna', 'nadia'];
export const NO_EDITOR_ITEM_V17 = ['anna', 'nadia'];
export const SETTINGS_ITEM = { id: 'settings', href: 'owner.html#settings', label: 'הגדרות שלבים' };
function cutNew(viewer, list) {
  const me = known(viewer) ? viewer.me : null;
  const out = list.filter((it) => !GONE_V17.includes(it.id)
    && !(NO_CONTRACT_V17.includes(me) && (it.id === 'quote' || it.id === 'quotes'))
    && !(NO_EDITOR_ITEM_V17.includes(me) && it.id === 'editor'))
    .map((it) => (it.id === 'clients' && it.label !== 'לקוחות' ? { ...it, label: 'לקוחות' } : it));
  return isOwnerView(viewer) ? unique([...out, SETTINGS_ITEM]) : out;
}
// The person's own buttons in the band (the owner, 31.12.2026): [{ id, href, label }], each one a page of the
// person's menu (so nobody gets a page they may not open); the rest of the menu stays under "עוד" (bandMore).
export const BAND_IDS = {
  owner: ['gantt', 'quote', 'calendar', 'clients'],
  irit: ['gantt', 'quote', 'calendar', 'clients', 'shoot'],
  ofir: ['gantt', 'quote', 'calendar', 'clients'],
  lior: ['gantt', 'quote', 'calendar', 'clients', 'shoot', 'prep'],
  ilai: ['gantt'],
  omer: ['clients', 'calendar'],
  amit: ['clients'],
  stav: ['deal', 'calendar'],
  yariv: ['editor'],
  anna: ['clients'],
  nadia: ['clients'],
};
const BAND_LABEL = { quote: 'הכנת חוזה' };
export function bandTools(viewer) {
  if (!known(viewer)) return [];
  const ids = BAND_IDS[isOwnerView(viewer) ? 'owner' : viewer.me] || [];
  const items = menuOf(viewer);
  return ids.map((id) => items.find((it) => it.id === id)).filter(Boolean)
    .map((it) => ({ id: it.id, href: it.href, label: BAND_LABEL[it.id] || it.label }));
}
// "עוד" beside the band's own buttons: everything else of moreOf.
export const bandMore = (viewer) => { const ids = new Set(bandTools(viewer).map((t) => t.id)); return moreOf(viewer).filter((it) => !ids.has(it.id)); };
// "עוד" in the band of "ניהול תהליכים": every other page of the person's menu today (both profiles), never
// "המשימות שלי" or the table itself; pass.html left the menu before (section 171).
export const moreOf = (viewer) => menuOf(viewer).filter(shownIn(viewer)).filter((it) => it.id !== 'mytable' && it.id !== 'mine' && it.href !== 'pass.html');
// The band's own "גאנט תוכן" button (the owner, 30.12.2026: Ilai must see it at once): whoever has it in the menu.
export const bandGantt = (viewer) => moreOf(viewer).find((it) => it.id === 'gantt') || null;
function menuBase(viewer) {
  const me = viewer?.me || null;
  // The field sales: their deals, and "שאלו את המערכת" (everyone on the staff since 29.10.2026).
  // "יומן" for those in SALES_CALENDAR (22.11.2026): only which days are taken by shoot days.
  if (known(viewer) && isSales(me)) {
    return [{ id: 'deal', href: 'deal.html', label: 'עסקה חדשה' }, ...mineV17(), ...myTable(viewer),
      ...(seesShootDaysOnly(me) ? [{ id: 'calendar', href: 'calendar.html', label: 'יומן' }] : []), ASK_ITEM];
  }
  // Natali's makeup artist (15.11.2026; docs/ops.md, section 133): her one screen, and nothing else.
  if (known(viewer) && isMakeup(me)) return [MAKEUP_ITEM];
  // The bookkeeper (16.11.2026; docs/ops.md, section 137): her one screen, and nothing else.
  if (known(viewer) && isBookkeeper(me)) return [BOOKKEEPER_ITEM];
  // Omer, the clients' desk (9.12.2026; docs/ops.md, section 161): his own short menu, and nothing else.
  if (isClientDesk(viewer)) return [...mineV17(), ...DESK_MENU.filter((it) => it.id !== 'quote' || canBuildQuote(viewer)), ...myTable(viewer)];
  const list = [{ id: 'mine', href: MODES.mine.href, label: MODES.mine.label }];
  if (!known(viewer)) return list; // not identified: nothing is assumed
  const office = officeOf(viewer);
  if (isManager(viewer)) {
    list.push({ id: 'manager', href: MODES.manager.href, label: MODES.manager.label }); // the owner, Irit, Ofir: behind the button
  }
  // "כל הלקוחות במבט" (owner.html#all, Lior's until he became a manager) left the menu on 30.12.2026:
  // the screen's tab is hidden; "הטבלה שלי" instead, for whoever owns a step.
  list.push(...myTable(viewer));
  list.push({ id: 'clients', href: 'clients.html#clients', label: office || listsAllClients(me) ? 'לקוחות' : 'הלקוחות שלי' });
  // The content Gantt of every client (gantt.html without a client), 6.10.2026: Ilai, whose
  // it is, always has a way in, also with no open work; the owner, Irit, Lior and Ofir read.
  if (seesGantt(viewer)) list.push({ id: 'gantt', href: 'gantt.html', label: 'גאנט תוכן' });
  // "מעקב לקוחות" (the owner, 9.11.2026, for Irit): one table of the clients in work, the editor
  // and the videos, graphics and shoot days against the package (tracking.html). The owners and
  // the managers (Irit, Lior, Ofir); in Irit's own profile, in the others' manager profile.
  // Ilai too since 10.11.2026: its first tab, where he fixes the graphics count (app/tracking-fix-logic.js).
  if (isManager(viewer) || me === 'ilai') list.push({ id: 'tracking', href: 'tracking.html', label: 'מעקב לקוחות' });
  list.push(...officeScreens(viewer));
  if (office) list.push({ id: 'prep', href: 'prep.html', label: 'לפני יום צילום', short: 'לפני צילום' });
  if (sendsMessages(viewer) && viewer.me !== 'irit') list.push({ id: 'messages', href: 'messages.html', label: 'הודעות ללקוחות' });
  if (PEOPLE[me]?.editor) list.push({ id: 'editor', href: 'editor.html', label: 'הלקוחות שלי בעריכה', short: 'בעריכה' });
  if (me === 'eli' || office) list.push({ id: 'shoot', href: 'shoot.html', label: 'ימי צילום' });
  // The meetings and shoot days in a week or a month (15.10.2026): the office sees every
  // client's, everyone else their own (app/calendar-view.js).
  if (seesCalendar(viewer)) list.push({ id: 'calendar', href: 'calendar.html', label: 'יומן' });
  // Every client by its last shoot day, the oldest first (6.10.2026): Lior, Ofir and the owner.
  if (canSeeShootTable(viewer)) list.push({ id: 'shoot-table', href: 'owner.html#shoots', label: 'טבלת ימי צילום' });
  // The builder of a quote and of the contract (the owner's wording, 7.10.2026). `short` is
  // the name in the phone's bottom bar, where the full one does not fit a quarter of 360px.
  // Only for whoever builds a contract (canBuildQuote, 8.10.2026): the owners, Irit, Lior, and Ofir since 28.10.2026.
  // Amit since 22.11.2026 (with the list of sent quotes and its amounts, seesQuoteMoney).
  if (canBuildQuote(viewer)) list.push({ id: 'quote', href: 'index.html', label: QUOTE_LABEL, short: 'הצעה וחוזה' });
  // The list of sent quotes: the owners and Irit (6.10.2026), and Ofir with its amounts
  // (29.10.2026; the database answers nobody else).
  if (canSeeQuoteList(viewer)) list.push({ id: 'quotes', href: 'quotes.html', label: 'הצעות שנשלחו' });
  // "שאלו את המערכת" (29.10.2026): everyone on the staff (the ask function decides). In the
  // manager profile for whoever has one, and at the end of everyone else's menu; on a phone it
  // never takes a place in the bottom bar (barOf), so that nobody's bar changes.
  if (canAsk(viewer)) list.push(ASK_ITEM);
  if (canManageTeam(viewer)) list.push({ id: 'team', href: 'team.html', label: 'צוות' });
  // "תשלומי לקוחות" (the owner, 11.11.2026; payments.html): how each client pays. The owners,
  // who write, and Ofir, who reads (public.client_payments decides the same). Nothing of the
  // payments app below: that one stays the owners' only.
  if (seesPayments(viewer)) list.push({ id: 'payments', href: 'payments.html', label: 'תשלומי לקוחות' });
  // The payments app (payouts/, another app with its own gate, public.payout_owners): the owners
  // only, also after 4.11.2026 (the managers have everything else of the owners' menu).
  if (isOwnerView(viewer)) list.push({ id: 'payouts', href: 'payouts/', label: 'אסטרטג פיימנט' });
  return unique(list);
}
// No screen twice: one entry per id, per address and per name (the first one stays).
function unique(list) {
  const seen = new Set();
  return list.filter((it) => {
    const keys = [`id:${it.id}`, `href:${it.href}`, `label:${it.label}`];
    if (keys.some((k) => seen.has(k))) return false;
    for (const k of keys) seen.add(k);
    return true;
  });
}

// The way back from a page that is not this person's ("אין לך גישה לעמוד הזה"): their own
// first screen. The field sales have one screen, their deals; everyone else their tasks.
export const homeLink = (viewer) => (landsOnTable(viewer) ? { href: TABLE_HOME, label: 'מעבר לניהול תהליכים' }
  : known(viewer) && isSales(viewer.me)
  ? { href: 'deal.html', label: 'מעבר לעסקה חדשה' }
  : known(viewer) && isMakeup(viewer.me) ? { href: 'makeup.html', label: 'מעבר לימים שלי עם נטלי' }
  : known(viewer) && isBookkeeper(viewer.me) ? { href: 'bookkeeper.html', label: 'מעבר ללקוחות לחשבוניות' }
  : isClientDesk(viewer) && !ownersV17() ? { href: DESK_HOME, label: 'מעבר ללקוחות' }
    : { href: MODES.mine.href, label: 'מעבר להמשימות שלי' });

// The person's home: the one answer to "where does this person start" (the owner's rule,
// 9.10.2026; docs/ops.md, section 54). Everyone on "המשימות שלי" in the personal profile:
// the owners and the office, Ilai, and since that day also the editors, Nirel and Eli
// (who used to land on editor.html / shoot.html; those stay one tap away in their menu).
// The field sales have no "המשימות שלי": their home is the deal page.
export const homeHref = (viewer) => homeLink(viewer).href;
// After a sign-in form said yes: stay on this page, or go home.
//   { stay: true }                 this page is the person's home already
//   { stay: true, rewrite: href }  the same page, another tab of it: the address becomes the home
//   { stay: true, guard: href }    a deep link opened on purpose in this visit (`entry`):
//                                  the page opens; if it answers "אין לך גישה", go to `guard`
//   { go: href }                   any other page: the home
export function afterSignIn(viewer, { pathname = '', hash = '', search = '', entry = false } = {}) {
  const home = homeHref(viewer);
  const to = split(home);
  const here = pageOf(pathname);
  const atHome = here === to.page && !search;
  if (atHome && (here !== 'clients.html' || !hash || hash === to.hash)) return { stay: true };
  if (entry) return { stay: true, guard: home };
  if (atHome) return { stay: true, rewrite: home };
  return { go: home };
}

// ── The two profiles of the owners, Ofir, Lior (6.10.2026) and Irit (7.10.2026) ──
// The personal profile: only what this person acts on every day, "המשימות שלי" first.
// Everything else they may open is the manager profile's, behind the one button at the
// top of every screen. The clients list is in both (a client is looked up from either).
export const PERSONAL = {
  owner: ['mine', 'clients', 'quote', 'quotes'],                 // their tasks and approvals, a client, a contract
  lior: ['mine', 'mytable', 'clients', 'decisions', 'messages', 'shoot', 'calendar'], // his decisions, the clients' messages, the shoot day, the calendar
  ofir: ['mine', 'mytable', 'clients', 'qa', 'calendar'],                   // his queue and his meetings (the owner, 15.10.2026); the pass is Irit's since 26.10.2026
  // Irit: her tasks, a client, her pass over the clients (26.10.2026), her part before a
  // shoot day and the clients' requests, the daily messages to clients, the calendar she
  // invites from (15.10.2026), and building and following a contract.
  // "בקרה ושיוך" since 3.11.2026 (the owner).
  // "מעקב לקוחות" since 9.11.2026 (the owner: it is for her).
  irit: ['mine', 'mytable', 'clients', 'tracking', 'qa', 'prep', 'calendar', 'quote', 'quotes'],
  // Nadia and Anna (managers since 8.12.2026): their own editing stays their personal profile,
  // as before; every manager screen is behind "מבט מנהל".
  nadia: ['mine', 'mytable', 'clients', 'editor', 'calendar', 'ask'],
  anna: ['mine', 'mytable', 'clients', 'editor', 'calendar', 'ask'],
};
const IN_BOTH = ['clients'];
// "ניהול תהליכים" (section 173): for whoever lands on it, the way home from either profile.
const inBoth = (viewer) => (landsOnTable(viewer) ? [...IN_BOTH, 'mytable'] : IN_BOTH);
// Screens a person may open that are not in their menu (the page review of Ofir, Lior and
// Ilai, approved by the owner on 20.10.2026): another person's work, or a repeat of what
// another screen of theirs already holds. Nothing is closed: the pages open by their
// address and from the links in the work, and menuOf keeps them, so a page head's link to
// them stays hidden too (app/shell.js hideRepeats) and profileOf still places them.
//   lior  "בקרה ושיוך" (Ofir's), "לפני יום צילום" (Irit's), and "טבלת ימי צילום",
//         which is a tab of "כל הלקוחות במבט" already;
//   ilai  "שנת החבילה" and "יומן": both only repeat his "המשימות שלי";
//   ofir  his manager profile without "גאנט תוכן", "שנת החבילה" and "לפני יום צילום"
//         (Ilai's and Irit's work). "החלטות" (as Lior's backup) and "ימי צילום" stay
//         until the owner decides (one line here to take back).
// Since 4.11.2026 (the owner: the managers get every screen the owners' menu shows; docs/ops.md,
// section 96) nothing is left out of Lior's and Ofir's menus: until then Lior's lacked
// 'qa', 'prep', 'shoot-table' and Ofir's 'gantt', 'year', 'prep'.
export const NOT_IN_MENU = {
  ilai: ['year', 'calendar'],
};
const shownIn = (viewer) => { const out = NOT_IN_MENU[known(viewer) ? viewer.me : null] || []; return (it) => !out.includes(it.id); };
const profileKey = (viewer) => (hasProfiles(viewer) ? viewer.me || 'owner' : null);
// The tabs of clients.html that are the manager profile's, for whoever has profiles: the
// whole team's work (#team: the list of "המשימות שלי" with the choice of whose), the
// office's daily review and the performance. The daily review stays in Irit's personal
// profile: the daily control over every task (process 32) is her own process, and since
// 26.10.2026 the pass over the clients (process 33, pass.html) too.
export const MANAGER_TABS = ['team', 'control', 'performance'];
const OWN_TABS = { irit: ['control'] };
export const managerTabs = (viewer) => (hasProfiles(viewer) ? MANAGER_TABS.filter((t) => !(OWN_TABS[profileKey(viewer)] || []).includes(t)) : []);
// The menu of one profile ('mine' or 'manager'); for anyone without profiles, the whole menu.
export function profileMenu(viewer, profile) {
  const items = menuOf(viewer).filter(shownIn(viewer));
  // The new system has no "מבט מנהל" (section 175): one menu, with every page of both profiles.
  if (isNewSystem()) return items;
  const mine = PERSONAL[profileKey(viewer)];
  if (!mine) return items;
  const both = inBoth(viewer);
  if (profile !== 'manager') return items.filter((it) => mine.includes(it.id) || both.includes(it.id));
  return items.filter((it) => !mine.includes(it.id) || both.includes(it.id));
}
// The button at the top of every screen: { to, label, href }, or null without profiles.
export function profileSwitch(viewer, profile) {
  if (!hasProfiles(viewer) || isNewSystem()) return null; // no "מבט מנהל" in the new system (section 175)
  if (profile === 'manager' && landsOnTable(viewer)) return { to: 'mine', label: 'חזרה לטבלה', href: TABLE_HOME };
  return profile === 'manager'
    ? { to: 'mine', label: BACK_LABEL, href: MODES.mine.href }
    : { to: 'manager', label: MODES.manager.label, href: managerHome(viewer) };
}
// Which profile this page is shown in. A page of one profile only decides by itself, so
// a manager screen opened by its address or from a notification opens in the manager
// profile; a page of both (a client's card, the clients list) keeps the last choice.
// On clients.html: "המשימות שלי" (#mine) is personal; the team's work (#team), the
// office's daily review and the performance are the manager's (managerTabs).
export function profileOf(viewer, pathname, hash = '', search = '', saved = null) {
  const mine = PERSONAL[profileKey(viewer)];
  if (!mine) return null;
  const last = saved === 'manager' ? 'manager' : 'mine';
  const page = pageOf(pathname);
  if (page === 'owner.html') return 'manager';
  if (page === 'clients.html') {
    if (isMineHash(hash)) return 'mine';
    return managerTabs(viewer).includes(hash.slice(1)) ? 'manager' : last;
  }
  const { id } = currentOf(menuOf(viewer), pathname, hash, search);
  if (!id || IN_BOTH.includes(id)) return last;
  return mine.includes(id) ? 'mine' : 'manager';
}

// The role's own first screen (app/office-ui.js firstScreenOf), as a menu id; for Ilai,
// who stays on "המשימות שלי", his own screen is the Gantt.
const HOME = { ofir: 'qa', lior: 'decisions', eli: 'shoot', ilai: 'gantt' };
// The next one in the bar when the role's own screen is not in this profile: Lior's
// manager profile keeps the package year (the renewals) there, not the Gantt (20.10.2026);
// Irit's phone keeps "לפני יום צילום" there, before her pass over the clients (26.10.2026).
// Ofir's manager profile keeps "החלטות" there, before the pass he may look at (26.10.2026).
const BAR_NEXT = { lior: 'year', irit: 'prep', ofir: 'decisions' };
const homeOf = (viewer) => {
  const me = viewer?.me || null;
  if (PEOPLE[me]?.editor) return 'editor';
  return HOME[me] || null;
};

// The phone's bottom bar: the three most important screens of this role and "עוד"
// for the rest; four screens or fewer all fit, and one screen needs no bar at all.
// Returns { bar: [items], more: [items] }, each in the menu's order.
// "שאלו את המערכת" (29.10.2026) never pushes a screen out of the bar: a menu of four with it
// all fits (Ilai, the field sales); a role whose own four screens filled the bar (the editors,
// Eli) keeps them, with the bot alone under "עוד"; in a longer menu it ranks last, as before.
// "הטבלה שלי" (30.12.2026) is as quiet: it never pushes a screen out of anyone's bar.
const QUIET_ALL = ['ask', 'mytable'];
export function barOf(items, viewer) {
  // "ניהול תהליכים" is the home of whoever lands on it (section 173): first in the bar, never quiet.
  const home = landsOnTable(viewer);
  const QUIET = home ? ['ask'] : QUIET_ALL;
  const rest = items.filter((it) => !QUIET.includes(it.id));
  if (items.length > 4 && rest.length < items.length && rest.length >= 2 && rest.length <= 4) {
    return { bar: rest, more: items.filter((it) => QUIET.includes(it.id)) };
  }
  if (items.length < 2) return { bar: [], more: [] };
  if (items.length <= 4) return { bar: items, more: [] };
  const first = [...(home ? ['mytable'] : []), 'mine', 'manager', homeOf(viewer), 'clients', BAR_NEXT[viewer?.me]].filter(Boolean);
  const rank = (it) => { const i = first.indexOf(it.id); return i < 0 ? first.length : i; };
  const picked = new Set([...items].sort((a, b) => rank(a) - rank(b)).slice(0, 3).map((it) => it.id));
  return { bar: items.filter((it) => picked.has(it.id)), more: items.filter((it) => !picked.has(it.id)) };
}

// A long menu in two parts (the simplicity pass of 6.10.2026; the office's menus had
// 11 to 16 entries in one run): the screens this role opens every day, in the menu's
// order, and the rest under a quiet "עוד" heading. Nothing is hidden and no entry
// changes: only where it stands. A menu of up to GROUP_FROM entries stays one list (8 since
// 26.10.2026: Irit's own menu, with her pass over the clients, is eight, and stays one list;
// 9 since 29.10.2026: Ofir's manager profile, with the sent quotes and "שאלו את המערכת").
// The phone's bar is always part of the daily ones (tests/shell.test.mjs).
// Lior's "כל הלקוחות במבט" ('overview') became "מבט מנהל" on 4.11.2026 (a manager).
const DAILY = {
  owner: ['mine', 'manager', 'clients', 'decisions', 'messages'],
  irit: ['mine', 'manager', 'clients', 'tracking', 'quote', 'quotes'], // "מעקב לקוחות" (9.11.2026)
  lior: ['mine', 'manager', 'clients', 'decisions', 'messages'],
  ofir: ['mine', 'manager', 'clients', 'qa'],
  nadia: ['mine', 'manager', 'clients', 'editor', 'calendar'], // managers since 8.12.2026: their editing first
  anna: ['mine', 'manager', 'clients', 'editor', 'calendar'],
};
export const GROUP_FROM = 9;
export function groupsOf(items, viewer) {
  const key = known(viewer) ? (viewer.me || (viewer.scope === 'office' ? 'owner' : null)) : null;
  const daily = DAILY[key];
  // "הטבלה שלי" (30.12.2026) does not make a menu long: nobody's menu changed its shape for it.
  if (!daily || items.filter((it) => it.id !== 'mytable').length <= GROUP_FROM) return { daily: items, rest: [] };
  const home = landsOnTable(viewer);
  const day = (it) => daily.includes(it.id) || (home && it.id === 'mytable');
  return { daily: items.filter(day), rest: items.filter((it) => !day(it)) };
}

// "המשימות שלי" on clients.html: no hash, #mine, and its "באיחור" tab (#late; docs/ops.md, section 50).
export const isMineHash = (hash) => !hash || hash === '#mine' || hash === '#late';
const split = (href) => { const [page, hash = ''] = String(href).split('#'); return { page: page || 'index.html', hash: hash ? `#${hash}` : '' }; };
export const pageOf = (pathname) => String(pathname || '').split('/').pop() || 'index.html';
// Pages that belong to a client: the menu marks the clients list as where they are.
const UNDER_CLIENTS = new Set(['client.html', 'gantt.html', 'scripts.html', 'intake.html']);

// Which menu item is this page: { id, exact }. `exact` is false for a page under an
// item (a client's card under the clients list), which is marked but is not "the page".
export function currentOf(items, pathname, hash = '', search = '') {
  const page = pageOf(pathname);
  const same = items.filter((it) => split(it.href).page === page);
  // gantt.html is the index; with a client (?id=…) it is a page under it.
  if (same.length === 1 && same[0].id === 'gantt') return { id: 'gantt', exact: !/[?&]id=/.test(String(search)) };
  if (same.length === 1) return { id: same[0].id, exact: true };
  if (same.length > 1 && page === 'owner.html') {
    // The shoot-day table (#shoots) is its own entry; every other tab is the manager's view.
    const table = (it) => split(it.href).hash === '#shoots';
    const hit = same.find((it) => table(it) === (hash === '#shoots')) || same[0];
    return { id: hit.id, exact: true };
  }
  if (same.length > 1) {
    // clients.html holds "המשימות שלי" (no hash, or #mine) and the lists (#clients, #control …).
    const mine = isMineHash(hash);
    const hit = same.find((it) => (split(it.href).hash === '#mine') === mine) || same[0];
    return { id: hit.id, exact: true };
  }
  if (UNDER_CLIENTS.has(page) && items.some((it) => it.id === 'clients')) return { id: 'clients', exact: false };
  return { id: null, exact: false };
}

// Whether a link (its href as written, resolved by the caller to page + hash) leads to
// a screen the menu already offers: such a link in a page head is not shown twice.
export function inMenu(items, pathname, hash = '') {
  const page = pageOf(pathname);
  return items.some((it) => {
    const s = split(it.href);
    if (s.page !== page) return false;
    if (page !== 'clients.html') return true;         // owner.html, owner.html#all: the same screen
    return (s.hash === '#mine') === isMineHash(hash);
  });
}

// The person's name and avatar. Pastel fills per person (ink text on each: 12:1 and up);
// the initials are the first two letters of the name.
export const AVATAR_FILL = {
  irit: '#FAD4DF', lior: '#D6E6FB', ofir: '#E3DBFC', ilai: '#D5F0E1', nadia: '#FDE9C4', yariv: '#D9F0F4',
  anna: '#F4DCF6', eli: '#E6E9C9', stav: '#FFE0CC', nirel: '#DDE3FA', amos: '#E9DCCB', noam: '#D4EEF0', amit: '#D3EBDF', shiel: '#F3E3D3', omer: '#DCE9F7', editor: '#E4E8F3',
};
export const avatarFill = (person) => AVATAR_FILL[person] || '#E4E8F3';
export const initialsOf = (name) => [...String(name || '').trim()].filter((c) => /\S/.test(c)).slice(0, 2).join('');
export function nameOf(viewer, email = '') {
  const me = viewer?.me || null;
  if (me && PEOPLE[me]) return PEOPLE[me].name;
  return String(email || '').split('@')[0];
}
