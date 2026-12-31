'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>{
      state.favs=new Set(['sid:11111111','sid:22222222']);
      localStorage.removeItem(favoriteOrderKey());
      showFavoriteOrder();
    });
    const down=page.locator('[data-order-list] [data-step="1"]:enabled');
    await down.focus({timeout:3000});
    await page.keyboard.press('Enter');
    await page.locator('[data-save-order]').click({timeout:3000});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(favoriteOrderKey()))[0]),'sid:22222222');
    assert.ok(await page.evaluate(()=>{
      state.favs=new Set(['sid:11111111','sid:22222222']);
      if(resolvedFavs()[0].key!=='sid:22222222')return false;
      dropFavorite('sid:11111111','sid:22222222','before');
      return resolvedFavs()[0].key==='sid:11111111' && document.documentElement.scrollWidth<=innerWidth+1;
    }));
  }
  console.log('Favorite order OK');
};
