'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const routes = require('../structured-chat-routes');
const { localServers } = require('../local-llm-servers');

test('explicit local check uses only fixtures and model settings', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-probe-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true }));
  const calls = [
    ['read_file', { path: 'sample.txt' }],
    ['search', { query: 'amber' }],
    ['write_file', { path: 'sample.txt', content: 'amber\n' }],
    ['apply_patch', { patch: '*** Begin Patch\n*** Update File: sample.txt\n@@\n-amber\n+blue\n*** End Patch' }],
    ['run_command', { command: 'node', args: ['--version'] }],
  ];
  const seen = [];
  const fake = createServer(async (req, res) => {
    if (req.url === '/v1/models') return res.end('{"data":[{"id":"demo"}]}');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const pair = calls.shift();
    seen.push([req.url, JSON.parse(raw)]);
    const send = delta => res.write('data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\n');
    if (pair) {
      const [name, args] = pair;
      send({ tool_calls: [{ index: 0, type: 'function', function: { name, arguments: '{' } }] });
      send({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args).slice(1) } }] });
    } else send({ content: 'blue' });
    res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => fake.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => fake.close(resolve)));
  const hub = { baseDir };
  const servers = localServers(hub);
  const { id } = await servers.add({ label: 'private-label', url: `http://127.0.0.1:${fake.address().port}/v1` });
  servers.setPerf(id, { model: 'demo', effort: 'off' });
  const route = routes({}, hub);
  async function post(remoteAddress, model = 'demo') {
    const req = { method: 'POST', socket: { remoteAddress, localPort: 7777 }, headers: { host: 'localhost:7777' } };
    const input = () => ({ action: 'compatibility', id, model, messages: ['private-message'] });
    let result;
    await route('/api/local-llm/servers', null, req, new EventEmitter(), input,
      (_, code, body) => { result = { code, ...body }; });
    return result;
  }
  assert.equal((await post('10.0.0.1')).code, 403);
  assert.equal((await post('::1', 'unknown')).code, 400);
  assert.equal(seen.length, 0);
  const result = await post('::1');
  assert.equal(result.code, 200);
  assert.equal(seen.length, 6);
  assert.deepEqual(result.steps.map(s => s.status), Array(6).fill('ok'));
  assert.doesNotMatch(JSON.stringify(seen), /private-/);
  assert.ok(seen.every(([url, b]) => url === '/v1/chat/completions' && b.model === 'demo' && b.reasoning_effort === 'none'));
  assert.equal(seen.at(-1)[1].messages.at(-1).role, 'tool');
});
