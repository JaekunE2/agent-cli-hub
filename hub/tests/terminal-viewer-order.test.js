'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {writeInteractiveTerm}=require('../interactive-term-input');
const {createTermManager}=require('../term-manager');
const attach=require('../terminal-viewer');

test('typing through a slow folder check keeps Enter last and isolates viewers and PTYs',async t=>{
  const writes=[],failures=[],pending=[],start=Promise.withResolvers(),end=Promise.withResolvers();
  let delay=true,block=false;
  t.mock.method(globalThis,'fetch',async (url,req)=>{
    if(new URL(url).pathname==='/write'){
      const {id,data}=JSON.parse(req.body);
      writes.push([id,data]);
      if(block)return {json:async()=>({ok:false})};
    }
    return {json:async()=>({ok:true})};
  });
  const hub={baseDir:require('node:os').tmpdir(),port:7777,cleanModelEffort:()=>({}),stripAnsi:s=>s,
    workspaceExecution:{async guardTerm(){if(delay){delay=false;start.resolve();await end.promise}}}};
  Object.assign(hub,createTermManager(hub));
  hub.writeInteractiveTerm=(...args)=>{
    const job=writeInteractiveTerm(hub,...args);
    pending.push(job);
    return job;
  };
  const view=term=>{
    const ws=new EventEmitter();
    ws.send=()=>{};
    attach(hub,term,ws,new URL('http://localhost/'),{relay:true,inputError:e=>failures.push(e)});
    return data=>ws.emit('message',JSON.stringify({type:'input',data}));
  };
  const one=hub.createTerm({cmd:'cmd.exe'}),two=hub.createTerm({cmd:'cmd.exe'});
  await Promise.all([one.spawnResult,two.spawnResult]);
  const a=view(one),b=view(one),c=view(two);
  a('가');
  await start.promise;
  for(const letter of '나다'.repeat(45))a(letter);
  b('z');
  a('\r');
  c('other');
  try{
    await pending.at(-1);
    assert.deepEqual(writes,[[two.id,'other']]);
  }finally{end.resolve()}
  await Promise.all(pending);
  assert.deepEqual(writes.slice(1),[[one.id,'가'],[one.id,'나다'.repeat(45)],[one.id,'z'],[one.id,'\r']]);
  assert.equal(one._interactiveInputSeq,93);
  block=true;
  a('x');a('y');a('\r');
  await Promise.all(pending);
  assert.deepEqual(writes.slice(5),[[one.id,'xy']]);
  assert.equal(failures.length,1);
  block=false;
  a('new');a('\x1b[A');a('\x03');
  await Promise.all(pending);
  assert.deepEqual(writes.slice(6).map(v=>v[1]),['new','\x1b[A','\x03']);
});
