'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http');
const {execFile}=require('node:child_process');
const run=require('node:util').promisify(execFile);

test('ccd sends to a new CLI without opening the terminal or reporting queued as sent',async t=>{
  const calls=[];
  const screen=[];
  const states=[];
  const server=http.createServer(async(req,res)=>{
    const reply=data=>res.end(JSON.stringify(data));
    if(req.url==='/api/overview')return reply({live:[],consoles:[],terms:[
      {id:'7',agent:'claude',exited:null},
      {id:'9',agent:'codex',startedAt:123,...states.shift(),exited:null},
      {id:'10',agent:'claude',startedAt:234,exited:null}
    ]});
    if(req.url.startsWith('/api/term/read?'))return reply({ok:true,lines:screen});
    if(req.url!=='/api/term/send')return reply({ok:false,error:'unexpected route'});
    let s='';
    for await(const chunk of req)s+=chunk;
    const input=JSON.parse(s);
    calls.push(input);
    reply({ok:true,queued:input.queueIfBusy});
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await require('node:events').once(server,'listening');
  const invoke=(...args)=>run(process.execPath,[require.resolve('../ccd'),...args],{
    timeout:15000,windowsHide:true,env:{...process.env,CCD_TOKEN:'fixture',CCD_BASE:'',CCD_PORT:'',
      CLAUDE_PID:'',ACH_TERM_ID:'7',ACH_HOOK_PORT:String(server.address().port)}
  });
  const send=(id,...args)=>invoke('send','t:'+id,'message',...args);
  const result=await send(9);
  assert.match(result.stdout,/queued for/);
  assert.doesNotMatch(result.stdout,/sent to/);
  assert.equal(calls[0].waitForReady,true);
  assert.equal(calls[0].expectedStartedAt,123);
  assert.match(calls[0].deliveryId,/^[a-f0-9-]{36}$/);
  assert.match((await send(10)).stdout,/sent to/);
  assert.equal(calls[1].waitForReady,true);
  assert.equal(calls[1].queueIfBusy,undefined);
  await send(9,'--no-enter');
  assert.equal(calls[2].submit,false);
  assert.equal(calls[2].waitForReady,undefined);
  await assert.rejects(send(7));
  assert.equal(calls.length,3);
});
