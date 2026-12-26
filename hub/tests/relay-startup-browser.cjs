'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block',viewport:{width:360,height:740}});
    p.setDefaultTimeout(7000);
    const wait=Promise.withResolvers();
    const st={ok:true,enabled:true,connected:true,canManage:true,
      relayUrl:'https://relay.example',fixedUrl:'https://relay.example/h/chb-test/',
      devices:[{id:'1',label:'phone'}]};
    const writes=[];
    let reads=0;
    await p.route('**/api/relay/**',async r=>{
      const req=r.request();
      if(req.method()==='POST'){
        writes.push(req.postDataJSON());
        return r.fulfill({json:{...st,enabled:false,connected:false}});
      }
      if(req.url().endsWith('view=fallback')&&++reads===2){
        await wait.promise;
      }
      await r.fulfill({json:st});
    });
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted&&localStorage.getItem('ach-relay-fixed-url'));
    const pending=p.waitForRequest('**/api/relay/status?view=fallback');
    await p.evaluate(()=>{window.delayed=syncRelayFallbackSW()});
    await pending;
    await p.evaluate(()=>openCHBookRelayDrawer());
    const el=k=>p.locator('[data-rl-'+k+']');
    await el('root').locator('summary').click();
    await el('server').fill('https://draft.example');
    await el('toggle').click();
    await p.waitForFunction(()=>!localStorage.getItem('ach-relay-fixed-url'));
    wait.resolve();
    await p.evaluate(()=>window.delayed);
    assert.deepEqual(writes,[{enabled:false}]);
    assert.equal(await p.evaluate(()=>localStorage.getItem('ach-relay-fixed-url')),null);
    assert.equal(await el('server').inputValue(),'https://draft.example');
    await p.keyboard.press('Escape');
    st.canManage=false;
    await p.evaluate(()=>openCHBookRelayDrawer());
    assert.equal(await el('note').isVisible(),true);
    assert.equal(await p.locator('[data-rl-manage]:visible,[data-rl-revoke]').count(),0);
    assert.equal(await el('copy').isEnabled(),true);
    assert.match(await el('dev-list').textContent(),/phone/);
    console.log('PASS relay fallback ordering, explicit URL save and remote read-only view');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
