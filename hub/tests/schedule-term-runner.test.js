'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createScheduleTermRunner } = require('../schedule-term-runner');

function startMockHub({ terms = [], live = [], onSend, onNew, afterOverview }) {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/overview' && req.method === 'GET') {
      res.end(JSON.stringify({ terms, live }));
      afterOverview?.();
      return;
    }
    if (req.url === '/api/term/send' && req.method === 'POST') {
      onSend?.(body);
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url === '/api/term/new' && req.method === 'POST') {
      const created = onNew ? onNew(body) : { id: 99, sessionId: 'sid-new-99' };
      res.end(JSON.stringify(created));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'not found' }));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('createScheduleTermRunner falls back when Hub API is unavailable', async () => {
  let called = null;
  const runner = createScheduleTermRunner({
    getBaseUrl: () => '',
    getToken: () => '',
    hub: {},
    fallback: {
      start(spec) { called = spec.runId; },
      recover() { return { state: 'closed' }; },
      requestCancel() {},
    },
  });
  runner.start({ runId: 'run-fallback-1' });
  assert.equal(called, 'run-fallback-1');
  assert.deepEqual(runner.recover('run-fallback-1'), { state: 'closed' });
});

test('createScheduleTermRunner dispatches to an open terminal and tracks termId/sessionId', async () => {
  const sent = [];
  const msgs = [{ role: 'assistant', text: 'Unrelated old response' }];
  const termObj = { id: 12, exited: null, agent: 'codex', sessionId: 'sid-12' };
  const termsMap = new Map([['12', termObj], ['10', { id: 10, exited: null, sessionId: 'unrelated' }]]);
  const hubState = {
    terms: [{ id: 12, exited: null, agent: 'codex', codex: true, status: 'idle', sessionId: 'sid-12' }],
  };
  const { server, baseUrl } = await startMockHub({
    terms: hubState.terms,
    onSend: (b) => {
      sent.push(b);
      msgs.push({ role: 'user', text: b.text }, { role: 'assistant', text: 'Done!' });
      hubState.terms[0].status = 'busy';
    },
    afterOverview: () => { hubState.terms[0].status = 'idle'; },
  });
  try {
    const runner = createScheduleTermRunner({
      getBaseUrl: () => baseUrl,
      getToken: () => 'tok-test',
      pollMs: 30,
      hub: {
        terms: termsMap,
        index: { get: () => ({ msgs }) },
        termSessionId: (t) => t.sessionId,
        readTerm: () => ['Done!'],
        stripAnsi: (s) => s,
      },
    });
    runner.start({
      runId: 'run-open-1',
      termId: '10',
      sessionId: 'sid-12',
      cli: 'codex',
      cwd: process.cwd(),
      stdinText: 'check status',
      referenceDirs: ['D:\\ref\\dir'],
      timeoutMs: 20_000,
    });

    let rec;
    for (let i = 0; i < 40; i++) {
      rec = runner.recover('run-open-1');
      if (rec.state === 'finished') break;
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(rec.state, 'finished');
    assert.equal(rec.result.outcome, 'succeeded');
    assert.equal(rec.result.termId, '12');
    assert.equal(rec.result.sessionId, 'sid-12');
    assert.equal(rec.result.outputSummary, 'Done!');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].id, 12);
    assert.match(sent[0].text, /check status/);
    assert.match(sent[0].text, /\[참고 폴더\]/);
    assert.match(sent[0].text, /\[스케줄 실행 ID: run-open-1\]/);
  } finally {
    server.close();
  }
});

test('createScheduleTermRunner opens a normal Hub session when no terminal is open', async () => {
  const createdPayloads = [];
  const sent = [];
  const msgs = [];
  const terms = [];
  const { server, baseUrl } = await startMockHub({
    terms,
    onNew: (b) => {
      createdPayloads.push(b);
      const t = { id: 77, exited: null, agent: 'claude', status: 'idle', sessionId: 'sid-77' };
      terms.push(t);
      return t;
    },
    onSend: (body) => {
      sent.push(body);
      msgs.push({ role: 'user', text: body.text }, { role: 'assistant', text: 'Created session output' });
      terms[0].status = 'busy';
    },
    afterOverview: () => { if (terms[0]) terms[0].status = 'idle'; },
  });
  try {
    const runner = createScheduleTermRunner({
      getBaseUrl: () => baseUrl,
      getToken: () => 'tok-test',
      pollMs: 30,
      hub: { terms: new Map(), index: { get: () => ({ msgs }) }, readTerm: () => ['Created session output'], stripAnsi: (s) => s },
    });
    runner.start({
      runId: 'run-new-1',
      cli: 'claude',
      cwd: process.cwd(),
      accountId: 'claude-work',
      model: 'sonnet',
      stdinText: 'hello world',
      timeoutMs: 20_000,
    });

    let rec;
    for (let i = 0; i < 40; i++) {
      rec = runner.recover('run-new-1');
      if (rec.state === 'finished') break;
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(rec.state, 'finished');
    assert.equal(rec.result.outcome, 'succeeded');
    assert.equal(rec.result.termId, '77');
    assert.equal(rec.result.sessionId, 'sid-77');
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].kind, 'claude');
    assert.equal(createdPayloads[0].account, 'claude-work');
    assert.equal(createdPayloads[0].model, 'sonnet');
    assert.equal(createdPayloads[0]._rawPrompt, undefined);
    assert.equal(sent[0].waitForReady, true);
    assert.equal(createdPayloads[0].trustStartupHooks, true);
    assert.equal(sent[0].trustStartupHooks, true);
    assert.equal(sent[0].text, 'hello world\n\n[스케줄 실행 ID: run-new-1]');
    assert.equal(sent[0].id, 77);
  } finally {
    server.close();
  }
});

test('recover uses the persisted run id and does not treat an unrelated assistant response as completion', () => {
  const id = 'run-before-restart';
  const term = { id: 81, exited: null, meta: { scheduleRun: { id, startedAt: new Date().toISOString(), deadline: Date.now() + 5000 } } };
  const msgs = [{ role: 'assistant', text: 'Other response' }];
  const runner = createScheduleTermRunner({ hub: {
    terms: new Map([['81', term]]), termSessionId: () => 'session-81', termInfo: () => ({ status: 'idle' }),
    index: { get: () => ({ msgs }) },
  } });
  assert.equal(runner.recover(id).state, 'running');
  msgs.push({ role: 'user', text: `check\n\n[스케줄 실행 ID: ${id}]` }, { role: 'assistant', text: '⚙ tool result' });
  assert.equal(runner.recover(id).state, 'running');
  msgs.push({ role: 'assistant', text: 'Matched response' });
  assert.equal(runner.recover(id).result.outputSummary, 'Matched response');
});

test('a scheduled run waits for its required behavior check and reports a verification failure', async () => {
  const id = 'run-once';
  const evidence = { state: 'finished', result: { outcome: 'succeeded', sessionId: 'session-81' } };
  const fallback = { recover: () => evidence };
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  const verification = { path: 'save.test.js', behavior: 'saved value survives reload' };
  const target = { verification, primaryCwd: process.cwd() };
  const runner = createScheduleTermRunner({ fallback, hub: {
    verifyProjectBehavior: (_project, _task, cwd, criteria, scope) => {
      assert.equal(cwd, process.cwd());
      assert.deepEqual(criteria, verification);
      assert.deepEqual(scope, { sid: 'session-81', scheduleRunId: id, automatic: true });
      return pending;
    },
  } });
  assert.equal(runner.recover(id, target).state, 'running');
  assert.equal(runner.recover(id, target).state, 'running');
  complete({ status: 'fail', evidence: { summary: 'Regression failed' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(runner.recover(id, target).result, { outcome: 'failed', sessionId: 'session-81',
    reason: 'VERIFICATION_FAILED', verificationStatus: 'fail', exitCode: 1, errorSummary: 'Regression failed' });
});

test('an Antigravity login mismatch leaves the prompt unsent', async () => {
  const sent = [];
  const { server, baseUrl } = await startMockHub({
    onNew: body => {
      assert.equal(body.account, 'default');
      return { id: 80, account: { id: 'agyswap:other' } };
    },
    onSend: body => sent.push(body),
  });
  try {
    const runner = createScheduleTermRunner({ getBaseUrl: () => baseUrl, getToken: () => 'fixture', hub: {} });
    runner.start({ runId: 'agy-mismatch', cli: 'agy', accountId: 'agyswap:original', stdinText: 'not sent' });
    for (let i = 0; i < 40; i++) {
      const state = runner.recover('agy-mismatch');
      if (state.state === 'finished') {
        assert.equal(state.result.reason, 'ACCOUNT_UNAVAILABLE');
        assert.equal(state.result.outcome, 'failed');
        assert.deepEqual(sent, []);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.fail('Schedule did not finish');
  } finally {
    server.close();
  }
});
