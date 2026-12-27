'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fixture = require('./project-early-fixture');

test('a second file becoming ready uses a free worker while the previous API request is still open',
  { timeout: 25000 }, async t => {
    const { hub, projects, task, put, poll } = await fixture(t);
    const first = Promise.withResolvers(), release = Promise.withResolvers();
    const calls = [];
    const server = http.createServer(async (req, res) => {
      let raw = '';
      for await (const piece of req) raw += piece;
      const body = JSON.parse(raw);
      const id = JSON.stringify(body.messages).includes('src/a.js') ? 1 : 2;
      calls.push({ id, model: body.model, tools: body.tools.map(row => row.function.name) });
      if (id === 1) { first.resolve(); await release.promise; }
      const content = JSON.stringify({ verdict: 'APPROVE', reason: 'verified',
        checks: [{ id, verdict: 'APPROVE', reason: 'file contents' }] });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const target = { agent: 'local', serverId: 'default', model: 'file-check', effort: 'auto' };
    hub.config = { llm: { model: target.model, url: 'http://127.0.0.1:' + server.address().port } };
    projects.save({ ...projects.list()[0], reviewSettings: { source: 'custom', target, fallbacks: [], autoFallback: false } });
    put('src/a.js');
    const pending = poll();
    // A fixed delay could release request 1 before we observed request 2 on a busy host.
    t.signal.addEventListener('abort', release.resolve, { once: true });
    try {
      await Promise.race([first.promise, pending]);
      assert.equal(calls.length, 1);
      put('b.js');
      await poll();
      assert.deepEqual(calls.map(c => c.id), [1, 2]);
      assert.ok(calls.every(c => c.model === target.model && c.tools.includes('read_files')
        && c.tools.every(name => !/write|patch|command/.test(name))));
      const groups = task().earlyReview;
      assert.deepEqual(groups.filter(g => g.ok).flatMap(g => g.items.map(i => i.file)), ['b.js']);
      assert.deepEqual(groups.filter(g => !g.finishedAt).flatMap(g => g.items.map(i => i.file)), ['src/a.js']);
    } finally {
      release.resolve();
      await pending;
    }
    assert.equal(task().earlyReview.filter(g => g.ok).length, 2);
  });
