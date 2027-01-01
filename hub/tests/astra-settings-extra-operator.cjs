'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,enter,expand,fail})=>{
  const data={agent:'claude',enabled:false,checkEveryMin:180};
  let saves=0;
  await p.route('**/api/operator',r=>{
    if(r.request().method()==='POST'){
      Object.assign(data,r.request().postDataJSON());
      ++saves;
    }
    return r.fulfill({json:data});
  });
  const options={codex:{models:[{id:'A'}],efforts:[{id:'high'}]}};
  await p.route('**/api/projects/cli-options',r=>r.fulfill({json:{options}}));
  const open=async()=>{await enter('Delegation');await expand('Operator')};
  await open();
  const fields=['#opEnabled','#opSkipPerms','#opNoticeDeliver'];
  await p.fill('#opInterval','1600');
  await act('#opSaveOnly');
  a.ok(await p.locator('#opInterval:invalid').count());
  await p.fill('#opInterval','30');
  await p.selectOption('#opAgent','codex');
  await p.selectOption('#opModel','A');
  await p.selectOption('#opEffort','high');
  for(const s of fields)await p.press(s,'Space');
  await act('#opSaveRestart');
  await act('.hub-confirm [value=cancel]');
  a.equal(saves,0);
  await fail('/api/operator');
  await act('#opSaveOnly:enabled');
  await p.locator('.toast-item').filter({hasText:'모의 저장 실패'}).waitFor();
  a.equal(saves,0);
  await fail('');
  const save=async()=>{
    await act('#opSaveOnly:enabled');
    await p.locator('#opSaveOnly:enabled').waitFor();
    await open();
  };
  await save();
  a.equal(data.action,'save');
  a.equal(await p.inputValue('#opAgent'),'codex');
  a.equal(await p.inputValue('#opEffort'),'high');
  a.equal(await p.inputValue('#opModel'),'A');
  a.equal(await p.inputValue('#opInterval'),'30');
  for(const s of fields){
    a.ok(await p.isChecked(s));
    await p.press(s,'Space');
  }
  await p.selectOption('#opAgent','claude');
  await p.fill('#opInterval','180');
  await save();
  for(const s of fields)a.ok(!await p.isChecked(s));
  a.equal(saves,2);
};