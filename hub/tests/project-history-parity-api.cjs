'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const sleep=require('node:timers/promises').setTimeout;
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
require('./phase-fixture.cjs')(dir=>{
  const work=path.join(dir,'repo');
  fs.mkdirSync(work);
  return work;
},async({dir,server:h,data:work,post:send,open})=>{
  let id;
  const read=async()=> (await (await h.api('projects?board='+id)).json()).projects[0];
  const seen=new Set();
  async function wait(fn){
    for(let i=0;i<150;i++){
      if(await fn()){
        for(const row of (await read()).attempts)seen.add(row.apiState);
        return;
      }
      await sleep(80);
    }
    throw Error('Missing API state');
  }
  const post=async(route,body,status=200)=>{
    const r=await send('projects'+route,body);
    const v=await r.json();
    a.equal(r.status,status,v.error);
    if(v.project)id=v.project.id;
    return v;
  };
  const key=fs.readFileSync(dir+'/.token','utf8');
  const card=(id,extra)=>({id,title:id,detail:'fixture-marker',stage:'planned',termId:'',after:[],...extra});
  const overview=()=>h.api('overview').then(r=>r.json());
  await require('../../scripts/native-project-api.cjs')({h,dir,work,key,wait,post,card,overview});
  a.ok(seen.has('waiting')&&seen.has('started')&&seen.has('failed')&&seen.has('done'));
  const rows=(await read()).attempts;
  const stored=JSON.parse(fs.readFileSync(dir+'/data/projects.json','utf8')).links[id].attempts;
  a.deepEqual(stored,rows);
  a.deepEqual(rows.map(r=>r.apiState),['done','failed','done','done']);
  a.equal(new Set(rows.map(r=>r.apiAttemptId)).size,4);
  for(const row of rows){
    a.equal(row.model,'demo');
    a.ok(row.endedAt>=row.startedAt);
    a.deepEqual(Object.keys(row).sort(),['agent','apiAttemptId','apiState','endedAt','model','sessionId','startedAt','taskId']);
  }
  a.doesNotMatch(JSON.stringify(rows),/fixture-marker/);
  await require('./project-history-parity-api-view.cjs')({open,id,h,key,rows});
  console.log('PASS Native API attempts, wait, cancel, retry, allowed fields and history');
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
