// The management table's migration as text (supabase/migrations/20270103100000_process_table.sql; docs/ops.md,
// section 164): it only adds (no drop of a table, no delete, no truncate), its lists are the code's own, and the
// gate it replaces keeps every line of the gate before it (20261229100000_client_docs.sql), with one block added.
// The behaviour is tested in a real Postgres: tests/sql/process-table.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEP_IDS, MARK_STATES, EVIDENCE_KINDS, PROPOSAL_KINDS, COMPLAINT_STATUS, TEXT_MAX } from '../app/process-rules.js';

const read = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
const SQL = read('20270103100000_process_table.sql');
const gateOf = (sql) => sql.slice(sql.indexOf('create or replace function public.mcp_request_gate()'), sql.indexOf('end $$;', sql.indexOf('create or replace function public.mcp_request_gate()')));

test('additive only: no table dropped, no row deleted, nothing truncated', () => {
  const code = SQL.replace(/--.*$/gm, '');
  assert.doesNotMatch(code, /\bdrop\s+table\b/i);
  assert.doesNotMatch(code, /\bdelete\s+from\b/i);
  assert.doesNotMatch(code, /\btruncate\s+(table\s+)?public\./i);
  assert.doesNotMatch(code, /for delete to/i, 'no delete policy');
});

test('the lists in the checks are the code\'s', () => {
  const inList = (re) => [...(re.exec(SQL)?.[1] || '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(inList(/step text not null check \(step in \(([^)]*)\)\)/), STEP_IDS);
  assert.deepEqual(inList(/state text not null check \(state in \(([^)]*)\)\)/), Object.keys(MARK_STATES));
  assert.deepEqual(inList(/kind text not null check \(kind in \(('access'[^)]*)\)\)/), EVIDENCE_KINDS);
  assert.deepEqual(inList(/kind text not null check \(kind in \(('דגש'[^)]*)\)\)/), PROPOSAL_KINDS);
  assert.deepEqual(inList(/status text not null default 'open' check \(status in \(([^)]*)\)\)/), Object.keys(COMPLAINT_STATUS));
  assert.match(SQL, new RegExp(`text varchar\\(${TEXT_MAX}\\)`));
  assert.match(SQL, /update_id text unique/);
});

test('the gate: every line of the one before, and the management block only for the managers', () => {
  const before = gateOf(read('20261229100000_client_docs.sql')).split('\n');
  const now = gateOf(SQL).split('\n');
  const added = now.filter((l) => !before.includes(l));
  for (const l of before) assert.ok(now.includes(l), `kept: ${l}`);
  assert.ok(added.some((l) => /public\.is_manager\(\)/.test(l)));
  assert.ok(!added.some((l) => /DELETE|process_proposals'\)\s*$|PATCH' and path = '\/process/.test(l)), 'no delete, no decision of a proposal');
});
