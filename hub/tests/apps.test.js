'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { URL } = require('node:url');

const createApps = require('../apps');
const createArtifacts = require('../artifacts');
const { createScheduleEngine } = require('../schedules');
const { createScheduleRoutes } = require('../routes-schedules');
const { setTimeout: delay } = require('node:timers/promises');

function makeHarness(overrides = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ach-apps-test-'));
  const appDir = path.join(tmp, 'sample-app');
  const viewDir = path.join(appDir, 'views');
  const dataDir = path.join(appDir, 'data');
  fs.mkdirSync(viewDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(viewDir, 'report.html'), '<h1>Hello App</h1>', 'utf8');
  fs.writeFileSync(
    path.join(dataDir, '2026-11-26.json'),
    JSON.stringify({ items: [{ title: 'Alpha Agent' }, { title: 'Beta Tool' }] }),
    'utf8'
  );

  const sentMessages = [];
  const artifactsDir = path.join(tmp, 'artifacts');
  fs.mkdirSync(artifactsDir);
  const artifactsMod = createArtifacts({ dir: artifactsDir });
  const pinned = (sid) => JSON.parse(fs.readFileSync(path.join(artifactsDir, 'artifacts-store.json'), 'utf8'))[sid].pinned.map((f) => f.path);
  const terms = new Map([
    ['1', { id: '1', cwd: appDir, exited: null, sessionId: 'sess-1', title: 'test-term', agent: 'agy' }],
  ]);
  const live = [{ sessionId: 'sess-1', status: 'idle', cwd: appDir }];

  const mod = createApps({
    dataFile: path.join(tmp, 'apps.json'),
    runsFile: path.join(tmp, 'app-runs.json'),
    secretsDir: path.join(tmp, 'secrets'),
    terms,
    liveSessions: () => live,
    sendTerminalPrompt: async (t, text) => { sentMessages.push({ termId: t.id, text }); },
    artifactsMod,
    ...overrides,
  });

  async function call(method, reqPath, bodyObj = null) {
    const url = new URL(`http://127.0.0.1${reqPath}`);
    let status = 0;
    let payload = null;
    const headers = {};
    const res = {
      writeHead(code, h) { status = code; Object.assign(headers, h || {}); },
      end(chunk) {
        if (chunk === undefined) return;
        const s = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
        try { payload = JSON.parse(s); } catch { payload = s; }
      },
    };
    const send = (code, obj) => { status = code; payload = obj; return true; };
    const req = { method, url: reqPath, headers: {} };
    const handled = await mod.handle(url.pathname, url, req, async () => bodyObj || {}, send, res);
    return { handled, status, payload, headers };
  }

  return { tmp, appDir, viewDir, dataDir, mod, call, live, sentMessages, pinned, terms };
}

test('GitHub source discovers tagged repositories and installs the reviewed release without running it', async (t) => {
  const repo = 'owner/report-tool';
  const download = 'https://github.com/' + repo + '/releases/download/v1/report-tool.zip';
  let zip, digest;
  const h = makeHarness({ storeFetch: async (input) => {
    const url = String(input);
    if (url.includes('raw.githubusercontent.com')) return Response.json({ apps: [{ repo: 'team/tools', name: 'Shared app' }] });
    if (url.endsWith('page=1')) return Response.json([
      { full_name: 'owner/unrelated', topics: ['different-topic'] },
    ], { headers: { link: '<https://api.github.com/next>; rel="next"' } });
    if (url.endsWith('page=2')) return Response.json([
      { full_name: repo, name: 'Report tool', topics: ['agent-cli-hub-app'] },
    ]);
    if (url.endsWith('/releases/latest')) return Response.json({
      tag_name: 'v1', assets: [{ name: 'report-tool.zip', digest, size: zip.length, browser_download_url: download, state: 'uploaded' }],
    });
    assert.equal(url, download);
    return new Response(zip);
  } });
  t.after(() => {
    const target = fs.realpathSync(h.tmp);
    if (path.dirname(target) === fs.realpathSync(os.tmpdir()) && path.basename(target).startsWith('ach-apps-test-')) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });
  fs.writeFileSync(path.join(h.appDir, 'app.json'), JSON.stringify({
    id: 'report-tool', name: 'Report tool', cwd: 'from-author-machine', env: { SAMPLE: 'ignored' },
    secretRefs: ['sample'], schedule: { enabled: true }, actions: [{ cmd: 'example-command' }],
    settings: [{ key: 'SUMMARY_CLI', type: 'select', default: 'codex', required: true,
      options: [{ value: 'codex', label: 'Codex' }, { value: 'agy', label: 'Antigravity' }] }],
  }));
  const zipPath = path.join(h.tmp, 'app.zip');
  execFileSync(process.env.CCD_PYTHON || 'python', ['-m', 'zipfile', '-c', zipPath, h.appDir], { windowsHide: true });
  zip = fs.readFileSync(zipPath);
  digest = 'sha256:' + createHash('sha256').update(zip).digest('hex');

  assert.equal((await h.call('POST', '/api/apps-store/source', { source: 'https://github.com/Owner' })).status, 200);
  const store = (await h.call('GET', '/api/apps-store')).payload;
  assert.deepEqual(store.entries.map(item => item.repo), ['team/tools', repo]);
  const preview = (await h.call('POST', '/api/apps-store/package', { key: repo })).payload.package;
  assert.equal(preview.actions[0].cmd, 'example-command');
  assert.deepEqual(preview.settings[0].options.map(option => option.value), ['codex', 'agy']);
  assert.deepEqual(h.mod.loadStore().apps, []);
  assert.equal((await h.call('POST', '/api/apps-store/package', { key: repo, digest: 'sha256:' + '0'.repeat(64) })).status, 400);
  assert.equal((await h.call('POST', '/api/apps-store/package', { key: repo, digest: preview.digest })).status, 200);
  const [app] = h.mod.loadStore().apps;
  assert.equal(app.storeSource.version, 'v1');
  assert.equal(app.schedule.enabled, false);
  assert.deepEqual(app.secretRefs, []);
  assert.deepEqual(app.env, { SUMMARY_CLI: 'codex' });
  assert.equal((await h.call('PUT', `/api/apps/${app.id}`, { settingValues: { SUMMARY_CLI: 'unknown' } })).status, 400);
  const saved = await h.call('PUT', `/api/apps/${app.id}`, { settingValues: { SUMMARY_CLI: 'agy' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.payload.app.env.SUMMARY_CLI, 'agy');
  assert.equal((await h.call('GET', `/api/apps/${app.id}/runs`)).payload.runs.length, 0);
  assert.equal((await h.call('DELETE', '/api/apps-store/source', { source: 'owner' })).status, 200);
  assert.equal(h.mod.loadStore().apps.length, 1);
});

test('daily app schedule runs the selected command once and keeps app and schedule history', async t => {
  const selected = [];
  const h = makeHarness({
    listCliAccounts: cli => [{ id: cli + '-test' }],
    resolveCliAccount: async (cli, id) => {
      selected.push([cli, id]);
      return { TEST_APP_ACCOUNT: id };
    },
  });
  t.after(() => {
    h.mod.stop();
    const target = fs.realpathSync(h.tmp);
    assert.equal(path.dirname(target), fs.realpathSync(os.tmpdir()));
    fs.rmSync(target, { recursive: true, force: true });
  });
  const nodeCommand = `"${process.execPath}" -e "require('fs').writeFileSync('views/scheduled.html', '<h1>Scheduled result</h1>'); console.log(process.env.APP_PARAM_MODE, process.env.TEST_APP_ACCOUNT)"`;
  assert.equal((await h.call('POST', '/api/apps', {
    id: 'daily-app', name: 'Daily app', cwd: h.appDir,
    outputs: { viewDir: 'views', viewGlob: '*.html' },
    settings: [
      { key: 'TEST_CLI', type: 'select', default: 'codex', options: [{ value: 'codex' }, { value: 'agy' }] },
      { key: 'TEST_ACCOUNT', type: 'cli-account', cliSetting: 'TEST_CLI' },
    ],
    actions: [
      { id: 'collect', cmd: nodeCommand, accountSetting: 'TEST_ACCOUNT', params: [{ key: 'mode', default: 'scheduled' }] },
      { id: 'manual', kind: 'agent', prompt: 'Interactive only' },
      { id: 'input', cmd: nodeCommand, params: [{ key: 'mode' }] },
    ],
  })).status, 200);
  const configure = (cli, account) => h.call('PUT', '/api/apps/daily-app', {
    settingValues: { TEST_CLI: cli, TEST_ACCOUNT: account },
  });
  assert.equal((await configure('codex', 'agy-test')).status, 400);
  assert.equal((await configure('codex', 'codex-test')).status, 200);
  assert.deepEqual(h.mod.scheduleApps().map(app => app.actions.map(action => action.id)), [['collect']]);
  let now = Date.parse('2026-01-01T23:59:00Z');
  const engine = createScheduleEngine({
    file: path.join(h.tmp, 'schedules.json'), clock: { now: () => now },
    resolveTarget: h.mod.scheduleAction, appRunner: h.mod.appScheduleRunner, onError: assert.fail,
  });
  const trigger = { kind: 'cron', expression: '0 9 * * *', timeZone: 'Asia/Seoul' };
  const input = { name: 'Daily collector', trigger, target: { appId: 'daily-app', actionId: 'collect' } };
  await assert.rejects(engine.create({ ...input, target: { ...input.target, actionId: 'manual' } }), { code: 'CAPABILITY_UNSUPPORTED' });
  await assert.rejects(engine.create({ ...input, target: { ...input.target, cwd: h.appDir } }), { code: 'INVALID_TARGET' });
  const { item } = await engine.create(input);
  const resumed = (await engine.resume(item.id, item.revision)).item;
  assert.equal(resumed.nextRunAt, '2026-01-02T00:00:00.000Z');
  await engine.tick();
  assert.equal(engine.snapshot().runs.length, 0);
  assert.equal((await configure('agy', 'agy-test')).status, 200);
  assert.deepEqual(selected, []);
  now += 60_000;
  for (let attempts = 0; attempts < 60; attempts++) {
    await engine.tick();
    if (engine.snapshot().runs[0]?.status === 'succeeded') break;
    await delay(30);
  }
  const [run] = engine.snapshot().runs;
  assert.equal(run.status, 'succeeded');
  assert.equal(run.targetSnapshot.actionId, 'collect');
  const history = (await h.call('GET', '/api/apps/daily-app/runs')).payload.runs;
  assert.equal(history.length, 1);
  assert.equal(history[0].runId, run.id);
  assert.equal(history[0].stdout.trim(), 'scheduled agy-test');
  assert.deepEqual(selected, [['agy', 'agy-test']]);
  const result = fs.realpathSync(path.join(h.viewDir, 'scheduled.html'));
  const archive = h.mod.scheduleOutputs([run]).get(run.id);
  assert.notEqual(archive, result);
  assert.deepEqual(fs.readFileSync(archive), fs.readFileSync(result));
  const { appOutput, ...legacyRun } = run;
  assert.equal(appOutput.path, result);
  assert.equal(h.mod.scheduleOutputs([legacyRun]).get(run.id), result);
  const routes = createScheduleRoutes(() => engine, {}, assert.fail, h.mod.scheduleOutputs);
  const request = async (suffix, authorized = true, local = true) => {
    const url = new URL('http://localhost/api/schedules/' + item.id + suffix);
    const req = { method: 'GET', url: url.pathname, headers: { host: local ? 'localhost:7777' : 'remote:7777' },
      socket: { remoteAddress: '127.0.0.1', localPort: 7777 } };
    let status, payload;
    const res = { setHeader() {}, writeHead(code) { status = code; }, end(value) { payload = value; } };
    await routes(url.pathname, url, req, res, (_, code, value) => { status = code; payload = value; }, () => authorized);
    return { status, payload };
  };
  assert.equal((await request('/runs')).payload.items[0].hasAppOutput, true);
  assert.equal((await request('/runs', true, false)).payload.items[0].hasAppOutput, undefined);
  const resultRoute = '/runs/' + run.id + '/result';
  assert.equal((await request(resultRoute, false)).status, 401);
  assert.equal((await request(resultRoute, true, false)).status, 403);
  assert.match((await request(resultRoute)).payload.toString('utf8'), /Scheduled result/);
  fs.writeFileSync(result, '<h1>A subsequent run produced a different file</h1>');
  assert.equal(h.mod.scheduleOutputs([legacyRun]).has(run.id), false);
  assert.equal(h.mod.scheduleOutputs([run]).get(run.id), archive);
  assert.match((await request(resultRoute)).payload.toString('utf8'), /Scheduled result/);
  fs.writeFileSync(archive, 'tampered');
  assert.equal((await request(resultRoute)).status, 404);
});

test('apps CRUD, validation, and folder import', async () => {
  const h = makeHarness();
  try {
    // invalid cwd rejected
    const bad = await h.call('POST', '/api/apps', { id: 'bad-app', name: 'Bad', type: 'report', cwd: path.join(h.tmp, 'missing') });
    assert.equal(bad.status, 400);

    // valid create
    const ok = await h.call('POST', '/api/apps', {
      id: 'demo-app',
      name: 'Demo App',
      usage: '  Run the app\nOpen the report  ',
      purpose: 'Summarize AI news',
      type: 'report',
      cwd: h.appDir,
      outputs: { viewDir: 'views', viewGlob: '*.html', dataDir: 'data', dataGlob: '*.json' },
      actions: [{ id: 'echo', label: 'Echo', kind: 'command', cmd: 'node -e "console.log(process.env.APP_PARAM_TAG)"', params: [{ key: 'tag', default: 'hi' }] }],
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.payload.app.id, 'demo-app');
    assert.equal(ok.payload.app.counts.views, 1);
    assert.equal(ok.payload.app.counts.data, 1);
    assert.equal(ok.payload.app.usage, 'Run the app\nOpen the report');

    // duplicate rejected
    const dup = await h.call('POST', '/api/apps', { id: 'demo-app', name: 'Dup', type: 'report', cwd: h.appDir });
    assert.equal(dup.status, 409);

    // update
    const upd = await h.call('PUT', '/api/apps/demo-app', { name: 'Demo Updated', type: 'report', cwd: h.appDir, usage: '' });
    assert.equal(upd.status, 200);
    assert.equal(upd.payload.app.name, 'Demo Updated');
    assert.equal(upd.payload.app.usage, '');
    assert.equal(upd.payload.app.purpose, 'Summarize AI news');

    // import from app.json
    const impDir = path.join(h.tmp, 'import-app');
    fs.mkdirSync(impDir, { recursive: true });
    fs.writeFileSync(path.join(impDir, 'app.json'), JSON.stringify({ id: 'imp-app', name: 'Imported', type: 'command', actions: [] }), 'utf8');
    const imp = await h.call('POST', '/api/apps/import', { dir: impDir });
    assert.equal(imp.status, 200);
    assert.equal(imp.payload.app.id, 'imp-app');
    assert.equal(imp.payload.app.usage, '');
    assert.equal(imp.payload.app.purpose, '');
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true });
  }
});

test('a pinned live session takes priority over a different terminal in the app folder', async () => {
  const h = makeHarness();
  try {
    const app = await h.call('POST', '/api/apps', {
      id: 'pinned-app',
      name: 'Pinned App',
      type: 'report',
      cwd: h.appDir,
      session: { pinnedSessionId: 'pinned-live' },
    });
    assert.equal(app.payload.app.linkedSession.term, null);
    h.live.push({ sessionId: 'pinned-live', cwd: h.appDir, status: 'idle' });
    const opened = await h.call('POST', '/api/apps/pinned-app/session/open');
    assert.deepEqual(opened.payload, { ok: true, sessionId: 'pinned-live', existing: true });
    const linked = await h.call('GET', '/api/apps/pinned-app');
    assert.equal(linked.payload.app.linkedSession.actionTermId, null);
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true });
  }
});

test('opening an app session waits for the PTY and retries a failed launch without reusing it', async t => {
  const specs = [];
  let finishSpawn;
  const h = makeHarness({
    codexLaunch: args => ({ cmd: 'codex-test.exe', args }),
    createTerm: spec => {
      specs.push(spec);
      const id = String(specs.length + 10);
      const term = { id, agent: spec.agent, exited: null, meta: { appId: spec.appId },
        spawnResult: new Promise(resolve => { finishSpawn = resolve; }) };
      h.terms.set(id, term);
      return term;
    },
  });
  t.after(() => {
    h.mod.stop();
    const target = fs.realpathSync(h.tmp);
    if (path.dirname(target) === fs.realpathSync(os.tmpdir()) && path.basename(target).startsWith('ach-apps-test-')) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });
  await h.call('POST', '/api/apps', {
    id: 'launch-app', name: 'Launch App', cwd: h.appDir,
    session: { preferredAgent: 'codex', autoMatchCwd: false },
  });
  const open = () => h.call('POST', '/api/apps/launch-app/session/open');
  let returned = false;
  const first = open().then(result => { returned = true; return result; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(returned, false);
  finishSpawn({ error: 'Fixture PTY refused the launch' });
  assert.equal((await first).status, 502);
  const retry = open();
  const simultaneous = open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(specs.length, 2);
  assert.equal(specs[1].cmd, 'codex-test.exe');
  assert.equal(specs[1].appId, 'launch-app');
  finishSpawn({ pid: 123 });
  assert.equal((await retry).payload.term.id, '12');
  assert.equal((await simultaneous).payload.term.id, '12');
  assert.equal((await open()).payload.existing, true);
});

test('action run, run lock, cancellation, and logs', async () => {
  const h = makeHarness();
  try {
    fs.writeFileSync(path.join(h.appDir, 'runner.cjs'), `
      require('node:fs').writeFileSync('views/latest.html', '<h1>Latest report</h1>');
      console.log('hello-' + process.env.APP_PARAM_WHO);
    `);
    await h.call('POST', '/api/apps', {
      id: 'runner',
      name: 'Runner',
      type: 'command',
      cwd: h.appDir,
      outputs: { viewDir: 'views' },
      actions: [
        { id: 'fast', label: 'Fast', kind: 'command', cmd: 'node runner.cjs', params: [{ key: 'who', default: 'world' }] },
        { id: 'slow', label: 'Slow', kind: 'command', cmd: 'node -e "setTimeout(() => {}, 10000)"' },
      ],
    });

    const r1 = await h.call('POST', '/api/apps/runner/run', { actionId: 'fast', params: { who: 'hub' } });
    assert.equal(r1.status, 200);
    let logs;
    for (let attempt = 0; attempt < 30; attempt++) {
      logs = await h.call('GET', '/api/apps/runner/runs');
      if (logs.payload.runs[0].status !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(logs.payload.runs[0].status, 'ok');
    assert.match(logs.payload.runs[0].stdout, /hello-hub/);
    assert.equal(logs.payload.runs[0].outputView, 'latest.html');
    assert.deepEqual(logs.payload.runs[0].pinnedArtifacts, [path.join(h.viewDir, 'latest.html')]);
    assert.deepEqual(h.pinned('sess-1'), [path.join(h.viewDir, 'latest.html')]);

    // slow run + lock + cancel
    const s1 = await h.call('POST', '/api/apps/runner/run', { actionId: 'slow' });
    assert.equal(s1.status, 200);
    const removeActive = await h.call('DELETE', `/api/apps/runner/runs/${s1.payload.run.runId}`);
    assert.equal(removeActive.status, 409);
    const removeFinished = await h.call('DELETE', `/api/apps/runner/runs/${r1.payload.run.runId}`);
    assert.equal(removeFinished.status, 200);
    assert.equal(fs.existsSync(path.join(h.viewDir, 'latest.html')), true);
    const history = await h.call('GET', '/api/apps/runner/runs');
    assert.deepEqual(history.payload.runs.map((run) => run.runId), [s1.payload.run.runId]);
    const locked = await h.call('POST', '/api/apps/runner/run', { actionId: 'fast' });
    assert.equal(locked.status, 409);

    const can = await h.call('POST', '/api/apps/runner/cancel');
    assert.equal(can.status, 200);
    assert.equal(can.payload.wasRunning, true);
    for (let attempt = 0; attempt < 30; attempt++) {
      const status = await h.call('GET', '/api/apps/runner/runs');
      if (!status.payload.running) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 });
  }
});

test('agent actions require a connected agent terminal and report prompt delivery', async () => {
  const h = makeHarness();
  try {
    const t = h.terms.get('1');
    t.agent = null;
    const created = await h.call('POST', '/api/apps', {
      id: 'summary', name: 'Summary', cwd: h.appDir,
      actions: [{ id: 'run', kind: 'agent', prompt: 'Summarize app data' }],
    });
    assert.equal(created.payload.app.linkedSession.actionTermId, null);
    const unavailable = await h.call('POST', '/api/apps/summary/run');
    assert.equal(unavailable.payload.run.status, 'error');
    assert.equal(h.sentMessages.length, 0);

    t.agent = 'agy';
    const sent = await h.call('POST', '/api/apps/summary/run');
    assert.equal(sent.payload.run.status, 'ok');
    assert.deepEqual(h.sentMessages, [{ termId: '1', text: 'Summarize app data' }]);
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true });
  }
});

test('data query, path traversal guard, data delete, app delete, and send-to-chat', async () => {
  const h = makeHarness();
  try {
    await h.call('POST', '/api/apps', {
      id: 'data-app',
      name: 'Data App',
      type: 'report',
      cwd: h.appDir,
      outputs: { viewDir: 'views', viewGlob: '*.html', dataDir: 'data', dataGlob: '*.json' },
      actions: [],
    });

    // query with keyword filter
    const q = await h.call('GET', '/api/apps/data-app/data?file=latest&q=alpha');
    assert.equal(q.status, 200);
    assert.equal(q.payload.data.items.length, 1);
    assert.equal(q.payload.data.items[0].title, 'Alpha Agent');

    // path traversal blocked
    const travData = await h.call('GET', '/api/apps/data-app/data?file=../../secret.json');
    assert.equal(travData.status, 403);
    const travView = await h.call('GET', '/api/apps/data-app/view?file=../../secret.html');
    assert.equal(travView.status, 403);

    // send to chat + auto pin artifact
    const chat = await h.call('POST', '/api/apps/data-app/send-to-chat', { file: 'report.html', prompt: '요약해줘' });
    assert.equal(chat.status, 200);
    assert.equal(chat.payload.delivered, true);
    assert.equal(h.sentMessages.length, 1);
    assert.deepEqual(h.pinned('sess-1'), [path.join(h.viewDir, 'report.html')]);

    // delete single data file
    const delFile = await h.call('DELETE', '/api/apps/data-app/data?file=2026-11-26.json');
    assert.equal(delFile.status, 200);
    assert.deepEqual(delFile.payload.deleted, ['2026-11-26.json']);

    // delete app with purgeOutputs=true removes remaining view file but keeps cwd
    const delApp = await h.call('DELETE', '/api/apps/data-app?purgeOutputs=true');
    assert.equal(delApp.status, 200);
    assert.deepEqual(delApp.payload.removedFiles, ['report.html']);
    assert.equal(fs.existsSync(h.appDir), true);
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true });
  }
});

test('tracked app export saves zip with progress, excludes secrets, and serves view link bridge', async () => {
  const h = makeHarness();
  try {
    fs.writeFileSync(path.join(h.appDir, '.env'), 'SECRET=123\n', 'utf8');
    fs.mkdirSync(path.join(h.appDir, '.venv'), { recursive: true });
    fs.writeFileSync(path.join(h.appDir, '.venv', 'ignore.txt'), 'skip', 'utf8');
    fs.mkdirSync(path.join(h.appDir, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(h.appDir, 'reports', 'old.md'), '# old report\n', 'utf8');
    fs.mkdirSync(path.join(h.appDir, '산출물'), { recursive: true });
    fs.writeFileSync(path.join(h.appDir, '산출물', 'out.html'), '<p>out</p>', 'utf8');
    fs.writeFileSync(path.join(h.appDir, 'main.py'), 'print("ok")\n', 'utf8');

    const created = await h.call('POST', '/api/apps', {
      id: 'export-app',
      name: 'Export App',
      type: 'report',
      cwd: h.appDir,
      outputs: { viewDir: 'views', viewGlob: '*.html', dataDir: 'data', dataGlob: '*.json' },
      actions: [],
    });
    assert.equal(created.status, 200);

    // View endpoint sets allow-popups-to-escape-sandbox CSP and injects link bridge
    const viewRes = await h.call('GET', '/api/apps/export-app/view/report.html');
    assert.equal(viewRes.status, 200);
    assert.match(viewRes.headers['content-security-policy'] || '', /allow-popups-to-escape-sandbox/);
    assert.match(String(viewRes.payload || ''), /data-hub-link-bridge/);

    // Export info returns default dir and filename
    const info = await h.call('GET', '/api/apps/export-app/export-info');
    assert.equal(info.status, 200);
    assert.equal(info.payload.hasOutputs, true);
    assert.match(info.payload.fileName, /^export-app-share-\d{8}-\d{4}\.zip$/);

    // Tracked async export defaults to excluding outputs/reports/data
    const destDir = path.join(h.tmp, 'out-zips');
    const started = await h.call('POST', '/api/apps/export-app/export', { destDir });
    assert.equal(started.status, 200);
    assert.ok(started.payload.job?.jobId);

    let job = started.payload.job;
    for (let i = 0; i < 80 && job.status === 'running'; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const st = await h.call('GET', `/api/apps/export-app/export-status?jobId=${encodeURIComponent(job.jobId)}`);
      assert.equal(st.status, 200);
      job = st.payload.job;
    }
    assert.equal(job.status, 'ok', job.error || 'export should succeed');
    assert.equal(job.percent, 100);
    assert.equal(job.includeOutputs, false);
    // Only main.py + app.json + SHARE_README.md (views/data/reports/산출물/.env/.venv all excluded)
    assert.equal(job.filesTotal, 3);
    assert.ok(job.bytes > 100);
    assert.equal(job.outputDir, path.resolve(destDir));
    assert.equal(fs.existsSync(job.outputPath), true);
    const sig = fs.readFileSync(job.outputPath).subarray(0, 4);
    assert.deepEqual([...sig], [0x50, 0x4b, 0x03, 0x04]);

    // Download endpoint streams the created ZIP
    const dl = await new Promise((resolve) => {
      const url = new URL(`http://127.0.0.1/api/apps/export-app/export-download?jobId=${encodeURIComponent(job.jobId)}`);
      const chunks = [];
      let status = 0;
      const headers = {};
      const res = {
        writeHead(code, hdrs) { status = code; Object.assign(headers, hdrs || {}); },
        on() { return this; },
        once() { return this; },
        emit() { return true; },
        write(c) { chunks.push(Buffer.from(c)); return true; },
        end(c) { if (c) chunks.push(Buffer.from(c)); resolve({ status, headers, buf: Buffer.concat(chunks) }); },
      };
      h.mod.handle(url.pathname, url, { method: 'GET', url: url.pathname + url.search, headers: {} }, async () => ({}), (code, obj) => resolve({ status: code, obj }), res);
    });
    assert.equal(dl.status, 200);
    assert.equal(dl.headers['content-type'], 'application/zip');
    assert.equal(dl.buf.length, job.bytes);
  } finally {
    h.mod.stop();
    fs.rmSync(h.tmp, { recursive: true, force: true });
  }
});

test('local registry: settings, hub plugin, update and uninstall', async (t) => {
  const pluginsDir = path.join(os.tmpdir(), `ach-plugins-${process.pid}-${Date.now()}`);
  const h = makeHarness({ pluginsDir, storeFetch: async () => { throw new Error('offline'); } });
  t.after(() => { h.mod.stop(); fs.rmSync(h.tmp, { recursive: true, force: true }); fs.rmSync(pluginsDir, { recursive: true, force: true }); });
  // an app repo with settings and a hub plugin, listed by a registry catalog file
  const repo = path.join(h.tmp, 'src', 'demo-app');
  fs.mkdirSync(path.join(repo, 'plugin'), { recursive: true });
  const manifest = {
    id: 'demo-app', name: 'Demo', description: 'demo', type: 'url', entryUrl: 'http://127.0.0.1:{{PORT}}/',
    hubPlugin: 'plugin', keepOnUpdate: ['keep'], store: { tagline: 'A demo', category: '생산성·관리', icon: 'icon.svg' },
    settings: [{ key: 'PORT', label: 'Port', type: 'number', default: '8123' }, { key: 'DATA_DIR', label: 'Data', type: 'path', required: true }],
    actions: [{ id: 'start', label: 'Start', cmd: 'echo start' }],
  };
  fs.writeFileSync(path.join(repo, 'app.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(repo, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(repo, 'plugin', 'plugin.json'), JSON.stringify({ id: 'demo-plugin', apiVersion: 1, provides: { thing: '${DATA_DIR}' } }));
  const catalog = path.join(h.tmp, 'catalog.json');
  fs.writeFileSync(catalog, JSON.stringify({ registry: { submitUrl: 'https://github.com/o/r/issues/new' }, apps: [
    { repo: repo, featured: true }, { repo: 'https://github.com/o/hidden', draft: true },
  ] }));

  assert.equal((await h.call('POST', '/api/apps-store/source', { source: catalog })).status, 200);
  const store = (await h.call('GET', '/api/apps-store')).payload;
  assert.deepEqual(store.entries.map((e) => e.name), ['Demo']);
  assert.deepEqual(store.submitUrls, ['https://github.com/o/r/issues/new']);
  const entry = store.entries[0];
  assert.equal(entry.category, '생산성·관리');
  assert.match(entry.icon, /^\/api\/apps-store\/asset\?/);

  const preview = (await h.call('POST', '/api/apps-store/package', { key: entry.key })).payload.package;
  assert.equal(preview.hubPlugin, 'demo-plugin');
  assert.deepEqual(preview.installs.ports, [{ label: 'Port', value: '8123' }]);
  // a required setting must be given
  assert.equal((await h.call('POST', '/api/apps-store/package', { key: entry.key, digest: preview.digest, settings: {} })).status, 400);
  const dataDir = path.join(h.tmp, 'data-x');
  // a store plugin must declare a plugin API version this hub supports
  for (const bad of [{ id: 'demo-plugin' }, { id: 'demo-plugin', apiVersion: 99 }]) {
    fs.writeFileSync(path.join(repo, 'plugin', 'plugin.json'), JSON.stringify(bad));
    const p = (await h.call('POST', '/api/apps-store/package', { key: entry.key })).payload.package;
    const r = await h.call('POST', '/api/apps-store/package', { key: entry.key, digest: p.digest, settings: { DATA_DIR: dataDir } });
    assert.equal(r.status, 400);
    assert.match(r.payload.error, /apiVersion|API v99/);
  }
  fs.writeFileSync(path.join(repo, 'plugin', 'plugin.json'), JSON.stringify({ id: 'demo-plugin', apiVersion: 1, provides: { thing: '${DATA_DIR}' } }));
  assert.equal(h.mod.loadStore().apps.length, 0);
  const inst = await h.call('POST', '/api/apps-store/package', { key: entry.key, digest: preview.digest, settings: { DATA_DIR: dataDir, PORT: '9001' } });
  assert.equal(inst.status, 200);
  assert.equal(inst.payload.package.restartRequired, true);
  const [app] = h.mod.loadStore().apps;
  assert.deepEqual(app.env, { PORT: '9001', DATA_DIR: dataDir });
  assert.equal(h.mod.enrichApp(app).viewUrl, 'http://127.0.0.1:9001/');
  const pdir = path.join(pluginsDir, 'demo-plugin');
  assert.equal(JSON.parse(fs.readFileSync(path.join(pdir, 'settings.json'), 'utf8')).DATA_DIR, dataDir);

  // settings change rewrites the plugin's settings; an update keeps them
  await h.call('PUT', `/api/apps/${app.id}`, { settingValues: { DATA_DIR: dataDir, PORT: '9002' } });
  assert.equal(JSON.parse(fs.readFileSync(path.join(pdir, 'settings.json'), 'utf8')).PORT, '9002');
  fs.mkdirSync(path.join(app.cwd, 'keep'));
  fs.writeFileSync(path.join(app.cwd, 'keep', 'state.txt'), 'kept');
  fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), '## 1.1\n- better\n');
  fs.writeFileSync(path.join(repo, 'app.json'), JSON.stringify({ ...manifest, entryUrl: 'http://127.0.0.1:{{HTTP_PORT}}/', renamedSettings: { PORT: 'HTTP_PORT' },
    settings: [{ key: 'HTTP_PORT', label: 'Port', type: 'number', default: '8123' }, manifest.settings[1]] }));
  const next = (await h.call('POST', '/api/apps-store/package', { key: entry.key })).payload.package;
  assert.notEqual(next.digest, preview.digest);
  assert.equal(next.installedDigest, preview.digest);
  assert.equal(next.whatsNew.title, '1.1');
  assert.equal((await h.call('POST', '/api/apps-store/package', { key: entry.key, digest: next.digest, update: true })).status, 200);
  const apps = h.mod.loadStore().apps;
  assert.equal(apps.length, 1);
  assert.equal(apps[0].env.HTTP_PORT, '9002');   // renamedSettings carried the value over
  assert.equal(apps[0].env.PORT, undefined);
  assert.notEqual(apps[0].cwd, app.cwd);
  assert.equal(fs.existsSync(app.cwd), false);
  assert.equal(fs.readFileSync(path.join(apps[0].cwd, 'keep', 'state.txt'), 'utf8'), 'kept');

  // uninstall removes the plugin and the package folder
  const del = await h.call('DELETE', `/api/apps/${apps[0].id}`);
  assert.equal(del.payload.removedPlugin, 'demo-plugin');
  assert.equal(del.payload.removedPackage, true);
  assert.equal(fs.existsSync(pdir), false);
  assert.equal(fs.existsSync(apps[0].cwd), false);
});

test('private registry entry: release and asset fetched with the user token, redirect target without it', async (t) => {
  const repo = 'owner/private-app';
  let zip, digest;
  const seen = [];
  process.env.CCD_GITHUB_TOKEN = 'tok-123';
  const h = makeHarness({ storeFetch: async (input, opts = {}) => {
    const url = String(input);
    seen.push({ url, auth: opts.headers?.Authorization || '' });
    if (url.includes('raw.githubusercontent.com')) return Response.json({ apps: [] });
    if (url.endsWith('/releases/latest')) return Response.json({ tag_name: 'v2', assets: [{ name: 'private-app.zip', digest, size: zip.length, state: 'uploaded',
      url: `https://api.github.com/repos/${repo}/releases/assets/7`, browser_download_url: `https://github.com/${repo}/releases/download/v2/private-app.zip` }] });
    if (url === `https://api.github.com/repos/${repo}/releases/assets/7`) return new Response(null, { status: 302, headers: { location: 'https://objects.githubusercontent.com/x/private-app.zip' } });
    if (url.startsWith('https://objects.githubusercontent.com/')) return new Response(zip);
    return new Response('nope', { status: 404 });
  } });
  t.after(() => { delete process.env.CCD_GITHUB_TOKEN; h.mod.stop(); fs.rmSync(h.tmp, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(h.appDir, 'app.json'), JSON.stringify({ id: 'private-app', name: 'Private', type: 'command', actions: [{ cmd: 'echo hi' }] }));
  const zipPath = path.join(h.tmp, 'p.zip');
  execFileSync(process.env.CCD_PYTHON || 'python', ['-m', 'zipfile', '-c', zipPath, h.appDir], { windowsHide: true });
  zip = fs.readFileSync(zipPath);
  digest = 'sha256:' + createHash('sha256').update(zip).digest('hex');
  const cat = path.join(h.tmp, 'private-catalog.json');
  fs.writeFileSync(cat, JSON.stringify({ apps: [{ repo: `https://github.com/${repo}`, asset: 'private-app.zip', private: true, name: 'Private' }] }));
  assert.equal((await h.call('POST', '/api/apps-store/source', { source: cat })).status, 200);
  const entry = (await h.call('GET', '/api/apps-store')).payload.entries.find((e) => e.repo === repo);
  assert.equal(entry.private, true);
  const preview = (await h.call('POST', '/api/apps-store/package', { key: entry.key })).payload.package;
  assert.equal(preview.version, 'v2');
  assert.equal((await h.call('POST', '/api/apps-store/package', { key: entry.key, digest: preview.digest })).status, 200);
  assert.ok(seen.some((s) => s.url.endsWith('/releases/latest') && s.auth === 'Bearer tok-123'));
  assert.ok(seen.some((s) => s.url.endsWith('/releases/assets/7') && s.auth === 'Bearer tok-123'));
  assert.ok(seen.filter((s) => s.url.startsWith('https://objects.githubusercontent.com/')).every((s) => !s.auth));
  assert.equal(h.mod.loadStore().apps.length, 1);
});

test('a store update keeps the old service through validation, restores it after failed startup, and switches one app entry', async t => {
  const http = require('node:http');
  const h = makeHarness({ storeFetch: async () => { throw new Error('offline'); } });
  async function freePort() {
    const server = http.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    return port;
  }
  const port = await freePort(), nextPort = await freePort();
  const events = path.join(h.tmp, 'events.txt');
  const keyForControl = require('node:crypto').randomUUID();
  const endpoint = number => `http://127.0.0.1:${number}`;
  t.after(async () => {
    for (const number of [port, nextPort]) {
      await fetch(endpoint(number) + '/stop', { headers: { 'x-test-control': keyForControl }, signal: AbortSignal.timeout(1500) }).catch(() => {});
    }
    h.mod.stop();
    await fs.promises.rm(h.tmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  });
  const repo = path.join(h.tmp, 'source', 'live-app');
  fs.mkdirSync(repo, { recursive: true });
  const catalog = path.join(h.tmp, 'runtime-catalog.json');
  fs.writeFileSync(catalog, JSON.stringify({ apps: [{ repo }] }));
  fs.writeFileSync(path.join(repo, 'control.js'), `
    const fs = require('node:fs');
    const { spawn } = require('node:child_process');
    const app = require('./app.json');
    const port = process.env.APP_PORT;
    if (process.argv[2] === 'stop') {
      fetch('http://127.0.0.1:' + port + '/stop', { headers: { 'x-test-control': ${JSON.stringify(keyForControl)} } })
        .then(r => { if (!r.ok) process.exitCode = 1; })
        .catch(() => { process.exitCode = 1; });
    } else if (app.version === '2.0.0') {
      console.error('Required runtime missing');
      process.exitCode = 7;
    } else {
      spawn(process.execPath, ['service.js'], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
    }
  `);
  fs.writeFileSync(path.join(repo, 'service.js'), `
    const { createServer } = require('node:http');
    const { appendFileSync } = require('node:fs');
    const { id, version } = require('./app.json');
    const log = text => appendFileSync(${JSON.stringify(events)}, text + '\\n');
    const server = createServer((req, res) => {
      if (req.url === '/stop' && req.headers['x-test-control'] === ${JSON.stringify(keyForControl)}) {
        log('stop ' + version);
        res.setHeader('connection', 'close');
        res.end('bye');
        server.close();
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ app: id, version }));
    }).listen(Number(process.env.APP_PORT), '127.0.0.1', () => log('start ' + version));
  `);
  function manifest(version) {
    fs.writeFileSync(path.join(repo, 'app.json'), JSON.stringify({
      id: 'live-app', name: 'Live app', type: 'url', version, entryUrl: 'http://127.0.0.1:{{APP_PORT}}/', healthPath: '/health',
      settings: [{ key: 'APP_PORT', type: 'number', default: String(port) }],
      actions: [{ id: 'start', cmd: 'node control.js start' }, { id: 'stop', cmd: 'node control.js stop' }],
    }));
  }
  manifest('1.0.0');
  assert.equal((await h.call('POST', '/api/apps-store/source', { source: catalog })).status, 200);
  const key = (await h.call('GET', '/api/apps-store')).payload.entries[0].key;
  const preview = async () => (await h.call('POST', '/api/apps-store/package', { key })).payload.package;
  const install = (digest, update, settings) => h.call('POST', '/api/apps-store/package', { key, digest, update, settings });
  const initial = await install((await preview()).digest, false);
  assert.equal(initial.status, 200, initial.payload.error);
  const app = h.mod.loadStore().apps[0];
  fs.mkdirSync(path.join(app.cwd, 'data'));
  fs.writeFileSync(path.join(app.cwd, 'data', 'settings.txt'), 'user-data');
  const inspect = async () => (await h.call('GET', `/api/apps/${app.id}/runtime`)).payload;
  const waitFor = async check => assert.equal(await require('../app-runtime').waitFor(check, Boolean, 6000), true);
  assert.equal((await inspect()).state, 'inactive');
  await h.call('POST', `/api/apps/${app.id}/run`, { actionId: 'start' });
  await waitFor(async () => (await inspect()).runningVersion === '1.0.0');
  await waitFor(async () => (await h.call('GET', `/api/apps/${app.id}/runs`)).payload.runs[0]?.status === 'ok');
  assert.equal((await install('sha256:' + '0'.repeat(64), true)).status, 400);
  assert.equal(fs.readFileSync(events, 'utf8'), 'start 1.0.0\n');

  manifest('2.0.0');
  if (process.platform === 'win32') {
    const setup = path.join(repo, 'setup.ps1');
    fs.writeFileSync(setup, 'Write-Output "fixture setup failed"\nexit 29\n');
    const invalidSetup = await install((await preview()).digest, true);
    assert.equal(invalidSetup.status, 400);
    assert.match(invalidSetup.payload.error, /fixture setup failed/);
    assert.equal((await inspect()).setup.status, 'error');
    assert.equal(fs.readFileSync(events, 'utf8'), 'start 1.0.0\n');
    fs.unlinkSync(setup);
  }
  const rejected = await install((await preview()).digest, true);
  assert.equal(rejected.status, 400);
  assert.match(rejected.payload.error, /Required runtime missing/);
  const restored = await inspect();
  assert.equal(restored.runningVersion, '1.0.0');
  assert.match(restored.update.stdout, /Previous version restored/);
  assert.equal(fs.readFileSync(path.join(app.cwd, 'data', 'settings.txt'), 'utf8'), 'user-data');

  manifest('3.0.0');
  const updated = await install((await preview()).digest, true, { APP_PORT: String(nextPort) });
  assert.equal(updated.status, 200, updated.payload.error);
  assert.equal((await inspect()).runningVersion, '3.0.0');
  const [current] = h.mod.loadStore().apps;
  assert.deepEqual([current.id, current.version, current.env.APP_PORT], [app.id, '3.0.0', String(nextPort)]);
  assert.equal(h.mod.loadStore().apps.length, 1);
  assert.equal(fs.readFileSync(path.join(current.cwd, 'data', 'settings.txt'), 'utf8'), 'user-data');
  assert.match(fs.readFileSync(events, 'utf8'), /start 3\.0\.0\nstop 1\.0\.0\n$/);
});
