'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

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
      const [reads,changes,selected]=await rail.evaluate(async el=>{
        const rect=el.getBoundingClientRect.bind(el), y=rect().top+50;
        let reads=0,changes=0;
        const event=(type,id=2)=>new PointerEvent(type,{bubbles:true,pointerId:id,pointerType:'touch',clientY:y});
        el.dispatchEvent(event('pointerdown'));
        const tip=document.querySelector('.chat-q-tip');
        const watch=new MutationObserver(records=>changes+=records.length);
        watch.observe(tip,{subtree:true,childList:true,characterData:true});
        el.getBoundingClientRect=()=>{reads++;return rect()};
        for(let i=0;i<80;i++)el.dispatchEvent(event('pointermove'));
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const selected=el.getAttribute('aria-valuenow');
        el.dispatchEvent(event('pointerup'));
        await Promise.resolve();
        watch.disconnect();
        return [reads,changes,Number(selected)];
      });
      assert.ok(reads<=2,'at most one move per frame, then release');
      assert.equal(changes,0);
      assert.equal(await p.evaluate(()=>window.landed),2*(selected-1));
      assert.ok(await p.locator('.chat-q-tip').isHidden());
      console.log('PASS question scrub batching',width);
      await p.close();
    }
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
