// supabase/migrations/20261228100000_once_payment.sql in a real Postgres (tests/sql/pg.mjs; docs/ops.md,
// section 157): the sentence the signer approves says a one-time payment as one, and stays word for word
// the same for every document without one. The models come from the pricing engine itself.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, migrationSql } from './pg.mjs';
import { emptySelection, normalizeSelection, buildQuoteModel } from '../../app/pricing.js';

let db;
let oldText;
const consent = async (model) => (await db.query('select public.consent_text_for($1::jsonb) as t', [JSON.stringify(model)])).rows[0].t;
const model = (custom) => ({ ...buildQuoteModel(normalizeSelection({ ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'natali', ...(custom ? { custom } : {}) }), { name: 'לקוח', company: 'עסק לדוגמה בע״מ', companyId: '512345678' }), number: 'AST-1' });

before(async () => {
  db = await freshDatabase();
  // Every migration but this one ran: the sentence of before, for the comparison.
  oldText = await consent(model({ price: 390000 }));
  await db.exec(migrationSql('20261228100000_once_payment.sql'));
  await db.exec(migrationSql('20261228100000_once_payment.sql')); // runs again safely
});

test('without a one-time charge: the very same words as before', async () => {
  assert.equal(await consent(model({ price: 390000 })), oldText);
  assert.match(oldText, /3,900 ₪ לחודש \+ מע״מ/);
});

test('paid once only: never "0 ₪ לחודש"', async () => {
  const t = await consent(model({ price: 0, once: [{ label: 'תמורה לכל תקופת ההתקשרות', amount: 4000000 }] }));
  assert.match(t, /40,000 ₪ \+ מע״מ בתשלום חד פעמי \(47,200 ₪ כולל מע״מ\), עבור 12 חודשים \(סה״כ 47,200 ₪ כולל מע״מ\)/);
  assert.doesNotMatch(t, /לחודש/);
});

test('monthly and one-time: both said', async () => {
  const t = await consent(model({ price: 390000, once: [{ label: 'סטורי', qty: 3, amount: 1800000 }] }));
  assert.match(t, /3,900 ₪ לחודש \+ מע״מ \(4,602 ₪ כולל מע״מ\) ובנוסף תשלום חד פעמי של 18,000 ₪ \+ מע״מ \(21,240 ₪ כולל מע״מ\), בהתחייבות ל־12 חודשים/);
});
