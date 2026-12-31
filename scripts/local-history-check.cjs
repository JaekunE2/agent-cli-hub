'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  const id='00000000-abcd-4567-9123-123456abcdef';
  const msgs=Array.from({length:320},(_,i)=>({role:i%2?'user':'assistant',text:'기록 '+i,ts:new Date(1700000000000+i*2000).toISOString()}));
  for(const path of ['session/subagents','transcript/questions']){
    await page.route('**/api/'+path+'?**',r=>r.request().url().includes(id)
      ?r.fulfill({json:{ok:true,questions:[],subagents:[]}}):r.fallback());
  }
  await page.route('**/api/transcript?**',async route=>{
    const q=new URL(route.request().url()).searchParams;
    if(q.get('id')!==id)return route.fallback();
    const i=Number(q.get('at')),base=Math.max(0,q.has('at')?i-40:msgs.length-Number(q.get('limit')));
    return route.fulfill({json:{agent:'codex',base,total:msgs.length,messages:msgs.slice(base,q.has('at')?i+40:undefined)}});
  });
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:844});
    const jump=async at=>{
      await page.evaluate(({id,at})=>select({kind:'recent',id,at},'chat',true),{id,at});
      await page.locator('#chatMsgsHost [data-gi="'+at+'"]').waitFor({timeout:5000});
    };
    await jump(319);
    assert.equal(await page.locator('.btn-latest,.msg.target').count(),0);
    await jump(155);
    assert.equal(await page.locator('.btn-latest').count(),1);
    await page.locator('[data-load-older]').click({timeout:4000});
    await page.locator('#chatMsgsHost [data-gi="80"]').waitFor({timeout:4500});
    assert.equal(await page.locator('#chatMsgsHost [data-gi="194"]').count(),1);
    assert.equal(await page.locator('#chatMsgsHost [data-gi="115"]').count(),1);
    await page.locator('.btn-latest').click({timeout:4000});
    await page.locator('#chatMsgsHost [data-gi="319"]').waitFor({timeout:5000});
    assert.equal(await page.locator('.btn-latest,.msg.target').count(),0);
    console.log(width,'history and latest OK');
  }
};