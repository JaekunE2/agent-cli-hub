'use strict';
const {validId}=require('./structured-chat');

function completed(hub,id,initial) {
  if(validId(id)){
    const reply=hub.structuredChat?.completedReplyId(id);
    if(reply===undefined)throw Error('대화를 찾을 수 없습니다.');
    return reply ? [reply] : [];
  }
  const doc=hub.index?.get(id);
  const term=[...hub.terms.values()].find(t=>t.exited===null && hub.termSessionId(t)===id);
  const info=term && hub.termInfo(term);
  if(info?.agent==='codex' || doc?.agent==='codex'){
    return info?.turnEndedAt && !info.turnAborted ? [String(info.turnEndedAt)] : [];
  }
  if(!doc || !['claude','agy'].includes(doc.agent))throw Error('대화 기록을 확인하세요.');
  if(!initial && (term?.restoring || info?.needsInput || info?.startupBlock ||
     info?.status==='busy' || info?.status==='waiting'))return [];
  return doc.completedReply ? [doc.completedReply] : [];
}

function cycle(item,schedules) {
  if(item.trigger.event!=='agent')return false;
  const pending=[item.target.sessionId],seen=new Set();
  while(pending.length){
    const id=pending.pop();
    if(!id || seen.has(id))continue;
    if(id===item.trigger.target)return true;
    seen.add(id);
    for(const s of schedules){
      if(s.id!==item.id && s.state==='active' && s.trigger.event==='agent' && s.trigger.target===id)
        pending.push(s.target.sessionId);
    }
  }
  return false;
}
module.exports={completed,cycle};
