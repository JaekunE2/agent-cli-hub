'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createProjectRoutes } = require('../routes-projects');

test('one store read returns the live session, records and tokens for the same project revision', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-board-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, 'projects.json');
  const projects = require('../projects')(file);
  const tasks = [{ id: 'a', title: 'A', detail: '', stage: 'doing', termId: '', after: [] }];
  const p = projects.save({ name: 'test', goal: '', cwd, termIds: [], tasks });
  const projectTask = { projectId: p.id, taskId: 'a' };
  const term = { id: '9', agent: 'codex', exited: null, sessionId: 's', startedAt: 40,
    meta: { projectTask }, status: 'busy' };
  const hub = { baseDir: cwd, config: {}, projects, index: new Map(), termInfo: x => x,
    terms: new Map([[term.id, term]]), projectHarness: { get: () => ({}) },
    projectTermRecord: () => ({ ...projectTask, sessionId: 's', agent: term.agent,
      attempt: { termId: term.id, startedAt: 40 }, tokens: { input: 10, output: 20, total: 30 } }) };
  const { handleProjectRoutes } = createProjectRoutes(hub);
  const original = fs.readFileSync;
  let reads = 0;
  t.mock.method(fs, 'readFileSync', (...args) => {
    if (args[0] === file) reads++;
    return original(...args);
  });
  let data;
  await handleProjectRoutes('/api/projects', new URL('http://test/api/projects'), { method: 'GET' }, null, null,
    (_, code, result) => { assert.equal(code, 200); data = result; }, () => true);
  assert.equal(reads, 1);
  const [row] = data.projects;
  assert.deepEqual(row.sessionIds, ['s']);
  assert.equal(row.sessionRuns[0].status, 'busy');
  assert.equal(row.attempts[0].termId, term.id);
  assert.deepEqual(row.tokens, projects.tokenSummary(p.id));
  assert.equal(row.tokens.total.total, 30);
  assert.deepEqual(row.subChats, {});
  assert.deepEqual(row.resources, []);
});
