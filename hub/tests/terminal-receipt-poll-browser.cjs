'use strict';
const a=require('node:assert/strict'),receipts=require('./terminal-receipt-fixture.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,term,write,read,until})=>{
  write('\x1b[2J\x1b[H─ Worked for 3s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  let expected='';
  for(const width of [390,1280]){
    const posts=[],checks=[],states=[];
    const page=await open(width,p=>p.addInitScript(()=>window.HUB_RELAY=true));
    await receipts(page,['/api/console/send','/api/console/delivery'],async(body,path,method,native)=>{
      const send=path.endsWith('/send');
      (send?posts:checks).push(body);
      const reply=await native();
      if(send)return width===390?{status:503}:{fault:'stall'};
      if(checks.length===1){
        // A delayed receipt is retried without dispatching another console input.
        states.push(202);
        return {status:202,payload:{ok:false,code:'DELIVERY_PENDING'}};
      }
      states.push(reply.status);
      return reply;
    });
    const text='한글 😀'.repeat(5000);
    const result=await page.evaluate(async body=>{
      Object.assign(state.features,{consoleReceipts:true,deliveryLookup:true,receiptPolling:true});
      let pending=0;
      const r=await api('/api/console/send',{method:'POST',body,onDeliveryUnknown(){pending++}});
      return [pending,r.ok,r.replayed];
    },{pid:term.pid,expectedConsolePid:term.pid,expectedSessionId:term.meta.sessionId,
      expectedStartedAt:term.startedAt,submit:true,interactiveReply:true,text});
    a.deepEqual(result,[1,true,true]);
    a.equal(posts.length,1);
    a.deepEqual(states,[202,200]);
    a.equal(checks.length,2);
    a.ok(JSON.stringify(checks[0]).length<150);
    a.deepEqual(checks[0],checks[1]);
    a.equal(checks[0].deliveryId,posts[0].deliveryId);
    expected+='\x1b[200~'+text+'\x1b[201~\r';
    await until(()=>read('keys').length>=expected.length);
    a.ok(read('keys')===expected);
    console.log('PASS compact pending receipt, single Rust console dispatch',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
