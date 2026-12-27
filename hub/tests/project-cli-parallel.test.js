'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runProjectAutopilot } = require('../project-autopilot');

for (const fallback of [false, true]) test('only actual AGY starts share a lock, fallback=' + fallback, async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-cli-guard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'repo');
  fs.mkdirSync(cwd);
  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd });
  git('init', '-q');
  git('-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '--allow-empty', '-qm', 'base');
  const projects = require('../projects')(path.join(dir, 'p.json'));
  const tasks = ['codex', 'claude'].map(agent => ({
    id: agent, title: agent, agent, after: [], detail: '', stage: 'planned', termId: '', writePaths: [agent + '.txt'],
  }));
  const p = projects.save({ name: 'p', cwd, termIds: [], goal: '', tasks, autopilot: true, mcpFallbackAgent: 'agy' });
  let active = 0, peak = 0;
  const started = [];
  const hub = {
    projects, terms: new Map(), deletingProjects: new Set(), projectAgents: ['codex', 'claude', 'agy'],
    projectAccounts: { resolve: () => ({}) }, agySwap: { available: () => false },
    ensureProjectDir() {}, cliModelEffortArgs: () => [], fingerprint: s => s,
    agyExe: () => 'agy.exe', codexLaunch: () => ({ cmd: 'codex.exe', args: [] }),
    unifiedVault: { prepareLaunch: agent => fallback && agent !== 'agy'
      ? { blocked: [{ id: 'mcp:x', reason: 'mcp-unsupported' }] } : undefined },
    agentOf: term => term.agent, termInfo: term => ({ id: term.id, agent: term.agent }),
    createTerm(meta) {
      const agent = path.basename(meta.cmd, '.exe');
      const id = String(started.push(agent));
      peak = Math.max(peak, ++active);
      const spawnResult = new Promise(resolve => setImmediate(() => { active--; resolve({ ok: true }); }));
      const term = { id, meta, agent, spawnResult, exited: null };
      this.terms.set(id, term);
      return term;
    },
  };
  require('../routes-sessions').createSessionRoutes(hub);
  const result = await runProjectAutopilot(hub, p.id, { autoDispatch: false });
  assert.deepEqual(started.sort(), fallback ? ['agy', 'agy'] : ['claude', 'codex']);
  assert.equal(result.started.length, 2);
  assert.equal(peak, fallback ? 1 : 2);
});
