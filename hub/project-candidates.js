'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { versionWorkspace } = require('./version-files');
const { testFile, cleanWorkspaceCommit } = require('./project-verification');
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
    if(run.path) await verifyTest(run,candidate);
    if(run.screen) await require('./candidate-screen').verify(hub,run,candidate);
  }

  async function verifyTest(run, candidate) {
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

  function repairPrompt(run,row) {
    const failures=row.screen?.devices.filter(d=>!d.passed).map(d=>({
      device:d.device,overflow:d.overflow,error:d.error,incidents:d.incidents?.slice(0,5)
    }));
    return [run.prompt,'이전 시안의 검증이 실패했습니다. 기존 변경을 유지하고 실패한 부분만 수정하세요.',
      run.path && '공통 검증 파일 '+run.path, failures?.length && JSON.stringify(failures)].filter(Boolean).join('\n');
  }

  async function runCandidate(run, candidate, target) {
    try {
      if (!target && candidate.state==='checking') {
        if(run.path) require('./candidate-recovery').restoreCheck(hub,run,candidate);
        if(run.screen) await require('./candidate-screen').verify(hub,run,candidate);
        candidate.state='done';
        return;
      }
      if (target) {
        const relative=path.relative(run.base.root,run.cwd);
        if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) throw Error('작업 폴더가 저장소 밖에 있습니다.');
        const previous=run.candidates.find(row=>row.id===(candidate.repairOf || candidate.refinement?.base));
        const tree = await candidateWorktree(run.base.root, candidate.dir, previous?.commit || run.base.commit);
        candidate.dir = path.join(tree,relative);
        if (path.relative(candidate.dir,await fs.realpath(candidate.dir))) throw Error('후보 작업 폴더가 외부에 연결되어 있습니다.');
        if (run.path && (await testFile(candidate.dir,run.path)).digest !== run.digest) throw Error('공통 테스트를 먼저 커밋하세요.');
        candidate.structured=!!target.structured;
        candidate.agentId=target.id;
        const {refinePrompt,direction,...spec}=target;
        if(!target.structured)candidate.accountId=target.accountId;
        const prompt=refinePrompt || (previous ? repairPrompt(run,previous) : run.prompt);
        save(run);
        runner.start({ ...spec, runId: candidate.id, cwd: candidate.dir, guarded: true, timeoutMs: 900000, stdinText: direction ? prompt+'\n이 후보에만 적용할 지시\n'+direction : prompt });
      }
      while (true) {
        const evidence = runner.recover(candidate.id,{candidate:true,sessionId:candidate.sessionId,primaryCwd:candidate.dir,startedAt:run.startedAt});
        const observedTerm=evidence.termId || evidence.result?.termId;
        if (!target && observedTerm) {
          const term = hub.terms.get(String(observedTerm));
          if (!term || !term.cwd || path.relative(candidate.dir,term.cwd) || term.meta?.scheduleRun?.id!==candidate.id)
            throw Error('이전 실행의 작업 폴더와 세션을 확인할 수 없습니다.');
        }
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
      if (candidate.structured && hub.structuredChat.load(candidate.sessionId)?.pendingQuestions?.length) {
        throw new Error('후보 대화에 답변을 기다리는 질문이 있습니다.');
      }
      Object.assign(candidate, await commitCandidate(candidate.dir, run.base.commit));
      if (run.candidates.some(row=>row.id===(candidate.repairOf || candidate.refinement?.base) && row.commit===candidate.commit)) {
        throw Error('수정 후 변경된 파일이 없습니다.');
      }
      if (!candidate.fileCount) throw new Error('변경된 파일이 없습니다.');
      candidate.state = 'checking';
      save(run);
      await verifyCandidate(run, candidate);
      candidate.state = 'done';
      if (run.repair && target && !candidate.repairOf && !candidate.refinement && candidate.check==='fail') {
        const retry={id:randomUUID(),repairOf:candidate.id,label:candidate.label+' · 재수정',state:'running',
          dir:path.join(run.base.root,'.hub-worktrees',`compare-${run.id}-${run.candidates.length+1}`)};
        run.candidates.push(retry);
        save(run);
        await runCandidate(run,retry,target);
      }
    } catch (error) {
      if (candidate.check==='pass') candidate.check='unknown';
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
    const choices=require('./candidate-targets').targets(hub,options(),input);
    active.add(key);
    try {
      const cwd = workspace(project, task);
      if (!cwd) throw new Error('작업 폴더를 먼저 여세요.');
      const base = await candidateBaseline(cwd);
      const screen = require('./candidate-screen').settings(input.screen);
      const test = screen && !input.path ? null : await testFile(cwd, input.path);
      const id = randomUUID();
      require('./git-internal-paths').assertOutside(base.root);
      const parent = path.join(base.root, '.hub-worktrees');
      await fs.mkdir(parent, { recursive: true });
      const realParent = await fs.realpath(parent);
      if (path.relative(parent, realParent)) throw new Error('후보 작업 폴더가 저장소 밖으로 연결돼 있습니다.');
      const run = { id, startedAt:new Date().toISOString(), ownerPort:hub.port, chatScope:project.chatScope, project: project.id, task: task.id, version: task.version || '', cwd, base, state: 'running',
        screen, repair:input.repair===true, path: test?.relative, digest: test?.digest, behavior: `${task.title} 공통 테스트`.slice(0, 500),
        prompt: [task.title, task.detail, '이 후보 작업 폴더만 수정하세요.',
          test && '공통 검증 파일 '+test.relative+'는 그대로 두세요.',
          screen && 'PC와 모바일 화면 검증 조건 '+require('./candidate-screen').instructions(screen)].filter(Boolean).join('\n'),
        candidates: choices.map((choice, index) => ({ id: randomUUID(), label: choice.label, state: 'running',
          dir: path.join(parent, `compare-${id}-${index + 1}`) })) };
      save(run);
      watch(run,key,choices);
    } catch (error) { active.delete(key); throw error; }
  }

  function watch(run,key,choices) {
    const pending=run.candidates.map((row,i)=>['running','checking'].includes(row.state)
      ? runCandidate(run,row,choices?.[i]) : null);
    void Promise.all(pending).then(()=>{run.state='done';save(run);})
      .catch(err=>console.error('[project-candidates]',err.code || err.name))
      .finally(()=>active.delete(key));
  }

  function resume() {
    return require('./candidate-recovery').recoverRuns(hub,(run,name)=>{
      const key=file(run.project,run.task);
      if(path.basename(key)!==name || active.has(key) || readJsonSafe(key)?.id!==run.id) return;
      active.add(key);
      watch(run,key);
    });
  }

  function view(project, task) {
    const run = load(project, task);
    if (!run) return { options: options(), preferredPath: hub.verificationRuns?.forTask(project.id, task.id)
      .find(item => item.kind === 'behavior' && item.status === 'pass')?.path };
    const state = run.state === 'running' && !active.has(file(project.id, task.id)) ? 'interrupted' : run.state;
    return { options: options(), run: { id: run.id, state, path: run.path, screen:run.screen, applied: run.applied,
      candidates: run.candidates.map(({ dir, ...candidate }) => candidate) } };
  }

  async function apply(project, task, input) {
    const run = load(project, task), key = file(project.id, task.id);
    if (!run || run.id !== input.id || run.state !== 'done' || run.applied || active.has(key) ||
        run.version !== (task.version || '') || workspace(project, task) !== run.cwd ||
        ['doing', 'review', 'merge'].includes(task.stage)) throw new Error('카드와 비교 결과의 현재 상태를 확인하세요.');
    const candidate = run.candidates.find(row => row.id === input.candidateId);
    if (candidate?.state !== 'done' || candidate.check !== 'pass' || run.screen && !candidate.screen?.passed) throw new Error('공통 테스트를 통과한 후보를 선택하세요.');
    active.add(key);
    try {
      const latest = hub.projects?.list().find(item => item.id === project.id);
      const latestTask = latest?.tasks.find(item => item.id === task.id);
      if (project.chatScope) {
        const current = await require('./candidate-chat').chatScope(hub,project.chatScope,'apply');
        if (current.project.id !== project.id) throw Error('연결된 대화가 변경되었습니다.');
      } else if (hub.projects && (!latestTask || (latestTask.version || '') !== run.version || workspace(latest, latestTask) !== run.cwd ||
          ['doing', 'review', 'merge'].includes(latestTask.stage))) {
        throw new Error('이 카드의 실행이 끝난 뒤 후보를 적용하세요.');
      }
      await checkDirectory(candidate);
      await applyCandidate(run.cwd, run.base, candidate.commit);
      run.applied = candidate.id;
      save(run);
    } finally { active.delete(key); }
  }
  async function refine(project,task,input) {
    const run=load(project,task),key=file(project.id,task.id);
    if (!run || run.id!==input.id || run.state!=='done' || run.applied || active.has(key) ||
        run.version!==(task.version || '') || run.cwd!==workspace(project,task)) throw Error('현재 비교 상태를 확인하세요.');
    active.add(key);
    try {
      const {row,target}=await require('./candidate-refine')(run,input,options(),checkDirectory);
      const base=run.candidates.find(c=>c.id===input.base);
      const account=input.account ?? (base.agentId===target.id ? base.accountId : undefined);
      const chosen=require('./candidate-targets').choose(hub,target,account);
      run.state='running';
      run.candidates.push(row);
      save(run);
      const choices=[];
      choices[run.candidates.length-1]=chosen;
      watch(run,key,choices);
    } catch(error) { active.delete(key); throw error; }
  }
  async function combine(project,task,input) {
    const run=load(project,task),key=file(project.id,task.id);
    if (!run || run.id!==input.id || run.state!=='done' || run.applied || active.has(key) ||
        run.version!==(task.version || '') || run.cwd!==workspace(project,task)) throw Error('현재 비교 상태를 확인하세요.');
    active.add(key);
    try {
      await require('./project-candidate-combine')(run,input,verifyCandidate);
      save(run);
    } finally {active.delete(key);}
  }
  function diff(project, task, id) {
    const run = load(project, task);
    const candidate = run?.candidates.find(row => row.id === id);
    if (!candidate?.commit) throw new Error('후보의 변경 파일이 아직 준비되지 않았습니다.');
    return candidateDiff(run.base.root, run.base.commit, candidate.commit);
  }
  async function checkDirectory(candidate) {
    if (await cleanWorkspaceCommit(candidate.dir) !== candidate.commit) {
      throw Error('검증 후 후보 폴더가 바뀌었습니다. 다시 비교하세요.');
    }
    return candidate.dir;
  }
  async function directory(project, task, id) {
    const run = load(project, task);
    if (run?.state !== 'done' || run.version !== (task.version || '') || run.cwd !== workspace(project, task)) return;
    const selected = run.candidates.find(c => c.id === id && c.commit);
    if (selected) return checkDirectory(selected);
  }
  return { start, view, apply, diff, directory, combine, refine, resume };
}

module.exports = { createProjectCandidates };
