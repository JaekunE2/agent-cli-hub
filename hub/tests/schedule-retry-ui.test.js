'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('retry requires confirmation, submits once and preserves its key after a lost response', async () => {
  let click, accept = false;
  const button = { dataset:{ retryStep:'failed-run' } };
  const list = { children:[], addEventListener(type, fn) { click = fn; } };
  const status = {};
  const posts = [];
  const ctx = vm.createContext({
    document:{ addEventListener() {}, createElement:() => ({}) }, location:{ hostname:'localhost' },
    URLSearchParams, clearTimeout, esc:String, crypto:{ randomUUID:() => 'key-' + posts.length },
    confirmHubMessage:async () => accept, openDrawer:() => ({ isConnected:true }),
    $:selector => selector === '.schedule-runs' ? list : selector === '[data-retry-step]' ? button :
      selector === '[data-run-error]' ? status : selector === '[data-run-filters]' ? { addEventListener() {} } : {},
    schedulePath:id => '/' + id,
    async scheduleRequest(path, options) {
      if (!options) return { items:[] };
      posts.push({ path, ...options });
      if (posts.length === 1) throw Error('no response');
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../public/schedule-history'), 'utf8'), ctx);
  ctx.openScheduleHistory({ name:'summary', id:'item', revision:3 });
  const press = () => click({ target:{ closest:selector => selector === '[data-retry-step]' && button } });
  await press();
  assert.equal(posts.length, 0);
  accept = true;
  await Promise.all([press(), press()]);
  assert.equal(posts.length, 1);
  assert.equal(button.disabled, false);
  assert.equal(status.textContent, 'no response');
  await press();
  assert.deepEqual(posts[0], posts[1]);
  assert.equal(status.textContent, '');
  assert.equal(posts[0].path, '/item/run');
  assert.equal(posts[0].method, 'POST');
  assert.deepEqual({ ...posts[0].body }, { revision:3, requestId:'key-0', retryRunId:'failed-run' });
});
