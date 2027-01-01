'use strict';
const a=require('node:assert/strict');
module.exports=async({p,width,state,id})=>{
  const sent=[],polls=[];
  p.on('request',r=>{
    const u=new URL(r.url());
    if(u.pathname==='/api/transcript/sidechat')sent.push(r.postDataJSON().transport);
    if(u.pathname==='/api/transcript/sidechat/status')polls.push(u.searchParams.get('jobId'));
  });
  const calls=state.calls.length;
  await p.evaluate(payload=>{
    const Socket=WebSocket;
    window.WebSocket=class extends Socket{
      constructor(url,...args){
        super(url,...args);
        if(new URL(url).pathname==='/ws/sidechat')window.jobSocket=this;
      }
    };
    window.parts='';
    window.finished=HUB_DIRECT_CLI.streamSidechat(payload,{onDelta:s=>window.parts+=s})
      .catch(error=>({error:error.message}));
  },{sessionId:id(width+4),agent:'local',account:'fixture',model:'demo',question:'hold',callId:'dc-stream'});
  try{
    await p.waitForFunction(()=>window.parts==='처음🚀');
    state.advance();
    await p.waitForFunction(()=>window.parts==='처음🚀추가');
    const job=await p.evaluate(drop=>{
      const job=new URL(jobSocket.url).searchParams.get('jobId');
      if(drop)jobSocket.close();
      return job;
    },width===390);
    state.release();
    const done=await p.evaluate(()=>finished);
    a.equal(done.status,'done');
    a.equal(done.reply,'처음🚀추가완료');
    a.equal(done.jobId,job);
    await p.waitForFunction(()=>jobSocket.readyState===WebSocket.CLOSED);
    if(width===390)a.equal(await p.evaluate(()=>parts),done.reply);
    a.deepEqual(sent,['socket']);
    a.deepEqual(polls,width===390?[job]:[]);
    a.equal(state.calls.length,calls+1);
  }finally{state.release=null}
};
