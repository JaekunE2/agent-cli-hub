'use strict';
module.exports=function schedule(core,runOps,require,error,UUID){
  function call(op,payload){
    const out=JSON.parse(core.scheduleDecision(op,JSON.stringify(payload)));
    if(out.error)throw error('INVALID_TRIGGER',out.error);
    return out.result;
  }
  const ops=runOps(call,core,require);
  const nextSlot=(trigger,from,opts)=>call('slot',{trigger,from,distant:!!opts?.allowDistant});
  const latestSlot=(trigger,from,through)=>call('slot',{trigger,from,through});
  const normalizeTrigger=(trigger,now)=>call('normalize',{trigger,now});
  function candidates(data){
    const runs=data.runs.map(r=>({id:r.id,scheduleId:r.scheduleId,scheduleRevision:r.scheduleRevision,
      status:r.status,reason:r.reason,verificationStatus:!!r.verificationStatus,app:!!r.targetSnapshot?.appId,
      exitCode:r.exitCode,parentRunId:r.parentRunId,parentScheduleId:r.parentScheduleId}));
    const items=data.schedules.map(s=>({id:s.id,state:s.state,revision:s.revision,trigger:s.trigger,session:s.target?.sessionId}));
    return new Map(call('retry',{runs,items}).map(i=>[runs[i].scheduleId,data.runs[i]]));
  }
  function retrySource(data,id,key){
    const source=candidates(data).get(id);
    if(typeof key!=='string'||!UUID.test(key)||source?.id!==key)
      throw error('SCHEDULE_CONFLICT','실행 상태 또는 선행 작업이 변경되었습니다.');
    return source;
  }
  function validateLink(item,items){
    const row=({id,trigger,state,prompt,target})=>({id,trigger,state,prompt,target});
    call('validate',{item:row(item),items:items.map(row)});
  }
  return {...ops,nextSlot,latestSlot,normalizeTrigger,candidates,retrySource,validateLink,call};
};
