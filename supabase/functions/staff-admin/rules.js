// The rules of the staff-admin function (team.html → "צוות וכניסות"), kept free of
// Deno APIs so node can test them (tests/staff-admin.test.mjs) and the function can
// import them. Who may do what:
//  - The owner (staff.person is null): everything.
//  - Irit, Lior and Ofir (TEAM_MANAGERS): the list of the team, read-only. Since 4.11.2026
//    (the owner's decision; docs/ops.md, section 96) every action is the owner's alone: adding
//    or changing a staff row, the vault flag, removing a row, a sign-in link (whoever opens it
//    first chooses that account's password) and a WhatsApp number. Until then Irit and Lior
//    added rows for people outside the office, made their links and set the numbers; the
//    manager branches below stay as a second fence and refuse the same.
//  - The owner's row keeps no number (no handoff goes there). Only an Israeli mobile number is
//    kept, as 972XXXXXXXXX.

// Keep in step with TEAM_PEOPLE in app/protocol.js and TEAM_MANAGERS in
// app/team-rules.js (the unit tests compare them). A copy, because the deployed
// function cannot import files from outside its folder.
export const PERSONS = ['irit', 'lior', 'ofir', 'ilai', 'nirel', 'nadia', 'yariv', 'anna', 'eli', 'amit', 'shiel', 'stav', 'amos', 'tal', 'gal', 'omer'];
export const TEAM_MANAGERS = ['irit', 'lior', 'ofir'];
// The office accounts: they see every client, the quotes and the office screens
// (public.is_office() in the database; SCOPE 'office' and Ilai in app/protocol.js).
// Keep in step with OFFICE_PERSONS in app/team-rules.js (the unit tests compare them).
export const OFFICE_PERSONS = ['irit', 'lior', 'ofir', 'ilai', 'amit', 'shiel', 'nadia', 'anna', 'omer']; // Omer since 9.12.2026 // Amit since 15.11.2026 (sees every client, as Ilai)

// Pages a sign-in link may open. The link is only for the office's own site.
export const LINK_PAGES = ['https://adamsin155.github.io/---/clients.html', 'https://app.astrateg.tech/clients.html'];
export const SITE_ORIGINS = ['https://adamsin155.github.io', 'https://app.astrateg.tech'];

// Error codes (the page turns them into Hebrew).
export const ERR = {
  notSignedIn: 'not_signed_in',
  notAllowed: 'not_allowed',
  ownerOnly: 'owner_only',
  badRequest: 'bad_request',
  unknownAction: 'unknown_action',
  badEmail: 'bad_email',
  badPerson: 'bad_person',
  badRedirect: 'bad_redirect',
  badPhone: 'bad_phone',
  ownerNoPhone: 'owner_no_phone',
  personTaken: 'person_taken',
  emailTaken: 'email_taken',
  hasLogin: 'has_login',
  ownRole: 'own_role',
  cannotRemoveSelf: 'cannot_remove_self',
  notFound: 'not_found',
  notStaff: 'not_staff',
  tooSoon: 'too_soon',
  linkFailed: 'link_failed',
  server: 'server_error',
};

const fail = (status, error) => ({ ok: false, status, error });

// A clean, lower-case email, or null when it is not one.
export function normEmail(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v || v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return null;
  return v;
}

// An Israeli mobile number in international digits (972 and 9 digits starting
// with 5), or null when it is not one. Accepts the usual ways of writing it:
// 050-1234567, 050 123 4567, +972 50-123-4567, 972501234567, (050) 1234567.
// Keep in step with normPhone in app/team-rules.js (the unit tests compare them).
export function normPhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 32 || !/^\+?[\d\s().-]+$/.test(raw)) return null;
  let d = raw.replace(/\D/g, '');
  // An international prefix (+ or 00) must be Israel's.
  if (d.startsWith('00')) d = d.slice(2);
  if ((raw.startsWith('+') || /^\D*00/.test(raw)) && !d.startsWith('972')) return null;
  if (d.startsWith('972')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^5\d{8}$/.test(d) ? `972${d}` : null;
}

export const isOwnerRow = (row) => !!row && (row.person === null || row.person === undefined);
export const isManagerRow = (row) => isOwnerRow(row) || TEAM_MANAGERS.includes(row?.person);

// 'owner', 'manager' or null (not allowed to use the function at all).
export function roleOf(row) {
  if (!row) return null;
  if (isOwnerRow(row)) return 'owner';
  return TEAM_MANAGERS.includes(row.person) ? 'manager' : null;
}

// The Authorization header's token, or null.
export function bearer(header) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header || '').trim());
  return m ? m[1] : null;
}

// The link page to use when it is on the allowlist (exact address, no query or
// fragment); any port on localhost for local testing. Null otherwise.
export function allowedRedirect(value) {
  let u;
  try { u = new URL(String(value ?? '')); } catch { return null; }
  if (u.username || u.password || u.search || u.hash) return null;
  if (LINK_PAGES.includes(u.href)) return u.href;
  if (u.protocol === 'http:' && u.hostname === 'localhost' && u.pathname === '/clients.html') return u.href;
  return null;
}

export function allowedOrigin(origin) {
  if (!origin) return null;
  if (SITE_ORIGINS.includes(origin)) return origin;
  try {
    const u = new URL(origin);
    if (u.protocol === 'http:' && u.hostname === 'localhost' && u.origin === origin) return origin;
  } catch { /* not a URL */ }
  return null;
}

export function corsHeaders(origin, requested) {
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': /^[\w\s,-]{1,400}$/.test(requested || '') ? requested : 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
  const ok = allowedOrigin(origin);
  if (ok) headers['Access-Control-Allow-Origin'] = ok;
  return headers;
}

// Add or change a staff row. `input` is the request body: { email, person?, vault?, mode? }.
// mode 'add' (the team screen's "add an email" form) only ever creates a row: an
// email already on the list is refused, so a mistyped address never moves someone
// into another role. `personTaken` says whether another row (not this email)
// already has the requested person; `hasLogin` whether the email already has a login.
export function planUpsert({ role, callerEmail, existing, input, personTaken = false, hasLogin = false }) {
  const email = normEmail(input?.email);
  if (!email) return fail(400, ERR.badEmail);
  if (input.mode !== undefined && input.mode !== 'add') return fail(400, ERR.badRequest);
  const hasPerson = Object.prototype.hasOwnProperty.call(input, 'person');
  const person = hasPerson ? (input.person ?? null) : existing ? (existing.person ?? null) : undefined;
  if (person === undefined) return fail(400, ERR.badPerson);
  if (person !== null && !PERSONS.includes(person)) return fail(400, ERR.badPerson);
  if (input.vault !== undefined && typeof input.vault !== 'boolean') return fail(400, ERR.badRequest);
  if (input.mode === 'add' && existing) return fail(409, ERR.emailTaken);
  if (role === 'manager') return fail(403, ERR.ownerOnly);
  if (role !== 'owner') {
    if (role !== 'manager') return fail(403, ERR.notAllowed);
    if (input.vault !== undefined) return fail(403, ERR.ownerOnly);
    if (existing && isManagerRow(existing)) return fail(403, ERR.ownerOnly);
    if (isManagerRow({ person })) return fail(403, ERR.ownerOnly);
    // A login outside the staff list (a former employee, a payouts owner): once on
    // the list, a manager could make a sign-in link into it. The owner adds those.
    if (!existing && hasLogin) return fail(409, ERR.hasLogin);
    if (personTaken && (!existing || existing.person !== person)) return fail(409, ERR.personTaken);
  } else if (existing && existing.email === callerEmail && person !== (existing.person ?? null)) {
    // The owner does not change their own role here (that would lock them out).
    return fail(409, ERR.ownRole);
  }
  const vault = input.vault ?? existing?.vault ?? false;
  return { ok: true, insert: !existing, row: { email, person, vault } };
}

// Set or clear someone's WhatsApp number. `input` is { email, phone } (phone empty
// or null clears it). `target` is the staff row of that email. The owner's row
// keeps no number: no handoff goes to the owner, and every staff member can read
// the staff list, so a number there would only be exposed.
export function planPhone({ role, target, input }) {
  if (role !== 'owner' && role !== 'manager') return fail(403, ERR.notAllowed);
  if (role !== 'owner') return fail(403, ERR.ownerOnly);
  if (!target) return fail(404, ERR.notStaff);
  if (isOwnerRow(target)) return fail(role === 'owner' ? 400 : 403, role === 'owner' ? ERR.ownerNoPhone : ERR.ownerOnly);
  const v = input?.phone;
  if (v === null || v === undefined || (typeof v === 'string' && !v.trim())) return { ok: true, phone: null };
  if (typeof v !== 'string') return fail(400, ERR.badPhone);
  const phone = normPhone(v);
  if (!phone) return fail(400, ERR.badPhone);
  return { ok: true, phone };
}

export function planRemove({ role, callerEmail, existing }) {
  if (role !== 'owner') return fail(403, ERR.ownerOnly);
  if (!existing) return fail(404, ERR.notFound);
  if (existing.email === callerEmail) return fail(409, ERR.cannotRemoveSelf);
  return { ok: true };
}

// Whose sign-in link only the owner makes: the owner's, an office account's and
// any account with the vault. Whoever opens a link first chooses that account's
// password, so a manager with such a link could become that person (archive
// clients as Ofir, approve their own contract as Lior, read the vault under
// another name). The same for a first sign-in (invite) and a new password (recovery).
export const linkByOwnerOnly = (row) => isOwnerRow(row) || OFFICE_PERSONS.includes(row?.person) || !!row?.vault;

// A sign-in link only for someone on the staff list. A manager (`me`, the caller's
// staff row) gets one only for an account outside linkByOwnerOnly that is not a
// payouts owner's login (`targetIsPayoutOwner`), or for the manager's own account
// (which opens nothing the manager does not already have).
export function planLink({ role, me = null, target, redirectTo, targetIsPayoutOwner = false }) {
  if (role !== 'owner' && role !== 'manager') return fail(403, ERR.notAllowed);
  if (role !== 'owner') return fail(403, ERR.ownerOnly);
  if (!target) return fail(404, ERR.notStaff);
  if (role !== 'owner') {
    if (isOwnerRow(target) || targetIsPayoutOwner) return fail(403, ERR.ownerOnly);
    const own = !!me?.email && me.email === target.email;
    if (!own && linkByOwnerOnly(target)) return fail(403, ERR.ownerOnly);
  }
  const page = allowedRedirect(redirectTo);
  if (!page) return fail(400, ERR.badRedirect);
  return { ok: true, page };
}

// No login yet: an invite (creates the account). Otherwise: choose a new password.
export const linkTypeFor = (authUser) => (authUser ? 'recovery' : 'invite');

// The link sent by WhatsApp opens the office's page with the token's hash in the
// fragment (never sent to a server). The page spends it only when the person
// submits a password, so a link preview that fetches the address cannot use it up.
export function buildLoginLink(page, type, tokenHash) {
  return `${page}#${new URLSearchParams({ type, token_hash: tokenHash })}`;
}

// One row of the team list: the staff row with what the page needs from the auth
// user. Never tokens, never the user's metadata.
export function summarize(row, authUser = null, lastLink = null) {
  return {
    email: row.email,
    person: row.person ?? null,
    vault: !!row.vault,
    phone: row.phone ?? null,
    created_at: row.created_at ?? null,
    has_login: !!authUser,
    confirmed: !!authUser?.email_confirmed_at,
    last_sign_in_at: authUser?.last_sign_in_at ?? null,
    invited_at: authUser?.invited_at ?? null,
    last_link_at: lastLink?.at ?? null,
    last_link_by: lastLink?.by_email ?? null,
  };
}

// Supabase error → our code (rate limits have their own).
export function linkErrorCode(err) {
  const msg = String(err?.message || err || '');
  if (err?.status === 429 || /rate limit|security purposes|only request this/i.test(msg)) return ERR.tooSoon;
  return ERR.linkFailed;
}
