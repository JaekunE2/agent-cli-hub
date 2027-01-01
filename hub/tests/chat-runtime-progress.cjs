'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
// Write only Codex CLI input. Rust derives progress, history, task state and change notifications.
module.exports=({cli})=>{
  let last=Date.now()-1000;
  const emit=(payload,type='event_msg')=>{
    last=Math.max(last+1,Date.now());
    fs.appendFileSync(cli,JSON.stringify({timestamp:new Date(last).toISOString(),type,payload})+'\n');
  };
  function message(role,text,phase){
    emit({type:'message',role,phase,content:[{type:role==='user'?'input_text':'output_text',text}]},'response_item');
  }
  const start=()=>{
    const id=crypto.randomBytes(12).toString('hex');
    emit({type:'task_started',turn_id:id});
    message('user','요청 [Hub SMART '+id+']');
    return {
      report:(n,note)=>message('assistant','[[HUB_PROGRESS|'+id+'|'+n+'|'+note+']]','commentary'),
      fail:()=>emit({type:'error',turn_id:id,will_retry:false}),
      done:()=>{
        message('assistant','작업을 마쳤습니다.','final_answer');
        emit({type:'task_complete',turn_id:id});
      }
    };
  };
  return {start,message};
};
