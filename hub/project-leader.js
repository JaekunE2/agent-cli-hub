'use strict';

const { VERSION_RE, MODEL_RE, efforts } = require('./project-validation');
const { isProjectApi, cleanProjectApi } = require('./project-providers');
const planningAgents = ['codex', 'claude', 'agy'];
const canPlan = agent => planningAgents.includes(agent);

function effectiveLeaderSettings(project, settings) {
  if (isProjectApi(settings?.agent)) return settings;
  const agent = settings?.agent || project.agent || 'codex';
  if (!canPlan(agent)) return { agent: '' };
  const inherit = project.agent === agent;
  return { agent, account: !settings || settings.account === 'inherit' ? (inherit ? project.account : '') : settings.account,
    model: settings?.model || (inherit ? project.model : ''), effort: settings?.effort || (inherit ? project.effort : '') };
}

function compareVersions(a, b) {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

function newVersionNumber(project, source, request) {
  const numbers = (project.versions || []).map(item => item.number);
  let number = request;
  if (request === 'next') {
    const latest = numbers.sort(compareVersions).at(-1);
    const [major, minor, patch] = latest ? latest.split('.').map(Number) : [1, 0, -1];
    number = `${major}.${minor}.${patch + 1}`;
  }
  if (typeof number !== 'string' || !VERSION_RE.test(number)) throw new Error('새 버전 번호를 1.2.0 형식으로 지정하세요.');
  if (numbers.includes(number)) throw new Error(`이미 v${number} 버전이 있습니다.`);
  if (source && compareVersions(number, source) <= 0) throw new Error(`기준 버전 v${source}보다 높은 번호를 지정하세요.`);
  return number;
}

function projectLeader(projects, plan, dispatch, createVersion, validateAccount, providerSummary, taskActivity) {
  const active = new Set();
  const getProject = id => projects.list().find(project => project.id === id);
  const describe = (project, turn, activityCards) => {
    const state = turn.state === 'planning' && !active.has(project.id) ? 'interrupted' : turn.state;
    const byId = new Map(project.tasks.map(task => [task.id, task]));
    const cards = (turn.taskIds || []).flatMap(id => {
      const task = byId.get(id);
      const waiting = task?.reviewStatus === 'awaiting-input';
      return task ? [{ id, title: task.title, stage: task.stage, blocked: Boolean(task.launchBlock || task.reviewPaused || waiting),
        ...(task.writePaths && { writePaths: task.writePaths }), ...(task.reviewStatus && { reviewStatus: task.reviewStatus }),
        ...(task.checks && { checks: task.checks, reviewStatus: task.reviewStatus, reviewPaused: task.reviewPaused,
          ...(task.earlyReview && { earlyReview: task.earlyReview.map(g => ({ ok: g.ok, finishedAt: g.finishedAt,
            items: g.items.map(({ id, reason }) => ({ id, reason })) })) }),
          checkResults: (task.reviewRun?.verification?.items || task.checkResults)?.map(({ verdict, reason }) => ({ verdict, reason })) }),
        reason: task.launchBlock?.message || (task.reviewPaused || waiting ? task.reviewNote : task.dispatchWait?.message || ''),
        activity: activityCards?.get(id) === turn.id ? taskActivity?.(project, task) : undefined }] : [];
    });
    return { ...turn, state, cards };
  };
  const findVersion = (project, version) => project.versions?.find(item => item.number === version);
  const versionStamp = version => JSON.stringify([version?.workspace, version?.snapshotId, version?.completedCommit]);

  return async (method, input) => {
    const project = getProject(input?.projectId);
    if (!project) return { status: 404, error: '프로젝트를 찾을 수 없습니다.' };
    const history = projects.leaderTurns(project.id);
    const settings = projects.leaderSettings(project.id);
    const readSettings = stored => {
      const effective = effectiveLeaderSettings(project, stored);
      return { settings: stored, effectiveAgent: effective.agent, effectiveSettings: effective.agent ? providerSummary?.(effective) : effective };
    };
    if (method === 'GET') {
      const turns = history.slice(-80);
      const activityCards = new Map();
      for (const turn of [...turns].reverse()) {
        for (const card of turn.taskIds || []) {
          if (!activityCards.has(card) && activityCards.size < 24) activityCards.set(card, turn.id);
        }
      }
      return { status: 200, ...readSettings(settings), turns: turns.map(turn => describe(project, turn, activityCards)) };
    }
    if (method === 'PUT') {
      const next = input.settings;
      if (next !== null && !isProjectApi(next?.agent) && (!next || !canPlan(next.agent) || typeof next.account !== 'string' || next.account.length > 160
        || typeof next.model !== 'string' || !MODEL_RE.test(next.model) || !efforts.includes(next.effort))) {
        return { status: 400, error: '메인 에이전트 실행 설정을 확인하세요.' };
      }
      try {
        const clean = next && (isProjectApi(next.agent) ? cleanProjectApi(next) : { agent: next.agent, account: next.account, model: next.model, effort: next.effort });
        if (clean) await validateAccount?.(effectiveLeaderSettings(project, clean));
        projects.saveLeaderSettings(project.id, clean);
        return { status: 200, ...readSettings(clean) };
      } catch (error) { return { status: 400, error: error.message }; }
    }

    const { id, version = '', taskSize = 'auto' } = input;
    if (!require('./project-checks').sizes.includes(taskSize)) return { status: 400, error: '작업 크기를 확인하세요.' };
    const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
    const target = findVersion(project, version);
    if (!/^[a-f0-9]{32}$/.test(id || '') || !prompt || prompt.length > 6000 || typeof version !== 'string' || (version && !target)) {
      return { status: 400, error: '요청 내용과 작업 버전을 확인하세요.' };
    }
    const prior = history.find(turn => turn.id === id);
    if (prior) return prior.prompt === prompt && prior.version === version && (prior.taskSize || 'auto') === taskSize
      ? { status: 200, turn: describe(project, prior) } : { status: 409, error: '이미 접수된 요청입니다.' };
    if (active.has(project.id)) return { status: 409, error: '이전 요청을 처리 중입니다.' };
    const effective = effectiveLeaderSettings(project, settings);
    if (!effective.agent) return { status: 400, error: '메인 에이전트 실행 설정에서 설계용 CLI 또는 API를 선택하세요.' };

    const turn = { id, version, prompt, ...(taskSize !== 'auto' && { taskSize }), at: Date.now(), state: 'planning' };
    active.add(project.id);
    try {
      projects.saveLeaderTurn(project.id, turn);
      const context = history.slice(-8).map(item => ({ version: item.version, targetVersion: item.targetVersion, request: item.prompt.slice(0, 1500),
        reply: item.reply?.slice(0, 1500), intent: item.intent }));
      const result = await plan(project, target, prompt, context, effective, taskSize);
      Object.assign(turn, { state: 'answered', intent: result.intent, reply: result.reply });
      if (result.intent === 'plan' && result.tasks.length) {
        turn.proposals = result.tasks.map(task => task.title);
        turn.proposalIds = result.tasks.map(task => task.id);
        turn.proposalAfter = result.tasks.map(task => task.after || []);
        if (result.tasks.some(task => task.writePaths)) turn.proposalPaths = result.tasks.map(task => task.writePaths);
        if (taskSize === 'detailed') turn.proposalChecks = result.tasks.map(task => task.checks);
      }
      const latest = getProject(project.id);
      if (!latest) return { status: 404, error: '프로젝트를 찾을 수 없습니다.' };
      if (result.intent === 'plan' && result.versionRequest) turn.versionProposal = newVersionNumber(latest, version, result.versionRequest);
      if (result.intent === 'run' && (result.tasks.length || result.versionRequest)) {
        if (latest.cwd !== project.cwd || JSON.stringify(latest.execution) !== JSON.stringify(project.execution)
          || (version && versionStamp(findVersion(latest, version)) !== versionStamp(target))) {
          throw new Error('요청 처리 중 프로젝트가 변경되었습니다. 최신 카드 기준으로 다시 요청하세요.');
        }
        if (project.execution?.leaderCards) {
          const owner = require('./project-execution-settings').assign(effective);
          result.tasks = result.tasks.map(task => task.planTarget ? task : { ...task, ...owner });
        }
        if (result.versionRequest) {
          const targetVersion = newVersionNumber(latest, version, result.versionRequest);
          const savedTurn = { ...turn, targetVersion, state: 'delegated', taskIds: result.tasks.map(task => task.id) };
          if (result.tasks.some(task => task.planTarget)) throw new Error('새 버전에는 새 작업만 등록할 수 있습니다.');
          await createVersion(latest, version, targetVersion, result.tasks, savedTurn);
          if (savedTurn.taskIds.length) {
            try { await dispatch(latest.id); } catch (error) { console.error('[project-leader-dispatch]', error.message); }
          }
          return { status: 200, turn: describe(getProject(project.id) || latest, savedTurn) };
        }
        if (target?.completedCommit || (target?.snapshotId && !target.workspace)) {
          throw new Error('이 버전의 보관본에서 작업하려면 새 버전을 열고 다시 요청하세요.');
        }
        const existing = new Map(latest.tasks.map(task => [task.id, task]));
        const assigned = new Map(result.tasks.map(task => [task.id, task.planTarget?.id || task.id]));
        const names = new Set(latest.tasks.filter(task => (task.version || '') === version && task.stage !== 'done')
          .map(task => task.title.toLocaleLowerCase()));
        const tasks = result.tasks.map(({ planTarget, ...task }) => {
          if (planTarget) {
            const card = existing.get(planTarget.id);
            if (!card || card.stage !== 'planned' || card.termId || card.lastRun || card.launchBlock || (card.version || '') !== version
              || card.title !== planTarget.title || card.detail !== planTarget.detail
              || JSON.stringify(card.writePaths) !== JSON.stringify(planTarget.writePaths)
              || JSON.stringify(card.checks) !== JSON.stringify(planTarget.checks)) throw new Error('기존 카드가 변경되었습니다. 다시 요청하세요.');
            return { ...card, title: task.title, detail: task.detail, ...(task.checks && { checks: task.checks }),
              ...(task.writePaths && { writePaths: task.writePaths }), autoExclude: false };
          }
          const key = task.title.trim().toLocaleLowerCase();
          if (names.has(key)) throw new Error(`이미 같은 제목의 작업이 있습니다. ${task.title}`);
          names.add(key);
          return { ...task, version, autoExclude: false, after: task.after.map(id => assigned.get(id)) };
        });
        const savedTurn = { ...turn, state: 'delegated', taskIds: tasks.map(task => task.id) };
        const replacements = new Map(tasks.map(task => [task.id, task]));
        projects.save({ ...latest, tasks: latest.tasks.map(task => replacements.get(task.id) || task)
          .concat(tasks.filter(task => !existing.has(task.id))) }, { leaderTurn: savedTurn });
        try { await dispatch(latest.id); } catch (error) { console.error('[project-leader-dispatch]', error.message); }
        return { status: 200, turn: describe(getProject(project.id) || latest, savedTurn) };
      }
      projects.saveLeaderTurn(project.id, turn);
      return { status: 200, turn: describe(latest, turn) };
    } catch (error) {
      const failed = { ...turn, state: 'failed', reply: error.message || '요청을 처리하지 못했습니다.' };
      if (getProject(project.id)) projects.saveLeaderTurn(project.id, failed);
      return { status: 200, turn: failed };
    } finally { active.delete(project.id); }
  };
}

module.exports = projectLeader;
