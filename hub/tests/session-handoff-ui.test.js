'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '../public', name), 'utf8');

test('a long conversation does not add an action and account quota still warns', async () => {
  let current = [];
  let switched = 0;
  let chip;
  const context = vm.createContext({
    hubRelayPrefix: '',
    window: { addEventListener() {}, HUB_DIRECT_CLI: { getCandidates: async () => current } },
    document: { addEventListener() {}, createElement: () => ({
      dataset: {}, classList: { add() {} }, remove() { chip = null; },
    }) },
    switchRecommended: () => { switched++; },
  });
  vm.runInContext(source('interactive-ux.js'), context);
  const bar = {
    isConnected: true,
    querySelector: selector => selector === '[data-ux-quota-chip]' ? chip : null,
    querySelectorAll: () => chip ? [chip] : [],
    insertBefore: element => { chip = element; },
  };
  const sync = () => context.window.HUB_UX.syncQuotaChip(bar, {
    agent: 'codex', msgTotal: 270, sid: 'test-session',
  });
  sync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(chip, undefined);

  current = [{ agent: 'codex', current: true, fiveH: 90 }];
  sync();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(chip.textContent, /계정 전환/);
  chip.onclick();
  assert.equal(switched, 1);

  current = [];
  sync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(chip, null);
});
