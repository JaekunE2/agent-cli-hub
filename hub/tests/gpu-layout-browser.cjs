'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage(), errors=[],saved=[];
    p.setDefaultTimeout(3500);
    p.on('pageerror',e=>errors.push(e.message));
    const data={active:[],waiting:[{id:'wait',label:'job',status:'waiting',waitedMs:1}],gpus:[],
      servers:[{id:'test',name:'Long server name '.repeat(10),enabled:true}]};
    await p.route('**/api/gpu',r=>r.fulfill({json:data}));
    await p.route('**/api/gpu/servers',r=>{
      saved.push(r.request().postDataJSON().id);
      return r.fulfill({json:{ok:true,id:'saved',reachable:false,errorCode:[undefined,'auth_failed','constructor'][saved.length-1],error:'hidden-diagnostic'}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(async()=>{ await refreshGpu();await select({kind:'gpu'}); });
    const click=s=>p.locator(s).first().click();
    for (const width of [320,360,390,560,768,1366]){
      await p.setViewportSize({width,height:710});
      await click('[data-gtab=devices]');
      await click('[data-ghost-tab=test]');
      await p.waitForFunction(()=>[...document.querySelectorAll('[data-systab],.gpu-tabs button,.sys-body')].every(b=>
        b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().right<=innerWidth+1));
      await click('[data-gtab=history]');
      await click('[data-gtab=queue]');
    }
    assert.equal(await p.locator('[data-gact=release]').count(),0);
    await click('[data-gact=est]');
    const input=p.locator('dialog [name=val]'),submit=p.locator('dialog [type=submit]');
    for(const text of ['1h30m','90m','01:30','26:15','x']){
      await input.fill(text);
      assert.equal(await submit.isDisabled(),['26:15','x'].includes(text));
      if(text.endsWith('m'))assert.match(await p.innerText('#gpuEstimate'),/90분/);
    }
    await p.keyboard.press('Escape');
    await click('[data-gjob]');
    data.active=[{...data.waiting.pop(),status:'granted',grantedAt:Date.now()}];
    await p.evaluate(()=>refreshGpu());
    assert.ok(await p.locator('[data-dg=release]').isDisabled());
    await p.keyboard.press('Escape');
    await click('[data-gtab=devices]');
    await click('[data-gpu-add-srv]');
    await p.fill('[data-gsrv-in=ssh]','test@fixture.invalid');
    for(const expected of ['주소, 포트','SSH 인증 실패','주소, 포트']){
      await click('[data-gsrv-save]');
      await p.locator('[data-gsrv-status]').filter({hasText:expected}).waitFor();
      assert.match(await p.innerText('[data-gsrv-status]'),/저장 완료 · 연결 실패/);
      assert.doesNotMatch(await p.innerText('.drw-body'),/hidden-diagnostic/);
    }
    assert.deepEqual(saved,[undefined,'saved','saved']);
    assert.deepEqual(errors,[]);
    console.log('PASS GPU navigation, estimates, cancellation and failed server retry');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
