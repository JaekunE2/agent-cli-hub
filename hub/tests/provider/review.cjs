'use strict';
const a=require('node:assert/strict');
module.exports=async({server,send,state,cwd,dir})=>{
  state.statuses={busy:429,rejected:400,missing:404};
  const target=(model,effort)=>({agent:'local',serverId:'review',model,effort});
  async function run(model,reason){
    const task={id:'check',title:'card check',detail:'test',stage:'review',checks:['first'],writePaths:[],after:[]};
    const reviewSettings={source:'custom',target:target(model,'low'),autoFallback:false,fallbacks:[target('demo','high')]};
    const {project:p}=await send('projects',{name:'review '+model,cwd,termIds:[],tasks:[task],reviewSettings,goal:'test'});
    const start=state.calls.length;
    const result=await send('projects/autopilot/complete',{projectId:p.id,taskId:task.id,force:true});
    const board=await (await server.api('projects?board='+p.id)).json();
    const current=board.projects.find(row=>row.id===p.id),card=current.tasks[0];
    const calls=state.calls.slice(start);
    a.equal(!!result.approved,!!reason);
    a.deepEqual(calls.map(c=>c.model),reason?[model,'demo']:[model]);
    a.deepEqual(calls.map(c=>c.reasoning_effort),reason?['low','high']:['low']);
    a.ok(calls.every(c=>c.options?.num_ctx===8192));
    if(reason){
      a.equal(card.reviewExecution.selectionReason,reason);
      a.equal(card.reviewExecution.fallbackCount,1);
      a.equal(card.reviewExecution.model,'demo');
      a.equal(card.stage,'done');
    }else a.ok(!JSON.stringify(card).includes('untrusted remote error'));
    return current;
  }
  if(process.platform==='win32'){
    const cli={agent:'codex',account:'',model:'alpha',effort:'low'};
    const reviewSettings={source:'custom',target:cli,autoFallback:false,fallbacks:[
      {...cli,model:'bravo'},target('demo','high')]};
    const task={id:'cli',title:'card cli',detail:'test',stage:'review',checks:['verify'],writePaths:[],after:[]};
    const {project:p}=await send('projects',{name:'authorised choice',cwd,termIds:[],tasks:[task],reviewSettings});
    const res=await send('projects/autopilot/complete',{projectId:p.id,taskId:task.id,force:true});
    const result=await (await server.api('projects?board='+p.id)).json();
    const card=result.projects.find(v=>v.id===p.id).tasks[0];
    a.equal(res.approved,true);
    a.equal(card.reviewExecution.selectionReason,'auth');
    a.equal(card.reviewExecution.fallbackCount,1);
    a.equal(require('node:fs').readFileSync(dir+'/attempts.txt','utf8').trim(),'attempt');
  }
  await run('rejected',null);
  await run('missing','unavailable');
  const project=await run('busy','rate-limit');
  console.log('PASS CLI auth and 404/429 fallback reason and effort; HTTP 400 does not replay');
  return project;
};
