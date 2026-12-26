'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async()=>{
  const {app} = await require('./chat-session-fixture')();
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const ts = '2026-12-24T01:30:00Z';
    const messages = [{role:'user',text:'이미지 확인'}, {role:'assistant',text:'수정 완료',ts}];
    const verificationRuns = [{at:21,stamp:ts,kind:'image',path:'D:/demo/single.png',id:'check',group:'one',criteria:{},evidence:{}}];
    for(const width of [1280,390]){
      const p = await browser.newPage({viewport:{width,height:760}});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error' && m.text().includes('function'))console.log(m.text().slice(0,160))});
      let broken = width===390;
      await p.route('**/api/transcript?*',r=>r.fulfill({json:{
        messages:broken?[null]:messages, verificationRuns,base:20,total:22,rev:1
      }}));
      await p.goto(app.url+'/?open=t:2&tab=chat');
      if(broken){
        await p.locator('[data-retry-transcript]').waitFor();
        broken=false;
        await p.locator('[data-retry-transcript]').click();
      }
      await p.locator('#chatMsgsHost .msg.assistant').first().waitFor();
      assert.match(await p.locator('#chatMsgsHost').innerText(),/수정 완료/);
      assert.deepEqual(errors,[]);
      console.log('PASS',width);
    }
  }finally{await browser.close();await app.close()}
})()
