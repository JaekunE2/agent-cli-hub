'use strict';
const a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({work,sid,h,key,post,pty,terms,wait})=>{
  const id='72',meta={agent:'codex',sessionId:sid,status:'idle',cwd:work};
  const command="process.stdin.on('data',v=>{if(v.toString().includes('leave'))process.exit(0)});console.log('READY');setTimeout(()=>process.exit(3),6500)";
  const spawn=()=>pty('spawn',{id,cmd:process.execPath,cwd:work,args:['-e',command],
    env:{SystemRoot:process.env.SystemRoot},meta});
  const target=await spawn();
  const path='term/send-trace?id='+id;
  const read=async(suffix='',status=200)=>{
    const r=await h.api(path+suffix);a.equal(r.status,status);return r.json();
  };
  const scope={id,expectedSessionId:sid,expectedStartedAt:target.startedAt};
  const finish=async()=>{
    await pty('write',{id,data:'leave\r'});
    await wait(async()=> (await terms()).find(t=>t.id===id)?.exited===0);
    await pty('forget',{id});
  };
  await wait(async()=> (await pty('buf?id='+id)).buf.includes('READY'));
  a.deepEqual((await read()).rows,[]);
  await post('send',{...scope,keys:['invalid-test']},409);
  await post('send',{...scope,text:'unrecorded-sample',submit:false});
  await post('send',{...scope,keys:['up','enter']});
  const {rows}=await read('&expectedSessionId='+sid);
  a.deepEqual(rows.map(r=>r.kind),['keys','message','keys']);
  a.deepEqual(rows[0].steps.map(s=>s.step),['received','terminal-found','workspace-ok','pty-write','accepted']);
  a.equal(rows[2].steps.at(-1).step,'blocked');
  a.equal(typeof rows[0].outputObserved,'boolean');
  a.doesNotMatch(JSON.stringify(rows),/invalid-test|unrecorded-sample|sessionId|startedAt/);
  a.ok(!JSON.stringify(rows).includes(key)&&!JSON.stringify(rows).includes(sid));
  a.equal((await read('&expectedStartedAt=1',409)).code,'TERMINAL_CHANGED');
  const replacement=randomUUID();
  await pty('meta',{id,meta:{sessionId:replacement}});
  a.deepEqual((await read()).rows,[]);
  a.equal((await read('&expectedSessionId='+sid,409)).code,'SESSION_CHANGED');
  await finish();
  await spawn();
  a.deepEqual((await read()).rows,[]);
  await finish();
  console.log('Native terminal delivery trace scoped by PTY generation and session');
};
