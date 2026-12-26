'use strict';
const assert=require('node:assert/strict');
require('./queue-edit-fixture')(async({p,items,writes,net,list,input,save,edit,press})=>{
  const draft='내가 쓴\n수정안';
  const conflict=async count=>{
    await press(save);
    await p.getByRole('button',{name:'수정안 복사'}).waitFor();
    assert.equal(await input.inputValue(),draft);
    assert.equal(writes.length,count);
    assert.ok(await save.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.width>=44 && r.height>=(matchMedia('(pointer:coarse)').matches?44:24) && r.x>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
    }));
  };
  await edit(draft);
  items[0]={...items[0],revision:'v2',text:'다른 창에서 변경'};
  await p.evaluate(()=>q.openQueue());
  await list.first().getByText('다른 창에서 변경').waitFor();
  await conflict(0);
  await p.evaluate(()=>{window.writeHubClipboard=async text=>{window.copied=text}});
  await press(save);
  await p.getByText('수정안을 복사했습니다.').waitFor();
  assert.equal(await p.evaluate(()=>copied),draft);
  await p.keyboard.press('Escape');

  await edit(draft);
  net.handle=async(r,body)=>{
    if(!body)return false;
    items[0]={...items[0],revision:'v3',text:'서버에서 변경'};
    await r.fulfill({status:409,json:{error:'다른 화면에서 변경됐습니다.'}});
    return true;
  };
  await conflict(1);
  assert.equal(writes[0].revision,'v2');
  assert.equal(await list.first().locator('.chat-queue-text').textContent(),'서버에서 변경');
  await p.evaluate(()=>{window.writeHubClipboard=async()=>{throw Error('denied')}});
  await press(save);
  await p.getByText('직접 복사할 수 있도록 내용을 선택했습니다.').waitFor();
  assert.equal(await input.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),draft);
  await p.keyboard.press('Escape');

  await edit(draft);
  await p.evaluate(()=>{bindQueue('two');bindQueue('one');q.openQueue()});
  await list.first().getByText('서버에서 변경').waitFor();
  await conflict(1);
  await p.keyboard.press('Escape');
}).catch(e=>{console.error(e);process.exitCode=1});
