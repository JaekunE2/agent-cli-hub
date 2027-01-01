'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({p,en,dir})=>{
  const read=async(route,remote=false)=>p.evaluate(({route,remote})=>
    api('/api/schedules'+route,{requireOk:true,headers:remote?{'x-hub-relay-internal':'1'}:{}}),{route,remote});
  const list=await read('');
  const saved=list.items.find(v=>v.id==='saved');
  a.equal(saved.name,'이전 설정 확인');
  a.doesNotMatch(JSON.stringify(list),/private-marker/);
  for(const [id,pattern] of [['app',en?/usage limit/i:/한도/],['saved',en?/Authentication failed/:/인증에 실패/]]){
    const {lastRun}=list.items.find(v=>v.id===id);
    a.match(lastRun.errorSummary,pattern);
    const route='/'+id+'/runs';
    const {items}=await read(route);
    a.equal(items.find(v=>v.id===lastRun.id).errorSummary,lastRun.errorSummary);
    a.doesNotMatch(JSON.stringify(items),/private-marker/);
    if(id==='saved'){
      a.equal(items.length,2);
      a.equal(items.find(v=>v.id!==lastRun.id).errorSummary,undefined);
    }
    const remote=await read(route,true);
    a.equal(remote.items.length,items.length);
    a.doesNotMatch(JSON.stringify(remote),/private-marker|errorSummary/);
  }
  a.doesNotMatch(JSON.stringify(await read('',true)),/private-marker|errorSummary/);
  const {runs}=JSON.parse(fs.readFileSync(dir+'/data/schedules.json','utf8'));
  a.equal(runs.find(v=>v.id===saved.lastRun.id).errorSummary,
    '인증에 실패했습니다. 앱에 지정한 계정의 로그인 상태를 확인하세요.');
  a.equal(runs.find(v=>v.scheduleId==='app').errorSummary,undefined);
};
