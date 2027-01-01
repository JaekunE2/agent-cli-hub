'use strict';
const a=require('node:assert/strict');
module.exports=async({api,get,wait,create,state})=>{
  const setting=enabled=>api({action:'stream-watchdog',enabled},200,{}, {},'local-llm/settings');
  await setting(true);
  try{
    const {id}=await api(create,201),before=state.calls.length;
    await api({id,action:'send',revision:0,text:'hold'},202);
    await wait(id,v=>v.partial?.includes('처음🚀'));
    const start=Date.now();
    while(Date.now()-start<75000){
      const value=await get(id);
      if(value.status==='failed'){
        a.match(value.error,/스트림이 일정 시간 동안 중단/);
        a.equal(value.messages.at(-1).text,'처음🚀');
        a.equal(state.calls.length,before+1);
        a.ok(Date.now()-start>=55000);
        console.log('PASS 60-second idle stream ended once with partial text preserved');
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    a.fail('Watchdog did not end idle stream');
  }finally{state.release?.();await setting(false)}
};
