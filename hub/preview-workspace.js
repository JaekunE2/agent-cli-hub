'use strict';
const { versionWorkspace } = require('./version-files');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { ensureTaskWorktree } = require('./project-autopilot');
const { candidateBaseline } = require('./project-candidate-git');

async function workspace(hub, input) {
  let cwd;
  if (input.appId) {
    if (input.project || input.task || input.term || input.sid || input.candidate) throw Error('앱을 하나만 선택하세요.');
    cwd = await require('./app-verification').appRoot(hub, input.appId);
  } else if (input.scheduleRunId) {
    const run = hub.findScheduleRun?.(input.scheduleRunId);
    if (!run?.finishedAt || !input.sid || run.sessionId !== input.sid || hub.projects.hidden().has(input.sid)) {
      throw Error('완료된 예약 실행과 연결된 대화를 확인하세요.');
    }
    cwd = run.targetSnapshot?.primaryCwd;
  } else if (input.project && input.task) {
    const p = hub.projects.list().find(p => p.id === input.project);
    const t = p?.tasks.find(t => t.id === input.task);
    if (t) cwd = input.candidate
      ? await hub.projectCandidates.directory(p, t, input.candidate)
      : t.worktreePath || versionWorkspace(p, t.version);
  } else if (input.term || require('./structured-chat').validId(input.sid)) {
    const {project,task,term}=require('./candidate-chat').chatTarget(hub,input);
    if (input.linkedSid && (!term || hub.termSessionId(term) !== input.linkedSid)) throw Error('연결된 대화가 변경되었습니다.');
    cwd=input.candidate ? await hub.projectCandidates.directory(project,task,input.candidate) : project.cwd;
  } else if (input.sid && !hub.projects.hidden().has(input.sid)) {
    const term = hub.terms && [...hub.terms.values()].find(t =>
      t.exited === null && !t.meta?.remoteRun && hub.termSessionId?.(t) === input.sid);
    cwd = hub.geminiChat?.load(input.sid)?.cwd || term?.cwd || hub.index.get(input.sid)?.cwd;
  }
  if (!cwd) throw Error('연결된 로컬 작업 폴더를 확인하세요.');
  const root = await fs.realpath(cwd);
  await hub.workspaceExecution.plan({ folders: { primaryCwd: root, referenceDirs: [] }, cwd: root });
  return root;
}

async function isolate(root) {
  const { root: repo, commit } = await candidateBaseline(root);
  require('./git-internal-paths').assertOutside(repo);
  const parent = path.join(repo, '.hub-worktrees');
  await fs.mkdir(parent, { recursive: true });
  if (path.relative(parent, await fs.realpath(parent))) throw Error('작업 폴더가 외부에 연결되어 있습니다.');
  const id = randomUUID().slice(0, 8);
  const dest = path.join(parent, 'task-' + id);
  if (await fs.stat(dest).catch(() => null)) throw Error('작업 폴더가 이미 있습니다.');
  const created = await ensureTaskWorktree(repo, id);
  if (!created || (await candidateBaseline(created)).commit !== commit) throw Error('독립 작업 폴더 생성에 실패했습니다.');
  const cwd = path.join(created, path.relative(repo, root));
  if (!(await fs.stat(cwd)).isDirectory()) throw Error('마지막 커밋에 해당하는 폴더가 없습니다.');
  return { cwd, commit, branch: 'hub-task/' + id };
}
module.exports = { workspace, isolate };
