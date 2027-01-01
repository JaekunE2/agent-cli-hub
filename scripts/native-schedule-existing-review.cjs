'use strict';
const a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({api,read,write,cwd})=>{
  const data=read('schedules'),id=randomUUID(),base='schedules/'+id;
  const target={cwd,cli:'codex'},trigger={kind:'interval',everyMinutes:30};
  const old={id,name:'기존 예약',prompt:'초안',trigger,timeoutSec:120,misfire:'skip',
    target:{...target,accountId:'default',fallbackAccountId:'previous'},
    verification:{path:'old.test.js',behavior:'기존 설정'},overlap:'queue',
    state:'active',nextRunAt:new Date(Date.now()+3600000).toISOString(),revision:1};
  data.schedules.push(old);
  write('schedules',data);
  const list=await api('schedules'),cap=list.capabilities;
  a.deepEqual(cap.overlapModes,['skip']);
  a.equal(cap.automaticVerification,false);
  a.equal(cap.sessionTargets,'live');
  const entry=list.items.find(i=>i.id===id);
  a.equal(entry.settingsReviewRequired,true);a.equal(entry.activationRequired,true);
  a.deepEqual((await api(base)).item.verification,old.verification);
  const remote=await api(base,'GET',undefined,200,true);
  a.doesNotMatch(JSON.stringify(remote),/previous|old.test|settingsReviewRequired|activationRequired/);
  a.equal(remote.item.setupRequired,true);
  a.equal(remote.item.nextRunAt,null);
  a.equal(entry.nextRunAt,old.nextRunAt);
  await api(base+'/resume','POST',{revision:1},409);
  a.deepEqual(read('schedules'),data);
  await api(base+'/pause','POST',{revision:1});
  const paused=read('schedules'),revision=2;
  const body={revision,target,verification:null,overlap:'skip'};
  await api(base+'/run','POST',{revision,requestId:randomUUID()},400);
  await api(base+'/resume','POST',{revision},400);
  await api(base,'PATCH',body,409);
  await api(base,'PATCH',{...body,replaceUnsupported:'true'},400);
  await api(base,'PATCH',{...body,replaceUnsupported:true,revision:1},409);
  a.deepEqual(read('schedules'),paused);
  const {item}=await api(base,'PATCH',{...body,replaceUnsupported:true});
  a.equal(item.state,'paused');a.equal(item.settingsReviewRequired,undefined);
  a.equal(item.target.fallbackAccountId,undefined);a.equal(item.verification,undefined);
  a.equal((await api(base,'GET',undefined,200,true)).item.setupRequired,undefined);
  a.equal(item.prompt,old.prompt);a.equal(item.overlap,'skip');
  a.deepEqual(read('schedules').runs,paused.runs);
  console.log('PASS older timer state, local review, stale and implicit drops refused, confirmed draft only');
};
