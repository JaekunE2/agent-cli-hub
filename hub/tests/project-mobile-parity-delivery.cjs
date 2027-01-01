'use strict';
module.exports=async({a,p,box,msgs,submit,hit,writes,read,checkFit,calls})=>{
  // Interrupt the client before a POST, then after Rust has committed a different turn.
  const drop=after=>p.evaluate(after=>{
    const real=window.fetch;
    window.fetch=async(path,init)=>{
      if(path!=='/api/projects/task-chat'||init?.method!=='POST')return real(path,init);
      window.fetch=real;
      window.attempt=JSON.parse(init.body);
      if(after)await (await real(path,init)).json();
      throw new TypeError('fixture connection lost');
    };
  },after);
  await drop(false);
  await box.fill('Direct fixture missing');
  await submit();
  const resend=p.locator('[data-sc-resend]');
  await resend.waitFor();
  const original=await p.evaluate(()=>attempt);
  a.equal(original.prompt,'Direct fixture missing');
  a.equal((await read('error',original.requestId)).receipt,undefined);
  a.equal(calls().length,3);
  await box.fill('전송 대기 중 다음 초안');
  await hit(resend);
  await msgs.getByText('Answer 4',{exact:true}).waitFor();
  a.deepEqual(writes.at(-1),original);
  a.equal(await box.inputValue(),'전송 대기 중 다음 초안');
  a.equal((await read('error',original.requestId)).receipt.state,'completed');
  await drop(true);
  const text='Direct fixture written';
  await box.fill(text);
  await submit();
  await box.fill('접수 후 다음 초안');
  await msgs.getByText('Answer 5',{exact:true}).waitFor();
  a.equal(await msgs.getByText(text,{exact:true}).count(),1);
  a.ok(await resend.isHidden());
  a.equal(await box.inputValue(),'접수 후 다음 초안');
  const accepted=await p.evaluate(()=>attempt);
  a.notEqual(accepted.requestId,original.requestId);
  const view=await read('error',accepted.requestId);
  a.equal(view.receipt.state,'completed');
  a.equal(view.chats[0].messages.filter(m=>m.text===text).length,1);
  a.equal(calls().length,5);
  a.ok(!calls().some(s=>s.includes('초안')));
  await checkFit();
};
