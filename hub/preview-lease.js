'use strict';
const path=require('node:path');
const idleMs=10*60_000;
module.exports=function leases(runs,history,videos) {
  const manual=run=>run?.scope?.op==='open';
  const detached=run=>manual(run) && !run.busy &&
    (run.detached || Date.now()-run.lastContact>90_000);
  async function close(run) {
    clearTimeout(run.expiry);
    runs.delete(run.id);
    await run.close(path.join(videos,run.id+'.webm'));
    history.video(run);
  }
  async function expire(run) {
    if(!manual(run) || runs.get(run.id)!==run || run.busy) return;
    if(Date.now()-run.lastContact>=idleMs) {
      try { await close(run); }
      catch (error) { console.warn('[preview] 자동 종료 실패',error.name); }
    }
  }
  function touch(run) {
    if (!manual(run) || runs.get(run.id)!==run) return;
    run.lastContact=Date.now();
    clearTimeout(run.expiry);
    run.expiry=setTimeout(()=>expire(run),idleMs+100).unref();
  }
  function available(keys) {
    return [...runs.values()].filter(run=>detached(run) && !run.readOnly && keys.includes(run.key))
      .map(run=>({id:run.id,entry:run.site.entry}));
  }
  return {close,touch,detached,available,sweep:()=>Promise.all([...runs.values()].map(expire))};
};
