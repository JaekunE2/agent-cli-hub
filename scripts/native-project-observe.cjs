'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,h,key,q,id,sid,wait,board,post,work})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const root=path.join(dir,'.codex','sessions');
  const chat=fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('-'+sid+'.jsonl'));
  a.ok(chat);
  const add=(role,text,phase)=>fs.appendFileSync(path.join(root,chat),JSON.stringify({
    type:'response_item',timestamp:new Date().toISOString(),payload:{type:'message',role,phase,
      content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n');
  const meta=async extra=>{
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',
      headers:{'x-token':key},body:JSON.stringify({id,meta:{
        status:'idle',needsInput:false,turnActive:false,turnEndedAt:Date.now(),...extra}})});
    a.equal(r.status,200);
  };
  add('assistant','checking...','commentary');
  await meta();
  await new Promise(r=>setTimeout(r,550));
  a.equal((await board()).tasks[0].stage,'doing');
  const late=process.argv.includes('--delayed-answer');
  if(late)await new Promise(r=>setTimeout(r,1700));
  add('assistant','HUB_NEEDS_INPUT: 확인이 필요합니다.','final_answer');
  if(!late)await meta();
  await wait(async()=>(await board()).tasks[0].reviewStatus==='awaiting-input');
  if(process.argv.includes('--capacity-check'))
    return require('./native-project-capacity.cjs')({h,key,q,id,sid,wait,board,post,work});
  add('user','승인한 대상만 진행');
  await meta({lastInputAt:Date.now(),status:'busy',turnActive:true});
  await wait(async()=>(await board()).tasks[0].reviewStatus==='');
  add('assistant','final result '+key,'final_answer');
  await meta();
  await wait(async()=>(await board()).tasks[0].stage==='review');
  const phases=(await board()).tasks[0].timeline.map(r=>r.phase);
  a.deepEqual(phases.slice(-5),['received','awaiting-input','writing','received','review-queued']);
  const v=await (await h.api('projects/task-result?projectId='+q.id+'&taskId=a')).json();
  a.equal(v.responseReceived,true);
  a.match(v.output,/final result/);
  a.ok(!v.output.includes(key));
  const done=await board();
  await meta();
  await new Promise(r=>setTimeout(r,450));
  a.equal((await board()).revision,done.revision);
  a.deepEqual(done.termIds,[id]);
  console.log('PASS CLI final event, waiting question, resume, redaction and no repeated write');
};
