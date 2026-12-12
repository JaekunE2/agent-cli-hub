'use strict';
const {observeInterrupt} = require('../../term-interruption');
const {openStore} = require('./push-store');

module.exports = function createPush(api, fetcher) {
  const {hub} = api;
  let store;
  try { store = openStore(api.dataDir); }
  catch { api.log('Web Push storage unavailable'); }
  const delivery = store && require('./push-delivery')(store,fetcher);
  const enabled = () => !!store?.devices.length;
  function notify(target,status,agent) {
    if (!enabled() || !/^(term:\d{1,16}|(structured|recent|gemini):[\w.-]{1,200})$/.test(target)) return;
    const event = {target,status};
    if (['claude','codex','agy','cursor','gemini','local'].includes(agent)) event.agent = agent;
    for (const device of store.devices) void delivery.send(device,event).catch(()=>{});
  }
  const sample = require('./push-terms')((t,status) => notify('term:'+t.id,status,t.agent));
  function observe(terms) {
    if (!enabled()) return;
    try {
      // With no SSE viewers, read only terminal state, without a new system/GPU probe.
      if (!terms) terms = [...hub.terms.values()].filter(t=>!t.meta?.appId && !t.meta?.projectTask).map(t => {
        const info = hub.termInfo(t);
        observeInterrupt(t,info);
        info.sessionId ||= hub.termSessionId(t);
        return info;
      });
      sample(terms.map(t => {
        const doc = t.sessionId && hub.index?.get(t.sessionId);
        return doc?.completedReply ? {...t,reply:doc.completedReply,replyAt:doc.lastUserAt} : t;
      }));
    } catch { api.log('Web Push terminal state unavailable'); }
  }
  return {
    get enabled() { return enabled(); },
    handleApi:require('./push-api')(api,store,delivery,()=>{
      sample([]);
      if (hub.terms) observe();
    }),
    notify, observe, stop:() => delivery?.stop(),
  };
};
