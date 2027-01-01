'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,check})=>{
  const show=()=>p.evaluate(()=>{
    state.features.localLlm=true;
    state.features.terminalKinds={claude:true,codex:true,cursor:true,pwsh:false};
    openNewTermDrawer('D:/demo',null,'codex');
  });
  await show();
  await p.locator('#nCwd').waitFor();
  a.ok(await p.isDisabled('[name=k][value=pwsh]'));
  await check('new','.nt-launch .drw-body',async()=>{
    a.ok(await p.locator('.nt-launch .drw-foot').evaluate(e=>e.scrollWidth<=e.clientWidth));
  });
  await p.press('[name=k][value=codex]','ArrowLeft');
  a.ok(await p.isChecked('[name=k][value=claude]'));
  await p.press('[name=k][value=claude]','ArrowRight');
  await act('[data-nt-mode=chat]');
  a.ok(await p.isChecked('#nStructured'));
  await act('[data-nt-mode=term]');
  await act('.new-term-options summary');
  for(const selector of ['[name=fastMode]','#nSkip','#nWorktree','#nAdmin']){
    const box=p.locator('#nTerm '+selector);
    if(!await box.isVisible()||await box.isDisabled())continue;
    const prev=await box.isChecked();
    await box.press('Space');a.notEqual(await box.isChecked(),prev);
    await box.press('Space');
  }
  for(const f of await p.locator('#nMeHost select:visible').all()){
    const v=await f.inputValue();
    await f.press('ArrowDown');await f.selectOption(v);
  }
  await act('.nt-summary summary');
  a.ok(await p.isVisible('.nt-summary p'));
  await act('.nt-summary summary');
  await p.fill('#nCwd','D:/demo/'+'folder'.repeat(16));
  await act('#nManageHosts');
  await act('[data-host-add]');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  a.equal(await p.inputValue('#nCwd'),'D:/demo/'+'folder'.repeat(16));
  await act('.nt-launch .drw-foot [data-drw-close]');
  await p.locator('#nCwd').waitFor({state:'detached'});
  let calls=0;
  await p.route('**/api/term/new',r=>r.fulfill({json:++calls===1?{delivery:'not-sent',error:'예시 실패'}:{ok:true,id:'demo',external:true}}));
  await show();
  await act('#nOk');
  await p.locator('.toast-item').filter({hasText:'예시 실패'}).waitFor();
  a.equal(await p.inputValue('#nCwd'),'D:/demo');
  await act('#nOk');
  await p.locator('#nCwd').waitFor({state:'detached'});
  a.equal(calls,2);
  let external;
  await p.route('**/api/term/external',r=>{
    external=r.request().postDataJSON();return r.fulfill({json:{ok:true,external:true}});
  });
  await show();
  await act('#nExt');
  await p.locator('#nCwd').waitFor({state:'detached'});
  a.equal(external.kind,'codex');
};
