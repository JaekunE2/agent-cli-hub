'use strict';
const a=require('node:assert/strict');
module.exports=async({api,wait,create})=>{
  const run=async(agent,prompt,model)=>{
    const {id}=await api({action:'create',agent,cwd:create.cwd,account:agent==='codex'?'default':'local',
      ...model&&{model,effort:'high'}},201);
    await api({action:'send',id,text:prompt,revision:0},202);
    return wait(id,v=>['done','failed'].includes(v.status));
  };
  const reply=await run('codex','Direct fixture','demo-stale');
  a.equal(reply.status,'done',reply.error);
  a.equal(reply.messages.at(-1).text,'final only');
  for(const [agent,detail,code] of [['cursor','no-login','CLI_AUTH'],['agy','quota','CLI_RATE_LIMIT']]){
    const v=await run(agent,'acp fixture '+detail);
    a.equal(v.status,'failed');
    a.equal(v.messages.at(-1).code,code);
    a.doesNotMatch(JSON.stringify(v),/sensitive fixture error/);
  }
};
