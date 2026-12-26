'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');

test('automatic planning preserves manual values, selected account and explicit stage settings',async t=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'auto-plan-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const projects=require('../projects')(path.join(cwd,'projects.json'));
  let draft,account;
  const {handleProjectRoutes}=require('../routes-projects').createProjectRoutes({
    projects,baseDir:cwd,config:{},projectModelCatalog:()=>[{id:'gpt-6-astra',levels:['high']}],
    projectAccounts:{resolve:(agent,id)=>{account=id;return {env:{}}}},
    ensureAgySwap:async()=>{},cleanEnv:()=>({}),codexExe:()=>'fixture',
    unifiedVault:{prepareLaunch:async()=>({})},recordUuid:()=>false,
    generatePlan:async(_,d)=>{draft=d;return {tasks:[]}},
  });
  const request=async input=>{
    let reply;
    const route='/api/projects/plan';
    await handleProjectRoutes(route,new URL(route,'http://localhost'),{method:'POST'},null,
      async()=>input,(_,status,data)=>{reply={status,...data}},()=>true);
    assert.equal(reply.status,200,reply.error);
    return reply;
  };
  const data={name:'Team',cwd,goal:'test',tasks:[],termIds:[],agent:'codex',account:'team',
    model:'manual',effort:'low',autoModel:true};
  const result=await request(data);
  assert.equal(account,'team');
  assert.equal(draft.model,'');
  assert.equal(draft.effort,'');
  assert.deepEqual(draft.routing.options,['gpt-6-astra@high']);
  assert.equal(result.autoSelection.available,true);
  const p=projects.save(data);
  assert.equal(p.autoModel,true);
  const {autoModel,...old}=p;
  const preserved=projects.save(old);
  assert.equal(preserved.autoModel,true);
  const manual=projects.save({...preserved,autoModel:false});
  assert.ok(!manual.autoModel);
  await request(manual);
  assert.equal(draft.model,'manual');
  assert.equal(draft.effort,'low');
  await request({...data,execution:{plan:{agent:'codex',model:'explicit',effort:'medium',account:'plan'}}});
  assert.equal(account,'plan');
  assert.equal(draft.model,'explicit');
  await request({...data,execution:{card:{agent:'codex',model:'fixed',effort:'low',account:'team'}}});
  assert.equal(draft.routing,undefined);
  const schema=JSON.parse(require('../project-plan').makeSchema(1,6,false,false,false,draft.routing));
  assert.ok(!schema.properties.tasks.items.required.includes('execution'));
});
