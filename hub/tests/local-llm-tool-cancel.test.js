'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { createAgent } = require('../plugins/llm/llm-agent-core');

for (const cancelled of [false, true]) {
  test(`approved tool ${cancelled ? 'does not run after cancellation' : 'runs while request is active'}`, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-tool-cancel-'));
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
      assert.match(path.basename(root), /^hub-tool-cancel-/);
      fs.rmSync(root, { recursive: true, force: true });
    });
    const file = path.join(root, 'result.txt');
    const server = createServer(async (req, res) => {
      for await (const _chunk of req) {}
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [{
        index: 0, id: 'fixture', function: { name: 'approved_write', arguments: '{}' },
      }] }, finish_reason: 'tool_calls' }] }) + '\n\ndata: [DONE]\n\n');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const agent = createAgent({ base: `http://127.0.0.1:${server.address().port}`,
      roots: [{ path: root }], toolNames: [], extraTools: {
        approved_write: [() => { fs.writeFileSync(file, 'verified'); return 'written'; },
          'Write a fixture after approval', { type: 'object', properties: {} }, true],
      } });
    const controller = new AbortController();
    const messages = [{ role: 'user', content: 'Write the fixture' }];
    let approvals = 0;
    const run = agent.run({ model: 'fixture', messages, maxSteps: 1, signal: controller.signal,
      async confirm() {
        approvals++;
        if (cancelled) controller.abort();
        return true;
      } });
    const error = await run.then(() => null, error => error);
    assert.equal(approvals, 1);
    assert.equal(fs.existsSync(file), !cancelled);
    if (cancelled) assert.match(error?.message || '', /^stopped$/);
    else assert.equal(error, null);
    assert.equal(messages.some(message => message.role === 'tool' && message.ok), !cancelled);
  });
}
