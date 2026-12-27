'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1280]){
      const f=require('./console-delivery-fixture')();
      const p=await b.newPage({viewport:{width,height:800},isMobile:width===390,hasTouch:width===390});
      const errors=[],posts=[],checks=[],release=Promise.withResolvers();
      p.setDefaultTimeout(6500);
      p.on('pageerror',err=>errors.push(err.message));
      try{
        await p.addInitScript(()=>window.HUB_RELAY=true);
        await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],
          consoles:[{id:44,windowId:'111',title:'external',pids:[44,55]}],
          live:[{pid:55,sessionId:f.sid,startedAt:200,cwd:'D:/demo',agent:'claude'}],
          features:{consoleReceipts:true,deliveryLookup:true}}}));
        await p.route('**/api/console/read?*',r=>r.fulfill({json:{ok:true,lines:['ready']}}));
        await p.route('**/api/console/send',async r=>{
          posts.push(r.request().postDataJSON());
          await f.request(posts.at(-1));
          await release.promise;
          await r.abort().catch(()=>{});
        });
        await p.route('**/api/console/delivery',async r=>{
          checks.push(r.request().postDataJSON());
          const json=await f.request(checks.at(-1),'/api/console/delivery');
          await r.fulfill({status:json.status,json});
        });
        await p.goto(app.url);
        await p.waitForFunction(()=>booted&&state.consoles.length===1);
        await p.evaluate(session=>select({kind:'console',id:'44',session},'chat'),f.sid);
        const input=p.locator('[data-chat-prompt]:visible').first();
        await input.fill('한글 😀');
        await input.press('Enter');
        await p.locator('.msg-pending').filter({hasText:'한글 😀'}).waitFor();
        await input.fill('next draft');
        if(width===390)release.resolve();
        await p.waitForFunction(()=>!chatSendRecovery.size);
        assert.equal(posts.length,1);
        assert.ok(posts[0].deliveryId);
        assert.deepEqual(checks,posts);
        assert.deepEqual(f.actions.map(q=>q.text||q.keys),['한글 😀',['enter']]);
        assert.equal(f.actions[0].expectedConsolePid,55);
        assert.equal(f.actions[0].expectedWindowId,'111');
        assert.equal(await input.inputValue(),'next draft');
        assert.deepEqual(errors,[]);
        console.log('PASS receipt and draft',width);
      }finally{release.resolve();await p.close();f.close()}
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
