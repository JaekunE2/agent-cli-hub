'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localServers } = require('../local-llm-servers');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function fixture(url = 'http://localhost:1234', model = 'demo') {
  const servers = localServers({ baseDir: path.join(os.tmpdir(), randomUUID()), config: { llm: { url, model } } });
  return () => servers.compatibility('default', model, new AbortController().signal);
}
const run = fixture();

test('registered private network and tailnet servers can receive synthetic probes', async t => {
  const visited = [];
  t.mock.method(global, 'fetch', async url => {
    visited.push(new URL(url).hostname);
    return new Response('', { status: 503 });
  });
  for (const host of ['10.0.0.3', '192.168.1.3', '100.75.0.4']) {
    const result = await fixture('http://' + host + ':8765')();
    assert.equal(result[0].http,503);
  }
  assert.deepEqual(visited,['10.0.0.3', '192.168.1.3', '100.75.0.4']);
});

test('no network for public, credentialed or cloud targets', async t => {
  const request = t.mock.method(global, 'fetch', () => { throw Error(); });
  await assert.rejects(fixture('https://example.org/v1'), /로컬 모델/);
  await assert.rejects(fixture('https://user@localhost'), /로컬 모델/);
  await assert.rejects(fixture(undefined, 'demo:cloud'), /로컬 모델/);
  assert.equal(request.mock.callCount(), 0);
});

test('reports format and semantic failures without executing or forwarding output', async t => {
  const call = (name, args) => ({ tool_calls: [{ function: { name, arguments: args } }] });
  const replies = [
    { content: 'private-output' }, call('search', '{'), call('read_file', '{}'),
    call('apply_patch', { patch: 'private-output' }),
    call('run_command', { command: 'private-output', args: [] }),
    { content: 'green' },
  ];
  const sent = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    sent.push({ url, ...init });
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: replies.shift() }] }) + '\n\ndata: [DONE]\n');
  });
  const steps = await run();
  assert.deepEqual(steps.map(s => s.status), ['unsupported', 'invalidArgs', 'wrongTool', 'mismatch', 'mismatch', 'mismatch']);
  assert.ok(sent.every(r => r.redirect === 'error' && r.url === 'http://localhost:1234/v1/chat/completions'));
  assert.doesNotMatch(JSON.stringify({ sent, steps }), /private-output/);
});

test('rejects truncated streams and overlapping checks', async t => {
  t.mock.method(global, 'fetch', async () => new Response('data: {"choices":[{"delta":{}}]}'));
  const first = run();
  await assert.rejects(run(), /진행 중/);
  assert.ok((await first).every(s => s.status === 'format'));
});

test('stops on server failure or timeout and omits raw errors', async t => {
  t.mock.method(global, 'fetch', async (_, { signal }) => {
    signal.throwIfAborted();
    return new Response('private-output', { status: 503 });
  });
  const result = await run();
  assert.deepEqual(result[0], { name: 'read_file', status: 'http', http: 503 });
  assert.ok(result.slice(1).every(s => s.status === 'skipped'));
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  assert.equal((await run())[0].status, 'timeout');
});
