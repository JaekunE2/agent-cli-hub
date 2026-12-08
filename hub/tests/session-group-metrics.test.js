'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isPlaywrightCmd, classifyProcessGroup, parseNetstatTcp } = require('../session-group-metrics');

test('parseNetstatTcp extracts LISTENING and ESTABLISHED TCP sockets with PIDs', () => {
  const sample = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:7777           0.0.0.0:0              LISTENING       30872
  TCP    10.10.20.1:54321       10.10.20.32:22         ESTABLISHED     12345
  TCP    [::1]:4789             [::]:0                 LISTENING       1234
  TCP    127.0.0.1:9999         127.0.0.1:8888         TIME_WAIT       0
`;
  const parsed = parseNetstatTcp(sample);
  assert.deepEqual(parsed, [
    { p: 30872, lp: 7777, ra: '0.0.0.0', st: 2 },
    { p: 12345, lp: 54321, ra: '10.10.20.32', st: 5 },
    { p: 1234, lp: 4789, ra: '::', st: 2 },
  ]);
});

test('isPlaywrightCmd and classifyProcessGroup distinguish Playwright Edge/Chrome/Driver', () => {
  const edgeCmd = '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --type=renderer --user-data-dir="D:\\Temp\\playwright_chromiumdev_profile-Oy9IWX"';
  assert.equal(isPlaywrightCmd(edgeCmd.toLowerCase()), true);
  assert.equal(classifyProcessGroup({ n: 'msedge.exe', cmd: edgeCmd }), 'Playwright/Edge');

  const drvCmd = 'C:\\Python312\\site-packages\\playwright\\driver\\node.exe run-driver';
  assert.equal(isPlaywrightCmd(drvCmd.toLowerCase()), true);
  assert.equal(classifyProcessGroup({ n: 'node.exe', cmd: drvCmd }), 'Playwright/Driver');

  const normalEdge = '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --restart';
  assert.equal(isPlaywrightCmd(normalEdge.toLowerCase()), false);
  assert.equal(classifyProcessGroup({ n: 'msedge.exe', cmd: normalEdge }), 'msedge');
});
