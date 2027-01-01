'use strict';
const a=require('node:assert/strict');
module.exports=async({p,enter,act,fail,expand})=>{
  const actions={limitRounds:'round-limit',autoApproveCommands:'command-auto-approve',autoApproveDeletes:'delete-auto-approve'};
  const settings={limitRounds:false,autoApproveCommands:false,autoApproveDeletes:false};
  const servers=[];
  await p.route('**/api/local-llm/servers**',r=>{
    const req=r.request();
    if(req.method()==='POST'){
      const b=req.postDataJSON();
      if(b.action==='add')servers.push({id:'demo',label:b.label,models:['A','B']});
      else if(b.action==='remove')servers.pop();
      else settings[Object.keys(actions).find(k=>actions[k]===b.action)]=b.enabled;
    }
    return r.fulfill({json:{settings,servers,models:['A','B']}});
  });
  const show=async()=>{await enter('Delegation');await expand('LocalLlm')};
  const message=txt=>p.locator('[data-local-status]').filter({hasText:txt}).waitFor();
  await show();
  for(const k of Object.keys(settings)){
    const s='[data-local-setting='+k+']';
    await fail('/api/local-llm/servers');
    await p.press(s,'Space');
    await message('모의 저장 실패');
    a.equal(await p.isChecked(s),false);
    await fail('');
    for(const v of [true,false]){
      await p.press(s,'Space');
      await message('저장했습니다');
      await show();
      a.equal(await p.isChecked(s),v);
    }
  }
  const form='[data-local-server-settings] form ';
  await p.fill(form+'[name=label]','예시');
  await p.fill(form+'[name=url]','bad');
  await act(form+'[type=submit]');
  a.equal(servers.length,0);
  await p.fill(form+'[name=url]','https://example.invalid');
  await act(form+'[type=submit]');
  await message('목록을 저장');
  await show();
  await act('[data-check-connection=demo]');
  await p.locator('[data-local-health]').filter({hasText:'모델 2개'}).waitFor();
  await act('[data-remove-server=demo]');
  await act('.hub-confirm [value=cancel]');
  a.equal(servers.length,1);
  await act('[data-remove-server=demo]');
  await act('.hub-confirm [value=ok]');
  await message('목록을 저장');
  a.equal(servers.length,0);
};