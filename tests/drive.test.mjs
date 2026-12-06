// The client's Google Drive folder, read-only (docs/ops.md, section 74): the folder's id from the
// card's link, the robot account's signed request for a token, the listing (pages, subfolders, a
// folder not shared), the drive function's gate, and "משיכת קישורים מהדרייב" in the Gantt: the
// date at the start of a file's name and the match to the Gantt's items (never over a link).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import {
  folderIdOf, serviceAccountOf, signedAssertion, makeDrive, summarize, kindOf, SCOPE, TOKEN_URL, MAX_FILES,
} from '../supabase/functions/_shared/drive.js';
import { makeHandler, editsClient } from '../supabase/functions/drive/handler.js';
import { dateOfName, fileType, fileKind, matchFiles, linkable } from '../app/drive-links.js';
import { fakeClient } from './fake-pgrest.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
const SA = { client_email: 'robot@astrateg-drive.iam.gserviceaccount.com', private_key: PEM, type: 'service_account' };

test('the folder id from what the office pastes', () => {
  assert.equal(folderIdOf('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing'), '1AbCdEfGhIjKlMnOp');
  assert.equal(folderIdOf('https://drive.google.com/drive/u/1/folders/1AbCdEfGhIjKlMnOp'), '1AbCdEfGhIjKlMnOp');
  assert.equal(folderIdOf('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'), '1AbCdEfGhIjKlMnOp');
  assert.equal(folderIdOf(' 1AbCdEfGhIjKlMnOp '), '1AbCdEfGhIjKlMnOp');
  assert.equal(folderIdOf('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view'), null, 'a file, not a folder');
  assert.equal(folderIdOf('https://evil.test/drive/folders/1AbCdEfGhIjKlMnOp'), null);
  assert.equal(folderIdOf('http://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp'), null);
  assert.equal(folderIdOf(''), null);
  assert.equal(folderIdOf(null), null);
});

test('the secret: a service account\'s JSON key, or nothing', () => {
  assert.deepEqual(serviceAccountOf(JSON.stringify(SA)), { email: SA.client_email, key: PEM });
  assert.equal(serviceAccountOf(''), null);
  assert.equal(serviceAccountOf('{oops'), null);
  assert.equal(serviceAccountOf(JSON.stringify({ client_email: 'a@b' })), null);
});

test('the signed request for a token: RS256, read-only metadata scope, one hour', async () => {
  const jwt = await signedAssertion({ email: SA.client_email, key: PEM }, { now: Date.parse('2026-11-12T08:00:00Z') });
  const [h, c, s] = jwt.split('.');
  const json = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
  assert.deepEqual(json(h), { alg: 'RS256', typ: 'JWT' });
  const claims = json(c);
  assert.equal(claims.iss, SA.client_email);
  assert.equal(claims.scope, SCOPE);
  assert.equal(SCOPE, 'https://www.googleapis.com/auth/drive.metadata.readonly');
  assert.equal(claims.aud, TOKEN_URL);
  assert.equal(claims.exp - claims.iat, 3600);
  const v = createVerify('RSA-SHA256');
  v.update(`${h}.${c}`);
  assert.ok(v.verify(publicKey, Buffer.from(s, 'base64url')), 'Google can check it with the public key');
  // A key pasted with literal "\n" (as a one-line secret) works too.
  const flat = PEM.replace(/\n/g, '\\n');
  assert.ok((await signedAssertion({ email: SA.client_email, key: flat })).split('.').length === 3);
});

// Google, faked: the token endpoint and files.list over a small tree.
function fakeGoogle(tree, { tokenStatus = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.origin + u.pathname);
    if (url === TOKEN_URL) {
      assert.match(String(init.body), /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer/);
      return new Response(JSON.stringify(tokenStatus === 200 ? { access_token: 'ya29.x', expires_in: 3600 } : { error: 'invalid_grant' }), { status: tokenStatus });
    }
    assert.equal(init.headers.Authorization, 'Bearer ya29.x');
    const parent = /'([^']+)' in parents/.exec(u.searchParams.get('q'))[1];
    assert.equal(u.searchParams.get('supportsAllDrives'), 'true');
    if (!(parent in tree)) return new Response('{}', { status: 404 });
    const all = tree[parent];
    const start = Number(u.searchParams.get('pageToken') || 0);
    const page = all.slice(start, start + 2);
    return new Response(JSON.stringify({ files: page, ...(start + 2 < all.length ? { nextPageToken: String(start + 2) } : {}) }), { status: 200 });
  };
  return { fetch, calls };
}
const vid = (id, name, at) => ({ id, name, mimeType: 'video/mp4', createdTime: at, webViewLink: `https://drive.google.com/file/d/${id}/view` });

test('the listing: every page, the subfolders, a folder not shared', async () => {
  const tree = {
    root: [vid('a', '15.11 רילס.mp4', '2026-11-10T10:00:00Z'), { id: 'sub', name: 'נובמבר', mimeType: 'application/vnd.google-apps.folder' }, vid('b', 'b.mp4', '2026-11-01T10:00:00Z')],
    sub: [vid('c', '16.11 טיזר.mp4', '2026-11-11T10:00:00Z'), { id: 'gone', name: 'ישן', mimeType: 'application/vnd.google-apps.folder' }],
  };
  const g = fakeGoogle(tree);
  const drive = makeDrive({ email: SA.client_email, key: PEM }, { fetch: g.fetch });
  const { files, truncated } = await drive.list('root');
  assert.equal(truncated, false);
  assert.deepEqual(files.map((f) => [f.name, f.path]), [['15.11 רילס.mp4', ''], ['נובמבר', ''], ['b.mp4', ''], ['16.11 טיזר.mp4', 'נובמבר'], ['ישן', 'נובמבר']]);
  assert.equal(g.calls.filter((c) => c === TOKEN_URL).length, 1, 'one token for the whole listing');
  const s = summarize(files);
  assert.deepEqual(s.counts, { video: 3, image: 0, doc: 0, other: 0, folder: 2 });
  assert.equal(s.files[0].name, '16.11 טיזר.mp4', 'newest first');
  // Each subfolder's counts, for "are there graphics?" when the newest files are videos (29.10.2026).
  assert.deepEqual(s.folders, { 'נובמבר': { video: 1, image: 0, doc: 0, other: 0 } });
  assert.equal(kindOf('application/vnd.google-apps.document'), 'doc');
  await assert.rejects(drive.list('nope'), { code: 'no_access' });
  await assert.rejects(makeDrive({ email: SA.client_email, key: PEM }, { fetch: fakeGoogle(tree, { tokenStatus: 400 }).fetch }).list('root'), { code: 'auth' });
  // A huge folder stops at MAX_FILES.
  const big = { root: Array.from({ length: MAX_FILES + 5 }, (_, i) => vid(`v${i}`, `${i}.mp4`, '2026-11-01T00:00:00Z')) };
  const many = await makeDrive({ email: SA.client_email, key: PEM }, { fetch: fakeGoogle(big).fetch }).list('root');
  assert.equal(many.files.length, MAX_FILES);
  assert.equal(many.truncated, true);
});

// ── The drive function ─────────────────────────
const CLIENT = { id: '11111111-1111-4111-8111-111111111111', links: { drive: 'https://drive.google.com/drive/folders/root0000000' } };
function driveRig({ edit = true, sa = JSON.stringify(SA), client = CLIENT, person = null } = {}) {
  const tree = { root0000000: [vid('a', '15.11 רילס.mp4', '2026-11-10T10:00:00Z')] };
  const handle = makeHandler({
    env: (n) => ({ SUPABASE_URL: 'https://x', SUPABASE_ANON_KEY: 'anon', GOOGLE_DRIVE_SERVICE_ACCOUNT: sa })[n],
    createClient: () => fakeClient({ clients: client ? [client] : [] }, { rpc: { can_edit_gantt: edit, my_person: person } }),
    fetch: fakeGoogle(tree).fetch,
  });
  return (body) => handle(new Request('https://x/functions/v1/drive', { method: 'POST', headers: { Authorization: 'Bearer t', origin: 'https://app.astrateg.tech' }, body: JSON.stringify(body) }));
}
test('the drive function: Gantt editors only, a client they read, the robot set', async () => {
  const ok = await driveRig()({ client_id: CLIENT.id });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.astrateg.tech');
  const body = await ok.json();
  assert.deepEqual(body.files.map((f) => f.name), ['15.11 רילס.mp4']);
  assert.ok(body.files[0].link.startsWith('https://drive.google.com/'));
  assert.equal((await driveRig({ edit: false })({ client_id: CLIENT.id })).status, 403);
  assert.equal((await driveRig()({ client_id: 'x' })).status, 400);
  assert.equal((await driveRig({ client: null })({ client_id: CLIENT.id })).status, 404, 'a client the caller cannot read');
  assert.equal((await (await driveRig({ client: { ...CLIENT, links: {} } })({ client_id: CLIENT.id })).json()).error, 'no_folder');
  assert.equal((await (await driveRig({ sa: '' })({ client_id: CLIENT.id })).json()).error, 'drive_not_connected');
});

// 17.11.2026: the client's editor lists its folder too (to mark "כל הסרטונים הועלו לדרייב", which
// is taken only when the folder has the videos; app/drive-guard.js). Still read-only, still as the caller.
test('the drive function: the client\'s own editor (main, second, a round\'s) lists its folder; another editor does not', async () => {
  const mine = { ...CLIENT, editor: 'yariv', editor2: 'nadia', rounds: [{ n: 2, editor: 'anna' }] };
  for (const person of ['yariv', 'nadia', 'anna']) {
    const r = await driveRig({ edit: false, person, client: mine })({ client_id: CLIENT.id });
    assert.equal(r.status, 200, person);
    assert.deepEqual((await r.json()).files.map((f) => f.name), ['15.11 רילס.mp4']);
  }
  const other = await driveRig({ edit: false, person: 'moran', client: mine })({ client_id: CLIENT.id });
  assert.equal(other.status, 403);
  assert.equal((await other.json()).error, 'not_allowed');
  // Not staff (no person), or a client the caller cannot read (row level security): refused.
  assert.equal((await driveRig({ edit: false, person: null, client: mine })({ client_id: CLIENT.id })).status, 403);
  assert.equal((await driveRig({ edit: false, person: 'yariv', client: null })({ client_id: CLIENT.id })).status, 403);
  // A connected app's token: refused before anything is read.
  const handle = makeHandler({ env: () => '', createClient: () => { throw new Error('not reached'); } });
  const claims = Buffer.from(JSON.stringify({ sub: 'u1', client_id: 'claude-app' })).toString('base64url');
  const oauth = await handle(new Request('https://x/functions/v1/drive', { method: 'POST', headers: { Authorization: `Bearer h.${claims}.s` }, body: '{}' }));
  assert.equal(oauth.status, 403);
  assert.equal(editsClient(mine, 'anna'), true);
  assert.equal(editsClient(mine, ''), false);
  assert.equal(editsClient(null, 'yariv'), false);
});

// ── The date at the start of a name ────────────
test('the date at the start of a file\'s name', () => {
  assert.deepEqual(dateOfName('15.11 רילס מבצע.mp4'), { day: 15, month: 11, year: null });
  assert.deepEqual(dateOfName('15.11.26 רילס.mp4'), { day: 15, month: 11, year: 2026 });
  assert.deepEqual(dateOfName('15/11/2026 רילס.mp4'), { day: 15, month: 11, year: 2026 });
  assert.deepEqual(dateOfName('15-11 רילס'), { day: 15, month: 11, year: null });
  assert.deepEqual(dateOfName('3.1 גרפיקה.png'), { day: 3, month: 1, year: null });
  assert.deepEqual(dateOfName('03.01_גרפיקה.png'), { day: 3, month: 1, year: null });
  assert.deepEqual(dateOfName(' 5 . 12 סטורי'), { day: 5, month: 12, year: null });
  assert.equal(dateOfName('רילס 15.11.mp4'), null, 'the date must come first');
  assert.equal(dateOfName('31.11 רילס'), null, 'no such day');
  assert.equal(dateOfName('15.13 רילס'), null);
  assert.equal(dateOfName('2026.mp4'), null);
  assert.equal(dateOfName('15.112 x'), null);
  assert.deepEqual(dateOfName('29.2 x'), { day: 29, month: 2, year: null });
  assert.equal(fileType({ mimeType: 'video/quicktime' }), 'video');
  assert.equal(fileType({ mimeType: 'application/octet-stream', name: 'a.MOV' }), 'video');
  assert.equal(fileType({ mimeType: 'image/png' }), 'image');
  assert.equal(fileType({ mimeType: 'application/pdf' }), 'other');
});

// ── The match ──────────────────────────────────
const row = (id, day, kind, extra = {}) => ({ id, day, kind, time_il: null, num: 0, link: null, ...extra });
const file = (name, mimeType = 'video/mp4', createdTime = '2026-11-10T10:00:00Z') => ({ name, mimeType, createdTime, link: `https://drive.google.com/file/d/${encodeURIComponent(name)}/view` });

test('the match: by date, by type, by order; never over a link; the rest listed', () => {
  const rows = [
    row('v15', '2026-11-15', 'video'),
    row('g15', '2026-11-15', 'graphic'),
    row('v16a', '2026-11-16', 'video', { time_il: '18:00' }),
    row('v16b', '2026-11-16', 'video', { time_il: '12:00' }),
    row('v17', '2026-11-17', 'video', { link: 'https://drive.google.com/file/d/old/view' }),
    row('s18', '2026-11-18', 'shoot'), // a shoot day takes no link
    row('v20', '2026-11-20', 'video'),
    row('v30', '2026-11-30', 'video'),
  ];
  const plan = matchFiles(rows, [
    file('15.11 גרפיקה.png', 'image/png'),
    file('15.11 רילס.mp4'),
    file('16.11 ב.mp4'),
    file('16.11 א.mp4'),
    file('16.11 ג.mp4'),           // a third video for two items
    file('17.11 חדש.mp4'),          // its item already has a link: never replaced
    file('18.11 יום צילום.mp4'),    // only a shoot day that date
    file('לוגו.png', 'image/png'),  // no date
    { name: 'נובמבר', mimeType: 'application/vnd.google-apps.folder' },
  ], { upTo: '2026-11-19' });
  const fills = Object.fromEntries(plan.fills.map((f) => [f.id, f.file]));
  assert.deepEqual(fills, { v15: '15.11 רילס.mp4', g15: '15.11 גרפיקה.png', v16b: '16.11 א.mp4', v16a: '16.11 ב.mp4' });
  assert.equal(fills.v17, undefined, 'the link already there stays');
  assert.equal(plan.already, 1);
  assert.deepEqual(plan.unplaced.map((u) => u.name).sort(), ['16.11 ג.mp4', '18.11 יום צילום.mp4', 'לוגו.png'].sort());
  assert.ok(plan.unplaced.find((u) => u.name === 'לוגו.png').why.includes('אין תאריך'));
  // Items still empty in the month the folder speaks of, up to the day given.
  assert.deepEqual(plan.empty.map((r) => r.id), []);
  assert.deepEqual(matchFiles(rows, [file('15.11 רילס.mp4')], { upTo: '2026-11-30' }).empty.map((r) => r.id), ['g15', 'v16b', 'v16a', 'v20', 'v30']);
  assert.ok(!linkable(rows[5]));
});

test('the match: the file\'s own link already in the Gantt counts as "כבר היה קישור"; Dec→Jan', () => {
  const f = file('17.11 חדש.mp4');
  const plan = matchFiles([row('v17', '2026-11-17', 'video', { link: f.link })], [f]);
  assert.equal(plan.already, 1);
  assert.equal(plan.fills.length, 0);
  // A Gantt from December into January: "3.1" is January of the next year, "28.12" this one.
  const rows = [row('d28', '2026-12-28', 'video'), row('j3', '2027-01-03', 'video'), row('j3old', '2026-01-03', 'video')];
  const p = matchFiles(rows, [file('28.12 a.mp4', 'video/mp4', '2026-12-27T10:00:00Z'), file('3.1 b.mp4', 'video/mp4', '2027-01-02T10:00:00Z')]);
  assert.deepEqual(p.fills.map((x) => [x.id, x.day]), [['d28', '2026-12-28'], ['j3', '2027-01-03']]);
  // A year in the name wins.
  const y = matchFiles(rows, [file('3.1.26 b.mp4', 'video/mp4', '2027-01-02T10:00:00Z')]);
  assert.deepEqual(y.fills.map((x) => x.id), ['j3old']);
  // No item on the date, nor a day before or after it.
  assert.match(matchFiles(rows, [file('6.1 x.mp4')], { range: { from: '2026-03-15', to: '2026-12-31' } }).unplaced[0].why, /אין פריט בגאנט ב־6\.1 או יום לפניו או אחריו/);
});

// The owner, 11.11.2026 (docs/ops.md, section 128): Dabush's file "13.11.2026" was the post of 12.11.
test('the match: a day off finds the nearest item of the same kind, never over a link, one file per item; a year off by one', () => {
  const rows = [
    row('v12', '2026-11-12', 'video'),
    row('g11', '2026-11-11', 'graphic'),
    row('v19', '2026-11-19', 'video', { link: 'https://drive.google.com/file/d/kept/view' }),
    row('v21', '2026-11-21', 'video'),
    row('g25', '2026-11-25', 'graphic'),
    row('v26', '2026-11-26', 'video'),
    row('j13', '2027-01-13', 'graphic'),
  ];
  const plan = matchFiles(rows, [
    file('13.11.2026 רילס.mp4'),                                       // the post of 12.11: a day before
    { ...file('12.11 עיצוב.jpg', 'application/octet-stream'), path: 'גרפיקות' }, // a picture: the graphic of 11.11, not the video of 12.11
    file('20.11 עוד.mp4'),                                             // 19.11 has a link (never replaced): 21.11
    file('20.11 רילס.mp4'),                                            // nothing left within a day
    { ...file('24.11 פוסט', 'application/pdf'), path: 'לקוח/גרפיקות' }, // "גרפיקות" folder: a graphic, 25.11
    file('25.11 רילס.mp4'),                                            // a video on a graphic day: the video of 26.11
    file('13.1.2026 גרפיקה.png', 'image/png'),                         // a 2027 package: the year was a typo
  ]);
  const got = Object.fromEntries(plan.fills.map((f) => [f.file, [f.id, f.near, f.typo]]));
  assert.deepEqual(got, {
    '13.11.2026 רילס.mp4': ['v12', -1, false],
    '12.11 עיצוב.jpg': ['g11', -1, false],
    '20.11 עוד.mp4': ['v21', 1, false],
    '24.11 פוסט': ['g25', 1, false],
    '25.11 רילס.mp4': ['v26', 1, false],
    '13.1.2026 גרפיקה.png': ['j13', 0, true],
  });
  assert.ok(!plan.fills.some((f) => f.id === 'v19'), 'a link already there stays');
  assert.deepEqual(plan.unplaced.map((u) => u.name), ['20.11 רילס.mp4']);
  // The file of the day itself comes first: a day off never takes an item that a file of that very day wants.
  const two = matchFiles([row('v12', '2026-11-12', 'video')], [file('13.11 א.mp4'), file('12.11 ב.mp4')]);
  assert.deepEqual(two.fills.map((f) => [f.file, f.near]), [['12.11 ב.mp4', 0]]);
  assert.equal(fileKind({ name: 'x', mimeType: 'application/pdf', path: 'היילייטס' }), 'image');
  assert.equal(fileKind({ name: 'x.mov', mimeType: '' }), 'video');
});

// The owner, 11.11.2026: the Gantt shows only what is real, and Ilai's dated files are his plan.
test('the match: a video or a picture with no row of its kind within a day makes a new row on its day; never next to one, never footage, never outside the package', () => {
  const range = { from: '2026-08-19', to: '2027-02-19' };
  const rows = [
    row('v12', '2026-11-13', 'video', { num: 12, key: 'video.12', link: 'https://drive.google.com/file/d/v12/view' }),
    row('g4', '2026-11-04', 'graphic', { num: 4, key: 'graphic.4' }),
  ];
  const plan = matchFiles(rows, [
    file('13.11.2026 רילס.mp4'),                                       // video.12 is that day, with its link: no second row
    file('20.11 רילס.mp4'),                                            // nothing within a day: video.13 on the 20th
    file('20.11 עוד.mp4'),                                             // the row just made is there: no second one
    file('22.11 עיצוב.png', 'image/png'),                              // a picture: graphic.5
    { ...file('25.11 גלם.mp4'), path: 'יום צילום 2' },                  // footage of a shoot: never a row
    file('1.3 x.mp4', 'video/mp4', '2027-02-20T10:00:00Z'),            // after the package
    file('3.11 מסמך.pdf', 'application/pdf'),                          // neither a video nor a picture
  ], { range });
  assert.deepEqual(plan.creates.map((c) => [c.key, c.kind, c.num, c.title, c.day, c.time_il, c.file]), [
    ['video.13', 'video', 13, 'סרטון 13', '2026-11-20', '19:00', '20.11 עוד.mp4'], // by name: עוד before רילס
    ['graphic.5', 'graphic', 5, 'גרפיקה 5', '2026-11-22', '13:00', '22.11 עיצוב.png'],
  ]);
  assert.equal(plan.already, 1);
  assert.deepEqual(plan.unplaced.map((u) => u.name).sort(), ['1.3 x.mp4', '20.11 רילס.mp4', '25.11 גלם.mp4', '3.11 מסמך.pdf'].sort());
  // An empty Gantt of a package into 2027: "13.1.2026" is January 2027 (a year typo).
  const typo = matchFiles([], [file('13.1.2026 גרפיקה.png', 'image/png')], { range: { from: '2026-06-03', to: '2027-06-03' } });
  assert.deepEqual(typo.creates.map((c) => [c.key, c.day, c.typo]), [['graphic.1', '2027-01-13', true]]);
});

// אלאור בוטיק, 11.11.2026 (the owner: "שלא יהיה יותר"): the files are named year first
// ("2026-11-11 - סרטון 9.mp4", in "סרטונים מוכנים") and the rows are Metricool's 'custom' rows
// (Wednesdays videos, Thursdays graphics). Before the fix no date was read, nothing linked.
test('the match: a name with the year first links to the row of its date, a Metricool row or the row of its kind it became', () => {
  assert.deepEqual(dateOfName('2026-11-11 - סרטון 9.mp4'), { day: 11, month: 11, year: 2026 });
  assert.deepEqual(dateOfName('2026.12.30 סרטון 16.mp4'), { day: 30, month: 12, year: 2026 });
  assert.deepEqual(dateOfName('2026_1_5 x.png'), { day: 5, month: 1, year: 2026 });
  assert.equal(dateOfName('2026-13-01 x'), null);
  const wed = ['2026-11-11', '2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30'];
  const thu = ['2026-11-12', '2026-11-19'];
  const custom = [
    ...wed.map((d, i) => row(`w${i}`, d, 'custom', { key: `mc.${400 + i}`, time_il: '18:00' })),
    ...thu.map((d, i) => row(`t${i}`, d, 'custom', { key: `mc.${500 + i}`, time_il: '18:00' })),
  ];
  const files = [
    ...wed.map((d, i) => ({ ...file(`${d} - סרטון ${9 + i}.mp4`), path: 'סרטונים מוכנים' })),
    ...thu.map((d, i) => ({ ...file(`${d} - גרפיקה ${3 + i}.png`, 'image/png'), path: 'גרפיקות' })),
  ];
  const plan = matchFiles(custom, files, { range: { from: '2026-10-01', to: '2027-10-01' } });
  assert.deepEqual(plan.fills.map((f) => [f.id, f.file]).sort(), [...wed.map((d, i) => [`w${i}`, `${d} - סרטון ${9 + i}.mp4`]), ...thu.map((d, i) => [`t${i}`, `${d} - גרפיקה ${3 + i}.png`])].sort());
  assert.deepEqual([plan.creates, plan.unplaced], [[], []]);
  // The same rows after the sync made them a video and a graphic: the same links.
  const kinds = custom.map((r) => ({ ...r, kind: r.id.startsWith('w') ? 'video' : 'graphic' }));
  assert.equal(matchFiles(kinds, files).fills.length, wed.length + thu.length);
});

// אופנת פוז, 6.12.2026: the file "28.12.2026.mp4" was already on 28.12 as ".../view"; the folder lists it as
// ".../view?usp=drivesdk", so it was taken for another file and went on the empty 27.12. The same file by id.
test('matchFiles: a file already in the Gantt under another form of its link is "already", never put next to it', async () => {
  const { matchFiles, fileKey } = await import('../app/drive-links.js');
  const ID = '1usDMrZqJOf0cJ0GcZ8Po5DP3erHecw5p';
  const rows = [
    { id: 'r27', kind: 'video', day: '2026-12-27', time_il: '18:00:00', num: 62, link: null },
    { id: 'r28', kind: 'video', day: '2026-12-28', time_il: '18:00:00', num: 8, link: `https://drive.google.com/file/d/${ID}/view` },
  ];
  const files = [{ name: '28.12.2026.mp4', mimeType: 'video/mp4', link: `https://drive.google.com/file/d/${ID}/view?usp=drivesdk` }];
  const plan = matchFiles(rows, files);
  assert.deepEqual(plan.fills, []);
  assert.equal(plan.already, 1);
  assert.equal(fileKey(`https://drive.google.com/file/d/${ID}/view?usp=drive_web`), `id:${ID}`);
  assert.equal(fileKey('https://drive.google.com/open?id=1abcdefghijk'), 'id:1abcdefghijk');
  // Another file of 28.12 still goes on 27.12 when 28.12 is taken (the owner's rule of 11.11.2026).
  const other = matchFiles(rows, [{ name: '28.12.2026 (2).mp4', mimeType: 'video/mp4', link: 'https://drive.google.com/file/d/1otherfile0000000/view' }]);
  assert.deepEqual(other.fills.map((x) => x.id), ['r27']);
});
