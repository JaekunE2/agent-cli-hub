'use strict';
const a=require('node:assert/strict');
module.exports=async(tab,url)=>{
  await tab.goto(url,{waitUntil:'domcontentloaded'});
  for(const reload of [false,true]){
    if(reload)await tab.reload({waitUntil:'domcontentloaded'});
    const panel=tab.locator('.chat-progress-host:visible').first();
    await panel.waitFor({timeout:6000});
    const meter=panel.locator('.smart-meter');
    await meter.waitFor({timeout:3500});
    a.equal(await tab.locator('button.smart-switch').first().isDisabled(),false);
    const value=panel.locator('.smart-value');
    a.equal(await value.isVisible(),true);
    a.match(await value.textContent(),/(2회차|Run 2).*62%/);
    a.equal(await meter.getAttribute('aria-valuenow'),'62');
    const bounds=await value.evaluate(el=>{
      const rect=el.getBoundingClientRect();
      return rect.left>=-1&&rect.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;
    });
    a(bounds,'Goal label is clipped');
    a.equal(await tab.locator('.chat-scroll').getByText(/HUB_PROGRESS|codex_internal_context/).count(),0);
  }
};
