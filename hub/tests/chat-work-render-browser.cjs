'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  const errors=[];
  try{
    const p=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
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
        window.builds=0;
        window.HUB_UX.buildTurnFooterHTML=(...args)=>{window.builds++;return build(...args)};
        return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      });
      await r.continue();
    },{times:1});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('[data-work-result]').waitFor();
    assert.equal(await p.evaluate(()=>window.builds),60);
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    assert.equal(await p.evaluate(()=>window.builds),60);
    assert.equal(await p.locator('[data-work-result]').count(),1);
    assert.deepEqual(errors,[]);
    console.log('PASS 60 answers rendered once with a ready work result');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
