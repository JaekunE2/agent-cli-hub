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

test('project attempts keep failed launches and separate resumes after restart', t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'project-attempts-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const file = path.join(root, 'projects.json');
  fs.writeFileSync(file, JSON.stringify([project]));
  const open = () => require('../projects')(file);
  const record = (startedAt, extra, sessionId) => open().remember([{ projectId: 'p', taskId: 'card', agent: 'codex',
    attempt: { startedAt, termId: '2', ...extra }, sessionId }]);
  record(1, { failedLaunch: true });
  record(2, { exitCode: null }, 'sid');
  record(2, { exitCode: 1 }, 'sid');
  record(3, { exitCode: null }, 'sid');
  assert.deepEqual(open().attempts('p').map(a => a.exitCode), [undefined, 1, null]);
  assert.equal(open().sessionRuns('p').length, 1);
  open().hide('sid');
  assert.equal(open().attempts('p').length, 1);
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
