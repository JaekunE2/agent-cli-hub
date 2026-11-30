'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionRoutes } = require('../routes-sessions');
const { writeBranchContextFile } = require('../conversation-branches');
const { MISSING_SOURCE } = require('../codex-resume');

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
  const hub = {
    baseDir: dir, config: { codexAutoPick: false }, terms, writeBranchContextFile,
    index: { get: () => ({ file, cwd: dir, title: 'Previous branch', msgs: [{ role: 'user', text: 'Earlier question' }] }) },
    termSessionId: () => null, termInfo: term => ({ id: term.id }),
    codexLaunch: args => { resumeArgs = args; return { cmd: 'codex.exe', args }; },
    cliModelEffortArgs: () => [],
    createTerm(meta) {
      const term = { id: '1', exited: null, meta, spawnResult: Promise.resolve({ ok: true }) };
      terms.set(term.id, term);
      return term;
    },
    conversationBranches: { addBranch: value => { branch = value; } },
    readTerm: () => screen, inputReady: () => true,
    waitFor: async check => check(), sleep: async () => {},
    codexStatus: () => screen[0] === 'Esc to interrupt' ? 'busy' : 'idle',
    ptyPost: async (_id, _route, { data }) => {
      if (data === '\r') screen = ['Esc to interrupt'];
      else {
        sent = data.replace(/^\x1b\[200~|\x1b\[201~$/g, '');
        screen = ['› ' + sent];
      }
      return { ok: true };
    },
  };
  const { handleSessionRoutes } = createSessionRoutes(hub);
  async function launch(body) {
    let response;
    const url = new URL('http://localhost/api/term/new');
    await handleSessionRoutes(url.pathname, url, { method: 'POST' }, null, async () => body,
      (_res, status, payload) => { response = { status, ...payload }; }, () => true);
    return response;
  }
  const request = { kind: 'codex', resume: sid, cwd: dir };
  assert.equal((await launch(request)).code, MISSING_SOURCE);
  assert.equal(terms.size, 0);
  const recovered = await launch({ ...request, recoverFollowUp: followUp });
  assert.equal(recovered.status, 200, recovered.error);
  assert.equal(recovered.recovered, true);
  assert.equal(resumeArgs.includes('resume'), false);
  assert.equal(branch.parentSessionId, sid);
  const markdown = fs.readFileSync(sent.match(/"([^"]+\.md)"/)[1], 'utf8');
  assert.ok(markdown.includes('Earlier question'));
  assert.ok(markdown.trimEnd().endsWith(followUp));
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});
