'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { prompt, expected } = require('./project-ai-cases.cjs');
const { evidence } = require('./project-ai-events.cjs');

// Dry runs cannot touch an account, contact a model or send anything to a session.
async function offline({ names, suite }) {
  await require('node:timers/promises').setTimeout(80);
  return { answer: JSON.stringify(Object.fromEntries(names.map(n => [n, JSON.parse(expected(n, suite))]))),
    spawns: 0, confirmed: 0, tokens: null, tools: 0 };
}

function live(projectId) {
  const db = require('../projects')();
  const list = db.list();
  const p = projectId === 'only' && list.length === 1 ? list[0] : list.find(p => p.id === projectId);
  const selected = p?.execution?.card || p;
  if (selected?.agent !== 'codex' || !selected.model) throw new Error('CHOOSE_CODEX_PROJECT_AND_MODEL');
  const ca = require('../codex-accounts');
  const { spawnCli, cliModelEffortArgs } = require('../project-plan');
  const config = require('../config.json');
  const exe = ca.codexExe(config.codex);
  const pre = ca.codexStandaloneArgs(exe);
  if (!pre.includes('--no-daemon') || !fs.existsSync(exe)) throw new Error('NEED_STANDALONE_CLI');
  const local = path.resolve(__dirname, '../../ai-usage');
  const usage = process.env.CCD_USAGE_DIR || (config.usageDir && path.resolve(__dirname, '..', config.usageDir))
    || (fs.existsSync(local) ? local : path.join(require('node:os').homedir(), 'ai-usage-dashboard'));
  const owner = ca.accounts(usage).find(a => selected.account ? a.id === selected.account : a.main);
  if (!owner || !fs.existsSync(owner.authPath)) throw new Error('SELECTED_ACCOUNT_UNAVAILABLE');
  const env = { CODEX_HOME: owner.home || ca.MAIN, CODEX_THREAD_ID: '', OPENAI_API_KEY: '', CODEX_API_KEY: '' };
  const args = [...pre, '-a', 'never', 'exec', '--ephemeral', '--ignore-user-config', '--sandbox', 'read-only',
    '--json', '-c', 'agents.max_threads=3', '-c', 'agents.max_depth=1',
    ...cliModelEffortArgs('codex', selected.model, selected.effort), '-'];
  return async ({ cwd, names, mode, suite, registry }) => {
    const { stdout } = await spawnCli(exe, args, { cwd, env, timeoutMs: 0, maxBuffer: 12 * 1024 * 1024,
      stdinText: prompt(names, mode === 'native', suite, registry) });
    return evidence(stdout);
  };
}

module.exports = { offline, live };
