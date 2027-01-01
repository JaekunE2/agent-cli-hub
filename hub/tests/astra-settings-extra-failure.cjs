'use strict';
const a=require('node:assert/strict');
module.exports=async({p,enter,expand,fail})=>{
  const toasts=p.locator('.toast-item');
  const budget='#dailyTokenBudget',policy='#hubUpdPolicy';
  const change=async(s,v)=>{
    await p.selectOption(s,v);
    await p.locator(s+':enabled').waitFor();
  };
  await enter('TopRightApp');
  await fail('/api/ui-prefs');
  await change(budget,'1000000');
  a.equal(await p.inputValue(budget),'0');
  a.ok((await toasts.allTextContents()).some(t=>t.includes('저장하지 못했습니다')));
  a.equal(await toasts.filter({hasText:'저장했습니다'}).count(),0);
  await fail('');
  const pause=async(url,json,s,v,reopen)=>{
    const gate=Promise.withResolvers();
    await p.route('**/api/'+url,async r=>{
      await gate.promise;
      await r.fulfill({json});
    },{times:1});
    try{
      await p.selectOption(s,v);
      a.ok(await p.isDisabled(s));
      await reopen();
    }finally{gate.resolve()}
    await p.locator(s+':enabled').waitFor();
    a.equal(await p.inputValue(s),v);
  };
  await pause('ui-prefs',{prefs:{dailyTokenBudget:1000000}},budget,'1000000',async()=>{
    await enter('TopRightApp');
    a.ok(await p.isDisabled(budget));
    a.equal(await p.inputValue(budget),'0');
  });
  await change(budget,'0');
  const settings={policy:'ask',preflight:{isGitRepo:true}};
  await p.route('**/api/system/update',r=>r.fulfill({json:settings}));
  const reopen=async()=>{await enter('System');await expand('HubUpdate')};
  await reopen();
  await fail('/api/system/update/policy');
  await change(policy,'off');
  a.equal(await p.inputValue(policy),'ask');
  a.equal(await toasts.filter({hasText:'알림 설정을 저장했습니다'}).count(),0);
  await fail('');
  await pause('system/update/policy',{policy:'auto'},policy,'auto',async()=>{
    await reopen();
    settings.policy='auto';
  });
  await fail('/api/system/update/policy');
  await change(policy,'ask');
  a.equal(await p.inputValue(policy),'auto');
  await fail('');
  await p.route('**/api/system/update/policy',r=>{
    settings.policy=r.request().postDataJSON().policy;
    return r.fulfill({json:settings});
  });
  await change(policy,'off');
  await change(policy,'ask');
  await reopen();
  a.equal(await p.inputValue(policy),'ask');
};