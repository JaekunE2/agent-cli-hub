'use strict';
const a=require('node:assert/strict');
module.exports=({host,jobId,key,state})=>new Promise((resolve,reject)=>{
  const socket=new WebSocket('ws://127.0.0.1:'+host.port+'/ws/sidechat?'+new URLSearchParams({jobId,t:key}));
  const timer=setTimeout(()=>finish(new Error('socket timeout')),5000);
  const finish=error=>{clearTimeout(timer);socket.close();error?reject(error):resolve()};
  socket.onerror=()=>finish(new Error('sidechat socket failed'));
  let seen='';
  socket.onmessage=({data})=>{
    try{
      const item=JSON.parse(data);
      if(item.status==='done'){
        a.equal(item.jobId,jobId);
        a.equal(item.reply,'처음🚀완료');
        return finish();
      }
      a.equal(item.offset,seen.length);
      seen+=item.delta;
      if(seen==='처음🚀')state.release();
    }catch(e){finish(e)}
  };
});
