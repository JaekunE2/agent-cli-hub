'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createStructuredChat } = require('../structured-chat');
const { startProjectApiTask } = require('../project-api-task');
const { checkAutopilotCompletions } = require('../project-autopilot');
const { runProjectApiPlan } = require('../project-providers');
const { projectLeaderActivity } = require('../project-leader-activity');

test('a project API task keeps its conversation, pauses on failure and records its completed response', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-api-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(dir, 'projects.json'));
  const settings = { agent: 'local', serverId: 'default', model: 'fixture-model', effort: 'auto' };
  const p = projects.save({ name: 'API task', cwd: dir, goal: 'Review status', termIds: [], tasks: [
    { id: 'one', title: 'Inspect project', writePaths:[], stage: 'planned', after: [], termId: '', detail: 'Check the project.', apiExecution: settings },
  ] });
  const hub = { baseDir: dir, config: { llm: { url: 'http://127.0.0.1:1', model: 'fixture-model' } }, projects, terms: new Map() };
  let calls = 0;
  hub.structuredChat = createStructuredChat(hub, { accounts: () => [{ id: 'fixture-model' }],
    async run(chat, text, control) {
      calls++;
      assert.equal(chat.cwd, dir);
      assert.equal(chat.projectReadOnly,true);
      assert.match(text, /Inspect project/);
      if (calls === 1) throw new Error('fixture model failed');
      control.finishText('Verified the project.');
      return 'done';
    },
  });
  const start = () => {
    const latest = projects.list()[0];
    return startProjectApiTask(hub, latest, latest.tasks[0], {});
  };
  const first=start();
  await assert.rejects(start(),/설정이 변경/);
  const one=await first;
  await hub.structuredChat.wait(one.apiChatId);
  await checkAutopilotCompletions(hub);
  assert.equal(projects.list()[0].tasks[0].reviewPaused, true);
  assert.equal(projects.list()[0].tasks[0].reviewNote, 'fixture model failed');
  const two = await start();
  assert.equal(two.apiChatId, one.apiChatId);
  await hub.structuredChat.wait(two.apiChatId);
  await Promise.all((await checkAutopilotCompletions(hub)).map(item => item.promise));
  assert.equal(projects.list()[0].tasks[0].stage, 'done');
  assert.equal(projects.list()[0].tasks[0].lastOutput, 'Verified the project.');
  assert.equal(projects.sessionOwners().get(one.apiChatId).projectId, p.id);
  const history=require('../projects')(path.join(dir,'projects.json'));
  const attempts=history.attempts(p.id);
  assert.equal(calls,2);
  assert.deepEqual(attempts.map(a=>a.apiState),['failed','done']);
  assert.notEqual(attempts[0].apiAttemptId,attempts[1].apiAttemptId);
  assert.ok(attempts.every(a=>a.sessionId===one.apiChatId && a.model==='fixture-model' && a.endedAt>=a.startedAt));
  assert.equal(history.sessionRuns(p.id).length,1);
  const latest = projects.list()[0];
  const activity = projectLeaderActivity(hub, latest, latest.tasks[0]);
  assert.equal(activity.messages.at(-1).text, 'Verified the project.');
  assert.deepEqual(activity.destination, { kind: 'structured', id: one.apiChatId });
});

test('the local project leader uses a registered server without sending write tools', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-local-plan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let received;
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (!req.url.endsWith('/chat/completions')) { res.writeHead(404).end(); return; }
    received = JSON.parse(body);
    const content = JSON.stringify({ intent: 'plan', reply: 'One proposed card', versionRequest: '', tasks: [
      { title: 'Inspect configuration', detail: 'Check settings', kind: 'plan', after: [], existingTaskId: '', checks: ['Check defaults', 'Check overrides'] },
    ] });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const hub = { baseDir: dir, config: { llm: { url: `http://127.0.0.1:${server.address().port}`, model: 'fixture-model' } } };
  const settings = { agent: 'local', serverId: 'default', model: 'fixture-model', effort: 'auto' };
  const result = await runProjectApiPlan(hub, settings, { agent: 'local', cwd: dir, name: 'Demo', goal: 'Plan only', taskSize: 'detailed', leaderHistory: [], existingPlan: { tasks: [] } });
  assert.deepEqual(result.tasks[0].checks, ['Check defaults', 'Check overrides']);
  assert.equal(result.intent, 'plan');
  assert.equal(result.tasks[0].title, 'Inspect configuration');
  assert.equal(received.model, 'fixture-model');
  assert.equal(received.tools?.some(tool => /write|command|patch/.test(tool.function.name)) || false, false);
});
