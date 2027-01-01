'use strict';
const a=require('node:assert/strict');
module.exports=async({post,server,state},owner)=>{
  const r=await post('transcript/sidechat',{agent:'local',account:'fixture',model:'demo',
    question:'hold',stream:true,transport:'socket',afterIndex:119,...owner});
  a.equal(r.status,202);
  const {jobId}=await r.json();
  let reply='처음🚀',done=false;
  const wait=async()=>{
    for(let i=0;i<120;i++){
      const q=await server.api('transcript/sidechat/status?jobId='+jobId);
      const row=await q.json();
      if(row.reply===reply&&row.status===(done?'done':'running'))return;
      await new Promise(r=>setTimeout(r,20));
    }
    a.fail('missing synthetic chunk');
  };
  await wait();
  const {advance,release}=state;
  state.release=null;
  return {
    get reply(){return reply},
    async step(end=false){
      if(end){release();reply+='완료';done=true}
      else{advance();reply+='추가'}
      await wait();
    },
    close(){if(!done){release();done=true}}
  };
};
