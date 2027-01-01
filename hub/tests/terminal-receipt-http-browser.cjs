'use strict';
const a=require('node:assert/strict'),receipts=require('./terminal-receipt-fixture.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,term,read,write,until})=>{
  const p=await open(390,page=>page.addInitScript(()=>window.HUB_RELAY=true));
  const requests=[],results=[];
  write('\x1b[2J\x1b[H─ Worked for 2s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  await receipts(p,['/api/term/send','/api/term/delivery'],async(body,path,method,native)=>{
    const reply=await native();
    requests.push(body);
    if(path.endsWith('/delivery'))return reply;
    results.push(reply.status);
    if(body.text==='reset'||body.text==='partial')return {fault:body.text};
    if(body.text==='empty')return {payload:{}};
    return {status:Number(body.text)};
  });
  let expected='';
  for(const text of ['reset','empty','partial','503','408']){
    const data=await p.evaluate(body=>{
      Object.assign(state.features,{deliveryReceipts:true,deliveryLookup:true});
      return api('/api/term/send',{method:'POST',body});
    },{id:term.id,expectedStartedAt:term.startedAt,expectedSessionId:term.meta.sessionId,text,submit:true,interactiveReply:true});
    a.ok(data.ok&&data.replayed,text);
    a.deepEqual(results.splice(0),[200]);
    a.ok(requests.length>=2);
    a.ok(requests[0].deliveryId);
    for(const item of requests)a.deepEqual(item,requests[0]);
    requests.length=0;
    expected+='\x1b[200~'+text+'\x1b[201~\r';
    await until(()=>read('keys').endsWith('\r'));
    a.equal(read('keys'),expected);
  }
  console.log('PASS one Rust PTY dispatch per reset, incomplete acknowledgement, 503 and 408');
}).catch(e=>{console.error(e);process.exitCode=1});
