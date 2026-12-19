'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runReview } = require('../project-review-run');

test('a durable local review calls the selected model with read-only tools and saves its verdict', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-local-review-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let request;
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    request = JSON.parse(body);
    const content = JSON.stringify({ verdict: 'APPROVE', reason: 'Read-only review passed' });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const spec = {
    apiReview: { settings: { agent: 'local', serverId: 'default', model: 'fixture-model', effort: 'auto' }, baseDir: dir,
      config: { llm: { url: `http://127.0.0.1:${server.address().port}`, model: 'fixture-model' } } },
    options: { cwd: dir, timeoutMs: 10000, stdinText: 'Review these changes and return a verdict.' },
  };
  const runDir = path.join(dir, 'run');
  const result = await runReview(runDir, async () => spec);
  assert.equal(result.verdict.verdict, 'APPROVE');
  assert.equal(request.model, 'fixture-model');
  const names = (request.tools || []).map(tool => tool.function.name);
  assert.ok(names.includes('read_files'));
  assert.equal(names.some(name => /write|command|patch|delete/.test(name)), false);
  const recovered = await runReview(runDir, async () => { throw new Error('must reuse saved result'); });
  assert.deepEqual(recovered, result);
});
