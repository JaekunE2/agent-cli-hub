'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[], requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(4500);
    let offline=true;
    await page.route('**/*',async route=>{
      const {pathname:p}=new URL(route.request().url());
      requests.push(route.request().url());
      if(p==='/') return route.fulfill({path:require.resolve('../public/dots-app.html'),contentType:'text/html'});
      const json={
        '/api/dots/status':{accounts:[{id:'a',label:'test',hasAuth:true}]},
        '/api/dots/list':{dots:[{id:'one',isPrimary:true,name:'Dot'}]},
        '/api/dots/messages':{ok:true,messages:[]},
        '/api/dots/relay/recovery':{local:false,enabled:false},
        '/api/dots/relay/diagnose':{dots:'메시지 12건 조회',pickle:'작업 9건 조회',relay:'꺼짐',lastSaved:{at:Date.now(),stopped:1,uncertain:1}},
        '/api/dots/relay/status':offline?{offline:true}:{threads:[{taskId:'P1',state:'paused_delivery',paused:true}],maxTurns:5},
      }[p]||{};
      return route.fulfill({status:p==='/api/dots/send'?503:200,json});
    });
    await page.goto('https://fixture.invalid/');
    await page.click('#btnToggleInsights');
    await page.waitForSelector('#btnStartRelay:visible');
    await page.waitForSelector('#relayRecovery:visible');
    assert.equal(await page.isDisabled('#relayRecovery'),true);
    await page.click('#btnCheckRelay');
    await page.getByText(/작업 9건 조회/).waitFor();
    assert.match(await page.textContent('#relayChecks'),/마지막 저장.*중지된 작업 1건.*전달 확인 필요 1건/);
    assert.equal(requests.some(u=>u.includes('/send') || u.endsWith('/run')),false);
    offline=false;
    await page.evaluate(()=>refreshRelayPanel());
    assert.match(await page.textContent('#relayThreads'),/전달 확인 필요/);
    await page.click('#btnCloseInsights');
    await page.fill('#msgInput','복원 테스트');
    await page.click('#btnSend');
    await page.waitForFunction(()=>document.getElementById('toastMsg').textContent.includes('전송 확인 실패'));
    assert.equal(await page.inputValue('#msgInput'),'복원 테스트');
    assert.ok(requests.every(url=>url.startsWith('https://fixture.invalid/')));
    assert.deepEqual(errors,[]);
    console.log('PASS remote Dots controls and draft restoration');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
