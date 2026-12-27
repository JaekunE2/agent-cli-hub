'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkAutopilotCompletions, cleanupCompletedProjectTerminals } = require('../project-autopilot');

test('an earlier merge terminal cannot interrupt a new attempt for the same task', async () => {
  let project = { id: 'p', autoCloseDoneTerms: false, tasks: [
    { id: 'a', stage: 'merge', reviewStatus: 'merge-session', mergeTermId: 'new' },
  ] };
  const meta = { projectMerge: { projectId: 'p', taskIds: ['a'] } };
  const terms = new Map([
    ['old', { id: 'old', exited: 1, _projectDispatchedAt: Date.now() - 100000, meta }],
    ['new', { id: 'new', exited: null, _projectDispatchPending: true, meta }],
  ]);
  const hub = { projects: { list: () => [project], save: p => project = p }, terms, forgetTerm: () => assert.fail() };
  for (let i = 0; i < 5; i++) await checkAutopilotCompletions(hub);
  assert.equal(project.tasks[0].reviewStatus, 'merge-session');
  assert.equal(project.tasks[0].mergeTermId, 'new');
});

test('completion respects opt-in, task ownership and active terminal use', async () => {
  const project = { id: 'p', cwd: 'test', autoCloseDoneTerms: false, tasks: [
    { id: 'a', stage: 'done', version: '1.0.0' }, { id: 'b', autoExclude: true, stage: 'doing' },
  ] };
  const meta = { projectTask: { projectId: 'p', taskId: 'a' } };
  const merged = { projectMerge: { projectId: 'p', taskIds: ['a'] } };
  const terms = new Map(), calls = [];
  const put = (id, opts) => terms.set(id, { id, exited: null, meta, ...opts });
  put('watching', { clients: new Set([{}]) });
  put('busy');
  put('excluded', { meta: { projectTask: { projectId: 'p', taskId: 'b' } } });
  put('unrelated', { title: '[병합] demo', cwd: 'test', meta: {} });
  put('draft');
  put('unknown');
  put('merged', { meta: merged, exited: 0 });
  put('idle');
  const hub = { terms, forgetTerm: t => calls.push(t.id), projects: { list: () => [project] },
    termInfo: t => ({ status: t.id === 'unknown' ? undefined : t.id === 'busy' ? 'busy' : 'idle', inputDraft: t.id === 'draft' }) };
  cleanupCompletedProjectTerminals(hub, project, { versionNumber: '1.0.0', force: true });
  await checkAutopilotCompletions(hub);
  assert.deepEqual(calls, []);
  project.autoCloseDoneTerms = true;
  cleanupCompletedProjectTerminals(hub, project);
  assert.deepEqual(calls, ['merged', 'idle']);
});
