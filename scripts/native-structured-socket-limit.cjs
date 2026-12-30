'use strict';
const a=require('node:assert/strict');
module.exports=async({host,jobId,key,state})=>{
  const opened=[];
  const create=()=>{
    const w=new WebSocket('ws://127.0.0.1:'+host.port+'/ws/sidechat?'+new URLSearchParams({jobId,t:key}));
    opened.push(w);
    return w;
  };
  const once=(w,type)=>new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(Error('socket timeout '+type)),3000);
    w.addEventListener(type,e=>{clearTimeout(timer);ok(e)},{once:true});
    w.addEventListener('error',()=>{clearTimeout(timer);fail(Error('socket failed '+type+' #'+opened.length))},{once:true});
  });
  try{
    for(let i=0;i<4;i++){
      const m=JSON.parse((await once(create(),'message')).data);
      a.equal(m.offset,0);a.equal(m.delta,'처음🚀');
    }
    a.equal((await once(create(),'close')).code,1008);
    const closed=once(opened[0],'close');opened[0].close();
    await closed;
    await require('./native-structured-socket.cjs')({host,jobId,key,state});
  }finally{for(const w of opened)w.close()}
};
