'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pause=require('node:timers/promises').setTimeout;
module.exports=({dir,sessionId,send,run})=>{
  const file=path.join(dir,'.codex','sessions','rollout-'+sessionId+'.jsonl');
  const event=(type,payload)=>fs.appendFileSync(file,JSON.stringify({type,payload,timestamp:new Date().toISOString()})+'\n');
  const count=(used,limit=10000)=>event('event_msg',{type:'token_count',info:{
    model_context_window:limit,last_token_usage:{total_tokens:used},total_token_usage:{total_tokens:50000}}});
  const message=(role,text)=>event('response_item',{type:'message',role,
    phase:role==='assistant'?'final_answer':undefined,
    content:[{type:role==='user'?'input_text':'output_text',text}]});
  const current=async()=>(await run('auto',{sessionId})).context;
  const wait=async(state,crossings,used)=>{
    let v;
    for(let i=0;i<100;i++){
      v=await current();
      if(v?.state===state&&v.crossings===crossings&&v.used===used)return v;
      await pause(60);
    }
    a.fail('Expected '+state+' / '+crossings+' / '+used+' but received '+JSON.stringify(v));
  };
  let seq=0;
  const sync=async(used,state,crossings,limit)=>{
    count(used,limit);
    await send('측정 상태 검토 '+(++seq));
    return wait(state,crossings,limit===0?null:used);
  };
  const marker=()=>{
    const folder=path.join(dir,'.agent-cli-hub','Project Memory');
    const root=path.join(folder,fs.readdirSync(folder).find(s=>s.startsWith('demo-')));
    const name=fs.readdirSync(root).find(s=>s.startsWith('.context-'));
    return fs.readFileSync(path.join(root,name),'utf8');
  };
  return {message,event,count,current,wait,sync,marker};
};
