'use strict';
const a=require('node:assert/strict');
module.exports=async({api,create,state,id,dir})=>{
  const ask=(b,status=200)=>api(b,status,{},{} ,'transcript/sidechat');
  const base={sessionId:id,agent:'local',account:'auto',question:'tool:|read_files|{"paths":["note.md"]}',
    effort:'high',allowReadTools:true,cwd:dir,callId:'dc-local-files'};
  const count=state.calls.length;
  await ask({...base,model:'not-on-server'},400);
  await ask({...base,account:'missing'},400);
  await ask({...base,effort:'invalid'},400);
  await ask({...base,caller:'ai'},403);
  a.equal(state.calls.length,count);
  const read=await ask(base);
  a.equal(read.reply,'read complete',read.error);
  a.equal(read.model,create.account);
  a.equal(read.accountId,create.serverId);
  a.equal(read.accountLabel,'test');
  const payload=state.calls.at(-1);
  a.equal(payload.reasoning_effort,'high');
  a.deepEqual(payload.tools.map(s=>s.function.name).sort(),['file_info','find','glob','read_files','search']);
  a.match(payload.messages.at(-1).content,/second/);
  const refused=await ask({...base,question:'tool:|hub_status|{}',callId:'dc-local-hub'});
  a.equal(refused.status,'error');
  a.equal(state.calls.length,count+3);
  const blind=await ask({...base,allowReadTools:false,callId:'dc-local-no-tools'});
  a.equal(blind.status,'error');
  a.equal(state.calls.at(-1).tools,undefined);
};
