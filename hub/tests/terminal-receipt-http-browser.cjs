'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('playwright');
const {createSessionRoutes}=require('../routes-sessions');
(async()=>{
 const baseDir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'hub-ack-'));
 const sent=[],requests=[];
 const term={id:'2',exited:null,startedAt:100,meta:{sessionId:'demo'},
   proc:{write(text){sent.push(text);return {ok:true}}}};
 const hub={baseDir,terms:new Map([['2',term]]),readTerm:()=>[],touchUserInput(){},isCodexTerm:()=>false,sleep:async()=>{}};
 const {handleSessionRoutes}=createSessionRoutes(hub);
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  if(!['/api/term/send','/api/term/delivery'].includes(u.pathname))return false;
  const write=u.pathname.endsWith('/send');
  const body=await require('node:stream/consumers').json(req);
  requests.push({...body});
  return handleSessionRoutes(u.pathname,u,req,res,async()=>body,(_,status,payload)=>{
    if(write && payload.ok && !payload.replayed){
      if(body.text==='reset')return res.destroy();
      if(body.text==='empty')return res.end('{}');
      if(body.text==='partial')return res.end('{"ok":');
      return res.writeHead(Number(body.text)).end();
    }
    res.writeHead(status).end(JSON.stringify(payload));
  },()=>true);
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:830},isMobile:true});
  await p.addInitScript(()=>window.HUB_RELAY=true);
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  await p.evaluate(()=>{
    const original=window.fetch;
    window.posts=0;
    window.fetch=(url,init)=>{
     if(url==='/api/term/send')posts++;
     return original(url,init);
    };
  });
  for (const text of ['reset','empty','partial','503','408']){
   const data=await p.evaluate(text=>{
    Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
    return api('/api/term/send',{method:'POST',body:{
      id:'2',expectedStartedAt:100,expectedSessionId:'demo',text,submit:true
    }});
   },text);
   assert.ok(data.ok&&data.replayed,text);
   // Chromium may retry a reused HTTP socket even for a single fetch.
   assert.ok(requests.length>=2);
   assert.ok(requests[0].deliveryId);
   for(const item of requests)assert.deepEqual(item,requests[0]);
   requests.length=0;
   assert.deepEqual(sent.splice(0),[text,'\r']);
  }
  assert.equal(await p.evaluate(()=>posts),5);
  assert.equal(hub.terminalRequestCount(),0);
  console.log('PASS single PTY dispatch after reset, incomplete acknowledgement, 503 and 408');
 }finally{await b.close();await app.close();fs.rmSync(baseDir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
