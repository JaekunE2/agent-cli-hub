const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const openStore = require('../projects');
const { createProjectRoutes } = require('../routes-projects');
const { createSessionRoutes } = require('../routes-sessions');
const { fileRunPath, isGit } = require('../project-file-runs');
const { copyVersion } = require('../version-files');
const { completeAutopilotTask, checkAutopilotCompletions } = require('../project-autopilot');

test('non-Git execution archives both file states and resumes completion from the persisted run', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-file-run-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'workspace');
  const root = path.join(dir, 'versions');
  const store = path.join(dir, 'projects.json');
  fs.mkdirSync(cwd);
  const notes = path.join(cwd, 'notes.txt');
  fs.writeFileSync(notes, 'before');
  const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const before = hash(notes);
  const hub = {
    baseDir: dir, config: { versionStorageDir: root }, projects: openStore(store),
    terms: new Map(), agentOf: () => 'codex', projectAgents: ['codex'], cliModelEffortArgs: () => [], fingerprint: () => '',
    projectAccounts: { resolve: () => ({}) }, codexLaunch: () => ({ cmd: 'codex', args: [] }),
    ensureProjectDir: () => {}, termInfo: (term) => ({ id: term.id }),
    reviewTask: () => ({ verdict: 'APPROVE', reason: 'checked' }),
    createTerm(options) {
      assert.equal(hash(path.join(fileRunPath(root, id, options.projectTask.fileRunId, 'start'), 'notes.txt')), before);
      execFileSync(process.execPath, ['-e', "require('node:fs').writeFileSync('notes.txt', 'after')"], { cwd });
      const term = { id: '1', exited: null, meta: { projectTask: options.projectTask }, spawnResult: Promise.resolve({}) };
      hub.terms.set(term.id, term);
      return term;
    },
  };
  const task = { id: 'task', title: 'Work', detail: '', termId: '', after: [], stage: 'planned' };
  const { id } = hub.projects.save({ name: 'Local', cwd, goal: '', agent: 'codex', termIds: [], tasks: [task] });
  const latest = () => hub.projects.list()[0];
  let routes = createProjectRoutes(hub);
  Object.assign(hub, routes);
  createSessionRoutes(hub);
  assert.equal(latest().fileRuns, undefined);
  assert.equal((await hub.startProjectTaskById(id, task.id, { autoDispatch: false })).id, '1');
  assert.equal((await hub.startProjectTaskById(id, task.id, { autoDispatch: false })).existing, true);
  const runId = latest().tasks[0].lastRun.fileRunId;
  const end = fileRunPath(root, id, runId, 'finish');
  const after = hash(notes);
  const started = latest();
  hub.projects.save({ ...started, tasks: [{ ...started.tasks[0], stage: 'done', reviewStatus: 'approved' }] });
  assert.equal(latest().tasks[0].stage, 'review');
  assert.equal(latest().fileRuns[0].finishedAt, undefined);
  await copyVersion(cwd, end);
  fs.writeFileSync(notes, 'changed after the completed snapshot');
  hub.projects = openStore(store);
  routes = createProjectRoutes(hub);
  hub.terms.clear();
  await checkAutopilotCompletions(hub);
  assert.equal(hash(path.join(end, 'notes.txt')), after);
  assert.equal(latest().tasks[0].stage, 'done');
  let comparison;
  await routes.handleProjectRoutes('/api/projects/task-result', new URL(`http://test/api/projects/task-result?projectId=${id}&taskId=task&changes=1`),
    { method: 'GET' }, null, null, (_res, status, result) => { comparison = { status, result }; }, () => true);
  assert.equal(comparison.status, 200);
  assert.equal(comparison.result.source, 'snapshot');
  assert.deepEqual(comparison.result.files, [{ path: 'notes.txt', status: 'M' }]);
  const preview = async file => {
    let response;
    const query = new URLSearchParams({ projectId: id, taskId: 'task', run: comparison.result.snapshotId, path: file });
    await routes.handleProjectRoutes('/api/projects/task-result-file', new URL(`http://test/api/projects/task-result-file?${query}`),
      { method: 'GET' }, null, null, (_res, status, data) => { response = { status, data }; }, () => true);
    return response;
  };
  assert.equal((await preview('notes.txt')).data.path, path.join(end, 'notes.txt'));
  assert.equal((await preview('../notes.txt')).status, 400);
  assert.equal(latest().fileRuns[0].reviewStatus, 'approved');
  const revision = latest().revision;
  await Promise.all([completeAutopilotTask(hub, id, task.id), completeAutopilotTask(hub, id, task.id)]);
  assert.equal(latest().revision, revision);
  assert.equal(latest().fileRuns.length, 1);
  let result;
  await routes.handleProjectRoutes('/api/projects', new URL('http://test/api/projects'), { method: 'POST' }, null,
    async () => ({ id, revision, snapshotVersion: '1.0.0', sourceFileRun: { id: runId, phase: 'finish' } }),
    (_res, code, payload) => { result = { code, ...payload }; }, () => true);
  assert.equal(result.code, 200, result.error);
  assert.equal(hash(path.join(result.project.versions[0].workspace, 'notes.txt')), after);
  assert.equal(fs.readFileSync(notes, 'utf8'), 'changed after the completed snapshot');
  await routes.handleProjectRoutes('/api/projects', new URL('http://test/api/projects'), { method: 'POST' }, null,
    async () => ({ id, revision: latest().revision, snapshotVersion: '1.0.1', sourceFileRun: { id: runId, phase: 'start' } }),
    (_res, code, payload) => { result = { code, ...payload }; }, () => true);
  assert.equal(result.code, 200, result.error);
  const frozenStart = hub.projects.versionResults(id, '1.0.1').tasks[0];
  assert.deepEqual([frozenStart.source, frozenStart.output, frozenStart.files, frozenStart.verification], ['start', '', [], null]);
  const planned = { ...task, id: 'future-card', title: 'New version task' };
  await routes.handleProjectRoutes('/api/projects', new URL('http://test/api/projects'), { method: 'POST' }, null,
    async () => ({ id, revision: latest().revision, snapshotVersion: '1.0.2', sourceVersion: '1.0.1', plannedTasks: [planned] }),
    (_res, code, payload) => { result = { code, ...payload }; }, () => true);
  assert.equal(result.code, 200, result.error);
  const newVersion = result.project.versions.find(item => item.number === '1.0.2');
  assert.equal(hash(path.join(newVersion.workspace, 'notes.txt')), before);
  assert.deepEqual(result.project.tasks.filter(item => item.version === '1.0.2').map(item => [item.id, item.autoExclude]), [['future-card', true]]);

  const second = { ...task, id: 'second', stage: 'doing' };
  const restored = latest();
  hub.projects.save({ ...restored, autopilot: true, tasks: [...restored.tasks, second] });
  const prepared = await hub.fileRuns.prepare(id, second.id, cwd, false);
  const recovered = { id: '2', meta: { projectTask: { projectId: id, taskId: second.id, fileRunId: prepared.id, agentSource: 'project' } } };
  hub.fileRuns.recoverStart(recovered);
  assert.equal(latest().tasks.find(item => item.id === 'second').lastRun.fileRunId, prepared.id);
  const adoptedRevision = latest().revision;
  hub.fileRuns.recoverStart(recovered);
  assert.equal(latest().revision, adoptedRevision);
  fs.writeFileSync(notes, 'approved by reviewer');
  assert.equal((await completeAutopilotTask(hub, id, second.id)).approved, true);
  assert.equal(latest().tasks.find(item => item.id === 'second').stage, 'done');
  assert.equal(hash(path.join(fileRunPath(root, id, prepared.id, 'finish'), 'notes.txt')), hash(notes));

  const removed = { ...task, id: 'removed' };
  const betweenRuns = latest();
  hub.projects.save({ ...betweenRuns, tasks: [...betweenRuns.tasks, removed] });
  const save = hub.projects.save;
  hub.projects.save = (project, options) => {
    const saved = save(project, options);
    if (options?.fileRun?.taskId === removed.id) {
      save({ ...saved, tasks: saved.tasks.filter((item) => item.id !== removed.id) });
    }
    return saved;
  };
  createSessionRoutes(hub);
  const { error } = await hub.startProjectTaskById(id, removed.id, { autoDispatch: false });
  assert.match(error, /작업 상태가 변경되었습니다/);
  assert.equal(hub.terms.size, 0);
  hub.projects.save = save;

  await assert.rejects(hub.fileRuns.prepare(id, task.id, cwd, false), /스냅샷을 준비할 작업/);
  const improvement = await hub.fileRuns.prepare(id, task.id, cwd, false, { reopen: true });
  assert.notEqual(improvement.id, runId);
  assert.equal(latest().tasks[0].stage, 'done');
  assert.equal(hash(path.join(fileRunPath(root, id, improvement.id, 'start'), 'notes.txt')), hash(notes));

  execFileSync('git', ['init', '-q'], { cwd });
  const ignored = path.join(cwd, 'projects', 'non-git');
  fs.writeFileSync(path.join(cwd, '.gitignore'), 'projects/\n');
  fs.mkdirSync(ignored, { recursive: true });
  assert.equal(await isGit(ignored), false);
  assert.equal(await isGit(cwd), true);
  assert.equal(await hub.fileRuns.prepare(id, task.id, cwd, false), undefined);
});

test('project snapshot comparison detects same-length edits, additions and deletions', async t => {
  const { compareProjectSnapshots } = require('../project-result-files');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-project-snapshot-compare-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const start = path.join(dir, 'start'), finish = path.join(dir, 'finish');
  fs.mkdirSync(start);
  fs.mkdirSync(finish);
  for (const [name, content] of [['edited.txt', 'old'], ['same.txt', 'same'], ['removed.txt', 'remove']]) fs.writeFileSync(path.join(start, name), content);
  for (const [name, content] of [['edited.txt', 'new'], ['same.txt', 'same'], ['added.txt', 'add']]) fs.writeFileSync(path.join(finish, name), content);
  assert.deepEqual(await compareProjectSnapshots(start, finish), [
    { path: 'added.txt', status: 'A' }, { path: 'edited.txt', status: 'M' }, { path: 'removed.txt', status: 'D' },
  ]);
});

test('version summary separates committed changes and pending work and binds finalization to previewed HEAD', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-version-summary-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  const baseCommit = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(cwd, 'tracked.txt'), 'version change');
  git('add', 'tracked.txt');
  git('commit', '-q', '-m', 'change');
  const projects = openStore(path.join(cwd, '.git', 'hub-projects.json'));
  const p = projects.save({ name: 'Version', cwd, termIds: [], goal: '',
    versions: [{ number: '1.0.0', goal: 'Version check', baseCommit }],
    tasks: [{ id: 'finished', title: 'Integrated change', detail: '', stage: 'done', termId: '', after: [], version: '1.0.0' }] });
  let inspected;
  const { handleProjectRoutes } = createProjectRoutes({
    baseDir: cwd, config: { versionStorageDir: path.join(cwd, '.git', 'hub-versions') }, projects,
    projectAccounts: { resolve: () => ({ env: {} }) }, ensureAgySwap: async () => {},
    cleanEnv: () => ({}), codexExe: () => 'fixture', recordUuid: () => false,
    unifiedVault: { prepareLaunch: async () => ({}) },
    generatePlan: async (_exe, draft) => {
      inspected = fs.readFileSync(path.join(draft.cwd, 'tracked.txt'), 'utf8');
      return { tasks: [{ id: 'followup', title: 'Follow up', detail: '', stage: 'planned', termId: '', after: [] }] };
    },
  });
  const invoke = async (route, search, input) => {
    let response;
    await handleProjectRoutes(route, new URL(`http://test${route}?${search}`), { method: input ? 'POST' : 'GET' }, null,
      async () => input, (_r, status, result) => { response = { status, result }; }, () => true);
    return response;
  };
  const query = new URLSearchParams({ projectId: p.id, version: '1.0.0' });
  const preview = await invoke('/api/projects/version-summary', query);
  assert.equal(preview.status, 200);
  assert.equal(preview.result.dirty, false);
  assert.deepEqual(preview.result.files, [{ status: 'A', path: 'tracked.txt' }]);
  assert.equal(preview.result.tasks[0].title, 'Integrated change');
  git('commit', '-q', '--allow-empty', '-m', 'different HEAD');
  const finalize = await invoke('/api/projects', '', { id: p.id, revision: p.revision, finalizeVersion: '1.0.0', expectedHead: preview.result.head });
  assert.equal(finalize.status, 409);
  assert.match(finalize.result.error, /미리보기 이후/);
  const saved = await invoke('/api/projects', '', { id: p.id, revision: p.revision, finalizeVersion: '1.0.0' });
  assert.equal(saved.status, 200, saved.result.error);
  const oldTitle = saved.result.project.tasks[0].title;
  projects.save({ ...saved.result.project, tasks: saved.result.project.tasks.map(task => ({ ...task, title: 'Changed later' })) });
  const frozen = await invoke('/api/projects/version-results', query);
  assert.equal(frozen.status, 200);
  assert.equal(frozen.result.results.tasks[0].title, oldTitle);
  const historical = await invoke('/api/projects/version-summary', query);
  assert.equal(historical.result.savedResults.tasks[0].title, oldTitle);
  fs.writeFileSync(path.join(cwd, 'tracked.txt'), 'later commit');
  git('commit', '-qam', 'later change');
  fs.writeFileSync(path.join(cwd, 'tracked.txt'), 'uncommitted edit');
  const generated = await invoke('/api/projects/plan', '', { projectId: p.id, name: p.name, cwd, goal: 'Continue',
    agent: 'codex', reviewChanges: true, newVersionPlan: true, sourceVersion: '1.0.0' });
  assert.equal(generated.status, 200, generated.result.error);
  assert.equal(inspected, 'version change');
  const started = await invoke('/api/projects', '', { id: p.id, revision: projects.list()[0].revision,
    snapshotVersion: '1.0.1', sourceVersion: '1.0.0', plannedTasks: generated.result.tasks });
  assert.equal(started.status, 200, started.result.error);
  const workspace = started.result.project.versions.find(version => version.number === '1.0.1').workspace;
  assert.equal(fs.readFileSync(path.join(workspace, 'tracked.txt'), 'utf8'), 'version change');
  assert.equal(fs.readFileSync(path.join(cwd, 'tracked.txt'), 'utf8'), 'uncommitted edit');
  assert.doesNotMatch(git('worktree', 'list'), /hub-version-commit/);
});
