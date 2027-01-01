'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
module.exports=dir=>{
  const sid=randomUUID(),cwd=path.join(dir,'workspace'),home=path.join(dir,'.codex/sessions/2026/12/01');
  fs.mkdirSync(home,{recursive:true});
  fs.mkdirSync(cwd);
  const file=path.join(cwd,'result.json');
  const log=path.join(home,'rollout-test-'+sid+'.jsonl');
  const append=rows=>fs.appendFileSync(log,rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
  append([{type:'session_meta',payload:{source:'cli',id:sid,cwd}}]);
  const msg=(role,text)=>({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}});
  function generate(before,after,name='result.json',success=true){
    const turn_id=randomUUID();
    const event=(type,more={})=>({type:'event_msg',timestamp:new Date().toISOString(),
      payload:{type,turn_id,...more}});
    const started=event('task_started');
    fs.writeFileSync(file,after);
    const time=Math.floor(Date.now()/1000)-1;
    fs.utimesSync(file,time,time);
    started.timestamp=new Date(time*1000-100).toISOString();
    const unified_diff='@@ -1 +1 @@\n-'+before+'\n+'+after;
    const change=before===null?{type:'add',content:after}:{unified_diff};
    append([started,msg('user','결과 확인'),
      event('patch_apply_end',{success,call_id:randomUUID(),changes:{[name]:change}}),
      msg('assistant','[결과]('+require('node:url').pathToFileURL(file).href+')'),
      event('task_complete')]);
    return turn_id;
  }
  return {sid,file,generate,generation:generate(null,'[1]')};
};
