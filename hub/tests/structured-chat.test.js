'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStructuredChat } = require('../structured-chat');
const { runCodex } = require('../structured-codex');
const { runAcp } = require('../structured-acp');
const { runClaude } = require('../structured-claude');
const { runScheduledChat } = require('../schedule-chat-runner');
const { runLocal } = require('../structured-local');
const { localServers } = require('../local-llm-servers');
const { createAgent } = require('../plugins/llm/llm-agent-core');

test('a native Codex question survives reopening and only one answer is submitted', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-durable-question-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sent = [];
  const service = { accounts: () => [{ id: 'fixture' }], async run(_chat, text, control) {
    sent.push(text);
    if (text === 'Choose scope') {
      const item = { id: 'native-message', questions: [{ title: 'Which scope?', options: ['One', 'Two'] }] };
      control.questions(item);
      control.questions(item);
    }
    control.finishText('Done');
  } };
  const hub = { baseDir: dir };
  const chats = createStructuredChat(hub, service);
  const { id } = chats.create({ cwd: dir, agent: 'codex', account: 'fixture' });
  chats.send(chats.load(id), { text: 'Choose scope', revision: 0 });
  await chats.wait(id);
  const reopened = createStructuredChat(hub, service);
  const restored = reopened.load(id);
  const prompt = reopened.view(restored).prompt;
  assert.equal(prompt.title, 'Which scope?');
  assert.equal(restored.pendingQuestions.length, 1);
  const answer = { promptId: prompt.id, value: 'Two' };
  reopened.answer(restored, answer);
  reopened.answer(reopened.load(id), answer);
  await reopened.wait(id);
  assert.deepEqual(sent, ['Choose scope', '질문: Which scope?\n답변: Two']);
  assert.equal(reopened.view(reopened.load(id)).prompt, undefined);
});

test('local replies keep their model when a chat switches models and is reopened or forked', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-reply-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = { baseDir: dir };
  const service = {
    accounts: () => [{ id: 'model-a' }, { id: 'model-b' }],
    async run(chat, text, control) { control.finishText(chat.account + ': ' + text); },
  };
  const chats = createStructuredChat(hub, service);
  const { id } = chats.create({ cwd: dir, agent: 'local', account: 'model-a' });
  chats.send(chats.load(id), { text: 'first', revision: 0 });
  await chats.wait(id);
  chats.configure(id, { revision: 2, serverId: 'default', account: 'model-b' });
  chats.send(chats.load(id), { text: 'second', revision: 2 });
  await chats.wait(id);

  const reopened = createStructuredChat(hub, service);
  const chat = reopened.load(id);
  const models = messages => messages.filter(message => message.role === 'assistant').map(message => message.model);
  assert.equal(reopened.view(chat).account, 'model-b');
  assert.deepEqual(models(reopened.view(chat).messages), ['model-a', 'model-b']);
  const branch = reopened.fork(chat, { action: 'fork', index: 1, revision: 4 });
  assert.deepEqual(models(branch.messages), ['model-a']);
});

test('schedule ticks read a saved reply once and follow changes and removal', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-reply-events-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = { accounts: () => [{ id: 'test' }], run(_, text, control) { control.finishText(text); } };
  const hub = { baseDir: dir };
  let chats = createStructuredChat(hub, service);
  const { id } = chats.create({ cwd: dir, agent: 'local', account: 'test' });
  chats.send(chats.load(id), { text: 'first', revision: 0 });
  await chats.wait(id);
  chats = createStructuredChat(hub, service);
  const chat = chats.load(id);
  const source = require('../schedule-sources')({ structuredChat: chats });
  const reads = t.mock.method(fs, 'readFileSync');
  for (let i=0; i<20; i++) assert.deepEqual(await source('agent', id), [chat.messages.at(-1).id]);
  assert.equal(reads.mock.calls.filter(c => String(c.arguments[0]).endsWith(id + '.json')).length, 1);
  reads.mock.restore();
  chats.send(chat, { text: 'next', revision: 2 });
  assert.deepEqual(await source('agent', id), []);
  await chats.wait(id);
  assert.deepEqual(await source('agent', id), [chat.messages.at(-1).id]);
  assert.equal(chats.removeLocal(id), 'removed');
  await assert.rejects(source('agent', id), /찾을 수 없습니다/);
});

test('structured references persist the selected excerpt and forward it with the question', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-reply-quote-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = { baseDir: dir };
  for (const agent of ['agy', 'local']) {
    let submitted;
    const service = { accounts: () => [{ id: 'fixture' }], async run(_chat, text, control) {
      submitted = text;
      control.finishText('Answer');
    } };
    const chats = createStructuredChat(hub, service);
    const { id } = chats.create({ cwd: dir, agent, account: 'fixture' });
    chats.send(chats.load(id), { text: 'Earlier prompt', revision: 0 });
    await chats.wait(id);
    const source = chats.load(id).messages[1];
    const quote = { id: source.id, index: 0, text: 'Answer' };
    assert.throws(() => chats.send(chats.load(id), { text: 'Why?', revision: 2, quote: { ...quote, id: 'unknown' } }), /참조할 메시지/);
    chats.send(chats.load(id), { text: 'Why?', revision: 2, quote });
    await chats.wait(id);
    assert.equal(submitted, '> [참조 #2]\n> Answer\n\nWhy?');
    const saved = createStructuredChat(hub, service).load(id).messages[2];
    assert.equal(saved.text, 'Why?');
    assert.deepEqual(saved.quote, { ...quote, index: 1 });
  }
});

test('local chat keeps early tool failures visible during a run and saves them when it ends', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-tool-history-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = { baseDir: dir };
  let finish;
  const gate = new Promise(resolve => { finish = resolve; });
  const service = {
    accounts: () => [{ id: 'fixture' }],
    async run(_chat, _text, control) {
      control.tool('search', 'running');
      control.tool('search', 'failed', 'arguments', 'Missing query');
      for (let i = 0; i < 12; i++) {
        control.tool('read_file', 'running');
        control.tool('read_file', 'done');
      }
      await gate;
    },
  };
  const chats = createStructuredChat(hub, service);
  const { id } = chats.create({ cwd: dir, agent: 'local', account: 'fixture' });
  chats.send(chats.load(id), { text: 'inspect files', revision: 0 });
  await Promise.resolve();
  const active = chats.view(chats.load(id));
  finish();
  await chats.wait(id);

  const failure = { name: 'search', outcome: 'failed', reason: 'arguments', detail: 'Missing query' };
  assert.equal(active.toolCount, 13);
  assert.equal(active.tools.length, 11);
  assert.deepEqual(active.tools[0], failure);
  const reopened = createStructuredChat(hub, service).load(id);
  assert.equal(reopened.messages.at(-1).tools.length, 13);
  assert.deepEqual(reopened.messages.at(-1).tools[0], failure);
});

test('local structured chat keeps history and limits tools to the selected workspace', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-structured-local-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = fs.mkdtempSync(path.join(dir, 'work-'));
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(cwd, 'linked'), 'junction');
  const config = { url: 'http://127.0.0.1:11437', model: 'qwen4:fixture', agentModel: 'qwen4:fixture', fastModel: 'fixture' };
  assert.deepEqual(localServers({ baseDir: dir, config: { llm: config } }).get().models, ['qwen4:fixture', 'fixture']);
  assert.deepEqual(localServers({ baseDir: dir }).list(), []);

  const answers = [], fileResults = [];
  const control = { onStop() {}, stopped: () => false, fallbackText: text => answers.push(text), fileResults: rows => fileResults.push(...rows) };
  const chat = { cwd, account: config.model, messages: [{ role: 'user', text: 'First' }, { role: 'assistant', text: 'Answer' }, { role: 'user', text: 'Second' }] };
  assert.equal(await runLocal(config, chat, control, options => ({
    async run({ model, messages, think }) {
      assert.equal(model, 'qwen4:fixture');
      assert.equal(think, 'low');
      assert.deepEqual(messages.map(m => m.content), ['First', 'Answer', 'Second']);
      const agent = createAgent(options);
      await assert.rejects(agent.callTool('fetch_url', {}), /unknown tool/);
      await assert.rejects(agent.callTool('print_tree', { directory: 'linked' }), /outside the workspace/);
      await agent.callTool('create_directory', { path: 'nested' });
      await agent.callTool('write_text_file', { path: 'nested/fixture.txt', content: 'tree fixture' });
      assert.match(await agent.callTool('print_tree', {}), /nested[\s\S]*fixture\.txt/);
      assert.match(await agent.callTool('list_directory', { path: 'nested' }), /fixture\.txt/);
      assert.match(await agent.callTool('read_text_file', { path: 'nested/fixture.txt' }), /tree fixture/);
      await agent.callTool('write_file', { path: 'lines.txt', content: 'first\nlast\n' });
      const head = await agent.callTool('read_text_file', { file_path: 'lines.txt', head: 1 });
      const tail = await agent.callTool('read_text_file', { path: 'lines.txt', tail: 1 });
      assert.match(head, /first/);
      assert.doesNotMatch(head, /last/);
      assert.match(tail, /2\tlast/);
      assert.doesNotMatch(tail, /first/);
      const result = await agent.callTool('search', { pattern: 'tree fixture', file_pattern: '**/*.txt' });
      assert.ok(result.matches.some(match => JSON.stringify(match).includes('fixture.txt')));
      assert.equal(await agent.callTool('read_text_file', { path: 'lines.txt', tail: '1' }), tail);
      await assert.rejects(agent.callTool('read_text_file', { path: 'lines.txt', tail: 'one' }), /expects integer/);
      await assert.rejects(agent.callTool('read_text_file', { path: 'lines.txt', top: 1 }), /does not accept top/);
      await assert.rejects(agent.callTool('apply_patch', {}), /requires patch/);
      await assert.rejects(agent.callTool('run_command', {}), /requires exactly one/);
      await assert.rejects(agent.callTool('write_file', { path: 'linked/test.txt', content: 'blocked' }), /outside the workspace/);
      const output = await agent.callTool('write_file', { path: 'test.txt', content: 'OK' });
      messages.push({ role: 'tool', name: 'write_file', content: output, ok: true });
      messages.push({ role: 'assistant', content: 'Finished' });
    },
  })), 'done');
  assert.equal(fs.readFileSync(path.join(cwd, 'test.txt'), 'utf8'), 'OK');
  assert.deepEqual(answers, ['Finished']);
  assert.equal(fileResults.length, 1);
  assert.equal(fileResults[0].ok, true);
  assert.match(fileResults[0].text, /test\.txt/);
});

test('local edits accept multiline text copied from read_file and preserve Windows line endings', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-edit-crlf-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const agent = createAgent({ roots: [{ path: dir, write: true }], toolNames: ['read_file', 'edit_file'] });
  const file = path.join(dir, 'fixture.txt');
  fs.writeFileSync(file, 'first\r\nkeep\r\nold\r\nlast\r\n');
  const read = await agent.callTool('read_file', { path: 'fixture.txt', start_line: 2, max_lines: 2 });
  const old_text = read.split('\n').slice(1).map(line => line.replace(/^\d+\t/, '')).join('\n');
  assert.equal(old_text, 'keep\nold');
  await agent.callTool('edit_file', { path: 'fixture.txt', old_text, new_text: 'keep\nnew\r\nadded' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'first\r\nkeep\r\nnew\r\nadded\r\nlast\r\n');
  await assert.rejects(agent.callTool('edit_file', { path: 'fixture.txt', old_text, new_text: 'stale' }), /old_text not found/);
  fs.writeFileSync(file, 'same\r\ntext\r\nsame\r\ntext\r\n');
  await assert.rejects(agent.callTool('edit_file', { path: 'fixture.txt', old_text: 'same\ntext', new_text: 'new' }), /occurs 2 times/);
});

test('local patches preserve line endings and reject stale or ambiguous context', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-patch-context-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { workspacePatchTool } = require('../structured-local-patch');
  const apply = workspacePatchTool(dir, new AbortController().signal)[0];
  const file = path.join(dir, 'suggestion.txt');
  const patch = body => ['*** Begin Patch', '*** Update File: suggestion.txt', '@@', body, '*** End Patch'].join('\n');
  for (const eol of ['\n', '\r\n', '']) {
    fs.writeFileSync(file, '  old ' + eol);
    assert.deepEqual(await apply({ patch: patch('-old\n+  new') }), { applied: true, files: ['suggestion.txt'] });
    assert.equal(fs.readFileSync(file, 'utf8'), '  new' + eol);
  }
  assert.deepEqual(await apply({ patch: patch('   new\n+last') }), { applied: true, files: ['suggestion.txt'] });
  assert.equal(fs.readFileSync(file, 'utf8'), '  new\nlast');
  const stale = '  old\n  old\n';
  fs.writeFileSync(file, stale);
  await assert.rejects(apply({ patch: patch('-old\n+new') }), /ambiguous/);
  await assert.rejects(apply({ patch: patch('-missing\n+new') }), /Read the current file/);
  assert.equal(fs.readFileSync(file, 'utf8'), stale);
  const diff = ['--- a/suggestion.txt', '+++ b/suggestion.txt', '@@ -1,2 +1,2 @@', '-  old', '+new', '   old', ''].join('\n');
  assert.deepEqual(await apply({ patch: diff }), { applied: true, files: ['suggestion.txt'] });
  assert.equal(fs.readFileSync(file, 'utf8'), 'new\n  old\n');
  const removal = ['--- a/suggestion.txt', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-new', '-  old', ''].join('\n');
  await assert.rejects(apply({ patch: removal }), /removal and rename/);
});

test('local chats can edit outside the workspace and gate deletion separately', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-full-folders-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'workspace');
  const outside = path.join(dir, 'other');
  const file = path.join(outside, 'fixture.txt');
  for (const folder of [cwd, outside]) fs.mkdirSync(folder);

  const config = { url: 'http://127.0.0.1:11437', model: 'fixture' };
  const hub = { baseDir: dir, config: { llm: config } };
  const flags = localServers(hub);
  const service = { accounts: () => [{ id: 'fixture' }] };
  const chats = createStructuredChat(hub, service);
  const created = chats.create({ cwd, account: 'fixture', agent: 'local' });
  assert.equal(created.fullFolderAccess, false);
  chats.configure(created.id, { revision: 0, serverId: 'default', account: 'fixture', effort: 'auto', fullFolderAccess: true });
  const chat = createStructuredChat(hub, service).load(created.id);
  assert.equal(chat.fullFolderAccess, true);
  chat.messages.push({ role: 'user', text: 'Edit fixture' });
  const prompts = [];
  let answer = 'deny';
  const control = { onStop() {}, stopped: () => false, fileResults() {}, finishText() {},
    async ask(title) { prompts.push(title); return answer; } };
  assert.equal(flags.settings().autoApproveDeletes, false);
  flags.setFlag('autoApproveCommands', true);
  assert.equal(await runLocal(config, chat, control, options => ({
    async run({ messages }) {
      const agent = createAgent(options);
      await agent.callTool('write_file', { path: file, content: 'before' });
      await agent.callTool('edit_file', { path: file, old_text: 'before', new_text: 'after' });
      assert.match(await agent.callTool('open_file', { path: file }), /after/);
      await assert.rejects(agent.callTool('delete', { path: file }), /did not approve/);
      assert.equal(fs.readFileSync(file, 'utf8'), 'after');
      assert.ok(prompts[0].includes(file));
      await assert.rejects(agent.callTool('execute_command', { command: process.execPath, args: ['--version'], cwd: outside }), /did not approve/);
      answer = 'allow';
      assert.equal((await agent.callTool('delete_path', { path: file })).deleted, true);
      assert.equal(fs.existsSync(file), false);
      await agent.callTool('write_file', { path: file, content: 'new' });
      flags.setFlag('autoApproveDeletes', true);
      answer = 'deny';
      await agent.callTool('delete_path', { path: file });
      assert.equal(fs.existsSync(file), false);
      assert.equal((await agent.callTool('run_command', { command: process.execPath, args: ['--version'], cwd: outside })).ok, true);
      assert.equal(prompts.length, 3);
      messages.push({ role: 'assistant', content: 'Finished' });
    },
  }), undefined, hub), 'done');
});

test('structured chat persists account, workspace, input and results, scopes approvals and rejects duplicate turns', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-structured-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = { accounts: () => [{ id: 'work', label: 'Work' }], async run(chat, text, control) {
    assert.equal(chat.account, 'work');
    assert.equal(chat.cwd, fs.realpathSync(dir));
    control.nativeId('provider-chat');
    const decision = await control.ask('테스트 도구', [{ value: 'allow', label: '허용' }], 'deny');
    control.delta(decision + ': ' + text);
    return 'done';
  } };
  const hub = { baseDir: dir };
  const chats = createStructuredChat(hub, service);
  const { id } = chats.create({ agent: 'codex', account: 'work', cwd: dir, group: 'group-1' });
  const chat = chats.load(id);
  chats.send(chat, { revision: 0, text: '첫 메시지' }, 'dot');
  assert.throws(() => chats.send(chat, { revision: 0, text: '중복' }), /이미 작업/);
  await Promise.resolve();
  const prompt = chats.view(chat).prompt;
  assert.equal(chats.view(chat).status, 'waiting');
  assert.throws(() => chats.answer(chat, { promptId: 'other', value: 'allow' }), /이미 처리/);
  chats.answer(chat, { promptId: prompt.id, value: 'allow' });
  await chats.wait(id);
  const reopened = createStructuredChat(hub, service);
  const saved = reopened.load(id);
  assert.equal(saved.nativeId, 'provider-chat');
  assert.equal(reopened.list('codex', 'group-1')[0].id, id);
  assert.equal(new Set(saved.messages.map(message => message.id)).size, 2);
  assert.deepEqual(reopened.view(saved).messages.map(({ id, ...message }) => message), [
    { role: 'user', text: '첫 메시지', origin: 'dot' }, { role: 'assistant', text: 'allow: 첫 메시지' },
  ]);
});

test('Codex turn state comes from App Server events and preserves the native thread ID', async () => {
  const calls = [], events = [];
  const control = { stopped: () => false, nativeId: id => events.push(id), delta: text => events.push(text), onStop() {} };
  const connect = (_, receive) => ({
    notify: method => calls.push(method), close() {},
    async request(method, params) {
      calls.push(method);
      if (method === 'thread/resume') {
        assert.equal(params.threadId, 'previous');
        return { thread: { id: 'previous' } };
      }
      if (method === 'turn/start') {
        assert.equal(params.input[0].text, '입력');
        await receive({ method: 'item/agentMessage/delta', params: { threadId: 'other', delta: 'ignore' } });
        await receive({ method: 'item/agentMessage/delta', params: { threadId: 'previous', delta: '응답' } });
        await receive({ method: 'turn/completed', params: { threadId: 'previous', turn: { id: 'turn', status: 'completed' } } });
        return { turn: { id: 'turn' } };
      }
    },
    disconnected: new Promise(() => {}),
  });
  assert.equal(await runCodex({}, { nativeId: 'previous', cwd: '/workspace' }, '입력', control, connect), 'done');
  assert.deepEqual(calls, ['initialize', 'initialized', 'thread/resume', 'turn/start']);
  assert.deepEqual(events, ['previous', '응답']);
});

test('AGY and Cursor ACP suppress replay, stream this turn and answer permission by request ID', async () => {
  for (const agent of ['agy', 'cursor']) {
    const output = [], replies = [], calls = [];
    const control = { stopped: () => false, delta: text => output.push(text), async ask() { return 'reject'; }, onStop() {} };
    const connect = (_, receive) => ({
      close() {},
      async request(method, params) {
        calls.push(method);
        const update = async text => receive({ method: 'session/update', params: { sessionId: 'native',
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
        if (method === 'initialize') return { protocolVersion: 1, agentCapabilities: { loadSession: true } };
        if (method === 'session/load') return update('이전 대화');
        assert.equal(params.prompt[0].text, '입력');
        await receive({ id: 7, method: 'session/request_permission', params: { sessionId: 'native',
          options: [{ optionId: 'reject', name: '거부' }] } }, result => replies.push(result));
        await update('새 응답');
        return { stopReason: 'end_turn' };
      },
    });
    assert.equal(await runAcp({}, { agent, nativeId: 'native', cwd: '/workspace' }, '입력', control, connect), 'done');
    assert.deepEqual(output, ['새 응답']);
    assert.deepEqual(replies, [{ id: 7, result: { outcome: { outcome: 'selected', optionId: 'reject' } } }]);
    assert.deepEqual(calls, ['initialize', 'session/load', 'session/prompt']);
  }
});

test('Claude SDK reuses the saved session and gives a final response if the stream has no deltas', async () => {
  const output = [];
  const control = { stopped: () => false, nativeId() {}, onStop() {}, fallbackText: text => output.push(text) };
  const loadSdk = async () => ({ query({ options }) {
    assert.equal(options.resume, 'saved');
    return { close() {}, async *[Symbol.asyncIterator]() {
      yield { type: 'result', subtype: 'success', session_id: 'saved', result: 'Claude 응답' };
    } };
  } });
  assert.equal(await runClaude({ ANTHROPIC_API_KEY: 'fixture' }, { nativeId: 'saved' }, '입력', control, loadSdk), 'done');
  assert.deepEqual(output, ['Claude 응답']);
});

test('a scheduled chat uses the stored conversation and labels its prompt as automation', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-scheduled-chat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = { baseDir: dir };
  hub.structuredChat = createStructuredChat(hub, { accounts: () => [{ id: 'profile' }], async run(chat, text, control) {
    assert.equal(chat.account, 'profile');
    control.delta('예약 결과');
    return 'done';
  } });
  const { id } = hub.structuredChat.create({ agent: 'cursor', account: 'profile', cwd: dir });
  assert.equal(await runScheduledChat(hub, { sessionId: id }, '예약 입력', Date.now() + 500, 10), '예약 결과');
  assert.equal(hub.structuredChat.load(id).messages[0].origin, 'schedule');
  assert.equal(hub.structuredChat.list()[0].internalSession,true);
  const saved = hub.structuredChat.load(id);
  hub.structuredChat.send(saved,{revision:saved.messages.length,text:'manual follow-up'});
  await hub.structuredChat.wait(id);
  assert.equal(hub.structuredChat.list()[0].internalSession,undefined);
});
