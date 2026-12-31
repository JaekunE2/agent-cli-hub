'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  page.on('pageerror',e=>console.log(e.name,e.stack?.match(/[\w-]+\.js:\d+:\d+/g)?.slice(0,4)));
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().replace(/https?:[^ "'\n]+/g,'URL').slice(0,165),m.location().lineNumber)});
  const ids=await page.evaluate(async()=> (await api('/api/apps')).apps.filter(a=>['clova-note','gemini-notebook'].includes(a.id)||a.name==='AI 동향파악').map(a=>a.id));
  assert.equal(ids.length,3);
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:844});
    for(const id of ids){
      await page.evaluate(id=>select({kind:'apps',id}),id);
      const holder=page.locator('#appTabContent iframe');
      await holder.waitFor({timeout:9000});
      const frame=page.frameLocator('#appTabContent iframe');
      if(id==='clova-note'||id==='gemini-notebook'){
        const body=frame.frameLocator('iframe').locator('body');
        await body.waitFor({timeout:9000});
        await page.waitForTimeout(450);
        const n=await body.evaluate(el=>el.innerText.trim().length);
        assert.ok(n>30,'web app content');
        console.log(width,id,'rendered',n,await body.evaluate(el=>[el.querySelectorAll('button').length,el.innerText.match(/연결 실패|오류|로그인|로딩|불러오는 중|접속 실패|오프라인/g)]));
      }else{
        const source=frame.locator('.tab-btn[data-source=geeknews]');
        await source.click({timeout:6000});
        assert.ok(await source.evaluate(el=>el.classList.contains('active')));
        assert.equal(await frame.locator('.item-card:not([data-source=geeknews]):visible').count(),0);
        assert.ok(await frame.locator('.item-card').count()>0);
        console.log(width,'report filters OK');
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
  }
};