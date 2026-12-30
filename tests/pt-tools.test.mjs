// A client's tools from the management table, per role (app/pt-tools.js; docs/ops.md, section 171).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientTools, stepTool, STEP_TOOLS, mayNewContract, TOOLS } from '../app/pt-tools.js';
import { DOMAINS } from '../app/process-table.js';
import { scopeOf } from '../app/protocol.js';

const v = (me) => ({ me, scope: scopeOf(me), error: null });
const keys = (me, vault = true) => clientTools(v(me), 'c-1', { vault }).map((t) => t.key);

test('the owners and the managers with money: every tool, the contract among them', () => {
  for (const me of [null, 'irit', 'ofir', 'lior']) assert.deepEqual(keys(me), ['card', 'contract', 'char', 'gantt', 'content', 'vault'], String(me));
});
test('Nadia and Anna (managers without money): no contract', () => {
  for (const me of ['nadia', 'anna']) assert.deepEqual(keys(me), ['card', 'char', 'gantt', 'content', 'vault'], me);
});
test('the vault only with the person\'s vault flag', () => {
  assert.equal(keys('irit', false).includes('vault'), false);
  assert.equal(keys(null, false).includes('vault'), false);
});
test('Ilai reads the characterization (no form to edit), no contract; an editor has neither', () => {
  const ilai = clientTools(v('ilai'), 'c-1', { vault: false });
  assert.deepEqual(ilai.map((t) => t.key), ['card', 'char', 'gantt', 'content']);
  assert.equal(ilai.find((t) => t.key === 'char').href, 'intake.html?id=c-1');
  assert.equal(clientTools(v('irit'), 'c-1').find((t) => t.key === 'char').href, 'intake.html?id=c-1&only=char');
  assert.deepEqual(keys('yariv', false), ['card', 'gantt', 'content']);
});
test('the links: the pages that exist, the id encoded', () => {
  const hrefs = Object.fromEntries(clientTools(v(null), 'a b', { vault: true }).map((t) => [t.key, t.href]));
  assert.deepEqual(hrefs, {
    card: 'client.html?id=a%20b', contract: 'client.html?id=a%20b#contract-docs', char: 'intake.html?id=a%20b&only=char',
    gantt: 'gantt.html?id=a%20b', content: 'client.html?id=a%20b#content-months', vault: 'client.html?id=a%20b#tab-access',
  });
});
test('a step\'s tool: the map names real steps and real tools; the person\'s rule applies', () => {
  const steps = new Set(DOMAINS.flatMap((d) => d.steps.map((s) => s.id)));
  const tools = new Set(TOOLS.map((t) => t.key));
  for (const [id, t] of Object.entries(STEP_TOOLS)) { assert.ok(steps.has(id), id); assert.ok(tools.has(t), t); }
  assert.deepEqual(stepTool(v('ofir'), 'char.done', 'c-1'), { key: 'char', label: 'טופס איפיון', href: 'intake.html?id=c-1&only=char', text: 'פתיחת טופס איפיון' });
  assert.equal(stepTool(v('nadia'), 'pkg.contract', 'c-1'), null);
  assert.equal(stepTool(v('irit'), 'char.access', 'c-1', { vault: true }).href, 'client.html?id=c-1#tab-access');
  assert.equal(stepTool(v('irit'), 'char.access', 'c-1', { vault: false }), null);
  assert.equal(stepTool(v('lior'), 'scripts.written', 'c-1').href, 'scripts.html?id=c-1');
  assert.equal(stepTool(v('irit'), 'scripts.written', 'c-1'), null); // the scripts are Lior's, Omer's and the owner's
  assert.equal(stepTool(v('irit'), 'shoot.done', 'c-1').href, 'calendar.html');
  assert.equal(stepTool(v('irit'), 'sched.cmd', 'c-1'), null); // a mark in the table only
});
test('"יצירת חוזה חדש": whoever builds quotes', () => {
  for (const me of [null, 'irit', 'ofir', 'lior', 'nadia', 'anna', 'amit', 'omer']) assert.equal(mayNewContract(v(me)), true, String(me));
  for (const me of ['ilai', 'yariv', 'eli']) assert.equal(mayNewContract(v(me)), false, me);
});
