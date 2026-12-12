'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ui = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/project-time-totals.js'), 'utf8'), ui);

test('counts review overlap and each batch only once and separates reply waits', () => {
  const range = (phase, at, end) => ({ phase, at, end });
  const rows = [
    { times: [range('writing', 2, 10), range('merge-pending', 15, 19), range('merge-integrating', 19, 24)],
      t: { earlyTimes: [{ at: 3, end: 7 }] } },
    { times: [range('writing', 5, 13), range('merge-pending', 14, 19), range('merge-integrating', 19, 24)],
      t: { earlyReview: [{ startedAt: 6, finishedAt: 9 }] } },
    { times: [range('review', 12, 16), range('reply-queued', 16, 20)], t: {} },
  ];
  assert.deepEqual({ ...ui.projectStageTotals(rows, 24) }, {
    writing: 11, review: 10, overlap: 7, pending: 5, merge: 5, reply: 4,
  });
});

test('precheck time survives final review without retaining the reader or reasons', () => {
  const { record } = require('../project-events');
  const prior = { stage: 'review', earlyReview: [{ startedAt: 10, finishedAt: 20, items: [{ reason: 'text' }] },
    { startedAt: 11 }, { queuedAt: 9 }] };
  const task = { stage: 'done' };
  record(task, { updatedAt: 23 }, prior);
  assert.deepEqual(task.earlyTimes, [{ at: 10, end: 20 }]);
});
