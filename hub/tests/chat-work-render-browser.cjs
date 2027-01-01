'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  const errors=[];
  try{
    for(const [width,count] of [[390,20],[1280,60]]){
      const p=await browser.newPage({viewport:{width,height:780},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(5000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=>window.HUB_RELAY=true);
      const rows=Array.from({length:120},(_,i)=>({
        role:i%2?'assistant':'user',text:'Message '+i+'\n'+'some normal text. '.repeat(24)
      }));
      rows.at(-1).workResult={pending:true,id:'w1',files:[{path:'demo.js',added:1,removed:0}],checks:[]};
      data.messages.splice(0,Infinity,...rows);
      const terminal=p.waitForResponse('**/api/term/read?*');
      await p.route('**/api/term/read?*',r=>r.fulfill({json:{
        ok:true,startedAt:1000,status:'idle',turnActive:false,lines:['Worked for 2s','› Ask Codex to do anything']
      }}));
      await p.route('**/api/transcript?*',async r=>{
        await (await terminal).finished();
        await p.evaluate(()=>{
          const build=window.HUB_UX.buildTurnFooterHTML;
          window.builds=[];
          window.HUB_UX.buildTurnFooterHTML=(...args)=>{window.builds.push(args[0].gi);return build(...args)};
          return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        });
        await r.continue();
      },{times:1});
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.locator('[data-work-result]').waitFor();
      // Relay initially loads 40 messages on narrow screens and 120 on desktop.
      const expected=Array.from({length:count},(_,i)=>rows.length-2*count+2*i+1);
      assert.deepEqual(await p.evaluate(()=>window.builds),expected);
      await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
      assert.deepEqual(await p.evaluate(()=>window.builds),expected);
      assert.equal(await p.locator('[data-work-result]').count(),1);
      assert.deepEqual(errors,[]);
      console.log('PASS',count,'answers rendered once with a ready work result',width);
      await p.close();
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
