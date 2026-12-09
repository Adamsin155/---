// generated — edit app/ instead. Source: app/edit-sent-logic.js. Regenerate: node scripts/sync-functions.mjs
// Editing a contract or a price offer that was sent and is not signed yet, on the same link (the owner,
// 8-9.12.2026: "חוזה שנשלח ועדיין לא נחתם אפשר לערוך, והקישור נשאר אותו קישור"; docs/ops.md, section 160).
// The plain part, shared by "הצעות שנשלחו" (app/dashboard.js), the builder (app/builder.js) and the
// tests, and "edit_contract" from Claude (supabase/functions/mcp/write-tools.js, a copy in
// supabase/functions/_shared/app/). The server decides (create-quote with `revise`, public.quote_edit): a
// signed one is never edited.
import { CUSTOM_QTY, PAID_ADDONS, CUSTOM_LIMITS } from './catalog.js';
import { normalizeSelection, validateSelection, POST_KINDS } from './pricing.js';
import { checkAiText, TEXT_AI_KEYS } from './contract-text.js';
import { checkDraftInput } from './mcp-draft.js';

// Sent and not signed (and not cancelled): it can be edited. An expired one too: the edit gives it a new
// window to sign. Not one of the old system or uploaded by hand.
export const mayEditSent = (q) => !!q && !q.legacy && !q.manual && q.status === 'sent';
// The builder, opened on it (the same address as a correction of the old manager's approval).
export const editSentUrl = (q) => `index.html?revise=${encodeURIComponent(q.id)}`;

// The quote's saved choices (model.selection, as create-quote stored them) as the builder's own state:
// { ...selection, custom?, edit }. What the builder sends back (selectionToSend) makes the same document.
//   - no `custom`: a regular quote;
//   - only the price, the package's name or the influencers' name ("שינויים להצעה הזו", the managers'):
//     a regular quote with those in `edit`;
//   - anything else: "חוזה מותאם אישית" on, its discount back in the discount field, the two names in `edit`.
const EDIT_ONLY = ['price', 'packageName', 'influencerName'];
export function stateFromSelection(saved) {
  const sel = saved && typeof saved === 'object' ? JSON.parse(JSON.stringify(saved)) : {};
  const { custom, edit: _drop, ...rest } = sel;
  if (!custom || typeof custom !== 'object' || !Object.keys(custom).length) return { ...rest, edit: {} };
  const named = (c) => ({
    ...(typeof c.packageName === 'string' && c.packageName ? { name: c.packageName } : {}),
    ...(typeof c.influencerName === 'string' && c.influencerName ? { inf: c.influencerName } : {}),
  });
  if (Object.keys(custom).every((k) => EDIT_ONLY.includes(k))) {
    return { ...rest, edit: { ...(Number.isInteger(custom.price) ? { price: custom.price } : {}), ...named(custom) } };
  }
  const { discount, packageName: _n, influencerName: _i, ...own } = custom;
  return { ...rest, discount: Number.isInteger(discount) ? discount : rest.discount || 0, custom: own, edit: named(custom) };
}

// The builder's words for a refusal of create-quote (editRefusal in supabase/functions/create-quote/http.js).
export function editRefusalText(message) {
  const m = String(message ?? '');
  if (/changed since it was opened/.test(m)) return 'מישהו שמר גרסה אחרת של המסמך הזה בינתיים. לפתוח אותו שוב מ״הצעות שנשלחו״ ולערוך מחדש.';
  if (/can no longer be changed/.test(m)) return 'אי אפשר לערוך את המסמך הזה: הוא כבר נחתם או בוטל. מסמך חתום לא משנים.';
  return null;
}

// ── "edit_contract" from Claude: what changes, onto the saved choices ──
// The changes, in the words of prepare_contract_draft's fields (app/mcp-draft.js DRAFT_SCHEMA), each one
// only when it changes: a value sets it, null puts the package's own back. Lists replace the whole list
// (send all of it, with the change); `quantities` sets only the ones given; in `text` each part sent
// replaces that part (null: its regular words back).
export const EDIT_KEYS = ['months', 'monthlyPrice', 'discount', 'quantities', 'addons', 'extraLines', 'once', 'specialClauses', 'text'];
const QTY = new Map(CUSTOM_QTY.map((q) => [q.key, q]));
const PAID = PAID_ADDONS.map((a) => a.id);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// The draft's words for each part of custom.text: [AI key, stored part, stored key].
const TEXT_MAP = [
  ['title', 'cover', 'title'], ['subtitle', 'cover', 'packageName'], ['influencerLine', 'cover', 'influencer'],
  ['packageTitle', 'package', 'title'], ['packageGroups', 'package', 'groups'],
  ['detailsTitle', 'details', 'title'], ['details', 'details', 'groups'],
  ['tiles', 'tiles', null], ['clauses', 'clauses', null],
];

// The saved words (custom.text) in the draft's own words: what Claude changes and sends back.
export function toAiText(text) {
  if (!isObj(text)) return null;
  const out = {};
  for (const [k, part, key] of TEXT_MAP) {
    const v = key ? (isObj(text[part]) ? text[part][key] : undefined) : text[part];
    if (v !== undefined) out[k] = v;
  }
  if (out.influencerLine === '') { delete out.influencerLine; out.noInfluencerLine = true; }
  return Object.keys(out).length ? out : null;
}

// { selection } (checked by the engine, as create-quote will check it again) or { error, fields, details }.
// `saved`: the quote's model.selection. Never throws.
export function applySentEdit(saved, changes) {
  if (!isObj(changes)) return { error: 'bad_input', fields: ['changes'] };
  const unknown = Object.keys(changes).filter((k) => !EDIT_KEYS.includes(k));
  if (unknown.length) return { error: 'unknown_field', fields: unknown.map((k) => k.slice(0, 40)).slice(0, 10) };
  if (!Object.keys(changes).length) return { error: 'nothing_to_change', fields: [] };
  // Shapes, personal details and money in the words: the draft's own check, on what is set.
  const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== null));
  if (isObj(given.text)) given.text = Object.fromEntries(Object.entries(given.text).filter(([, v]) => v !== null));
  if (given.text && !Object.keys(given.text).length) delete given.text;
  const checked = checkDraftInput({ mode: 'free', ...given });
  if (checked.error) return { error: checked.error, fields: checked.fields };

  const sel = JSON.parse(JSON.stringify(saved || {}));
  const custom = isObj(sel.custom) ? { ...sel.custom } : {};
  // The discount: one number, the engine decides where it sits (normalizeSelection).
  custom.discount = Number.isInteger(custom.discount) ? custom.discount : sel.discount || 0;
  sel.discount = 0;
  const bad = [];
  const c = changes;
  if ('months' in c) {
    if (c.months === null) delete custom.termMonths;
    else if (intIn(c.months, CUSTOM_LIMITS.termMin, CUSTOM_LIMITS.termMax)) custom.termMonths = c.months;
    else bad.push('months');
  }
  if ('monthlyPrice' in c) {
    if (c.monthlyPrice === null) delete custom.price;
    else if (intIn(c.monthlyPrice, 0, CUSTOM_LIMITS.priceMax)) custom.price = c.monthlyPrice;
    else bad.push('monthlyPrice');
  }
  if ('discount' in c) {
    if (c.discount === null) custom.discount = 0;
    else if (intIn(c.discount, 0, CUSTOM_LIMITS.priceMax)) custom.discount = c.discount;
    else bad.push('discount');
  }
  if ('quantities' in c) {
    const list = Array.isArray(c.quantities) ? c.quantities : null;
    if (!list || list.some((x) => !isObj(x) || !QTY.has(x.key) || !intIn(x.value, 0, QTY.get(x.key).max))) bad.push('quantities');
    else {
      custom.qty = { ...(isObj(custom.qty) ? custom.qty : {}) };
      for (const { key, value } of list) {
        custom.qty[key] = value;
        // The collabs or stories at each influencer give way to the number written now.
        if (POST_KINDS.includes(key) && isObj(custom.postsAt)) {
          for (const id of Object.keys(custom.postsAt)) { const p = { ...custom.postsAt[id] }; delete p[key]; custom.postsAt[id] = p; }
        }
      }
    }
  }
  if ('addons' in c) {
    const list = c.addons === null ? [] : c.addons;
    if (!Array.isArray(list) || list.some((x) => !PAID.includes(x))) bad.push('addons');
    else sel.paid = PAID.filter((id) => list.includes(id));
  }
  if ('extraLines' in c) {
    if (c.extraLines === null || (Array.isArray(c.extraLines) && !c.extraLines.length)) delete custom.lines;
    else custom.lines = checked.input.extraLines;
  }
  if ('once' in c) {
    if (c.once === null || (Array.isArray(c.once) && !c.once.length)) delete custom.once;
    else custom.once = checked.input.once;
  }
  if ('specialClauses' in c) {
    const list = (c.specialClauses || []).map((x) => String(x).trim()).filter(Boolean);
    if (list.length) custom.terms = list.join('\n'); else delete custom.terms;
  }
  if ('text' in c) {
    if (c.text !== null && !isObj(c.text)) bad.push('text');
    else {
      const text = JSON.parse(JSON.stringify(isObj(custom.text) ? custom.text : {}));
      const asked = c.text || Object.fromEntries(TEXT_AI_KEYS.map((k) => [k, null]));
      // Put back first: a part sent as null, or the third line asked back.
      for (const [k, part, key] of TEXT_MAP) {
        if (asked[k] !== null) continue;
        if (key) { if (isObj(text[part])) delete text[part][key]; } else delete text[part];
      }
      if (asked.noInfluencerLine === false && isObj(text.cover) && text.cover.influencer === '') delete text.cover.influencer;
      const { text: set, notes } = checkAiText(Object.fromEntries(Object.entries(asked).filter(([, v]) => v !== null)));
      for (const [part, v] of Object.entries(set || {})) {
        text[part] = isObj(v) && isObj(text[part]) ? { ...text[part], ...v } : v;
      }
      for (const part of Object.keys(text)) if (isObj(text[part]) && !Object.keys(text[part]).length) delete text[part];
      if (Object.keys(text).length) custom.text = text; else delete custom.text;
      if (notes.length) sel.__notes = notes;
    }
  }
  if (bad.length) return { error: 'bad_input', fields: bad };
  const notes = sel.__notes || [];
  delete sel.__notes;
  let selection;
  try {
    selection = normalizeSelection({ ...sel, custom });
    validateSelection(selection);
  } catch (err) {
    return { error: 'invalid_selection', fields: [], details: String(err?.message || '').slice(0, 300) };
  }
  return { selection, notes };
}
