// Who may mark or clear a protocol item (public.protocol_checks), by role, as the
// app itself lets them (docs/ops.md, section 18). Generated from app/protocol.js
// into the database's table private.protocol_writers, so the database and the app
// never drift (tests/protocol-writers.test.mjs fails when they do).
//
//   The owner, Irit, Lior and Ofir (SCOPE 'office' in app/protocol.js, and the owner):
//     every key, as the app lets them today.
//   Everyone else (Ilai, Shiel, Eli, the editors), only:
//     - an item of theirs: the item's owners, or its process's (the placeholder
//       'editor' is the editor of that shoot: the client's, or the round's);
//     - "אני על זה" (pNN.claim) on a process they own that has two owners (the card's
//       claim line);
//     - a wait on the client (pNN.wait, pNN.waited) where the card offers it to them
//       (CLIENT_PROCS in app/protocol-ui.js) or the editor's page does (BLOCKS in
//       app/production.js), on a process they have an item in;
//     - the editing pause (p22.pause, p27.pause): the editor of that shoot, or any
//       editor while none is assigned (the card's pause line);
//     - a handoff (pNN.handoff.<who>) out of a process they have an item in;
//     - "תוקן" on a return of Ofir's quality control (p25.fixed.N(.I): the editor of
//       that shoot; p23.fixed.N(.I): Ilai), QA_KINDS in app/office-marks.js;
//     - the few marks their own pages write (EXTRA_MARKS below);
//     - "לדחות…" (pNN.snooze) on a reminder, on any client they see.
//   Nobody outside the office writes imported history (note 'ייבוא').
//   Everything else (Ofir's returns, Lior's decisions, the shoot-day mode, the Zoom's
//   time…) is the office's.
// The status page (approve_item, request_fix), the WhatsApp replies and the signing
// page write through security definer functions, which check their own inputs.
//
//   node scripts/protocol-writers.mjs          print the SQL block
//   node scripts/protocol-writers.mjs --check  exit 1 when the latest migration's block differs
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PROCESSES, EDITORS, SCOPE, CHARACTERIZERS, isRetired } from '../app/protocol.js';
import { QA_KINDS } from '../app/office-marks.js';
import { BLOCKS } from '../app/production.js';
import { ownerSpec } from '../app/owners-v17.js';

// The owners the rows follow: "v17 per Ofir" (app/owners-v17.js; docs/ops.md, section 170), the new system's,
// since the newest block (supabase/at-switch/20270103140100_owners_v17.sql) runs when it opens to all.
// (The v16 block before it, in 20270103110000_protocol_v16.sql, was generated with V17 = false.)
export const V17 = true;
const specOf = (entry) => ownerSpec(entry, V17);
const itemSpec = (i, p) => specOf(i) || specOf(p);

// The card's "ממתין ללקוח" for 'own' roles (app/protocol-ui.js; the test compares
// the two, since that module needs a browser).
export const CLIENT_PROCS = ['p05', 'p07', 'p11', 'p13', 'p23', 'p26', 'p27'];
// The processes with an editing pause line (app/client-card.js pauseLine, app/editor.js).
export const PAUSE_PROCS = ['p22', 'p27'];
// Marks that are not items, written by someone outside the office on their own page.
const CHAR_MARK = { proc: 'p05', persons: [...CHARACTERIZERS] };
export const EXTRA_MARKS = {
  'p22.missing': 'p22', // the editor: something is missing (app/editor.js)
  'p27.fixed': 'p27', // the editor: the client's notes fixed (app/editor.js)
  // Protocol v10 (docs/ops.md, section 58). A mark of a process that is somebody else's names its writers:
  // (v15: Eli's "הבי־רול גמור?" (p17b.brollq), "קיבלתי" and "קראתי את התסריטים" on the briefing (p16.photographer,
  // p16.read) and his notes for the editor (p19b.notes) left with his old steps: his page writes them no more.)
  'p18b.files': 'p18b', // Eli (and Lior, who is the office): the raw material and the chosen take per script (app/shoot.js)
  // Protocol v14 (Ofir: "לאחד"): 5 is one item, p05.got. The characterizer's pages still write these old
  // marks (the end of the characterization, the form's logo, colors and materials: app/characterization.js,
  // app/intake.js); when all of them are resolved they pass p05.got.
  // v16 (30.12.2026): 5 is Anna's and Nadia's, but these marks are still written in the meeting, by whoever
  // characterizes (Shiel too): they name them (CHAR_MARK) instead of 5's owners.
  'p05.access': CHAR_MARK, 'p05.logo': CHAR_MARK, 'p05.colors': CHAR_MARK, 'p05.photos': CHAR_MARK, 'p05.videos': CHAR_MARK, 'p05.menu': CHAR_MARK,
  // 17.11.2026 (docs/ops.md, section 139): "האפיון הסתיים" (p04.ended, intake.html#end) and the vault mark the
  // same tap writes when the logins went into the vault (p05.vault, app/characterization.js endedChecks), by
  // whoever runs the meeting. Until now only the office could (Amit's and Shiel's tap was refused).
  'p04.ended': 'p04', 'p05.vault': CHAR_MARK,
};

export const EDITOR = '@editor'; // the editor of that shoot
export const EDITOR_FREE = '@editor-free'; // any editor, while that shoot has none
export const OFFICE_WRITERS = Object.entries(SCOPE).filter(([, s]) => s === 'office').map(([k]) => k).sort();
export const IMPORT_NOTE = 'ייבוא';

// An owners entry as tokens: people, and EDITOR for the editor of that shoot. The
// unassigned placeholder ('editor') is nobody's outside the office.
const PROBES = [
  { editor: EDITOR, characterizer: null, has_logo: null },
  { editor: EDITOR, characterizer: 'ofir', has_logo: true },
  { editor: EDITOR, characterizer: 'lior', has_logo: false },
  { editor: EDITOR, characterizer: 'amit', has_logo: null }, // Amit (15.11.2026): 4, 5, 6 and 8
  { editor: EDITOR, characterizer: 'shiel', has_logo: null }, // Shiel (9.11.2026): 4 and 5 only
];
export function tokens(owners) {
  const list = typeof owners === 'function' ? PROBES.flatMap((c) => owners(c)) : owners || [];
  return [...new Set(list.filter((x) => x && x !== 'editor'))].sort();
}
const union = (...lists) => [...new Set(lists.flat())].sort();
const participants = (p) => union(...p.items.map((i) => tokens(itemSpec(i, p))));

// The rows of private.protocol_writers: { key, proc, round, persons }.
//   key  an item or mark key without the round prefix ('p22.received', 'p17b.brollq'),
//        or a process's rule: 'p22.@claim', '.@wait', '.@pause', '.@part' (handoffs),
//        '.@qafixed'; and two lists: '@office' (write everything) and '@editors'.
// A key with no row is the office's alone.
export function writerRows() {
  const rows = [
    { key: '@office', proc: null, round: false, persons: OFFICE_WRITERS },
    { key: '@editors', proc: null, round: false, persons: [...EDITORS].sort() },
  ];
  // A retired process or item (v12) applies to nobody: no row of its own (its old marks were
  // Lior's or Irit's, the office's, in any case). Eli's marks on the briefing stay (EXTRA_MARKS).
  for (const p of PROCESSES.filter((x) => !isRetired(x)).map((x) => ({ ...x, items: x.items.filter((i) => !isRetired(i)) }))) {
    const round = !!p.round;
    const own = specOf(p);
    for (const i of p.items) rows.push({ key: i.key, proc: p.id, round, persons: tokens(itemSpec(i, p)) });
    if (Array.isArray(own) && own.length > 1) rows.push({ key: `${p.id}.@claim`, proc: p.id, round, persons: tokens(own) });
    // Owners by the client (Ofir and Amit share 4, 5, 6 and 8: CHAR_PAIR, 17.11.2026): whoever shares one.
    else if (typeof own === 'function') {
      const shared = union(...PROBES.map((c) => tokens([...own(c)])).filter((l) => l.length > 1));
      if (shared.length) rows.push({ key: `${p.id}.@claim`, proc: p.id, round, persons: shared });
    }
    if (CLIENT_PROCS.includes(p.id) || BLOCKS.includes(p.id)) rows.push({ key: `${p.id}.@wait`, proc: p.id, round, persons: participants(p) });
    if (PAUSE_PROCS.includes(p.id)) rows.push({ key: `${p.id}.@pause`, proc: p.id, round, persons: union(tokens(own), [EDITOR_FREE]) });
    rows.push({ key: `${p.id}.@part`, proc: p.id, round, persons: participants(p) });
  }
  for (const [key, spec] of Object.entries(EXTRA_MARKS)) {
    const pid = typeof spec === 'string' ? spec : spec.proc;
    const p = PROCESSES.find((x) => x.id === pid);
    rows.push({ key, proc: pid, round: !!p.round, persons: typeof spec === 'string' ? tokens(specOf(p)) : [...spec.persons].sort() });
  }
  for (const k of Object.values(QA_KINDS)) {
    const p = PROCESSES.find((x) => x.id === k.base);
    rows.push({ key: `${k.base}.@qafixed`, proc: k.base, round: !!p.round, persons: tokens([k.fixer({ editor: EDITOR })]) });
  }
  // Only what someone outside the office may write: the office writes every key anyway.
  // (An item that is also listed as an extra mark keeps the row that names somebody outside the office.)
  return rows.filter((r) => r.key.startsWith('@') || r.persons.some((x) => !OFFICE_WRITERS.includes(x)));
}

// The rule a row stands for, for a key (without its round prefix): the row's key.
export function ruleKey(base) {
  const m = /^(p\d+[ab]?)\.(.+)$/.exec(base);
  if (!m) return null;
  const [, proc, rest] = m;
  if (rest === 'claim') return `${proc}.@claim`;
  if (rest === 'wait' || rest === 'waited') return `${proc}.@wait`;
  if (rest === 'pause') return `${proc}.@pause`;
  if (/^handoff\.[a-z0-9]+$/.test(rest)) return `${proc}.@part`;
  if (/^fixed\.\d+(\.\d+)?$/.test(rest)) return `${proc}.@qafixed`;
  return null;
}

// The same decision as private.protocol_write_ok (the SQL tests compare the two).
// person: the signed-in person (null: the owner); client: its row (editor, editor2, rounds);
// note: the note written (null when clearing).
export function mayWrite({ person, client, key, note = null }, rows = writerRows()) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  if (person === null || byKey.get('@office').persons.includes(person)) return true;
  if (!person) return false;
  if (note === IMPORT_NOTE) return false;
  const m = /^(?:r(\d+)\.)?((p\d+[ab]?)\.(.+))$/.exec(String(key || ''));
  if (!m) return false;
  const [, n, base, , rest] = m;
  if (rest === 'snooze') return true;
  const w = byKey.get(base) || byKey.get(ruleKey(base));
  if (!w || (n && !w.round)) return false;
  if (w.persons.includes(person)) return true;
  // The editor of that shoot, and the second one when two work together (editor2).
  const shoot = n ? ((client?.rounds || []).find((r) => String(r.n) === n) || null) : client;
  const editor = shoot?.editor || null;
  const editor2 = (editor && shoot?.editor2) || null;
  if (w.persons.includes(EDITOR) && editor && (editor === person || editor2 === person)) return true;
  return w.persons.includes(EDITOR_FREE) && !editor && byKey.get('@editors').persons.includes(person);
}

// The SQL block of the migration (between the markers).
export const BEGIN = '-- protocol-writers:begin';
export const END = '-- protocol-writers:end';
// A key may spell one of the words that tool refuses inside it ('p24.dropbox'): the
// literal is then written in two halves, which is the same text to the database.
const SPLIT = /(d)(rop)|(d)(elete)|(t)(runcate)/gi;
const lit = (s) => (s === null ? 'null' : `'${String(s).replace(/'/g, "''").replace(SPLIT, (m) => `${m[0]}' || '${m.slice(1)}`)}'`);
// Since protocol v8 the block rewrites the table in place: every row is written over
// its key, and a key that is no longer generated is left with nobody in it (which
// reads exactly as a key with no row: the office's alone). The tool that applies the
// migrations to the live database refuses a statement that empties a table, so the
// block has none.
export function sqlBlock(rows = writerRows()) {
  const values = rows.map((r) => `  (${lit(r.key)}, ${lit(r.proc)}, ${r.round}, array[${r.persons.map(lit).join(', ')}]::text[])`);
  return [
    `${BEGIN} (generated by scripts/protocol-writers.mjs from app/protocol.js; do not edit by hand)`,
    'insert into private.protocol_writers (key, proc, round, persons) values',
    values.join(',\n'),
    'on conflict (key) do update set proc = excluded.proc, round = excluded.round, persons = excluded.persons;',
    `update private.protocol_writers set persons = '{}'::text[] where key <> all (array[${rows.map((r) => lit(r.key)).join(', ')}]::text[]);`,
    END,
  ].join('\n');
}

// The block in the latest migration that has one. supabase/at-switch/ holds what runs when the new
// system opens to all (docs/ops.md, section 167): app/protocol.js is that system, so its block counts too.
const MIGRATIONS = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const AT_SWITCH = fileURLToPath(new URL('../supabase/at-switch/', import.meta.url));
export function latestBlock() {
  const list = (dir) => { try { return readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).map((f) => ({ f, path: `${dir}${f}` })); } catch { return []; } };
  const files = [...list(MIGRATIONS), ...list(AT_SWITCH)].sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.path.includes('at-switch') ? 1 : -1)).reverse();
  for (const { f, path } of files) {
    const sql = readFileSync(path, 'utf8');
    const a = sql.indexOf(BEGIN);
    if (a < 0) continue;
    const b = sql.indexOf(END, a);
    return { file: f, block: sql.slice(a, b + END.length) };
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) {
    const got = latestBlock();
    if (!got || got.block !== sqlBlock()) {
      console.error(`private.protocol_writers is out of date${got ? ` in ${got.file}` : ''}: add a migration with the output of node scripts/protocol-writers.mjs`);
      process.exit(1);
    }
    console.log(`private.protocol_writers matches app/protocol.js (${got.file}).`);
  } else {
    console.log(sqlBlock());
  }
}
