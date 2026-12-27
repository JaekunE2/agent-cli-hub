'use strict';
// pickle plugin: the secret-path listener only serves task pages / JSON / MCP, Pickle's replies land in the task,
// a user follow-up puts a finished task back on Pickle's list, and nothing answers without the key.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, createPickleServer } = require('../plugins/pickle/server');

test('pickle: adaptive polling counts spaced checks, not unchanged tasks or replies', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-poll-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let time = 0;
  const base = 'https://relay.example';
  let store = createStore(dir, () => time);
  const check = (ms = 30000) => { time += ms; return store.visit('json', base); };
  assert.strictEqual(check(), 300);
  store.add({ origin: 'pickle', text: 'hello' });
  assert.strictEqual(check(), 300);
  const task = store.add({ text: 'first' });
  assert.strictEqual(check(), 30);
  assert.strictEqual(check(0), 30);
  assert.strictEqual(check(), 30);
  store.pickleReply(task.id, 'working', 'doing');
  assert.strictEqual(check(), 30);
  store = createStore(dir, () => time);
  assert.strictEqual(check(), 300);
  store.say(task.id, 'follow');
  assert.strictEqual(check(), 30);
  assert.strictEqual(check(), 30);
  store.say(task.id, 'again');
  assert.deepStrictEqual([check(), check(), check(), check()], [30, 30, 30, 300]);
  store.add({ text: 'next' });
  assert.strictEqual(check(), 30);
  store.resetPoll();
  assert.strictEqual(check(), 300);
  assert.strictEqual(store.interval(base + ':8448'), 3600);
});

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
    assert.strictEqual(list.next_poll_seconds, 30);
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
    assert.deepStrictEqual(tools.result.tools.map((x) => x.name), ['list_tasks', 'get_task', 'reply_task', 'new_message']);
    const done = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'reply_task', arguments: { id: 'P1', text: '5곳 정리: …', status: 'done' } } });
    assert.ok(!done.result.isError, JSON.stringify(done));
    assert.strictEqual(store.find('P1').status, 'done');
    const listed = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_tasks', arguments: {} } });
    assert.strictEqual(JSON.parse(listed.result.content[0].text).next_poll_seconds, 30);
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

test('pickle: sessions that asked are told, app settings and the public-address override', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-watch-'));
  try {
    const store = createStore(dir);
    const t = store.add({ text: 'from a session', by: 't:5' });
    assert.deepStrictEqual(t.watch, ['t:5']);
    assert.deepStrictEqual(store.add({ text: 'from the web', by: 'web' }).watch, []);
    store.say('P1', 'more', 't:7');
    assert.deepStrictEqual(store.find('P1').watch, ['t:5', 't:7']);
    store.watch('P1', 't:5', false);
    assert.deepStrictEqual(store.find('P1').watch, ['t:7']);
    assert.throws(() => store.watch('P1', 'c:12'), /t:12/);

    // the plugin as an App Store app: settings instead of config.json, side instance = no listener
    const plugin = require('../plugins/pickle/server');
    const p = plugin({ id: 'pickle', config: {}, settings: { PICKLE_PORT: '7999', PICKLE_PUBLIC_URL: 'https://relay.example:9000/' }, instance: { main: false },
      baseDir: dir, dataDir: dir, routeBase: '/api/plugins/pickle', hub: {}, log() {} });
    assert.strictEqual(p.enabled, true);
    const call = (pth, method = 'GET', b = {}) => new Promise((ok) => {
      p.handleApi(pth, new URL(`http://x${pth}`), { method }, {}, async () => b, (res, code, body) => ok({ code, body }));
    });
    let r = await call('/api/plugins/pickle');
    assert.strictEqual(r.body.publicUrl, 'https://relay.example:9000');
    assert.strictEqual(r.body.port, 7999);
    r = await call('/api/plugins/pickle/config', 'POST', { publicUrl: 'https://other.example' });
    assert.strictEqual(r.body.publicUrl, 'https://other.example');
    assert.strictEqual((await call('/api/plugins/pickle/config', 'POST', { publicUrl: 'javascript:alert(1)' })).code, 400);
    assert.strictEqual((await call('/api/plugins/pickle/add')).code, 405);
    r = await call('/api/plugins/pickle/config', 'POST', { reset: true });
    assert.strictEqual(r.body.publicUrl, 'https://relay.example:9000');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('pickle: Pickle starts a conversation, asks for a hub session, works only in sessions it may use', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-s-'));
  const store = createStore(dir);
  const { createSessions } = require('../plugins/pickle/sessions');
  const calls = [];
  let mode = 'ask', shareAll = false;
  const terms = [{ id: '40', title: 'pickle work', status: 'idle', exited: null, needsInput: false, sessionId: 'sid-40', agent: 'claude' },
    { id: '7', title: 'mine', status: 'idle', exited: null, needsInput: false, sessionId: 'sid-7', agent: 'claude' },
    { id: '8', title: 'shell', status: 'idle', exited: null, needsInput: false, agent: '' }];
  const ccd = async (args) => {
    calls.push(args.join(' '));
    if (args[0] === 'ls') return { code: 0, out: JSON.stringify({ terms }) };
    if (args[0] === 'new') return { code: 0, out: 't:40 claude ready' };
    if (args[0] === 'log') return { code: 0, out: JSON.stringify({ messages: [{ role: 'assistant', text: 'done: 3 files', ts: '2026-12-03T05:00:00Z' }] }) };
    return { code: 0, out: 'ok' };
  };
  const told = [];
  const sessions = createSessions({ dir, approvalsDir: path.join(dir, 'approvals'), ccd, store, tell: (h) => told.push(h), getMode: () => mode, getCwd: () => path.join(dir, 'work'), getShareAll: () => shareAll });
  const key = 'k'.repeat(24);
  const replies = [];
  const srv = createPickleServer({ store, getKey: () => key, publicBase: () => 'https://relay.example:8448', onReply: (it) => replies.push(it.id), sessions });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}/${key}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  try {
    // Pickle starts a thread: it waits for the user (blocked), is not on Pickle's own list until the user answers
    const n = await (await post('/new', { title: '가입 확인', text: '인증 메일을 어느 주소로 받을까요?' })).json();
    assert.strictEqual(n.status, 'blocked');
    assert.deepStrictEqual(replies, [n.id]);
    assert.ok(!store.forPickle(store.find(n.id)));
    store.say(n.id, '회사 메일로', 'web');
    assert.ok(store.forPickle(store.find(n.id)));
    assert.strictEqual((await (await fetch(`${base}/tasks?all=1`, { headers: { accept: 'application/json' } })).json()).tasks.find((x) => x.id === n.id).started_by, 'pickle');

    // nobody's sessions are reachable before a grant
    assert.strictEqual((await fetch(`${base}/s/7`, { headers: { accept: 'application/json' } })).status, 403);
    assert.strictEqual((await post('/s/7/send', { text: 'rm -rf' })).status, 403);

    // ask mode: the request waits for the user, an approval file goes to the control bot
    const r = await (await post('/sessions/new', { title: '폴더 정리', prompt: 'G:/Download 의 pdf 목록을 만들어 줘' })).json();
    assert.strictEqual(r.status, 'pending');
    assert.ok(fs.existsSync(path.join(dir, 'approvals', `pickle-${r.id}.json`)));
    assert.ok(!calls.some((c) => c.startsWith('new')), 'nothing opened before the OK');
    const opened = await sessions.decide(r.id, true);
    assert.strictEqual(opened.status, 'open');
    assert.strictEqual(opened.term, 't:40');
    assert.ok(calls.some((c) => c.startsWith('send t:40 [Pickle · 사용자 승인')), 'first prompt typed with the Pickle prefix');

    // now Pickle reads and types into t:40, and its input is logged in the thread
    const x = await (await fetch(`${base}/s/40`, { headers: { accept: 'application/json' } })).json();
    assert.strictEqual(x.state, 'idle');
    assert.strictEqual(x.messages[0].text, 'done: 3 files');
    assert.strictEqual((await post('/s/40/send', { text: '엑셀로도 저장해 줘' })).status, 200);
    assert.ok(calls.includes('send t:40 [Pickle] 엑셀로도 저장해 줘 --clear-draft --resend'));
    assert.ok(store.find(r.task).messages.some((m) => m.from === 'pickle-act' && /엑셀로도/.test(m.text)));

    // a session the user shared can be used but not closed by Pickle; unsharing cuts it off
    sessions.share('t:7', true);
    assert.strictEqual((await post('/s/7/send', { text: '상태 알려 줘' })).status, 200);
    assert.strictEqual((await post('/s/7/close', {})).status, 403);
    sessions.share('t:7', false);
    assert.strictEqual((await post('/s/7/send', { text: 'again' })).status, 403);

    // share-all: every running agent session is listed and usable (not plain shells), but still not closable
    shareAll = true;
    const all = await (await fetch(`${base}/sessions`, { headers: { accept: 'application/json' } })).json();
    assert.deepStrictEqual(all.sessions.map((x) => x.term).sort(), ['t:40', 't:7']);
    assert.strictEqual((await post('/s/7/send', { text: '진행 상황?' })).status, 200);
    assert.strictEqual((await post('/s/8/send', { text: 'x' })).status, 403);
    assert.strictEqual((await post('/s/7/close', {})).status, 403);
    shareAll = false;
    assert.strictEqual((await post('/s/7/send', { text: 'x' })).status, 403);

    // MCP lists the session tools only while sessions are on
    const tools = async () => (await (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json()).result.tools.map((t) => t.name);
    assert.ok((await tools()).includes('send_session'));
    mode = 'off';
    assert.ok(!(await tools()).includes('send_session'));
    assert.strictEqual((await post('/sessions/new', { prompt: 'x' })).status, 403);
    assert.strictEqual((await post('/s/40/send', { text: 'x' })).status, 403);
  } finally { srv.close(); }
});

test('pickle: files both ways as @F mentions, safe downloads, audio transcribed, @F becomes a path for sessions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-'));
  const store = createStore(dir);
  const { createFiles } = require('../plugins/pickle/files');
  const runs = [];
  const files = createFiles({ dir, stt: () => ({ mode: 'auto', python: 'py' }), run: async (argv) => {
    runs.push(argv);
    const out = argv[argv.indexOf('--model') - 1];
    const audio = fs.readdirSync(argv[argv.indexOf('--model') - 2])[0];
    fs.writeFileSync(path.join(out, `${audio}.txt`), '[00:00] 내일 3시 회의');
    return { code: 0, out: '' };
  } });
  const key = 'k'.repeat(24);
  const replies = [];
  const uploads = [];
  const srv = createPickleServer({ store, getKey: () => key, publicBase: () => 'https://relay.example', onReply: (it) => replies.push(it.id), files,
    onUpload: (f) => { uploads.push(f.id); if (f.task) store.pickleReply(f.task, `${f.note ? `${f.note}\n` : ''}@${f.id}`); } });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}/${key}`;
  try {
    const t = store.add({ text: '견적 찾아 줘', by: 'test' });
    // raw upload with ?name= and task → Pickle's reply "@F1" in the task
    const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
    const r1 = await (await fetch(`${base}/upload?name=quote.png&task=${t.id}&note=${encodeURIComponent('견적서 캡처')}`, { method: 'POST', body: png, headers: { 'content-type': 'application/octet-stream' } })).json();
    assert.strictEqual(r1.id, 'F1'); assert.strictEqual(r1.mention, '@F1'); assert.strictEqual(r1.kind, 'image');
    assert.strictEqual(r1.url, 'https://relay.example/' + key + '/f/F1');
    assert.match(store.find(t.id).messages.at(-1).text, /견적서 캡처\n@F1/);
    // the image comes back with safe headers; the task JSON lists the mentioned file
    const g = await fetch(`${base}/f/F1`);
    assert.strictEqual(g.headers.get('content-type'), 'image/png');
    assert.strictEqual(g.headers.get('x-content-type-options'), 'nosniff');
    assert.match(g.headers.get('content-security-policy'), /sandbox/);
    assert.deepStrictEqual(Buffer.from(await g.arrayBuffer()), png);
    const tj = await (await fetch(`${base}/t/${t.id}`, { headers: { accept: 'application/json' } })).json();
    assert.deepStrictEqual(tj.files.map((f) => f.id), ['F1']);
    // an HTML file is never served inline
    const h = await (await fetch(`${base}/upload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x.html', data: Buffer.from('<script>1</script>').toString('base64') }) })).json();
    const hg = await fetch(`${base}/f/${h.id}`);
    assert.strictEqual(hg.headers.get('content-type'), 'application/octet-stream');
    assert.match(hg.headers.get('content-disposition'), /^attachment/);
    // multipart form (the upload form on the task page) with a call recording → transcribed through the queue
    const fd = new FormData();
    fd.append('task', t.id); fd.append('note', '통화');
    fd.append('file', new Blob([Buffer.from('ID3fakeaudio')]), '통화 0312.m4a');
    const r3 = await fetch(`${base}/upload`, { method: 'POST', body: fd, redirect: 'manual' });
    assert.strictEqual(r3.status, 303);
    const a = files.list().at(-1);
    assert.strictEqual(a.kind, 'audio'); assert.strictEqual(a.name, '통화 0312.m4a');
    for (let i = 0; i < 50 && files.find(a.id).transcript?.status !== 'done'; i++) await new Promise((ok) => setTimeout(ok, 20));
    assert.strictEqual(files.find(a.id).transcript.status, 'done');
    assert.strictEqual(runs[0][0], 'py');
    assert.strictEqual(await (await fetch(`${base}/f/${a.id}/transcript`)).text(), '[00:00] 내일 3시 회의');
    // MCP: tools listed, get_file returns the transcript
    const mcp = async (body) => (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) })).json();
    const tl = await mcp({ method: 'tools/list' });
    assert.ok(['upload_file', 'list_files', 'get_file'].every((n) => tl.result.tools.some((x) => x.name === n)));
    const gf = JSON.parse((await mcp({ method: 'tools/call', params: { name: 'get_file', arguments: { id: `@${a.id}` } } })).result.content[0].text);
    assert.strictEqual(gf.transcript_text, '[00:00] 내일 3시 회의');
    // for a hub session, @F becomes the local path
    assert.ok(files.expand('이거 봐 @F1').includes(files.find('F1').path));
    assert.strictEqual(files.expand('@F99 없음'), '@F99 없음');
    // the guide explains it
    assert.match(await (await fetch(`${base}/llms.txt`)).text(), /@F3/);
    assert.deepStrictEqual(uploads.length, 3);
  } finally { srv.close(); }
});
