'use strict';

// One handoff for a comparison, even when the browser disconnects between replies.
module.exports = function reviewBatch(deliver) {
  const batches = new Map();
  return function register(target, question, body) {
    if (!target || !body.expectedStartedAt || target.binding.startedAt!==body.expectedStartedAt) return;
    const count = body.reviewCount;
    if (!body.compareId) return async result => result && deliver(target,question,[result]);
    if (![2,3].includes(count) || !/^cmp-[\w-]{1,80}$/.test(body.compareId)) return;
    const key=JSON.stringify([target.term.id,target.binding,body.compareId]);
    let group=batches.get(key);
    if (!group) {
      group={question,started:0,running:0,results:[],expired:false};
      batches.set(key,group);
      // A provider may reject a request before it creates a job.
      group.timer=setTimeout(()=>{
        group.expired=true;
        if (!group.running) void finish();
      },30000);
      group.timer.unref?.();
    }
    if (group.question!==question || group.started>=count) return;
    group.started++;
    group.running++;
    let settled=false;
    async function finish() {
      clearTimeout(group.timer);
      batches.delete(key);
      return deliver(target,question,group.results);
    }
    return async result=>{
      if(settled)return;
      settled=true;
      group.running--;
      if(result) group.results.push(result);
      if(!group.running && (group.started===count || group.expired))return finish();
      return result && 'collecting';
    };
  };
};
