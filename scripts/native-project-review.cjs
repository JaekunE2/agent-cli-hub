'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({dir,key,work,card,post,h,wait,overview})=>{
  const state={calls:[]},server=require('./native-project-review-fake.cjs')(state);
  server.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  try{
    const url='http://127.0.0.1:'+server.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    const target={agent:'local',serverId:'fixture',model:'demo',effort:'auto'};
    const reviewSettings={source:'custom',target,autoFallback:false,fallbacks:[]};
    fs.writeFileSync(work+'/review.txt','before');
    const item=id=>card(id,{stage:'review',checks:['first','second','third','fourth'],writePaths:[]});
    const payload={name:'review',cwd:work,termIds:[],reviewSettings,
      tasks:[item('ok'),item('invalid'),item('reject'),item('pending'),{...item('change'),writePaths:['review.txt']}],goal:'test '+key};
    const {project:p}=await post('',payload);
    const board=async()=>(await (await h.api('projects?board='+p.id)).json()).projects[0];
    const req=(taskId,more,status)=>post('/autopilot/complete',{projectId:p.id,taskId,force:true,...more},status);
    await req('ok',{target},400);
    a.ok((await req('ok',{force:false})).skipped);
    const done=await req('ok');
    a.equal(done.approved,true);
    a.equal((await board()).tasks[0].stage,'done');
    a.ok(!JSON.stringify(state.calls).includes(key));
    a.equal(state.calls.length,2);
    a.ok(state.calls.every(c=>c.model==='demo'&&!c.tools?.length));
    a.equal((await req('invalid')).approved,false);
    a.equal((await board()).tasks[1].reviewPaused,true);
    a.equal((await req('reject')).approved,false);
    a.equal((await board()).tasks[2].reviewStatus,'rejected');
    a.equal((await req('pending',{async:true})).queued,true);
    await wait(()=>state.pause?.length===2);
    a.equal((await req('pending',{async:true})).alreadyRunning,true);
    const q=await board();
    a.equal(q.tasks[3].reviewStatus,'reviewing');
    await post('',{...q,tasks:q.tasks.map(t=>t.id==='pending'?{...t,title:'edit'}:t)},409);
    state.pause.forEach(fn=>fn());
    await wait(async()=>(await board()).tasks[3].stage==='done');
    a.equal(state.calls.length,8);
    await require('./native-project-review-change.cjs')({req,wait,board,work,state});
    if(process.argv.includes('--evidence-check'))await require('./native-project-evidence.cjs')({work,state,post,settings:reviewSettings,card});
    a.equal((await overview()).terms.length,0);
    console.log('PASS role-target review, batches, missing evidence, rejection, async claim, lock and no terminal');
  }finally{server.close();server.closeAllConnections()}
};
