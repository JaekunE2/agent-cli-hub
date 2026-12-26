'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  const {promise,resolve}=Promise.withResolvers();
  const sid='aaaaaaaa-bbbb-cccc-dddd-000000000003';
  let reads=0;
  const errors=[];
  try{
    const p=await b.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>window.HUB_RELAY=true);
    const last={role:'assistant',text:'first response'};
    data.messages.splice(0,Infinity,{role:'user',text:'test'},last);
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],
      consoles:[{id:44,title:'external',pids:[44]}],
      live:[{pid:44,sessionId:sid,agent:'codex',status:'busy',cwd:'D:/demo'}]}}));
    await p.route('**/api/console/read?*',async r=>{
      reads++;
      await promise;
      await r.fulfill({json:{ok:true,lines:['Checking fixture']}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>typeof select==='function'&&state.consoles?.length);
    const read=p.waitForRequest('**/api/console/read?*');
    await p.evaluate(id=>{select({kind:'recent',id},'chat')},sid);
    await read;
    await p.getByText(last.text,{exact:true}).first().waitFor();
    last.text='second response';
    data.rev++;
    await p.evaluate(()=>{void document.querySelector('.chat-scroll')._triggerPoll()});
    const second=p.getByText(last.text,{exact:true}).first();
    await second.waitFor();
    assert.equal(reads,1);
    resolve();
    await p.locator('.msg-live').waitFor();
    assert.ok(await second.isVisible());
    assert.deepEqual(errors,[]);
    console.log('PASS external console preview does not block the next reply');
  }finally{resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
