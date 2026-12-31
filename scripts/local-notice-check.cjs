'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  const result=await page.evaluate(()=>{
    const now=Date.now();
    const t={id:'qa-complete',agent:'codex',sessionId:'fixture',status:'unknown',exited:null,
      startedAt:now-30000,lastInputAt:now-2000,lastOutputAt:now,lastActivityAt:now,
      observedTurn:'done',turnEndedAt:now-100};
    const old=state.sel,existing=document.getElementById('termLiveBadge');
    const badge=document.createElement('span');
    if(existing)existing.id='qa-save';
    badge.id='termLiveBadge';document.body.append(badge);
    state.terms.push(t);
    state.sel={kind:'term',id:t.id};
    try{
      paintActiveTermStatus();
      const text=badge.textContent;
      const before={...t,turnEndedAt:0,observedTurn:'busy'};
      const notified=!shouldSuppressTermDoneNotice(t,null)&&freshTurnEnd(before,t);
      const read=termCompletionSeen({...t,seenAt:t.turnEndedAt});
      const next={...t,observedTurn:null,lastInputAt:now+10,turnEndedAt:0};
      Object.assign(t,next);paintActiveTermStatus();
      return [text.includes('작업 완료'),notified,read,!freshTurnEnd(t,t),
        shouldSuppressTermDoneNotice(next,null),badge.textContent==='확인 중'];
    }finally{
      state.terms.pop();state.sel=old;badge.remove();if(existing)existing.id='termLiveBadge';
    }
  });
  assert.deepEqual(result,Array(6).fill(true));
  console.log('Completion badge, receipt and next input OK');
};
