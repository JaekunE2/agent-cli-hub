'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {seed}=require('./session-group-folders-fixture.cjs');
require('./phase-fixture.cjs')(seed,async ctx=>{
  const {dir,data:{source,defaultDir,shared,desk:[one,two],other}}=ctx;
  const headers={'x-token':fs.readFileSync(dir+'/.token','utf8'),'content-type':'application/json'};
  async function call(route,body,status=200,extra={},method=body?'PUT':'GET'){
    const r=await ctx.server.api(route,{method,headers:{...headers,...extra},body:body?JSON.stringify(body):undefined});
    const result=await r.json();
    a.equal(r.status,status,[method,route.split('/')[0],result.code].join(' '));
    return result;
  }
  const url='session-groups/desk/folders';
  const session=id=>'sessions/session:codex:'+id+'/folders';
  const save=(revision,primaryCwd=shared,applyToSessions=true)=>({revision,primaryCwd,applyToSessions});
  const snapshot=()=>fs.readFileSync(path.join(dir,'data/workspace-contexts.json'),'utf8');
  const post=body=>call('session-groups',body,200,{},'POST');
  await call(session(one),{revision:0,primaryCwd:source,referenceDirs:[shared,defaultDir]});
  const preview=await call(url),initial=snapshot();
  a.equal(preview.editable,2);a.equal(preview.running,0);
  for(const remote of [{'x-hub-relay-role':'full'},{'cf-connecting-ip':'127.0.0.1'}]){
    await call(url,null,403,remote);
    await call(url,save(preview.revision),403,remote);
  }
  await call(url,save(preview.revision,dir+'/missing'),400);
  await call(url,save(preview.revision,null),400);
  await call(url,{...save(preview.revision),keys:['sid:'+other]},400);
  await call('session-groups/missing/folders',null,404);
  a.equal(snapshot(),initial);
  await post({action:'assign',keys:['sid:'+two],groupId:'touch'});
  await call(url,save(preview.revision),409);
  a.equal(snapshot(),initial);
  await post({action:'assign',keys:['sid:'+two],groupId:'desk'});
  const old=await call(url);
  await call(session(one),{revision:1,primaryCwd:source,referenceDirs:[defaultDir,shared]});
  const edited=snapshot();
  await call(url,save(old.revision),409);a.equal(snapshot(),edited);
  await require('./session-group-folders-live.cjs')({ctx,call,post,url,session,save});
  await ctx.restart();
  a.equal((await call(url+'?default=1')).primaryCwd,shared);
  a.equal((await call(session(two))).primaryCwd,shared);
  console.log('PASS group folders: local only, validation, stale membership, edits, persistence');
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
