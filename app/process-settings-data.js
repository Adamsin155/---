// The settings of the management table's steps, as data (app/process-settings.js; docs/ops.md, section 166;
// supabase/migrations/20270103110000_owners_v16.sql). The database stamps who and when, and decides who
// writes (the managers and the owners). Each function returns plain rows, or throws an Error with a
// Hebrew message.
import { supabase } from './supa.js';
import { SETTINGS_TABLE, SETTINGS_COLS, settingRow } from './process-settings.js';

export const SETTINGS_WORDS = {
  missing: 'מסך ההגדרות עוד לא הופעל במערכת.',
  denied: 'רק מנהלים ובעלים משנים הגדרות.',
  load: 'ההגדרות לא נטענו. נסו שוב.',
  save: 'השינוי לא נשמר. נסו שוב.',
};
const missingTable = (e) => ['42P01', 'PGRST205'].includes(e?.code) || /does not exist|Could not find the table/i.test(String(e?.message || ''));
function fail(error, words) {
  const text = missingTable(error) ? SETTINGS_WORDS.missing : error?.code === '42501' ? SETTINGS_WORDS.denied : words;
  return Object.assign(new Error(text), { code: error?.code || 'error', missing: missingTable(error) });
}

// On a given client (the page's supabase, or a fake in the tests).
export function makeSettingsData(db) {
  // Every row (a few dozen at most). Before the migration: [] and `missing`, so the screens use the defaults.
  async function loadSettings() {
    const { data, error } = await db.from(SETTINGS_TABLE).select(SETTINGS_COLS).order('step', { ascending: true });
    if (error) { if (missingTable(error)) return Object.assign([], { missing: true }); throw fail(error, SETTINGS_WORDS.load); }
    return data || [];
  }
  // One step: { step, owner, target_days, label } (an empty field goes back to the default).
  async function saveSetting(input) {
    const { row, error: bad } = settingRow(input);
    if (bad) throw Object.assign(new Error(bad), { code: 'invalid' });
    const { data, error } = await db.from(SETTINGS_TABLE).upsert(row, { onConflict: 'step' }).select(SETTINGS_COLS).single();
    if (error) throw fail(error, SETTINGS_WORDS.save);
    return data;
  }
  return { loadSettings, saveSetting };
}

const live = makeSettingsData(supabase);
export const loadSettings = live.loadSettings;
export const saveSetting = live.saveSetting;
