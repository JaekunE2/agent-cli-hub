'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const mode of ['hidden','offline']){
      const p=await b.newPage({viewport:{width:375,height:780},isMobile:true,hasTouch:true});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(mode=>{
        window.HUB_RELAY=true;
        window.pages=[];
        let gone=false;
        Object.defineProperty(document,'hidden',{get:()=>mode==='hidden' && gone});
        Object.defineProperty(navigator,'onLine',{get:()=>mode!=='offline'||!gone});
        window.change=value=>{
          gone=value;
          if(mode==='hidden')document.dispatchEvent(new Event('visibilitychange'));
          else window.dispatchEvent(new Event(gone?'offline':'online'));
        };
        const load=window.fetch;
        window.fetch=(path,opts)=>{
          if(!path.startsWith('/api/transcript?'))return load(path,opts);
          return new Promise(done=>pages.push({signal:opts.signal,finish:text=>done(Response.json({
            messages:[{role:'assistant',text}],total:1
          }))}));
        };
      },mode);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.waitForFunction(()=>pages.length===1);
      await p.evaluate(()=>change(true));
      await p.waitForTimeout(2600);
      assert.equal(await p.evaluate(()=>pages.length),1);
      await p.evaluate(()=>change(false));
      await p.waitForFunction(()=>pages.length===2,null,{timeout:1700});
      if(mode==='offline'){
        await p.evaluate(()=>document.querySelector('.chat-scroll')._notifyOutput());
        await p.waitForTimeout(200);
      }
      await p.evaluate(()=>pages[1].finish('first reply'));
      const chat=p.locator('#chatMsgsHost');
      await chat.getByText('first reply',{exact:true}).waitFor();
      if(mode==='hidden'){
        await p.waitForTimeout(320);
        assert.equal(await p.evaluate(()=>pages.length),2);
        await p.evaluate(()=>{void document.querySelector('.chat-scroll')._triggerPoll()});
      }
      await p.waitForFunction(()=>pages.length===3);
      await p.evaluate(()=>pages[2].finish('newer reply'));
      await chat.getByText('newer reply',{exact:true}).waitFor();
      assert.ok(await p.evaluate(()=>pages[0].signal.aborted));
      assert.deepEqual(errors,[]);
      console.log('PASS wake reuses the retry and preserves later changes',mode);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
