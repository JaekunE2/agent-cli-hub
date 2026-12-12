'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { settings, parent, plan } = require('./project-subtask-cases.cjs');

test('configured planner handles decomposition, children retain the selected writer', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-sub-api-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let input;
  const server = require('node:http').createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    input = JSON.parse(body);
    const delta = { content: JSON.stringify(plan()) };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const projects = require('../projects')(path.join(dir, 'p.json'));
  const { id } = projects.save({ name: 'Demo', cwd: dir, goal: '', termIds: [],
    tasks: [{ ...parent, apiExecution: settings }] });
  const llm = { url: 'http://127.0.0.1:' + server.address().port, model: settings.model };
  const routes = require('../routes-projects').createProjectRoutes({ projects, baseDir: dir, config: { llm } });
  const url = new URL('http://test/api/projects/subtasks');
  const body = { projectId: id, taskId: parent.id, agent: 'codex' };
  let result;
  const send = async () => routes.handleProjectRoutes(url.pathname, url, { method: 'POST' }, null, async () => body,
    (_, code, data) => { result = { code, ...data }; }, () => true);
  await send();
  assert.equal(result.code, 200, result.error);
  assert.equal(input.model, settings.model);
  assert.match(JSON.stringify(input.messages), /Decompose/);
  assert.ok(!input.tools?.some(tool => /write|command|patch/.test(tool.function.name)));
  assert.equal(result.tasks.length, 2);
  assert.deepEqual(result.tasks[0].apiExecution, settings);
  assert.equal(result.tasks[1].parentId, parent.id);
  input = null;
  projects.save({ ...projects.list()[0], execution: { plan: settings },
    tasks: [{ ...parent, agent: 'cursor' }] });
  body.expectedPlanner = null;
  await send();
  assert.equal(result.code, 409);
  assert.equal(input, null);
  body.expectedPlanner = projects.list()[0].execution.plan;
  await send();
  assert.equal(result.code, 200, result.error);
  assert.equal(input.model, settings.model);
  assert.equal(result.tasks[0].agent, 'cursor');
  assert.equal(result.tasks[0].apiExecution, undefined);
});
