'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fixture=require('./browser-fixture');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1440]){
      const p=await browser.newPage({viewport:{width,height:750}});
      p.setDefaultTimeout(4000);
      const errors=[],actions=[];
      let limited=false,checking=false;
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/remote/settings',r=>r.fulfill({json:{
        vpn:'auto',ips:[],urls:[],options:{auto:[]},local:7777,port:7777,
        https:8443,setupUrl:'https://login.tailscale.com/f/serve?node=test'
      }}));
      await p.route('**/api/remote/quick*',async r=>{
        if(r.request().method()==='POST')actions.push(r.request().postDataJSON());
        if(checking&&actions.at(-1)?.action==='start')return r.fulfill({json:{
          state:'starting',minutes:0,checking:'DNS 반영 대기 중 · 10초 간격으로 자동 확인 중'
        }});
        if(limited&&actions.at(-1)?.action==='start')return r.fulfill({json:{
          state:'starting',minutes:0,retryAt:Date.now()+60000
        }});
        const renewed=actions.at(-1)?.action==='reconnect';
        const url=renewed?'https://new.trycloudflare.com':'https://mock-test.trycloudflare.com';
        await r.fulfill({json:renewed||actions.at(-1)?.action==='start'?{
          state:'ready',url,code:renewed?'':'12345678',expires:null,minutes:0,
          qr:renewed?null:await require('qrcode').toDataURL(url)
        }:{state:'off'}});
      });
      await p.goto(app.url+'/?open=appearance');
      await p.click('.settings-index [aria-controls="settings-sgRemote"]');
      await p.click('#sgRemote button');
      await p.locator('[data-https] a').waitFor();
      assert.match(await p.innerText('[data-https]'),/Tailscale Serve/);
      const button=p.locator('#quickTunnel [data-toggle]');
      await button.click();
      await p.waitForSelector('#quickTunnel img');
      assert.match(await p.innerText('#quickTunnel [role=status]'),/자동 종료 없음/);
      assert.equal(await p.inputValue('#remoteSettings [name=vpn]'),'auto');
      assert.equal(await p.inputValue('#quickTunnel input'),'https://mock-test.trycloudflare.com');
      assert.ok(await p.locator('#quickTunnel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await button.click();
      await p.waitForSelector('#quickTunnel img',{state:'hidden'});
      assert.deepEqual(actions,[{action:'start',minutes:0},{action:'stop',minutes:0}]);
      limited=true;
      await button.click();
      await p.locator('#quickTunnel [role=status]').filter({hasText:/429.*자동 재시도/}).waitFor();
      assert.equal(await button.innerText(),'연결 취소');
      await button.click();
      await p.locator('#quickTunnel [role=status]').filter({hasText:'꺼짐'}).waitFor();
      limited=false;
      checking=true;
      await button.click();
      await p.locator('#quickTunnel [role=status]').filter({hasText:/DNS 반영 대기 중.*QR 코드/}).waitFor();
      assert.equal(await button.innerText(),'연결 취소');
      assert.equal(await p.isVisible('#quickTunnel [data-address]'),false);
      assert.ok(await p.locator('#quickTunnel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await button.click();
      await p.locator('#quickTunnel [role=status]').filter({hasText:'꺼짐'}).waitFor();
      checking=false;
      if(width===1440){
        await p.route('**/api/remote',r=>r.fulfill({json:{urls:[]}}));
        await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}}));
        await p.click('#btnPhone');
        const panel=p.locator('.remote-share-drawer .quick-tunnel');
        await panel.locator('[data-toggle]').click();
        await panel.locator('[data-reconnect]').click();
        await panel.getByText(/브라우저 인증 완료/).waitFor();
        await panel.locator('[data-copy]').click();
        assert.equal(await p.evaluate(()=>window.copied),'https://new.trycloudflare.com');
        assert.equal(await panel.locator('strong').innerText(),'');
        await panel.locator('[data-toggle]').click();
      }
      assert.deepEqual(errors,[]);
      console.log(width,'OK');
    }
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
