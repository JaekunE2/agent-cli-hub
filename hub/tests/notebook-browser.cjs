'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try{
    for(const width of [320,390,768,1366]){
      const p=await browser.newPage({viewport:{width,height:750}});
      const mock=await require('./notebook-fixture.cjs')(p);
      const tab=k=>p.click(`[data-tab=${k}]`);
      const select=async i=>{
        if(width<=820)await p.click('#btnMobToggleList');
        await p.fill('#nbSearch','테스트 '+i);
        await p.click(`[data-id=nb${i}]`);
      };
      await tab('qa');
      await p.fill('#qaInput','어떻게?');
      await tab('sources');
      await p.click('[data-retry]');
      await p.getByText(/준비됨 2/).waitFor();
      assert.equal(mock.calls[0].p,'/api/notebooks/nb0/sources/doc3/refresh');
      await tab('qa');
      assert.equal(await p.inputValue('#qaInput'),'어떻게?');
      await p.check('#qaSaveNote');
      let reply;
      mock.wait=new Promise(r=>reply=r);
      mock.save={note_save_error:'저장 거부'};
      await p.click('#btnAsk');
      await select(29);
      reply();
      await p.waitForFunction(()=>!workspace('nb0').inFlight.has('ask'));
      assert.equal(await p.locator('h2').first().textContent(),'테스트 29');
      await select(0);
      await p.getByText(/답변 저장 실패/).waitFor();
      await p.click('#qaFeed [data-show-source=doc1]');
      await tab('studio');
      await p.click('[data-gen-pick=report]');
      await p.fill('#genPrompt','생성');
      await p.evaluate(()=>{const f=document.querySelector('#genForm');f.requestSubmit();f.requestSubmit();});
      await p.getByText(/생성 요청 접수/).waitFor();
      assert.equal(mock.calls.filter(c=>c.p.endsWith('/generate')).length,1);
      await p.click('#btnToggleNewNote');
      await p.fill('#noteContent','초안');
      await p.click('#btnCancelNote');
      await p.click('#btnToggleNewNote');
      assert.equal(await p.inputValue('#noteContent'),'초안');
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(mock.errors,[]);
      console.log('PASS Notebook',width);
      await p.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
