'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,...Array.from({length:120},(_,i)=>({
    role:i%3?'assistant':'user',
    text:'항목 '+i+(i%3?'\n- **작업 내용**과 `git status`를 확인합니다.'.repeat(10):' 문서 검토')
  })));
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await browser.newPage({viewport:{width:390,height:800},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(7000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{window.HUB_RELAY=true;localStorage.setItem('ach-style','sakuga');});
    await p.goto(app.url+'/?open=t:1&tab=chat');
    await p.getByText('other',{exact:true}).waitFor();
    const c=await p.context().newCDPSession(p);
    await c.send('Network.enable');
    await c.send('Network.emulateNetworkConditions',{
      offline:false,latency:150,downloadThroughput:625000,uploadThroughput:125000
    });
    const open=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
    const samples=[];
    for(let i=0;i<3;i++){
      await open('2');
      await p.locator('[data-gi="119"]').waitFor();
      await p.waitForFunction(n=>clientIncidents.filter(x=>x.id==='2'&&x.kind==='세션 전환').length>n,i);
      const sample=await p.evaluate(()=>clientIncidents.find(x=>x.id==='2'&&x.kind==='세션 전환').detail);
      assert.match(sample,i?/릴레이 · 캐시/:/릴레이 · 새로 불러옴/);
      samples.push(sample);
      if(i===2){
        await p.route('**/api/term/send-trace?*',r=>r.fulfill({json:{rows:[]}}));
        await p.locator('[data-chat-tools]:visible').first().click();
        await p.locator('.more-menu').getByText('터미널 조작',{exact:true}).click();
        await p.locator('[data-terminal-trace]').click();
        await p.locator('[data-delivery-steps]').getByText(sample,{exact:false}).first().waitFor();
        await p.locator('.drw-panel [data-drw-close]').click();
      }
      if(i===0)await p.locator('[data-chat-prompt]').fill('보존할 초안');
      else assert.equal(await p.locator('[data-chat-prompt]').inputValue(),'보존할 초안');
      await open('1');
      await p.getByText('other',{exact:true}).waitFor();
    }
    // A rapid reversal must not mount the old cached page after navigation.
    await p.evaluate(()=>{select({kind:'term',id:'2'},'chat');select({kind:'term',id:'1'},'chat');});
    await p.getByText('other',{exact:true}).waitFor();
    await p.waitForTimeout(400);
    assert.equal(await p.locator('[data-gi="119"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log(samples);
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
