'use strict';
const fs=require('node:fs'), path=require('node:path');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const pkg=require('node:module').createRequire(path.resolve(process.argv[2]||'.',process.argv[2]?'payload/hub/server.js':'hub/server.js'));
const WS=pkg('ws');
const key=require('node:crypto').randomUUID();
const read=fs.readFileSync;
let server;
async function run(){
if(process.argv[2]||process.env.TEST_NATIVE_PTY){
  const exe=process.argv[2]?path.resolve(process.argv[2],'payload/runtime/ptyhost.exe'):path.resolve(process.env.TEST_NATIVE_PTY);
  server=await require('./test-native-pty.cjs')(exe,key);
}else{
process.env.CCD_PTY_PORT='0';
try {
  fs.readFileSync=function(file,...args) {
    if(file===path.join(path.dirname(pkg.resolve('./ptyhost')),'.token'))return key;
    return read(file,...args);
  };
  const host=pkg('./ptyhost');
  server=host.server||host;
} finally {
  fs.readFileSync=read;
}
}
  if(!server.port&&!server.listening)await once(server,'listening');
  const addr='127.0.0.1:'+(server.port||server.address().port);
  const headers={'x-token':key};
  const api=async (route,body)=>{
    const r=await fetch('http://'+addr+route,{headers,...(body&&{method:'POST',body:JSON.stringify(body)})});
    assert.equal(r.status,200,route);
    return r.json();
  };
  assert.equal((await fetch('http://'+addr+'/info')).status,401);
  const base='http://'+addr;
  assert.equal((await fetch(base+'/info',{headers:{...headers,origin:'https://example.invalid'}})).status,401);
  assert.equal((await fetch(base+'/write',{method:'POST',headers,body:'{'})).status,400);
  assert.equal((await fetch(base+'/info?t='+key)).status,200);
  const code="process.stdin.once('data',()=>{console.log('END');process.stdin.pause()});console.log('BEGIN');setTimeout(()=>process.exit(5),9000).unref()";
  const id='1';
  await api('/spawn',{id,cmd:process.execPath,args:['-e',code],cwd:process.cwd(),
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot}});
  for(let i=0;i<100;i++){
    if((await api('/buf?id=1')).buf.includes('BEGIN'))break;
    await new Promise(r=>setTimeout(r,40));
  }
  if(server.port && (await api('/info')).runtime==='rust'){
    const post=(url,data)=>fetch(base+url,{method:'POST',headers,body:JSON.stringify(data)});
    const info=await api('/info');
    assert.equal((await post('/shutdown-if-idle',{expectedPid:info.pid})).status,409);
    assert.equal((await post('/spawn',{id})).status,409);
    assert.equal((await post('/hibernate',{id,sessionId:'test',revision:-1})).status,409);
    await api('/meta',{id,meta:{title:'테스트'}});
    assert.equal((await api('/info')).terms[0].meta.title,'테스트');
  }
  const route='ws://'+addr+'/events?snapshot=1';
  const first=new WS(route,{headers});
  await once(first,'open');
  first.close();
  await once(first,'close');
  const ws=new WS(route+'&t='+key);
  try {
    const events=[];
    ws.on('message',raw=>events.push(JSON.parse(raw)));
    await once(ws,'open');
    for(let i=0;i<100&&events.length<2;i++)await new Promise(r=>setTimeout(r,10));
    await api('/resize',{id,cols:92,rows:33});
    await api('/write',{id,data:'test\r'});
    for(let i=0;i<200&&!events.some(e=>e.type==='exit');i++)await new Promise(r=>setTimeout(r,50));
    assert.ok(events[0].buf.includes('BEGIN'));
    assert.equal(events[1].type,'snapshot-ready');
    assert.equal(events.at(-1).code,0);
    assert.ok((await api('/buf?id=1')).buf.includes('END'));
    console.log('Authenticated PTY reconnect and exit passed');
  } finally {ws.close();}
  if((await api('/info')).runtime==='rust')await require('./check-native-hibernate.cjs')(api,base,headers);
}
run().finally(()=>server?.close());
