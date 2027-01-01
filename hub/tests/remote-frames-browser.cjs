'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,...Array.from({length:120},(_,i)=>({
    role:i%3?'assistant':'user',
    text:'항목 '+i+(i%3?'\n- **작업 내용**과 `git status`를 확인합니다.'.repeat(10):' 문서 검토')
  })));
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await browser.newPage({viewport:{width,height:800}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=>{window.HUB_RELAY=true;localStorage.setItem('ach-style','sakuga');});
      await p.goto(app.url+'/?open=t:1&tab=chat');
      await p.getByText('other',{exact:true}).waitFor();
      await p.evaluate(()=>{hubMotion.setMotion('standard');hubVfx.setLevel('vivid');});
      const stats=await p.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame);
        const out=[];
        for (let i=0;i<3;i++) {
          await frame();
          const start=performance.now(),frames=[];
          let ready,peak=0;
          select({kind:'term',id:'2'},'chat');
          let prev=start;
          for(;;){
            await frame();
            const now=performance.now(),gap=now-prev;
            prev=now;
            frames.push(gap);
            if(!ready && document.querySelector('[data-gi="119"]'))ready=now-start;
            peak=Math.max(peak,document.querySelectorAll('#chatMsgsHost *').length);
            if(ready && now-start>ready+350)break;
            if(now-start>6000)throw Error('missing answer');
          }
          out.push({paint:Math.round(ready),max:Math.round(Math.max(...frames)),long:frames.filter(x=>x>50).length,peak});
          select({kind:'term',id:'1'},'chat');
          await new Promise(r=>setTimeout(r,300));
        }
        return out;
      });
      assert.ok(stats.every(x=>x.peak<3400),JSON.stringify(stats));
      await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
      await p.waitForSelector('[data-gi="119"]');
      await p.waitForTimeout(500);
      const keys=await p.evaluate(async()=>{
        const el=document.querySelector('[data-chat-prompt]');
        const startFocus=performance.now();
        el.focus();
        await new Promise(requestAnimationFrame);
        const focus=Math.round(performance.now()-startFocus),gaps=[];
        for (const data of '한글입력반응속도확인중입니다'){
          const start=performance.now();
          el.value+=data;
          el.dispatchEvent(new InputEvent('input',{data,bubbles:true,inputType:'insertText'}));
          await new Promise(requestAnimationFrame);
          gaps.push(Math.round(performance.now()-start));
        }
        gaps.sort((a,b)=>a-b);
        return {focus,median:gaps[gaps.length>>1],max:gaps.at(-1),long:gaps.filter(x=>x>50).length};
      });
      if(width===390){
        const rows=p.locator('#chatMsgsHost > .msg[data-gi]');
        assert.equal(await rows.count(),40);
        await p.locator('[data-load-older]').evaluate(el=>el.click());
        await p.locator('[data-gi="0"]').waitFor({state:'attached'});
        assert.equal(await rows.count(),120);
      }
      const early=p.locator('#chatMsgsHost [data-gi="3"]');
      const icons=early.locator('.msg-acts button svg');
      assert.equal(await icons.count(),0);
      assert.equal(await early.locator('.msg-acts button[aria-label]').count(),6);
      await early.evaluate(el=>el.scrollIntoView({block:'center'}));
      await icons.first().waitFor({state:'attached'});
      assert.equal(await icons.count(),6);
      assert.equal(await early.locator('[data-copy-mi]').getAttribute('data-copy-mi'),'3');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,stats,keys}));
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
