'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { completeAutopilotTask } = require('../project-autopilot');
const { createProjectRoutes } = require('../routes-projects');

function fixture(t, options = {}) {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-review-inputs-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const projects = require('../projects')(path.join(cwd, 'projects.json'));
  const task = { id: 'build', title: 'Build', detail: 'original', kind: 'dev', stage: 'doing', termId: '', after: [] };
  const { id } = projects.save({ name: 'Test', cwd, goal: '', autopilot: true, termIds: [], tasks: [
    { ...task, ...options }, { ...task, id: 'prep', stage: 'planned', autoExclude: true },
  ] });
  const hub = { projects, baseDir: cwd, config: {}, terms: new Map() };
  // A board request carries its own copy, separate from the cached server state.
  const get = () => structuredClone(projects.list()[0]);
  return { hub, get, review: () => completeAutopilotTask(hub, id, task.id) };
}

test('the board cannot replace the task being approved, including cards without checks', async t => {
  const { hub, get, review } = fixture(t);
  const { handleProjectRoutes } = createProjectRoutes(hub);
  const codes = [];
  hub.reviewTask = async () => {
    for (const edit of [{ detail: 'new' }, { kind: 'plan' }, { after: ['prep'] }, { parentId: 'prep' }]) {
      const draft = get();
      Object.assign(draft.tasks[0], edit);
      await handleProjectRoutes('/api/projects', null, { method: 'POST' }, null, async () => draft,
        (_res, code) => codes.push(code), () => true);
    }
    return { verdict: 'APPROVE' };
  };
  await review();
  assert.deepEqual(codes, [400, 400, 400, 400]);
  const [task] = get().tasks;
  assert.equal(task.stage, 'done');
  assert.equal(task.detail, 'original');
  assert.deepEqual(task.after, []);
});

test('a pending integration keeps its reviewed inputs while other cards remain editable', t => {
  const { hub, get } = fixture(t, { stage: 'merge', reviewStatus: 'merge-pending', checks: ['check'] });
  const draft = get();
  draft.tasks[1].title = 'unrelated';
  const updated = hub.projects.save(draft);
  assert.equal(updated.tasks[1].title, 'unrelated');
  updated.tasks[0].after = ['prep'];
  assert.throws(() => hub.projects.save(updated), /선행 작업/);
});
