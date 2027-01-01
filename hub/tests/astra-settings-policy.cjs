'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,key})=>{
  if(key==='settings-sgNotifications'){
    await p.evaluate(()=>Object.defineProperty(window,'Notification',{value:{permission:'granted'}}));
    const button='[data-notify-device]';
    const was=await p.getAttribute(button,'aria-pressed');
    await act(button);
    a.notEqual(await p.getAttribute(button,'aria-pressed'),was);
    await act(button);
    a.equal(await p.getAttribute(button,'aria-pressed'),was);
    for(const which of ['push','hook']){
      await act('[data-notify-'+which+']');
      const drawer=p.locator('.drw-panel:visible').last();
      await drawer.waitFor();
      a.ok(await drawer.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      await p.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden'});
    }
    return;
  }
  await p.locator('#delSaveBtn + button').waitFor();
  a.ok(await p.isDisabled('#delSaveBtn'));
  let config={mode:'confirm',allowedAgents:['codex','claude']};
  await p.route('**/api/delegation/config',r=>{
    if(r.request().method()==='POST')config=r.request().postDataJSON();
    return r.fulfill({json:{config}});
  });
  await act('#delSaveBtn + button');
  await p.locator('#delSaveBtn:enabled').waitFor();
  await p.press('[data-del-mode=confirm]','ArrowRight');
  a.equal(await p.getAttribute('[data-del-mode=auto]','aria-checked'),'true');
  await p.press('[data-del-mode=auto]','ArrowLeft');
  await act('.settings-advanced summary');
  for(const c of await p.locator('[name=delAgent],#delRedact').all()){
    const before=await c.isChecked();
    await c.press('Space');a.notEqual(await c.isChecked(),before);
    await c.press('Space');
  }
  await p.fill('#delMaxSess','5');
  await p.fill('#delMaxDay','20');
  await act('#delSaveBtn');
  await p.locator('#delSaveBtn:enabled').waitFor();
  a.deepEqual([config.mode,config.maxCallsPerSession,config.maxCallsPerDay],['confirm',5,20]);
};
