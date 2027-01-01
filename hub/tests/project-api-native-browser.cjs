'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const widths=[1280,390];
const preset={agent:'claude-api',model:'qa-claude',effort:'medium'};
require('./phase-fixture.cjs')(dir=>{
  const projects=widths.map(width=>({
    id:'sample-'+width,name:'합성 작업 '+width,cwd:dir,agent:'codex',revision:1,
    tasks:[],termIds:[],execution:width===390?{card:preset}:{}
  }));
  fs.writeFileSync(path.join(dir,'data','projects.json'),JSON.stringify({projects}));
  return projects;
},async({data,open,server})=>{
  for(const [index,width] of widths.entries()){
    const {id,execution}=data[index],mobile=width===390;
    const p=await open(width,undefined,mobile);
    a.deepEqual(await p.evaluate(()=>[state.features.projectExecutionV3,state.features.projectApiTasks]),[true,true]);
    const writes=[],local={servers:[],first:Promise.withResolvers()};
    await p.route('**/api/local-llm/servers*',async route=>{
      const query=new URL(route.request().url()).searchParams;
      const model=query.get('model');
      if(model==='first')await local.first.promise;
      const efforts=query.get('server')==='demo'&&model==='second'?['auto','high']:['low'];
      await route.fulfill({json:model?{efforts}:{servers:local.servers}});
    });
    p.on('request',r=>{
      const url=new URL(r.url());
      if(r.method()==='POST'&&url.pathname==='/api/projects')writes.push(r.postDataJSON().id);
    });
    let taskId;
    async function check(count,title,api){
      const response=await server.api('projects');
      a.equal(response.status,200);
      const row=(await response.json()).projects.find(item=>item.id===id);
      a.equal(row.revision,1+count);
      a.deepEqual(writes,Array(count).fill(id));
      a.deepEqual(row.execution?.card,execution.card);
      a.equal(row.tasks.length,count?1:0);
      a.deepEqual(row.termIds,[]);
      if(!count)return;
      const [task]=row.tasks;
      taskId??=task.id;
      a.ok(taskId);
      a.equal(task.id,taskId);
      a.equal(task.stage,'planned');
      a.equal(task.title,title);
      a.equal(task.detail,'합성 검증');
      a.deepEqual(task.apiExecution,api);
      if(api)a.equal(task.serviceTier,undefined);
      else a.equal(task.agent,'codex');
    }
    const ui=await require('./project-api-native-dialog.cjs')(p,id,mobile);
    try{await require('./project-api-native-actions.cjs')(ui,check,execution.card,local)}
    finally{local.first.resolve()}
    await p.close();
    console.log('PASS project API card create, cancel, edit, stale response, offline save, reload, CLI',width);
  }
}).catch(error=>{
  console.error(error.message.split('?')[0].slice(0,260),error.stack?.match(/project-api-native-[\w-]+\.cjs:\d+/g));
  process.exitCode=1;
});
