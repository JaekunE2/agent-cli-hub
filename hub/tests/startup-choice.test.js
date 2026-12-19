'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { sessionStartupBlock, startupResponse, waitForTerminalInput } = require('../term-manager');
const { autoConfirmBranchStartupPrompts } = require('../routes-sessions');

const folder = 'Trust this folder?\n1. Trust and continue\n2. Open restricted\n› 3. Back to Agent Command Center';
const hooks = '│ Hooks need review │\n│ › Review hooks │\n│ Trust all and continue │\n│ Continue without trusting │';
const cases = [
  ['codex', [folder, hooks], ['\x1b[A\x1b[A\r', '\x1b[B\r']],
  ['claude', ['Choose the text style that looks best with your terminal\n❯ 1. Dark mode\n2. Light mode',
    'Trust this directory?\n1. Yes, I trust this folder\n❯ 2. No, go back',
    'In Bypass Permissions mode, Claude Code will not ask for your approval\n❯ 1. No, exit\n2. Yes, I accept'],
  ['\r', '\x1b[A\r', '\x1b[B\r']],
  ['agy', ['Do you trust the contents of this project?\nYes, I trust this folder\n❯ No, exit'], ['\x1b[A\r']],
];
for (const [agent, prompts, expected] of cases) {
  test(agent + ' handles startup on a reused scheduled terminal', async () => {
    const writes = [];
    const term = { id: '1', exited: null, meta: { trustStartupHooks: true },
      proc: { write: async key => { writes.push(key); return { ok: true }; } } };
    const hub = {
      terms: new Map([[term.id, term]]), agentOf: () => agent, sleep: async () => {},
      inputReady: () => writes.length >= prompts.length,
      readTerm: () => (prompts[writes.length] || '› Ask Codex to do anything').split('\n'),
      waitFor: async fn => await fn() || await fn(),
      confirmTerminalStartup: (t, opts) => autoConfirmBranchStartupPrompts(hub, t, 200, opts),
    };
    await waitForTerminalInput(hub, term);
    assert.deepEqual(writes, expected);
  });
}

test('manual decisions are never accepted as startup defaults', () => {
  for (const text of ['Sign in with ChatGPT\nPress Enter to continue',
    'Do you want to run this command?\n› Yes, proceed\nNo, exit\nPress Enter to continue',
    'Managed settings require approval\n❯ Yes, I trust these settings\nNo, exit',
    folder + '\nWould you like to run this command?\n› 1. Yes, proceed\n2. No, exit',
    'Trust this folder?\nDo you want to run a command?\n› Yes, proceed\nNo, exit',
    'Press Enter to continue', folder + '\n› Ask Codex to do anything']) {
    assert.equal(startupResponse(text, sessionStartupBlock(text), true), '');
  }
  assert.equal(startupResponse(folder, 'folder-trust', false), '');
});

test('an interactive key during startup stops automatic retries', async () => {
  const term = { id: '2', exited: null, meta: { trustStartupHooks: true } };
  term._startupConfirmation = Promise.resolve().then(() => { term._interactiveInputSeq = 1; });
  const hub = { terms: new Map([[term.id, term]]), agentOf: () => 'codex',
    readTerm: () => folder.split('\n'), confirmTerminalStartup: () => assert.fail('manual input'),
    waitFor: fn => fn() };
  await assert.rejects(waitForTerminalInput(hub, term), /신뢰 확인/);
});
