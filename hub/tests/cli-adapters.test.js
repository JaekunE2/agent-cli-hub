'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const adapters = require('../adapters');

test('builtin CLI adapters resolve args, command matching, and paste formatting', () => {
  assert.deepEqual(adapters.buildModelEffortArgs('codex', 'gpt-5', 'high'), ['-m', 'gpt-5', '-c', 'model_reasoning_effort="high"']);
  assert.deepEqual(adapters.buildModelEffortArgs('claude', 'claude-opus-4-6', 'medium'), ['--model', 'claude-opus-4-6', '--effort', 'medium']);
  assert.deepEqual(adapters.buildModelEffortArgs('agy', 'gemini-3.1-pro-high', ''), ['--model', 'gemini-3.1-pro', '--effort', 'high']);

  assert.equal(adapters.detectAdapterFromCommand('C:\\tools\\codex.exe', [])?.id, 'codex');
  assert.equal(adapters.detectAdapterFromCommand('wsl.exe', ['-e', 'codex'])?.id, 'codex');
  assert.equal(adapters.detectAdapterFromCommand('agy.cmd', [])?.id, 'agy');
  assert.equal(adapters.detectAdapterFromCommand('claude.exe', [])?.id, 'claude');

  assert.equal(adapters.formatPastePayload('codex', 'hello', { nativeSlash: false }), '\x1b[200~hello\x1b[201~');
  assert.equal(adapters.formatPastePayload('codex', '/status', { nativeSlash: true }), '/status');
  assert.equal(adapters.formatPastePayload('claude', 'short', { nativeSlash: false }), 'short');
});

test('custom CLI adapter can be registered dynamically and discovered without touching core', () => {
  try {
    adapters.registerAdapter({
      id: 'gemini-cli',
      label: 'Gemini CLI',
      shortLabel: 'Gemini',
      commandNames: ['gemini', 'gemini.exe'],
      capabilities: { resume: true, modelFlag: true },
      buildModelEffortArgs: (m) => (m ? ['--model', m] : []),
    });
    assert.equal(adapters.detectAdapterFromCommand('gemini.exe')?.id, 'gemini-cli');
    assert.deepEqual(adapters.buildModelEffortArgs('gemini-cli', 'gemini-2.5-pro', ''), ['--model', 'gemini-2.5-pro']);
    assert.ok(adapters.listAdapters().some((a) => a.id === 'gemini-cli'));
  } finally {
    adapters.unregisterAdapter('gemini-cli');
  }
});
