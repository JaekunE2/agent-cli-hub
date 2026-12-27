'use strict';
const {appendProgress}=require('./chat-progress-prompt');
const {composerText,isPlaceholder}=require('./prompt-submission');
const attempts=new WeakMap();
const resume='진행 보고 직후 턴이 조기 종료되었습니다. 남은 작업을 이어서 진행하고 최종 답변을 완료해 주세요.';

// Only a completed, report-only AGY reply warrants another prompt. Never
// submit an existing draft or send Enter based on an idle timer.
module.exports=function resumeAgy(hub,term,info,book,row) {
  const previous=attempts.get(row);
  if(previous && (previous.pending || Date.now()-previous.at<10000))return true;
  const report=row.history.at(-1);
  const sid=info.sessionId;
  if(!sid || !report || previous?.report===report || previous?.count>=3 ||
    term._promptSubmission || term._pendingPromptDraft || !hub.ptyPost)return false;
  function current(live) {
    const doc=hub.index?.get(sid);
    return book.enabled && !book.dropped && book.currentId===row.requestId &&
      row.status==='running' && !row.candidate && row.history.at(-1)===report &&
      doc?._smart?.id===row.requestId && doc._smart.agyReportOnly && !doc._work?.calls?.length &&
      live?.agent==='agy' && live.sessionId===sid && !(live.lastInputAt>report.at) &&
      !live.responseKind && !live.needsInput && !live.queuedChatCount &&
      !live.startupBlock && !live.startupHandling && !live.hibernation && term.exited===null &&
      !term.restoring && !term._queuedChatSubmitting && !term._projectDispatchPending && !term.meta?.queuedChat?.length;
  }
  if(!current(info) || typeof hub.termInfo!=='function')return false;
  const attempt={count:(previous?.count||0)+1,at:Date.now(),report,pending:true};
  attempts.set(row,attempt);
  const text=appendProgress(resume,row.requestId,'tag');
  let pasted=false;
  const beforeWrite=({screen,busy},data)=>{
    const draft=composerText(screen);
    const expected=pasted ? data==='\r' && draft && draft===term._pendingPromptDraft?.draft
      : data.includes(text) && (draft==='' || isPlaceholder(draft));
    if(!expected || busy || !current(hub.termInfo(term)))throw Error('AGY_RESUME_CANCELLED');
    pasted=true;
  };
  void require('./term-manager').dispatchTerminalPrompt(hub,term,text,{
    cli:'agy',expectedSessionId:sid,repeatSubmit:false,beforeWrite,
  }).catch(()=>{}).finally(()=>{attempt.pending=false;});
  return true;
};
