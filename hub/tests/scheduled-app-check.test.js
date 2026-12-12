'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {withVerification}=require('../schedule-term-runner');
const {createScheduleEngine}=require('../schedules');
const {setTimeout:delay}=require('node:timers/promises');

for(const pass of [true,false])test('scheduled app verifies its own folder once, pass='+pass,async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scheduled-app-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const app={id:'test',name:'app',cwd:dir};
  const store=require('../verification-runs').createVerificationRuns(path.join(dir,'history.json'));
  const hub={verificationRuns:store,appsMod:()=>({loadStore:()=>({apps:[app]})}),
    verifyProjectBehavior:require('../project-verification').createProjectVerification(store,async()=>{})};
  const verification={path:'demo.test.js',behavior:'save'};
  fs.writeFileSync(path.join(dir,verification.path),"require('node:test')('save',()=>require('node:assert').ok("+pass+"))");
  let now=Date.now();
  const runner=()=>withVerification(hub,{start(){},recover(){return {state:'finished',result:{outcome:'succeeded',exitCode:0}};}});
  const engine=createScheduleEngine({clock:{now:()=>now},file:path.join(dir,'jobs.json'),
    appRunner:runner(),resolveTarget:()=>({app,action:{label:'run'}}),onError:assert.fail});
  const input={name:'scheduled',target:{appId:'test',actionId:'run'},trigger:{kind:'interval',everyMinutes:5},activate:true};
  await assert.rejects(engine.create({...input,verification:{...verification,path:'../demo.test.js'}}));
  const {item}=await engine.create({...input,verification});
  assert.deepEqual(item.verification,verification);
  now+=300000;
  for(let i=0;i<100;i++){
    await engine.tick();
    if(engine.snapshot().runs[0]?.finishedAt)break;
    await delay(40);
  }
  const [run]=engine.snapshot().runs;
  assert.equal(run.status,pass?'succeeded':'failed');
  assert.equal(run.verificationStatus,pass?'pass':'fail');
  assert.equal(runner().recover(run.id,run.targetSnapshot).result.verificationStatus,run.verificationStatus);
  assert.equal(store.forApp(app.id,fs.realpathSync(dir)).length,2);
});
