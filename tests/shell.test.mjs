// The app menu's rules (app/shell-rules.js): which screens each role is offered and in
// what order, the phone's bottom bar, the current page, and the head links the menu
// already offers. Held equal to the predicates the pages use (health.js,
// messages-logic.js, insights.js, team-rules.js, manager-rules.js, office-ui.js), so
// the menu never offers a screen a page would refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEOPLE, scopeOf } from '../app/protocol.js';
import { canSeeAllClients, canSeeOwnerScreen } from '../app/health.js';
import { canSendMessages } from '../app/messages-logic.js';
import { canSeeInsights } from '../app/insights.js';
import { canManageTeam, isOwnerView } from '../app/team-rules.js';
import { isManager, hasProfiles, canSeeQuoteList, seesFinance, canBuildQuote, canSeeOfficeQueues, canSeeQa } from '../app/manager-rules.js';
import { firstScreenOf } from '../app/office-ui.js';
import { worksCycle } from '../app/month-ui.js';
import { seesCalendar } from '../app/calendar-view.js';
import {
  menuOf, profileMenu, PERSONAL, homeLink, barOf, groupsOf, GROUP_FROM, currentOf, inMenu, officeScreens, pageOf, initialsOf, nameOf, avatarFill, AVATAR_FILL, seesGantt, editsGantt, NOT_IN_MENU, opensClients, writesChar, profileOf,
} from '../app/shell-rules.js';

const v = (me) => ({ me, scope: scopeOf(me), error: null });
const OWNER = v(null);
const ROLES = ['irit', 'lior', 'ofir', 'ilai', 'nirel', 'nadia', 'yariv', 'anna', 'eli', 'stav', 'amos'];
const ids = (viewer) => menuOf(viewer).map((it) => it.id);

// Everything each role may open. Since 6.10.2026 "הצעות שנשלחו" is the owners' and Irit's
// only (it left the menus of Ofir, Lior, Ilai, the editors and Eli), and the owners have
// the payments app. The owners, Ofir and Lior see this list one profile at a time (below).
test('everything each role may open, in one order', () => {
  // The calendar ("יומן", calendar.html; 15.10.2026) is everyone's but the field sales', after the shoot days.
  // "שאלו את המערכת" (ask.html, 29.10.2026): the owners, Lior and Ofir, before the team; the same
  // day, everyone on the staff ("תוסיף כבר לכולם וזהו"): at the end of each menu.
  assert.deepEqual(ids(OWNER), ['mine', 'manager', 'clients', 'gantt', 'tracking', 'qa', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'shoot', 'calendar', 'shoot-table', 'quote', 'quotes', 'ask', 'team', 'payments', 'payouts']);
  // The pass over the clients (pass.html) is Irit's since 26.10.2026; Ofir and the owner keep it, to look at.
  // The managers (4.11.2026; docs/ops.md, section 96): the owners' list without the payments app.
  const MANAGER_MENU = ['mine', 'manager', 'clients', 'gantt', 'tracking', 'qa', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'shoot', 'calendar', 'shoot-table', 'quote', 'quotes', 'ask', 'team'];
  assert.deepEqual(MANAGER_MENU, ids(OWNER).filter((id) => id !== 'payouts' && id !== 'payments'));
  // "הטבלה שלי" (30.12.2026, docs/ops.md, section 169): after the switch, for whoever owns a step
  // (the owner, who is no person, owns none).
  const MT = (list) => [...list.slice(0, 2), 'mytable', ...list.slice(2)];
  assert.deepEqual(ids(v('lior')), MT(MANAGER_MENU), 'lior');
  // "תשלומי לקוחות" (11.11.2026): Ofir reads it too (docs/ops.md, section 130); not the payments app.
  assert.deepEqual(ids(v('ofir')), [...MT(MANAGER_MENU), 'payments'], 'ofir');
  // Irit: the same without "הודעות ללקוחות" (off for her since 9.11.2026).
  assert.deepEqual(ids(v('irit')), MT(MANAGER_MENU).filter((id) => id !== 'messages'), 'irit');
  // The builder left the menus of Ilai, Nirel, the editors and Eli (8.10.2026): not theirs to do.
  assert.deepEqual(ids(v('ilai')), ['mine', 'mytable', 'clients', 'gantt', 'tracking', 'year', 'calendar', 'ask']);
  // Yariv answers for the editing on time ("עריכה - נערך"); Nirel owns no step.
  assert.deepEqual(ids(v('yariv')), ['mine', 'mytable', 'clients', 'editor', 'calendar', 'ask'], 'yariv');
  assert.deepEqual(ids(v('nirel')), ['mine', 'clients', 'editor', 'calendar', 'ask'], 'nirel');
  // Nadia and Anna (managers without money, 8.12.2026): the editors' menu in their own profile, the managers'
  // screens behind "מבט מנהל", and nothing of the money or the team page.
  for (const m of ['nadia', 'anna']) {
    assert.deepEqual(profileMenu(v(m), 'mine').map((it) => it.id), ['mine', 'mytable', 'clients', 'editor', 'calendar', 'ask'], m);
    assert.deepEqual(ids(v(m)), ['mine', 'manager', 'mytable', 'clients', 'gantt', 'tracking', 'qa', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'editor', 'shoot', 'calendar', 'shoot-table', 'quote', 'ask'], m);
    for (const id of ['quotes', 'payments', 'payouts', 'team']) assert.equal(ids(v(m)).includes(id), false, `${m}: ${id}`);
  }
  // Eli is not on Ofir's table (30.12.2026): his shoot page stays, no "הטבלה שלי".
  assert.deepEqual(ids(v('eli')), ['mine', 'clients', 'shoot', 'calendar', 'ask']);
  // The field agents: their own page, and the bot (29.10.2026).
  // Stav also has "יומן" since 22.11.2026: which days are taken by shoot days (SALES_CALENDAR).
  const ASK = { id: 'ask', href: 'ask.html', label: 'שאלו את המערכת', short: 'שאלו' };
  // Stav owns "שימור - הצעת שדרוג" (30.12.2026): "הטבלה שלי" after her deals.
  const MY = { id: 'mytable', href: 'my-table.html', label: 'הטבלה שלי', short: 'הטבלה' };
  assert.deepEqual(menuOf(v('stav')), [{ id: 'deal', href: 'deal.html', label: 'עסקה חדשה' }, MY, { id: 'calendar', href: 'calendar.html', label: 'יומן' }, ASK]);
  assert.deepEqual(menuOf(v('amos')), [{ id: 'deal', href: 'deal.html', label: 'עסקה חדשה' }, ASK]);
  // Someone the app could not identify is offered only their own work.
  assert.deepEqual(ids({ me: null, scope: 'own', error: new Error('x') }), ['mine']);
  assert.deepEqual(ids(null), ['mine']);
});

test('the menu offers a screen exactly when the page\'s own rule opens it', () => {
  for (const viewer of [OWNER, ...ROLES.map(v)]) {
    const has = (id) => ids(viewer).includes(id);
    const who = viewer.me || 'owner';
    if (PEOPLE[viewer.me]?.sales) continue;
    assert.equal(has('manager'), canSeeOwnerScreen(viewer), `${who}: manager`);
    assert.equal(has('manager') || has('overview'), canSeeAllClients(viewer), `${who}: all clients`);
    assert.equal(has('manager'), isManager(viewer), `${who}: the switch`);
    assert.equal(has('messages'), canSendMessages(viewer) && who !== 'irit', `${who}: messages`);
    assert.equal(has('insights'), canSeeInsights(viewer), `${who}: insights`);
    assert.equal(has('team'), canManageTeam(viewer), `${who}: team`);
    // Money: the list of sent quotes for the owners and the managers; the payments app for the owners
    // alone (not every viewer of income: the managers see income since 4.11.2026, not the payments app).
    assert.equal(has('quotes'), canSeeQuoteList(viewer), `${who}: quotes`);
    assert.equal(has('payouts'), isOwnerView(viewer), `${who}: payouts`);
    if (has('payouts')) assert.equal(seesFinance(viewer), true, `${who}: payouts`);
    // The builder: exactly whose page it is (index.html's own gate is canBuildQuote too).
    assert.equal(has('quote'), canBuildQuote(viewer), `${who}: quote`);
    assert.equal(has('payouts'), viewer.me === null, `${who}: payouts, by name`);
    // The calendar (calendar.html): the page's own rule (app/calendar-view.js).
    assert.equal(has('calendar'), seesCalendar(viewer), `${who}: calendar`);
    assert.equal(has('year'), worksCycle(viewer), `${who}: year`);
    // The content Gantt's index: Ilai, the owner, Irit, Lior and Ofir (gantt.html's own gate is worksCycle too).
    assert.equal(has('gantt'), worksCycle(viewer), `${who}: gantt`);
    assert.equal(has('gantt'), seesGantt(viewer), `${who}: gantt`);
    assert.equal(has('gantt'), [null, 'irit', 'lior', 'ofir', 'ilai', 'nadia', 'anna'].includes(viewer.me), `${who}: gantt, by name`);
    assert.equal(editsGantt(viewer), [null, 'ilai', 'irit', 'ofir', 'lior', 'nadia', 'anna'].includes(viewer.me), `${who}: edits the gantt`);
    assert.equal(has('prep'), viewer.scope === 'office', `${who}: prep`);
    // qa, pass and decisions open for the office only (their pages' gate).
    for (const id of ['qa', 'pass', 'decisions']) if (has(id)) assert.equal(viewer.scope, 'office', `${who}: ${id}`);
    // The role's own first screen is always in its menu.
    const first = firstScreenOf(viewer.me, viewer, null);
    if (first) assert.ok(menuOf(viewer).some((it) => it.href.split('#')[0] === first.split('#')[0]), `${who}: first screen ${first}`);
  }
});

test('nobody has a switch inside the menu (Irit\'s two entries went on 7.10.2026): the one switch is the button at the top', () => {
  assert.deepEqual(menuOf(v('irit')).slice(0, 2).map((it) => [it.href, it.label]), [['clients.html#mine', 'המשימות שלי'], ['owner.html#process', 'מבט מנהל']]);
  for (const viewer of [OWNER, ...ROLES.map(v)]) assert.equal(menuOf(viewer).some((it) => 'mode' in it), false, viewer.me || 'owner');
  // Lior's second entry was "כל הלקוחות במבט" until 4.11.2026; a manager since, he has the switch's entry.
  assert.deepEqual(menuOf(v('lior'))[1], { id: 'manager', href: 'owner.html#process', label: 'מבט מנהל' });
  // Without profiles the menu of either profile is the whole menu, unchanged; Ilai's leaves out
  // the package year and the calendar (the owner, 20.10.2026: they repeat his task list).
  for (const viewer of ['yariv', 'eli', 'stav'].map(v)) for (const p of ['mine', 'manager', null]) assert.deepEqual(profileMenu(viewer, p), menuOf(viewer), viewer.me);
  for (const p of ['mine', 'manager', null]) assert.deepEqual(profileMenu(v('ilai'), p).map((it) => it.id), ['mine', 'mytable', 'clients', 'gantt', 'tracking', 'ask']);
});

// The owner's wording of 7.10.2026: the builder is "הצעה חדשה והכנת חוזה" for everyone who
// has it; the phone's bottom bar shows the short name (app/shell.js).
test('the builder\'s entry: "הצעה חדשה והכנת חוזה", with a short name for the phone\'s bar', () => {
  for (const viewer of [OWNER, ...['irit', 'lior'].map(v)]) {
    assert.deepEqual(menuOf(viewer).find((it) => it.id === 'quote'), { id: 'quote', href: 'index.html', label: 'הצעה חדשה והכנת חוזה', short: 'הצעה וחוזה' }, viewer.me || 'owner');
  }
  // The names that do not fit one line of the phone's bar have a short one (9.10.2026: four more).
  const SHORT = { quote: 'הצעה וחוזה', pass: 'מעבר', prep: 'לפני צילום', editor: 'בעריכה', ask: 'שאלו', mytable: 'הטבלה' };
  for (const viewer of [OWNER, ...ROLES.map(v)]) for (const it of menuOf(viewer)) assert.equal(it.short, SHORT[it.id], `${viewer.me || 'owner'}: ${it.id}`);
});

// The owner's rule of 8.10.2026: nobody has, on any page, something that is not theirs to do.
test('the builder is for whoever builds a contract: the owners, Irit, Lior and Ofir; nobody else has the entry or the page', () => {
  const BUILDERS = [null, 'irit', 'lior', 'ofir', 'nadia', 'anna']; // Nadia and Anna since 8.12.2026 (QUOTE_BUILDERS)
  for (const viewer of [OWNER, ...ROLES.map(v)]) {
    const who = viewer.me || 'owner';
    assert.equal(canBuildQuote(viewer), BUILDERS.includes(viewer.me), who);
    assert.equal(menuOf(viewer).some((it) => it.id === 'quote' || it.href === 'index.html'), BUILDERS.includes(viewer.me), `${who}: the entry`);
    for (const p of ['mine', 'manager']) if (!BUILDERS.includes(viewer.me)) assert.equal(profileMenu(viewer, p).some((it) => it.id === 'quote'), false, `${who}: ${p}`);
  }
  // Where it stands for those who have it did not change: personal for the owners and Irit, the manager profile for Lior and Ofir.
  for (const [viewer, p] of [[OWNER, 'mine'], [v('irit'), 'mine'], [v('lior'), 'manager'], [v('ofir'), 'manager']]) assert.ok(profileMenu(viewer, p).some((it) => it.id === 'quote'), viewer.me || 'owner');
  // Never wider than the server: create-quote answers public.is_office() only (the owners, Irit, Lior, Ofir, Ilai).
  for (const viewer of [OWNER, ...ROLES.map(v)]) if (canBuildQuote(viewer)) assert.equal(viewer.scope, 'office', viewer.me || 'owner');
  // A generic editor login, and someone the app could not identify (a page says so itself, and does not refuse).
  assert.equal(canBuildQuote({ me: null, scope: 'own', error: null }), false);
  assert.equal(canBuildQuote({ me: null, scope: 'office', error: new Error('x') }), false);
  assert.equal(canBuildQuote(null), false);
});

test('"החלטות" and "בקרה ושיוך": the owners and the managers (Irit too since 4.11.2026), and whoever has them in the menu gets in', () => {
  for (const viewer of [OWNER, ...ROLES.map(v)]) {
    const who = viewer.me || 'owner';
    assert.equal(canSeeOfficeQueues(viewer), [null, 'lior', 'ofir', 'irit', 'nadia', 'anna'].includes(viewer.me), who);
    // The menu never offers one of the two to someone its page would refuse.
    if (ids(viewer).includes('decisions')) assert.equal(canSeeOfficeQueues(viewer), true, `${who}: decisions`);
    if (ids(viewer).includes('qa')) assert.equal(canSeeQa(viewer), true, `${who}: qa`);
  }
  assert.equal(ids(v('irit')).includes('decisions'), true);
  assert.equal(ids(v('irit')).includes('qa'), true);
  assert.equal(canSeeQa(v('irit')), true);
  for (const p of ['ilai', 'yariv', 'noam']) assert.equal(canSeeQa(v(p)), false, p);
  for (const p of ['nadia', 'anna']) assert.equal(canSeeQa(v(p)), true, p); // managers since 8.12.2026
  assert.equal(canSeeOfficeQueues({ me: null, scope: 'office', error: new Error('x') }), false);
  assert.equal(canSeeOfficeQueues(null), false);
});

test('the way back from a page that is not yours: the field sales to their deals, everyone else to their tasks', () => {
  for (const sales of ['stav', 'amos']) assert.deepEqual(homeLink(v(sales)), { href: 'deal.html', label: 'מעבר לעסקה חדשה' });
  for (const viewer of [OWNER, ...ROLES.filter((r) => !['stav', 'amos'].includes(r)).map(v), null]) assert.deepEqual(homeLink(viewer), { href: 'clients.html#mine', label: 'מעבר להמשימות שלי' });
});

// The owner's request of 6.10.2026: the owners, Ofir and Lior start with a short menu of
// their own daily work; the management screens are only in the manager profile.
test('the two profiles of the owners, Ofir and Lior: a short personal menu, the management screens only behind "מבט מנהל"', () => {
  const of = (viewer, p) => profileMenu(viewer, p).map((it) => it.id);
  assert.deepEqual(of(OWNER, 'mine'), ['mine', 'clients', 'quote', 'quotes']);
  assert.deepEqual(of(OWNER, 'manager'), ['manager', 'clients', 'gantt', 'tracking', 'qa', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'shoot', 'calendar', 'shoot-table', 'ask', 'team', 'payments', 'payouts']);
  // The calendar (15.10.2026): in the personal profile of Lior (his shoot days) and Irit (she invites from it).
  assert.deepEqual(of(v('lior'), 'mine'), ['mine', 'mytable', 'clients', 'decisions', 'messages', 'shoot', 'calendar']);
  // Lior's manager menu: since 4.11.2026 every screen of the owners' but the payments app (until then
  // no "בקרה ושיוך", no "לפני יום צילום", no "טבלת ימי צילום", and "כל הלקוחות במבט" for screen 1).
  assert.deepEqual(of(v('lior'), 'manager'), ['manager', 'clients', 'gantt', 'tracking', 'qa', 'pass', 'insights', 'year', 'prep', 'shoot-table', 'quote', 'quotes', 'ask', 'team']);
  assert.deepEqual(of(v('ofir'), 'mine'), ['mine', 'mytable', 'clients', 'qa', 'calendar']); // his meetings too (the owner, 15.10.2026)
  // Ofir's manager menu: since 4.11.2026 every screen of the owners' but the payments app (until then
  // no Gantt, package year or "לפני יום צילום").
  assert.deepEqual(of(v('ofir'), 'manager'), ['manager', 'clients', 'gantt', 'tracking', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'shoot', 'shoot-table', 'quote', 'quotes', 'ask', 'team', 'payments']);
  // Irit (7.10.2026): her daily screens, and her pass over the clients (26.10.2026); the manager
  // view, the Gantt, the year, the shoot days and the team behind the button.
  assert.deepEqual(of(v('irit'), 'mine'), ['mine', 'mytable', 'clients', 'tracking', 'qa', 'pass', 'prep', 'calendar', 'quote', 'quotes']);
  assert.deepEqual(of(v('irit'), 'manager'), ['manager', 'clients', 'gantt', 'decisions', 'insights', 'year', 'shoot', 'shoot-table', 'ask', 'team']);
  for (const viewer of [OWNER, v('ofir'), v('lior'), v('irit')]) {
    const who = viewer.me || 'owner';
    assert.equal(hasProfiles(viewer), true, who);
    const all = ids(viewer);
    const mine = of(viewer, 'mine');
    const manager = of(viewer, 'manager');
    // Nothing is lost and nothing is added: the two profiles together are everything the person
    // may open, but for the screens left out of their menu on 20.10.2026 (NOT_IN_MENU).
    assert.deepEqual([...new Set([...mine, ...manager])].sort(), all.filter((id) => !(NOT_IN_MENU[viewer.me] || []).includes(id)).sort(), who);
    // Only the clients list is in both.
    assert.deepEqual(mine.filter((id) => manager.includes(id)), ['clients'], who);
    // The personal menu is short, starts with "המשימות שלי" and holds no management screen.
    // (Irit's has eight: "לפני יום צילום" is her own daily page, prep.html, the calendar she
    // invites from, and her pass over the clients since 26.10.2026; Lior's six, with the calendar
    // of his shoot days; 15.10.2026.)
    // ("הטבלה שלי", 30.12.2026, one more for each of them.)
    assert.ok(mine.filter((id) => id !== 'mytable').length <= ({ irit: 9, lior: 6 }[who] || 5) && mine[0] === 'mine', who);
    assert.deepEqual(mine, PERSONAL[who], who);
    for (const id of ['manager', 'overview', 'gantt', 'insights', 'year', 'prep', 'shoot-table', 'ask', 'team', 'payouts']) assert.equal(mine.includes(id), id === 'prep' && who === 'irit', `${who}: ${id}`);
    // The payments app: in no profile but the owners'.
    assert.equal([...mine, ...manager].includes('payouts'), who === 'owner', `${who}: payouts`);
    // The manager menu opens with the manager view and has no "המשימות שלי" (the button leads back).
    assert.ok(['manager', 'overview'].includes(manager[0]), who);
    assert.equal(manager.includes('mine'), false, who);
    // No profile ever shows a default: an unknown profile is the personal one.
    assert.deepEqual(of(viewer, null), mine, who);
  }
  // On a phone the personal profile needs no "עוד" for the owners; Ofir's, Lior's and Irit's later screens are behind it.
  const bar = (viewer, p) => { const b = barOf(profileMenu(viewer, p), viewer); return [b.bar.map((it) => it.id), b.more.map((it) => it.id)]; };
  assert.deepEqual(bar(OWNER, 'mine'), [['mine', 'clients', 'quote', 'quotes'], []]);
  // Four in his own menu since the pass went to Irit (26.10.2026): all in the bar.
  // "הטבלה שלי" (30.12.2026) never pushes a screen out of the bar: behind "עוד".
  assert.deepEqual(bar(v('ofir'), 'mine'), [['mine', 'clients', 'qa', 'calendar'], ['mytable']]);
  assert.deepEqual(bar(v('lior'), 'mine'), [['mine', 'clients', 'decisions'], ['mytable', 'messages', 'shoot', 'calendar']]);
  // Her pass (26.10.2026) is behind "עוד": "לפני יום צילום" keeps its place in the bar.
  assert.deepEqual(bar(v('irit'), 'mine'), [['mine', 'clients', 'prep'], ['mytable', 'tracking', 'qa', 'pass', 'calendar', 'quote', 'quotes']]);
  assert.deepEqual(bar(v('irit'), 'manager'), [['manager', 'clients', 'gantt'], ['decisions', 'insights', 'year', 'shoot', 'shoot-table', 'ask', 'team']]);
  assert.deepEqual(bar(OWNER, 'manager')[0], ['manager', 'clients', 'gantt']);
  assert.deepEqual(bar(v('ofir'), 'manager')[0], ['manager', 'clients', 'decisions']);
  // Lior's manager bar (20.10.2026): the manager view ("כל הלקוחות במבט" until 4.11.2026), the clients and the package year (the renewals), not the Gantt.
  assert.deepEqual(bar(v('lior'), 'manager')[0], ['manager', 'clients', 'year']);
  // Only the manager profile is long enough for two parts.
  const parts = (viewer, p) => { const g = groupsOf(profileMenu(viewer, p), viewer); return [g.daily.map((it) => it.id), g.rest.length]; };
  for (const viewer of [OWNER, v('ofir'), v('lior'), v('irit')]) assert.equal(parts(viewer, 'mine')[1], 0);
  assert.deepEqual(parts(OWNER, 'manager'), [['manager', 'clients', 'decisions', 'messages'], 14]);
  // Since 4.11.2026 the managers' manager profiles are long, as the owners': two parts.
  assert.deepEqual(parts(v('irit'), 'manager'), [['manager', 'clients'], 8]);
  assert.deepEqual(parts(v('lior'), 'manager'), [['manager', 'clients'], 12]);
  assert.deepEqual(parts(v('ofir'), 'manager'), [['manager', 'clients'], 15]);
});

test('the office screens: the same list the page heads had', () => {
  const list = (viewer) => officeScreens(viewer).map((s) => s.id);
  assert.deepEqual(list(OWNER), ['qa', 'pass', 'decisions', 'insights', 'year']);
  // The managers since 4.11.2026: all of them, as the owners.
  for (const who of ['ofir', 'lior', 'irit']) assert.deepEqual(list(v(who)), ['qa', 'pass', 'decisions', 'insights', 'year'], who);
  assert.deepEqual(list(v('ilai')), ['year']);
  assert.deepEqual(list(v('yariv')), []);
  for (const who of ['nadia', 'anna']) assert.deepEqual(list(v(who)), ['qa', 'pass', 'decisions', 'insights', 'year'], who); // 8.12.2026
  assert.deepEqual(list({ me: null, scope: 'own', error: new Error('x') }), []);
});

test('the phone\'s bar: the role\'s three screens and "עוד"; four or fewer all fit; one needs no bar', () => {
  const bar = (viewer) => { const b = barOf(menuOf(viewer), viewer); return [b.bar.map((it) => it.id), b.more.length]; };
  assert.deepEqual(bar(OWNER), [['mine', 'manager', 'clients'], 18]);
  // One more behind "עוד" for each manager: "הטבלה שלי" (30.12.2026).
  assert.deepEqual(bar(v('irit')), [['mine', 'manager', 'clients'], 16]);
  assert.deepEqual(bar(v('ofir')), [['mine', 'manager', 'qa'], 18]);
  assert.deepEqual(bar(v('lior')), [['mine', 'manager', 'decisions'], 17]);   // in the menu's order
  // Ilai: the Gantt is one of his three (6.10.2026); the package year moved behind "עוד".
  // From 8.10.2026 (no builder in his menu) his four screens all fit; since the calendar
  // (15.10.2026) he has five again: the package year and the calendar are behind "עוד".
  // "שאלו את המערכת" (29.10.2026) is behind "עוד" too.
  assert.deepEqual(bar(v('ilai')), [['mine', 'clients', 'gantt'], 5]); // and "הטבלה שלי" (30.12.2026)
  // His own menu (no package year and no calendar): four with the bot, all in the bar.
  // "מעקב לקוחות" (10.11.2026: he fixes the graphics count there) is his fourth; the bot went behind "עוד".
  assert.deepEqual(barOf(profileMenu(v('ilai'), 'mine'), v('ilai')).bar.map((it) => it.id), ['mine', 'clients', 'gantt', 'tracking']);
  // The editors and Eli: their three screens and the calendar stay in the bar; the bot alone under "עוד".
  assert.deepEqual(bar(v('yariv')), [['mine', 'clients', 'editor', 'calendar'], 2]); // the bot and my table
  // Nadia (a manager since 8.12.2026): her own profile's bar is the editors' bar, as before.
  assert.deepEqual(barOf(profileMenu(v('nadia'), 'mine'), v('nadia')).bar.map((it) => it.id), ['mine', 'clients', 'editor', 'calendar']);
  assert.deepEqual(bar(v('eli')), [['mine', 'clients', 'shoot', 'calendar'], 1]);
  assert.deepEqual(barOf(menuOf(v('yariv')), v('yariv')).more.map((it) => it.id), ['mytable', 'ask']);
  // The field sales: their deals, Stav's calendar (22.11.2026) and the bot, all in the bar.
  assert.deepEqual(bar(v('stav')), [['deal', 'mytable', 'calendar', 'ask'], 0]);
  assert.deepEqual(bar(v('amos')), [['deal', 'ask'], 0]);
  // Four screens all fit in the bar.
  const four = profileMenu(OWNER, 'mine');
  assert.equal(four.length, 4);
  assert.deepEqual(barOf(four, OWNER), { bar: four, more: [] });
  // Everything is either in the bar or behind "עוד": nothing is lost.
  for (const viewer of [OWNER, ...ROLES.map(v)]) {
    const items = menuOf(viewer);
    const b = barOf(items, viewer);
    if (items.length > 1) assert.deepEqual([...b.bar, ...b.more].map((it) => it.id).sort(), items.map((it) => it.id).sort());
    assert.ok(b.bar.length <= 4);
  }
});

test('the current page: the screen itself, the two halves of clients.html, and a client\'s pages under the list', () => {
  const items = menuOf(OWNER);
  const cur = (path, hash = '') => currentOf(items, path, hash);
  assert.deepEqual(cur('/owner.html', '#now'), { id: 'manager', exact: true });
  assert.deepEqual(cur('/owner.html', '#table'), { id: 'manager', exact: true });
  assert.deepEqual(cur('/clients.html', ''), { id: 'mine', exact: true });
  assert.deepEqual(cur('/clients.html', '#mine'), { id: 'mine', exact: true });
  assert.deepEqual(cur('/clients.html', '#clients'), { id: 'clients', exact: true });
  assert.deepEqual(cur('/clients.html', '#control'), { id: 'clients', exact: true });
  assert.deepEqual(cur('/sub/dir/qa.html'), { id: 'qa', exact: true });
  assert.deepEqual(cur('/'), { id: 'quote', exact: true });
  assert.deepEqual(cur('/index.html'), { id: 'quote', exact: true });
  assert.deepEqual(cur('/client.html'), { id: 'clients', exact: false });
  // The Gantt's index is its own screen; a client's Gantt is a page under it. Whoever has no index (an editor) stays under the clients list.
  assert.deepEqual(cur('/gantt.html'), { id: 'gantt', exact: true });
  assert.deepEqual(currentOf(items, '/gantt.html', '', '?id=abc&m=2026-11'), { id: 'gantt', exact: false });
  assert.deepEqual(currentOf(menuOf(v('yariv')), '/gantt.html', '', '?id=abc'), { id: 'clients', exact: false });
  assert.deepEqual(cur('/scripts.html'), { id: 'clients', exact: false });
  assert.deepEqual(cur('/staff-privacy.html'), { id: null, exact: false });
  assert.deepEqual(currentOf(menuOf(v('lior')), '/owner.html', '#all'), { id: 'manager', exact: true }); // 'overview' until 4.11.2026
  assert.deepEqual(currentOf(menuOf(v('stav')), '/deal.html'), { id: 'deal', exact: true });
  assert.deepEqual(currentOf(menuOf(v('stav')), '/client.html'), { id: null, exact: false });
  assert.equal(pageOf('/'), 'index.html');
});

test('a head link is hidden only when the menu offers that screen', () => {
  const irit = menuOf(v('irit'));
  assert.equal(inMenu(irit, '/clients.html', '#mine'), true);
  assert.equal(inMenu(irit, '/clients.html', ''), true);
  assert.equal(inMenu(irit, '/owner.html', ''), true);        // "מה דורש אותי" is the manager profile
  assert.equal(inMenu(irit, '/messages.html'), false); // off for Irit since 9.11.2026
  assert.equal(inMenu(irit, '/insights.html'), true);         // hers since 4.11.2026 (the managers)
  assert.equal(inMenu(irit, '/client.html'), false);
  const nadia = menuOf(v('yariv')); // an editor only (Nadia is a manager since 8.12.2026)
  assert.equal(inMenu(nadia, '/editor.html'), true);
  assert.equal(inMenu(nadia, '/shoot.html'), false);
});

test('names and avatars: two letters on the person\'s pastel; the owner by the address', () => {
  assert.equal(nameOf(v('irit'), 'irit@astrateg.test'), 'עירית');
  assert.equal(nameOf(OWNER, 'name@astrateg.com'), 'name');
  assert.equal(initialsOf('עירית'), 'עי');
  assert.equal(initialsOf(' adam '), 'ad');
  assert.equal(initialsOf(''), '');
  for (const key of ROLES) assert.match(AVATAR_FILL[key], /^#[0-9A-F]{6}$/, key);
  assert.equal(avatarFill('nobody'), '#E4E8F3');
});

// Found live (6.10.2026): Ilai's side menu read "המשימות שלי" twice. Whatever the cause,
// no role is ever offered the same screen, address or name twice.
test('no menu has a duplicate entry, for any role: not by id, not by address, not by name', () => {
  for (const viewer of [OWNER, ...ROLES.map(v), { me: null, scope: 'own', error: new Error('x') }, null]) {
    const items = menuOf(viewer);
    for (const f of ['id', 'href', 'label']) {
      const values = items.map((it) => it[f]);
      assert.deepEqual(values, [...new Set(values)], `${viewer?.me || 'owner'}: ${f}`);
    }
    // The bar and "עוד" together hold each entry once.
    const b = barOf(items, viewer);
    const shown = [...b.bar, ...b.more].map((it) => it.id);
    if (items.length > 1) assert.equal(shown.length, new Set(shown).size);
  }
  assert.equal(menuOf(v('ilai')).filter((it) => it.label === 'המשימות שלי').length, 1);
  assert.deepEqual(menuOf(v('ilai')).find((it) => it.id === 'gantt'), { id: 'gantt', href: 'gantt.html', label: 'גאנט תוכן' });
});

// The simplicity pass of 6.10.2026: the office's menus ran 11 to 16 entries in one list.
test('a long menu is two parts: the daily screens, then the rest under "עוד"; nothing is lost and a short menu stays one list', () => {
  const parts = (viewer) => { const g = groupsOf(menuOf(viewer), viewer); return [g.daily.map((it) => it.id), g.rest.map((it) => it.id)]; };
  assert.deepEqual(parts(OWNER), [['mine', 'manager', 'clients', 'decisions', 'messages'], ['gantt', 'tracking', 'qa', 'pass', 'insights', 'year', 'prep', 'shoot', 'calendar', 'shoot-table', 'quote', 'quotes', 'ask', 'team', 'payments', 'payouts']]);
  assert.deepEqual(parts(v('irit')), [['mine', 'manager', 'clients', 'tracking', 'quote', 'quotes'], ['mytable', 'gantt', 'qa', 'pass', 'decisions', 'insights', 'year', 'prep', 'shoot', 'calendar', 'shoot-table', 'ask', 'team']]);
  assert.deepEqual(parts(v('lior')), [['mine', 'manager', 'clients', 'decisions', 'messages'], ['mytable', 'gantt', 'tracking', 'qa', 'pass', 'insights', 'year', 'prep', 'shoot', 'calendar', 'shoot-table', 'quote', 'quotes', 'ask', 'team']]);
  assert.deepEqual(parts(v('ofir')), [['mine', 'manager', 'clients', 'qa'], ['mytable', 'gantt', 'tracking', 'pass', 'decisions', 'insights', 'year', 'prep', 'messages', 'shoot', 'calendar', 'shoot-table', 'quote', 'quotes', 'ask', 'team', 'payments']]);
  for (const viewer of [OWNER, ...ROLES.map(v), { me: null, scope: 'own', error: new Error('x') }, null]) {
    const items = menuOf(viewer);
    const g = groupsOf(items, viewer);
    const who = viewer?.me || 'owner';
    // Every entry once, each part in the menu's own order.
    assert.deepEqual([...g.daily, ...g.rest].map((it) => it.id).sort(), items.map((it) => it.id).sort(), who);
    for (const part of [g.daily, g.rest]) assert.deepEqual(part, items.filter((it) => part.includes(it)), who);
    // A short menu is not split; a split one keeps at most six on top.
    if (items.length <= GROUP_FROM) assert.deepEqual(g, { daily: items, rest: [] }, who);
    else assert.ok(g.daily.length >= 3 && g.daily.length <= 6 && g.rest.length > 0, who);
    // What the phone's bar holds is always among the daily screens, and so is the role's first screen.
    const bar = barOf(items, viewer).bar;
    for (const it of bar) assert.ok(g.daily.includes(it), `${who}: ${it.id} is in the bar but not daily`);
    const first = firstScreenOf(viewer?.me, viewer, null);
    if (first && g.rest.length) assert.ok(g.daily.some((it) => it.href.split('#')[0] === first.split('#')[0]), `${who}: the first screen is daily`);
  }
  for (const who of ['ilai', 'yariv', 'eli', 'stav']) assert.deepEqual(groupsOf(menuOf(v(who)), v(who)).rest, [], who);
});

// The owner, 20.10.2026: the pink "לקוח חדש" only for whoever opens clients; Lior and Ofir too since 27.10.2026.
test('"לקוח חדש": the owners, Irit, Lior and Ofir', () => {
  assert.equal(opensClients(OWNER), true);
  for (const who of ROLES) assert.equal(opensClients(v(who)), ['irit', 'lior', 'ofir', 'nadia', 'anna'].includes(who), who);
  assert.equal(opensClients({ me: null, scope: 'office', error: new Error('x') }), false);
});

// The owner, 27.10.2026: the characterization at any time, for the same four.
test('"אפיון חדש" / "עדכון אפיון": the owners, Irit, Lior and Ofir', () => {
  assert.equal(writesChar(OWNER), true);
  for (const who of ROLES) assert.equal(writesChar(v(who)), ['irit', 'lior', 'ofir', 'nadia', 'anna'].includes(who), who);
  assert.equal(writesChar({ me: null, scope: 'office', error: new Error('x') }), false);
  assert.equal(writesChar({ me: null, scope: 'own' }), false);
});

// "מעקב לקוחות" (tracking.html; the owner, 9.11.2026, for Irit): the owners and the managers only;
// in Irit's own profile, in the manager profile of the owners, Lior and Ofir; never in a phone bar.
test('"מעקב לקוחות": the owners, Irit, Lior and Ofir; Irit\'s own profile', () => {
  const has = (viewer) => menuOf(viewer).some((it) => it.id === 'tracking' && it.href === 'tracking.html' && it.label === 'מעקב לקוחות');
  assert.equal(has(OWNER), true);
  for (const who of ROLES) assert.equal(has(v(who)), ['irit', 'lior', 'ofir', 'ilai', 'nadia', 'anna'].includes(who), who);
  assert.equal(has({ me: null, scope: 'own', error: new Error('x') }), false);
  assert.equal(PERSONAL.irit.includes('tracking'), true);
  for (const [viewer, p] of [[OWNER, 'manager'], [v('lior'), 'manager'], [v('ofir'), 'manager'], [v('irit'), 'mine']]) {
    assert.ok(profileMenu(viewer, p).some((it) => it.id === 'tracking'), `${viewer.me || 'owner'}: ${p}`);
    assert.equal(barOf(profileMenu(viewer, p), viewer).bar.some((it) => it.id === 'tracking'), false, `${viewer.me || 'owner'}: not in the bar`);
  }
  assert.equal(profileOf(v('irit'), '/tracking.html'), 'mine');
  assert.equal(profileOf(v('lior'), '/tracking.html'), 'manager');
  assert.deepEqual(currentOf(menuOf(v('irit')), '/tracking.html'), { id: 'tracking', exact: true });
});

// "תשלומי לקוחות" (payments.html; the owner, 11.11.2026; docs/ops.md, section 130): the owners and
// Ofir, by the page's own rule (app/payments-logic.js); in the manager profile of both; never with
// the payments app for Ofir.
test('"תשלומי לקוחות": the owners and Ofir only, in their manager profile', async () => {
  const { canSeePayments } = await import('../app/payments-logic.js');
  for (const viewer of [OWNER, ...ROLES.map(v), v('shiel'), { me: null, scope: 'own', error: null }, null]) {
    const has = menuOf(viewer).some((it) => it.id === 'payments' && it.href === 'payments.html' && it.label === 'תשלומי לקוחות');
    assert.equal(has, canSeePayments(viewer), viewer?.me || 'owner');
  }
  assert.deepEqual([OWNER, ...ROLES.map(v), v('shiel')].filter(canSeePayments).map((x) => x.me), [null, 'ofir']);
  assert.equal(profileOf(OWNER, '/payments.html'), 'manager');
  assert.equal(profileOf(v('ofir'), '/payments.html'), 'manager');
  assert.equal(menuOf(v('ofir')).some((it) => it.id === 'payouts'), false);
  assert.deepEqual(currentOf(menuOf(v('ofir')), '/payments.html'), { id: 'payments', exact: true });
});
