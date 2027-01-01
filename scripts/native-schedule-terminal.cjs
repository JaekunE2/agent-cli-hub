'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const start=require('./native-server-fixture.cjs'),wait=require('node:timers/promises').setTimeout;
module.exports=async(test,{seed,skipLive=false}={})=>{
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sched-live-'));
  const key=require('node:crypto').randomUUID(),id='live';
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx'});
  if(seed)seed(cwd);
  let server=await start(cwd,key,undefined,undefined,true);
  const host=server.id;
  const pty=async(route,body)=>{
    const r=await fetch('http://127.0.0.1:'+host.ptyPort+route,{headers:{'x-token':key},
      ...(body?{method:'POST',body:JSON.stringify({id,...body})}:{})});
    assert.equal(r.status,200);
    return r.json();
  };
  const post=(route,body,method='POST')=>server.api('schedules'+route,{method,
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
  const until=async fn=>{
    for(let i=0;i<180;i++){if(await fn())return;await wait(45)}
    throw Error('Fixture timeout '+fn);
  };
  const buf=async()=> (await pty('/buf?id=live')).buf;
  const restart=async seed=>{
    await server.stop(false);
    if(seed)seed();
    server=await start(cwd,key,host,undefined,true);
    assert.equal(server.id.ptyPid,host.ptyPid);
  };
  // Repeated server restarts can outlive 50s. Only expire an abandoned test terminal.
  const live=path.join(cwd,'.fixture-live');
  let pulse;
  const code="process.stdin.setRawMode(true);let text='';process.stdin.on('data',b=>{text+=b;if(text.includes('END-TEST'))process.exit(0);if(text.includes('\\x1b[201~')){require('node:fs').appendFileSync('input-count','1'.repeat(text.split('\\x1b[201~').length-1));console.log('received');if(text.includes('Task: Login]')&&text.includes('verify-card')&&text.includes('context-fixture')&&text.includes('reference-check'))console.log('context-ok');text=''}});console.log('ready');setInterval(()=>{if(Date.now()-require('node:fs').statSync('.fixture-live').mtimeMs>50000)process.exit(4)},5000)";
  try{
    if(skipLive)return await test({cwd,pty,until});
    fs.writeFileSync(live,'',{flag:'wx'});
    pulse=setInterval(()=>{const now=new Date();fs.utimesSync(live,now,now)},15000).unref();
    await pty('/spawn',{cmd:process.execPath,args:['-e',code],cwd,
      env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
      meta:{agent:'codex',sessionId:'sample',status:'idle',cwd}});
    await until(async()=> (await buf()).includes('ready'));
    const get=(route,relay=false)=>server.api('schedules'+route,{headers:{'x-token':key,
      ...(relay?{'x-hub-relay-internal':'1'}:{})}}).then(r=>r.json());
    const stream=(params,write=false,relay=false)=>server.api('term/stream'+(write?'':'?'+new URLSearchParams(params)),{
      headers:{'x-token':key,'content-type':'application/json',...(relay?{'x-hub-relay-internal':'1'}:{})},
      ...(write?{method:'POST',body:JSON.stringify(params)}:{})});
    const chat=body=>server.api('term/send',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
    const preview=body=>server.api('preview',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
    await test({post,get,stream,chat,preview,port:server.port,patch:(route,body)=>post(route,body,'PATCH'),pty,buf,restart,until,cwd});
  }finally{
    clearInterval(pulse);
    const info=async()=> (await pty('/info')).terms.find(t=>t.id===id);
    if((await info())?.exited===null){
      await pty('/write',{data:'END-TEST'});
      await until(async()=> (await info()).exited!==null);
    }
    await server.stop(true);
    fs.rmSync(cwd,{recursive:true,force:true});
  }
};
