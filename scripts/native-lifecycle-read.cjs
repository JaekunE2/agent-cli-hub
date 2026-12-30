'use strict';
const a=require('node:assert/strict');
module.exports=async({id,sid,startedAt,pid,h,key})=>{
  const cpu=async()=>{
    const r=await h.api('term/cpu');a.equal(r.status,200);return (await r.json()).rows;
  };
  const ref=async(expectedStartedAt,status)=>{
    const r=await h.api('session/reference',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({termId:id,expectedStartedAt})});
    a.equal(r.status,status);return r.json();
  };
  const [first,second,_,selected,denied]=await Promise.all([cpu(),cpu(),ref(1,409),ref(startedAt,200),
    h.api('term/cpu',{headers:{'x-token':key,'x-hub-relay-role':'full'}})]);
  a.equal(denied.status,403);a.equal(selected.sessionId,sid);
  a.equal(first.length,1);a.deepEqual(first,second);
  const {pct,...target}=first[0];a.deepEqual(target,{id,pid,startedAt});
  a.ok(Number.isFinite(pct)&&pct>=0&&pct<=100);
};
