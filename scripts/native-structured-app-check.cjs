'use strict';
const a=require('node:assert/strict');
module.exports=async({api,ask,config,wait})=>{
  const first={...config,question:'Direct fixture',model:'demo',effort:'high',callId:'dc-live'};
  const v=await ask(first);
  a.equal(v.reply,'첫 답\n\n두 번째🚀');
  a.equal(v.model,'demo');
  a.equal(v.effort,'high');
  const final=await ask({...first,model:'demo-final',callId:'dc-final'});
  a.equal(final.reply,'final only');
  const drop=await ask({...first,model:'demo-drop',callId:'dc-drop'});
  a.equal(drop.status,'error','never resend with exec after turn submission');
  a.equal(drop.reply,'');
  await ask({...first,model:'-unsafe',callId:'dc-invalid'},400);
  const {jobId}=await ask({...first,model:'demo-hold',callId:'dc-hold',stream:true,transport:'socket'},202);
  await wait(jobId,v=>v.reply==='첫 답');
  await api({jobId},200,{},{},'transcript/sidechat/cancel');
  a.equal((await wait(jobId,v=>v.status==='error')).cancelled,true);
};
