// The sales CRM's AI brief asks here for our videos of the same field (supabase/functions/sales-samples):
// the key gate, the client list (name and business only), the finished videos of chosen clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { makeHandler, sameKey, finishedVideos, pageHandle } from '../supabase/functions/sales-samples/handler.js';
import { TOKEN_URL } from '../supabase/functions/_shared/drive.js';
import { fakeClient } from './fake-pgrest.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 'robot@x.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const KEY = 'k'.repeat(48);
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const CLIENTS = [
  { id: A, name: 'מוסך הצפון', business: 'מוסך', phone: '0500000000', notes: 'סוד', links: { drive: 'https://drive.google.com/drive/folders/FolderA123456' }, archived_at: null },
  { id: B, name: 'מספרת דנה', business: null, links: { drive: 'https://drive.google.com/drive/folders/FolderB123456' }, archived_at: null },
  { id: C, name: 'ארכיון', business: 'מוסך', links: { drive: 'https://drive.google.com/drive/folders/FolderC123456' }, archived_at: '2026-10-01' },
  { id: 'no-folder', name: 'בלי דרייב', business: 'מסעדה', links: {}, archived_at: null },
];
const FILES = {
  FolderA123456: [
    { id: 'f1', name: 'old.mp4', mimeType: 'video/mp4', createdTime: '2026-09-01T00:00:00Z', webViewLink: 'https://drive/old' },
    { id: 'f2', name: 'new.mp4', mimeType: 'video/mp4', createdTime: '2026-10-01T00:00:00Z', webViewLink: 'https://drive/new' },
    { id: 'f3', name: 'logo.png', mimeType: 'image/png', createdTime: '2026-10-02T00:00:00Z', webViewLink: 'https://drive/logo' },
    { id: 'raw', name: 'גלם יום 1', mimeType: 'application/vnd.google-apps.folder', createdTime: '2026-10-03T00:00:00Z' },
  ],
  raw: [{ id: 'f4', name: 'clip.mov', mimeType: 'video/quicktime', createdTime: '2026-10-04T00:00:00Z', webViewLink: 'https://drive/raw' }],
};
function driveFetch() {
  return async (url) => {
    if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
    const q = new URL(url).searchParams.get('q');
    const id = /'([^']+)' in parents/.exec(q)[1];
    if (!FILES[id]) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify({ files: FILES[id] }));
  };
}
const env = (over = {}) => (n) => ({ SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'srv', CRM_SAMPLES_KEY: KEY, GOOGLE_DRIVE_SERVICE_ACCOUNT: SA, ...over })[n];
const post = (body, key = KEY) => new Request('http://x/sales-samples', { method: 'POST', headers: key ? { 'x-crm-key': key } : {}, body: JSON.stringify(body) });
function handler(over) {
  const db = fakeClient({ clients: CLIENTS });
  return { db, handle: makeHandler({ env: env(over), createClient: () => db, fetch: driveFetch() }) };
}

test('the key: equal, long enough, nothing else', () => {
  assert.equal(sameKey(KEY, KEY), true);
  assert.equal(sameKey(`${KEY}x`, KEY), false);
  assert.equal(sameKey('short', 'short'), false);
  assert.equal(sameKey(null, KEY), false);
});

test('no secret, no key or a wrong key: nothing is read', async () => {
  let r = await handler({ CRM_SAMPLES_KEY: '' }).handle(post({}));
  assert.equal(r.status, 503);
  const h = handler();
  r = await h.handle(post({}, null));
  assert.equal(r.status, 401);
  r = await h.handle(post({}, 'x'.repeat(48)));
  assert.equal(r.status, 401);
  assert.equal(h.db.reads.length, 0);
  r = await h.handle(new Request('http://x', { method: 'GET' }));
  assert.equal(r.status, 405);
});

test('the list: clients with a Drive folder, not archived, name and business only', async () => {
  const r = await handler().handle(post({}));
  assert.equal(r.status, 200);
  const { clients } = await r.json();
  assert.deepEqual(clients, [{ id: A, name: 'מוסך הצפון', business: 'מוסך' }, { id: B, name: 'מספרת דנה', business: null }]);
  assert.ok(!JSON.stringify(clients).includes('0500000000') && !JSON.stringify(clients).includes('סוד'));
});

test('the videos of chosen clients: finished, newest first; raw footage and images left out', async () => {
  const r = await handler().handle(post({ client_ids: [A, B, C] }));
  assert.equal(r.status, 200);
  const { samples } = await r.json();
  assert.deepEqual(samples, [
    { id: A, name: 'מוסך הצפון', business: 'מוסך', videos: [{ name: 'new.mp4', link: 'https://drive/new' }, { name: 'old.mp4', link: 'https://drive/old' }] },
    { id: B, name: 'מספרת דנה', business: null, videos: [] },
  ], 'B has a folder the robot cannot open; C is archived');
});

test('the ids: one to three uuids; the robot must be set', async () => {
  const h = handler();
  for (const ids of [[], [A, B, C, A.replace('1', '4')], ['x'], 'A']) assert.equal((await h.handle(post({ client_ids: ids }))).status, 400);
  assert.equal((await handler({ GOOGLE_DRIVE_SERVICE_ACCOUNT: '' }).handle(post({ client_ids: [A] }))).status, 503);
});

test('the showcase: posted videos with a link and page handles, never a password or a login', async () => {
  const GANTT = [
    { client_id: A, kind: 'video', title: 'רילס החלפת שמן', state: 'posted', posted_on: '2026-10-05', link: 'https://www.instagram.com/reel/AAA/', internal: false },
    { client_id: A, kind: 'custom', title: 'ישן', state: 'posted', posted_on: '2026-09-05', link: 'https://www.instagram.com/reel/OLD/', internal: false },
    { client_id: A, kind: 'graphic', title: 'גרפיקה', state: 'posted', posted_on: '2026-10-01', link: 'https://www.instagram.com/p/GRA/', internal: false },
    { client_id: A, kind: 'video', title: 'מתוכנן', state: 'planned', posted_on: null, link: 'https://www.instagram.com/reel/PLN/', internal: false },
    { client_id: A, kind: 'video', title: 'בלי קישור', state: 'posted', posted_on: '2026-10-06', link: null, internal: false },
    { client_id: A, kind: 'plan', title: 'תכנון', state: 'posted', posted_on: '2026-10-07', link: 'https://x.test/plan', internal: true },
    { client_id: C, kind: 'video', title: 'ארכיון', state: 'posted', posted_on: '2026-10-05', link: 'https://www.instagram.com/reel/ARC/', internal: false },
  ];
  const ACCESS = [
    { client_id: A, network: 'instagram', username: '@garage_north', secret_id: 'SECRET' },
    { client_id: A, network: 'facebook', username: 'owner@gmail.com', secret_id: 'SECRET' },
    { client_id: A, network: 'tiktok', username: '0501234567', secret_id: 'SECRET' },
    { client_id: B, network: 'tiktok', username: 'dana.hair', secret_id: 'SECRET' },
    { client_id: B, network: 'google', username: 'dana.hair', secret_id: 'SECRET' },
  ];
  const db = fakeClient({ clients: CLIENTS, client_gantt: GANTT, client_access: ACCESS });
  const r = await makeHandler({ env: env(), createClient: () => db, fetch: driveFetch() })(post({ showcase: true }));
  assert.equal(r.status, 200);
  const { clients } = await r.json();
  assert.deepEqual(clients, [
    { id: A, name: 'מוסך הצפון', business: 'מוסך', reels: [
      { title: 'רילס החלפת שמן', link: 'https://www.instagram.com/reel/AAA/', posted_on: '2026-10-05' },
      { title: 'ישן', link: 'https://www.instagram.com/reel/OLD/', posted_on: '2026-09-05' }],
    pages: [{ network: 'instagram', username: 'garage_north' }] },
    { id: B, name: 'מספרת דנה', business: null, reels: [], pages: [{ network: 'tiktok', username: 'dana.hair' }] },
  ]);
  const access = db.reads.find((x) => x.table === 'client_access');
  assert.ok(!access.cols.includes('secret'), 'the password is never read');
  assert.ok(!JSON.stringify(clients).includes('gmail') && !JSON.stringify(clients).includes('0501234567'));
});

test('pageHandle: a handle, not an e-mail or a phone', () => {
  assert.equal(pageHandle('@natali.dadon'), 'natali.dadon');
  assert.equal(pageHandle('a@b.com'), null);
  assert.equal(pageHandle('050-1234567'), null);
  assert.equal(pageHandle(''), null);
});

test('finishedVideos keeps three at most', () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ name: `${i}.mp4`, mimeType: 'video/mp4', createdTime: `2026-10-0${i + 1}`, link: `l${i}`, path: '' }));
  assert.deepEqual(finishedVideos(many).map((v) => v.name), ['4.mp4', '3.mp4', '2.mp4']);
});

// The CRM's tablet showcase (20.11.2026): the pictures Drive made of a client's newest finished videos.
test('thumbs: pictures of the newest finished videos, by Google\'s own servers only; never a name or link', async () => {
  const thumbFiles = {
    FolderA123456: [
      { id: 'v1', name: 'old.mp4', mimeType: 'video/mp4', createdTime: '2026-09-01T00:00:00Z', webViewLink: 'https://drive/old', thumbnailLink: 'https://lh3.googleusercontent.com/old=s220' },
      { id: 'v2', name: 'new.mp4', mimeType: 'video/mp4', createdTime: '2026-10-01T00:00:00Z', webViewLink: 'https://drive/new', thumbnailLink: 'https://lh3.googleusercontent.com/new=s220' },
      { id: 'v3', name: 'evil.mp4', mimeType: 'video/mp4', createdTime: '2026-10-05T00:00:00Z', webViewLink: 'https://drive/evil', thumbnailLink: 'https://evil.example/x=s220' },
      { id: 'g1', name: 'logo.png', mimeType: 'image/png', createdTime: '2026-10-06T00:00:00Z', webViewLink: 'https://drive/logo', thumbnailLink: 'https://lh3.googleusercontent.com/logo=s220' },
    ],
  };
  const asked = [];
  const fetch = async (url, init) => {
    if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
    if (url.startsWith('https://lh3.googleusercontent.com/')) {
      asked.push([url, init?.headers?.Authorization]);
      return new Response(new Uint8Array([255, 216, 255, 1]), { headers: { 'content-type': 'image/jpeg' } });
    }
    if (url.startsWith('https://evil.example/')) throw new Error('never fetched');
    const id = /'([^']+)' in parents/.exec(new URL(url).searchParams.get('q'))[1];
    return thumbFiles[id] ? new Response(JSON.stringify({ files: thumbFiles[id] })) : new Response('{}', { status: 404 });
  };
  const db = fakeClient({ clients: CLIENTS });
  const handle = makeHandler({ env: env(), createClient: () => db, fetch });
  const r = await handle(post({ thumbs_for: [A, B, C] }));
  assert.equal(r.status, 200);
  const { clients } = await r.json();
  assert.deepEqual(clients, [
    { id: A, thumbs: ['data:image/jpeg;base64,/9j/AQ==', 'data:image/jpeg;base64,/9j/AQ=='] },
    { id: B, thumbs: [] }, // a folder the robot cannot open
    { id: C, thumbs: [] }, // archived
  ]);
  assert.deepEqual(asked, [['https://lh3.googleusercontent.com/new=s360', 'Bearer t'], ['https://lh3.googleusercontent.com/old=s360', 'Bearer t']]);
  assert.ok(!JSON.stringify(clients).includes('new.mp4') && !JSON.stringify(clients).includes('drive/'));
});

test('thumbs: three clients at most, ids only', async () => {
  const h = handler();
  assert.equal((await h.handle(post({ thumbs_for: [A, B, C, '44444444-4444-4444-8444-444444444444'] }))).status, 400);
  assert.equal((await h.handle(post({ thumbs_for: ['x'] }))).status, 400);
  assert.equal((await h.handle(post({ thumbs_for: [] }))).status, 400);
});

// The CRM's nightly copy of our videos for the showcase (20.11.2026).
test('clips: the newest finished videos by file id; a video streamed, anything else refused', async () => {
  const files = {
    FolderA123456: [
      { id: 'vid_old_123456', name: 'old.mp4', mimeType: 'video/mp4', createdTime: '2026-09-01T00:00:00Z' },
      { id: 'vid_new_123456', name: 'new.mp4', mimeType: 'video/mp4', createdTime: '2026-10-01T00:00:00Z' },
      { id: 'img_123456789', name: 'logo.png', mimeType: 'image/png', createdTime: '2026-10-02T00:00:00Z' },
    ],
  };
  const meta = { vid_new_123456: { mimeType: 'video/mp4', size: '4' }, img_123456789: { mimeType: 'image/png', size: '4' }, vid_big_123456: { mimeType: 'video/mp4', size: '999999999' } };
  const fetch = async (url) => {
    if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
    const u = new URL(url);
    const m = /\/files\/([^/?]+)$/.exec(u.pathname);
    if (m) {
      if (u.searchParams.get('alt') === 'media') return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': 'video/mp4' } });
      return meta[m[1]] ? new Response(JSON.stringify(meta[m[1]])) : new Response('{}', { status: 404 });
    }
    const id = /'([^']+)' in parents/.exec(u.searchParams.get('q'))[1];
    return files[id] ? new Response(JSON.stringify({ files: files[id] })) : new Response('{}', { status: 404 });
  };
  const db = fakeClient({ clients: CLIENTS });
  const handle = makeHandler({ env: env(), createClient: () => db, fetch });
  let r = await handle(post({ clips_for: [A, C] }));
  assert.deepEqual((await r.json()).clients, [
    { id: A, videos: [{ file: 'vid_new_123456', created: '2026-10-01T00:00:00Z' }, { file: 'vid_old_123456', created: '2026-09-01T00:00:00Z' }] },
    { id: C, videos: [] },
  ]);
  r = await handle(post({ video: 'vid_new_123456' }));
  assert.equal(r.status, 200);
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3, 4]);
  for (const bad of ['img_123456789', 'vid_big_123456', '../x', 'nope_12345678']) assert.equal((await handle(post({ video: bad }))).status, 404, bad);
  assert.equal((await handle(post({ video: 'vid_new_123456' }, 'x'.repeat(48)))).status, 401, 'the key, as for everything');
});
