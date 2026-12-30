'use strict';
const a=require('node:assert/strict');
module.exports=async(page,d,open)=>{
  await page.evaluate(()=>{
    window.basic=window.api;
    window.api=async(route,{body})=>{
      calls.push(body);
      const preview={branch:'main',head:'a'.repeat(40),commit:'c'.repeat(40),
        files:['<script>'],fileCount:1,conflicts:1,reason:'충돌'};
      if(body.confirmMerge)return {integrated:true};
      if(!body.resolveMerge)return {resolveMerge:'ask',resolver:{agent:'local',model:'<img>demo'},preview};
      const sections=[{id:1,file:'<img>','ours':'현재','theirs':'작업',replacement:'<img>'+'제안'.repeat(150)}];
      return {confirmMerge:'yes',preview:{...preview,ready:true,sections}};
    };
  });
  for(const cancel of [true,false]){
    await open();
    a.equal(await d.locator('img').count(),0);
    a.equal(await d.locator('.primary').textContent(),'해결안 요청');
    a.equal(await page.evaluate(()=>calls.length),1);
    await d.locator('.primary').click();
    await d.getByText('해결안 반영',{exact:true}).waitFor();
    a.deepEqual(await page.evaluate(()=>calls.map(c=>c.resolveMerge||'')),['','ask']);
    a.equal(await d.locator('img').count(),0);
    await d.locator('summary').click();
    a.equal(await d.locator('pre').first().textContent(),'현재');
    a.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth));
    if(cancel)await page.keyboard.press('Escape');
    else await d.locator('.primary').click();
    await d.waitFor({state:'hidden'});
    a.deepEqual(await page.evaluate(()=>calls.splice(0).map(c=>c.confirmMerge||'')),cancel?['','']:['','','yes']);
  }
  await page.evaluate(()=>{window.api=window.basic});
};
