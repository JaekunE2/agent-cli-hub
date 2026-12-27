'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('tool file buttons resolve repo-relative paths and only open unique name matches', async () => {
  const root = 'D:/repo';
  const cwd = `${root}/operator`;
  const target = 'hub/public/chat-ui.js';
  const opened = [];
  const notices = [];
  let files = [target];
  const ctx = vm.createContext({
    viewGen: 1, hubRelayPrefix: '', URLSearchParams,
    document: { addEventListener() {} },
    window: { addEventListener() {}, HUB_CODE: { open: item => opened.push([item.cwd, item.path]) } },
    toast: message => notices.push(message),
    api: async url => {
      const [route, query] = url.split('?');
      const params = new URLSearchParams(query);
      if (route === '/api/git/review') return { ok: true, root };
      if (route === '/api/code/find') return { files };
      return { ok: params.get('cwd') === root && params.get('path') === target };
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/interactive-ux.js'), 'utf8'), ctx);
  const { openToolFile } = ctx.window.HUB_UX;
  await openToolFile(target, cwd);
  await openToolFile('chat-ui.js', cwd);
  files = [target, 'other/chat-ui.js'];
  await openToolFile('chat-ui.js', cwd);
  assert.deepEqual(opened, [[root, target], [root, target]]);
  assert.equal(notices.length, 1);
});
