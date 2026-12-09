// generated — edit app/ instead. Source: app/pricing.js. Regenerate: node scripts/sync-functions.mjs
// Pure pricing and eligibility engine. No DOM access.
// Rules: docs/pricing-rules.md. Amounts are integers in agorot.

import {
  VAT_RATE_PERCENT, TERM_MONTHS, INFLUENCERS, TIERS, PACKAGES,
  PAID_ADDONS, FREE_ADDONS, DOC_TYPES, SPECS, MAX_DISCOUNT, maxDiscountFor, packageId,
  CUSTOM_QTY, INCLUDES_KEYS, CUSTOM_LIMITS, MONTHLY_CONTENTS, isStar, infText, isChoice,
  infPlain, MAX_ALSO_INFLUENCERS, canAlsoBe, contractInfluencers, shownInfluencerText,
} from './catalog.js';
import { PROVIDER, baseSections, specialSections, agreementWording, LEGAL_VERSION, withRights } from './legal.js';
// "נוסח חופשי" (17.11.2026): every text part written by hand (selection.custom.text).
import { textErrors, normalizeText, resolveText, TEXT_PART_NAMES } from './contract-text.js';

export function emptySelection() {
  return {
    docType: 'quote',
    tier: 'social',
    influencer: 'simeon',
    paid: [],
    free: { graphics: 0, simeonStories: 0, simeonJoin: false, extraCh14: false },
    discount: 0,
  };
}

export function isNataliPackage(sel) {
  return sel.influencer === 'natali';
}

export function isSimeonSocial(sel) {
  return sel.influencer === 'simeon' && sel.tier !== 'podcast';
}

// "בלי משפיענים" (selection.custom.noInfluencer, a free contract; 29.10.2026): nothing at an
// influencer can be added.
const noInfluencer = (sel) => sel?.custom?.noInfluencer === true;

export function paidAddonAvailable(addon, sel) {
  if (addon.eligibility === 'all') return true;
  if (noInfluencer(sel)) return false;
  // A star's own reel and story (28.10.2026: Natali, Niro, "הצל"): in her or his packages only.
  if (isStar(addon.eligibility)) return sel.influencer === addon.eligibility;
  if (addon.eligibility === 'simeon-social') return isSimeonSocial(sel);
  return false;
}

export function freeAddonAvailable(id, sel) {
  switch (id) {
    case 'graphics':
    case 'extraCh14':
      return true;
    case 'simeonJoin':
      return !noInfluencer(sel) && isNataliPackage(sel);
    case 'simeonStories':
      return noInfluencer(sel) ? false : isSimeonSocial(sel) || (isNataliPackage(sel) && sel.free.simeonJoin === true);
    default:
      return false;
  }
}

function isWholeInRange(n, max) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}

// Throws on malformed input (unknown ids, duplicates, bad quantities).
// Used by the server to reject anything the UI would never produce.
export function validateSelection(sel) {
  const errors = [];
  if (!sel || typeof sel !== 'object') throw new Error('selection missing');
  if (!DOC_TYPES[sel.docType]) errors.push(`unknown document type: ${sel.docType}`);
  if (!TIERS.some((t) => t.id === sel.tier)) errors.push(`unknown tier: ${sel.tier}`);
  if (!INFLUENCERS[sel.influencer]) errors.push(`unknown influencer: ${sel.influencer}`);
  if (!Array.isArray(sel.paid)) errors.push('paid must be an array');
  else {
    const seen = new Set();
    for (const id of sel.paid) {
      const addon = PAID_ADDONS.find((a) => a.id === id);
      if (!addon) errors.push(`unknown paid add-on: ${id}`);
      else if (seen.has(id)) errors.push(`duplicate paid add-on: ${id}`);
      else if (errors.length === 0 && !paidAddonAvailable(addon, sel)) errors.push(`paid add-on not available: ${id}`);
      seen.add(id);
    }
  }
  const f = sel.free || {};
  if (!isWholeInRange(f.graphics, FREE_ADDONS.graphics.max)) errors.push('graphics out of range');
  if (!isWholeInRange(f.simeonStories, FREE_ADDONS.simeonStories.max)) errors.push('simeonStories out of range');
  if (typeof f.simeonJoin !== 'boolean') errors.push('simeonJoin must be boolean');
  if (typeof f.extraCh14 !== 'boolean') errors.push('extraCh14 must be boolean');
  const d = sel.discount ?? 0;
  if (!isWholeInRange(d, maxDiscountFor(sel.tier)) || d % 100 !== 0) errors.push('discount out of range');
  if (errors.length === 0) {
    if (f.simeonJoin && !freeAddonAvailable('simeonJoin', sel)) errors.push('simeonJoin not available');
    if (f.simeonStories > 0 && !freeAddonAvailable('simeonStories', sel)) errors.push('simeonStories not available');
  }
  if (sel.custom !== undefined && sel.custom !== null) errors.push(...customErrors(sel, errors.length === 0));
  if (errors.length) throw new Error(errors.join('; '));
  return true;
}

/* ── Custom (exceptional) contracts ─────────────────────────────
   `selection.custom` changes a contract by hand on top of its base package:
     qty        { videos, graphics, shootDays, photoDays, collabs, stories, ch14, monthly }
                the package's own quantities (add-ons still add on top); `monthly` is the
                monthly photographer's contents each month, only with that add-on
     price      the package's monthly price before VAT, agorot
     discount   a monthly discount of any size, agorot (replaces selection.discount)
     termMonths 1–36
     lines      up to 10 × { label, qty?, monthly? (agorot) }: added to "מה כלול", and to
                the price when they carry one
     terms      "תנאים מיוחדים", free text shown in the document and in the agreement
     noInfluencer   true: "בלי משפיענים" (29.10.2026, the free contract of "הכנת חוזה עם
                AI"): the package without its influencer: no shoot day, collab or story at
                one, nothing of an influencer to add, and the document says so
     addonsIncluded true: the monthly price is the whole price; the paid add-ons chosen are
                included in it (shown as "כלול במחיר", no price of their own)
     packageName    the package's name as this document shows it (the owner, 9.11.2026: the
                managers may rename the package for one quote; the catalog is unchanged).
                Plain text, up to CUSTOM_LIMITS.packageName characters, no markup. With
                `price`, the two "שינויים להצעה הזו" of the builder; create-quote takes
                them from the managers only (supabase/functions/create-quote/http.js).
     influencerName the influencers' name as this document shows it (the owner, 15.11.2026), the
                managers' too: on the cover, on the package, in the shoot day's line and in the
                agreement's words.
     alsoInfluencers [ids]: more influencers of the catalog in the same contract (the owner,
                16.11.2026: "סמיון, מישל ודניס + הצל"), at most MAX_ALSO_INFLUENCERS, never
                "משפיען לבחירה". The contract's own `influencer` still decides the package, the paid
                add-ons and the shoot type of the client the signed agreement opens. The document
                names them all, joined ("סמיון, מישל ודניס + הצל"), unless influencerName is typed.
                Not the managers' only: any office user.
     postsAt    { [influencerId]: { collabs?, stories? } }: the collabs and the stories at each
                influencer of the contract ("2 העלאות בקולאב בעמודים של סמיון, מישל ודניס"). The
                document lists one line per influencer, and qty.collabs / qty.stories are their sums
                (so the system's counts, app/protocol-logic.js packageDeliverables, stay as they
                are). Kept only when one beyond the contract's own influencer has some; else it is
                simply qty.collabs / qty.stories.
     text       the text parts written by hand (the owner, 17.11.2026: "שיוכל לשנות הכל"): the cover,
                "מה כוללת החבילה", "פירוט החבילה", the package's numbers and the agreement's clauses;
                never money (app/contract-text.js). Any office user, as the rest of a custom contract.
   Types and ranges are strict (catalog.js CUSTOM_QTY, CUSTOM_LIMITS); the totals are
   always computed here, never taken from the caller. Whatever equals the built-in
   rule is dropped (normalizeSelection), so a contract without deviations is exactly a
   regular one. exceptionOf() lists the deviations, for the owners to see what changed
   (information only: since 29.10.2026 no contract waits for a manager's approval). */

const BIDI = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const cleanLine = (v) => String(v ?? '').replace(BIDI, '').replace(/\s+/g, ' ').trim();
const cleanBlock = (v) => String(v ?? '').replace(BIDI, '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ')
  .split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const CUSTOM_KEYS = ['qty', 'price', 'discount', 'termMonths', 'lines', 'once', 'terms', 'noInfluencer', 'addonsIncluded', 'packageName', 'influencerName', 'alsoInfluencers', 'postsAt', 'text'];
// What custom.postsAt counts per influencer.
export const POST_KINDS = ['collabs', 'stories'];
const qtyMax = (key) => CUSTOM_QTY.find((q) => q.key === key).max;
// A name typed for the document: no markup and no control characters (it is drawn as text anyway).
const NAME_BAD = /[<>{}\`\u0000-\u001f\u007f]/;
// What an influencer brings to a package: none of it in a contract "בלי משפיענים".
const INF_QTY = ['shootDays', 'collabs', 'stories'];
const given = (v) => v !== undefined && v !== null;

function customErrors(sel, selectionOk) {
  const c = sel.custom;
  const errors = [];
  if (!isObject(c)) return ['custom must be an object'];
  for (const k of Object.keys(c)) if (!CUSTOM_KEYS.includes(k)) errors.push(`unknown custom field: ${k}`);
  if (given(c.qty)) {
    if (!isObject(c.qty)) errors.push('custom quantities must be an object');
    else {
      for (const [k, v] of Object.entries(c.qty)) {
        const def = CUSTOM_QTY.find((q) => q.key === k);
        if (!def) { errors.push(`unknown custom quantity: ${k}`); continue; }
        if (!given(v)) continue;
        if (!Number.isInteger(v) || v < (def.min || 0) || v > def.max) errors.push(`custom quantity out of range: ${k}`);
        else if (def.addon && Array.isArray(sel.paid) && !sel.paid.includes(def.addon)) errors.push(`custom quantity needs its add-on: ${k}`);
      }
    }
  }
  if (given(c.price) && !isWholeInRange(c.price, CUSTOM_LIMITS.priceMax)) errors.push('custom price out of range');
  if (given(c.termMonths) && !(Number.isInteger(c.termMonths) && c.termMonths >= CUSTOM_LIMITS.termMin && c.termMonths <= CUSTOM_LIMITS.termMax)) errors.push('custom term out of range');
  if (given(c.lines)) {
    if (!Array.isArray(c.lines) || c.lines.length > CUSTOM_LIMITS.lines) errors.push('too many custom lines');
    else {
      for (const [i, l] of c.lines.entries()) {
        if (!isObject(l) || typeof l.label !== 'string') { errors.push(`custom line ${i + 1} is malformed`); continue; }
        if (Object.keys(l).some((k) => !['label', 'qty', 'monthly'].includes(k))) errors.push(`custom line ${i + 1} has an unknown field`);
        const label = cleanLine(l.label);
        if (!label || label.length > CUSTOM_LIMITS.lineLabel) errors.push(`custom line ${i + 1}: label length`);
        if (given(l.qty) && !(Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= CUSTOM_LIMITS.lineQtyMax)) errors.push(`custom line ${i + 1}: quantity out of range`);
        if (given(l.monthly) && !(Number.isInteger(l.monthly) && l.monthly >= 1 && l.monthly <= CUSTOM_LIMITS.linePriceMax)) errors.push(`custom line ${i + 1}: price out of range`);
      }
    }
  }
  // One-time charges (6.12.2026): [{ label, qty?, amount }], the amount before VAT, in agorot.
  if (given(c.once)) {
    if (!Array.isArray(c.once) || c.once.length > CUSTOM_LIMITS.once) errors.push('too many one-time charges');
    else {
      for (const [i, l] of c.once.entries()) {
        if (!isObject(l) || typeof l.label !== 'string') { errors.push(`one-time charge ${i + 1} is malformed`); continue; }
        if (Object.keys(l).some((k) => !['label', 'qty', 'amount'].includes(k))) errors.push(`one-time charge ${i + 1} has an unknown field`);
        const label = cleanLine(l.label);
        if (!label || label.length > CUSTOM_LIMITS.lineLabel) errors.push(`one-time charge ${i + 1}: label length`);
        if (given(l.qty) && !(Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= CUSTOM_LIMITS.lineQtyMax)) errors.push(`one-time charge ${i + 1}: quantity out of range`);
        if (!(Number.isInteger(l.amount) && l.amount >= 100 && l.amount <= CUSTOM_LIMITS.onceMax)) errors.push(`one-time charge ${i + 1}: amount out of range`);
      }
    }
  }
  for (const k of ['noInfluencer', 'addonsIncluded']) if (given(c[k]) && typeof c[k] !== 'boolean') errors.push(`custom ${k} must be boolean`);
  if (given(c.terms) && (typeof c.terms !== 'string' || cleanBlock(c.terms).length > CUSTOM_LIMITS.terms)) errors.push('custom terms too long');
  if (given(c.discount) && !(Number.isInteger(c.discount) && c.discount >= 0 && c.discount % 100 === 0)) errors.push('custom discount out of range');
  if (given(c.packageName)) {
    const name = typeof c.packageName === 'string' ? cleanLine(c.packageName) : '';
    if (typeof c.packageName !== 'string' || name.length > CUSTOM_LIMITS.packageName) errors.push('custom package name too long');
    else if (NAME_BAD.test(c.packageName)) errors.push('custom package name has characters that are not allowed');
  }
  if (given(c.influencerName)) {
    const name = typeof c.influencerName === 'string' ? cleanLine(c.influencerName) : '';
    if (typeof c.influencerName !== 'string' || name.length > CUSTOM_LIMITS.influencerName) errors.push('custom influencer name too long');
    else if (NAME_BAD.test(c.influencerName)) errors.push('custom influencer name has characters that are not allowed');
  }
  // Several influencers (16.11.2026): catalog ids, never "משפיען לבחירה", each once. The contract's own
  // influencer among them is simply dropped (normalizeSelection), as is the list with "בלי משפיענים".
  const also = Array.isArray(c.alsoInfluencers) ? c.alsoInfluencers : [];
  if (given(c.alsoInfluencers)) {
    if (!Array.isArray(c.alsoInfluencers) || c.alsoInfluencers.length > MAX_ALSO_INFLUENCERS) errors.push(`custom also influencers: at most ${MAX_ALSO_INFLUENCERS}`);
    else {
      for (const id of c.alsoInfluencers) if (!canAlsoBe(id)) errors.push(`custom also influencer unknown: ${String(id).slice(0, 30)}`);
      if (new Set(c.alsoInfluencers).size !== c.alsoInfluencers.length) errors.push('custom also influencers repeat');
      if (isChoice(sel.influencer) && c.alsoInfluencers.length && c.noInfluencer !== true) errors.push('custom also influencers need a named influencer');
    }
  }
  if (given(c.postsAt)) {
    if (!isObject(c.postsAt)) errors.push('custom posts per influencer must be an object');
    else {
      const sums = { collabs: 0, stories: 0 };
      for (const [id, p] of Object.entries(c.postsAt)) {
        if (id !== sel.influencer && !also.includes(id)) { errors.push(`custom posts per influencer: not in the contract: ${String(id).slice(0, 30)}`); continue; }
        if (!isObject(p) || Object.keys(p).some((k) => !POST_KINDS.includes(k))) { errors.push('custom posts per influencer are malformed'); continue; }
        for (const k of POST_KINDS) {
          if (!given(p[k])) continue;
          if (!isWholeInRange(p[k], qtyMax(k))) errors.push(`custom posts per influencer out of range: ${k}`);
          else sums[k] += p[k];
        }
      }
      for (const k of POST_KINDS) if (sums[k] > qtyMax(k)) errors.push(`custom posts per influencer out of range: ${k}`);
    }
  }
  // The words written by hand (17.11.2026): their shape, lengths, characters, no money.
  if (given(c.text)) errors.push(...textErrors(c.text));
  // The discount can never be more than the price it is taken from (a regular discount too, once
  // the price was lowered by hand).
  if (selectionOk && errors.length === 0 && (given(c.discount) ? c.discount : sel.discount || 0) > listPrice(sel)) errors.push('custom discount is more than the monthly price');
  return errors;
}

const pkgOf = (sel) => PACKAGES[packageId(sel.tier, sel.influencer)];
// The term in months: 12 unless the contract says otherwise.
export function termOf(sel) {
  const t = sel?.custom?.termMonths;
  return Number.isInteger(t) ? t : TERM_MONTHS;
}
// What the package itself grants, by CUSTOM_QTY key (before any change by hand).
export function baseQuantities(sel) {
  const pid = packageId(sel.tier, sel.influencer);
  return Object.fromEntries(CUSTOM_QTY.map((q) => [q.key, q.base(SPECS[pid], PACKAGES[pid])]));
}
// The same, with the changes made by hand.
export function effectiveQuantities(sel) {
  const out = baseQuantities(sel);
  for (const q of CUSTOM_QTY) {
    const v = sel?.custom?.qty?.[q.key];
    if (Number.isInteger(v) && (!q.addon || sel.paid.includes(q.addon))) out[q.key] = v;
  }
  return out;
}
const addonsIncluded = (sel) => sel?.custom?.addonsIncluded === true;
const linesOf = (sel) => (Array.isArray(sel?.custom?.lines) ? sel.custom.lines : []);
const packagePrice = (sel) => (Number.isInteger(sel?.custom?.price) ? sel.custom.price : pkgOf(sel).price);
// The monthly price before any discount: the package, the paid add-ons, the added lines.
function listPrice(sel) {
  return packagePrice(sel)
    + (addonsIncluded(sel) ? 0 : sel.paid.reduce((s, id) => s + (PAID_ADDONS.find((a) => a.id === id)?.price || 0), 0))
    + linesOf(sel).reduce((s, l) => s + (Number.isInteger(l?.monthly) ? l.monthly : 0), 0);
}
const discountOf = (sel) => (Number.isInteger(sel?.custom?.discount) ? sel.custom.discount : sel.discount || 0);

// The selection without anything in `custom` that equals the built-in rule. With no
// deviation left, `custom` is gone and the selection is a regular one.
export function normalizeSelection(sel) {
  if (!sel || !('custom' in sel)) return sel;
  const { custom: raw, ...rest } = sel;
  if (!isObject(raw)) return rest;
  const base = baseQuantities(rest);
  const c = {};
  const qty = {};
  const noInf = raw.noInfluencer === true;
  // Several influencers (16.11.2026): the contract's own one and the unknown ones dropped; none with
  // "בלי משפיענים" or next to "משפיען לבחירה".
  const inContract = contractInfluencers({ ...rest, custom: { noInfluencer: noInf, alsoInfluencers: raw.alsoInfluencers } });
  if (inContract.length > 1) c.alsoInfluencers = inContract.slice(1);
  // The collabs and stories per influencer: their sum is the quantity; kept per influencer only when
  // one beyond the contract's own influencer has some.
  const rawQty = { ...(isObject(raw.qty) ? raw.qty : {}) };
  const posts = {};
  if (isObject(raw.postsAt) && inContract.length) {
    for (const k of POST_KINDS) {
      const vals = inContract.map((id) => { const v = raw.postsAt[id]?.[k]; return Number.isInteger(v) && v >= 0 ? v : null; });
      if (vals.every((v) => v === null)) continue;
      const n = vals.map((v) => v ?? 0);
      rawQty[k] = n.reduce((a, b) => a + b, 0);
      if (n.slice(1).some((v) => v > 0)) inContract.forEach((id, i) => { if (n[i] > 0) (posts[id] ??= {})[k] = n[i]; });
    }
  }
  if (Object.keys(posts).length) c.postsAt = posts;
  for (const q of CUSTOM_QTY) {
    const v = rawQty[q.key];
    if (Number.isInteger(v) && v !== base[q.key] && (!q.addon || rest.paid.includes(q.addon))) qty[q.key] = v;
  }
  // No influencer: nothing of one stays in the package.
  if (noInf) {
    c.noInfluencer = true;
    for (const k of INF_QTY) { if (base[k] > 0) qty[k] = 0; else delete qty[k]; }
  }
  if (Object.keys(qty).length) c.qty = qty;
  // The add-ons inside the price: only when there are add-ons.
  if (raw.addonsIncluded === true && rest.paid.length) c.addonsIncluded = true;
  if (Number.isInteger(raw.price) && raw.price !== pkgOf(rest).price) c.price = raw.price;
  if (Number.isInteger(raw.termMonths) && raw.termMonths !== TERM_MONTHS) c.termMonths = raw.termMonths;
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).map((l) => {
    const line = { label: cleanLine(l?.label) };
    if (Number.isInteger(l?.qty) && l.qty > 0) line.qty = l.qty;
    if (Number.isInteger(l?.monthly) && l.monthly > 0) line.monthly = l.monthly;
    return line;
  }).filter((l) => l.label);
  if (lines.length) c.lines = lines;
  const once = (Array.isArray(raw.once) ? raw.once : []).map((l) => {
    const line = { label: cleanLine(l?.label) };
    if (Number.isInteger(l?.qty) && l.qty > 0) line.qty = l.qty;
    line.amount = Number.isInteger(l?.amount) ? l.amount : 0;
    return line;
  }).filter((l) => l.label && l.amount > 0);
  if (once.length) c.once = once;
  const terms = cleanBlock(raw.terms);
  if (terms) c.terms = terms;
  // The package's name for this document: dropped when empty or the catalog's own.
  const shown = typeof raw.packageName === 'string' ? cleanLine(raw.packageName) : '';
  if (shown && shown !== TIERS.find((t) => t.id === rest.tier)?.name) c.packageName = shown;
  // The influencers' name for this document (15.11.2026): dropped when empty or the catalog's own.
  const infShown = typeof raw.influencerName === 'string' ? cleanLine(raw.influencerName) : '';
  // Not with "בלי משפיענים", and not when it is the name the document shows anyway.
  if (infShown && !noInf && infShown !== shownInfluencerText({ ...rest, custom: c })) c.influencerName = infShown;
  // A discount the seller may give anyway is a regular discount.
  if (Number.isInteger(raw.discount)) {
    if (raw.discount > maxDiscountFor(rest.tier)) { c.discount = raw.discount; rest.discount = 0; } else rest.discount = raw.discount;
  }
  // The words written by hand: cleaned, and a part that shows the regular wording dropped.
  if (isObject(raw.text)) {
    const text = normalizeText(raw.text, docParts({ ...rest, custom: { ...c } }).regular);
    if (text) c.text = text;
  }
  return Object.keys(c).length ? { ...rest, custom: c } : rest;
}

// The deviations of a selection from the built-in rules, as data and as Hebrew
// sentences: [{ kind, key?, from?, to?, text }]. Empty: a regular contract.
export function exceptionOf(selection) {
  const sel = normalizeSelection(selection);
  const c = sel?.custom;
  if (!c) return [];
  const out = [];
  const base = baseQuantities(sel);
  for (const q of CUSTOM_QTY) {
    if (!given(c.qty?.[q.key])) continue;
    // "בלי משפיענים" says it once, not per thing an influencer brings.
    if (c.noInfluencer && INF_QTY.includes(q.key)) continue;
    const to = c.qty[q.key];
    out.push({ kind: 'qty', key: q.key, from: base[q.key], to, text: `${to} ${q.name} במקום ${base[q.key]}` });
  }
  if (given(c.price)) out.push({ kind: 'price', from: pkgOf(sel).price, to: c.price, text: c.price === 0 && (c.once || []).length ? `בלי מחיר חודשי (במקום ${formatILS(pkgOf(sel).price)}): הכול בתשלום חד פעמי` : `מחיר חודשי ${formatILS(c.price)} במקום ${formatILS(pkgOf(sel).price)}` });
  const freeMax = maxDiscountFor(sel.tier);
  if (given(c.discount)) out.push({ kind: 'discount', from: freeMax, to: c.discount, text: `הנחה חודשית ${formatILS(c.discount)} (בחוזה רגיל עד ${formatILS(freeMax)})` });
  if (given(c.termMonths)) out.push({ kind: 'term', from: TERM_MONTHS, to: c.termMonths, text: `תקופה ${c.termMonths === 1 ? 'חודש אחד' : `${c.termMonths} חודשים`} במקום ${TERM_MONTHS}` });
  for (const l of c.lines || []) {
    out.push({
      kind: 'line', label: l.label, qty: l.qty ?? null, monthly: l.monthly ?? null,
      text: `שורה נוספת: ${l.label}${l.qty ? ` × ${l.qty}` : ''}${l.monthly ? ` · ${formatILS(l.monthly)} לחודש` : ''}`,
    });
  }
  // One-time charges (6.12.2026).
  for (const l of c.once || []) out.push({ kind: 'once', to: l.amount, text: `תשלום חד פעמי: ${l.qty ? `${l.qty} ` : ''}${l.label} · ${formatILS(l.amount)} לפני מע״מ` });
  if (c.terms) out.push({ kind: 'terms', text: 'תנאים מיוחדים' });
  if (c.noInfluencer) out.push({ kind: 'noInfluencer', text: 'בלי משפיענים' });
  if (c.addonsIncluded) out.push({ kind: 'addonsIncluded', text: 'התוספות כלולות במחיר החודשי' });
  if (c.packageName) out.push({ kind: 'packageName', to: c.packageName, text: `שם החבילה בהצעה: ${c.packageName}` });
  if (c.influencerName) out.push({ kind: 'influencerName', to: c.influencerName, text: `שם המשפיענים בהצעה: ${c.influencerName}` });
  if (c.text) out.push({ kind: 'text', parts: Object.keys(c.text), text: `נוסח שנכתב ביד: ${Object.keys(c.text).map((k) => TEXT_PART_NAMES[k]).join(', ')}` });
  if (c.alsoInfluencers) out.push({ kind: 'alsoInfluencers', to: [...c.alsoInfluencers], text: `משפיענים נוספים: ${c.alsoInfluencers.map(infPlain).join(' + ')}` });
  for (const k of POST_KINDS) {
    if (!postsPerInfluencer(sel, k)) continue;
    const all = contractInfluencers(sel);
    const each = all.filter((id) => c.postsAt[id]?.[k] > 0).map((id) => `${c.postsAt[id][k]} אצל ${infPlain(id)}`);
    out.push({ kind: 'postsAt', key: k, to: Object.fromEntries(all.map((id) => [id, c.postsAt[id]?.[k] || 0])), text: `${k === 'collabs' ? 'קולאבים' : 'סטורי'} לפי משפיען: ${each.join(' · ')}` });
  }
  return out;
}
export const isExceptional = (selection) => exceptionOf(selection).length > 0;

// Whether a (normalized) selection lists its collabs or its stories per influencer (custom.postsAt).
const postsPerInfluencer = (sel, kind) => isObject(sel?.custom?.postsAt)
  && Object.values(sel.custom.postsAt).some((p) => Number.isInteger(p?.[kind]));

// "מה כלול" with the quantities changed by hand and the added lines.
function effectiveIncludes(sel) {
  const pid = packageId(sel.tier, sel.influencer);
  const c = sel.custom || {};
  const keys = INCLUDES_KEYS[pid] || [];
  const seen = new Set();
  const out = [];
  const line = (q, n) => ({ qty: n, label: q.label(n, sel) });
  const infName = infText(sel.influencer);
  // The influencers' name the document shows (several, or typed for the quote): in every line that
  // names the influencer (the shoot day, the podcast), but not in a collab's or a story's (they are
  // at the contract's own influencer, or listed per influencer).
  const shown = shownInfluencerText(sel);
  const named = (inc, q) => (shown && infName && shown !== infName && !(q && POST_KINDS.includes(q.key))
    ? { ...inc, label: inc.label.replaceAll(infName, shown) } : inc);
  // One line per influencer with some (custom.postsAt), in the contract's order.
  const perInf = (q) => contractInfluencers(sel).filter((id) => c.postsAt[id]?.[q.key] > 0)
    .map((id) => ({ qty: c.postsAt[id][q.key], label: q.labelAt(c.postsAt[id][q.key], id) }));
  for (const [i, inc] of PACKAGES[pid].includes.entries()) {
    const q = CUSTOM_QTY.find((x) => x.key === keys[i]);
    // No influencer: the lines of the influencer's day go (its crew, and anything in its name).
    if (c.noInfluencer && ((!q && inc.qty !== null) || (infName && inc.label.includes(infName)))) continue;
    if (q && postsPerInfluencer(sel, q.key)) { seen.add(q.key); out.push(...perInf(q)); continue; }
    const v = q ? c.qty?.[q.key] : undefined;
    if (!given(v)) { out.push(named(inc, q)); continue; }
    seen.add(q.key);
    if (v > 0) out.push(line(q, v));
  }
  for (const q of CUSTOM_QTY) {
    const v = c.qty?.[q.key];
    if (!q.label || seen.has(q.key)) continue;
    if (postsPerInfluencer(sel, q.key)) { out.push(...perInf(q)); continue; }
    if (!given(v) || v <= 0) continue;
    out.push(line(q, v));
  }
  for (const l of c.lines || []) out.push({ qty: l.qty ?? null, label: l.label });
  return out;
}

// Drops choices that are no longer eligible after a package change.
// Returns the cleaned selection and the names of what was removed.
export function reconcile(sel) {
  const removed = [];
  const next = { ...sel, paid: [...sel.paid], free: { ...sel.free } };

  next.paid = next.paid.filter((id) => {
    const addon = PAID_ADDONS.find((a) => a.id === id);
    const ok = addon && paidAddonAvailable(addon, next);
    if (!ok && addon) removed.push(addon.name);
    return ok;
  });
  if (next.free.simeonJoin && !freeAddonAvailable('simeonJoin', next)) {
    next.free.simeonJoin = false;
    removed.push(FREE_ADDONS.simeonJoin.name);
  }
  if (next.free.simeonStories > 0 && !freeAddonAvailable('simeonStories', next)) {
    next.free.simeonStories = 0;
    removed.push(FREE_ADDONS.simeonStories.name);
  }
  return { selection: next, removed };
}

// The one-time charges of a contract (custom.once, 6.12.2026), before VAT, in agorot.
export const onceOf = (sel) => (Array.isArray(sel?.custom?.once) ? sel.custom.once : []);
export function computeTotals(sel) {
  const term = termOf(sel);
  const monthlyList = listPrice(sel);
  const discount = discountOf(sel);
  const monthlyNet = monthlyList - discount;
  const monthlyVat = Math.round((monthlyNet * VAT_RATE_PERCENT) / 100);
  const monthlyGross = monthlyNet + monthlyVat;
  const onceNet = onceOf(sel).reduce((s, l) => s + (Number.isInteger(l?.amount) ? l.amount : 0), 0);
  const totals = {
    monthlyList,
    discount,
    monthlyNet,
    monthlyVat,
    monthlyGross,
    termNet: monthlyNet * term,
    termVat: monthlyVat * term,
    termGross: monthlyGross * term,
  };
  // Only when there are one-time charges: every other document keeps its totals key for key.
  if (onceNet > 0) {
    const onceVat = Math.round((onceNet * VAT_RATE_PERCENT) / 100);
    Object.assign(totals, {
      onceNet, onceVat, onceGross: onceNet + onceVat,
      termNet: totals.termNet + onceNet, termVat: totals.termVat + onceVat, termGross: totals.termGross + onceNet + onceVat,
    });
  }
  return totals;
}

export function termsText(sel) {
  const term = termOf(sel);
  if (onceOf(sel).length && listPrice(sel) - discountOf(sel) === 0) {
    return `התשלום חד פעמי, עבור כל ${term === 1 ? 'החודש' : `${term} חודשי ההתקשרות`}. `
      + `הכמויות בחבילה הן ${term === TERM_MONTHS ? 'לשנה' : 'לכל תקופת ההתקשרות'}.`;
  }
  const monthly = sel.paid.includes('photographer')
    ? `, למעט שירות הצלם החודשי שמספק ${effectiveQuantities(sel).monthly} תכנים בכל חודש.`
    : '.';
  return `המחירים חודשיים ובהתחייבות ל־${term === 1 ? 'חודש אחד' : `${term} חודשים`}. `
    + `הכמויות בחבילה ובתוספות הן ${term === TERM_MONTHS ? 'לשנה' : 'לכל תקופת ההתקשרות'}${monthly} `
    + 'תוספות ללא עלות אינן משנות את המחיר.';
}

// What the agreement needs to know about the selected package.
function agreementContext(sel, { tier, paid, free, totals, includes }) {
  const specs = effectiveQuantities(sel);
  const custom = sel.custom
    ? { monthlyContents: specs.monthly, extraLines: sel.custom.lines || [], once: sel.custom.once || [], specialTerms: sel.custom.terms || '' }
    : {};
  const base = SPECS[packageId(sel.tier, sel.influencer)] || {};
  return {
    ...custom,
    termMonths: termOf(sel),
    validHours: DOC_TYPES.agreement.validHours,
    totals,
    // The name the managers gave the package for this document, or the catalog's.
    packageName: sel.custom?.packageName || tier.name,
    // "משפיען לבחירה": said as the one to be chosen, never as a name.
    influencer: noInfluencer(sel) ? '' : shownInfluencerText(sel),
    noInfluencer: noInfluencer(sel),
    // Several influencers in the contract (16.11.2026): the wording says them in the plural.
    manyInfluencers: contractInfluencers(sel).length > 1,
    tier: sel.tier,
    influencerId: noInfluencer(sel) ? null : sel.influencer,
    // The old wording's numbers (app/legal.js agreementWording, LEGAL_VERSION 3).
    videos: specs.videos,
    graphics: specs.graphics,
    photographers: noInfluencer(sel) ? 1 : base.photographers || 1,
    includes,
    shootDays: specs.shootDays + (sel.paid.includes('simeon-day') ? 1 : 0),
    hasCh14: specs.ch14 > 0 || sel.free.extraCh14 === true,
    influencerPosts: specs.collabs > 0 || specs.stories > 0 || sel.free.simeonStories > 0
      || PAID_ADDONS.some((a) => a.post && sel.paid.includes(a.id)),
    simeonJoin: sel.free.simeonJoin === true,
    paid: paid.map((p) => ({ id: p.id, name: p.name })),
    free: free.map((f) => ({ id: f.id, name: f.name, qty: f.qty })),
  };
}

// The parts of a (normalized) selection's document: what buildQuoteModel stores, and `regular`, the text
// parts as the regular wording has them (what custom.text refers to and is compared with; app/contract-text.js).
function docParts(sel, client = {}) {
  const pid = packageId(sel.tier, sel.influencer);
  const pkg = PACKAGES[pid];
  const tier = TIERS.find((t) => t.id === sel.tier);
  const term = termOf(sel);
  const custom = sel.custom || null;
  const monthlyContents = effectiveQuantities(sel).monthly;
  const paid = PAID_ADDONS
    .filter((a) => sel.paid.includes(a.id))
    .map((a) => ({
      id: a.id, name: a.name,
      detail: a.monthlyOutput && monthlyContents !== MONTHLY_CONTENTS ? a.detail.replace(String(MONTHLY_CONTENTS), String(monthlyContents)) : a.detail,
      monthly: addonsIncluded(sel) ? 0 : a.price, term: addonsIncluded(sel) ? 0 : a.price * term,
      ...(addonsIncluded(sel) ? { included: true } : {}),
    }));
  const free = [];
  if (sel.free.graphics > 0) free.push({ id: 'graphics', name: FREE_ADDONS.graphics.name, qty: sel.free.graphics });
  if (sel.free.simeonJoin) free.push({ id: 'simeonJoin', name: FREE_ADDONS.simeonJoin.name, detail: FREE_ADDONS.simeonJoin.detail });
  if (sel.free.simeonStories > 0) free.push({ id: 'simeonStories', name: FREE_ADDONS.simeonStories.name, qty: sel.free.simeonStories });
  if (sel.free.extraCh14) free.push({ id: 'extraCh14', name: FREE_ADDONS.extraCh14.name, detail: FREE_ADDONS.extraCh14.detail });

  const totals = computeTotals(sel);
  const docType = DOC_TYPES[sel.docType] || DOC_TYPES.quote;
  const includes = custom ? effectiveIncludes(sel) : pkg.includes;
  const ctx = agreementContext(sel, { tier, paid, free, totals, includes });
  const wording = agreementWording({ ...ctx, coverName: coverNameOf(sel, client), ...(docType.signable ? { coverTitle: docType.name } : {}) });
  const base = baseSections(ctx);
  const special = specialSections(ctx);
  const shownInf = noInfluencer(sel) ? NO_INFLUENCER
    : custom?.influencerName || custom?.alsoInfluencers ? shownInfluencerText(sel) : INFLUENCERS[sel.influencer].name;
  const regular = {
    cover: {
      title: wording.cover.title,
      packageName: wording.cover.packageName || tier.name,
      // The cover's third line as app/quote-doc.js draws it: the influencer when the title does not name one.
      influencer: wording.cover.title.includes(shownInf) ? '' : shownInf,
    },
    package: { title: wording.package.title, groups: wording.package.groups },
    details: { title: wording.details.title, groups: wording.details.groups },
    tiles: includes.filter((i) => i.qty !== null).map((i) => ({ n: String(i.qty), label: i.label })),
    clauses: base,
  };
  return { pid, tier, term, custom, paid, free, totals, docType, includes, wording, base, special, regular };
}

// The quote model rendered on screen, in the client link and in exports.
// Everything the client sees is stored in it, so the server-side hash covers it.
export function buildQuoteModel(selection, client = {}, meta = {}) {
  const sel = normalizeSelection(selection);
  const { pid, tier, term, custom, paid, free, totals, docType, includes, base, special, regular, ...d } = docParts(sel, client);
  // Bidi control characters could make the displayed name differ from the stored one.
  const clean = (v) => String(v || '').replace(/[‎‏‪-‮⁦-⁩]/g, '').trim();
  const price = packagePrice(sel);
  // The text parts written by hand (custom.text, 17.11.2026): the document shows exactly them. A
  // selection without them gives the model as before, key for key.
  const parts = custom?.text ? resolveText(custom.text, regular) : {};
  let wording = d.wording;
  if (parts.cover) wording = { ...wording, cover: { ...wording.cover, title: parts.cover.title, packageName: parts.cover.packageName, influencer: parts.cover.influencer } };
  if (parts.package) wording = { ...wording, package: parts.package };
  if (parts.details) wording = { ...wording, details: parts.details };
  // A contract changed by hand: what was added to it, for the document.
  const extra = custom ? {
    custom: true,
    extraLines: (custom.lines || []).map((l) => ({ label: l.label, qty: l.qty ?? null, monthly: l.monthly ?? null })),
    // One-time charges (6.12.2026): only when there are some (a document without keeps its bytes).
    ...(custom.once ? { onceLines: custom.once.map((l) => ({ label: l.label, qty: l.qty ?? null, amount: l.amount })) } : {}),
    specialTerms: custom.terms || '',
  } : {};
  return {
    version: 2,
    docType: docType.id,
    docTitle: docType.name,
    signable: docType.signable,
    validHours: docType.validHours,
    provider: PROVIDER,
    number: meta.number || null,
    createdAt: meta.createdAt || null,
    client: {
      name: clean(client.name),
      company: clean(client.company),
      phone: clean(client.phone),
      email: clean(client.email),
      companyId: clean(client.companyId),
      // Only when written: a document without one keeps its bytes (tests/custom-contract.test.mjs).
      ...(clean(client.address) ? { address: clean(client.address) } : {}),
      notes: clean(client.notes),
    },
    package: {
      id: pid,
      tierName: tier.name,
      // The name this document shows (custom.packageName, the managers', 9.11.2026). tierName stays
      // the catalog's: the office's lists and the client's card keep the real package.
      ...(custom?.packageName ? { shownName: custom.packageName } : {}),
      influencer: noInfluencer(sel) ? NO_INFLUENCER : INFLUENCERS[sel.influencer].name,
      // The influencers' name this document shows (custom.influencerName, 15.11.2026); `influencer`
      // stays the catalog's for the office's lists.
      // With several influencers (custom.alsoInfluencers, 16.11.2026), their names joined.
      ...(!noInfluencer(sel) && (custom?.influencerName || custom?.alsoInfluencers) ? { shownInfluencer: shownInfluencerText(sel) } : {}),
      monthly: price,
      term: price * term,
      includes,
    },
    paid,
    free,
    vatRate: VAT_RATE_PERCENT,
    termMonths: term,
    totals,
    terms: termsText(sel),
    // The clauses written by hand (custom.text.clauses) replace the seven chapters; "תנאים מיוחדים" stays last.
    // The rights in the contents are in every agreement (9.12.2026), hand-written clauses too.
    legal: docType.signable ? [...(parts.clauses ? withRights(parts.clauses) : base), ...special] : null,
    // The words around the clauses (LEGAL_VERSION 3, the old system's): stored, so a sent or
    // signed document keeps them; app/quote-doc.js draws a model without them as before. Since
    // 9.11.2026 a price offer has them too (the owner: the quote in the old document's order),
    // with the cover's title ("הצעת מחיר נירו לוי").
    wording,
    // The package's numbers written by hand (custom.text.tiles): drawn instead of the counted lines of
    // package.includes, which stay the system's counts.
    ...(parts.tiles ? { tiles: parts.tiles } : {}),
    // The wording's version (app/legal.js): the stored text is what this document shows for good.
    legalVersion: docType.signable ? LEGAL_VERSION : null,
    selection: sel,
    ...extra,
  };
}

// The text parts of a selection's document as the regular wording has them (the builder's editors
// start from them; "הכנת חוזה עם AI" and Claude see them numbered: app/contract-text.js numberedText).
// The selection's own custom.text is left out.
export function regularText(selection, client = {}) {
  const sel = normalizeSelection(selection);
  const { text, ...c } = sel.custom || {};
  return docParts({ ...sel, custom: c }, client).regular;
}

export const NO_INFLUENCER = 'בלי משפיענים';

// The name after "הצעת מחיר" on the cover. The old documents were named by their influencer
// ("הצעת מחיר נירו לוי - ALL IN ONE"). With no influencer, or one still to be chosen, the client's
// business (or name) when given; else nothing ("הצעת מחיר").
function coverNameOf(sel, client) {
  const clean = (v) => String(v || '').replace(BIDI, '').replace(/\s+/g, ' ').trim();
  if (!noInfluencer(sel) && (sel.custom?.influencerName || sel.custom?.alsoInfluencers)) return shownInfluencerText(sel);
  if (!noInfluencer(sel) && !isChoice(sel.influencer)) return INFLUENCERS[sel.influencer].name;
  return clean(client.company) || clean(client.name);
}
const ils = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
export function formatILS(agorot) {
  return `${ils.format(agorot / 100)} ₪`;
}
