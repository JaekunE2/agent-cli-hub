'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const run=require('./chat-storage-fixture');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    await run(b,async({p,input,open,sent})=>{
      const cases=[
        ['/home/hub/work/result.png','파일 확인','"/home/hub/work/result.png" 파일 확인'],
        ['/tmp/image.jpg','','"/tmp/image.jpg"'],
        ['@sample.txt','요약','"@sample.txt" 요약'],
        ['/tmp/test log.txt','내용','"/tmp/test log.txt" 내용'],
        ['D:/demo/raw.png','원본','D:/demo/raw.png 원본']
      ];
      await p.context().setOffline(true);
      for(const [path,text] of cases){
        await input.fill(text);
        await p.evaluate(path=>document.querySelector('.chat-comp-host')
          ._stageChatDraft('',{path,name:path.split('/').pop()}),path);
        await p.locator('[data-chat-atts]:visible').first().waitFor();
        await input.press('Enter');
        await p.locator('[data-chat-atts]:visible').first().waitFor({state:'hidden'});
      }
      await p.waitForFunction(n=>{
        const jobs=chatOutboxes.get('term:2');
        return jobs?.length===n&&jobs[0].offline&&jobs.every(j=>!j.entry.saving);
      },cases.length);
      const ids=await p.evaluate(()=>chatOutboxes.get('term:2').map(j=>(j.offline||j.durable).deliveryId));
      assert.equal(sent.length,0);
      await p.goto('about:blank');
      await p.context().setOffline(false);
      await open();
      await p.waitForFunction(()=>booted&&!chatOutboxes.size&&!chatSendRecovery.size);
      assert.deepEqual(sent.map(x=>x.text),cases.map(row=>row[2]));
      assert.deepEqual(sent.map(x=>x.deliveryId),ids);
      assert.equal(await input.inputValue(),'');
      console.log('PASS offline attachments keep paths and IDs across reload');
    });
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
