'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {Readable} = require('node:stream');
const {createProjectRoutes} = require('../routes-projects');
const {createVerificationRuns} = require('../verification-runs');
const {createProjectVerification} = require('../project-verification');

test('card proof belongs to one attempt, even if an earlier result completes later', async t=>{
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-proof-'));
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  const store = createVerificationRuns(path.join(dir,'proof.json'));
  const task = {id:'a',lastRun:{termId:'3',startedAt:100}};
  const projects = {list:()=>[{id:'p',cwd:dir,tasks:[task],versions:[]}]};
  const hub={baseDir:dir,config:{},terms:new Map(),projects,verificationRuns:store,
    verifyProjectBehavior:createProjectVerification(store,async()=>{})};
  const {handleProjectRoutes}=createProjectRoutes(hub);
  const url=new URL('http://localhost:7777/api/projects/behavior-verification?project=p&task=a');
  async function call(input) {
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify({task:'a',project:'p',...input}))]),
      {method:input?'POST':'GET',headers:{host:'localhost:7777'},socket:{remoteAddress:'127.0.0.1',localPort:7777}});
    let out;
    await handleProjectRoutes(url.pathname,url,req,{},null,(_,code,data)=>{out={code,...data};},()=>true);
    return out;
  }
  const {taskScope}=await call();
  const file='check.test.cjs';
  fs.writeFileSync(path.join(dir,file),"require('node:test')('actual assertion',()=>require('node:assert').equal(4,2+2));");
  const result=await call({taskScope,path:file,behavior:'addition'});
  assert.equal(result.code,200,result.error);
  assert.equal(result.run.status,'pass');
  assert.equal((await call()).behavior,'pass');
  task.lastRun={termId:'4',startedAt:102};
  const stale=await call();
  assert.equal(stale.runs[0].older,true);
  assert.equal(stale.behavior,'unknown');
  assert.equal((await call({previousId:result.run.id,taskScope})).code,409);
  assert.equal((await call({previousId:result.run.id,taskScope:stale.taskScope})).run.status,'pass');
  assert.equal((await call()).behavior,'pass');
  task.version='2.0.0';
  assert.equal((await call()).behavior,'unknown');
});
