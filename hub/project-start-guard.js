'use strict';
const {dependencies,children}=require('./project-dependencies');

function signature(p,t){
  const parent=p.tasks.find(item=>item.id===t.parentId);
  const config=x=>x && [x.agent,x.account,x.model,x.effort,x.title,x.detail,x.after,x.role];
  return require('node:crypto').createHash('sha256').update(JSON.stringify([
    p.cwd,p.goal,p.decisions,p.execution,p.autoModel,p.autopilot,p.pausedAt,p.archivedAt,
    p.mcpFallbackAgent,p.useWiki,config(p),config(parent),config(t),
    require('./version-files').versionWorkspace(p,t.version),t.parentId,t.version,t.worktreePath,
    t.kind,t.apiExecution,t.aiChoice,t.checks,t.writePaths,t.leaderTurnId,t.autoExclude,
    t.reviewPaused,t.reviewStatus,t.stage,t.termId,t.lastRun?.startedAt
  ])).digest('hex');
}

function conflict(hub,p,t,starting){
  if(!t || p.archivedAt || hub.deletingProjects?.has(p.id))return '프로젝트나 작업을 시작할 수 없습니다.';
  if(hub.projects.hasUnconfirmedSubChat?.(p.id,t.id))return '미확인 실행 상태를 확인하세요.';
  if((p.autopilot || t.leaderTurnId || p.maxConcurrent) &&
    !require('./project-capacity').freeSlots(hub,p,t.id))
    return '동시 실행 한도에 도달했습니다. 진행 중인 작업이 끝난 뒤 다시 시도하세요.';
  const index=new Map(p.tasks.map(row=>[row.id,row]));
  if(dependencies(t,index).some(id=>index.get(id)?.stage!=='done'))
    return '선행 작업이 완료되면 시작할 수 있습니다.';
  if(t.stage==='planned'){
    if(children(p).has(t.id))return '하위 작업 완료 후 검토';
    if(t.dispatchWait && !t.autoExclude && (p.autopilot || t.leaderTurnId))return t.dispatchWait.message;
  }
  if(t.reviewStatus==='retry-queued')return '수정 작업이 이미 실행 대기 중입니다.';
  const active=p.tasks.map(row=>starting.has(p.id+':'+row.id)?{...row,stage:'doing'}:row);
  return require('./project-dispatch').owner(p,t,active)?.message ||
    require('./project-writer').conflict(hub,p,t,starting);
}

function recheck(hub,p,t,starting,basis){
  return conflict(hub,p,t,starting) || (signature(p,t)!==basis ? '실행 준비 중 작업이나 설정이 바뀌었습니다. 다시 실행하세요.' : '');
}
module.exports={conflict,signature,recheck};
