'use strict';
const fs=require('node:fs'),{randomUUID}=require('node:crypto');
module.exports=cwd=>{
  const file=cwd+'/data/schedules.json';
  const at=new Date(Date.now()-60_000).toISOString();
  const future=new Date(Date.now()+3600_000).toISOString();
  const verification={path:'private-check.test.js',behavior:'private-behavior'};
  const base={name:'Review',revision:1,state:'active',prompt:'private-prompt',nextRunAt:future,
    overlap:'skip',misfire:'skip',timeoutSec:120,trigger:{kind:'interval',everyMinutes:60}};
  const target={cli:'codex',cwd,accountId:'default',referenceDirs:[]};
  const backup={...target,fallbackAccountId:'private-backup'};
  const schedules=[
    {id:randomUUID(),...base,name:'Legacy account',target:backup},
    {id:randomUUID(),...base,name:'Legacy verification',target,verification},
    {id:randomUUID(),...base,name:'Legacy timer',target},
    {id:randomUUID(),...base,name:'Native timer',target,nativeFolder:true,nativeTimer:true},
    {id:randomUUID(),...base,name:'Missing account',target:{...backup,accountId:'private-primary'},
      state:'paused',nextRunAt:null},
  ];
  const runs=schedules.slice(0,2).map(({id},i)=>({
    id:randomUUID(),scheduleId:id,scheduleRevision:1,slotAt:at,createdAt:at,startedAt:at,finishedAt:at,
    status:'succeeded',trigger:'manual',targetSnapshot:i?target:{...target,usedFallback:true},
    outputSummary:'private-output',...(i?{verificationStatus:'pass'}:{})
  }));
  const initial={schemaVersion:1,seq:1,schedules,runs,manualRequests:{}};
  fs.writeFileSync(file,JSON.stringify(initial));
  fs.writeFileSync(cwd+'/codex.cmd','@echo off\r\necho unexpected>>"%~dp0ran.txt"\r\nexit /b 1\r\n');
  fs.writeFileSync(cwd+'/'+verification.path,"require('node:fs').writeFileSync(__dirname+'/ran.txt','unexpected');");
  return {initial,read:()=>JSON.parse(fs.readFileSync(file))};
};
