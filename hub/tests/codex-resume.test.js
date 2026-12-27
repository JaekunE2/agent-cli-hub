'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionRoutes } = require('../routes-sessions');
const { writeBranchContextFile } = require('../conversation-branches');
const { MISSING_SOURCE } = require('../codex-resume');

test('a native Codex fork starts in its source group before the CLI assigns a child session ID', async () => {
  const sid = '10000000-0000-7000-8000-000000000011';
  const parent = { id: '11', exited: null, meta: {} };
  const terms = new Map([[parent.id, parent]]);
  const groups = { groups: [{ id: 'research' }], assignments: { 'term:11': 'research' } };
  let saved, args;
  const hub = {
    terms,
    validSessionId: id => id === sid,
    sessionDisplayTitle: () => 'Source',
    cleanModelEffort: () => ({}),
    cliModelEffortArgs: () => [],
    index: { get: id => id === sid ? { agent: 'codex', cwd: process.cwd(), title: 'Source', msgs: [{ text: 'Question', role: 'user' }] } : null },
    termSessionId: term => term === parent ? sid : null,
    loadSessionGroups: () => structuredClone(groups),
    saveSessionGroups: value => { saved = value; },
    accountPrefs: { save() {} },
    projectAccounts: { resolve: () => ({}) },
    codexLaunch: value => { args = value; return { cmd: 'codex.exe', args }; },
    createTerm: meta => ({ id: '12', exited: null, meta, spawnResult: Promise.resolve({ id: '12' }) }),
    termInfo: term => ({ id: term.id }),
    conversationBranches: { getTitle: () => null, addBranch: branch => branch },
  };
  const { handleSessionRoutes } = createSessionRoutes(hub);
  const url = new URL('http://localhost/api/transcript/fork');
  const handled = await handleSessionRoutes(url.pathname, url, { method: 'POST' }, null,
    async () => ({ id: sid }), (_res, status, payload) => {
      assert.equal(status, 200, payload.error);
      assert.equal(payload.branch.parentSessionId, sid);
      assert.equal(payload.childSessionId, null);
    }, () => true);
  assert.equal(handled, true);
  assert.deepEqual(args.slice(-2), ['fork', sid]);
  assert.deepEqual(saved.assignments, { 'term:11': 'research', 'term:12': 'research' });
});

test('missing Codex lineage hands available history and the exact follow-up to a fresh CLI', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-codex-lineage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sid = '10000000-0000-7000-8000-000000000001';
  const parent = '10000000-0000-7000-8000-000000000002';
  const sessions = path.join(dir, 'sessions');
  fs.mkdirSync(sessions);
  const file = path.join(sessions, `rollout-${sid}.jsonl`);
  const original = JSON.stringify({ type: 'session_meta', payload: {
    history_mode: 'paginated', history_base: { thread_id: parent },
  } }) + '\n';
  fs.writeFileSync(file, original);
  const followUp = 'Verify the test server.';
  const terms = new Map();
  let sent, branch, resumeArgs;
  let screen = ['› Ask Codex to do anything'];
  const messages = [{ role: 'user', text: 'Earlier question' }];
  const hub = {
    baseDir: dir, config: { codexAutoPick: false }, terms, writeBranchContextFile,
    index: { get: () => ({ file, cwd: dir, title: 'Previous branch', msgs: messages }) },
    termSessionId: () => null, termInfo: term => ({ id: term.id }),
    codexLaunch: args => { resumeArgs = args; return { cmd: 'codex.exe', args }; },
    cliModelEffortArgs: () => [],
    createTerm(meta) {
      const term = { id: String(terms.size + 1), exited: null, meta, spawnResult: Promise.resolve({ ok: true }) };
      terms.set(term.id, term);
      return term;
    },
    conversationBranches: { addBranch: value => { branch = value; } },
    isCodexTerm: () => true, agentOf: () => 'codex',
    readTerm: term => term.failedScreen || screen, inputReady: () => true,
    waitFor: async check => check(), sleep: async () => {},
    codexStatus: () => screen[0] === 'Esc to interrupt' ? 'busy' : 'idle',
    ptyPost: async (_id, route, { data }) => {
      if (route === '/meta') return { ok: true };
      if (data === '\r') screen = ['Esc to interrupt'];
      else {
        sent = data.replace(/^\x1b\[200~|\x1b\[201~$/g, '');
        screen = ['› ' + sent];
      }
      return { ok: true };
    },
  };
  const { handleSessionRoutes, drainQueuedChat } = createSessionRoutes(hub);
  async function call(body, pathname = '/api/term/new') {
    let response;
    const url = new URL(pathname, 'http://localhost');
    await handleSessionRoutes(url.pathname, url, { method: 'POST' }, null, async () => body,
      (_res, status, payload) => { response = { status, ...payload }; }, () => true);
    return response;
  }
  const request = { kind: 'codex', resume: sid, cwd: dir };
  assert.equal((await call(request)).code, MISSING_SOURCE);
  assert.equal(terms.size, 0);
  const launch={ ...request, launchId:require('node:crypto').randomUUID(), recoverMissingSource: true, recoverFollowUp: followUp };
  const recovered = await call(launch);
  assert.equal(recovered.status, 200, recovered.error);
  const replay=await call(launch,'/api/term/launch');
  assert.equal(replay.replayed,true);
  assert.equal(replay.recovered,true);
  assert.equal(replay.submittedText,sent);
  assert.equal((await call(launch)).id,recovered.id);
  assert.equal(terms.size,1);
  assert.equal(recovered.recovered, true);
  assert.equal(resumeArgs.includes('resume'), false);
  assert.equal(branch.parentSessionId, sid);
  const markdown = fs.readFileSync(sent.match(/"([^"]+\.md)"/)[1], 'utf8');
  assert.ok(markdown.includes('Earlier question'));
  assert.ok(markdown.trimEnd().endsWith(followUp));
  assert.equal(fs.readFileSync(file, 'utf8'), original);

  const failed = {
    id: '2', cwd: dir, exited: null,
    meta: { args: ['resume', sid], queuedChat: [{ id: 'queued-message', text: followUp }] },
    buf: 'Codex startup progress',
    failedScreen: [
      'Error: Failed to resume session from test.jsonl: thread/resume failed',
      `invalid paginated history lineage for ${parent}: missing source rollout`,
    ],
  };
  terms.set(failed.id, failed);
  const first = await call({ id: failed.id, text: followUp, submit: true, waitForReady: true }, '/api/term/send');
  assert.deepEqual([first.status, first.code, first.delivery], [409, MISSING_SOURCE, 'not-sent']);
  failed.exited = 1;
  await drainQueuedChat();
  assert.equal(failed.meta.queuedChat[0].code, MISSING_SOURCE);
  screen = ['› Ask Codex to do anything'];
  const recover = { termId: failed.id, id: 'queued-message', action: 'recover' };
  const [done, duplicate] = await Promise.all([call(recover, '/api/term/chat-queue'), call(recover, '/api/term/chat-queue')]);
  assert.equal(done.status, 200, done.error);
  assert.equal(done.recoveredTerm.id, '3');
  assert.equal(done.receipt.state, 'confirmed');
  assert.deepEqual(done.items, []);
  assert.equal(duplicate.status, 409);
  assert.equal(terms.size, 3);
  assert.ok(fs.readFileSync(sent.match(/"([^"]+\.md)"/)[1], 'utf8').trimEnd().endsWith(followUp));

  messages.push(...Array.from({ length: 26 }, (_, i) => ({ role: 'assistant', text: 'Saved turn ' + i })));
  screen = ['› Ask Codex to do anything'];
  const reopened = await call({ ...request, recoverMissingSource: true });
  assert.equal(reopened.status, 200, reopened.error);
  assert.equal(reopened.recovered, true);
  assert.equal(resumeArgs.includes('resume'), false);
  const context = sent.match(/"([^"]+\.md)"/)[1];
  const fullHistory = path.join(path.dirname(context), path.basename(context).replace(/^branch-/, 'history-'));
  assert.ok(fs.readFileSync(context, 'utf8').includes(fullHistory));
  assert.ok(fs.readFileSync(fullHistory, 'utf8').includes('Earlier question'));
  assert.ok(!fs.readFileSync(context, 'utf8').includes(followUp));

  screen = ['› Ask Codex to do anything'];
  const withoutBrowserSession = await call({ kind: 'codex', failedTermId: failed.id, recoverFollowUp: followUp });
  assert.equal(withoutBrowserSession.status, 200, withoutBrowserSession.error);
  assert.equal(branch.parentSessionId, sid);

  fs.writeFileSync(path.join(sessions, `rollout-${parent}.jsonl`), '');
  screen = ['› Ask Codex to do anything'];
  sent = null;
  const intact = await call({ ...request, recoverMissingSource: true, recoverFollowUp: followUp });
  assert.equal(intact.status, 200, intact.error);
  assert.equal(intact.recovered, undefined);
  assert.ok(resumeArgs.includes('resume'));
  assert.equal(sent, null);
});

test('a session reference snapshots visible conversation text without launching a terminal', async t => {
  const chatId = 'chat-10000000-0000-7000-8000-000000000001';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-session-ref-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sid = '10000000-0000-7000-8000-000000000001';
  const term = { id: '3' };
  const hidden = new Set();
  const doc = { file: path.join(dir, 'record.jsonl'), agent: 'codex', title: 'Reference session', cwd: dir,
    msgs: [{ role: 'user', text: 'Original question' }, { role: 'assistant', text: 'Visible answer' },
      { role: 'system', text: 'Internal event' }] };
  const { handleSessionRoutes } = createSessionRoutes({
    baseDir: dir,
    terms: new Map([[term.id, term]]), termSessionId: () => sid,
    validSessionId: id => id === sid || id === chatId,
    structuredChat: { load: id => id === chatId ? { agent: 'local', title: 'Local reference', cwd: dir,
      messages: [{ role: 'user', text: 'Local question' }, { role: 'assistant', text: 'Local answer' }] } : null },
    projects: { hidden: () => hidden },
    index: { get: () => doc, updateFile: async () => {} },
    sessionDisplayTitle: () => doc.title,
    conversationBranches: { resolveLinks: () => {}, getMsgEdits: () => ({ 0: { text: 'Edited question' } }), rev: () => 1, lineageFor: () => ({}) },
  });
  async function reference(body) {
    const url = new URL('http://localhost/api/session/reference');
    let response;
    await handleSessionRoutes(url.pathname, url, { method: 'POST' }, null, async () => body,
      (_res, status, payload) => { response = { status, ...payload }; }, () => true);
    return response;
  }
  const result = await reference({ termId: term.id });
  assert.equal(result.status, 200);
  assert.equal(result.title, doc.title);
  assert.equal((await reference({ sessionId: sid })).path, result.path);
  const markdown = fs.readFileSync(result.path, 'utf8');
  assert.match(markdown, /Edited question/);
  assert.match(markdown, /Visible answer/);
  assert.doesNotMatch(markdown, /Internal event|Original question/);
  hidden.add(sid);
  assert.equal((await reference({ sessionId: sid })).status, 404);
  const local = await reference({ sessionId: chatId });
  assert.equal(local.status, 200);
  assert.match(fs.readFileSync(local.path, 'utf8'), /Local answer/);
  hidden.add(chatId);
  assert.equal((await reference({ sessionId: chatId })).status, 404);
});
