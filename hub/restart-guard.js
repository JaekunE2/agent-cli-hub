'use strict';

module.exports=function restartGuard(hub){
  const count=(rows,test)=>Array.from(rows||[]).filter(test).length;
  const blockers=[
    ['직접 호출·협업', count(hub._sidechatJobs?.values(),j=>j.status==='running')],
    ['API 대화',Object.keys(hub.structuredChat?.activeStates?.()||{}).length],
    ['프로젝트 준비',hub.projectStartCount?.()],
    ['계획·버전 작업',hub.projectPlanCount?.()],
    ['리더 설계',hub.leaderPlanCount?.()],
    ['자동 실행·검토',hub.projectWorkCount?.()],
    ['원격 요청',hub.pendingProjectRequests?.()],
    ['계정 전환',Number(!!hub.isSwitchingAccount?.())],
    ['터미널 전송',count(hub.terms?.values(),t=>t._projectDispatchPending || t._promptSubmission ||
      t.meta?.queuedChat?.some(q=>q.sending))],
    ['터미널 요청',hub.terminalRequestCount?.()],
  ].filter(([,n])=>n>0).map(([label,count])=>({label,count}));
  return {blockers,safeToRestart:!blockers.length,...(blockers.length && {
    error:'진행 중인 작업이 끝난 뒤 재시작하세요. '+blockers.map(b=>b.label+' '+b.count+'건').join(', ')
  })};
};
