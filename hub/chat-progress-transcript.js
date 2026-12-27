'use strict';
const { extractProgress } = require('./chat-progress-prompt');
const { splitReports } = require('./chat-progress-parser');
const { unresolved } = require('./chat-progress-state');

// Keep this small cursor in the incremental index, never the instruction or status history.
function progressTranscript(doc, change) {
  const notify = (status,info,id=doc._smart?.id) => {
    if (id) change?.(doc.id,id,status,info);
  };
  function user(text,record) {
    const prompt = extractProgress(text);
    if (prompt.id) {
      if (record) record.smartRequestId=prompt.id;
      const prior = doc._smart;
      const same = doc.agent === 'codex' && doc._codexTurn && prior?.turn === doc._codexTurn;
      if (same && prior.waiting) notify('running');
      const ids = same ? prior.ids.filter(id=>id!==prompt.id).slice(-14) : [];
      doc._smart = {id:prompt.id,ids:[...ids,prompt.id],turn:doc._codexTurn};
      if (doc.agent === 'agy') doc._smart.agyReply = false;
      notify('running',same ? {previous:prior.id} : undefined);
    } else if (doc._smart?.waiting) {
      doc._smart.waiting = false;
      doc._smart.turn = doc._codexTurn;
      notify('running');
    } else if (doc._smart && !doc._smart.turn) {
      finish('unverified');
    }
    return prompt.text;
  }
  function assistant(text, timestamp, onReport) {
    if (!doc._smart) return splitReports(text, []);
    if (doc._smart.waiting) { doc._smart.waiting=false; notify('running'); }
    return splitReports(text,doc._smart.ids || doc._smart.id,
      (percent,message,id)=>{
        const info = {percent,message,at:Date.parse(timestamp)};
        onReport?.(info);
        notify('report',info,id);
      });
  }
  // AGY can return a normal answer without calling finish. DONE alone also
  // occurs on intermediate steps, so require a matching report and reply.
  function agy(e,text) {
    const current = doc._smart;
    if (!current) return assistant(text);
    let last;
    const clean = text && assistant(text,e.created_at,info=>{ last=info; });
    const plain = e.status === 'DONE' && !e.tool_calls?.length && !doc._work?.calls?.length;
    if (!plain || last) current.agy100 = plain && last?.percent === 100;
    current.agyReply = plain && !!clean?.trim();
    current.agyReportOnly = plain && !!last && last.percent !== 100 && !current.agyReply;
    if (current.agyReply && current.agy100) finish('done',true,last);
    return clean;
  }
  function finish(status,final,agyCompletion) {
    if (!doc._smart) return;
    if (status === 'done' && doc._smart.waiting) return;
    const info={final:!!final,unresolved:!!doc._work?.checkOverflow || unresolved(doc._work?.checks)};
    if(doc._work && !(doc._smart.ids?.length>1)){
      const {plan,contextPct,checks,moreChecks}=doc._work;
      if(plan)info.plan=plan;
      if(contextPct!=null)info.contextPct=contextPct;
      if(checks?.length)info.checks=checks;
      if(moreChecks)info.moreChecks=true;
    }
    if (agyCompletion) info.agyCompletion = agyCompletion;
    for (const id of doc._smart.ids || [doc._smart.id]) notify(status,info,id);
    delete doc._smart;
  }
  function wait() {
    if (doc._smart) doc._smart.waiting = true;
    notify('waiting');
  }
  return {user, assistant, agy, finish, wait};
}
module.exports = { progressTranscript };
