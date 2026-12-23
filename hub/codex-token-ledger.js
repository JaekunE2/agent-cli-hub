'use strict';

const fs = require('fs').promises;
const path = require('path');
const CA = require('./codex-accounts');
const { rolloutRoots, retryFileOp, readState, saveState, restoreWeeklyObservations, stateSignature, needsCompaction } = require('./codex-token-storage');
const { reportTokens } = require('./codex-token-report');
const { WEEK } = require('./codex-token-events');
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

// Only the process holding this file's writer lock may reuse the live ledger.
const live = new Map();
async function indexTurns(state) {
  const turns = new Map(), weeks = new Map();
  function add(key) {
    const row = state.events[key];
    if (row.reset) {
      if (!weeks.has(row.reset)) weeks.set(row.reset, new Set());
      weeks.get(row.reset).add(key);
    }
    if (!key.startsWith('[')) return;
    const [, turn] = JSON.parse(key);
    if (!turns.has(turn)) turns.set(turn, new Set());
    turns.get(turn).add(key);
  }
  let count = 0;
  for (const key of Object.keys(state.events)) {
    add(key);
    if (++count % 2000 === 0) await new Promise(resolve => setImmediate(resolve));
  }
  function weekRows(now = Date.now()) {
    const rows = [];
    for (const [reset, keys] of weeks) {
      if (now < (reset - WEEK) * 1000 || now >= reset * 1000) continue;
      for (const key of keys) rows.push(state.events[key]);
    }
    return rows;
  }
  return { state, turns, add, weekRows };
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
      if (observations || ended || needsCompaction(state)) await saveState(file, state);
    })().catch(onError);
    const ready = restore.then(() => indexTurns(state));
    let index;
    const stop = watchRollouts({ roots, state, file, getUsage, onError,
      ready: ready.then(result => { index = result; }), onChange: key => index.add(key) });
    live.set(file, ready);
    return async () => { try { await stop(); } finally { live.delete(file); await unlock(); } };
  } catch (e) {
    await unlock();
    throw e;
  }
}

async function readTokens(options, file = FILE) {
  const snapshot = async () => {
    const index = await live.get(file);
    if (!index) return readState(file);
    const events = options?.week ? index.weekRows(options.now) : index.state.events;
    return { ...index.state, events, windows: structuredClone(index.state.windows) };
  };
  if (!options?.week) return reportTokens(await snapshot(), options);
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
    const report = reportTokens(await snapshot(), { ...options, quotaStates: quotas, plans });
    await saveState(quotaFile, { quotas });
    return report;
  } finally { await unlock(); }
}

let turnIndex;
async function readTurnTokens(ids, file = FILE) {
  if (!ids.length) return {};
  let index = await live.get(file);
  if (!index) {
    const signature = await stateSignature(file);
    if (!signature) return {};
    if (turnIndex?.signature !== signature) {
      turnIndex = { signature, ...await indexTurns(await readState(file)) };
    }
    index = turnIndex;
  }
  const { turns, state } = index;
  return Object.fromEntries([...new Set(ids)].filter(id => turns.has(id)).map(id => [
    id, reportTokens({ windows: state.windows, events: Array.from(turns.get(id), key => state.events[key]) }).groups,
  ]));
}

module.exports = { watchCodexTokens, readTokens, readTurnTokens };
