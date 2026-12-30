'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,key,start,wait,h,board,state})=>{
  const {id}=await start('clarify');
  await wait(async()=>(await board()).tasks[3].reviewStatus==='awaiting-input');
  await start('cancel');
  await wait(()=>state.calls.length===2&&state.release);
  const post=async(body,status=202)=>{
    const r=await h.api('structured-chat',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({id,...body})});
    const v=await r.json();a.equal(r.status,status,v.error||r.status);return v;
  };
  const read=async()=> (await h.api('structured-chat?id='+id)).json();
  const body={action:'send',text:'never-dispatch-first',revision:2,deliveryId:'project-direct-answer-1'};
  await post({...body,secret:true},409);
  const first=await post(body);
  a.equal(first.prompt.queued,true);
  a.equal((await read()).prompt.id,first.prompt.id);
  a.equal((await post(body)).prompt.id,first.prompt.id);
  await post({...body,text:'reused id'},409);
  for(const blob of [JSON.stringify(first),fs.readFileSync(dir+'/data/projects.json','utf8'),
    fs.readFileSync(dir+'/data/structured-chat/'+id+'.json','utf8')])a.ok(!blob.includes(body.text));
  const cancel={action:'answer',promptId:first.prompt.id,value:'cancel'};
  a.ok(!(await post(cancel,200)).prompt);
  await post(cancel,409);
  const next={...body,text:'send this one',deliveryId:'project-direct-answer-2'};
  const second=await post(next);
  a.notEqual(first.prompt.id,second.prompt.id);
  await post(cancel,409);
  a.equal(state.calls.length,2);
  state.release();
  await wait(async()=>(await board()).tasks[3].stage==='review');
  await post(next);
  a.equal(state.calls.length,3);
  a.equal(state.calls.at(-1).messages.at(-1).content,next.text);
  a.ok(!JSON.stringify(state.calls).includes(body.text));
  a.equal((await board()).tasks[3].lastSessionId,id);
  a.ok(!(await read()).prompt);
  console.log('PASS same chat direct answers, slot wait, no persisted text, cancel, duplicate, release');
};
