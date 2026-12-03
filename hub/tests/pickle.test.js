'use strict';
// pickle plugin: the secret-path listener only serves task pages / JSON / MCP, Pickle's replies land in the task,
// a user follow-up puts a finished task back on Pickle's list, and nothing answers without the key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, createPickleServer } = require('../plugins/pickle/server');

test('pickle: secret address, task list, form reply, MCP, follow-up', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-'));
  const store = createStore(dir);
  const key = 'k'.repeat(24);
  const replies = [];
  const srv = createPickleServer({ store, getKey: () => key, publicBase: () => 'https://relay.example:8448', onReply: (it) => replies.push(it.id) });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const get = (p, h = {}) => fetch(base + p, { headers: h, redirect: 'manual' });
  try {
    const t = store.add({ text: '대전 근처 3D 프린터 출력 대행 업체 5곳 조사\n가격·납기 포함', by: 'test' });
    assert.strictEqual(t.id, 'P1');

    assert.strictEqual((await get('/')).status, 404);
    assert.strictEqual((await get('/wrongkey/tasks')).status, 404);
    assert.strictEqual((await get(`/${key}x/tasks`)).status, 404);

    const html = await (await get(`/${key}/`)).text();
    assert.match(html, /https:\/\/relay\.example:8448\/k+\/t\/P1/);
    assert.match(html, /3D 프린터/);
    const txt = await (await get(`/${key}/llms.txt`)).text();
    assert.match(txt, /status=done/);

    const list = await (await get(`/${key}/tasks`)).json();
    assert.deepStrictEqual(list.tasks.map((x) => x.id), ['P1']);
    assert.ok(store.visits().json, 'visit recorded');

    // form reply → 303 back to the task page, task becomes doing
    const r = await fetch(`${base}/${key}/t/P1/reply`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ text: '조사 시작합니다', status: 'doing' }) });
    assert.strictEqual(r.status, 303);
    assert.strictEqual(store.find('P1').status, 'doing');
    assert.deepStrictEqual(replies, ['P1']);
    const page = await (await get(`/${key}/t/P1`)).text();
    assert.match(page, /조사 시작합니다/);
    // HTML is escaped
    store.pickleReply('P1', '<script>alert(1)</script>');
    assert.doesNotMatch(await (await get(`/${key}/t/P1`)).text(), /<script>alert/);

    // bad status refused
    const bad = await fetch(`${base}/${key}/t/P1/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'x', status: 'dropped' }) });
    assert.strictEqual(bad.status, 400);

    // MCP
    const rpc = (m) => fetch(`${base}/${key}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(m) }).then((x) => x.json());
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    assert.strictEqual(init.result.serverInfo.name, 'hub-pickle-tasks');
    const tools = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.deepStrictEqual(tools.result.tools.map((x) => x.name), ['list_tasks', 'get_task', 'reply_task']);
    const done = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'reply_task', arguments: { id: 'P1', text: '5곳 정리: …', status: 'done' } } });
    assert.ok(!done.result.isError, JSON.stringify(done));
    assert.strictEqual(store.find('P1').status, 'done');
    const listed = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_tasks', arguments: {} } });
    assert.deepStrictEqual(JSON.parse(listed.result.content[0].text).tasks, [], 'done task leaves the list');

    // the user writes again → back on Pickle's list
    store.say('P1', '가격이 10만원 이하인 곳만 다시 추려 줘');
    assert.strictEqual(store.find('P1').status, 'open');
    assert.deepStrictEqual((await (await get(`/${key}/tasks`)).json()).tasks.map((x) => x.id), ['P1']);

    // cancelled task: Pickle cannot reply
    store.setStatus('P1', 'dropped');
    const late = await fetch(`${base}/${key}/t/P1/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'late' }) });
    assert.strictEqual(late.status, 409);
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pickle: login page, cookie session, Basic auth, lockout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-auth-'));
  const { createAuth } = require('../plugins/pickle/server');
  const store = createStore(dir); const auth = createAuth(dir);
  const key = 'q'.repeat(24);
  const srv = createPickleServer({ store, getKey: () => key, publicBase: () => 'http://127.0.0.1', auth });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    store.add({ text: 'login test task' });
    assert.strictEqual((await fetch(`${base}/`, { redirect: 'manual' })).headers.get('location'), '/login');
    assert.strictEqual((await fetch(`${base}/tasks`, { headers: { accept: 'application/json' } })).status, 401);
    assert.throws(() => auth.set('jv', 'short'), /3~40|10자/);
    auth.set('tester', 'correct-horse-1');
    const login = (pw) => fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ user: 'tester', password: pw }) });
    assert.strictEqual((await login('wrong-password')).status, 401);
    const ok = await login('correct-horse-1');
    assert.strictEqual(ok.status, 303);
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
    const list = await (await fetch(`${base}/tasks`, { headers: { cookie } })).json();
    assert.deepStrictEqual(list.tasks.map((x) => x.id), ['P1']);
    assert.match(await (await fetch(`${base}/`, { headers: { cookie } })).text(), /http:\/\/127\.0\.0\.1\/t\/P1/);
    const basic = 'Basic ' + Buffer.from('tester:correct-horse-1').toString('base64');
    assert.strictEqual((await fetch(`${base}/tasks`, { headers: { authorization: basic } })).status, 200);
    // a new password ends the old sessions
    auth.set('tester', 'another-pass-22');
    assert.strictEqual((await fetch(`${base}/tasks`, { headers: { cookie, accept: 'application/json' } })).status, 401);
    // five failures lock the address out for a while
    for (let i = 0; i < 5; i++) await login('bad-' + i);
    assert.strictEqual((await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ user: 'tester', password: 'another-pass-22' }) })).status, 429);
    assert.strictEqual((await fetch(`${base}/${key}/tasks`)).status, 200, 'secret address still works');
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
