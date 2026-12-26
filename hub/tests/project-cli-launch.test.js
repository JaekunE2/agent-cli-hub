const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const openProjects = require('../projects');
const { createSessionRoutes } = require('../routes-sessions');

test('manual and automatic launches persist the selected CLI and its source', async (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-cli-launch-'));
  const file = path.join(cwd, 'projects.json');
  t.after(() => {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(cwd);
  });
  const projects = openProjects(file);
  const tasks = ['', 'claude', '', ''].map((agent, i) => ({
    id: String(i), title: 'Review', detail: '', stage: 'planned',
    kind: 'review', termId: '', after: [], agent, ...(i<2 && {writePaths:[]}),
  }));
  const project = projects.save({ name: 'CLI project', cwd, goal: '', agent: 'codex', termIds: [], tasks });
  const launched = [];
  const hub = {
    projects, terms: new Map(), deletingProjects: new Set(),
    projectAgents: ['codex', 'claude', 'agy'], projectAccounts: { resolve: () => ({}) },
    ensureProjectDir() {}, fingerprint: (s) => s,
    cliModelEffortArgs: () => [], codexLaunch: args => ({ cmd: 'codex.exe', args }),
    agyExe: () => 'agy.exe', agySwap: { available: () => false },
    agentOf: (term) => term.agent, termInfo: (term) => ({ id: term.id, agent: term.agent }),
    createTerm(meta) {
      const id = String(launched.push(meta.cmd));
      const term = { id, meta, agent: path.basename(meta.cmd, '.exe'), exited: null,
        spawnResult: Promise.resolve(id === '4' ? { error: 'simulated spawn error' } : { ok: true }) };
      this.terms.set(id, term);
      return term;
    },
  };
  const { handleSessionRoutes } = createSessionRoutes(hub);
  const manual = async (taskId) => handleSessionRoutes('/api/projects/start', null, { method: 'POST' }, null,
    async () => ({ projectId: project.id, taskId, autoDispatch: false }),
    (_res, status) => assert.equal(status, 200), () => true);
  await manual('0');
  await manual('1');
  assert.deepEqual(hub.terms.get('1').meta.args.slice(-4),['--sandbox','read-only','-a','never']);
  assert.ok(hub.terms.get('2').meta.args.includes('Read,Grep,Glob'));
  assert.ok(!hub.terms.get('2').meta.args.includes('--dangerously-skip-permissions'));
  assert.equal((await hub.startProjectTaskById(project.id, '2', { autoDispatch: false })).agent, 'codex');
  assert.match((await hub.startProjectTaskById(project.id, '3', { autoDispatch: false })).error, /CLI/);
  assert.deepEqual(launched, ['codex.exe', 'claude.exe', 'codex.exe', 'codex.exe']);

  const [saved] = openProjects(file).list();
  assert.deepEqual(saved.tasks.map((task) => task.lastRun?.source), ['project', 'task', 'project', undefined]);
  assert.deepEqual(saved.tasks.map((task) => task.lastRun?.agent), ['codex', 'claude', 'codex', undefined]);
  assert.equal(saved.tasks[3].stage, 'planned');
  assert.deepEqual(saved.tasks.map((task) => task.agent), ['', 'claude', '', '']);
  assert.equal(saved.agent, 'codex');
  const edited = projects.save({ ...saved, tasks: saved.tasks.map(({ lastRun, ...task }) => task) });
  assert.deepEqual(edited.tasks.map((task) => task.lastRun), saved.tasks.map((task) => task.lastRun));

  const legacyData = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete legacyData.projects[0].agent;
  fs.writeFileSync(file, JSON.stringify(legacyData));
  await manual('3');
  const [legacy] = openProjects(file).list();
  assert.equal(legacy.agent, undefined);
  assert.equal(launched.at(-1), 'agy.exe');
  const { startedAt, ...legacyRun } = legacy.tasks[3].lastRun;
  assert.ok(Number.isSafeInteger(startedAt) && startedAt > 0 && startedAt <= Date.now());
  assert.deepEqual(legacyRun, { agent: 'agy', source: 'role', termId: '5' });
});

test('a project improvement reopens a completed card and submits once to its matching CLI', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-improvement-launch-'));
  const file = path.join(cwd, 'projects.json');
  t.after(() => { fs.rmSync(file, { force: true }); fs.rmdirSync(cwd); });
  const projects = openProjects(file);
  const task = { id: 'a', title: 'Change', detail: '', stage: 'done', termId: '', after: [] };
  const project = projects.save({ name: 'CLI project', cwd, goal: '', agent: 'codex', termIds: [], tasks: [task] });
  const term = { id: '1', cwd, exited: null, meta: { projectTask: { projectId: project.id, taskId: task.id } }, spawnResult: Promise.resolve({}) };
  let submits = 0;
  let draft = '';
  let busy = false;
  const prompt = 'Continue the change.';
  const stage = () => busy ? 'busy' : 'idle';
  const hub = {
    baseDir: cwd, projects, terms: new Map([[term.id, term]]), deletingProjects: new Set(),
    projectAgents: ['codex'], projectAccounts: { resolve: () => ({}) }, ensureProjectDir() {},
    fingerprint: require('../project-history').fingerprint,
    cliModelEffortArgs: () => [], codexLaunch: () => ({ cmd: 'codex.exe', args: [] }), agySwap: { available: () => false },
    agentOf: () => 'codex', codexStatus: stage, termInfo: () => ({ id: term.id, status: stage() }),
    readTerm: () => busy ? ['Esc to interrupt', '› Ask Codex to do anything'] : [`› ${draft || 'Ask Codex to do anything'}`],
    stripAnsi: text => text, inputReady: () => true, waitFor: async check => check(), sleep: async () => {},
    createTerm: () => assert.fail('the original terminal should be reused'),
    ptyPost: async (_id, op, { data }) => {
      if (op === '/write') {
        if (data === '\r') { submits++; busy = true; draft = ''; }
        else draft = data.replace(/^\x1b\[200~|\x1b\[201~$/g, '');
      }
      return { ok: true };
    },
  };
  const { handleSessionRoutes, drainQueuedChat } = createSessionRoutes(hub);
  const post = async requestId => {
    let response;
    await handleSessionRoutes('/api/projects/improvement', null, { method: 'POST' }, null,
      async () => ({ projectId: project.id, taskId: task.id, requestId, prompt, action: 'run' }),
      (_res, status, result) => { response = { status, result }; }, () => true);
    return response;
  };
  const first = await post('a'.repeat(32));
  assert.equal(first.result.state, 'sent', first.result.error);
  assert.equal(projects.list()[0].tasks[0].stage, 'doing');
  assert.equal(submits, 1);
  assert.deepEqual(await post('a'.repeat(32)), first);
  const queued = await post('b'.repeat(32));
  assert.equal(queued.result.state, 'queued');
  assert.deepEqual(await post('b'.repeat(32)), queued);
  await drainQueuedChat();
  assert.equal(submits, 1);
  busy = false;
  await drainQueuedChat();
  assert.equal(submits, 2);
  assert.equal(term.meta.queuedChat.length, 0);
  assert.equal(term.meta.queuedChatReceipt.id, queued.result.queueId);
  const cancellable = await post('c'.repeat(32));
  assert.equal(cancellable.result.state, 'queued');
  await handleSessionRoutes('/api/term/chat-queue', new URL('http://test/api/term/chat-queue'), { method: 'POST' }, null,
    async () => ({ termId: term.id, id: cancellable.result.queueId, action: 'skip', expectedState: 'queued' }),
    (_res, status) => assert.equal(status, 200), () => true);
  assert.equal(term.meta.queuedChat.length, 0);
  assert.equal(submits, 2);
  const changedFolder = await post('d'.repeat(32));
  assert.equal(changedFolder.result.state, 'queued');
  busy = false;
  term.cwd = path.join(cwd, 'other');
  await drainQueuedChat();
  assert.equal(term.meta.queuedChat[0].state, 'not-sent');
  assert.equal(submits, 2);
});
