'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async function check(cwd,server,key){
  const file=path.join(cwd,'data/schedules.json'),projects=path.join(cwd,'data/projects.json');
  const send=(method,suffix,body,headers={})=>server.api('schedules'+suffix,{method,
    headers:{'content-type':'application/json','x-token':key,...headers},body:JSON.stringify(body)});
  const spec={name:'저장',trigger:{kind:'interval',everyMinutes:5},target:{cwd},prompt:'check'};
  const create=(fields={},headers)=>send('POST','',{...spec,...fields},headers);
  try{
    assert.equal((await create({},{forwarded:'for=192.0.2.1'})).status,403);
    assert.equal((await create({target:{cwd:path.join(cwd,'missing')}})).status,404);
    assert(!fs.existsSync(file));
    const res=await create();
    assert.equal(res.status,201);
    const {item,seq}=await res.json();
    assert.equal(seq,1);
    assert.equal(item.state,'paused');
    const route='/'+item.id;
    const edits=await Promise.all(['one','two'].map(name=>send('PATCH',route,{revision:1,name})));
    assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
    const state=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(state.seq,2);
    assert.equal(state.schedules[0].revision,2);
    await require('./check-schedule-pause.cjs')(file,route,send,state);
    const taskId=require('node:crypto').randomUUID();
    fs.writeFileSync(projects,JSON.stringify({projects:[{id:'p',versions:[{number:'v'}],cwd,tasks:[{id:taskId,version:'v'}]}]}));
    const target={projectId:'p',version:'v',taskId};
    assert.equal((await create({target:{...target,version:'bad'}})).status,404);
    assert.equal((await create({target})).status,201);
    const active=await create({activate:true});
    assert.equal(active.status,201);
    assert.equal((await active.json()).item.state,'active');
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(saved.schemaVersion,1);
    assert(saved.schedules.some(item=>item.target.taskId===taskId));
    assert(!fs.existsSync(file+'.lock'));
    console.log('Native drafts, projects, conflicts, pause, archive and persisted state passed');
  }finally{
    for(const f of [file,projects])fs.rmSync(f,{force:true});
    if(fs.existsSync(path.dirname(file)))fs.rmdirSync(path.dirname(file));
  }
};
