'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');
const {writeInteractiveTerm}=require('../interactive-term-input');

test('old HTTP screen cannot read, resize or type in a replacement terminal',async()=>{
  const t={id:'1',startedAt:12,exited:null,buf:'new',cols:82,rows:26};
  const inputs=[],sizes=[];
  const hub={baseDir:__dirname,terms:new Map([['1',t]]),config:{},
    resizeTerm:(_,cols,rows)=>sizes.push([cols,rows]),
    writeInteractiveTerm:async(_,data)=>{inputs.push(data);return true}};
  const {handleSessionRoutes}=createSessionRoutes(hub);
  async function request(start,body){
    let response;
    const url=new URL('http://localhost/api/term/stream?id=1');
    if(!body&&start!=null)url.searchParams.set('expectedStartedAt',start);
    await handleSessionRoutes(url.pathname,url,{method:body?'POST':'GET'}, {},
      async()=>({id:'1',expectedStartedAt:start,...body}),
      (_,status,result)=>response={status,...result},()=>true);
    return response;
  }
  for(const body of [null,{data:'old'},{cols:79,rows:24}]){
    const r=await request(11,body);
    assert.equal(r.status,409);
    assert.equal(r.code,'TERMINAL_CHANGED');
    assert.equal(r.data,undefined);
  }
  assert.equal(t.lastHttpViewerAt,undefined);
  assert.equal((await request(12)).data,'new');
  assert.equal((await request(12,{data:'ok'})).status,200);
  assert.equal((await request(null,{cols:76,rows:21})).status,200);
  assert.deepEqual(inputs,['ok']);
  assert.deepEqual(sizes,[[76,21]]);
});

test('PTY identity is checked again after a delayed workspace guard',async()=>{
  let calls=0;
  const t={id:'1',startedAt:100,exited:null,proc:{write:async(_,valid)=>{
    calls++;
    hub.terms.set(t.id,{...t,startedAt:101});
    return {ok:valid()};
  }}};
  const hub={terms:new Map([[t.id,t]])};
  assert.equal(await writeInteractiveTerm(hub,t,'x'),false);
  assert.equal(await writeInteractiveTerm(hub,t,'y'),false);
  assert.equal(calls,1);
});

test('a delayed key cannot submit to a different conversation in the same PTY',async()=>{
  const term={id:'2',exited:null,startedAt:12,meta:{sessionId:'A'}};
  const hub={terms:new Map([['2',term]]),config:{},baseDir:__dirname,
    writeInteractiveTerm:(...args)=>writeInteractiveTerm(hub,...args)};
  const {handleSessionRoutes}=createSessionRoutes(hub);
  term.proc={write:async(_,valid)=>{
    assert.ok(valid());
    term.meta.sessionId='B';
    return {ok:valid()};
  }};
  const u=new URL('http://localhost/api/term/stream');
  let code;
  await handleSessionRoutes(u.pathname,u,{method:'POST'}, {},
    async()=>({id:'2',expectedStartedAt:12,expectedSessionId:'A',data:'\r'}),
    (_,status)=>code=status,()=>true);
  assert.equal(code,409);
});
