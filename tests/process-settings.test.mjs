// The settings of the management table's steps (the owner, 30.12.2026; docs/ops.md, section 166):
// settingsFor (defaults with the changes on top), settingRow (what the screen may send), who may change
// them, the data module on a fake client, and the screen's place in owner.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SETTINGS_TABLE, SETTINGS_STEPS, SETTINGS_DOMAINS, DEFAULT_OWNERS, LABEL_MAX, TARGET_MAX, canEditSettings, isStepId,
  ownersOf, ownerNames, OWNER_CHOICES, settingsByStep, settingsFor, allSettings, settingRow,
} from '../app/process-settings.js';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the steps: stable ids, every one with a default owner, the domains\' targets', () => {
  assert.equal(SETTINGS_TABLE, 'process_settings');
  assert.ok(SETTINGS_STEPS.length >= 20);
  for (const s of SETTINGS_STEPS) {
    assert.ok(isStepId(s.id), s.id);
    assert.ok(ownersOf(DEFAULT_OWNERS[s.id]).length > 0, `${s.id} has an owner`);
    assert.ok(s.label.length <= LABEL_MAX, s.id);
  }
  assert.equal(new Set(SETTINGS_STEPS.map((s) => s.id)).size, SETTINGS_STEPS.length);
  assert.deepEqual(SETTINGS_DOMAINS.filter((d) => d.target !== null).map((d) => [d.key, d.target]), [['char', 3], ['sched', 10], ['setup', 4], ['scripts', 7], ['shoot', 0], ['edit', 14]]);
  assert.equal(isStepId('Bad Step'), false);
  assert.equal(isStepId('x'.repeat(41)), false);
});

test('owners: keys of people on the team; names for the screen; who left is not offered', () => {
  assert.deepEqual(ownersOf('anna, nadia,nobody'), ['anna', 'nadia']);
  assert.deepEqual(ownersOf(['ofir', 'ofir']), ['ofir']);
  assert.deepEqual(ownersOf('noam'), []); // left on 10.11.2026
  assert.deepEqual(ownersOf('editor'), []);
  assert.equal(ownerNames('anna,nadia'), 'אנה, נדיה');
  const keys = OWNER_CHOICES().map((p) => p.key);
  assert.ok(keys.includes('stav') && keys.includes('amit'));
  assert.ok(!keys.includes('noam') && !keys.includes('editor'));
});

test('settingsFor: the defaults when nothing was changed; a changed field on top; an empty field keeps the default', () => {
  const d = { owner: 'ofir', target_days: 3, label: 'אפיון בוצע' };
  const none = settingsFor('char.done', d, []);
  assert.deepEqual([none.owners, none.ownerText, none.target_days, none.label], [['ofir'], 'אופיר', 3, 'אפיון בוצע']);
  assert.deepEqual(none.changed, { owner: false, target: false, label: false });
  assert.equal(none.updated_by, null);
  const rows = [{ step: 'char.done', owner: 'shiel', target_days: 5, label: null, updated_by: 'boss@x', updated_at: '2026-12-30T08:00:00Z' }];
  const s = settingsFor('char.done', d, rows);
  assert.deepEqual([s.owners, s.target_days, s.label], [['shiel'], 5, 'אפיון בוצע']);
  assert.deepEqual(s.changed, { owner: true, target: true, label: false });
  assert.deepEqual(s.defaults, { owners: ['ofir'], target_days: 3, label: 'אפיון בוצע' });
  assert.equal(s.updated_by, 'boss@x');
  // Only the name changed.
  const l = settingsFor('char.done', d, [{ step: 'char.done', owner: null, target_days: null, label: 'פגישת אפיון' }]);
  assert.deepEqual([l.owners, l.target_days, l.label, l.changed.label, l.changed.owner], [['ofir'], 3, 'פגישת אפיון', true, false]);
  // Without defaults: Ofir's table (30.12.2026), and the id as its name.
  const bare = settingsFor('char.access');
  assert.deepEqual([bare.owners, bare.target_days, bare.label], [['ofir', 'anna', 'nadia'], null, 'char.access']); // v17: the accesses
  // A bad row (an owner who is not on the team, a target out of range) does not break the default.
  const bad = settingsFor('char.done', d, [{ step: 'char.done', owner: 'nobody', target_days: 999 }]);
  assert.deepEqual([bad.owners, bad.target_days], [['ofir'], 3]);
  // Another step's row changes nothing here.
  assert.deepEqual(settingsFor('char.done', d, [{ step: 'sched.date', owner: 'lior' }]).owners, ['ofir']);
});

test('the newest row of a step wins; rows read as a map work too; allSettings for a list of steps', () => {
  const rows = [
    { step: 'sched.cmd', owner: 'lior', updated_at: '2026-12-30T08:00:00Z' },
    { step: 'sched.cmd', owner: 'ofir', updated_at: '2026-12-30T09:00:00Z' },
    { step: 'Bad', owner: 'ofir' },
  ];
  const by = settingsByStep(rows);
  assert.deepEqual([...by.keys()], ['sched.cmd']);
  assert.deepEqual(settingsFor('sched.cmd', {}, by).owners, ['ofir']);
  const all = allSettings([{ id: 'sched.cmd', label: 'פקודה' }, { id: 'edit.edited', label: 'נערך' }], rows, (s) => (s.id === 'edit.edited' ? 14 : null));
  assert.deepEqual(all.map((s) => [s.step, s.owners.join(), s.target_days, s.label]), [['sched.cmd', 'ofir', null, 'פקודה'], ['edit.edited', 'yariv,anna,nadia', 14, 'נערך']]);
});

test('settingRow: checked as the database checks it; empty fields go back to the default', () => {
  assert.deepEqual(settingRow({ step: 'char.done', owner: 'shiel', target_days: '5', label: '  פגישת אפיון ' }), { row: { step: 'char.done', owner: 'shiel', target_days: 5, label: 'פגישת אפיון' } });
  assert.deepEqual(settingRow({ step: 'char.done', owner: '', target_days: '', label: '' }), { row: { step: 'char.done', owner: null, target_days: null, label: null } });
  assert.deepEqual(settingRow({ step: 'char.access', owner: ['nadia', 'anna'] }).row.owner, 'nadia,anna');
  assert.equal(settingRow({ step: 'Bad Step' }).error, 'שלב לא מוכר.');
  assert.equal(settingRow({ step: 'char.done', owner: 'nobody' }).error, 'צריך לבחור אחראי מהצוות.');
  assert.equal(settingRow({ step: 'char.done', owner: 'irit,lior,ofir,ilai,anna' }).error, 'אפשר עד 4 אחראים לשלב.');
  for (const t of ['-1', '61', '2.5', 'abc']) assert.equal(settingRow({ step: 'char.done', target_days: t }).error, `היעד הוא מספר ימי עבודה, 0 עד ${TARGET_MAX}.`, t);
  assert.equal(settingRow({ step: 'char.done', target_days: '0' }).row.target_days, 0);
  assert.equal(settingRow({ step: 'char.done', label: 'א'.repeat(41) }).error, `השם עד ${LABEL_MAX} תווים.`);
});

test('who may change them: the owners and the managers (Nadia and Anna too); the staff only read', () => {
  assert.equal(canEditSettings({ me: null, scope: 'office', owner: true }), true);
  for (const me of ['irit', 'ofir', 'lior', 'nadia', 'anna']) assert.equal(canEditSettings({ me, scope: 'office' }), true, me);
  for (const me of ['ilai', 'yariv', 'amit', 'eli', 'stav']) assert.equal(canEditSettings({ me, scope: 'own' }), false, me);
  assert.equal(canEditSettings(null), false);
  assert.equal(canEditSettings({ error: 'x' }), false);
  // The database agrees: the same people write (public.is_manager() and Nadia and Anna), the staff read.
  const sql = src('supabase/migrations/20270103110000_owners_v16.sql');
  assert.match(sql, /public\.is_manager\(\) or \(public\.is_staff\(\) and coalesce\(public\.my_person\(\), ''\) in \('nadia', 'anna'\)\)/);
  assert.match(sql, /for select to authenticated using \(public\.is_staff\(\)\)/);
  assert.match(sql, /for insert to authenticated with check \(private\.can_edit_process_settings\(\)\)/);
  assert.doesNotMatch(sql, /for delete/);
});

test('the data module on a fake client: loads the rows, [] before the migration, saves one step, says why it failed', async () => {
  const { makeSettingsData, SETTINGS_WORDS } = await import('../app/process-settings-data.js');
  const calls = [];
  const db = (result) => ({
    from: (t) => {
      const q = {
        select: () => q, order: () => Promise.resolve(result), single: () => Promise.resolve(result),
        upsert: (row, opts) => { calls.push([t, row, opts]); return q; },
      };
      return q;
    },
  });
  assert.deepEqual(await makeSettingsData(db({ data: [{ step: 'char.done' }], error: null })).loadSettings(), [{ step: 'char.done' }]);
  const missing = await makeSettingsData(db({ data: null, error: { code: '42P01' } })).loadSettings();
  assert.deepEqual([[...missing], missing.missing], [[], true]);
  await assert.rejects(makeSettingsData(db({ data: null, error: { code: 'XX' } })).loadSettings(), { message: SETTINGS_WORDS.load });
  const saved = await makeSettingsData(db({ data: { step: 'char.done', owner: 'shiel' }, error: null })).saveSetting({ step: 'char.done', owner: 'shiel' });
  assert.deepEqual(saved, { step: 'char.done', owner: 'shiel' });
  assert.deepEqual(calls.at(-1), ['process_settings', { step: 'char.done', owner: 'shiel', target_days: null, label: null }, { onConflict: 'step' }]);
  await assert.rejects(makeSettingsData(db({ data: null, error: { code: '42501' } })).saveSetting({ step: 'char.done', owner: 'shiel' }), { message: SETTINGS_WORDS.denied });
  await assert.rejects(makeSettingsData(db({})).saveSetting({ step: 'char.done', target_days: 99 }), { code: 'invalid' });
});

test('the screen: a tab of owner.html for the managers, its own styles, plain Hebrew', () => {
  const html = src('owner.html');
  assert.match(html, /id="tab-settings"[^>]*>[\s\S]*?הגדרות שלבים/);
  assert.match(html, /id="view-settings"/);
  assert.match(html, /process-settings\.css/);
  const js = src('app/owner.js');
  assert.match(js, /mountProcessSettings/);
  const ui = src('app/process-settings-ui.js');
  assert.match(ui, /החזרה לברירת המחדל/);
  assert.doesNotMatch(ui, /—/, 'a normal hyphen, not a long dash');
});

// The management table reads the settings (section 166): a step's target moves its domain's target,
// a changed name and owner show on the step; with no rows, the table's own defaults.
test('the table applies the settings: target_days moves the domain target, label and owner show; no rows, no change', async () => {
  const { clientRow, labelsOf, domainDays, domainOf } = await import('../app/process-table.js');
  const NOW = new Date('2026-10-20T10:00:00+03:00');
  const c = { id: 'c0000000-0000-4000-8000-000000000001', name: 'לקוח בדוי', deal_at: '2026-10-19T09:00:00+03:00', status: 'active', deliverables: {}, rounds: [], links: {} };
  const withRows = (rows) => (id, def) => settingsFor(id, def, rows);
  const base = clientRow(c, { checks: {} }, NOW).domains.find((d) => d.key === 'char');
  assert.equal(clientRow(c, { checks: {} }, NOW, { settings: withRows([]) }).domains.find((d) => d.key === 'char').target, base.target);
  const rows = [{ step: 'char.done', target_days: 8, label: 'אפיון הסתיים', owner: 'anna', updated_at: '2026-12-30T10:00:00Z' }];
  const r = clientRow(c, { checks: {} }, NOW, { settings: withRows(rows) });
  const ch = r.domains.find((d) => d.key === 'char');
  assert.ok(ch.target > base.target, `${ch.target} > ${base.target}`);
  assert.equal(r.steps['char.done'].label, 'אפיון הסתיים');
  assert.equal(r.steps['char.done'].owner, 'אנה');
  assert.equal(r.steps['char.access'].owner, undefined); // not changed: the table's own owner
  // The domain judged by one step (editing: "נשלח ללקוח") takes that step's target only.
  const custom = labelsOf(withRows([{ step: 'edit.edited', target_days: 30 }]));
  assert.equal(domainDays(domainOf('edit'), custom), 14);
  assert.equal(domainDays(domainOf('edit'), labelsOf(withRows([{ step: 'edit.sent', target_days: 20 }]))), 20);
  assert.equal(domainDays(domainOf('char'), labelsOf(null)), 3);
});
