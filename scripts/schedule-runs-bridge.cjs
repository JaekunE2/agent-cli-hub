'use strict';
module.exports=function runs(call,core,require){
  const summarize=(value,sensitive=[])=>core.scheduleSummary(String(value??''),sensitive.filter(s=>typeof s==='string'));
  const output=codex=>{
    const parser=new core.ScheduleOutput(codex);
    return {feed:chunk=>parser.feed(String(chunk||'')),finish:exit=>parser.finish(exit),
      get result(){return JSON.parse(parser.snapshot())}};
  };
  const classify=({reason,stderr,stdout,failureKind})=>call('failure',{reason,failureKind,
    stderr:String(stderr||'').slice(-32000),stdout:String(stdout||'').slice(-32000)});
  const results={summarize,codexOutput:()=>output(true),cliOutput:()=>output(false),
    failureKind:r=>classify(r).kind,appFailure:r=>classify(r).message};
  const {randomUUID}=require('node:crypto');
  const ownsSlot=r=>core.ownsSlot(r.status||'',r.reason||'');
  function finish(run,status,reason,now,result={},sensitive=[]){
    const {startedAt,finishedAt,exitCode,sessionId,verificationStatus,appOutput}=result;
    const safe={startedAt,finishedAt,exitCode,sessionId,verificationStatus,appOutput,
      outputSummary:summarize(result.outputSummary,sensitive),errorSummary:summarize(result.errorSummary,sensitive)};
    const patch=call('finish',{status,reason,now,result:safe,startedAt:run.startedAt,
      sessionId:run.sessionId,app:!!run.targetSnapshot?.appId});
    Object.assign(run,patch);
    if(result.termId&&run.targetSnapshot)run.targetSnapshot.termId=String(result.termId);
    delete run.cancelRequestedAt;
  }
  function cancelQueued(data,id,reason,now){
    for(const run of data.runs)if(run.scheduleId===id&&run.status==='queued')finish(run,'cancelled',reason,now);
  }
  function decide(item,kind,slot,now,rows){
    const {id,revision,overlap}=item;
    const runs=rows.map(({status,reason})=>({status,reason}));
    return call('admit',{id:randomUUID(),item:{id,revision,overlap},kind,slot,now,runs});
  }
  const newRun=(item,kind,slot,now)=>decide(item,kind,slot,now,[]).run;
  function admit(data,item,kind,slot,now){
    const rows=data.runs.filter(r=>r.scheduleId===item.id&&(r.status==='queued'||r.status==='starting'||r.status==='running'||r.status==='interrupted'));
    const {run,stop,skip,cancel}=decide(item,kind,slot,now,rows);
    if(cancel!=null)finish(rows[cancel],'cancelled','REPLACED',now);
    if(stop!=null)rows[stop].cancelRequestedAt=run.createdAt;
    if(skip)finish(run,'skipped',skip,now);
    data.runs.unshift(run);
    return run;
  }
  return {...results,ownsSlot,newRun,admit,finish,cancelQueued};
};
