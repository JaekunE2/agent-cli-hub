'use strict';
const a=require('node:assert/strict');
module.exports=async({api,cwd,read})=>{
  const target={cwd},trigger={kind:'interval',everyMinutes:5};
  const base={target,name:'확인',prompt:'공유',trigger};
  const {item}=await api('schedules','POST',base,201);
  const route='schedules/'+item.id;
  a.equal(item.state,'paused');
  a.deepEqual([item.timeoutSec,item.misfire,item.overlap],[900,'skip','skip']);
  const saved=read('schedules');
  const invalid=[
    ['INVALID_SCHEDULE',{timeoutSec:29},{timeoutSec:3601},{name:'😀'.repeat(61)},{prompt:''},
      {verification:{path:'../escape.test.js',behavior:'no'}}],
    ['INVALID_TARGET',{target:{...target,taskId:'bad'}},{target:{...target,accountId:'a',fallbackAccountId:'a'}},
      {target:{sessionId:'existing',fallbackAccountId:'b'}},{target:{termId:'existing',fallbackAccountId:'b'}}],
    ['CAPABILITY_UNSUPPORTED',{verification:{path:'ok.test.mjs',behavior:'yes'}},
      {target:{...target,cli:'claude',fallbackAccountId:'other',referenceDirs:[cwd]}}]
  ];
  for(const [code,...samples] of invalid)for(const patch of samples){
    a.equal((await api('schedules','POST',{...base,...patch},400)).code,code);
    a.equal((await api(route,'PATCH',{revision:1,...patch},400)).code,code);
  }
  a.deepEqual(read('schedules'),saved);
  const cron={kind:'cron',timeZone:'UTC',expression:'0 9 * * 1'};
  const edits={name:'😀'.repeat(60),timeoutSec:30,misfire:'run_once',overlap:'queue',trigger:cron};
  const next=await api(route,'PATCH',{revision:1,...edits,target:{cwd,model:'test',effort:'high'}});
  for(const [k,value] of Object.entries(edits))a.deepEqual(next.item[k],value);
  a.equal(next.item.target.effort,'high');
  const last=await api(route,'PATCH',{revision:2,timeoutSec:3600,overlap:'replace'});
  a.equal(last.item.overlap,'replace');
  a.deepEqual(last.item.target,next.item.target);
  a.deepEqual(last.item.trigger,cron);
  a.equal(last.item.prompt,base.prompt);
  a.equal(last.item.timeoutSec,3600);
  a.equal(last.item.state,'paused');
  console.log('PASS schedule create/edit boundaries, fallback refusal, unchanged rejected drafts and field retention');
};
