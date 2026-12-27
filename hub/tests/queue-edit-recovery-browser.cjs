'use strict';
const assert=require('node:assert/strict');
require('./queue-edit-fixture')(async({p,width,items,writes,net,list,input,save,edit,press})=>{
  await edit('  ');
  await press(save);
  await p.getByText('메시지를 입력하세요.',{exact:true}).waitFor();
  assert.equal(writes.length,0);
  await input.fill('느린 저장');
  let resume;
  const wait=new Promise(resolve=>{resume=resolve});
  net.handle=async(r,body)=>{
    if(!body)return;
    await wait;
    await r.abort();
    return true;
  };
  await p.setViewportSize({width,height:315});
  await press(save);
  await p.locator('.hub-prompt-dialog').getByText('저장 중…').waitFor();
  assert.ok(await save.isDisabled());
  await input.evaluate(el=>el.form.requestSubmit(el.form.querySelector('[value=ok]')));
  await p.waitForTimeout(470);
  assert.equal(await p.locator('.hub-prompt-dialog #hubPending').count(),0);
  assert.ok(await save.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  resume();
  await p.getByRole('button',{name:'다시 저장'}).waitFor();
  await p.locator('.hub-prompt-dialog').getByText('저장하지 못했습니다.').waitFor();
  assert.equal(await input.inputValue(),'느린 저장');
  assert.deepEqual([writes.length,net.reads],[1,2]);

  let failRead=false;
  net.handle=async(r,body)=>{
    if(body){
      items[0]={...items[0],text:body.text,revision:'saved'};
      failRead=body.text==='확인 재시도';
    }else if(failRead) failRead=false;
    else return;
    await r.abort();
    return true;
  };
  await input.fill('저장 응답 유실');
  await press(save);
  await input.waitFor({state:'detached'});
  await list.first().getByText('저장 응답 유실').waitFor();
  assert.deepEqual([writes.length,net.reads],[2,3]);

  await p.setViewportSize({width,height:740});
  await edit('확인 재시도');
  await press(save);
  await p.getByText(/저장 여부를 확인할 수 없습니다/).waitFor();
  assert.equal(await input.inputValue(),'확인 재시도');
  await press(save);
  await input.waitFor({state:'detached'});
  await list.first().getByText('확인 재시도').waitFor();
  assert.deepEqual([writes.length,net.reads],[3,5]);

  // An acknowledged edit must not wait for a slower follow-up snapshot.
  await edit('이미 저장됨');
  let release;
  const slowRead=new Promise(resolve=>{release=resolve});
  net.handle=async(r,body)=>{
    if(body){
      await p.evaluate(()=>bindQueue('one',1));
      items.pop();
    }else await slowRead;
  };
  await Promise.all([p.waitForRequest(r=>r.method()==='GET' && r.url().includes('/chat-queue?')),press(save)]);
  try {
    await input.waitFor({state:'detached',timeout:2500});
    assert.deepEqual([writes.length,net.reads],[4,6]);
  } finally { release(); }
}).catch(e=>{console.error(e);process.exitCode=1});
