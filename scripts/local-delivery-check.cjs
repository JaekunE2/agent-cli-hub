'use strict';
module.exports = async page => {
  const checks = await page.evaluate(async () => {
    const job = {startedAt:123,sessionId:'test-session'};
    const term = {...job,id:'test',agent:'codex',exited:null,status:'unknown',
      lines:['◦ Working (4m 10s • esc to interrupt) · 1 background'],ok:true};
    const first = {id:'q',startedAt:123,state:'queued',revision:1,editable:true};
    const receipt = {id:'q',state:'confirmed'};
    let checks = 0;
    async function test(want,posts,{live,row,mode,already,lost,behind}={}) {
      let count = 0;
      const ok = await deliverCodexFollowup(term,{...job,mode},'q',async (url,{method,body})=>{
        if (method==='POST') {
          count++;
          if(url!=='/api/term/chat-queue'||body.action!=='send-now'||body.expectedSessionId!==job.sessionId||
            body.expectedStartedAt!==123||body.id!=='q'||body.revision!==1||body.text) return {};
          if(lost) throw Error('connection lost');
          return {receipts:[receipt]};
        }
        if(url.includes('/read?')) return {...term,...live};
        return {live:true,items:behind?[{...first,id:'other'},first]:[{...first,...row}],receipt:already&&receipt};
      });
      if(ok!==want||posts!==count) throw Error('delivery '+checks+' '+ok+' posts='+count);
      checks++;
    }
    await test(true,1);
    await test(true,1,{live:{status:'busy',lines:[]}});
    await test(true,0,{already:true});
    await test(false,1,{lost:true});
    await test(false,0,{mode:'after'});
    await test(false,0,{behind:true});
    for(const row of [{blockedBy:'draft'},{afterTurn:true},{revision:2},{editable:false},{otherSession:true}])
      await test(false,0,{row});
    for(const live of [{needsInput:true},{startedAt:321},{sessionId:'new'},{lines:[]},{status:'idle'}])
      await test(false,0,{live});
    return checks;
  });
  console.log('Delivery checks',checks);
};
