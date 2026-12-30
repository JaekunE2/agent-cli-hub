'use strict';
const assert=require('node:assert/strict');
const api=(url,send)=>{
  if(url.startsWith('/api/term/read?')){
    const p=new URL(url,'http://fixture').searchParams,id=p.get('id');
    if(id==='13')return send({id,startedAt:42,lines:['wrong generation']});
    return send({id,startedAt:25,sessionId:'new-session-'+id,status:'idle',needsInput:id==='12',
      lines:['','top  ','','','last ','']});
  }
  if(url==='/api/term/send')return send({ok:true,queued:true});
  if(url.startsWith('/api/search?'))return send({sessions:[],ready:true});
  if(url.startsWith('/api/transcript?'))return send({base:40,total:42,messages:[{role:'user',text:'a'},{role:'assistant',text:'b'}]});
  return false;
};
async function test({run,calls}){
  const record=async(...args)=>JSON.parse(await run([...args,'--json']));
  const last=()=>calls.at(-1);
  assert.equal((await record('ls')).selfTerm.id,'7');
  assert.deepEqual((await record('read','t:9','-n','2')).lines,['','last']);
  assert.match(last().url,/expectedStartedAt=25.*expectedSessionId=new%2Dsession%2D9/);
  assert.equal((await record('wait','t:9')).status,'idle');
  const start=calls.length;
  for(const argv of [['send','t:7','self'],['keys','t:7','enter'],['read','new-session'],
    ['send','t:12','no'],['send','t:13','stale'],['read','t:9','-n','0']])await assert.rejects(run(argv));
  assert(!calls.slice(start).some(c=>c.method==='POST'));
  const d=await record('send','t:9','안녕');
  assert.equal(d.queued,true);
  const {b}=last();
  assert.equal(b.waitForReady,true);assert.equal(b.queueIfBusy,true);
  assert.equal(b.expectedSessionId,'new-session-9');assert.equal(b.expectedStartedAt,25);
  assert.equal(b.deliveryId,d.deliveryId);assert.match(d.deliveryId,/^[\da-f-]{36}$/);
  await record('keys','t:9','up','enter');assert.deepEqual(last().b.keys,['up','enter']);
  await record('send','t:9','/model');assert.equal(last().b.queueIfBusy,undefined);
  await record('search','검색','--role','user');assert.match(last().url,/role=user/);
  const log=await record('log','t:9','-n','1');
  assert.equal(log.messages[0].i,41);assert.equal(log.sessionId,'new-session-9');
  console.log('PASS ccd terminal scope, state, queue and transcript');
}
module.exports={api,test};

