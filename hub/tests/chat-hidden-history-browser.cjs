'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [375,1280]){
      const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(4600);
      let gone=false,allow=false;
      await p.route('**/api/recent?*',r=>r.fulfill({json:{sessions:gone?[]:[{sessionId:'old',agent:'codex'}]}}));
      await p.route('**/api/recent/hide',r=>{
        if(!allow)return r.fulfill({status:409,json:{error:'busy'}});
        gone=true;
        return r.fulfill({json:{ok:true}});
      });
      await p.route('**/api/transcript?id=old&*',r=>r.fulfill(gone?{status:404,json:{error:'removed',hidden:true}}:
        {json:{messages:[{role:'user',text:'Old text'}],agent:'codex',total:1}}));
      await p.goto(app.url+'/#recent:old:chat');
      const host=p.locator('#chatMsgsHost');
      await host.getByText('Old text',{exact:true}).first().waitFor();
      await p.evaluate(()=>{for(const k of ['old:240','other:120'])cacheTranscript(k,{messages:[]})});
      const keys=()=>p.evaluate(()=>['old:120','old:240','other:120'].map(k=>chatTranscriptCache.has(k)));
      if(width===375){
        gone=true;
        await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
        await host.getByText('removed',{exact:true}).waitFor();
        assert.ok(await p.evaluate(()=>!document.querySelector('.chat-scroll')._smartPage));
      }else{
        const remove=async()=>{
          await p.locator('#btnRecMore').click();
          await p.getByText('기록 삭제',{exact:true}).first().click();
          await p.locator('.hub-confirm button[value=ok]').click();
        };
        await remove();
        await p.getByText('busy',{exact:true}).first().waitFor();
        assert.deepEqual(await keys(),[true,true,true]);
        allow=true;
        await remove();
        await p.locator('#homeLists').waitFor();
      }
      assert.deepEqual(await keys(),[false,false,true]);
      let release;
      const held=new Promise(r=>release=r);
      await p.route('**/api/transcript?id=old&*',async r=>{await held;await r.fallback()});
      await p.evaluate(()=>select({kind:'recent',id:'old'},'chat'));
      await p.waitForTimeout(160);
      assert.doesNotMatch(await host.innerText(),/Old text/);
      release();
      await host.getByText('removed',{exact:true}).waitFor();
      assert.deepEqual(errors,[]);
      console.log('PASS removed history, scoped eviction and denied removal',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
