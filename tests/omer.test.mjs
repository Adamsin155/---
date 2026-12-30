// Omer, the clients' desk (the owner, 9.12.2026; app/manager-rules.js CLIENT_DESK): the screens' rules.
// The database's side: tests/sql/omer.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PEOPLE, SCOPE, scopeOf, isSilent, TEAM_PEOPLE, ASSIGNABLE_PEOPLE } from '../app/protocol.js';
import {
  isManager, canArchive, seesFinance, seesQuoteMoney, canSeeQuoteList, canBuildQuote, canEditQuote, canSeeDeals,
  canSeeTable, canSeeShootTable, hasProfiles, isClientDesk, CLIENT_DESK,
} from '../app/manager-rules.js';
import { menuOf, profileMenu, homeHref, afterSignIn, writesChar, editsGantt, opensClients, barOf, DESK_MENU, avatarFill } from '../app/shell-rules.js';
import { canManageTeam, canAdminTeam, OFFICE_PERSONS } from '../app/team-rules.js';
import { writesScripts } from '../app/intake-ui.js';
import { feedEvents } from '../app/calendar-feed.js';
import { calendarEvents } from '../app/calendar-view.js';
import { REMINDER_PEOPLE } from '../app/reminder-rules.js';
import { PERSONS, OFFICE_PERSONS as FN_OFFICE } from '../supabase/functions/staff-admin/rules.js';

const omer = { me: 'omer', scope: scopeOf('omer'), error: null };

test('the person: Omer, the office\'s scope, silent, on the team screen', () => {
  assert.equal(PEOPLE.omer.name, 'עומר');
  assert.equal(SCOPE.omer, 'office');
  assert.ok(isSilent('omer'), 'no reminders or nags');
  assert.ok(!REMINDER_PEOPLE.has('omer'));
  assert.ok(!ASSIGNABLE_PEOPLE().some((p) => p.key === 'omer'), 'nobody gives him a task');
  assert.ok(TEAM_PEOPLE().some((p) => p.key === 'omer'), 'the owner enters his email on "צוות"');
  assert.ok(PERSONS.includes('omer') && FN_OFFICE.includes('omer') && OFFICE_PERSONS.includes('omer'));
  assert.deepEqual(FN_OFFICE, OFFICE_PERSONS);
  assert.notEqual(avatarFill('omer'), avatarFill('nobody'));
  assert.deepEqual(CLIENT_DESK, ['omer']);
  assert.ok(isClientDesk(omer));
  assert.ok(!isClientDesk({ me: 'irit', scope: 'office' }) && !isClientDesk({ ...omer, error: 'x' }));
});

test('what he may do: the clients, the contracts with prices, the characterization, the scripts', () => {
  assert.ok(canBuildQuote(omer));
  assert.ok(canEditQuote(omer), 'a typed price, editing a sent unsigned contract');
  assert.ok(seesQuoteMoney(omer) && canSeeQuoteList(omer));
  assert.ok(writesChar(omer));
  assert.ok(writesScripts('omer', 'office'));
});

test('what he may not: manager screens, money, archive, team, Gantt editing, new clients', () => {
  assert.equal(isManager(omer), false);
  assert.equal(hasProfiles(omer), false);
  assert.equal(canArchive(omer), false);
  assert.equal(seesFinance(omer), false, 'no income');
  assert.equal(canSeeDeals(omer), false);
  assert.equal(canSeeTable(omer), false);
  assert.equal(canSeeShootTable(omer), false);
  assert.equal(canManageTeam(omer), false);
  assert.equal(canAdminTeam(omer), false);
  assert.equal(editsGantt(omer), false);
  assert.equal(opensClients(omer), false, 'no "לקוח חדש" (clients.js hides it for him too)');
});

test('his menu: the clients, the builder, the sent quotes, the calendar; he starts on the clients list', () => {
  const ids = menuOf(omer).map((it) => it.id);
  // "הטבלה שלי" (30.12.2026): the package and the scripts are his in Ofir's table.
  assert.deepEqual(ids, ['clients', 'quote', 'quotes', 'calendar', 'mytable']);
  assert.deepEqual(profileMenu(omer, 'mine'), menuOf(omer));
  assert.deepEqual(menuOf(omer).map((it) => it.label), ['לקוחות', 'הצעה חדשה והכנת חוזה', 'הצעות שנשלחו', 'יומן', 'הטבלה שלי']);
  for (const no of ['mine', 'manager', 'team', 'payments', 'payouts', 'owner', 'tracking', 'gantt', 'prep', 'shoot', 'qa', 'pass', 'decisions', 'messages', 'shoot-table', 'year']) {
    assert.ok(!ids.includes(no), no);
  }
  assert.equal(homeHref(omer), 'clients.html#clients');
  assert.deepEqual(afterSignIn(omer, { pathname: '/clients.html', hash: '#clients' }), { stay: true });
  assert.deepEqual(afterSignIn(omer, { pathname: '/owner.html' }), { go: 'clients.html#clients' });
  // His four fit the phone's bar; "הטבלה שלי" is behind "עוד" (it never pushes a screen out).
  assert.deepEqual(barOf(menuOf(omer), omer).bar.map((it) => it.id), ids.filter((id) => id !== 'mytable'), 'four fit the phone\'s bar');
  // A copy, not the list itself: a page that changes its menu does not change his.
  assert.notEqual(menuOf(omer), DESK_MENU);
});

test('the calendar: every client\'s Zoom of the scripts and characterization meeting', () => {
  const now = new Date('2026-12-09T08:00:00Z');
  const client = { id: 'c1', name: 'קפה דנה', status: 'active', char_at: '2026-12-10T09:00:00Z', characterizer: 'amit' };
  const checks = { c1: { 'p13.zoomat': { state: 'done', note: '2026-12-11T10:00:00.000Z', at: '2026-12-09T07:00:00Z' } } };
  const kinds = (person) => feedEvents({ person, clients: [client], checks, now }).map((e) => e.kind).sort();
  assert.deepEqual(kinds('omer'), ['char', 'zoom']);
  assert.ok(kinds('lior').includes('zoom'));
  assert.ok(!kinds('irit').includes('zoom'), 'nobody else moved');
  const page = calendarEvents({ viewer: omer, clients: [client], checks, now, from: '2026-12-06T00:00:00Z', until: '2026-12-13T00:00:00Z' });
  assert.deepEqual(page.map((e) => e.kind).sort(), ['char', 'zoom']);
});
