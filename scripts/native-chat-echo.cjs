'use strict';
const a=require('node:assert/strict');
module.exports=async({api,id,scope,send,log,wait})=>{
  const screen=async()=> (await api('read?'+new URLSearchParams({id,...scope}))).lines.join('\n');
  for(const text of ['CODEX-START','CODEX-QUEUE']){
    await api('send',send(text,{immediate:true}));
    await wait(async()=> (await screen()).includes(text));
    const replay=await api('send',send(text,{immediate:true,resendIfMissing:true}));
    a.equal(replay.alreadyRecognized,true);
    await api('send',{id,...scope,keys:['esc']});
    await wait(async()=> !(await screen()).includes(text));
    a.equal(log().split(text).length,2);
  }
  console.log('PASS retry matches submitted and queued Codex messages without pasting twice');
};

