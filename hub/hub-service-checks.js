'use strict';

// Poll independently: a slow board must not block relay recovery or usage checks.
module.exports=function serviceChecks(hub, every=setInterval, log=console.warn) {
  const jobs=[];
  if(hub.localUsage && hub.instance?.usageRestart)jobs.push(['usage',()=>hub.checkUsageServer()]);
  if(hub.chbookMonitor)jobs.push(
    ['projects',()=>hub.chbookMonitor.inspectProjects()],
    ['relay',()=>hub.chbookMonitor.inspectRelay()],
    ['chbook',()=>hub.chbookActivity.poll()]
  );
  const active=new Set();
  const run=()=>Promise.all(jobs.map(async ([name,check])=>{
    if(active.has(name))return;
    active.add(name);
    try{await check();}
    catch(error){log('[service-check]',name,error?.code||error?.name||'failed');}
    finally{active.delete(name);}
  }));
  every(run,60000).unref();
  void run();
};
