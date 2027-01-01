'use strict';
const a=require('node:assert/strict');
module.exports=async(page,check,dialog)=>{
  await page.evaluate(async()=>{
    const dialog=projectDialog('서버 설정','<section data-config-test></section>',()=>{});
    const {servers,perf}=await api('/api/local-llm/servers');
    mountLocalCompatibility(dialog.querySelector('section'),servers,perf);
  });
  const input=dialog.locator('[data-context-limit]');
  a.equal(await input.inputValue(),'4096');
  a.ok((await dialog.innerText()).includes('num_ctx'));
  const apply=dialog.locator('[data-context-apply]');
  a.ok(await apply.isDisabled());
  for(const [key,value] of [['ArrowDown',8192],['ArrowUp',4096]]){
    await input.press(key);
    a.equal(await input.inputValue(),String(value));
    await apply.press('Enter');
    await dialog.getByText(/저장 완료/).waitFor();
    a.equal(await page.evaluate(async()=>(await api('/api/local-llm/servers')).perf.fixture.maxContextTokens),value);
    await check('dialog.pj-dialog[open]');
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});

  await page.evaluate(()=>openSandboxDialog(document.body,''));
  await dialog.locator('[data-omh-optin] > summary').press('Enter');
  await dialog.locator('[data-omh-status]').filter({hasText:/설정을 불러왔습니다/}).waitFor();
  for(const key of ['spillPruner','repeatToolReminder','streamWatchdog','promptCacheGuard']){
    const input=dialog.locator('[data-omh-key="'+key+'"]');
    a.ok(await input.isChecked());
    for(const value of [false,true]){
      await input.press('Space');
      await dialog.locator('[data-omh-badge="'+key+'"]').filter({hasText:value?'켜짐':'꺼짐'}).waitFor();
      a.equal(await page.evaluate(async k=>(await api('/api/local-llm/settings')).settings[k],key),value);
    }
  }
  await check('dialog.pj-dialog[open]');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
};
