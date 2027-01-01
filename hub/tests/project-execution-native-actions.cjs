'use strict';
const a=require('node:assert/strict');
module.exports=async({dialog,section,field,edit,save,cancel,blocked},check,project)=>{
  const original=project.execution;
  const agent=key=>field(key,'agent');
  const wait=(key,name,v)=>field(key,name).locator('option[value="'+v+'"]').waitFor({state:'attached'});
  const unavailable=async()=>{
    await wait('plan','apiServer','fixture');
    await wait('card','apiModel','gpt-oss');
    await wait('merge','apiEffort','high');
    for(const [key,name] of [['plan','apiServer'],['card','apiModel'],['merge','apiEffort']]){
      a.equal(await field(key,name).inputValue(),'');
    }
  };
  await edit(false);
  await unavailable();
  await dialog.locator('[name=name]').fill(project.name+' edited');
  await save();
  await check(1,original);

  await edit();
  await unavailable();
  await section.locator('[name=leaderCards]').check();
  await save();
  const shared={...original,leaderCards:true};
  await check(2,shared);

  await edit();
  await unavailable();
  await agent('card').selectOption('');
  await agent('card').selectOption('local');
  await wait('card','apiModel','gpt-oss');
  await blocked('card','apiModel');
  await cancel();
  await check(2,shared);

  await edit();
  await unavailable();
  await field('merge','apiEffort').selectOption('high');
  await field('merge','apiEffort').selectOption('');
  await blocked('merge','apiEffort');
  await cancel();
  await check(2,shared);

  await edit();
  await unavailable();
  await field('plan','apiServer').selectOption('fixture');
  await field('plan','apiModel').selectOption('gpt-oss');
  await field('plan','apiEffort').selectOption('high');
  const plan={agent:'local',serverId:'fixture',model:'gpt-oss',effort:'high'};
  await save();
  await check(3,{...shared,plan});

  await edit();
  await agent('merge').selectOption('codex');
  await field('merge','modelPick').selectOption('fixture-fast');
  await field('merge','effort').selectOption('high');
  await field('merge','fastMode').check();
  const merge={agent:'codex',model:'fixture-fast',account:'',effort:'high',serviceTier:'fast'};
  await save();
  await check(4,{...shared,plan,merge});

  await edit();
  await agent('card').selectOption('claude-api');
  await section.locator('[name=leaderCards]').uncheck();
  await save();
  await check(5,{plan,merge,card:{agent:'claude-api',effort:'',model:''}});

  await edit();
  await wait('plan','apiEffort','high');
  a.equal(await field('plan','apiEffort').inputValue(),'high');
  a.equal(await agent('card').inputValue(),'claude-api');
  a.equal(await agent('merge').inputValue(),'codex');
  await agent('merge').selectOption('');
  await agent('card').selectOption('');
  await agent('plan').selectOption('');
  await save();
  await check(6,{});
};
