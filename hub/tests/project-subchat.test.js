'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseClaudeStream } = require('../task-subchat');
const { execFileSync } = require('node:child_process');

test('Git chat isolation keeps edits separate and only fast-forwards committed changes', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-subchat-isolation-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  fs.mkdirSync(source);
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd });
  const file = path.join(source, 'task.txt');
  git(source, 'init', '-q');
  fs.writeFileSync(file, 'baseline');
  git(source, 'add', '.');
  git(source, 'commit', '-qm', 'base');
  const { createSubChatWorkspace, applySubChatWorkspace, closeSubChatWorkspace } = require('../project-subchat-workspace');
  const managed = path.join(root, 'isolated');
  const branch = await createSubChatWorkspace(source, managed, '00000000-0000-0000-0000-000000000001');
  const branchedFile = path.join(branch.cwd, 'task.txt');
  fs.writeFileSync(branchedFile, 'branch result');
  assert.equal(fs.readFileSync(file, 'utf8'), 'baseline');
  await assert.rejects(applySubChatWorkspace(branch.isolation, source), /먼저 커밋/);
  git(branch.cwd, 'commit', '-qam', 'change');
  await applySubChatWorkspace(branch.isolation, source);
  assert.equal(fs.readFileSync(file, 'utf8'), 'branch result');
  assert.equal((await closeSubChatWorkspace(branch.isolation, managed)).closed, true);
  assert.equal(fs.existsSync(branch.cwd), false);
  const diverged = await createSubChatWorkspace(source, path.join(root, 'isolated'), 'second');
  fs.writeFileSync(file, 'source change');
  git(source, 'commit', '-qam', 'source change');
  fs.writeFileSync(path.join(diverged.cwd, 'task.txt'), 'different');
  git(diverged.cwd, 'commit', '-qam', 'branch change');
  await assert.rejects(applySubChatWorkspace(diverged.isolation, source), /갈라졌습니다/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'source change');
});

test('non-Git chat workspaces isolate edits and preserve files when archived', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-subchat-copy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const managed = path.join(root, 'isolated');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'source.txt'), 'original');
  const { createSubChatWorkspace, closeSubChatWorkspace } = require('../project-subchat-workspace');
  const branch = await createSubChatWorkspace(source, managed, '00000000-0000-0000-0000-000000000002');
  fs.writeFileSync(path.join(branch.cwd, 'source.txt'), 'edited');
  const archived = await closeSubChatWorkspace(branch.isolation, managed);
  assert.equal(archived.closed, true);
  assert.equal(fs.existsSync(branch.cwd), false);
  assert.equal(fs.readFileSync(path.join(archived.archivedPath, 'source.txt'), 'utf8'), 'edited');
  assert.equal(fs.readFileSync(path.join(source, 'source.txt'), 'utf8'), 'original');
});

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
  const { createProjectRoutes } = require('../routes-projects');
  const { handleProjectRoutes } = createProjectRoutes(hub);
  const endpoint = new URL(`http://test/api/projects/task-chat?projectId=${project.id}&taskId=task`);
  const invoke = async (method, payload = {}, handler = handleProjectRoutes) => {
    let response;
    await handler(endpoint.pathname, endpoint, { method }, null,
      async () => ({ projectId: project.id, taskId: 'task', ...payload }),
      (_res, status, result) => { response = { status, ...result }; }, () => true);
    return response;
  };
  const requestId = '1'.repeat(32);
  const first = invoke('POST', { prompt: 'Original instruction', requestId });
  await Promise.race([began, first.then(result => assert.fail(`Runner did not start: ${JSON.stringify(result)}`))]);
  t.after(() => finish?.());
  const active = await invoke('GET');
  assert.equal(active.active.reply, '작성 중인 응답');
  assert.equal(active.active.requestId, requestId);
  assert.equal(active.chats[0].messages[0].turn.state, 'running');
  const duplicate = await invoke('POST', { prompt: 'Original instruction', requestId });
  assert.equal(duplicate.chat.id, active.active.chatId);
  assert.equal(runnerCalls.length, 1);
  const restarted = createProjectRoutes(hub).handleProjectRoutes;
  const recovered = await invoke('GET', {}, restarted);
  assert.equal(recovered.active, null);
  assert.equal(recovered.chats[0].messages[0].turn.state, 'unconfirmed');
  const replayed = await invoke('POST', { prompt: 'Original instruction', requestId }, restarted);
  assert.equal(replayed.chat.messages[0].turn.state, 'unconfirmed');
  assert.equal((await invoke('POST', { prompt: 'A second request' }, restarted)).status, 409);
  assert.equal(runnerCalls.length, 1);
  const { handleSessionRoutes } = require('../routes-sessions').createSessionRoutes(hub);
  let blocked;
  const answer = (_res, status, payload) => { blocked = { status, ...payload }; };
  await handleSessionRoutes('/api/projects/start', null, { method: 'POST' }, null,
    async () => ({ projectId: project.id, taskId: 'task' }), answer, () => true);
  assert.equal(blocked.status, 409);
  assert.match(blocked.error, /미확인 실행/);
  await handleSessionRoutes('/api/projects/improvement', null, { method: 'POST' }, null,
    async () => ({ projectId: project.id, taskId: 'task', requestId: 'a'.repeat(32), action: 'run', prompt: 'Follow up' }), answer, () => true);
  assert.match(blocked.error, /미확인 실행/);
  assert.equal((await invoke('DELETE', { chatId: active.active.chatId })).status, 409);
  finish();
  const failure = await first;
  assert.equal(failure.status, 502);
  const original = failure.chat;
  assert.equal(original.messages.at(-1).error, '테스트 실패 원인');
  assert.equal(original.messages[0].turn.state, 'failed');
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
  assert.equal(branch.chat.messages.some(message => message.turn), false);
  const edit = await invoke('POST', { chatId: source.id, branchFrom: { index: 2, ts: source.messages[2].ts, edit: true } });
  assert.equal(edit.chat.messages.length, 2);
  const renamed = await invoke('PATCH', { chatId: branch.chat.id, title: 'Named branch' });
  assert.equal(renamed.chat.title, 'Named branch');
  const branchReply = await invoke('POST', { chatId: branch.chat.id, prompt: 'Continue branch' });
  assert.equal(branchReply.status, 200);
  assert.equal(runnerCalls.at(-1).sessionId, '');
  assert.deepEqual(runnerCalls.at(-1).history, branch.chat.messages);
  assert.deepEqual(projects.listSubChats(project.id, 'task').find(item => item.id === source.id), source);
  projects.saveSubChat(project.id, 'task', { ...source,
    messages: [...source.messages, ...Array.from({ length: 120 }, () => ({ role: 'assistant', text: 'Later answer' }))] });
  assert.equal(projects.listSubChats(project.id, 'task').find(item => item.id === source.id).messages.some(item => item.turn?.id === requestId), false);
  const count = runnerCalls.length;
  assert.equal((await invoke('POST', { requestId, prompt: 'Duplicate after trimming' })).receipt.state, 'failed');
  assert.equal(projects.deleteSubChat(project.id, 'task', source.id), true);
  const removedReplay = await invoke('POST', { requestId, prompt: 'Duplicate after deletion' });
  assert.equal(removedReplay.receipt.chatId, source.id);
  assert.equal(removedReplay.chat, undefined);
  assert.equal(runnerCalls.length, count);
});
