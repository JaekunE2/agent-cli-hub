'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const wait=async fn=>{
  for(let i=0;i<150;i++){if(await fn())return;await new Promise(r=>setTimeout(r,40))}
  throw Error(String(fn));
};
module.exports=({dir,server,post})=>require('./project-children-mock.cjs')(dir,async(pending,target)=>{
  const send=async(action,body)=>{
    const r=await post('projects'+action,body),v=await r.json();
    a.equal(r.status,200,action+' '+(v.error||r.status));return v;
  };
  const cwd=path.join(dir,'children');
  fs.mkdirSync(cwd);
  const tasks=[{id:'main',title:'main',after:[],stage:'planned',writePaths:[]}];
  for(const id of ['a','b','c'])tasks.push({id,parentId:'main',title:'fixture-child-'+id,
    detail:'fixture-child-'+id,stage:'planned',writePaths:[],after:[],kind:'plan',checks:['result']});
  const {project:{id:projectId}}=await send('',{name:'race',cwd,tasks,termIds:[],maxConcurrent:3,
    execution:{card:target},reviewSettings:{source:'custom',target,autoFallback:false,fallbacks:[]}});
  const start=taskId=>send('/start',{projectId,taskId});
  const board=async()=>{
    const r=await server.api('projects?board='+projectId),v=await r.json();
    a.equal(r.status,200,v.error||r.status);
    const cards=v.projects.find(p=>p.id===projectId).tasks;
    const summaries=cards.map(t=>t.childResults).filter(Boolean);
    a.equal(summaries.length,1);
    a.equal(summaries[0].parentId,'main');
    return summaries[0];
  };
  const jobs=await Promise.all(['a','b','c'].map(start));
  await wait(()=>pending.size===3);
  a.deepEqual((await board()).counts,{running:3});
  const copies=await Promise.all(['c','b','a'].map(start));
  a.deepEqual(copies.map(j=>j.id).reverse(),jobs.map(j=>j.id));
  for(const id of ['b','c','a']){
    pending.get(id)();
    await wait(async()=> (await board()).items.find(i=>i.taskId===id).status===(id==='c'?'failed':'review'));
    if(id!=='c'){
      const verify=()=>send('/autopilot/complete',{projectId,taskId:id,force:true});
      const [result]=await Promise.all([verify(),(async()=>{
        await wait(()=>pending.has('review-'+id));
        try{a.equal((await verify()).alreadyRunning,true)}
        finally{pending.get('review-'+id)()}
      })()]);
      a.equal(result.approved,true,id+' '+result.reviewStatus);
    }
  }
  const summary=await board();
  a.deepEqual(summary.counts,{done:2,failed:1});
  a.equal(summary.terminal,true);
  a.match(summary.items.find(i=>i.taskId==='c').reason,/실패/);
  for(const row of await Promise.all([board(),board()]))a.deepEqual(row,summary);
  console.log('PASS concurrent children, duplicate starts, reordered completion, stable parent');
  return projectId;
});
