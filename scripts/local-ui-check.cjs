const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.evaluate(()=>select({kind:'usage',provider:'codex'}));
  await page.waitForSelector('[data-usage-card]',{state:'attached',timeout:8000});
  assert.equal(await page.evaluate(()=>state.usageFilter),'codex');
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    for(const k of ['claude','codex','agy','cursor','other','all']){
      const btn=page.locator('[data-ufilt="'+k+'"]');
      const sel=page.locator('#uFilter');
      if(!await btn.count())continue;
      if(await sel.isVisible()) await sel.selectOption(k,{timeout:2000});
      else await btn.click({timeout:2000});
      const actual=await page.evaluate(()=>[state.usageFilter,document.querySelector('#uFilter')?.value,
        ...Array.from(document.querySelectorAll('.uring-grp'),x=>x.dataset.provider)]);
      if(k!=='all')assert.deepEqual(actual,[k,k,k]);
      if(k==='codex'||k==='claude'){
        const rings=page.locator('.uring-grp[data-provider="'+k+'"] [data-usage-card]');
        for(let n=0;n<await rings.count();n++){
          await rings.nth(n).focus();
          await page.keyboard.press('Enter');
          assert.deepEqual(await page.evaluate(()=>[!!document.querySelector('[data-codex-token-detail]'),
            !!document.querySelector('[data-claude-reset-refresh]')]),[k==='codex',k==='claude']);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(230);
        }
      }
      console.log(width,k,'ok');
    }
    await page.evaluate(()=>runHubSlash({name:'usage'},'',{agent:'codex'},()=>true));
    assert.equal(await page.evaluate(()=>state.usageFilter),'codex');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await require('./local-stop-check.cjs')(page);
  await require('./local-usage-check.cjs')(page);
};