'use strict';
const taskId='card',title='Repeated title',ids=['run-10','run-11','run-12'];
exports.seed=(item,links)=>{
  item.tasks=[{id:taskId,title,stage:'doing',after:[],termId:'12',detail:'Saved handoff',
    lastOutput:'private-marker',reviewNote:'Check mobile header',lastRun:{termId:'12',agent:'codex',source:'project'}}];
  const attempts=['failed','done'].map((apiState,i)=>({taskId,apiState,sessionId:'chat-prev-'+item.id,
    apiAttemptId:'id'+i,startedAt:1000+i,agent:'local',model:'test-model',input:'private-marker'}));
  attempts.push({taskId,sessionId:'hidden-run',model:'private-marker',apiState:'failed'});
  links[item.id]={ids:[...ids,'hidden-run'],tasks:Object.fromEntries([...ids,'hidden-run'].map(s=>[s,taskId])),attempts};
};
exports.setup=async(p,item)=>{
  const terms=ids.map((sessionId,i)=>({id:String(10+i),title,sessionId,agent:i===1?'claude':'codex',
    cwd:item.cwd,exited:null,status:'idle',startedAt:Date.now()-(3-i)*1000,
    account:{id:'account-'+i,label:'Account '+(10+i)},projectTask:{projectId:item.id,taskId}}));
  await p.route('**/api/overview*',async r=>{
    const response=await r.fetch();
    await r.fulfill({response,json:{...await response.json(),terms}});
  });
  await p.route('**/api/transcript**',r=>r.fulfill({json:{messages:[],questions:[]}}));
  await p.route('**/api/session/subagents*',r=>r.fulfill({json:{agents:[]}}));
  await p.route('**/api/term/**',r=>r.fulfill({json:{items:[],messages:[],ready:true}}));
  await p.route('**/api/projects/task-reply*',r=>r.fulfill({json:{
    projectId:item.id,taskId,agent:'codex',termId:'12',sessionId:'run-12',canSend:false,receipts:[]}}));
};
exports.test=async(ctx)=>{
  const {p,go,read,a}=ctx;
  await go();
  const local=await read();
  a.equal(local.sessionRuns.length,3);
  a.equal(local.attempts.length,2);
  a.ok(local.attempts.every(r=>r.sessionId==='chat-prev-'+ctx.id));
  a.ok(!local.sessionIds.includes('hidden-run'));
  a.equal(local.attempts[1].apiAttemptId,'id1');
  a.equal(local.attempts[1].model,'test-model');
  a.doesNotMatch(JSON.stringify(local),/private-marker/);
  await p.waitForFunction(()=>state.projects.some(p=>p.sessionRuns?.length===3));
  await p.evaluate(()=>{state.showProjectTerms=true;renderSide()});
  a.equal(await p.locator('#side [data-key="term:10"], #side [data-key="term:11"]').count(),0);
  a.equal(await p.locator('#side [data-key="term:12"]').count(),1);
  await require('./project-history-parity-runs-view.cjs')(ctx);
};
