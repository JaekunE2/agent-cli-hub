const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('../projects');
const { validate } = require('../project-validation');
const task = (id, after = []) => ({ id, title: id, detail: '', stage: 'planned', termId: '1', after });
const project = () => ({ name: '테스트', cwd: 'D:\\project', goal: '완료 기준', termIds: ['1', '2'], tasks: [task('a'), task('b', ['a'])] });
test('project persists tasks, dependencies and terminal membership; stale writes fail', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-test-'));
  try {
    const file = path.join(dir, 'projects.json'), s = store(file);
    const p = s.save(project());
    assert.equal(p.revision, 1);
    assert.deepEqual(store(file).list(), [p]);
    const next = s.save({ ...p, tasks: p.tasks.map(t => ({ ...t, stage: 'doing' })) });
    assert.equal(next.revision, 2);
    assert.throws(() => s.save(p), /다른 화면/);
    assert.equal(s.list()[0].tasks[1].stage, 'doing');
    fs.writeFileSync(file, 'broken');
    assert.throws(() => s.save(project()));
    assert.equal(fs.readFileSync(file, 'utf8'), 'broken');
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test('rejects cycles, duplicate tasks, unlinked terminals and oversized values', () => {
  const p = project();
  assert.throws(() => validate({ ...p, tasks: [task('a', ['b']), task('b', ['a'])] }));
  assert.throws(() => validate({ ...p, tasks: [task('a', ['missing'])] }));
  assert.equal(validate({ ...p, tasks: [task('a', ['b']), task('b')] }).tasks[0].after[0], 'b');
  assert.throws(() => validate({ ...p, tasks: [task('a'), task('a')] }));
  assert.throws(() => validate({ ...p, termIds: [] }));
  assert.throws(() => validate({ ...p, goal: 'x'.repeat(6001) }));
  assert.throws(() => validate({ ...p, tasks: [{ ...task('a'), stage: 'bad' }] }));
  assert.equal(validate(p).tasks[1].after[0], 'a');
});

test('project improvement registers without running and never dispatches the same accepted request twice', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-improvement-'));
  const file = path.join(dir, 'projects.json');
  t.after(() => { fs.rmSync(file, { force: true }); fs.rmdirSync(dir); });
  const improve = require('../project-improvement');
  const s = store(file);
  const p = s.save({ ...project(), autopilot: true, versions: [{ number: '1.0.0', goal: 'Release' }] });
  const request = { projectId: p.id, requestId: '1'.repeat(32), version: '1.0.0', prompt: '모바일 버튼 수정', action: 'register' };
  const neverStart = () => assert.fail('registration started a CLI');
  assert.equal((await improve(s, request, neverStart)).result.state, 'registered');
  assert.equal((await improve(store(file), request, neverStart)).result.taskId, request.requestId);
  assert.equal((await improve(s, { ...request, prompt: '다른 내용' }, neverStart)).status, 409);
  assert.deepEqual(s.list()[0].tasks.slice(2).map(({ autoExclude, stage, version }) => ({ autoExclude, stage, version })),
    [{ autoExclude: true, stage: 'planned', version: '1.0.0' }]);

  const followup = { ...request, requestId: '2'.repeat(32), taskId: request.requestId, action: 'run' };
  const delayed = Promise.withResolvers();
  const result = improve(s, followup, async ({ taskId, prompt, newTask }) => {
    assert.equal(taskId, request.requestId);
    assert.equal(prompt, request.prompt);
    assert.equal(newTask, false);
    return delayed.promise;
  });
  assert.equal((await improve(s, followup, neverStart)).result.state, 'starting');
  delayed.resolve({ state: 'sent', termId: '1' });
  assert.equal((await result).result.state, 'sent');
  assert.equal((await improve(store(file), followup, neverStart)).result.termId, '1');
  assert.equal(s.list()[0].tasks.length, 3);
});
