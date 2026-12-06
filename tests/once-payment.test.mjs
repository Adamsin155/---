// One-time charges in a contract (custom.once; the owner, 6.12.2026; docs/ops.md, section 157):
// Ofir's old builder wrote "40,000 חד פעמי בהעברה מראש" and "15 סרטונים של נטלי 25,000 + 3 סטוריז
// 6,000 לסטורי"; the new one gave such a contract a price of 0. Run: node --test tests/once-payment.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptySelection, validateSelection, normalizeSelection, computeTotals, buildQuoteModel } from '../app/pricing.js';

const natali = () => ({ ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'natali' });
const clause21 = (m) => m.legal[1].items[0];

test('only a one-time payment: the price is the one-time sum, never 0 a month', () => {
  const sel = normalizeSelection({ ...natali(), custom: { price: 0, once: [{ label: 'תמורה לכל תקופת ההתקשרות', amount: 4000000 }] } });
  assert.doesNotThrow(() => validateSelection(sel));
  const t = computeTotals(sel);
  assert.equal(t.monthlyNet, 0);
  assert.equal(t.onceNet, 4000000);
  assert.equal(t.onceGross, 4000000 + Math.round(4000000 * 18 / 100));
  assert.equal(t.termGross, t.onceGross);
  const m = buildQuoteModel(sel, { name: 'לקוח לדוגמה' });
  assert.match(clause21(m), /40,000 ₪ \+ מע״מ כחוק, בתשלום חד פעמי, עבור כל תקופת ההתקשרות \(12 חודשים\)/);
  assert.doesNotMatch(m.legal[1].items.join(' '), /0 ₪ לחודש|חיוב חודשי|12 התשלומים החודשיים/);
  assert.deepEqual(m.onceLines, [{ label: 'תמורה לכל תקופת ההתקשרות', qty: null, amount: 4000000 }]);
});

test('monthly plus one-time items: both in the price clause and in the totals', () => {
  const sel = normalizeSelection({ ...natali(), custom: { price: 390000, once: [
    { label: 'סרטונים שנטלי מצלמת בעצמה, כולל זכויות שימוש לשנה', qty: 15, amount: 2500000 },
    { label: 'סטורי בעמוד של נטלי דדון', qty: 3, amount: 1800000 },
  ] } });
  validateSelection(sel);
  const t = computeTotals(sel);
  assert.equal(t.monthlyNet, 390000);
  assert.equal(t.onceNet, 4300000);
  assert.equal(t.termNet, 390000 * 12 + 4300000);
  const m = buildQuoteModel(sel, {});
  assert.match(clause21(m), /^התמורה עבור החבילה הינה 3,900 ₪ לחודש \+ מע״מ כחוק, למשך 12 חודשים\. בנוסף, תשולם תמורה חד פעמית בסך 43,000 ₪/);
  assert.match(clause21(m), /15 סרטונים שנטלי מצלמת בעצמה/);
});

test('a contract without one-time charges keeps its totals and words exactly', () => {
  const sel = normalizeSelection({ ...natali(), custom: { price: 390000 } });
  const t = computeTotals(sel);
  assert.deepEqual(Object.keys(t), ['monthlyList', 'discount', 'monthlyNet', 'monthlyVat', 'monthlyGross', 'termNet', 'termVat', 'termGross']);
  const m = buildQuoteModel(sel, {});
  assert.equal(clause21(m), 'התמורה עבור החבילה הינה 3,900 ₪ לחודש + מע״מ כחוק, למשך 12 חודשים.');
  assert.equal('onceLines' in m, false);
});

test('validation: an amount, a label, at most 10; empty lines dropped', () => {
  assert.throws(() => validateSelection({ ...natali(), custom: { once: [{ label: 'x', amount: 0 }] } }));
  assert.throws(() => validateSelection({ ...natali(), custom: { once: [{ label: '', amount: 100000 }] } }));
  assert.throws(() => validateSelection({ ...natali(), custom: { once: [{ label: 'x', amount: 100000, monthly: 1 }] } }));
  assert.throws(() => validateSelection({ ...natali(), custom: { once: Array.from({ length: 11 }, () => ({ label: 'x', amount: 100000 })) } }));
  const n = normalizeSelection({ ...natali(), custom: { once: [{ label: '  ', amount: 100000 }, { label: 'אתר', amount: 0 }] } });
  assert.equal(n.custom, undefined);
});

// The AI's free mode (6.12.2026): the answer's one-time lines reach the builder.
import { validateFreeResult, applyFreeDraft } from '../app/contract-ai-logic.js';
test('AI free mode: "40,000 חד פעמי" is a one-time payment and a monthly price of 0, not a question', () => {
  const { result, dropped } = validateFreeResult({ drafts: [{ title: 'נטלי חד פעמי', docType: 'agreement', influencer: 'natali', monthlyPrice: 0, once: [{ label: 'תמורה לכל תקופת ההתקשרות', qty: null, amount: 4000000 }], specialClauses: ['התשלום יתבצע בהעברה בנקאית מראש, עם החתימה על ההסכם.'] }], questions: [], notes: null });
  assert.deepEqual(dropped, []);
  const d = result.drafts[0];
  assert.equal(d.monthlyPrice, 0);
  assert.deepEqual(d.once, [{ label: 'תמורה לכל תקופת ההתקשרות', amount: 4000000 }]);
  const applied = applyFreeDraft({ ...emptySelection(), docType: 'agreement' }, d);
  assert.equal(applied.questions.some((q) => /המחיר החודשי/.test(q)), false);
  const sel = normalizeSelection(applied.selection);
  validateSelection(sel);
  const t = computeTotals(sel);
  assert.equal(t.monthlyNet, 0);
  assert.equal(t.onceNet, 4000000);
  const m = buildQuoteModel(sel, {});
  assert.match(m.legal[1].items[0], /40,000 ₪ \+ מע״מ כחוק, בתשלום חד פעמי/);
  assert.match(m.legal[1].items[1], /בהעברה בנקאית מראש/);
});

test('AI free mode: priced one-time items next to a monthly price; a bad sum is said and left out', () => {
  const { result, dropped } = validateFreeResult({ drafts: [{ influencer: 'natali', monthlyPrice: 390000, once: [
    { label: 'סרטונים שנטלי מצלמת בעצמה', qty: 15, amount: 2500000 }, { label: 'סטורי', qty: 3, amount: 1800000 }, { label: 'שגוי', amount: 5 },
  ] }] });
  assert.equal(result.drafts[0].once.length, 2);
  assert.ok(dropped.some((x) => /שגוי ולא הוזן/.test(x.text)));
  const sel = normalizeSelection(applyFreeDraft(emptySelection(), result.drafts[0]).selection);
  assert.equal(computeTotals(sel).onceNet, 4300000);
});
