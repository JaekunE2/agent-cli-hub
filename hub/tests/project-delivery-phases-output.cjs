'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=async({a,h,headers,dir,card,id,board,api,wait,delay,capture,target})=>{
  const sessions=dir+'/.codex/sessions';
  const logs=fs.readdirSync(sessions,{recursive:true}).filter(f=>f.endsWith('.jsonl'));
  const log=logs.find(f=>f.endsWith('-'+card.lastSessionId+'.jsonl'));
  const other=logs.find(f=>f!==log&&fs.readFileSync(path.join(sessions,f),'utf8').includes('wrong input'));
  a.ok(log&&other);
  const answer=(text,at,phase='final_answer',file=log)=>fs.appendFileSync(path.join(sessions,file),JSON.stringify({
    type:'response_item',timestamp:new Date(at).toISOString(),
    payload:{type:'message',role:'assistant',phase,content:[{type:'output_text',text}]}
  })+'\n');
  const idle=async()=>{
    const meta={turnEndedAt:Date.now()+1,turnActive:false,status:'idle',needsInput:false};
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',headers,body:JSON.stringify({id,meta})});
    a.equal(r.status,200);
  };
  const result=()=>api('projects/task-result?projectId=demo&taskId=next');
  answer('Old result',card.lastRun.startedAt-1);
  answer('Unrelated result',Date.now(),'final_answer',other);
  answer('Still working',Date.now(),'commentary');
  await idle();
  await delay(750);
  const waiting=await board();
  capture(waiting);
  a.equal(target(waiting).stage,'doing');
  a.equal((await result()).responseReceived,false);
  const now=Date.now();
  answer('Current result',now);
  await idle();
  await wait(async()=>target(await board()).stage==='done','result and review');
  const done=await board(),task=target(done);
  capture(done);
  a.equal(task.reviewStatus,'approved');
  a.equal(task.lastSessionId,card.lastSessionId);
  a.equal(task.lastRun.endedAt,now);
  const response=await result();
  a.equal(response.responseReceived,true);
  a.equal(response.output,'Current result');
  a.doesNotMatch(JSON.stringify([response,done]),/Old result|Unrelated result|Still working/);
  for(const taskId of ['one','two','manual']){
    const other=await api('projects/task-result?projectId=demo&taskId='+taskId);
    a.equal(other.responseReceived,false);
    a.equal(other.output,'');
  }
  await idle();
  await delay(550);
  return done;
};
