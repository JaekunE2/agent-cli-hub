'use strict';
const {randomUUID}=require('node:crypto');
const {prepareProjectPrompt}=require('./project-prompt');
const {chatQueueState}=require('./chat-queue-state');

function editable(term,item){
  return !!item && !item.review && !item.projectFollowup && !item.retry && !item.sending &&
    !term.meta?.projectTask && chatQueueState(term,item)==='queued';
}

function editQueue(hub,term,queue,index,input){
  const item=queue[index];
  if(!editable(term,item)||term._queuedChatSubmitting||term.startedAt!==input.startedAt ||
     (item.revision||item.id)!==input.revision)
    throw Error('대기 메시지가 변경됐습니다. 최신 목록을 확인하세요.');
  const copy=queue.slice();
  if(input.action==='edit'){
    const text=input.text;
    if(typeof text!=='string'||!text.trim()||text.length>100000||
       /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||/^\s*\//.test(text))
      throw Error('일반 메시지를 1~100,000자로 입력하세요. 명령은 입력창에서 보내세요.');
    const prompt=prepareProjectPrompt(hub.baseDir,text,term.meta?.cmd,true);
    copy[index]={...item,text,prompt:prompt===text?undefined:prompt,revision:randomUUID()};
  }else{
    const to=index+(input.action==='up'?-1:1);
    const other=queue[to];
    if(!editable(term,other)||other.id!==input.adjacent || (other.revision||other.id)!==input.neighborRevision)
      throw Error('대기 순서가 변경됐습니다. 최신 목록을 확인하세요.');
    copy[index]={...other,revision:randomUUID()};
    copy[to]={...item,revision:randomUUID()};
  }
  return copy;
}
function blockedBy(term,item,index,info){
  if(chatQueueState(term,item)!=='queued')return;
  if(index)return '앞선 메시지 처리 후 전송';
  if(term.restoring)return '터미널 재연결 후 전송';
  if(term._promptSubmission||term._queuedChatSubmitting||term._projectDispatchPending)return '이전 입력 접수 확인 중';
  if(item.slotWait)return '프로젝트 실행 자리 대기';
  if(info?.needsInput||info?.startupBlock)return '터미널의 승인 또는 입력 필요';
  if(item.afterTurn && (info?.turnActive||info?.status!=='idle'))return '진행 중인 작업이 끝나면 전송';
  if(item.afterTurn && Date.now()-term.lastInputAt<2000)return '직전 입력 반영 확인 중';
}
module.exports={editable,editQueue,blockedBy};
