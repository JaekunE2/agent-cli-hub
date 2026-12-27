'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:740},isMobile:width===320,hasTouch:width===320,serviceWorkers:'block'});
      p.setDefaultTimeout(7000);
      const errors=[],requests=[];
      p.on('pageerror',e=>errors.push(e.message));
      let live=false,offline=false;
      const st={ok:true,enabled:true,relayUrl:'https://relay.example',fixedUrl:'https://relay.example/h/chb-test/',maxDevices:3};
      await p.route('**/api/relay/status*',r=>{
        const view=new URL(r.request().url()).searchParams.get('view');
        requests.push(view);
        if(offline)return r.fulfill({status:503,json:{error:'offline'}});
        return r.fulfill({json:{...st,remoteVerified:live,connected:live,devices:live?[{id:'1',label:'mobile'.repeat(6)}]:[]}});
      });
      await p.goto(app.url+'/?t=fixture');
      await p.waitForFunction(()=>booted);
      assert.deepEqual(requests,['fallback']);
      await p.evaluate(()=>openCHBookRelayDrawer());
      const el=k=>p.locator('[data-rl-'+k+']');
      assert.equal(await el('state-badge').textContent(),'외부 연결 미확인');
      assert.equal(await el('dev-title').textContent(),'등록된 외부 기기');
      assert.equal(await el('pair-box').isVisible(),false);
      assert.ok(await p.locator('.drw-head h2').evaluate(e=>e.scrollWidth<=e.clientWidth));
      await el('root').locator('summary').click();
      await el('server').fill('https://draft.example');
      live=true;
      await el('refresh').click();
      await el('revoke').waitFor();
      assert.match(await el('dev-title').textContent(),/1 \/ 3/);
      assert.equal(await el('server').inputValue(),'https://draft.example');
      assert.ok(await p.locator('.drw-body').evaluate(e=>e.scrollWidth<=e.clientWidth));
      offline=true;
      await el('refresh').click();
      await p.getByText('상태 확인 실패',{exact:true}).waitFor();
      assert.equal(await el('revoke').count(),0);
      offline=false;
      await el('refresh').click();
      await el('revoke').waitFor();
      await p.keyboard.press('Escape');
      assert.equal(await el('root').count(),0);
      assert.deepEqual(errors,[]);
    }
    console.log('PASS relay drawer status, refresh, draft and narrow layout');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
