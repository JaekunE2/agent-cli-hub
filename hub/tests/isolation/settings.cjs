'use strict';
const a=require('node:assert/strict');
module.exports=async(page,check)=>{
  const panel=page.locator('[data-local-sandbox]');
  const option=panel.locator('[data-omh-key=windowsAclSandbox]');
  for(const value of [true,false]){
    await page.evaluate(()=>openSandboxDialog(document.body,''));
    await panel.locator('[data-omh-optin] > summary').press('Enter');
    await panel.locator('[data-omh-status]').filter({hasText:/설정을 불러왔습니다/}).waitFor();
    a.match(await panel.innerText(),/임시 프로필[\s\S]*미지원 시 실행 차단/);
    a.equal(await option.isChecked(),!value);
    if(!value) a.equal(await panel.locator('[data-omh-badge=windowsAclSandbox]').innerText(),'설정 켜짐');
    await option.press('Space');
    await panel.locator('[data-omh-badge=windowsAclSandbox]').filter({hasText:value?'켜짐':'꺼짐'}).waitFor();
    a.equal(await page.evaluate(async()=>(await api('/api/local-llm/settings')).settings.windowsAclSandbox),value);
    await check('[data-local-sandbox]');
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
  }
  // A missing acknowledgement does not imply the server rolled back the setting.
  await page.evaluate(()=>openSandboxDialog(document.body,''));
  const summary=panel.locator('[data-omh-optin] > summary');
  const badge=panel.locator('[data-omh-badge=windowsAclSandbox]');
  const route='**/api/local-llm/settings';
  const malformed=r=>r.fulfill({json:{settings:{}}});
  await page.route(route,malformed);
  await summary.press('Enter');
  await badge.filter({hasText:'확인 불가'}).waitFor();
  a.equal(await option.isDisabled(),true);
  await page.unroute(route,malformed);
  const reload=async()=>{
    await summary.press('Enter');
    await option.waitFor({state:'hidden'});
    await summary.press('Enter');
    await panel.locator('[data-omh-status]').filter({hasText:'설정을 불러왔습니다'}).waitFor();
  };
  await reload();
  const lost=async r=>{
    const reply=await r.fetch();
    a.ok(reply.ok());
    await malformed(r);
  };
  await page.route(route,lost,{times:1});
  await option.press('Space');
  await badge.filter({hasText:'확인 불가'}).waitFor();
  a.equal(await option.isDisabled(),true);
  await reload();
  a.equal(await option.isChecked(),true);
  await option.press('Space');
  await badge.filter({hasText:'꺼짐'}).waitFor();
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
};
