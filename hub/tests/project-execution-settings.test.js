'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = { agent: 'local', serverId: 'default', model: 'model-x', effort: 'auto' };
const cli = { agent: 'claude', model: 'opus', effort: 'high', account: 'fixture' };
const card = id => ({ id, title: id, detail: '', stage: 'planned', termId: '', after: [] });

test('new card settings never overwrite previous cards, an explicit CLI, or a per-card API', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-targets-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(cwd, 'p.json'));
  const p = projects.save({ cwd, name: 'p', goal: '', termIds: [], agent: 'codex', tasks: [card('old')] });
  const execution = { leaderCards: true, card: api, merge: cli, plan: api };
  const payload = { ...p, execution, tasks: [...p.tasks, card('new'), { ...card('cli'), ...cli },
    { ...card('manual'), apiExecution: null }, { ...card('explicit'), apiExecution: { ...api, model: 'own' } }] };
  const q = projects.save(payload);
  assert.deepEqual(q.tasks.map(t => t.apiExecution?.model), [undefined, 'model-x', undefined, undefined, 'own']);
  assert.equal(q.tasks[2].agent, cli.agent);
  assert.deepEqual(q.execution, execution);
  assert.throws(() => projects.save({ ...q, execution: { plan: { ...api, serverId: 'auto' } } }), /실행기/);
  assert.throws(() => projects.save({ ...q, execution: { plan: { ...cli, agent: 'cursor' } } }), /실행기/);
  projects.saveLeaderSettings(q.id, { ...api, model: 'leader' });
  const leader = require('../project-leader')(projects, async () => ({
    intent: 'run', reply: 'ok', tasks: [card('assigned'), { ...card('edit'), title: 'revised', planTarget: card('old') }],
  }), () => {});
  const result = await leader('POST', { id: 'b'.repeat(32), projectId: q.id, prompt: 'Do it' });
  assert.equal(result.status, 200, result.error);
  const { tasks } = projects.list()[0];
  assert.equal(tasks.at(-1).apiExecution.model, 'leader');
  assert.equal(tasks[0].title, 'revised');
  assert.equal(tasks[0].apiExecution, undefined);
});
