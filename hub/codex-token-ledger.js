'use strict';

const fs = require('fs').promises;
const path = require('path');
const CA = require('./codex-accounts');
const { rolloutRoots, retryFileOp, readState, saveState, restoreWeeklyObservations, stateSignature, SHARD_THRESHOLD } = require('./codex-token-storage');
const { reportTokens } = require('./codex-token-report');
const { watchRollouts } = require('./codex-token-watcher');
const { restoreEndedUsage } = require('./codex-token-recovery');

const FILE = path.join(__dirname, 'data', 'codex-cli-tokens.json');

async function lock(file) {
  const lockPath = file + '.lock';
  try {
    await retryFileOp(() => fs.writeFile(lockPath, String(process.pid), { flag: 'wx', mode: 0o600 }), 'open');
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(await fs.readFile(lockPath, 'utf8').catch(() => ''));
    if (!Number.isSafeInteger(pid) || pid <= 0) return null;
    try { process.kill(pid, 0); return null; }
    catch (cause) { if (cause.code !== 'ESRCH') return null; }
    // Leave the previous lock in place until its owner is confirmed gone.
    await fs.unlink(lockPath).catch(cause => { if (cause.code !== 'ENOENT') throw cause; });
    return lock(file);
  }
  return () => fs.unlink(lockPath);
}

async function watchCodexTokens({ usageDir, getUsage, onError = console.error, file = FILE, homes }) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const unlock = await lock(file);
  if (!unlock) return null;
  try {
    const state = await readState(file);
    const roots = await rolloutRoots(homes || [CA.MAIN, process.env.CODEX_HOME,
      ...CA.accounts(usageDir).map(a => a.home)].filter(Boolean));
    if (!roots.size) { await unlock(); return null; }
    const restore = (async () => {
      const observations = await restoreWeeklyObservations(state);
      const ended = await restoreEndedUsage(state, roots);
      const needsShard = state.sharded !== true && Object.keys(state.events || {}).length > SHARD_THRESHOLD;
      if (observations || ended || needsShard) await saveState(file, state);
    })().catch(onError);
    const stop = watchRollouts({ roots, state, file, getUsage, onError, ready: restore });
    return async () => { try { await stop(); } finally { await unlock(); } };
  } catch (e) {
    await unlock();
    throw e;
  }
}

async function readTokens(options, file = FILE) {
  if (!options?.week) return reportTokens(await readState(file), options);
  const quotaFile = file + '.subscription.json';
  await fs.mkdir(path.dirname(file), { recursive: true });
  let unlock;
  for (let attempt = 0; attempt < 100 && !unlock; attempt++) {
    unlock = await lock(quotaFile);
    if (!unlock) await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!unlock) throw new Error('Codex 사용률 저장 잠금을 기다리는 중입니다. 잠시 후 다시 조회하세요.');
  try {
    const stored = await readState(quotaFile);
    const quotas = stored.quotas || {};
    const profiles = await readState(path.join(path.dirname(file), 'codex-subscription-profiles.json'));
    const plans = Object.fromEntries(Object.entries(profiles?.plans || {}).map(([account, plan]) =>
      [account, { plan, weeklyBasisUsd: profiles?.weeklyBasisUsd?.[account] }]));
    const report = reportTokens(await readState(file), { ...options, quotaStates: quotas, plans });
    await saveState(quotaFile, { quotas });
    return report;
  } finally { await unlock(); }
}

let turnIndex;
async function readTurnTokens(ids, file = FILE) {
  if (!ids.length) return {};
  const signature = await stateSignature(file);
  if (!signature) return {};
  if (turnIndex?.signature !== signature) {
    const state = await readState(file);
    const turns = new Map();
    for (const [key, row] of Object.entries(state.events)) {
      const [, turn] = JSON.parse(key);
      if (!turns.has(turn)) turns.set(turn, []);
      turns.get(turn).push(row);
    }
    turnIndex = { signature, turns, state };
  }
  const { turns, state } = turnIndex;
  return Object.fromEntries([...new Set(ids)].filter(id => turns.has(id)).map(id => [
    id, reportTokens({ windows: state.windows, events: turns.get(id) }).groups,
  ]));
}

module.exports = { watchCodexTokens, readTokens, readTurnTokens };
