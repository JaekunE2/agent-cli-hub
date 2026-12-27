'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { createAgent } = require('../plugins/llm/llm-agent-core');

for (const [name, newline] of [['LF', '\n'], ['CRLF', '\r\n'], ['CR', '\r']]) {
  test(`local model parses ${name} stream lines for tools and final text`, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-stream-lines-'));
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
      assert.match(path.basename(root), /^hub-stream-lines-/);
      fs.rmSync(root, { recursive: true, force: true });
    });
    fs.writeFileSync(path.join(root, 'fixture.txt'), 'fixture result');
    const requests = [];
    const server = createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      requests.push(JSON.parse(raw));
      const deltas = requests.length === 1 ? [{ tool_calls: [{ index: 0, id: 'read_fixture',
        function: { name: 'read_file', arguments: '{"path":"fixture.txt"}' } }] }]
        : [{ content: '확인 ' }, { content: '완료' }];
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const delta of deltas) res.write('data: ' + JSON.stringify({ choices: [{ delta }] }) + newline + newline);
      res.end('data: ' + JSON.stringify({ choices: [{ delta: {},
        finish_reason: requests.length === 1 ? 'tool_calls' : 'stop' }] }) + newline + newline + 'data: [DONE]');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const agent = createAgent({ base: `http://127.0.0.1:${server.address().port}`,
      roots: [{ path: root, write: false }], toolNames: ['read_file'] });
    const messages = [{ role: 'user', content: 'Read fixture.txt' }];
    let streamed = '';
    await agent.run({ model: 'fixture', messages, maxSteps: 2,
      onEvent(event) { if (event.type === 'delta' && event.kind === 'content') streamed += event.text; } });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].messages.at(-1).tool_call_id, 'read_fixture');
    assert.match(requests[1].messages.at(-1).content, /fixture result/);
    assert.equal(messages.find(m => m.role === 'tool').ok, true);
    assert.equal(messages.at(-1).content, '확인 완료');
    assert.equal(streamed, '확인 완료');
  });
}
