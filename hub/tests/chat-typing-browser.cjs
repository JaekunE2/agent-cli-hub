'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const term={id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',title:'Demo',agent:'codex',status:'idle',exited:null};
  const messages=Array.from({length:36},(_,i)=>({
    role:i%2?'assistant':'user',text:i===35?'가나다 '.repeat(140):'Message '+i
  }));
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true;};
    if(url.pathname==='/api/overview')return json({terms:[term],consoles:[],live:[]});
    if(url.pathname==='/api/transcript')return json({messages,rev:1,total:messages.length,size:messages.length});
    if(url.pathname==='/api/term/read')return json({ok:true,status:'idle',lines:[]});
    if(url.pathname==='/api/artifacts')return json({items:[]});
  });
  let browser;
  try {
    browser=await chromium.launch({args:['--disable-gpu']});
    for(const width of [1200,390,320]){
      const page=await browser.newPage({viewport:{width,height:720}});
      page.setDefaultTimeout(6000);
      await page.addInitScript(()=>localStorage.setItem('ach.chatLiveScreen','0'));
      await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const input=page.locator('[data-chat-prompt]'), sc=page.locator('.chat-scroll');
      const pos=()=>sc.evaluate(async e=>{
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        return {top:e.scrollTop,bottom:e.scrollHeight-e.clientHeight-e.scrollTop,height:e.clientHeight};
      });
      await page.locator('[data-chat-smart-chips] button').first().waitFor();
      const before=await pos();
      await input.click();
      await page.keyboard.insertText('첫 글자');
      assert.deepEqual(await pos(),before);
      await input.fill('한 줄\n'.repeat(9));
      assert.ok(Math.abs((await pos()).bottom)<=1);
      await sc.evaluate(e=>{e.scrollTop=450;});
      const anchor=(await pos()).top;
      await input.fill('짧게');
      assert.equal((await pos()).top,anchor);
      await input.fill('긴 글 '.repeat(150));
      assert.equal((await pos()).top,anchor);
      await page.close();
    }
    console.log('PASS stable chat position while typing');
  } finally {await browser?.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
