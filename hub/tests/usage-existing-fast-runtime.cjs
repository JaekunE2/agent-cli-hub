'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{setTimeout:pause}=require('node:timers/promises');
module.exports=async({post,dir,cwd,model,plain})=>{
  const send=async(api,b,status=200)=>{
    const r=await post(api,b);
    a.equal(r.status,status,api+' '+r.status);
    return r.json();
  };
  const blocked=await send('projects/start',{projectId:'blocked',taskId:'a'},409);
  a.deepEqual([blocked.code,blocked.delivery],['PLAN_CHANGED','not-sent']);
  a.ok(!fs.existsSync(dir+'/card.log'));
  const card={agent:'codex',account:'',model,effort:'',serviceTier:'fast'};
  const draft={name:'mock',goal:'synthetic',cwd,agent:'codex',termIds:[],execution:{card},model,serviceTier:'fast',taskSize:'single',
    tasks:[{id:'a',title:'Check',stage:'planned',after:[],writePaths:[]}]};
  for(const item of [{model:plain},{agent:'claude'},{serviceTier:'bad'},{serviceTier:1},{serviceTier:null}]){
    await send('projects',{...draft,...item},400);
    await send('projects',{...draft,execution:{card:{...card,...item}}},400);
  }
  const args=name=>fs.readFileSync(dir+'/'+name+'.log','utf8').trim().split(/\r?\n/).at(-1).replace(/[\\"]/g,'');
  for(const tier of [undefined,'default','fast']){
    const plan={...card,serviceTier:tier};
    const request={...draft,goal:'synthetic '+tier,execution:{plan}};
    await send('projects/plan',request);
    const flags=args('plan');
    a.match(flags,/--sandbox read-only/);
    a.ok(flags.includes('-m '+model));
    a.equal(flags.match(/service_tier=(\w+)/)?.[1],tier);
  }
  const {project}=await send('projects',draft);
  a.equal(project.tasks[0].serviceTier,'fast');
  await send('projects/start',{projectId:project.id,taskId:'a'});
  const end=Date.now()+6500;
  while(!fs.existsSync(dir+'/card.log')&&Date.now()<end)await pause(50);
  const flags=args('card');
  a.match(flags,/--sandbox read-only -a never/);
  a.ok(flags.includes('-m '+model));
  a.equal(flags.match(/service_tier=(\w+)/)?.[1],'fast');
  console.log('PASS mock planner and card CLI, Fast/default/unset, unsupported and invalid input, stale approval blocked');
};
