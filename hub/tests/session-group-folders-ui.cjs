'use strict';
const a=require('node:assert/strict'),{fit}=require('./w2-visual-common.cjs');
module.exports=(p,id,touch)=>{
  const use=el=>touch?el.tap():el.press('Enter');
  const q=name=>p.locator('[data-group-folder-'+name+']');
  const panel=p.locator('[data-group-folders]'),main=q('main'),apply=q('apply');
  const key=k=>p.keyboard.press(k);
  async function side(){
    if(touch){
      if(!await p.locator('body.drawer').count())await p.tap('#btnMenu');
      await p.locator('body.drawer:not(.drawer-entering)').waitFor();
    }
  }
  async function show(){
    await side();
    if(touch){
      await use(p.locator('#side [data-session-menu]').first());
      await use(p.getByRole('menuitem',{name:/일반 세션 그룹 관리|Manage .*session groups/i}));
      await use(p.locator('[data-mgr-folders="'+id+'"]'));
    }else{
      await p.locator('#side [data-sgrp-drag="'+id+'"]').click({button:'right'});
      await use(p.getByRole('menuitem',{name:/그룹 폴더|Group folder/i}));
    }
    await q('summary').filter({hasText:/2/}).waitFor();
    await fit(p.locator('.drw-panel').filter({has:main}));
    await main.focus();
    await key('Tab');
    a.ok(await main.evaluate(el=>el!==document.activeElement&&el.closest('.drw-panel').contains(document.activeElement)));
  }
  async function close(){
    await key('Escape');
    await panel.waitFor({state:'detached'});
    if(touch){
      await use(p.locator('[data-sgrp-close]'));
      await p.locator('[data-sgrp-close]').waitFor({state:'detached'});
    }
  }
  async function toggle(on){
    if(await apply.isChecked()!==on){
      if(touch)await apply.tap();else await apply.press('Space');
    }
    a.equal(await apply.isChecked(),on);
  }
  async function save(clear=false){
    await use(q('save'));
    await q('status').filter({hasText:clear?/해제했습니다|cleared|removed/i:/저장했습니다|saved/i}).waitFor();
    await panel.locator('fieldset:enabled').waitFor();
    a.ok(await q('save').isDisabled());
    a.equal(await q('error').textContent(),'');
    await fit(p.locator('.drw-body').filter({has:main}));
    await close();
  }
  async function fresh(group,cwd){
    await side();
    await use(p.locator('#side [data-sgrp-new="'+group+'"]'));
    const input=p.locator('#nCwd');
    a.equal(await input.inputValue(),cwd);
    await key('Escape');
    await input.waitFor({state:'detached'});
  }
  return {use,q,main,apply,show,close,toggle,save,fresh};
};
