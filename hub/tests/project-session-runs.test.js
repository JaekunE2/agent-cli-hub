'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { projectRunVisibility } = require('../public/project-run-visibility');
const projectSessionRuns = require('../project-session-runs');
const project = { id: 'p', tasks: [{ id: 'card', lastRun: { termId: '2' } }],
  sessionRuns: [{ sessionId: 'old', taskId: 'card' }, { sessionId: 'new', taskId: 'card' }] };
const term = (id, sessionId, extra = {}) => ({ id, sessionId, exited: null, startedAt: Number(id),
  projectTask: { projectId: 'p', taskId: 'card' }, ...extra });

test('sidebar retains only the current card run across accounts without hiding ordinary sessions or branches', () => {
  const terms = [term('1', 'old'), term('2', 'new'), term('3', 'branch', { branch: { parentSessionId: 'new' } }),
    term('4', 'ordinary', { projectTask: undefined })];
  const result = projectRunVisibility([project], terms);
  assert.deepEqual([...result.previousTerms], ['1']);
  assert.deepEqual([...result.previousSessions], ['old']);
  const other = { id: 'other', tasks: [{ id: 'card', lastRun: { termId: '5' } }] };
  assert.equal(projectRunVisibility([project, other], [...terms, term('5', 'other', {
    projectTask: { projectId: 'other', taskId: 'card' },
  })]).previousTerms.has('5'), false);
});

test('API conversion and closed terminals retain one representative conversation', () => {
  const api = { ...project, tasks: [{ id: 'card', lastRun: { apiChatId: 'chat-current' } }] };
  assert.deepEqual([...projectRunVisibility([api], [term('1', 'old')]).previousTerms], ['1']);
  const done = { ...project, tasks: [{ id: 'card', lastSessionId: 'new' }] };
  assert.deepEqual([...projectRunVisibility([done], []).previousSessions], ['old']);
});

test('history lists persisted runs and deduplicates resumed conversations using the newest terminal', () => {
  const terms = [term('1', 'old'), term('2', 'new'), term('3', 'new')];
  const runs = projectSessionRuns({
    projects: { sessionRuns: () => project.sessionRuns }, index: { get: () => ({ mtime: 123 }) },
    terms: new Map(terms.map(info => [info.id, { ...info, meta: { projectTask: info.projectTask } }])),
    termInfo: info => ({ ...info, sessionId: undefined, status: 'idle' }),
    projectRecord: info => info.sessionId,
  }, project);
  assert.equal(runs.length, 2);
  assert.equal(runs.find(run => run.sessionId === 'new').termId, '3');
  assert.equal(runs.find(run => run.sessionId === 'old').updatedAt, 123);
});
