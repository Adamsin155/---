// "פגישה חדשה" on the calendar page (app/new-meeting-logic.js; the owner, 21.10.2026):
// who has it, finding a client, what is missing, and the Google invitation of each kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addsMeetings, searchClients, checkMeeting, meetingInvite, MEET_PEOPLE } from '../app/new-meeting-logic.js';

const C = [
  { id: 'c1', name: 'אבי לוי', business: 'פיצה נאפולי', status: 'active', characterizer: 'ofir', shoot_type: 'dms', address: 'הרצל 1' },
  { id: 'c2', name: 'מיכל שחר', business: 'קליניקת שחר', status: 'active', characterizer: null, shoot_type: 'natali', address: '' },
  { id: 'c3', name: 'דנה', business: 'פיצה רומא', status: 'ended' },
  { id: 'c4', name: 'גיל', business: 'פיצה של גיל', status: 'active', archived_at: '2026-10-01' },
];
const EMAILS = { ofir: 'ofir@astrateg.test', lior: 'lior@astrateg.test', eli: 'eli@astrateg.test' };
const AT = new Date('2026-10-22T08:00:00.000Z'); // Thursday 11:00 in Israel

test('who: the owners, Irit, Lior and Ofir; not Ilai, an editor, sales or an unknown viewer', () => {
  for (const me of [null, 'irit', 'lior', 'ofir']) assert.equal(addsMeetings({ scope: 'office', me }), true, String(me));
  assert.equal(addsMeetings({ scope: 'office', me: 'ilai' }), false);
  assert.equal(addsMeetings({ scope: 'editor', me: 'nadia' }), false);
  assert.equal(addsMeetings({ scope: 'sales', me: 'stav' }), false);
  assert.equal(addsMeetings({ error: 'x' }), false);
  assert.equal(addsMeetings(null), false);
  assert.deepEqual(MEET_PEOPLE, ['ofir', 'shiel', 'lior']); // v16: Amit left (the pages only); Shiel since 9.11.2026; Noam left on 10.11.2026; Amit since 15.11.2026
});

test('finding a client: every word typed starts a word of the business or the name; open clients only', () => {
  assert.deepEqual(searchClients(C, 'פיצה').map((c) => c.id), ['c1']);
  assert.deepEqual(searchClients(C, 'נאפ').map((c) => c.id), ['c1']);
  assert.deepEqual(searchClients(C, 'שחר מיכ').map((c) => c.id), ['c2']);
  assert.deepEqual(searchClients(C, '  '), []);
  assert.deepEqual(searchClients(C, 'רומא'), [], 'an ended client');
  assert.deepEqual(searchClients(C, 'גיל'), [], 'an archived client');
});

test('what is missing', () => {
  assert.equal(checkMeeting({ kind: 'char', client: C[0], at: AT, person: 'ofir' }), null);
  assert.equal(checkMeeting({ kind: 'char', client: null, at: AT, person: 'ofir' }), 'בוחרים לקוח.');
  assert.equal(checkMeeting({ kind: 'char', client: C[0], at: null, person: 'ofir' }), 'בוחרים יום ושעה לפגישה.');
  assert.equal(checkMeeting({ kind: 'char', client: C[0], at: AT, person: 'irit' }), 'בוחרים מי מבצע את האפיון.');
  assert.equal(checkMeeting({ kind: 'shoot', client: C[0], at: AT, type: null }), 'בוחרים מי מצלם.');
  // A day without influencers (25.10.2026) is a choice too; a photographer that is not one is not.
  assert.equal(checkMeeting({ kind: 'shoot', client: C[0], at: AT, type: 'solo:eliel' }), null);
  assert.equal(checkMeeting({ kind: 'shoot', client: C[0], at: AT, type: 'solo:nadia' }), 'בוחרים מי מצלם.');
  assert.equal(checkMeeting({ kind: 'shoot', client: C[0], at: null, type: 'dms' }), 'בוחרים יום ושעה ליום הצילום.');
  assert.equal(checkMeeting({ kind: 'other', client: null, at: AT, title: ' ' }), 'כותבים במה מדובר.');
  assert.equal(checkMeeting({ kind: 'other', client: null, at: AT, title: 'שיחת היכרות' }), null, 'no client is needed');
  assert.equal(checkMeeting({ kind: 'x' }), 'בוחרים איזו פגישה.');
});

test('the invitations: a meeting with the characterizer, a shoot day an hour before the influencers, another meeting', () => {
  const char = meetingInvite({ kind: 'char', client: C[1], at: AT, person: 'lior', emails: EMAILS, clientEmail: 'Michal@Example.com', site: 'https://app/' });
  const q = new URL(char.url).searchParams;
  assert.equal(q.get('text'), 'פגישת אפיון · קליניקת שחר');
  assert.equal(q.get('dates'), '20261022T080000Z/20261022T100000Z');
  assert.equal(q.get('add'), 'michal@example.com,lior@astrateg.test');
  assert.deepEqual(char.people, ['lior']);
  const shoot = new URL(meetingInvite({ kind: 'shoot', client: C[0], at: AT, type: 'natali', emails: EMAILS, site: 'https://app/' }).url).searchParams;
  assert.equal(shoot.get('text'), 'יום צילום · פיצה נאפולי');
  assert.ok(shoot.get('dates').startsWith('20261022T070000Z/'), 'the team an hour before');
  assert.equal(shoot.get('add'), 'lior@astrateg.test,eli@astrateg.test');
  assert.match(shoot.get('details'), /הגעת המשפיענים: 11:00/);
  // A day without influencers (25.10.2026): at the shoot's own time; Eli only when he films it.
  const eliel = new URL(meetingInvite({ kind: 'shoot', client: C[0], at: AT, type: 'solo:eliel', emails: EMAILS, site: 'https://app/' }).url).searchParams;
  assert.ok(eliel.get('dates').startsWith('20261022T080000Z/20261022T110000Z'), 'at its own time, three hours');
  assert.equal(eliel.get('add'), 'lior@astrateg.test');
  assert.match(eliel.get('details'), /שעת הצילום: 11:00\. בלי משפיענים · ליאור \+ אליאל\./);
  assert.doesNotMatch(eliel.get('details'), /המשפיענים:/);
  const eli = new URL(meetingInvite({ kind: 'shoot', client: C[0], at: AT, type: 'solo:eli', emails: EMAILS, site: 'https://app/' }).url).searchParams;
  assert.equal(eli.get('add'), 'lior@astrateg.test,eli@astrateg.test');
  assert.ok(eli.get('dates').startsWith('20261022T080000Z/'));
  const other = meetingInvite({ kind: 'other', client: C[0], at: AT, title: ' שיחת היכרות ', clientEmail: 'avi@example.com', site: 'https://app/' });
  const o = new URL(other.url).searchParams;
  assert.equal(o.get('text'), 'שיחת היכרות · פיצה נאפולי');
  assert.equal(o.get('dates'), '20261022T080000Z/20261022T090000Z');
  assert.equal(o.get('add'), 'avi@example.com');
  assert.equal(o.get('location'), 'הרצל 1');
  assert.match(o.get('details'), /client\.html\?id=c1/);
  const bare = new URL(meetingInvite({ kind: 'other', at: AT, title: 'ישיבת צוות' }).url).searchParams;
  assert.equal(bare.get('text'), 'ישיבת צוות');
  assert.equal(bare.get('add'), null);
});
