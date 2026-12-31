'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.waitForFunction(()=>typeof window.openRelayFloat==='function');
  page.setDefaultTimeout(6000);
  assert.ok(await page.evaluate(async()=>{
    const m=await api('/api/project-memory',{requireOk:true});
    return Number.isFinite(m.bytes)&&Number.isInteger(m.notes);
  }));
  // Do not request notification permission or register this test profile.
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(w=>applyStyle(w===390?'ascii':'sakuga'),width);
    await page.evaluate(()=>window.HUB_OPS.openEventInbox());
    await page.locator('[data-ib-push]').focus();
    await page.keyboard.press('Enter');
    await page.locator('.push-device').waitFor();
    await page.locator('.push-device [aria-busy=false]').waitFor({timeout:12000});
    if(await page.evaluate(()=>Notification.permission==='denied')){
      assert.equal(await page.locator('[data-push=permission]').textContent(),'차단됨');
    }else assert.equal(await page.locator('[data-push=registration]').textContent(),'미등록');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>window.HUB_OPS.openWebhookSettings());
    await page.locator('[data-wh-push]').click();
    await page.locator('.push-device').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    console.log(width,'push entry points OK');
    await page.evaluate(()=>window.openRelayFloat('dot'));
    const frame=page.frameLocator('[data-df-frame]');
    await frame.locator('#msgInput').waitFor();
    await page.locator('[data-df-close]').click();
    await page.evaluate(()=>document.querySelector('[data-df-frame]').contentWindow.onDotReply());
    assert.ok(await page.evaluate(()=>localStorage.getItem('hub.assistant.unread.dot')==='1'));
    await page.locator('.df-fab .pkf-n').waitFor();
    await page.evaluate(()=>window.openRelayFloat('dot'));
    await frame.locator('#msgInput').focus();
    await page.locator('.df-fab .pkf-n').waitFor({state:'hidden'});
    await page.locator('[data-df-close]').click();
    console.log(width,'Dot badge and read OK');
    await require('./local-settings-check.cjs')(page,width);
  }
  await require('./local-push-device-check.cjs')(page);
};
