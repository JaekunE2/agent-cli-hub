'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({file,counts,line,show,turn})=>{
  const tid=randomUUID();
  const assistant=(phase,content)=>line('response_item',{type:'message',role:'assistant',phase,content});
  const complete=turn_id=>line('event_msg',{type:'task_complete',turn_id});
  fs.appendFileSync(file,line('event_msg',{type:'task_started',turn_id:tid})+
    line('turn_context',{turn_id:tid,model:'gpt-6.1-terra',effort:'medium'})+
    counts(999,true,turn)+counts(300,true,tid)+assistant('commentary','working')+
    assistant('final_answer','finished')+complete(turn));
  const pending=await show();
  a.ok(pending.messages.every(m=>!m.codexTurnId&&!m.codexUsage));
  fs.appendFileSync(file,complete(tid));
  const done=await show(),row=done.messages.at(-1);
  a.equal(row.text,'finished');
  a.equal(row.codexTurnId,tid);
  a.equal(row.codexUsage.length,1);
  const [cost]=row.codexUsage;
  a.equal(cost.model,'gpt-6.1-terra');
  a.equal(cost.uncached_input_tokens,90);
  a.equal(cost.total_tokens,120);
  a.equal(cost.account,null);
  a.ok(done.messages.slice(0,-1).every(m=>!m.codexTurnId&&!m.codexUsage));
  a.ok(done.usageRev.endsWith('1:null'));
  a.deepEqual((await show()).messages,done.messages);
  console.log('PASS native Codex final answer usage, stale turn isolation and replay');
};
