'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sessionStartupBlock } = require('../term-manager');
const { terminalResponse } = require('../terminal-response');

const detect = screen => terminalResponse(screen, sessionStartupBlock(screen));

test('wide terminal padding does not create a menu or hide a real one', () => {
  const pad = ' '.repeat(512);
  const rows = Array(12).fill(pad + 'output').join('\n');
  assert.equal(detect(rows), '');
  assert.equal(detect(rows + '\n' + pad + '│ › 1. Yes, proceed\n  2. No, deny\nEnter to confirm'), 'approval');
  assert.equal(sessionStartupBlock(rows + '\n' + pad + '│ Do you want to proceed?'), 'permission');
});
const approval = 'Would you like to run the following command?\n  $ npm test\n› 1. Yes, proceed\n  2. No, and tell Codex what to do differently\nPress enter to confirm or esc to cancel';
const selection = 'Which format?\n❯ 1. Table\n  2. Chart\nEnter to select';

test('recognizes active approval and selection controls', () => {
  assert.equal(detect(approval), 'approval');
  assert.equal(detect('Allow this command? [y/N]'), 'approval');
  assert.equal(detect('명령 실행을 허용하시겠습니까? [y/N]'), 'approval');
  assert.equal(detect(selection), 'selection');
  assert.equal(detect(selection.replace('\nEnter to select', '')), 'selection');
  assert.equal(detect('Continue with changes? [y/N]'), 'selection');
});

test('quiet sessions, old prompts, advice and busy footers do not request a response', () => {
  for (const screen of ['', '❯', 'Do you want to proceed?', 'Which format?\n1. Table\n2. Chart',
    selection + '\n›', approval + '\nFinished.\n›', '> current message\nesc to cancel     Gemini 4 Carbon',
    approval + '\nWorking · esc to interrupt']) assert.equal(detect(screen), '');
});
