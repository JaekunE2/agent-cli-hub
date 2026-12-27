'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { executionEvents } = require('../project-execution-events');

test('only indexed Codex sessions trigger a coalesced completion check', async () => {
  const hub = { index: new Map([['s', { agent: 'codex' }], ['a', { agent: 'claude' }]]) };
  const seen = [];
  const events = executionEvents(hub, { check(owner, sid) {
    assert.equal(owner, hub);
    seen.push(sid);
    return [];
  } });
  for (const id of ['s', 'a', 'missing', 's', '']) events.transcript(id);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, ['s']);
  events.transcript('s');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, ['s', 's']);
});
