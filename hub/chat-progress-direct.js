'use strict';
const { unresolved } = require('./chat-progress-state');

function directProgress(hub,{termId,sessionId,agent,source}) {
  if (!hub.chatProgress || agent === 'gflow') return;
  const term = termId && hub.terms?.get(termId);
  const sid = term && hub.termSessionId?.(term);
  if (sid && sessionId && sessionId !== sid) return;
  const job = hub.chatProgress.start({sessionId,term,agent,channel:'direct',source});
  if (!job) return;
  job.state('running');
  let pending = '', last = '', failed = false;
  const checks = [];
  function codex(chunk) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    if (pending.length > 1_000_000) pending = '';
    for (const line of lines) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      if (event.type === 'turn.failed') failed = true;
      const item = event.item;
      if (event.type !== 'item.completed' || !item) continue;
      if (item.type === 'agent_message' && typeof item.text === 'string') last = job.clean(item.text);
      if (item.type === 'command_execution') checks.push({command:item.command,failed:item.status === 'failed' || !!item.exit_code});
    }
  }
  function agy(chunk) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    if (pending.length > 1_000_000) pending = '';
    for (const line of lines) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      const step = event.step_update;
      if (event.event === 'step_update' && step?.step_type === 'agent_response' && typeof step.text_delta === 'string') {
        job.write(step.text_delta);
      }
      if (event.event === 'result' && event.result) {
        failed ||= !!event.result.error;
        last = event.result.response || '';
      }
    }
  }
  return { ...job, codex, agy,
    finish(reply) {
      if (agent === 'codex') codex('\n');
      if (agent === 'agy') agy('\n');
      job.end();
      const clean = job.clean(reply || last);
      job.state('done',{final:!!clean.trim(), failed, unresolved:unresolved(checks)});
      return clean;
    },
  };
}
module.exports = { directProgress };
