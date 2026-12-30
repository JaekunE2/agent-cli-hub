'use strict';
const a=require('node:assert/strict');
module.exports=async({h,projectId,id,first})=>{
  const get=async(since='')=>(await h.api('projects/leader?delta=1&projectId='+projectId+'&since='+encodeURIComponent(since))).json();
  const before=await get();
  a.equal(before.turns[0].proposalIds[0],first);
  a.equal(before.turns[0].stale,false);
  a.equal(before.turns[0].blueprint,undefined);
  a.equal((await get(before.turnsRevision)).unchanged,true);
  return async()=>{
    const result=await get(before.turnsRevision);
    a.equal(result.delta,true);
    a.deepEqual(result.order,[id]);
    a.equal(result.turns[0].details[0],'변경 확인');
    a.notEqual(result.turnsRevision,before.turnsRevision);
  };
};
