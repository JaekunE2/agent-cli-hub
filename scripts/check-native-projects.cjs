'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pj-read-'));
const cwd=process.argv.includes('--folders-only')?path.join(root,'hub'):root;
const key=require('node:crypto').randomUUID();
const file=path.join(cwd,'data','projects.json');
async function run(){
  if(cwd!==root)fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd,'.token'),key);
  const recovery=process.argv.includes('--recovery-only')&&require('./native-project-recovery.cjs')({file,cwd,key});
  const relay=process.argv.includes('--behavior-only')&&await require('./native-session-isolation-relay.cjs')(cwd);
  if(relay)process.env.CCD_NATIVE_RELAY='1';
  let h;
  try{
    h=await require('./native-server-fixture.cjs')(cwd,key,undefined,undefined,true);
    const get=async query=>{
      const r=await h.api('projects'+query);
      assert.equal(r.status,200);
      return r.json();
    };
    if(recovery)return await recovery({h,get});
    if(process.argv.includes('--collab-only'))return await require('./native-project-collab.cjs')({h,cwd,key,file});
    if(relay)return await require('./native-project-behavior.cjs')({h,cwd,key,file,get,relay});
    if(process.argv.includes('--remove-only'))return await require('./native-project-remove.cjs')({h,cwd,key,file,get});
    if(process.argv.includes('--snapshot-only'))return await require('./native-project-snapshot.cjs')({h,key,cwd});
    if(process.argv.includes('--options-only'))return await require('./native-project-options.cjs')({h,cwd,key});
    if(process.argv.includes('--folders-only'))return await require('./native-project-folders.cjs')({h,cwd,key});
    const local=(await (await h.api('overview')).json()).features;
    const remote=(await (await h.api('overview',{headers:{'x-token':key,'x-real-ip':'192.0.2.17'}})).json()).features;
    for(const feature of ['projectPlanApproval','projectExecutionV3','projectApiTasks','projectAutoModel','freshProjectRetry']){
      assert.equal(local[feature],true,feature);
      assert.notEqual(remote[feature],true,feature+' must stay local');
    }
    assert.deepEqual((await get('')).projects,[]);
    if(process.argv.includes('--edit-only'))return await require('./native-project-edit.cjs')({h,cwd,key,file,get});
    const {data,save}=await require('./native-project-board.cjs')({file,cwd,get});
    const p=(await get('?board=')).projects[0];
    assert.deepEqual([p.pausedAt,p.agent,p.model,p.tasks[0].stage],[undefined,'claude','example','doing']);
    assert.deepEqual(p.sessionIds,['ok']);
    assert(!JSON.stringify(p).includes('hidden'));
    assert.deepEqual(p.subChats.a,[{id:'c',unloaded:true}]);
    assert.equal((await h.api('projects',{headers:{}})).status,401);
    assert.equal((await h.api('projects',{headers:{'x-token':key,'x-forwarded-for':'127.0.0.1'}})).status,403);
    assert.equal((await h.api('projects?board=..%2Fconf')).status,400);
    assert.equal((await h.api('projects',{method:'POST'})).status,415);
    data.projects[0].tasks[0].writePaths=['../bad'];
    save();
    assert.equal((await h.api('projects')).status,503);
    await require('./native-project-folders.cjs')({h,cwd,key});
    console.log('Native project board checks passed');
  }finally{try{if(h)await h.stop(true)}finally{if(relay)await relay.close()}}
}
run().finally(()=>fs.rmSync(root,{recursive:true,force:true}));
