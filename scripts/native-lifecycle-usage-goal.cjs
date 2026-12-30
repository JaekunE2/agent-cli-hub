'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const id=require('node:crypto').randomUUID();
const file=dir=>dir+'/.codex/sessions/rollout-'+id+'.jsonl';
exports.seed=dir=>fs.writeFileSync(file(dir),JSON.stringify({type:'session_meta',payload:{id,cwd:dir}})+'\n');

exports.run=async({h,key,dir,goal,line})=>{
  const start=await h.api('chat-progress',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({sessionId:id,enabled:true})});
  a.equal(start.status,200);
  const read=async()=> (await (await h.api('chat-progress?sessionId='+id)).json()).recent[0];
  const add=row=>fs.appendFileSync(file(dir),JSON.stringify(row)+'\n');
  let n=0;
  const turn=turn_id=>add(line('event_msg',{type:'task_started',turn_id},++n));
  const mark=()=>add(line('response_item',{type:'message',role:'user',
    content:'<codex_internal_context source="goal">Run</codex_internal_context>'},++n));
  const status=s=>goal('User set goal status: "'+s+'".',++n);
  const set=text=>add(goal('User set the goal: '+JSON.stringify(text),++n));
  add(line('response_item',{type:'message',role:'user',content:'start'},++n));
  set('outside');
  turn('a');mark();
  a.equal(await read(),undefined);
  set('first');mark();mark();
  a.equal((await read()).iteration,1);
  for(let i=2;i<=4;i++){
    add(status('paused'));
    a.equal((await read()).reason,'paused');
    const wrong=status('active');wrong.payload.turn_id='old';add(wrong);
    turn('round-'+i);mark();
    a.equal((await read()).reason,'paused');
    add(status('active'));mark();mark();
    const running=await read();
    a.equal(running.status,'running');a.equal(running.iteration,i);
    a.deepEqual(await read(),running);
  }
  add(line('event_msg',{type:'task_complete',turn_id:'round-4'},++n));
  add(status('paused'));
  a.equal((await read()).status,'unverified');
  turn('fresh');set('replacement');mark();
  a.equal((await read()).iteration,1);
  add(goal('User cleared the goal.',++n));turn('after-clear');mark();
  a.equal((await read()).status,'stopped');
  console.log('Native goal metadata, verified turns, repeated pause/resume, reset and stale events passed');
};
