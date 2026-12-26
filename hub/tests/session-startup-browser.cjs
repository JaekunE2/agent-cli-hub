'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:800}});
      p.setDefaultTimeout(5500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=>{
        window.splashes=0;
        new MutationObserver(changes=>{
          for(const c of changes)for(const el of c.addedNodes)if(el.id==='hubSplash')window.splashes++;
        }).observe(document,{subtree:true,childList:true});
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      for(let pass=0;pass<2;pass++){
        if(pass)await p.reload();
        await p.locator('.chat[data-painted]').waitFor();
        assert.equal(await p.evaluate(()=>window.splashes),0);
        await p.evaluate(()=>window.__hubSyncSegPills());
        assert.equal(await p.locator('.bar-dock-seg .seg-pill').count(),0);
        assert.equal(await p.locator('[data-dock-toggle=chat][aria-pressed=true]').count(),1);
      }
      await p.evaluate(()=>localStorage.removeItem('ach-last-sel'));
      await p.goto(app.url+'/?launch-test=home');
      await p.waitForFunction(()=>window.splashes===1);
      assert.deepEqual(await p.evaluate(()=>{
        playHubSplash(true);
        const blur=getComputedStyle(document.querySelector('.hub-splash-veil')).backdropFilter;
        select({kind:'term',id:'1'},'chat');
        return [blur,!!document.getElementById('hubSplash')];
      }),['none',false]);
      await p.getByText('other',{exact:true}).waitFor();
      assert.deepEqual(errors,[]);
      console.log('PASS direct, reload, home and first interaction',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
