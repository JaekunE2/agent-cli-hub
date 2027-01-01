'use strict';
const assert=require('node:assert/strict');
require('./remote-asset-parity-fixture.cjs')(async({p,width,hits})=>{
  const blocked=Promise.withResolvers(),images=()=>hits('hub-toggle.webp');
  assert.equal(images().length,0);
  await p.route('**/hub-toggle.webp?*',async route=>{
    await blocked.promise;
    await route.continue();
  });
  try{
    await p.evaluate(()=>loadSakuga());
    const assets=await p.evaluate(()=>performance.getEntriesByType('resource')
      .filter(x=>/sakuga-(core|hub|controls)\.js/.test(x.name)).map(x=>x.encodedBodySize));
    assert.equal(assets.length,3);
    assert.ok(assets.every(n=>n>0));
    const image=p.waitForResponse('**/hub-toggle.webp?*');
    await p.evaluate(()=>{
      window.tog=document.createElement('sakuga-toggle');
      tog.setAttribute('label','합성 스위치');
      tog.style.cssText='position:fixed;left:30px;top:80px;z-index:100';
      document.body.append(tog);
      tog.checked=true;
    });
    assert.ok(await p.evaluate(()=>tog.b.getAttribute('aria-checked')==='true' &&
      getComputedStyle(tog.b,'::before').left==='64px'));
    blocked.resolve();
    const res=await image;
    assert.equal(res.status(),200);
    assert.match(res.headers()['cache-control'],/immutable/);
    assert.match(res.headers()['content-type'],/image\/webp/);
    const frame=shown=>p.waitForFunction(i=>tog.b.classList.contains('painted')&&tog.shown===i,shown);
    await frame(42);
    await p.evaluate(()=>{tog.checked=false;document.body.append(document.createElement('sakuga-toggle'));});
    await frame(0);
    const button=p.getByRole('switch',{name:'합성 스위치'});
    await button.press('Space');
    await frame(42);
    assert.equal(await button.getAttribute('aria-checked'),'true');
    await button.press('Enter');
    await frame(0);
    assert.equal(await button.getAttribute('aria-checked'),'false');
    assert.equal(images().length,1);
    console.log('PASS toggle single WebP, keyboard, scripts',width,assets,res.headers()['content-length']);
  }finally{blocked.resolve()}
});
