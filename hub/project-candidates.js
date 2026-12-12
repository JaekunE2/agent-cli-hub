'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { versionWorkspace } = require('./version-files');
const { testFile } = require('./project-verification');
const { candidateBaseline, candidateWorktree, commitCandidate, applyCandidate, candidateDiff } = require('./project-candidate-git');
const { summarize } = require('./schedule-result');

function createProjectCandidates(hub, runner) {
  const file = (project, task) => path.join(hub.baseDir, 'data', 'project-candidates',
    `${encodeURIComponent(project)}--${encodeURIComponent(task)}.json`);
  const active = new Set();
  const workspace = (project, task) => task.worktreePath || versionWorkspace(project, task.version);
  const load = (project, task) => readJsonSafe(file(project.id, task.id), null);
  const save = run => writeJsonAtomic(file(run.project, run.task), run);
  function options() {
    const catalog = hub.projectCliOptions?.() || {};
    const clis = ['codex', 'claude', ...(hub.agyEnabled ? ['agy'] : [])];
    const labels = { codex: 'Codex', claude: 'Claude Code', agy: 'Antigravity' };
    return [
      ...clis.map(cli => ({ id: cli, label: labels[cli], cli, accountId: 'default' })),
      ...clis.flatMap(cli => (catalog[cli]?.models || []).map(({ id: model, label }) =>
        ({ id: JSON.stringify(['cli', cli, model]), label: `${labels[cli]} · ${label}`, cli, model, accountId: 'default' }))),
      ...require('./local-llm-servers').localServers(hub).list().flatMap(server => server.models.map(model =>
        ({ id: JSON.stringify(['local', server.id, model]), label: `${server.label} · ${model}`,
          cli: 'local', accountId: server.id, model, structured: true }))),
    ];
  }

  async function verifyCandidate(run, candidate) {
    const test = await testFile(candidate.dir, run.path);
    if (test.digest !== run.digest) throw new Error('후보에서 공통 테스트 파일이 변경됐습니다.');
    const evidence = await hub.verifyProjectBehavior(run.project, run.task, candidate.dir,
      { path: run.path, behavior: run.behavior }, { candidateId: candidate.id });
    candidate.check = evidence.status;
    candidate.evidenceId = evidence.id;
    candidate.testSummary = evidence.evidence?.summary?.slice(0, 800);
    if (evidence.status === 'pass' && evidence.commit !== candidate.commit) {
      candidate.check = 'unknown';
      throw new Error('검증한 커밋이 후보의 커밋과 일치하지 않습니다.');
    }
  }

  async function runCandidate(run, candidate, target) {
    try {
      await candidateWorktree(run.base.root, candidate.dir, run.base.commit);
      runner.start({ ...target, runId: candidate.id, cwd: candidate.dir, guarded: true, timeoutMs: 900000, stdinText: run.prompt });
      while (true) {
        const evidence = runner.recover(candidate.id);
        const changed = (evidence.termId && evidence.termId !== candidate.termId) ||
          (evidence.sessionId && evidence.sessionId !== candidate.sessionId);
        if (evidence.termId) candidate.termId = evidence.termId;
        if (evidence.sessionId) candidate.sessionId = evidence.sessionId;
        if (evidence.state === 'finished') {
          const { result } = evidence;
          candidate.termId = result.termId || candidate.termId;
          candidate.sessionId = result.sessionId || candidate.sessionId;
          if (result.outcome !== 'succeeded') throw new Error(result.errorSummary || '후보 실행을 확인하지 못했습니다.');
          break;
        }
        if (!['running', 'starting'].includes(evidence.state)) throw new Error('후보 실행 상태를 확인하지 못했습니다.');
        if (changed) save(run);
        await delay(1500);
      }
      if (target.structured && hub.structuredChat.load(candidate.sessionId)?.pendingQuestions?.length) {
        throw new Error('후보 대화에 답변을 기다리는 질문이 있습니다.');
      }
      Object.assign(candidate, await commitCandidate(candidate.dir, run.base.commit));
      if (!candidate.fileCount) throw new Error('변경된 파일이 없습니다.');
      candidate.state = 'checking';
      save(run);
      await verifyCandidate(run, candidate);
      candidate.state = 'done';
    } catch (error) {
      candidate.state = 'failed';
      candidate.error = error instanceof Error && !error.cmd ? summarize(error.message, [candidate.dir]).slice(0, 500)
        : '후보의 Git 작업에 실패했습니다.';
    } finally { save(run); }
  }

  async function start(project, task, input) {
    const key = file(project.id, task.id);
    if (active.has(key)) throw new Error('이 카드의 비교가 진행 중입니다.');
    const previous = load(project, task);
    if (previous?.state === 'running' && previous.candidates.some(row => row.state === 'running' &&
        ((row.termId && hub.terms?.get(String(row.termId))?.exited === null) ||
          (row.sessionId && hub.structuredChat?.wait(row.sessionId))))) {
      throw new Error('이전 비교의 작업 세션이 아직 열려 있습니다. 실행 상태를 먼저 확인하세요.');
    }
    const targets = options();
    const choices = Array.isArray(input.candidates) && input.candidates.map(id => targets.find(option => option.id === id));
    if (!choices || choices.length !== 2 || choices.some(item => !item) || choices[0].id === choices[1].id) {
      throw new Error('서로 다른 후보 두 개를 선택하세요.');
    }
    active.add(key);
    try {
      const cwd = workspace(project, task);
      if (!cwd) throw new Error('작업 폴더를 먼저 여세요.');
      const base = await candidateBaseline(cwd);
      const test = await testFile(cwd, input.path);
      const id = randomUUID();
      const parent = path.join(base.root, '.hub-worktrees');
      await fs.mkdir(parent, { recursive: true });
      const realParent = await fs.realpath(parent);
      if (path.relative(parent, realParent)) throw new Error('후보 작업 폴더가 저장소 밖으로 연결돼 있습니다.');
      const run = { id, project: project.id, task: task.id, version: task.version || '', cwd, base, state: 'running',
        path: test.relative, digest: test.digest, behavior: `${task.title} 공통 테스트`.slice(0, 500),
        prompt: `${task.title}\n${task.detail || ''}\n이 후보 작업 폴더만 수정하고, 공통 검증 파일 ${test.relative}는 그대로 두세요.`,
        candidates: choices.map((choice, index) => ({ id: randomUUID(), label: choice.label, state: 'running',
          dir: path.join(parent, `compare-${id}-${index + 1}`) })) };
      save(run);
      void Promise.allSettled(run.candidates.map((candidate, index) => runCandidate(run, candidate, choices[index])))
        .then(() => { run.state = 'done'; save(run); })
        .catch(error => console.error('[project-candidates]', error.code || error.name))
        .finally(() => active.delete(key));
    } catch (error) { active.delete(key); throw error; }
  }

  function view(project, task) {
    const run = load(project, task);
    if (!run) return { options: options(), preferredPath: hub.verificationRuns?.forTask(project.id, task.id)
      .find(item => item.kind === 'behavior' && item.status === 'pass')?.path };
    const state = run.state === 'running' && !active.has(file(project.id, task.id)) ? 'interrupted' : run.state;
    return { options: options(), run: { id: run.id, state, path: run.path, applied: run.applied,
      candidates: run.candidates.map(({ dir, ...candidate }) => candidate) } };
  }

  async function apply(project, task, input) {
    const run = load(project, task), key = file(project.id, task.id);
    if (!run || run.id !== input.id || run.state !== 'done' || run.applied || active.has(key) ||
        run.version !== (task.version || '') || workspace(project, task) !== run.cwd ||
        ['doing', 'review', 'merge'].includes(task.stage)) throw new Error('카드와 비교 결과의 현재 상태를 확인하세요.');
    const candidate = run.candidates.find(row => row.id === input.candidateId);
    if (candidate?.state !== 'done' || candidate.check !== 'pass') throw new Error('공통 테스트를 통과한 후보를 선택하세요.');
    active.add(key);
    try {
      const latest = hub.projects?.list().find(item => item.id === project.id);
      const latestTask = latest?.tasks.find(item => item.id === task.id);
      if (hub.projects && (!latestTask || (latestTask.version || '') !== run.version || workspace(latest, latestTask) !== run.cwd ||
          ['doing', 'review', 'merge'].includes(latestTask.stage))) {
        throw new Error('이 카드의 실행이 끝난 뒤 후보를 적용하세요.');
      }
      await applyCandidate(run.cwd, run.base, candidate.commit);
      run.applied = candidate.id;
      save(run);
    } finally { active.delete(key); }
  }
  function diff(project, task, id) {
    const run = load(project, task);
    const candidate = run?.candidates.find(row => row.id === id);
    if (!candidate?.commit) throw new Error('후보의 변경 파일이 아직 준비되지 않았습니다.');
    return candidateDiff(run.base.root, run.base.commit, candidate.commit);
  }
  return { start, view, apply, diff };
}

module.exports = { createProjectCandidates };
