'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { createAgent } = require('../plugins/llm/llm-agent-core');

test('cancellation while reading a hold response skips the retry delay', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-hold-cancel-'));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^hub-hold-cancel-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  let requests = 0;
  const server = createServer(async (req, res) => {
    for await (const _chunk of req) {}
    requests++;
    res.writeHead(503, { 'x-llm-hold': '1', 'retry-after': '5' });
    res.end('fixture hold');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const controller = new AbortController();
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const text = response.text.bind(response);
    // Cancel exactly during the body-read phase, before the retry listener exists.
    response.text = async () => { controller.abort(); return text(); };
    return response;
  };
  const agent = createAgent({ base: `http://127.0.0.1:${server.address().port}`,
    roots: [{ path: root, write: false }], toolNames: [] });
  const messages = [{ role: 'user', content: 'Fixture request' }];
  const started = performance.now();
  await assert.rejects(agent.run({ model: 'fixture', messages, tools: false,
    signal: controller.signal }), /^Error: stopped$/);
  assert.ok(performance.now() - started < 2000, 'cancellation must not wait for the 5-second retry delay');
  assert.equal(requests, 1);
  assert.equal(messages.at(-1).stopped, true);
});
