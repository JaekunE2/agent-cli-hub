'use strict';
const {dependencies}=require('./project-dependencies');
const {redactSecrets}=require('./ai-delegation');

function available(task,turnId){
  return task?.leaderTurnId===turnId && task.stage==='planned' && !task.lastRun && !task.termId &&
    !task.launchBlock && !task.reviewPaused && !task.autoExclude;
}
function stateOf(task,byId) {
  const waiting=task.reviewStatus==='awaiting-input';
  const blocked=!!(task.launchBlock || task.reviewPaused || waiting ||
    task.scopeAlert || task.reviewStatus==='merge-blocked');
  let reason=task.launchBlock?.message || (waiting||blocked?task.reviewNote:'');
  if(!reason && task.scopeAlert)reason='할당된 파일 범위를 벗어난 변경';
  let needs=[];
  if(task.stage==='planned' && !blocked) {
    needs=dependencies(task,byId).filter(id=>byId.get(id)?.stage!=='done');
    reason=task.autoExclude?'자동 실행 제외':needs.length?
      '선행 작업 대기 · '+needs.map(id=>byId.get(id)?.title||'삭제된 작업').join(', '):
      task.dispatchWait?.message || '';
  }
  return {blocked,reason:redactSecrets(reason||'').slice(0,500),...(needs.length && {needs})};
}

async function dispatchTurn(projects,project,turn,dispatch,retry=false){
  const next={...turn};
  delete next.dispatchError;
  try {
    const result=await dispatch(project.id,retry?turn.id:undefined);
    if(result?.busy)return turn;
    if(result?.error)throw Error(result.error);
  } catch(error) {
    next.dispatchError=redactSecrets(error.message||'실행 배정 실패').slice(0,400);
  }
  if(turn.dispatchError!==next.dispatchError){
    try{projects.saveLeaderTurn(project.id,next)}
    catch{console.error('[project-leader] failed to record dispatch status')}
  }
  return next;
}
module.exports={available,stateOf,dispatchTurn};
