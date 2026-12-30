'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pj-read-'));
const key=require('node:crypto').randomUUID();
const file=path.join(cwd,'data','projects.json');
async function run(){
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
    assert.deepEqual((await get('')).projects,[]);
    if(process.argv.includes('--edit-only'))return await require('./native-project-edit.cjs')({h,cwd,key,file,get});
    const src={id:'p1',name:'한글',cwd,autopilot:true,tasks:[
      {id:'a',title:'구현',stage:'doing',checks:['상세 확인'],writePaths:['src/한글']}]};
    const data=require('../hub/import-portable').projects([src,{...src,id:'p2'}]);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const save=()=>fs.writeFileSync(file,JSON.stringify(data));
    save();
    const expected=require('../hub/projects')(file);
    for(const [query,id] of [['',null],['?board=.','.'],['?board=','p1'],['?board=p2','p2']]){
      const r=await get(query);
      assert.equal(r.capabilities.readOnly,false);
      const rows=JSON.parse(JSON.stringify(expected.board([],null,id)));
      // An omitted legacy flag must not make the web client advertise isolation by default.
      for(const p of rows)if(!p.summaryOnly)p.worktreeIsolation=false;
      assert.deepEqual(r.projects,rows);
    }
    const {rowRevision}=await get('?board=p2&rows=1');
    assert(rowRevision);
    assert.deepEqual((await get('?board=p2&rows='+rowRevision)).projects,[0,1]);
    data.projects[0]={...src,agent:'claude',model:'example'};
    data.links.p1={ids:['hidden','ok'],tasks:{hidden:'a',ok:'a'},subChats:{a:[{id:'c',text:'private'}]}};
    data.hidden=['hidden'];
    Object.assign(src.tasks[0],{lastSessionId:'hidden',lastRun:{apiChatId:'hidden'}});
    save();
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
run().finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
