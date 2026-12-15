'use strict';
const {createHash}=require('node:crypto');

function checkSettings(chat,input) {
  if(chat.agent!=='local' && (input.settingsRevision ?? 0)!==(chat.settingsRevision ?? 0)) {
    throw Object.assign(Error('실행 AI 또는 계정이 변경되었습니다. 현재 계정을 확인한 뒤 다시 보내세요.'),{status:409});
  }
  if(chat.agent==='local' && (input.settingsRevision ?? 0)!==(chat.settingsRevision ?? 0)) {
    throw Object.assign(Error('다른 화면에서 실행 설정이 변경됐습니다. 서버·모델과 폴더 접근 범위를 확인한 뒤 다시 시도하세요.'),{status:409});
  }
}

function receipt(chat,input) {
  const {deliveryId:id,action,revision,text,effort,imagePaths,quote}=input;
  if(id===undefined)return;
  if(typeof id!=='string'||!/^[\w-]{16,128}$/.test(id))throw Error('전송 식별자를 확인하세요.');
  const hash=createHash('sha256').update(JSON.stringify([
    action,revision,text,effort,imagePaths,quote && [quote.id,quote.index,quote.text],
    ...(input.settingsRevision ? [input.settingsRevision] : [])
  ])).digest('hex');
  const found=chat.receipts?.find(r=>r.id===id);
  if(found && found.hash!==hash)throw Error('다른 전송에 사용한 식별자입니다.');
  return found?{replayed:true}:{id,hash,at:Date.now()};
}

// Persist together with the message or queue entry, before calling the provider.
function remember(chat,item) {
  if(!item)return;
  chat.receipts=[item,...(chat.receipts||[]).filter(r=>item.at-r.at<7*86400000)];
}

async function deliver(chats,servers,chat,input) {
  if(receipt(chat,input)?.replayed)return chats.view(chat);
  checkSettings(chat,input);
  if(chat.agent==='local' && input.effort && input.effort!=='auto'){
    const {serverId,account}=chat;
    const supported=await servers.efforts(serverId,account);
    const latest=chats.load(chat.id);
    if(!latest)throw Error('구조화 채팅을 찾을 수 없습니다.');
    if(receipt(latest,input)?.replayed)return chats.view(latest);
    checkSettings(latest,input);
    if(serverId!==latest.serverId || account!==latest.account)throw Error('실행 설정이 변경됐습니다. 다시 확인하세요.');
    if(!supported.includes(input.effort))throw Error('모델이 지원하는 추론 설정을 선택하세요.');
    chat=latest;
  }
  const item=receipt(chat,input);
  if(input.action==='queue') {
    if(item && chats.view(chat).status==='uncertain')throw Error('이전 실행 상태를 확인한 뒤 대기 메시지를 보내세요.');
    return chats.queue(chat.id,input,undefined,item);
  }
  return chats.send(chat,input,input.action==='dot-send'?'dot':undefined,item);
}
module.exports={deliver,remember,checkSettings};
