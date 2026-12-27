'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepareLocalToolArgs } = require('../structured-local-tool-args');
const { localReadTools } = require('../structured-local-read-tools');

const [read, , schema] = localReadTools(__dirname, input => ({ rel: input })).read_files;
const paths = ['local-read-limit.test.js'];
const prepare = value => prepareLocalToolArgs('read_files', {paths, max_lines:value}, schema);

test('a model requesting 200 lines still reads a bounded excerpt', () => {
  for (const n of [200, '200', 160]) {
    const args = prepare(n);
    assert.equal(args.max_lines, 160);
    assert.match(read(args).files[0].text, /use strict/);
  }
  const {files} = read(prepare('1'));
  assert.equal(files[0].text, "'use strict';");
  assert.equal(files[0].truncated, true);
  assert.ok(!Object.hasOwn(prepare(null), 'max_lines'));
});

test('a read_files size hint never relaxes unrelated tool argument checks', () => {
  for (const value of [0, -1, 0.5, '1e4', '0xFF', '2.2', true, [], {}, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => prepare(value), {code:'TOOL_ARGUMENTS'});
  }
  assert.throws(() => prepareLocalToolArgs('other', {paths, max_lines:200}, schema), {code:'TOOL_ARGUMENTS'});
  assert.throws(() => prepareLocalToolArgs('read_files', {paths, max_lines:200, overwrite:true}, schema),
    {code:'TOOL_ARGUMENTS'});
  assert.throws(() => read(prepareLocalToolArgs('read_files', {paths: Array(6).fill(paths[0])}, schema)),
    /1 to 5 paths/);
});
