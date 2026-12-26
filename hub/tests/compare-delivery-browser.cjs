'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const writes=[],lookups=[];
 const terms=['codex','claude','agy'].map((agent,i)=>({
  agent,id:String(i+1),sessionId:'session-'+i,startedAt:800+i,exited:null,status:i?'idle':'busy',
  responseKind:i===2?'approval':''
 }));
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
  const reply=(body,status=200)=>{res.writeHead(status);res.end(JSON.stringify(body));return true};
  if(u.pathname==='/api/overview')return reply({terms,live:[],consoles:[],features:{deliveryReceipts:true,deliveryLookup:true}});
  if(!['/api/term/send','/api/term/delivery'].includes(u.pathname))return;
  const body=await require('node:stream/consumers').json(req);
  if(u.pathname.endsWith('delivery')){
   lookups.push(body);return reply({ok:true,queued:true});
  }
  writes.push(body);
  if(body.id==='1')return reply({},503);
  return reply({ok:false,error:'미전송',delivery:'not-sent'});
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:390,height:800}});
  p.setDefaultTimeout(5000);
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&state.terms.length===3);
  await p.evaluate(()=>window.openCompareDrawer());
  await p.fill('[data-cmp-prompt]','hello');
  const send=p.locator('[data-cmp-send]');
  await send.click();
  await p.waitForFunction(()=>!document.querySelector('[data-cmp-send]').disabled);
  const one=writes.find(w=>w.id==='1');
  const status=await p.textContent('[data-cmp-status]');
  console.log(status,writes.map(w=>[w.id,!!w.expectedStartedAt,!!w.expectedSessionId]),lookups.length);
  assert.deepEqual(writes.map(w=>w.id).sort(),['1','2']);
  assert.equal(one.expectedStartedAt,800);
  assert.equal(one.expectedSessionId,'session-0');
  assert.ok(one.deliveryId&&one.defer&&one.waitForReady&&one.queueIfBusy);
  assert.deepEqual(lookups,[one]);
  assert.match(status,/대기열/);
  assert.match(status,/미전송/);
  assert.match(status,/보류/);
  await p.evaluate(()=>{state.terms.find(t=>t.id==='2').sessionId='changed'});
  await send.click();
  await p.waitForFunction(()=>!document.querySelector('[data-cmp-send]').disabled);
  assert.equal(writes.length,2);
  console.log('PASS compare receipts, hold and session isolation');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
