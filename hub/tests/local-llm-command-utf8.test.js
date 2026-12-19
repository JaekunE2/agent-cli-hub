'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localCommandTools } = require('../structured-local-command');

test('PowerShell tool pipelines preserve Korean input and output', { skip: process.platform !== 'win32' }, async () => {
  const control = { ask() { throw new Error('Unexpected approval'); } };
  const signal = AbortSignal.timeout(10000);
  const tool = localCommandTools(__dirname, control, signal, () => true).run_command;
  const executable = process.execPath.replace(/'/g, "''");
  const script = `'한글 입력 검증' | & '${executable}' -e 'process.stdin.pipe(process.stdout)'`;
  const result = await tool[0]({ script });
  assert.equal(result.ok, true);
  assert.equal(result.stdout.trim(), '한글 입력 검증');
  assert.doesNotMatch(result.stdout, /\ufffd|\?/);
});
