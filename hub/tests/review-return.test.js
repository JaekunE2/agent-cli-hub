'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {capture}=require('../review-return');
const {createQueuedChat}=require('../queued-chat');
const {createProjectReplyRoute}=require('../project-reply');

function fixture() {
  const term={id:'2',cwd:process.cwd(),exited:null,startedAt:1,meta:{},account:{id:'first'}};
  const task={id:'t',stage:'doing',lastRun:{termId:term.id}};
  const hub={terms:new Map([[term.id,term]]),agentOf:()=> 'agy',termSessionId:()=>term.sid||'s',
    projects:{list:()=>[{id:'p',tasks:[task],cwd:term.cwd}]},ptyPost:async()=>({ok:true})};
  const queue=createQueuedChat(hub,()=>{},async()=>{});
  const reply=createProjectReplyRoute(hub,queue,x=>x);
  const rows=[{status:'done',id:'dc-test',agent:'claude',reply:'견해\x1b [Hub SMART test]',termId:term.id}];
  const history={list:()=>rows,save:(k,row)=>Object.assign(rows[0],row)};
  const deliver=require('../review-queue')(hub,queue,reply,history,()=>['s']);
  const send=()=>deliver(snapshot,'질문',rows);
  const snapshot=capture(hub,term);
  return {hub,term,task,deliver,rows,send};
}

test('주 AI 검토는 동일 호출을 한 번만 보관하고 제어 문자를 제외한다',async()=>{
  const {term,send,rows}=fixture();
  await Promise.all([send(),send()]);
  assert.equal(term.meta.queuedChat.length,1);
  assert.equal(rows[0].mainReview,'queued');
  const item=term.meta.queuedChat[0];
  assert.equal(item.review.agent,'agy');
  assert.doesNotMatch(item.text,/\x1b|Hub SMART/);
});

test('세션·계정·경로 변경 또는 실패 시 전달하지 않는다',async()=>{
  for (const edit of [{exited:0},{startedAt:2},{account:{id:'other'}},{cwd:'other'},{sid:'other'}]) {
    const {term,send,rows}=fixture();
    Object.assign(term,edit);
    assert.equal(await send(),'blocked');
    assert.equal(rows[0].mainReview,'blocked');
    assert.equal(term.meta.queuedChat,undefined);
  }
});

test('프로젝트의 검토 의견은 같은 실행 카드 후속 큐에서만 접수한다',async()=>{
  const {term,hub,deliver,rows}=fixture();
  term.meta.projectTask={projectId:'p',taskId:'t'};
  const snapshot=capture(hub,term);
  assert.equal(await deliver(snapshot,'확인',rows),'queued');
  assert.equal(term.meta.queuedChat[0].projectFollowup.cardReply,true);
  term.meta.projectTask.taskId='other';
  assert.equal(await deliver(snapshot,'확인',rows),'blocked');
  assert.equal(term.meta.queuedChat.length,1);
});
