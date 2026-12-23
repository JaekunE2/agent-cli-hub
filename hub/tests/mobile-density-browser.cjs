'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(7500);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    await p.route('**/api/chat-progress*',r=>r.fulfill({json:{
      enabled:true,available:true,currentId:'0',key:'mobile',recent:[0,1,2].map(i=>{
        const end=Date.now()-i*600000;
        return {requestId:String(i),startedAt:end-120000,status:i?'done':'running',endedAt:i?end:null,
          percent:i?100:30,message:'진행',history:[{percent:20,message:'긴 테스트 '.repeat(50),at:end-90000}]};
      })}}));
    for(const width of [320,390,430]){
      await p.setViewportSize({width,height:760});
      await p.evaluate(()=>select({kind:'terms'},null,true));
      const status=p.locator('.terms-mobile-filter');
      await status.selectOption('idle');
      assert.equal(await p.evaluate(()=>state.termFilter),'idle');
      assert.ok((await p.locator('.terms-controls').boundingBox()).height<=52);
      await status.selectOption('');
      await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
      const host=p.locator('.chat-progress-host');
      const button=host.locator(':scope > button');
      await button.waitFor();
      if(await button.getAttribute('aria-expanded')==='false')await button.tap();
      await host.locator('select').selectOption({index:1});
      assert.ok((await host.boundingBox()).height<=200);
      assert.ok(await host.locator('select').evaluate(e=>e.scrollWidth<=e.clientWidth+2));
      await button.tap();
      await p.locator('.msg.user [data-msg-more]').first().tap();
      await p.locator('.chat-hold-menu').getByText('이 메시지 참조').tap();
      await p.locator('[data-chat-quote]:visible').waitFor();
      assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
