'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseClaudeStream } = require('../task-subchat');

test('Claude sub-chat keeps the final JSONL result and reports CLI errors', () => {
  const final = { type: 'result', result: '완료', session_id: 'session', usage: { input_tokens: 2, output_tokens: 3 } };
  const transcript = [{ type: 'stream_event', event: { type: 'content_block_delta' } }, final].map(value => JSON.stringify(value)).join('\n');
  assert.equal(parseClaudeStream(transcript).reply, '완료');
  assert.equal(parseClaudeStream(transcript).tokens.total, 5);
  assert.throws(() => parseClaudeStream(JSON.stringify({ ...final, result: '', is_error: true, errors: ['계정 오류'] })), /계정 오류/);
  assert.throws(() => parseClaudeStream('{}'), /최종 응답/);
});

test('sub-chat routes publish partial answers, retry only the latest failure, and preserve original branches', async (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-subchat-test-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(cwd, 'projects.json'));
  const project = projects.save({ name: 'Demo', cwd, goal: 'Test', agent: 'codex', termIds: [],
    tasks: [{ id: 'task', title: 'Card', detail: '', stage: 'planned', termId: '', after: [] }] });
  let finish, started;
  const began = new Promise(resolve => { started = resolve; });
  const runnerCalls = [];
  const hub = {
    baseDir: cwd, config: {}, projects, projectHarness: { get: () => ({}) },
    projectAccounts: { resolve: () => ({ env: {} }) }, ensureAgySwap: async () => {},
    cleanEnv: () => ({}), codexExe: () => 'fixture', index: { get: () => null },
    unifiedVault: { prepareLaunch: async () => ({ env: {} }) },
    runTaskSubChatTurn: async options => {
      runnerCalls.push(options);
      if (runnerCalls.length === 1) {
        options.onProgress({ reply: '작성 중인 응답' });
        await new Promise(resolve => { finish = resolve; started(); });
        throw new Error('테스트 실패 원인');
      }
      return { sessionId: 'test-session', reply: '완료' };
    },
  };
  const { handleProjectRoutes } = require('../routes-projects').createProjectRoutes(hub);
  const endpoint = new URL(`http://test/api/projects/task-chat?projectId=${project.id}&taskId=task`);
  const invoke = async (method, payload = {}) => {
    let response;
    await handleProjectRoutes(endpoint.pathname, endpoint, { method }, null,
      async () => ({ projectId: project.id, taskId: 'task', ...payload }),
      (_res, status, result) => { response = { status, ...result }; }, () => true);
    return response;
  };
  const first = invoke('POST', { prompt: 'Original instruction' });
  await Promise.race([began, first.then(result => assert.fail(`Runner did not start: ${JSON.stringify(result)}`))]);
  t.after(() => finish?.());
  const active = await invoke('GET');
  assert.equal(active.active.reply, '작성 중인 응답');
  assert.equal((await invoke('DELETE', { chatId: active.active.chatId })).status, 409);
  finish();
  const failure = await first;
  assert.equal(failure.status, 502);
  const original = failure.chat;
  assert.equal(original.messages.at(-1).error, '테스트 실패 원인');
  const retry = await invoke('POST', { chatId: original.id, retryTs: original.messages.at(-1).ts, prompt: 'Ignore this override' });
  assert.equal(retry.status, 200);
  assert.equal(runnerCalls[1].prompt, 'Original instruction');
  assert.equal((await invoke('POST', { chatId: original.id, retryTs: original.messages.at(-1).ts })).status, 409);
  const source = retry.chat;
  const branch = await invoke('POST', { chatId: source.id, branchFrom: { index: 3, ts: source.messages[3].ts } });
  assert.equal(branch.status, 200);
  assert.notEqual(branch.chat.id, source.id);
  assert.equal(branch.chat.sessionId, '');
  assert.equal(branch.chat.messages.length, 4);
  const edit = await invoke('POST', { chatId: source.id, branchFrom: { index: 2, ts: source.messages[2].ts, edit: true } });
  assert.equal(edit.chat.messages.length, 2);
  const renamed = await invoke('PATCH', { chatId: branch.chat.id, title: 'Named branch' });
  assert.equal(renamed.chat.title, 'Named branch');
  const branchReply = await invoke('POST', { chatId: branch.chat.id, prompt: 'Continue branch' });
  assert.equal(branchReply.status, 200);
  assert.equal(runnerCalls.at(-1).sessionId, '');
  assert.deepEqual(runnerCalls.at(-1).history, branch.chat.messages);
  assert.deepEqual(projects.listSubChats(project.id, 'task').find(item => item.id === source.id), source);
});
