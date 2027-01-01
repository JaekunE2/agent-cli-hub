'use strict';
const fs=require('node:fs');
module.exports=(dir,widths)=>{
  const write=(name,val)=>fs.writeFileSync(dir+'/data/'+name+'.json',JSON.stringify(val));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nexit /b 0\r\n');
  const app={id:'demo',name:'Demo',cwd:dir,createdAt:new Date().toISOString(),
    actions:[{id:'report',label:'Report',kind:'local',prompt:'fixture',serverId:'test',model:'test'}]};
  write('apps',{apps:[app]});
  const schedules=widths.map(width=>({
    id:'old-'+width,name:'Previous '+width,state:'active',revision:1,prompt:'test',
    target:{cwd:dir,referenceDirs:[],cli:'codex',accountId:'default',fallbackAccountId:'retired'},
    verification:{path:'old.test.js',behavior:'Case'.repeat(60)},
    overlap:width===390?'replace':'queue',trigger:{kind:'event',event:'error',target:''},nextRunAt:null
  }));
  schedules.push({id:'app',name:'Demo schedule',state:'paused',revision:1,
    target:{appId:'demo',actionId:'report'},trigger:{kind:'interval',everyMinutes:60}});
  const id=require('node:crypto').randomUUID(),at=new Date().toISOString();
  const row={id,scheduleId:'app',status:'failed',reason:'APP_FAILED',trigger:'manual',
    createdAt:at,startedAt:at,slotAt:at,finishedAt:at,targetSnapshot:schedules.at(-1).target};
  schedules.push({...schedules.at(-1),id:'saved',name:'이전 설정 확인'});
  const earlier=new Date(Date.now()-60000).toISOString();
  const saved={...row,scheduleId:'saved',id:require('node:crypto').randomUUID(),
    errorSummary:'인증에 실패했습니다. 앱에 지정한 계정의 로그인 상태를 확인하세요.'};
  const untrusted={...saved,id:require('node:crypto').randomUUID(),errorSummary:'private-marker',
    createdAt:earlier,startedAt:earlier,slotAt:earlier,finishedAt:earlier};
  write('schedules',{schemaVersion:1,seq:1,schedules,runs:[row,saved,untrusted],manualRequests:{}});
  write('app-runs',{demo:[{runId:id,...row.targetSnapshot,status:'error',scheduled:true,stderr:'HTTP 429 private-marker'}]});
};
