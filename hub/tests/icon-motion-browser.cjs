'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [360,1200]){
      const p=await browser.newPage({viewport:{width,height:780},hasTouch:width<500});
      p.setDefaultTimeout(6500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=>{
        window.effects=[];
        const original=Element.prototype.animate;
        Element.prototype.animate=function(frames,opts){
          if(opts?.id==='hub-glyph')effects.push([this.tagName,this.closest('button')?.id]);
          return original.call(this,frames,opts);
        };
      });
      let finish,writes=0;
      const wait=new Promise(r=>finish=r);
      await p.route('**/api/term/send',async r=>{writes++;await wait;await r.fulfill({json:{ok:true}})});
      await p.goto(f.url+'/?open=t:2&tab=chat');
      await p.waitForFunction(()=>booted&&state.terms.length);
      await p.evaluate(s=>{
        applyStyle(s);applyTheme(s==='sakuga'?'light':'dark');
        hubMotion.setMotion('standard');hubVfx.setLevel('vivid');
      },width<500?'sakuga':'default');
      const send=p.locator('.chat-send-btn:visible').first();
      const input=p.locator('[data-chat-prompt]:visible').first();
      await input.fill('test');
      const before=await send.boundingBox();
      await send.evaluate(el=>window.beforeIcon=el.querySelector('svg'));
      if(width<500)await send.tap();else await input.press('Enter');
      await send.locator('.typing-dots').waitFor();
      assert.deepEqual(await send.boundingBox(),before);
      await p.waitForFunction(()=>effects.some(([tag])=>tag==='SPAN'));
      await p.waitForFunction(()=>!beforeIcon.parentNode.getAnimations().length);
      assert.equal(await send.locator('.ico').evaluate(el=>getComputedStyle(el).opacity),'0');
      finish();
      await p.waitForFunction(()=>!chatOutboxes.size);
      assert.equal(writes,1);
      assert.ok(await send.evaluate(el=>el.querySelector('svg')===beforeIcon));
      assert.deepEqual(errors,[]);
      console.log('PASS',width,'send flight, pending, same SVG, one delivery');
    }
  }finally{await browser.close();await f.close()}
})();
