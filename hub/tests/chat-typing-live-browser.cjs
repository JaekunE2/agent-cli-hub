'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const term={id:'2',agent:'codex',exited:null,status:'busy',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002'};
  const messages=[{role:'user',text:'첫 요청\n'.repeat(90)},{role:'assistant',text:'진행 중'}];
  let busy=true;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const json=d=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));return true;};
    if(url.pathname==='/api/overview')return json({terms:[term],consoles:[],live:[]});
    if(url.pathname==='/api/transcript')return json({messages,rev:messages.length,total:messages.length});
    if(url.pathname==='/api/term/read')return json({ok:true,turnActive:busy,status:busy?'busy':'idle',
      lines:busy?['Working '+messages.length]:[]});
  });
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    for(const width of [1200,390]){
      busy=true;
      messages.length=2;
      const page=await browser.newPage({viewport:{width,height:720}});
      page.setDefaultTimeout(6000);
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      await page.locator('.chat-live-pre').waitFor();
      const input=page.locator('[data-chat-prompt]');
      await input.click();
      const position=()=>page.evaluate(async()=>{
        const sc=document.querySelector('.chat-scroll');
        await sc._triggerPoll();
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        return ['.msg[data-gi="1"]','[data-chat-prompt]'].map(sel=>document.querySelector(sel).getBoundingClientRect().top);
      });
      // Measure after the initial message entrance transform has settled.
      await page.locator('.msg[data-gi="1"].hub-msg-enter').waitFor({state:'detached'});
      const before=await position();
      await input.evaluate(el=>{
        window.delays=[];
        el.addEventListener('input',e=>{
          const at=e.timeStamp;
          requestAnimationFrame(()=>delays.push(performance.now()-at));
        });
      });
      for(const key of '한글입력계속합니다'){
        await page.keyboard.insertText(key);
        busy=key!=='다';
        messages.push({role:'assistant',text:'결과 '+key+' 응답'.repeat(2048),ts:new Date().toISOString(),codexTurnId:'turn'});
        assert.deepEqual(await position(),before);
      }
      assert.equal(await input.inputValue(),'한글입력계속합니다');
      const delays=await page.evaluate(()=>window.delays);
      console.log('input to frame ms',width,delays);
      assert.equal(delays.length,9);
      assert.ok(Math.max(...delays)<250);
      await page.locator('.chat-bottom-float button').click();
      await page.locator('.msg[data-gi="10"]').waitFor();
      assert.equal(await input.inputValue(),'한글입력계속합니다');
      await page.locator('[data-chat-tools]').first().click();
      const more=page.getByRole('menuitem',{name:'더 보기',exact:true});
      if(await more.isVisible())await more.click();
      await page.getByRole('menuitem',{name:'최근 작업 요약'}).click();
      await page.getByRole('menuitem',{name:/결과 다/}).first().click();
      assert.equal(await input.inputValue(),'한글입력계속합니다');
      await page.close();
    }
    console.log('PASS typing through forced refreshes, completion, and explicit jump');
  }finally{await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
