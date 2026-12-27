'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createSessionRoutes}=require('../routes-sessions');

(async()=>{
 const t={id:'2',startedAt:1000,agent:'codex',exited:null};
 const writes=[],checks=[],posts=[];
 const hub={baseDir:__dirname,terms:new Map([[t.id,t]]),config:{},
  writeInteractiveTerm:async(_,data)=>{writes.push(data);return data!=='failed'}};
 const {handleSessionRoutes}=createSessionRoutes(hub);
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(u.pathname!=='/api/term/stream')return false;
  const post=req.method==='POST';
  const body=post?await require('node:stream/consumers').json(req):null;
  if(post)posts.push(body.inputId);
  else checks.push(Object.fromEntries(u.searchParams));
  if(body?.data==='missing'){res.writeHead(503).end();return true}
  return handleSessionRoutes(u.pathname,u,req,res,async()=>body,(_,status,json)=>{
   if(['stall','failed'].includes(body?.data))return;
   if(body?.data==='wrong')return res.end('{"ok":true,"inputId":"wrong"}');
   if(body?.data==='empty')return res.end('{}');
   if(body?.data==='lost')return res.writeHead(503).end();
   res.writeHead(status).end(JSON.stringify(json));
  },()=>true);
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:804},isMobile:true});
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  for(const data of ['ok','lost','wrong','empty','stall','failed','missing']){
   const result=await p.evaluate(async data=>{
    state.features={streamReceipts:true};
    try{
     const reply=await api('/api/term/stream',{method:'POST',body:{id:'2',expectedStartedAt:1000,data},
      signal:AbortSignal.timeout(4500),requireOk:true});
     return reply.inputId;
    }catch(e){return e.code}
   },data);
   assert.equal(posts.length,1,data);
   const id=posts.pop();
   assert.match(id,/^[a-f0-9]{32}$/);
   assert.equal(result,data==='missing'?'DELIVERY_UNKNOWN':data==='failed'?'INPUT_FAILED':id);
   assert.equal(checks.length,data==='ok'?0:data==='missing'?2:1);
   for(const check of checks.splice(0))assert.deepEqual(check,{id:'2',expectedStartedAt:'1000',inputId:id});
   assert.deepEqual(writes.splice(0),data==='missing'?[]:[data]);
  }
  assert.equal(hub.terminalRequestCount(),0);
  console.log('PASS exact stream receipts, no raw key replay or plaintext lookup');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
