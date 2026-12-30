'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({chat,cwd,pty,until})=>{
  const term=(await pty('/info')).terms[0];
  const b={id:term.id,text:'mock chat',submit:true,expectedStartedAt:term.startedAt,
    expectedSessionId:term.meta.sessionId,deliveryId:require('node:crypto').randomUUID(),queueIfBusy:true};
  await pty('/meta',{meta:{status:'busy'}});
  const row=await (await chat(b)).json();
  a.ok(row.queued);
  // Simulate a lost acknowledgement after the PTY accepted the queue entry.
  const sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
  const file=cwd+'/data/terminal-receipts/'+sha(b.deliveryId)+'.json';
  const {hash}=JSON.parse(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(file,JSON.stringify({hash}));
  return async check=>{
    const list='/api/term/chat-queue?term=live&expectedSessionId=sample&expectedStartedAt='+term.startedAt;
    const send='/api/term/send',receipt='/api/term/delivery';
    const flags=async role=>(await check(role,'GET','/api/overview',200)).features;
    a.equal((await flags('readonly')).deliveryReceipts,false);
    a.equal((await flags('full')).deliveryLookup,true);
    await check('readonly','GET',list,403);
    for(const path of [send,receipt,'/api/term/chat-queue'])await check('readonly','POST',path,403,b);
    const q=await check('full','GET',list,200);
    a.equal(q.items[0].id,row.queueId);
    a.equal(q.items[0].text,b.text);
    a.equal((await check('full','POST',receipt,200,b)).replayed,true);
    a.equal(JSON.parse(fs.readFileSync(file,'utf8')).result.queueId,row.queueId);
    a.equal((await check('full','POST',send,200,b)).queueId,row.queueId);
    await pty('/meta',{meta:{status:'idle',turnEndedAt:Date.now()}});
    const count=()=>fs.existsSync(cwd+'/input-count')?fs.readFileSync(cwd+'/input-count','utf8').length:0;
    await until(()=>count()===1);
    a.equal((await check('full','GET',list,200)).items.length,0);
    const next={...b,deliveryId:require('node:crypto').randomUUID(),immediate:true};
    a.equal((await check('full','POST',send,200,next)).ok,true);
    a.equal((await check('full','POST',send,200,next)).replayed,true);
    await until(()=>count()===2);
    const start='/api/term/new',lookup='/api/term/launch?poll=1';
    for(const path of [start,lookup])await check('readonly','POST',path,403,{kind:'codex'});
    await check('full','POST',start,403,{kind:'cmd'});
    const {randomUUID}=require('node:crypto');
    const resume={kind:'codex',resume:randomUUID(),launchId:randomUUID()};
    await pty('/meta',{meta:{sessionId:resume.resume}});
    for(const path of [start,lookup]){
      const live=await check('full','POST',path,200,resume);
      a.equal(live.id,term.id);a.equal(live.existing,true);
      for(const k of ['cwd','pid','account','env','meta'])a.ok(!(k in live));
    }
    await require('./native-approval-relay.cjs')({cwd,pty,check,until});
    console.log('PASS relay launch permissions and resume without duplicate PTY');
    console.log('PASS preserved PTY and queue across Hub restart, full relay chat, viewer denial and exactly two inputs');
  };
};
