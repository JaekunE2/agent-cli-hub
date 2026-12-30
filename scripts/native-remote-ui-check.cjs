'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  await p.evaluate(()=>openNewTermDrawer('local-fixture',null,'codex'));
  await p.selectOption('#nRemoteHost','test');
  a(await p.locator('#nRemotePolicy').evaluate(el=>el.textContent.includes('원격 서버 로그인')));
  a(await p.locator('#nSkip').isHidden());
  a(await p.locator('#nAccount').isHidden());
  a.equal(await p.locator('#nRemoteCwd').inputValue(),'/home/test');
  a(await p.locator('.drw-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.selectOption('#nRemoteHost','');
  a(await p.locator('#nSkip').isVisible());
  await p.selectOption('#nRemoteHost','test');
  await p.click('#nOk');
  const {body}=await p.evaluate(()=>calls.filter(c=>c.path==='/api/term/new').at(-1));
  a.equal(body.cwd,'');a.equal(body.skipPermissions,false);a.equal(body.account,undefined);
  a.equal(body.remoteHost,'test');
  for(const native of [true,false]){
    await p.evaluate(v=>{openGpuServerDrawer(null,null,v)},native);
    a.equal(await p.locator('[data-gsrv-vault]').count(),native?0:1);
    a(await p.locator('[data-gsrv-in=password]').isHidden());
    await p.selectOption('[data-gsrv-auth]','password');
    a(await p.locator('[data-gsrv-in=password]').isVisible());
    await p.keyboard.press('Escape');
    await p.locator('[role=dialog]').waitFor({state:'hidden'});
  }
};
