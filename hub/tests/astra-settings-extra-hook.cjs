'use strict';
const a=require('node:assert/strict');
module.exports=async({p,enter,act,fail})=>{
  const wh={configured:{},testByChannel:true};
  let tests=0;
  await p.route('**/api/webhooks',r=>{
    if(r.request().method()==='POST'){
      const vals=r.request().postDataJSON();
      wh.configured.generic=!!vals.generic;
      wh.hubUrl=vals.hubUrl||'';
    }
    return r.fulfill({json:{webhooks:wh}});
  });
  await p.route('**/api/webhooks/test',r=>r.fulfill({json:{ok:++tests>1}}));
  await enter('Notifications');
  await act('[data-notify-hook]');
  const info=t=>p.locator('#hubWebhookHost [role=status]').filter({hasText:t}).waitFor();
  for(const k of ['telegram','dooray','slack','discord','generic']){
    await act('[data-wh-channel='+k+'] summary');
    a.ok(await p.isVisible('[data-wh-in='+k+']'));
  }
  await p.fill('[data-wh-in=hubUrl]','https://demo.invalid');
  await p.fill('[data-wh-in=generic]','https://example.invalid');
  await fail('/api/webhooks');
  await act('[data-wh-save]');
  await info('저장하지 못했습니다');
  a.equal(wh.configured.generic,undefined);
  await fail('');
  await act('[data-wh-save]');
  await info('저장했습니다');
  await p.keyboard.press('Escape');
  await p.locator('#hubWebhookHost').waitFor({state:'detached'});
  await act('[data-notify-hook]');
  a.equal(await p.inputValue('[data-wh-in=hubUrl]'),'https://demo.invalid');
  await act('[data-wh-channel=generic] summary');
  a.equal(await p.inputValue('[data-wh-in=generic]'),'');
  for(const action of ['test','clear']){
    const btn='[data-wh-'+action+'=generic]';
    await act(btn);
    await act('.hub-confirm [value=cancel]');
    a.ok(wh.configured.generic);
    const confirm=async msg=>{
      await act(btn);
      await act('.hub-confirm [value=ok]');
      await info(msg);
    };
    if(action==='test'){
      a.equal(tests,0);
      await confirm('실패했습니다');
      await confirm('발송했습니다');
    }else await confirm('해제했습니다');
  }
  a.equal(wh.configured.generic,false);
  await p.keyboard.press('Escape');
  await p.locator('#hubWebhookHost').waitFor({state:'detached'});
};