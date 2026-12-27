'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { makeWebhookNotifier } = require('../hub-webhooks');
const { createHubEvents } = require('../hub-events');
const { createSessionRoutes } = require('../routes-sessions');

test('session archive, shared snippets, and durable direct calls use server routes', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-shared-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sid = '11111111-2222-3333-4444-555555555555';
  const docs = new Map([[sid, { id: sid, cwd: root, agent: 'codex', msgs: [{ role: 'assistant', text: 'Answer' }], mtime: Date.now() - 20 * 86400000 }]]);
  const runner = path.join(root, 'runner.js');
  const release = path.join(root, 'release');
  fs.writeFileSync(runner, "const fs = require('fs'); const timer = setInterval(() => { if (!fs.existsSync(process.argv[2])) return; clearInterval(timer); console.log('test answer'); }, 30); setTimeout(() => process.exit(), 5000).unref();");
  const hub = {
    baseDir: root, claudeDir: root, config: {}, terms: new Map(), getVaultDir: () => path.join(root, 'vault'),
    index: { get: id => docs.get(id), docs }, projects: { hidden: () => new Set() },
    sessionDisplayTitle: id => id, validSessionId: id => id === sid,
    cliModelEffortArgs: () => [], stripAnsi: value => value,
    codexLaunch: () => ({ cmd: process.execPath, args: [runner, release] }),
  };
  const routes = createSessionRoutes(hub, null, assert.fail);
  const request = async (route, payload) => {
    const url = new URL(route, 'http://localhost');
    let status, data;
    await routes.handleSessionRoutes(url.pathname, url, { method: payload ? 'POST' : 'GET' }, {},
      async () => payload, (_res, code, value) => { status = code; data = value; }, () => true);
    return { status, ...data };
  };
  const archive = '/api/session/archive';
  assert.equal((await request(archive)).eligibleCount, 1);
  assert.equal((await request(archive, { action: 'bulk' })).count, 1);
  assert.equal((await request(archive)).sessions[0].sessionId, sid);
  assert.equal((await request(archive, { action: 'restore', id: sid })).count, 1);
  await request('/api/slash-snippets', { name: 'review', prompt: 'Review these changes' });
  assert.equal((await request('/api/slash-snippets')).snippets[0].prompt, 'Review these changes');
  assert.ok(fs.existsSync(path.join(root, 'vault', 'slash-snippets.json')));

  const callId = 'dc-test-1';
  const callPath = '/api/transcript/direct-calls?id=' + sid;
  const pending = request('/api/transcript/sidechat', {
    sessionId: sid, callId, agent: 'codex', question: 'Test', referenceIndex: 1, selectedText: 'Answer',
  });
  await new Promise(resolve => setImmediate(resolve));
  const live = await request(callPath);
  assert.equal(live.directCalls[0].status, 'running');
  assert.equal((await request(callPath + '&directRev=' + live.directRev)).directCalls, undefined);
  fs.writeFileSync(release, '');
  assert.equal((await pending).reply, 'test answer');
  hub._sidechatJobs.clear();
  const done = await request(callPath + '&directRev=' + live.directRev);
  assert.equal(done.directCalls[0].reply, 'test answer');
  assert.equal(done.directCalls[0].referenceIndex, 1);
  assert.equal(done.directCalls[0].referenceText, 'Answer');
  await request('/api/transcript/direct-calls', { sessionId: sid, callId });
  assert.deepEqual((await request(callPath)).directCalls, []);
  await request('/api/transcript/direct-calls', {
    action: 'import', sessionId: sid,
    entries: [
      { id: callId, agent: 'codex', status: 'done', reply: 'Deleted answer' },
      { id: 'dc-legacy', agent: 'claude', status: 'done', reply: 'Migrated answer' },
    ],
  });
  assert.deepEqual((await request(callPath)).directCalls.map(entry => entry.reply), ['Migrated answer']);

  // A provider can return a final answer after cancellation. Simulate that race
  // without signalling the child process or making a model request.
  const late = request('/api/transcript/sidechat', {
    sessionId:sid, callId:'dc-late', agent:'codex', question:'cancel',
  });
  await new Promise(resolve=>setImmediate(resolve));
  const job = [...hub._sidechatJobs.values()].find(j=>j.status==='running');
  job.cancelled=true;
  assert.match((await late).error,/중단/);
  const row=(await request(callPath)).directCalls.find(r=>r.id==='dc-late');
  assert.equal(row.status,'error');
  assert.equal(row.cancelled,true);
  assert.match(row.error,/중단/);
});

test('SSE connects and sends an event frame over HTTP', async () => {
  const events = createHubEvents();
  const server = http.createServer(events.connect);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/events`);
    const reader = response.body.getReader();
    const first = Buffer.from((await reader.read()).value).toString();
    assert.match(first, /event: ready/);
    events.publish('direct', { sessionId: 'demo' });
    const second = Buffer.from((await reader.read()).value).toString();
    assert.match(second, /event: direct\ndata: {"sessionId":"demo"}/);
    await reader.cancel();
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('webhook payloads carry a deep link with no Hub authentication data', async () => {
  const sent = [];
  const hooks = makeWebhookNotifier({
    hubUrl: 'https://hub.example.test/?t=secret', slack: 'https://hooks.slack.com/services/demo',
    dooray: 'https://hook.dooray.com/services/demo', discord: 'https://discord.com/api/webhooks/demo',
    telegram: 'https://api.telegram.org/botdemo/sendMessage', telegramChatId: 123,
  }, async (url, options) => {
    sent.push({ host: url.host, data: JSON.parse(options.body), redirect: options.redirect });
    return { ok: true };
  });
  await hooks.send('Test', 't:32');
  assert.equal(sent.length, 4);
  for (const { data, redirect } of sent) {
    assert.match(data.text || data.content, /hub\.example\.test\/\?open=t%3A32/);
    assert.doesNotMatch(data.text || data.content, /secret/);
    assert.equal(redirect, 'error');
  }
  assert.equal(sent.find(item => item.host === 'api.telegram.org').data.chat_id, 123);
});

test('webhook runtime config persists generic HTTPS webhook and never exposes secret URLs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-wh-test-'));
  try {
    const storePath = path.join(dir, 'webhooks.json');
    const sent = [];
    const hooks = makeWebhookNotifier({}, async (url, options) => {
      sent.push({ host: url.host, data: JSON.parse(options.body) });
      return { ok: true, status: 200 };
    }, { storePath });
    const saved = hooks.updateConfig({
      hubUrl: 'https://hub.example.test',
      generic: 'https://hooks.example.org/notify/secret-token',
    });
    assert.equal(saved.enabled, true);
    assert.equal(saved.configured.generic, true);
    assert.doesNotMatch(JSON.stringify(saved), /secret-token/);
    const res = await hooks.sendTest();
    assert.equal(res.length, 1);
    assert.equal(res[0].ok, true);
    assert.equal(sent[0].host, 'hooks.example.org');
    assert.match(sent[0].data.text, /Agent CLI Hub/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('webhook tests only notify the chosen channel and invalidate stale results on edit',async()=>{
  const targets=[];
  const notify=makeWebhookNotifier({
    slack:'https://hooks.slack.com/services/one',discord:'https://discord.com/api/webhooks/two',
    telegram:'https://api.telegram.org/botdemo/sendMessage',telegramChatId:'12345',hubUrl:'https://hub.example.org/foo?key=test-only',
  },async(url,opts)=>{
    targets.push([url.hostname,JSON.parse(opts.body)]);
    return {ok:targets.length===1,status:targets.length===1?204:400};
  });
  const before=notify.getPublicConfig();
  assert.equal(before.testByChannel,true);
  assert.doesNotMatch(JSON.stringify(before),/12345|services|botdemo|two|test-only/);
  await notify.sendTest('discord');
  await notify.sendTest('slack');
  assert.deepEqual(targets.map(t=>t[0]),['discord.com','hooks.slack.com']);
  assert.equal(targets[0][1].content,'Agent CLI Hub · 웹훅 연결 테스트 알림\nhttps://hub.example.org/?open=home');
  assert.equal(notify.getPublicConfig().tests.discord.ok,true);
  assert.equal(notify.getPublicConfig().tests.slack.status,400);
  assert.throws(()=>notify.updateConfig({slack:'https://other.example.org'}));
  assert.deepEqual(notify.getPublicConfig().revision,before.revision);
  const cfg=notify.updateConfig({clear_telegram:true,clear_slack:true});
  assert.notEqual(cfg.revision,before.revision);
  assert.equal(cfg.hasTelegramChat,false);
  assert.deepEqual(Object.keys(cfg.tests),['discord']);
  await notify.sendTest('slack');
  assert.equal(targets.length,2);
});

test('SSE stops writing immediately after ending a slow or disconnected stream',()=>{
  const events=createHubEvents();
  const {EventEmitter}=require('node:events');
  function stream(){
    const res=new EventEmitter();
    res.written=[];
    res.writeHead=()=>{};
    res.end=()=>{res.writableLength=0;res.writableEnded=true};
    res.write=frame=>{
      assert.ok(!res.writableEnded&&!res.destroyed,'write after end');
      res.written.push(frame);
    };
    events.connect({setTimeout(){}},res);
    return res;
  }
  const slow=stream(),live=stream();
  slow.writableLength=256*1024+1;
  events.publish('overview',{});
  assert.ok(slow.writableEnded);
  // One transcript flush can publish many times before the 'close' callback.
  for(let i=0;i<440;i++)events.publish('transcript',{i});
  assert.equal(slow.written.length,1);
  assert.equal(live.written.length,442);
  live.destroyed=true;
  events.publish('recent',{});
  assert.ok(!events.hasClients());
  const ended=stream();
  ended.end();
  events.publish('recent',{});
  assert.ok(!events.hasClients());
  const broken=stream();
  broken.emit('error',new Error('reset'));
  assert.ok(!events.hasClients());
});
