'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
module.exports=async({host,get,cwd,key})=>{
  const now=Date.now()-1000;
  const save=(file,data)=>fs.writeFileSync(path.join(cwd,file),JSON.stringify(data));
  const checkProjects=require('./native-work-projects.cjs')(cwd,save,now);
  const action={id:'report',label:'Report',kind:'command',cmd:'private-command'};
  save('data/apps.json',{apps:[{id:'calc',name:'Local calc',actions:[action]}]});
  save('data/app-runs.json',{calc:[1,2,3].map(i=>({runId:'run-'+i,finishedAt:now-i,status:'ok',
    actionId:'report',actionLabel:'Report',stdout:'private-output'}))});
  const file=path.join(cwd,'notes.md');
  fs.writeFileSync(file,'private-document');
  const pins={pinned:[{path:file,addedAt:now}],hidden:[]};
  save('artifacts-store.json',{alpha:pins,'term:5:88':pins,hidden:{...pins,hidden:[file]}});
  const local=async()=>{
    const r=await host.api('work-summary');
    a.equal(r.status,200); const v=await r.json();a(v.local);
    a(!JSON.stringify(v).includes('private-')&&!JSON.stringify(v).includes(JSON.stringify(file)));
    return v;
  };
  const v=await local();checkProjects(v);
  a.equal(v.rows.filter(r=>r.kind==='apps').length,3);
  a.equal(v.suggestions[0]?.count,3);a(v.suggestions[0].timeZone);
  const all=v.rows.filter(r=>r.kind==='recent');
  a.equal(all.length,1);a.equal(all[0].id,'alpha');
  a.equal(all[0].state,'pinned');a.equal(all[0].pinId.length,32);
  fs.renameSync(file,file+'.bak');
  const missing=(await local()).rows.find(r=>r.pinId===all[0].pinId);
  a.equal(missing.state,'missing');a.equal(missing.result,false);
  const remote=await get('/api/work-summary',{},'GET','full');
  a.equal(remote.status,200);
  const overview=JSON.parse(remote.body);
  a.equal(overview.local,false);a.deepEqual(overview.suggestions,[]);
  a(!overview.rows.some(r=>r.kind!=='schedules'||r.sessionId));
  await require('./native-work-schedule.cjs')({host,cwd,key,local});
  console.log('PASS work summary, manual repeats, pin visibility and full-role relay privacy');
};

