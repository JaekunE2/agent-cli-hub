'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cli,msg,id},get)=>{
  const row=JSON.stringify({type:'response_item',payload:{type:'function_call_output',output:'x'.repeat(16384)}})+'\n';
  const block=Array.from({length:64},(_,i)=>row+msg('old '+i)).join('');
  fs.writeFileSync(cli,'');
  for(let i=0;i<32;i++)fs.appendFileSync(cli,block);
  const route='transcript?id='+id(1)+'&limit=40';
  const start=performance.now();
  const page=await get(route);
  const cold=performance.now()-start;
  assert.equal(page.total,2048);
  assert.equal(page.base,2008);
  const poll=route+'&ifTag='+page.etag;
  const times=[];
  for(let i=0;i<10;i++){
    const at=performance.now();
    assert.deepEqual(await get(poll),{unchanged:true,etag:page.etag});
    times.push(performance.now()-at);
  }
  fs.appendFileSync(cli,msg('appended'));
  const at=performance.now(),next=await get(poll);
  const append=performance.now()-at;
  assert.equal(next.messages.at(-1).text,'appended');
  assert.equal(next.total,2049);
  assert.equal((await get('transcript?id='+id(1)+'&at=88')).base,48);
  console.log('History fixture',Math.floor(fs.statSync(cli).size/1048576),'MiB, cold',cold.toFixed(1),
    'ms, unchanged median',times.sort((a,b)=>a-b)[5].toFixed(1),'ms, append',append.toFixed(1),'ms');
};
