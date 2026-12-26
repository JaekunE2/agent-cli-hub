'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const plan=require('../project-plan');

test('use the planner choice once, select for unplanned tasks, never launch an invalid choice',async t=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-test-pick-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const projects=require('../projects')(path.join(cwd,'projects.json'));
  const aiChoice={agent:'codex',model:'alpha',effort:'low',reason:'small diff'};
  const tasks=['a','b','c','d'].map(id=>({id,title:id,detail:'implement',stage:'planned',kind:'dev',
    termId:'',after:[],...(id==='a'&&{aiChoice}),...(id==='d'&&{aiChoice,model:'fixed',effort:'medium'})}));
  const p=projects.save({name:'auto',cwd,goal:'test',agent:'codex',termIds:[],autoModel:true,tasks});
  const launched=[];
  const hub={
    projects,terms:new Map(),deletingProjects:new Set(),projectAgents:['codex'],
    projectAccounts:{resolve:()=>({env:{}})},ensureProjectDir(){},fingerprint:s=>s,
    cliModelEffortArgs:plan.cliModelEffortArgs,codexLaunch:args=>({cmd:'codex.exe',args}),codexExe:()=>'fake',
    projectModelCatalog:()=>[{id:'alpha',levels:['low','high']}],
    agentOf:()=> 'codex',termInfo:t=>({id:t.id,agent:'codex'}),
    createTerm(meta){
      const id=String(launched.push(meta.args));
      return {id,meta,agent:'codex',exited:null,spawnResult:Promise.resolve({ok:true})};
    }
  };
  let calls=0, raced=false;
  t.mock.method(plan,'runStructuredPlan',async ({prompt})=>{
    assert.match(prompt,/alpha@high/);
    assert.equal(hub.projectStartPhase(p.id,'b') || hub.projectStartPhase(p.id,'c'),'selecting');
    if(!raced) {
      raced=true;
      const current=projects.getProject(p.id);
      projects.save({...current,tasks:current.tasks.map(row=>row.id==='b'?{...row,after:['a']}:row)});
      return {raw:JSON.stringify({tasks:[{execution:'alpha@high',selectionReason:'test'}]})};
    }
    return {raw:JSON.stringify({tasks:[{execution:++calls===1?'alpha@high':'invalid@high',selectionReason:'complex'}]})};
  });
  require('../routes-sessions').createSessionRoutes(hub);
  const start=id=>hub.startProjectTaskById(p.id,id,{autoDispatch:false});
  assert.match((await start('b')).error,/선행 작업/);
  assert.equal(launched.length,0);
  assert.equal(hub.projectStartCount(),0);
  const current=projects.getProject(p.id);
  projects.save({...current,tasks:current.tasks.map(row=>row.id==='b'?{...row,after:[]}:row)});
  await start('a');
  assert.equal(calls,0);
  await start('b');
  assert.match((await start('c')).error,/AI/);
  await start('d');
  assert.equal(calls,2);
  assert.equal(launched.length,3);
  for(const [i,model,effort] of [[0,'alpha','low'],[1,'alpha','high'],[2,'fixed','medium']]){
    assert.ok(launched[i].includes(model));
    assert.ok(launched[i].includes('model_reasoning_effort="'+effort+'"'));
  }
  assert.equal(projects.getProject(p.id).tasks[1].lastRun.reason,'complex');
});
