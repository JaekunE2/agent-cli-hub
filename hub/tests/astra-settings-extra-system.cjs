'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,enter,expand,fail})=>{
  await enter('System');
  await expand('System');
  await expand('HubUpdate');
  const upd='#hubUpdCheckBtn';
  await fail('/api/system/update/check');
  await act(upd);
  await p.locator('.toast-item').filter({hasText:'모의 저장 실패'}).waitFor();
  a.ok(await p.isEnabled(upd));
  await fail('');
  for(const [btn,panel] of [['#btnHubCheck','[data-hi-root]'],['#btnBugReport','#hubBugForm'],['#btnSandbox','[data-local-sandbox]']]){
    await act(btn);
    await p.locator(panel).waitFor();
    if(btn==='#btnHubCheck')await act('[data-hi-recheck]:enabled');
    await p.keyboard.press('Escape');
    await p.locator(panel).waitFor({state:'detached'});
  }
  const detail='[aria-labelledby=sgSystem] details';
  await act(detail+' summary');
  for(const v of ['gpu','gpu-private',''])await p.selectOption(detail+' select',v);
  for(const el of await p.locator(detail+' input[type=checkbox]').all()){
    await el.press('Space');
    a.ok(await el.isChecked());
    await el.press('Space');
  }
  a.ok(await p.isDisabled('[data-compare]'));
  await act(detail+' summary');
};