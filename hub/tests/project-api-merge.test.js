'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const fixture = require('./project-early-fixture');

for (const valid of [true, false]) test('API resolves an isolated Git conflict without a CLI fallback, valid=' + valid, async t => {
  const { hub, tree, projects, task, poll } = await fixture(t);
  const settings = { agent: 'local', serverId: 'default', model: 'merger', effort: 'auto' };
  let calls = 0, seen, cli = 0, tests = 0;
  const server = require('node:http').createServer(async (req, res) => {
    let body = '';
    for await (const piece of req) body += piece;
    calls++;
    seen = JSON.parse(body);
    const delta = { content: JSON.stringify({ resolutions: [{ id: 1, text: valid ? 'combined' : '<<<<<<< invalid' }] }) };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  hub.config = { llm: { url: 'http://127.0.0.1:' + server.address().port, model: settings.model } };
  hub.startProjectMergeSession = () => { cli++; };
  hub.validateIntegration = () => { tests++; };
  const commit = (cwd, text) => {
    const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(cwd, 'b.js'), text + '\n');
    git('add', 'b.js'); git('commit', '-qm', text);
    return git('rev-parse', 'HEAD');
  };
  const p = projects.list()[0];
  const mergeCommit = commit(tree, 'branch');
  commit(p.cwd, 'main');
  projects.save({ ...p, execution: { merge: settings }, tasks: [
    { ...task(), stage: 'merge', reviewStatus: 'merge-pending', mergeCommit },
  ] });
  await poll();
  assert.equal(task().reviewStatus, valid ? 'approved' : 'merge-blocked', task().reviewNote);
  assert.equal(calls, 1);
  assert.equal(seen.model, settings.model);
  assert.equal(seen.tools?.length || 0, 0);
  assert.equal(tests, Number(valid));
  assert.equal(cli, 0);
  assert.equal(fs.readFileSync(path.join(p.cwd, 'b.js'), 'utf8').trim(), valid ? 'combined' : 'main');
});
