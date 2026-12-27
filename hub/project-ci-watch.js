'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { inspectProjectCi } = require('./project-ci');
const { cleanWorkspaceCommit } = require('./project-verification');

function createCiWatch(hub, file, inspect = inspectProjectCi, cleanCommit = cleanWorkspaceCommit) {
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!Array.isArray(rows)) throw new Error('Invalid project CI watch store');
  let checking = false;
  const dispatching = new Set();
  const address = (id, taskId) => JSON.stringify([id, taskId]);
  const eventKey = (url, commit) => `${url}@${commit}`;
  const get = (id, taskId) => rows.find(row => row.id === id && row.taskId === taskId);
  const view = (id, taskId) => {
    const row = get(id, taskId);
    if (row) return { state: row.state === 'claimed' ? 'uncertain' : row.state, commit: row.commit };
    return null;
  };
  function save(row, state) {
    const next = [{ ...row, state }, ...rows.filter(item => item.id !== row.id || item.taskId !== row.taskId)];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    rows = next;
  }
  async function configure(project, task, commit, enabled) {
    const prior = get(project.id, task.id);
    if (!enabled) {
      if (prior?.state === 'watching') save(prior, 'cancelled');
      return view(project.id, task.id);
    }
    const cwd = task.worktreePath;
    const result = cwd && await inspect(cwd);
    if (!result?.pull || result.pull.state !== 'OPEN' || result.pull.commit !== commit ||
        result.state === 'different-commit' || await cleanCommit(cwd) !== commit ||
        ['merge', 'review'].includes(task.stage)) {
      throw Object.assign(new Error('카드의 작업 브랜치에서 열린 PR·MR과 동일한 커밋을 확인하세요.'), { status: 409 });
    }
    const current = get(project.id, task.id);
    if (dispatching.has(address(project.id, task.id))) {
      throw Object.assign(new Error('현재 CI 실패의 수정 요청을 처리 중입니다.'), { status: 409 });
    }
    if (current?.commit === commit && current.state !== 'cancelled') return view(project.id, task.id);
    const handled = current?.handled || [];
    if (handled.includes(eventKey(result.pull.url, commit))) {
      throw Object.assign(new Error('이 요청의 커밋에 대한 수정 요청을 이미 처리했습니다.'), { status: 409 });
    }
    save({ id: project.id, taskId: task.id, version: task.version || '', projectVersion: project.currentVersion || '', cwd, commit,
      url: result.pull.url, requestId: randomBytes(16).toString('hex'), handled }, 'watching');
    return view(project.id, task.id);
  }
  async function tick() {
    if (checking) return;
    checking = true;
    try {
      for (const row of rows.filter(item => item.state === 'watching')) {
        if (get(row.id,row.taskId)!==row) continue;
        const paused=()=>hub.projects.list().find(p=>p.id===row.id)?.pausedAt;
        if(paused())continue;
        const currentTask = () => hub.projects.list().find(p => p.id === row.id &&
          (row.projectVersion===undefined || (p.currentVersion||'')===row.projectVersion))?.tasks.find(t => t.id === row.taskId);
        const matches = task => task?.worktreePath === row.cwd && (task.version || '') === row.version;
        if (!matches(currentTask())) { save(row, 'stale'); continue; }
        let result;
        try { result = await inspect(row.cwd); } catch { continue; }
        if (get(row.id, row.taskId) !== row || !result.pull) continue;
        if (result.pull.url !== row.url || result.pull.state !== 'OPEN' || result.pull.commit !== row.commit ||
            result.state === 'different-commit') { save(row, 'stale'); continue; }
        if (result.state === 'passed') { save(row, 'passed'); continue; }
        if (result.state !== 'failed') continue;
        try { if (await cleanCommit(row.cwd) !== row.commit) continue; } catch { continue; }
        const task = currentTask();
        if (paused() || get(row.id, row.taskId) !== row || !matches(task) || ['review', 'merge'].includes(task.stage)) continue;
        const claim = { ...row, handled: [...new Set([...(row.handled || []), eventKey(row.url, row.commit)])].slice(-100) };
        save(claim, 'claimed');
        const key = address(row.id, row.taskId);
        dispatching.add(key);
        try {
          const { result: receipt } = await hub.submitProjectImprovement({
            projectId: row.id, taskId: row.taskId, version: row.version, requestId: row.requestId, action: 'run',
            prompt: `${row.url.includes('/-/merge_requests/')?'GitLab':'GitHub'} CI가 이 카드의 커밋 ${row.commit}에서 실패했습니다. ${row.url}\n실패 원인을 확인하고 이 카드의 작업 폴더에서 수정한 뒤 해당 테스트를 실행해 주세요.`,
          });
          save(claim, ['sent', 'queued'].includes(receipt.state) ? receipt.state : 'needs-review');
        } catch {
          // Delivery may already have succeeded. Keep the durable claim and continue with other cards.
        } finally { dispatching.delete(key); }
      }
    } finally { checking = false; }
  }
  return { view, configure, tick };
}

module.exports = { createCiWatch };
