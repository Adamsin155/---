// Our videos for the sales CRM's AI brief before a meeting (the owner's request of 5.11.2026): when a
// meeting is set with, say, a garage, the brief shows two of our videos made for clients of the same
// field. The CRM (its own Supabase project, crm.astrateg.tech) asks here, server to server; no browser
// ever calls this function. Free of Deno APIs so node tests run it (tests/sales-samples.test.mjs).
//
//   POST {}                          → 200 { clients: [{ id, name, business }] }
//        the clients that have a Drive folder in their card (archived ones left out): only the name
//        and the business, for the CRM's AI to pick those of the same field. No phone, no money, no notes.
//   POST { client_ids: [id, id] }    → 200 { samples: [{ id, name, business, videos: [{ name, link }] }] }
//        up to 3 clients; for each, its newest finished videos (up to 3) from its Drive folder, read by
//        the robot account (../_shared/drive.js: names and links only). A folder it cannot open: no videos.
//   POST { thumbs_for: [id, id] }  → 200 { clients: [{ id, thumbs: ['data:image/jpeg;base64,…'] }] }
//        for the CRM's tablet showcase (the owner, 20.11.2026: pictures of our videos on its field cards):
//        up to 3 clients; for each, the pictures Google Drive made of its newest finished videos (up to 3).
//        Never a video itself, a name or a link: only the small pictures.
//   POST { clips_for: [id, id] }   → 200 { clients: [{ id, videos: [{ file, created }] }] }
//        the same newest finished videos (up to 3), by their Drive file id, for the CRM's nightly copy of them
//        (the owner, 20.11.2026: our videos played on the showcase, from Drive, not from Instagram).
//   POST { video: fileId }         → 200 the video's bytes (a video file, 400 MB at most), for that copy.
//   POST { showcase: true }          → 200 { clients: [{ id, name, business, reels: [{ title, link, posted_on }],
//        pages: [{ network, username }] }] }
//        for the field agents' showcase on a tablet (the owner, 12.11.2026): per client (archived ones left
//        out), its newest posted videos that have a link in the content Gantt (up to 12), and the handles of
//        its Instagram, TikTok and Facebook pages from the access list. Only the network and the user name are
//        read there, never the password; a user name that is an e-mail or a phone (a login) is left out.
//        Clients with neither are left out.
//
// The gate: the header x-crm-key equals the secret CRM_SAMPLES_KEY (the same value is the CRM's
// STAFF_SAMPLES_KEY). Without the secret: 503, nothing is read. The Drive robot is the secret
// GOOGLE_DRIVE_SERVICE_ACCOUNT, as for the drive function.
import { serviceAccountOf, makeDrive, folderIdOf, fileClass } from '../_shared/drive.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CLIENTS = 3;
export const VIDEOS_PER_CLIENT = 3;
export const THUMBS_PER_CLIENT = 3;
const MIN_KEY = 32;

// Equal strings, in a time that does not depend on where they differ.
export function sameKey(a, b) {
  const x = String(a ?? '');
  const y = String(b ?? '');
  if (x.length < MIN_KEY || x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i += 1) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

// A client's finished videos, newest first: raw footage, graphics and documents left out.
export function finishedVideos(files, max = VIDEOS_PER_CLIENT) {
  return (files || [])
    .filter((f) => fileClass(f.mimeType, f.path) === 'video' && f.link)
    .sort((a, b) => String(b.createdTime || '').localeCompare(String(a.createdTime || '')))
    .slice(0, max)
    .map((f) => ({ name: f.name, link: f.link }));
}

export const REELS_PER_CLIENT = 12;
// Most reels that went up are 'custom' entries; graphics, stories, shoots and the office's own rows are not.
const REEL_KINDS = ['video', 'custom', 'monthly', 'collab', 'highlight', 'ch14'];
const PAGE_NETWORKS = ['instagram', 'tiktok', 'facebook'];
// A page's handle as people see it (letters, digits, dot, underscore, dash): an e-mail or a phone, which is a
// login, is not one.
export function pageHandle(username) {
  const u = String(username ?? '').trim().replace(/^@/, '');
  return /^[A-Za-z0-9._-]{2,60}$/.test(u) && !/^[0-9._-]+$/.test(u) ? u : null;
}

// A client's newest finished videos that Drive made a picture of.
export function videoThumbs(files, max = THUMBS_PER_CLIENT) {
  return (files || [])
    .filter((f) => fileClass(f.mimeType, f.path) === 'video' && f.thumb)
    .sort((a, b) => String(b.createdTime || '').localeCompare(String(a.createdTime || '')))
    .slice(0, max)
    .map((f) => f.thumb);
}

// Bytes as base64 text (Deno and Node both have btoa).
export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// deps: { env(name), createClient(url, key, opts?), fetch, log(message) }
export function makeHandler(deps) {
  const log = deps.log || (() => {});
  return async function handle(req) {
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
    const secret = deps.env('CRM_SAMPLES_KEY') || '';
    if (!secret) return json(503, { error: 'not_configured' });
    if (!sameKey(req.headers.get('x-crm-key'), secret)) return json(401, { error: 'unauthorized' });
    let body = {};
    try { body = (await req.json()) || {}; } catch { body = {}; }
    const db = deps.createClient(deps.env('SUPABASE_URL'), deps.env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

    if (body.showcase === true) {
      const { data: cs, error: e1 } = await db.from('clients').select('id, name, business, archived_at');
      const { data: gs, error: e2 } = await db.from('client_gantt').select('client_id, kind, title, posted_on, link, internal')
        .eq('state', 'posted').in('kind', REEL_KINDS).order('posted_on', { ascending: false });
      const { data: as, error: e3 } = await db.from('client_access').select('client_id, network, username').in('network', PAGE_NETWORKS);
      if (e1 || e2 || e3) { log('sales-samples: showcase failed'); return json(502, { error: 'db' }); }
      const clients = [];
      for (const c of cs || []) {
        if (c.archived_at) continue;
        const reels = (gs || []).filter((g) => g.client_id === c.id && !g.internal && /^https:\/\/[^\s"<>]+$/.test(g.link || ''))
          .slice(0, REELS_PER_CLIENT)
          .map((g) => ({ title: clean(g.title, 200), link: g.link, posted_on: g.posted_on }));
        const pages = [];
        for (const a of (as || []).filter((x) => x.client_id === c.id)) {
          const username = pageHandle(a.username);
          if (username && !pages.some((p) => p.network === a.network)) pages.push({ network: a.network, username });
        }
        if (reels.length || pages.length) clients.push({ id: c.id, name: clean(c.name, 120), business: clean(c.business, 160) || null, reels, pages });
      }
      return json(200, { clients });
    }

    if (body.clips_for !== undefined || body.video !== undefined) {
      const csa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
      if (!csa) return json(503, { error: 'drive_not_connected' });
      const cdrive = makeDrive(csa, { fetch: deps.fetch || globalThis.fetch });
      if (body.video !== undefined) {
        const v = await cdrive.video(String(body.video)).catch(() => null);
        if (!v) return json(404, { error: 'not_a_video' });
        return new Response(v.body, { status: 200, headers: { 'Content-Type': v.type, 'Content-Length': String(v.size) } });
      }
      const cids = Array.isArray(body.clips_for) ? [...new Set(body.clips_for.map(String))] : [];
      if (!cids.length || cids.length > MAX_CLIENTS || !cids.every((id) => UUID.test(id))) return json(400, { error: 'bad_ids' });
      const { data: crows, error: cerr } = await db.from('clients').select('id, links, archived_at').in('id', cids);
      if (cerr) { log('sales-samples: clients failed'); return json(502, { error: 'db' }); }
      const out = [];
      for (const id of cids) {
        const c = (crows || []).find((r) => r.id === id);
        const folder = c && !c.archived_at ? folderIdOf(c.links?.drive) : null;
        let videos = [];
        if (folder) {
          try {
            videos = (await cdrive.list(folder, { maxFiles: 200 })).files
              .filter((f) => fileClass(f.mimeType, f.path) === 'video' && f.id)
              .sort((a, b) => String(b.createdTime || '').localeCompare(String(a.createdTime || '')))
              .slice(0, VIDEOS_PER_CLIENT)
              .map((f) => ({ file: f.id, created: f.createdTime || null }));
          } catch (e) {
            log(`sales-samples: drive ${String(e?.code || 'error')}`);
          }
        }
        out.push({ id, videos });
      }
      return json(200, { clients: out });
    }

    if (body.thumbs_for !== undefined) {
      const tids = Array.isArray(body.thumbs_for) ? [...new Set(body.thumbs_for.map(String))] : [];
      if (!tids.length || tids.length > MAX_CLIENTS || !tids.every((id) => UUID.test(id))) return json(400, { error: 'bad_ids' });
      const tsa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
      if (!tsa) return json(503, { error: 'drive_not_connected' });
      const { data: rows, error: terr } = await db.from('clients').select('id, links, archived_at').in('id', tids);
      if (terr) { log('sales-samples: clients failed'); return json(502, { error: 'db' }); }
      const tdrive = makeDrive(tsa, { fetch: deps.fetch || globalThis.fetch });
      const out = [];
      for (const id of tids) {
        const c = (rows || []).find((r) => r.id === id);
        const folder = c && !c.archived_at ? folderIdOf(c.links?.drive) : null;
        const thumbs = [];
        if (folder) {
          try {
            for (const link of videoThumbs((await tdrive.list(folder, { maxFiles: 200 })).files)) {
              const pic = await tdrive.picture(link).catch(() => null);
              if (pic) thumbs.push(`data:${pic.type};base64,${base64(pic.bytes)}`);
            }
          } catch (e) {
            log(`sales-samples: drive ${String(e?.code || 'error')}`);
          }
        }
        out.push({ id, thumbs });
      }
      return json(200, { clients: out });
    }

    if (body.client_ids === undefined) {
      const { data, error } = await db.from('clients').select('id, name, business, links, archived_at');
      if (error) { log('sales-samples: clients failed'); return json(502, { error: 'db' }); }
      const clients = (data || [])
        .filter((c) => !c.archived_at && folderIdOf(c.links?.drive))
        .map((c) => ({ id: c.id, name: clean(c.name, 120), business: clean(c.business, 160) || null }));
      return json(200, { clients });
    }

    const ids = Array.isArray(body.client_ids) ? [...new Set(body.client_ids.map(String))] : [];
    if (!ids.length || ids.length > MAX_CLIENTS || !ids.every((id) => UUID.test(id))) return json(400, { error: 'bad_ids' });
    const sa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
    if (!sa) return json(503, { error: 'drive_not_connected' });
    const { data, error } = await db.from('clients').select('id, name, business, links, archived_at').in('id', ids);
    if (error) { log('sales-samples: clients failed'); return json(502, { error: 'db' }); }
    const drive = makeDrive(sa, { fetch: deps.fetch || globalThis.fetch });
    const samples = [];
    for (const id of ids) {
      const c = (data || []).find((r) => r.id === id);
      const folder = c && !c.archived_at ? folderIdOf(c.links?.drive) : null;
      if (!folder) continue;
      let videos = [];
      try {
        videos = finishedVideos((await drive.list(folder, { maxFiles: 200 })).files);
      } catch (e) {
        log(`sales-samples: drive ${String(e?.code || 'error')}`);
      }
      samples.push({ id, name: clean(c.name, 120), business: clean(c.business, 160) || null, videos });
    }
    return json(200, { samples });
  };
}
