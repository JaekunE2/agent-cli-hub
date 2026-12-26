'use strict';
const { progressStream, splitReports } = require('./chat-progress-parser');
const { appendProgress, progressInstruction } = require('./chat-progress-prompt');
const { report, transition } = require('./chat-progress-state');

function progressRun(book, row, save, rule) {
  const id = row.requestId;
  const onReport = (percent, message) => {
    if (report(row,percent,message)) save(book);
  };
  const pipe = progressStream(id, onReport);
  return {
    id, instruction:progressInstruction(id,rule?.mode),
    append: text => appendProgress(text,id,rule?.mode),
    bindNative:rule?.bindNative,
    clean: text => splitReports(text,id,onReport),
    write: pipe.write, end: pipe.end, report:onReport,
    check(command,failed) {
      if(!require('./chat-work-result').testCommand(command))return;
      const checks=(row.activity||={checks:[]}).checks;
      checks.push({failed:!!failed});
      if(checks.length>12){ checks.shift();row.activity.moreChecks=true; }
    },
    state(status, info) {
      // A delivery timeout can arrive after Codex has already reported progress.
      if(row.agent==='codex' && row.channel==='terminal' && status==='failed'){
        if(info?.deliveryFailed&&(row.history.length||row.candidate))return;
        if(transition(row,status,info)){row.reason='delivery';save(book);}
        return;
      }
      if (transition(row,status,info)) save(book);
    },
  };
}
module.exports = { progressRun };
