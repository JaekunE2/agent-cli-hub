'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
require('./phase-fixture.cjs')(dir=>fs.mkdirSync(dir+'/work'),async({server,post,open,dir})=>{
  const state={calls:[]},fake=require('../../scripts/native-structured-fake.cjs')(state);
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    const execution={card:{agent:'local',serverId:'fixture',model:'demo',effort:'auto'}};
    const followup=require('./project-handoff-parity-followup.cjs');
    for(const width of [1280,390]){
      const tasks=[{id:'hold',title:'Pause',stage:'planned',after:[],termId:'',kind:'plan',
        detail:'Question: stop-fixture\nhold',writePaths:[]},followup.card];
      const result=await post('projects',{name:'QA '+width,cwd:dir+'/work',agent:'codex',termIds:[],execution,tasks,maxConcurrent:1});
      a.equal(result.status,200);
      const {project:{id}}=await result.json();
      await followup.prepare(server,post,id);
      const mobile=width===390,monitor=await open(width,null,mobile),actor=await open(width,null,mobile);
      for(const p of [monitor,actor])await p.evaluate(id=>openProject(id,'board'),id);
      async function verify(status,sid){
        const end=Date.now()+8500;
        do{
          const data=await(await server.api('projects?board='+id)).json();
          const row=data.projects.find(v=>v.id===id),t=row.tasks[0];
          if(t.lastRun?.apiChatId===sid&&t.lastRun.apiState===status){
            const view=await(await server.api('overview')).json();
            a.equal(view.projectRevisions[id],row.revision);
            a.deepEqual(view.structuredStates,status==='started'?{[sid]:'working'}:{});
            a.deepEqual(view.terms,[]);
            await monitor.evaluate(()=>refreshOverview());
            return t;
          }
          await require('node:timers/promises').setTimeout(85);
        }while(Date.now()<end);
        a.fail('Expected API state '+status);
      }
      await require('./project-handoff-parity-live.cjs')({actor,monitor,verify,state,mobile,id,followup});
      await actor.close();
      await monitor.close();
      console.log('PASS live project API start, cancel queued follow-up, drawer, stop, retry, review, relay isolation',width);
    }
    a.equal(state.calls.length,6);
    a.ok(!JSON.stringify(state.calls).includes('cancel-followup-fixture'));
  }finally{
    state.release?.();
    fake.close();
    fake.closeAllConnections();
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
