'use strict';

const {setTimeout:delay}=require('node:timers/promises');

function usageHealth(url,request=fetch,sleep=delay,log=console.log) {
  const endpoint=url.replace(/\/+$/,'')+'/api/meta';
  let snapshot={state:'checking',ok:false},pending;
  async function probe(){
    try {
      const response=await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(2000)});
      if(!response.ok){await response.body?.cancel();return 'unexpected';}
      const data=await response.json();
      return typeof data?.shareMode==='boolean' && typeof data.readOnly==='boolean'?'online':'unexpected';
    } catch(error) {
      if((error.cause?.code || error.code)==='ECONNREFUSED')return 'refused';
      return ['AbortError','TimeoutError'].includes(error.name)?'delayed':'unknown';
    }
  }
  async function refresh(){
    const start=Date.now();
    const first=await probe();
    let state=first;
    if(first!=='online'){
      await sleep(300);
      const second=await probe();
      state=second==='online'?'online':second==='refused'?
        (first==='refused'?'offline':'unknown'):second;
    }
    const at=Date.now();
    const next={state,ok:state==='online',checkedAt:at,lastSuccess:state==='online'?at:snapshot.lastSuccess,
      elapsedMs:at-start};
    if(state!==snapshot.state || first!=='online' && state==='online')
      log('[usage] status='+state+' first='+first+' elapsedMs='+next.elapsedMs);
    snapshot=next;
    return next.ok;
  }
  function check(force=false){
    if(pending)return pending;
    if(!force && snapshot.checkedAt && Date.now()-snapshot.checkedAt<5000)return Promise.resolve(snapshot.ok);
    pending=refresh().finally(()=>{pending=null;});
    return pending;
  }
  return {check,current:()=>snapshot};
}
module.exports=usageHealth;
