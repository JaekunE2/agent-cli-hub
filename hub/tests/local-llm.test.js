'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { localServers, modelThinking } = require('../local-llm-servers');
const { createStructuredChat } = require('../structured-chat');
const { createUnifiedVault } = require('../unified-vault');
const { localVault } = require('../structured-local-vault');
const { localSessionTools, requestedHubSession } = require('../structured-local-sessions');
const { imageReferences, encodeImages } = require('../structured-local-images');
const { runLocal } = require('../structured-local');
const { updateSince } = require('../structured-chat-updates');
const { localSearchTools } = require('../structured-local-search');
const { prepareLocalToolArgs } = require('../structured-local-tool-args');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-local-llm-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function json(res, data) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
}

test('a chat retains its registered server and only uses that server’s model list', async t => {
  let redirected = 0;
  const target = await serve(t, (_req, res) => { redirected++; json(res, {}); });
  const url = await serve(t, (req, res) => {
    if (req.url === '/api/tags') return json(res, { models: [{ name: 'qwen4:test' }] });
    if (req.url === '/api/show') return json(res, { thinking: { values: [false, 'low', 'high', 'unsupported'] } });
    res.writeHead(302, { location: target }); res.end();
  });
  const baseDir = temp(t);
  const hub = { baseDir, config: { llm: { url: target, model: 'legacy' } } };
  const servers = localServers(hub);
  await assert.rejects(servers.add({ label: 'Redirect', url: url + '/redirect' }));
  await assert.rejects(servers.add({ label: 'Credentials', url: url.replace('://', '://user:secret@') }), /HTTPS/);
  await assert.rejects(servers.add({ label: 'Public', url: 'http://example.com' }), /HTTPS/);
  assert.equal(redirected, 0);
  const profile = await servers.add({ label: 'Second', url });
  assert.deepEqual(await servers.efforts(profile.id, 'qwen4:test'), ['auto', 'off', 'low', 'high']);
  const chats = createStructuredChat(hub);
  assert.throws(() => chats.create({ cwd: baseDir, agent: 'local', serverId: profile.id, account: 'legacy' }));
  const chat = chats.create({ cwd: baseDir, agent: 'local', serverId: profile.id, account: 'qwen4:test' });
  assert.equal(createStructuredChat(hub).load(chat.id).serverId, profile.id);
  assert.deepEqual(chats.accounts('local').map(a => a.id), ['legacy']);
});

test('OpenAI compatible servers use the configured v1 endpoint and Qwen4 effort levels', async t => {
  const paths = [], model = 'Qwen/Qwen4-35B-A3B';
  const url = await serve(t, (req, res) => {
    paths.push(req.url);
    json(res, { data: [{ id: model, max_model_len: 131072 }, { id: 'qwen4-35b-a3b', max_model_len: 131072 }] });
  });
  const servers = localServers({ baseDir: temp(t) });
  const profile = await servers.add({ label: 'Qwen', url: url + '/v1/' });
  assert.equal(profile.protocol, 'openai');
  assert.equal(profile.contextLengths[model], 131072);
  assert.deepEqual(profile.models, [model, 'qwen4-35b-a3b']);
  assert.deepEqual(await servers.efforts(profile.id, model), ['auto', 'off', 'low', 'high', 'xhigh']);
  assert.deepEqual(paths, ['/v1/models']);
  assert.equal(modelThinking(model, 'auto', profile), undefined);
  assert.equal(modelThinking(model, 'off', profile), false);
  assert.equal(modelThinking(model, 'high', profile), 'high');
});

test('Vault local targets gate skill files and require approval before a real MCP tool call', async t => {
  const dir = temp(t);
  const vault = createUnifiedVault({ repoRoot: dir, homeDir: dir });
  vault.saveSkill({ name: 'allowed', content: 'Skill instructions', targets: ['local'] });
  vault.saveSkill({ name: 'excluded', content: 'Other instructions', targets: ['codex'] });
  const skillDir = path.join(vault.getVaultDir(), 'skills', 'allowed');
  fs.writeFileSync(path.join(dir, 'outside.txt'), 'private');
  fs.symlinkSync(dir, path.join(skillDir, 'outside'), 'junction');
  let calls = 0, allowed = false;
  const url = await serve(t, async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer fixture-secret');
    if (req.method !== 'POST') return res.writeHead(405).end();
    let body = '';
    for await (const chunk of req) body += chunk;
    const { method, id, params } = JSON.parse(body);
    if (id === undefined) return res.writeHead(202).end();
    let result;
    if (method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } };
    if (method === 'tools/list') result = params?.cursor === 'page-2'
      ? { tools: [{ name: 'browser.open', inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } }] }
      : { tools: [{ name: 'echo', inputSchema: { type: 'object' } }], nextCursor: 'page-2' };
    if (method === 'tools/call') { calls++; result = { content: [{ type: 'text', text: 'checked' }] }; }
    json(res, { jsonrpc: '2.0', id, result });
  });
  vault.saveMcp({ name: 'fixture', url, targets: ['local'], bearer_token: 'fixture-secret' });
  vault.saveMcp({ name: 'disabled', url, targets: ['local'], enabled: false });
  const resources = localVault(vault, dir, { ask: async () => allowed ? 'allow' : 'deny' }, new AbortController().signal);
  try {
    assert.doesNotMatch(resources.system, /fixture-secret|excluded|disabled/);
    assert.equal(resources.tools.read_vault_skill[0]({ name: 'allowed' }), 'Skill instructions');
    assert.throws(() => resources.tools.read_vault_skill[0]({ name: 'allowed', file: 'outside/outside.txt' }));
    assert.throws(() => resources.tools.read_vault_skill[0]({ name: 'excluded' }));
    const { tools } = await resources.tools.list_mcp_tools[0]({ server: 'fixture' });
    assert.deepEqual(tools.map(tool => tool.name), ['echo', 'browser.open']);
    const browser = tools[1];
    assert.match(browser.hubTool, /^[A-Za-z0-9_-]{1,64}$/);
    assert.deepEqual(resources.discoveredTools[browser.hubTool][2], browser.inputSchema);
    await assert.rejects(resources.discoveredTools[browser.hubTool][0]({ url: 'https://example.com' }), /not approved/);
    const args = { server: 'fixture', name: 'echo' };
    await assert.rejects(resources.tools.call_mcp_tool[0](args), /not approved/);
    assert.equal(calls, 0);
    allowed = true;
    assert.deepEqual((await resources.discoveredTools[browser.hubTool][0]({ url: 'https://example.com' })).text, ['checked']);
    assert.equal(calls, 1);
    vault.saveMcp({ name: 'fixture', url, targets: ['codex'] });
    await assert.rejects(resources.tools.call_mcp_tool[0](args), /unavailable/);
    assert.equal(calls, 1);
  } finally { await resources.close(); }
});

test('inference phase alone wakes structured chat polling', () => {
  const view = { partial: '', messages: [], status: 'working', phase: 'thinking' };
  const params = new URLSearchParams({ after: 0, offset: 0, status: 'working', phase: 'connecting' });
  assert.equal(updateSince(view, params).changed, true);
  params.set('phase', 'thinking');
  assert.equal(updateSince(view, params).changed, false);
});

test('local final reply replaces temporary streamed text', () => {
  const view = { agent: 'local', partial: '', messages: [{ role: 'assistant', text: 'Final reply' }], status: 'done' };
  const params = new URLSearchParams({ after: 0, offset: 4, status: 'working' });
  const update = updateSince(view, params);
  assert.equal(update.completedFrom, undefined);
  assert.equal(update.messages[0].text, 'Final reply');
});

test('local chat counts every tool, limits the live list and preserves the full result history', async t => {
  const baseDir = temp(t);
  let reached, release;
  const ready = new Promise(resolve => { reached = resolve; });
  const pause = new Promise(resolve => { release = resolve; });
  const chats = createStructuredChat({ baseDir }, {
    accounts: () => [{ id: 'fixture' }],
    async run(_chat, _text, control) {
      for (let i = 0; i < 12; i++) {
        control.tool('tool_' + i, 'running');
        control.tool('tool_' + i, i === 1 ? 'reused' : 'done');
      }
      control.tool('last_tool', 'running');
      reached();
      await pause;
      control.tool('last_tool', 'failed', 'arguments', 'missing required field');
      control.finishText('Fixture completed');
      return 'done';
    },
  });
  const { id } = chats.create({ cwd: baseDir, agent: 'local', account: 'fixture' });
  chats.send(chats.load(id), { text: 'Test tools', revision: 0 });
  await ready;
  const running = chats.view(chats.load(id));
  release();
  await chats.wait(id);
  assert.equal(running.toolCount, 13);
  assert.equal(running.toolFinished, 12);
  assert.equal(running.tools.length, 10);
  assert.equal(running.tools.at(-1).outcome, 'running');
  const completed = chats.view(chats.load(id)).messages.at(-1);
  assert.ok(Number.isSafeInteger(completed.ts));
  const saved = chats.load(id).messages;
  assert.ok(Number.isSafeInteger(saved[0].ts) && completed.ts >= saved[0].ts);
  assert.equal(completed.tools.length, 13);
  assert.equal(completed.tools[1].outcome, 'reused');
  assert.equal(completed.tools.at(-1).reason, 'arguments');
});

for (const toolRan of [false, true]) {
  test(`an incomplete model stream ${toolRan ? 'summarizes completed tools without replay' : 'retries before any tools run'}`, async t => {
    const requests = [], root = temp(t);
    const url = await serve(t, async (req, res) => {
      let data = '';
      for await (const chunk of req) data += chunk;
      requests.push(JSON.parse(data));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (delta, finish_reason) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
      if (requests.length === 1 && toolRan) {
        send({ tool_calls: [{ index: 0, id: 'call_write', function: { name: 'write_file',
          arguments: JSON.stringify({ path: 'observed.txt', content: 'once', append: true }) } }] }, 'tool_calls');
        return res.end('data: [DONE]\n\n');
      }
      if (requests.length === (toolRan ? 2 : 1)) {
        send({ reasoning_content: 'unfinished' });
        return res.end();
      }
      send({ content: 'Confirmed report' }, 'stop');
      res.end('data: [DONE]\n\n');
    });
    let answer, files;
    const control = { onStop() {}, stopped: () => false, delta() {}, finishText(value) { answer = value; },
      fileResults(results) { files = results; } };
    const pending = runLocal({ url, protocol: 'openai' }, {
      account: 'fixture', cwd: root, messages: [{ role: 'assistant', text: 'Previous error output', error: 'interrupted' },
        { role: 'user', text: 'Write a file' }],
    }, control);
    if (toolRan) {
      await assert.rejects(pending, /완료 신호.*확인된 작업 결과/);
      assert.equal(fs.readFileSync(path.join(root, 'observed.txt'), 'utf8'), 'once');
      assert.equal(files.length, 1);
      assert.equal(files[0].ok, true);
      const request = requests[2];
      assert.equal(request.tools, undefined);
      assert.ok(request.messages.every(message => message.role !== 'tool' && !message.tool_calls));
      assert.match(request.messages.at(-1).content, /observed\.txt/);
    } else {
      assert.equal(await pending, 'done');
      assert.equal(requests.length, 2);
      assert.deepEqual(requests[0].messages, requests[1].messages);
    }
    assert.equal(answer, 'Confirmed report');
    assert.ok(requests.every(request => !JSON.stringify(request.messages).includes('Previous error output')));
  });
}

test('a saved run left active after restart is uncertain in both detail and list', t => {
  const baseDir = temp(t);
  const dir = path.join(baseDir, 'data', 'structured-chat');
  fs.mkdirSync(dir, { recursive: true });
  const id = 'chat-12000000-0000-4000-8000-000000000000';
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ id, agent: 'local', status: 'working', messages: [] }));
  const chats = createStructuredChat({ baseDir }, {});
  assert.equal(chats.list('local')[0].status, 'uncertain');
  assert.equal(chats.view(chats.load(id)).status, 'uncertain');
});

test('a truncated tool call is retried before it can change a file', async t => {
  const root = temp(t), file = path.join(root, 'fixture.txt');
  let requests = 0, final;
  const url = await serve(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages } = JSON.parse(body);
    requests++;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const call = { index: 0, id: 'call_' + requests, function: { name: 'write_file',
      arguments: '{"path":"fixture.txt","append":true,"content":"once"}' } };
    if (requests === 2) {
      assert.equal(fs.existsSync(file), false);
      assert.ok(messages.every(message => !message.tool_calls));
    }
    const delta = requests <= 2 ? { tool_calls: [call] } : { content: 'Done.' };
    const finish_reason = requests === 1 ? 'length' : requests === 2 ? 'tool_calls' : 'stop';
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\ndata: [DONE]');
  });
  const control = { onStop() {}, stopped: () => false, delta() {}, finishText(text) { final = text; }, fileResults() {} };
  const chat = { account: 'fixture', cwd: root, messages: [{ role: 'user', text: 'Append once' }] };
  assert.equal(await runLocal({ url, protocol: 'openai' }, chat, control), 'done');
  assert.equal(fs.readFileSync(file, 'utf8'), 'once');
  assert.equal(final, 'Done.');
});

test('the same file change is reused within a request, including aliases and argument order', async t => {
  const root = temp(t), file = path.join(root, 'fixture.txt');
  let requests = 0, recorded;
  const url = await serve(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages } = JSON.parse(body);
    requests++;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const alias = requests === 2;
    const call = { index: 0, id: 'call_' + requests, function: {
      name: alias ? 'write_text_file' : 'write_file',
      arguments: alias ? '{"append":true,"text":"once","file_path":"fixture.txt"}' : '{"path":"fixture.txt","content":"once","append":true}',
    } };
    if (requests === 3) assert.match(messages.at(-1).content, /Already executed/);
    const delta = requests < 3 ? { tool_calls: [call] } : { content: 'Done.' };
    const finish_reason = requests < 3 ? 'tool_calls' : 'stop';
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  });
  const control = { onStop() {}, stopped: () => false, delta() {}, finishText() {}, fileResults(records) { recorded = records; } };
  const chat = { account: 'fixture', cwd: root, messages: [{ role: 'user', text: 'Append once' }] };
  assert.equal(await runLocal({ url, protocol: 'openai' }, chat, control), 'done');
  assert.equal(fs.readFileSync(file, 'utf8'), 'once');
  assert.equal(recorded.length, 1);
});

test('local model reads the last SSE event without a trailing line break', async t => {
  const root = temp(t);
  let requests = 0, final;
  const url = await serve(t, (_req, res) => {
    requests++;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] }));
  });
  const control = { onStop() {}, stopped: () => false, delta() {}, finishText(text) { final = text; }, fileResults() {} };
  const chat = { account: 'fixture', cwd: root, messages: [{ role: 'user', text: 'Reply with OK' }] };
  assert.equal(await runLocal({ url, protocol: 'openai' }, chat, control), 'done');
  assert.equal(requests, 1);
  assert.equal(final, 'OK');
});

test('a rejected patch followed by instructions triggers one actual repair call', async t => {
  const root = temp(t), file = path.join(root, 'sample.txt');
  fs.writeFileSync(file, 'before\n');
  let requests = 0, final;
  const url = await serve(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages } = JSON.parse(body);
    requests++;
    if (requests === 3) assert.match(messages.at(-1).content, /no correction was applied/);
    const patch = requests === 1 ? '*** Begin Patch\n*** Update File: sample.txt\n@@\ninvalid\n*** End Patch'
      : "apply_patch <<'PATCH'\n*** Begin Patch\n*** Update File: sample.txt\n@@\n-before\n+after\n*** End Patch\nPATCH";
    const call = requests === 1 || requests === 3;
    const delta = call ? { tool_calls: [{ index: 0, id: 'patch_' + requests, function: {
      name: 'apply_patch', arguments: requests === 1 ? JSON.stringify({ patch }) : patch,
    } }] } : { content: requests === 2 ? 'Please run the patch yourself.' : 'Applied.' };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: call ? 'tool_calls' : 'stop' }] }) + '\n\n');
  });
  const control = { onStop() {}, stopped: () => false, delta() {}, finishText(text) { final = text; }, fileResults() {} };
  const chat = { account: 'fixture', cwd: root, messages: [{ role: 'user', text: 'Update sample.txt' }] };
  assert.equal(await runLocal({ url, protocol: 'openai' }, chat, control), 'done');
  assert.equal(requests, 4);
  assert.equal(fs.readFileSync(file, 'utf8'), 'after\n');
  assert.equal(final, 'Applied.');
});

test('local search accepts a single-file scope and a requested result count', async t => {
  const root = temp(t);
  fs.writeFileSync(path.join(root, 'selected.txt'), 'needle first\nneedle second\n');
  fs.writeFileSync(path.join(root, 'another.txt'), 'needle elsewhere\n');
  const [search, , schema] = localSearchTools(root).search;
  const args = prepareLocalToolArgs('search', { pattern: 'needle', path: 'selected.txt', max_results: 1 }, schema);
  const result = await search(args);
  assert.equal(result.matches.length, 1);
  assert.match(JSON.stringify(result.matches[0]), /selected\.txt/);
  const range = prepareLocalToolArgs('open_file', { path: 'selected.txt', line_start: 2 }, {
    properties: { path: { type: 'string' }, start_line: { type: 'integer' } },
  });
  assert.equal(range.start_line, 2);
});

test('local Hub tools read an explicit session and scope discovery to the current workspace', async t => {
  const cwd = temp(t);
  const target = '01a24fa0-7017-75cc-bd02-410a1b464a46';
  const project = '01a24fa0-7017-75cc-bd02-410a1b464a47';
  const other = '01a24fa0-7017-75cc-bd02-410a1b464a48';
  let reads = 0;
  const base = await serve(t, (req, res) => {
    assert.equal(req.headers['x-token'], 'fixture-token');
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/search') {
      assert.equal(url.searchParams.get('screens'), '0');
      return json(res, { ready: true, sessions: [
        { sessionId: project, cwd, title: 'Matching', hits: [{ i: 2, snippet: 'omit' }] },
        { sessionId: other, cwd: cwd + '-other', title: 'Outside folder' },
      ] });
    }
    reads++;
    json(res, { cwd: url.searchParams.get('id') === project ? cwd : cwd + '-other', agent: 'codex', base: 10, total: 30,
      messages: [{ role: 'user', text: 'token test' }, { role: 'assistant', text: 'api_key=fixture-secret' }] });
  });
  const id = 'chat-01a24fa0-7017-75cc-bd02-410a1b464a49';
  const tools = localSessionTools({ port: new URL(base).port, token: 'fixture-token' }, { cwd, id }, `Continue ${target}`, new AbortController().signal);
  await assert.rejects(tools.hub_log[0]({ id }), { code: 'TOOL_ARGUMENTS', message: /already in context/ });
  await assert.rejects(tools.hub_log[0]({ id: other }), /session ID/);
  assert.equal(reads, 0);
  assert.deepEqual((await tools.hub_search[0]({ query: 'Matching' })).sessions,
    [{ id: project, agent: undefined, title: 'Matching', messageIndices: [2] }]);
  assert.equal((await tools.hub_log[0]({ id: project })).messages[0].i, 10);
  assert.equal((await tools.hub_log[0]({ id: target, count: 1 })).messages[0].text, 'api_key=[REDACTED]');
});

test('only a single session explicitly requested for history is prefetched', () => {
  const id = 'ddcd78d6-f70b-4946-9864-58ce0300e22b';
  assert.equal(requestedHubSession(`세션 ${id}에서 무슨 작업을 했는지 확인해줘`), id);
  assert.equal(requestedHubSession(`Create a file named ${id}`), '');
  assert.equal(requestedHubSession(`Read Hub sessions ${id} and 01a24fa0-7017-75cc-bd02-410a1b464a46`), '');
});

test('local chat stores image references and loads bytes only from the workspace or uploads', async t => {
  const baseDir = temp(t), cwd = path.join(baseDir, 'workspace');
  const uploads = path.join(baseDir, 'uploads');
  fs.mkdirSync(cwd);
  fs.mkdirSync(uploads);
  const screenshot = path.join(uploads, 'Clipboard screenshot.png');
  const outside = path.join(baseDir, 'outside.png');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQr8AAAAASUVORK5CYII=', 'base64');
  fs.writeFileSync(screenshot, png);
  fs.writeFileSync(outside, png);
  const link = path.join(cwd, 'linked');
  fs.symlinkSync(baseDir, link, 'junction');
  assert.throws(() => imageReferences(cwd, baseDir, '', [path.join(link, 'outside.png')]));
  assert.deepEqual(imageReferences(cwd, baseDir, `Read \"${screenshot}\"`), [screenshot]);
  assert.deepEqual(imageReferences(cwd, baseDir, `Create \"${path.join(cwd, 'future.png')}\"`), []);
  assert.deepEqual(await encodeImages(cwd, baseDir, [screenshot]), ['data:image/png;base64,' + png.toString('base64')]);
  const chats = createStructuredChat({ baseDir }, { accounts: () => [{ id: 'fixture' }], async run() { return 'done'; } });
  const chat = chats.load(chats.create({ agent: 'local', account: 'fixture', cwd }).id);
  const turn = chats.send(chat, { revision: 0, text: '', imagePaths: [screenshot] });
  assert.deepEqual(turn.messages[0].imagePaths, [screenshot]);
  await chats.wait(chat.id);
  const url = await serve(t, (_req, res) => json(res, { capabilities: ['vision'] }));
  chat.messages.push({ role: 'user', text: 'Read it again' });
  const control = { onStop() {}, stopped: () => false, fallbackText() {}, fileResults() {} };
  assert.equal(await runLocal({ url }, chat, control, () => ({ async run({ messages }) {
    assert.deepEqual(messages[0].images, ['data:image/png;base64,' + png.toString('base64')]);
    assert.equal(messages.at(-1).images, undefined);
    messages.push({ role: 'assistant', content: 'Read' });
  } }), undefined, { baseDir }), 'done');
});
