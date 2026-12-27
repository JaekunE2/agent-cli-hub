'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createAgent } = require('../plugins/llm/llm-agent-core');
const { runLocal } = require('../structured-local');

for (const recover of [false, true]) test(`invalid tool calls ${recover ? 'recover and reset the counter' : 'stop after three errors'}`, async t => {
  let requests = 0, executed = 0;
  const server = createServer(async (req, res) => {
    for await (const chunk of req) {}
    const index = requests++;
    const valid = recover && index === 2;
    const finish = recover && index === 5;
    const delta = finish ? { content: '완료' } : { tool_calls: [{ index: 0, id: String(index),
      function: { name: 'fixture', arguments: valid ? '{}' : '[]' } }] };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: finish ? 'stop' : 'tool_calls' }] }) + '\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const events = [], messages = [{ role: 'user', content: 'fixture' }];
  const agent = createAgent({ base: `http://127.0.0.1:${server.address().port}`, roots: [{ path: __dirname, write: false }], toolNames: [],
    extraTools: { fixture: [() => { executed++; return 'ok'; }, 'Fixture', { type: 'object', properties: {} }] } });
  await agent.run({ model: 'fixture', messages, maxSteps: 10, onEvent: e => events.push(e), signal: AbortSignal.timeout(5000) });
  assert.equal(requests, recover ? 6 : 3);
  assert.equal(executed, recover ? 1 : 0);
  assert.equal(events.some(e => e.code === 'TOOL_INPUT_LIMIT'), !recover);
  assert.equal(messages.filter(m => m.role === 'tool' && !m.ok).length, recover ? 4 : 3);
});

test('the final summary cannot turn an input-limit failure into a successful run', async () => {
  const chat = { cwd: __dirname, account: 'fixture', messages: [
    { role: 'assistant', text: 'All passed', tools: [{ name: 'apply_patch', outcome: 'failed', reason: 'arguments' }] },
    { role: 'user', text: '검토' },
  ] };
  const control = { onStop() {}, stopped: () => false, finishText() {}, fileResults() {} };
  await assert.rejects(runLocal({ url: 'http://127.0.0.1:1', model: 'fixture' }, chat, control, () => ({
    async run({ messages, tools, onEvent }) {
      assert.match(messages[0].content, /"failed":1/);
      if (tools === false) messages.push({ role: 'assistant', content: 'Unverified summary' });
      else onEvent({ type: 'notice', code: 'TOOL_INPUT_LIMIT', text: 'Input limit reached' });
    },
  })), /Input limit reached/);
});
