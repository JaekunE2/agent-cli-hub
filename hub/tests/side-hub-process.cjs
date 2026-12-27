'use strict';
const {fork}=require('node:child_process');
const path=require('node:path');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const {fixture,wait,port}=require('./side-hub-fixture.cjs');

if(require.main===module){
  const entry=process.argv[2];
  assert.ok(['server.js','ptyhost.js'].includes(entry));
  assert.ok(+process.env.CCD_PORT>10240 && +process.env.CCD_PTY_PORT>10240);
  assert.equal(process.cwd(),path.join(process.env.USERPROFILE,'hub'));
  const file=path.resolve(entry);
  process.send({pid:process.pid,ppid:process.ppid,file,exe:process.execPath});
  if(entry==='server.js')process.on('disconnect',()=>process.exit(0));
  require(file);
}

module.exports=async function setup({testGap=false}={}){
  const f=fixture();
  if(testGap)require('node:fs').appendFileSync(path.join(f.cwd,'ptyhost.js'),
    "\nprocess.on('message',m=>{if(m==='gap'){for(const ws of subscribers)ws.terminate();process.send('gap');}});\n");
  const hub=await port(),pty=await port();
  assert.notEqual(hub,pty);
  Object.assign(f.env,{CCD_PORT:String(hub),CCD_PTY_PORT:String(pty)});
  async function start(entry){
    const child=fork(__filename,[entry],{cwd:f.cwd,env:f.env,windowsHide:true,silent:true,execArgv:[]});
    child.stdout.resume();
    child.stderr.on('data',b=>{
      for(const line of String(b).split('\n'))if(/Error:|Cannot find module/.test(line))console.error(line.replace(/\?t=.*/,'').slice(0,160));
    });
    const [info]=await once(child,'message',{signal:AbortSignal.timeout(5000)});
    assert.deepEqual(info,{pid:child.pid,ppid:process.pid,file:path.join(f.cwd,entry),exe:process.execPath});
    return child;
  }
  const api=(route,body)=>f.call(hub,'/api/'+route,body);
  const host=(route='/info',body)=>f.call(pty,route,body);
  const p=await start('ptyhost.js');
  await wait(async()=> (await host().catch(()=>null))?.pid===p.pid);
  let s;
  const stop=async()=>{
    if(!s?.connected)return;
    const done=once(s,'exit');
    s.disconnect();
    await done;
  };
  return {...f,api,host,url:'http://127.0.0.1:'+hub,stop,async interruptTestStream(){
    assert.ok(testGap);
    const ack=once(p,'message',{signal:AbortSignal.timeout(3000)});
    p.send('gap');
    assert.equal((await ack)[0],'gap');
  },async boot(){
    s=await start('server.js');
    return wait(async()=>{
      const o=await api('overview').catch(()=>null);
      if(o?.services?.ptyHost?.pid===p.pid)return o;
    });
  },async close(){
    await stop();
    const done=once(p,'exit');
    const out=await host('/shutdown-if-idle',{expectedPid:p.pid});
    assert.ok(out.ok,'test PTY has live sessions');
    await done;
  }};
};
