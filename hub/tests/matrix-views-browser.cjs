'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1366]){
      const p=await b.newPage({viewport:{width,height:850},hasTouch:width<500});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(7000);
      await p.goto(app.url+'/#home');
      await p.waitForSelector('.h-hero');
      await p.evaluate(()=>applyTheme('matrix'));
      for(const kind of ['gpu','apps','projects','search']){
        await p.evaluate(kind=>select({kind}),kind);
        const art=p.locator('#view .ax-emblem').first();
        await art.waitFor();
        assert.match(await art.getAttribute('data-digits'),/^[0-9 \n]+$/);
        assert.equal(await art.getAttribute('aria-hidden'),'true');
        assert.ok(await art.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      }
      await p.locator('#sq').focus();
      await p.evaluate(()=>openCommandPalette());
      const close=p.locator('.cmdk-close');
      if(width<500){
        assert.ok((await close.boundingBox()).height>=44);
        await close.tap();
      }else{
        await p.locator('#cmdkIn').press('Tab');
        assert.ok(await close.evaluate(e=>e.matches(':focus')));
        await close.press('Enter');
      }
      await close.waitFor({state:'detached'});
      assert.ok(await p.locator('#sq').evaluate(e=>e.matches(':focus')));
      await p.evaluate(()=>openCommandPalette());
      const query=p.locator('#cmdkIn');
      await query.dispatchEvent('keydown',{key:'Escape',bubbles:true,isComposing:true});
      assert.ok(await query.isVisible());
      await query.press('Escape');
      assert.equal(await close.count(),0);
      await p.emulateMedia({reducedMotion:'reduce'});
      await p.fill('#sq','일정');
      assert.equal(await p.locator('.ax-emblem').evaluate(e=>getComputedStyle(e,'::before').animationName),'none');
      await p.emulateMedia({forcedColors:'active'});
      assert.ok(await p.locator('.ax-emblem').isHidden());
      await p.emulateMedia({forcedColors:'none'});
      await p.evaluate(()=>applyTheme('light'));
      assert.ok(await p.locator('.ax-emblem').isHidden());
      assert.deepEqual(errors,[]);
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
