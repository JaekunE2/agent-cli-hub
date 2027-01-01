'use strict';
const a=require('node:assert/strict');
module.exports=async({open,id,h,key,rows})=>{
  const denied=await h.api('projects?board='+id,{headers:{'x-token':key,'x-hub-relay-role':'full'}});
  a.equal(denied.status,403);
  const last=rows.filter(row=>row.taskId==='cancel');
  a.equal(last.length,2);
  a.notEqual(last[0].apiAttemptId,last[1].apiAttemptId);
  a.notEqual(last[0].sessionId,last[1].sessionId);
  for(const width of [1280,390]){
    const p=await open(width,undefined,width===390);
    await p.evaluate(id=>openProject(id,'board'),id);
    await p.locator('[data-task=cancel] [data-edit]').click();
    const history=p.locator('.pj-run-history');
    await history.locator('summary').first().press('Enter');
    await history.getByText('실행 시도 · 2회').click();
    const lines=await history.locator('ol li').allInnerTexts();
    a.match(lines[0],/demo.*응답 완료/);
    a.match(lines[1],/demo.*실패/);
    a.doesNotMatch(lines.join(' '),/undefined|fixture-marker/);
    a.ok(await history.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    console.log('PASS retry history',width);
    await p.close();
  }
};
