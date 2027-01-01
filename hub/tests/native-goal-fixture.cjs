'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
module.exports=async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'native-goal-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx'});
  const {id,cli}=require('../../scripts/native-history-data.cjs')(cwd,true);
  const h=await require('../../scripts/native-server-fixture.cjs')(cwd,key,null,null,true);
  t.after(async()=>{
    await h.stop(true);
    fs.rmSync(cwd,{recursive:true,force:true});
  });
  const sessionId=id(1);
  const set=async enabled=>{
    const res=await h.api('chat-progress',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({sessionId,enabled})});
    assert.equal(res.status,200);
  };
  await set(true);
  const read=async()=>{
    const res=await h.api('chat-progress?sessionId='+sessionId);
    assert.equal(res.status,200);
    return res.json();
  };
  let time=Date.now();
  const emit=(payload,at=time+=1000)=>{
    const type=/^(message|.*_call(?:_output)?)$/.test(payload.type)?'response_item':'event_msg';
    fs.appendFileSync(cli,JSON.stringify({type,timestamp:new Date(at).toISOString(),payload})+'\n');
  };
  const say=text=>emit({type:'message',role:'user',content:[{type:'input_text',text}]});
  function turn(turn_id){
    emit({type:'task_started',turn_id});
    say('<codex_internal_context source="goal">continue</codex_internal_context>');
  }
  const goal=(status,objective)=>emit({type:'thread_goal_updated',goal:{status,objective}});
  return {emit,say,goal,turn,read,set,row:async()=> (await read()).recent[0]};
};
