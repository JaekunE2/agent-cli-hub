'use strict';
const a=require('node:assert/strict');
module.exports=async({api,id,scope,send,log,list,wait,change})=>{
  await api('send',send('SHOW-DRAFT',{immediate:true}));
  await wait(async()=> (await api('read?'+new URLSearchParams({id,...scope}))).lines.at(-1)?.includes('작성중'));
  a.equal((await api('send',send('NO-CLEAR',{immediate:true,clearDraft:true}),409)).code,'INPUT_DRAFT');
  const job=send('HOLD-ON-DRAFT',{clearDraft:true});
  a.equal((await api('send',job)).queued,true);
  await wait(async()=> (await list()).items[0]?.blockedBy?.includes('작성 중'));
  const [row]=(await list()).items;
  a.equal((await change(row,'send-now',{},409)).code,'INPUT_DRAFT');
  a.ok(!/NO-CLEAR|HOLD-ON-DRAFT/.test(log()));
  const before=log().length;
  await api('send',{id,...scope,keys:['esc']});
  await wait(()=>log().includes('HOLD-ON-DRAFT'));
  a.ok(!log().slice(before).includes('\x15'));
  a.equal(log().split('HOLD-ON-DRAFT').length,2);
  a.equal((await list()).items.length,0);
  console.log('PASS live terminal input survives immediate, automatic and manual queue delivery');
};

