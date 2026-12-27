'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { prepareLocalToolArgs } = require('../structured-local-tool-args');
const { localCommandTools } = require('../structured-local-command');

test('cmd alias uses shell validation and still requires command approval', async () => {
  const signal = new AbortController().signal;
  let asked = 0;
  const tools = localCommandTools(process.cwd(), { ask: async () => { asked++; return 'deny'; } }, signal);
  for (const name of ['run_command', 'exec']) {
    const [run, , schema] = tools[name];
    const args = prepareLocalToolArgs(name, { cmd: 'node --version' }, schema);
    assert.equal(args.script, 'node --version');
    assert.equal(prepareLocalToolArgs(name, { script: 'node --version', command: null, args: null }, schema).script, 'node --version');
    assert.equal(prepareLocalToolArgs(name, { executable: 'node', arguments: ['--version'], script: null }, schema).command, 'node');
    await assert.rejects(run(args), { code: 'TOOL_DENIED' });
    assert.throws(() => prepareLocalToolArgs(name, { cmd: 'node --version', command: 'node' }, schema), { code: 'TOOL_ARGUMENTS' });
    assert.throws(() => prepareLocalToolArgs(name, { cmd: 'a', script: 'b' }, schema), { code: 'TOOL_ARGUMENTS' });
  }
  assert.equal(asked, 2);
});

test('command execution reports a missing executable with a corrective hint', async () => {
  const signal = new AbortController().signal;
  const [run] = localCommandTools(process.cwd(), { ask: async () => 'allow' }, signal).run_command;
  const command = 'hub-fixture-missing-executable-498b9c';
  await assert.rejects(run({ command }), { code: 'ENOENT', message: /Executable not found: hub-fixture-missing-executable-498b9c.*use script/ });
  const result = await run({ command: 'node', args: ['--version'] });
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.trim(), process.version);
});
