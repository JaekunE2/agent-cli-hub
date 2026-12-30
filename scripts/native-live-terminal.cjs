'use strict';
const assert=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
module.exports=async function fixture({id,api},key,cwd){
  const termId='native-restart';
  const pty=async(route,body)=>{
    const response=await fetch('http://127.0.0.1:'+id.ptyPort+route,{
      headers:{'x-token':key},...(body&&{method:'POST',body:JSON.stringify(body)})});
    assert.equal(response.status,200);
    return response.json();
  };
  const code="console.log('before');process.stdin.once('data',v=>{console.log('after:'+v);process.exit(0)});setTimeout(()=>process.exit(2),30000)";
  const term=await pty('/spawn',{id:termId,cmd:process.execPath,args:['-e',code],cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    meta:{title:'연결 검증',queuedChat:[{text:'private'}]}});
  const buf=async()=> (await pty('/buf?id='+termId)).buf;
  for(let n=0;n<80&&!(await buf()).includes('before');n++)await wait(50);
  assert((await buf()).includes('before'));
  const check=async api=>{
    const overview=await (await api('overview')).json();
    const active=overview.terms.find(t=>t.id===termId);
    assert.equal(active.pid,term.pid);
    assert.equal(active.title,'연결 검증');
    assert.equal(active.queuedChatCount,1);
    assert(!JSON.stringify(active).includes('private'));
  };
  await check(api);
  const read=(api,revision)=>api('overview?rows='+revision).then(r=>r.json());
  const initial=await read(api,'new');
  const fields=['terms','consoles','live','activeApiChats'];
  const fingerprint=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('base64url').slice(0,22);
  const keys=Object.fromEntries(fields.map(k=>[k,initial[k].map(fingerprint)]));
  assert.equal(fingerprint(['overview',keys]),initial.rowRevision);
  const same=await read(api,initial.rowRevision);
  assert.deepEqual(same.terms,[0]);
  assert.equal(same.rowBase,initial.rowRevision);
  assert.ok(JSON.stringify(same).length<JSON.stringify(initial).length);
  const large='private replacement'.repeat(12000);
  await pty('/meta',{id:termId,meta:{queuedChat:[{text:large}]}});
  const raw=await pty('/info'),small=await pty('/info?display=1');
  assert.equal(raw.terms[0].meta.queuedChat[0].text.length,large.length);
  assert.equal(small.display,true);
  assert.equal(small.terms[0].queuedChatCount,1);
  assert(!small.terms[0].meta&&!JSON.stringify(small).includes('private'));
  const size=v=>Buffer.byteLength(JSON.stringify(v));
  assert(size(small)<2048);
  console.log('PTY overview fixture bytes',size(raw),size(small));
  assert.deepEqual((await read(api,initial.rowRevision)).terms,[0]);
  await pty('/meta',{id:termId,meta:{model:'new model'}});
  const changed=await read(api,initial.rowRevision);
  assert.equal(changed.terms[0].model,'new model');
  assert.ok(!JSON.stringify(changed).includes('private'));
  return async api=>{
    await check(api);
    const cold=await read(api,changed.rowRevision);
    assert.equal(cold.rowBase,undefined);
    assert.deepEqual(cold.terms,changed.terms);
    console.log('PASS cold and warm overview, private metadata and restart fallback');
    assert((await pty('/write',{id:termId,data:'still-live\r'})).ok);
    for(let n=0;n<80;n++){
      if((await pty('/info')).terms.find(t=>t.id===termId).exited!==null)break;
      await wait(50);
    }
    const text=await buf();
    assert(text.includes('before')&&text.includes('after:still-live'));
    assert.equal((await pty('/info')).terms.find(t=>t.id===termId).exited,0);
    console.log('Live child and scrollback survived server restart');
  };
};
