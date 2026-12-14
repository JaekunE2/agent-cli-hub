'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDotsManager } = require('../dots');
const { createSystemRoutes } = require('../routes-system');

function makeSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-dots-test-'));
  const homeDir = path.join(root, 'home');
  const hubDir = path.join(root, 'hub');
  const localBin = path.join(homeDir, '.local', 'bin');
  fs.mkdirSync(localBin, { recursive: true });
  fs.mkdirSync(hubDir, { recursive: true });
  const mcpExe = path.join(localBin, process.platform === 'win32' ? 'chatgpt-dot-cli-mcp.exe' : 'chatgpt-dot-cli-mcp');
  fs.writeFileSync(mcpExe, 'stub', 'utf8');
  return { root, homeDir, hubDir, mcpExe };
}

test('Dots reads shared sessions and creates reusable artifacts without changing existing files', async () => {
  const sb = makeSandbox();
  try {
    const term = { id: '200', title: 'Codex', customTitle: '내부공유영상', cwd: sb.root, agent: 'codex', exited: null, meta: { spawnedAt: Date.now() } };
    const other = { ...term, id: '240', meta: { spawnedAt: Date.now() } };
    const terms = new Map([[term.id, term], [other.id, other]]);
    const index = { get: () => null, docs: new Map() };
    const outbound = [];
    const hub = {
      baseDir: sb.hubDir, config: {}, USAGE_DIR: sb.root, terms, index,
      termInfo: (value) => value, termSessionId: () => '',
      loadSessionGroups: () => ({ groups: [{ id: 'video', name: '영상' }, { id: 'other', name: '다른 작업' }],
        assignments: { 'term:200': 'video', 'term:240': 'other' } }),
      readTerm: () => ['fixture screen'],
      dots: { sendMessage: async ({ message }) => { outbound.push(message); return { ok: true }; } },
      artifacts: require('../artifacts')({ dir: sb.hubDir, index, terms, termSessionId: () => '' }),
    };
    const routes = createSystemRoutes(hub);
    async function call(route, data) {
      const p = '/api/dots/' + route;
      let response;
      await routes.handleSystemRoutes(p, new URL(p, 'http://localhost'), { method: 'POST', headers: {} },
        {}, async () => data, (_, status, body) => { response = { status, body }; }, () => true);
      return response;
    }
    assert.equal((await call('read-session', { query: '다른 세션' })).status, 404);
    assert.equal((await call('read-session', { termId: '200' })).status, 200);
    assert.equal((await call('dispatch', { query: '내부공유영상', requireExisting: true, context: '검사' })).status, 409);
    await call('artifact', { termId: '240', action: 'create', filename: '요약.md', content: '다른 보고서' });
    await call('sessions/mode', { mode: 'ask' });
    assert.equal((await call('read-session', { termId: '200' })).status, 403);
    await call('sessions/share', { term: 't:200' });
    assert.equal((await call('read-session', { query: '영상' })).body.screen, 'fixture screen');
    const artifact = (data) => call('artifact', { termId: '200', ...data });
    assert.equal((await artifact({ action: 'create', filename: '../outside.md', content: 'blocked' })).status, 400);
    assert.equal((await artifact({ action: 'create', filename: '요약.md', content: '보고서' })).status, 200);
    await artifact({ action: 'create', filename: '요약.md', content: '보고서' });
    const { body: { items } } = await artifact({ action: 'list' });
    assert.equal(items.filter(item => item.name === '요약.md').length, 1);
    assert.equal((await artifact({ action: 'read', id: items.find(item => item.name === '요약.md').id })).body.content, '보고서');
    assert.equal((await artifact({ action: 'read', id: '../outside.md' })).status, 404);
    const search = { action: 'search', groups: ['영상', '다른 작업'], name: '요약' };
    assert.deepEqual((await call('artifact', search)).body.items.map(item => item.target), ['t:200']);
    await call('sessions/share', { term: 't:240' });
    const found = (await call('artifact', search)).body.items;
    assert.deepEqual(found.map(item => item.target), ['t:200', 't:240']);
    const scoped = await call('artifact', { ...search, termId: 't:200' });
    assert.deepEqual(scoped.body.items.map(item => item.target), ['t:200']);
    assert.equal((await call('artifact', { action: 'read', termId: '240', id: found[1].id })).body.content, '다른 보고서');
    await call('send', { message: '첫 요청', includeGuide: true });
    await call('send', { message: '자유로운 대화' });
    await call('send', { message: 'fixture outcome', internal: true });
    assert.match(outbound[0], /hub-artifact/);
    assert.equal(outbound[1], '자유로운 대화');
    assert.equal(outbound[2], '[Hub 자동 작업 결과]\nfixture outcome');
    await call('sessions/share', { term: 't:200', on: false });
    term.recentText = () => { throw new Error('reference should fetch screen on demand'); };
    const ref = await call('handoff-session', { termId: '200', note: '현재 상태 확인', referenceOnly: true });
    assert.equal(ref.body.contextMode, 'reference');
    assert.equal(ref.body.relayingTo, '');
    assert.equal(outbound[3], '[Hub 참조 세션] t:200 · 내부공유영상\n현재 상태 확인');
    assert.equal((await call('read-session', { termId: '200' })).body.screen, 'fixture screen');
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('Dot work restores its own CLI turn and result without resending after Hub restarts', async () => {
  const sb = makeSandbox();
  try {
    const msgs = [{ role: 'assistant', text: '이전 작업 답변' }];
    const writes = [];
    let term = { id: '200', title: 'Codex', agent: 'codex', exited: null, status: 'idle', pid: 8200, startedAt: Date.now(),
      write: value => writes.push(value) };
    const doc = { sessionId: 'fixture-session', msgs };
    const hub = { baseDir: sb.hubDir, USAGE_DIR: sb.root, terms: new Map([[term.id, term]]),
      termInfo: t => t, termDocOf: () => doc, index: { get: id => id === doc.sessionId ? doc : null } };
    let routes = createSystemRoutes(hub);
    async function call(relative, data) {
      const url = new URL('/api/dots/' + relative, 'http://localhost');
      let response;
      await routes.handleSystemRoutes(url.pathname, url, { method: data ? 'POST' : 'GET', headers: {} },
        {}, async () => data, (_, status, body) => { response = body; }, () => true);
      return response;
    }
    const input = { termId: term.id, context: '테스트 실행', dispatchKey: 'dot-message/0' };
    const [first, retry] = await Promise.all([call('dispatch', input), call('dispatch', input)]);
    assert.equal(first.job.id, retry.job.id);
    assert.equal(writes.length, 1);
    async function current() { return (await call('jobs?ids=' + first.job.id)).jobs[0]; }
    assert.equal((await current()).state, 'queued');
    term.responseKind = 'approval';
    assert.equal((await current()).state, 'input');
    delete term.responseKind;
    msgs.push({ role: 'user', text: writes[0].trim() });
    term.status = 'busy';
    assert.equal((await current()).state, 'running');
    term = { ...term };
    hub.terms.set(term.id, term);
    routes = createSystemRoutes(hub);
    const recovered = (await call('jobs?key=' + encodeURIComponent(input.dispatchKey))).jobs[0];
    assert.equal(recovered.id, first.job.id);
    assert.equal(recovered.state, 'running');
    assert.equal((await call('dispatch', input)).job.id, first.job.id);
    assert.equal(writes.length, 1);
    msgs.push({ role: 'assistant', text: '이번 작업 답변' });
    assert.equal((await current()).state, 'running');
    term.status = 'idle';
    assert.equal((await current()).state, 'completed');
    hub.terms.set(term.id, { ...term, pid: 8300 });
    routes = createSystemRoutes(hub);
    assert.deepEqual(await current(), { id: first.job.id, termId: '', key: input.dispatchKey, title: 'Codex',
      sessionId: doc.sessionId, state: 'completed', summary: '이번 작업 답변' });
    const persisted = fs.readFileSync(path.join(sb.hubDir, 'data', 'dot-jobs.json'), 'utf8');
    assert.doesNotMatch(persisted, /테스트 실행|이번 작업 답변/);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('Dot work keeps an interrupted dispatch uncertain and recovers a matching PTY queue entry', async () => {
  const sb = makeSandbox();
  try {
    const { createDotJobs } = require('../dots-jobs');
    const term = { id: '201', exited: null, startedAt: Date.now(), pid: 8201, meta: {} };
    const hub = { baseDir: sb.hubDir, terms: new Map([[term.id, term]]), termInfo: t => t };
    let jobs = createDotJobs(hub);
    const key = 'dot-message/1';
    let marker;
    await assert.rejects(jobs.dispatch(key, (value, bind) => {
      marker = value;
      bind(term);
      throw new Error('response lost after possible send');
    }), /response lost/);
    jobs = createDotJobs(hub);
    const current = () => jobs.get(new Set(), () => true, new Set([key]))[0];
    assert.equal(current().state, 'uncertain');
    assert.equal(jobs.dispatch(key, () => assert.fail('resent')).body.job.id, current().id);
    term.meta.queuedChat = [{ id: 'queue-id', text: marker + '\n테스트' }];
    assert.equal(current().state, 'queued');
    term.meta.queuedChat = [];
    term.meta.queuedChatReceipt = { id: 'queue-id', state: 'skipped', preview: marker };
    assert.equal(current().state, 'skipped');
    assert.equal(createDotJobs(hub).get(new Set([current().id]), () => true)[0].state, 'skipped');
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('registerMcp preserves existing Claude, Codex, and Antigravity configs and prevents duplicate TOML sections', async () => {
  const sb = makeSandbox();
  try {
    // Seed existing configs
    fs.writeFileSync(path.join(sb.homeDir, '.claude.json'), JSON.stringify({
      userID: 'keep-me',
      mcpServers: { context7: { url: 'https://mcp.context7.com/mcp' } },
    }, null, 2));
    fs.mkdirSync(path.join(sb.homeDir, '.codex'), { recursive: true });
    fs.writeFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), [
      'model = "gpt-5"',
      '',
      '[mcp_servers.context7]',
      'url = "https://mcp.context7.com/mcp"',
      '',
    ].join('\n'));
    fs.mkdirSync(path.join(sb.homeDir, '.gemini', 'config'), { recursive: true });
    fs.writeFileSync(path.join(sb.homeDir, '.gemini', 'config', 'mcp_config.json'), JSON.stringify({
      mcpServers: { 'sequential-thinking': { command: 'npx' } },
    }, null, 2));

    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    const codexHomeA = path.join(sb.homeDir, '.codex-a');
    const codexHomeB = path.join(sb.homeDir, '.codex-b');

    const r1 = await mgr.registerMcp({ client: 'all', codexHome: codexHomeA });
    assert.equal(r1.ok, true);
    // Run a second time with a different CODEX_HOME to verify clean idempotent update (no duplicate TOML section)
    const r2 = await mgr.registerMcp({ client: 'all', codexHome: codexHomeB });
    assert.equal(r2.ok, true);

    // Claude preserved
    const claude = JSON.parse(fs.readFileSync(path.join(sb.homeDir, '.claude.json'), 'utf8'));
    assert.equal(claude.userID, 'keep-me');
    assert.ok(claude.mcpServers.context7);
    assert.equal(claude.mcpServers['chatgpt-dot'].env.CODEX_HOME, codexHomeB);
    assert.equal(fs.existsSync(path.join(sb.homeDir, '.claude.json.hub-bak')), true);

    // Codex TOML valid & single section
    const toml = fs.readFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), 'utf8');
    assert.equal((toml.match(/\[mcp_servers\.chatgpt-dot\]/g) || []).length, 1);
    assert.match(toml, /\[mcp_servers\.context7\]/);
    assert.ok(toml.includes(codexHomeB));
    assert.ok(!toml.includes(codexHomeA));

    // Antigravity preserved
    const agy = JSON.parse(fs.readFileSync(path.join(sb.homeDir, '.gemini', 'config', 'mcp_config.json'), 'utf8'));
    assert.ok(agy.mcpServers['sequential-thinking']);
    assert.equal(agy.mcpServers['chatgpt-dot'].env.CODEX_HOME, codexHomeB);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('registerMcp refuses to overwrite corrupted JSON config files', async () => {
  const sb = makeSandbox();
  try {
    const broken = '{ broken json !!!';
    fs.writeFileSync(path.join(sb.homeDir, '.claude.json'), broken, 'utf8');
    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    await assert.rejects(() => mgr.registerMcp({ client: 'claude' }), /파싱 실패/);
    assert.equal(fs.readFileSync(path.join(sb.homeDir, '.claude.json'), 'utf8'), broken);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test('relay keeps the selected account, ignores refresh and detects login changes in the same home', t=>{
  const sb=makeSandbox();
  t.after(()=>fs.rmSync(sb.root,{recursive:true,force:true}));
  const mgr=createDotsManager({dir:sb.hubDir,homeDir:sb.homeDir});
  const set=(id,email,rev=1)=>{
    const codexHome=path.join(sb.homeDir,id);
    fs.mkdirSync(codexHome,{recursive:true});
    const claims=Buffer.from(JSON.stringify({email,rev})).toString('base64url');
    fs.writeFileSync(path.join(codexHome,'auth.json'),JSON.stringify({tokens:{id_token:'fixture.'+claims+'.fixture'}}));
    mgr.saveProfileAction({action:'set-default',id,codexHome,defaultDotId:'a'});
  };
  set('one','first@example.invalid');
  const first=mgr.relayTargetKey();
  set('one','first@example.invalid',2);
  assert.equal(mgr.relayTargetKey(),first);
  set('one','second@example.invalid');
  assert.notEqual(mgr.relayTargetKey(),first);
  set('two','third@example.invalid');
  const second=mgr.relayTargetKey();
  mgr.saveProfileAction({action:'set-default',id:'missing',codexHome:path.join(sb.homeDir,'missing')});
  assert.notEqual(mgr.relayTargetKey(),second);
  const missing=mgr.relayTargetKey();
  set('one','first@example.invalid');
  mgr.saveProfileAction({action:'set-default',id:'missing'});
  assert.equal(mgr.relayTargetKey(),missing);
});

test('saveProfileAction manages multiple accounts, default app Dot, and distinct MCP names', async () => {
  const sb = makeSandbox();
  try {
    const mgr = createDotsManager({ dir: sb.hubDir, homeDir: sb.homeDir });
    mgr.saveProfileAction({ action: 'upsert', label: '회사 Plus', mcpName: 'dot-work', defaultDotId: 'dot_111', setDefault: true });
    mgr.saveProfileAction({ action: 'upsert', label: '개인 Pro', mcpName: 'dot-home', defaultDotId: 'dot_222' });
    const st = await mgr.getStatus();
    const work = st.accounts.find((a) => a.mcpName === 'dot-work');
    const pers = st.accounts.find((a) => a.mcpName === 'dot-home');
    assert.ok(work && pers);
    assert.equal(work.isDefault, true);
    assert.equal(pers.isDefault, false);

    // Register both accounts simultaneously under distinct MCP names
    await mgr.registerMcp({ client: 'codex', codexHome: work.codexHome, name: work.mcpName });
    await mgr.registerMcp({ client: 'codex', codexHome: pers.codexHome, name: pers.mcpName });
    const toml = fs.readFileSync(path.join(sb.homeDir, '.codex', 'config.toml'), 'utf8');
    assert.match(toml, /\[mcp_servers\.dot-work\]/);
    assert.match(toml, /\[mcp_servers\.dot-home\]/);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
