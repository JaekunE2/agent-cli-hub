'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,1366]) {
      const p=await b.newPage({viewport:{width,height:810},isMobile:width<500,hasTouch:width<500});
      const sends=[];
      await p.route('**/api/term/send', route=>{
        sends.push(route.request().postDataJSON());
        return route.fulfill({json:{ok:true}});
      });
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.locator('#chatLiveHost .msg-live').waitFor();
      const status='<wait>'.repeat(12);
      const result=await p.evaluate(async status=>{
        const sc=document.querySelector('.chat-scroll');
        const q=s=>sc.querySelector('#chatLiveHost '+s);
        const rows=sc._liveChatHints=Array.from({length:3},()=>({
          text:'repeat',sending:true,termId:'2',sentAt:Date.now(),minIndex:150
        }));
        paintChatPending(sc);
        await sc._triggerPoll();
        const card=q('.msg-pending'), reply=q('.msg-live'), line=q('.pending-line:nth-child(2) .msg-body');
        const obs=new MutationObserver(()=>{});
        obs.observe(card,{subtree:true,childList:true,characterData:true,attributes:true});
        for(let i=0;i<10;i++)paintChatPending(sc);
        const changes=obs.takeRecords().length;
        obs.disconnect();
        rows[1].queueLabel=status;
        paintChatPending(sc);
        await sc._triggerPoll();
        const label=q('.pending-line:nth-child(2) .ums').textContent;
        if (line.offsetWidth<90 || sc.scrollWidth>sc.clientWidth+1) throw Error('pending status overflow');
        rows[2].text='edited';
        rows.shift();
        paintChatPending(sc);
        const edited=q('.pending-line:last-child .msg-body').textContent;
        rows.pop();
        rows[0].sending=false;
        rows[0].queueLabel='';
        await sc._triggerPoll();
        const now=q('[data-pending-send-now]');
        paintChatPending(sc);
        await sc._triggerPoll();
        now.click();
        now.click();
        return [changes,label,edited,card.isConnected,reply.isConnected,line===q('.msg-body'),now.isConnected];
      },status);
      assert.deepEqual(result,[0,status,'edited',true,true,true,true]);
      await p.waitForFunction(()=>!document.querySelector('[data-pending-send-now]')?.disabled);
      assert.deepEqual(sends.map(s=>[s.id,s.expectedStartedAt,s.text,s.immediate]),[['2',1000,'repeat',true]]);
      console.log('PASS pending update and immediate send',width);
      await p.close();
    }
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
