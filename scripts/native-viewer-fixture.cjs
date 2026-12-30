'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events'),wait=require('node:timers/promises').setTimeout;
const assert=require('node:assert/strict'),WS=require('../hub/node_modules/ws');
module.exports=async test=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'viewer-test-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx',mode:0o600});
  const server=await require('./native-server-fixture.cjs')(cwd,key);
  const sockets=[];
  const api=async(route,body)=>{
    const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+route,{
      headers:{'x-token':key},...(body&&{method:'POST',body:JSON.stringify(body)})});
    assert.equal(r.status,200);
    return r.json();
  };
  async function until(fn){
    for(let n=0;n<150;n++){if(await fn())return;await wait(20)}
    throw Error('Timeout '+fn);
  }
  async function open(term,extra={}){
    const q=new URLSearchParams({id:term.id,start:term.startedAt,...extra});
    const ws=new WS('ws://127.0.0.1:'+server.port+'/ws/term?'+q,{headers:{'x-token':key}});
    sockets.push(ws);
    const frames=[];
    ws.on('message',data=>frames.push(JSON.parse(data)));
    const closed=once(ws,'close');
    await once(ws,'open');
    return {frames,closed,send:msg=>ws.send(JSON.stringify(msg)),
      text:()=>frames.filter(f=>f.type==='data').map(f=>f.data).join('')};
  }
  try{await test({cwd,api,until,open,wait,hub:server.api,post:(route,body)=>server.api(route,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)})})}
  finally{
    for(const ws of sockets)ws.close();
    for(let i=0;i<160;i++){
      if((await api('/info')).terms.every(t=>t.exited!==null))break;
      await wait(100);
    }
    await server.stop(true);
    const actual=fs.realpathSync.native(cwd);
    assert.equal(actual,path.resolve(cwd));
    assert.equal(path.dirname(actual),fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(actual),/^viewer-test-[\w-]+$/);
    fs.rmSync(actual,{recursive:true,force:true,maxRetries:3});
  }
};
