'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname!=='/api/system/update')return false;
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({local:{version:'1.2.3'},available:{tag:'v2.0.0'}}));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(app.url);
    await page.waitForFunction(()=>booted);
    await page.evaluate(()=>window.refreshHubUpdateState());
    assert.deepEqual(await page.locator('[data-hub-version]').allTextContents(),['v1.2.3','v1.2.3']);
    const owner=page.locator('#brandHome');
    await owner.press('Enter');
    assert.ok(await page.evaluate(()=>!!document.activeElement.closest('#srvStatusPop')));
    assert.equal(await page.locator('#srvStatusPop .srv-pop-hd .badge').innerText(),'Hub v1.2.3');
    await page.keyboard.press('Escape');
    assert.ok(await owner.evaluate(el=>document.activeElement===el));
    await owner.click();
    await owner.click();
    assert.equal(await owner.getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#srvStatusPop').count(),0);
    for(const status of ['online','delayed','unexpected','unknown','offline','online']){
      const result=await page.evaluate(status=>{
        state.services={usage:{ok:status==='online',state:status,hasLocalServer:true}};
        if(!document.getElementById('srvStatusPop'))toggleServerStatusPopover();
        paintBrandStatus();
        return {
          label:document.getElementById('brandSub').textContent,
          start:!!document.getElementById('btnStartUsageSrv'),
          pop:document.getElementById('srvStatusPop').innerText
        };
      },status);
      assert.equal(result.start,status==='offline');
      assert.equal(result.label.includes('사용량 꺼짐'),status==='offline');
      if(status==='delayed')assert.match(result.pop,/응답 지연/);
      if(status==='online')assert.match(result.pop,/허브 연결 정상/);
      else assert.match(result.pop,/채팅은 이용 가능/);
    }
    await page.addStyleTag({content:':root{--side-w:248px} .side{transition:none}'});
    for(const width of [1260,320]){
      await page.setViewportSize({width,height:760});
      for(const pty of [true,false]){
        const r=await page.evaluate(({width,pty})=>{
          state.services={ptyHost:{ok:pty},usage:{ok:false,state:'delayed'}};
          paintBrandStatus();
          const sub=document.getElementById(width>760?'brandSub':'mBrandSub');
          const brand=sub.previousElementSibling;
          return [sub.clientWidth,sub.scrollWidth,sub.innerText,brand.clientWidth,brand.scrollWidth];
        },{width,pty});
        assert.ok(r[0]>0 && r[1]<=r[0]+1);
        assert.ok(r[3]>0 && r[4]<=r[3]+1);
        assert.ok(r[2].includes(pty?'사용량 응답 지연':'터미널 재연결'));
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS delay, rejection, recovery and restart button');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
