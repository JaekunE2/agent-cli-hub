'use strict';
module.exports=function events(api,core){
  return async function pollEvents(item,data,now,source,initial=false){
    const {id,trigger,overlap,eventSeen:seen,eventPending:pending}=item;
    const {event,target}=trigger;
    const linked=event==='failed'||event==='succeeded';
    const parent=linked&&data.schedules.some(s=>s.id===target&&s.state!=='archived');
    const values=linked?[]:event==='file'?await core.scheduleFiles(target):await source(event,target,initial);
    if(!values)return;
    const runs=data.runs.filter(r=>r.scheduleId===id||linked&&r.scheduleId===target)
      .map(({id,scheduleId,status,retryOf,reason})=>({id,scheduleId,status,retryOf,reason}));
    const update=api.call('events',{id,trigger,overlap,seen,pending,initial,values,parent,runs});
    if(update.eventData){
      const run=api.admit(data,item,'event',now,now);
      if(update.parentRunId)Object.assign(run,{parentRunId:update.parentRunId,parentScheduleId:target});
      run.eventData=update.eventData;
      item.lastConsumedAt=run.createdAt;
    }
    if(update.pending)item.eventPending=update.pending;
    else delete item.eventPending;
    item.eventSeen=update.seen;
    delete item.eventError;
  };
};
