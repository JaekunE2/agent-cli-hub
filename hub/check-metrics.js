'use strict';
const {createHash}=require('node:crypto');

// Correlate the same command and target without retaining arguments or filesystem paths.
function checkCall(command, label, at, cwd) {
  if (!label) return;
  const call={command:label};
  if (command!==label || cwd)
    call.checkKey=createHash('sha256').update(JSON.stringify([command,cwd||''])).digest('hex').slice(0,24);
  const requested=Date.parse(at);
  if (Number.isFinite(requested)) call.requested=requested;
  return call;
}

function checkTimes(call, end, text) {
  const result={};
  const start=call.started, finish=Date.parse(end);
  if (Number.isFinite(start) && finish>=start) {
    result.runMs=finish-start;
    if (Number.isFinite(call.requested) && start>=call.requested) result.waitMs=start-call.requested;
  }
  // Runner-reported duration can be shorter than the command. The remainder isn't queue time.
  const node=/^\s*(?:#|ℹ)\s+duration_ms\s+(\d+(?:\.\d+)?)\s*$/im.exec(text);
  const seconds=/^=+\s+.*?\b(?:passed|failed|skipped|errors?)\b.*?\bin (\d+(?:\.\d+)?)s\s+=+\s*$/im.exec(text)
    || /^\s*Duration\s+(\d+(?:\.\d+)?)s(?:\s|$)/im.exec(text);
  const ms=node ? Number(node[1]) : seconds ? Number(seconds[1])*1000 : NaN;
  if (Number.isFinite(ms)) result.durationMs=Math.round(ms);
  return result;
}
// SMART history can outlive the loaded transcript. Never persist raw tool arguments.
function checkSummary(checks){
  return checks.slice(-12).map(({count,failed,failedCount,passedCount,durationMs,waitMs,runMs})=>
    ({count,failed,failedCount,passedCount,durationMs,...(waitMs!=null&&{waitMs}),...(runMs!=null&&{runMs})}));
}
module.exports={checkCall,checkTimes,checkSummary};
