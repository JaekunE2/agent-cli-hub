const assert=require('node:assert/strict');
module.exports=async page=>{
  let removed=false,attempts=0;
  await page.route('**/api/schedules**',async route=>{
    const req=route.request();
    if(req.method()==='DELETE'){
      attempts++;
      assert.equal(new URL(req.url()).pathname,'/api/schedules/check-archive');
      assert.equal(req.postDataJSON().revision,4);
      removed=true;
      return route.fulfill({json:{ok:true}});
    }
    const item={id:'check-archive',revision:4,name:'QA 예약',state:'paused',
      target:{appId:'missing-app',actionId:'pull'},trigger:{kind:'interval',minutes:90}};
    await route.fulfill({json:{capabilities:{readOnly:false,apps:[],cli:[]},items:removed?[]:[item]}});
  });
  await page.evaluate(()=>select({kind:'schedules'}));
  const btn=page.locator('[data-id="check-archive"][data-schedule-action="delete"]');
  await btn.waitFor();
  await btn.click();
  await page.getByText(/앱은 삭제되지 않습니다/).first().waitFor();
  await page.keyboard.press('Escape');
  assert.equal(attempts,0);
  await page.setViewportSize({width:390,height:844});
  await btn.click();
  await page.getByRole('button',{name:'확인',exact:true}).last().click();
  await btn.waitFor({state:'detached'});
  assert.ok(removed && attempts===1);
  console.log('App schedule cancel + archive OK (mock)');
};
