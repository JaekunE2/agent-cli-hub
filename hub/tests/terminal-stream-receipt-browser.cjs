'use strict';
const a=require('node:assert/strict'),receipts=require('./terminal-receipt-fixture.cjs');
require('./terminal-phase-fixture.cjs')('codex',async({open,term,read,until})=>{
  const p=await open(390),posts=[],checks=[],writes=[];
  let failed;
  await receipts(p,['/api/term/stream'],async(body,path,method,native)=>{
    if(method==='GET'){
      checks.push(body);
      if(body.inputId===failed)return {status:409,payload:{ok:false,code:'INPUT_FAILED'}};
      return native();
    }
    posts.push(body.inputId);
    const data=body.data;
    if(data==='missing')return {status:503};
    writes.push(data);
    if(data==='failed'){failed=body.inputId;return {fault:'stall'}}
    const reply=await native();
    if(data==='stall')return {fault:'stall'};
    if(data==='wrong')return {payload:{ok:true,inputId:'wrong'}};
    if(data==='empty')return {payload:{}};
    if(data==='lost')return {status:503};
    return reply;
  });
  let expected='';
  for(const data of ['ok','lost','wrong','empty','stall','failed','missing']){
    const result=await p.evaluate(async body=>{
      state.features.streamReceipts=true;
      try{
        const reply=await api('/api/term/stream',{method:'POST',body,
          signal:AbortSignal.timeout(4500),requireOk:true});
        return reply.inputId;
      }catch(e){return e.code}
    },{id:term.id,expectedStartedAt:term.startedAt,data});
    a.equal(posts.length,1,data);
    const id=posts.pop();
    a.match(id,/^[a-f0-9]{32}$/);
    a.equal(result,data==='missing'?'DELIVERY_UNKNOWN':data==='failed'?'INPUT_FAILED':id);
    a.equal(checks.length,data==='ok'?0:data==='missing'?2:1);
    for(const check of checks.splice(0))a.deepEqual(check,{id:term.id,expectedStartedAt:String(term.startedAt),inputId:id});
    a.deepEqual(writes.splice(0),data==='missing'?[]:[data]);
    if(!['missing','failed'].includes(data))expected+=data;
    await until(()=>read('keys').length>=expected.length);
    a.equal(read('keys'),expected);
  }
  console.log('PASS exact Rust stream receipts, no raw key replay or plaintext lookup');
}).catch(e=>{console.error(e);process.exitCode=1});
