// The mcp function's work, free of Deno APIs so node tests run it whole (tests/mcp.test.mjs);
// index.ts gives it the environment and the Supabase client. Claude accounts of the owners, Lior and
// Ofir read the system and prepare a contract draft, each with their own login (docs/ops.md, section 84):
//
//   POST …/functions/v1/mcp                                     MCP, Streamable HTTP, stateless, spec 2025-11-25
//   GET  …/functions/v1/mcp/.well-known/oauth-protected-resource  where to sign in (RFC 9728)
//
//   - the login is Supabase Auth's OAuth 2.1 server: this function keeps no password and no refresh
//     token. Every request: the token is checked with Supabase (signature, expiry, session), its aud
//     and iss here, and it must carry `client_id`, so an ordinary browser session token is not taken;
//   - every read goes with that person's JWT, so row level security answers what their screens answer,
//     through the same tools and the same walls as "שאלו את המערכת" (../ask/tools.js, imported, never
//     copied): no phone, email, address, notes, vault, logins, payroll; money only for sees_income()
//     (the owners and the managers, 4.11.2026; sees_money(), the owners', before its migration);
//   - who: the owners, Lior, Ofir and Irit (since 17.11.2026) (mayUseMcp in app/mcp-logic.js) AND switched on in public.mcp_access
//     (public.mcp_allowed()), asked on every request, so switching someone off works at once. Anything
//     unclear is a no; the answer holds a short code and never a database's words;
//   - prepare_contract_draft writes nothing and sends nothing (app/mcp-draft.js);
//   - the owners only (public.my_person() null; 9.11.2026, docs/ops.md, section 116): the write tools of
//     ./write-tools.js, with the owner's own token through the database's gate, each with a dry run first.
//     Lior and Ofir neither see nor run them;
//   - create_contract (23.11.2026, docs/ops.md, section 149): whoever builds contracts (canBuildQuote: the
//     owners, Irit, Lior, Ofir) creates a contract with the client's details typed in the chat, through
//     create-quote alone (./write-tools.js), with a dry run first;
//   - the management table (30.12.2026, docs/ops.md, section 164): the owners and the managers who connect
//     (Ofir, Irit, Lior; mayProcess) read it and write marks, scan data, proposals and complaints
//     (./process-tools.js), with their own token through the database's gate;
//   - public.mcp_usage keeps who, which tool, ok or a short code, and when. Never the arguments,
//     never the answers. The log gets short codes only.
import { TOOLS, runTool, guardDb } from '../ask/tools.js';
import { SYSTEM, makeLimiter } from '../ask/handler.js';
import { PEOPLE, scopeOf } from '../_shared/app/protocol.js';
import { serviceAccountOf, makeDrive, folderIdOf } from '../_shared/drive.js';
import { canBuildQuote } from '../_shared/app/manager-rules.js';
import { mayUseMcp } from '../_shared/app/mcp-logic.js';
import { MONEY_RPC, MONEY_RPC_BEFORE } from '../_shared/app/ask-logic.js';
import { DRAFT_TOOL, DRAFT_SCHEMA, DRAFT_ERRORS, draftDescription, draftAnswer } from '../_shared/app/mcp-draft.js';
import { MCP_PROCESS_TOOLS, PROCESS_NAMES, runProcess, guardProcess, mayProcess } from './process-tools.js';
// The management table's tools are the new system's: offered once it is open to all
// (app/new-system.js; docs/ops.md, section 167). deps.newSystem decides in the tests.
import { NEW_FOR_ALL } from '../_shared/app/new-system.js';
import { MCP_WRITE_TOOLS, WRITE_NAMES, runWrite, guardWrite, mayWrite, CONTRACT_TOOL, MCP_CONTRACT_TOOL, SIDE_DOC_TOOL, MCP_SIDE_DOC_TOOL, EDIT_CONTRACT_TOOL, MCP_EDIT_CONTRACT_TOOL, GANTT_NAMES, MCP_GANTT_TOOLS, ILAI_TOOL_NAMES } from './write-tools.js';
// The content Gantt's tools (3.12.2026, docs/ops.md, section 156): whoever edits the Gantt in the app
// (the owners, Ilai, Irit, Ofir, Lior: public.can_edit_gantt()); Ilai also marks his own protocol
// items and closes his own tasks (the write tools limit him by ctx.person).
const GANTT_PEOPLE = ['ilai', 'irit', 'ofir', 'lior'];
const editsGantt = (viewer, owner) => owner || GANTT_PEOPLE.includes(viewer.me);
// Ilai's copies of the two owner tools: the same tools, said to him.
const ILAI_TOOLS = MCP_WRITE_TOOLS.filter((t) => ILAI_TOOL_NAMES.has(t.name)).map((t) => ({
  ...t, description: t.description.replace('Owner only. ', '').replace(/the owner/g, 'the person') + ' Only the person own protocol items and own tasks.',
}));

export const LATEST_VERSION = '2025-11-25';
export const VERSIONS = [LATEST_VERSION, '2025-06-18', '2025-03-26'];
export const SERVER_VERSION = '1.0.0';
export const RATE_PER_MINUTE = 60;
export const BODY_MAX = 256 * 1024;
export const METADATA_PATH = '/.well-known/oauth-protected-resource';
// What this function asks the database as the person, besides the tools' tables (TABLES in ../ask/tools.js).
// public.mcp_request_gate() lets a connected app's token ask these and nothing else; tests/sql/mcp-gate.test.mjs
// holds the two lists equal.
export const GATE_RPCS = ['is_office', 'my_person', 'mcp_allowed', MONEY_RPC];
// Asked only when the gate or the database does not have sees_income() yet (before the migration).
export const GATE_FALLBACK_RPC = MONEY_RPC_BEFORE;
export const GATE_HEADER = 'x-mcp-gate';

// JSON-RPC's own codes, and two of ours for "who".
export const E = { PARSE: -32700, INVALID: -32600, NO_METHOD: -32601, PARAMS: -32602, INTERNAL: -32603, AUTH: -32001, REFUSED: -32003, LIMIT: -32029 };
export const WRITE_REFUSED = 'שינויים במערכת מתוך Claude פתוחים לבעלים בלבד. אפשר לקרוא ולהכין טיוטת חוזה.';
export const REFUSED_WORDS = 'החיבור למערכת של אסטרטג לא פתוח לחשבון הזה. אפשר לבקש מהבעלים להפעיל אותו.';

// Claude's sites and the office's own. No Origin at all (a server, Claude Code) is fine: the token decides.
export function allowedOrigin(origin) {
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' || u.origin !== origin) return false;
    return u.hostname === 'app.astrateg.tech' || ['claude.ai', 'claude.com'].some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch { return false; }
}
function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Expose-Headers': 'www-authenticate, mcp-protocol-version',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    ...(origin && allowedOrigin(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  };
}

// What the office is and how to answer, from ask's own lines (kept in one place).
const FROM_ASK = /^(You answer questions|Answer in Hebrew|Passwords and|When the tools hold no money|When several clients|Words:)/;
export const INSTRUCTIONS = [
  ...SYSTEM.split('\n').filter((line) => FROM_ASK.test(line)),
  'The tools read the system with the rights of the person connected: what they cannot see is simply missing.',
  'A client content Gantt (when those tools are listed): "build me a Gantt for X" is gantt_build (the template), then gantt_add_rows for the videos and graphics the person describes, then gantt_pull_drive for the Drive links; always end with the gantt_link the tool gave.',
  `A closed deal: when the person wants the contract, use ${CONTRACT_TOOL.name}: set the package choices from the deal, take the client's details from what the person wrote (ask for the name or the business and the company id when missing), show the preview, and create it only after a yes. ${DRAFT_TOOL} only when the person asks for a draft to finish on the builder; then give its link inside a code block, whole, so it is not cut.`,
  `An addendum ("נספח") or an agreement ending the engagement ("הסכם סיום") for an existing client: ${SIDE_DOC_TOOL.name}; write its words yourself from what the person says.`,
  `Changing a sent, unsigned contract ("תערוך לי את החוזה"): ${EDIT_CONTRACT_TOOL.name}, same link; never a signed one.`,
  'Tools that change the system: call each first with dry_run: true, show the person the Hebrew preview as it is, and call again with dry_run: false only after they say yes to it. Never ask for or pass on phones, emails or ids, except the client\'s own details for create_contract.',
].join('\n');

// The tools as MCP lists them: ask's own, as they are, and the draft.
export const MCP_READ_TOOLS = TOOLS.map((t) => ({
  name: t.name, description: t.description, inputSchema: t.input_schema, annotations: { readOnlyHint: true },
}));
const draftTool = () => ({ name: DRAFT_TOOL, description: draftDescription(), inputSchema: DRAFT_SCHEMA, annotations: { readOnlyHint: true } });
const READ_NAMES = new Set(TOOLS.map((t) => t.name));

const hasFields = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// The token's claims, for reading. Whether it is genuine is Supabase's answer (getUser), asked after.
export function claimsOf(token) {
  const part = String(token).split('.')[1];
  if (!part) return null;
  try {
    const bin = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return hasFields(claims) ? claims : null;
  } catch { return null; }
}
const hasAud = (aud) => aud === 'authenticated' || (Array.isArray(aud) && aud.includes('authenticated'));
// The checks on what the token says of itself. `client_id` is what only a token of the OAuth server has.
export function claimsProblem(claims, { issuer, at }) {
  if (!claims) return 'bad_token';
  if (typeof claims.client_id !== 'string' || !claims.client_id) return 'not_oauth';
  if (!hasAud(claims.aud)) return 'bad_audience';
  if (claims.iss !== issuer) return 'bad_issuer';
  if (claims.role !== 'authenticated') return 'bad_role';
  if (!Number.isFinite(claims.exp) || claims.exp * 1000 <= at) return 'expired';
  if (typeof claims.sub !== 'string' || !claims.sub) return 'bad_token';
  return null;
}

// deps: { env(name), serviceKey(), createClient(url, key, opts?), now(), log(message), fetch }
// The management table's line of the instructions (with its tools, above).
export const PROCESS_INSTRUCTION = 'Management table tools: clients by id; each write has an update_id.';

export function makeHandler(deps) {
  const processOn = deps.newSystem ?? NEW_FOR_ALL;
  const now = deps.now || (() => Date.now());
  const log = deps.log || (() => {});
  const allow = makeLimiter(RATE_PER_MINUTE);
  let admin = null;
  let gateKey = null;
  const adminClient = () => {
    admin ||= deps.createClient(deps.env('SUPABASE_URL'), deps.serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
    return admin;
  };
  // The key that opens the database's gate (public.mcp_request_gate()) for this function alone: a token
  // held anywhere else, without it, is refused at the REST API. Read once with the service key; never
  // logged and never sent back.
  async function gateKeyOf() {
    if (gateKey) return gateKey;
    const { data, error } = await adminClient().rpc('mcp_gate_key');
    if (error || typeof data !== 'string' || !data) throw new Error('no gate key');
    gateKey = data;
    return gateKey;
  }

  const baseUrl = () => String(deps.env('SUPABASE_URL') || '').replace(/\/+$/, '');
  const resourceUrl = () => `${baseUrl()}/functions/v1/mcp`;
  const issuer = () => `${baseUrl()}/auth/v1`;

  // Who, which tool, ok or a short code, when. Nothing else, and a failure here fails nothing.
  async function keepUsage(email, tool, code) {
    try {
      const { error } = await adminClient().from('mcp_usage').insert({ email: String(email || '').toLowerCase().slice(0, 200), tool, code, at: new Date(now()).toISOString() });
      if (error) log(`mcp: usage not kept (${String(error.code || 'error').slice(0, 20)})`);
    } catch (err) {
      log(`mcp: usage not kept (${err?.name || 'error'})`);
    }
  }

  return async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    const origin = req.headers.get('origin');
    const CORS = corsHeaders(origin);
    const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...headers } });
    const rpcError = (status, id, code, message, data, headers) => json(status, { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } }, headers);
    const rpcResult = (id, result) => json(200, { jsonrpc: '2.0', id, result });
    const noBody = (status, headers = {}) => new Response(null, { status, headers: { ...CORS, ...headers } });

    // ── Where to sign in: public, and nothing secret in it ──
    if (path.endsWith(`/mcp${METADATA_PATH}`) || path.endsWith(`/mcp${METADATA_PATH}/`)) {
      const open = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, accept, mcp-protocol-version' };
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: open });
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { ...open, Allow: 'GET, OPTIONS' } });
      return new Response(req.method === 'HEAD' ? null : JSON.stringify({
        resource: resourceUrl(),
        authorization_servers: [issuer()],
        bearer_methods_supported: ['header'],
        resource_name: 'Astrateg',
      }), { status: 200, headers: { ...open, 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' } });
    }
    if (!/\/mcp\/?$/.test(path)) return rpcError(404, null, E.INVALID, 'not found');

    // ── The transport ──
    if (origin && !allowedOrigin(origin)) return rpcError(403, null, E.INVALID, 'origin not allowed');
    if (req.method === 'OPTIONS') return noBody(204);
    if (req.method !== 'POST') return noBody(405, { Allow: 'POST, OPTIONS' });

    // ── Who: the token, before anything is read ──
    const challenge = (error) => ({ 'WWW-Authenticate': `Bearer ${error ? `error="${error}", ` : ''}resource_metadata="${resourceUrl()}${METADATA_PATH}"` });
    const bearer = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('authorization') || '');
    if (!bearer) return rpcError(401, null, E.AUTH, 'sign in required', null, challenge());
    const token = bearer[1];
    const claims = claimsOf(token);
    const problem = claimsProblem(claims, { issuer: issuer(), at: now() });
    if (problem) return rpcError(401, null, E.AUTH, 'invalid token', { code: problem === 'not_oauth' ? 'not_oauth' : 'invalid_token' }, challenge('invalid_token'));
    let userClient;
    let user = null;
    try {
      userClient = deps.createClient(deps.env('SUPABASE_URL'), deps.env('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: `Bearer ${token}`, [GATE_HEADER]: await gateKeyOf() } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await userClient.auth.getUser(token);
      if (!error) user = data?.user ?? null;
    } catch {
      log('mcp: the token check failed');
      return rpcError(503, null, E.INTERNAL, 'unavailable', { code: 'unavailable' });
    }
    if (!user || user.id !== claims.sub) return rpcError(401, null, E.AUTH, 'invalid token', { code: 'invalid_token' }, challenge('invalid_token'));

    // ── The message ──
    let raw;
    try { raw = await req.text(); } catch { return rpcError(400, null, E.PARSE, 'parse error'); }
    if (raw.length > BODY_MAX) return rpcError(413, null, E.INVALID, 'request too large');
    let msg;
    try { msg = JSON.parse(raw); } catch { return rpcError(400, null, E.PARSE, 'parse error'); }
    if (Array.isArray(msg)) return rpcError(400, null, E.INVALID, 'batches are not supported');
    if (!hasFields(msg) || msg.jsonrpc !== '2.0') return rpcError(400, null, E.INVALID, 'invalid request');
    const hasId = 'id' in msg;
    if (hasId && typeof msg.id !== 'string' && !Number.isFinite(msg.id)) return rpcError(400, null, E.INVALID, 'invalid request');
    if (msg.method === undefined && hasId && ('result' in msg || 'error' in msg)) return noBody(202); // an answer of the client: nothing was asked
    if (typeof msg.method !== 'string' || !msg.method) return rpcError(400, hasId ? msg.id : null, E.INVALID, 'invalid request');
    const id = hasId ? msg.id : null;
    const version = req.headers.get('mcp-protocol-version');
    if (version && !VERSIONS.includes(version)) return rpcError(400, id, E.INVALID, 'unsupported protocol version', { supported: VERSIONS });

    // What goes into mcp_usage as the tool: a name of ours, never words the caller made up.
    const isCall = hasId && msg.method === 'tools/call';
    const asked = isCall && hasFields(msg.params) ? msg.params.name : null;
    const toolName = asked === DRAFT_TOOL || asked === CONTRACT_TOOL.name || asked === SIDE_DOC_TOOL.name || asked === EDIT_CONTRACT_TOOL.name || READ_NAMES.has(asked) || WRITE_NAMES.has(asked) || GANTT_NAMES.has(asked) || (processOn && PROCESS_NAMES.has(asked)) || asked === 'drive_folders' ? asked : 'unknown';

    // A light limit for each person, before the database is asked anything.
    if (hasId && !allow(user.id, now())) {
      if (isCall) await keepUsage(user.email, toolName, 'rate_limited');
      return rpcError(429, id, E.LIMIT, 'too many requests', { code: 'rate_limited' }, { 'Retry-After': '60' });
    }

    // ── Who: the database decides, on every request ──
    let office; let person; let on; let money;
    try {
      [office, person, on, money] = await Promise.all(GATE_RPCS.map((fn) => userClient.rpc(fn)));
    } catch {
      log('mcp: who could not be asked');
      return rpcError(503, id, E.INTERNAL, 'unavailable', { code: 'unavailable' });
    }
    if (office.error || person.error || on.error) {
      log(`mcp: who could not be read (${String((office.error || person.error || on.error).code || 'error').slice(0, 20)})`);
      return rpcError(503, id, E.INTERNAL, 'unavailable', { code: 'unavailable' });
    }
    const me = person.data ?? null;
    if (!mayUseMcp({ office: office.data, person: me }) || on.data !== true) {
      if (isCall) await keepUsage(user.email, toolName, 'not_allowed');
      return rpcError(403, id, E.REFUSED, REFUSED_WORDS, { code: 'not_allowed' });
    }
    if (money.error) money = await userClient.rpc(GATE_FALLBACK_RPC).catch(() => ({ error: true }));
    const seesMoney = !money.error && money.data === true;
    const viewer = { me: me && PEOPLE[me] ? me : null, scope: scopeOf(me), error: null };
    const owner = mayWrite({ office: office.data, person: me });

    if (!hasId) return noBody(202); // a notification

    // ── The methods ──
    switch (msg.method) {
      case 'initialize': {
        if (!hasFields(msg.params)) return rpcError(200, id, E.PARAMS, 'invalid params');
        const wanted = msg.params.protocolVersion;
        return rpcResult(id, {
          protocolVersion: VERSIONS.includes(wanted) ? wanted : LATEST_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'astrateg', title: 'Astrateg', version: SERVER_VERSION },
          instructions: processOn ? `${INSTRUCTIONS}\n${PROCESS_INSTRUCTION}` : INSTRUCTIONS,
        });
      }
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list':
        return rpcResult(id, { tools: [...MCP_READ_TOOLS, ...(canBuildQuote(viewer) ? [draftTool(), MCP_CONTRACT_TOOL, MCP_EDIT_CONTRACT_TOOL, MCP_SIDE_DOC_TOOL] : []), ...(owner ? [...MCP_WRITE_TOOLS, FOLDERS_TOOL] : viewer.me === 'ilai' ? ILAI_TOOLS : []), ...(editsGantt(viewer, owner) ? MCP_GANTT_TOOLS : []), ...(processOn && mayProcess({ owner, me: viewer.me }) ? MCP_PROCESS_TOOLS : [])] });
      case 'tools/call': {
        const args = hasFields(msg.params) ? msg.params.arguments ?? {} : null;
        if (!hasFields(msg.params) || typeof asked !== 'string' || !hasFields(args)) {
          await keepUsage(user.email, toolName, 'bad_params');
          return rpcError(200, id, E.PARAMS, 'invalid params');
        }
        if (toolName === 'unknown') {
          await keepUsage(user.email, 'unknown', 'unknown_tool');
          return rpcError(200, id, E.PARAMS, 'unknown tool');
        }
        // Who may run a writing tool: the owners all; whoever builds contracts create_contract; the
        // Gantt's editors the Gantt's tools; Ilai his two (as himself: ctx.person).
        const ilaiOwn = !owner && viewer.me === 'ilai' && ILAI_TOOL_NAMES.has(toolName);
        const mayRun = toolName === CONTRACT_TOOL.name || toolName === SIDE_DOC_TOOL.name || toolName === EDIT_CONTRACT_TOOL.name ? canBuildQuote(viewer) : GANTT_NAMES.has(toolName) ? editsGantt(viewer, owner) : owner || ilaiOwn;
        const out = PROCESS_NAMES.has(toolName)
          ? await callProcess({ userClient, owner, viewer, now }, toolName, args)
          : WRITE_NAMES.has(toolName) || GANTT_NAMES.has(toolName) || toolName === CONTRACT_TOOL.name || toolName === SIDE_DOC_TOOL.name || toolName === EDIT_CONTRACT_TOOL.name
          ? await callWrite({ userClient, owner: mayRun, person: owner ? null : viewer.me, token, gateKey: await gateKeyOf(), deps, now, baseUrl: baseUrl() }, toolName, args)
          : toolName === DRAFT_TOOL
            ? callDraft(viewer, args)
            : toolName === FOLDERS_TOOL.name || (toolName === 'drive_files' && owner && folderIdOf(args?.client) && /drive.google.com/.test(String(args?.client)))
              // A connected Claude keeps the tool list it first saw: an owner may also pass the folder's link as drive_files' "client".
              ? await callFolders({ owner, deps }, { folder: toolName === 'drive_files' ? args.client : args.folder })
            : await callRead({ userClient, viewer, seesMoney, deps, now }, toolName, args);
        await keepUsage(user.email, toolName, out.code);
        return rpcResult(id, { content: [{ type: 'text', text: out.text }], ...(out.isError ? { isError: true } : {}) });
      }
      default:
        return rpcError(200, id, E.NO_METHOD, 'method not found');
    }
  };
}

// The read tools: ask's own, with ask's own walls. { text, isError, code } (the code for mcp_usage).
async function callRead({ userClient, viewer, seesMoney, deps, now }, name, args) {
  const sa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
  const ctx = {
    viewer,
    db: guardDb(userClient),
    seesMoney,
    drive: sa ? makeDrive(sa, { fetch: deps.fetch || globalThis.fetch }) : null,
    now: () => new Date(now()),
  };
  const r = await runTool(ctx, name, args);
  return { text: r.content, isError: !!r.isError, code: r.isError ? 'tool_error' : 'ok' };
}

// The owner's write tools (./write-tools.js), and create_contract for whoever builds contracts (`owner` is
// then canBuildQuote, as the caller passes it): with the person's own client (the gate's key on it), the
// database deciding the rest. The contract goes to create-quote, the builder's own function, with the
// same token and the key (that function takes a connected app's token only so: an owner's, via this one).
async function callWrite({ userClient, owner, person = null, token, gateKey, deps, now, baseUrl }, name, args) {
  if (!owner) return { text: JSON.stringify({ error: WRITE_REFUSED, code: 'not_allowed' }), isError: true, code: 'not_allowed' };
  const createQuote = async (body) => {
    try {
      const res = await (deps.fetch || globalThis.fetch)(`${baseUrl}/functions/v1/create-quote`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: deps.env('SUPABASE_ANON_KEY'), [GATE_HEADER]: gateKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      // A refusal's own words (create-quote's editRefusal: { error, reason }), never the database's.
      return { ok: res.ok, status: res.status, data: res.ok ? data : null, error: res.ok ? null : { reason: typeof data?.reason === 'string' ? data.reason : null } };
    } catch {
      return { ok: false, status: 0, data: null };
    }
  };
  // The Drive (read-only, names only): "כל הסרטונים הועלו לדרייב" is marked only when the folder has them.
  const sa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
  const drive = sa ? makeDrive(sa, { fetch: deps.fetch || globalThis.fetch }) : null;
  return runWrite({ db: guardWrite(userClient), now: () => new Date(now()), createQuote, drive, person }, name, args);
}

// The management table (./process-tools.js): the owners and the managers who connect, as themselves.
async function callProcess({ userClient, owner, viewer, now }, name, args) {
  if (!mayProcess({ owner, me: viewer.me })) return { text: JSON.stringify({ error: 'טבלת הניהול מתוך Claude פתוחה לבעלים ולמנהלים.', code: 'not_allowed' }), isError: true, code: 'not_allowed' };
  return runProcess({ db: guardProcess(userClient), now: () => new Date(now()), person: owner ? null : viewer.me }, name, args);
}

// The owners only (11.11.2026): the folders inside one Drive folder (names and links), so the
// clients' folders can be matched to their cards. Read-only, the robot's metadata scope.
export const FOLDERS_TOOL = {
  name: 'drive_folders',
  description: 'The owners only: the subfolders directly inside one Google Drive folder (name and link), e.g. the main clients folder, to find the folder of each client. Read-only.',
  inputSchema: { type: 'object', properties: { folder: { type: 'string', description: 'The Drive folder link.' } }, required: ['folder'], additionalProperties: false },
};
async function callFolders({ owner, deps }, args) {
  const fail = (error, code) => ({ text: JSON.stringify({ error, code }), isError: true, code });
  if (!owner) return fail('רק הבעלים.', 'not_allowed');
  const id = folderIdOf(args?.folder);
  if (!id) return fail('זה לא קישור לתיקייה בדרייב.', 'bad_folder');
  const sa = serviceAccountOf(deps.env('GOOGLE_DRIVE_SERVICE_ACCOUNT'));
  if (!sa) return fail('הדרייב עוד לא מחובר.', 'drive_off');
  try {
    const { files, truncated } = await makeDrive(sa, { fetch: deps.fetch || globalThis.fetch }).list(id, { maxDepth: 0, maxFiles: 2000 });
    const folders = files.filter((f) => f.mimeType === 'application/vnd.google-apps.folder').map((f) => ({ name: f.name, link: f.link }));
    return { text: JSON.stringify({ count: folders.length, folders, partial: truncated || undefined }), isError: false, code: 'ok' };
  } catch (e) {
    const code = String(e?.code || 'error');
    if (code === 'no_access') return fail(`אין גישה לתיקייה. צריך לשתף אותה (צפייה) עם ${sa.email}.`, 'no_access');
    return fail('הדרייב לא ענה כרגע. נסו שוב.', code.slice(0, 20));
  }
}

// The draft: for whoever builds a contract. It touches no database and sends nothing.
function callDraft(viewer, args) {
  if (!canBuildQuote(viewer)) return { text: JSON.stringify({ error: 'הכנת חוזה פתוחה למי שבונה חוזים במחולל.', code: 'not_allowed' }), isError: true, code: 'not_allowed' };
  const out = draftAnswer(args);
  if (out.error) {
    return {
      text: JSON.stringify({ error: DRAFT_ERRORS[out.error] || DRAFT_ERRORS.bad_input, code: out.error, fields: out.fields, details: out.details }),
      isError: true,
      code: String(out.error).slice(0, 32),
    };
  }
  return { text: JSON.stringify(out), isError: false, code: 'ok' };
}
