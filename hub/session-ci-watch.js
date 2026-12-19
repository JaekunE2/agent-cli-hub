'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { inspectProjectCi } = require('./project-ci');

const MAX_WATCHES = 50;

function normCwd(cwd) {
  return path.resolve(String(cwd || '')).toLowerCase();
}

function createSessionCiWatch(hub, file, { inspect = inspectProjectCi, dispatchRepair } = {}) {
  let rows = [];
  if (file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) rows = parsed;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  let checking = false;

  const eventKey = (url, commit) => `${url}@${commit}`;
  const getByCwd = (cwd) => rows.find((r) => r.key === normCwd(cwd)) || null;

  function persist(next) {
    rows = next.slice(0, MAX_WATCHES);
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  function saveRow(row, patch) {
    const updated = { ...row, ...patch, updatedAt: Date.now() };
    persist([updated, ...rows.filter((r) => r.key !== row.key)]);
    return updated;
  }

  function view(cwd) {
    const row = cwd ? getByCwd(cwd) : null;
    if (!row) return null;
    return {
      termId: row.termId,
      commit: row.commit,
      url: row.url,
      state: row.state === 'claimed' ? 'uncertain' : row.state,
      updatedAt: row.updatedAt,
    };
  }

  async function configure({ cwd, termId = '', commit = '', enabled = false }) {
    if (!cwd || !fs.existsSync(cwd)) {
      throw Object.assign(new Error('유효한 작업 폴더가 필요합니다.'), { status: 400 });
    }
    const key = normCwd(cwd);
    const prior = getByCwd(cwd);
    if (!enabled) {
      if (prior && prior.state === 'watching') saveRow(prior, { state: 'cancelled' });
      return view(cwd);
    }
    const tid = String(termId || '').trim();
    if (!tid) throw Object.assign(new Error('연결된 활성 터미널(termId)이 필요합니다.'), { status: 400 });
    const term = hub?.terms?.get?.(tid);
    if (hub?.terms && (!term || term.exited !== null)) {
      throw Object.assign(new Error('실행 중인 터미널을 찾을 수 없습니다.'), { status: 409 });
    }
    const result = await inspect(cwd);
    if (!result?.pull || result.pull.state !== 'OPEN' || result.pull.commit !== commit || result.state === 'different-commit') {
      throw Object.assign(new Error('현재 작업 브랜치의 열린 PR·MR과 동일한 커밋을 확인하세요.'), { status: 409 });
    }
    const handled = Array.isArray(prior?.handled) ? prior.handled : [];
    const ek = eventKey(result.pull.url, commit);
    if (handled.includes(ek)) {
      throw Object.assign(new Error('이 커밋에 대한 CI 실패 수정 요청을 이미 보냈습니다.'), { status: 409 });
    }
    const row = {
      key,
      cwd: path.resolve(cwd),
      termId: tid,
      commit,
      url: result.pull.url,
      state: 'watching',
      handled,
      updatedAt: Date.now(),
    };
    persist([row, ...rows.filter((r) => r.key !== key)]);
    return view(cwd);
  }

  const defaultDispatch = async (row, result) => {
    const failedNames = (result.checks || []).filter((c) => c.status === 'failed').map((c) => c.name).slice(0, 8);
    const prompt = [
      `${row.url.includes('/-/merge_requests/') ? 'GitLab' : 'GitHub'} CI가 커밋 ${row.commit.slice(0, 8)}에서 실패했습니다: ${row.url}`,
      failedNames.length ? `실패 검사: ${failedNames.join(', ')}` : '',
      '실패 원인을 확인하고 수정한 뒤 관련 테스트를 실행해 주세요.',
    ].filter(Boolean).join('\n');
    if (typeof hub?.sendSessionPrompt !== 'function') throw new Error('sendSessionPrompt unavailable');
    return hub.sendSessionPrompt(row.termId, prompt);
  };

  async function tick() {
    if (checking) return;
    checking = true;
    try {
      const watching = rows.filter((r) => r.state === 'watching');
      for (const row of watching) {
        if (getByCwd(row.cwd)?.state !== 'watching') continue;
        let result;
        try { result = await inspect(row.cwd); } catch { continue; }
        if (!result?.pull || result.pull.url !== row.url || result.pull.state !== 'OPEN' ||
            result.pull.commit !== row.commit || result.state === 'different-commit') {
          saveRow(row, { state: 'stale' });
          continue;
        }
        if (result.state === 'passed') {
          saveRow(row, { state: 'passed' });
          continue;
        }
        if (result.state !== 'failed') continue;

        const ek = eventKey(row.url, row.commit);
        if ((row.handled || []).includes(ek)) {
          saveRow(row, { state: 'sent' });
          continue;
        }
        // Claim BEFORE dispatch so concurrent ticks/restarts never send duplicate prompts.
        const claimed = saveRow(row, {
          state: 'claimed',
          handled: [...new Set([...(row.handled || []), ek])].slice(-100),
        });
        try {
          const fn = dispatchRepair || defaultDispatch;
          const ok = await fn(claimed, result);
          saveRow(claimed, { state: ok === false ? 'error' : 'sent' });
        } catch {
          saveRow(claimed, { state: 'error' });
        }
      }
    } finally {
      checking = false;
    }
  }

  return { view, configure, tick, list: () => rows.map((r) => ({ ...r })) };
}

module.exports = { createSessionCiWatch };
