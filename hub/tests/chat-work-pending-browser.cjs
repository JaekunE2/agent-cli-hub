'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
async function check(browser,width){
  const {app,data}=await require('./chat-session-fixture')();
  const p=await browser.newPage({viewport:{width,height:800},isMobile:width<700,hasTouch:width<700});
  const {promise,resolve}=Promise.withResolvers();
  let busy=true,reads=0;
  const errors=[];
  try{
    p.setDefaultTimeout(3800);
    p.on('pageerror',e=>errors.push(e.message));
    if(width<700)await p.addInitScript(()=>window.HUB_RELAY=true);
    const last={role:'assistant',text:'first response',
      workResult:{pending:true,id:'w1',files:[{path:'demo.js',added:1,removed:2}],checks:[]}};
    data.messages.splice(0,Infinity,{role:'user',text:'test',ts:new Date().toISOString()},last);
    await p.route('**/api/term/read?*',async r=>{
      reads++;
      await promise;
      await r.fulfill({json:{ok:true,startedAt:1000,status:busy?'busy':'idle',turnActive:busy,
        lines:busy?['Working']:['Worked for 2s','› Ask Codex to do anything']}});
    });
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const card=p.locator('[data-work-result]');
    await p.getByText(last.text,{exact:true}).first().waitFor();
    assert.equal(await card.count(),0);
    last.text='second response';
    data.rev++;
    await p.evaluate(()=>{void document.querySelector('.chat-scroll')._triggerPoll()});
    const reply=p.getByText(last.text,{exact:true}).first();
    await reply.waitFor();
    assert.equal(reads,1);
    assert.equal(await card.count(),0);
    resolve();
    await p.locator('.msg-live').waitFor();
    assert.equal(await card.count(),0);
    busy=false;
    const poll=()=>p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    const read=p.waitForRequest('**/api/artifact-file?test');
    const gate=Promise.withResolvers();
    await p.route('**/api/artifact-file?test',async r=>{
      await gate.promise;
      await r.fulfill({contentType:'text/html',body:'<h1>Test</h1>'});
    });
    await p.evaluate(ts=>{pendingRegionChecks.set(regionTargetKey(state.sel),{
      text:'test',sentAt:Date.parse(ts),
      html:{expected:'Test'},url:new URL('/api/artifact-file?test',location.href)
    })},data.messages[0].ts);
    const finished=poll();
    try{await read;await card.waitFor({timeout:2000})}
    finally{gate.resolve();await finished}
    const stable=await card.elementHandle();
    await poll();
    assert.ok(await stable.evaluate(el=>el.isConnected));
    assert.equal(await card.count(),1);
    assert.ok(await reply.isVisible());
    assert.deepEqual(errors,[]);
    console.log('PASS text before preview, card before verification',width);
  }finally{resolve();await p.close();await app.close()}
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const width of [390,1280])await check(b,width)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
