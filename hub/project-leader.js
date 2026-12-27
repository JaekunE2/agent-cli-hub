'use strict';

const { VERSION_RE, MODEL_RE, efforts } = require('./project-validation');
const { isProjectApi, cleanProjectApi } = require('./project-providers');
const review = require('./project-plan-review');
const outcome = require('./project-leader-outcome');
const planningAgents = ['codex', 'claude', 'agy'];
const canPlan = (agent,cursor) => planningAgents.includes(agent) || (agent==='cursor' && !!cursor);

function leaderDefaults(project, settings, cursor) {
  if (!settings && project.agent === 'cursor' && project.execution?.plan) settings = project.execution.plan;
  if (isProjectApi(settings?.agent)) return settings;
  const agent = settings?.agent || project.agent || 'codex';
  if (!canPlan(agent,cursor)) return { agent: '' };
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

function projectLeader(projects, plan, dispatch, createVersion, validateAccount, providerSummary, taskActivity, cursorPlan=false, versionSource, hub) {
  function effectiveLeaderSettings(project,settings,cursor){
    const config=leaderDefaults(project,settings,cursor);
    const auto=require('./project-auto-model');
    if(!settings && project.autoModel && project.agent!=='cursor' && auto.automatic(project,config)){
      Object.assign(config,{model:'',effort:''});
    }
    return config;
  }
  const active = new Map();
  if(hub)hub.leaderPlanCount=()=>active.size;
  const historyIds = new WeakMap();
  const getProject = id => projects.getProject ? projects.getProject(id) : projects.list().find(project => project.id === id);
  const {shortId,historyFeed}=require('./project-leader-feed');
  const feed=historyFeed();
  const replyKeys = new WeakMap();
  const describe = (project, turn, activityCards, cache, activity) => {
    const state = turn.state === 'planning' && active.get(project.id)!==turn.id ? 'interrupted' : turn.state;
    const byId = cache?.index || new Map(project.tasks.map(task => [task.id, task]));
    const cards = (turn.taskIds || []).flatMap(id => {
      const task = byId.get(id);
      return task ? [{ id, title: task.title, stage: task.stage, ...outcome.stateOf(task,byId),
        ...(task.mergeCommit && {commit:task.mergeCommit.slice(0,10)}),
        ...(task.writePaths && { writePaths: task.writePaths }), ...(task.reviewStatus && { reviewStatus: task.reviewStatus }),
        ...(task.checks && { checks: task.checks, reviewStatus: task.reviewStatus, reviewPaused: task.reviewPaused,
          ...(task.earlyReview && { earlyReview: task.earlyReview.map(g => ({ ok: g.ok, finishedAt: g.finishedAt,
            items: g.items.map(({ id, reason }) => ({ id, reason })) })) }),
          checkResults: (task.reviewRun?.verification?.items || task.checkResults)?.map(({ id, verdict, reason, startedAt }) => ({ id, verdict, reason, startedAt })) }),
        activity: activityCards?.get(id) === turn.id ? activity?.get(id) : undefined }] : [];
    });
    const { blueprint, approvedFiles, ...view } = turn;
    if (!blueprint) {
      if(view.dispatchError){
        if(turn.taskIds.some(id=>outcome.available(byId.get(id),turn.id)))view.retryRevision=project.revision;
        else delete view.dispatchError;
      }
      return { ...view,state,cards };
    }
    const changes=review.changed(project,turn,effectiveLeaderSettings(project,projects.leaderSettings(project.id),cursorPlan),cache);
    return { ...view,state,cards,pendingApproval:true,planRevision:turn.planRevision||0,
      before:blueprint.tasks.map(t=>t.planTarget || null),
      choices:blueprint.tasks.map(t=>t.aiChoice),
      details:blueprint.tasks.map(t=>t.detail),stale:!!changes.length,changes };
  };
  const findVersion = (project, version) => project.versions?.find(item => item.number === version);
  const versionStamp = version => JSON.stringify([version?.workspace, version?.snapshotId, version?.completedCommit]);

  return async (method, input) => {
    const project = getProject(input?.projectId);
    if (!project) return { status: 404, error: '프로젝트를 찾을 수 없습니다.' };
    const history = projects.leaderTurns(project.id);
    const settings = projects.leaderSettings(project.id);
    const readSettings = stored => {
      const effective = effectiveLeaderSettings(project, stored,cursorPlan);
      return { planApproval:true, planEditing:true, planSelection:true, cursorPlan, settings: stored, effectiveAgent: effective.agent, effectiveSettings: effective.agent ? providerSummary?.(effective) : effective };
    };
    if (method === 'GET') {
      const {turns,activityCards,waitingIds}=require('./project-attention').visible(history,project.tasks);
      // UI polling may reuse the stable turn list. Live session output can change without a board write.
      if (history.length && !historyIds.has(history)) historyIds.set(history,require('node:crypto').randomUUID());
      const response={ status:200,...readSettings(settings) };
      if(input.receipt!=null)response.receipt=require('./project-receipt')(project,history,input.receipt,input.version||'',active.get(project.id));
      const activity=new Map();
      if (taskActivity && activityCards.size) {
        for (const task of project.tasks) if (activityCards.has(task.id)) activity.set(task.id,taskActivity(project,task));
      }
      const keys=[];
      for(const turn of turns)if(turn.reply){
        if(!replyKeys.has(turn))replyKeys.set(turn,shortId([turn.id,turn.reply,turn.planRevision,turn.state]));
        keys.push(replyKeys.get(turn));
      }
      for(const [id,info] of activity){
        const reply=info?.messages?.findLast(m=>m.role==='assistant');
        if(reply||info?.question)keys.push(shortId([id,reply?.text,info.question]));
      }
      if(input.compact===true){
        const summary={pending:turns.filter(t=>t.blueprint).map(t=>t.id),planning:!!active.get(project.id),count:history.length,visibleCount:turns.length,waitingIds};
        const tag=shortId([project.id,summary,keys,settings]);
        if(input.since===tag)return {...response,turnsRevision:tag,unchanged:true};
        return {...response,summary,turnsRevision:tag,replyKeys:keys};
      }
      const cache=new Map();
      cache.index=new Map(project.tasks.map(t=>[t.id,t]));
      const result=feed({input,project,turns,activity,owners:activityCards,
        base:shortId([historyIds.get(history),project.revision,active.get(project.id),settings]),
        view:turn=>describe(project,turn,activityCards,cache,activity)});
      return {...response,...result,...(!result.unchanged && {replyKeys:keys})};
    }
    if (method === 'PUT') {
      if(active.has(project.id))return {status:409,error:'요청 처리 후 실행 설정을 변경하세요.'};
      const next = input.settings;
      if (next !== null && !isProjectApi(next?.agent) && (!next || !canPlan(next.agent,cursorPlan) || (next.agent==='cursor' && ((next.account && next.account!=='inherit') || next.effort)) || typeof next.account !== 'string' || next.account.length > 160
        || typeof next.model !== 'string' || !MODEL_RE.test(next.model) || !efforts.includes(next.effort))) {
        return { status: 400, error: '메인 에이전트 실행 설정을 확인하세요.' };
      }
      try {
        const clean = next && (isProjectApi(next.agent) ? cleanProjectApi(next) : { agent: next.agent, account: next.account, model: next.model, effort: next.effort });
        if (clean) await validateAccount?.(effectiveLeaderSettings(project, clean,cursorPlan));
        projects.saveLeaderSettings(project.id, clean);
        return { status: 200, ...readSettings(clean) };
      } catch (error) { return { status: 400, error: error.message }; }
    }

    if(project.archivedAt && input.decision!=='discard')return {status:409,error:'프로젝트를 복원한 후 요청하세요.'};
    const { id, version = '', taskSize = 'auto' } = input;
    if (!require('./project-checks').sizes.includes(taskSize)) return { status: 400, error: '작업 크기를 확인하세요.' };
    if(input.decision==='approve-selected' && !Array.isArray(input.selectedIds))return {status:400,error:'실행 범위를 확인하세요.'};
    const decision = input.decision==='approve-selected'?'approve':input.decision;
    const saved = decision && history.find(t => t.id === id);
    if (decision && (!['approve','discard','edit','dispatch'].includes(decision) || !saved || saved.version !== version))
      return {status:400,error:'승인할 계획을 확인하세요.'};
    const prompt = saved ? saved.prompt : typeof input.prompt === 'string' ? input.prompt.trim() : '';
    const target = findVersion(project, version);
    if (!/^[a-f0-9]{32}$/.test(id || '') || !prompt || prompt.length > 6000 || typeof version !== 'string' || (decision!=='discard' && version && !target)) {
      return { status: 400, error: '요청 내용과 작업 버전을 확인하세요.' };
    }
    const prior = history.find(turn => turn.id === id);
    if(decision==='dispatch') {
      if(active.has(project.id)||saved.state!=='delegated'||!saved.dispatchError||
          input.revision!==project.revision||!saved.taskIds.some(key=>outcome.available(project.tasks.find(t=>t.id===key),id)))
        return {status:409,error:'배정 상태가 변경됐습니다. 현재 작업을 확인하세요.'};
      active.set(project.id,id);
      try{
        const updated=await outcome.dispatchTurn(projects,project,saved,dispatch,true);
        if(updated===saved)return {status:409,error:'이미 배정 중입니다.'};
        return {status:200,turn:describe(getProject(project.id)||project,updated)};
      }finally{active.delete(project.id)}
    }
    if (decision && !saved.blueprint) {
      if(saved.state==='delegated' && decision==='approve' &&
          ((saved.planRevision||0)!==(input.planRevision??0) ||
           JSON.stringify(saved.selectedIds)!==JSON.stringify(input.selectedIds)))
        return {status:409,error:'이미 다른 범위로 실행했습니다. 등록된 작업을 확인하세요.'};
      if ((saved.state==='delegated' && decision==='approve') || (saved.state==='discarded' && decision==='discard'))
        return {status:200,turn:describe(project,saved)};
      if(saved.state==='delegated' || saved.state==='discarded')
        return {status:409,error:saved.state==='delegated'?'이미 실행이 요청된 계획입니다.':'이미 취소된 계획입니다.'};
      return {status:409,error:'저장된 실행 계획이 없습니다.'};
    }
    if (!decision && prior) return prior.prompt === prompt && prior.version === version && (prior.taskSize || 'auto') === taskSize
      ? { status: 200, turn: describe(project, prior) } : { status: 409, error: '이미 접수된 요청입니다.' };
    if (active.has(project.id)) return { status: 409, error: '이전 요청을 처리 중입니다.' };
    if(saved && (saved.planRevision||0)!==(input.planRevision??0))
      return {status:409,error:'다른 화면에서 계획이 수정됐습니다. 최신 계획을 확인하세요.'};
    if (decision === 'discard') {
      const {blueprint,...turn} = saved;
      turn.state = 'discarded';
      projects.saveLeaderTurn(project.id,turn);
      return {status:200,turn:describe(project,turn)};
    }
    const effective = effectiveLeaderSettings(project, settings,cursorPlan);
    if (saved) {
      const changes=review.changed(project,saved,effective);
      if(changes.length)return {status:409,error:changes.join(', ')+' 변경됨 · 계획을 다시 요청하세요.'};
      if(decision==='edit'){
        try {
          const updated=review.revise(saved,input.edit);
          projects.saveLeaderTurn(project.id,updated);
          return {status:200,turn:describe(project,updated)};
        } catch(error){return {status:400,error:error.message}}
      }
    }
    if (!effective.agent) return { status: 400, error: '메인 에이전트 실행 설정에서 설계용 CLI 또는 API를 선택하세요.' };

    const turn = saved ? {...saved} : { id, version, prompt, ...(taskSize !== 'auto' && { taskSize }), at: Date.now(), state: 'planning' };
    if(!saved)turn.decisionVersion=require('./project-harness').decisionVersion(project);
    delete turn.blueprint;
    let approved;
    if(saved){
      try { approved=review.selected(saved.blueprint.tasks,input.selectedIds); }
      catch(error){return {status:400,error:error.message}}
      if(input.selectedIds!==undefined)turn.selectedIds=input.selectedIds;
      turn.omitted=saved.blueprint.tasks.filter(t=>!approved.includes(t)).map(t=>t.title);
      turn.approvedAt=Date.now();
    }
    active.set(project.id,id);
    try {
      if (saved) turn.approvedFiles=await require('./project-plan-guard').verify(project,saved,approved,versionSource);
      else projects.saveLeaderTurn(project.id, turn);
      const context = history.filter(item=>item.id!==turn.id && item.state!=='discarded'
        && (item.targetVersion || item.version || '')===version).slice(-8).map(item => ({ version: item.version, targetVersion: item.targetVersion, request: item.prompt.slice(0, 1500),
        reply: item.reply?.slice(0, 1500), intent: item.intent }));
      const result = saved ? {intent:'run',reply:'승인한 계획을 등록했습니다.',tasks:approved,
        versionRequest:saved.versionProposal || ''} : await plan(project, target, prompt, context, effective, taskSize, project.planFirst || input.planFirst === true);
      if(!saved && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(result.sessionId||''))
        projects.remember?.([{projectId:project.id,version,sessionId:result.sessionId,agent:effective.agent,usageRole:'plan',tokens:result.tokens}]);
      if ((project.planFirst || input.planFirst === true) && !saved && result.intent === 'run') {
        result.intent = 'plan';
        result.reply = '계획을 검토하고 승인하면 실행합니다.';
      }
      if (result.intent === 'plan' && (result.tasks.length || result.versionRequest))
        turn.blueprint = {tasks:result.tasks,revision:project.revision,executor:effective,basis:review.basis(project,version),
          files:await require('./project-plan-guard').capture(project,version,result.tasks,versionSource)};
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
      if(saved && (review.changed(latest,saved,effective).length ||
          projects.leaderTurns(project.id).find(item=>item.id===id)?.planRevision!==saved.planRevision))
        throw Error('검토 중 계획이 변경되었습니다. 다시 확인하세요.');
      if (result.intent === 'run' && (result.tasks.length || result.versionRequest)) {
        if ((!saved && latest.planFirst && !project.planFirst) || latest.autoModel !== project.autoModel
          || latest.agent !== project.agent || latest.account !== project.account || latest.cwd !== project.cwd || JSON.stringify(latest.execution) !== JSON.stringify(project.execution)
          || (version && versionStamp(findVersion(latest, version)) !== versionStamp(target))) {
          throw new Error('요청 처리 중 프로젝트가 변경되었습니다. 최신 카드 기준으로 다시 요청하세요.');
        }
        if (project.execution?.leaderCards) {
          const owner = project.autoModel && !settings && project.agent===effective.agent
            ? {agent:effective.agent, account:effective.account}
            : require('./project-execution-settings').assign(effective);
          result.tasks = result.tasks.map(task => task.planTarget ? task : { ...task, ...owner });
        }
        if (result.versionRequest) {
          const targetVersion = newVersionNumber(latest, version, result.versionRequest);
          const savedTurn = { ...turn, targetVersion, state: 'delegated', taskIds: result.tasks.map(task => task.id) };
          if (result.tasks.some(task => task.planTarget)) throw new Error('새 버전에는 새 작업만 등록할 수 있습니다.');
          await createVersion(latest, version, targetVersion, result.tasks, savedTurn);
          const recorded=savedTurn.taskIds.length?await outcome.dispatchTurn(projects,latest,savedTurn,dispatch):savedTurn;
          return { status: 200, turn: describe(getProject(project.id) || latest, recorded) };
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
            return { ...card, title: task.title, detail: task.detail, aiChoice: task.aiChoice, ...(task.checks && { checks: task.checks }),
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
        const recorded=await outcome.dispatchTurn(projects,latest,savedTurn,dispatch);
        return { status: 200, turn: describe(getProject(project.id) || latest, recorded) };
      }
      projects.saveLeaderTurn(project.id, turn);
      return { status: 200, turn: describe(latest, turn) };
    } catch (error) {
      if (saved) return {status:409,error:error.message};
      delete turn.blueprint;
      const failed = { ...turn, state: 'failed', reply: error.message || '요청을 처리하지 못했습니다.' };
      if (getProject(project.id)) projects.saveLeaderTurn(project.id, failed);
      return { status: 200, turn: failed };
    } finally { active.delete(project.id); }
  };
}

module.exports = projectLeader;
