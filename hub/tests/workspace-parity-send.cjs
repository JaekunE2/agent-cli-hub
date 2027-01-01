'use strict';
const a=require('node:assert/strict');
module.exports=async({page:p,id,main,width})=>{
  // There is no PTY in this server. Model only its idle status and two sends.
  await p.evaluate(async({sessionId,cwd})=>{
    const original=window.fetch;
    window.testSends=[];
    window.fetch=async(input,init)=>{
      const url=new URL(input instanceof Request?input.url:input,location.href);
      if(url.origin!==location.origin)return original(input,init);
      if(url.pathname==='/api/term/seen')return Response.json({ok:true});
      if(url.pathname==='/api/term/read')return Response.json({ok:true,status:'idle',lines:[]});
      if(url.pathname==='/api/session/subagents')return Response.json({items:[]});
      if(url.pathname!=='/api/term/send')return original(input,init);
      window.testSends.push(await new Request(input,init).json());
      return window.testSends.length===1?Response.json({ok:true}):
        Response.json({ok:false,error:'CLI starting',delivery:'not-sent'},{status:409});
    };
    state.terms=[{id:'1',agent:'codex',exited:null,startedAt:10,sessionId,cwd,status:'idle'}];
    await select({kind:'term',id:'1'},'chat',true);
  },{sessionId:id,cwd:main});
  const prompt=p.locator('[data-chat-prompt]:visible').first();
  const send=p.locator('.chat-comp-host .chat-send-btn:visible').first();
  a.equal(await p.locator('.xterm').count(),0);
  const first='Continue in the same terminal',second='Keep this draft';
  await prompt.fill(first);
  await send.click();
  await p.waitForFunction(()=>window.testSends.length===1&&!chatOutboxes.size&&!chatSendRecovery.size);
  a.equal(await prompt.inputValue(),'');
  await prompt.fill(second);
  await send.click();
  await p.locator('[data-chat-send-note]').filter({hasText:/CLI starting/}).waitFor();
  await p.locator('[data-chat-retry]:visible').first().waitFor();
  a.equal(await prompt.inputValue(),second);
  const writes=await p.evaluate(()=>window.testSends.map(r=>[r.id,r.expectedSessionId,r.expectedStartedAt,r.text]));
  a.deepEqual(writes,[['1',id,10,first],['1',id,10,second]]);
  console.log('PASS chat without terminal panel, exact target, 409 keeps the unsent draft',width);
};
