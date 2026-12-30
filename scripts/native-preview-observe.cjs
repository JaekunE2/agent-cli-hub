'use strict';
const a=require('node:assert/strict'),{setTimeout:delay}=require('node:timers/promises');
module.exports=async({post,scope,id})=>{
  const running=post('replay',{...scope,id,pause:true});
  running.catch(()=>{});
  let row,ok=false;
  try{
    for(let i=0;i<100&&!row;i++){
      row=(await post('history',scope)).active[0];
      if(!row)await delay(100);
    }
    a(row,'active report');
    const req={...scope,id:row.id};
    const frame=await post('observe',req);
    a(frame.paused&&frame.image.length>100);
    a.deepEqual(frame.progress,{device:'desktop',index:1,total:2});
    await post('observe',{...req,task:'unknown'},404);
    const click=await post('observe',{...req,action:'click',x:20,y:15});
    a.equal(click.manualCount,1);
    const fill=await post('observe',{...req,action:'fill',value:'잠깐'});
    a.equal(fill.manualCount,2);
    ok=true;
  }finally{
    if(row)await post('observe',{...scope,id:row.id,action:'resume'});
  }
  const out=await running;
  a(ok&&out.passed&&out.assisted&&!out.replayable);
  a.equal((await post('history',scope)).active.length,0);
  await post('replay',{...scope,id:out.id},409);
  console.log('PASS pause, selective takeover, scoped observation and assisted replay block');
};
