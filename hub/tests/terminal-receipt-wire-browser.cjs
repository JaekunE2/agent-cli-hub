'use strict';
const a=require('node:assert/strict'),receipts=require('./terminal-receipt-fixture.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,read,until,overview})=>{
  const sent=[],checks=[],accepted=[];
  const ready=()=>write('\x1b[2J\x1b[H─ Worked for 3s ─\r\n• ready\r\n› Ask anything\r\n? for shortcuts');
  ready();
  await until(async()=>(await overview()).status==='idle');
  const p=await open(390,page=>page.addInitScript(()=>window.HUB_RELAY=true));
  await receipts(p,['/api/term/send','/api/term/delivery'],async(body,path,method,native)=>{
    const send=path.endsWith('/send');
    (send?sent:checks).push(body);
    const reply=await native();
    if(send&&reply.payload.ok&&!reply.payload.replayed){
      accepted.push(body.text);
      return {fault:sent.length===1?'reset':'partial'};
    }
    if(!send&&checks.length===1)return {fault:'partial'};
    return reply;
  });
  await show(p,'chat');
  const input=p.locator('[data-chat-prompt]:visible').first();
  for(const text of ['first','second']){
    await input.fill(text);
    await input.press('Enter');
    await until(()=>read('keys').includes(text));
    ready();
  }
  await input.fill('draft');
  await p.waitForFunction(()=>!chatOutboxes.size&&!chatSendRecovery.size,null,{timeout:12000});
  a.deepEqual(accepted,['first','second']);
  a.equal(sent.length,2);
  a.ok(checks.length>=2&&checks.every(x=>sent.some(y=>y.deliveryId===x.deliveryId)));
  for(const word of accepted)a.equal(read('keys').split(word).length,2);
  a.equal(await input.inputValue(),'draft');
  console.log('PASS Rust: loss after acceptance and during receipt check, no duplicate PTY input');
}).catch(e=>{console.error(e);process.exitCode=1});
