'use strict';
const assert=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
module.exports=async(api,base,headers)=>{
  const id='2',sessionId='native-pty-fixture';
  const code="process.stdin.once('data',v=>process.exit(v.toString().trim()==='/exit'?0:4));console.log('READY');setTimeout(()=>process.exit(5),7000)";
  const term=await api('/spawn',{id,cmd:process.execPath,args:['-e',code],cwd:process.cwd(),
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot}});
  let before;
  for(let n=0;n<100;n++){
    before=await api('/buf?id=2');
    if(before.buf.includes('READY'))break;
    await wait(40);
  }
  assert.ok(before.buf.includes('READY'));
  const request={id,sessionId,revision:before.revision,pid:term.pid,startedAt:term.startedAt};
  assert.equal((await api('/hibernate',request)).ok,true);
  const attempt=await fetch(base+'/write',{method:'POST',headers,body:JSON.stringify({id,data:'unwanted'})});
  assert.equal(attempt.status,409);
  let result;
  for(let n=0;n<160;n++){
    result=(await api('/info')).terms.find(t=>t.id===id);
    if(result.exited!==null)break;
    await wait(50);
  }
  assert.equal(result.exited,0);
  assert.equal(result.meta.hibernation.sessionId,sessionId);
  assert.ok((await api('/forget',{id})).ok);
  assert(!(await api('/info')).terms.some(t=>t.id===id));
  console.log('Hibernation, concurrent input rejection and forget passed');
};
