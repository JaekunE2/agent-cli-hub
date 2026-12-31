'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    const response=await page.reload();
    assert.equal(response.status(),200);
    await page.waitForSelector('#view > *');
    await page.waitForFunction(()=>typeof window.openRelayFloat==='function');
    console.log(width,'reload OK');
    const messages=fresh=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/dots/messages' &&
      (!fresh||r.request().postDataJSON()?.fresh===true));
    const pending=messages(false);
    await page.evaluate(()=>window.openRelayFloat('dot'));
    const frame=page.frameLocator('#dotsFloat iframe[data-df-frame]');
    await frame.locator('#curDotTitle').waitFor();
    const r=await pending;
    assert.equal(r.status(),200);
    const data=await r.json();
    assert.ok(data.ok&&Array.isArray(data.messages));
    assert.ok(!['','Dot 없음'].includes(await frame.locator('#curDotTitle').innerText()));
    console.log(width,'messages',data.messages.length);
    const updated=messages(true);
    await frame.locator('#btnRefresh').click({timeout:5000});
    assert.equal((await updated).status(),200);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log(width,'refresh OK');
  }
};
