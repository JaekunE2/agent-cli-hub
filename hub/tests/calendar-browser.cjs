'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fixture=require('./browser-fixture');
(async()=>{
  let browser;
  const errors=[], requests=[];
  const app=await fixture({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(!url.pathname.startsWith('/api/calendar')) return false;
    if(req.method==='POST'){
      let body='';for await(const part of req)body+=part;
      requests.push(JSON.parse(body));
    }
    res.end(JSON.stringify({ok:true,items:[{date:'2026-12-25',kind:'task',title:'확인',id:'a',tags:['한글']}]}));
    return true;
  });
  try {
    browser=await chromium.launch();
    const p=await browser.newPage();
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url+'/?t=fixture#calendar');
    const click=a=>p.click(`[data-cal="${a}"]`);
    for(const width of [320,360,390,768,1366]){
      await p.setViewportSize({width,height:770});
      await p.evaluate(()=>{select({kind:'calendar'});CAL.month=new Date(2026,11,1);CAL.day='2026-12-25';paintCalendar();});
      await click('next');
      await p.waitForFunction(()=>document.activeElement.dataset.cal==='next');
      assert.match(await p.textContent('.cal-selected h2'),/2027/);
      assert.equal(await p.locator('.cal-month').evaluate(el=>getComputedStyle(el).animationName),
        await p.evaluate(()=>hubMotion.reduced())?'none':'hub-month');
      assert(await p.locator('.cal-top').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await click('prev');
      await p.click('[data-cal-day="2026-12-25"]');
      await click('addev');
      await p.fill('#ceT','회의');
      await p.uncheck('#ceAll');
      await p.fill('#ceS','14:00');
      await p.fill('#ceE','13:00');
      await p.click('[data-ok]');
      assert.equal(requests.length,0);
      assert(await p.isVisible('[data-cal-error]'));
      await p.check('#ceAll');
      await p.click('[data-ok]');
      await p.waitForSelector('#ceT',{state:'detached'});
      assert.equal(requests.shift().event.time,null);
      await click('addtask');
      await p.fill('#ctT','마감');
      await p.click('[data-tag="한글"]');
      await p.locator('#ctG').pressSequentially(' #a, a');
      await p.click('[data-ok]');
      await p.waitForSelector('#ctT',{state:'detached'});
      assert.deepEqual(requests.shift().tags,['한글','a']);
      assert.deepEqual(errors,[]);
      console.log('PASS calendar',width);
    }
  } finally {await browser?.close();await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
