'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const plan=require('../project-plan');
const policy=require('../project-auto-model');
const {resolveTaskConfig}=require('../project-harness');
const hub={projectModelCatalog:(agent,id)=>{
  assert.equal(id,'work');
  return [{id:'alpha',levels:['high','low']},{id:'beta',levels:['medium']}];
}};
const p={name:'demo',cwd:process.cwd(),goal:'fix',agent:'codex',account:'work',autoModel:true,model:'manual',effort:'low'};
p.routing=policy.catalog(hub,p);
const resolve=(task,project=p)=>resolveTaskConfig(project,task,null,{hub});
const row=(execution,title)=>({kind:'dev',title,detail:'ok',after:[],checks:['verify'],execution,selectionReason:'Scope of '+title});
const raw=JSON.stringify({tasks:[row('beta@medium','auth'),row('alpha@high','typo')]});
test('planner decides per task, including equal task kinds and counterexamples to keyword routing',()=>{
  const schema=JSON.parse(plan.makeSchema(1,6,false,false,false,p.routing));
  assert.ok(schema.properties.tasks.items.required.includes('execution'));
  assert.match(plan.buildPlanPrompt(p,{},null),/beta@medium/);
  const [a,b]=plan.readPlan(raw,p);
  assert.equal(resolve(a).model,'beta');
  assert.equal(resolve(a).effort,'medium');
  assert.equal(resolve(b).model,'alpha');
  assert.equal(resolve(b).effort,'high');
  assert.equal(resolve(b).reason,'Scope of typo');
  assert.equal(resolve({...b,model:'user'}).model,'user');
  assert.equal(resolve({...b,effort:'low'}).effort,'low');
  assert.equal(resolve(a,{...p,autoModel:false}).model,'manual');
  assert.equal(resolve({...a,account:'other'}).autoModel,undefined);
  assert.equal(plan.readSubtasks(raw,p,{id:'parent'})[1].aiChoice.model,'alpha');
  const leader=plan.readLeaderPlan(JSON.stringify({...JSON.parse(raw),intent:'plan',reply:'ok'}),{...p,existingPlan:{tasks:[]}});
  assert.equal(leader.tasks[0].aiChoice.model,'beta');
});
test('retry model and reasoning take precedence for task and review, until invalidated',()=>{
  const [prior,next]=plan.readPlan(raw,p);
  const task={...prior,lastRun:{...next.aiChoice,autoModel:true}};
  assert.equal(resolve(task).model,'alpha');
  const target=require('../project-review-target').reviewTarget(hub,p,task);
  assert.equal(target.model,'alpha');
  assert.equal(target.effort,'high');
  task.lastRun.selectionStale=true;
  delete task.aiChoice;
  assert.equal(resolve(task).model,'');
});
test('reject fabricated selections and ignore routing data in manual mode',()=>{
  for(const v of ['beta@high','bad@medium','alpha@high@low','--bad@medium'])
    assert.throws(()=>plan.readPlan(raw.replace('beta@medium',v),p),/AI/);
  assert.throws(()=>plan.readPlan(raw.replace('Scope of auth',''),p),/AI/);
  assert.equal(plan.readPlan(raw,{...p,routing:null})[0].aiChoice,undefined);
  assert.equal(policy.catalog({}, {...p,agent:'cursor'}),undefined);
  assert.ok(policy.catalog({}, {...p,agent:'claude'}).options.includes('sonnet@medium'));
});