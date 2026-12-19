'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { invoke } = require('../structured-local-command');

test('long command output preserves the final failure summary', async () => {
  const signal = new AbortController().signal;
  const source = "process.stdout.write('START\\n'+'x'.repeat(7000)+'\\nFINAL_FAILURE');process.stderr.write('y'.repeat(4000)+'\\nERROR_END');process.exitCode=1";
  const result = await invoke(process.cwd(), signal, process.execPath, ['-e', source]);
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, 1);
  assert.match(result.stdout, /^START/);
  assert.match(result.stdout, /FINAL_FAILURE$/);
  assert.match(result.stderr, /ERROR_END$/);
  assert.ok(result.stdout.length <= 6000);
  assert.ok(result.stderr.length <= 3000);
});
