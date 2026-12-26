'use strict';
const assert=require('node:assert/strict');
const verify=require('./chat-reading-fixture');

async function run(mode){
  await verify(async({p,data,rows,feed,box,leave,select,evict,add,here,refresh})=>{
    const writes=[],hold=Promise.withResolvers();
    await p.route('**/api/term/send',r=>{
      const {id,text}=r.request().postDataJSON();
      writes.push([id,text]);
      rows.push({role:'user',text,ts:new Date().toISOString()},{role:'assistant',text:'전송 후 답변'});
      data.rev++;
      return r.fulfill({json:{ok:true}});
    });
    await leave();
    if(mode!=='warm')await evict();
    add(2500);
    try{
      if(mode==='slow'){
        await p.route('**/api/transcript?*at=*',async r=>{await hold.promise;await r.fallback()});
        const waiting=p.waitForRequest('**/api/transcript?*at=*');
        await select('2');
        await waiting;
      }else await here();
      const host=await feed.locator('#chatLiveHost').elementHandle();
      await box.fill('보낼 내용');
      const sent=p.waitForRequest('**/api/term/send');
      await box.press('Enter');
      await sent;
      await refresh();
      await feed.getByText('전송 후 답변',{exact:true}).waitFor();
      if(mode!=='slow')assert.ok(await host.evaluate(el=>el.isConnected),'active stream must stay attached');
    }finally{hold.resolve()}
    await refresh();
    await feed.locator('#chatMsgsHost').getByText('보낼 내용',{exact:true}).waitFor();
    await p.waitForFunction(()=>{
      const el=document.querySelector('.chat-scroll');
      return el.scrollHeight-el.clientHeight-el.scrollTop<=2;
    });
    assert.equal(await feed.getByText('보낼 내용',{exact:true}).count(),1);
    assert.deepEqual(writes,[['2','보낼 내용']]);
    console.log('PASS send during history restore',mode);
  },mode==='warm'?1280:390);
}
(async()=>{for(const mode of ['warm','cold','slow'])await run(mode)})()
  .catch(e=>{console.error(e);process.exitCode=1});
