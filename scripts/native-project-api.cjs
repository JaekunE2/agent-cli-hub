'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,key,work,card,post,h,wait,overview})=>{
  if(process.argv.includes('--provider-check'))
    return await require('./native-project-api-provider.cjs')({dir,key,work,card,post,h,wait,overview});
  const state={calls:[]},fake=require('./native-structured-fake.cjs')(state);
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    const target={agent:'local',serverId:'fixture',model:'demo',effort:'auto'};
    const read=id=>card(id,{writePaths:[],kind:'plan'});
    const tasks=[read('review'),card('write',{writePaths:['src']}),
      {...read('cancel'),detail:'Question: stop-fixture\nhold'},
      {...read('clarify'),detail:'Question: clarification-fixture\nask'}];
    const {project:p}=await post('',{name:'local',cwd:work,termIds:[],tasks,maxConcurrent:1,
      execution:{card:target},goal:'sample '+key});
    const start=(taskId,status=200,more={})=>post('/start',{projectId:p.id,taskId,...more},status);
    const board=async()=>(await (await h.api('projects?board='+p.id)).json()).projects[0];
    if(process.argv.includes('--live-check'))
      return await require('./native-project-api-live.cjs')({dir,key,start,wait,h,board,state});
    if(process.argv.includes('--reply-check'))
      return await require('./native-project-api-reply.cjs')({start,wait,h,board,state,post,p});
    await start('write',409);
    const [one,two]=await Promise.all([start('review'),start('review')]);
    a.match(one.apiChatId,/^chat-/);a.equal(one.id,two.id);
    await wait(async()=>{
      const status=(await board()).tasks[0].lastRun.apiState;
      a.ok(['started','done'].includes(status),'Unexpected project state '+status);
      return status==='done';
    });
    const q=await board();
    a.equal(q.tasks[0].stage,'review');
    a.equal(q.tasks[0].lastSessionId,one.id);
    a.deepEqual(q.sessionIds,[one.id]);a.deepEqual(q.termIds,[]);
    a.equal((await overview()).terms.length,0);
    a.equal(state.calls.length,1);
    a.ok(!JSON.stringify(state.calls).includes(key));a.ok(!state.calls[0].tools?.length);
    const {id}=await start('cancel');
    await wait(()=>!!state.release);
    a.equal((await start('cancel')).id,id);
    const out=await h.api('structured-chat',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({id,action:'stop',revision:1})});
    a.equal(out.status,200);
    await wait(async()=>(await board()).tasks[2].reviewPaused===true);
    a.equal((await board()).tasks[2].lastRun.apiState,'failed');
    const retry=await start('cancel',200,{retry:true});
    a.notEqual(retry.id,id);
    await wait(()=>state.calls.length===3);
    state.release();
    await wait(async()=>(await board()).tasks[2].stage==='review').catch(async e=>{
      const t=(await board()).tasks[2];
      const state=await (await h.api('structured-chat?id='+retry.id)).json();
      throw Error([e.message,t.stage,t.lastRun.apiState,state.status,state.revision].join(' / '));
    });
    await require('./native-project-api-question.cjs')({start,wait,h,board,state,key});
    console.log('PASS project local API, one receipt, no terminal, no tools, cancellation and retry');
  }finally{fake.close();fake.closeAllConnections()}
};
