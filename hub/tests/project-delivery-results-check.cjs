'use strict';
const fs=require('node:fs');
module.exports=async ctx=>{
  const {dir,cwd,a,api,wait,board,idle}=ctx;
  const task=(p,id)=>p.tasks.find(t=>t.id===id);
  const result=id=>api('projects/task-result?projectId=demo&taskId='+id);
  a.equal((await result('hidden')).output,'');
  a.equal((await result('unrelated')).output,'Restricted unrelated text');
  const ids=new Set();
  for(const name of ['Alpha','Beta']){
    await wait(async()=>!!task(await board(),name).lastSessionId,'bound '+name);
    const p=await board(),t=task(p,name);
    a.equal(task(p,'join').stage,'planned');
    a.equal(t.stage,'doing');
    ids.add(t.termId);
    const file=cwd+'/'+t.termId;
    fs.writeFileSync(file+'.run','');
    await wait(()=>fs.existsSync(file+'.answered'),'worker '+name);
    await idle(t.termId);
    await wait(async()=>task(await board(),name).stage==='done','approved '+name);
    const current=task(await board(),name);
    a.ok(current.lastSessionId===t.lastSessionId&&current.reviewStatus==='approved');
    const out=await result(name);
    a.ok(out.responseReceived&&out.output.startsWith(name==='Alpha'?'Catalog validated':'Headers verified'));
    require('./project-delivery-results-storage.cjs')({...ctx,name,t,file});
  }
  await wait(async()=>!!task(await board(),'join').lastSessionId,'successor binding');
  const last=await board(),join=task(last,'join');
  a.equal(join.stage,'doing');
  a.deepEqual(join.after,['Beta','hidden','Alpha']);
  ids.add(join.termId);
  a.equal(ids.size,3);
  const reads=await Promise.all([board(),board(),board()]);
  for(const p of reads){
    a.equal(p.revision,last.revision);
    a.deepEqual(new Set(p.termIds),new Set(['91','92',...ids]));
  }
  a.deepEqual(new Set((await api('overview')).terms.map(t=>t.id)),ids);
  const input=id=>fs.readFileSync(cwd+'/'+id+'.inputs','utf8').trim().split('\n');
  for(const id of ids)a.equal(input(id).length,1);
  const raw=JSON.parse(input(join.termId)[0]);
  const prompt=require('../../scripts/native-project-unwrap.cjs')(dir,raw);
  a.ok(!/Restricted (hidden|unrelated)|fixture-only|synthetic\.invalid|UnitFixture|private-file\.txt/.test(prompt));
  const stored=JSON.parse(fs.readFileSync(dir+'/data/projects.json','utf8'));
  for(const sid of stored.links.demo.ids)a.ok(!prompt.includes(sid));
  for(const t of stored.projects[0].tasks)if(t.lastRun?.runId)a.ok(!prompt.includes(t.lastRun.runId));
  const matches=prompt.match(/Catalog validated|Headers verified/g)||[];
  a.deepEqual(matches,['Headers verified','Catalog validated']);
  const lines=prompt.split('\n'),i=lines.findIndex(s=>s.startsWith('[선행 작업 완료 결과]'));
  a.ok(i>=0);
  const rows=JSON.parse(lines[i+1]);
  a.deepEqual(rows.map(r=>[r.title,r.result]),[['Check Beta','Headers verified'],['Check Alpha','Catalog validated']]);
};
