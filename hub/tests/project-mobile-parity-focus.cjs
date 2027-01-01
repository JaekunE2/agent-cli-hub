'use strict';
module.exports=async({a,p,box,hit,writes,width,chat,close,read,calls})=>{
  await close();
  await chat('error');
  await p.locator('[data-sc-confirm-turn]').waitFor();
  await box.fill('확인 전 초안');
  await close();
  const count=writes.length;
  // Move focus within the opening click. The former 60ms autofocus stole the next Enter.
  await p.evaluate(()=>document.addEventListener('click',()=>{
    document.querySelector('.drw-head [data-drw-close]').focus();
  },{once:true}));
  await hit(p.locator('[data-task=error] [data-subchat-status]').filter({hasText:'응답 확인 불가'}));
  await p.locator('[data-sc-confirm-turn]').waitFor();
  await p.waitForTimeout(120);
  a.equal(await box.inputValue(),'확인 전 초안');
  const dismiss=p.locator('.drw-head [data-drw-close]');
  a.ok(await dismiss.evaluate(b=>document.activeElement===b));
  if(width===1280)await p.keyboard.press('Enter');
  else await dismiss.tap();
  await box.waitFor({state:'detached'});
  a.equal(writes.length,count);
  const result=await read('error','d'.repeat(32));
  a.equal(result.receipt.state,'unconfirmed');
  a.equal(result.chats[1].messages.length,1);
  a.equal(calls().length,2);
};
