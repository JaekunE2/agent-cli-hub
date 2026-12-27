'use strict';
const review = require('./review-return');
const {prepareProjectPrompt} = require('./project-prompt');

module.exports = function reviewQueue(hub, queue, projectReply, history, keys) {
  return async function deliver(snapshot, question, responses) {
    const results = responses.filter(r=>r?.reply?.trim() && r.reply.trim()!=='(응답 없음)' && !r.cancelled);
    if (!results.length || !snapshot) return;
    const {term, binding} = snapshot;
    const {sessionId,agent,projectId,taskId} = binding;
    const termId = String(term.id);
    const requestId = review.key(results.map(r=>r.id));
    const text = review.compose(question,results);
    let status = 'blocked';
    try {
      if (!review.matches(hub,term,binding) || !['codex','claude','agy'].includes(agent)
        || term.meta?.research || term.meta?.projectMerge) return status;
      if (projectId) {
        const input = {termId,sessionId:sessionId||null,projectId,taskId,requestId,text,mode:'after'};
        const result = await projectReply({method:'POST'},null,null,async()=>input,(_r,code,payload)=>code===200 && payload);
        if (!result || !['queued','accepted'].includes(result.state)) return status;
      } else {
        const prompt = prepareProjectPrompt(hub.baseDir,text,term.meta?.cmd,true);
        await queue.enqueue(term,text,prompt,false,undefined,false,true,undefined,{...binding,id:requestId});
      }
      status = 'queued';
      return status;
    } catch { return status; }
    finally {
      try {
        const [key] = keys(sessionId,termId);
        if (key) {
          const ids = new Set(results.map(r=>r.id));
          for (const entry of history.list([key])) {
            if (ids.has(entry.id) && entry.status==='done' && entry.termId===termId)
              history.save(key,{...entry,mainReview:status});
          }
          hub.publishEvent?.('direct',{sessionId,termId});
        }
      } catch { console.warn('Hub review status unavailable'); }
    }
  };
};
