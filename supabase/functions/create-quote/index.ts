// Creates a shareable quote. The price is recomputed here from the same
// pricing engine the builder uses, so the client link never trusts totals
// sent from the browser. ../_shared/app/ is a generated copy of app/
// (node scripts/sync-functions.mjs), deployed together with this file.
//
// Custom contracts, 6.10.2026 (docs/ops.md, section 30): a selection with `custom`
// (anything that differs from the built-in rules) is validated strictly and its totals
// are computed here. Since 29.10.2026 (the owner: "להוריד את חוזה חריג באישור מנהל";
// docs/ops.md, section 79) no contract waits for a manager: the database stores it as a
// regular quote with what differs from the package (exceptions) as information, and the
// token comes back at once. `revise: <quote id>` stores a new version of a quote that was sent and
// is not signed yet, on the same link (public.quote_edit, the owner 8-9.12.2026; docs/ops.md, section
// 160): the caller must read that quote (its own row-level security), `reviseHash` (the hash the editor
// opened) refuses it when it changed in between, and a signed or cancelled one is refused (editRefusal).
// A contract of the old manager's approval (before 29.10.2026) is corrected the same way.
//
// Who may call: the office only (public.is_office()), for every kind of quote, and
// only from the office's own site (./http.js; security audit of 6.10.2026, ops.md 36).
// The package's monthly price and its shown name (selection.custom.price, .packageName; the
// builder's "שינויים להצעה הזו", 9.11.2026, docs/ops.md section 123): the managers only
// (public.can_edit_quotes(): the managers and Amit; editsQuote and callerMayEditQuote in ./http.js).
//
// "הכנת חוזה עם AI" (25.10.2026, docs/ops.md, section 68): `aiRun: <run id>` from the contract-ai
// function marks a new contract "הוכן ע״י AI". The run must be the caller's own, successful, from
// the last 24 hours and not used yet (aiRunProblem; the database checks it again); otherwise the
// contract is created all the same, as one filled by hand (no tag).
//
// The owner's "send_contract" from Claude (9.11.2026, docs/ops.md, section 116): the mcp function calls
// here with the owner's OAuth token and the gate's key that only it holds (mcpGateOf), passed on to the
// database, whose gate (public.mcp_request_gate()) checks it on every call of the person's client: a wrong
// key and is_office is refused there. Then only an owner, or since 23.11.2026 anyone who builds contracts (create_contract, section 149), switched on (mcpCallerMayCreate). A
// connected app's token with no key is refused here, as before.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { validateSelection, buildQuoteModel, normalizeSelection, exceptionOf } from '../_shared/app/pricing.js';
import { isOAuthToken } from '../_shared/oauth-token.js';
import { corsHeaders, callerIsOffice, aiRunProblem, mcpGateOf, mcpCallerMayCreate, MCP_GATE_HEADER, editsQuote, callerMayEditQuote, editRefusal } from './http.js';

// The new secret key when the project has one, else the legacy service-role key (as the other
// functions do; the owner, 21.10.2026: with the legacy key the insert failed, "הפעולה לא הושלמה").
function serviceKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (keys?.default) return keys.default;
  } catch { /* not set */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMITS = { name: 120, company: 120, companyId: 20, address: 200, phone: 40, email: 160, notes: 2000 };

// A price offer may go without the client's details (the owner, 29.10.2026); an agreement needs the
// name, and since 31.10.2026 the company number (the address is optional since 3.11.2026).
function cleanClient(raw: Record<string, unknown> = {}, agreement = true) {
  const out: Record<string, string> = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const value = typeof raw[key] === 'string' ? (raw[key] as string).trim() : '';
    if (value.length > max) throw new Error(`${key} too long`);
    out[key] = value;
  }
  // The business name is enough (the owner, 18.11.2026): the name or the business.
  if (!out.name && !out.company && agreement) throw new Error('client name required');
  if (!out.companyId && agreement) throw new Error('client company id required');
  if (out.companyId && !/^[0-9][0-9-]{3,18}$/.test(out.companyId)) throw new Error('invalid company id');
  return out;
}

function cleanSelection(raw: any) {
  const sel = {
    docType: raw?.docType,
    tier: raw?.tier,
    influencer: raw?.influencer,
    paid: Array.isArray(raw?.paid) ? [...raw.paid] : raw?.paid,
    free: {
      graphics: raw?.free?.graphics,
      simeonStories: raw?.free?.simeonStories,
      simeonJoin: raw?.free?.simeonJoin,
      extraCh14: raw?.free?.extraCh14,
    },
    discount: raw?.discount ?? 0,
  } as Record<string, unknown>;
  // Passed as sent, so that anything unknown in it is refused by the engine.
  if (raw?.custom !== undefined && raw?.custom !== null) sel.custom = raw.custom;
  validateSelection(sel);
  // Whatever equals the built-in rule is dropped: no deviation, a regular quote.
  return normalizeSelection(sel);
}

Deno.serve(async (req) => {
  const CORS = corsHeaders(req.headers.get('origin'));
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  // A connected app's token is for the mcp function alone (docs/ops.md, section 84), which comes here
  // with the gate's key for the owner's send_contract (section 116).
  const viaMcp = isOAuthToken(req.headers.get('authorization'))
    ? mcpGateOf(req.headers.get(MCP_GATE_HEADER))
    : null;
  if (!viaMcp) {
    if (isOAuthToken(req.headers.get('authorization'))) return json(403, { error: 'not_allowed' });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader, ...(viaMcp ? { [MCP_GATE_HEADER]: viaMcp } : {}) } },
  });

  const { data: userData } = await userClient.auth.getUser();
  const user = userData?.user;
  if (!user) return json(401, { error: 'not signed in' });

  // The message keeps the words "not staff": the builder turns them into Hebrew
  // (explainError in app/supa.js), also in a page published before this change.
  if (!(await callerIsOffice((fn: string) => userClient.rpc(fn)))) return json(403, { error: 'not staff: quotes are prepared by the office' });
  if (viaMcp && !(await mcpCallerMayCreate((fn: string) => userClient.rpc(fn)))) return json(403, { error: 'not_allowed' });

  let selection, client, revise: string | null = null, reviseHash: string | null = null, aiRun: string | null = null;
  try {
    const body = await req.json();
    selection = cleanSelection(body.selection);
    client = cleanClient(body.client, selection?.docType !== 'quote');
    if (body.revise !== undefined && body.revise !== null) {
      if (typeof body.revise !== 'string' || !UUID.test(body.revise)) throw new Error('invalid quote id');
      revise = body.revise;
      if (body.reviseHash !== undefined && body.reviseHash !== null) {
        if (typeof body.reviseHash !== 'string' || !/^[0-9a-f]{64}$/.test(body.reviseHash)) throw new Error('invalid quote hash');
        reviseHash = body.reviseHash;
      }
    }
    if (body.aiRun !== undefined && body.aiRun !== null) {
      if (typeof body.aiRun !== 'string' || !UUID.test(body.aiRun)) throw new Error('invalid ai run');
      if (!revise) aiRun = body.aiRun;
    }
  } catch (e) {
    return json(400, { error: String((e as Error).message ?? e) });
  }
  // The package's price or name changed for this quote: the managers only (http.js, 9.11.2026).
  if (editsQuote(selection) && !(await callerMayEditQuote((fn: string) => userClient.rpc(fn)))) {
    return json(403, { error: 'not allowed: only the managers change the price or the package name' });
  }

  const exceptions = exceptionOf(selection);

  const model = buildQuoteModel(selection, client);
  const admin = createClient(url, serviceKey());
  if (revise) {
    // Only a quote the caller reads (the quotes' own policies), as on "הצעות שנשלחו".
    const { data: seen } = await userClient.from('quotes').select('id').eq('id', revise).maybeSingle();
    if (!seen) return json(409, { error: 'this contract can no longer be changed', reason: 'gone' });
    const { data: revised, error: reviseError } = await admin.rpc('quote_edit', {
      p_id: revise, p_model: model, p_client_name: client.name || client.company,
      p_monthly_gross: model.totals.monthlyGross, p_term_gross: model.totals.termGross,
      p_exceptions: exceptions, p_by_email: user.email, p_expected_hash: reviseHash,
    });
    if (reviseError) {
      const refused = editRefusal(reviseError.message);
      return refused ? json(409, refused) : json(500, { error: 'could not save quote', code: reviseError.code ?? null });
    }
    // { id, number, created_at, approval, version, token, doc_hash, expires_at }
    return json(200, revised);
  }
  if (aiRun) {
    const [{ data: run }, { count: usedBy }] = await Promise.all([
      admin.from('contract_ai_runs').select('id, user_id, status, created_at').eq('id', aiRun).maybeSingle(),
      admin.from('quotes').select('id', { count: 'exact', head: true }).eq('ai_run_id', aiRun),
    ]);
    // Not good any more (older than 24 hours, used, not the caller's): a contract by hand.
    if (aiRunProblem(run, user.id, usedBy ?? 0)) aiRun = null;
  }
  const { data, error } = await admin
    .from('quotes')
    .insert({
      model,
      client_name: client.name || client.company,
      monthly_gross_agorot: model.totals.monthlyGross,
      term_gross_agorot: model.totals.termGross,
      created_by: user.id,
      created_by_email: user.email,
      ...(exceptions.length ? { exceptions } : {}),
      ...(aiRun ? { prepared_by: 'ai', ai_run_id: aiRun } : {}),
    })
    .select(exceptions.length || aiRun ? 'id, token, number, created_at, approval, prepared_by' : 'id, token, number, created_at')
    .single();

  // The database's own code and words go back to the office (the caller passed is_office above), so a
  // failure can be read instead of guessed (21.10.2026). Never the model or the client's details.
  if (error) {
    // The same run sent twice at once: the database keeps one contract per run.
    if (aiRun && error.code === '23505') return json(409, { error: 'ai run used' });
    return json(500, { error: 'could not save quote', code: error.code ?? null, detail: String(error.message ?? '').slice(0, 300) });
  }
  if (!exceptions.length && !aiRun) return json(200, data);
  const row = data as unknown as { id: string; token: string; number: string; created_at: string; approval: string; prepared_by: string | null };
  // Before the migration of 29.10.2026 the database may still hold it for a manager: no link yet.
  if (row.approval === 'pending') return json(200, { id: row.id, number: row.number, created_at: row.created_at, approval: row.approval });
  // The link at once, as a regular quote.
  return json(200, { id: row.id, token: row.token, number: row.number, created_at: row.created_at, approval: row.approval, prepared_by: row.prepared_by });
});
