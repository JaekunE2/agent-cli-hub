'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createProjectRoutes } = require('../routes-projects');

test('first and follow-up planning use the configured API with no tools, ignore output providers and validate dependencies', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-planner-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  let calls = 0;
  const api = { agent: 'local', serverId: 'default', model: 'planner', effort: 'auto' };
  const server = require('node:http').createServer(async (req, res) => {
    let raw = '';
    for await (const piece of req) raw += piece;
    const request = JSON.parse(raw);
    assert.equal(request.model, api.model);
    assert.equal(request.tools?.length || 0, 0);
    const tasks = [{ title: 'draft', detail: 'build', checks: ['[a.js] inspect'], after: ++calls === 3 ? [1] : [],
      agent: 'agy', apiExecution: api, writePaths: ['a.js'], existingTaskId: '' }];
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const delta = { content: JSON.stringify({ tasks }) };
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const projects = require('../projects')(path.join(cwd, 'p.json'));
  const config = { llm: { url: 'http://127.0.0.1:' + server.address().port, model: api.model } };
  const routes = createProjectRoutes({ projects, config, baseDir: cwd });
  const url = new URL('http://test/api/projects/plan');
  const input = { name: 'demo', agent: 'cursor', execution: { plan: api }, cwd, goal: 'test', taskSize: 'detailed' };
  const post = data => routes.handleProjectRoutes(url.pathname, url, { method: 'POST' }, null, async () => data,
    (_, status, response) => { result = { status, ...response }; }, () => true);
  let result;
  await post(input);
  assert.equal(result.status, 200, result.error);
  assert.equal(result.tasks[0].agent, '');
  assert.equal(result.tasks[0].apiExecution, undefined);
  const p = projects.save({ ...input, termIds: [], tasks: result.tasks });
  await post({ ...input, projectId: p.id, reviewChanges: true });
  assert.equal(result.status, 200, result.error);
  await post(input);
  assert.equal(result.status, 502);
  await post({ ...input, execution: { plan: { ...api, model: '' } } });
  assert.equal(result.status, 400);
  assert.equal(calls, 3);
});
