'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({get,h,key,cli,id})=>{
  const sessionId=id(1);
  const res=await h.api('chat-progress',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({sessionId,enabled:true})});
  a.equal(res.status,200);
  const read=async()=>(await get('chat-progress?sessionId='+sessionId)).recent[0];
  let at=Date.now()-1e5;
  function emit(payload,type='event_msg'){
    fs.appendFileSync(cli,JSON.stringify({type,timestamp:new Date(at+=50).toISOString(),payload})+'\n');
  }
  for(const n of [0,1]){
    const turn_id='t'+n,tag=String(n+1).repeat(24);
    const msg=(role,text)=>emit({type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]},'response_item');
    emit({type:'task_started',turn_id});
    msg('user','Test [Hub SMART '+tag+']');
    emit({type:'token_count',turn_id,info:{last_token_usage:{total_tokens:64},model_context_window:128}});
    for(let i=0;i<=n;i++){
      const call_id='call'+i;
      emit({type:'function_call',name:'exec_command',call_id,arguments:JSON.stringify({cmd:'node --test private.js'})},'response_item');
      const v=await read();
      a.equal(v.activity.testing,1);
      a.equal(v.activity.contextPct,50);
      emit({type:'exec_command_begin',call_id});
      emit({type:'exec_command_end',call_id,exit_code:i?0:1,output:'# pass 3\n# fail '+(i?0:1)+'\n# duration_ms 12'});
    }
    msg('assistant','[[HUB_PROGRESS|'+tag+'|100|[Summary] 완료]]\n최종 답변');
    emit({type:'task_complete',turn_id});
    const result=await read();
    a.equal(result.status,n?'done':'unverified');
    a.equal(result.activity.checks.length,n+1);
    a.equal(result.activity.checks[0].durationMs,12);
    a.equal(result.activity.checks[0].waitMs,50);
    a.equal(result.activity.checks[0].runMs,50);
    a.doesNotMatch(JSON.stringify(result),/private\.js|checkKey|--test/);
  }
  console.log('PASS SMART actual work, context, failed checks, corrected retry and safe timings');
};
