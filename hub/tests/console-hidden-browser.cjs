'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')(),b=await chromium.launch({args:['--disable-gpu']});
  const sid='aaaaaaaa-bbbb-cccc-dddd-000000000003',errors=[];
  let count=0,ok=true,text='first';
  try{
    const p=await b.newPage({viewport:{width:390,height:820},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],consoles:[{id:44,title:'fixture',pids:[44]}],
      live:[{pid:44,sessionId:sid,agent:'codex',status:'busy',cwd:'D:/demo'}]}}));
    await p.route('**/api/console/read?*',r=>{
      count++;
      return r.fulfill({json:{ok,lines:ok?[text]:[]}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(session=>select({kind:'console',id:'44',session},'screen'),sid);
    const tab=name=>p.locator('#bar [data-dock-toggle='+name+']').click();
    const hide=v=>p.evaluate(value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    },v);
    const screen=p.locator('#scr');
    await screen.filter({hasText:'first'}).waitFor();
    await tab('chat');
    const input=p.locator('[data-chat-prompt]');
    await input.fill('my draft');
    const tick=()=>p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    ok=false;
    await tick();
    await p.locator('.console-identity[data-readonly=true]').waitFor();
    assert.ok(await input.evaluate(el=>el.readOnly));
    ok=true;
    text='next';
    await tick();
    await p.locator('.console-identity[data-readonly=false]').waitFor();
    assert.equal(await input.inputValue(),'my draft');
    await p.waitForTimeout(1200);
    assert.equal(await screen.textContent(),'first');
    await hide(true);
    const before=count;
    await p.waitForTimeout(1300);
    assert.equal(count,before);
    await hide(false);
    await tab('term');
    await screen.filter({hasText:'next'}).waitFor();
    await hide(true);
    const after=count;
    await p.waitForTimeout(1200);
    assert.equal(count,after);
    assert.deepEqual(errors,[]);
    console.log('PASS chat guard and draft, hidden screen unchanged, live on resume');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
