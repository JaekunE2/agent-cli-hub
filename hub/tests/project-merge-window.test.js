'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mergeDelay } = require('../project-merge-window');
const { executionEvents } = require('../project-execution-events');

const approved = new Map([['ready', { writePaths: ['app/forms'] }]]);
const review = { id: 'later', stage: 'review', reviewStatus: 'reviewing', worktreePath: 'isolated' };
const delay = (...tasks) => mergeDelay({ cwd: 'main', tasks }, approved, 100, 200);

test('starting a dependent or the next file owner beats waiting for a larger batch', () => {
  const waiting = { stage: 'planned', writePaths: ['app/forms/title.js'] };
  assert.equal(delay(review, waiting), 0);
  assert.equal(delay(review, { ...waiting, after: ['ready'], writePaths: [] }), 0);
  assert.equal(delay(review, { ...waiting, after: ['unrelated'] }), 650);
  assert.equal(delay(review), 650);
  assert.equal(mergeDelay({ tasks: [] }, approved, undefined, 200), 0);
  assert.equal(mergeDelay({ tasks: [{ ...review, stage: 'doing' }] }, approved, undefined, 200), 750);
  assert.equal(mergeDelay({ tasks: [review] }, approved, 100, 850), 0);
  assert.equal(delay({ ...review, stage: 'doing' }), 0);
  assert.equal(delay({ ...review, reviewStatus: 'retry-queued' }), 0);
  assert.equal(delay({ ...review, stage: 'doing', reviewStatus: 'awaiting-input' }), 0);
});

test('two merge deadlines fire once, without waiting for the periodic watcher', async () => {
  const calls = [];
  const events = executionEvents({}, { complete: (_, ...args) => calls.push(args) });
  events.merge('project', 'first', 10);
  events.merge('project', 'second', 10);
  await new Promise(r => setTimeout(r, 35));
  await new Promise(r => setImmediate(r));
  assert.deepEqual(calls, [['project', 'first', { retryMerge: true, autoMerge: true }]]);
});
