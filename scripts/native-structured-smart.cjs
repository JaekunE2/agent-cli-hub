'use strict';
const a=require('node:assert/strict');
module.exports=async({api,create,state,wait,dir})=>{
  const {id}=await api(create,201);
  const smart=flag=>api(flag===undefined?null:{sessionId:id,enabled:flag},200,{sessionId:id},{},'chat-progress');
  const recent=async(channel,percent)=>{
    for(let i=0;i<60;i++){
      const v=await smart(),r=v.recent[0];
      if(r?.channel===channel&&r.percent===percent){
        a.equal(r.requestId,v.currentId);
        a.equal(r.status,percent===100?'done':'running');
        return r;
      }
      await new Promise(r=>setTimeout(r,25));
    }
    a.fail('missing '+channel+' SMART progress '+percent);
  };
  a.equal((await smart(true)).enabled,true);
  const fs=require('node:fs');
  const hash=require('node:crypto').createHash('sha256').update(id).digest('hex');
  const file=dir+'/data/chat-progress/'+hash+'.json';
  const before=JSON.parse(fs.readFileSync(file,'utf8'));
  const orphan={requestId:'0'.repeat(24),status:'running',channel:'direct',startedAt:1,history:[],candidate:'lost'};
  fs.writeFileSync(file,JSON.stringify({...before,recent:[orphan],currentId:orphan.requestId}));
  const old=await smart();
  a.equal(old.recent[0].status,'stopped');
  a.equal(old.recent[0].confirming,undefined);
  a.equal((await smart()).storeUpdatedAt,old.storeUpdatedAt);
  const text='SMART fixture';
  await api({id,action:'send',revision:0,text},202);
  const live=await wait(id,v=>v.partial==='시작\n');
  a.equal(live.messages.at(-1).text,text);
  const first=await recent('structured',43);
  state.release();
  const done=await wait(id,v=>v.status==='done');
  a.equal(done.messages.at(-1).text,'시작\n완료');
  a.doesNotMatch(JSON.stringify(done),/HUB_PROGRESS|Hub SMART/);
  const final=await recent('structured',100);
  a.equal(final.requestId,first.requestId);
  a.deepEqual(final.history.map(v=>v.percent),[43,100]);
  const ask={sessionId:id,agent:'local',account:'fixture',model:'demo',callId:'dc-smart',
    question:'SMART direct'};
  const direct=await api(ask,200,{},{},'transcript/sidechat');
  a.equal(direct.reply,'시작\n완료');
  a.equal(direct.question,ask.question);
  a.notEqual((await recent('direct',100)).requestId,first.requestId);
  a.equal((await smart(false)).enabled,false);
  await api({id,action:'send',revision:2,text:'ordinary'},202);
  await wait(id,v=>v.status==='done'&&v.revision===4);
  a.doesNotMatch(JSON.stringify(state.calls.at(-1)),/HUB_PROGRESS|Hub SMART/);
};
