'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { createAgent } = require('../plugins/llm/llm-agent-core');

for (const suffix of ['', 'data: {"error":{"message":"after completion"}}\n\n']) {
  test(`local model stops at DONE with ${suffix ? 'trailing data' : 'an open response'}`, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-stream-done-'));
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
      assert.match(path.basename(root), /^hub-stream-done-/);
      fs.rmSync(root, { recursive: true, force: true });
    });
    const responses = new Set();
    const server = createServer(async (req, res) => {
      for await (const _chunk of req) {}
      responses.add(res);
      res.on('close', () => responses.delete(res));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"완료"},"finish_reason":"stop"}]}\n\n' +
        'data: [DONE]\n\n' + suffix);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => {
      for (const res of responses) res.end();
      return new Promise(resolve => server.close(resolve));
    });
    const agent = createAgent({ base: `http://127.0.0.1:${server.address().port}`,
      roots: [{ path: root, write: false }], toolNames: [] });
    const messages = [{ role: 'user', content: 'Reply briefly' }];
    await agent.run({ model: 'fixture', messages, tools: false, maxSteps: 1,
      signal: AbortSignal.timeout(2000) });
    assert.equal(messages.at(-1).content, '완료');
    assert.equal(messages.at(-1).error, undefined);
  });
}
