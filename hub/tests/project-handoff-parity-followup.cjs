'use strict';
const a=require('node:assert/strict');
exports.card={id:'ask',title:'Question',detail:'Question: clarification-fixture\nask',
  stage:'planned',after:[],kind:'plan',termId:'',writePaths:[]};
exports.prepare=async(server,post,id)=>{
  const start=await post('projects/start',{projectId:id,taskId:'ask'});
  a.equal(start.status,200);
  const chat=(await start.json()).apiChatId;
  const end=Date.now()+8500;
  do{
    const rows=(await(await server.api('projects?board='+id)).json()).projects;
    const task=rows.find(row=>row.id===id).tasks.find(t=>t.id==='ask');
    if(task.reviewStatus==='awaiting-input'){
      a.equal(task.lastRun.apiChatId,chat);
      a.equal(task.lastRun.apiState,'waiting');
      return;
    }
    await require('node:timers/promises').setTimeout(85);
  }while(Date.now()<end);
  a.fail('Expected question');
};
exports.cancel=async(p,use)=>{
  const card=p.locator('[data-task=ask]');
  await card.locator('.badge').filter({hasText:'답변 대기'}).waitFor();
  await use(card.locator('[data-edit]'));
  const drawer=p.locator('.drw-backdrop'),more=drawer.locator('[data-project-improvement]');
  await use(more.locator('summary'));
  await more.locator('textarea').fill('cancel-followup-fixture');
  const send=p.waitForResponse('**/api/projects/improvement');
  await use(more.locator('[value=run]'));
  const queued=await send;
  a.equal(queued.status(),200);
  const receipt=await queued.json();
  a.equal(receipt.state,'queued');
  await more.locator('[data-improvement-status]').filter({hasText:'추가 지시를 대기열에 넣었습니다'}).waitFor();
  const status=drawer.locator('[data-card-reply-status]');
  await status.filter({hasText:'빈자리 대기'}).waitFor();
  const action=drawer.locator('[data-cancel-reply]');
  const cancelled=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/projects/task-reply'&&r.request().method()==='POST');
  await use(action);
  const reply=await cancelled;
  a.equal(reply.status(),200);
  const body=await reply.json();
  a.equal(body.state,'skipped');
  a.equal(body.requestId,receipt.id);
  a.equal(body.sessionId,receipt.apiChatId);
  await status.filter({hasText:'전달 취소'}).waitFor();
  await action.waitFor({state:'detached'});
  await p.keyboard.press('Escape');
  await drawer.waitFor({state:'hidden'});
};
