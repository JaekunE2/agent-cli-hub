'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,api,create},f)=>{
  const t=await api({kind:'codex',cwd:create.cwd},200,{},{} ,'term/new');
  a.equal(t.agent,'codex');
  a.ok(t.startedAt);
  const termId=String(t.id),expectedStartedAt=t.startedAt,sessionId=t.sessionId||'';
  const temp=ext=>path.join(dir,termId+'.'+ext);
  const until=async(fn,label)=>{
    const end=Date.now()+4900;
    do{
      const v=await fn();if(v)return v;
      await new Promise(r=>setTimeout(r,35));
    }while(Date.now()<end);
    a.fail(label);
  };
  const history=async()=>(
    await api(null,200,{id:sessionId,termId},{},'transcript/direct-calls')).directCalls;
  const queue=()=>api(null,200,{term:termId,expectedStartedAt},{},'term/chat-queue');
  const received=()=>fs.existsSync(temp('received'))?fs.readFileSync(temp('received'),'utf8').trim().split('\n').map(s=>JSON.parse(s)):[];
  await until(()=>fs.existsSync(temp('fixture')),'Synthetic CLI did not start');
  try{
    await f({termId,expectedStartedAt,sessionId,until,queue,history,received});
  }finally{fs.writeFileSync(temp('end'),'')}
};
