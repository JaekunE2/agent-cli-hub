'use strict';
const fs=require('node:fs');
module.exports=dir=>{
  const write=(name,value)=>fs.writeFileSync(dir+'/data/'+name+'.json',JSON.stringify(value));
  const cwd=dir+'/Workspace';
  fs.mkdirSync(cwd);
  const long='온보딩 · '+ 'WorkspacePermissions'.repeat(4);
  const kinds=['plan','dev','test','review','ops'];
  const stages=['planned','doing','review','merge','done'];
  const tasks=Array.from({length:50},(_,i)=>({
    id:'t'+i,stage:stages[i%5],kind:kinds[i%5],autoExclude:i===1,
    title:i===0?long:['권한 설계','사용자 설정 구현','Sign-in tests','변경 검토','배포 문서'][i%5],
    detail:'사용자 권한과 작업 범위를 확인합니다. Check permissions and edge cases.',after:[]
  }));
  write('projects',{projects:[{id:'sample',name:long,goal:'사용자 설정 개선',cwd,agent:'codex',termIds:[],tasks}],links:{}});
  const schedules=[long,'주간 요약','Review'].map((name,i)=>({
    id:'s'+i,name,state:'paused',revision:1,prompt:'Review',
    target:{cwd,referenceDirs:[],cli:'codex',accountId:'default'},
    trigger:{kind:'interval',everyMinutes:60}
  }));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nexit /b 0\r\n');
  const at='2026-01-01T10:00:00.000Z';
  const runs=[{id:'held',scheduleId:'s1',scheduleRevision:1,targetSnapshot:schedules[1].target,
    nativeDelivery:true,trigger:'timer',createdAt:at,slotAt:at,finishedAt:at,status:'skipped',reason:'HELD'}];
  write('schedules',{schemaVersion:1,seq:1,schedules,runs,manualRequests:{}});
  write('calendar',{events:[{id:'event',title:long,date:'2027-01-13',time:'10:30',end:'11:30'}]});
};
