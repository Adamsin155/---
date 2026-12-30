// "הגדרות שלבים" (the owner, 30.12.2026; docs/ops.md, section 166): the managers and the owners change,
// per step of the management table, who owns it, its target in business days and its name, without a
// programmer. One row per step, grouped by domain; "שינוי" opens three fields and "שמירה". An empty field
// is the default. The words and the checks: app/process-settings.js; the rows: app/process-settings-data.js.
import { h, fill } from './protocol-ui.js';
import { SETTINGS_DOMAINS, SETTINGS_STEPS, settingsByStep, settingsFor, OWNER_CHOICES, ownerNames, canEditSettings, TARGET_MAX, LABEL_MAX } from './process-settings.js';
import { loadSettings, saveSetting } from './process-settings-data.js';

const daysText = (n) => (n === null || n === undefined ? 'בלי יעד' : n === 0 ? 'ביום עצמו' : n === 1 ? 'יום עבודה אחד' : `${n} ימי עבודה`);

// el: the section to draw into. Returns { reload, render }.
export function mountProcessSettings(el, { viewer, toast = () => {} }) {
  let rows = null; // null: loading; [] with `missing`: not in the database yet
  let failed = '';
  let open = null; // the step whose fields are open
  let busy = false;
  const mayEdit = () => canEditSettings(viewer());
  async function reload() {
    failed = '';
    render();
    try { rows = await loadSettings(); } catch (err) { rows = []; failed = err.message; }
    render();
  }
  async function save(step, form) {
    if (busy) return;
    const f = new FormData(form);
    busy = true;
    try {
      const row = await saveSetting({ step, owner: f.get('owner') || null, target_days: f.get('target') ?? null, label: f.get('label') || null });
      rows = [...(rows || []).filter((r) => r.step !== step), row];
      open = null;
      toast('השינוי נשמר.');
    } catch (err) {
      const msg = form.querySelector('.ps-err');
      if (msg) msg.textContent = err.message;
      busy = false;
      return;
    }
    busy = false;
    render();
  }
  async function reset(step) {
    if (busy) return;
    busy = true;
    try {
      const row = await saveSetting({ step, owner: null, target_days: null, label: null });
      rows = [...(rows || []).filter((r) => r.step !== step), row];
      open = null;
      toast('חזר לברירת המחדל.');
    } catch (err) { toast(err.message); }
    busy = false;
    render();
  }
  function stepRow(s, by, edit) {
    const cur = settingsFor(s.id, { label: s.label, target_days: s.target }, by);
    const changed = cur.changed.owner || cur.changed.target || cur.changed.label;
    const id = `ps-${s.id.replace('.', '-')}`;
    const summary = h('div', { class: 'ps-row-main' },
      h('span', { class: 'ps-name' }, cur.label, changed ? h('span', { class: 'ps-tag' }, 'שונה') : null),
      h('span', { class: 'ps-meta' },
        h('span', {}, `אחראי: ${cur.ownerText || 'לא נקבע'}`),
        s.target !== null || cur.changed.target ? h('span', {}, `יעד: ${daysText(cur.target_days)}`) : null),
      edit ? h('button', {
        type: 'button', class: 'btn btn-sm btn-ghost ps-edit', 'aria-expanded': String(open === s.id), 'aria-controls': `${id}-f`,
        'aria-label': `שינוי: ${cur.label}`, onclick: () => { open = open === s.id ? null : s.id; render(); el.querySelector(`#${id}-f select`)?.focus(); },
      }, open === s.id ? 'סגירה' : 'שינוי') : null);
    if (!edit || open !== s.id) return h('li', { class: 'ps-row', 'data-step': s.id }, summary);
    const row = by.get(s.id) || {};
    const form = h('form', {
      class: 'ps-form', id: `${id}-f`, novalidate: true, onsubmit: (ev) => { ev.preventDefault(); save(s.id, ev.currentTarget); },
    },
    h('label', { class: 'ps-field' }, h('span', {}, 'אחראי'),
      h('select', { class: 'input', name: 'owner' },
        h('option', { value: '', selected: !row.owner }, `ברירת מחדל: ${ownerNames(cur.defaults.owners) || 'לא נקבע'}`),
        ...OWNER_CHOICES().map((p) => h('option', { value: p.key, selected: row.owner === p.key }, p.name)))),
    s.target !== null ? h('label', { class: 'ps-field' }, h('span', {}, 'יעד בימי עבודה'),
      h('input', { class: 'input num', name: 'target', type: 'number', inputmode: 'numeric', min: '0', max: String(TARGET_MAX), step: '1', dir: 'ltr', value: row.target_days ?? '', placeholder: String(s.target) })) : null,
    h('label', { class: 'ps-field' }, h('span', {}, 'השם במסך'),
      h('input', { class: 'input', name: 'label', type: 'text', maxlength: String(LABEL_MAX), autocomplete: 'off', value: row.label || '', placeholder: s.label })),
    h('p', { class: 'ps-err', role: 'alert' }),
    h('div', { class: 'ps-acts' },
      h('button', { type: 'submit', class: 'btn k-btn-navy' }, 'שמירה'),
      changed ? h('button', { type: 'button', class: 'btn-text', onclick: () => reset(s.id) }, 'החזרה לברירת המחדל') : null),
    h('p', { class: 'hint' }, 'שדה ריק נשאר כברירת המחדל.'));
  return h('li', { class: 'ps-row is-open', 'data-step': s.id }, summary, form);
  }
  function render() {
    // The page's own heading says what this is (owner.js VIEW_TITLES.settings): no second title here.
    const head = [h('h2', { class: 'sr-only', id: 'ps-h', tabindex: '-1' }, 'הגדרות שלבים')];
    if (rows === null) { fill(el, ...head, h('p', { class: 'muted', role: 'status' }, 'טוען…')); return; }
    const edit = mayEdit() && !rows.missing && !failed;
    const by = settingsByStep(rows);
    fill(el, ...head,
      rows.missing ? h('p', { class: 'note', role: 'status' }, 'מסך ההגדרות עוד לא הופעל במערכת. עד אז מוצגות ברירות המחדל.') : null,
      failed ? h('p', { class: 'note', role: 'alert' }, failed) : null,
      ...SETTINGS_DOMAINS.map((d) => h('section', { class: 'ps-domain', 'aria-label': d.name },
        h('h3', { class: 'ps-dh' }, d.name, d.target !== null ? h('span', { class: 'ps-dt' }, ` · ${daysText(d.target)}`) : null),
        h('ul', { class: 'ps-list' }, ...SETTINGS_STEPS.filter((s) => s.domain === d.key).map((s) => stepRow(s, by, edit))))));
  }
  reload();
  return { reload, render };
}
