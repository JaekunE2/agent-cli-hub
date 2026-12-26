'use strict';
const assert=require('node:assert/strict');
require('./queue-edit-fixture')(async({p,items,writes,list,input,save,edit,press})=>{
  await edit('새\n요청');
  items[0].blockedBy='직전 입력 반영 확인 중';
  await p.evaluate(()=>q.openQueue());
  await list.first().getByText(items[0].blockedBy).waitFor();
  await press(save);
  await list.first().getByText('새 요청').waitFor();
  await press(list.first().getByText('아래로'));
  await list.first().getByText('둘').waitFor();
  assert.equal(writes[0].text,'새\n요청');
  assert.equal(writes[0].startedAt,42);
  assert.equal(writes[1].neighborRevision,'r1');
  assert.ok(await list.first().evaluate(e=>e.scrollWidth<=e.clientWidth+1));

  await edit('순서 변경 후 수정',1);
  items.shift();
  await p.evaluate(()=>q.openQueue());
  await list.nth(1).waitFor({state:'detached'});
  await input.press('Control+Enter');
  await list.first().getByText('순서 변경 후 수정').waitFor();
  await input.waitFor({state:'detached'});
  await p.waitForFunction(()=>document.activeElement.dataset.queueAction==='edit');
  assert.equal(writes.length,3);
  assert.deepEqual([writes[2].id,writes[2].revision,writes[2].expectedSessionId],['q0','r0x','one']);
}).catch(e=>{console.error(e);process.exitCode=1});
