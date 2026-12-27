'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { assertUnchanged } = require('../project-review-inputs');

const task = { id: 'build', stage: 'review', reviewStatus: 'reviewing', after: [], checks: ['check'] };
const done = { id: 'prep', stage: 'done', after: [], lastOutput: 'ready' };

test('a review holds the verified prerequisite result, including inherited inputs', () => {
  const parent = { id: 'parent', stage: 'planned', after: ['prep'] };
  const child = { ...task, parentId: 'parent' };
  const before = new Map([parent, child, done].map(t => [t.id, t]));
  assert.doesNotThrow(() => assertUnchanged(before, [child, done, parent]));
  for (const edit of [{ stage: 'doing' }, { lastOutput: 'changed' }, { checks: ['other'] }]) {
    assert.throws(() => assertUnchanged(before, [parent, child, { ...done, ...edit }]), /선행 작업 결과/);
  }
  assert.throws(() => assertUnchanged(before, [{ ...parent, after: [] }, child, done]), /선행 작업/);
});

test('the set of reviewed children cannot be changed under a pending rollup', () => {
  const sub = { ...done, parentId: task.id };
  const before = new Map([task, sub].map(t => [t.id, t]));
  const next = { ...sub, id: 'new', stage: 'planned' };
  assert.throws(() => assertUnchanged(before, [task, sub, next]), /하위 작업/);
  assert.throws(() => assertUnchanged(before, [task]), /하위 작업/);
  assert.throws(() => assertUnchanged(before, [task, { ...sub, stage: 'doing' }]), /하위 작업/);
  assert.doesNotThrow(() => assertUnchanged(before, [task, sub, { ...next, autoExclude: true }]));
});
