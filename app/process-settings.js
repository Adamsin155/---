// The settings of the management table's steps (the owner, 30.12.2026; docs/ops.md, section 166):
// per step (the stable ids of app/process-table.js, e.g. 'sched.cmd'), who owns it, its target in
// business days and the name it shows, changed by the managers and the owners on the settings screen
// (owner.html#settings) without a programmer. The rows are public.process_settings
// (20270103110000_owners_v16.sql): a row only where something was changed, and an empty field keeps
// the default. The defaults stay where they are: the steps and their names in the table's own module,
// the targets in the late rules, the owners below (the owner's list of 30.12.2026).
//
// Pure: no DOM, no network (tests/process-settings.test.mjs). How another module reads it:
//   const s = settingsFor('char.done', { owner: 'ofir', target_days: 3, label: 'אפיון בוצע' }, rows);
//   s.owners (person keys), s.ownerText ('אופיר'), s.target_days, s.label, s.changed.{owner,target,label}
// `rows` are the table's rows (loadSettings in app/process-settings-data.js); with none, the defaults.
import { PEOPLE, ACCESS_PAIR, EDIT_TIMING } from './protocol.js';
import { isManager } from './manager-rules.js';

export const SETTINGS_TABLE = 'process_settings';
export const SETTINGS_COLS = 'step, owner, target_days, label, updated_by, updated_at';
export const LABEL_MAX = 40;
export const TARGET_MAX = 60;

// Who owns each step by default, as person keys: exactly Ofir's table ("ניהול תהליכים", the owners of each
// domain, ST[].own in his logic.js; the owner, 30.12.2026: "בדיוק כמו האיפיון של אופיר"). Every step of a
// domain has the domain's owners. Adam (an owner account, no person) and Semion are left out: the owners and
// the managers see and mark everything anyway, and Semion is never on the table. Complaints have five
// owners, one more than the settings screen lets anyone save (settingRow: 4; the database's check too).
const D = (keys) => keys.join(',');
const OFIR_OWNERS = {
  pkg: D(['omer']),
  sales: D(['stav']),
  char: D(['ofir']),
  sched: D(['irit']),
  setup: D(['amit', 'ilai', ...ACCESS_PAIR]),
  scripts: D(['omer']),
  shoot: D(['lior']),
  edit: D([EDIT_TIMING, ...ACCESS_PAIR]),
  ops: D(['irit', 'ilai', ...ACCESS_PAIR]),
  complaints: D(['irit', ...ACCESS_PAIR, 'lior', 'ofir']),
  keep: D(['stav']),
};
const PKG_STEPS = ['pkg.videos', 'pkg.graphics', 'pkg.shootdays', 'pkg.campaign', 'pkg.contract', 'pkg.influencers', 'pkg.extras'];
const STEP_IDS_OWNED = [...PKG_STEPS, 'sales.paid', 'sales.charcall', 'char.done', 'char.access', 'sched.date', 'sched.cmd',
  'setup.gfx', 'setup.pages', 'setup.metricool', 'scripts.written', 'scripts.zoom', 'scripts.ok', 'shoot.confirm', 'shoot.done',
  'edit.edited', 'edit.sent', 'edit.approved', 'ops.gantt', 'ops.scheduled', 'ops.campaign', 'ops.talk', 'complaints', 'keep.upgrade'];
// A step whose owners are not its whole domain's (the owner, 30.12.2026, v17: the accesses are Anna's, Nadia's
// and Ofir's together, app/owners-v17.js; the same in private.process_default_owner,
// 20270103140000_access_owners.sql).
const STEP_OWNERS = { 'char.access': D(['ofir', ...ACCESS_PAIR]) };
export const DEFAULT_OWNERS = Object.fromEntries(STEP_IDS_OWNED.map((id) => [id, STEP_OWNERS[id] || OFIR_OWNERS[id === 'complaints' ? 'complaints' : id.split('.')[0]]]));
// The protocol process behind a step (until 30.12.2026 its owners were the step's default owners).
export const OWNER_PROCS = {
  'sales.paid': 'p01', 'sales.charcall': 'p03', 'char.done': 'p04', 'char.access': 'p05', 'sched.date': 'p11',
  'setup.gfx': 'p07', 'setup.pages': 'p08', 'setup.metricool': 'p06', 'scripts.written': 'p12', 'scripts.zoom': 'p13',
  'ops.gantt': 'p29', 'ops.scheduled': 'p28', 'ops.campaign': 'p30',
};

// The steps the settings screen lists, in the table's order, with each domain's target in business days
// (the owner's list of 30.12.2026; the same ids and words as app/process-table.js, which stays the source:
// at the merge the screen may take its STEPS instead). `target`: null where the domain has none.
export const SETTINGS_DOMAINS = [
  // The package (Omer's in Ofir's table): its counts come from the system; its owner may still be changed.
  { key: 'pkg', name: 'חבילה', target: null, steps: [['pkg.videos', 'סרטונים'], ['pkg.graphics', 'גרפיקות'], ['pkg.shootdays', 'ימי צילום'], ['pkg.campaign', 'עשינו קמפיין'], ['pkg.contract', 'חוזה'], ['pkg.influencers', 'משפיענים'], ['pkg.extras', 'תוספות']] },
  { key: 'sales', name: 'מכירות', target: null, steps: [['sales.paid', 'סליקה וחוזה'], ['sales.charcall', 'קביעת שיחת אפיון']] },
  { key: 'char', name: 'אפיון', target: 3, steps: [['char.done', 'אפיון בוצע'], ['char.access', 'גישות התקבלו']] },
  { key: 'sched', name: 'קביעת יום צילום', target: 10, steps: [['sched.date', 'תאריך סגור עם כולם'], ['sched.cmd', 'פקודה להתחיל תסריטים']] },
  { key: 'setup', name: 'הקמה', target: 4, steps: [['setup.gfx', 'גרפיקות ראשונות'], ['setup.pages', 'עיצוב עמודים'], ['setup.metricool', 'חיבור למטריקול']] },
  { key: 'scripts', name: 'תסריטים', target: 7, steps: [['scripts.written', 'התסריטים נכתבו'], ['scripts.zoom', 'זום עם הלקוח'], ['scripts.ok', 'אישור בכתב']] },
  { key: 'shoot', name: 'יום צילום', target: 0, steps: [['shoot.confirm', 'אישור הגעה יום לפני'], ['shoot.done', 'צולם והחומרים אצלנו']] },
  { key: 'edit', name: 'עריכה', target: 14, steps: [['edit.edited', 'נערך'], ['edit.sent', 'נשלח ללקוח'], ['edit.approved', 'הלקוח אישר']] },
  { key: 'ops', name: 'ניהול שוטף', target: null, steps: [['ops.gantt', 'גאנט מאושר'], ['ops.scheduled', 'תכנים מתוזמנים'], ['ops.campaign', 'קמפיין פעיל'], ['ops.talk', 'מתי דיברנו לאחרונה']] },
  { key: 'complaints', name: 'תלונות לקוח', target: null, steps: [['complaints', 'תלונות']] },
  { key: 'keep', name: 'שימור', target: null, steps: [['keep.upgrade', 'הצעת שדרוג']] },
];
export const SETTINGS_STEPS = SETTINGS_DOMAINS.flatMap((d) => d.steps.map(([id, label]) => ({ id, label, domain: d.key, domainName: d.name, target: d.target })));

// Who may change the settings: the managers and the owners (public.is_manager() in the database).
export const canEditSettings = (viewer) => isManager(viewer);

const STEP_RE = /^[a-z]+(\.[a-z0-9]+)?$/;
export const isStepId = (s) => typeof s === 'string' && s.length <= 40 && STEP_RE.test(s);
// "anna,nadia" -> ['anna', 'nadia'] (unknown keys are kept out); an array as it is.
export function ownersOf(text) {
  const list = Array.isArray(text) ? text : String(text || '').split(',');
  return [...new Set(list.map((x) => String(x).trim()).filter((k) => PEOPLE[k] && !PEOPLE[k].left && k !== 'editor'))];
}
export const ownerNames = (owners) => ownersOf(owners).map((k) => PEOPLE[k].name).join(', ');
// Who can be picked as an owner on the screen: everyone on the team who has not left.
export const OWNER_CHOICES = () => Object.values(PEOPLE).filter((p) => p.key !== 'editor' && !p.left).map((p) => ({ key: p.key, name: p.name }));

const n0 = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const text = (v) => { const s = String(v ?? '').trim(); return s || null; };

// The latest row per step (the table holds one; a list read twice keeps the newer).
export function settingsByStep(rows = []) {
  const out = new Map();
  for (const r of rows || []) {
    if (!r || !isStepId(r.step)) continue;
    const was = out.get(r.step);
    if (!was || String(r.updated_at || '') >= String(was.updated_at || '')) out.set(r.step, r);
  }
  return out;
}

// One step: its defaults with what was changed on top. `defaults`: { owner, target_days, label }
// (owner as keys, a list or "a,b"; DEFAULT_OWNERS when none is given).
export function settingsFor(step, defaults = {}, rows = []) {
  const row = (rows instanceof Map ? rows : settingsByStep(rows)).get(step) || null;
  const baseOwners = ownersOf(defaults.owner ?? DEFAULT_OWNERS[step] ?? '');
  const setOwners = row && text(row.owner) ? ownersOf(row.owner) : [];
  const owners = setOwners.length ? setOwners : baseOwners;
  const t = row ? n0(row.target_days) : null;
  const target = Number.isInteger(t) && t >= 0 && t <= TARGET_MAX ? t : n0(defaults.target_days);
  const label = (row && text(row.label)) || text(defaults.label) || step;
  return {
    step, owners, ownerText: ownerNames(owners), target_days: Number.isInteger(target) ? target : null, label,
    defaults: { owners: baseOwners, target_days: n0(defaults.target_days), label: text(defaults.label) || step },
    changed: { owner: setOwners.length > 0 && setOwners.join() !== baseOwners.join(), target: Number.isInteger(t) && t !== n0(defaults.target_days), label: !!(row && text(row.label) && text(row.label) !== text(defaults.label)) },
    updated_by: row?.updated_by || null, updated_at: row?.updated_at || null,
  };
}

// Every step of a list (B's STEPS: [{ id, label, ... }], with a domain's target where it has one).
export const allSettings = (steps = [], rows = [], targetOf = () => null) => {
  const by = settingsByStep(rows);
  return steps.map((s) => settingsFor(s.id, { owner: s.owner, label: s.label, target_days: targetOf(s) }, by));
};

// What the screen sends, checked here as the database checks it. Empty fields go back to the default.
// Returns { row } or { error } (Hebrew).
export function settingRow({ step, owner = null, target_days = null, label = null } = {}) {
  if (!isStepId(step)) return { error: 'שלב לא מוכר.' };
  const keys = owner === null || owner === '' ? [] : ownersOf(owner);
  if (owner && !keys.length) return { error: 'צריך לבחור אחראי מהצוות.' };
  if (keys.length > 4) return { error: 'אפשר עד 4 אחראים לשלב.' };
  const t = n0(target_days);
  if (t !== null && !(Number.isInteger(t) && t >= 0 && t <= TARGET_MAX)) return { error: `היעד הוא מספר ימי עבודה, 0 עד ${TARGET_MAX}.` };
  const l = text(label);
  if (l && l.length > LABEL_MAX) return { error: `השם עד ${LABEL_MAX} תווים.` };
  return { row: { step, owner: keys.length ? keys.join(',') : null, target_days: t, label: l } };
}
