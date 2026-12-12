'use strict';
const { extractProgress } = require('./chat-progress-prompt');
const { splitReports } = require('./chat-progress-parser');
const { unresolved } = require('./chat-progress-state');

// Keep this small cursor in the incremental index, never the instruction or status history.
function progressTranscript(doc, change) {
  const notify = (status,info,id=doc._smart?.id) => {
    if (id) change?.(doc.id,id,status,info);
  };
  function user(text) {
    const prompt = extractProgress(text);
    if (prompt.id) {
      const prior = doc._smart;
      const same = doc.agent === 'codex' && doc._codexTurn && prior?.turn === doc._codexTurn;
      if (same && prior.waiting) notify('running');
      const ids = same ? prior.ids.filter(id=>id!==prompt.id).slice(-14) : [];
      doc._smart = {id:prompt.id,ids:[...ids,prompt.id],turn:doc._codexTurn};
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
  function assistant(text, timestamp) {
    if (!doc._smart) return text;
    if (doc._smart.waiting) { doc._smart.waiting=false; notify('running'); }
    return splitReports(text,doc._smart.ids || doc._smart.id,
      (percent,message,id)=>notify('report',{percent,message,at:Date.parse(timestamp)},id));
  }
  function finish(status,final) {
    if (!doc._smart) return;
    if (status === 'done' && doc._smart.waiting) return;
    const info={final:!!final,unresolved:unresolved(doc._work?.checks)};
    for (const id of doc._smart.ids || [doc._smart.id]) notify(status,info,id);
    delete doc._smart;
  }
  function wait() {
    if (doc._smart) doc._smart.waiting = true;
    notify('waiting');
  }
  return {user, assistant, finish, wait};
}
module.exports = { progressTranscript };
