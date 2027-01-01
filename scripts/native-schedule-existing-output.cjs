'use strict';
const a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=ctx=>{
  const {write,read}=ctx,now=Date.now(),target={appId:'demo',actionId:'report'};
  const job={id:'job',state:'paused',revision:1,target,trigger:{kind:'interval',everyMinutes:5}};
  const raw=['HTTP 429','401','EACCES','ENOENT','ETIMEDOUT','port already occupied','other'];
  const clues=[/한도/,/인증/,/권한/,/설치/,/네트워크/,/포트/,/입력 파일/];
  const runs=[],demo=[];
  const add=(text,patch={},row={})=>{
    const id=randomUUID(),at=new Date(now-runs.length*1000).toISOString();
    runs.push({id,scheduleId:'job',trigger:'manual',slotAt:at,createdAt:at,startedAt:at,finishedAt:at,
      status:'failed',reason:'APP_FAILED',targetSnapshot:target,...row});
    demo.push({...target,runId:id,scheduled:true,status:'error',stderr:text+' private-marker',...patch});
  };
  for(const text of raw)add(text);
  Object.assign(runs[0],{status:'running',nativeApp:true,nativeDelivery:true,reason:null,finishedAt:null});
  delete demo[1].appId;
  delete demo[1].scheduled;
  add('401',{actionId:'other'},{errorSummary:'private-marker'});
  add('401',{appId:'other'});
  add('401',{status:'ok'});
  add('401',{scheduled:false});
  add('401',{runId:randomUUID()});
  add('401',{}, {status:'succeeded',reason:null});
  write('apps',{apps:[{id:'demo',cwd:ctx.cwd,actions:[{id:'report'}]}]});
  write('app-runs',{demo});
  write('schedules',{schemaVersion:1,seq:1,schedules:[job],runs,manualRequests:{}});
  return async()=>{
    const {api}=ctx;
    const latest=(await api('apps/demo/runs/'+runs[0].id)).run;
    a.match(latest.errorSummary,clues[0]);
    a.equal(read('schedules').runs[0].errorSummary,latest.errorSummary);
    a.doesNotMatch(JSON.stringify(read('schedules').runs[0]),/private-marker/);
    const route='schedules/job/runs';
    const {items}=await api(route);
    a.equal(items.length,runs.length);
    for(const [i,r] of runs.entries()){
      const item=items.find(v=>v.id===r.id);
      if(i<clues.length)a.match(item.errorSummary,clues[i]);
      else a.equal(item.errorSummary,undefined);
    }
    a.doesNotMatch(JSON.stringify(items),/private-marker/);
    write('app-runs',{demo:[]});
    const list=await api('schedules');
    a.equal(list.items.find(v=>v.id==='job').lastRun.errorSummary,latest.errorSummary);
    for(const url of [route,'schedules']){
      const remote=await api(url,'GET',undefined,200,true);
      a.doesNotMatch(JSON.stringify(remote),/private-marker|errorSummary/);
    }
    console.log('PASS scheduled failure receipt, fixed local guidance, legacy, absent, mismatched, successful and remote rows');
  };
};
