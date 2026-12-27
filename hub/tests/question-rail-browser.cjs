'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [360,1320]){
      const p=await b.newPage({viewport:{width,height:820},hasTouch:width<500});
      p.setDefaultTimeout(7000);
      await p.goto(app.url+'/#home');
      await p.waitForSelector('.h-hero');
      await p.evaluate(()=>{
        applyTheme('matrix');
        const shell=document.createElement('div');
        shell.className='chat-shell';
        shell.style.cssText='position:fixed;inset:0;z-index:50';
        document.body.append(shell);
        const box=document.createElement('div');
        box.style.cssText='overflow:auto;height:100%';
        shell.append(box);
        const localQuestions=Array.from({length:42},(_,i)=>({gi:i*2,text:'질문 '+i}));
        box.innerHTML=localQuestions.map(q=>'<div class="msg" style="height:96px" data-gi="'+q.gi+'"></div>').join('');
        box._jumpToIndex=gi=>{window.landed=gi;box.scrollTop=gi*48};
        box.scrollTop=box.scrollHeight;
        return HUB_UX.syncQuestionRail(box,box,{total:85,localQuestions});
      });
      const rail=p.locator('.chat-q-rail');
      await rail.evaluate(el=>el.classList.add('visible'));
      const target=rail.locator('.chat-q-dot').nth(3);
      assert.equal(await target.getAttribute('data-q-idx'),'6');
      if(width<500)await target.tap({force:true});
      else {
        await target.hover({force:true});
        await p.waitForTimeout(180);
        assert.equal(await rail.getAttribute('aria-valuenow'),'7');
        await target.click({force:true});
      }
      assert.equal(await p.evaluate(()=>window.landed),12);
      for(const key of ['Home','ArrowDown','Enter'])await rail.press(key);
      assert.equal(await p.evaluate(()=>window.landed),2);
      await rail.press('End');
      await rail.press('Escape');
      assert.ok(await p.locator('.chat-q-tip').isHidden());
      assert.equal(await p.evaluate(()=>window.landed),2);
      await rail.press('End');
      await rail.press('Enter');
      await p.waitForTimeout(200);
      assert.equal(await p.evaluate(()=>window.landed),82);
      assert.equal(await rail.getAttribute('aria-valuenow'),'42');
    }
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
