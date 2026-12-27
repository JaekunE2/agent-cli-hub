'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,...Array.from({length:130},(_,i)=>({
    role:i%2?'assistant':'user',text:(i%2?'reply ':'question ')+i
  })));
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1366]){
      const p=await b.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      await p.addInitScript(()=>{
        window.HUB_RELAY=true;
        const real=window.fetch;
        window.fetch=(url,opts)=>url.startsWith('/api/transcript/questions?')
          ? new Promise(resolve=>window.deliver=()=>resolve(Response.json({ok:true,total:130,
            questions:Array.from({length:65},(_,i)=>({gi:2*i,text:'question '+2*i}))
          }))) : real(url,opts);
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const rail=p.locator('.chat-q-rail');
      await rail.evaluate(el=>{
        el.classList.add('visible');
        document.querySelector('.chat-scroll')._jumpToIndex=gi=>window.landed=gi;
      });
      const range=()=>rail.evaluate(el=>[el.getAttribute('aria-busy'),el.getAttribute('aria-valuemax')]);
      assert.deepEqual(await range(),['true','60']);
      await rail.press('Home');
      await p.evaluate(()=>deliver());
      await p.waitForFunction(()=>!!document.querySelector('.chat-q-rail')?._afterScrub);
      await rail.press('Enter');
      assert.equal(await p.evaluate(()=>window.landed),10);
      assert.deepEqual(await range(),['false','65']);
      await rail.press('Home');
      await rail.press('Enter');
      assert.equal(await p.evaluate(()=>window.landed),0);
      await rail.evaluate(el=>{
        const v=document.querySelector('.chat-scroll');
        const localQuestions=el._uxQuestions.map(q=>({...q}));
        localQuestions[0].text='edited';
        return HUB_UX.syncQuestionRail(v,v,{total:130,localQuestions});
      });
      assert.match(await rail.locator('.chat-q-dot').first().getAttribute('title'),/edited/);
      console.log('PASS question jump during slow index',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
