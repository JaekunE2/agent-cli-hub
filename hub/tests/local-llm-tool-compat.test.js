'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAgent } = require('../plugins/llm/llm-agent-core');
const { prepareLocalToolArgs } = require('../structured-local-tool-args');
const { localSearchTools } = require('../structured-local-search');
const { workspaceDirectory } = require('../structured-local-folders');

function fixture(t) {
  const temp = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, 'hub-tool-compat-'));
  t.after(() => { assert.equal(path.dirname(root), temp); fs.rmSync(root, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(root, 'folder'));
  fs.writeFileSync(path.join(root, 'folder/sample.txt'), 'first\nneedle\nthird\nfourth');
  const agent = createAgent({ roots: [{ path: root, write: true }], toolNames: ['print_tree', 'read_file', 'open_file'],
    prepareToolArgs: prepareLocalToolArgs });
  return { root, agent };
}

test('tree accepts omitted path, recursion and bounded depth', async t => {
  const { agent } = fixture(t);
  assert.match(await agent.callTool('print_tree'), /sample\.txt/);
  assert.doesNotMatch(await agent.callTool('print_tree', { recursive: false }), /sample\.txt/);
  assert.doesNotMatch(await agent.callTool('print_tree', { depth: 0 }), /sample\.txt/);
  assert.match(await agent.callTool('print_tree', { depth: 1 }), /sample\.txt/);
  await assert.rejects(agent.callTool('print_tree', { depth: 7 }), { code: 'TOOL_ARGUMENTS' });
});

test('read aliases support inclusive end lines and reject conflicting ranges', async t => {
  const { agent } = fixture(t);
  for (const name of ['read_file', 'open_file']) {
    const args = { path: 'folder/sample.txt', line_start: 2, line_end: 3 };
    const text = await agent.callTool(name, args);
    assert.match(text, /2\tneedle\n3\tthird$/);
    assert.deepEqual(args, { path: 'folder/sample.txt', line_start: 2, line_end: 3 });
    for (const range of [{ line_end: 0 }, { line_end: 1001 }, { line_end: 3, max_lines: 1 }, { line_end: 3, end_line: 4 }, { line_end: 3, tail: 2 }]) {
      await assert.rejects(agent.callTool(name, { path: args.path, ...range }), { code: 'TOOL_ARGUMENTS' });
    }
  }
});

test('search with an empty directory retains workspace scope', async t => {
  const { root } = fixture(t);
  const [run, , schema] = localSearchTools(root).search;
  const args = prepareLocalToolArgs('search', { query: 'needle', directory: '' }, schema);
  const result = await run(args);
  assert.equal(result.matches.length, 1);
  assert.match(JSON.stringify(result.matches[0]), /folder\/sample\.txt/);
});

test('find explains the folder argument without searching another directory on error', async t => {
  const { root } = fixture(t);
  const [find, help] = localSearchTools(root, undefined, value => workspaceDirectory([root], value)).find;
  assert.match(help, /Omit cwd/);
  for (const cwd of ['missing', 'folder/sample.txt']) {
    await assert.rejects(async () => find({ cwd, query: 'sample' }),
      { code: 'TOOL_NOT_FOUND', message: /Omit cwd.*file name in query/ });
  }
  assert.deepEqual((await find({ cwd: 'folder', query: 'sample' })).files, ['sample.txt']);
});

test('search handles a file passed as cwd and keeps the search scoped to that file', async t => {
  const { root } = fixture(t);
  fs.writeFileSync(path.join(root, 'folder/other.txt'), 'needle elsewhere');
  fs.writeFileSync(path.join(root, 'folder/.env'), 'needle private');
  const [run, , schema] = localSearchTools(root, undefined, value => workspaceDirectory([root], value)).search;
  const search = options => run(prepareLocalToolArgs('search', { query: 'needle', ...options }, schema));
  for (const cwd of ['folder/sample.txt', path.join(root, 'folder/sample.txt')]) {
    const result = await search({ cwd });
    assert.equal(result.matches.length, 1);
    assert.match(JSON.stringify(result.matches[0]), /folder\/sample\.txt/);
  }
  assert.equal((await search({ cwd: 'folder', file_path: 'other.txt' })).matches.length, 1);
  await assert.rejects(async () => search({ cwd: 'missing' }), /Search cwd must be an existing workspace folder/);
  await assert.rejects(async () => search({ cwd: 'folder/sample.txt', directory: 'other.txt' }), /Search cwd must be/);
  await assert.rejects(async () => search({ cwd: 'folder/.env' }), /Private and internal Hub files/);
});

test('read tools normalize a single line and equivalent first-line ranges', async t => {
  const { agent } = fixture(t);
  const path = 'folder/sample.txt';
  for (const name of ['read_file', 'open_file']) {
    assert.match(await agent.callTool(name, { path, line: '2', head: null }), /2\tneedle$/);
    assert.match(await agent.callTool(name, { path, start_line: 1, max_lines: '2', head: '2' }), /1\tfirst\n2\tneedle$/);
    await assert.rejects(agent.callTool(name, { path, head: 2, tail: 1 }), /Use exactly one read mode/);
    await assert.rejects(agent.callTool(name, { path, start_line: 1, line_start: 2, head: 2 }), /Conflicting values/);
  }
});
