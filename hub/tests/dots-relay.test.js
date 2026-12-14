'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SCHEMA_VERSION, parseHubBlocks, RelayEngine } = require('../../apps/ai-relay/background/relay-core');
const { classifyRequest, rewritePickleHeaders, createTailscaleGateway } = require('../../apps/ai-relay/background/ts-gateway');
const { createMcpHandler, createSequentialThinkingMcpHandler } = require('../../apps/ai-relay/background/mcp-http');
const http = require('node:http');

test('parseHubBlocks parses hub-dispatch, hub-read, and hub-pickle blocks', () => {
  const sample = [
    '```hub-dispatch\ntarget: M2N\nprompt: 상태 확인\n```',
    '```hub-read\ntarget: t:200\nlines: 30\n```',
    '```hub-pickle\naction: add\ntitle: 경쟁사 조사\nprompt: 공식 가격 페이지를 수집해 줘\n```',
    '```hub-pickle\naction: say\ntask: P3\nprompt: 요금제 세부 조건도 추가 확인\n```',
    '```hub-pickle\naction: show\ntask: P3\n```',
  ].join('\n\n');

  const parsed = parseHubBlocks(sample);
  assert.strictEqual(parsed.dispatches.length, 1);
  assert.strictEqual(parsed.reads.length, 1);
  assert.strictEqual(parsed.pickles.length, 3);
  assert.deepStrictEqual(parsed.pickles.map((x) => x.action), ['add', 'say', 'show']);
});

test('RelayEngine v2 isolates historical/unrelated/done Pickle items and upgrades legacy state cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dots-relay-v2-'));
  const stateFile = path.join(tmpDir, 'state.json');
  // Simulate legacy v1 state with relayAllPickle:true and old keys
  fs.writeFileSync(stateFile, JSON.stringify({ primed: true, relayAllPickle: true, handledPickleMsgKeys: ['P4:0'], threads: { P4: { turn: 3 } } }));

  const sentToDots = [];
  const sentToPickle = [];
  let nowMs = Date.parse('2026-12-07T15:00:00.000Z');
  const dotMessages = [{ id: 'd-old', from: 'dot', createdAt: '2026-12-06T08:00:00.000Z', text: '```hub-pickle\naction: add\nprompt: old\n```' }];
  const pickleItems = [
    { id: 'P4', title: '어제 완료 작업', status: 'done', createdAt: '2026-12-06T07:00:00.000Z', messages: [{ at: '2026-12-06T08:17:25.000Z', from: 'pickle', text: '어제 메시지' }] },
    { id: 'P5', title: '사용자 개인 작업', status: 'open', createdAt: '2026-12-07T15:01:00.000Z', messages: [{ at: '2026-12-07T15:02:00.000Z', from: 'pickle', text: '일반 피클 응답' }] },
  ];

  const hubCall = async (apiPath, { method = 'GET', body } = {}) => {
    if (apiPath === '/api/dots/messages') return { ok: true, dotId: 'dot-1', name: 'Km_Dots', messages: dotMessages };
    if (apiPath === '/api/dots/send') { sentToDots.push(body); return { ok: true }; }
    if (apiPath === '/api/plugins/pickle' && method === 'GET') return { items: pickleItems };
    if (apiPath === '/api/plugins/pickle/say') { sentToPickle.push(body); return { ok: true }; }
    return { ok: true };
  };

  const engine = new RelayEngine({ stateFile, hubCall, debounceMs: 0, nowFn: () => nowMs });
  assert.strictEqual(engine.status().version, SCHEMA_VERSION);
  assert.strictEqual(engine.status().maxTurns, 50);
  assert.strictEqual(engine.status().threads.length, 0);

  nowMs += 10_000;
  await engine.tick();
  assert.strictEqual(sentToDots.length, 0, 'neither historical P4 nor unrelated P5 should be relayed');
  assert.strictEqual(sentToPickle.length, 0);
});

test('RelayEngine v2 batches consecutive Pickle replies as 1 round-trip, prevents self-echo, and handles user pause/resume/finish', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dots-relay-v2-flow-'));
  const stateFile = path.join(tmpDir, 'state.json');
  const sentToDots = [];
  const sentToPickle = [];
  let nowMs = Date.parse('2026-12-07T15:00:00.000Z');
  let dotMessages = [];
  let pickleItems = [];

  const hubCall = async (apiPath, { method = 'GET', body } = {}) => {
    if (apiPath === '/api/dots/messages') return { ok: true, dotId: 'dot-1', name: 'Km_Dots', messages: dotMessages };
    if (apiPath === '/api/dots/send') { sentToDots.push(body); return { ok: true }; }
    if (apiPath === '/api/plugins/pickle' && method === 'GET') return { items: pickleItems };
    if (apiPath === '/api/plugins/pickle/add') {
      sentToPickle.push(body);
      const item = { id: 'P10', title: body.title, status: 'open', createdAt: new Date(nowMs).toISOString(), messages: [] };
      pickleItems = [...pickleItems, item];
      return { ok: true, item };
    }
    if (apiPath === '/api/plugins/pickle/say') {
      sentToPickle.push(body);
      // Pickle stores relay-written messages as from:'me'
      const target = pickleItems.find((x) => x.id === body.id);
      if (target) target.messages.push({ at: new Date(nowMs).toISOString(), from: 'me', text: body.text });
      return { ok: true, item: { id: body.id } };
    }
    return { ok: true };
  };

  const engine = new RelayEngine({ stateFile, hubCall, debounceMs: 5000, nowFn: () => nowMs });
  engine.setConfig({ maxTurns: 5 });

  // 1) Dots creates P10
  nowMs += 2000;
  dotMessages.push({ id: 'd1', from: 'dot', createdAt: new Date(nowMs).toISOString(), text: '```hub-pickle\naction: add\ntitle: 가격 조사\nprompt: 1차 수집\n```' });
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').round, 0);
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'waiting_pickle');

  // 2) Pickle sends 3 consecutive progress + final messages within 2s -> debounced into ONE round-trip (round=1)
  nowMs += 2000;
  pickleItems[0].messages.push({ at: new Date(nowMs).toISOString(), from: 'pickle', text: '전달 중...' });
  pickleItems[0].messages.push({ at: new Date(nowMs + 500).toISOString(), from: 'pickle', text: '전달 완료' });
  pickleItems[0].messages.push({ at: new Date(nowMs + 1000).toISOString(), from: 'pickle', text: '최종 수집 결과입니다.' });
  await engine.tick();
  assert.strictEqual(sentToDots.length, 1, 'still waiting for 5s debounce (only registration ack sent so far)');

  nowMs += 6000;
  await engine.tick();
  assert.strictEqual(sentToDots.length, 2, 'batched into 1 message to Dots');
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').round, 1, '3 consecutive Pickle msgs = 1 round');
  assert.match(sentToDots[1].message, /\[Pickle 수집 데이터 · P10 · 왕복 1\/5 · 출처:외부웹\]/);

  // 3) Dots sends plain-text interim feedback without hub-pickle -> forwards to Pickle and stays active (waiting_pickle)
  nowMs += 2000;
  dotMessages.push({ id: 'd2', from: 'dot', createdAt: new Date(nowMs).toISOString(), text: '방향을 정정해서 새 후보안을 제안합니다.' });
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'waiting_pickle');
  assert.ok(sentToPickle.some((m) => /\[Dots 지시 · Km_Dots/.test(m.text) && /방향을 정정/.test(m.text)));

  // 4) Dots explicitly finishes with [최종 완료] -> posts [Dots 최종 정리] (stored as from:'me') & marks finished
  nowMs += 2000;
  dotMessages.push({ id: 'd3', from: 'dot', createdAt: new Date(nowMs).toISOString(), text: '[최종 완료] 정리 완료했습니다.' });
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'finished');

  // Next tick sees the [Dots 최종 정리] message stored as from:'me' -> self-echo guard must NOT mark paused_user
  nowMs += 2000;
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'finished');

  // 5) New @dots user message starts fresh round (round resets to 0)
  nowMs += 2000;
  pickleItems[0].messages.push({ at: new Date(nowMs).toISOString(), from: 'me', text: '@dots 새 항목도 비교해 줘' });
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'waiting_dots');
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').round, 0);

  // 6) Direct user message without @dots pauses thread
  nowMs += 2000;
  pickleItems[0].messages.push({ at: new Date(nowMs).toISOString(), from: 'me', text: '잠깐 내가 직접 확인할게' });
  await engine.tick();
  assert.strictEqual(engine.status().threads.find((t) => t.taskId === 'P10').state, 'paused_user');
});

test('ts-gateway routes Tailnet -> Hub, Funnel /pickle -> Pickle, and blocks Funnel -> Hub', async () => {
  assert.deepStrictEqual(classifyRequest({ 'tailscale-user-login': 'me@example.com' }, '/'), { target: 'hub', path: '/' });
  assert.deepStrictEqual(classifyRequest({ 'tailscale-funnel-request': '?1' }, '/'), { target: 'deny', path: '/' });
  assert.deepStrictEqual(classifyRequest({ 'tailscale-funnel-request': '?1', 'tailscale-user-login': 'spoof@x' }, '/api/overview'), { target: 'deny', path: '/api/overview' });
  assert.deepStrictEqual(classifyRequest({ 'tailscale-funnel-request': '?1' }, '/pickle/secret/tasks'), { target: 'pickle', path: '/secret/tasks' });
  assert.strictEqual(rewritePickleHeaders({ location: '/login' }, '/pickle').location, '/pickle/login');

  const hubSrv = http.createServer((req, res) => { res.writeHead(200); res.end(`HUB:${req.url}`); });
  const pkSrv = http.createServer((req, res) => { res.writeHead(200); res.end(`PICKLE:${req.url}`); });
  await new Promise((ok) => hubSrv.listen(0, '127.0.0.1', ok));
  await new Promise((ok) => pkSrv.listen(0, '127.0.0.1', ok));
  const gw = createTailscaleGateway({ hubPort: hubSrv.address().port, picklePort: pkSrv.address().port, picklePrefix: '/pickle' });
  await new Promise((ok) => gw.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${gw.address().port}`;
  try {
    const rTailnetHub = await fetch(`${base}/api/overview`, { headers: { 'Tailscale-User-Login': 'me@example.com' } });
    assert.strictEqual(rTailnetHub.status, 200);
    assert.strictEqual(await rTailnetHub.text(), 'HUB:/api/overview');

    const rFunnelHub = await fetch(`${base}/api/overview`, { headers: { 'Tailscale-Funnel-Request': '?1' } });
    assert.strictEqual(rFunnelHub.status, 404);

    const rFunnelPickle = await fetch(`${base}/pickle/key123/tasks`, { headers: { 'Tailscale-Funnel-Request': '?1' } });
    assert.strictEqual(rFunnelPickle.status, 200);
    assert.strictEqual(await rFunnelPickle.text(), 'PICKLE:/key123/tasks');
  } finally {
    gw.close(); hubSrv.close(); pkSrv.close();
  }
});

test('mcp-http serves shared Streamable HTTP MCP initialize, tools/list, and tools/call', async () => {
  const handle = createMcpHandler({
    hubCall: async (p) => (p === '/api/plugins/pickle' ? { items: [{ id: 'P5', title: 'test', status: 'doing', messages: [] }] } : { ok: true }),
    getRelayStatus: () => ({ version: 2, maxTurns: 50, paused: false, threads: [] }),
  });
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.strictEqual(init.result.serverInfo.name, 'hub-shared-dots-mcp');
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  assert.ok(list.result.tools.some((t) => t.name === 'dot_send'));
  assert.ok(list.result.tools.some((t) => t.name === 'pickle_list'));
  const call = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pickle_list', arguments: {} } });
  const parsed = JSON.parse(call.result.content[0].text);
  assert.strictEqual(parsed.items[0].id, 'P5');
});

test('mcp-http sequential-thinking lazily allocates and isolates thoughtHistory per Mcp-Session-Id', async () => {
  const handleSeq = createSequentialThinkingMcpHandler();
  const initA = await handleSeq({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, '');
  const initB = await handleSeq({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, '');
  await handleSeq({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, initA.sessionId);
  assert.ok(initA.sessionId && initB.sessionId && initA.sessionId !== initB.sessionId);
  assert.strictEqual(handleSeq.activeSessionCount(), 0);

  const a1 = await handleSeq({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'sequentialthinking', arguments: { thought: 'A-1', nextThoughtNeeded: true, thoughtNumber: 1, totalThoughts: 2 } } }, initA.sessionId);
  assert.strictEqual(handleSeq.activeSessionCount(), 1);
  const a2 = await handleSeq({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'sequentialthinking', arguments: { thought: 'A-2', nextThoughtNeeded: false, thoughtNumber: 2, totalThoughts: 2 } } }, initA.sessionId);
  const b1 = await handleSeq({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'sequentialthinking', arguments: { thought: 'B-1', nextThoughtNeeded: false, thoughtNumber: 1, totalThoughts: 1 } } }, initB.sessionId);
  assert.strictEqual(handleSeq.activeSessionCount(), 2);

  assert.strictEqual(JSON.parse(a1.body.result.content[0].text).thoughtHistoryLength, 1);
  assert.strictEqual(JSON.parse(a2.body.result.content[0].text).thoughtHistoryLength, 2);
  assert.strictEqual(JSON.parse(b1.body.result.content[0].text).thoughtHistoryLength, 1);
});
