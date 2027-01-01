'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({h,dir,key,id,cid,aid,goal,codex,line})=>{
  const before=JSON.parse(fs.readFileSync(dir+'/data/projects.json','utf8'));
  const api=async s=>{const r=await h.api(s);a.equal(r.status,200,s);return r.json()};
  const transcript=(sid=id,query='')=>api('transcript?id='+sid+query);
  const [v,c,g]=await Promise.all([transcript(),transcript(cid),transcript(aid)]);
  a.equal(v.sessionGoal.status,'active');
  a.equal(v.messages.at(-1).text,'/goal');
  a.ok(!JSON.stringify(v.messages).includes('codex_internal_context'));
  a.ok(!JSON.stringify(v).includes(key));
  a.ok(!v.sessionGoal.objective.includes('fixture'));
  a.match(v.sessionGoal.objective,/목표/);
  a.deepEqual([v.tokenCost.input,v.tokenCost.output,v.tokenCost.cacheRead,v.tokenCost.total],[80,110,20,210]);
  a.equal(v.tokenCost.cacheHitPct,20);
  for(const [row,input,output,cacheRead,cacheWrite,pct,estUsd] of [
    [v,80,110,20,0,20,0.001],[c,50,12,3,2,6,0],[g,100,2,3,4,3,0]]){
    const total=input+output+cacheRead+cacheWrite;
    a.deepEqual(row.tokenCost,{input,output,cacheRead,cacheWrite,total,cacheHitPct:pct,short:String(total),estUsd,
      label:total+' 토큰 · 캐시 '+pct+'%',
      detail:'총 '+total+' tokens · 입력 '+input+' · 출력 '+output+' · 캐시 읽기 '+cacheRead+' ('+pct+'%) · 쓰기 '+cacheWrite});
  }
  a.equal((await transcript(id,'&ifTag='+v.etag)).unchanged,true);
  a.equal(c.tokenCost.total,67);a.equal(g.tokenCost.total,109);
  const totals=(await api('projects')).projects[0].tokens;
  a.equal(totals.total.total,401);
  a.equal(totals.sessions,3);a.equal(totals.unmeasured,0);
  a.equal(totals.byTask.b.total.total,176);
  a.equal(totals.byRole.review.total.total,225);
  a.equal(totals.byRole.execution.total.total,176);
  a.deepEqual(Object.keys(totals.byRole).sort(),['execution','review']);
  a.equal(totals.rollupByTask.a.total.total,401);
  const append=row=>fs.appendFileSync(codex(dir),JSON.stringify(row)+'\n');
  append(goal('User set goal status: "paused".',7));
  append(line('event_msg',{type:'thread_goal_updated',goal:{status:'active',objective:'old'}},6));
  const paused=await transcript();
  a.equal(paused.sessionGoal.status,'paused');
  a.equal(paused.messages.at(-1).text,'/goal pause');
  a.equal(paused.sessionGoal.objective,v.sessionGoal.objective);
  append(line('event_msg',{type:'thread_goal_updated',goal:{status:'active',objective:'새 계획'}},8));
  a.equal((await transcript()).sessionGoal.objective,'새 계획');
  append(line('event_msg',{type:'thread_goal_cleared'},9));
  a.equal((await transcript()).sessionGoal,null);
  const next=JSON.stringify(line('event_msg',{type:'token_count',info:{total_token_usage:{
    input_tokens:390,output_tokens:110,cached_input_tokens:20,total_tokens:500}}},10));
  fs.appendFileSync(codex(dir),next.slice(0,30));
  a.equal((await transcript()).tokenCost.total,210);
  fs.appendFileSync(codex(dir),next.slice(30)+'\n');
  a.equal((await transcript()).tokenCost.total,500);
  await require('./native-lifecycle-usage-ledger.cjs')({dir,id,cid,aid,before,transcript});
  console.log('Native session goal, incremental usage, duplicate and partial reports, project costs passed');
};
