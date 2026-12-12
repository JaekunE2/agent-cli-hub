'use strict';
const {setTimeout:delay}=require('node:timers/promises');

// Keep only a bounded timeline of API outcomes. Never copy headers, URLs or request data.
module.exports=function watchNetwork(page,site) {
  let requests,rows,pending,step,changed;
  function reset() {
    requests=new WeakMap();
    rows=[];
    pending=step=changed=0;
  }
  reset();
  page.on('request',req=>{
    if(!['xhr','fetch'].includes(req.resourceType()) || new URL(req.url()).origin!==site.origin)return;
    const method=req.method();
    const row={step,method:/^(GET|POST|DELETE|PUT|HEAD|OPTIONS|PATCH)$/.test(method)?method:'HTTP',status:'pending'};
    changed=Date.now();
    requests.set(req,{row,start:changed});
    rows.push(row);
    if(rows.length>32)rows.shift();
    pending++;
  });
  page.on('response',r=>{
    const item=requests.get(r.request());
    if(item)item.code=r.status();
  });
  function done(req,failed){
    const item=requests.get(req);
    if(!item)return;
    requests.delete(req);
    pending--;
    changed=Date.now();
    item.row.status=failed?'failed':item.code || 'unknown';
    item.row.ms=changed-item.start;
  }
  page.on('requestfinished',req=>done(req,false));
  page.on('requestfailed',req=>done(req,true));
  async function settle() {
    const start=Date.now();
    // A chain of fetches may continue after the UI shows optimistic success.
    do {
      await delay(40);
      if(!pending && Date.now()-Math.max(start,changed)>=120)return;
    } while(Date.now()-start<4000);
    throw Error('화면 표시 후에도 API 요청이 끝나지 않았습니다.');
  }
  return {reset,settle,step:index=>{step=index;},snapshot:()=>rows.map(r=>({...r}))};
};
