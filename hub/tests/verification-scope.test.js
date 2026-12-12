'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {Readable}=require('node:stream');
const {workspace}=require('../preview-workspace');

test('session checks include same-terminal legacy reports without mixing apps or schedules',async t=>{
  const root=await fs.realpath(await fs.mkdtemp(path.join(require('node:os').tmpdir(),'verify-scope-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const term={id:'1',startedAt:123,exited:null,cwd:root};
  const sid='demo', scope={term:term.id,startedAt:term.startedAt};
  const hub={baseDir:root,terms:new Map([['1',term]]),termSessionId:()=>sid,
    index:{get:()=>({cwd:root})},projects:{hidden:()=>new Set()},workspaceExecution:{plan:async()=>{}},
    findScheduleRun:()=>({sessionId:sid,finishedAt:123,targetSnapshot:{primaryCwd:root}}),
    appsMod:()=>({loadStore:()=>({apps:[{id:'demo',cwd:root}]})})};
  const history=require('../preview-history')(root),route=require('../preview-routes')(hub);
  const key=history.key(root,scope);
  const {id}=history.save({scope:{op:'open'},site:{entry:'index.html'},key},[{device:'mobile'}]);
  async function read(body){
    const req=Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req,{method:'POST',socket:{remoteAddress:'127.0.0.1',localPort:7001},headers:{host:'localhost:7001'}});
    let data;
    await route('/api/preview',req,{setHeader(){}},(_,status,value)=>{data={status,...value}});
    return data;
  }
  assert.equal((await read({op:'history',sid})).reports[0].id,id);
  assert.equal((await read({op:'report',sid,id})).results[0].device,'mobile');
  for(const other of [{sid:'other'},{sid,scheduleRunId:'a'},{appId:'demo'}]){
    assert.equal((await read({op:'report',id,...other})).status,409);
  }
  assert.equal(require('../preview-keys')(hub,history,root,scope)[0],history.key(root,{sid}));
  await assert.rejects(workspace(hub,{...scope,linkedSid:'other'}));
  term.startedAt++;
  assert.equal((await read({op:'history',sid})).reports.length,0);
});

test('remote callers cannot start app checks',async()=>{
  let code;
  await require('../app-verification').handle({},'demo',{method:'POST',socket:{remoteAddress:'10.0.0.2'}},{},(_,status)=>code=status);
  assert.equal(code,403);
});
